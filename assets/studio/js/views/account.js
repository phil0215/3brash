// 三把刷 · 侧栏底部账户栏 + 头像弹出菜单（本机账号切换 / 设置 / 外观 / 帮助） + 资料编辑面板
import { escapeHtml, loadProfile, saveProfile, sanitizeProfile, summarizeCards, computeStreak } from '../store.js';
import { icon } from '../icons.js';
import { toast, openModal, confirmDialog } from '../ui.js';
import { getLang, translateText, translateTree } from '../i18n.js';

const ACCOUNTS_KEY = 'cuoti:studio:accounts:v1';
const ACCOUNT_ACTIVE_KEY = 'cuoti:studio:account-active:v1';
const MAX_ACCOUNTS = 5;

let layer = null;
let ctxRef = null;
let returnFocus = null;
let closing = false;
let closeTimer = null;
let keyHandler = null;
let scrollLock = null;
let nameTimer = null;
let picking = false;

let menuLayer = null;
let menuPop = null;
let menuCtx = null;
let menuTrigger = null;
let menuView = 'main';

function reducedMotion() {
  return !!(document.body && document.body.classList.contains('reduce-motion'));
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

export function profileDisplayName(profile) {
  if (profile && profile.name) return profile.name;
  return translateText('学习者');
}

function initialFor(profile) {
  const name = profileDisplayName(profile).trim();
  const ch = Array.from(name)[0] || '学';
  return ch.toUpperCase();
}

function avatarInner(profile) {
  if (profile && profile.avatar) return '<img src="' + profile.avatar + '" alt="">';
  return '<span data-no-i18n>' + escapeHtml(initialFor(profile)) + '</span>';
}

function L(zh, en) { return getLang() === 'en' ? en : zh; }

function accountStore() {
  let raw = [];
  try { raw = JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || '[]'); } catch (e) { raw = []; }
  let activeId = '';
  try { activeId = localStorage.getItem(ACCOUNT_ACTIVE_KEY) || ''; } catch (e) { activeId = ''; }
  const seen = new Set();
  const clean = [];
  (Array.isArray(raw) ? raw : []).forEach((it, idx) => {
    if (!it || typeof it !== 'object') return;
    let id = typeof it.id === 'string' && /^[a-z0-9_-]{1,32}$/i.test(it.id) ? it.id : ('acct-' + (idx + 1));
    while (seen.has(id)) id = id + 'x';
    seen.add(id);
    const prof = sanitizeProfile({ name: it.name, avatar: it.avatar });
    clean.push({ id: id, name: prof.name, avatar: prof.avatar });
  });
  if (clean.length > MAX_ACCOUNTS) {
    const cur = clean.find((a) => a.id === activeId);
    const trimmed = clean.slice(0, MAX_ACCOUNTS);
    if (cur && !trimmed.some((a) => a.id === cur.id)) trimmed[MAX_ACCOUNTS - 1] = cur;
    clean.length = 0;
    clean.push.apply(clean, trimmed);
  }
  if (!clean.length) {
    const prof = loadProfile();
    clean.push({ id: 'acct-main', name: prof.name, avatar: prof.avatar });
    activeId = 'acct-main';
  }
  if (!clean.some((a) => a.id === activeId)) activeId = clean[0].id;
  return { list: clean, activeId: activeId };
}

function saveAccountStore(st) {
  if (!st || !Array.isArray(st.list) || !st.list.length) return false;
  try {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(st.list));
    localStorage.setItem(ACCOUNT_ACTIVE_KEY, st.activeId);
    return true;
  } catch (e) { return false; }
}

function activeAccountOf(st) {
  if (!st || !st.list || !st.list.length) return null;
  return st.list.find((a) => a.id === st.activeId) || st.list[0];
}

function syncActiveFromProfile() {
  const st = accountStore();
  const cur = activeAccountOf(st);
  const prof = loadProfile();
  if (cur) { cur.name = prof.name; cur.avatar = prof.avatar; }
  saveAccountStore(st);
  return st;
}

function persistActiveProfile(profile) {
  const st = accountStore();
  const cur = activeAccountOf(st);
  if (!cur) return;
  const clean = sanitizeProfile(profile || {});
  cur.name = clean.name; cur.avatar = clean.avatar;
  saveAccountStore(st);
}

