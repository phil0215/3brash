// 三把刷 · 身份体系、云账户与跨设备同步
// 所有端点与公钥只来自注入的 publicConfig；不手写 /.cloud/** 请求，不存任何长期密钥。
// 云端两张用户私有表（RLS owner_id = auth.uid()）：
//   sync_state —— 本机已验证事务化的完整备份格式（错题本正文/图片 + 进度/历史/设置）
//   profiles   —— 账户个人信息（昵称、头像、绑定手机号），密码由官方认证服务保管，前端绝不落明文。
import { studioExportFull, studioImportBackup, loadProfile, saveProfile } from './store.js';
import { utf8Bytes, mbOf, evaluateQuota } from './quota.js';

let client = null;
let currentSession = null;
let syncing = false;
let syncTimer = null;
let dirty = false;
let initStarted = false;
const listeners = new Set();

const META_KEY = 'cuoti:cloud:sync:v1';
const IDENTITY_KEY = 'cuoti:identity:v1';
const TABLE = 'sync_state';
const PROFILE_TABLE = 'profiles';
const NOTICE_TABLE = 'quota_notices';
const GUEST_MS = 3 * 24 * 3600 * 1000; // 游客体验上限：3 天
const PASSWORD_MIN = 6;
const PASSWORD_MAX = 64;

// 注册密码规则：大小写字母与数字必选，符号可选；长度沿用 6–64 位。
// 仅用于新用户注册，绝不施加到已有账户的登录密码上，避免老用户被锁在门外。
export function passwordRules(pwd) {
  const s = String(pwd || '');
  return [
    { key: 'len', label: '至少 6 位', required: true, ok: s.length >= PASSWORD_MIN && s.length <= PASSWORD_MAX },
    { key: 'upper', label: '大写字母 (A–Z)', required: true, ok: /[A-Z]/.test(s) },
    { key: 'lower', label: '小写字母 (a–z)', required: true, ok: /[a-z]/.test(s) },
    { key: 'digit', label: '数字 (0–9)', required: true, ok: /\d/.test(s) },
    { key: 'symbol', label: '符号（可选）', required: false, ok: /[^A-Za-z0-9]/.test(s) },
  ];
}

export function passwordValid(pwd) {
  return passwordRules(pwd).every((r) => !r.required || r.ok);
}

export function cloudAvailable() {
  return Boolean(window.__CLOUD_CONFIG__ && window.WorkBuddyCloud && window.WorkBuddyCloud.createWorkBuddyCloud);
}

export function getCloud() {
  if (!cloudAvailable()) return null;
  if (!client) {
    const cfg = window.__CLOUD_CONFIG__;
    client = window.WorkBuddyCloud.createWorkBuddyCloud({
      endpoint: cfg.endpoint,
      oauthRelayBaseUrl: cfg.oauthRelayBaseUrl,
      publishableKey: cfg.publishableKey,
    });
  }
  return client;
}

export function emit() {
  for (const fn of listeners) {
    try { fn({ session: currentSession, syncing, dirty, meta: readMeta(), identity: readIdentity() }); } catch (e) { /* ignore */ }
  }
}

export function onCloudState(fn) {
  listeners.add(fn);
  try { fn({ session: currentSession, syncing, dirty, meta: readMeta(), identity: readIdentity() }); } catch (e) { /* ignore */ }
  return () => listeners.delete(fn);
}

export function getSession() {
  return currentSession;
}

export function readMeta() {
  try { return JSON.parse(localStorage.getItem(META_KEY) || '{}') || {}; } catch (e) { return {}; }
}

function writeMeta(patch) {
  try {
    const next = Object.assign({}, readMeta(), patch);
    localStorage.setItem(META_KEY, JSON.stringify(next));
  } catch (e) { /* 同步元信息写不进去不影响主流程 */ }
  emit();
}

// ---------- 身份状态机（本机：本地用户 / 游客 / 云账户） ----------
export function readIdentity() {
  try {
    const o = JSON.parse(localStorage.getItem(IDENTITY_KEY) || 'null');
    if (!o || typeof o !== 'object') return null;
    const mode = o.mode;
    if (mode !== 'local' && mode !== 'guest' && mode !== 'cloud') return null;
    return {
      mode,
      guestStartedAt: Number(o.guestStartedAt) || 0,
      cloudPhone: typeof o.cloudPhone === 'string' ? o.cloudPhone : '',
      cloudUid: typeof o.cloudUid === 'string' ? o.cloudUid : '',
      upgradedAt: Number(o.upgradedAt) || 0,
    };
  } catch (e) { return null; }
}

