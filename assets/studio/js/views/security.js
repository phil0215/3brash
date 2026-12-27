// 三把刷 · 设置「账户安全」：绑定信息、按需修改密码与账户安全加强（二次验证）
// 沿用现有主题变量与设置窗骨架，不新增配色、不改模板；所有操作即时生效，绝不删除本机或云端数据。
import {
  cloudAvailable, getSession, readIdentity, readMeta,
  syncBindingsFromSession, changePassword, signOut, syncNow,
  passwordRules, passwordValid, friendlyError, normalizePhone, normalizeEmail,
  getSecurityBoost, setSecurityBoost, sendSecondFactorCode, verifySecondFactorCode,
} from '../cloud.js';
import { escapeHtml } from '../store.js';
import { icon } from '../icons.js';
import { toast, confirmDialog } from '../ui.js';
import { getLang, isChineseLang, translateText, translateTree } from '../i18n.js';

function L(zh, en) { return isChineseLang() ? zh : en; }
function dateLocale() {
  const l = getLang();
  return ({ zh: 'zh-CN', 'zh-Hant': 'zh-TW', en: 'en-US', es: 'es-ES', fr: 'fr-FR', de: 'de-DE', it: 'it-IT', ru: 'ru-RU', id: 'id-ID' })[l] || 'en-US';
}
function lastSyncLabel(meta) {
  const m = meta || readMeta();
  if (!m.lastPushAt) return L('尚未同步', 'Never synced');
  try { return new Date(m.lastPushAt).toLocaleString(dateLocale(), { hour12: false }); }
  catch (e) { return new Date(m.lastPushAt).toLocaleString(); }
}

let host = null;
let busy = false;
let showPwdForm = false;
let boostOn = false;
let boostVerifyTarget = null; // 开关二次验证进行中：等待验证的目标状态（true 开启 / false 关闭），null 表示未展开
let sfCooldown = null;
let hydrateSeq = 0;
let activeHydrate = 0;
let hydratePromise = null;

function maskEmail(raw) {
  const s = String(raw || '');
  if (!s.includes('@')) return s;
  const [a, b] = s.split('@');
  return a.slice(0, 2) + '***@' + b;
}

function maskPhone(raw) {
  const s = String(raw || '');
  return /^\+?\d{6,}$/.test(s) ? s.slice(0, 3) + '****' + s.slice(-4) : s;
}

function bindingInfo() {
  const s = getSession();
  const u = s && s.user;
  const id = readIdentity() || {};
  const signedIn = Boolean(s);
  // 云账户身份以认证会话或本机身份状态为准：会话临时失效时仍识别为云账户，不误显示「升级」与「尚未设置密码」。
  const isCloud = signedIn || id.mode === 'cloud';
  // 退出云账户回到本地用户后不再展示上一个云账号的邮箱/手机/UID，避免把旧云端绑定误当成本地账户已绑定信息
  const email = normalizeEmail((u && u.email) || (isCloud ? id.cloudEmail : ''));
  const phoneRaw = (u && (u.phone || u.phone_number)) || (isCloud ? id.cloudPhone : '') || '';
  const phone = normalizePhone(phoneRaw) || phoneRaw;
  const uid = String((u && (u.id || u.sub)) || (isCloud ? id.cloudUid : '') || '');
  const method = isCloud ? (id.loginMethod || (email && !phone ? 'email' : phone && !email ? 'phone' : '')) : '';
  return { email, phone, uid, method, signedIn, isCloud };
}

function statusLine(label, value, bound) {
  return '<div class="sec-bind-row"><span>' + label + '</span>' +
    '<b class="sec-bind-val' + (bound ? ' is-bound' : '') + '"' + (bound ? ' data-no-i18n' : '') + '>' + escapeHtml(value) + '</b>' +
    '<span class="sec-bind-tag' + (bound ? ' is-bound' : '') + '">' + (bound ? '已绑定' : '未绑定') + '</span></div>';
}

