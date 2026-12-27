// 三把刷 · 首屏身份门禁（打开网址第一个界面：注册 / 本地用户 / 游客体验）
// 视觉完全沿用现有设计变量与浮层骨架，不新增配色、不改模板。
// 1.0.5.31：手机 / 邮箱二选一；本地用户与游客体验并排放在表单侧边；支持邮箱找回密码。
import {
  cloudAvailable, initCloud, getSession, readMeta,
  readIdentity, guestDaysLeft, guestExpired, chooseLocal, startGuest,
  sendCode, verifyCode, signInWithPassword, startWechatLogin, startWorkBuddyLogin,
  sendEmailRecoveryCode, completeEmailRecovery,
  syncNow, loadProfileFromCloud, waitForCloudBootSync, passwordRules, passwordValid,
  parseIdentifier, friendlyError,
  getSecurityBoost, sendSecondFactorCode, verifySecondFactorCode,
} from './cloud.js';
import { hasLocalData } from './store.js';
import { translateToEnglish } from './i18n.js';
import { toast } from './ui.js';
import { icon } from './icons.js';

// 真实品牌登录图标：微信官方双气泡（#07C160）与 WorkBuddy 官网圆形 logo
const BRAND_ICON = {
  wechat: '<svg class="ic ic-brand" viewBox="0 0 24 24" fill="#07C160" aria-hidden="true"><path d="M8.691 2.188C3.891 2.188 0 5.476 0 9.53c0 2.212 1.17 4.203 3.002 5.55a.59.59 0 0 1 .213.665l-.39 1.48c-.019.07-.048.141-.048.213 0 .163.13.295.29.295a.326.326 0 0 0 .167-.054l1.903-1.114a.864.864 0 0 1 .717-.098 10.16 10.16 0 0 0 2.837.403c.276 0 .543-.027.811-.05-.857-2.578.157-4.972 1.932-6.446 1.703-1.415 3.882-1.98 5.853-1.838-.576-3.583-4.196-6.348-8.596-6.348zM5.785 5.991c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178A1.17 1.17 0 0 1 4.623 7.17c0-.651.52-1.18 1.162-1.18zm5.813 0c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178 1.17 1.17 0 0 1-1.162-1.178c0-.651.52-1.18 1.162-1.18zm5.34 2.867c-1.797-.052-3.746.512-5.28 1.786-1.72 1.428-2.687 3.72-1.78 6.22.942 2.453 3.666 4.229 6.884 4.229.826 0 1.622-.12 2.361-.336a.722.722 0 0 1 .598.082l1.584.926a.272.272 0 0 0 .14.047c.134 0 .24-.111.24-.247 0-.06-.023-.12-.038-.177l-.327-1.233a.582.582 0 0 1-.023-.156.49.49 0 0 1 .201-.398C23.024 18.48 24 16.82 24 14.98c0-3.21-2.931-5.837-6.656-6.088V8.89c-.135-.01-.27-.027-.407-.03zm-2.53 3.274c.535 0 .969.44.969.982a.976.976 0 0 1-.969.983.976.976 0 0 1-.969-.983c0-.542.434-.982.97-.982zm4.844 0c.535 0 .969.44.969.982a.976.976 0 0 1-.969.983.976.976 0 0 1-.969-.983c0-.542.434-.982.969-.982z"/></svg>',
  workbuddy: '<svg class="ic ic-brand" viewBox="0 0 40 40" fill="none" aria-hidden="true"> <g clip-path="url(#wbGateClip)"> <rect width="40" height="40" rx="20" fill="url(#wbGateBg)"/> <path d="M28.5931 3.12762C28.9853 2.77585 29.0091 2.76226 29.2968 2.74499C29.7628 2.71096 30.1894 2.93488 30.916 3.59634C32.6132 5.13875 34.9769 8.30904 36.4462 11.0168L37.0138 12.0682L37.8156 12.4668C38.5896 12.8579 39.8593 13.6593 40.3898 14.0895C40.6297 14.2878 40.6638 14.2925 40.9133 14.1954C42.0388 13.7572 43.6506 14.3382 45.0727 15.7024C46.3529 16.9294 47.5794 19.026 48.0491 20.7757C48.1177 21.0574 48.2087 21.6628 48.2419 22.1134C48.349 23.6964 47.8414 24.9608 46.8637 25.5331C46.664 25.6484 46.6505 25.6795 46.6561 26.1774C46.7011 28.5481 46.0621 30.9144 44.7785 33.2221C43.3293 35.8133 40.7489 38.4945 37.2566 41.0199C35.3813 42.3846 30.9445 44.9701 28.9382 45.8778C24.1324 48.0414 20.2794 48.8709 16.9329 48.4609C14.9368 48.219 12.6769 47.44 11.34 46.5355C10.9885 46.2925 10.9325 46.2774 10.6637 46.3543C9.2327 46.7651 7.35867 45.9207 5.76659 44.1535C5.13165 43.4471 4.1065 41.7127 3.77404 40.7843C3.0054 38.6118 3.15852 36.6506 4.18236 35.4799C4.44671 35.1785 4.45511 35.1658 4.39735 34.6589C4.30195 33.8289 4.25837 32.6008 4.30192 31.808L4.33666 31.0674L3.22502 29.101C1.5033 26.0375 0.409325 23.4645 -0.012563 21.4992C-0.235219 20.4218 -0.221193 19.9436 0.0522186 19.5899C0.21871 19.3763 0.764928 19.1545 1.42322 19.0329C3.08041 18.742 6.69466 19.0056 10.7155 19.7155L11.1329 19.788L12.0511 18.976C13.5747 17.6264 14.587 16.8696 16.4531 15.706C18.3981 14.4891 20.5929 13.4877 23.0648 12.695L23.8577 12.4414L24.2939 11.2964C25.8547 7.17615 27.4533 4.13844 28.5931 3.12762ZM15.5182 24.243C13.7542 25.2615 12.8718 25.7706 12.2236 26.3413C9.59893 28.6526 8.61811 32.3134 9.73545 35.6274C10.0114 36.4457 10.5201 37.3283 11.5386 39.0923C12.5571 40.8564 13.0671 41.7383 13.6378 42.3864C15.9491 45.0112 19.6103 45.9929 22.9243 44.8755C23.7426 44.5995 24.6249 44.0899 26.3888 43.0714L36.5375 37.2121C38.3016 36.1936 39.184 35.6845 39.8321 35.1137C42.4568 32.8024 43.4373 29.1409 42.3198 25.8269C42.0438 25.0086 41.5342 24.1264 40.5158 22.3624C39.4973 20.5983 38.9882 19.7159 38.4175 19.0678C36.1062 16.4432 32.4454 15.4622 29.1314 16.5796C28.3131 16.8556 27.431 17.3651 25.6669 18.3836L15.5182 24.243Z" fill="url(#wbGateFg)"/> <rect x="16.4961" y="31.3344" width="4.00904" height="8.32646" rx="2.00452" transform="rotate(-30 16.4961 31.3344)" fill="white"/> <rect x="27.3125" y="25.0894" width="4.00904" height="8.32646" rx="2.00452" transform="rotate(-30 27.3125 25.0894)" fill="white"/> </g> <defs> <linearGradient id="wbGateBg" x1="20" y1="0" x2="20" y2="40" gradientUnits="userSpaceOnUse"> <stop stop-color="#0EC8A9"/> <stop offset="1" stop-color="#01C886"/> </linearGradient> <linearGradient id="wbGateFg" x1="14.6642" y1="11.0783" x2="33.3762" y2="43.4885" gradientUnits="userSpaceOnUse"> <stop stop-color="white" stop-opacity="0.8"/> <stop offset="0.437689" stop-color="white"/> </linearGradient> <clipPath id="wbGateClip"> <rect width="40" height="40" rx="20" fill="white"/> </clipPath> </defs> </svg>',
};