export function writeIdentity(patch) {
  const cur = readIdentity() || { mode: 'local', guestStartedAt: 0, cloudPhone: '', cloudUid: '', upgradedAt: 0 };
  const next = Object.assign({}, cur, patch || {});
  try { localStorage.setItem(IDENTITY_KEY, JSON.stringify(next)); } catch (e) { /* 隐私模式忽略 */ }
  emit();
  return next;
}

export function guestRemainingMs() {
  const id = readIdentity();
  if (!id || id.mode !== 'guest') return 0;
  return Math.max(0, id.guestStartedAt + GUEST_MS - Date.now());
}

export function guestExpired() {
  const id = readIdentity();
  return Boolean(id && id.mode === 'guest' && guestRemainingMs() <= 0);
}

export function guestDaysLeft() {
  return Math.ceil(guestRemainingMs() / (24 * 3600 * 1000));
}

export function chooseLocal() {
  return writeIdentity({ mode: 'local', guestStartedAt: 0, upgradedAt: Date.now() });
}

export function startGuest() {
  const id = readIdentity();
  return writeIdentity({ mode: 'guest', guestStartedAt: (id && id.guestStartedAt) || Date.now() });
}

function markCloud(phone) {
  const u = currentSession && currentSession.user;
  return writeIdentity({
    mode: 'cloud',
    guestStartedAt: 0,
    cloudPhone: String(phone || (u && (u.phone || u.phone_number)) || '').trim(),
    cloudUid: String((u && (u.id || u.sub)) || ''),
    upgradedAt: Date.now(),
  });
}

// ---------- 登录 / 注册（手机验证码 + 密码 + 微信授权） ----------
let pendingPhoneOtp = null;

export async function sendPhoneCode(phone) {
  const c = getCloud();
  if (!c) throw new Error('cloud-unavailable');
  if (!/^1\d{10}$/.test(String(phone || '').trim())) throw new Error('bad-phone');
  const sent = await c.auth.sendOtp({ phone: String(phone).trim() });
  if (sent.error) throw new Error(sent.error.message || 'send-failed');
  pendingPhoneOtp = { phone: String(phone).trim(), ...sent.data };
  return { isExistingUser: Boolean(pendingPhoneOtp.isExistingUser) };
}

// 新用户注册时 password 必填：SDK 的 verifyOtp 会带着 password 调 signUp，密码由官方认证服务在云端保管。
export async function verifyPhoneCode(phone, code, password) {
  const c = getCloud();
  if (!c) throw new Error('cloud-unavailable');
  const pending = pendingPhoneOtp;
  if (!pending || pending.phone !== String(phone || '').trim()) throw new Error('need-code');
  const payload = {
    phone: pending.phone,
    verificationId: pending.verificationId,
    isExistingUser: pending.isExistingUser,
    token: String(code || '').trim(),
  };
  if (!pending.isExistingUser) {
    const pw = String(password || '');
    if (!passwordValid(pw)) throw new Error('need-password');
    payload.password = pw;
  }
  const done = await c.auth.verifyOtp(payload);
  if (done.error) throw new Error(done.error.message || 'verify-failed');
  pendingPhoneOtp = null;
  currentSession = done.data;
  markCloud(pending.phone);
  emit();
  return currentSession;
}

// 跨设备密码登录：校验手机号 + 密码，随后从云端拉回个人信息与学习数据。
export async function signInWithPassword(phone, password) {
  const c = getCloud();
  if (!c) throw new Error('cloud-unavailable');
  const p = String(phone || '').trim();
  const pw = String(password || '');
  if (!/^1\d{10}$/.test(p)) throw new Error('bad-phone');
  if (!pw) throw new Error('need-password');
  const done = await c.auth.signInWithPassword({ phone: p, password: pw });
  if (done.error) throw new Error(done.error.message || 'bad-credentials');
  currentSession = done.data;
  markCloud(p);
  emit();
  return currentSession;
}

