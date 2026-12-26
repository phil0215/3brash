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
import { getLang } from '../i18n.js';

function L(zh, en) { return getLang() === 'en' ? en : zh; }

let host = null;
let busy = false;
let showPwdForm = false;
let boostOn = false;
let sfCooldown = null;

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
  // 云账户身份以认证会话或本机身份状态为准：会话临时失效时仍识别为云账户，不误显示「升级」与「尚未设置密码」。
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
  const pwdAction = b.isCloud
    ? '<button class="btn sm sec-inline-btn" type="button" data-sec-pwd-open>' + L('修改密码', 'Change password') + '</button>'
    : '';
  const rows = [
    statusLine('绑定邮箱', b.email ? maskEmail(b.email) : '还没有绑定邮箱', Boolean(b.email)),
    statusLine('绑定手机', b.phone ? maskPhone(b.phone) : '还没有绑定手机', Boolean(b.phone)),
  ].join('');
  return '<div class="sec-hero">' +
      '<span class="sec-mode-badge">' + modeLabel + '</span>' +
      '<span class="sec-hero-meta">登录方式：' + methodLabel + '</span>' +
    '</div>' +
    '<div class="sec-bind-list">' + rows +
      '<div class="sec-bind-row"><span>登录密码</span><b class="sec-bind-val' + (b.isCloud ? ' is-bound' : '') + '"' + (b.isCloud ? ' data-no-i18n' : '') + '>' + (b.isCloud ? '已设置 · 认证服务保管' : '尚未设置') + '</b>' + pwdAction + '</div>' +
      (b.uid ? '<div class="sec-bind-row"><span>账户标识</span><b class="sec-bind-val mono" data-no-i18n>' + escapeHtml(b.uid.slice(0, 8) + '…' + b.uid.slice(-4)) + '</b></div>' : '') +
    '</div>' +
    (b.isCloud ? '<p class="sec-bind-hint">' + L('登录邮箱与手机由云端认证服务在注册时确定，暂不支持换绑或解绑；本机错题与云端备份在任何更新中都不会被删除。', 'Your sign-in email or phone is set at registration by the cloud auth provider and cannot be changed or unlinked here. Your local and cloud data are never deleted.') + '</p>' : '');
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
  return '<h3 class="st-set-pane-title">账户安全</h3>' +
    '<div class="sec-pane" data-sec-bindings>' + bindingsHtml() + '</div>';
}

function boostHtml() {
  return '<section class="sec-section" aria-label="账户安全加强">' +
    '<div class="sec-boost-row">' +
      '<div class="sec-boost-copy"><h4 class="acct-sec-title">' + L('账户安全加强', 'Security boost') + '</h4>' +
        '<p class="sec-hint">' + L('开启后，修改密码需再验证绑定邮箱/手机验证码；在新设备用密码登录时，还需输入绑定邮箱/手机并填写验证码完成二次验证。', 'When on, changing your password requires a code sent to your bound email/phone, and signing in with a password on a new device requires an extra verification code.') + '</p></div>' +
      '<button class="sec-switch' + (boostOn ? ' is-on' : '') + '" type="button" role="switch" aria-checked="' + boostOn + '" data-sec-boost aria-label="' + L('账户安全加强', 'Security boost') + '"><span></span></button>' +
    '</div>' +
  '</section>';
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
    (showPwdForm ? pwdFormHtml() : '') +
    boostHtml() +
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
export function detachSecurityPane() { host = null; busy = false; showPwdForm = false; }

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
  const beforeBoost = boostOn;
  try {
    await syncBindingsFromSession();
    boostOn = await getSecurityBoost();
  } catch (e) { /* 绑定刷新失败不阻断 */ }
  const afterSession = Boolean(getSession());
  const afterBind = JSON.stringify(bindingInfo());
  // 会话/绑定/安全加强状态变化时重绘整个面板，操作区与开关同步切换
  if (beforeSession !== afterSession || beforeBind !== afterBind || beforeBoost !== boostOn) {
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
    if (typeof window.__studioOpenGate === 'function') window.__studioOpenGate({ tab: 'pwd', modal: true });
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
    if (busy) return true;
    const btn = t.closest('[data-sec-boost]');
    const prev = boostOn;
    const next = !prev;
    busy = true;
    // 原地切换开关状态，让 CSS 滑块动画完整播放；接口失败再滑回原状态，不整块重绘造成「卡一下」
    boostOn = next;
    if (btn) {
      btn.classList.toggle('is-on', next);
      btn.setAttribute('aria-checked', next ? 'true' : 'false');
      btn.setAttribute('aria-busy', 'true');
    }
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
    setSecurityBoost(next).then(() => {
      syncPwdBoost();
      toast(next ? L('已开启账户安全加强', 'Security boost enabled') : L('已关闭账户安全加强', 'Security boost disabled'));
    }).catch((err) => {
      boostOn = prev;
      if (btn) {
        btn.classList.toggle('is-on', prev);
        btn.setAttribute('aria-checked', prev ? 'true' : 'false');
      }
      toast(friendlyError(err, L('设置失败，请稍后重试', 'Could not update setting')));
    }).finally(() => {
      busy = false;
      if (btn) btn.removeAttribute('aria-busy');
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