export function accountFootHtml() {
  const profile = loadProfile();
  const name = profileDisplayName(profile);
  return '<div class="st-side-foot">' +
    '<div class="st-account-bar">' +
      '<button class="st-account-btn" type="button" data-account-open aria-haspopup="menu" aria-expanded="false" aria-controls="stAcctMenu" aria-label="账户菜单" title="账户菜单">' +
        '<span class="st-avatar" data-account-avatar>' + avatarInner(profile) + '</span>' +
        '<span class="st-account-name"' + (profile.name ? ' data-no-i18n' : '') + ' data-account-name>' + escapeHtml(name) + '</span>' +
        icon('chevronRight', 'sm st-account-chev') +
      '</button>' +
      '<button class="st-settings-btn" type="button" data-route="settings" aria-label="学习设置" title="学习设置">' + icon('settings') + '</button>' +
    '</div>' +
  '</div>';
}

function paintFooter(profile) {
  const name = profileDisplayName(profile);
  document.querySelectorAll('[data-account-open]').forEach((btn) => {
    const av = btn.querySelector('[data-account-avatar]');
    if (av) av.innerHTML = avatarInner(profile);
    const nm = btn.querySelector('[data-account-name]');
    if (nm) {
      nm.textContent = name;
      if (profile.name) nm.setAttribute('data-no-i18n', '');
      else nm.removeAttribute('data-no-i18n');
    }
  });
}

export function refreshAccountFooter() {
  paintFooter(loadProfile());
  if (menuLayer) fillMenu(menuView);
}

export function syncAccountSheet() {
  if (!layer || closing) return;
  const profile = loadProfile();
  paintSheetAvatar(profile);
  const input = layer.querySelector('[data-acct-name]');
  if (input && document.activeElement !== input) input.value = profile.name;
  // 跨标签页修改错题、作答进度或历史后，学习概览跟着最新数据即时刷新
  const stats = layer.querySelector('[data-acct-stats]');
  if (stats && ctxRef) {
    stats.innerHTML = statsHtml(ctxRef);
    if (getLang() === 'en') translateTree(stats);
  }
}

function paintSheetAvatar(profile) {
  if (!layer) return;
  const view = layer.querySelector('[data-acct-avatar-view]');
  if (view) view.innerHTML = avatarInner(profile);
  const reset = layer.querySelector('[data-acct-avatar-reset]');
  if (reset) reset.hidden = !profile.avatar;
}

function currentDraftName() {
  if (layer) {
    const input = layer.querySelector('[data-acct-name]');
    if (input) return sanitizeProfile({ name: input.value }).name;
  }
  return loadProfile().name;
}

function saveNameOnly(raw, normalizeInput) {
  if (nameTimer) { clearTimeout(nameTimer); nameTimer = null; }
  const clean = sanitizeProfile({ name: raw }).name;
  const cur = loadProfile();
  if (clean === cur.name) {
    paintFooter(cur);
    if (normalizeInput && layer) {
      const input = layer.querySelector('[data-acct-name]');
      if (input && input.value !== clean) input.value = clean;
    }
    return cur;
  }
  const saved = saveProfile({ name: clean, avatar: cur.avatar });
  if (!saved) {
    paintFooter(cur);
    toast('保存失败：本机存储空间不足');
    return null;
  }
  persistActiveProfile(saved);
  paintFooter(saved);
  if (normalizeInput && layer) {
    const input = layer.querySelector('[data-acct-name]');
    if (input && input.value !== clean) input.value = clean;
  }
  return saved;
}

function flushNameInput() {
  if (!layer) return;
  const input = layer.querySelector('[data-acct-name]');
  if (!input) return;
  saveNameOnly(input.value, true);
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image-load-failed'));
    img.src = src;
  });
}

async function handleAvatarFile(file) {
  if (!file) return;
  if (!file.type || file.type.indexOf('image/') !== 0) { toast('请选择图片文件'); return; }
  if (file.size > 8 * 1024 * 1024) { toast('图片不能超过 8MB'); return; }
  if (picking) return;
  picking = true;
  let url = '';
  try {
    url = URL.createObjectURL(file);
    const img = await loadImage(url);
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (!w || !h) throw new Error('image-empty');
    const canvas = document.createElement('canvas');
    canvas.width = 192;
    canvas.height = 192;
    const g = canvas.getContext('2d');
    if (!g) throw new Error('canvas-unavailable');
    const side = Math.min(w, h);
    const sx = Math.floor((w - side) / 2);
    const sy = Math.floor((h - side) / 2);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 192, 192);
    g.drawImage(img, sx, sy, side, side, 0, 0, 192, 192);
    let data = '';
    try { data = canvas.toDataURL('image/webp', 0.86); } catch (e) { data = ''; }
    if (!/^data:image\/webp;base64,/.test(data)) data = canvas.toDataURL('image/jpeg', 0.86);
    const clean = sanitizeProfile({ name: currentDraftName(), avatar: data });
    if (!clean.avatar) throw new Error('image-bad-data');
    const saved = saveProfile(clean);
    if (!saved) { toast('头像保存失败：本机存储空间不足'); return; }
    if (nameTimer) { clearTimeout(nameTimer); nameTimer = null; }
    if (layer) {
      const input = layer.querySelector('[data-acct-name]');
      if (input && input.value !== saved.name) input.value = saved.name;
    }
    persistActiveProfile(saved);
    paintFooter(saved);
    paintSheetAvatar(saved);
    toast('头像已更新');
  } catch (e) {
    toast('头像读取失败，请换一张图片');
  } finally {
    picking = false;
    if (url) { try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ } }
    const fileInput = layer && layer.querySelector('[data-acct-file]');
    if (fileInput) fileInput.value = '';
  }
}

