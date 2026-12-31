// 三把刷 · 侧栏底部账户栏 + 头像快捷设置菜单 + 设置窗「账户与资料」面板
import { escapeHtml, loadProfile, saveProfile, sanitizeProfile, summarizeCards, computeStreak, loadStudyHistory, STREAK_RULE_TEXT } from '../store.js';
import { icon } from '../icons.js';
import { toast, openModal, confirmDialog } from '../ui.js';
import { getLang, setLang, translateText, translateTree, getLanguages, getLangMeta } from '../i18n.js';
import { signOut } from '../cloud.js';
import { openGate } from '../gate.js';

const ACCOUNTS_KEY = 'cuoti:studio:accounts:v1';
const ACCOUNT_ACTIVE_KEY = 'cuoti:studio:account-active:v1';
const PROFILE_ID_KEY = 'cuoti:studio:profile-id:v1';
const MAX_ACCOUNTS = 5;

let nameTimer = null;
let picking = false;

let paneHost = null;
let paneCtx = null;

let menuLayer = null;
let menuPop = null;
let menuCtx = null;
let menuTrigger = null;
let menuView = 'main';
let menuAnchor = null;
let subFlyout = null;
let subKey = null;
let subRow = null;
let subHideTimer = null;

const MENU_OPTIONS = {
  theme: { title: '主题', icon: 'palette', options: [['system', '跟随系统', 'monitor'], ['light', '浅色模式', 'sun'], ['dark', '深色模式', 'moon']] },
  lang: { title: '语言', icon: 'globe', options: [] },
  fontScale: { title: '题目字号', icon: 'type', options: [['0.9', '小'], ['1', '标准'], ['1.15', '大'], ['1.3', '特大']] }
};

function L(zh, en) { return getLang() === 'en' ? en : zh; }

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

// ---------- 个人 ID（一串号码，本机唯一标识，加法式补齐，不覆盖旧数据） ----------
function normalizeProfileId(raw) {
  const s = String(raw == null ? '' : raw).replace(/[^0-9A-Za-z]/g, '').toUpperCase().slice(0, 16);
  return s.length >= 6 ? s : '';
}
function generateProfileId() {
  let s = '';
  try {
    const a = new Uint32Array(5);
    if (globalThis.crypto && crypto.getRandomValues) crypto.getRandomValues(a);
    else for (let i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 0xffffffff);
    for (let i = 0; i < a.length; i++) s += String(a[i] % 100000).padStart(5, '0');
  } catch (e) { s = String(Date.now()); }
  return ('XL' + s).slice(0, 16);
}
function readProfileId() {
  let id = '';
  try { id = normalizeProfileId(localStorage.getItem(PROFILE_ID_KEY)); } catch (e) { id = ''; }
  if (!id) {
    id = generateProfileId();
    try { localStorage.setItem(PROFILE_ID_KEY, id); } catch (e) { /* 存储受限仍可展示 */ }
  }
  return id;
}
function saveProfileId(raw) {
  const id = normalizeProfileId(raw);
  if (!id) return null;
  try { localStorage.setItem(PROFILE_ID_KEY, id); return id; } catch (e) { return null; }
}
function formatProfileId(id) {
  const s = String(id || '');
  return s.replace(/(.{4})/g, '$1 ').trim();
}
function fallbackCopy(text, done) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    done();
  } catch (e) { toast(text); }
}
function editProfileId(rerender) {
  const cur = readProfileId();
  openModal({
    title: L('修改个人 ID', 'Edit Personal ID'),
    body: '<div style="display:flex;flex-direction:column;gap:10px">' +
      '<p style="font-size:12.5px;color:var(--muted);margin:0">' + L('6–16 位字母或数字，仅用于本机标识，可随时修改。', '6–16 letters or digits, for local identification only; changeable anytime.') + '</p>' +
      '<input id="acctIdInput" class="input mono" type="text" maxlength="16" autocomplete="off" spellcheck="false" value="' + escapeHtml(cur) + '" aria-label="' + L('个人 ID', 'Personal ID') + '">' +
      '</div>',
    foot: '<button class="btn ghost" type="button" data-modal-close>' + L('取消', 'Cancel') + '</button>' +
      '<button class="btn primary" type="button" data-acct-id-save>' + L('保存', 'Save') + '</button>',
    onClose: null
  });
  const layer = document.querySelector('.st-modal-layer');
  const input = layer && layer.querySelector('#acctIdInput');
  const save = layer && layer.querySelector('[data-acct-id-save]');
  const commit = () => {
    if (!input) return;
    const saved = saveProfileId(input.value);
    if (!saved) { toast(L('ID 需为 6–16 位字母或数字', 'ID must be 6–16 letters or digits')); return; }
    const val = layer.querySelector('[data-acct-id-val]');
    if (val) val.textContent = formatProfileId(saved);
    const close = layer.querySelector('[data-modal-close]');
    if (close) close.click();
    toast(L('个人 ID 已更新', 'Personal ID updated'));
    if (typeof rerender === 'function') rerender('acct:id-edit', { keepScroll: true });
  };
  if (save) save.addEventListener('click', commit);
  if (input) input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } });
  if (input) { try { input.focus(); input.select(); } catch (e) { /* ignore */ } }
}

