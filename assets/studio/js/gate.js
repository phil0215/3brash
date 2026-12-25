// 三把刷 · 首屏身份门禁（打开网址第一个界面：注册 / 本地用户 / 游客体验）
// 视觉完全沿用现有设计变量与浮层骨架，不新增配色、不改模板。
import {
  cloudAvailable, initCloud, getSession, readMeta,
  readIdentity, guestDaysLeft, guestExpired, chooseLocal, startGuest,
  sendPhoneCode, verifyPhoneCode, signInWithPassword, startWechatLogin,
  syncNow, loadProfileFromCloud, passwordRules, passwordValid,
} from './cloud.js';
import { hasLocalData } from './store.js';
import { toast } from './ui.js';

const COPY = {
  zh: {
    brand: '三把刷', sub: '错题本 · 刷题 · 学习报告',
    lead: '选择使用方式，开始你的学习。错题与记录默认只保存在这台设备上。',
    hasLocal: '检测到本机已有错题与学习记录：选择「本地用户」即可原样继续，之后可在设置里升级为云端账户，数据不会丢。',
    tabRegister: '注册账户', tabPwd: '密码登录', tabCode: '验证码登录',
    phone: '手机号', phonePh: '请输入 11 位手机号', code: '验证码', codePh: '请输入验证码',
    password: '设置密码', passwordPh: '含大小写字母与数字，至少 6 位', pwdLogin: '密码', pwdLoginPh: '请输入密码',
    confirm: '确认密码', confirmPh: '再输入一次密码',
    pwdRuleTitle: '密码标准（必选：大小写字母 + 数字；符号可选）',
    ruleLen: '至少 6 位', ruleUpper: '大写字母 (A–Z)', ruleLower: '小写字母 (a–z)',
    ruleDigit: '数字 (0–9)', ruleSymbol: '符号（可选）',
    getCode: '获取验证码', resend: '重新发送',
    regSubmit: '注册并同步', pwdSubmit: '登录并同步', codeSubmit: '登录并同步',
    wechat: '微信登录',
    wrongPhone: '请输入正确的 11 位手机号',
    needCode: '请先获取当前手机号的验证码',
    needPwd: '密码需包含大写字母、小写字母与数字，且不少于 6 位',
    pwdMismatch: '两次输入的密码不一致',
    needLoginPwd: '请输入密码',
    existingPhone: '该手机号已注册，可直接用密码或验证码登录',
    localTitle: '本地用户', localDesc: '不注册账户，错题与进度只存在这台电脑或平板上，随时可在设置里升级为云端账户。',
    guestTitle: '游客体验', guestDesc: '先试用 3 天，数据存在本机；到期后注册即可把这几天的内容同步上云。',
    forceLead: '免费体验已到期，注册账户后即可继续使用，本机已有的错题与记录会自动同步上云。',
    expiredTag: '本机有数据',
    unavailable: '云同步组件未能加载，暂时无法注册或登录。可先以本地用户继续，本机数据不受影响。',
    syncing: '正在同步本机数据…',
    regOk: '注册成功，正在把本机数据同步上云',
    loginOk: '登录成功，正在加载云端资料与错题',
    localOk: '已以本地用户进入，数据只存本机',
    guestOk: '已进入游客体验，3 天内数据存本机',
    back: '返回选择',
    manage: '密码由云端认证服务保管，个人信息与学习数据仅本人可见。',
  },
  en: {
    brand: 'Three Brushes', sub: 'Mistake book · Practice · Reports',
    lead: 'Choose how to start. Your mistakes and progress stay on this device by default.',
    hasLocal: 'Existing local data found: choose "Local user" to continue unchanged, and upgrade to a cloud account anytime in Settings.',
    tabRegister: 'Sign up', tabPwd: 'Password', tabCode: 'Code',
    phone: 'Phone', phonePh: '11-digit phone number', code: 'Code', codePh: 'Verification code',
    password: 'Create password', passwordPh: 'Uppercase, lowercase & number, 6+ chars', pwdLogin: 'Password', pwdLoginPh: 'Enter your password',
    confirm: 'Confirm password', confirmPh: 'Enter it again',
    pwdRuleTitle: 'Required: uppercase, lowercase & number. Symbols optional.',
    ruleLen: 'At least 6 characters', ruleUpper: 'Uppercase letter (A–Z)', ruleLower: 'Lowercase letter (a–z)',
    ruleDigit: 'Number (0–9)', ruleSymbol: 'Symbol (optional)',
    getCode: 'Get code', resend: 'Resend',
    regSubmit: 'Sign up & sync', pwdSubmit: 'Sign in & sync', codeSubmit: 'Sign in & sync',
    wechat: 'Sign in with WeChat',
    wrongPhone: 'Enter a valid 11-digit phone number',
    needCode: 'Get a code for this phone first',
    needPwd: 'Use uppercase, lowercase and a number (at least 6 characters)',
    pwdMismatch: 'Passwords do not match',
    needLoginPwd: 'Enter your password',
    existingPhone: 'This number is registered. Sign in with password or code.',
    localTitle: 'Local user', localDesc: 'No account. Data stays on this device only; upgrade in Settings anytime.',
    guestTitle: 'Guest trial', guestDesc: 'Try it for 3 days on this device, then sign up to sync everything to the cloud.',
    forceLead: 'Your trial has ended. Sign up to continue; local mistakes and progress will sync to your cloud account.',
    expiredTag: 'Local data',
    unavailable: 'Cloud sync could not load. You can continue as a local user; local data is safe.',
    syncing: 'Syncing local data…',
    regOk: 'Account created, syncing local data to cloud',
    loginOk: 'Signed in, loading your profile and data',
    localOk: 'Continuing as local user',
    guestOk: 'Guest trial started, data stays on this device for 3 days',
    back: 'Back to choices',
    manage: 'Your password is managed by the cloud auth service. Profile and study data are private to you.',
  },
};

