// 三把刷 · 云账户状态与同步界面
// 视觉完全沿用现有设计变量与浮层骨架，不新增配色、不改模板。
// 注册 / 登录统一由 gate.js 的首屏门禁负责，避免两套登录表单分叉。
import {
  cloudAvailable, initCloud, installDirtyHook, onCloudState, getSession, readMeta, isDirty,
  signOut, syncNow, pullAndMerge, readIdentity, guestDaysLeft, friendlyError,
} from './cloud.js';
import { loadProfile } from './store.js';
import { translateText } from './i18n.js';
import { toast } from './ui.js';

const COPY = {
  zh: {
    btn: '云同步', btnOn: '已同步', btnOff: '云同步', btnBusy: '同步中',
    btnDirty: '有本机改动待备份，点击立即备份', btnError: '同步失败，点击重试',
    title: '云账户与同步',
    intro: '登录后错题本、进度、历史、设置与个人资料自动同步到云端，换设备也不会丢。',
    unavailable: '云同步组件未能加载，请检查网络后刷新。本机数据不受影响。',
    notSignedIn: '未登录，请重新登录', syncNow: '立即同步', pull: '从云端恢复', signOut: '退出登录', lastSync: '上次同步', never: '尚未同步',
    syncing: '正在同步…', synced: '已与云端同步', dirty: '有本机改动等待同步',
    syncBusy: '正在同步中，请稍后再试',
    syncOk: '同步完成', pullOk: '已从云端恢复并合并',
    syncFail: '同步失败，本机数据未受影响', pullFail: '恢复失败，本机数据未受影响',
    opFail: '操作失败，请稍后重试',
    signOutOk: '已退出登录，本机数据已保留', signOutFail: '退出登录失败，请稍后重试',
    manage: '云端数据仅本人可见，按账号隔离保存。',
    localMode: '本地用户', guestMode: '游客体验', cloudMode: '云账户',
    guestLeft: '剩余 {n} 天，到期后需注册账户，本机内容会自动同步上云',
    upgrade: '升级为云端账户', upgradeTip: '保留本机全部错题与记录，注册后自动同步上云。',
    profile: '个人资料', profileDefault: '学习者', bound: '绑定账号',
    email: '邮箱', phone: '手机', unbound: '未绑定邮箱或手机',
    close: '关闭',
  },
  en: {
    btn: 'Cloud Sync', btnOn: 'Synced', btnOff: 'Cloud Sync', btnBusy: 'Syncing',
    btnDirty: 'Local changes pending — click to back up now', btnError: 'Sync failed — click to retry',
    title: 'Cloud Account & Sync',
    intro: 'Sign in to sync your mistake books, progress, history, settings and profile across devices.',
    unavailable: 'Cloud sync component failed to load. Check your network and refresh. Local data is safe.',
    notSignedIn: 'Not signed in. Please sign in again.', syncNow: 'Sync now', pull: 'Restore from cloud', signOut: 'Sign out', lastSync: 'Last sync', never: 'Never synced',
    syncing: 'Syncing…', synced: 'Synced with cloud', dirty: 'Local changes pending sync',
    syncBusy: 'A sync is already in progress. Please try again shortly.',
    syncOk: 'Sync complete', pullOk: 'Restored and merged from cloud',
    syncFail: 'Sync failed; local data is unaffected', pullFail: 'Restore failed; local data is unaffected',
    opFail: 'Something went wrong. Please try again later.',
    signOutOk: 'Signed out; local data is kept', signOutFail: 'Sign-out failed. Please try again later.',
    manage: 'Cloud data is private to your account.',
    localMode: 'Local user', guestMode: 'Guest trial', cloudMode: 'Cloud account',
    guestLeft: '{n} days left. Sign up to sync your local data to the cloud.',
    upgrade: 'Upgrade to cloud account', upgradeTip: 'Keep all local mistakes and progress; they sync to cloud after sign-up.',
    profile: 'Profile', profileDefault: 'Learner', bound: 'Linked account',
    email: 'Email', phone: 'Phone', unbound: 'No email or phone linked',
    close: 'Close',
  },
};