// ---------- 侧栏底部账户栏 ----------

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

// ---------- 设置窗 · 账户与资料面板 ----------

function statsHtml(ctx) {
  const cards = (ctx && ctx.data && ctx.data.cards) || [];
  const sum = summarizeCards(cards, (ctx && ctx.progress) || {}, Date.now());
  let studyHistory = (ctx && ctx.history) || [];
  try { studyHistory = loadStudyHistory(); } catch (e) { /* 读取失败沿用主历史 */ }
  const streak = computeStreak(studyHistory, Date.now());
  return '<div class="acct-stats">' +
    '<div class="acct-stat"><b>' + sum.total + '</b><span>错题</span></div>' +
    '<div class="acct-stat"><b>' + sum.mastered + '</b><span>已掌握</span></div>' +
    '<div class="acct-stat" title="' + STREAK_RULE_TEXT + '"><b>' + streak + ' 天</b><span>连续打卡</span></div>' +
  '</div>';
}

// 个人资料页：名字、头像、个人 ID（同豆包「我的」；由设置顶部账户块与账户管理里的入口打开）
function profilePaneHtml(ctx) {
  const profile = loadProfile();
  const id = readProfileId();
  return '<div class="st-set-pane st-set-pane-profile" role="tabpanel" id="st-set-panel-profile" aria-labelledby="st-set-tab-profile">' +
    '<div class="acct-pane-head">' +
      '<button class="icon-btn acct-pane-back" type="button" data-set-cat="account" aria-label="' + L('返回账户管理', 'Back to Account management') + '" title="' + L('返回账户管理', 'Back to Account management') + '" data-focus-key="profile:back">' + icon('arrowLeft') + '</button>' +
      '<h3 class="st-set-pane-title">' + L('个人资料', 'Personal profile') + '</h3>' +
    '</div>' +
    '<div class="acct-profile">' +
      '<div class="acct-hero">' +
        '<button class="acct-avatar" type="button" data-acct-pick aria-label="更换头像" title="更换头像" data-focus-key="acct:avatar">' +
          '<span class="acct-avatar-view" data-acct-avatar-view>' + avatarInner(profile) + '</span>' +
          '<span class="acct-avatar-edit">' + icon('edit', 'sm') + '</span>' +
        '</button>' +
        '<div class="acct-info">' +
          '<label class="acct-label" for="acctName">' + L('名字', 'Name') + '</label>' +
          '<input class="input acct-name" id="acctName" type="text" maxlength="20" autocomplete="off" placeholder="' + L('输入名字', 'Enter your name') + '" aria-label="' + L('名字', 'Name') + '" value="' + escapeHtml(profile.name) + '" data-acct-name data-focus-key="acct:name">' +
        '</div>' +
      '</div>' +
      '<div class="acct-avatar-actions">' +
        '<button class="btn sm ghost" type="button" data-acct-avatar-reset data-focus-key="acct:reset"' + (profile.avatar ? '' : ' hidden') + '>' + icon('trash', 'sm') + '<span>' + L('恢复默认头像', 'Reset avatar') + '</span></button>' +
      '</div>' +
      '<div class="acct-id-row">' +
        '<div class="acct-id-copy">' +
          '<span class="acct-label">' + L('个人 ID', 'Personal ID') + '</span>' +
          '<span class="acct-id-val mono" data-acct-id-val data-no-i18n>' + escapeHtml(formatProfileId(id)) + '</span>' +
        '</div>' +
        '<div class="acct-id-actions">' +
          '<button class="btn sm ghost" type="button" data-acct-id-copy data-focus-key="acct:id-copy">' + icon('source', 'sm') + '<span>' + L('复制', 'Copy') + '</span></button>' +
          '<button class="btn sm ghost" type="button" data-acct-id-edit data-focus-key="acct:id-edit">' + icon('edit', 'sm') + '<span>' + L('修改', 'Edit') + '</span></button>' +
        '</div>' +
      '</div>' +
      '<div data-acct-stats>' + statsHtml(ctx) + '</div>' +
    '</div>' +
    '<input class="acct-file" type="file" accept="image/*" hidden data-acct-file>' +
  '</div>';
}