function resetAvatar() {
  if (nameTimer) { clearTimeout(nameTimer); nameTimer = null; }
  const cur = loadProfile();
  const cleanName = currentDraftName();
  const saved = saveProfile({ name: cleanName, avatar: '' });
  if (!saved) { toast('保存失败：本机存储空间不足'); return; }
  if (layer) {
    const input = layer.querySelector('[data-acct-name]');
    if (input && input.value !== saved.name) input.value = saved.name;
  }
  persistActiveProfile(saved);
  paintFooter(saved);
  paintSheetAvatar(saved);
  toast('已恢复默认头像');
}

function statsHtml(ctx) {
  const cards = (ctx && ctx.data && ctx.data.cards) || [];
  const sum = summarizeCards(cards, (ctx && ctx.progress) || {}, Date.now());
  const streak = computeStreak((ctx && ctx.history) || [], Date.now());
  return '<div class="acct-stats">' +
    '<div class="acct-stat"><b>' + sum.total + '</b><span>错题</span></div>' +
    '<div class="acct-stat"><b>' + sum.mastered + '</b><span>已掌握</span></div>' +
    '<div class="acct-stat"><b>' + streak + ' 天</b><span>连续打卡</span></div>' +
  '</div>';
}

function menuAvatar(acc) {
  return '<span class="st-acct-avatar">' + avatarInner(acc || {}) + '</span>';
}

function menuAccountLabel(acc) {
  if (acc && acc.name) return '<span class="st-acct-item-label" data-no-i18n>' + escapeHtml(acc.name) + '</span>';
  return '<span class="st-acct-item-label">' + escapeHtml(translateText('学习者')) + '</span>';
}

function menuMainHtml(st, ctx) {
  const cur = activeAccountOf(st);
  const version = (ctx && ctx.version) || '';
  const accounts = st.list.map((a) => {
    const current = !!cur && a.id === cur.id;
    return '<button type="button" class="st-acct-item st-acct-acc' + (current ? ' is-current' : '') + '" role="menuitemradio" aria-checked="' + (current ? 'true' : 'false') + '" data-acct-switch="' + escapeHtml(a.id) + '">' +
      menuAvatar(a) + menuAccountLabel(a) +
      (current ? icon('check', 'st-acct-check') : '') +
    '</button>';
  }).join('');
  return '<div class="st-acct-view" data-acct-view="main">' +
    '<button type="button" class="st-acct-item" role="menuitem" data-acct-act="settings">' + icon('settings') + '<span class="st-acct-item-label">设置</span></button>' +
    '<button type="button" class="st-acct-item" role="menuitem" data-acct-act="appearance">' + icon('palette') + '<span class="st-acct-item-label">外观设置</span>' + icon('chevronRight', 'st-acct-chev') + '</button>' +
    '<div class="st-acct-sep" role="separator"></div>' +
    '<button type="button" class="st-acct-item" role="menuitem" data-acct-act="help">' + icon('help') + '<span class="st-acct-item-label">帮助与更多</span>' + icon('chevronRight', 'st-acct-chev') + '</button>' +
    '<div class="st-acct-sep" role="separator"></div>' +
    '<button type="button" class="st-acct-item" role="menuitem" data-acct-act="free">' + icon('gift') + '<span class="st-acct-item-label">免费使用三把刷</span></button>' +
    '<button type="button" class="st-acct-item" role="menuitem" data-acct-act="about">' + icon('spark') + '<span class="st-acct-item-label">当前版本</span>' +
      '<span class="st-acct-accent">' + escapeHtml(version) + icon('external', 'st-acct-accent-ic') + '</span></button>' +
    '<div class="st-acct-sep" role="separator"></div>' +
    accounts +
    '<button type="button" class="st-acct-item" role="menuitem" data-acct-act="add">' + icon('plusCircle') + '<span class="st-acct-item-label">添加账号</span></button>' +
    '<button type="button" class="st-acct-item" role="menuitem" data-acct-act="edit">' + icon('edit') + '<span class="st-acct-item-label">编辑资料</span></button>' +
    '<div class="st-acct-sep" role="separator"></div>' +
    '<button type="button" class="st-acct-item" role="menuitem" data-acct-act="logout">' + icon('logout') + '<span class="st-acct-item-label">退出登录</span></button>' +
  '</div>';
}