function uiLang() {
  try { return localStorage.getItem('cuoti:studio:lang:v1') || localStorage.getItem('cuoti:lang') || 'zh'; }
  catch (e) { return 'zh'; }
}
function isZhUi() { return uiLang().indexOf('zh') === 0; }
function localize(raw) {
  try { return translateText(raw); } catch (e) { return raw; }
}
// 简体中文用中文文案，繁体中文转繁；其余语种统一用完整英文基准，避免词级替换把句子翻成中英混排
function t(key) {
  const table = isZhUi() ? COPY.zh : COPY.en;
  const raw = table && table[key] != null ? table[key] : (COPY.en[key] != null ? COPY.en[key] : (COPY.zh[key] || key));
  return uiLang() === 'zh-Hant' ? localize(raw) : raw;
}
function sep() { return isZhUi() ? '：' : ': '; }
function dateLocale() {
  const l = uiLang();
  return ({ zh: 'zh-CN', 'zh-Hant': 'zh-TW', en: 'en-US', es: 'es-ES', fr: 'fr-FR', de: 'de-DE', it: 'it-IT', ru: 'ru-RU', id: 'id-ID' })[l] || 'en-US';
}
function errText(e, fallbackKey) {
  try {
    const fb = t(fallbackKey || 'opFail');
    return localize(friendlyError(e, fb));
  } catch (err) {
    const raw = (e && e.message) || '';
    return localize(raw || t('opFail'));
  }
}

let layer = null;
let lastState = null;
let manualBusy = false;

// 云朵图标：已登录是完整云，未登录/云组件不可用是「云朵加叉」，同步中旁边转圆圈箭头
const CLOUD_IC = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M17.5 19a4.5 4.5 0 0 0 .5-8.97A6 6 0 0 0 6.2 11.3 3.8 3.8 0 0 0 6.5 19h11z"/></svg>';
const CLOUD_OFF_IC = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M17.5 19a4.5 4.5 0 0 0 .5-8.97A6 6 0 0 0 6.2 11.3 3.8 3.8 0 0 0 6.5 19h11z"/><path d="M3 3l18 18"/></svg>';
const SPIN_IC = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 3v6h-6"/></svg>';

function maskAccount(user) {
  if (!user) return '';
  const raw = user.phone || user.email || user.name || '';
  const s = String(raw);
  if (/^\+?\d{6,}$/.test(s)) return s.slice(0, 3) + '****' + s.slice(-4);
  if (s.includes('@')) {
    const [a, b] = s.split('@');
    return a.slice(0, 2) + '***@' + b;
  }
  return s.slice(0, 12);
}

function maskEmailOnly(raw) {
  const s = String(raw || '');
  if (!s.includes('@')) return s;
  const [a, b] = s.split('@');
  return a.slice(0, 2) + '***@' + b;
}

function maskPhoneOnly(raw) {
  const s = String(raw || '');
  return /^\+?\d{6,}$/.test(s) ? s.slice(0, 3) + '****' + s.slice(-4) : s;
}

function bindingsLine() {
  const id = readIdentity() || {};
  const parts = [];
  if (id.cloudEmail) parts.push(t('email') + ' ' + maskEmailOnly(id.cloudEmail));
  if (id.cloudPhone) parts.push(t('phone') + ' ' + maskPhoneOnly(id.cloudPhone));
  return parts.join(' · ') || t('unbound');
}

function fmtTime(ts) {
  if (!ts) return t('never');
  try { return new Date(ts).toLocaleString(dateLocale(), { hour12: false }); }
  catch (e) { return t('never'); }
}

function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function injectButton() {
  const bar = document.querySelector('.st-account-bar');
  if (!bar || bar.querySelector('[data-cloud-open]')) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'st-cloud-btn';
  btn.setAttribute('data-cloud-open', '');
  btn.setAttribute('data-no-i18n', '');
  btn.setAttribute('aria-label', t('btnOff'));
  btn.setAttribute('title', t('btnOff'));
  btn.innerHTML = '<span class="st-cloud-ic" data-cloud-ic data-cloud-ic-state="off">' + CLOUD_OFF_IC + '</span>' +
    '<i class="st-cloud-dot"></i><span class="st-cloud-spin" aria-hidden="true">' + SPIN_IC + '</span>';
  const settings = bar.querySelector('.st-settings-btn');
  if (settings) bar.insertBefore(btn, settings);
  else bar.appendChild(btn);
  btn.addEventListener('click', onCloudButtonClick);
}