// 账户管理页：一个设备可有多个账户，添加账户/登录手机号、切换本机账号，并进入个人资料与其他设置
function accountPaneHtml(ctx) {
  const st = accountStore();
  const cur = activeAccountOf(st);
  const rows = st.list.map((a) => {
    const current = !!cur && a.id === cur.id;
    return '<button type="button" class="acct-row' + (current ? ' is-current' : '') + '" role="radio" aria-checked="' + (current ? 'true' : 'false') + '" data-acct-switch="' + escapeHtml(a.id) + '" data-focus-key="acct:switch:' + escapeHtml(a.id) + '">' +
      '<span class="st-acct-avatar">' + avatarInner(a) + '</span>' +
      '<span class="acct-row-name"' + (a.name ? ' data-no-i18n' : '') + '>' + escapeHtml(a.name || translateText('学习者')) + '</span>' +
      (current ? icon('check', 'acct-row-check') : '') +
    '</button>';
  }).join('');
  return '<div class="st-set-pane st-set-pane-account" role="tabpanel" id="st-set-panel-account" aria-labelledby="st-set-tab-account">' +
    '<h3 class="st-set-pane-title">' + L('账户管理', 'Account management') + '</h3>' +
    '<p class="acct-lead">' + L('一个设备可以添加多个账户，错题与进度按本机档案分别保存。', 'One device can hold multiple accounts; mistakes and progress are kept per local profile.') + '</p>' +
    '<section class="acct-local" aria-labelledby="acctLocalTitle">' +
      '<div class="acct-local-actions acct-local-top">' +
        '<button class="btn sm primary" type="button" data-acct-add-login data-focus-key="acct:add-login">' + icon('plusCircle', 'sm') + '<span>' + L('添加账户', 'Add account') + '</span></button>' +
      '</div>' +
      '<h4 class="acct-sec-title" id="acctLocalTitle">' + L('本机账户', 'Accounts on this device') + '</h4>' +
      '<div class="acct-list" role="radiogroup" aria-labelledby="acctLocalTitle">' + rows + '</div>' +
      '<div class="acct-local-actions">' +
        '<button class="btn sm" type="button" data-acct-add data-focus-key="acct:add">' + icon('user', 'sm') + '<span>' + L('添加本机账号', 'Add local profile') + '</span></button>' +
        '<button class="btn sm ghost" type="button" data-acct-logout data-focus-key="acct:logout">' + icon('logout', 'sm') + '<span>' + L('退出登录', 'Log out') + '</span></button>' +
      '</div>' +
    '</section>' +
    '<section class="acct-links" aria-label="' + L('个人资料与其他设置', 'Profile & other settings') + '">' +
      '<button class="acct-link-row" type="button" data-set-cat="profile" data-focus-key="acct:goto-profile">' +
        '<span class="set-ic" aria-hidden="true">' + icon('user') + '</span><span class="acct-link-label">' + L('个人资料', 'Personal profile') + '</span>' + icon('chevronRight', 'acct-link-chev') +
      '</button>' +
      '<button class="acct-link-row" type="button" data-set-cat="security" data-focus-key="acct:goto-security">' +
        '<span class="set-ic" aria-hidden="true">' + icon('shield') + '</span><span class="acct-link-label">' + L('账户安全', 'Account security') + '</span>' + icon('chevronRight', 'acct-link-chev') +
      '</button>' +
      '<button class="acct-link-row" type="button" data-set-cat="data" data-focus-key="acct:goto-data">' +
        '<span class="set-ic" aria-hidden="true">' + icon('download') + '</span><span class="acct-link-label">' + L('数据与云端', 'Data & cloud') + '</span>' + icon('chevronRight', 'acct-link-chev') +
      '</button>' +
    '</section>' +
  '</div>';
}

export { accountPaneHtml, profilePaneHtml };

export function attachAccountPane(host, ctx) {
  paneHost = host || null;
  paneCtx = ctx || null;
}

export function detachAccountPane() {
  if (nameTimer) { clearTimeout(nameTimer); nameTimer = null; }
  paneHost = null;
  paneCtx = null;
}

function paintAccountPane(profile) {
  if (!paneHost || !paneHost.isConnected) return;
  const view = paneHost.querySelector('[data-acct-avatar-view]');
  if (view) view.innerHTML = avatarInner(profile);
  const reset = paneHost.querySelector('[data-acct-avatar-reset]');
  if (reset) reset.hidden = !profile.avatar;
  const input = paneHost.querySelector('[data-acct-name]');
  if (input && document.activeElement !== input) input.value = profile.name;
  const st = accountStore();
  const cur = activeAccountOf(st);
  if (!cur) return;
  const row = Array.from(paneHost.querySelectorAll('[data-acct-switch]')).find((el) => el.getAttribute('data-acct-switch') === cur.id);
  if (!row) return;
  const av = row.querySelector('.st-acct-avatar');
  if (av) av.innerHTML = avatarInner(profile);
  const nm = row.querySelector('.acct-row-name');
  if (nm) {
    nm.textContent = profileDisplayName(profile);
    if (profile.name) nm.setAttribute('data-no-i18n', '');
    else nm.removeAttribute('data-no-i18n');
  }
}

