// 三把刷 · 设置「账户安全」：绑定邮箱 / 手机状态、密码安全、登录与隐私保护
// 沿用现有主题变量与设置窗骨架，不新增配色、不改模板；所有操作即时生效，绝不删除本机或云端数据。
import {
  cloudAvailable, getSession, readIdentity, readMeta,
  syncBindingsFromSession, changePassword, signOut, syncNow,
  passwordRules, passwordValid, friendlyError, normalizePhone, normalizeEmail,
} from '../cloud.js';
import { escapeHtml } from '../store.js';
import { icon } from '../icons.js';
import { toast, confirmDialog } from '../ui.js';
import { getLang } from '../i18n.js';

function L(zh, en) { return getLang() === 'en' ? en : zh; }

let host = null;
let busy = false;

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
  const email = normalizeEmail((u && u.email) || id.cloudEmail);
  const phoneRaw = (u && (u.phone || u.phone_number)) || id.cloudPhone || '';
  const phone = normalizePhone(phoneRaw) || phoneRaw;
  const uid = String(id.cloudUid || (u && (u.id || u.sub)) || '');
  const method = id.loginMethod || (email && !phone ? 'email' : phone && !email ? 'phone' : '');
  const signedIn = Boolean(s);
  // 云账户身份以认证会话或本机身份状态为准：会话临时失效（跨设备登录顶掉、token 过期、
  // 刷新后异步恢复未完成）时仍应识别为云账户，不再误显示「升级」与「尚未设置密码」。
  const isCloud = signedIn || id.mode === 'cloud';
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
  const rows = [
    statusLine('绑定邮箱', b.email ? maskEmail(b.email) : '还没有绑定邮箱', Boolean(b.email)),
    statusLine('绑定手机', b.phone ? maskPhone(b.phone) : '还没有绑定手机', Boolean(b.phone)),
  ].join('');
  return '<div class="sec-hero">' +
      '<span class="sec-mode-badge">' + modeLabel + '</span>' +
      '<span class="sec-hero-meta">登录方式：' + methodLabel + '</span>' +
    '</div>' +
    '<div class="sec-bind-list">' + rows +
      '<div class="sec-bind-row"><span>登录密码</span><b class="sec-bind-val' + (b.isCloud ? ' is-bound' : '') + '"' + (b.isCloud ? ' data-no-i18n' : '') + '>' + (b.isCloud ? '已设置 · 认证服务保管' : '尚未设置') + '</b></div>' +
      (b.uid ? '<div class="sec-bind-row"><span>账户标识</span><b class="sec-bind-val mono" data-no-i18n>' + escapeHtml(b.uid.slice(0, 8) + '…' + b.uid.slice(-4)) + '</b></div>' : '') +
    '</div>';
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
    '<button class="st-gate-eye" type="button" data-sec-eye tabindex="-1" aria-label="显示">' + '显示' + '</button></span></label>';
}

function headerHtml() {
  return '<h3 class="st-set-pane-title">账户安全</h3>' +
    '<div class="sec-pane" data-sec-bindings>' + bindingsHtml() + '</div>';
}

function signedActionsHtml() {
  const meta = readMeta();
  const last = meta.lastPushAt ? new Date(meta.lastPushAt).toLocaleString('zh-CN', { hour12: false }) : '尚未同步';
  const sessionOk = Boolean(getSession());
  const reloginBar = sessionOk ? '' :
    '<section class="sec-section" aria-label="恢复登录">' +
      '<h4 class="acct-sec-title">' + L('登录状态已失效', 'Session expired') + '</h4>' +
      '<p class="sec-hint">' + L('当前会话已过期或已在其他设备重新登录，请用密码重新登录以恢复同步与改密；本机错题与云端备份均未受影响。', 'Your session expired or was signed in on another device. Sign in with your password to restore sync and password changes. Your local and cloud data are untouched.') + '</p>' +
      '<div class="sec-actions"><button class="btn sm primary" type="button" data-sec-relogin>' + L('重新登录', 'Sign in again') + '</button></div>' +
    '</section>';
  return reloginBar +
    '<section class="sec-section" aria-label="修改密码">' +
      '<h4 class="acct-sec-title">修改密码</h4>' +
      '<div class="sec-form">' +
        pwdInput('当前密码', 'data-sec-old', 'current-password') +
        pwdInput('新密码', 'data-sec-new', 'new-password') +
        rulesHtml() +
        pwdInput('确认新密码', 'data-sec-new2', 'new-password') +
        '<p class="st-gate-err" data-sec-err hidden></p>' +
        '<button class="btn primary" type="button" data-sec-pwd-submit>更新密码</button>' +
      '</div>' +
      '<p class="sec-hint">忘记密码时，可在登录页点「忘记密码」，用已绑定的邮箱获取验证码重置。</p>' +
    '</section>' +
    '<section class="sec-section" aria-label="同步与安全操作">' +
      '<h4 class="acct-sec-title">同步与安全操作</h4>' +
      '<div class="sec-meta">上次同步：<span data-no-i18n>' + escapeHtml(last) + '</span></div>' +
      (meta.lastError ? '<div class="sec-meta is-error">同步提示：' + escapeHtml(meta.lastError) + '</div>' : '') +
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
      '<p class="sec-hint">注册或登录后可绑定手机号或邮箱，实现跨设备密码登录与云端数据同步。本机已有错题与记录会原样保留并同步上云。</p>' +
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
    '<div class="banner info set-data-note">' + icon('shield') +
      '<div>密码由云端认证服务保管，前端不保存明文；云端数据按账号隔离，仅本人可见。任何更新或退出登录都不会删除你的本机错题与云端备份。</div></div>' +
  '</div>';
}