function liveState(extra) {
  const base = lastState ? Object.assign({}, lastState) : { syncing: false };
  return Object.assign(base, {
    session: getSession(),
    dirty: isDirty(),
    meta: readMeta(),
    identity: readIdentity(),
  }, extra || {});
}

// 无账户/云不可用：点一下唤起登录小窗口；已登录：点一下立即自动备份，转圈直到完成
async function onCloudButtonClick() {
  if (!getSession()) {
    if (!cloudAvailable()) { toast(t('unavailable')); return; }
    openUpgradeGate();
    return;
  }
  if (manualBusy) return;
  if (!cloudAvailable()) { toast(t('unavailable')); return; }
  manualBusy = true;
  paintButton(liveState({ syncing: true }));
  const started = Date.now();
  try {
    const res = await syncNow('manual');
    if (res && res.skipped) { toast(getSession() ? t('syncBusy') : t('notSignedIn')); return; }
    // 让转圈至少转几圈再停，避免瞬间完成只闪一下
    const left = 700 - (Date.now() - started);
    if (left > 0) await new Promise((r) => setTimeout(r, left));
    toast(t('syncOk'));
  } catch (e) {
    toast(errText(e, 'syncFail'));
  } finally {
    manualBusy = false;
    paintButton(liveState());
  }
}

function paintButton(state) {
  const btn = document.querySelector('[data-cloud-open]');
  if (!btn) return;
  const signed = Boolean(state.session);
  const busy = Boolean(state.syncing || manualBusy);
  // 仅在图标状态真正变化时替换 DOM：initCloudUI 的 MutationObserver 监听 childList，
  // 无条件重写 innerHTML 会自激触发 ensure → paintButton 死循环卡死主线程。
  const ic = btn.querySelector('[data-cloud-ic]');
  const icState = signed ? 'on' : 'off';
  if (ic && ic.getAttribute('data-cloud-ic-state') !== icState) {
    ic.innerHTML = signed ? CLOUD_IC : CLOUD_OFF_IC;
    ic.setAttribute('data-cloud-ic-state', icState);
  }
  let label;
  if (!cloudAvailable()) label = t('btn');
  else if (busy) label = t('btnBusy');
  else if (!signed) label = t('btnOff');
  else if (state.meta && state.meta.lastError) label = t('btnError');
  else if (state.dirty) label = t('btnDirty');
  else label = t('btnOn');
  if (btn.getAttribute('aria-label') !== label) btn.setAttribute('aria-label', label);
  if (btn.getAttribute('title') !== label) btn.setAttribute('title', label);
  btn.classList.toggle('is-on', signed);
  btn.classList.toggle('is-off', !signed);
  btn.classList.toggle('is-busy', busy);
  btn.classList.toggle('is-error', Boolean(signed && state.meta && state.meta.lastError));
}

function frameHtml() {
  return '<div class="st-set-backdrop" data-cloud-close></div>' +
    '<div class="st-set-sheet st-cloud-sheet" role="dialog" aria-modal="true" aria-label="' + t('title') + '" data-no-i18n>' +
      '<div class="st-set-head">' +
        '<div class="st-set-title"><h2>' + t('title') + '</h2></div>' +
        '<button class="st-set-close icon-btn" type="button" data-cloud-close aria-label="' + escapeHtml(t('close')) + '" title="' + escapeHtml(t('close')) + '">' +
          '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>' +
        '</button>' +
      '</div>' +
      '<div class="st-cloud-body" data-cloud-body></div>' +
    '</div>';
}

function modeRow(state) {
  const id = state.identity || readIdentity();
  const mode = id ? id.mode : 'local';
  const label = mode === 'cloud' ? t('cloudMode') : mode === 'guest' ? t('guestMode') : t('localMode');
  const extra = mode === 'guest' && guestDaysLeft() > 0 ? '<div class="st-cloud-note">' + t('guestLeft').replace('{n}', String(guestDaysLeft())) + '</div>' : '';
  return '<div class="st-cloud-user"><span class="st-cloud-badge">' + escapeHtml(label) + '</span>' +
    (state.session ? '<b>' + escapeHtml(maskAccount(state.session.user) || 'WorkBuddy') + '</b>' : '') + '</div>' + extra;
}