function menuHelpHtml() {
  return '<div class="st-acct-view" data-acct-view="help">' +
    '<button type="button" class="st-acct-item st-acct-subhead" role="menuitem" data-acct-sub="main">' + icon('arrowLeft') + '<span class="st-acct-item-label">帮助与更多</span></button>' +
    '<div class="st-acct-sep" role="separator"></div>' +
    '<button type="button" class="st-acct-item" role="menuitem" data-acct-act="guide">' + icon('help') + '<span class="st-acct-item-label">使用帮助</span></button>' +
    '<button type="button" class="st-acct-item" role="menuitem" data-acct-act="shortcuts">' + icon('keyboard') + '<span class="st-acct-item-label">快捷键</span></button>' +
    '<button type="button" class="st-acct-item" role="menuitem" data-acct-act="about">' + icon('info') + '<span class="st-acct-item-label">关于三把刷</span></button>' +
  '</div>';
}

function guideModalBody() {
  if (getLang() === 'en') {
    return '<div class="acct-help">' +
      '<p>Sanbashua keeps math and reading mistakes separate. All study records stay on this device.</p>' +
      '<ul class="acct-help-list">' +
        '<li><b>Search</b>: press Ctrl / ⌘ + K to find features, mistakes, questions and words.</li>' +
        '<li><b>Notebooks</b>: math and reading notebooks are independent — open them from the matching sidebar group.</li>' +
        '<li><b>Shortcuts</b>: view and customize them in Settings → Keyboard shortcuts.</li>' +
        '<li><b>Backup</b>: Settings → Data &amp; backup exports progress, history and settings; export mistakes inside each notebook.</li>' +
        '<li><b>Local accounts</b>: accounts only store a nickname and avatar on this device; mistakes and progress are shared on this device.</li>' +
      '</ul></div>';
  }
  return '<div class="acct-help">' +
    '<p>三把刷把数学与阅读错题分开管理，所有学习记录都保存在这台设备上。</p>' +
    '<ul class="acct-help-list">' +
      '<li><b>全局搜索</b>：按 Ctrl / ⌘ + K 搜索功能、错题、题目和单词。</li>' +
      '<li><b>错题本</b>：数学和阅读各自独立，从侧栏对应分组进入。</li>' +
      '<li><b>快捷键</b>：在 设置 → 快捷键 中查看与修改。</li>' +
      '<li><b>数据备份</b>：设置 → 数据与备份 可导出练习进度、历史与设置；错题和图片请在各科错题本内用「导出」保存。</li>' +
      '<li><b>本机账号</b>：只保存昵称与头像，不联网；错题与学习进度保存在这台设备上，账号之间共用。</li>' +
    '</ul></div>';
}

function openGuideModal() {
  closeAccountMenuImmediate(false);
  const modal = openModal({ title: L('使用帮助', 'Help'), body: guideModalBody() });
  if (modal) translateTree(modal);
}

function openFreeModal() {
  closeAccountMenuImmediate(false);
  const body = getLang() === 'en'
    ? '<div class="acct-help"><p>All study features in Sanbashua are free to use — there is no subscription or paid unlock.</p>' +
      '<ul class="acct-help-list"><li>Math and reading notebooks, SAT Math, focused practice, mistake analytics and review plans are all available.</li>' +
      '<li>Everything is stored on this device; no online sign-up is required.</li></ul></div>'
    : '<div class="acct-help"><p>三把刷的全部学习功能免费使用，没有订阅，也没有付费解锁项目。</p>' +
      '<ul class="acct-help-list"><li>数学与阅读错题本、SAT 数学、专项训练、错题分析、复习计划都可以直接使用。</li>' +
      '<li>所有数据保存在这台设备上，不需要联网注册账号。</li></ul></div>';
  const modal = openModal({ title: L('免费使用三把刷', 'Free to use Sanbashua'), body: body });
  if (modal) translateTree(modal);
}

