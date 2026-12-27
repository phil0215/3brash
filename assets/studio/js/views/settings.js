// 三把刷 · 学习设置（底部滑入的居中设置窗口）
import { escapeHtml, studioExportFull, backupKind, DEFAULT_SETTINGS, DEFAULT_SHORTCUTS, SHORTCUT_IDS, sanitizeShortcuts, normalizeShortcutKey, shortcutKeyLabel, loadStudyHistory, countStudyDrafts, loadProfile } from '../store.js';
import { QUOTA_MB, OVER_MB, GRACE_DAYS, utf8Bytes, mbOf, bandOf, evaluateQuota, evaluateOverLimit, readOverState, cancelOverLimit, readNotices, quotaLabel } from '../quota.js';
import { clearBrowserCache } from '../cache.js';
import { icon } from '../icons.js';
import { confirmDialog, openModal, downloadText, toast } from '../ui.js';
import { checkForUpdate, applyUpdate } from '../updater.js';
import { getSession, readMeta, readIdentity, isDirty as isCloudDirty, syncNow as cloudSyncNow, pullAndMerge, friendlyError, requestQuotaUpgrade, readQuotaUpgrade, checkOverLimit } from '../cloud.js';
import { getLang, setLang, translateTree, translateText, getLanguages, getLangMeta, isChineseLang } from '../i18n.js';
import { accountPaneHtml, profilePaneHtml, attachAccountPane, detachAccountPane, flushAccountPane, accountPaneClick, accountPaneInput, accountPaneFocusOut, accountPaneChange, profileDisplayName } from './account.js';
import { securityPaneHtml, attachSecurityPane, detachSecurityPane, hydrateSecurityPane, securityPaneClick, securityPaneInput, refreshSecurityMetaDom } from './security.js';
import { notificationPermission, requestNotificationPermission, sendTestNotification } from '../notifications.js';
import { renderHome } from './home.js';

const CATS = [
  // 个人资料不在左栏导航显示：由设置顶部「小丽同学」账户块与「账户管理」里的入口打开（同豆包「我的」）
  { id: 'profile', label: '个人资料', short: '资料', icon: 'user', group: 'account', tone: 'blue', hidden: true },
  { id: 'account', label: '账户管理', short: '账户', icon: 'user', group: 'account', tone: 'blue' },
  { id: 'security', label: '账户安全', short: '安全', icon: 'shield', group: 'account', tone: 'green' },
  { id: 'general', label: '通用设置', short: '通用', icon: 'settings', group: 'pref', tone: 'gray' },
  { id: 'notifications', label: '通知与提醒', short: '通知', icon: 'bell', group: 'pref', tone: 'purple' },
  { id: 'appearance', label: '外观与显示', short: '外观', icon: 'sun', group: 'pref', tone: 'green' },
  { id: 'personalize', label: '个性化与颜色', short: '配色', icon: 'palette', group: 'pref', tone: 'orange' },
  { id: 'practice', label: '训练与答题', short: '训练', icon: 'play', group: 'pref', tone: 'blue' },
  { id: 'overview', label: '首页与统计', short: '首页', icon: 'chart', group: 'pref', tone: 'teal' },
  { id: 'backup', label: '云端与空间', short: '云空间', icon: 'cloud', group: 'data', tone: 'blue' },
  { id: 'data', label: '数据与备份', short: '数据', icon: 'download', group: 'data', tone: 'gray' },
  { id: 'shortcuts', label: '快捷键', short: '快捷键', icon: 'keyboard', group: 'data', tone: 'gray' },
  { id: 'help', label: '帮助与反馈', short: '帮助', icon: 'help', group: 'about', tone: 'purple' },
  { id: 'about', label: '关于三把刷', short: '关于', icon: 'info', group: 'about', tone: 'blue' }
];

const BACKUP_INTERVALS = [
  [5, '每 5 分钟'], [15, '每 15 分钟'], [30, '每 30 分钟'],
  [60, '每 1 小时'], [180, '每 3 小时'], [360, '每 6 小时'], [720, '每 12 小时'],
  [1440, '每 1 天'], [4320, '每 3 天'], [10080, '每 7 天']
];

const REMINDER_INTERVALS = [
  [15, '每 15 分钟'], [30, '每 30 分钟'], [60, '每 1 小时'],
  [120, '每 2 小时'], [180, '每 3 小时'], [360, '每 6 小时']
];

const ACCENT_OPTIONS = [
  ['indigo', '靛蓝', '#4F46E5'],
  ['teal', '青绿', '#0D9488'],
  ['rose', '玫红', '#E11D48'],
  ['amber', '琥珀', '#C2410C'],
  ['violet', '紫罗', '#7C3AED'],
  ['slate', '石墨', '#475569']
];

// 左栏分组（顺序必须与 CATS 完全一致，键盘上下切换按 CATS 顺序走）
const NAV_GROUPS = [
  { label: '账户', ids: ['account', 'security'] },
  { label: '应用', ids: ['general', 'notifications', 'appearance', 'personalize', 'practice', 'overview'] },
  { label: '数据', ids: ['backup', 'data', 'shortcuts'] },
  { label: '其他', ids: ['help', 'about'] }
];

function hexToRgba(hex, alpha) {
  const h = String(hex || '').replace('#', '');
  const n = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const v = parseInt(n, 16);
  if (!Number.isFinite(v) || n.length !== 6) return 'rgba(79,70,229,' + alpha + ')';
  return 'rgba(' + ((v >> 16) & 255) + ',' + ((v >> 8) & 255) + ',' + (v & 255) + ',' + alpha + ')';
}

// 设置窗里的实时预览岛（外观与显示 / 个性化与颜色）：直接照主界面首页渲染（侧栏 + 顶栏 + 首页内容），
// 放进 1280×600 的隔离 iframe 再整体缩放，避免外层视口媒体查询/重复 id 干扰；主题、主题色、圆角、密度、字体、侧栏状态实时跟随。
function buildHomePreviewDoc(ctx, side) {
  const shell = document.querySelector('.st-app');
  if (!shell) return '';
  const clone = shell.cloneNode(true);
  clone.removeAttribute('id');
  clone.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
  const sheet = clone.querySelector('.st-sheet');
  if (sheet) sheet.remove();
  clone.classList.remove('side-mini', 'side-hidden', 'notebook-mode');
  if (side === 'mini') clone.classList.add('side-mini');
  else if (side === 'hidden') clone.classList.add('side-hidden');
  clone.querySelectorAll('.st-nav-item').forEach((a) => {
    a.classList.toggle('active', a.getAttribute('data-route') === 'home');
  });
  const tabs = clone.querySelector('.st-topbar-inner');
  if (tabs) tabs.innerHTML = '<a class="st-top-tab is-active" href="#/home" aria-current="page">' + L('首页', 'Home') + '</a>';
  const view = clone.querySelector('.st-view');
  if (view) {
    const tmp = document.createElement('div');
    try {
      renderHome(tmp, ctx);
      if (tmp.innerHTML) {
        if (getLang() !== 'zh') { try { translateTree(tmp); } catch (e) { /* ignore */ } }
        view.innerHTML = tmp.innerHTML;
      }
    } catch (e) { /* 渲染失败时保留当前视图，至少不空白 */ }
  }
  const root = document.documentElement;
  const attrs = ['lang', 'data-theme', 'data-accent', 'data-corners', 'data-density', 'data-font', 'data-lang']
    .map((k) => {
      const v = k === 'lang' ? root.getAttribute('lang') : root.getAttribute(k);
      return v != null && v !== '' ? ' ' + k + '="' + escapeHtml(v) + '"' : '';
    }).join('');
  const rootStyle = escapeHtml(root.getAttribute('style') || '');
  const links = Array.from(document.querySelectorAll('link[rel="stylesheet"]'))
    .map((l) => l.getAttribute('href'))
    .filter((h) => h && !/\/\/(fonts\.|cdn)/.test(h))
    .map((h) => '<link rel="stylesheet" href="' + escapeHtml(h) + '">').join('');
  return '<!doctype html><html' + attrs + ' style="' + rootStyle + '"><head><meta charset="utf-8">' + links +
    '<style>' +
    'html,body{margin:0!important;width:1280px!important;height:600px!important;overflow:hidden!important;background:var(--bg)!important}' +
    'body{font-family:var(--font)!important;color:var(--ink)!important;-webkit-font-smoothing:antialiased}' +
    '.st-app{display:flex!important;flex-direction:row!important;width:1280px!important;height:600px!important;min-height:0!important;overflow:hidden!important}' +
    '.st-main{flex:1 1 auto!important;min-width:0!important;height:600px!important;min-height:0!important}' +
    '.st-side{position:relative!important;top:auto!important;height:600px!important;min-height:0!important;overflow:hidden!important;flex-direction:column!important;align-items:stretch!important;border-right:1px solid var(--line)!important;border-bottom:0!important}' +
    '.st-app.side-mini .st-side{width:76px!important;flex-basis:76px!important}' +
    '.st-app.side-hidden .st-side{width:0!important;flex-basis:0!important;min-width:0!important;padding:0!important;border-right-width:0!important;opacity:0!important;visibility:hidden!important}' +
    '.st-view{height:600px!important;overflow:hidden!important;padding-bottom:0!important;flex:1 1 auto!important}' +
    '.st-side,.st-brand,.st-brand-text,.st-side-toggle,.st-side-toggle .ic,.st-nav-item,.st-view{transition:none!important;animation:none!important}' +
    '.st-topbar{position:relative!important;flex:none!important}' +
    '.st-side-open{display:none!important}' +
    'body{pointer-events:none!important;user-select:none!important}' +
    '</style></head><body class="' + (document.body.classList.contains('reduce-motion') ? 'reduce-motion' : '') + '">' + clone.outerHTML + '</body></html>';
}

function livePreviewHtml(ctx) {
  const st = (ctx && ctx.settings) || {};
  const side = typeof ctx.getSidebarMode === 'function' ? ctx.getSidebarMode() : 'expanded';
  const theme = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  const doc = buildHomePreviewDoc(ctx || {}, side);
  if (!doc) return '';
  return '<section class="set-preview" data-live-preview aria-hidden="true">' +
    '<div class="set-preview-head">' +
      '<div class="set-preview-title"><b>实时预览</b></div>' +
      '<span class="set-preview-tag">' + (theme === 'dark' ? '深色' : '浅色') + '</span>' +
    '</div>' +
    '<div class="set-preview-stage' + (theme === 'dark' ? ' is-dark' : '') + '">' +
      '<div class="pv-real" data-pv-real>' +
        '<iframe class="pv-real-frame" tabindex="-1" scrolling="no" aria-hidden="true" title="主界面预览" srcdoc="' + escapeHtml(doc) + '"></iframe>' +
      '</div>' +
    '</div>' +
  '</section>';
}

let previewRO = null;
function wireLivePreviewScale() {
  if (previewRO) { try { previewRO.disconnect(); } catch (e) { /* ignore */ } previewRO = null; }
  if (!sheetLayer || closing) return;
  const box = sheetLayer.querySelector('[data-pv-real]');
  if (!box) return;
  const fit = () => {
    const w = box.clientWidth;
    if (w > 0) box.style.setProperty('--pv-scale', String(w / 1280));
  };
  fit();
  if (typeof ResizeObserver === 'function') {
    previewRO = new ResizeObserver(fit);
    previewRO.observe(box);
  }
}

function refreshLivePreview() {
  if (!sheetLayer || closing) return;
  const old = sheetLayer.querySelector('[data-live-preview]');
  if (!old || !sheetCtx) return;
  const tmp = document.createElement('div');
  tmp.innerHTML = livePreviewHtml(sheetCtx);
  const next = tmp.firstElementChild;
  if (!next) return;
  old.replaceWith(next);
  wireLivePreviewScale();
}

const SHORTCUT_ACTIONS = [
  { id: 'prev', label: '上一题' },
  { id: 'next', label: '下一题' },
  { id: 'submit', label: '提交答案 / 下一题' },
  { id: 'mark', label: '标记 / 取消标记本题' },
  { id: 'scratch', label: '打开草稿板' },
  { id: 'calc', label: '打开计算器' }
];

let sheetLayer = null;
let sheetCtx = null;
let recordingShortcut = null;
let activeCat = 'general';
let returnFocus = null;
let closeTimer = null;
let keyHandler = null;
let scrollLock = null;
let closing = false;
let dirty = false;
let deepLinkOpen = false;
let langOpen = false;
let langBusy = false;
let navQuery = '';
let navSearchIndex = null;
let updateState = null;

function reducedMotion() {
  return !!(document.body && document.body.classList.contains('reduce-motion'));
}

function L(zh, en) { return getLang() === 'en' ? en : zh; }

function profileAvatarInner(profile, nameOverride) {
  if (profile && profile.avatar) return '<img src="' + escapeHtml(profile.avatar) + '" alt="">';
  const name = String(nameOverride || profileDisplayName(profile)).trim();
  const ch = Array.from(name)[0] || '学';
  return '<span data-no-i18n>' + escapeHtml(ch.toUpperCase()) + '</span>';
}

function headerProfileHtml() {
  const profile = loadProfile();
  const liveInput = sheetLayer && (activeCat === 'account' || activeCat === 'profile') ? sheetLayer.querySelector('[data-acct-name]') : null;
  const liveName = liveInput ? String(liveInput.value || '').trim() : '';
  const name = liveName || profileDisplayName(profile);
  let signed = false;
  try { signed = Boolean(getSession()); } catch (e) { signed = false; }
  let identity = null;
  try { identity = readIdentity(); } catch (e) { identity = null; }
  const cloud = signed || !!(identity && identity.mode === 'cloud');
  const status = cloud ? L('云端已连接', 'Cloud connected') : L('本机模式', 'Local mode');
  return '<button type="button" class="st-set-profile" data-set-cat="profile" data-focus-key="profile:profile" title="' + escapeHtml(L('个人资料', 'Personal profile')) + '">' +
    '<span class="st-set-profile-avatar">' + profileAvatarInner(profile, liveName || name) + '</span>' +
    '<span class="st-set-profile-meta"><b class="st-set-profile-name"' + ((liveName || (profile && profile.name)) ? ' data-no-i18n' : '') + '>' + escapeHtml(name) + '</b><small class="st-set-profile-sub">' + status + '</small></span>' +
    icon('chevronRight', 'st-set-profile-chev') + '</button>';
}

function refreshHeaderProfile() {
  if (!sheetLayer) return;
  const slot = sheetLayer.querySelector('[data-set-profile-slot]');
  if (!slot) return;
  slot.innerHTML = headerProfileHtml();
  if (getLang() !== 'zh') translateTree(slot);
}

function lockPageScroll() {
  if (scrollLock) return;
  const gap = Math.max(0, window.innerWidth - document.documentElement.clientWidth);
  scrollLock = { overflow: document.body.style.overflow, paddingRight: document.body.style.paddingRight };
  document.body.style.overflow = 'hidden';
  if (gap > 0) {
    const cur = parseFloat(window.getComputedStyle(document.body).paddingRight) || 0;
    document.body.style.paddingRight = (cur + gap) + 'px';
  }
}

function unlockPageScroll() {
  if (!scrollLock) return;
  document.body.style.overflow = scrollLock.overflow;
  document.body.style.paddingRight = scrollLock.paddingRight;
  scrollLock = null;
}

const ROW_ICON_MAP = {
  '语言': ['globe', 'blue'], 'Language': ['globe', 'blue'],
  '打开错题本时直接进入上次那一本': ['book', 'blue'], 'Open the last notebook directly': ['book', 'blue'],
  '新建错题的解法默认排列': ['layers', 'teal'], 'Default solution layout for new mistakes': ['layers', 'teal'],
  '键盘快捷键': ['keyboard', 'gray'], 'Keyboard shortcuts': ['keyboard', 'gray'],
  '减少动态效果': ['spark', 'purple'], 'Reduce motion': ['spark', 'purple'],
  '通知入口显示未读角标': ['bell', 'purple'], 'Show unread badge on the bell': ['bell', 'purple'],
  '系统与更新通知': ['alert', 'blue'], 'System & update notices': ['alert', 'blue'],
  '空间与云同步提醒': ['cloud', 'blue'], 'Storage & cloud sync alerts': ['cloud', 'blue'],
  '今日待复习提醒': ['clock', 'orange'], 'Due-review reminder': ['clock', 'orange'],
  '开启浏览器学习提醒': ['globe', 'purple'], 'Enable browser study reminders': ['globe', 'purple'],
  '提醒方式': ['clock', 'blue'], 'Reminder mode': ['clock', 'blue'],
  '每天提醒时间': ['clock', 'orange'], 'Daily reminder time': ['clock', 'orange'],
  '提醒间隔': ['clock', 'teal'], 'Reminder interval': ['clock', 'teal'],
  '只在有待复习错题时提醒': ['target', 'green'], 'Only remind when mistakes are due': ['target', 'green'],
  '主题': ['sun', 'green'], 'Theme': ['sun', 'green'],
  '题目字号': ['type', 'blue'], 'Question font size': ['type', 'blue'],
  '侧栏显示': ['panel', 'blue'], 'Sidebar display': ['panel', 'blue'],
  '侧栏待复习角标': ['bell', 'orange'], 'Sidebar due-review badge': ['bell', 'orange'],
  '主题色': ['palette', 'orange'], 'Accent color': ['palette', 'orange'],
  '圆角风格': ['layers', 'purple'], 'Corner style': ['layers', 'purple'],
  '界面密度': ['grid', 'teal'], 'Interface density': ['grid', 'teal'],
  '界面字体': ['type', 'purple'], 'Interface font': ['type', 'purple'],
  '每日目标': ['target', 'blue'], 'Daily goal': ['target', 'blue'],
  '单次题量': ['layers', 'blue'], 'Questions per session': ['layers', 'blue'],
  '打乱题目顺序': ['refresh', 'teal'], 'Shuffle questions': ['refresh', 'teal'],
  '显示计时器': ['clock', 'orange'], 'Show timer': ['clock', 'orange'],
  '答对自动下一题': ['play', 'green'], 'Auto-advance on correct': ['play', 'green'],
  '自动切题等待': ['clock', 'purple'], 'Auto-advance delay': ['clock', 'purple'],
  '首页显示连续打卡': ['fire', 'orange'], 'Show streak on home': ['fire', 'orange'],
  '显示上一场成绩': ['award', 'blue'], 'Show last score': ['award', 'blue'],
  '错题分析时间范围': ['chart', 'teal'], 'Analysis time range': ['chart', 'teal'],
  '备份方式': ['cloud', 'blue'], 'Backup mode': ['cloud', 'blue'],
  '自动备份间隔': ['clock', 'teal'], 'Auto-backup interval': ['clock', 'teal']
};

function rowIconHtml(title) {
  const hit = ROW_ICON_MAP[String(title || '')] || ['sliders', 'gray'];
  return '<span class="set-ic tone-' + hit[1] + '" aria-hidden="true">' + icon(hit[0]) + '</span>';
}