function lang() {
  try {
    return localStorage.getItem('cuoti:studio:lang:v1') === 'en' || localStorage.getItem('cuoti:lang') === 'en' ? 'en' : 'zh';
  } catch (e) { return 'zh'; }
}
function t(key) { return (COPY[lang()] || COPY.zh)[key] || COPY.zh[key]; }
function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

let root = null;
let currentTab = 'register';
let countdown = 0;
let countdownTimer = null;
let passResolve = null;
let forced = false;
let hasLocal = false;

function ensureRoot() {
  if (root && root.isConnected) return root;
  root = document.getElementById('identityGate');
  if (!root) {
    root = document.createElement('div');
    root.className = 'st-gate';
    root.id = 'identityGate';
    root.setAttribute('data-no-i18n', '');
    document.body.appendChild(root);
  }
  return root;
}

function pass() {
  window.__GATE_ACTIVE__ = false;
  clearInterval(countdownTimer);
  countdown = 0;
  if (root) { root.hidden = true; }
  // 软件外壳在门禁之后才挂载，通知云朵按钮补注入
  document.dispatchEvent(new CustomEvent('cuoti:gate-passed'));
  const r = passResolve;
  passResolve = null;
  if (r) r();
}

function brandHtml() {
  return '<div class="st-gate-brand">' +
    '<div class="st-gate-mark" aria-hidden="true">刷</div>' +
    '<div><h1>' + t('brand') + '</h1><p>' + t('sub') + '</p></div>' +
  '</div>';
}

function tabsHtml() {
  return '<div class="st-gate-tabs" role="tablist">' +
    '<button class="st-gate-tab' + (currentTab === 'register' ? ' is-active' : '') + '" type="button" role="tab" aria-selected="' + (currentTab === 'register') + '" data-gate-tab="register">' + t('tabRegister') + '</button>' +
    '<button class="st-gate-tab' + (currentTab === 'pwd' ? ' is-active' : '') + '" type="button" role="tab" aria-selected="' + (currentTab === 'pwd') + '" data-gate-tab="pwd">' + t('tabPwd') + '</button>' +
    '<button class="st-gate-tab' + (currentTab === 'code' ? ' is-active' : '') + '" type="button" role="tab" aria-selected="' + (currentTab === 'code') + '" data-gate-tab="code">' + t('tabCode') + '</button>' +
  '</div>';
}

