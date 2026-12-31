// 三把刷 · 身份体系、云账户与跨设备同步
// 所有端点与公钥只来自注入的 publicConfig；不手写 /.cloud/** 请求，不存任何长期密钥。
// 云端两张用户私有表（RLS owner_id = auth.uid()）：
//   sync_state —— 本机已验证事务化的完整备份格式（错题本正文/图片 + 进度/历史/设置）
//   profiles   —— 账户个人信息（昵称、头像、绑定手机号），密码由官方认证服务保管，前端绝不落明文。
// 身份规范：手机 / 邮箱二选一，前端只做规范化与校验，密钥与密码永不落本地存储。
import { studioExportFull, studioImportBackup, mergeCloudUploadPayload, studioApplyQuotaTrim, loadProfile, saveProfile, profileSavedAt, loadSettings } from './store.js';
import { QUOTA_MB, OVER_MB, utf8Bytes, mbOf, evaluateQuota, evaluateOverLimit, cancelOverLimit, markOverLimitTrim, trimBackupToLimit } from './quota.js';

let client = null;
let currentSession = null;
let syncing = false;
let syncTimer = null;
let autoBackupTimer = null;
let lastBackupMode = null;
let dirtyHookInstalled = false;
let profileTimer = null;
let applyingRemote = false;
let applyingRemoteProfile = false;
let resyncNeeded = false;
let initStarted = false;
let trimmingQuota = false;
const listeners = new Set();

const META_KEY = 'cuoti:cloud:sync:v1';
const DIRTY_KEY = 'cuoti:cloud:dirty:v1';
const DEFAULT_BACKUP_INTERVAL = 15; // 分钟
function readStoredDirty() {
  try { return localStorage.getItem(DIRTY_KEY) === '1'; } catch (e) { return false; }
}
let dirty = readStoredDirty();
function setDirty(v) {
  dirty = Boolean(v);
  try {
    if (dirty) localStorage.setItem(DIRTY_KEY, '1');
    else localStorage.removeItem(DIRTY_KEY);
  } catch (e) { /* 存储异常不阻断同步 */ }
}
export function isDirty() { return dirty; }
const IDENTITY_KEY = 'cuoti:identity:v1';
const TABLE = 'sync_state';
const PROFILE_TABLE = 'profiles';
const NOTICE_TABLE = 'quota_notices';
const FEEDBACK_TABLE = 'feedback';
const GUEST_MS = 3 * 24 * 3600 * 1000; // 游客体验上限：3 天
const PASSWORD_MIN = 6;
const PASSWORD_MAX = 64;
const OTP_TTL_MS = 10 * 60 * 1000; // 验证码 10 分钟内有效，且必须与当前输入的账号一致
const EMAIL_RE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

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

// 新账户默认昵称：小夹子 + 10 位数字（首位非 0）。
// 数字由账户唯一 uid 确定性派生（FNV-1a 双路混合），同一账户跨设备得到同一个名字，
// 不同账户重名概率约 1/9×10^9；uid 缺失时用密码学随机数兜底，不产生固定同名串。
const AUTO_NAME_RE = /^小夹子\d{10}$/;
export function defaultDisplayName(uid) {
  const key = String(uid == null ? '' : uid).trim();
  if (!key) {
    const buf = new Uint32Array(1);
    if (typeof globalThis !== 'undefined' && globalThis.crypto && globalThis.crypto.getRandomValues) {
      globalThis.crypto.getRandomValues(buf);
    } else {
      buf[0] = Math.floor(Math.random() * 0xffffffff);
    }
    return '小夹子' + String(1000000000 + (buf[0] % 900000000));
  }
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < key.length; i++) {
    const c = key.charCodeAt(i);
    h1 ^= c; h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= (c + i * 31) & 0xffff; h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  h1 ^= h1 >>> 16; h1 = Math.imul(h1, 0x7feb352d) >>> 0; h1 = (h1 ^ (h1 >>> 15)) >>> 0;
  h2 ^= h2 >>> 13; h2 = Math.imul(h2, 0xc2b2ae35) >>> 0; h2 = (h2 ^ (h2 >>> 16)) >>> 0;
  const hi = h1 % 90000;   // 0..89999
  const lo = h2 % 100000;  // 0..99999
  return '小夹子' + String(1000000000 + hi * 100000 + lo);
}

// 手机号 / 邮箱规范化与识别：邮箱统一转小写，避免大小写造成重复账户；手机号容忍 +86、空格与短横线。
export function normalizePhone(raw) {
  let s = String(raw == null ? '' : raw).trim().replace(/[\s\-()]/g, '');
  if (s.startsWith('+86')) s = s.slice(3);
  else if (s.startsWith('86') && s.length === 13) s = s.slice(2);
  return /^1\d{10}$/.test(s) ? s : '';
}