function statusText(state) {
  const meta = state.meta || {};
  if (state.syncing) return t('syncing');
  if (meta.lastError) return localize(String(meta.lastError));
  return state.dirty ? t('dirty') : t('synced');
}

function signedHtml(state) {
  const meta = state.meta || {};
  const hasError = Boolean(meta.lastError) && !state.syncing;
  const prof = loadProfile();
  return '<div class="st-cloud-pane">' +
    modeRow(state) +
    '<p class="st-cloud-lead">' + t('intro') + '</p>' +
    '<div class="st-cloud-meta">' + escapeHtml(t('profile') + sep() + (prof.name || t('profileDefault'))) + '</div>' +
    '<div class="st-cloud-meta">' + escapeHtml(t('bound') + sep() + bindingsLine()) + '</div>' +
    '<div class="st-cloud-status' + (hasError ? ' is-error' : '') + '">' + escapeHtml(statusText(state)) + '</div>' +
    '<div class="st-cloud-meta" data-cloud-last>' + escapeHtml(t('lastSync') + sep() + fmtTime(meta.lastPushAt)) + '</div>' +
    '<div class="st-cloud-actions">' +
      '<button class="btn primary" type="button" data-cloud-sync' + (state.syncing ? ' disabled' : '') + '>' + t('syncNow') + '</button>' +
      '<button class="btn" type="button" data-cloud-pull' + (state.syncing ? ' disabled' : '') + '>' + t('pull') + '</button>' +
      '<button class="btn" type="button" data-cloud-signout>' + t('signOut') + '</button>' +
    '</div>' +
    '<p class="st-cloud-note">' + t('manage') + '</p>' +
  '</div>';
}

function unsignedHtml(state) {
  if (!cloudAvailable()) return '<div class="st-cloud-pane"><p class="st-cloud-note is-error">' + t('unavailable') + '</p></div>';
  return '<div class="st-cloud-pane">' +
    modeRow(state) +
    '<p class="st-cloud-lead">' + t('upgradeTip') + '</p>' +
    '<button class="btn primary st-cloud-submit" type="button" data-cloud-upgrade>' + t('upgrade') + '</button>' +
    '<p class="st-cloud-note">' + t('manage') + '</p>' +
  '</div>';
}

function renderBody(state) {
  const body = layer && layer.querySelector('[data-cloud-body]');
  if (!body) return;
  body.innerHTML = state.session ? signedHtml(state) : unsignedHtml(state);
  bindSheet(state);
}

function openCloudSheet() {
  if (layer) { closeCloudSheet(); return; }
  // 未登录直接唤起「设置同款小窗口」，复用同一套注册/登录表单，不整屏包住学习主界面
  if (!getSession()) {
    if (!cloudAvailable()) { toast(t('unavailable')); return; }
    openUpgradeGate();
    return;
  }
  const other = document.querySelector('.st-set-layer.is-open');
  if (other) other.classList.remove('is-open');
  layer = document.createElement('div');
  layer.className = 'st-set-layer st-cloud-layer';
  layer.setAttribute('data-no-i18n', '');
  layer.innerHTML = frameHtml();
  document.body.appendChild(layer);
  requestAnimationFrame(() => layer && layer.classList.add('is-open'));
  layer.addEventListener('click', (e) => {
    if (e.target.closest('[data-cloud-close]')) closeCloudSheet();
  });
  renderBody(liveState());
}

function closeCloudSheet() {
  if (!layer) return;
  const el = layer;
  layer = null;
  el.classList.remove('is-open');
  el.classList.add('is-closing');
  setTimeout(() => el.remove(), 140);
}