function formHtml() {
  if (!cloudAvailable()) return '<p class="st-gate-err">' + t('unavailable') + '</p>';
  const phone = '<label class="st-gate-field"><span>' + t('phone') + '</span>' +
    '<input type="tel" inputmode="numeric" autocomplete="tel" maxlength="11" data-gate-phone placeholder="' + t('phonePh') + '"></label>';
  const code = '<label class="st-gate-field"><span>' + t('code') + '</span>' +
    '<div class="st-gate-code-row"><input type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="8" data-gate-code placeholder="' + t('codePh') + '">' +
    '<button class="btn" type="button" data-gate-getcode>' + t('getCode') + '</button></div></label>';
  if (currentTab === 'register') {
    const ruleLabels = {
      len: t('ruleLen'), upper: t('ruleUpper'), lower: t('ruleLower'),
      digit: t('ruleDigit'), symbol: t('ruleSymbol'),
    };
    const rulesHtml = '<div class="st-gate-rules-wrap">' +
      '<div class="st-gate-rules-title">' + t('pwdRuleTitle') + '</div>' +
      '<div class="st-gate-rules" data-gate-rules role="list" aria-label="' + t('pwdRuleTitle') + '">' +
        passwordRules('').map((r) =>
          '<span class="st-gate-rule' + (r.required ? '' : ' is-optional') + '" data-rule="' + r.key + '" role="checkbox" aria-readonly="true" aria-checked="false">' +
            '<i class="st-gate-rule-mark" aria-hidden="true"></i><span>' + escapeHtml(ruleLabels[r.key] || r.label) + '</span></span>').join('') +
      '</div></div>';
    return '<form class="st-gate-form" data-gate-form novalidate>' + phone + code +
      '<label class="st-gate-field"><span>' + t('password') + '</span><input type="password" autocomplete="new-password" maxlength="64" data-gate-pwd placeholder="' + t('passwordPh') + '"></label>' +
      rulesHtml +
      '<label class="st-gate-field"><span>' + t('confirm') + '</span><input type="password" autocomplete="new-password" maxlength="64" data-gate-pwd2 placeholder="' + t('confirmPh') + '"></label>' +
      '<p class="st-gate-err" data-gate-err hidden></p>' +
      '<button class="btn primary st-gate-submit" type="submit" data-gate-submit>' + t('regSubmit') + '</button></form>' +
      '<div class="st-gate-divider"></div>' +
      '<button class="btn st-gate-wechat" type="button" data-gate-wechat>' + t('wechat') + '</button>';
  }
  if (currentTab === 'pwd') {
    return '<form class="st-gate-form" data-gate-form novalidate>' + phone +
      '<label class="st-gate-field"><span>' + t('pwdLogin') + '</span><input type="password" autocomplete="current-password" maxlength="64" data-gate-pwd placeholder="' + t('pwdLoginPh') + '"></label>' +
      '<p class="st-gate-err" data-gate-err hidden></p>' +
      '<button class="btn primary st-gate-submit" type="submit" data-gate-submit>' + t('pwdSubmit') + '</button></form>';
  }
  return '<form class="st-gate-form" data-gate-form novalidate>' + phone + code +
    '<p class="st-gate-err" data-gate-err hidden></p>' +
    '<button class="btn primary st-gate-submit" type="submit" data-gate-submit>' + t('codeSubmit') + '</button></form>';
}

function choicesHtml() {
  // 到期强制注册时隐藏本地/游客入口；但云组件不可用时给本地降级，绝不把用户锁在门外
  if (forced && cloudAvailable()) return '';
  const guestDays = guestDaysLeft();
  return '<div class="st-gate-divider"></div>' +
    '<div class="st-gate-choices">' +
      '<button class="st-gate-choice" type="button" data-gate-local>' +
        '<div><b>' + t('localTitle') + '</b><span>' + t('localDesc') + '</span></div>' +
        (hasLocal ? '<span class="st-gate-choice-tag">' + t('expiredTag') + '</span>' : '') +
      '</button>' +
      (!forced ? '<button class="st-gate-choice" type="button" data-gate-guest>' +
        '<div><b>' + t('guestTitle') + (guestDays > 0 && guestDays < 3 ? ' · ' + guestDays + 'd' : '') + '</b><span>' + t('guestDesc') + '</span></div>' +
      '</button>' : '') +
    '</div>';
}