export async function startWechatLogin() {
  const c = getCloud();
  if (!c) throw new Error('cloud-unavailable');
  const back = new URL(location.href);
  back.pathname = '/';
  for (const key of ['code', 'state', 'provider']) back.searchParams.delete(key);
  const { data, error } = await c.auth.signInWithOAuth({
    provider: 'wechat',
    redirectTo: back.toString(),
  });
  if (error) throw new Error(error.message || 'oauth-failed');
  if (data && data.url) location.assign(data.url);
}

export async function signOut() {
  const c = getCloud();
  if (!c) return;
  const r = await c.auth.signOut();
  if (r && r.error) throw new Error(r.error.message || 'signout-failed');
  currentSession = null;
  clearTimeout(syncTimer);
  dirty = false;
  // 退出云账户保留本机数据，回到本地模式，不把用户锁在门外
  chooseLocal();
  emit();
}

// 启动时先处理 OAuth 回调，再恢复会话；必须在任何路由守卫之前调用。
export async function restoreAuth() {
  const c = getCloud();
  if (!c) return { session: null, callbackError: null };
  const url = new URL(location.href);
  let callbackError = null;
  if (url.searchParams.has('code') || url.searchParams.has('error')) {
    const provider = url.searchParams.get('provider');
    if (provider !== 'wechat' && provider !== 'workbuddy') {
      callbackError = '授权回调缺少有效的登录方式，请重新登录。';
    } else {
      const handler = provider === 'wechat'
        ? c.auth.handleWechatWebCallback
        : c.auth.handleWorkBuddyCallback;
      if (typeof handler !== 'function') {
        callbackError = '暂时无法使用此方式登录，请联系应用管理员。';
      } else {
        const { data: session, error } = await handler.call(c.auth);
        if (error) callbackError = error.message || '登录失败';
        else if (session) { currentSession = session; markCloud(''); }
        for (const key of ['code', 'state', 'provider']) url.searchParams.delete(key);
        history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
      }
    }
  }
  if (!currentSession) {
    try {
      const { data: session } = await c.auth.getSession();
      currentSession = session || null;
      if (currentSession) {
        const id = readIdentity();
        if (id && id.mode === 'cloud' && !id.cloudUid) markCloud('');
      }
    } catch (e) { currentSession = null; }
  }
  if (typeof c.auth.onAuthStateChange === 'function') {
    c.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        currentSession = null;
        clearTimeout(syncTimer);
        dirty = false;
      } else if (session) {
        currentSession = session;
      }
      emit();
    });
  }
  emit();
  return { session: currentSession, callbackError };
}

// ---------- 个人信息（昵称 / 头像 / 绑定手机号）存云端 ----------
async function pullProfile() {
  const c = getCloud();
  if (!c || !currentSession) return null;
  const { data, error } = await c.database.from(PROFILE_TABLE).select('display_name, avatar, phone').maybeSingle();
  if (error) throw new Error(error.message || 'profile-pull-failed');
  if (!data) return null;
  const clean = { name: typeof data.display_name === 'string' ? data.display_name : '', avatar: typeof data.avatar === 'string' ? data.avatar : '' };
  // 云端资料优先，覆盖本机资料；同时让侧栏账户栏与设置页立即显示
  if (clean.name || clean.avatar) {
    const saved = saveProfile(clean);
    if (saved) {
      try {
        const list = JSON.parse(localStorage.getItem('cuoti:studio:accounts:v1') || '[]');
        const activeId = localStorage.getItem('cuoti:studio:account-active:v1') || 'acct-main';
        if (Array.isArray(list)) {
          const cur = list.find((a) => a && a.id === activeId) || list[0];
          if (cur) { cur.name = saved.name; cur.avatar = saved.avatar; localStorage.setItem('cuoti:studio:accounts:v1', JSON.stringify(list)); }
        }
      } catch (e) { /* 多账户列表损坏不影响主资料 */ }
      document.dispatchEvent(new CustomEvent('cuoti:profile-changed', { detail: saved }));
    }
  }
  if (typeof data.phone === 'string' && data.phone) writeIdentity({ cloudPhone: data.phone });
  return clean;
}

async function pushProfile() {
  const c = getCloud();
  if (!c || !currentSession) return;
  const p = loadProfile();
  const id = readIdentity();
  const { error } = await c.database.from(PROFILE_TABLE).upsert({
    display_name: p.name || '',
    avatar: p.avatar || '',
    phone: (id && id.cloudPhone) || '',
    updated_at: new Date().toISOString(),
  }, { onConflict: 'owner_id' });
  if (error) throw new Error(error.message || 'profile-push-failed');
}