export function normalizeEmail(raw) {
  const s = String(raw == null ? '' : raw).trim().toLowerCase();
  return s.length <= 254 && EMAIL_RE.test(s) ? s : '';
}

export function parseIdentifier(raw) {
  const s = String(raw == null ? '' : raw).trim();
  if (!s) return null;
  if (s.includes('@')) {
    const e = normalizeEmail(s);
    return e ? { kind: 'email', value: e } : null;
  }
  const p = normalizePhone(s);
  return p ? { kind: 'phone', value: p } : null;
}

export function isValidPhone(raw) { return Boolean(normalizePhone(raw)); }
export function isValidEmail(raw) { return Boolean(normalizeEmail(raw)); }

// 把认证服务的英文内部错误转成不泄露细节的中文提示；服务端中文原文原样保留。
const ERR_MAP = [
  [/invalid.*credential|wrong.*password|password.*incorrect|invalid.*login|invalid.*user/i, '账号或密码不正确，请重新输入'],
  [/rate.?limit|too many|too frequent|频率|频繁/i, '操作过于频繁，请稍后再试'],
  [/expired|expire|失效|过期/i, '验证码已过期，请重新获取'],
  [/verification.*code|invalid.*token|code.*invalid|验证码/i, '验证码不正确，请核对后重试'],
  [/already.*exist|已注册|duplicate|conflict|in use/i, '该账号已注册，请直接登录'],
  [/network|fetch failed|ENOTFOUND|EAI_AGAIN|timeout|网络/i, '网络连接失败，请检查网络后重试'],
  [/permission|unauthorized|401|unauthenticated|not.*signed|session.*expired/i, '登录状态已失效，请重新登录（本机数据未受影响）'],
  [/weak.*password|password.*should|invalid.*password|password.*policy/i, '密码需包含大小写字母与数字，且不少于 6 位'],
  [/email.*not.*enabled|provider.*not.*configured|smtp/i, '邮箱服务暂未开通，请使用手机号或稍后重试'],
];
export function friendlyError(e, fallback) {
  const raw = String((e && e.message) || e || '').trim();
  if (!raw) return fallback || '操作失败，请稍后重试';
  for (const [re, msg] of ERR_MAP) if (re.test(raw)) return msg;
  // 纯 ASCII 英文多为内部错误码，不直接暴露给用户
  if (/^[\x20-\x7e]*$/.test(raw)) return fallback || '操作失败，请稍后重试';
  return raw.slice(0, 120);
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
  const snapshot = { session: currentSession, syncing, dirty, meta: readMeta(), identity: readIdentity() };
  for (const fn of listeners) {
    try { fn(snapshot); } catch (e) { /* ignore */ }
  }
  try {
    document.dispatchEvent(new CustomEvent('cuoti:cloud-state', {
      detail: { session: Boolean(currentSession), syncing, dirty, meta: snapshot.meta }
    }));
  } catch (e) { /* 非浏览器环境忽略 */ }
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
      cloudEmail: typeof o.cloudEmail === 'string' ? o.cloudEmail : '',
      loginMethod: typeof o.loginMethod === 'string' ? o.loginMethod : '',
      cloudUid: typeof o.cloudUid === 'string' ? o.cloudUid : '',
      upgradedAt: Number(o.upgradedAt) || 0,
    };
  } catch (e) { return null; }
}