function openSettingsFromMenu(opts) {
  const ctx = menuCtx || ctxRef;
  closeAccountMenuImmediate(true);
  if (ctx && typeof ctx.openSettingsOverlay === 'function') ctx.openSettingsOverlay(opts || {});
  else window.location.hash = '#/settings';
}

function openEditFromMenu() {
  const ctx = menuCtx || ctxRef;
  closeAccountMenuImmediate(true);
  if (ctx) openAccountSheet(ctx);
}

function switchAccountFromMenu(id) {
  const st = syncActiveFromProfile();
  const cur = activeAccountOf(st);
  const acc = st.list.find((a) => a.id === id);
  if (!acc) return;
  if (cur && acc.id === cur.id) { openEditFromMenu(); return; }
  const prevId = st.activeId;
  const saved = saveProfile({ name: acc.name, avatar: acc.avatar });
  if (!saved) { toast('保存失败：本机存储空间不足'); return; }
  st.activeId = acc.id;
  if (!saveAccountStore(st)) {
    st.activeId = prevId;
    saveAccountStore(st);
    if (cur) saveProfile({ name: cur.name, avatar: cur.avatar });
    refreshAccountFooter();
    toast('保存失败：本机存储空间不足');
    return;
  }
  refreshAccountFooter();
  closeAccountMenuImmediate(true);
  toast('已切换账号');
}