export function attachSecurityPane(el) { host = el || null; }
export function detachSecurityPane() { host = null; busy = false; }

function paintBindings() {
  if (!host || !host.isConnected) return;
  const box = host.querySelector('[data-sec-bindings]');
  if (box) box.innerHTML = bindingsHtml();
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

export async function hydrateSecurityPane() {
  if (!host || !host.isConnected) return;
  const beforeSession = Boolean(getSession());
  const beforeBind = JSON.stringify(bindingInfo());
  try { await syncBindingsFromSession(); } catch (e) { /* 绑定刷新失败不阻断 */ }
  const afterSession = Boolean(getSession());
  const afterBind = JSON.stringify(bindingInfo());
  // 会话恢复或失效时，操作区（改密 / 重新登录 / 升级）也要跟着切换，不能只刷绑定行
  if (beforeSession !== afterSession || beforeBind !== afterBind) {
    host.innerHTML = securityPaneHtml();
    return;
  }
  paintBindings();
}

export function securityPaneInput(e) {
  const t = e.target;
  if (!t || !t.matches || !t.matches('[data-sec-new]')) return;
  secErr('');
  paintRules();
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
    eye.textContent = show ? L('隐藏', 'Hide') : L('显示', 'Show');
    eye.setAttribute('aria-label', show ? L('隐藏', 'Hide') : L('显示', 'Show'));
    return true;
  }
  if (t.closest('[data-sec-upgrade]')) {
    document.dispatchEvent(new CustomEvent('cuoti:open-cloud'));
    return true;
  }
  if (t.closest('[data-sec-relogin]')) {
    if (typeof window.__studioOpenGate === 'function') window.__studioOpenGate({ tab: 'pwd', modal: true });
    else document.dispatchEvent(new CustomEvent('cuoti:open-cloud'));
    return true;
  }
  if (t.closest('[data-sec-refresh]')) {
    hydrateSecurityPane().then(() => toast('绑定状态已刷新'));
    return true;
  }
  if (t.closest('[data-sec-sync]')) {
    syncNow('manual').then(() => {
      toast('已与云端同步');
      if (typeof rerender === 'function') rerender();
    }).catch((err) => toast(friendlyError(err, '同步失败，本机数据未受影响')));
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
        toast('已退出云账户，本机数据已保留');
        if (typeof rerender === 'function') rerender('tab:security');
      } catch (err) { toast(friendlyError(err, '退出失败，请稍后重试')); }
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
    secErr('');
    busy = true;
    const btn = t.closest('[data-sec-pwd-submit]');
    if (btn) btn.disabled = true;
    changePassword(oldPw, newPw).then(() => {
      if (oldEl) oldEl.value = '';
      if (newEl) newEl.value = '';
      if (new2El) new2El.value = '';
      paintRules();
      toast('密码已更新');
      if (typeof rerender === 'function') rerender();
    }).catch((err) => {
      secErr(friendlyError(err, '修改密码失败，请稍后重试'));
    }).finally(() => {
      busy = false;
      const b = host && host.querySelector('[data-sec-pwd-submit]');
      if (b) b.disabled = false;
    });
    return true;
  }
  return false;
}