function bindingsHtml() {
  const b = bindingInfo();
  const id = readIdentity() || {};
  const mode = b.isCloud ? 'cloud' : (id.mode || 'local');
  const modeLabel = mode === 'cloud' ? '云账户' : mode === 'guest' ? '游客体验' : '本地用户';
  const methodLabel = b.method === 'email' ? '邮箱' : b.method === 'phone' ? '手机号'
    : b.method === 'wechat' ? '微信扫码' : b.method === 'workbuddy' ? 'WorkBuddy 授权'
    : b.isCloud ? '云端授权' : '—';
  const pwdAction = b.isCloud
    ? '<button class="btn sm sec-inline-btn" type="button" data-sec-pwd-open>' + L('修改密码', 'Change password') + '</button>'
    : '';
  const rows = [
    statusLine('绑定邮箱', b.email ? maskEmail(b.email) : '还没有绑定邮箱', Boolean(b.email)),
    statusLine('绑定手机', b.phone ? maskPhone(b.phone) : '还没有绑定手机', Boolean(b.phone)),
  ].join('');
  return '<div class="sec-hero">' +
      '<span class="sec-mode-badge">' + modeLabel + '</span>' +
      (b.isCloud ? '<span class="sec-hero-meta">登录方式：' + methodLabel + '</span>' : '') +
    '</div>' +
    '<div class="sec-bind-list">' + rows +
      '<div class="sec-bind-row"><span>登录密码</span><b class="sec-bind-val' + (b.isCloud ? ' is-bound' : '') + '">' + (b.isCloud ? '已设置 · 认证服务保管' : '尚未设置') + '</b>' + pwdAction + '</div>' +
      (b.uid ? '<div class="sec-bind-row"><span>账户标识</span><b class="sec-bind-val mono" data-no-i18n>' + escapeHtml(b.uid.length > 12 ? b.uid.slice(0, 8) + '…' + b.uid.slice(-4) : b.uid) + '</b></div>' : '') +
    '</div>' +
    '';
}

function rulesHtml() {
  const labels = {
    len: '至少 6 位', upper: '大写字母 (A–Z)', lower: '小写字母 (a–z)',
    digit: '数字 (0–9)', symbol: '符号（可选）',
  };
  return '<div class="st-gate-rules-wrap">' +
    '<div class="st-gate-rules-title">新密码标准（必选：大小写字母 + 数字；符号可选）</div>' +
    '<div class="st-gate-rules" data-sec-rules role="list">' +
      passwordRules('').map((r) =>
        '<span class="st-gate-rule' + (r.required ? '' : ' is-optional') + '" data-rule="' + r.key + '" role="checkbox" aria-readonly="true" aria-checked="false">' +
          '<i class="st-gate-rule-mark" aria-hidden="true"></i><span>' + escapeHtml(labels[r.key] || r.label) + '</span></span>').join('') +
    '</div></div>';
}

function pwdInput(label, attr, autocomplete) {
  return '<label class="st-gate-field"><span>' + label + '</span>' +
    '<span class="st-gate-pwd-wrap"><input type="password" autocomplete="' + autocomplete + '" maxlength="64" ' + attr + '>' +
    '<button class="st-gate-eye" type="button" data-sec-eye tabindex="-1" aria-label="' + L('显示', 'Show') + '" title="' + L('显示', 'Show') + '">' + icon('eye') + '</button></span></label>';
}

function secondFactorHtml() {
  return '<div class="sec-sf">' +
    '<div class="sec-hint">' + L('已开启「账户安全加强」：请先验证绑定的邮箱或手机号，再修改密码。', 'Security boost is on: verify your bound email or phone before changing your password.') + '</div>' +
    '<label class="st-gate-field"><span>' + L('绑定邮箱 / 手机', 'Bound email / phone') + '</span>' +
      '<div class="st-gate-code-row"><input type="text" autocomplete="username" spellcheck="false" maxlength="254" data-sec-sf-account placeholder="' + L('已绑定的邮箱或手机号', 'Bound email or phone') + '">' +
      '<button class="btn" type="button" data-sec-sf-getcode>' + L('获取验证码', 'Get code') + '</button></div></label>' +
    '<label class="st-gate-field"><span>' + L('验证码', 'Verification code') + '</span>' +
      '<input type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="8" data-sec-sf-code placeholder="' + L('请输入验证码', 'Enter code') + '"></label>' +
  '</div>';
}