export function syncAccountPane() {
  if (!paneHost || !paneHost.isConnected) return;
  paintAccountPane(loadProfile());
  const stats = paneHost.querySelector('[data-acct-stats]');
  if (stats && paneCtx) {
    stats.innerHTML = statsHtml(paneCtx);
    if (getLang() !== 'zh') translateTree(stats);
  }
}

function currentDraftName() {
  if (paneHost && paneHost.isConnected) {
    const input = paneHost.querySelector('[data-acct-name]');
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
    if (normalizeInput && paneHost && paneHost.isConnected) {
      const input = paneHost.querySelector('[data-acct-name]');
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
  paintAccountPane(saved);
  if (normalizeInput && paneHost && paneHost.isConnected) {
    const input = paneHost.querySelector('[data-acct-name]');
    if (input && input.value !== clean) input.value = clean;
  }
  return saved;
}

function flushNameInput() {
  if (!paneHost || !paneHost.isConnected) return;
  const input = paneHost.querySelector('[data-acct-name]');
  if (!input) return;
  saveNameOnly(input.value, true);
}

export function flushAccountPane() {
  if (nameTimer) { clearTimeout(nameTimer); nameTimer = null; }
  flushNameInput();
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
    if (paneHost && paneHost.isConnected) {
      const input = paneHost.querySelector('[data-acct-name]');
      if (input && input.value !== saved.name) input.value = saved.name;
    }
    persistActiveProfile(saved);
    paintFooter(saved);
    paintAccountPane(saved);
    toast('头像已更新');
  } catch (e) {
    toast('头像读取失败，请换一张图片');
  } finally {
    picking = false;
    if (url) { try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ } }
    const fileInput = paneHost && paneHost.isConnected ? paneHost.querySelector('[data-acct-file]') : null;
    if (fileInput) fileInput.value = '';
  }
}

function resetAvatar() {
  if (nameTimer) { clearTimeout(nameTimer); nameTimer = null; }
  const cur = loadProfile();
  const cleanName = currentDraftName();
  const saved = saveProfile({ name: cleanName, avatar: '' });
  if (!saved) { toast('保存失败：本机存储空间不足'); return; }
  if (paneHost && paneHost.isConnected) {
    const input = paneHost.querySelector('[data-acct-name]');
    if (input && input.value !== saved.name) input.value = saved.name;
  }
  persistActiveProfile(saved);
  paintFooter(saved);
  paintAccountPane(saved);
  toast('已恢复默认头像');
}

function switchAccount(id, after) {
  const st = syncActiveFromProfile();
  const cur = activeAccountOf(st);
  const acc = st.list.find((a) => a.id === id);
  if (!acc) return;
  if (cur && acc.id === cur.id) return;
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
  toast('已切换账号');
  if (typeof after === 'function') after();
}