function addAccountFromMenu() {
  const ctx = menuCtx || ctxRef;
  const st = syncActiveFromProfile();
  if (st.list.length >= MAX_ACCOUNTS) { toast('最多添加 5 个本机账号'); return; }
  const names = new Set(st.list.map((a) => a.name));
  let n = st.list.length + 1;
  let nm = '';
  do {
    nm = (getLang() === 'en' ? 'Learner ' : '学习者 ') + n;
    n += 1;
  } while (names.has(nm));
  const acc = { id: 'acct-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: nm, avatar: '' };
  const prevProf = loadProfile();
  const prevId = st.activeId;
  const saved = saveProfile({ name: acc.name, avatar: '' });
  if (!saved) { toast('保存失败：本机存储空间不足'); return; }
  const prevLen = st.list.length;
  st.list.push(acc); st.activeId = acc.id;
  if (!saveAccountStore(st)) {
    st.list.length = prevLen; st.activeId = prevId;
    saveProfile({ name: prevProf.name, avatar: prevProf.avatar });
    refreshAccountFooter();
    toast('保存失败：本机存储空间不足');
    return;
  }
  refreshAccountFooter();
  closeAccountMenuImmediate(true);
  if (ctx) openAccountSheet(ctx);
  toast('已添加账号，可设置昵称与头像');
}

async function logoutFromMenu() {
  closeAccountMenuImmediate(true);
  const ok = await confirmDialog({
    title: L('退出登录？', 'Log out?'),
    message: L(
      '三把刷是本地离线应用：退出登录只会移除当前本机账号的昵称与头像，并切换到其他账号或恢复默认“学习者”；错题、练习进度和历史记录都会保留。',
      'Sanbashua works offline: logging out only removes this local profile’s nickname and avatar, then switches to another profile or resets to the default “Learner”. Mistakes, progress and history stay on this device.'
    ),
    confirmText: L('退出登录', 'Log out'),
    cancelText: L('取消', 'Cancel')
  });
  if (!ok) return;
  const st = syncActiveFromProfile();
  const rest = st.list.filter((a) => a.id !== st.activeId);
  let next = rest[0];
  if (!next) next = { id: 'acct-' + Date.now().toString(36), name: '', avatar: '' };
  const prevProf = loadProfile();
  const saved = saveProfile({ name: next.name, avatar: next.avatar });
  if (!saved) { toast('保存失败：本机存储空间不足'); return; }
  const list = rest.length ? rest : [next];
  if (!saveAccountStore({ list: list, activeId: next.id })) {
    saveProfile({ name: prevProf.name, avatar: prevProf.avatar });
    refreshAccountFooter();
    toast('保存失败：本机存储空间不足');
    return;
  }
  refreshAccountFooter();
  toast('已退出登录');
}

function menuFocusable() {
  if (!menuPop) return [];
  return Array.from(menuPop.querySelectorAll('button:not([disabled])')).filter((el) => el.getClientRects().length > 0);
}

function positionMenu() {
  if (!menuPop) return;
  const triggerOk = menuTrigger && menuTrigger.isConnected;
  const r = triggerOk ? menuTrigger.getBoundingClientRect() : { left: 12, right: 12, top: window.innerHeight - 56, bottom: window.innerHeight - 12 };
  const vw = window.innerWidth || document.documentElement.clientWidth || 1024;
  const vh = window.innerHeight || document.documentElement.clientHeight || 768;
  const mobile = vw <= 620;
  const edge = 8;
  const gap = 10;
  const w = Math.min(304, Math.max(220, vw - edge * 2));
  menuPop.style.width = w + 'px';
  menuPop.style.maxHeight = 'none';
  const ph = menuPop.offsetHeight;
  let left;
  let top;
  let maxH;
  if (mobile) {
    left = r.right - w;
    if (left < edge) left = edge;
    if (left + w > vw - edge) left = vw - edge - w;
    top = r.bottom + gap;
    maxH = vh - top - edge;
    if (maxH < 260) { top = edge; maxH = vh - edge * 2; }
  } else {
    left = r.left;
    if (left + w > vw - edge) left = vw - edge - w;
    if (left < edge) left = edge;
    top = r.top - gap - ph;
    if (top < edge) top = edge;
    maxH = vh - top - edge;
    if (maxH < 260) { top = edge; maxH = vh - edge * 2; }
  }
  menuPop.style.left = Math.round(Math.max(edge, left)) + 'px';
  menuPop.style.top = Math.round(Math.max(edge, top)) + 'px';
  menuPop.style.maxHeight = Math.round(Math.max(160, maxH)) + 'px';
  menuPop.style.transformOrigin = mobile ? 'top right' : 'bottom left';
}

function fillMenu(view) {
  if (!menuPop) return;
  menuView = view === 'help' ? 'help' : 'main';
  if (menuView === 'help') menuPop.innerHTML = menuHelpHtml();
  else menuPop.innerHTML = menuMainHtml(accountStore(), menuCtx);
  translateTree(menuPop);
  positionMenu();
  menuPop.scrollTop = 0;
  focusFirstMenu();
}

function focusFirstMenu() {
  if (!menuPop) return;
  const first = menuPop.querySelector('button:not([disabled])');
  if (first) { try { first.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
}

function onMenuClick(e) {
  const t = e.target;
  if (!t || !t.closest || !menuPop) return;
  const sub = t.closest('[data-acct-sub]');
  if (sub) { fillMenu(sub.getAttribute('data-acct-sub')); return; }
  const sw = t.closest('[data-acct-switch]');
  if (sw) { switchAccountFromMenu(sw.getAttribute('data-acct-switch')); return; }
  const act = t.closest('[data-acct-act]');
  if (!act) return;
  const a = act.getAttribute('data-acct-act');
  if (a === 'settings') openSettingsFromMenu({});
  else if (a === 'appearance') openSettingsFromMenu({ cat: 'appearance' });
  else if (a === 'help') fillMenu('help');
  else if (a === 'guide') openGuideModal();
  else if (a === 'shortcuts') openSettingsFromMenu({ cat: 'shortcuts' });
  else if (a === 'about') openSettingsFromMenu({ cat: 'about' });
  else if (a === 'free') openFreeModal();
  else if (a === 'add') addAccountFromMenu();
  else if (a === 'edit') openEditFromMenu();
  else if (a === 'logout') logoutFromMenu();
}

function onDocPointerDown(e) {
  if (!menuLayer) return;
  const t = e.target;
  if (!t || !t.closest) return;
  if (t.closest('.st-acct-pop')) return;
  if (t.closest('[data-account-open]')) return;
  closeAccountMenuImmediate(false);
}

function onMenuKeyDown(e) {
  if (!menuLayer || !menuPop) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    closeAccountMenuImmediate(true);
    return;
  }
  const items = menuFocusable();
  if (!items.length) return;
  const idx = items.indexOf(document.activeElement);
  if (e.key === 'Tab') {
    if (e.shiftKey && idx <= 0) { e.preventDefault(); items[items.length - 1].focus(); }
    else if (!e.shiftKey && idx === items.length - 1) { e.preventDefault(); items[0].focus(); }
    else if (idx === -1) { e.preventDefault(); items[0].focus(); }
    return;
  }
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    items[(idx + 1 + items.length) % items.length].focus();
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    items[(idx - 1 + items.length) % items.length].focus();
  }
}

function onMenuResize() { closeAccountMenuImmediate(false); }
function onMenuHash() { closeAccountMenuImmediate(false); }

export function isAccountMenuOpen() {
  return !!menuLayer;
}

export function closeAccountMenuImmediate(restoreFocus) {
  if (!menuLayer) return;
  document.removeEventListener('pointerdown', onDocPointerDown, true);
  window.removeEventListener('keydown', onMenuKeyDown, true);
  window.removeEventListener('resize', onMenuResize);
  window.removeEventListener('hashchange', onMenuHash);
  const el = menuLayer;
  const trigger = menuTrigger;
  menuLayer = null;
  menuPop = null;
  menuCtx = null;
  menuTrigger = null;
  menuView = 'main';
  el.remove();
  document.body.classList.remove('st-acct-menu-open');
  if (trigger) {
    trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus && document.contains(trigger) && typeof trigger.focus === 'function') {
      try { trigger.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }
  }
}

export function openAccountMenu(ctx, trigger) {
  if (menuLayer) closeAccountMenuImmediate(false);
  if (!trigger) trigger = document.querySelector('[data-account-open]');
  const wrap = document.createElement('div');
  wrap.className = 'st-acct-pop-layer';
  wrap.innerHTML = '<div class="st-acct-pop" id="stAcctMenu" role="menu" aria-label="账户菜单" tabindex="-1"></div>';
  document.body.appendChild(wrap);
  menuLayer = wrap;
  menuPop = wrap.querySelector('.st-acct-pop');
  menuCtx = ctx || ctxRef;
  menuTrigger = trigger || null;
  menuView = 'main';
  menuPop.style.visibility = 'hidden';
  if (menuTrigger) menuTrigger.setAttribute('aria-expanded', 'true');
  syncActiveFromProfile();
  fillMenu('main');
  menuPop.style.visibility = '';
  focusFirstMenu();
  wrap.addEventListener('click', onMenuClick);
  document.addEventListener('pointerdown', onDocPointerDown, true);
  window.addEventListener('keydown', onMenuKeyDown, true);
  window.addEventListener('resize', onMenuResize);
  window.addEventListener('hashchange', onMenuHash);
  document.body.classList.add('st-acct-menu-open');
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if (menuLayer === wrap) wrap.classList.add('is-open');
    });
  });
}