function pwdFormHtml() {
  return '<section class="sec-section sec-pwd-form" aria-label="修改密码">' +
    '<div class="sec-form-head"><h4 class="acct-sec-title">' + L('修改密码', 'Change password') + '</h4>' +
      '<button class="btn sm sec-inline-btn" type="button" data-sec-pwd-close>' + L('收起', 'Close') + '</button></div>' +
    '<div class="sec-form">' +
      pwdInput('当前密码', 'data-sec-old', 'current-password') +
      pwdInput('新密码', 'data-sec-new', 'new-password') +
      rulesHtml() +
      pwdInput('确认新密码', 'data-sec-new2', 'new-password') +
      (boostOn ? secondFactorHtml() : '') +
      '<p class="st-gate-err" data-sec-err hidden></p>' +
      '<button class="btn primary" type="button" data-sec-pwd-submit>' + L('更新密码', 'Update password') + '</button>' +
    '</div>' +
    '<p class="sec-hint">' + L('忘记密码时，可在登录页点「忘记密码」，用已绑定的邮箱获取验证码重置。', 'If you forgot your password, use "Forgot password" on the sign-in page to reset with your bound email.') + '</p>' +
  '</section>';
}

function headerHtml() {
  const infoLabel = L('账户与数据安全说明', 'Account & data security');
  return '<h3 class="st-set-pane-title">账户安全</h3>' +
    '<div class="set-sec-label set-sec-head"><span>' + L('账户与数据安全', 'Account & data security') + '</span>' +
      '<button type="button" class="info-dot" data-info-doc="security" aria-label="' + escapeHtml(infoLabel) + '" title="' + escapeHtml(infoLabel) + '">' + icon('exclaim') + '</button></div>' +
    '<div class="sec-pane" data-sec-bindings>' + bindingsHtml() + '</div>';
}

function boostHtml() {
  return '<section class="sec-section" aria-label="账户安全加强">' +
    '<div class="sec-boost-row">' +
      '<div class="sec-boost-copy"><h4 class="acct-sec-title">' + L('账户安全加强', 'Security boost') + '</h4>' +
        '<p class="sec-hint">' + L('开启后，改密与新设备登录需验证码。', 'When on, password changes and new-device sign-in require a code.') + '</p></div>' +
      '<button class="sec-switch' + (boostOn ? ' is-on' : '') + '" type="button" role="switch" aria-checked="' + boostOn + '" data-sec-boost aria-label="' + L('账户安全加强', 'Security boost') + '"><span></span></button>' +
    '</div>' +
    (boostVerifyTarget !== null ? boostVerifyHtml() : '') +
  '</section>';
}

// 开启或关闭「账户安全加强」都需先验证当前账户（向已绑定邮箱/手机发验证码并校验 uid 归属），
// 验证通过后才真正切换开关；未通过或取消时开关维持原状。
function boostVerifyHtml() {
  const targetOn = boostVerifyTarget;
  const actZh = targetOn ? '开启' : '关闭';
  const actEn = targetOn ? 'enable' : 'disable';
  const act = L(actZh, actEn);
  return '<div class="sec-sf sec-boost-verify">' +
    '<div class="sec-hint">' + (isChineseLang()
      ? actZh + '「账户安全加强」前需验证当前账户：填写已绑定的邮箱或手机号获取验证码。'
      : 'Verify your account before you ' + actEn + ' security boost: enter your bound email or phone to get a code.') + '</div>' +
    '<label class="st-gate-field"><span>' + L('绑定邮箱 / 手机', 'Bound email / phone') + '</span>' +
      '<div class="st-gate-code-row"><input type="text" autocomplete="username" spellcheck="false" maxlength="254" data-sec-bv-account placeholder="' + L('已绑定的邮箱或手机号', 'Bound email or phone') + '">' +
      '<button class="btn" type="button" data-sec-bv-getcode>' + L('获取验证码', 'Get code') + '</button></div></label>' +
    '<label class="st-gate-field"><span>' + L('验证码', 'Verification code') + '</span>' +
      '<input type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="8" data-sec-bv-code placeholder="' + L('请输入验证码', 'Enter code') + '"></label>' +
    '<p class="st-gate-err" data-sec-bv-err hidden></p>' +
    '<div class="sec-actions">' +
      '<button class="btn primary" type="button" data-sec-bv-confirm>' + L('验证并' + act, 'Verify & ' + (targetOn ? 'enable' : 'disable')) + '</button>' +
      '<button class="btn" type="button" data-sec-bv-cancel>' + L('取消', 'Cancel') + '</button>' +
    '</div>' +
  '</div>';
}