function addAccount(after) {
  const st = syncActiveFromProfile();
  if (st.list.length >= MAX_ACCOUNTS) { toast('最多添加 5 个本机账号'); return; }
  const names = new Set(st.list.map((a) => a.name));
  let n = st.list.length + 1;
  let nm = '';
  do {
    nm = translateText('学习者') + ' ' + n;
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
  toast('已添加账号，可设置昵称与头像');
  if (typeof after === 'function') after();
}

async function doLogout() {
  const ok = await confirmDialog({
    title: L('退出登录？', 'Log out?'),
    message: L('退出后回到登录页，本机错题、昵称、头像与进度都会原样保留；随时可用「本地用户」继续，或重新登录云账户。', 'You will return to the sign-in page. Your local mistakes, profile and progress stay untouched — continue as a local user or sign in again anytime.'),
    confirmText: L('退出登录', 'Log out'),
    cancelText: L('取消', 'Cancel')
  });
  if (!ok) return;
  // 只清云会话，绝不动本机错题、昵称、头像、进度与历史；登录页底部保留本地用户入口，不把用户锁在门外
  try { await signOut(); } catch (e) { /* 云组件不可用或已登出也不阻断返回登录页 */ }
  try { document.dispatchEvent(new CustomEvent('cuoti:close-settings')); } catch (e) { /* ignore */ }
  window.__GATE_ACTIVE__ = true;
  toast(L('已退出登录，本机数据已保留', 'Logged out; local data kept'));
  openGate();
}

export function accountPaneClick(e, ctx, rerender) {
  const t = e.target;
  if (!t || !t.closest) return false;
  if (t.closest('[data-acct-pick]')) {
    const fileInput = paneHost && paneHost.querySelector('[data-acct-file]');
    if (fileInput) { try { fileInput.click(); } catch (err) { /* ignore */ } }
    return true;
  }
  if (t.closest('[data-acct-avatar-reset]')) { resetAvatar(); return true; }
  if (t.closest('[data-acct-id-copy]')) {
    const id = readProfileId();
    const done = () => toast(L('个人 ID 已复制', 'Personal ID copied'));
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(id).then(done).catch(() => fallbackCopy(id, done));
      else fallbackCopy(id, done);
    } catch (e) { toast(id); }
    return true;
  }
  if (t.closest('[data-acct-id-edit]')) { editProfileId(rerender); return true; }
  if (t.closest('[data-acct-add-login]')) {
    flushAccountPane();
    // 保留账户管理页在背后一起虚化，前景浮现登录卡片（豆包式叠加），不关闭设置窗口
    openGate({ modal: true, keepSettings: true });
    return true;
  }
  const sw = t.closest('[data-acct-switch]');
  if (sw) {
    const id = sw.getAttribute('data-acct-switch');
    flushAccountPane();
    const st = syncActiveFromProfile();
    const cur = activeAccountOf(st);
    if (cur && cur.id === id) return true;
    switchAccount(id, () => {
      if (typeof rerender === 'function') rerender('acct:switch:' + id, { skipAcctFlush: true });
    });
    return true;
  }
  if (t.closest('[data-acct-add]')) {
    flushAccountPane();
    addAccount(() => {
      if (typeof rerender === 'function') rerender('acct:name', { skipAcctFlush: true });
      const input = paneHost && paneHost.querySelector('[data-acct-name]');
      if (input) { try { input.focus(); input.select(); } catch (err) { /* ignore */ } }
    });
    return true;
  }
  if (t.closest('[data-acct-logout]')) {
    flushAccountPane();
    doLogout();
    return true;
  }
  return false;
}