// Notability 风格手绘「错题本 + 笔」插画：纯黑白灰、1.6px 圆头手绘线，表达「学习，从错题开始」
const NOTEBOOK_ART = '<svg class="st-gate-art-svg" viewBox="0 0 180 150" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
  '<ellipse cx="92" cy="136" rx="60" ry="7" fill="#EDEEF0"/>' +
  '<g transform="rotate(-7 90 76)">' +
    '<rect x="34" y="24" width="104" height="98" rx="10" fill="#FFFFFF" stroke="#17181B" stroke-width="1.8"/>' +
    '<path d="M48 24v98" stroke="#17181B" stroke-width="1.6"/>' +
    '<circle cx="41" cy="38" r="2.6" fill="#EDEEF0" stroke="#17181B" stroke-width="1.4"/>' +
    '<circle cx="41" cy="58" r="2.6" fill="#EDEEF0" stroke="#17181B" stroke-width="1.4"/>' +
    '<circle cx="41" cy="78" r="2.6" fill="#EDEEF0" stroke="#17181B" stroke-width="1.4"/>' +
    '<circle cx="41" cy="98" r="2.6" fill="#EDEEF0" stroke="#17181B" stroke-width="1.4"/>' +
    '<path d="M58 48h64M58 62h52M58 76h60M58 90h40" stroke="#B9BEC6" stroke-width="1.6" stroke-linecap="round"/>' +
    '<path d="M78 40l10 10m0-10-10 10" stroke="#17181B" stroke-width="2" stroke-linecap="round"/>' +
    '<path d="M98 98l4 4 8-9" stroke="#17181B" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>' +
  '</g>' +
  '<g transform="rotate(34 128 84)">' +
    '<rect x="123" y="34" width="10" height="60" rx="3" fill="#17181B"/>' +
    '<path d="M123 94l5 15 5-15z" fill="#FFFFFF" stroke="#17181B" stroke-width="1.6" stroke-linejoin="round"/>' +
    '<path d="M126 108l2 6 2-6z" fill="#17181B"/>' +
    '<rect x="126" y="40" width="2" height="26" rx="1" fill="#FFFFFF" opacity=".7"/>' +
    '<path d="M123 48h10" stroke="#FFFFFF" stroke-width="1.2"/>' +
  '</g>' +
  '<path d="M150 32l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#17181B" opacity=".85"/>' +
  '<circle cx="26" cy="44" r="2.2" fill="#17181B" opacity=".55"/>' +
  '<circle cx="156" cy="112" r="2.6" fill="#17181B" opacity=".4"/>' +
'</svg>';