function metaBlockHtml(meta) {
  const m = meta || {};
  return '<div class="sec-meta">' + L('上次同步：', 'Last sync: ') + '<span data-sec-last>' + escapeHtml(lastSyncLabel(m)) + '</span></div>' +
    '<div class="sec-meta is-error" data-sec-meta-error' + (m.lastError ? '' : ' hidden') + '>' + L('同步提示：', 'Sync note: ') + '<span data-sec-meta-error-text>' + escapeHtml(m.lastError || '') + '</span></div>';
}

function signedActionsHtml() {
  const meta = readMeta();
  const sessionOk = Boolean(getSession());
  const reloginBar = sessionOk ? '' :
    '<section class="sec-section" aria-label="恢复登录">' +
      '<h4 class="acct-sec-title">' + L('登录状态已失效', 'Session expired') + '</h4>' +
      '<p class="sec-hint">' + L('登录已过期，请重新登录；本机数据不受影响。', 'Session expired. Sign in again; local data is untouched.') + '</p>' +
      '<div class="sec-actions"><button class="btn sm primary" type="button" data-sec-relogin>' + L('重新登录', 'Sign in again') + '</button></div>' +
    '</section>';
  return reloginBar +
    (showPwdForm ? pwdFormHtml() : '') +
    boostHtml() +
    '<section class="sec-section" aria-label="同步与安全操作">' +
      '<h4 class="acct-sec-title">同步与安全操作</h4>' +
      metaBlockHtml(meta) +
      '<div class="sec-actions">' +
        '<button class="btn sm" type="button" data-sec-sync>' + icon('refresh', 'sm') + '<span>立即同步</span></button>' +
        '<button class="btn sm" type="button" data-sec-refresh>' + icon('shield', 'sm') + '<span>刷新绑定状态</span></button>' +
        '<button class="btn sm danger" type="button" data-sec-signout>' + icon('logout', 'sm') + '<span>退出云账户</span></button>' +
      '</div>' +
    '</section>';
}

function unsignedActionsHtml() {
  return '<section class="sec-section" aria-label="升级为云端账户">' +
      '<h4 class="acct-sec-title">启用云端账户</h4>' +
      '<div class="sec-actions">' +
        '<button class="btn primary" type="button" data-sec-upgrade' + (cloudAvailable() ? '' : ' disabled') + '>' + icon('user', 'sm') + '<span>升级为云端账户</span></button>' +
      '</div>' +
    '</section>';
}

export function securityPaneHtml() {
  const isCloud = bindingInfo().isCloud;
  return '<div class="st-set-pane st-set-pane-security" role="tabpanel" id="st-set-panel-security" aria-labelledby="st-set-tab-security">' +
    headerHtml() +
    (isCloud ? signedActionsHtml() : unsignedActionsHtml()) +
  '</div>';
}

export function attachSecurityPane(el) {
  host = el || null;
  hydrateSeq += 1;
  activeHydrate = 0;
  hydratePromise = null;
}
export function detachSecurityPane() {
  host = null;
  busy = false;
  showPwdForm = false;
  boostVerifyTarget = null;
  hydrateSeq += 1;
  activeHydrate = 0;
  hydratePromise = null;
  if (sfCooldown) { clearInterval(sfCooldown); sfCooldown = null; }
}

function paintBindings() {
  if (!host || !host.isConnected) return;
  const box = host.querySelector('[data-sec-bindings]');
  if (box) {
    box.innerHTML = bindingsHtml();
    if (getLang() !== 'zh') translateTree(box);
  }
}