export function accountPaneInput(e) {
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

export function accountPaneFocusOut(e) {
  const t = e.target;
  if (!t || !t.matches || !t.matches('[data-acct-name]')) return;
  if (e.relatedTarget && paneHost && paneHost.contains(e.relatedTarget)) return;
  flushNameInput();
}

export function accountPaneChange(e) {
  const t = e.target;
  if (!t || !t.matches || !t.matches('[data-acct-file]')) return false;
  const file = t.files && t.files[0];
  if (file) handleAvatarFile(file);
  return true;
}

// ---------- 头像弹出菜单内核（常用设置快捷入口） ----------

function currentMenuSettings() {
  const ctx = menuCtx || {};
  const s = ctx.settings || {};
  return {
    theme: s.theme || 'light',
    lang: getLang(),
    fontScale: Number(s.fontScale) || 1
  };
}

function currentMenuValue(key) {
  const cur = currentMenuSettings();
  if (key === 'theme') return cur.theme;
  if (key === 'lang') return cur.lang;
  if (key === 'fontScale') return cur.fontScale;
  return '';
}

function optionLabelFor(key, current) {
  const cfg = MENU_OPTIONS[key];
  if (!cfg) return '';
  const opt = cfg.options.find(([v]) => (key === 'fontScale'
    ? Math.abs(Number(v) - Number(current)) < 0.001
    : String(v) === String(current)));
  return opt ? opt[1] : '';
}

function menuValueRowHtml(view, ic, label, value) {
  return '<button type="button" class="st-acct-item st-acct-parent" role="menuitem" aria-haspopup="menu" aria-expanded="false" data-acct-view="' + view + '" data-acct-flyout="' + view + '">' +
    icon(ic) + '<span class="st-acct-item-label">' + label + '</span>' +
    '<span class="st-acct-val"' + (view === 'lang' ? ' data-no-i18n' : '') + '>' + value + '</span>' +
    icon('chevronRight', 'st-acct-chev') +
  '</button>';
}

function menuMainHtml() {
  const cur = currentMenuSettings();
  return '<div class="st-acct-view" data-acct-view="main">' +
    menuValueRowHtml('theme', 'palette', '主题', optionLabelFor('theme', cur.theme)) +
    menuValueRowHtml('lang', 'globe', '语言', getLangMeta(cur.lang).native) +
    menuValueRowHtml('fontScale', 'type', '题目字号', optionLabelFor('fontScale', cur.fontScale)) +
    '<div class="st-acct-sep" role="separator"></div>' +
    '<button type="button" class="st-acct-item" role="menuitem" data-acct-act="data">' + icon('download') + '<span class="st-acct-item-label">数据与云端</span>' + icon('chevronRight', 'st-acct-chev') + '</button>' +
    '<button type="button" class="st-acct-item" role="menuitem" data-acct-act="shortcuts">' + icon('keyboard') + '<span class="st-acct-item-label">快捷键</span>' + icon('chevronRight', 'st-acct-chev') + '</button>' +
    '<button type="button" class="st-acct-item" role="menuitem" data-acct-view="help">' + icon('help') + '<span class="st-acct-item-label">帮助与更多</span>' + icon('chevronRight', 'st-acct-chev') + '</button>' +
  '</div>';
}

function menuOptionsFor(view) {
  if (view === 'lang') return getLanguages().map((l) => [l.code, l.native]);
  return (MENU_OPTIONS[view] && MENU_OPTIONS[view].options) || [];
}

function menuOptionRowsHtml(view) {
  const cfg = MENU_OPTIONS[view];
  const cur = currentMenuValue(view);
  return menuOptionsFor(view).map(([v, label, ic]) => {
    const on = view === 'fontScale' ? Math.abs(Number(v) - Number(cur)) < 0.001 : String(v) === String(cur);
    return '<button type="button" class="st-acct-item st-acct-opt' + (on ? ' is-current' : '') + '" role="menuitemradio" aria-checked="' + (on ? 'true' : 'false') + '" data-acct-set="' + view + '" data-acct-val="' + escapeHtml(v) + '"' + (view === 'lang' ? ' data-no-i18n' : '') + '>' +
      icon(ic || cfg.icon) + '<span class="st-acct-item-label">' + label + '</span>' +
      (on ? icon('check', 'st-acct-check') : '') +
    '</button>';
  }).join('');
}

function menuSubHtml(view) {
  const cfg = MENU_OPTIONS[view];
  if (!cfg) return menuMainHtml();
  return '<div class="st-acct-view" data-acct-view="' + view + '">' +
    '<button type="button" class="st-acct-item st-acct-subhead" role="menuitem" data-acct-sub="main">' + icon('arrowLeft') + '<span class="st-acct-item-label">' + cfg.title + '</span></button>' +
    '<div class="st-acct-sep" role="separator"></div>' + menuOptionRowsHtml(view) +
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
        '<li><b>Local accounts</b>: edit your name and avatar, switch or add accounts in Settings → Account &amp; profile; accounts share mistakes and progress on this device.</li>' +
      '</ul></div>';
  }
  return '<div class="acct-help">' +
    '<p>三把刷把数学与阅读错题分开管理，所有学习记录都保存在这台设备上。</p>' +
    '<ul class="acct-help-list">' +
      '<li><b>全局搜索</b>：按 Ctrl / ⌘ + K 搜索功能、错题、题目和单词。</li>' +
      '<li><b>错题本</b>：数学和阅读各自独立，从侧栏对应分组进入。</li>' +
      '<li><b>快捷键</b>：在 设置 → 快捷键 中查看与修改。</li>' +
      '<li><b>数据备份</b>：设置 → 数据与备份 可导出练习进度、历史与设置；错题和图片请在各科错题本内用「导出」保存。</li>' +
      '<li><b>账户与个人资料</b>：在 设置 → 账户管理 中添加账户、切换本机账号；点击顶部头像昵称进入个人资料，可编辑名字、头像与个人 ID；账号之间共用本机错题与学习进度。</li>' +
    '</ul></div>';
}

function openGuideModal() {
  // 先把焦点还给账户按钮，帮助弹窗关闭后才能准确回到触发位置，而不是掉到 body
  closeAccountMenuImmediate(true);
  const modal = openModal({ title: L('使用帮助', 'Help'), body: guideModalBody() });
  if (modal) translateTree(modal);
}

function openSettingsFromMenu(opts) {
  const ctx = menuCtx;
  closeAccountMenuImmediate(true);
  if (ctx && typeof ctx.openSettingsOverlay === 'function') ctx.openSettingsOverlay(opts || {});
  else window.location.hash = '#/settings';
}

function applyMenuSetting(key, rawVal) {
  const ctx = menuCtx;
  if (!ctx) return;
  if (key === 'theme') {
    if (rawVal !== (ctx.settings && ctx.settings.theme) && typeof ctx.applySettings === 'function') ctx.applySettings({ theme: rawVal });
    closeAccountMenuImmediate(true);
    return;
  }
  if (key === 'lang') {
    if (getLang() !== rawVal) {
      Promise.resolve(setLang(rawVal)).then(() => { try { refreshAccountFooter(); } catch (e) { /* ignore */ } });
    }
    closeAccountMenuImmediate(true);
    return;
  }
  if (key === 'fontScale') {
    const v = Number(rawVal);
    if (Number(ctx.settings && ctx.settings.fontScale) !== v && typeof ctx.applySettings === 'function') ctx.applySettings({ fontScale: v });
    closeAccountMenuImmediate(true);
    return;
  }
}