const COPY = {
  zh: {
    brand: '三把刷', sub: '错题本 · 刷题 · 学习报告',
    lead: '',
    hasLocal: '本机已有数据',
    tabRegister: '注册账户', tabPwd: '密码登录', tabCode: '验证码登录',
    pagePwd: '登录账户', pageCode: '验证码登录', pageReg: '注册账户',
    pwdLead: '输入账号与密码，继续你的错题与学习进度。',
    codeLead: '无需密码，输入注册时的手机号或邮箱，获取验证码即可登录。',
    regLead: '注册云端账户，错题与进度自动同步，换设备也能接着学。',
    noAccount: '没有账户？', hasAccount: '已有账户？', backPwd: '返回密码登录',
    resetPwd: '想重设密码？',
    account: '手机 / 邮箱', accountPh: '手机号或邮箱，二选一',
    code: '验证码', codePh: '请输入验证码',
    password: '设置密码', passwordPh: '含大小写字母与数字，至少 6 位', pwdLogin: '密码', pwdLoginPh: '请输入密码',
    confirm: '确认密码', confirmPh: '再输入一次密码',
    newPassword: '新密码',
    pwdRuleTitle: '密码标准（必选：大小写字母 + 数字；符号可选）',
    ruleLen: '至少 6 位', ruleUpper: '大写字母 (A–Z)', ruleLower: '小写字母 (a–z)',
    ruleDigit: '数字 (0–9)', ruleSymbol: '符号（可选）',
    getCode: '获取验证码', resend: '重新发送',
    regSubmit: '注册并同步', pwdSubmit: '登录并同步', codeSubmit: '登录 / 注册',
    recoverSubmit: '重置密码并登录', recoverTitle: '邮箱找回密码',
    recoverLead: '输入注册时使用的邮箱，获取验证码后设置新密码。',
    wechat: '微信登录',
    wechatFail: '微信登录暂不可用，请改用手机或邮箱验证码登录',
    otherWays: '其他登录方式',
    methodsTitle: '选择登录方式',
    methodsLead: '',
    methodEmail: '邮箱', methodEmailDesc: '使用邮箱和密码进行用户注册和登录',
    methodPhone: '手机验证码', methodPhoneDesc: '使用手机短信验证码进行用户注册和登录',
    methodWechat: '微信', methodWechatDesc: '用户扫码后使用微信账号登录',
    methodWorkBuddy: 'WorkBuddy 账号登录', methodWorkBuddyDesc: '使用 WorkBuddy 账号登录应用',
    oauthFail: '授权登录暂不可用，请改用邮箱或手机验证码',
    close: '关闭',
    modalLead: '注册或登录后，本机错题与进度会自动同步上云，不会丢失。',
    sfTitle: '账户安全加强验证',
    sfLead: '该账户已开启安全加强。请输入注册时使用的邮箱或手机号，获取并填写验证码后继续登录。',
    sfSubmit: '验证并继续',
    sfWrong: '请输入该账户已绑定的邮箱或手机号',
    forgot: '忘记密码？',
    show: '显示', hide: '隐藏',
    wrongAccount: '请输入正确的 11 位手机号或邮箱地址',
    wrongEmail: '请输入正确的邮箱地址',
    needCode: '请先获取当前账号的验证码',
    codeExpired: '验证码已过期，请重新获取',
    needPwd: '密码需包含大写字母、小写字母与数字，且不少于 6 位',
    pwdMismatch: '两次输入的密码不一致',
    needLoginPwd: '请输入密码',
    existingAccount: '该账号已注册，可直接用密码或验证码登录',
    sideTitle: '不注册也可以先使用',
    localTitle: '本地用户', localDesc: '仅存本机',
    guestTitle: '游客体验', guestDesc: '试用 3 天',
    forceLead: '免费体验已到期，注册账户后即可继续使用，本机已有的错题与记录会自动同步上云。',
    expiredTag: '本机有数据',
    unavailable: '云同步组件未能加载，暂时无法注册或登录。可先以本地用户继续，本机数据不受影响。',
    syncing: '正在同步本机数据…',
    regOk: '注册成功，正在把本机数据同步上云',
    loginOk: '登录成功，正在加载云端资料与错题',
    recoverOk: '密码已重置，正在加载云端资料与错题',
    localOk: '已进入本地模式',
    guestOk: '已进入游客体验，3 天内数据存本机',
    back: '返回选择',
    manage: '密码由云端认证服务保管，前端不保存明文；个人信息与学习数据仅本人可见。',
    opFail: '操作失败，请稍后重试',
    sendCodeFail: '验证码发送失败，请稍后重试',
    authFail: '登录或注册失败，请稍后重试',
    // 落地页（黑白灰极简，按参考图）
    landTitle: '学习，从错题开始', landSub: '错题本 · 刷题 · 学习报告',
    pwdSubmitPlain: '密码登录',
    qCode: '验证码', qEmail: '邮箱', qWechat: '微信', qWorkBuddy: 'WorkBuddy', qMore: '更多',
    agreePrefix: '我已阅读并同意',
    privacyPolicy: '《隐私政策》', securityAgreement: '《数据处理与安全协议》',
    termsTitle: '条款与隐私',
    termsBody: '注册或登录后，本机错题与学习进度会自动同步到云端，不会丢失；密码由云端认证服务保管，前端不保存明文，个人信息与学习数据仅本人可见。你可以随时在设置中导出完整备份或切换为本地用户。',
    confirmTitle: '确认登录服务',
    confirmBody: '继续使用此登录方式将跳转至 WorkBuddy 的登录服务。请确认你已阅读并同意 WorkBuddy 的',
    confirmAnd: '与',
    confirmPrivacy: '隐私政策', confirmService: '服务协议',
    confirmOk: '确认', confirmCancel: '取消',
    signInUnlock: '登录，解锁完整体验',
    phoneTitle: '验证码登录 / 注册',
    codeTopLink: '验证码登录 / 注册',
    backToLand: '返回',
  },
  en: {
    brand: 'Three Brushes', sub: 'Mistake book · Practice · Reports',
    lead: 'Choose how to start. Your mistakes and progress stay on this device by default.',
    hasLocal: 'Local data found',
    tabRegister: 'Sign up', tabPwd: 'Password', tabCode: 'Code',
    pagePwd: 'Sign in', pageCode: 'Code sign-in', pageReg: 'Create account',
    pwdLead: 'Enter your account and password to continue where you left off.',
    codeLead: 'No password needed. Enter the phone or email you signed up with to get a code.',
    regLead: 'Create a cloud account to sync your mistakes and progress across devices.',
    noAccount: 'No account?', hasAccount: 'Already have an account?', backPwd: 'Back to password sign-in',
    resetPwd: 'Reset password instead?',
    account: 'Phone / Email', accountPh: 'Phone number or email, choose one',
    code: 'Code', codePh: 'Verification code',
    password: 'Create password', passwordPh: 'Uppercase, lowercase & number, 6+ chars', pwdLogin: 'Password', pwdLoginPh: 'Enter your password',
    confirm: 'Confirm password', confirmPh: 'Enter it again',
    newPassword: 'New password',
    pwdRuleTitle: 'Required: uppercase, lowercase & number. Symbols optional.',
    ruleLen: 'At least 6 characters', ruleUpper: 'Uppercase letter (A–Z)', ruleLower: 'Lowercase letter (a–z)',
    ruleDigit: 'Number (0–9)', ruleSymbol: 'Symbol (optional)',
    getCode: 'Get code', resend: 'Resend',
    regSubmit: 'Sign up & sync', pwdSubmit: 'Sign in & sync', codeSubmit: 'Sign in / Sign up',
    recoverSubmit: 'Reset password & sign in', recoverTitle: 'Reset password',
    recoverLead: 'Enter the email you signed up with, then verify with a code and set a new password.',
    wechat: 'Sign in with WeChat',
    wechatFail: 'WeChat sign-in is unavailable right now. Please use phone or email code instead.',
    otherWays: 'Other sign-in options',
    methodsTitle: 'Choose a sign-in method',
    methodsLead: 'Pick one to sign in or sign up. Existing accounts sign in directly; new ones are created for you, and your mistakes and progress sync to the cloud.',
    methodEmail: 'Email', methodEmailDesc: 'Register and sign in with email and password',
    methodPhone: 'Phone code', methodPhoneDesc: 'Register and sign in with an SMS verification code',
    methodWechat: 'WeChat', methodWechatDesc: 'Scan a QR code to sign in with WeChat',
    methodWorkBuddy: 'WorkBuddy account', methodWorkBuddyDesc: 'Sign in to the app with your WorkBuddy account',
    oauthFail: 'Authorization sign-in is unavailable right now. Please use email or phone code instead.',
    close: 'Close',
    modalLead: 'Sign up or sign in to sync your local mistakes and progress to the cloud — nothing is lost.',
    sfTitle: 'Security boost verification',
    sfLead: 'Security boost is on for this account. Enter the email or phone you signed up with, then verify with a code to continue.',
    sfSubmit: 'Verify & continue',
    sfWrong: 'Enter the email or phone bound to this account',
    forgot: 'Forgot password?',
    show: 'Show', hide: 'Hide',
    wrongAccount: 'Enter a valid 11-digit phone number or email address',
    wrongEmail: 'Enter a valid email address',
    needCode: 'Get a code for this account first',
    codeExpired: 'The code has expired. Request a new one.',
    needPwd: 'Use uppercase, lowercase and a number (at least 6 characters)',
    pwdMismatch: 'Passwords do not match',
    needLoginPwd: 'Enter your password',
    existingAccount: 'This account is registered. Sign in with password or code.',
    sideTitle: 'Or start without an account',
    localTitle: 'Local user', localDesc: 'This device only',
    guestTitle: 'Guest trial', guestDesc: '3-day trial',
    forceLead: 'Your trial has ended. Sign up to continue; local mistakes and progress will sync to your cloud account.',
    expiredTag: 'Local data',
    unavailable: 'Cloud sync could not load. You can continue as a local user; local data is safe.',
    syncing: 'Syncing local data…',
    regOk: 'Account created, syncing local data to cloud',
    loginOk: 'Signed in, loading your profile and data',
    recoverOk: 'Password reset, loading your profile and data',
    localOk: 'Continuing as local user',
    guestOk: 'Guest trial started, data stays on this device for 3 days',
    back: 'Back to choices',
    manage: 'Passwords are managed by the cloud auth service and never stored in plain text. Your data is private to you.',
    opFail: 'Something went wrong. Please try again later.',
    sendCodeFail: 'Could not send the code. Please try again later.',
    authFail: 'Sign-in or sign-up failed. Please try again later.',
    landTitle: 'Learning starts with mistakes', landSub: 'Mistake book · Practice · Reports',
    pwdSubmitPlain: 'Sign in with password',
    qCode: 'Code', qEmail: 'Email', qWechat: 'WeChat', qWorkBuddy: 'WorkBuddy', qMore: 'More',
    agreePrefix: 'I have read and agree to the',
    privacyPolicy: 'Privacy Policy', securityAgreement: 'Data Processing and Security Agreement',
    termsTitle: 'Terms & Privacy',
    termsBody: 'Signing in syncs your local mistakes and progress to the cloud without losing anything. Passwords are managed by the cloud auth service and never stored in plain text. Your data is private to you, and you can export a full backup anytime in Settings.',
    confirmTitle: 'Confirm login service',
    confirmBody: 'Continuing with this login method will take you to WorkBuddy\'s login service. Please confirm that you have read and agree to WorkBuddy\'s',
    confirmAnd: 'and',
    confirmPrivacy: 'Privacy Policy', confirmService: 'Service Agreement',
    confirmOk: 'Confirm', confirmCancel: 'Cancel',
    signInUnlock: 'Sign in to unlock the full experience',
    phoneTitle: 'Sign in / Sign up with code',
    codeTopLink: 'Sign in / Sign up with code',
    backToLand: 'Back',
  },
};