function accountSheetHtml(ctx) {
  const profile = loadProfile();
  return '<div class="st-set-layer st-account-layer">' +
    '<div class="st-set-backdrop" data-acct-close></div>' +
    '<div class="st-set-sheet st-account-sheet" role="dialog" aria-modal="true" aria-labelledby="stAcctTitle" tabindex="-1">' +
      '<header class="st-set-head">' +
        '<div class="st-set-title">' + icon('user') + '<h2 id="stAcctTitle">编辑资料</h2></div>' +
        '<button class="icon-btn st-set-close" type="button" data-acct-close aria-label="关闭编辑资料" title="关闭编辑资料">' + icon('close') + '</button>' +
      '</header>' +
      '<div class="st-set-content st-account-content">' +
        '<div class="acct-hero">' +
          '<button class="acct-avatar" type="button" data-acct-pick aria-label="更换头像" title="更换头像">' +
            '<span class="acct-avatar-view" data-acct-avatar-view>' + avatarInner(profile) + '</span>' +
            '<span class="acct-avatar-edit">' + icon('edit', 'sm') + '</span>' +
          '</button>' +
          '<div class="acct-info">' +
            '<label class="acct-label" for="acctName">昵称</label>' +
            '<input class="input acct-name" id="acctName" type="text" maxlength="20" autocomplete="off" placeholder="输入昵称" aria-label="昵称" value="' + escapeHtml(profile.name) + '" data-acct-name>' +
          '</div>' +
        '</div>' +
        '<div class="acct-avatar-actions">' +
          '<button class="btn sm" type="button" data-acct-pick>' + icon('upload', 'sm') + '<span>更换头像</span></button>' +
          '<button class="btn sm ghost" type="button" data-acct-avatar-reset' + (profile.avatar ? '' : ' hidden') + '>' + icon('trash', 'sm') + '<span>恢复默认头像</span></button>' +
        '</div>' +
        '<div data-acct-stats>' + statsHtml(ctx) + '</div>' +
        '<input class="acct-file" type="file" accept="image/*" hidden data-acct-file>' +
      '</div>' +
    '</div>' +
  '</div>';
}

function onLayerClick(e) {
  const t = e.target;
  if (!t || !t.closest || !layer) return;
  if (t.closest('[data-acct-close]')) { closeAccountSheet(); return; }
  if (t.closest('[data-acct-pick]')) {
    const fileInput = layer.querySelector('[data-acct-file]');
    if (fileInput) { try { fileInput.click(); } catch (err) { /* ignore */ } }
    return;
  }
  if (t.closest('[data-acct-avatar-reset]')) {
    resetAvatar();
  }
}