// 外观页主题行：桌面端仿豆包「当前值 + 箭头」悬停右侧展开三项浮层；窄屏回退到分段按钮
function themeRowHtml(theme) {
  const opts = [
    ['system', '跟随系统', 'System', 'monitor'],
    ['light', '浅色模式', 'Light', 'sun'],
    ['dark', '深色模式', 'Dark', 'moon']
  ];
  const cur = opts.find((o) => o[0] === theme) || opts[1];
  const inline = opts.map(([v, zh, en]) => '<button type="button" class="' + (cur[0] === v ? 'on' : '') + '" aria-pressed="' + (cur[0] === v ? 'true' : 'false') + '" data-theme-set="' + v + '" data-focus-key="theme:' + v + '">' + L(zh, en) + '</button>').join('');
  const fly = opts.map(([v, zh, en, ic]) => '<button type="button" class="set-fly-opt' + (cur[0] === v ? ' on' : '') + '" role="menuitemradio" aria-checked="' + (cur[0] === v ? 'true' : 'false') + '" data-theme-set="' + v + '">' + icon(ic) + '<span>' + L(zh, en) + '</span>' + (cur[0] === v ? icon('check', 'set-fly-check') : '') + '</button>').join('');
  return '<div class="set-row set-row-theme" data-search-desc="' + L('浅色、深色或跟随系统 主题模式', 'Light, dark, or follow system theme mode') + '">' + rowIconHtml(L('主题', 'Theme')) +
    '<div class="set-main"><b>' + L('主题', 'Theme') + '</b></div>' +
    '<div class="seg set-theme-inline" role="group" aria-label="' + L('主题', 'Theme') + '">' + inline + '</div>' +
    '<button type="button" class="set-fly-trigger" data-theme-trigger aria-haspopup="menu" aria-label="' + L('主题', 'Theme') + '"><span data-theme-label>' + L(cur[1], cur[2]) + '</span>' + icon('chevronRight') + '</button>' +
    '<div class="set-flyout" role="menu">' + fly + '</div></div>';
}

function syncThemeRowDom(btn) {
  const row = btn && btn.closest ? btn.closest('.set-row-theme') : null;
  if (!row) return;
  const v = btn.getAttribute('data-theme-set');
  row.querySelectorAll('[data-theme-set]').forEach((b) => {
    const on = b.getAttribute('data-theme-set') === v;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.setAttribute('aria-checked', on ? 'true' : 'false');
  });
  row.querySelectorAll('.set-fly-opt').forEach((b) => {
    const ck = b.querySelector('.set-fly-check');
    if (b.classList.contains('on')) { if (!ck) b.insertAdjacentHTML('beforeend', icon('check', 'set-fly-check')); }
    else if (ck) ck.remove();
  });
  const lab = row.querySelector('[data-theme-label]');
  if (lab) lab.textContent = v === 'dark' ? L('深色模式', 'Dark') : v === 'system' ? L('跟随系统', 'System') : L('浅色模式', 'Light');
}

const HELP_FAQS = [
  ['错题图片放上去会消失或抽搐吗？', 'Do mistake images disappear or jitter?', '错题 图片 保存 自动保存 抽搐 消失 notebook image', 'data', '数据与备份'],
  ['怎么开启云端备份？自动备份间隔在哪改？', 'How do I turn on cloud backup and change the interval?', '云端 备份 自动 间隔 同步 backup cloud', 'backup', '云端与空间'],
  ['怎么开启通知和浏览器学习提醒？', 'How do I turn on notifications and browser reminders?', '通知 提醒 浏览器 权限 声音 notification reminder', 'notifications', '通知与提醒'],
  ['快捷键在哪里改？答题数字键怎么用？', 'Where do I change shortcuts and use number keys?', '快捷键 数字键 方向键 键盘 shortcut keyboard', 'shortcuts', '快捷键'],
  ['主题、字号、侧栏和主题色怎么调？', 'How do I change theme, font size, sidebar and accent color?', '主题 字号 侧栏 颜色 外观 深色 浅色 appearance theme', 'appearance', '外观与显示'],
  ['怎么导出全部数据或从旧版导入？', 'How do I export all data or import from an older version?', '导出 导入 备份 数据 迁移 export import', 'data', '数据与备份'],
  ['换设备或换浏览器后怎样恢复错题和进度？', 'How do I restore mistakes and progress on a new device?', '换设备 恢复 云同步 登录 账号 sync device', 'backup', '云端与空间']
];

// 每个设置页可恢复的默认项（只动偏好，不碰错题/进度/云数据；语言不随页重置）
const PANE_RESET_KEYS = {
  general: ['openLastNotebook', 'notebookSolDir', 'keyboard', 'reduceMotion'],
  notifications: ['notifyBadge', 'notifySystem', 'notifySync', 'notifyStudy', 'notifyBrowser', 'reminderMode', 'reminderTime', 'reminderInterval', 'reminderOnlyDue'],
  appearance: ['theme', 'fontScale', 'showNavBadge'],
  personalize: ['accentColor', 'accentCustom', 'cornerStyle', 'uiDensity', 'fontStyle'],
  practice: ['dailyGoal', 'sessionSize', 'shuffle', 'showTimer', 'autoNext', 'autoNextDelay'],
  overview: ['showHomeStreak', 'showLastResult', 'analyticsRange'],
  backup: ['backupMode', 'backupInterval'],
  shortcuts: ['shortcuts']
};
function requestPaneReset(catId) {
  const keys = PANE_RESET_KEYS[catId];
  if (!keys || !sheetCtx) return;
  confirmDialog({
    title: '恢复本页默认？',
    message: '只会把本页设置恢复为默认值，不会删除错题和练习记录。',
    confirmText: '恢复默认'
  }).then((ok) => {
    if (!ok || !sheetCtx) return;
    recordingShortcut = null;
    const patch = {};
    keys.forEach((k) => { patch[k] = k === 'shortcuts' ? Object.assign({}, DEFAULT_SHORTCUTS) : DEFAULT_SETTINGS[k]; });
    if (catId === 'appearance' && typeof sheetCtx.setSidebarMode === 'function') sheetCtx.setSidebarMode('expanded');
    applyPatch(patch, 'reset:' + catId);
    if (catId === 'backup') document.dispatchEvent(new CustomEvent('cuoti:backup-settings-changed'));
    toast('已恢复本页默认设置');
  });
}

// 061 · Onigiri 页级 Restore Default：白底描边胶囊直接放进 sticky 标题行右侧（与标题同一行）
function paneTitle(title, resetCat) {
  const reset = resetCat
    ? '<button type="button" class="st-set-pane-reset" data-pane-reset="' + resetCat + '" data-focus-key="reset:' + resetCat + '" aria-label="' + L('恢复本页默认设置', 'Restore this page to defaults') + '">' + L('恢复默认', 'Restore Default') + '</button>'
    : '';
  return '<h3 class="st-set-pane-title"><span class="st-set-pane-title-text">' + title + '</span>' + reset + '</h3>';
}

function helpPane(ctx) {
  const chips = ['备份', '通知', '快捷键', '错题', '主题'];
  const chipHtml = chips.map((c) => {
    const en = c === '备份' ? 'Backup' : c === '通知' ? 'Notifications' : c === '快捷键' ? 'Shortcuts' : c === '错题' ? 'Mistakes' : 'Theme';
    return '<button type="button" class="help-chip" data-help-chip="' + L(c, en) + '">' + L(c, en) + '</button>';
  }).join('');
  const qHtml = HELP_FAQS.map(([zh, en, kw, jump, target], i) => {
    const enTarget = { backup: 'Cloud & storage', notifications: 'Notifications', shortcuts: 'Shortcuts', appearance: 'Appearance', data: 'Data & backup' }[jump] || '';
    return '<button type="button" class="help-q" data-help-q data-help-keywords="' + escapeHtml(kw + ' ' + zh + ' ' + en) + '" data-help-jump="' + jump + '" data-focus-key="help:q' + i + '">' +
      '<span class="help-q-num">' + (i + 1) + '</span><span class="help-q-text">' + L(zh, en) + '</span>' +
      '<span class="help-q-go">' + L(target, enTarget) + icon('chevronRight', 'sm') + '</span></button>';
  }).join('');
  return '<div class="st-set-pane" role="tabpanel" id="st-set-panel-help" aria-labelledby="st-set-tab-help">' +
    paneTitle('帮助与反馈') +
    '<div class="help-hero"><span class="set-ic tone-purple">' + icon('help') + '</span><div><b>' + L('遇到问题？先看这里', 'Need a hand? Start here') + '</b><small>' + L('点问题会直接跳到对应的设置页', 'Tap a question to open the matching settings page') + '</small></div></div>' +
    '<div class="help-search"><span class="help-search-ic">' + icon('search', 'sm') + '</span><input class="input" type="search" data-help-search data-focus-key="help:search" placeholder="' + L('搜索设置项与常见问题', 'Search settings and common questions') + '" aria-label="' + L('搜索设置项与常见问题', 'Search settings and common questions') + '"></div>' +
    '<div class="notify-sec-label">' + L('热门问题', 'Popular questions') + '</div>' +
    '<div class="help-chips">' + chipHtml + '</div>' +
    '<div class="help-list">' + qHtml + '<div class="help-empty" data-help-empty hidden>' + L('没有找到相关问题，换个关键词试试', 'No matching questions — try another keyword') + '</div></div>' +
    '<div class="help-actions">' +
      '<button type="button" class="btn" data-help-jump="shortcuts" data-focus-key="help:shortcuts">' + icon('keyboard', 'sm') + '<span>' + L('查看快捷键', 'View shortcuts') + '</span></button>' +
      '<button type="button" class="btn primary" data-help-jump="about" data-focus-key="help:about">' + icon('info', 'sm') + '<span>' + L('关于三把刷', 'About 3brash') + '</span></button>' +
    '</div>' +
  '</div>';
}

function filterHelp(q) {
  if (!sheetLayer) return;
  const norm = String(q || '').trim().toLowerCase();
  let shown = 0;
  sheetLayer.querySelectorAll('[data-help-q]').forEach((el) => {
    const hay = (el.getAttribute('data-help-keywords') + ' ' + el.textContent).toLowerCase();
    const ok = !norm || hay.indexOf(norm) !== -1;
    el.hidden = !ok;
    if (ok) { shown++; const num = el.querySelector('.help-q-num'); if (num) num.textContent = String(shown); }
  });
  const empty = sheetLayer.querySelector('[data-help-empty]');
  if (empty) empty.hidden = !norm || shown > 0;
}

function paneHtmlFor(catId, ctx) {
  return catId === 'profile' ? profilePaneHtml(ctx) :
    catId === 'account' ? accountPaneHtml(ctx) :
    catId === 'security' ? securityPaneHtml() :
    catId === 'general' ? generalPane(ctx) :
    catId === 'notifications' ? notificationsPane(ctx) :
    catId === 'appearance' ? appearancePane(ctx) :
    catId === 'personalize' ? personalizePane(ctx) :
    catId === 'practice' ? practicePane(ctx) :
    catId === 'overview' ? overviewPane(ctx) :
    catId === 'backup' ? backupPane(ctx) :
    catId === 'data' ? dataPane(ctx) :
    catId === 'shortcuts' ? shortcutsPane(ctx) :
    catId === 'help' ? helpPane(ctx) :
    aboutPane(ctx);
}