function lang() {
  try {
    const saved = localStorage.getItem('cuoti:studio:lang:v1') || localStorage.getItem('cuoti:lang') || 'zh';
    // 门禁在 startI18n 之前运行：中文（含繁体）走中文文案，其余语种统一以英文兜底，避免首屏直接露出中文
    return saved.indexOf('zh') === 0 ? 'zh' : 'en';
  } catch (e) { return 'zh'; }
}
function t(key) { return (COPY[lang()] || COPY.zh)[key] || COPY.zh[key]; }
function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

let root = null;
let currentTab = 'pwd';
let countdown = 0;
let countdownTimer = null;
let passResolve = null;
let forced = false;
let hasLocal = false;
let submitting = false;
let modalMode = false; // 途中升级/重新登录时以「设置同款小窗口」呈现，不整屏包住学习主界面
let confirmProvider = null; // 当前待确认的 OAuth 提供方（图4弹窗）
let termsOpen = false;      // 条款详情弹窗开关
let moreExpanded = false;   // 落地页「更多」就地展开为同一排圆球，不跳列表页

function ensureRoot() {
  if (root && root.isConnected) return root;
  root = document.getElementById('identityGate');
  if (!root) {
    root = document.createElement('div');
    root.className = 'st-gate';
    root.id = 'identityGate';
    root.setAttribute('data-no-i18n', '');
    root.addEventListener('click', (ev) => {
      if (modalMode && ev.target === root) closeModal();
    });
    document.body.appendChild(root);
  }
  return root;
}

function pass() {
  window.__GATE_ACTIVE__ = false;
  clearInterval(countdownTimer);
  countdown = 0;
  submitting = false;
  modalMode = false;
  confirmProvider = null;
  termsOpen = false;
  moreExpanded = false;
  if (root) { root.hidden = true; root.classList.remove('is-modal', 'is-land'); }
  // 软件外壳在门禁之后才挂载，通知云朵按钮补注入
  document.dispatchEvent(new CustomEvent('cuoti:gate-passed'));
  const r = passResolve;
  passResolve = null;
  if (r) r();
}

// 小窗口模式下主动关闭：不改变本机身份、不删任何数据，回到学习主界面
function closeModal() {
  if (!modalMode) return;
  clearInterval(countdownTimer);
  countdown = 0;
  submitting = false;
  modalMode = false;
  confirmProvider = null;
  termsOpen = false;
  moreExpanded = false;
  if (root) { root.hidden = true; root.classList.remove('is-modal', 'is-land'); }
  const r = passResolve;
  passResolve = null;
  if (r) r();
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && modalMode && root && !root.hidden) closeModal();
});

const MORE_DOTS = '<svg class="ic" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="5" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.7" fill="currentColor" stroke="none"/></svg>';

function brandHtml() {
  return '<div class="st-gate-brand">' +
    '<div class="st-gate-mark" aria-hidden="true">刷</div>' +
    '<div><h1>' + t('brand') + '</h1><p>' + t('sub') + '</p></div>' +
  '</div>';
}

// 底部条款（图1样式：两个已勾选圆勾 + 隐私政策 / 数据处理与安全协议）
function termsHtml() {
  return '<div class="st-gate-terms" data-gate-terms>' +
    '<label class="st-gate-term"><input type="checkbox" data-gate-agree checked>' +
      '<span class="st-gate-term-box" aria-hidden="true"></span>' +
      '<span>' + t('agreePrefix') + '<button class="st-gate-term-link" type="button" data-gate-terms-open>' + t('privacyPolicy') + '</button></span>' +
    '</label>' +
    '<label class="st-gate-term"><input type="checkbox" data-gate-agree checked>' +
      '<span class="st-gate-term-box" aria-hidden="true"></span>' +
      '<span>' + t('agreePrefix') + '<button class="st-gate-term-link" type="button" data-gate-terms-open>' + t('securityAgreement') + '</button></span>' +
    '</label>' +
  '</div>';
}

// 落地页底部低调的「不注册也能用」入口：本机有数据或云不可用时必须能选本地用户原样继续，绝不把用户锁在门外
function landLocalHtml() {
  return '<div class="st-gate-land-local">' +
    '<button class="st-gate-land-local-link" type="button" data-gate-local>' + t('localTitle') + '</button>' +
    (!forced ? '<span class="st-gate-land-local-sep" aria-hidden="true">·</span>' +
      '<button class="st-gate-land-local-link" type="button" data-gate-guest>' + t('guestTitle') + '</button>' : '') +
  '</div>';
}