// 同步状态变化时只原地刷新「上次同步/同步提示」两行，不重绘整个安全面板、不抢输入焦点
export function refreshSecurityMetaDom() {
  if (!host || !host.isConnected) return;
  const meta = readMeta();
  const lastEl = host.querySelector('[data-sec-last]');
  if (lastEl) lastEl.textContent = lastSyncLabel(meta);
  const errEl = host.querySelector('[data-sec-meta-error]');
  const errTxt = host.querySelector('[data-sec-meta-error-text]');
  const hasErr = Boolean(meta.lastError);
  if (errEl) errEl.hidden = !hasErr;
  if (errTxt) errTxt.textContent = hasErr ? translateText(String(meta.lastError)) : '';
}

function paintRules() {
  if (!host || !host.isConnected) return;
  const box = host.querySelector('[data-sec-rules]');
  const input = host.querySelector('[data-sec-new]');
  if (!box || !input) return;
  const rules = passwordRules(input.value);
  box.querySelectorAll('[data-rule]').forEach((li) => {
    const r = rules.find((x) => x.key === li.getAttribute('data-rule'));
    if (!r) return;
    li.classList.toggle('is-ok', r.ok);
    li.setAttribute('aria-checked', r.ok ? 'true' : 'false');
  });
}

function secErr(msg) {
  const p = host && host.querySelector('[data-sec-err]');
  if (p) { p.textContent = msg || ''; p.hidden = !msg; }
}
function bvErr(msg) {
  const p = host && host.querySelector('[data-sec-bv-err]');
  if (p) { p.textContent = msg || ''; p.hidden = !msg; }
}

export async function hydrateSecurityPane(opts) {
  const options = opts || {};
  const hostEl = host;
  if (!hostEl || !hostEl.isConnected) return { ok: false, stale: true };
  // 防重入：本函数拉取绑定信息会派发 cuoti:auth-bindings，监听方再次调用时直接复用同一 Promise，
  // 否则会形成无限微任务循环把主线程卡死（设置「账户安全」标签点开的真实故障）。
  if (activeHydrate) return hydratePromise || { ok: false, busy: true };
  const seq = ++hydrateSeq;
  activeHydrate = seq;
  const beforeSession = Boolean(getSession());
  const beforeBind = JSON.stringify(bindingInfo());
  const beforeBoost = boostOn;
  let syncOk = false, boostOk = false;
  const run = (async () => {
  try {
    const canNet = Boolean(beforeSession && cloudAvailable());
    if (!options.skipSync && canNet) {
      try { await syncBindingsFromSession({ strict: true }); syncOk = true; }
      catch (e) { syncOk = false; }
    } else {
      syncOk = canNet;
    }
    if (seq !== hydrateSeq || host !== hostEl || !hostEl.isConnected) return { ok: false, stale: true };
    if (canNet) {
      try {
        const fetchedBoost = Boolean(await getSecurityBoost());
        // 拉取期间用户若已手动切换开关（或切换请求/验证流程尚在进行），以用户刚操作为准，不被旧查询结果覆盖
        if (!busy && boostVerifyTarget === null && boostOn === beforeBoost) boostOn = fetchedBoost;
        boostOk = true;
      } catch (e) { boostOk = false; }
    } else {
      boostOk = false;
    }
    if (seq !== hydrateSeq || host !== hostEl || !hostEl.isConnected) return { ok: false, stale: true };
    const afterSession = Boolean(getSession());
    const afterBind = JSON.stringify(bindingInfo());
    const structural = beforeSession !== afterSession || beforeBind !== afterBind;
    const changed = structural || beforeBoost !== boostOn;
    // 会话/绑定发生变化时重绘整个面板；仅「安全加强」开关状态变化时原地同步开关与二次验证区，
    // 不重绘整个面板，避免打断正在输入的改密表单（不丢用户已填内容）
    if (structural) {
      hostEl.innerHTML = securityPaneHtml();
      if (getLang() !== 'zh') translateTree(hostEl);
    } else {
      if (beforeBoost !== boostOn) {
        const sw = hostEl.querySelector('[data-sec-boost]');
        if (sw) {
          sw.classList.toggle('is-on', boostOn);
          sw.setAttribute('aria-checked', boostOn ? 'true' : 'false');
        }
        const form = hostEl.querySelector('.sec-pwd-form .sec-form');
        if (form) {
          const old = form.querySelector('.sec-sf');
          if (boostOn && !old) {
            const err = form.querySelector('[data-sec-err]');
            if (err) err.insertAdjacentHTML('beforebegin', secondFactorHtml());
            const sf = form.querySelector('.sec-sf');
            if (sf && getLang() !== 'zh') translateTree(sf);
          } else if (!boostOn && old) {
            old.remove();
          }
        }
      }
      paintBindings();
    }
    return { ok: canNet ? (syncOk && boostOk) : false, signed: canNet, syncOk, boostOk, changed };
  } finally {
    if (activeHydrate === seq) activeHydrate = 0;
  }
  })();
  hydratePromise = run;
  try { return await run; }
  finally { if (hydratePromise === run) hydratePromise = null; }
}