function bindSheet(state) {
  if (!layer) return;
  const up = layer.querySelector('[data-cloud-upgrade]');
  if (up) up.addEventListener('click', () => { closeCloudSheet(); openUpgradeGate(); });
  const sync = layer.querySelector('[data-cloud-sync]');
  if (sync) sync.addEventListener('click', async () => {
    sync.disabled = true;
    try {
      const r = await syncNow('manual');
      toast(r && r.skipped ? (getSession() ? t('syncBusy') : t('notSignedIn')) : t('syncOk'));
    } catch (e) { toast(errText(e, 'syncFail')); }
    finally { const b = layer && layer.querySelector('[data-cloud-sync]'); if (b) b.disabled = false; }
  });
  const pull = layer.querySelector('[data-cloud-pull]');
  if (pull) pull.addEventListener('click', async () => {
    pull.disabled = true;
    try {
      let r;
      try { r = await pullAndMerge(); }
      catch (e) { toast(errText(e, 'pullFail')); return; }
      toast(r && r.pulled ? t('pullOk') : t('never'));
      try { await syncNow('after-pull'); } catch (e) { /* 失败已写入状态并在面板显示 */ }
    } finally { const b = layer && layer.querySelector('[data-cloud-pull]'); if (b) b.disabled = false; }
  });
  const out = layer.querySelector('[data-cloud-signout]');
  if (out) out.addEventListener('click', async () => {
    out.disabled = true;
    try { await signOut(); toast(t('signOutOk')); closeCloudSheet(); }
    catch (e) { toast(errText(e, 'signOutFail')); out.disabled = false; }
  });
}

onCloudState((state) => {
  lastState = state;
  paintButton(state);
  if (layer) {
    const wasSigned = Boolean(layer.querySelector('[data-cloud-signout]'));
    const isSigned = Boolean(state.session);
    if (wasSigned !== isSigned) {
      renderBody(state);
    } else if (isSigned) {
      const st = layer.querySelector('.st-cloud-status');
      const meta = layer.querySelector('[data-cloud-last]');
      if (st) {
        st.textContent = statusText(state);
        st.classList.toggle('is-error', Boolean(state.meta && state.meta.lastError) && !state.syncing);
      }
      if (meta) meta.textContent = t('lastSync') + sep() + fmtTime(state.meta && state.meta.lastPushAt);
      const sb = layer.querySelector('[data-cloud-sync]');
      const pb = layer.querySelector('[data-cloud-pull]');
      if (sb) sb.disabled = state.syncing;
      if (pb) pb.disabled = state.syncing;
    }
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && layer) closeCloudSheet();
});

// 云资料从云端加载后，刷新侧栏账户栏与设置面板的昵称/头像
document.addEventListener('cuoti:profile-changed', () => {
  try {
    if (window.__studioRefreshAccountFooter) window.__studioRefreshAccountFooter();
    if (window.__studioSyncAccountPane) window.__studioSyncAccountPane();
  } catch (e) { /* ignore */ }
});

// 设置页「升级为云端账户」入口触发
document.addEventListener('cuoti:open-cloud', () => {
  if (getSession()) openCloudSheet();
  else if (cloudAvailable()) openUpgradeGate();
  else toast(t('unavailable'));
});

function openUpgradeGate() {
  if (typeof window.__studioOpenGate === 'function') window.__studioOpenGate({ tab: 'pwd', modal: true });
  else toast(t('unavailable'));
}

export async function initCloudUI() {
  installDirtyHook();
  injectButton();
  paintButton(liveState());
  initCloud().catch(() => { /* 错误已由 cloud.js 记入 meta 并显示 */ });
  setTimeout(() => { injectButton(); }, 600);
  // 门禁放行后侧栏才挂载：监听 DOM 变化，一旦 .st-account-bar 出现就立即注入并重绘状态
  const ensure = () => {
    if (!document.querySelector('.st-account-bar')) return;
    injectButton();
    paintButton(liveState());
  };
  document.addEventListener('cuoti:gate-passed', ensure);
  // 切换界面语言后：重绘侧栏云按钮提示与已打开的云端面板，避免停留在旧语种
  document.addEventListener('cuoti:lang-changed', () => {
    paintButton(liveState());
    if (layer) renderBody(liveState());
  });
  if (typeof MutationObserver === 'function') {
    const obs = new MutationObserver(ensure);
    obs.observe(document.body, { childList: true, subtree: true });
  }
  setTimeout(ensure, 1500);
}