// 落地页（本子+笔插画、标题、黑色密码登录大按钮、一排圆形图标、条款）
// 圆球：验证码 / 邮箱 / 微信 + 更多；点「更多」就地展开 WorkBuddy（若后续接入 QQ 追加同排），更多按钮消失、整排居中。
function landingHtml() {
  const quick = [
    '<button class="st-gate-quick-btn" type="button" data-gate-go="code"><span class="st-gate-quick-ic">' + icon('phone') + '</span><span>' + t('qCode') + '</span></button>',
    '<button class="st-gate-quick-btn" type="button" data-gate-go="code" data-gate-email="1"><span class="st-gate-quick-ic">' + icon('mail') + '</span><span>' + t('qEmail') + '</span></button>',
    '<button class="st-gate-quick-btn" type="button" data-gate-confirm="wechat"><span class="st-gate-quick-ic is-brand">' + BRAND_ICON.wechat + '</span><span>' + t('qWechat') + '</span></button>',
  ];
  if (moreExpanded) {
    quick.push('<button class="st-gate-quick-btn" type="button" data-gate-confirm="workbuddy"><span class="st-gate-quick-ic is-brand">' + BRAND_ICON.workbuddy + '</span><span>' + t('qWorkBuddy') + '</span></button>');
    // QQ 登录能力当前未接入后端；接入后在此追加同排圆球即可，整排自动居中
  } else {
    quick.push('<button class="st-gate-quick-btn" type="button" data-gate-more><span class="st-gate-quick-ic">' + MORE_DOTS + '</span><span>' + t('qMore') + '</span></button>');
  }
  return '<div class="st-gate-land">' +
    '<div class="st-gate-art">' + NOTEBOOK_ART + '</div>' +
    '<h1 class="st-gate-land-title">' + t('landTitle') + '</h1>' +
    '<p class="st-gate-land-sub">' + t('landSub') + '</p>' +
    (forced ? '<p class="st-gate-land-tip">' + t('forceLead') + '</p>' : '') +
    (modalMode ? '<p class="st-gate-land-tip">' + t('modalLead') + '</p>' : '') +
    '<button class="st-gate-primary" type="button" data-gate-go="pwd">' + t('pwdSubmitPlain') + '</button>' +
    '<div class="st-gate-quick' + (moreExpanded ? ' is-expanded' : '') + '">' + quick.join('') + '</div>' +
    termsHtml() +
    landLocalHtml() +
  '</div>';
}

// 三个页面各自独立页头（不同图标、标题、引导语），去掉把所有入口挤在一张卡片里的 tab 条
function pageHeadHtml() {
  const pages = {
    pwd: { title: t('pagePwd'), lead: t('pwdLead'), ic: 'shield' },
    code: { title: t('pageCode'), lead: t('codeLead'), ic: 'spark' },
    register: { title: t('pageReg'), lead: t('regLead'), ic: 'user' },
    methods: { title: t('methodsTitle'), lead: t('methodsLead'), ic: 'layers' },
    recover: { title: t('recoverTitle'), lead: t('recoverLead'), ic: 'alert' },
    second: { title: t('sfTitle'), lead: t('sfLead'), ic: 'shield' },
  };
  const p = pages[currentTab] || pages.pwd;
  return '<div class="st-gate-page" data-gate-page="' + currentTab + '">' +
    '<span class="st-gate-page-ic" aria-hidden="true">' + icon(p.ic) + '</span>' +
    '<h2 class="st-gate-page-title">' + p.title + '</h2>' +
  '</div>';
}

// 图3风格内页页头：左上返回箭头 + 顶部小标题 + 大号加粗主标题（大留白）
function subPageHeadHtml() {
  const top = (currentTab === 'code' || currentTab === 'register') ? t('phoneTitle') : currentTab === 'pwd' ? t('pagePwd') : t('pageReg');
  return '<div class="st-gate-subhead">' +
    '<button class="st-gate-arrow" type="button" data-gate-back aria-label="' + t('backToLand') + '" title="' + t('backToLand') + '">' + icon('arrowLeft') + '</button>' +
    '<div class="st-gate-subhead-top">' + top + '</div>' +
    '<h2 class="st-gate-subhead-title">' + t('signInUnlock') + '</h2>' +
  '</div>';
}

// 图4风格授权确认弹窗（灰色遮罩 + 白色圆角卡片 + Confirm / Cancel）
function confirmModalHtml(provider) {
  return '<div class="st-gate-confirm" data-gate-confirm-layer role="dialog" aria-modal="true" aria-label="' + t('confirmTitle') + '">' +
    '<div class="st-gate-confirm-card">' +
      '<h3>' + t('confirmTitle') + '</h3>' +
      '<p>' + t('confirmBody') + ' ' +
        '<button class="st-gate-confirm-link" type="button" data-gate-terms-open>' + t('confirmPrivacy') + '</button> ' +
        t('confirmAnd') + ' ' +
        '<button class="st-gate-confirm-link" type="button" data-gate-terms-open>' + t('confirmService') + '</button>。' +
      '</p>' +
      '<p class="st-gate-err st-gate-confirm-err" data-gate-err hidden></p>' +
      '<button class="st-gate-confirm-ok" type="button" data-gate-oauth="' + provider + '">' + t('confirmOk') + '</button>' +
      '<button class="st-gate-confirm-cancel" type="button" data-gate-confirm-cancel>' + t('confirmCancel') + '</button>' +
    '</div>' +
  '</div>';
}

function termsModalHtml() {
  return '<div class="st-gate-confirm" data-gate-terms-layer role="dialog" aria-modal="true" aria-label="' + t('termsTitle') + '">' +
    '<div class="st-gate-confirm-card">' +
      '<h3>' + t('termsTitle') + '</h3>' +
      '<p>' + t('termsBody') + '</p>' +
      '<button class="st-gate-confirm-ok" type="button" data-gate-terms-close>' + t('confirmCancel') + '</button>' +
    '</div>' +
  '</div>';
}

// 底部双入口：忘记密码？ / 没有账户？（斜杠分隔，分别进入验证码登录页与注册页）
function navHtml(items) {
  if (!items || !items.length) return '';
  return '<div class="st-gate-nav">' + items.map((it, i) =>
    (i ? '<span class="st-gate-nav-sep" aria-hidden="true">/</span>' : '') +
    '<button class="st-gate-nav-link" type="button" data-gate-go="' + it.go + '">' + it.label + '</button>'
  ).join('') + '</div>';
}

function accountField() {
  return '<label class="st-gate-field"><span>' + t('account') + '</span>' +
    '<input type="text" autocomplete="username" spellcheck="false" autocapitalize="off" maxlength="254" data-gate-account placeholder="' + t('accountPh') + '"></label>';
}

function codeField() {
  return '<label class="st-gate-field"><span>' + t('code') + '</span>' +
    '<div class="st-gate-code-row"><input type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="8" data-gate-code placeholder="' + t('codePh') + '">' +
    '<button class="btn" type="button" data-gate-getcode>' + t('getCode') + '</button></div></label>';
}

function pwdField(labelKey, phKey, attr, autocomplete) {
  return '<label class="st-gate-field"><span>' + t(labelKey) + '</span>' +
    '<span class="st-gate-pwd-wrap"><input type="password" autocomplete="' + autocomplete + '" maxlength="64" ' + attr + ' placeholder="' + t(phKey) + '">' +
    '<button class="st-gate-eye" type="button" data-gate-eye tabindex="-1" aria-label="' + t('show') + '" title="' + t('show') + '">' + icon('eye') + '</button></span></label>';
}