export function securityPaneInput(e) {
  const t = e.target;
  if (!t || !t.matches || !t.matches('[data-sec-new]')) return;
  secErr('');
  paintRules();
}

function startSfCountdown(btn) {
  if (sfCooldown) clearInterval(sfCooldown);
  let left = 60;
  btn.disabled = true;
  btn.textContent = left + 's';
  sfCooldown = setInterval(() => {
    if (left <= 0 || !btn.isConnected) {
      clearInterval(sfCooldown); sfCooldown = null;
      btn.disabled = false;
      btn.textContent = L('获取验证码', 'Get code');
      return;
    }
    btn.textContent = left + 's';
    left--;
  }, 1000);
}

export function securityPaneClick(e, rerender) {
  const t = e.target;
  if (!t || !t.closest || !host || !host.isConnected) return false;
  const eye = t.closest('[data-sec-eye]');
  if (eye) {
    const input = eye.parentElement && eye.parentElement.querySelector('input');
    if (!input) return true;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    eye.innerHTML = show ? icon('eyeOff') : icon('eye');
    const label = show ? L('隐藏', 'Hide') : L('显示', 'Show');
    eye.setAttribute('aria-label', label);
    eye.setAttribute('title', label);
    return true;
  }
  if (t.closest('[data-sec-upgrade]')) {
    document.dispatchEvent(new CustomEvent('cuoti:open-cloud'));
    return true;
  }
  if (t.closest('[data-sec-relogin]')) {
    // 统一从落地首屏进入，不直接跳密码子页
    if (typeof window.__studioOpenGate === 'function') window.__studioOpenGate({ modal: true });
    else document.dispatchEvent(new CustomEvent('cuoti:open-cloud'));
    return true;
  }
  if (t.closest('[data-sec-pwd-open]')) {
    showPwdForm = true;
    if (typeof rerender === 'function') rerender('tab:security');
    else host.innerHTML = securityPaneHtml();
    const first = host.querySelector('[data-sec-old]');
    if (first) { try { first.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
    return true;
  }
  if (t.closest('[data-sec-pwd-close]')) {
    showPwdForm = false;
    secErr('');
    if (sfCooldown) { clearInterval(sfCooldown); sfCooldown = null; }
    if (typeof rerender === 'function') rerender('tab:security');
    else host.innerHTML = securityPaneHtml();
    return true;
  }
  if (t.closest('[data-sec-boost]')) {
    if (busy || boostVerifyTarget !== null) return true;
    // 开启或关闭都需先验证当前账户，不直接切换开关
    boostVerifyTarget = !boostOn;
    bvErr('');
    if (typeof rerender === 'function') rerender('tab:security');
    else host.innerHTML = securityPaneHtml();
    const acc = host.querySelector('[data-sec-bv-account]');
    if (acc) { try { acc.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    return true;
  }
  if (t.closest('[data-sec-bv-cancel]')) {
    boostVerifyTarget = null;
    bvErr('');
    if (sfCooldown) { clearInterval(sfCooldown); sfCooldown = null; }
    if (typeof rerender === 'function') rerender('tab:security');
    else host.innerHTML = securityPaneHtml();
    return true;
  }
  if (t.closest('[data-sec-bv-getcode]')) {
    const btn = t.closest('[data-sec-bv-getcode]');
    const acc = host.querySelector('[data-sec-bv-account]');
    const value = acc ? acc.value.trim() : '';
    if (!value) { bvErr(L('请输入当前账户已绑定的邮箱或手机号', 'Enter your bound email or phone')); return true; }
    bvErr('');
    btn.disabled = true;
    sendSecondFactorCode(value).then(() => {
      startSfCountdown(btn);
      const codeEl = host.querySelector('[data-sec-bv-code]');
      if (codeEl) codeEl.focus();
    }).catch((err) => {
      btn.disabled = false;
      bvErr(friendlyError(err, L('验证码发送失败，请稍后重试', 'Could not send code')));
    });
    return true;
  }
  if (t.closest('[data-sec-bv-confirm]')) {
    if (busy || boostVerifyTarget === null) return true;
    const codeEl = host.querySelector('[data-sec-bv-code]');
    const code = codeEl ? codeEl.value.trim() : '';
    const accEl = host.querySelector('[data-sec-bv-account]');
    const acc = accEl ? accEl.value.trim() : '';
    if (!acc) { bvErr(L('请输入当前账户已绑定的邮箱或手机号', 'Enter your bound email or phone')); return true; }
    if (!code) { bvErr(L('请输入验证码', 'Enter the verification code')); return true; }
    bvErr('');
    busy = true;
    const btn = t.closest('[data-sec-bv-confirm]');
    if (btn) btn.disabled = true;
    const next = boostVerifyTarget;
    const syncPwdBoost = () => {
      const form = host && host.querySelector('.sec-pwd-form .sec-form');
      if (!form) return;
      const old = form.querySelector('.sec-sf');
      if (next && !old) {
        const err = form.querySelector('[data-sec-err]');
        if (err) err.insertAdjacentHTML('beforebegin', secondFactorHtml());
      } else if (!next && old) {
        old.remove();
      }
    };
    verifySecondFactorCode(code).then(() => setSecurityBoost(next)).then(() => {
      boostOn = next;
      boostVerifyTarget = null;
      if (sfCooldown) { clearInterval(sfCooldown); sfCooldown = null; }
      syncPwdBoost();
      toast(next ? L('已开启账户安全加强', 'Security boost enabled') : L('已关闭账户安全加强', 'Security boost disabled'));
      if (typeof rerender === 'function') rerender('tab:security');
      else host.innerHTML = securityPaneHtml();
    }).catch((err) => {
      bvErr(friendlyError(err, L('验证失败，请稍后重试', 'Verification failed. Please try again')));
    }).finally(() => {
      busy = false;
      const b = host && host.querySelector('[data-sec-bv-confirm]');
      if (b) b.disabled = false;
    });
    return true;
  }
  if (t.closest('[data-sec-sf-getcode]')) {
    const btn = t.closest('[data-sec-sf-getcode]');
    const acc = host.querySelector('[data-sec-sf-account]');
    const value = acc ? acc.value.trim() : '';
    if (!value) { secErr(L('请输入当前账户已绑定的邮箱或手机号', 'Enter your bound email or phone')); return true; }
    secErr('');
    btn.disabled = true;
    sendSecondFactorCode(value).then(() => {
      startSfCountdown(btn);
      const codeEl = host.querySelector('[data-sec-sf-code]');
      if (codeEl) codeEl.focus();
    }).catch((err) => {
      btn.disabled = false;
      secErr(friendlyError(err, L('验证码发送失败，请稍后重试', 'Could not send code')));
    });
    return true;
  }
  if (t.closest('[data-sec-refresh]')) {
    const btn = t.closest('[data-sec-refresh]');
    if (btn && btn.disabled) return true;
    if (btn) btn.disabled = true;
    hydrateSecurityPane().then((r) => {
      if (!r || r.stale || r.busy) return;
      if (!r.signed) { toast(L('登录状态已失效，请重新登录', 'Session expired — please sign in again')); return; }
      if (r.ok) toast(L('绑定状态已刷新', 'Linked accounts refreshed'));
      else toast(L('刷新失败，请检查网络后重试', 'Could not refresh linked accounts. Check your connection and try again.'));
    }).catch(() => {
      toast(L('刷新失败，请检查网络后重试', 'Could not refresh linked accounts. Check your connection and try again.'));
    }).finally(() => { if (btn && btn.isConnected) btn.disabled = false; });
    return true;
  }
  if (t.closest('[data-sec-sync]')) {
    const btn = t.closest('[data-sec-sync]');
    if (btn && btn.disabled) return true;
    if (!getSession()) { toast(L('登录状态已失效，请重新登录', 'Session expired — please sign in again')); return true; }
    if (btn) btn.disabled = true;
    syncNow('manual').then((r) => {
      if (r && r.skipped) {
        toast(L('同步正在进行中，请稍后再试', 'A sync is already in progress. Please try again shortly.'));
        return;
      }
      toast(L('已与云端同步', 'Synced with cloud'));
      refreshSecurityMetaDom();
    }).catch((err) => {
      toast(friendlyError(err, L('同步失败，本机数据未受影响', 'Sync failed; local data is unaffected')));
      refreshSecurityMetaDom();
    }).finally(() => { if (btn && btn.isConnected) btn.disabled = false; });
    return true;
  }
  if (t.closest('[data-sec-signout]')) {
    confirmDialog({
      title: '退出云账户？',
      message: '退出后本机错题、图片、进度与历史都会原样保留；下次可用手机号或邮箱密码重新登录，云端数据会自动同步回来。',
      confirmText: '退出云账户',
      cancelText: '取消',
    }).then(async (ok) => {
      if (!ok) return;
      try {
        await signOut();
        toast(L('已退出云账户，本机数据已保留', 'Signed out of cloud account; local data kept'));
        try { document.dispatchEvent(new CustomEvent('cuoti:close-settings')); } catch (e) { /* ignore */ }
        if (typeof window.__studioOpenGate === 'function') window.__studioOpenGate();
      } catch (err) { toast(friendlyError(err, L('退出失败，请稍后重试', 'Sign-out failed. Please try again later.'))); }
    });
    return true;
  }
  if (t.closest('[data-sec-pwd-submit]')) {
    if (busy) return true;
    const oldEl = host.querySelector('[data-sec-old]');
    const newEl = host.querySelector('[data-sec-new]');
    const new2El = host.querySelector('[data-sec-new2]');
    const oldPw = oldEl ? oldEl.value : '';
    const newPw = newEl ? newEl.value : '';
    if (!oldPw) { secErr('请输入当前密码'); return true; }
    if (!passwordValid(newPw)) { paintRules(); secErr('新密码需包含大写字母、小写字母与数字，且不少于 6 位'); return true; }
    if (!new2El || new2El.value !== newPw) { secErr('两次输入的新密码不一致'); return true; }
    const sfCodeEl = host.querySelector('[data-sec-sf-code]');
    const sfCode = sfCodeEl ? sfCodeEl.value.trim() : '';
    if (boostOn && !sfCode) { secErr(L('请先输入二次验证验证码', 'Enter the verification code first')); return true; }
    secErr('');
    busy = true;
    const btn = t.closest('[data-sec-pwd-submit]');
    if (btn) btn.disabled = true;
    const job = boostOn ? verifySecondFactorCode(sfCode).then(() => changePassword(oldPw, newPw)) : changePassword(oldPw, newPw);
    job.then(() => {
      if (sfCooldown) { clearInterval(sfCooldown); sfCooldown = null; }
      showPwdForm = false;
      toast('密码已更新');
      if (typeof rerender === 'function') rerender('tab:security');
      else host.innerHTML = securityPaneHtml();
    }).catch((err) => {
      secErr(friendlyError(err, L('修改密码失败，请稍后重试', 'Failed to change password. Please try again later.')));
    }).finally(() => {
      busy = false;
      const b = host && host.querySelector('[data-sec-pwd-submit]');
      if (b) b.disabled = false;
    });
    return true;
  }
  return false;
}