function render() {
  const el = ensureRoot();
  el.hidden = false;
  const lead = forced ? t('forceLead') : t('lead');
  el.innerHTML = '<div class="st-gate-card">' +
    brandHtml() +
    '<p class="st-gate-lead">' + lead + '</p>' +
    (hasLocal && !forced ? '<div class="st-gate-local-note">' + t('hasLocal') + '</div>' : '') +
    tabsHtml() +
    formHtml() +
    choicesHtml() +
    '<p class="st-gate-note">' + t('manage') + '</p>' +
  '</div>';
  bind();
  paintPwdRules();
  const first = el.querySelector('[data-gate-phone]');
  if (first) { try { first.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
}

// 注册密码逐项实时反馈：达标的项点亮勾，未达标的保持未选；符号达成也点亮但不阻塞提交
function paintPwdRules() {
  const box = root && root.querySelector('[data-gate-rules]');
  const pwdEl = root && root.querySelector('[data-gate-pwd]');
  if (!box || !pwdEl) return;
  const rules = passwordRules(pwdEl.value);
  box.querySelectorAll('[data-rule]').forEach((li) => {
    const r = rules.find((x) => x.key === li.getAttribute('data-rule'));
    if (!r) return;
    li.classList.toggle('is-ok', r.ok);
    li.setAttribute('aria-checked', r.ok ? 'true' : 'false');
  });
}

function err(msg) {
  const p = root && root.querySelector('[data-gate-err]');
  if (p) { p.textContent = msg || ''; p.hidden = !msg; }
}

function submitBusy(busy, label) {
  const b = root && root.querySelector('[data-gate-submit]');
  if (!b) return;
  b.disabled = busy;
  if (label) b.textContent = label;
}

function phoneOf() {
  const el = root && root.querySelector('[data-gate-phone]');
  return el ? el.value.trim() : '';
}

function bind() {
  if (!root) return;
  root.querySelectorAll('[data-gate-tab]').forEach((tab) => {
    tab.addEventListener('click', () => {
      currentTab = tab.getAttribute('data-gate-tab');
      clearInterval(countdownTimer); countdown = 0;
      render();
    });
  });
  const form = root.querySelector('[data-gate-form]');
  const phoneEl = root.querySelector('[data-gate-phone]');
  const codeEl = root.querySelector('[data-gate-code]');
  const getBtn = root.querySelector('[data-gate-getcode]');
  if (phoneEl) phoneEl.addEventListener('input', () => err(''));
  const pwdEl = root.querySelector('[data-gate-pwd]');
  if (pwdEl && currentTab === 'register') pwdEl.addEventListener('input', () => { err(''); paintPwdRules(); });
  if (getBtn) {
    getBtn.addEventListener('click', async () => {
      const phone = phoneOf();
      if (!/^1\d{10}$/.test(phone)) { err(t('wrongPhone')); phoneEl.focus(); return; }
      err(''); getBtn.disabled = true;
      try {
        const r = await sendPhoneCode(phone);
        if (r && r.isExistingUser && currentTab === 'register') err(t('existingPhone'));
        countdown = 60;
        getBtn.textContent = countdown + 's';
        clearInterval(countdownTimer);
        countdownTimer = setInterval(() => {
          if (countdown <= 0) { clearInterval(countdownTimer); getBtn.disabled = false; getBtn.textContent = t('getCode'); }
          else { getBtn.disabled = true; getBtn.textContent = countdown + 's'; countdown--; }
        }, 1000);
        if (codeEl) codeEl.focus();
      } catch (e) {
        getBtn.disabled = false;
        err(e && e.message ? e.message : 'send-failed');
      }
    });
  }
  if (form) form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const phone = phoneOf();
    if (!/^1\d{10}$/.test(phone)) { err(t('wrongPhone')); return; }
    const code = codeEl ? codeEl.value.trim() : '';
    const pwdEl = root.querySelector('[data-gate-pwd]');
    const pwd = pwdEl ? pwdEl.value : '';
    if (currentTab === 'register') {
      if (!passwordValid(pwd)) { paintPwdRules(); err(t('needPwd')); if (pwdEl) pwdEl.focus(); return; }
      const pwd2 = root.querySelector('[data-gate-pwd2]');
      if (!pwd2 || pwd2.value !== pwd) { err(t('pwdMismatch')); return; }
    }
    if (currentTab === 'pwd' && !pwd) { err(t('needLoginPwd')); return; }
    if (currentTab !== 'pwd' && !code) { err(t('needCode')); return; }
    err(''); submitBusy(true, t('syncing'));
    try {
      if (currentTab === 'register') await verifyPhoneCode(phone, code, pwd);
      else if (currentTab === 'pwd') await signInWithPassword(phone, pwd);
      else await verifyPhoneCode(phone, code);
      const msg = currentTab === 'register' ? t('regOk') : t('loginOk');
      try { await loadProfileFromCloud(); } catch (e) { /* 资料表暂不可用不阻断 */ }
      try { await syncNow(currentTab === 'register' ? 'register' : 'sign-in'); } catch (e) { /* 同步失败会写入 meta 并在侧栏提示 */ }
      pass();
      toast(msg);
    } catch (e) {
      err(e && e.message ? e.message : 'auth-failed');
      submitBusy(false);
    }
  });
  const wx = root.querySelector('[data-gate-wechat]');
  if (wx) wx.addEventListener('click', async () => {
    wx.disabled = true;
    try { await startWechatLogin(); }
    catch (e) { err(e && e.message ? e.message : 'oauth-failed'); wx.disabled = false; }
  });
  const localBtn = root.querySelector('[data-gate-local]');
  if (localBtn) localBtn.addEventListener('click', () => {
    chooseLocal();
    pass();
    toast(t('localOk'));
  });
  const guestBtn = root.querySelector('[data-gate-guest]');
  if (guestBtn) guestBtn.addEventListener('click', () => {
    startGuest();
    pass();
    toast(t('guestOk'));
  });
}