// 设置窗全局搜索：把 13 个分类的设置行与常见问题离线建成一份索引，不改变任何设置项 DOM 与业务逻辑
const SEARCH_ALIASES = {
  account: ['账户管理 添加账户 多账户 本机账号 头像 昵称 名字 个人ID 个人资料', 'account management add account profile avatar nickname name personal id'],
  security: ['登录 密码 邮箱 手机 绑定 安全 验证', 'sign in login password email phone security'],
  shortcuts: ['快捷键 上一题 下一题 提交 标记 草稿板 计算器 录制', 'keyboard shortcut hotkey prev next submit mark scratch calculator'],
  about: ['关于 版本 更新 检查更新 新版本 工作室 三把刷', 'about version updates check for updates new version studio sanbashua'],
  backup: ['云端 备份 同步 恢复 导出 导入 空间 扩容 缓存 清理', 'cloud backup sync restore export import space quota cache clear']
};
function buildNavSearchIndex(ctx) {
  if (navSearchIndex) return navSearchIndex;
  const items = [];
  const localized = getLang() !== 'zh';
  const en = getLang() === 'en';
  CATS.filter((c) => !c.hidden).forEach((c) => {
    const catLabel = localized ? translateText(c.label) : c.label;
    const catAlias = SEARCH_ALIASES[c.id] ? (en ? SEARCH_ALIASES[c.id][1] : SEARCH_ALIASES[c.id][0]) : '';
    items.push({ cat: c.id, kind: 'cat', title: catLabel, desc: '', catLabel, hay: (catLabel + ' ' + c.label + ' ' + c.short + ' ' + c.id + ' ' + catAlias).toLowerCase() });
    let box;
    try {
      box = document.createElement('div');
      box.innerHTML = paneHtmlFor(c.id, ctx);
      if (localized) translateTree(box);
    } catch (e) { return; }
    box.querySelectorAll('.set-row').forEach((row) => {
      const titleEl = row.querySelector('.set-main b');
      const title = titleEl ? titleEl.textContent.trim() : '';
      if (!title) return;
      // 062 极简：说明字不再显示；只把原来的关键词藏进 data-search-desc 供搜索命中，结果里也不显示说明
      const descRaw = row.getAttribute('data-search-desc') || '';
      const desc = localized && descRaw ? translateText(descRaw) : descRaw;
      items.push({ cat: c.id, kind: 'row', title, desc: '', catLabel, hay: (title + ' ' + desc + ' ' + catLabel).toLowerCase() });
    });
    box.querySelectorAll('[data-help-q]').forEach((q) => {
      const qt = q.querySelector('.help-q-text');
      const title = qt ? qt.textContent.trim() : '';
      if (!title) return;
      items.push({ cat: 'help', kind: 'help', title, desc: catLabel, catLabel, question: title, hay: (title + ' ' + (q.getAttribute('data-help-keywords') || '')).toLowerCase() });
    });
  });
  navSearchIndex = items;
  return items;
}
function searchSettingsItems(q) {
  const norm = String(q || '').trim().toLowerCase();
  if (!norm) return [];
  const terms = norm.split(/\s+/).filter(Boolean);
  const listed = buildNavSearchIndex(sheetCtx).filter((it) => terms.every((t) => it.hay.indexOf(t) !== -1));
  const score = (it) => {
    const t = it.title.toLowerCase();
    if (it.kind === 'cat') return (t.indexOf(norm) !== -1 ? 60 : 30);
    return (t.indexOf(norm) === 0 ? 50 : (t.indexOf(norm) !== -1 ? 40 : 10)) + (it.kind === 'help' ? -5 : 0);
  };
  return listed.map((it) => ({ it, s: score(it) })).sort((a, b) => b.s - a.s).slice(0, 18).map((x) => x.it);
}
function navSearchResultsHtml(q) {
  const hits = searchSettingsItems(q);
  if (!hits.length) return '<div class="st-set-search-empty">' + L('没有找到匹配的设置', 'No matching settings') + '</div>';
  return hits.map((it, i) =>
    '<button type="button" class="st-set-search-hit" data-search-hit data-idx="' + i + '" data-search-cat="' + escapeHtml(it.cat) + '" data-search-kind="' + escapeHtml(it.kind) + '" data-search-title="' + escapeHtml(it.title) + '" data-focus-key="search:hit:' + i + '">' +
      '<span class="sr-cat">' + escapeHtml(it.catLabel) + '</span>' +
      '<span class="sr-title">' + escapeHtml(it.title) + '</span>' +
      (it.kind === 'row' && it.desc ? '<span class="sr-desc">' + escapeHtml(it.desc) + '</span>' : '') +
    '</button>').join('');
}
function updateSearchClear() {
  const btn = sheetLayer && sheetLayer.querySelector('[data-set-search-clear]');
  if (btn) btn.hidden = !navQuery;
}
function renderNavInto(navEl, html, keepScroll) {
  if (!navEl) return;
  const sl = keepScroll ? navEl.scrollLeft : 0;
  const st = keepScroll ? navEl.scrollTop : 0;
  navEl.innerHTML = html;
  navEl.scrollLeft = sl;
  navEl.scrollTop = st;
}
function setNavSearch(q, refocus) {
  if (!sheetLayer) return;
  navQuery = String(q || '').trim();
  updateSearchClear();
  const navEl = sheetLayer.querySelector('[data-set-nav]');
  if (!navEl) return;
  if (navQuery) {
    navEl.setAttribute('aria-label', L('搜索结果', 'Search results'));
    renderNavInto(navEl, navSearchResultsHtml(navQuery), false);
  } else {
    navEl.setAttribute('aria-label', '设置分类');
    renderSheet({ keepScroll: true, keepSearch: true });
  }
  if (refocus) {
    const inp = sheetLayer.querySelector('[data-set-search]');
    if (inp) { try { inp.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  }
}
function clearNavSearch(refocus) {
  if (!sheetLayer) return;
  navQuery = '';
  const inp = sheetLayer.querySelector('[data-set-search]');
  if (inp) inp.value = '';
  updateSearchClear();
  renderSheet({ keepScroll: true, keepSearch: true });
  if (refocus) {
    const n = sheetLayer.querySelector('[data-set-search]');
    if (n) { try { n.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  }
}
function goSearchItem(item) {
  if (!sheetLayer || !item) return;
  navQuery = '';
  const inp = sheetLayer.querySelector('[data-set-search]');
  if (inp) inp.value = '';
  updateSearchClear();
  const sameCat = activeCat === item.cat;
  activateCat(item.cat, { resetScroll: true });
  if (sameCat) renderSheet({ resetScroll: true, focusKey: 'tab:' + item.cat });
  requestAnimationFrame(() => {
    if (!sheetLayer || activeCat !== item.cat) return;
    if (item.kind === 'help') {
      const h = sheetLayer.querySelector('[data-help-search]');
      if (h) { h.value = item.question; filterHelp(item.question); }
      return;
    }
    if (item.kind !== 'row') return;
    const content = sheetLayer.querySelector('[data-set-content]');
    if (!content) return;
    const row = Array.from(content.querySelectorAll('.set-row')).find((r) => {
      const b = r.querySelector('.set-main b');
      return b && b.textContent.trim() === item.title;
    });
    if (!row) return;
    try { row.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' }); } catch (e) { /* ignore */ }
    row.classList.add('is-search-hit');
    setTimeout(() => { if (row.isConnected) row.classList.remove('is-search-hit'); }, 2000);
    const ctl = Array.from(row.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled])'))
      .find((el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden');
    if (ctl) { try { ctl.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  });
}

// 说明文档：把长段解释收进「感叹号」小按钮，点开看详细文档，设置页保持干净
const INFO_DOCS = {
  quota: {
    title: ['云空间与备份说明', 'Cloud storage & backup'],
    paras: [
      ['每个账户最多 500 MB 云端备份空间，按完整备份的真实体积计算（错题、图片、进度、历史与设置）。进度条按用量变色：100–200 MB 蓝色、200–300 MB 绿色、300–400 MB 黄色、400–500 MB 红色。', 'Each account gets up to 500 MB of cloud backup, measured by the real size of the full backup (mistakes, images, progress, history and settings). The bar changes color: 100–200 MB blue, 200–300 MB green, 300–400 MB yellow, 400–500 MB red.'],
      ['到 450 MB 会发提醒并建议升级；到 500 MB 直接发警告。最多可临时超出到 550 MB：若 7 天宽限期内不清理、不导出备份也不申请扩容，会先发警告，再清除多余的约 50 MB（仅裁练习历史、回收站与图片附件，错题文字、错因、文件夹与复习进度都会保留）。', 'At 450 MB you get a reminder with an upgrade suggestion; at 500 MB a warning. You may temporarily go up to 550 MB: if you neither clean up, export a full backup nor request more space within the 7-day grace period, you will be warned and about 50 MB will be removed (only old practice history, recycle bin and image attachments — mistake text, causes, folders and review progress are kept).'],
      ['清理浏览器缓存只删除可再生的静态资源缓存，不会删除任何错题、图片、学习进度或云端备份，也不会减小云端备份体积。', 'Clearing browser cache only removes regenerable static assets. It never deletes mistakes, images, progress or cloud backups, and does not reduce cloud backup size.']
    ]
  },
  cache: {
    title: ['清理浏览器缓存说明', 'Clear browser cache'],
    paras: [
      ['清理缓存只删除浏览器里可再生的静态资源缓存，用来释放本机空间。', 'Clearing cache only removes regenerable static asset cache from this browser to free local space.'],
      ['不会删除任何错题、图片、学习进度或云端备份，因此不会减少云端备份体积。若要减小云端备份，请在错题本中删除不再需要的错题与图片，或先导出完整备份再整理。', 'No mistakes, images, progress or cloud backups are deleted, so your cloud backup size will not change. To reduce cloud usage, delete unneeded mistakes/images in your notebook or export a full backup first.']
    ]
  },
  deviceStorage: {
    title: ['本机存储说明', 'Device storage'],
    paras: [
      ['错题与图片保存在本机浏览器的 IndexedDB / localStorage 中，换设备前请先登录云账户或导出完整备份。', 'Mistakes and images are stored in this browser (IndexedDB / localStorage). Sign in to a cloud account or export a full backup before switching devices.'],
      ['浏览器空间紧张时，可能自动清理未受保护站点的数据。在浏览器站点设置里允许本站保存数据，可申请「已受保护」状态，降低被清理的风险。', 'When disk space is low, browsers may clear data from unprotected sites. Allow this site to save data in your browser settings to request protected status and reduce that risk.']
    ]
  },
  dataBackup: {
    title: ['完整备份与导入说明', 'Full backup & import'],
    paras: [
      ['完整备份包含错题本题目与图片、文件夹、错因库、练习进度、历史与设置。', 'A full backup includes mistakes with images, folders, cause library, progress, history and settings.'],
      ['导入时按 ID 合并：本机已有的错题不覆盖、不删除，只补进本机没有的；也支持旧编辑器导出的错题本备份。', 'Import merges by ID: existing local mistakes are neither overwritten nor deleted, only missing items are added. Older notebook exports are also supported.']
    ]
  },
  backup: {
    title: ['云端备份策略说明', 'Cloud backup policy'],
    paras: [
      ['自动模式下，本机改动先保存在本机，每隔设定间隔自动上传；点「同步」可随时马上上传。', 'In auto mode, changes are saved locally first and a full snapshot uploads at the chosen interval. Click “Sync” to upload immediately.'],
      ['手动模式不会自动上传，改完请点「同步」或切回自动备份。', 'Manual mode never uploads automatically; after changes, click “Sync” or switch back to auto.'],
      ['「同步」只上传本机新增内容，云端已有内容不动；「恢复」只补下云端有、本机没有的内容，不删除本机已有内容。', '“Sync” only uploads local additions and keeps existing cloud data; “Restore” only downloads cloud items missing locally and never deletes local data.']
    ]
  },
  security: {
    title: ['账户与数据安全说明', 'Account & data security'],
    paras: [
      ['密码由云端认证服务保管，前端不保存明文密码。', 'Passwords are kept by the cloud auth service; the frontend never stores plaintext passwords.'],
      ['云端数据按账号隔离，仅本人可见。', 'Cloud data is isolated per account and visible only to you.'],
      ['任何更新或退出登录都不会删除你的本机错题与云端备份。', 'No update or sign-out ever deletes your local mistakes or cloud backups.']
    ]
  },
  notifications: {
    title: ['通知与提醒说明', 'Notifications & reminders'],
    paras: [
      ['浏览器通知由本机浏览器弹出，需要授权，也没有服务器后台推送：浏览器关闭后不会提醒；切到其他标签页时，提醒可能延迟到回到三把刷。', 'Browser notifications come from this device (permission required; no server push): nothing fires after the browser closes, and reminders may be delayed while another tab is active.'],
      ['站内通知中心不受影响，会一直记录版本更新、云同步状态与今日待复习提醒。', 'The in-app notification center is unaffected and keeps version updates, cloud sync status and due-review reminders.'],
      ['「只在有待复习错题时提醒」关闭后，即使今天没有到期错题，到点也会提醒你自由练习。', 'When “Only remind when mistakes are due” is off, reminders still fire for free practice even if nothing is due.']
    ]
  },
  openLast: {
    title: ['打开错题本说明', 'Open notebook'],
    paras: [
      ['开启后，点进错题本会直接回到上次打开的那一本。', 'When on, opening the notebook returns directly to the last notebook you used.'],
      ['关闭则先显示该学科全部错题本列表，再点开具体一本。', 'When off, you see all notebooks for the subject first, then pick one.']
    ]
  },
  notebookSol: {
    title: ['解法默认排列说明', 'Solution layout'],
    paras: [
      ['选择新建错题时解法的默认排列方式：上下栏或左右栏。', 'Choose the default layout for solutions in new mistakes: stacked or side by side.'],
      ['只影响之后新建的错题，已有错题保持原来的排列。', 'Only new mistakes are affected; existing mistakes keep their original layout.']
    ]
  },
  sessionSize: {
    title: ['单次题量说明', 'Questions per session'],
    paras: [
      ['单次题量只对「错题训练」生效，数学训练、阅读训练和刷词使用各自的数量设置。', 'Questions per session applies only to Mistake Practice; Math Training, Reading Practice and Vocabulary use their own settings.']
    ]
  }
};

function infoBtn(docKey) {
  const doc = INFO_DOCS[docKey];
  const label = doc ? L(doc.title[0], doc.title[1]) : L('查看说明', 'View details');
  return '<button type="button" class="info-dot" data-info-doc="' + docKey + '" data-focus-key="info:' + docKey + '" aria-label="' + escapeHtml(label) + '" title="' + escapeHtml(label) + '">' + icon('exclaim') + '</button>';
}

let infoDocTrigger = null;
function closeInfoDoc() {
  if (!sheetLayer) return;
  const layer = sheetLayer.querySelector('[data-info-doc-layer]');
  if (!layer) return;
  layer.remove();
  if (infoDocTrigger && infoDocTrigger.isConnected) { try { infoDocTrigger.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  infoDocTrigger = null;
}

function infoDocHtml(key) {
  const doc = INFO_DOCS[key];
  if (!doc) return '';
  const title = L(doc.title[0], doc.title[1]);
  const extra = [];
  if (key === 'deviceStorage') {
    if (deviceStorageGuard === true) extra.push(L('当前状态：已受保护，浏览器不会自动清理本站错题与图片。', 'Current status: protected — your browser will not auto-clear mistakes or images from this site.'));
    else if (deviceStorageGuard === false) extra.push(L('当前状态：未受保护。建议在浏览器站点设置里允许本站保存数据，降低被自动清理的风险。', 'Current status: not protected. Allow this site to save data in your browser settings to reduce the risk of automatic clearing.'));
    else if (deviceStorageUnsupported) extra.push(L('当前浏览器不支持用量查询，无法判断保护状态。', 'This browser does not support usage queries, so protection status is unknown.'));
  }
  if (key === 'security') {
    extra.push(L('如遇可疑登录或需要退出，可在「云端与空间」中管理登录状态。', 'If you notice suspicious sign-ins or need to sign out, manage sessions from Cloud & storage.'));
  }
  const paras = doc.paras.map((pair) => L(pair[0], pair[1])).concat(extra);
  return '<div class="info-doc-backdrop" data-info-doc-close></div>' +
    '<article class="info-doc" role="dialog" aria-modal="true" aria-label="' + escapeHtml(title) + '">' +
      '<header class="info-doc-head"><span class="info-doc-head-ic" aria-hidden="true">' + icon('exclaim') + '</span><h3>' + escapeHtml(title) + '</h3>' +
        '<button type="button" class="info-doc-close" data-info-doc-close aria-label="' + L('关闭', 'Close') + '" title="' + L('关闭', 'Close') + '">' + icon('close') + '</button></header>' +
      '<div class="info-doc-body">' + paras.map((p) => '<p>' + escapeHtml(p) + '</p>').join('') + '</div>' +
    '</article>';
}

function openInfoDoc(key, trigger) {
  if (!sheetLayer || closing || !INFO_DOCS[key]) return;
  closeInfoDoc();
  infoDocTrigger = trigger || null;
  const layer = document.createElement('div');
  layer.className = 'info-doc-layer';
  layer.setAttribute('data-info-doc-layer', '');
  layer.innerHTML = infoDocHtml(key);
  sheetLayer.appendChild(layer);
  requestAnimationFrame(() => { layer.classList.add('is-open'); const btn = layer.querySelector('.info-doc-close'); if (btn) { try { btn.focus({ preventScroll: true }); } catch (e) { /* ignore */ } } });
}

function rowTitleHtml(title, infoKey) {
  return '<b>' + title + (infoKey ? infoBtn(infoKey) : '') + '</b>';
}

function rowHtml(title, desc, control, cls, infoKey) {
  return '<div class="set-row' + (cls ? ' ' + cls : '') + '"' + (desc ? ' data-search-desc="' + escapeHtml(desc) + '"' : '') + '>' + rowIconHtml(title) + '<div class="set-main">' + rowTitleHtml(title, infoKey) + '</div>' + control + '</div>';
}

function toggleRow(key, title, desc, on, infoKey) {
  return '<div class="set-row"' + (desc ? ' data-search-desc="' + escapeHtml(desc) + '"' : '') + '>' + rowIconHtml(title) +
    '<div class="set-main">' + rowTitleHtml(title, infoKey) + '</div>' +
    '<button class="switch' + (on ? ' on' : '') + '" type="button" role="switch" aria-checked="' + (on ? 'true' : 'false') + '" aria-label="' + title + '" data-toggle="' + key + '" data-focus-key="tog:' + key + '"><i></i></button></div>';
}

function choiceSeg(attr, choiceKey, items, current, focusPrefix, ariaLabel, disabled) {
  return '<div class="seg" role="group" aria-label="' + ariaLabel + '">' +
    items.map(([v, label]) => {
      const on = String(current) === String(v);
      const bind = choiceKey
        ? 'data-choice-key="' + choiceKey + '" data-choice-value="' + v + '"'
        : attr + '="' + v + '"';
      return '<button type="button" class="' + (on ? 'on' : '') + '" aria-pressed="' + (on ? 'true' : 'false') + '" ' +
        (disabled ? 'aria-disabled="true" ' : '') + bind + ' data-focus-key="' + focusPrefix + ':' + v + '">' + label + '</button>';
    }).join('') + '</div>';
}

function selectRow(key, title, ariaLabel, options, current, desc, disabled, infoKey) {
  return '<div class="set-row"' + (desc ? ' data-search-desc="' + escapeHtml(desc) + '"' : '') + '>' + rowIconHtml(title) + '<div class="set-main">' + rowTitleHtml(title, infoKey) + '</div>' +
    '<select class="input set-select" data-setting-select="' + key + '" aria-label="' + ariaLabel + '" data-focus-key="sel:' + key + '"' + (disabled ? ' disabled' : '') + '>' +
      options.map(([n, label]) => '<option value="' + n + '"' + (Number(current) === Number(n) ? ' selected' : '') + '>' + label + '</option>').join('') +
    '</select></div>';
}

function langOptionLabel(l, current) {
  const zhMode = isChineseLang(current);
  if (!zhMode) return escapeHtml(l.native);
  if (l.code === 'zh' || l.code === 'zh-Hant') return escapeHtml(l.native);
  const zhName = current === 'zh-Hant' ? translateText(l.zh) : l.zh;
  return '<span class="lang-opt-native">' + escapeHtml(l.native) + '</span><span class="lang-opt-zh">（' + escapeHtml(zhName) + '）</span>';
}

function langPickerHtml() {
  const cur = getLang();
  const curMeta = getLangMeta(cur);
  const rows = getLanguages().map((l) => {
    const on = l.code === cur;
    return '<button type="button" class="lang-opt' + (on ? ' is-on' : '') + '" role="option" id="lang-opt-' + l.code + '" aria-selected="' + (on ? 'true' : 'false') + '" data-lang-pick="' + l.code + '" data-focus-key="lang:' + l.code + '" data-no-i18n>' +
      '<span class="lang-opt-text">' + langOptionLabel(l, cur) + '</span>' + (on ? icon('check') : '') + '</button>';
  }).join('');
  return '<div class="lang-picker' + (langOpen ? ' is-open' : '') + (langBusy ? ' is-busy' : '') + '" data-lang-picker>' +
    '<button type="button" class="lang-trigger" role="combobox" aria-haspopup="listbox" aria-expanded="' + (langOpen ? 'true' : 'false') + '" aria-controls="langListbox" aria-label="界面语言" data-lang-trigger data-focus-key="lang-picker">' +
      icon('globe', 'lang-lead') + '<span class="lang-current" data-no-i18n>' + escapeHtml(curMeta.native) + '</span>' + icon('chevronDown', 'lang-chev') +
    '</button>' +
    '<div class="lang-menu" id="langListbox" role="listbox" aria-label="界面语言"' + (langOpen ? '' : ' hidden') + '>' + rows + '</div>' +
  '</div>';
}

function generalPane(ctx) {
  const settings = ctx.settings;
  return '<div class="st-set-pane" role="tabpanel" id="st-set-panel-general" aria-labelledby="st-set-tab-general">' +
    paneTitle('通用设置', 'general') +
    '<div class="set-sec-label">' + L('偏好设置', 'Preferences') + '</div>' +
    '<div class="set-grid">' +
      rowHtml('语言', '切换界面语言，立即生效', langPickerHtml(), 'set-row-lang set-row-wide') +
      toggleRow('openLastNotebook', '打开错题本时直接进入上次那一本', '', settings.openLastNotebook === true, 'openLast') +
      rowHtml('新建错题的解法默认排列', '',
        choiceSeg('', 'notebookSolDir', [['col', '上下栏'], ['row', '左右栏']], settings.notebookSolDir === 'row' ? 'row' : 'col', 'solDir', '新建错题的解法默认排列'), '', 'notebookSol') +
      toggleRow('keyboard', '键盘快捷键', '数字键选选项、方向键切题等', settings.keyboard !== false) +
      toggleRow('reduceMotion', '减少动态效果', '关闭侧栏、面板与页面过渡动画', settings.reduceMotion === true) +
    '</div></div>';
}

// 浏览器点「不允许」变成 denied 后，UI 不显示成「已拒绝」死状态，而是维持「未授权」并保留重新允许入口
function permUiState(perm) {
  return perm === 'denied' ? 'default' : perm;
}

function permHintDenied() {
  return L(
    '还没允许通知。若之前点了「不允许」，请点地址栏左侧的站点图标 →「通知」→ 改为「允许」，回来再点「允许通知」即可',
    'Not granted yet. If you previously blocked it, click the site icon in the address bar → Notifications → Allow, then click “Allow notifications” here again'
  );
}

// 在设置页原地同步「浏览器通知权限」卡片，权限变化后不再整块重绘或停留在旧状态
function syncPermissionCardDom(card, perm) {
  if (!card) return;
  const ui = permUiState(perm);
  const dot = card.querySelector('.notify-perm-dot');
  if (dot) dot.className = 'notify-perm-dot is-' + ui;
  const label = card.querySelector('[data-notify-perm]');
  if (label) label.textContent = ui === 'granted' ? L('已允许', 'Allowed') : ui === 'unsupported' ? L('浏览器不支持', 'Not supported') : L('未授权', 'Not granted');
  const desc = card.querySelector('.notify-perm-main small');
  if (desc) desc.textContent = ui === 'granted'
    ? L('已允许；到点会在系统通知里提醒你', 'Allowed — reminders will pop up as system notifications')
    : ui === 'unsupported'
      ? L('当前浏览器不支持系统通知，仍可使用站内通知中心', 'This browser does not support system notifications; the in-app center still works')
      : perm === 'denied' ? permHintDenied()
        : L('开启后需要点「允许通知」授权浏览器弹窗', 'Click “Allow notifications” to grant browser pop-ups');
  // 只有已允许或不支持才移除按钮；未授权（含被「不允许」）一律保留「允许通知」入口，随时可重试
  if (ui === 'granted' || ui === 'unsupported') {
    const btn = card.querySelector('[data-notify-perm-request]');
    if (btn) btn.remove();
  }
}

function notificationsPane(ctx) {
  const s = ctx.settings || {};
  const perm = notificationPermission();
  const ui = permUiState(perm);
  const permLabel = ui === 'granted' ? L('已允许', 'Allowed') : ui === 'unsupported' ? L('浏览器不支持', 'Not supported') : L('未授权', 'Not granted');
  const permDesc = ui === 'granted'
    ? L('已允许；到点会在系统通知里提醒你', 'Allowed — reminders will pop up as system notifications')
    : ui === 'unsupported'
      ? L('当前浏览器不支持系统通知，仍可使用站内通知中心', 'This browser does not support system notifications; the in-app center still works')
      : perm === 'denied' ? permHintDenied()
        : L('开启后需要点「允许通知」授权浏览器弹窗', 'Click “Allow notifications” to grant browser pop-ups');
  const mode = s.reminderMode === 'interval' ? 'interval' : 'daily';
  const daily = mode === 'daily';
  const interval = REMINDER_INTERVALS.some((o) => Number(o[0]) === Number(s.reminderInterval)) ? Number(s.reminderInterval) : DEFAULT_SETTINGS.reminderInterval;
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(s.reminderTime || '')) ? String(s.reminderTime) : DEFAULT_SETTINGS.reminderTime;
  const intervalOptions = REMINDER_INTERVALS.map(([n, label]) => [n, L(label, label === '每 15 分钟' ? 'Every 15 min' : label === '每 30 分钟' ? 'Every 30 min' : label === '每 1 小时' ? 'Every hour' : label === '每 2 小时' ? 'Every 2 hours' : label === '每 3 小时' ? 'Every 3 hours' : 'Every 6 hours')]);
  return '<div class="st-set-pane" role="tabpanel" id="st-set-panel-notifications" aria-labelledby="st-set-tab-notifications">' +
    paneTitle('通知与提醒', 'notifications') +
    '<div class="notify-sec-label set-sec-head"><span>' + L('站内通知中心', 'In-app notification center') + '</span>' + infoBtn('notifications') + '</div>' +
    '<div class="set-grid">' +
      toggleRow('notifyBadge', L('通知入口显示未读角标', 'Show unread badge on the bell'), L('关闭后不显示红色数字', 'Hides the red number'), s.notifyBadge !== false) +
      toggleRow('notifySystem', L('系统与更新通知', 'System & update notices'), L('版本更新与重要提示', 'Version updates and key notices'), s.notifySystem !== false) +
      toggleRow('notifySync', L('空间与云同步提醒', 'Storage & cloud sync alerts'), L('空间提醒与同步状态', 'Storage alerts and sync status'), s.notifySync !== false) +
      toggleRow('notifyStudy', L('今日待复习提醒', 'Due-review reminder'), L('有待复习错题时每天提醒一次', 'Once a day when mistakes are due'), s.notifyStudy !== false) +
    '</div>' +
    '<div class="notify-sec-label">' + L('浏览器学习提醒', 'Browser study reminders') + '</div>' +
    '<div class="notify-perm-card">' +
      '<div class="notify-perm-main"><span class="notify-perm-dot is-' + ui + '"></span><div><b>' + L('浏览器通知权限：', 'Browser notification permission: ') + '<span data-notify-perm>' + permLabel + '</span></b><small>' + permDesc + '</small></div></div>' +
      (ui === 'default' ? '<button class="btn sm" type="button" data-notify-perm-request data-focus-key="notify:perm">' + L('允许通知', 'Allow notifications') + '</button>' : '') +
    '</div>' +
    '<div class="set-grid">' +
      toggleRow('notifyBrowser', L('开启浏览器学习提醒', 'Enable browser study reminders'), '', s.notifyBrowser === true, 'notifications') +
      rowHtml(L('提醒方式', 'Reminder mode'), L('每天固定时间，或每隔一段时间一次', 'A fixed time each day, or repeated at an interval'),
        choiceSeg('', 'reminderMode', [['daily', L('每天定时', 'Daily')], ['interval', L('间隔提醒', 'Interval')]], mode, 'notifyMode', L('提醒方式', 'Reminder mode'))) +
      (daily
        ? '<div class="set-row">' + rowIconHtml(L('每天提醒时间', 'Daily reminder time')) + '<div class="set-main"><b>' + L('每天提醒时间', 'Daily reminder time') + '</b></div>' +
          '<input class="input set-time" type="time" step="60" value="' + escapeHtml(time) + '" data-notify-time data-focus-key="notify:time" aria-label="' + L('每天提醒时间', 'Daily reminder time') + '"></div>'
        : selectRow('reminderInterval', L('提醒间隔', 'Reminder interval'), L('提醒间隔', 'Reminder interval'), intervalOptions, interval, L('每隔这么久提醒一次，页面打开期间生效', 'Remind at this interval while the page is open'))) +
      toggleRow('reminderOnlyDue', L('只在有待复习错题时提醒', 'Only remind when mistakes are due'), '', s.reminderOnlyDue !== false, 'notifications') +
    '</div>' +
    '<div class="data-actions notify-actions">' +
      '<button class="btn" type="button" data-notify-test data-focus-key="notify:test">' + icon('bell', 'sm') + '<span>' + L('发送测试通知', 'Send test notification') + '</span></button>' +
    '</div>' +
  '</div>';
}

function appearancePane(ctx) {
  const settings = ctx.settings;
  const sidebarMode = typeof ctx.getSidebarMode === 'function' ? ctx.getSidebarMode() : 'expanded';
  return '<div class="st-set-pane" role="tabpanel" id="st-set-panel-appearance" aria-labelledby="st-set-tab-appearance">' +
    paneTitle('外观与显示', 'appearance') +
    '<div class="set-sec-label">' + L('主题与字号', 'Theme & text size') + '</div>' +
    '<div class="set-grid set-grid-fly">' +
      themeRowHtml(settings.theme) +
      rowHtml('题目字号', '做题页题目文字大小',
        choiceSeg('data-font-scale', '', [[0.9, '小'], [1, '标准'], [1.15, '大'], [1.3, '特大']], Number(settings.fontScale), 'font', '题目字号')) +
    '</div>' +
    '<div class="set-sec-label">' + L('布局', 'Layout') + '</div>' +
    '<div class="set-grid">' +
      rowHtml('侧栏显示', '展开、仅图标或隐藏侧栏',
        choiceSeg('data-sidebar-mode', '', [['expanded', '展开'], ['mini', '仅图标'], ['hidden', '隐藏']], sidebarMode, 'side', '侧栏显示'), 'set-row-side-mode') +
      toggleRow('showNavBadge', '侧栏待复习角标', '显示或隐藏「错题训练」旁的待复习数量', settings.showNavBadge !== false) +
    '</div>' + livePreviewHtml(ctx) + '</div>';
}

function personalizePane(ctx) {
  const settings = ctx.settings;
  const accent = settings.accentColor || 'indigo';
  const custom = /^#[0-9A-Fa-f]{6}$/.test(String(settings.accentCustom || '')) ? String(settings.accentCustom).toUpperCase() : '#4F46E5';
  const accentSeg = ACCENT_OPTIONS.map(([v, label, color]) => {
    const on = accent === v;
    return '<button type="button" class="color-opt' + (on ? ' on' : '') + '" aria-pressed="' + (on ? 'true' : 'false') + '" data-choice-key="accentColor" data-choice-value="' + v + '" data-focus-key="accent:' + v + '">' +
      '<i style="background:' + color + '"></i><span>' + label + '</span></button>';
  }).join('');
  return '<div class="st-set-pane" role="tabpanel" id="st-set-panel-personalize" aria-labelledby="st-set-tab-personalize">' +
    paneTitle('个性化与颜色', 'personalize') +
    '<div class="set-sec-label">' + L('主题色与界面', 'Accent & interface') + '</div>' +
    '<div class="set-grid">' +
      rowHtml('主题色', '只调整按钮、选中态与进度条的强调色；选预设或点色盘自己调',
        '<div class="accent-controls"><div class="seg color-seg" role="group" aria-label="主题色">' + accentSeg + '</div>' +
        '<label class="accent-custom' + (accent === 'custom' ? ' is-on' : '') + '" title="' + L('自定义主题色', 'Custom accent color') + '">' +
          '<input type="color" value="' + custom.toLowerCase() + '" data-accent-custom aria-label="' + L('自定义主题色', 'Custom accent color') + '" data-focus-key="accent:custom">' +
          '<span class="accent-picker-dot" style="background:' + custom + '"></span>' +
          '<span class="accent-custom-text">' + L('自定义', 'Custom') + ' <code data-accent-hex>' + custom + '</code></span>' +
        '</label></div>', 'set-row-accent') +
      rowHtml('圆角风格', '影响卡片、弹窗与输入框的圆角大小',
        choiceSeg('', 'cornerStyle', [['standard', '标准'], ['soft', '圆润'], ['sharp', '利落']], settings.cornerStyle || 'standard', 'corner', '圆角风格')) +
      rowHtml('界面密度', '紧凑模式会收紧页面与设置行的留白，一屏看到更多内容',
        choiceSeg('', 'uiDensity', [['comfortable', '舒适'], ['compact', '紧凑']], settings.uiDensity === 'compact' ? 'compact' : 'comfortable', 'density', '界面密度')) +
      rowHtml('界面字体', '默认无衬线，或切换为衬线（宋体风格）',
        choiceSeg('', 'fontStyle', [['system', '默认'], ['serif', '衬线']], settings.fontStyle === 'serif' ? 'serif' : 'system', 'fontStyle', '界面字体')) +
    '</div>' + livePreviewHtml(ctx) + '</div>';
}

function practicePane(ctx) {
  const settings = ctx.settings;
  const autoNextOn = settings.autoNext === true;
  return '<div class="st-set-pane" role="tabpanel" id="st-set-panel-practice" aria-labelledby="st-set-tab-practice">' +
    paneTitle('训练与答题', 'practice') +
    '<div class="set-sec-label">' + L('训练与答题', 'Practice & answering') + '</div>' +
    '<div class="set-grid">' +
      selectRow('dailyGoal', '每日目标', '每日目标', [5, 10, 15, 20, 30, 40, 60].map((n) => [n, n + ' 题 / 天']), settings.dailyGoal) +
      selectRow('sessionSize', '单次题量', '单次题量', [10, 20, 30, 50, 0].map((n) => [n, n ? n + ' 题' : '全部']), settings.sessionSize, '', false, 'sessionSize') +
      toggleRow('shuffle', '打乱题目顺序', '阅读、数学训练专项与错题回顾；试卷保持原序', settings.shuffle === true) +
      toggleRow('showTimer', '显示计时器', '做题时显示本场用时', settings.showTimer !== false) +
      toggleRow('autoNext', '答对自动下一题', '仅自动判对的题', autoNextOn) +
      rowHtml('自动切题等待', '开启自动下一题时生效',
        choiceSeg('', 'autoNextDelay', [[300, '0.3 秒'], [500, '0.5 秒'], [1000, '1 秒']], Number(settings.autoNextDelay) || 500, 'delay', '自动切题等待', !autoNextOn),
        autoNextOn ? '' : 'set-row-dependent-off') +
    '</div></div>';
}

function overviewPane(ctx) {
  const settings = ctx.settings;
  return '<div class="st-set-pane" role="tabpanel" id="st-set-panel-overview" aria-labelledby="st-set-tab-overview">' +
    paneTitle('首页与统计', 'overview') +
    '<div class="set-sec-label">' + L('首页与统计', 'Home & stats') + '</div>' +
    '<div class="set-grid">' +
      toggleRow('showHomeStreak', '首页显示连续打卡', '首页问候区显示连续学习天数', settings.showHomeStreak !== false) +
      toggleRow('showLastResult', '显示上一场成绩', '训练页顶部', settings.showLastResult !== false) +
      rowHtml('错题分析时间范围', '统计页图表与错题分布的时间窗口',
        choiceSeg('', 'analyticsRange', [[7, '近 7 天'], [30, '近 30 天'], [90, '近 90 天']], Number(settings.analyticsRange) || 30, 'range', '错题分析时间范围'), 'set-row-wide') +
    '</div></div>';
}

function fmtBackupTime(ts) {
  const n = Number(ts) || 0;
  if (!n) return '还没有备份记录';
  const d = new Date(n);
  const now = new Date();
  const pad = (x) => String(x).padStart(2, '0');
  const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  const hm = pad(d.getHours()) + ':' + pad(d.getMinutes());
  return sameDay ? '今天 ' + hm : (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日 ' + hm;
}

function fmtBackupEta(ms) {
  if (ms <= 0) return '即将进行';
  const mins = Math.max(1, Math.ceil(ms / 60000));
  if (mins < 60) return '约 ' + mins + ' 分钟后';
  const hours = Math.round(mins / 60);
  if (hours < 24) return '约 ' + hours + ' 小时后';
  return '约 ' + Math.round(hours / 24) + ' 天后';
}

// 云端备份状态卡片的展示数据：初始渲染与云端同步状态变化时共用，避免文案/状态两套口径。
function backupStatusInfo(ctx) {
  const settings = ctx.settings || {};
  const manual = settings.backupMode === 'manual';
  const interval = Number(settings.backupInterval) || DEFAULT_SETTINGS.backupInterval;
  let session = null, meta = {}, identity = null, pending = false;
  try { session = getSession(); } catch (e) { session = null; }
  try { meta = readMeta() || {}; } catch (e) { meta = {}; }
  try { identity = readIdentity(); } catch (e) { identity = null; }
  try { pending = Boolean(isCloudDirty()); } catch (e) { pending = false; }
  const signed = Boolean(session);
  const modeLabel = signed ? '已登录云账户' : (identity && identity.mode === 'guest' ? '游客模式，未启用云备份' : '未登录云账户');
  const last = Number(meta.lastPushAt) || 0;
  const eta = signed && !manual && last ? fmtBackupEta(Math.max(0, last + interval * 60000 - Date.now())) : '';
  let statusDesc;
  if (!signed) statusDesc = '登录后可用';
  else if (manual) statusDesc = '上次备份：' + fmtBackupTime(last) + ' · 手动备份模式' + (pending ? ' · 有本机改动待备份' : '');
  else statusDesc = '上次备份：' + fmtBackupTime(last) + (eta ? ' · 下次自动备份' + eta : ' · 首次自动备份即将进行');
  return { signed, manual, interval, modeLabel, statusDesc, pending };
}

function backupPane(ctx) {
  const info = backupStatusInfo(ctx);
  const { signed, manual, interval, modeLabel, statusDesc } = info;
  const upgrade = readQuotaUpgrade();
  const requested = !!(upgrade && upgrade.at);
  const intervalDesc = manual ? '手动模式下不会自动上传' : '按间隔自动备份完整数据';
  return '<div class="st-set-pane" role="tabpanel" id="st-set-panel-backup" aria-labelledby="st-set-tab-backup">' +
    paneTitle(L('云端与空间', 'Cloud & storage'), 'backup') +
    '<div class="backup-status-card' + (signed ? '' : ' is-offline') + '" data-backup-status>' +
      '<div class="backup-status-main"><span class="backup-dot"></span><div><b>' + modeLabel + '</b><small>' + statusDesc + '</small></div></div>' +
      '<button class="btn sm" type="button" data-cloud-open data-focus-key="backup:cloud">' + icon('cloud', 'sm') + '<span>' + L('云账户与同步', 'Cloud account & sync') + '</span></button>' +
    '</div>' +
    '<div class="set-sec-label set-sec-head"><span>' + L('备份策略', 'Backup policy') + '</span>' + infoBtn('backup') + '</div>' +
    '<div class="set-grid">' +
      rowHtml('备份方式', manual ? '只在手动点击时上传' : '按下方间隔自动备份',
        choiceSeg('', 'backupMode', [['auto', '自动备份'], ['manual', '手动备份']], manual ? 'manual' : 'auto', 'backupMode', '备份方式')) +
      selectRow('backupInterval', '自动备份间隔', '自动备份间隔', BACKUP_INTERVALS, interval, intervalDesc, manual) +
    '</div>' +
    '<div class="data-actions backup-actions">' +
      '<button class="btn primary" type="button" data-backup-now data-focus-key="backup:now">' + icon('upload', 'sm') + '<span>同步</span></button>' +
      '<button class="btn" type="button" data-backup-pull data-focus-key="backup:pull">' + icon('download', 'sm') + '<span>恢复</span></button>' +
      '<button class="btn" type="button" data-export-studio-from-backup data-focus-key="backup:export">' + icon('download', 'sm') + '<span>导出</span></button>' +
      '<label class="btn" for="importStudioFileBackup" data-focus-key="backup:import">' + icon('upload', 'sm') + '<span>导入</span>' +
        '<input id="importStudioFileBackup" type="file" accept="application/json,.json,.gz" hidden></label>' +
    '</div>' +
    '<div class="set-sec-label set-sec-head"><span>' + L('云空间', 'Cloud storage') + '</span>' + infoBtn('quota') + '</div>' +
    '<div class="quota-card" data-quota-card>' +
      '<div class="quota-head"><span>' + L('用量', 'Used') + '</span><b data-quota-text data-no-i18n>' + L('检测中…', 'Checking…') + '</b></div>' +
      '<div class="quota-bar" role="progressbar" aria-label="' + L('云空间用量', 'Cloud storage') + '" aria-valuemin="0" aria-valuemax="' + QUOTA_MB + '" aria-valuenow="0" data-quota-bar>' +
        '<div class="quota-fill is-safe" data-quota-fill></div>' +
      '</div>' +
      '<div class="quota-foot"><span data-quota-state data-no-i18n>' + L('空间充足', 'Plenty of space') + '</span></div>' +
    '</div>' +
    '<div class="quota-notices" data-quota-notices data-no-i18n></div>' +
    '<div class="quota-actions">' +
      '<div class="quota-action-row">' +
        '<b>' + L('云空间扩容', 'More cloud space') + '</b>' +
        '<button class="btn sm" type="button" data-quota-upgrade data-focus-key="storage:upgrade"' + (requested ? ' disabled' : '') + '>' + icon('cloud', 'sm') + '<span>' + (requested ? L('审核中', 'Pending') : L('申请', 'Request')) + '</span></button>' +
      '</div>' +
      '<div class="quota-action-row">' +
        '<b>' + L('清理浏览器缓存', 'Clear browser cache') + infoBtn('cache') + '</b>' +
        '<button class="btn sm" type="button" data-clear-cache data-focus-key="storage:cache">' + icon('trash', 'sm') + '<span>' + L('清理', 'Clear') + '</span></button>' +
      '</div>' +
    '</div>' +
  '</div>';
}

// 云端同步状态变化时原地刷新备份状态卡：设置窗打开期间自动备份完成/失败/手动备份后立即看到最新时间与待备份提示，不整页重绘
function refreshBackupStatusDom() {
  if (!sheetLayer || closing || !sheetCtx || activeCat !== 'backup') return;
  const card = sheetLayer.querySelector('[data-backup-status]');
  if (!card) return;
  const info = backupStatusInfo(sheetCtx);
  card.classList.toggle('is-offline', !info.signed);
  const title = card.querySelector('.backup-status-main b');
  const desc = card.querySelector('.backup-status-main small');
  if (title) title.textContent = translateText(info.modeLabel);
  if (desc) desc.textContent = translateText(info.statusDesc);
}

function dataPane(ctx) {
  const { data, progress, history } = ctx;
  const active = ctx.peekSession();
  const progCards = Object.keys(progress.cards || {}).length;
  const bytesOf = (key) => { try { return (localStorage.getItem(key) || '').length; } catch (e) { return 0; } };
  const lsUsage = ['cuoti:studio:progress:v1', 'cuoti:studio:history:v1', 'cuoti:studio:settings:v1', 'cuoti:studio:session:v1', 'cuoti:studio:result:v1',
    'cuoti:vocab:v1', 'cuoti:sat:history:v1', 'cuoti:reading:history:v1', 'cuoti:vocab:history:v1',
    'cuoti:sat:wrong:v1', 'cuoti:reading:wrong:v1', 'cuoti:reading:last:v1', 'cuoti:sat:draft:v1', 'cuoti:reading:draft:v1'].reduce((a, k) => a + bytesOf(k), 0);
  // 断点练习 = 错题训练主断点 + 数学训练断点 + 阅读训练断点（三处都算，按钮据此启用与清除）
  const extraDrafts = countStudyDrafts();
  const draftTotal = (active ? active.questionIds.length : 0) + extraDrafts.sat + extraDrafts.reading;
  // 历史场次 = 全站学习记录（错题训练 + 数学训练 + 阅读训练 + 刷词），不再只数主历史
  let studyCount = history.length;
  try { studyCount = loadStudyHistory().length; } catch (e) { /* 读取失败沿用主历史 */ }
  let identity = null;
  try { identity = JSON.parse(localStorage.getItem('cuoti:identity:v1') || 'null'); } catch (e) { /* ignore */ }
  const mode = identity && identity.mode;
  const cloudLabel = mode === 'cloud' ? '云账户与同步'
    : mode === 'guest' ? '注册账户并同步本机数据（游客体验中）'
    : '升级为云端账户（保留本机错题并同步）';
  return '<div class="st-set-pane" role="tabpanel" id="st-set-panel-data" aria-labelledby="st-set-tab-data">' +
    '<h3 class="st-set-pane-title">数据与备份</h3>' +
    '<div class="data-actions">' +
      '<button class="btn' + (mode === 'cloud' ? '' : ' primary') + '" type="button" data-cloud-upgrade>' + icon('user', 'sm') + '<span>' + cloudLabel + '</span></button>' +
    '</div>' +
    '<div class="data-stats">' +
      '<div class="ds-item"><span>错题卡</span><b>' + (data.cards ? data.cards.length : 0) + '</b><small>' + (data.docs ? data.docs.length : 0) + ' 个文档</small></div>' +
      '<div class="ds-item"><span>已产生进度</span><b>' + progCards + '</b><small>张卡片</small></div>' +
      '<div class="ds-item"><span>历史场次</span><b>' + studyCount + '</b><small>条记录</small></div>' +
      '<div class="ds-item"><span>练习数据体积</span><b>' + (lsUsage > 1024 ? (lsUsage / 1024).toFixed(1) + ' KB' : lsUsage + ' B') + '</b><small>localStorage</small></div>' +
      '<div class="ds-item"><span>断点练习</span><b>' + draftTotal + '</b><small>' + (draftTotal ? '道待继续' : '没有断点') + '</small></div>' +
    '</div>' +
    '<div class="quota-card" data-quota-card>' +
      '<div class="quota-head"><span>' + L('云空间用量', 'Cloud storage') + '</span><b data-quota-text data-no-i18n>' + L('检测中…', 'Checking…') + '</b></div>' +
      '<div class="quota-bar" role="progressbar" aria-label="' + L('云空间用量', 'Cloud storage') + '" aria-valuemin="0" aria-valuemax="' + QUOTA_MB + '" aria-valuenow="0" data-quota-bar>' +
        '<div class="quota-fill is-safe" data-quota-fill></div>' +
      '</div>' +
      '<div class="quota-foot"><span data-quota-state data-no-i18n>' + L('空间充足', 'Plenty of space') + '</span>' + infoBtn('quota') + '</div>' +
    '</div>' +
    '<div class="quota-notices" data-quota-notices data-no-i18n></div>' +
    '<div class="data-storage-line"><span class="hint" data-storage-text>' + L('本机存储：检测中…', 'Device storage: checking…') + '</span>' + infoBtn('deviceStorage') + '</div>' +
    '<div class="set-sec-label set-sec-head"><span>本机数据与备份</span>' + infoBtn('dataBackup') + '</div>' +
    '<div class="data-actions">' +
      '<button class="btn primary" type="button" data-export-studio data-focus-key="act:export">' + icon('download', 'sm') + '<span>导出</span></button>' +
      '<label class="btn" for="importStudioFile" data-focus-key="act:import">' + icon('upload', 'sm') + '<span>导入</span>' +
        '<input id="importStudioFile" type="file" accept="application/json,.json,.gz" hidden></label>' +
      '<button class="btn" type="button" data-reset-session data-focus-key="act:session"' + (draftTotal ? '' : ' disabled') + '>' + icon('refresh', 'sm') + '<span>清除断点练习</span></button>' +
      '<button class="btn danger" type="button" data-clear-history data-focus-key="act:history">' + icon('trash', 'sm') + '<span>清空练习记录</span></button>' +
      '<button class="btn danger" type="button" data-reset-progress data-focus-key="act:progress">' + icon('trash', 'sm') + '<span>重置全部复习进度</span></button>' +
      '<button class="btn" type="button" data-restore-defaults data-focus-key="act:defaults">' + icon('refresh', 'sm') + '<span>恢复默认设置</span></button>' +
    '</div>' +
  '</div>';
}

// 本机存储保护状态：错题与图片都在 IndexedDB / localStorage 里，浏览器空间紧张时可能清理「未受保护」站点的数据。
// 启动时已申请 persist()，这里把真实状态告诉用户：已受保护 / 未受保护 + 已用空间与配额。
function fmtStorageBytes(n) {
  const v = Number(n) || 0;
  if (v < 1024) return v + ' B';
  if (v < 1024 * 1024) return (v / 1024).toFixed(1) + ' KB';
  if (v < 1024 * 1024 * 1024) return (v / 1024 / 1024).toFixed(1) + ' MB';
  return (v / 1024 / 1024 / 1024).toFixed(2) + ' GB';
}

let deviceStorageGuard = null;
let deviceStorageUnsupported = false;
function hydrateStorageInfo(host) {
  const el = host.querySelector('[data-storage-text]');
  if (!el) return;
  const S = (typeof navigator !== 'undefined' && navigator.storage) || null;
  if (!S || typeof S.estimate !== 'function') { deviceStorageUnsupported = true; el.textContent = L('本机存储：当前浏览器不支持用量查询', 'Device storage: usage query is not supported by this browser'); return; }
  const setText = (txt) => { if (el.isConnected) el.textContent = txt; };
  let usage = null;
  const paint = () => {
    if (usage === null) return;
    // 异步结果晚于 translateTree 到达；按当前界面语言现算，避免英文界面出现中文状态行
    setText(L('本机存储', 'Device storage') + ' · ' + L('已用', 'Used') + ' ' + usage);
  };
  S.estimate().then((est) => {
    const used = est && typeof est.usage === 'number' ? est.usage : 0;
    const quota = est && typeof est.quota === 'number' ? est.quota : 0;
    usage = fmtStorageBytes(used) + (quota ? ' ' + L('/ 上限', '/ limit') + ' ' + fmtStorageBytes(quota) : '');
    paint();
  }).catch(() => { /* ignore */ });
  if (typeof S.persisted === 'function') {
    S.persisted().then((ok) => { deviceStorageGuard = !!ok; }).catch(() => { /* ignore */ });
  }
}

// 500 MB 配额进度条与分级通知：按完整备份的真实 UTF-8 体积测算，与云端 sync_state.payload 同口径。
// 颜色分档（100–200 蓝 / 200–300 绿 / 300–400 黄 / 400–500 红）、450 提醒 / 500 警告 / 550 超限 7 天宽限即时生效。
async function hydrateQuotaInfo(host) {
  const card = host.querySelector('[data-quota-card]');
  if (!card) return;
  const labels = {
    safe: L('空间充足', 'Plenty of space'),
    blue: L('正常', 'Normal'),
    green: L('正常', 'Normal'),
    yellow: L('空间偏多', 'Getting full'),
    red: L('已达上限', 'At limit'),
  };
  const paint = (mb) => {
    if (!card.isConnected) return;
    const band = bandOf(mb);
    const fill = card.querySelector('[data-quota-fill]');
    const bar = card.querySelector('[data-quota-bar]');
    const text = card.querySelector('[data-quota-text]');
    const state = card.querySelector('[data-quota-state]');
    const pct = Math.min(100, Math.max(0, (Number(mb) || 0) / QUOTA_MB * 100));
    if (fill) { fill.className = 'quota-fill ' + band.cls; fill.style.width = pct.toFixed(1) + '%'; }
    if (bar) bar.setAttribute('aria-valuenow', (Number(mb) || 0).toFixed(1));
    if (text) text.textContent = quotaLabel(mb);
    if (state) state.textContent = labels[band.key] || labels.safe;
  };
  const noticesEl = host.querySelector('[data-quota-notices]');
  const paintNotices = (over) => {
    if (!noticesEl || !noticesEl.isConnected) return;
    const list = readNotices();
    let html = '';
    if (over && over.over) {
      const note = over.due
        ? L('已超过 550 MB 满 7 天且未处理：下次云同步时会先发出警告，再清除多余的约 50 MB（回到 500 MB 内）。请尽快清理错题图片、导出完整备份或申请扩容。',
            'Over 550 MB for 7 days with no action: the next cloud sync will warn you, then remove about 50 MB (back under 500 MB). Clean up mistakes/images, export a full backup, or request more space now.')
        : L('已超过 550 MB 缓冲上限，剩余 ' + over.daysLeft + ' 天宽限。请在期限内清理错题图片、导出完整备份或申请扩容，否则 7 天后将警告并清除多余的约 50 MB。',
            'Over the 550 MB buffer with ' + over.daysLeft + ' day(s) left. Clean up mistakes/images, export a full backup, or request more space — otherwise you will be warned and about 50 MB will be removed after 7 days.');
      html += '<div class="quota-notice is-over"><div class="quota-notice-head"><b data-no-i18n>' +
        L('超限宽限倒计时', 'Over-limit grace period') + '</b><span data-no-i18n>' +
        (over.due ? L('即将清理', 'Due now') : L('剩余 ' + over.daysLeft + ' 天', over.daysLeft + ' day(s) left')) +
        '</span></div><div class="quota-notice-msg" data-no-i18n>' + escapeHtml(note) + '</div></div>';
    }
    html += list.slice(0, 3).map((n) =>
      '<div class="quota-notice is-' + escapeHtml(n.level || 'warn') + '">' +
        '<div class="quota-notice-head"><b data-no-i18n>' + escapeHtml(n.title || '') + '</b><span data-no-i18n>' +
          (n.mb != null ? escapeHtml(String(n.mb)) + ' MB' : '') + '</span></div>' +
        '<div class="quota-notice-msg" data-no-i18n>' + escapeHtml(n.message || '') + '</div>' +
      '</div>').join('');
    noticesEl.innerHTML = html;
  };
  paintNotices(null);
  try {
    const snap = await studioExportFull();
    const mb = mbOf(utf8Bytes(snap));
    let identity = null;
    try { identity = JSON.parse(localStorage.getItem('cuoti:identity:v1') || 'null'); } catch (e) { /* ignore */ }
    const onCloud = Boolean(identity && identity.mode === 'cloud');
    evaluateQuota(mb, {
      phone: onCloud ? String(identity.cloudPhone || identity.cloudEmail || '') : '',
      queueSms: onCloud ? (info) => import('../cloud.js').then((m) => m.queueQuotaNotice(info)) : null,
    });
    const over = evaluateOverLimit(mb);
    paint(mb);
    paintNotices(over);
    if (onCloud && over.due) {
      const trimmed = await checkOverLimit(mb);
      if (trimmed && trimmed.trimmed) {
        const curMb = Number(trimmed.finalMb) || QUOTA_MB;
        paint(curMb);
        paintNotices(evaluateOverLimit(curMb));
      }
    }
  } catch (e) { /* 体积估算失败不阻断设置页 */ }
}

function shortcutLabelOf(id) {
  const row = SHORTCUT_ACTIONS.find((a) => a.id === id);
  return row ? row.label : '';
}

function shortcutRowHtml(action, shortcuts) {
  const cur = shortcuts[action.id] || DEFAULT_SHORTCUTS[action.id];
  const isDefault = cur === DEFAULT_SHORTCUTS[action.id];
  const isRec = recordingShortcut === action.id;
  const aria = isRec ? '按下新按键，Esc 取消' : '修改快捷键';
  return '<div class="sc-row">' +
    '<span class="sc-name">' + action.label + '</span>' +
    '<div class="sc-ctrl">' +
      '<button class="sc-key-btn' + (isRec ? ' is-recording' : '') + '" type="button" data-shortcut-edit="' + action.id + '" data-focus-key="sc:' + action.id + '" aria-label="' + aria + '" title="' + aria + '" aria-pressed="' + (isRec ? 'true' : 'false') + '">' +
        (isRec ? '<span class="sc-rec-label">按下新键…</span>' : '<kbd>' + escapeHtml(shortcutKeyLabel(cur)) + '</kbd>') +
      '</button>' +
      '<button class="icon-btn sc-reset-btn" type="button" data-shortcut-reset="' + action.id + '" data-focus-key="sc-reset:' + action.id + '" aria-label="恢复默认快捷键" title="恢复默认快捷键"' + (isDefault || isRec ? ' disabled' : '') + '>' + icon('refresh', 'sm') + '</button>' +
    '</div></div>';
}

function shortcutsPane(ctx) {
  const shortcuts = sanitizeShortcuts(ctx && ctx.settings && ctx.settings.shortcuts);
  const allDefault = SHORTCUT_IDS.every((id) => shortcuts[id] === DEFAULT_SHORTCUTS[id]);
  const rows = SHORTCUT_ACTIONS.map((a) => shortcutRowHtml(a, shortcuts)).join('');
  return '<div class="st-set-pane" role="tabpanel" id="st-set-panel-shortcuts" aria-labelledby="st-set-tab-shortcuts">' +
    paneTitle('快捷键', 'shortcuts') +
    '<div class="sc-editor">' +
      '<div class="sc-head">' +
        '<span class="small muted">' + (recordingShortcut
          ? L('按 Esc 取消', 'Press Esc to cancel')
          : L('点击按键修改 · 选择题中 1–8 / A–H 优先用于选选项', 'Click a key to change · 1–8 / A–H select answers first')) + '</span>' +
        '<button class="btn sm" type="button" data-shortcut-reset-all data-focus-key="sc:reset-all"' + (allDefault || recordingShortcut ? ' disabled' : '') + '>全部恢复默认</button>' +
      '</div>' +
      '<div class="sc-list">' + rows + '</div>' +
      '<div class="shortcut-list sc-fixed">' +
        '<div><kbd>1</kbd>–<kbd>8</kbd> 或 <kbd>A</kbd>–<kbd>H</kbd><span>选择选项</span></div>' +
        '<div><kbd>Esc</kbd><span>关闭当前浮层</span></div>' +
      '</div>' +
    '</div>' +
  '</div>';
}

function updateStatusText(ctx) {
  const version = (ctx && ctx.version) || '—';
  if (!updateState) {
    return L('当前版本 ' + version + ' · 点「检查更新」查看是否有新版本', 'Current version ' + version + ' · Check for updates');
  }
  if (updateState.status === 'update') {
    return L('检测到新版本 ' + updateState.remote + '，点「更新」即可升级', 'Update available: ' + updateState.remote);
  }
  if (updateState.status === 'latest') {
    return L('已是最新版本 ' + version, 'Up to date: ' + version);
  }
  return L('暂时无法连接更新服务器，请检查网络后重试', 'Cannot reach the update server, please try again');
}

function aboutPane(ctx) {
  const version = ctx.version || '—';
  return '<div class="st-set-pane" role="tabpanel" id="st-set-panel-about" aria-labelledby="st-set-tab-about">' +
    paneTitle('关于三把刷') +
    '<div class="about-box">' +
      '<div class="about-brand"><span class="st-brand-mark">刷</span><div><b>三把刷</b><small>错题 · 刷题 · 测试 · XiaoLi Studio</small></div></div>' +
      '<div class="about-meta"><span>版本 <b class="mono">' + escapeHtml(version) + '</b></span><span>存储 <b>IndexedDB（错题本与图片）+ localStorage（进度与设置）</b></span></div>' +
      '<div class="about-update-row">' +
        '<div class="about-update-info"><b>' + L('检查更新', 'Check for updates') + '</b><small data-update-status>' + escapeHtml(updateStatusText(ctx)) + '</small></div>' +
        '<button class="btn sm" type="button" data-check-update data-focus-key="about:check-update">' + L('检查更新', 'Check') + '</button>' +
      '</div>' +
      '<div class="row wrap set-about-links">' +
        '<a class="btn sm" href="#/notebook">打开错题本 ' + icon('edit', 'sm') + '</a>' +
        '<a class="btn sm" href="#/sat">数学训练</a>' +
        '<a class="btn sm" href="#/drill">训练中心</a>' +
        '<a class="btn sm" href="#/plan">复习计划</a>' +
      '</div>' +
    '</div>' +
  '</div>';
}

function syncUpdateStatusDom() {
  if (!sheetLayer || !sheetCtx) return;
  const el = sheetLayer.querySelector('[data-update-status]');
  if (el) el.textContent = updateStatusText(sheetCtx);
}

async function runCheckUpdate(btn) {
  if (!btn || btn.getAttribute('data-busy') === '1') return;
  const labelEl = btn.querySelector('span') || btn;
  const oldText = labelEl.textContent;
  btn.setAttribute('data-busy', '1');
  btn.disabled = true;
  labelEl.textContent = L('检查中…', 'Checking…');
  let res;
  try {
    res = await checkForUpdate();
  } catch (e) {
    res = { status: 'offline', current: (sheetCtx && sheetCtx.version) || '', remote: '', feature: '', sources: [] };
  }
  updateState = res;
  btn.removeAttribute('data-busy');
  btn.disabled = false;
  labelEl.textContent = oldText;
  syncUpdateStatusDom();

  if (res.status === 'update') {
    openModal({
      title: L('检测到更新', 'Update available'),
      initialFocus: '[data-upd-apply]',
      body: '<div class="upd-box">' +
        '<div class="upd-line"><span>' + L('检测到更新', 'New version found') + '</span><b class="mono">' + escapeHtml(res.remote) + '</b></div>' +
        '<div class="upd-sub">' + L('当前版本', 'Current version') + ' <span class="mono">' + escapeHtml(res.current || '—') + '</span></div>' +
        '<p class="upd-note">' + L('更新仅刷新程序文件，不会清除本机错题、图片、学习进度或云账户登录状态。', 'Updating only refreshes app files — your mistakes, images, progress and cloud sign-in stay intact.') + '</p>' +
      '</div>',
      foot: '<button class="btn ghost" type="button" data-modal-close>' + L('稍后', 'Later') + '</button>' +
        '<button class="btn primary" type="button" data-upd-apply>' + L('更新', 'Update') + '</button>',
      onMount(modal, close) {
        const applyBtn = modal.querySelector('[data-upd-apply]');
        if (applyBtn) applyBtn.addEventListener('click', async () => {
          if (applyBtn.getAttribute('data-busy') === '1') return;
          applyBtn.setAttribute('data-busy', '1');
          applyBtn.disabled = true;
          applyBtn.textContent = L('正在更新…', 'Updating…');
          toast(L('正在更新，请稍候…', 'Updating, please wait…'));
          try { await applyUpdate(); }
          catch (e) { applyBtn.disabled = false; applyBtn.textContent = L('更新', 'Update'); toast(L('更新失败，请稍后重试', 'Update failed, please try again')); }
        });
      }
    });
  } else if (res.status === 'latest') {
    openModal({
      title: L('已是最新版本', 'You are up to date'),
      body: '<p style="font-size:14px;line-height:1.65;color:var(--ink-2)">' +
        L('当前版本', 'Current version') + ' <b class="mono">' + escapeHtml(res.current || '—') + '</b> ' +
        L('已是最新，无需更新。', 'is the latest. No update needed.') + '</p>',
      foot: '<button class="btn primary" type="button" data-modal-close>' + L('知道了', 'OK') + '</button>'
    });
  } else {
    openModal({
      title: L('检查更新失败', 'Update check failed'),
      body: '<p style="font-size:14px;line-height:1.65;color:var(--ink-2)">' +
        L('暂时无法连接更新服务器，请检查网络后重试。当前版本', 'Cannot reach the update server. Please check your network and try again. Current version') +
        ' <b class="mono">' + escapeHtml(res.current || '—') + '</b>。</p>',
      foot: '<button class="btn primary" type="button" data-modal-close>' + L('知道了', 'OK') + '</button>'
    });
  }
}

// 手机端设置分类条是横向滚动：让当前激活的分类标签始终完整露出来。
// scrollIntoView 在横向滚动容器里实测不会带动外层 nav 滚动，这里按几何位置直接算目标 scrollLeft。
function revealNavTab(nav, tab) {
  if (!nav || !tab) return;
  const nr = nav.getBoundingClientRect();
  const tr = tab.getBoundingClientRect();
  if (!nr.width || !tr.width) return;
  if (nav.scrollWidth > nav.clientWidth + 2) {
    const max = nav.scrollWidth - nav.clientWidth;
    // 手机分类条两端各 12px 做渐隐，激活标签至少留 14px 才不会被渐隐区吃掉
    const pad = 14;
    if (tr.left >= nr.left + pad && tr.right <= nr.right - pad) return;
    const target = Math.max(0, Math.min(max, nav.scrollLeft + (tr.left - nr.left) - (nr.width - tr.width) / 2));
    if (Math.abs(target - nav.scrollLeft) < 1) return;
    try { nav.scrollTo({ left: target, behavior: reducedMotion() ? 'auto' : 'smooth' }); }
    catch (e) { nav.scrollLeft = target; }
    return;
  }
  if (nav.scrollHeight > nav.clientHeight + 2) {
    const pad = 8;
    if (tr.top >= nr.top + pad && tr.bottom <= nr.bottom - pad) return;
    const max = nav.scrollHeight - nav.clientHeight;
    const target = Math.max(0, Math.min(max, nav.scrollTop + (tr.top - nr.top) - (nr.height - tr.height) / 2));
    if (Math.abs(target - nav.scrollTop) < 1) return;
    try { nav.scrollTo({ top: target, behavior: reducedMotion() ? 'auto' : 'smooth' }); }
    catch (e) { nav.scrollTop = target; }
  }
}

function renderSheet(opts) {
  if (!sheetLayer || !sheetCtx) return;
  const o = opts || {};
  const layer = sheetLayer;
  const ctx = sheetCtx;
  // 切走或重绘前先把昵称输入框里尚未落盘的修改保存掉，避免最后几个字丢失
  if (!o.skipAcctFlush) flushAccountPane();
  const prevFocus = document.activeElement && layer.contains(document.activeElement) ? document.activeElement.getAttribute('data-focus-key') : null;
  const contentEl0 = layer.querySelector('[data-set-content]');
  const prevScroll = contentEl0 ? contentEl0.scrollTop : 0;
  const navEl = layer.querySelector('[data-set-nav]');
  // 重绘分类条会重置滚动位置：保留原位，避免在「快捷键/关于」改一个开关就被弹回最上面
  const prevNavScroll = navEl ? navEl.scrollLeft : 0;
  const prevNavTop = navEl ? navEl.scrollTop : 0;
  const byId = new Map(CATS.map((c) => [c.id, c]));
  const groupedIds = new Set(NAV_GROUPS.reduce((all, g) => all.concat(g.ids), []));
  const groups = NAV_GROUPS.map((g) => ({ label: g.label, cats: g.ids.map((id) => byId.get(id)).filter((c) => c && !c.hidden) }));
  const rest = CATS.filter((c) => !groupedIds.has(c.id) && !c.hidden);
  if (rest.length) groups.push({ label: '其他', cats: rest });
  const navHtml = groups.map((g) =>
    '<div class="st-set-nav-group">' +
      '<div class="st-set-nav-label">' + g.label + '</div>' +
      g.cats.map((c) =>
        '<button type="button" class="st-set-tab" role="tab" id="st-set-tab-' + c.id + '" aria-selected="' + (activeCat === c.id ? 'true' : 'false') + '" aria-controls="st-set-panel-' + c.id + '" tabindex="' + (activeCat === c.id ? '0' : '-1') + '" data-set-cat="' + c.id + '" data-focus-key="tab:' + c.id + '" title="' + c.label + '" aria-label="' + c.label + '">' +
          '<span class="set-ic" aria-hidden="true">' + icon(c.icon) + '</span><span>' + c.label + '</span></button>').join('') +
    '</div>').join('');
  const paneHtml = paneHtmlFor(activeCat, ctx);
  if (navEl) {
    if (navQuery) {
      navEl.setAttribute('aria-label', L('搜索结果', 'Search results'));
      navEl.innerHTML = navSearchResultsHtml(navQuery);
      navEl.scrollLeft = 0;
      navEl.scrollTop = 0;
    } else {
      navEl.setAttribute('aria-label', '设置分类');
      navEl.innerHTML = navHtml;
      navEl.scrollLeft = prevNavScroll;
      navEl.scrollTop = prevNavTop;
    }
  }
  const titleEl = layer.querySelector('#stSetTitle');
  if (titleEl) titleEl.textContent = '学习设置';
  const contentEl = layer.querySelector('[data-set-content]');
  contentEl.innerHTML = paneHtml;
  if (activeCat === 'account' || activeCat === 'profile') attachAccountPane(contentEl, ctx);
  else detachAccountPane();
  if (activeCat === 'security') attachSecurityPane(contentEl);
  else detachSecurityPane();
  contentEl.scrollTop = o.resetScroll ? 0 : prevScroll;
  if (activeCat === 'data') { hydrateStorageInfo(contentEl); hydrateQuotaInfo(contentEl); }
  if (activeCat === 'backup') hydrateQuotaInfo(contentEl);
  if (activeCat === 'security') hydrateSecurityPane();
  wireLivePreviewScale();
  const focusKey = o.focusKey !== undefined ? o.focusKey : prevFocus;
  const keepLangMenu = o.keepLangMenu === true;
  if (!keepLangMenu) langOpen = false;
  if (focusKey) {
    const target = Array.from(layer.querySelectorAll('[data-focus-key]')).find((el) => el.getAttribute('data-focus-key') === focusKey);
    // 搜索或跳转目标可能被禁用/已移出当前面板：焦点回退到当前分类标签，避免掉到 body 丢失键盘位置
    const focusTarget = target && !target.disabled ? target : layer.querySelector('.st-set-tab[aria-selected="true"]');
    if (focusTarget) {
      try { focusTarget.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
      const isNavTab = !!focusTarget.getAttribute('data-set-cat');
      if (o.scrollToFocus && focusTarget === target && !isNavTab) {
        try { focusTarget.scrollIntoView({ block: 'center', inline: 'nearest' }); } catch (e) { /* ignore */ }
      }
    }
  }
  refreshHeaderProfile();
  // 先翻译再量标签几何：英文标签比中文宽，若先滚动后翻译，激活项会被挤出右边缘（390 英文实测）
  if (getLang() !== 'zh') translateTree(layer);
  // 当前激活分类始终滚进可视区：搜索直达「关于/快捷键」、点分类、重绘后都不会藏在屏幕外
  const revealActive = () => { if (sheetLayer !== layer || navQuery) return; revealNavTab(navEl, layer.querySelector('.st-set-tab[aria-selected="true"]')); };
  revealActive();
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(revealActive));
}

// 供跨标签页设置/语言同步后刷新当前已打开的设置窗口（控件高亮与文案跟随最新状态）
// 外部变更同样标记 dirty：关闭设置窗时让底层页面按最新设置重绘
export function refreshSettingsSheet() {
  if (!sheetLayer || closing) return;
  dirty = true;
  navSearchIndex = null;
  renderSheet({ keepScroll: true, focusKey: 'tab:' + activeCat });
}

function applyPatch(patch, focusKey) {
  if (!sheetCtx) return;
  dirty = true;
  sheetCtx.applySettings(patch);
  renderSheet({ keepScroll: true, focusKey });
}

// 设置项原地更新：只改被点击的那个开关/分段按钮，不重建整个设置面板，避免其他按钮跟着一起闪动
function applyPatchInPlace(patch) {
  if (!sheetCtx) return;
  dirty = true;
  sheetCtx.applySettings(patch);
  refreshLivePreview();
}

function syncToggleDom(btn, on) {
  if (!btn) return;
  btn.classList.toggle('on', !!on);
  btn.setAttribute('aria-checked', on ? 'true' : 'false');
}

function syncSegDom(btn) {
  if (!btn) return;
  const seg = btn.closest('.seg');
  if (!seg) return;
  Array.prototype.forEach.call(seg.querySelectorAll('button'), function (b) {
    const on = b === btn;
    if (on) {
      b.classList.add('on');
      b.setAttribute('aria-pressed', 'true');
    } else {
      if (b.classList.contains('on')) {
        // 旧选中项瞬时退选，不跟新点的那颗一起播过渡
        b.classList.add('seg-instant');
        b.classList.remove('on');
        b.setAttribute('aria-pressed', 'false');
        void b.offsetWidth;
        requestAnimationFrame(function () { b.classList.remove('seg-instant'); });
      } else {
        b.classList.remove('on');
        b.setAttribute('aria-pressed', 'false');
      }
    }
  });
}

// 切主题时全局颜色会变，临时关掉其它元素的颜色过渡，只保留被点击按钮自身那一下过渡
let themeSwitchTimer = 0;
function suppressGlobalTransitionsDuringTheme(keepBtn) {
  const root = document.documentElement;
  root.classList.add('theme-switching');
  if (keepBtn) keepBtn.classList.add('theme-switch-keep');
  clearTimeout(themeSwitchTimer);
  themeSwitchTimer = setTimeout(function () {
    root.classList.remove('theme-switching');
    if (keepBtn) keepBtn.classList.remove('theme-switch-keep');
  }, 260);
}

function readBackupFile(f) {
  // 旧编辑器在支持压缩的浏览器上导出的 .json.gz 与普通 .json 都认
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onerror = () => reject(new Error('read-failed'));
    r.onload = async () => {
      try {
        const buf = r.result;
        const u8 = new Uint8Array(buf);
        if (u8.length > 2 && u8[0] === 0x1f && u8[1] === 0x8b && typeof DecompressionStream === 'function') {
          const text = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
          resolve(text);
          return;
        }
        resolve(new TextDecoder('utf-8').decode(buf));
      } catch (e) { reject(e); }
    };
    r.readAsArrayBuffer(f);
  });
}

async function onImportFile(input) {
  const ctx = sheetCtx;
  const f = input.files && input.files[0];
  if (!f || !ctx) return;
  try {
    const text = await readBackupFile(f);
    const obj = JSON.parse(String(text || ''));
    const kind = backupKind(obj);
    if (!kind) throw new Error('bad');
    const libCount = kind === 'studio' ? 0 : ((obj.lib && Array.isArray(obj.lib.items)) ? obj.lib.items.length : (Array.isArray(obj.items) ? obj.items.length : 0));
    const msgs = {
      studio: { t: '导入 Studio 备份？', m: '导入会覆盖当前的练习进度、历史记录与设置，并清除当前未完成的断点练习；不会改动错题本里的题目。', c: '导入并覆盖' },
      full: { t: '导入完整备份？', m: '将合并 ' + libCount + ' 本错题本（含图片与文件夹）：本机已有的错题保持不动，只补进本机没有的；练习进度、历史与设置会按备份恢复。', c: '合并导入' },
      lib: { t: '导入错题本备份？', m: '将合并 ' + libCount + ' 本错题本（含图片与文件夹）：本机已有的错题保持不动，只补进本机没有的；不改动练习进度与设置。', c: '合并导入' }
    };
    const mm = msgs[kind] || msgs.studio;
    const ok = await confirmDialog({ title: mm.t, message: mm.m, confirmText: mm.c });
    if (!ok) { input.value = ''; return; }
    let res = null;
    if (ctx.importBackup) res = await ctx.importBackup(obj);
    else { ctx.importStudio(obj); res = { added: 0, skipped: 0, folders: 0, studio: true, kind: 'studio' }; }
    toast('已导入');
    dirty = false;
    if (sheetCtx) renderSheet({ keepScroll: true, focusKey: activeCat === 'backup' ? 'backup:now' : 'act:export' });
  } catch (e) {
    toast(e && e.message === 'storage-full'
      ? '导入失败：本机存储空间不足，原有数据未改动'
      : '导入失败：这不是有效的备份文件，或文件已损坏');
  }
  input.value = '';
}

function activateCat(id, opts) {
  if (id === 'storage') id = 'backup';
  if (!id || !CATS.some((c) => c.id === id)) return;
  const o = opts || {};
  langOpen = false;
  if (id === activeCat) {
    if (o.focus && sheetLayer) {
      const btn = sheetLayer.querySelector('[data-set-cat="' + id + '"]');
      if (btn) { try { btn.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    }
    return;
  }
  recordingShortcut = null;
  activeCat = id;
  renderSheet({ resetScroll: o.resetScroll !== false, focusKey: id === 'profile' ? 'profile:back' : 'tab:' + id });
}

// 设置底部条款说明（与登录页「条款与隐私」口径一致）
function openSetTerms(kind) {
  const privacy = kind !== 'security';
  openModal({
    title: privacy ? L('隐私政策', 'Privacy Policy') : L('数据处理与安全协议', 'Data & Security Agreement'),
    body: '<div style="font-size:13.5px;line-height:1.75;color:var(--ink-2);display:flex;flex-direction:column;gap:10px">' +
      (privacy
        ? '<p>' + L('本应用的错题、图片、笔记与学习进度默认只保存在本机浏览器（IndexedDB 与 localStorage）中，不上传、不共享给第三方。', 'Your mistakes, images, notes and study progress stay in this browser by default (IndexedDB & localStorage) and are never uploaded or shared with third parties.') + '</p>' +
          '<p>' + L('只有你主动登录云账户后，学习数据才会按账户同步到云端，且仅本人可见；密码由云端认证服务保管，前端不保存明文。你可以随时在「数据与备份」中导出完整备份，或切换为本地用户。', 'Only after you sign in to a cloud account does your study data sync under that account, visible only to you. Passwords are held by the cloud auth service and never stored in plain text. You can export a full backup or switch to a local account anytime under Data & Backup.') + '</p>'
        : '<p>' + L('你录入的错题、照片与学习记录仅用于本机存储、复习计划与学习统计；启用云同步时按最小必要原则传输与保存，不用于任何其他用途。', 'The mistakes, photos and study records you enter are used only for local storage, review planning and learning statistics; when cloud sync is enabled, they are transferred and stored on a minimum-necessary basis.') + '</p>' +
          '<p>' + L('清除浏览器站点数据会移除本机记录，建议定期导出完整备份；云端同步仅按条目合并，不会覆盖已有错题。注销云账户只解除登录会话，不会删除本机错题与进度。', 'Clearing browser site data removes local records, so export a full backup regularly. Cloud sync merges by id and never overwrites existing mistakes. Signing out only clears the session and keeps your local mistakes and progress.') + '</p>') +
    '</div>',
    foot: '<button class="btn primary" type="button" data-modal-close>' + L('知道了', 'OK') + '</button>'
  });
}

function onLayerClick(e) {
  const t = e.target;
  if (!t || !t.closest) return;
  const ctx = sheetCtx;
  if (!ctx || closing) return;
  const searchClear = t.closest('[data-set-search-clear]');
  if (searchClear) { clearNavSearch(true); return; }
  const searchHit = t.closest('[data-search-hit]');
  if (searchHit) {
    const cat = searchHit.getAttribute('data-search-cat');
    const title = searchHit.getAttribute('data-search-title') || '';
    if (cat) goSearchItem({ cat, kind: searchHit.getAttribute('data-search-kind') || 'cat', title, question: title });
    return;
  }
  const infoClose = t.closest('[data-info-doc-close]');
  if (infoClose) { closeInfoDoc(); return; }
  const infoOpen = t.closest('[data-info-doc]');
  if (infoOpen && sheetLayer && sheetLayer.contains(infoOpen)) { openInfoDoc(infoOpen.getAttribute('data-info-doc'), infoOpen); return; }
  const helpChip = t.closest('[data-help-chip]');
  if (helpChip && sheetLayer) {
    const input = sheetLayer.querySelector('[data-help-search]');
    if (input) { input.value = helpChip.getAttribute('data-help-chip') || ''; filterHelp(input.value); input.focus(); }
    return;
  }
  const helpJump = t.closest('[data-help-jump]');
  if (helpJump) {
    activateCat(helpJump.getAttribute('data-help-jump'), { focus: true });
    return;
  }
  const checkUpdate = t.closest('[data-check-update]');
  if (checkUpdate) {
    runCheckUpdate(checkUpdate);
    return;
  }
  const footTerms = t.closest('[data-set-terms]');
  if (footTerms) {
    openSetTerms(footTerms.getAttribute('data-set-terms'));
    return;
  }
  if (t.closest('[data-cloud-upgrade]') || t.closest('[data-cloud-open]')) {
    document.dispatchEvent(new CustomEvent('cuoti:open-cloud'));
    return;
  }
  const quotaUpgrade = t.closest('[data-quota-upgrade]');
  if (quotaUpgrade) {
    if (quotaUpgrade.getAttribute('data-busy') === '1') return;
    let signed = false;
    try { signed = Boolean(getSession()); } catch (e) { signed = false; }
    if (!signed) {
      toast(L('请先登录云账户，再申请提高云端备份额度', 'Sign in to a cloud account before requesting a quota increase'));
      document.dispatchEvent(new CustomEvent('cuoti:open-cloud'));
      return;
    }
    const labelEl = quotaUpgrade.querySelector('span');
    const oldLabel = labelEl ? labelEl.textContent : '';
    quotaUpgrade.setAttribute('data-busy', '1');
    if (labelEl) labelEl.textContent = L('提交中…', 'Submitting…');
    Promise.resolve().then(() => studioExportFull()).then((snap) => mbOf(utf8Bytes(snap)))
      .then((mb) => requestQuotaUpgrade(mb))
      .then(() => {
        toast(L('已提交扩容申请', 'Quota increase requested'));
        if (sheetLayer && !closing && activeCat === 'backup') renderSheet({ keepScroll: true, focusKey: 'storage:upgrade' });
      })
      .catch((err) => {
        toast(L('申请提交失败：') + translateText(friendlyError(err, '网络异常，请稍后重试')));
        if (labelEl && labelEl.isConnected) labelEl.textContent = oldLabel;
      })
      .then(() => {
        if (quotaUpgrade.isConnected) quotaUpgrade.removeAttribute('data-busy');
      });
    return;
  }
  const clearCache = t.closest('[data-clear-cache]');
  if (clearCache) {
    if (clearCache.getAttribute('data-busy') === '1') return;
    confirmDialog({
      title: L('清理浏览器缓存？', 'Clear browser cache?'),
      message: L('只清理可再生的浏览器缓存，不会删除错题、图片、进度或云端备份。',
        'Only regenerable browser cache is cleared; mistakes, images, progress and cloud backups are kept.'),
      confirmText: L('清理', 'Clear'),
    }).then((ok) => {
      if (!ok) return;
      clearCache.setAttribute('data-busy', '1');
      return clearBrowserCache().then((r) => {
        if (!r.ok) toast(L('清理缓存失败：当前浏览器不支持', 'Could not clear cache in this browser'));
        else toast(L('已清理缓存（' + r.count + ' 项）', 'Cache cleared (' + r.count + ' items)'));
        if (sheetLayer && !closing && activeCat === 'backup') renderSheet({ keepScroll: true, focusKey: 'storage:cache' });
      }).finally(() => {
        if (clearCache.isConnected) clearCache.removeAttribute('data-busy');
      });
    });
    return;
  }
  const backupNow = t.closest('[data-backup-now]');
  if (backupNow) {
    if (backupNow.getAttribute('data-busy') === '1') return;
    let signed = false;
    try { signed = Boolean(getSession()); } catch (e) { signed = false; }
    if (!signed) {
      toast('请先登录云账户，再使用同步');
      document.dispatchEvent(new CustomEvent('cuoti:open-cloud'));
      return;
    }
    backupNow.setAttribute('data-busy', '1');
    const label = backupNow.querySelector('span');
    const oldLabel = label ? label.textContent : '';
    if (label) label.textContent = '正在同步…';
    cloudSyncNow('manual').then((r) => {
      if (r && r.skipped) { toast('正在同步中，请稍后再试'); return; }
      toast('已同步');
      if (sheetLayer && !closing && activeCat === 'backup') renderSheet({ keepScroll: true, focusKey: 'backup:now' });
    }).catch((err) => {
      toast(translateText('同步失败：') + translateText(friendlyError(err, '网络异常，本机数据未受影响')));
    }).then(() => {
      if (!backupNow.isConnected) return;
      backupNow.removeAttribute('data-busy');
      if (label) label.textContent = oldLabel;
    });
    return;
  }
  const backupPull = t.closest('[data-backup-pull]');
  if (backupPull) {
    if (backupPull.getAttribute('data-busy') === '1') return;
    let signed = false;
    try { signed = Boolean(getSession()); } catch (e) { signed = false; }
    if (!signed) {
      toast('请先登录云账户，再使用恢复');
      document.dispatchEvent(new CustomEvent('cuoti:open-cloud'));
      return;
    }
    backupPull.setAttribute('data-busy', '1');
    pullAndMerge().then((r) => {
      toast(r && r.pulled ? '已恢复' : '云端还没有备份');
      if (sheetLayer && !closing && activeCat === 'backup') renderSheet({ keepScroll: true, focusKey: 'backup:pull' });
    }).catch((err) => {
      toast(translateText('恢复失败：') + translateText(friendlyError(err, '网络异常，本机数据未受影响')));
    }).then(() => {
      if (backupPull.isConnected) backupPull.removeAttribute('data-busy');
    });
    return;
  }
  const permReq = t.closest('[data-notify-perm-request]');
  if (permReq) {
    if (permReq.getAttribute('data-busy') === '1') return;
    permReq.setAttribute('data-busy', '1');
    requestNotificationPermission().then((p) => {
      if (p === 'granted') toast(L('已允许浏览器通知', 'Browser notifications allowed'));
      else if (p === 'denied') toast(permHintDenied());
      else if (p === 'unsupported') toast(L('当前浏览器不支持系统通知，仍可使用站内通知中心', 'This browser does not support system notifications; the in-app center still works'));
      else toast(L('尚未授权浏览器通知', 'Browser notification permission not granted yet'));
      // 原地更新权限卡片，避免整块设置重绘闪一下；按钮消失后把焦点交给下一项「开启浏览器学习提醒」开关
      if (!sheetLayer || closing || activeCat !== 'notifications') return;
      const card = sheetLayer.querySelector('#st-set-panel-notifications .notify-perm-card');
      if (!card) { renderSheet({ keepScroll: true, focusKey: 'tog:notifyBrowser' }); return; }
      if (p === 'default' || p === 'denied') {
        // 未授权或被「不允许」：卡片维持「未授权」、按钮保留，焦点留在按钮，随时可重试
        syncPermissionCardDom(card, p);
        permReq.removeAttribute('data-busy');
        try { permReq.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
        return;
      }
      syncPermissionCardDom(card, p);
      const next = card.parentElement && card.parentElement.querySelector('[data-toggle="notifyBrowser"]');
      if (next) { try { next.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    });
    return;
  }
  const notifyTest = t.closest('[data-notify-test]');
  if (notifyTest) {
    if (notifyTest.getAttribute('data-busy') === '1') return;
    notifyTest.setAttribute('data-busy', '1');
    sendTestNotification(ctx).then((r) => {
      if (r && r.system) toast(L('测试通知已发送：站内 + 浏览器系统通知', 'Test sent: in-app + browser notification'));
      else if (r && r.permission === 'unsupported') toast(L('站内测试通知已送达；当前浏览器不支持系统通知', 'In-app test delivered; this browser does not support system notifications'));
      else if (r && r.permission === 'denied') toast(L('站内测试通知已送达；浏览器通知已被拒绝，请在网站设置里允许', 'In-app test delivered; browser notifications are denied, allow them in site settings'));
      else toast(L('站内测试通知已送达；允许浏览器通知后才会弹系统通知', 'In-app test delivered; allow browser notifications to see system pop-ups'));
      if (sheetLayer && !closing && activeCat === 'notifications') renderSheet({ keepScroll: true, focusKey: 'notify:test' });
    }).catch(() => {
      toast(L('发送测试通知失败', 'Failed to send test notification'));
      if (notifyTest.isConnected) notifyTest.removeAttribute('data-busy');
    });
    return;
  }
  if (t.closest('[data-set-close]')) { closeSettingsSheet(ctx); return; }
  if ((activeCat === 'account' || activeCat === 'profile') && accountPaneClick(e, ctx, (focusKey, opts) => {
    dirty = true;
    renderSheet(Object.assign({ keepScroll: true, focusKey }, opts || {}));
  })) { setTimeout(refreshHeaderProfile, 0); return; }
  if (activeCat === 'security' && securityPaneClick(e, () => {
    renderSheet({ keepScroll: true, focusKey: 'tab:security' });
  })) return;
  const item = t.closest('a[href^="#/"]');
  if (item) {
    e.preventDefault();
    const href = item.getAttribute('href');
    closeSettingsSheet(ctx, { after: () => { window.location.hash = href; } });
    return;
  }
  const tab = t.closest('[data-set-cat]');
  if (tab) {
    const id = tab.getAttribute('data-set-cat');
    activateCat(id, { resetScroll: true });
    return;
  }
  const scEdit = t.closest('[data-shortcut-edit]');
  if (scEdit) {
    const id = scEdit.getAttribute('data-shortcut-edit');
    if (SHORTCUT_IDS.indexOf(id) >= 0) {
      recordingShortcut = recordingShortcut === id ? null : id;
      renderSheet({ keepScroll: true, focusKey: 'sc:' + id });
    }
    return;
  }
  const scResetAll = t.closest('[data-shortcut-reset-all]');
  if (scResetAll) {
    if (scResetAll.disabled) return;
    recordingShortcut = null;
    applyPatch({ shortcuts: Object.assign({}, DEFAULT_SHORTCUTS) }, 'sc:prev');
    toast('快捷键已恢复默认');
    return;
  }
  const scReset = t.closest('[data-shortcut-reset]');
  if (scReset) {
    if (scReset.disabled) return;
    const id = scReset.getAttribute('data-shortcut-reset');
    const shortcuts = sanitizeShortcuts(ctx.settings && ctx.settings.shortcuts);
    const def = DEFAULT_SHORTCUTS[id];
    if (!def || shortcuts[id] === def) return;
    recordingShortcut = null;
    const used = SHORTCUT_IDS.find((k) => k !== id && shortcuts[k] === def);
    if (used) {
      toast('该按键已被「' + shortcutLabelOf(used) + '」占用');
      return;
    }
    applyPatch({ shortcuts: Object.assign({}, shortcuts, { [id]: def }) }, 'sc:' + id);
    toast('快捷键已更新');
    return;
  }
  // 点击设置窗里的其他控件时退出按键录制，避免录制态残留
  if (recordingShortcut) {
    recordingShortcut = null;
    renderSheet({ keepScroll: true });
  }
  if (langOpen && !t.closest('[data-lang-picker]')) {
    // 语言列表是悬浮层：点到被它遮住的设置项时只收起列表，不误触下层控件
    const menuEl = sheetLayer && sheetLayer.querySelector('.lang-menu');
    let covered = false;
    if (menuEl && !menuEl.hidden && e) {
      const r = menuEl.getBoundingClientRect();
      covered = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    }
    langOpen = false;
    if (covered) { renderSheet({ keepScroll: true }); return; }
    const interactive = t.closest('button, a, input, select, label, [data-set-cat]');
    if (!interactive) { renderSheet({ keepScroll: true }); return; }
  }
  const langTrigger = t.closest('[data-lang-trigger]');
  if (langTrigger) {
    if (langBusy) return;
    langOpen = !langOpen;
    renderSheet({ keepScroll: true, focusKey: 'lang-picker', keepLangMenu: true });
    return;
  }
  const langPick = t.closest('[data-lang-pick]');
  if (langPick) {
    const v = langPick.getAttribute('data-lang-pick');
    if (v === getLang()) {
      langOpen = false;
      renderSheet({ keepScroll: true, focusKey: 'lang-picker' });
      return;
    }
    if (langBusy) return;
    langBusy = true;
    dirty = true;
    Promise.resolve().then(() => setLang(v)).then(() => {
      langBusy = false;
      langOpen = false;
      if (sheetLayer && !closing) renderSheet({ keepScroll: true, focusKey: 'lang-picker' });
    }).catch(() => {
      langBusy = false;
      if (sheetLayer && !closing) renderSheet({ keepScroll: true, focusKey: 'lang-picker' });
    });
    return;
  }
  const themeBtn = t.closest('[data-theme-set]');
  if (themeBtn) {
    const v = themeBtn.getAttribute('data-theme-set');
    const changed = v !== ctx.settings.theme;
    if (changed) {
      syncThemeRowDom(themeBtn);
      suppressGlobalTransitionsDuringTheme(themeBtn);
      applyPatchInPlace({ theme: v });
    }
    // 鼠标选完主题后收起焦点，避免浮层在指针移开后仍因 :focus-within 常驻
    try { themeBtn.blur(); } catch (e) { /* ignore */ }
    if (!changed) return;
    return;
  }
  const fontBtn = t.closest('[data-font-scale]');
  if (fontBtn) {
    const v = Number(fontBtn.getAttribute('data-font-scale'));
    syncSegDom(fontBtn);
    applyPatchInPlace({ fontScale: v });
    return;
  }
  const sideBtn = t.closest('[data-sidebar-mode]');
  if (sideBtn) {
    const v = sideBtn.getAttribute('data-sidebar-mode');
    syncSegDom(sideBtn);
    if (typeof ctx.setSidebarMode === 'function') ctx.setSidebarMode(v);
    dirty = true;
    refreshLivePreview();
    return;
  }
  const choice = t.closest('[data-choice-key]');
  if (choice) {
    const key = choice.getAttribute('data-choice-key');
    const raw = choice.getAttribute('data-choice-value');
    const v = key === 'autoNextDelay' || key === 'analyticsRange' ? Number(raw) : raw;
    if (key === 'autoNextDelay') {
      if (!ctx.settings || ctx.settings.autoNext !== true) {
        toast('先开启「答对自动下一题」');
        return;
      }
      syncSegDom(choice);
      applyPatchInPlace({ autoNextDelay: v });
    }
    else if (key === 'analyticsRange') {
      syncSegDom(choice);
      applyPatchInPlace({ analyticsRange: v });
    }
    else if (key === 'reminderMode') {
      const mode = v === 'interval' ? 'interval' : 'daily';
      syncSegDom(choice);
      applyPatchInPlace({ reminderMode: mode });
      if (sheetLayer && !closing && activeCat === 'notifications') renderSheet({ keepScroll: true, focusKey: 'notifyMode:' + mode });
      toast(mode === 'interval' ? L('已切换为间隔提醒', 'Switched to interval reminders') : L('已切换为每天定时提醒', 'Switched to daily reminders'));
    }
    else if (key === 'notebookSolDir') {
      syncSegDom(choice);
      applyPatchInPlace({ notebookSolDir: v === 'row' ? 'row' : 'col' });
      toast(v === 'row' ? '之后新建的错题默认左右栏' : '之后新建的错题默认上下栏');
    }
    else if (key === 'backupMode') {
      const mode = v === 'manual' ? 'manual' : 'auto';
      syncSegDom(choice);
      applyPatchInPlace({ backupMode: mode });
      document.dispatchEvent(new CustomEvent('cuoti:backup-settings-changed'));
      renderSheet({ keepScroll: true, focusKey: 'backupMode:' + mode });
      toast(mode === 'manual' ? '已切换为手动备份：改完点「同步」' : '已切换为自动备份：按间隔自动同步');
    }
    else if (key === 'accentColor') {
      const accents = ACCENT_OPTIONS.map((a) => a[0]);
      if (accents.indexOf(v) < 0) return;
      syncSegDom(choice);
      if (sheetLayer) {
        const cw = sheetLayer.querySelector('.accent-custom');
        if (cw) cw.classList.remove('is-on');
      }
      applyPatchInPlace({ accentColor: v });
      const label = (ACCENT_OPTIONS.find((a) => a[0] === v) || [])[1] || '';
      toast('主题色已切换：' + label);
    }
    else if (key === 'cornerStyle') {
      syncSegDom(choice);
      applyPatchInPlace({ cornerStyle: v === 'soft' || v === 'sharp' ? v : 'standard' });
      toast('圆角风格已更新');
    }
    else if (key === 'uiDensity') {
      syncSegDom(choice);
      applyPatchInPlace({ uiDensity: v === 'compact' ? 'compact' : 'comfortable' });
      toast(v === 'compact' ? '已切换为紧凑模式' : '已切换为舒适模式');
    }
    else if (key === 'fontStyle') {
      syncSegDom(choice);
      applyPatchInPlace({ fontStyle: v === 'serif' ? 'serif' : 'system' });
      toast(v === 'serif' ? '界面字体已切换为衬线' : '界面字体已恢复默认');
    }
    return;
  }
  const tog = t.closest('[data-toggle]');
  if (tog) {
    const key = tog.getAttribute('data-toggle');
    const on = !(ctx.settings[key] === true);
    if (key === 'notifyBrowser' && on) {
      if (tog.getAttribute('data-busy') === '1') return;
      tog.setAttribute('data-busy', '1');
      requestNotificationPermission().then((p) => {
        tog.removeAttribute('data-busy');
        if (p === 'granted') {
          // 在原地打开开关，让滑块动画完整播放；权限卡片同步修改，不整块重绘造成「卡一下」
          syncToggleDom(tog, true);
          applyPatchInPlace({ notifyBrowser: true });
          if (sheetLayer && activeCat === 'notifications') {
            syncPermissionCardDom(sheetLayer.querySelector('#st-set-panel-notifications .notify-perm-card'), 'granted');
          }
          toast(L('已开启浏览器学习提醒', 'Browser study reminders enabled'));
        } else if (p === 'denied') {
          if (sheetLayer && activeCat === 'notifications') {
            syncPermissionCardDom(sheetLayer.querySelector('#st-set-panel-notifications .notify-perm-card'), 'denied');
          }
          toast(permHintDenied());
        } else if (p === 'unsupported') {
          toast(L('当前浏览器不支持系统通知，仍可使用站内通知中心', 'This browser does not support system notifications; the in-app center still works'));
        } else {
          toast(L('没有拿到浏览器通知权限，学习提醒尚未开启', 'Browser notification permission not granted — study reminders remain off'));
        }
      });
      return;
    }
    const patch = {};
    patch[key] = on;
    syncToggleDom(tog, on);
    if (key === 'autoNext') {
      const delayBtn = sheetLayer.querySelector('[data-choice-key="autoNextDelay"]');
      if (delayBtn) {
        const row = delayBtn.closest('.set-row');
        if (row) row.classList.toggle('set-row-dependent-off', !on);
        Array.prototype.forEach.call(delayBtn.closest('.seg').querySelectorAll('button'), function (b) {
          if (on) b.removeAttribute('aria-disabled');
          else b.setAttribute('aria-disabled', 'true');
        });
      }
    }
    applyPatchInPlace(patch);
    return;
  }
  const expBtn = t.closest('[data-export-studio], [data-export-studio-from-backup]');
  if (expBtn) {
    if (expBtn.getAttribute('data-busy') === '1') return;
    expBtn.setAttribute('data-busy', '1');
    const label = expBtn.querySelector('span');
    const oldLabel = label ? label.textContent : '';
    if (label) label.textContent = '正在导出…';
    studioExportFull().then((rec) => {
      const d = new Date();
      const day = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      downloadText('cuoti-backup-' + day + '.json', JSON.stringify(rec), 'application/json');
      // 用户已导出完整备份（转移数据），视为在 7 天宽限期内采取措施，取消超限自动清理倒计时
      cancelOverLimit('export');
      toast(rec.libOk === false ? '已导出（不含错题与图片）' : '已导出');
    }).catch(() => {
      toast('导出失败，请重试');
    }).then(() => {
      if (!expBtn.isConnected) return;
      expBtn.removeAttribute('data-busy');
      if (label) label.textContent = oldLabel;
    });
    return;
  }
  const clearSess = t.closest('[data-reset-session]');
  if (clearSess) {
    confirmDialog({ title: '清除断点练习？', message: '未提交的错题训练、数学训练与阅读训练断点会被丢弃，已经完成的练习记录不受影响。', confirmText: '清除断点', danger: true }).then((ok) => {
      if (!ok || !sheetCtx) return;
      if (!sheetCtx.dropStudyDrafts()) { toast('清除断点练习失败：本机存储空间不足'); return; }
      dirty = true;
      renderSheet({ keepScroll: true, focusKey: 'act:session' });
      toast('断点练习已清除');
    });
    return;
  }
  const clearHist = t.closest('[data-clear-history]');
  if (clearHist) {
    confirmDialog({ title: '清空练习记录？', message: '会删除错题训练、数学训练、阅读训练与刷词的全部历史记录及上一场结果，但保留每道题的掌握进度。', confirmText: '清空记录', danger: true }).then((ok) => {
      if (!ok || !sheetCtx) return;
      if (sheetCtx.clearHistory()) {
        dirty = true;
        renderSheet({ keepScroll: true, focusKey: 'act:history' });
        toast('练习记录已清空');
      }
    });
    return;
  }
  const resetProg = t.closest('[data-reset-progress]');
  if (resetProg) {
    confirmDialog({ title: '重置全部复习进度？', message: '会清空错题掌握状态、复习间隔、全部历史记录、数学与阅读训练错题回顾和断点练习，错题本里的题目本身不受影响。此操作不可恢复。', confirmText: '确认重置', danger: true }).then((ok) => {
      if (!ok || !sheetCtx) return;
      if (sheetCtx.resetProgress()) {
        dirty = true;
        renderSheet({ keepScroll: true, focusKey: 'act:progress' });
        toast('复习进度已全部重置');
      }
    });
    return;
  }
  const paneReset = t.closest('[data-pane-reset]');
  if (paneReset) {
    const catId = paneReset.getAttribute('data-pane-reset');
    requestPaneReset(catId);
    return;
  }
  const restore = t.closest('[data-restore-defaults]');
  if (restore) {
    confirmDialog({ title: '恢复默认设置？', message: '会把通用、外观、个性化、云端备份、快捷键、训练与统计偏好恢复为默认值，不会删除错题和练习记录。', confirmText: '恢复默认' }).then((ok) => {
      if (!ok || !sheetCtx) return;
      const c = sheetCtx;
      recordingShortcut = null;
      applyPatch({
        dailyGoal: DEFAULT_SETTINGS.dailyGoal,
        sessionSize: DEFAULT_SETTINGS.sessionSize,
        shuffle: DEFAULT_SETTINGS.shuffle,
        showTimer: DEFAULT_SETTINGS.showTimer,
        autoNext: DEFAULT_SETTINGS.autoNext,
        autoNextDelay: DEFAULT_SETTINGS.autoNextDelay,
        fontScale: DEFAULT_SETTINGS.fontScale,
        keyboard: DEFAULT_SETTINGS.keyboard,
        shortcuts: Object.assign({}, DEFAULT_SHORTCUTS),
        theme: DEFAULT_SETTINGS.theme,
        reduceMotion: DEFAULT_SETTINGS.reduceMotion,
        showNavBadge: DEFAULT_SETTINGS.showNavBadge,
        showHomeStreak: DEFAULT_SETTINGS.showHomeStreak,
        showLastResult: DEFAULT_SETTINGS.showLastResult,
        analyticsRange: DEFAULT_SETTINGS.analyticsRange,
        openLastNotebook: DEFAULT_SETTINGS.openLastNotebook,
        notebookSolDir: DEFAULT_SETTINGS.notebookSolDir,
        accentColor: DEFAULT_SETTINGS.accentColor,
        accentCustom: DEFAULT_SETTINGS.accentCustom,
        cornerStyle: DEFAULT_SETTINGS.cornerStyle,
        uiDensity: DEFAULT_SETTINGS.uiDensity,
        fontStyle: DEFAULT_SETTINGS.fontStyle,
        backupMode: DEFAULT_SETTINGS.backupMode,
        backupInterval: DEFAULT_SETTINGS.backupInterval,
        notifyBadge: DEFAULT_SETTINGS.notifyBadge,
        notifySystem: DEFAULT_SETTINGS.notifySystem,
        notifySync: DEFAULT_SETTINGS.notifySync,
        notifyStudy: DEFAULT_SETTINGS.notifyStudy,
        notifyBrowser: DEFAULT_SETTINGS.notifyBrowser,
        reminderMode: DEFAULT_SETTINGS.reminderMode,
        reminderTime: DEFAULT_SETTINGS.reminderTime,
        reminderInterval: DEFAULT_SETTINGS.reminderInterval,
        reminderOnlyDue: DEFAULT_SETTINGS.reminderOnlyDue
      }, null);
      document.dispatchEvent(new CustomEvent('cuoti:backup-settings-changed'));
      const finishDefaults = () => {
        if (typeof c.setSidebarMode === 'function') c.setSidebarMode('expanded');
        if (sheetLayer && !closing) renderSheet({ keepScroll: true, focusKey: 'act:defaults' });
        toast('已恢复默认设置');
      };
      if (getLang() !== 'zh') Promise.resolve(setLang('zh')).then(finishDefaults, finishDefaults);
      else finishDefaults();
    });
  }
}

function onLayerInput(e) {
  const t = e.target;
  if (t && t.matches && t.matches('[data-set-search]')) { setNavSearch(t.value, false); return; }
  if (t && t.matches && t.matches('[data-help-search]')) { filterHelp(t.value); return; }
  if (t && t.matches && t.matches('[data-accent-custom]')) {
    const hex = String(t.value || '');
    if (/^#[0-9a-fA-F]{6}$/.test(hex)) {
      const wrap = t.closest('.accent-custom');
      if (wrap) {
        const dot = wrap.querySelector('.accent-picker-dot');
        if (dot) dot.style.background = hex;
        const code = wrap.querySelector('[data-accent-hex]');
        if (code) code.textContent = hex.toUpperCase();
      }
    }
    return;
  }
  if (activeCat === 'account' || activeCat === 'profile') { accountPaneInput(e); refreshHeaderProfile(); }
  else if (activeCat === 'security') securityPaneInput(e);
}

function onLayerFocusOut(e) {
  if (activeCat === 'account' || activeCat === 'profile') accountPaneFocusOut(e);
}

function onLayerChange(e) {
  const ctx = sheetCtx;
  if (!ctx) return;
  const t = e.target;
  if ((activeCat === 'account' || activeCat === 'profile') && accountPaneChange(e)) {
    [120, 350, 800].forEach((ms) => setTimeout(refreshHeaderProfile, ms));
    return;
  }
  if (t && (t.id === 'importStudioFile' || t.id === 'importStudioFileBackup')) { onImportFile(t); return; }
  if (t && t.matches && t.matches('[data-accent-custom]')) {
    const hex = String(t.value || '').toUpperCase();
    if (!/^#[0-9A-F]{6}$/.test(hex)) return;
    const wrap = t.closest('.accent-custom');
    if (wrap) {
      wrap.classList.add('is-on');
      const dot = wrap.querySelector('.accent-picker-dot');
      if (dot) dot.style.background = hex;
      const code = wrap.querySelector('[data-accent-hex]');
      if (code) code.textContent = hex;
    }
    const cs = sheetLayer && sheetLayer.querySelector('.color-seg');
    if (cs) cs.querySelectorAll('.color-opt').forEach((b) => { b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); });
    applyPatchInPlace({ accentColor: 'custom', accentCustom: hex });
    toast(L('主题色已切换：自定义 ' + hex, 'Accent color set: custom ' + hex));
    return;
  }
  if (t && t.matches && t.matches('[data-notify-time]')) {
    const v = String(t.value || '');
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) { toast(L('请选择有效的提醒时间', 'Choose a valid reminder time')); return; }
    applyPatchInPlace({ reminderTime: v });
    toast(L('每天提醒时间已设为 ' + v, 'Daily reminder set to ' + v));
    return;
  }
  const sel = t && t.closest ? t.closest('[data-setting-select]') : null;
  if (sel) {
    const key = sel.getAttribute('data-setting-select');
    const val = Number(sel.value);
    if (key === 'reminderInterval') {
      if (!REMINDER_INTERVALS.some((o) => Number(o[0]) === val)) return;
      applyPatchInPlace({ reminderInterval: val });
      const opt = REMINDER_INTERVALS.find((o) => Number(o[0]) === val);
      toast(L('提醒间隔已设为「' + (opt ? opt[1] : '') + '」', 'Reminder interval set to ' + (opt ? opt[1] : '')));
      return;
    }
    const patch = {};
    patch[key] = val;
    applyPatchInPlace(patch);
    if (key === 'backupInterval') {
      document.dispatchEvent(new CustomEvent('cuoti:backup-settings-changed'));
      const opt = BACKUP_INTERVALS.find((o) => Number(o[0]) === Number(sel.value));
      toast('自动备份间隔已设为「' + (opt ? opt[1] : '') + '」');
      if (sheetLayer && !closing && activeCat === 'backup') renderSheet({ keepScroll: true, focusKey: 'sel:backupInterval' });
    } else {
      toast(key === 'dailyGoal' ? '每日目标已设为 ' + sel.value + ' 题' : '单次题量已更新');
    }
  }
}

function onKeyDown(e) {
  if (!sheetLayer || closing) return;
  if (sheetLayer.querySelector('[data-info-doc-layer]')) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeInfoDoc(); }
    return;
  }
  // 确认框等模态层打开时，把键盘交给它自己处理
  if (document.querySelector('.st-modal-layer')) return;
  // 设置搜索框：Esc 先清空搜索（不关闭设置窗），↓/Enter 直达第一条结果
  const searching = !!(e.target && e.target.matches && e.target.matches('[data-set-search]'));
  if (searching && e.key === 'Escape' && navQuery) {
    e.preventDefault(); e.stopPropagation();
    clearNavSearch(true);
    return;
  }
  if (searching && (e.key === 'ArrowDown' || e.key === 'Enter')) {
    const first = sheetLayer.querySelector('[data-search-hit]');
    if (first) {
      e.preventDefault(); e.stopPropagation();
      if (e.key === 'Enter') first.click();
      else { try { first.focus({ preventScroll: false }); } catch (err) { /* ignore */ } }
      return;
    }
  }
  if (recordingShortcut) {
    const id = recordingShortcut;
    if (e.key === 'Tab') {
      e.preventDefault();
      recordingShortcut = null;
      renderSheet({ keepScroll: true, focusKey: 'sc:' + id });
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      recordingShortcut = null;
      renderSheet({ keepScroll: true, focusKey: 'sc:' + id });
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Shift' || e.key === 'Control' || e.key === 'Alt' || e.key === 'Meta' || e.key === 'CapsLock') return;
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat) return;
    const key = normalizeShortcutKey(e.key);
    if (!key) {
      toast('这个按键不能设为快捷键');
      return;
    }
    const shortcuts = sanitizeShortcuts(sheetCtx && sheetCtx.settings && sheetCtx.settings.shortcuts);
    const conflict = SHORTCUT_IDS.find((k) => k !== id && shortcuts[k] === key);
    if (conflict) {
      toast('该按键已被「' + shortcutLabelOf(conflict) + '」占用');
      return;
    }
    recordingShortcut = null;
    if (shortcuts[id] === key) {
      renderSheet({ keepScroll: true, focusKey: 'sc:' + id });
      return;
    }
    applyPatch({ shortcuts: Object.assign({}, shortcuts, { [id]: key }) }, 'sc:' + id);
    toast('快捷键已更新');
    return;
  }
  if (e.key === 'Enter' && e.target && e.target.matches && e.target.matches('[data-acct-name]')) {
    e.preventDefault();
    flushAccountPane();
    try { e.target.blur(); } catch (err) { /* ignore */ }
    return;
  }
  if (langOpen && e.target && e.target.closest && e.target.closest('[data-lang-picker]')) {
    const opts = Array.from(sheetLayer.querySelectorAll('[data-lang-pick]'));
    const curIdx = opts.indexOf(document.activeElement);
    let nextIdx = -1;
    if (e.key === 'ArrowDown') nextIdx = curIdx < 0 ? 0 : (curIdx + 1) % opts.length;
    else if (e.key === 'ArrowUp') nextIdx = curIdx < 0 ? opts.length - 1 : (curIdx - 1 + opts.length) % opts.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = opts.length - 1;
    if (nextIdx >= 0) {
      e.preventDefault(); e.stopPropagation();
      try { opts[nextIdx].focus({ preventScroll: false }); } catch (err) { /* ignore */ }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault(); e.stopPropagation();
      langOpen = false;
      renderSheet({ keepScroll: true, focusKey: 'lang-picker' });
      return;
    }
  } else if (!langOpen && e.key === 'ArrowDown' && e.target && e.target.matches && e.target.matches('[data-lang-trigger]')) {
    e.preventDefault();
    e.stopPropagation();
    langOpen = true;
    renderSheet({ keepScroll: true, focusKey: 'lang-picker', keepLangMenu: true });
    requestAnimationFrame(() => {
      const first = sheetLayer && sheetLayer.querySelector('[data-lang-pick].is-on, [data-lang-pick]');
      if (first) { try { first.focus({ preventScroll: false }); } catch (err) { /* ignore */ } }
    });
    return;
  }
  if (e.key === 'Escape') {
    if (langOpen) {
      e.preventDefault(); e.stopPropagation();
      langOpen = false;
      renderSheet({ keepScroll: true, focusKey: 'lang-picker' });
      return;
    }
    if (navQuery) {
      e.preventDefault(); e.stopPropagation();
      clearNavSearch(true);
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    closeSettingsSheet(sheetCtx);
    return;
  }
  const VISIBLE_CATS = CATS.filter((c) => !c.hidden);
  const activeTab = document.activeElement && document.activeElement.closest ? document.activeElement.closest('[data-set-cat]') : null;
  if (activeTab && sheetLayer.contains(activeTab)) {
    const curIdx = VISIBLE_CATS.findIndex((c) => c.id === activeTab.getAttribute('data-set-cat'));
    let nextIdx = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') nextIdx = (curIdx + 1) % VISIBLE_CATS.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') nextIdx = (curIdx - 1 + VISIBLE_CATS.length) % VISIBLE_CATS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = VISIBLE_CATS.length - 1;
    if (nextIdx >= 0) {
      e.preventDefault();
      e.stopPropagation();
      activateCat(VISIBLE_CATS[nextIdx].id, { resetScroll: true, focus: true });
      return;
    }
  }
  if (e.key !== 'Tab') return;
  const modal = sheetLayer.querySelector('.st-set-sheet');
  const list = Array.from(sheetLayer.querySelectorAll('button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])'))
    .filter((el) => !el.disabled && el.getAttribute('aria-hidden') !== 'true' && el.getClientRects().length > 0);
  if (!list.length) { e.preventDefault(); return; }
  const first = list[0];
  const last = list[list.length - 1];
  const active = document.activeElement;
  if (!sheetLayer.contains(active) || active === modal) {
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
  } else if (e.shiftKey && active === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && active === last) {
    e.preventDefault();
    first.focus();
  }
}

export function isSettingsOpen() {
  return !!sheetLayer && !closing;
}

export function openSettingsSheet(ctx, opts) {
  const o = opts || {};
  langOpen = false;
  langBusy = false;
  const openCat = o.cat === 'storage' ? 'backup' : o.cat;
  const hasCat = !!(openCat && CATS.some((c) => c.id === openCat));
  const hasFocus = typeof o.focusKey === 'string' && o.focusKey.length > 0;
  if (sheetLayer) {
    if (!closing) {
      sheetCtx = ctx;
      navSearchIndex = null;
      if (navQuery) {
        navQuery = '';
        const sinp = sheetLayer.querySelector('[data-set-search]');
        if (sinp) sinp.value = '';
        updateSearchClear();
      }
      if (hasCat) activeCat = openCat;
      renderSheet({ keepScroll: !hasFocus, focusKey: hasFocus ? o.focusKey : null, scrollToFocus: hasFocus });
      return;
    }
    recordingShortcut = null;
    if (previewRO) { try { previewRO.disconnect(); } catch (e) { /* ignore */ } previewRO = null; }
    clearTimeout(closeTimer);
    closeTimer = null;
    if (keyHandler) { document.removeEventListener('keydown', keyHandler, true); keyHandler = null; }
    sheetLayer.remove();
    sheetLayer = null;
    closing = false;
    dirty = false;
    deepLinkOpen = false;
    unlockPageScroll();
    document.body.classList.remove('st-set-open');
  }
  sheetCtx = ctx;
  navQuery = '';
  navSearchIndex = null;
  if (hasCat) activeCat = openCat;
  deepLinkOpen = !!(opts && opts.deepLink);
  dirty = false;
  closing = false;
  recordingShortcut = null;
  langOpen = false;
  langBusy = false;
  returnFocus = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
  lockPageScroll();
  const layer = document.createElement('div');
  layer.className = 'st-set-layer';
  layer.innerHTML =
    '<div class="st-set-backdrop" data-set-close></div>' +
    '<div class="st-set-sheet" role="dialog" aria-modal="true" aria-labelledby="stSetTitle" tabindex="-1">' +
      '<header class="st-set-head">' +
        '<div class="st-set-title"><h2 id="stSetTitle">学习设置</h2></div>' +
        '<button class="icon-btn st-set-close" type="button" data-set-close aria-label="关闭设置" title="关闭设置" data-focus-key="close">' + icon('close') + '</button>' +
      '</header>' +
      '<div class="st-set-body">' +
        '<nav class="st-set-nav" aria-label="设置分类">' +
          '<div class="st-set-profile-slot" data-set-profile-slot></div>' +
          '<div class="st-set-nav-search">' +
            '<span class="st-set-nav-search-ic" aria-hidden="true">' + icon('search', 'sm') + '</span>' +
            '<input type="search" class="st-set-search-input" data-set-search data-focus-key="nav:search" autocomplete="off" spellcheck="false" placeholder="搜索设置项…" aria-label="搜索设置项">' +
            '<button type="button" class="st-set-search-clear" data-set-search-clear data-focus-key="nav:search-clear" aria-label="清除搜索" title="清除搜索" hidden>' + icon('close', 'sm') + '</button>' +
          '</div>' +
          '<div class="st-set-nav-scroll" role="tablist" aria-label="设置分类" data-set-nav></div>' +
          '<div class="st-set-nav-foot">' +
            '<div class="st-set-foot-meta">' +
              '<span class="st-set-foot-ver">' + L('版本', 'Version') + ' <b class="mono">' + escapeHtml((ctx && ctx.version) || window.__STUDIO_BUILD || '—') + '</b></span>' +
              '<div class="st-set-foot-terms">' +
                '<button type="button" data-set-terms="privacy">' + L('《隐私政策》', 'Privacy Policy') + '</button>' +
                '<span aria-hidden="true">·</span>' +
                '<button type="button" data-set-terms="security">' + L('《数据处理与安全协议》', 'Data & Security Agreement') + '</button>' +
              '</div>' +
            '</div>' +
            '<button class="st-set-done" type="button" data-set-close data-focus-key="done">' + icon('checkCircle') + '<span>完成</span></button>' +
          '</div>' +
        '</nav>' +
        '<section class="st-set-main"><div class="st-set-content" data-set-content></div></section>' +
      '</div>' +
    '</div>';
  document.body.appendChild(layer);
  document.body.classList.add('st-set-open');
  sheetLayer = layer;
  layer.addEventListener('click', onLayerClick);
  layer.addEventListener('input', onLayerInput);
  layer.addEventListener('focusout', onLayerFocusOut);
  layer.addEventListener('change', onLayerChange);
  keyHandler = onKeyDown;
  document.addEventListener('keydown', keyHandler, true);
  renderSheet({ resetScroll: !hasFocus, focusKey: hasFocus ? o.focusKey : null, scrollToFocus: hasFocus });
  const sheet = layer.querySelector('.st-set-sheet');
  if (sheet) {
    // 让窗口从打开它的设置按钮附近轻放大出来（华为式从触发点展开），找不到触发点就退回居中
    let ox = sheet.offsetWidth / 2, oy = sheet.offsetHeight / 2;
    let trig = o.trigger && typeof o.trigger.getBoundingClientRect === 'function' ? o.trigger : null;
    if (!trig || !trig.getBoundingClientRect().width) trig = document.querySelector('.st-settings-btn');
    if (trig && typeof trig.getBoundingClientRect === 'function') {
      const r = trig.getBoundingClientRect(), sr = sheet.getBoundingClientRect();
      if (r.width && r.height && sr.width && sr.height) {
        ox = Math.max(0, Math.min(sr.width, r.left + r.width / 2 - sr.left));
        oy = Math.max(0, Math.min(sr.height, r.top + r.height / 2 - sr.top));
      }
    }
    sheet.style.setProperty('--set-ox', ox.toFixed(1) + 'px');
    sheet.style.setProperty('--set-oy', oy.toFixed(1) + 'px');
  }
  if (sheet && !hasFocus) { try { sheet.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  // 先让浏览器画出初始帧，再加 is-open 触发轻放大淡入
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if (sheetLayer === layer && !closing) layer.classList.add('is-open');
    });
  });
}

function finishClose(ctx, opts) {
  if (!sheetLayer) return;
  if (previewRO) { try { previewRO.disconnect(); } catch (e) { /* ignore */ } previewRO = null; }
  if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
  flushAccountPane();
  detachAccountPane();
  if (keyHandler) { document.removeEventListener('keydown', keyHandler, true); keyHandler = null; }
  const layer = sheetLayer;
  const c = ctx || sheetCtx;
  const info = { deepLink: deepLinkOpen, dirty, navigate: !!((opts && opts.after) || (opts && opts.navigate)) };
  const prev = returnFocus;
  sheetLayer = null;
  closing = false;
  dirty = false;
  deepLinkOpen = false;
  recordingShortcut = null;
  langOpen = false;
  langBusy = false;
  navQuery = '';
  navSearchIndex = null;
  returnFocus = null;
  layer.remove();
  document.body.classList.remove('st-set-open');
  unlockPageScroll();
  sheetCtx = null;
  if (!(opts && opts.silent) && c && typeof c.onSettingsClosed === 'function') {
    try { c.onSettingsClosed(info); } catch (e) { /* ignore */ }
  }
  if (prev && document.contains(prev) && typeof prev.focus === 'function') {
    try { prev.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }
  if (opts && typeof opts.after === 'function') {
    try { opts.after(); } catch (e) { /* ignore */ }
  }
}

export function closeSettingsSheet(ctx, opts) {
  if (!sheetLayer || closing) return;
  closing = true;
  sheetLayer.classList.remove('is-open');
  sheetLayer.classList.add('is-closing');
  sheetLayer.setAttribute('aria-hidden', 'true');
  sheetLayer.style.pointerEvents = 'none';
  const wait = reducedMotion() ? 20 : 160;
  closeTimer = setTimeout(() => finishClose(ctx || sheetCtx, opts), wait);
}

export function closeSettingsSheetImmediate(ctx, opts) {
  if (!sheetLayer) return;
  finishClose(ctx || sheetCtx, opts);
}

// 云端同步/备份完成或失败后：备份面板原地更新状态卡；安全面板按需切换登录/失效/未登录结构，其余只原地更新「上次同步/同步提示」
document.addEventListener('cuoti:cloud-state', () => {
  refreshBackupStatusDom();
  if (activeCat !== 'security' || !sheetLayer || closing) return;
  const pane = sheetLayer.querySelector('.st-set-pane-security');
  const upgradeShown = Boolean(pane && pane.querySelector('[data-sec-upgrade]'));
  const cloudShown = Boolean(pane && pane.querySelector('[data-sec-signout]'));
  const expiredShown = Boolean(pane && pane.querySelector('[data-sec-relogin]'));
  const sessionOk = Boolean(getSession());
  const needRerender = upgradeShown ? sessionOk : (cloudShown ? (expiredShown !== !sessionOk) : false);
  if (needRerender) {
    renderSheet({ keepScroll: true, focusKey: 'tab:security' });
    return;
  }
  refreshSecurityMetaDom();
});

// 认证服务返回真实绑定信息后，若账户安全面板正打开则只重读绑定/安全加强并原地刷新，不再回头触发绑定拉取
document.addEventListener('cuoti:auth-bindings', () => {
  if (activeCat === 'security') hydrateSecurityPane({ skipSync: true });
});

// 途中升级/重新登录小窗口唤起时，先同步关掉设置窗口，避免设置界面挡住注册/登录窗口
document.addEventListener('cuoti:close-settings', () => {
  if (sheetLayer) closeSettingsSheetImmediate(sheetCtx, { silent: true });
});