function onLayerInput(e) {
  const t = e.target;
  if (!t || !t.matches || !t.matches('[data-acct-name]')) return;
  const preview = sanitizeProfile({ name: t.value });
  const cur = loadProfile();
  paintFooter({ name: preview.name, avatar: cur.avatar });
  if (nameTimer) clearTimeout(nameTimer);
  nameTimer = setTimeout(() => {
    nameTimer = null;
    saveNameOnly(t.value, false);
  }, 180);
}

function onLayerFocusOut(e) {
  const t = e.target;
  if (!t || !t.matches || !t.matches('[data-acct-name]')) return;
  if (e.relatedTarget && layer && layer.contains(e.relatedTarget)) return;
  flushNameInput();
}

function onLayerChange(e) {
  const t = e.target;
  if (!t || !t.matches || !t.matches('[data-acct-file]')) return;
  const file = t.files && t.files[0];
  if (file) handleAvatarFile(file);
}

function onKeyDown(e) {
  if (!layer || closing) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    closeAccountSheet();
    return;
  }
  if (e.key === 'Enter') {
    const t = e.target;
    if (t && t.matches && t.matches('[data-acct-name]')) {
      e.preventDefault();
      flushNameInput();
      try { t.blur(); } catch (err) { /* ignore */ }
    }
    return;
  }
  if (e.key !== 'Tab') return;
  const modal = layer.querySelector('.st-account-sheet');
  const list = Array.from(layer.querySelectorAll('button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])'))
    .filter((el) => !el.disabled && el.getAttribute('aria-hidden') !== 'true' && el.getClientRects().length > 0);
  if (!list.length) { e.preventDefault(); return; }
  const first = list[0];
  const last = list[list.length - 1];
  const active = document.activeElement;
  if (!layer.contains(active) || active === modal) {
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

function finishClose() {
  if (!layer) return;
  if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
  if (nameTimer) { clearTimeout(nameTimer); nameTimer = null; }
  if (keyHandler) { document.removeEventListener('keydown', keyHandler, true); keyHandler = null; }
  const prev = returnFocus;
  const el = layer;
  layer = null;
  closing = false;
  picking = false;
  returnFocus = null;
  ctxRef = null;
  el.remove();
  document.body.classList.remove('st-account-open');
  unlockPageScroll();
  if (prev && document.contains(prev) && typeof prev.focus === 'function') {
    try { prev.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }
}

export function isAccountOpen() {
  return !!layer && !closing;
}

export function closeAccountSheet(opts) {
  if (!layer || closing) return;
  flushNameInput();
  closing = true;
  layer.classList.remove('is-open');
  layer.classList.add('is-closing');
  layer.setAttribute('aria-hidden', 'true');
  layer.style.pointerEvents = 'none';
  const wait = reducedMotion() ? 20 : 380;
  closeTimer = setTimeout(finishClose, wait);
}

export function closeAccountSheetImmediate() {
  if (!layer) return;
  flushNameInput();
  finishClose();
}

export function openAccountSheet(ctx) {
  if (menuLayer) closeAccountMenuImmediate(false);
  if (layer) {
    if (!closing) { ctxRef = ctx; syncAccountSheet(); return; }
    if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
    if (keyHandler) { document.removeEventListener('keydown', keyHandler, true); keyHandler = null; }
    layer.remove();
    layer = null;
    closing = false;
    picking = false;
    document.body.classList.remove('st-account-open');
    unlockPageScroll();
  }
  ctxRef = ctx;
  closing = false;
  picking = false;
  returnFocus = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
  lockPageScroll();
  const el = document.createElement('div');
  el.innerHTML = accountSheetHtml(ctx);
  const host = el.firstElementChild;
  document.body.appendChild(host);
  document.body.classList.add('st-account-open');
  layer = host;
  layer.addEventListener('click', onLayerClick);
  layer.addEventListener('input', onLayerInput);
  layer.addEventListener('focusout', onLayerFocusOut);
  layer.addEventListener('change', onLayerChange);
  keyHandler = onKeyDown;
  document.addEventListener('keydown', keyHandler, true);
  translateTree(layer);
  const sheet = layer.querySelector('.st-account-sheet');
  if (sheet) { try { sheet.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if (layer === host && !closing) host.classList.add('is-open');
    });
  });
}