// 供设置页「升级为云端账户」与游客到期时主动唤起
export function openGate(opts) {
  forced = Boolean(opts && opts.force);
  currentTab = (opts && opts.tab) || 'register';
  hasLocal = false;
  hasLocalData().then((v) => { hasLocal = Boolean(v); if (root && !root.hidden) render(); });
  render();
  return new Promise((resolve) => {
    const prev = passResolve;
    passResolve = () => { if (typeof prev === 'function') prev(); resolve(); };
  });
}

window.__studioOpenGate = openGate;

// app 启动前调用：决定是否需要门禁；返回 true 表示可以直接进入软件
export async function initGate() {
  window.__GATE_ACTIVE__ = true;
  try { await initCloud(); } catch (e) { /* 云组件不可用不阻断 */ }
  const id = readIdentity();
  const session = getSession();
  // 本地用户：直接放行
  if (id && id.mode === 'local') { pass(); return false; }
  // 云账户且会话有效：直接放行，后台同步
  if (id && id.mode === 'cloud' && session) {
    pass();
    try { await loadProfileFromCloud(); } catch (e) { /* ignore */ }
    try { await syncNow('sign-in'); } catch (e) { /* ignore */ }
    return false;
  }
  // 无身份记录（首次打开）或游客到期或云会话失效 → 门禁
  const expire = guestExpired();
  forced = expire || Boolean(id && id.mode === 'cloud');
  currentTab = forced ? 'pwd' : 'register';
  hasLocal = await hasLocalData();
  render();
  return new Promise((resolve) => {
    const prev = passResolve;
    passResolve = () => { if (typeof prev === 'function') prev(); resolve(false); };
  });
}