export function writeIdentity(patch) {
  const cur = readIdentity() || { mode: 'local', guestStartedAt: 0, cloudPhone: '', cloudEmail: '', loginMethod: '', cloudUid: '', upgradedAt: 0 };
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

// 以认证服务返回的真实绑定信息为准（getUser 是绑定状态的事实源），只写本机身份缓存，绝不动数据。
// strict：设置页「刷新绑定状态」需要知道本次拉取是否真的成功；其他启动/登录路径沿用宽容模式不受影响。
export async function syncBindingsFromSession(opts) {
  const strict = Boolean(opts && opts.strict);
  const c = getCloud();
  if (!c || !currentSession) {
    if (strict) throw new Error('not-signed-in');
    return readIdentity();
  }
  try {
    const { data: user, error } = await c.auth.getUser();
    if (error || !user) {
      if (strict) throw new Error((error && error.message) || 'bindings-failed');
      return readIdentity();
    }
    const before = readIdentity() || {};
    const patch = {};
    if (typeof user.email === 'string' && user.email) patch.cloudEmail = user.email.trim().toLowerCase();
    if (typeof user.phone === 'string' && user.phone) patch.cloudPhone = normalizePhone(user.phone) || user.phone.trim();
    if (user.email && !user.phone) patch.loginMethod = 'email';
    else if (user.phone && !user.email) patch.loginMethod = 'phone';
    const next = Object.keys(patch).length ? writeIdentity(patch) : before;
    const changed = ['cloudEmail', 'cloudPhone', 'loginMethod'].some((k) => String(before[k] || '') !== String(next[k] || ''));
    // 先写完身份缓存再通知界面，监听方读到的已是最新绑定信息；只在绑定确实变化时派发，避免无意义重绘/递归刷新
    if (changed) {
      try { document.dispatchEvent(new CustomEvent('cuoti:auth-bindings', { detail: patch })); } catch (e) { /* 非浏览器环境忽略 */ }
    }
    return next;
  } catch (e) {
    if (strict) throw e;
    return readIdentity();
  }
}

async function markCloud(identifier, method) {
  const u = currentSession && currentSession.user;
  const id = parseIdentifier(identifier);
  const patch = {
    mode: 'cloud',
    guestStartedAt: 0,
    cloudUid: String((u && (u.id || u.sub)) || ''),
    upgradedAt: Date.now(),
  };
  if (id && id.kind === 'phone') patch.cloudPhone = id.value;
  if (id && id.kind === 'email') patch.cloudEmail = id.value;
  if (method) patch.loginMethod = method;
  else if (u && u.email && !u.phone) patch.loginMethod = 'email';
  else if (u && (u.phone || u.phone_number)) patch.loginMethod = 'phone';
  const next = writeIdentity(patch);
  await syncBindingsFromSession();
  ensureDefaultDisplayName();
  return next;
}

// 首次建立云身份（注册 / 登录 / 升级）时给尚无昵称的本机档案赋专属默认名；
// 用户自定义昵称一律保留，绝不覆盖；自动名只按 uid 派生，跨设备一致且不与别的账户撞名。
export function ensureDefaultDisplayName() {
  const p = loadProfile();
  const id = readIdentity();
  const u = currentSession && currentSession.user;
  const uid = String((u && (u.id || u.sub)) || (id && id.cloudUid) || '');
  if (p.name && !AUTO_NAME_RE.test(p.name)) return null;
  const name = defaultDisplayName(uid);
  if (p.name === name) return name;
  const saved = saveProfile({ name, avatar: p.avatar });
  if (!saved) return null;
  try {
    const list = JSON.parse(localStorage.getItem('cuoti:studio:accounts:v1') || '[]');
    const activeId = localStorage.getItem('cuoti:studio:account-active:v1') || 'acct-main';
    if (Array.isArray(list)) {
      const cur = list.find((a) => a && a.id === activeId) || list[0];
      if (cur) { cur.name = name; cur.avatar = saved.avatar; localStorage.setItem('cuoti:studio:accounts:v1', JSON.stringify(list)); }
    }
  } catch (e) { /* 多账户列表损坏不影响主资料 */ }
  try { document.dispatchEvent(new CustomEvent('cuoti:profile-changed', { detail: saved })); } catch (e) { /* ignore */ }
  return name;
}

// ---------- 登录 / 注册（手机或邮箱验证码 + 密码 + 微信授权） ----------
let pendingOtp = null; // { kind, value, verificationId, isExistingUser, at }
let pendingRecovery = null; // { email, updateUser, at }

export async function sendCode(identifier) {
  const c = getCloud();
  if (!c) throw new Error('cloud-unavailable');
  const id = parseIdentifier(identifier);
  if (!id) throw new Error('bad-identifier');
  const sent = id.kind === 'phone'
    ? await c.auth.sendOtp({ phone: id.value })
    : await c.auth.sendOtp({ email: id.value });
  if (sent.error) throw new Error(sent.error.message || 'send-failed');
  pendingOtp = {
    kind: id.kind,
    value: id.value,
    verificationId: sent.data && sent.data.verificationId,
    isExistingUser: Boolean(sent.data && sent.data.isExistingUser),
    at: Date.now(),
  };
  return { kind: id.kind, value: id.value, isExistingUser: pendingOtp.isExistingUser };
}

// 兼容旧调用名
export const sendPhoneCode = (phone) => sendCode(phone);

// 新用户注册时 password 必填：SDK 的 verifyOtp 会带着 password 调 signUp，密码由官方认证服务在云端保管。
export async function verifyCode(identifier, code, password) {
  const c = getCloud();
  if (!c) throw new Error('cloud-unavailable');
  const id = parseIdentifier(identifier);
  if (!id) throw new Error('bad-identifier');
  const pending = pendingOtp;
  if (!pending || pending.kind !== id.kind || pending.value !== id.value) throw new Error('need-code');
  if (Date.now() - pending.at > OTP_TTL_MS) { pendingOtp = null; throw new Error('code-expired'); }
  const payload = {
    [id.kind]: id.value,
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
  pendingOtp = null;
  currentSession = done.data;
  await markCloud(id.value, id.kind);
  emit();
  return currentSession;
}

export const verifyPhoneCode = verifyCode;

// 跨设备密码登录：手机或邮箱 + 密码，随后从云端拉回个人信息与学习数据。
export async function signInWithPassword(identifier, password) {
  const c = getCloud();
  if (!c) throw new Error('cloud-unavailable');
  const id = parseIdentifier(identifier);
  if (!id) throw new Error('bad-identifier');
  const pw = String(password || '');
  if (!pw) throw new Error('need-password');
  const done = await c.auth.signInWithPassword({ [id.kind]: id.value, password: pw });
  if (done.error) throw new Error(done.error.message || 'bad-credentials');
  currentSession = done.data;
  await markCloud(id.value, id.kind);
  emit();
  return currentSession;
}

// 已登录修改密码：必须先过旧密码 sudo 校验，新密码必须符合强规则且不同于旧密码。
export async function changePassword(oldPassword, newPassword) {
  const c = getCloud();
  if (!c || !currentSession) throw new Error('not-signed-in');
  const oldPw = String(oldPassword || '');
  const newPw = String(newPassword || '');
  if (!oldPw) throw new Error('need-old-password');
  if (!passwordValid(newPw)) throw new Error('need-password');
  if (oldPw === newPw) throw new Error('same-password');
  const done = await c.auth.resetPasswordForOld({ oldPassword: oldPw, newPassword: newPw });
  if (done.error) throw new Error(done.error.message || 'password-change-failed');
  currentSession = done.data || currentSession;
  await syncBindingsFromSession();
  emit();
  return true;
}

// ---------- 账户安全加强（二次验证） ----------
// 开关存云端 profiles.security_boost（RLS 仅本人可读写），跨设备生效；默认关闭，绝不锁死用户。
let pendingSecondFactor = null; // { kind, value, verificationId, at }

export async function getSecurityBoost() {
  const c = getCloud();
  if (!c || !currentSession) return false;
  const { data, error } = await c.database.from(PROFILE_TABLE).select('security_boost').maybeSingle();
  if (error) return false;
  return Boolean(data && data.security_boost);
}

export async function setSecurityBoost(on) {
  const c = getCloud();
  if (!c || !currentSession) throw new Error('not-signed-in');
  const p = loadProfile();
  const id = readIdentity();
  const { error } = await c.database.from(PROFILE_TABLE).upsert({
    display_name: p.name || '',
    avatar: p.avatar || '',
    phone: (id && id.cloudPhone) || '',
    security_boost: Boolean(on),
    updated_at: new Date().toISOString(),
  }, { onConflict: 'owner_id' });
  if (error) throw new Error(error.message || 'security-boost-failed');
  return Boolean(on);
}

// 二次验证：只向当前账户已绑定的邮箱/手机发验证码（isExistingUser 必须为 true，防止误注册新账户）
export async function sendSecondFactorCode(identifier) {
  const c = getCloud();
  if (!c) throw new Error('cloud-unavailable');
  const id = parseIdentifier(identifier);
  if (!id) throw new Error('bad-identifier');
  const sent = id.kind === 'phone'
    ? await c.auth.sendOtp({ phone: id.value })
    : await c.auth.sendOtp({ email: id.value });
  if (sent.error) throw new Error(sent.error.message || 'send-failed');
  if (!sent.data || !sent.data.isExistingUser) throw new Error('second-factor-not-bound');
  pendingSecondFactor = {
    kind: id.kind,
    value: id.value,
    verificationId: sent.data.verificationId,
    at: Date.now(),
  };
  return { kind: id.kind, value: id.value };
}

export async function verifySecondFactorCode(code) {
  const c = getCloud();
  if (!c) throw new Error('cloud-unavailable');
  const p = pendingSecondFactor;
  if (!p) throw new Error('need-code');
  if (Date.now() - p.at > OTP_TTL_MS) { pendingSecondFactor = null; throw new Error('code-expired'); }
  const done = await c.auth.verifyOtp({
    [p.kind]: p.value,
    verificationId: p.verificationId,
    isExistingUser: true,
    token: String(code || '').trim(),
  });
  if (done.error) throw new Error(done.error.message || 'verify-failed');
  pendingSecondFactor = null;
  // 必须确认验证码属于当前账户，不能拿别的账号的验证码蒙混过关
  const expectedUid = String((currentSession && currentSession.user && (currentSession.user.id || currentSession.user.sub)) || '');
  const gotUid = String((done.data && done.data.user && (done.data.user.id || done.data.user.sub)) || '');
  if (expectedUid && gotUid && gotUid !== expectedUid) throw new Error('second-factor-not-bound');
  if (done.data && (!expectedUid || !gotUid || gotUid === expectedUid)) { currentSession = done.data; emit(); }
  return true;
}

// 邮箱找回密码：先发重置验证码，再用验证码 + 新密码完成重置并自动登录。
export async function sendEmailRecoveryCode(email) {
  const c = getCloud();
  if (!c) throw new Error('cloud-unavailable');
  const e = normalizeEmail(email);
  if (!e) throw new Error('bad-email');
  const r = await c.auth.resetPasswordForEmail(e);
  if (r.error) throw new Error(r.error.message || 'recovery-send-failed');
  pendingRecovery = { email: e, updateUser: r.data && r.data.updateUser, at: Date.now() };
  return { email: e };
}

export async function completeEmailRecovery(code, newPassword) {
  const c = getCloud();
  if (!c) throw new Error('cloud-unavailable');
  const p = pendingRecovery;
  if (!p || typeof p.updateUser !== 'function') throw new Error('need-recovery-code');
  if (Date.now() - p.at > OTP_TTL_MS) { pendingRecovery = null; throw new Error('code-expired'); }
  const pw = String(newPassword || '');
  if (!passwordValid(pw)) throw new Error('need-password');
  const done = await p.updateUser({ nonce: String(code || '').trim(), password: pw });
  if (done.error) throw new Error(done.error.message || 'recovery-failed');
  pendingRecovery = null;
  currentSession = done.data || currentSession;
  await markCloud(p.email, 'email');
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

// WorkBuddy 账号登录：走 OAuth 中继的 PKCE 授权，回调由 restoreAuth() 的 handleWorkBuddyCallback 接管
export async function startWorkBuddyLogin() {
  const c = getCloud();
  if (!c) throw new Error('cloud-unavailable');
  const back = new URL(location.href);
  back.pathname = '/';
  for (const key of ['code', 'state', 'provider']) back.searchParams.delete(key);
  const { data, error } = await c.auth.signInWithOAuth({
    provider: 'workbuddy',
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
  pendingOtp = null;
  pendingRecovery = null;
  clearTimeout(syncTimer);
  setDirty(false);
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
        else if (session) { currentSession = session; await markCloud('', provider); }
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
        if (id && id.mode === 'cloud' && !id.cloudUid) await markCloud('');
        syncBindingsFromSession().catch(() => {});
      }
    } catch (e) { currentSession = null; }
  }
  if (typeof c.auth.onAuthStateChange === 'function') {
    c.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        currentSession = null;
        clearTimeout(syncTimer);
        setDirty(false);
      } else if (session) {
        currentSession = session;
        syncBindingsFromSession().catch(() => {});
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
  const { data, error } = await c.database.from(PROFILE_TABLE).select('display_name, avatar, phone, updated_at').maybeSingle();
  if (error) throw new Error(error.message || 'profile-pull-failed');
  if (!data) return null;
  const clean = { name: typeof data.display_name === 'string' ? data.display_name : '', avatar: typeof data.avatar === 'string' ? data.avatar : '' };
  const cloudAt = data.updated_at ? (Date.parse(data.updated_at) || 0) : 0;
  const localAt = profileSavedAt();
  // 本机资料比云端更新（刚改完名字/头像就刷新、或上云尚未完成）时，保留本机新资料并立即回推，
  // 绝不用云端旧资料把用户刚改的名字/头像覆盖回去。
  if (localAt > cloudAt + 1000) {
    pushProfile().catch(() => {});
    if (typeof data.phone === 'string' && data.phone) writeIdentity({ cloudPhone: data.phone });
    return loadProfile();
  }
  // 云端资料更新，覆盖本机资料；同时让侧栏账户栏与设置页立即显示
  if (clean.name || clean.avatar) {
    applyingRemoteProfile = true;
    let saved;
    try { saved = saveProfile(clean); } finally { applyingRemoteProfile = false; }
    // 同步本机时间戳为云端时间，避免下次刷新被误判为本机更新
    try { localStorage.setItem('cuoti:studio:profile-at:v1', String(cloudAt)); } catch (e) { /* ignore */ }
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

// 昵称 / 头像改动即时上云：150ms 轻防抖独立推 profiles 表，不等 5 秒的全量备份，
// 避免改完立刻刷新被云端旧资料覆盖。仅推送个人资料，绝不动错题与学习数据。
export function scheduleProfilePush() {
  if (applyingRemoteProfile || !currentSession) return;
  clearTimeout(profileTimer);
  profileTimer = setTimeout(async () => {
    profileTimer = null;
    if (!currentSession) return;
    try {
      await pushProfile();
      writeMeta({ profilePushAt: Date.now() });
    } catch (e) {
      setDirty(true);
      writeMeta({ lastError: friendlyError(e, '个人资料同步失败，本机已保存') });
    }
  }, 150);
}

// ---------- 同步：先合云端，再推本地，双端都不丢错题 ----------
export async function pullAndMerge() {
  const c = getCloud();
  if (!c || !currentSession) throw new Error('not-signed-in');
  const { data, error } = await c.database.from(TABLE).select('payload, updated_at').maybeSingle();
  if (error) throw new Error(error.message || 'pull-failed');
  if (data && data.payload) {
    // 云端拉取按合并处理：进度按卡片取较新、历史并集、刷词取大、本机自定义设置与未完成断点不被覆盖。
    // applyingRemote 只屏蔽这次合并写盘回传的本地变更通知，不会吞掉同步期间用户新产生的改动。
    applyingRemote = true;
    try {
      const res = await studioImportBackup(data.payload, { merge: true });
      writeMeta({ lastPullAt: Date.now(), cloudUpdatedAt: data.updated_at });
      return { pulled: true, cloudUpdatedAt: data.updated_at, result: res };
    } finally {
      applyingRemote = false;
    }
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
    phone: String(info.phone || (id && (id.cloudPhone || id.cloudEmail)) || ''),
    message: String(info.message || ''),
    sms_status: 'pending_sms',
  });
  if (error) throw new Error(error.message || 'notice-queue-failed');
}

// 申请提高 500 MB 云端备份额度：写入本人私有 quota_notices 表留档，等待管理员审核。
// 只记录申请，不谎报已扩容；sms_status 用 pending_review 避免触发配额提醒短信通道。
export async function requestQuotaUpgrade(mb) {
  const c = getCloud();
  if (!c || !currentSession) throw new Error('not-signed-in');
  const id = readIdentity();
  const size = Number((Number(mb) || 0).toFixed(1));
  const { error } = await c.database.from(NOTICE_TABLE).insert({
    level: 'quota_upgrade',
    size_mb: size,
    phone: String((id && (id.cloudPhone || id.cloudEmail)) || ''),
    message: '申请提高每账户 500 MB 云端备份上限，当前备份体积 ' + size + ' MB',
    sms_status: 'pending_review',
  });
  if (error) throw new Error(error.message || 'upgrade-request-failed');
  const at = Date.now();
  try {
    localStorage.setItem('cuoti:quota:upgrade:v1', JSON.stringify({ at, mb: size }));
  } catch (e) { /* 本机留档失败不影响云端申请 */ }
  // 用户已主动申请扩容，视为在 7 天宽限期内采取了措施，取消超限自动清理倒计时
  cancelOverLimit('upgrade');
  return { at, mb: size };
}

export function readQuotaUpgrade() {
  try {
    const o = JSON.parse(localStorage.getItem('cuoti:quota:upgrade:v1') || 'null');
    if (!o || typeof o !== 'object') return null;
    return { at: Number(o.at) || 0, mb: Number(o.mb) || 0 };
  } catch (e) { return null; }
}

// 提交问题反馈：写入独立的 feedback 表（owner_id 由数据库默认 auth.uid() 注入，仅本人可读写）。
// 只发送用户主动填写的分类、正文、可选联系方式与版本/路由诊断信息，绝不附带错题、进度或本机数据。
export async function submitFeedback(raw) {
  const c = getCloud();
  if (!c || !currentSession) throw new Error('not-signed-in');
  const src = raw && typeof raw === 'object' ? raw : {};
  const category = ['bug', 'idea', 'other'].indexOf(src.category) !== -1 ? src.category : 'bug';
  const content = String(src.content || '').trim();
  const contact = String(src.contact || '').trim().slice(0, 120);
  if (content.length < 5 || content.length > 2000) throw new Error('feedback-invalid');
  const { error } = await c.database.from(FEEDBACK_TABLE).insert({
    category,
    content,
    contact,
    app_version: String(window.__STUDIO_BUILD || ''),
    route: String(location.hash || '#/home'),
  });
  if (error) throw new Error(error.message || 'feedback-failed');
  return true;
}

// 550 MB 超限满 7 天且未清理 / 导出 / 申请扩容：先发警告，再清除多余的约 50 MB（回到 500 MB 内）。
// 仅裁练习历史、回收站与错题图片 base64 附件；错题卡本体、题目文字、错因、文件夹、进度与设置一律保留。
// 云端与本机同步裁剪，避免下次推送把已裁数据回填；全程留档并通知用户。
export async function applyOverLimitTrim() {
  const c = getCloud();
  if (!c || !currentSession || trimmingQuota) return { skipped: true };
  trimmingQuota = true;
  try {
    const { data, error } = await c.database.from(TABLE).select('payload, updated_at').maybeSingle();
    if (error) throw new Error(error.message || 'pull-failed');
    const snap = (data && data.payload) || await studioExportFull();
    const mb = mbOf(utf8Bytes(snap));
    if (mb < OVER_MB) { cancelOverLimit('below-limit'); return { skipped: true }; }
    const res = trimBackupToLimit(snap, QUOTA_MB * 1024 * 1024);
    const trimMb = Number(mbOf(res.removedBytes).toFixed(1));
    // 先写云端，再同步本机；任一失败都保留原状态与警告，绝不假报已清理
    const { error: upErr } = await c.database.from(TABLE).upsert({ payload: res.payload }, { onConflict: 'owner_id' });
    if (upErr) throw new Error(upErr.message || 'trim-push-failed');
    const local = await studioApplyQuotaTrim(res.payload, snap);
    markOverLimitTrim({ mb, detail: res.detail });
    const id = readIdentity();
    const phone = String((id && (id.cloudPhone || id.cloudEmail)) || '');
    const msg = '云空间已用 ' + mb.toFixed(1) + ' MB，超过 550 MB 且 7 天内未清理、导出或扩容。已按超限规则清除多余的约 ' +
      trimMb + ' MB（练习历史 ' + res.detail.history + ' 条、回收站 ' + res.detail.trash + ' 项、图片附件 ' + res.detail.images +
      ' 张），错题文字、错因、文件夹与复习进度均保留。';
    const info = { level: 'over_limit_trim', mb: mbOf(res.finalBytes), title: '超限清理通知', message: msg, phone, at: Date.now() };
    try { document.dispatchEvent(new CustomEvent('cuoti:quota-alert', { detail: info })); } catch (e) { /* ignore */ }
    try { await queueQuotaNotice(info); } catch (e) { /* 通知留档失败不阻断已完成的裁剪 */ }
    return { trimmed: true, mb, removedMb: trimMb, finalMb: Number(mbOf(res.finalBytes).toFixed(1)), detail: res.detail, local };
  } finally {
    trimmingQuota = false;
  }
}

export async function checkOverLimit(mb) {
  const st = evaluateOverLimit(mb);
  if (st.due) return applyOverLimitTrim();
  return { skipped: true, over: st.over, daysLeft: st.daysLeft, msLeft: st.msLeft };
}

// 「同步」只上传：先读云端快照，把本机新增/更新合并进去再写回；
// 云端独有的错题、进度、历史原样保留，不往本机下载，也不删除本机或云端任何数据。
export async function pushNow() {
  const c = getCloud();
  if (!c || !currentSession) throw new Error('not-signed-in');
  const { data: cloudRow, error: readErr } = await c.database.from(TABLE).select('payload').maybeSingle();
  if (readErr) throw new Error(readErr.message || 'read-cloud-failed');
  const cloudPayload = cloudRow && cloudRow.payload ? cloudRow.payload : null;
  let snap = mergeCloudUploadPayload(cloudPayload, await studioExportFull());
  let quotaMb = Number(mbOf(utf8Bytes(snap)).toFixed(1));
  const id = readIdentity();
  evaluateQuota(quotaMb, { phone: (id && id.cloudPhone) || '', queueSms: queueQuotaNotice });
  // 超过 550 MB 且警告满 7 天仍未处理：先警告、再清除多余的约 50 MB，然后推送裁剪后的快照
  const over = await checkOverLimit(quotaMb);
  if (over && over.trimmed) {
    snap = mergeCloudUploadPayload(cloudPayload, await studioExportFull());
    quotaMb = Number(mbOf(utf8Bytes(snap)).toFixed(1));
  }
  // owner_id 由 DEFAULT auth.uid() 服务端填充，前端绝不传
  const { error } = await c.database.from(TABLE).upsert({ payload: snap }, { onConflict: 'owner_id' });
  if (error) throw new Error(error.message || 'push-failed');
  setDirty(false);
  writeMeta({ lastPushAt: Date.now(), libOk: snap.libOk, quotaMb, lastError: '' });
  return { at: Date.now(), libOk: snap.libOk, quotaMb };
}

export async function syncNow(reason) {
  if (syncing) return { skipped: true };
  const c = getCloud();
  if (!c || !currentSession) return { skipped: true };
  syncing = true;
  resyncNeeded = false;
  emit();
  try {
    // 只有登录/注册首轮同步先拉云端合并（新设备需要拿到云端数据）。
    // 手动「同步」与自动备份都只上传：pushNow 会把本机内容与云端已有快照做非破坏性合并，不上云端已有的内容拉回本机。
    const shouldPull = reason === 'sign-in' || reason === 'register';
    const pulled = shouldPull ? await pullAndMerge() : { pulled: false };
    const pushed = await pushNow();
    try { await pushProfile(); } catch (e) { /* 资料表暂不可用不阻断学习数据同步 */ }
    return { pulled, pushed, reason: reason || 'auto' };
  } catch (e) {
    setDirty(true);
    writeMeta({ lastError: friendlyError(e, '云同步失败，本机数据未受影响') });
    throw e;
  } finally {
    syncing = false;
    // 同步进行期间用户又产生了本机改动：pushNow 的快照可能早于这些改动，补排一次增量同步，绝不丢掉刚写的记录
    if (resyncNeeded) {
      resyncNeeded = false;
      setDirty(true);
      clearTimeout(syncTimer);
      syncTimer = setTimeout(() => {
        if (!currentSession || !dirty || backupPrefs().mode === 'manual') return;
        syncNow('local-change').catch(() => { /* 错误已写入 meta 并由界面显示 */ });
      }, 400);
    }
    emit();
  }
}

// 备份设置只在用户于设置页修改后读取：自动模式按间隔上传完整快照，手动模式只在本机保存。
function backupPrefs() {
  try {
    const s = loadSettings();
    return {
      mode: s.backupMode === 'manual' ? 'manual' : 'auto',
      intervalMs: Math.max(1, Number(s.backupInterval) || DEFAULT_BACKUP_INTERVAL) * 60000,
    };
  } catch (e) {
    return { mode: 'auto', intervalMs: DEFAULT_BACKUP_INTERVAL * 60000 };
  }
}

export function markDirty() {
  if (applyingRemote) return;
  if (syncing) {
    // 不丢弃同步期间的本机改动：记下待补推，本轮同步结束后自动再同步一次
    resyncNeeded = true;
    setDirty(true);
    emit();
    return;
  }
  setDirty(true);
  emit();
  // 本机改动先落本机存储；上传交给自动备份间隔调度或手动「立即备份到云端」，
  // 不再每次改动都立刻推云端，否则「每隔几分钟/几小时/几天」的备份间隔就形同虚设。
}

// 到设定间隔后自动把完整数据备份到云端；只在已登录且自动备份模式下执行。
export function maybeAutoBackup() {
  if (!currentSession || syncing || applyingRemote) return;
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  const prefs = backupPrefs();
  if (prefs.mode === 'manual') return;
  const meta = readMeta();
  const last = Number(meta && meta.lastPushAt) || 0;
  // 严格按间隔触发：有改动也不会提前上传，避免几分钟/几小时/几天的间隔设置失效
  if (!last || Date.now() - last >= prefs.intervalMs) {
    return syncNow('auto-backup').catch(() => { /* 错误写入 meta，不打断学习 */ });
  }
}

function startAutoBackupTimer() {
  if (autoBackupTimer) return;
  autoBackupTimer = setInterval(maybeAutoBackup, 30000);
}

export function installDirtyHook() {
  if (dirtyHookInstalled) return;
  dirtyHookInstalled = true;
  window.__STUDIO_LOCAL_CHANGE__ = markDirty;
  window.__STUDIO_PROFILE_CHANGE__ = scheduleProfilePush;
  lastBackupMode = backupPrefs().mode;
  document.addEventListener('visibilitychange', () => {
    // 回到前台时检查是否已到自动备份间隔；切到后台不抢跑，尊重用户设置的间隔
    if (document.visibilityState === 'visible') maybeAutoBackup();
  });
  window.addEventListener('online', () => { maybeAutoBackup(); });
  // 设置页切换备份模式/间隔后重新评估：从手动切回自动时若有未备份改动，立刻补传一次
  document.addEventListener('cuoti:backup-settings-changed', () => {
    clearTimeout(syncTimer);
    const mode = backupPrefs().mode;
    const wasManual = lastBackupMode === 'manual';
    lastBackupMode = mode;
    if (mode === 'manual' || !currentSession) return;
    if (wasManual && dirty) syncNow('local-change').catch(() => {});
    else maybeAutoBackup();
  });
  // 跨标签页同步云端待备份/同步元信息：另一标签页产生或清掉本机改动、写入上次同步时间或失败提示后，
  // 当前标签页内存里的 dirty 与界面状态（侧栏云按钮、云面板、设置备份状态卡）必须立即跟上，不能停留在旧状态。
  window.addEventListener('storage', (e) => {
    if (!e) return;
    if (e.key === DIRTY_KEY || e.key === META_KEY || e.key === null) {
      dirty = readStoredDirty();
      emit();
    }
  });
  startAutoBackupTimer();
}

let bootSyncPromise = null;

// 门禁在放行云账户前等待首轮同步完成，保证换设备/刷新后先把云端数据合并进本机再进入应用；
// 与 initCloud 共用同一次 Promise，避免启动时重复拉取、重复上传。
export function waitForCloudBootSync() {
  return bootSyncPromise || Promise.resolve();
}

export async function initCloud() {
  if (initStarted) return;
  initStarted = true;
  installDirtyHook();
  if (!cloudAvailable()) { emit(); return; }
  try {
    const r = await restoreAuth();
    if (r.session) {
      // 刷新/恢复会话时先同步真实绑定信息，再拉云端资料，最后合并学习数据，避免空本机资料反向覆盖云端
      syncBindingsFromSession().catch(() => {});
      bootSyncPromise = loadProfileFromCloud().catch(() => {}).then(() => {
        // 手动备份模式刷新页面只做非破坏性合并拉取，不自动上传；等用户点「立即备份」或切回自动
        if (backupPrefs().mode === 'manual') return pullAndMerge();
        return syncNow('sign-in');
      }).catch(() => {});
    }
  } catch (e) {
    writeMeta({ lastError: e && e.message ? e.message : 'auth-failed' });
  }
}