function rulesHtml() {
  const ruleLabels = {
    len: t('ruleLen'), upper: t('ruleUpper'), lower: t('ruleLower'),
    digit: t('ruleDigit'), symbol: t('ruleSymbol'),
  };
  return '<div class="st-gate-rules-wrap">' +
    '<div class="st-gate-rules-title">' + t('pwdRuleTitle') + '</div>' +
    '<div class="st-gate-rules" data-gate-rules role="list" aria-label="' + t('pwdRuleTitle') + '">' +
      passwordRules('').map((r) =>
        '<span class="st-gate-rule' + (r.required ? '' : ' is-optional') + '" data-rule="' + r.key + '" role="checkbox" aria-readonly="true" aria-checked="false">' +
          '<i class="st-gate-rule-mark" aria-hidden="true"></i><span>' + escapeHtml(ruleLabels[r.key] || r.label) + '</span></span>').join('') +
    '</div></div>';
}

// 「更多」页：把邮箱密码、手机验证码、微信、WorkBuddy、注册与本地/游客全部列出供用户自己选
function methodListHtml() {
  const rows = [
    { key: 'email', title: t('methodEmail'), desc: t('methodEmailDesc'), ic: 'mail', go: 'pwd' },
    { key: 'phone', title: t('methodPhone'), desc: t('methodPhoneDesc'), ic: 'phone', go: 'code' },
    { key: 'wechat', title: t('methodWechat'), desc: t('methodWechatDesc'), brand: 'wechat', confirm: 'wechat' },
    { key: 'workbuddy', title: t('methodWorkBuddy'), desc: t('methodWorkBuddyDesc'), brand: 'workbuddy', confirm: 'workbuddy' },
    { key: 'register', title: t('tabRegister'), desc: t('regLead'), ic: 'user', go: 'register' },
  ];
  let html = '<div class="st-gate-methods">' + rows.map((r) =>
    '<button class="st-gate-method" type="button" data-gate-method="' + r.key + '"' +
      (r.go ? ' data-gate-go="' + r.go + '"' : ' data-gate-confirm="' + r.confirm + '"') + '>' +
      '<span class="st-gate-method-ic' + (r.brand ? ' is-brand' : '') + '" aria-hidden="true">' +
        (r.brand ? BRAND_ICON[r.brand] : icon(r.ic)) + '</span>' +
      '<span class="st-gate-method-txt"><b>' + r.title + '</b></span>' +
      icon('chevronRight') +
    '</button>'
  ).join('') + '</div>';
  // 本地/游客入口只在「更多」页提供，保证云组件不可用或本机有数据时用户不会被锁在门外
  const side = choicesHtml(true);
  if (side) html += '<div class="st-gate-methods-local">' + side + '</div>';
  return html + navHtml([{ go: 'land', label: t('backToLand') }]);
}

function formHtml() {
  if (!cloudAvailable()) return '<p class="st-gate-err">' + t('unavailable') + '</p>';
  if (currentTab === 'pwd') {
    return '<form class="st-gate-form" data-gate-form novalidate>' + accountField() +
      pwdField('pwdLogin', 'pwdLoginPh', 'data-gate-pwd', 'current-password') +
      '<p class="st-gate-err" data-gate-err hidden></p>' +
      '<button class="btn primary st-gate-submit" type="submit" data-gate-submit>' + t('pwdSubmit') + '</button></form>' +
      navHtml([{ go: 'recover', label: t('forgot') }, { go: 'code', label: t('codeTopLink') }]);
  }
  if (currentTab === 'methods') return methodListHtml();
  // 验证码 / 邮箱同一界面：登录与注册合一，有账户直接登录，无账户验证通过即自动注册并登录
  if (currentTab === 'code' || currentTab === 'register') {
    return '<form class="st-gate-form" data-gate-form novalidate>' + accountField() + codeField() +
      '<p class="st-gate-err" data-gate-err hidden></p>' +
      '<button class="btn primary st-gate-submit" type="submit" data-gate-submit>' + t('codeSubmit') + '</button></form>' +
      '<div class="st-gate-row-link"><button class="st-gate-link" type="button" data-gate-recover>' + t('resetPwd') + '</button></div>';
  }
  if (currentTab === 'second') {
    return '<form class="st-gate-form" data-gate-form novalidate>' + accountField() + codeField() +
      '<p class="st-gate-err" data-gate-err hidden></p>' +
      '<button class="btn primary st-gate-submit" type="submit" data-gate-submit>' + t('sfSubmit') + '</button></form>' +
      '<div class="st-gate-row-link"><button class="st-gate-link" type="button" data-gate-back>' + t('back') + '</button></div>';
  }
  return '<form class="st-gate-form" data-gate-form novalidate>' +
    '<label class="st-gate-field"><span>' + t('account') + '</span>' +
      '<input type="email" autocomplete="email" spellcheck="false" maxlength="254" data-gate-account placeholder="' + t('accountPh') + '"></label>' +
    codeField() +
    pwdField('newPassword', 'passwordPh', 'data-gate-pwd', 'new-password') +
    rulesHtml() +
    '<label class="st-gate-field"><span>' + t('confirm') + '</span><input type="password" autocomplete="new-password" maxlength="64" data-gate-pwd2 placeholder="' + t('confirmPh') + '"></label>' +
    '<p class="st-gate-err" data-gate-err hidden></p>' +
    '<button class="btn primary st-gate-submit" type="submit" data-gate-submit>' + t('recoverSubmit') + '</button></form>' +
    '<div class="st-gate-row-link"><button class="st-gate-link" type="button" data-gate-back>' + t('back') + '</button></div>';
}

function choicesHtml(inMethods) {
  // 本地/游客入口只在「更多」页提供；登录落地页与验证码页保持纯净单栏
  if (!inMethods && currentTab !== 'register') return '';
  if (modalMode && !inMethods) return '';
  // 到期强制注册时若云组件可用则不显示本地/游客；但云组件不可用时给本地降级，绝不把用户锁在门外
  if (forced && cloudAvailable() && !inMethods) return '';
  const guestDays = guestDaysLeft();
  return '<div class="st-gate-side-inner">' +
    '<div class="st-gate-side-title">' + t('sideTitle') + '</div>' +
    (hasLocal && !forced ? '<div class="st-gate-local-note">' + t('hasLocal') + '</div>' : '') +
    '<div class="st-gate-choices">' +
      '<button class="st-gate-choice" type="button" data-gate-local>' +
        '<div><b>' + t('localTitle') + '</b><span>' + t('localDesc') + '</span></div>' +
        (hasLocal ? '<span class="st-gate-choice-tag">' + t('expiredTag') + '</span>' : '') +
      '</button>' +
      (!forced ? '<button class="st-gate-choice" type="button" data-gate-guest>' +
        '<div><b>' + t('guestTitle') + (guestDays > 0 && guestDays < 3 ? ' · ' + guestDays + 'd' : '') + '</b><span>' + t('guestDesc') + '</span></div>' +
      '</button>' : '') +
    '</div></div>';
}