export async function loadProfileFromCloud() {
  return pullProfile();
}

export async function saveProfileToCloud() {
  return pushProfile();
}

// ---------- 同步：先合云端，再推本地，双端都不丢错题 ----------
export async function pullAndMerge() {
  const c = getCloud();
  if (!c || !currentSession) throw new Error('not-signed-in');
  const { data, error } = await c.database.from(TABLE).select('payload, updated_at').maybeSingle();
  if (error) throw new Error(error.message || 'pull-failed');
  if (data && data.payload) {
    const res = await studioImportBackup(data.payload);
    writeMeta({ lastPullAt: Date.now(), cloudUpdatedAt: data.updated_at });
    return { pulled: true, cloudUpdatedAt: data.updated_at, result: res };
  }
  writeMeta({ lastPullAt: Date.now() });
  return { pulled: false };
}

// 空间阈值通知留档：写入本人私有表，携带绑定手机号与提醒文案，供服务端短信通道消费；
// 前端只记录「待发送」，绝不谎报短信已送达。
export async function queueQuotaNotice(info) {
  const c = getCloud();
  if (!c || !currentSession || !info) return;
  const id = readIdentity();
  const { error } = await c.database.from(NOTICE_TABLE).insert({
    level: info.level,
    size_mb: Number((Number(info.mb) || 0).toFixed(1)),
    phone: String(info.phone || (id && id.cloudPhone) || ''),
    message: String(info.message || ''),
    sms_status: 'pending_sms',
  });
  if (error) throw new Error(error.message || 'notice-queue-failed');
}

export async function pushNow() {
  const c = getCloud();
  if (!c || !currentSession) throw new Error('not-signed-in');
  const snap = await studioExportFull();
  const quotaMb = Number(mbOf(utf8Bytes(snap)).toFixed(1));
  const id = readIdentity();
  evaluateQuota(quotaMb, { phone: (id && id.cloudPhone) || '', queueSms: queueQuotaNotice });
  // owner_id 由 DEFAULT auth.uid() 服务端填充，前端绝不传
  const { error } = await c.database.from(TABLE).upsert({ payload: snap }, { onConflict: 'owner_id' });
  if (error) throw new Error(error.message || 'push-failed');
  dirty = false;
  writeMeta({ lastPushAt: Date.now(), libOk: snap.libOk, quotaMb, lastError: '' });
  return { at: Date.now(), libOk: snap.libOk, quotaMb };
}

export async function syncNow(reason) {
  if (syncing) return { skipped: true };
  const c = getCloud();
  if (!c || !currentSession) return { skipped: true };
  syncing = true;
  emit();
  try {
    // 只在登录/恢复时主动拉取云端资料；本机改动引起的同步只推资料，
    // 否则会把用户刚改好的昵称头像用云端旧值覆盖回去。
    const pulled = await pullAndMerge();
    const pushed = await pushNow();
    try { await pushProfile(); } catch (e) { /* 资料表暂不可用不阻断学习数据同步 */ }
    return { pulled, pushed, reason: reason || 'auto' };
  } catch (e) {
    dirty = true;
    writeMeta({ lastError: e && e.message ? e.message : 'sync-failed' });
    throw e;
  } finally {
    syncing = false;
    emit();
  }
}

export function markDirty() {
  if (syncing) return;
  dirty = true;
  emit();
  if (!currentSession) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncNow('local-change').catch(() => { /* 错误已写入 meta 并由界面显示 */ });
  }, 5000);
}

export function installDirtyHook() {
  window.__STUDIO_LOCAL_CHANGE__ = markDirty;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && dirty && currentSession) {
      syncNow('hide').catch(() => {});
    }
  });
  window.addEventListener('online', () => {
    if (currentSession && dirty) syncNow('online').catch(() => {});
  });
}

export async function initCloud() {
  if (initStarted) return;
  initStarted = true;
  installDirtyHook();
  if (!cloudAvailable()) { emit(); return; }
  try {
    const r = await restoreAuth();
    if (r.session) {
      // 刷新/恢复会话时先拉云端资料，再合并学习数据，避免空本机资料反向覆盖云端
      loadProfileFromCloud().catch(() => {}).then(() => syncNow('sign-in')).catch(() => {});
    }
  } catch (e) {
    writeMeta({ lastError: e && e.message ? e.message : 'auth-failed' });
  }
}