function menuFocusable() {
  if (!menuPop) return [];
  return Array.from(menuLayer ? menuLayer.querySelectorAll('.st-acct-pop button:not([disabled]), .st-acct-flyout button:not([disabled])') : menuPop.querySelectorAll('button:not([disabled])')).filter((el) => el.getClientRects().length > 0);
}

function isFlyoutMode() {
  const vw = window.innerWidth || document.documentElement.clientWidth || 1024;
  return vw > 620;
}

function clearSubHide() {
  if (subHideTimer) { clearTimeout(subHideTimer); subHideTimer = null; }
}

function scheduleSubHide() {
  clearSubHide();
  subHideTimer = setTimeout(() => { subHideTimer = null; closeSubFlyout(); }, 160);
}

function positionSubFlyout(row) {
  if (!subFlyout || !menuPop) return;
  const vw = window.innerWidth || document.documentElement.clientWidth || 1024;
  const vh = window.innerHeight || document.documentElement.clientHeight || 768;
  const edge = 8, gap = 6;
  const popR = menuPop.getBoundingClientRect();
  const rowR = (row && row.getBoundingClientRect) ? row.getBoundingClientRect() : popR;
  const w = Math.min(214, Math.max(184, vw - edge * 2));
  subFlyout.style.width = w + 'px';
  subFlyout.style.maxHeight = 'none';
  const fh = subFlyout.offsetHeight;
  let left;
  if (popR.right + gap + w <= vw - edge) left = popR.right + gap;
  else if (popR.left - gap - w >= edge) left = popR.left - gap - w;
  else left = Math.max(edge, Math.min(vw - edge - w, popR.left + (popR.width - w) / 2));
  let top = rowR.top - 5;
  const maxTop = Math.max(edge, vh - edge - fh);
  top = Math.max(edge, Math.min(top, maxTop));
  subFlyout.style.left = Math.round(left) + 'px';
  subFlyout.style.top = Math.round(top) + 'px';
}

function closeSubFlyout() {
  clearSubHide();
  if (subRow) {
    subRow.classList.remove('is-sub-open');
    subRow.setAttribute('aria-expanded', 'false');
  }
  if (subFlyout) subFlyout.remove();
  subFlyout = null;
  subKey = null;
  subRow = null;
}