function render() {
  const el = ensureRoot();
  el.hidden = false;
  el.classList.toggle('is-modal', modalMode);
  // 落地页与所有简约登录子界面共用同一背景与几何规范（同一位置、同一大小）
  const mini = currentTab === 'pwd' || currentTab === 'code' || currentTab === 'register';
  el.classList.toggle('is-land', (currentTab === 'land' || mini) && !modalMode);
  if (currentTab === 'land') {
    el.innerHTML = '<div class="st-gate-card st-gate-card-land" data-gate-page="land">' +
      (modalMode ? '<button class="icon-btn st-set-close st-gate-x" type="button" data-gate-x aria-label="' + t('close') + '" title="' + t('close') + '">' + icon('close') + '</button>' : '') +
      landingHtml() + '</div>' +
      (confirmProvider ? confirmModalHtml(confirmProvider) : '') +
      (termsOpen ? termsModalHtml() : '');
  } else {
    const side = choicesHtml();
    const minimal = currentTab === 'pwd' || currentTab === 'code' || currentTab === 'register';
    el.innerHTML = '<div class="st-gate-card' + (side ? '' : ' is-solo') + '" data-gate-page="' + currentTab + '">' +
      '<div class="st-gate-grid">' +
        '<div class="st-gate-main">' +
          (minimal ? subPageHeadHtml() : '<div class="st-gate-top">' + brandHtml() +
            (modalMode ? '<button class="icon-btn st-set-close st-gate-x" type="button" data-gate-x aria-label="' + t('close') + '" title="' + t('close') + '">' + icon('close') + '</button>' : '') +
            '</div>' + pageHeadHtml()) +
          formHtml() +
        '</div>' +
        (side ? '<div class="st-gate-side">' + side + '</div>' : '') +
      '</div>' +
    '</div>' +
    (confirmProvider ? confirmModalHtml(confirmProvider) : '') +
    (termsOpen ? termsModalHtml() : '');
  }
  bind();
  paintPwdRules();
  try { el.scrollTop = 0; } catch (e) { /* ignore */ }
  const first = el.querySelector('[data-gate-account]');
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

function submitLabel() {
  if (currentTab === 'register' || currentTab === 'code') return t('codeSubmit');
  if (currentTab === 'recover') return t('recoverSubmit');
  if (currentTab === 'second') return t('sfSubmit');
  return t('pwdSubmit');
}
function submitBusy(busy, label) {
  const b = root && root.querySelector('[data-gate-submit]');
  if (!b) return;
  b.disabled = busy;
  // 失败/完成后恢复当前页签的提交按钮文案，避免按钮一直停在“正在同步…”
  b.textContent = busy ? (label || b.textContent) : submitLabel();
}

function accountOf() {
  const el = root && root.querySelector('[data-gate-account]');
  return el ? el.value.trim() : '';
}

// 验证码登录/注册合一：新账户无需在界面上另填密码，用密码学随机强密码在云端完成注册并登录。
// 该密码只临时传给 verifyOtp（云端认证服务保管），不展示、不落本地存储；已有账户会忽略它直接登录。
function ephemeralPassword() {
  const U = 'ABCDEFGHJKLMNPQRSTUVWXYZ', L = 'abcdefghijkmnopqrstuvwxyz', D = '23456789';
  const ALL = U + L + D;
  const rand = (n) => {
    const buf = new Uint32Array(1);
    if (typeof globalThis !== 'undefined' && globalThis.crypto && globalThis.crypto.getRandomValues) {
      globalThis.crypto.getRandomValues(buf);
    } else {
      buf[0] = Math.floor(Math.random() * 0xffffffff);
    }
    return buf[0] % n;
  };
  const chars = [U[rand(U.length)], L[rand(L.length)], D[rand(D.length)]];
  for (let i = 0; i < 13; i++) chars.push(ALL[rand(ALL.length)]);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = rand(i + 1), tmp = chars[i]; chars[i] = chars[j]; chars[j] = tmp;
  }
  return chars.join('');
}

function showError(e, fallback) {
  const code = String((e && e.message) || e || '');
  const known = {
    'bad-identifier': t('wrongAccount'),
    'bad-email': t('wrongEmail'),
    'need-code': t('needCode'),
    'need-recovery-code': t('needCode'),
    'code-expired': t('codeExpired'),
    'need-password': currentTab === 'pwd' ? t('needLoginPwd') : t('needPwd'),
    'second-factor-not-bound': t('sfWrong'),
  };
  if (known[code]) { err(known[code]); return; }
  const friendly = friendlyError(e, fallback || t('opFail'));
  err(lang() === 'en' ? translateToEnglish(friendly) : friendly);
}

function bind() {
  if (!root) return;
  const x = root.querySelector('[data-gate-x]');
  if (x) x.addEventListener('click', closeModal);
  root.querySelectorAll('[data-gate-go]').forEach((btn) => {
    btn.addEventListener('click', () => {
      currentTab = btn.getAttribute('data-gate-go');
      confirmProvider = null; termsOpen = false; moreExpanded = false;
      clearInterval(countdownTimer); countdown = 0;
      render();
    });
  });
  // 「更多」就地展开同排圆球（更多按钮消失），不跳长列表页
  const moreBtn = root.querySelector('[data-gate-more]');
  if (moreBtn) moreBtn.addEventListener('click', () => { moreExpanded = true; render(); });
  // 「更多」页或落地页的微信/WorkBuddy：先弹图4确认弹窗，确认后再走 OAuth
  root.querySelectorAll('[data-gate-confirm]').forEach((btn) => {
    btn.addEventListener('click', () => {
      confirmProvider = btn.getAttribute('data-gate-confirm');
      render();
    });
  });
  const cCancel = root.querySelector('[data-gate-confirm-cancel]');
  if (cCancel) cCancel.addEventListener('click', () => { confirmProvider = null; render(); });
  root.querySelectorAll('[data-gate-terms-open]').forEach((btn) => {
    btn.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); termsOpen = true; render(); });
  });
  const tClose = root.querySelector('[data-gate-terms-close]');
  if (tClose) tClose.addEventListener('click', () => { termsOpen = false; render(); });
  const form = root.querySelector('[data-gate-form]');
  const accountEl = root.querySelector('[data-gate-account]');
  const codeEl = root.querySelector('[data-gate-code]');
  const getBtn = root.querySelector('[data-gate-getcode]');
  if (accountEl) accountEl.addEventListener('input', () => err(''));
  const pwdEl = root.querySelector('[data-gate-pwd]');
  if (pwdEl && (currentTab === 'register' || currentTab === 'recover')) pwdEl.addEventListener('input', () => { err(''); paintPwdRules(); });
  root.querySelectorAll('[data-gate-eye]').forEach((eye) => {
    eye.addEventListener('click', () => {
      const input = eye.parentElement && eye.parentElement.querySelector('input');
      if (!input) return;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      eye.innerHTML = show ? icon('eyeOff') : icon('eye');
      eye.setAttribute('aria-label', show ? t('hide') : t('show'));
      eye.setAttribute('title', show ? t('hide') : t('show'));
    });
  });
  if (getBtn) {
    getBtn.addEventListener('click', async () => {
      const raw = accountOf();
      const id = parseIdentifier(raw);
      if (!id || (currentTab === 'recover' && id.kind !== 'email')) {
        err(currentTab === 'recover' ? t('wrongEmail') : t('wrongAccount'));
        if (accountEl) accountEl.focus();
        return;
      }
      err(''); getBtn.disabled = true;
      try {
        const r = currentTab === 'second'
          ? await sendSecondFactorCode(id.value)
          : currentTab === 'recover'
          ? await sendEmailRecoveryCode(id.value)
          : await sendCode(id.value);
        if (r && r.isExistingUser && currentTab === 'register') err(t('existingAccount'));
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
        showError(e, t('sendCodeFail'));
      }
    });
  }
  if (form) form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (submitting) return;
    const raw = accountOf();
    const id = parseIdentifier(raw);
    if (!id || (currentTab === 'recover' && id.kind !== 'email')) {
      err(currentTab === 'recover' ? t('wrongEmail') : t('wrongAccount'));
      if (accountEl) accountEl.focus();
      return;
    }
    const code = codeEl ? codeEl.value.trim() : '';
    const pwdEl2 = root.querySelector('[data-gate-pwd]');
    const pwd = pwdEl2 ? pwdEl2.value : '';
    if (currentTab === 'recover') {
      if (!passwordValid(pwd)) { paintPwdRules(); err(t('needPwd')); if (pwdEl2) pwdEl2.focus(); return; }
      const pwd2 = root.querySelector('[data-gate-pwd2]');
      if (!pwd2 || pwd2.value !== pwd) { err(t('pwdMismatch')); return; }
    }
    if (currentTab === 'pwd' && !pwd) { err(t('needLoginPwd')); return; }
    if (currentTab !== 'pwd' && !code) { err(t('needCode')); return; }
    err(''); submitting = true; submitBusy(true, t('syncing'));
    try {
      if (currentTab === 'pwd') {
        await signInWithPassword(id.value, pwd);
        // 开启「账户安全加强」时，密码正确后仍需一次绑定邮箱/手机验证码才能进入
        const boost = await getSecurityBoost().catch(() => false);
        if (boost) {
          submitting = false;
          clearInterval(countdownTimer);
          countdown = 0;
          currentTab = 'second';
          render();
          return;
        }
      }
      else if (currentTab === 'second') await verifySecondFactorCode(code);
      else if (currentTab === 'recover') await completeEmailRecovery(code, pwd);
      // 验证码/邮箱注册登录合一：已有账户直接登录，新账户由 ephemeralPassword 现场生成强密码完成注册并登录
      else await verifyCode(id.value, code, ephemeralPassword());
      const msg = currentTab === 'recover' ? t('recoverOk') : t('loginOk');
      try { await loadProfileFromCloud(); } catch (e) { /* 资料表暂不可用不阻断 */ }
      try { await syncNow('sign-in'); } catch (e) { /* 同步失败会写入 meta 并在侧栏提示 */ }
      pass();
      toast(msg);
    } catch (e) {
      submitting = false;
      showError(e, t('authFail'));
      submitBusy(false);
    }
  });
  const oauthBtns = root.querySelectorAll('[data-gate-oauth]');
  oauthBtns.forEach((btn) => btn.addEventListener('click', async () => {
    const provider = btn.getAttribute('data-gate-oauth');
    btn.disabled = true;
    err('');
    try {
      if (provider === 'workbuddy') await startWorkBuddyLogin();
      else await startWechatLogin();
    } catch (e) {
      btn.disabled = false;
      // 授权失败不外露 SDK 英文原文，给明确可操作的中文提示
      const msg = provider === 'workbuddy' ? t('oauthFail') : t('wechatFail');
      const box = root.querySelector('[data-gate-confirm-layer] [data-gate-err]');
      if (box) { box.textContent = msg; box.hidden = false; }
      else err(msg);
      toast(msg);
    }
  }));
  const rec = root.querySelector('[data-gate-recover]');
  if (rec) rec.addEventListener('click', () => { currentTab = 'recover'; clearInterval(countdownTimer); countdown = 0; render(); });
  const back = root.querySelector('[data-gate-back]');
  if (back) back.addEventListener('click', () => { currentTab = 'land'; confirmProvider = null; termsOpen = false; moreExpanded = false; clearInterval(countdownTimer); countdown = 0; render(); });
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
// opts.modal = true：途中升级用「设置同款小窗口」，先同步关掉设置窗口，再浮在学习主界面前
export function openGate(opts) {
  window.__GATE_ACTIVE__ = true;
  modalMode = Boolean(opts && opts.modal);
  forced = !modalMode && Boolean(opts && opts.force);
  currentTab = (opts && opts.tab) || 'land';
  confirmProvider = null;
  termsOpen = false;
  moreExpanded = false;
  hasLocal = false;
  submitting = false;
  if (modalMode) {
    try { document.dispatchEvent(new CustomEvent('cuoti:close-settings')); } catch (e) { /* ignore */ }
  }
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
  modalMode = false;
  window.__GATE_ACTIVE__ = true;
  try { await initCloud(); } catch (e) { /* 云组件不可用不阻断 */ }
  const id = readIdentity();
  const session = getSession();
  // 本地用户：直接放行
  if (id && id.mode === 'local') { pass(); return false; }
  // 云账户且会话有效：直接放行。首轮资料拉取与学习数据同步由上方 initCloud 统一处理：
  // 自动备份模式按「自动备份」语义拉取合并并上传；手动备份模式只做非破坏性拉取合并，不自动上传。
  // 这里只等待同一份同步 Promise，保证云端数据先合并进本机再进入应用，不重复发起同步。
  if (id && id.mode === 'cloud' && session) {
    pass();
    try { await waitForCloudBootSync(); } catch (e) { /* 同步失败不阻断进入，错误已写入 meta */ }
    return false;
  }
  // 无身份记录（首次打开）或游客到期或云会话失效 → 门禁
  const expire = guestExpired();
  forced = expire || Boolean(id && id.mode === 'cloud');
  currentTab = 'land';
  confirmProvider = null;
  termsOpen = false;
  moreExpanded = false;
  hasLocal = await hasLocalData();
  render();
  return new Promise((resolve) => {
    const prev = passResolve;
    passResolve = () => { if (typeof prev === 'function') prev(); resolve(false); };
  });
}