function openSubFlyout(key, row, opts) {
  if (!menuPop || !menuLayer || !MENU_OPTIONS[key]) return;
  clearSubHide();
  if (subRow && subRow !== row) {
    subRow.classList.remove('is-sub-open');
    subRow.setAttribute('aria-expanded', 'false');
  }
  if (!subFlyout) {
    subFlyout = document.createElement('div');
    subFlyout.className = 'st-acct-flyout';
    subFlyout.id = 'stAcctFlyout';
    subFlyout.setAttribute('role', 'menu');
    subFlyout.style.visibility = 'hidden';
    menuLayer.appendChild(subFlyout);
    subFlyout.addEventListener('mouseenter', clearSubHide);
    subFlyout.addEventListener('mouseleave', scheduleSubHide);
  }
  subKey = key;
  subRow = row || null;
  if (subRow) {
    subRow.classList.add('is-sub-open');
    subRow.setAttribute('aria-expanded', 'true');
  }
  subFlyout.innerHTML = menuOptionRowsHtml(key);
  if (subFlyout.id) subFlyout.setAttribute('aria-label', MENU_OPTIONS[key].title);
  translateTree(subFlyout);
  positionSubFlyout(row);
  subFlyout.style.visibility = '';
  requestAnimationFrame(() => {
    if (subFlyout && subKey === key) subFlyout.classList.add('is-open');
  });
  if (opts && opts.focus) {
    const target = subFlyout.querySelector('.is-current') || subFlyout.querySelector('button');
    if (target) { try { target.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  }
}

function onMenuHover(e) {
  if (!menuPop || !isFlyoutMode()) return;
  const t = e.target;
  if (!t || !t.closest) return;
  const row = t.closest('[data-acct-flyout]');
  if (row) {
    const key = row.getAttribute('data-acct-flyout');
    if (subFlyout && subKey === key) { clearSubHide(); return; }
    openSubFlyout(key, row);
    return;
  }
  if (subFlyout) scheduleSubHide();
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
  const w = Math.min(264, Math.max(220, vw - edge * 2));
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
  } else if (menuAnchor) {
    // 进入子菜单时保持菜单面板左上角位置不动，只让内容与高度变化，避免整块菜单跳动
    left = menuAnchor.left;
    top = menuAnchor.top;
    maxH = menuAnchor.maxH;
  } else {
    left = r.left;
    if (left + w > vw - edge) left = vw - edge - w;
    if (left < edge) left = edge;
    const above = r.top - gap - edge;
    const below = vh - r.bottom - gap - edge;
    if (above >= 160 && above >= below) {
      // 向上展开时把高度限制在触发器上方，矮屏内部滚动而不是盖住头像按钮
      top = Math.max(edge, r.top - gap - ph);
      maxH = Math.max(160, r.top - gap - top);
    } else if (below >= 160) {
      top = r.bottom + gap;
      maxH = Math.max(160, vh - top - edge);
    } else {
      top = edge;
      maxH = vh - edge * 2;
    }
    menuAnchor = { left: Math.round(Math.max(edge, left)), top: Math.round(Math.max(edge, top)), maxH: Math.round(Math.max(160, maxH)) };
  }
  menuPop.style.left = Math.round(Math.max(edge, left)) + 'px';
  menuPop.style.top = Math.round(Math.max(edge, top)) + 'px';
  menuPop.style.maxHeight = Math.round(Math.max(160, maxH)) + 'px';
  menuPop.style.transformOrigin = mobile ? 'top right' : 'bottom left';
}

function fillMenu(view, opts) {
  if (!menuPop) return;
  const o = opts || {};
  closeSubFlyout();
  const valid = view === 'main' || view === 'help' || Object.prototype.hasOwnProperty.call(MENU_OPTIONS, view);
  menuView = valid ? view : 'main';
  const prevScroll = o.keepScroll ? menuPop.scrollTop : 0;
  if (menuView === 'main') menuPop.innerHTML = menuMainHtml();
  else if (menuView === 'help') menuPop.innerHTML = menuHelpHtml();
  else menuPop.innerHTML = menuSubHtml(menuView);
  translateTree(menuPop);
  positionMenu();
  menuPop.scrollTop = prevScroll;
  if (o.focusSet) {
    const target = Array.from(menuPop.querySelectorAll('[data-acct-set]')).find((el) => el.getAttribute('data-acct-set') === o.focusSet);
    if (target) { try { target.focus({ preventScroll: true }); } catch (e) { /* ignore */ } return; }
  }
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
  const setBtn = t.closest('[data-acct-set]');
  if (setBtn) { applyMenuSetting(setBtn.getAttribute('data-acct-set'), setBtn.getAttribute('data-acct-val')); return; }
  const viewBtn = t.closest('button[data-acct-view]');
  if (viewBtn) {
    const key = viewBtn.getAttribute('data-acct-view');
    if (isFlyoutMode() && MENU_OPTIONS[key]) {
      openSubFlyout(key, viewBtn, { focus: e.detail === 0 });
      return;
    }
    fillMenu(key);
    return;
  }
  const act = t.closest('[data-acct-act]');
  if (!act) return;
  const a = act.getAttribute('data-acct-act');
  if (a === 'data') openSettingsFromMenu({ cat: 'data' });
  else if (a === 'shortcuts') openSettingsFromMenu({ cat: 'shortcuts' });
  else if (a === 'help') fillMenu('help');
  else if (a === 'guide') openGuideModal();
  else if (a === 'about') openSettingsFromMenu({ cat: 'about' });
}

function onDocPointerDown(e) {
  if (!menuLayer) return;
  const t = e.target;
  if (!t || !t.closest) return;
  if (t.closest('.st-acct-pop')) return;
  if (t.closest('.st-acct-flyout')) return;
  if (t.closest('[data-account-open]')) return;
  closeAccountMenuImmediate(false);
}

function onMenuKeyDown(e) {
  if (!menuLayer || !menuPop) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    if (subFlyout) {
      const row = subRow;
      closeSubFlyout();
      if (row) { try { row.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
      return;
    }
    if (menuView !== 'main') { fillMenu('main'); return; }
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
  closeSubFlyout();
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
  menuAnchor = null;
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
  menuCtx = ctx || null;
  menuTrigger = trigger || null;
  menuView = 'main';
  menuAnchor = null;
  menuPop.style.visibility = 'hidden';
  if (menuTrigger) menuTrigger.setAttribute('aria-expanded', 'true');
  syncActiveFromProfile();
  fillMenu('main');
  menuPop.style.visibility = '';
  focusFirstMenu();
  wrap.addEventListener('click', onMenuClick);
  menuPop.addEventListener('mouseover', onMenuHover);
  menuPop.addEventListener('mouseleave', scheduleSubHide);
  menuPop.addEventListener('scroll', closeSubFlyout, { passive: true });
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