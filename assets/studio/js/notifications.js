// 三把刷 · 站内通知中心与浏览器学习提醒
// 只新增独立的 localStorage 键，不修改错题、进度、云端备份等任何既有数据结构。
import { icon } from './icons.js';
import { toast } from './ui.js';
import { readNotices } from './quota.js';
import { loadSettings, dayKey } from './store.js';
import { getLang, isChineseLang } from './i18n.js';

const STORE_KEY = 'cuoti:studio:notifications:v1';
const SCHED_KEY = 'cuoti:studio:notify:schedule:v1';
const MAX_ITEMS = 80;
const BUILD = window.__STUDIO_BUILD || '';
const ICON_URL = new URL('../../../icon-192.png', import.meta.url).href;

const KINDS = {
  system: { icon: 'spark', cls: 'is-system' },
  sync: { icon: 'cloud', cls: 'is-sync' },
  space: { icon: 'layers', cls: 'is-space' },
  study: { icon: 'clock', cls: 'is-study' },
  test: { icon: 'bell', cls: 'is-test' }
};

function lang() { return isChineseLang(getLang()) ? 'zh' : 'en'; }
function L(zh, en) { return lang() === 'en' ? en : zh; }
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

let ctxRef = null;
let panelLayer = null;
let panelOpen = false;
let panelFilter = 'all';
let lastTrigger = null;
let initialized = false;
let remindTimer = null;
let cloudPrevError = '';

// ---------- 本地通知存储 ----------
function cleanItem(raw) {
  if (!raw || typeof raw !== 'object' || !raw.title) return null;
  const kind = KINDS[raw.kind] ? raw.kind : 'system';
  const at = Number(raw.at) || Date.now();
  return {
    id: String(raw.id || (kind + ':' + at + ':' + Math.random().toString(36).slice(2, 7))),
    kind,
    title: String(raw.title),
    titleEn: typeof raw.titleEn === 'string' ? raw.titleEn : '',
    body: String(raw.body == null ? '' : raw.body),
    bodyEn: typeof raw.bodyEn === 'string' ? raw.bodyEn : '',
    at,
    read: raw.read === true,
    link: typeof raw.link === 'string' ? raw.link : ''
  };
}

function readStore() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    const arr = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.items) ? raw.items : []);
    const items = arr.map(cleanItem).filter(Boolean).sort((a, b) => b.at - a.at).slice(0, MAX_ITEMS);
    return { items };
  } catch (e) {
    return { items: [] };
  }
}

function writeStore(items) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({ v: 1, items: items.slice(0, MAX_ITEMS) }));
    return true;
  } catch (e) {
    return false;
  }
}

function readSchedule() {
  try {
    const o = JSON.parse(localStorage.getItem(SCHED_KEY) || 'null');
    if (!o || typeof o !== 'object') return { signature: '', lastDailyKey: '', lastIntervalAt: 0, lastFiredAt: 0 };
    return {
      signature: typeof o.signature === 'string' ? o.signature : '',
      lastDailyKey: typeof o.lastDailyKey === 'string' ? o.lastDailyKey : '',
      lastIntervalAt: Number(o.lastIntervalAt) || 0,
      lastFiredAt: Number(o.lastFiredAt) || 0
    };
  } catch (e) {
    return { signature: '', lastDailyKey: '', lastIntervalAt: 0, lastFiredAt: 0 };
  }
}

function writeSchedule(s) {
  try { localStorage.setItem(SCHED_KEY, JSON.stringify(s)); } catch (e) { /* 隐私模式忽略 */ }
}

function currentSettings() {
  if (ctxRef && ctxRef.settings) return ctxRef.settings;
  try { return loadSettings(); } catch (e) { return {}; }
}

function kindAllowed(kind) {
  const s = currentSettings();
  if (kind === 'system') return s.notifySystem !== false;
  if (kind === 'sync' || kind === 'space') return s.notifySync !== false;
  if (kind === 'study') return s.notifyStudy !== false;
  return true;
}

// 展示层按通知开关过滤：只影响角标与列表，不改写本地存储，
// 关掉类别后存量通知只是隐藏，重开开关即可完整恢复（绝不删用户数据）。
function visibleItems() {
  return readStore().items.filter((it) => kindAllowed(it.kind));
}

export function addNotification(raw) {
  const item = cleanItem(raw);
  if (!item || !kindAllowed(item.kind)) return false;
  const store = readStore();
  if (store.items.some((x) => x.id === item.id)) return false;
  store.items.unshift(item);
  store.items.sort((a, b) => b.at - a.at);
  writeStore(store.items.slice(0, MAX_ITEMS));
  refreshUi();
  return true;
}

function addBatch(raws) {
  const list = (raws || []).map(cleanItem).filter((x) => x && kindAllowed(x.kind));
  if (!list.length) return;
  const store = readStore();
  const seen = new Set(store.items.map((x) => x.id));
  let changed = false;
  list.forEach((it) => {
    if (seen.has(it.id)) return;
    seen.add(it.id);
    store.items.push(it);
    changed = true;
  });
  if (!changed) return;
  store.items.sort((a, b) => b.at - a.at);
  writeStore(store.items.slice(0, MAX_ITEMS));
  refreshUi();
}

function markRead(id, read) {
  const store = readStore();
  let changed = false;
  store.items.forEach((it) => {
    if (it.id === id && it.read !== !!read) { it.read = !!read; changed = true; }
  });
  if (changed) writeStore(store.items);
  return changed;
}

function markAllRead() {
  const store = readStore();
  let changed = false;
  store.items.forEach((it) => {
    if (!it.read) { it.read = true; changed = true; }
  });
  if (changed) writeStore(store.items);
  return changed;
}

export function unreadNotificationCount() {
  return visibleItems().filter((it) => !it.read).length;
}

function findNotification(id) {
  return readStore().items.find((it) => it.id === id) || null;
}

// ---------- 时间与文案 ----------
function fmtWhen(ts) {
  const d = new Date(Number(ts) || 0);
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const hm = pad(d.getHours()) + ':' + pad(d.getMinutes());
  if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()) return hm;
  if (d.getFullYear() === now.getFullYear()) return pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + hm;
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

function linkText(link) {
  if (link === '#/drill') return L('去复习', 'Review now');
  if (link === 'settings:notifications') return L('打开提醒设置', 'Open notification settings');
  if (link === 'settings:data') return L('查看云空间', 'View cloud storage');
  if (link === 'settings:backup') return L('查看云端备份', 'View cloud backup');
  return L('查看', 'Open');
}

function itemTitle(it) {
  return lang() === 'en' && it.titleEn ? it.titleEn : it.title;
}

function itemBody(it) {
  return lang() === 'en' && it.bodyEn ? it.bodyEn : it.body;
}

function quotaEnTitle(level) {
  if (level === 'over_limit_trim') return 'Over-limit cleanup';
  if (level === 'over') return 'Over-limit warning';
  if (level === 'danger') return 'Storage warning';
  if (level === 'warn') return 'Storage reminder';
  return 'Storage reminder';
}

function quotaEnBody(info) {
  const v = (Number(info && info.mb) || 0).toFixed(1);
  const lv = info && info.level;
  if (lv === 'over_limit_trim') return 'Cloud storage exceeded 550 MB for 7 days without action. About 50 MB was removed (old practice history, recycle bin and image attachments). Mistake text, causes, folders and review progress were kept.';
  if (lv === 'over') return 'Cloud storage is at ' + v + ' MB, over the 550 MB buffer. Clean up mistakes/images, export a full backup or request more space within 7 days, or you will be warned and about 50 MB will be removed.';
  if (lv === 'danger') return 'Cloud storage is at ' + v + ' MB / 500 MB — limit reached! Clean up, export a backup or request more space. You may temporarily go up to 550 MB.';
  if (lv === 'warn') return 'Cloud storage is at ' + v + ' MB / 500 MB, running low. Clean up unused mistakes/images or request a quota upgrade.';
  return 'Cloud storage is at ' + v + ' MB / 500 MB. Consider cleaning up unused mistakes and images to avoid sync issues later.';
}

// ---------- 通知来源 ----------
function ensureSystemNotice() {
  if (!BUILD) return;
  const id = 'sys:' + BUILD;
  if (findNotification(id)) return;
  addNotification({
    id,
    kind: 'system',
    title: '三把刷已更新到 ' + BUILD,
    titleEn: 'Sanbashua updated to ' + BUILD,
    body: '顶栏铃铛可查看系统提醒、空间与云同步提醒、今日待复习提醒；浏览器学习提醒可在「设置 → 通知与提醒」里开启。',
    bodyEn: 'Use the bell in the top bar for system alerts, cloud/storage notices and due-review reminders. Turn on browser study reminders in Settings → Notifications.',
    at: Date.now(),
    link: 'settings:notifications'
  });
}

function syncQuotaNotices() {
  if (currentSettings().notifySync === false) return;
  let notices = [];
  try { notices = readNotices() || []; } catch (e) { notices = []; }
  const items = notices.map((n) => ({
    id: 'quota:' + (Number(n.at) || 0) + ':' + String(n.level || 'remind'),
    kind: 'space',
    title: n.title || '空间提醒',
    titleEn: quotaEnTitle(n.level),
    body: n.message || '',
    bodyEn: quotaEnBody(n),
    at: Number(n.at) || Date.now(),
    link: 'settings:data'
  }));
  addBatch(items);
}

function onQuotaAlert(detail) {
  if (!detail || !detail.message) return;
  const level = detail.level || 'remind';
  const at = Number(detail.at) || Date.now();
  addNotification({
    id: 'quota:' + at + ':' + level,
    kind: 'space',
    title: detail.title || '空间提醒',
    titleEn: quotaEnTitle(level),
    body: detail.message,
    bodyEn: quotaEnBody(detail),
    at,
    link: 'settings:data'
  });
}

function onCloudState(detail) {
  if (!detail || typeof detail !== 'object') return;
  const session = detail.session === true;
  const meta = detail.meta && typeof detail.meta === 'object' ? detail.meta : {};
  const lastError = String(meta.lastError || '');
  if (currentSettings().notifySync !== false) {
    if (session && lastError) {
      const bucket = Math.floor(Date.now() / (6 * 60 * 60 * 1000));
      const id = 'sync:err:' + lastError.slice(0, 80) + ':' + bucket;
      if (!findNotification(id)) {
        // 云端错误原文来自中文错误映射；英文界面只把纯 ASCII 的原文带出，避免中英混排。
        const errEn = /^[\x20-\x7e]+$/.test(lastError) ? 'Cloud sync failed: ' + lastError + '. ' : '';
        addNotification({
          id,
          kind: 'sync',
          title: '云同步失败',
          titleEn: 'Cloud sync failed',
          body: lastError + ' 本机数据未受影响，联网后可再次同步。',
          bodyEn: errEn + 'Your local data is safe and will sync again when online.',
          at: Date.now(),
          link: 'settings:backup'
        });
      }
    } else if (session && !lastError && cloudPrevError) {
      addNotification({
        id: 'sync:ok:' + Date.now(),
        kind: 'sync',
        title: '云同步已恢复',
        titleEn: 'Cloud sync recovered',
        body: '最新改动已同步到云端。',
        bodyEn: 'Your latest changes are backed up to the cloud again.',
        at: Date.now(),
        link: 'settings:backup'
      });
    }
  }
  cloudPrevError = lastError;
}

function getDueCount(ctx) {
  const c = ctx || ctxRef;
  if (!c || !c.boardDefs || !c.boardDefs.byId) return 0;
  const due = c.boardDefs.byId.get('due');
  return due ? Math.max(0, Number(due.count) || 0) : 0;
}

function syncDueDigest(ctx) {
  if (!ctx) return;
  const s = ctx.settings || currentSettings();
  if (s.notifyStudy === false) return;
  const due = getDueCount(ctx);
  if (due <= 0) return;
  const id = 'due:' + dayKey(Date.now());
  if (findNotification(id)) return;
  addNotification({
    id,
    kind: 'study',
    title: '今日待复习',
    titleEn: 'Due today',
    body: '今天有 ' + due + ' 道错题到期，抽几分钟复习一下。',
    bodyEn: due + ' mistake' + (due === 1 ? ' is' : 's are') + ' due today — take a few minutes to review.',
    at: Date.now(),
    link: '#/drill'
  });
}

// ---------- 通知中心 UI ----------
function paintBell() {
  const unread = unreadNotificationCount();
  const showBadge = currentSettings().notifyBadge !== false;
  const btns = document.querySelectorAll('[data-notif-toggle]');
  for (let i = 0; i < btns.length; i++) {
    const btn = btns[i];
    const badge = btn.querySelector('[data-notif-badge]');
    if (badge) {
      badge.hidden = !showBadge || unread <= 0;
      badge.textContent = unread > 99 ? '99+' : String(unread);
    }
    const label = L('通知', 'Notifications') + (unread > 0 ? L('，' + unread + ' 条未读', ', ' + unread + ' unread') : '');
    btn.setAttribute('aria-label', label);
    btn.setAttribute('title', L('通知', 'Notifications'));
    btn.setAttribute('aria-expanded', panelOpen ? 'true' : 'false');
  }
}

function refreshUi() {
  paintBell();
  if (panelOpen) renderPanel();
}

function kindInfo(it) {
  return KINDS[it.kind] || KINDS.system;
}

function isNotifTriggerVisible(el) {
  if (!el || !el.isConnected) return false;
  const cs = getComputedStyle(el);
  if (cs.display === 'none' || cs.visibility === 'hidden') return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

function pickNotifTrigger(preferred) {
  if (isNotifTriggerVisible(preferred)) return preferred;
  const all = document.querySelectorAll('[data-notif-toggle]');
  for (let i = 0; i < all.length; i++) {
    if (isNotifTriggerVisible(all[i])) return all[i];
  }
  return null;
}

function paintPanelChrome() {
  if (!panelLayer) return;
  const pop = panelLayer.querySelector('.st-notif-pop');
  if (!pop) return;
  pop.setAttribute('aria-label', L('通知中心', 'Notification center'));
  const h2 = pop.querySelector('.st-notif-title h2');
  if (h2) h2.textContent = L('通知', 'Notifications');
  const closeBtn = pop.querySelector('.st-notif-close');
  if (closeBtn) {
    const lab = L('关闭通知', 'Close notifications');
    closeBtn.setAttribute('aria-label', lab);
    closeBtn.setAttribute('title', lab);
  }
  const tabWrap = pop.querySelector('.st-notif-tabs');
  if (tabWrap) tabWrap.setAttribute('aria-label', L('通知筛选', 'Filter notifications'));
  const footBtn = pop.querySelector('.st-notif-foot-btn span');
  if (footBtn) footBtn.textContent = L('提醒设置', 'Reminder settings');
  const footTip = pop.querySelector('.st-notif-foot-tip');
  if (footTip) footTip.textContent = L('只保存在本机', 'Stored on this device');
}

function renderPanel() {
  if (!panelLayer) return;
  const listEl = panelLayer.querySelector('[data-notif-list]');
  const active = document.activeElement;
  const focusWasInList = !!(listEl && active && active !== document.body && listEl.contains(active));
  let focusId = '';
  let focusIdx = -1;
  let focusEmptyFilter = '';
  if (focusWasInList) {
    const activeItem = active.closest ? active.closest('[data-notif-item]') : null;
    if (activeItem) {
      focusId = activeItem.getAttribute('data-notif-item') || '';
      const prevItems = Array.prototype.slice.call(listEl.querySelectorAll('[data-notif-item]'));
      focusIdx = prevItems.indexOf(activeItem);
    } else if (active.matches && active.matches('[data-notif-filter]')) {
      focusEmptyFilter = active.getAttribute('data-notif-filter') || 'all';
    }
  }
  const restoreFocus = () => {
    if (!focusWasInList) return;
    const ae = document.activeElement;
    if (ae && ae !== document.body && panelLayer.contains(ae)) return;
    const listNow = panelLayer.querySelector('[data-notif-list]');
    if (!listNow) return;
    const items = listNow.querySelectorAll('[data-notif-item]');
    let target = null;
    if (focusId) {
      for (let i = 0; i < items.length; i++) {
        if (items[i].getAttribute('data-notif-item') === focusId) { target = items[i]; break; }
      }
      if (!target && items.length) target = items[Math.max(0, Math.min(focusIdx, items.length - 1))];
    }
    if (!target && focusEmptyFilter) {
      target = listNow.querySelector('.st-notif-empty-btn[data-notif-filter]');
      if (!target) target = panelLayer.querySelector('.st-notif-tab[data-notif-filter="' + (panelFilter === 'unread' ? 'unread' : 'all') + '"]');
    }
    if (!target) target = items[0] || listNow.querySelector('.st-notif-empty-btn') || panelLayer.querySelector('.st-notif-pop');
    if (target) { try { target.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  };
  paintPanelChrome();
  const all = visibleItems();
  const unread = all.filter((it) => !it.read).length;
  const list = panelFilter === 'unread' ? all.filter((it) => !it.read) : all;
  const sub = panelLayer.querySelector('[data-notif-sub]');
  if (sub) sub.textContent = all.length
    ? L('共 ' + all.length + ' 条 · 未读 ' + unread + ' 条', all.length + ' total · ' + unread + ' unread')
    : L('暂时没有通知', 'No notifications yet');
  const tabs = panelLayer.querySelectorAll('.st-notif-tabs [data-notif-filter]');
  for (let i = 0; i < tabs.length; i++) {
    const t = tabs[i];
    const key = t.getAttribute('data-notif-filter');
    const on = key === panelFilter;
    t.classList.toggle('is-active', on);
    t.setAttribute('aria-selected', on ? 'true' : 'false');
    t.textContent = key === 'unread' ? L('未读', 'Unread') + ' ' + unread : L('全部', 'All') + ' ' + all.length;
  }
  const readAll = panelLayer.querySelector('[data-notif-read-all]');
  if (readAll) {
    readAll.disabled = unread <= 0;
    readAll.textContent = L('全部已读', 'Mark all read');
  }
  if (!listEl) return;
  if (!list.length) {
    listEl.innerHTML = '<div class="st-notif-empty">' + icon('bell') +
      '<b>' + (panelFilter === 'unread' ? L('没有未读通知', 'No unread notifications') : L('暂时没有通知', 'No notifications yet')) + '</b>' +
      '<p>' + (panelFilter === 'unread' ? L('所有通知都已读完了。', 'You are all caught up.') : L('云同步、空间提醒和待复习提醒会出现在这里。', 'Cloud sync, storage alerts and due-review reminders will show up here.')) + '</p>' +
      (panelFilter === 'unread' && all.length ? '<button type="button" class="st-notif-empty-btn" data-notif-filter="all">' + L('查看全部通知', 'View all notifications') + '</button>' : '') +
    '</div>';
    restoreFocus();
    return;
  }
  listEl.innerHTML = list.map((it) => {
    const k = kindInfo(it);
    return '<article class="st-notif-item' + (it.read ? '' : ' is-unread') + '">' +
      '<button type="button" class="st-notif-main" data-notif-item="' + esc(it.id) + '">' +
        '<span class="st-notif-kind ' + k.cls + '">' + icon(k.icon) + '</span>' +
        '<span class="st-notif-body">' +
          '<span class="st-notif-row"><b>' + esc(itemTitle(it)) + '</b>' + (it.read ? '' : '<i class="st-notif-dot" aria-label="' + L('未读', 'Unread') + '"></i>') + '<time>' + fmtWhen(it.at) + '</time></span>' +
          (it.body ? '<span class="st-notif-text">' + esc(itemBody(it)) + '</span>' : '') +
          (it.link ? '<span class="st-notif-go">' + esc(linkText(it.link)) + icon('chevronRight', 'sm') + '</span>' : '') +
        '</span>' +
      '</button>' +
      (!it.read ? '<button type="button" class="st-notif-read" data-notif-read="' + esc(it.id) + '" aria-label="' + L('标为已读', 'Mark as read') + '" title="' + L('标为已读', 'Mark as read') + '">' + icon('check', 'sm') + '</button>' : '') +
    '</article>';
  }).join('');
  restoreFocus();
}

function ensurePanel() {
  if (panelLayer) return panelLayer;
  const layer = document.createElement('div');
  layer.className = 'st-notif-layer';
  layer.hidden = true;
  layer.innerHTML =
    '<div class="st-notif-backdrop" data-notif-close></div>' +
    '<section class="st-notif-pop" id="stNotifPop" role="dialog" aria-modal="true" aria-label="' + L('通知中心', 'Notification center') + '" tabindex="-1">' +
      '<header class="st-notif-head">' +
        '<div class="st-notif-title"><span class="st-notif-title-ic">' + icon('bell') + '</span><div><h2>' + L('通知', 'Notifications') + '</h2><small data-notif-sub></small></div></div>' +
        '<div class="st-notif-head-actions">' +
          '<button type="button" class="st-notif-mini-btn" data-notif-read-all>' + L('全部已读', 'Mark all read') + '</button>' +
          '<button type="button" class="icon-btn st-notif-close" data-notif-close aria-label="' + L('关闭通知', 'Close notifications') + '">' + icon('close') + '</button>' +
        '</div>' +
      '</header>' +
      '<div class="st-notif-tabs" role="tablist" aria-label="' + L('通知筛选', 'Filter notifications') + '">' +
        '<button type="button" class="st-notif-tab is-active" role="tab" aria-selected="true" data-notif-filter="all">' + L('全部', 'All') + '</button>' +
        '<button type="button" class="st-notif-tab" role="tab" aria-selected="false" data-notif-filter="unread">' + L('未读', 'Unread') + '</button>' +
      '</div>' +
      '<div class="st-notif-list" data-notif-list></div>' +
      '<footer class="st-notif-foot">' +
        '<button type="button" class="st-notif-foot-btn" data-notif-settings>' + icon('settings', 'sm') + '<span>' + L('提醒设置', 'Reminder settings') + '</span></button>' +
        '<span class="st-notif-foot-tip">' + L('只保存在本机', 'Stored on this device') + '</span>' +
      '</footer>' +
    '</section>';
  document.body.appendChild(layer);
  layer.addEventListener('click', onPanelClick);
  layer.addEventListener('keydown', onPanelKeyDown);
  panelLayer = layer;
  return layer;
}

function openSettingsCategory(cat, trigger) {
  const trg = pickNotifTrigger(trigger) || pickNotifTrigger(lastTrigger);
  if (ctxRef && typeof ctxRef.openSettingsOverlay === 'function') {
    // 设置窗关闭时会把焦点还给打开它的元素：先把焦点放到可见铃铛上，避免还到已隐藏的手机铃铛或丢失。
    if (trg) { try { trg.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    ctxRef.openSettingsOverlay({ cat: cat || 'notifications', trigger: trg });
  } else {
    window.location.hash = '#/settings';
  }
}

function onPanelClick(e) {
  const t = e.target;
  if (!t || !t.closest) return;
  if (t.closest('[data-notif-close]')) { closePanel(true); return; }
  const filterBtn = t.closest('[data-notif-filter]');
  if (filterBtn) { panelFilter = filterBtn.getAttribute('data-notif-filter') === 'unread' ? 'unread' : 'all'; renderPanel(); return; }
  if (t.closest('[data-notif-read-all]')) {
    if (markAllRead()) { renderPanel(); paintBell(); }
    return;
  }
  if (t.closest('[data-notif-settings]')) {
    const trig = pickNotifTrigger(lastTrigger);
    closePanel(false);
    openSettingsCategory('notifications', trig);
    return;
  }
  const readBtn = t.closest('[data-notif-read]');
  if (readBtn) {
    e.stopPropagation();
    if (markRead(readBtn.getAttribute('data-notif-read'), true)) { renderPanel(); paintBell(); }
    return;
  }
  const itemEl = t.closest('[data-notif-item]');
  if (itemEl) {
    const it = findNotification(itemEl.getAttribute('data-notif-item'));
    if (!it) { renderPanel(); return; }
    if (!it.read) { markRead(it.id, true); paintBell(); }
    if (it.link) {
      if (it.link.indexOf('settings:') === 0) {
        const trig = pickNotifTrigger(lastTrigger);
        closePanel(false);
        openSettingsCategory(it.link.slice('settings:'.length), trig);
      } else if (it.link.indexOf('#/') === 0) {
        const same = it.link === window.location.hash;
        closePanel(same);
        if (!same) window.location.hash = it.link;
      } else {
        renderPanel();
      }
    } else {
      renderPanel();
    }
  }
}

function panelFocusables() {
  if (!panelLayer) return [];
  const pop = panelLayer.querySelector('.st-notif-pop');
  if (!pop) return [];
  const nodes = pop.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])');
  const out = [];
  for (let i = 0; i < nodes.length; i++) {
    if (nodes[i].getClientRects().length > 0) out.push(nodes[i]);
  }
  return out;
}

function onPanelKeyDown(e) {
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePanel(true); return; }
  if (e.key !== 'Tab') return;
  const pop = panelLayer && panelLayer.querySelector('.st-notif-pop');
  if (!pop) return;
  const list = panelFocusables();
  const first = list[0];
  const last = list[list.length - 1];
  if (!first) { e.preventDefault(); try { pop.focus({ preventScroll: true }); } catch (err) { /* ignore */ } return; }
  const active = document.activeElement;
  if (active === pop || !pop.contains(active)) {
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
    return;
  }
  if (e.shiftKey && active === first) { e.preventDefault(); last.focus(); return; }
  if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
}

function openPanel(trigger) {
  const layer = ensurePanel();
  lastTrigger = trigger || null;
  panelOpen = true;
  panelFilter = 'all';
  layer.hidden = false;
  renderPanel();
  paintBell();
  requestAnimationFrame(() => {
    if (panelLayer === layer && panelOpen) layer.classList.add('is-open');
    const pop = layer.querySelector('.st-notif-pop');
    if (pop) { try { pop.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  });
}

function closePanel(restoreFocus) {
  if (!panelLayer || !panelOpen) return;
  panelOpen = false;
  panelLayer.classList.remove('is-open');
  panelLayer.hidden = true;
  paintBell();
  const back = pickNotifTrigger(lastTrigger);
  if (restoreFocus && back) {
    try { back.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }
  lastTrigger = null;
}

function togglePanel(trigger) {
  if (panelOpen) closePanel(true);
  else openPanel(trigger);
}

// ---------- 浏览器学习提醒 ----------
export function notificationPermission() {
  const N = typeof window !== 'undefined' ? window.Notification : null;
  if (!N) return 'unsupported';
  return N.permission === 'granted' || N.permission === 'denied' ? N.permission : 'default';
}

export function requestNotificationPermission() {
  const N = typeof window !== 'undefined' ? window.Notification : null;
  if (!N) return Promise.resolve('unsupported');
  if (N.permission === 'granted') return Promise.resolve('granted');
  if (N.permission === 'denied') return Promise.resolve('denied');
  try {
    const r = N.requestPermission();
    if (r && typeof r.then === 'function') {
      return r.then((v) => (v === 'granted' || v === 'denied' ? v : 'default')).catch(() => 'default');
    }
    return Promise.resolve(r === 'granted' ? 'granted' : 'default');
  } catch (e) {
    return Promise.resolve('denied');
  }
}

function showSystemNotification(title, body, link) {
  const N = typeof window !== 'undefined' ? window.Notification : null;
  if (!N || N.permission !== 'granted') return false;
  try {
    const n = new N(title, { body: body, icon: ICON_URL, badge: ICON_URL, tag: 'cuoti-study-reminder' });
    try {
      n.onclick = function () {
        try { window.focus(); } catch (e) { /* ignore */ }
        if (link && link.indexOf('#/') === 0) window.location.hash = link;
        try { n.close(); } catch (e) { /* ignore */ }
      };
    } catch (e) { /* ignore */ }
    return true;
  } catch (e) {
    try { new N(title, { body: body }); return true; } catch (e2) { return false; }
  }
}

function scheduleSignature(s) {
  return (s.reminderMode === 'interval' ? 'interval' : 'daily') + '|' +
    String(s.reminderTime || '20:00') + '|' + String(Number(s.reminderInterval) || 60);
}

function syncScheduleOnSettings(s) {
  const st = readSchedule();
  const sig = scheduleSignature(s);
  if (st.signature !== sig) {
    const prevParts = String(st.signature || '').split('|');
    const nextParts = sig.split('|');
    const prevMode = prevParts[0];
    const nextMode = nextParts[0];
    if (nextMode === 'interval' && prevMode !== 'interval') st.lastIntervalAt = Date.now();
    if (nextMode === 'daily' && prevMode === 'daily' && prevParts[1] !== nextParts[1]) {
      // 今天已经提醒过，但用户把时间改到了今天稍后：清掉今日标记，让新时间真正生效；改到已过去的时间则不重复补发。
      const nowD = new Date();
      const nowMin = nowD.getHours() * 60 + nowD.getMinutes();
      if (parseHM(nextParts[1]) > nowMin) st.lastDailyKey = '';
    }
    st.signature = sig;
    writeSchedule(st);
  }
  return st;
}

function parseHM(str) {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(str || '20:00'));
  return m ? Number(m[1]) * 60 + Number(m[2]) : 20 * 60;
}

function fireStudyReminder(s, due, at) {
  const zhBody = due > 0
    ? '今天有 ' + due + ' 道错题到期，花几分钟复习一下，别让它们又忘了。'
    : '到学习时间了，打开三把刷做几道题吧。';
  const enBody = due > 0
    ? due + ' mistake' + (due === 1 ? ' is' : 's are') + ' due today — a few minutes of review now goes a long way.'
    : 'Time to study — open Sanbashua and knock out a few questions.';
  addNotification({
    id: 'remind:' + at,
    kind: 'study',
    title: '学习提醒',
    titleEn: 'Study reminder',
    body: zhBody,
    bodyEn: enBody,
    at,
    link: '#/drill'
  });
  const title = lang() === 'en' ? 'Sanbashua · Study reminder' : '三把刷 · 学习提醒';
  const body = lang() === 'en' ? enBody : zhBody;
  const shown = showSystemNotification(title, body, '#/drill');
  if (!shown) {
    try { toast(L('学习提醒', 'Study reminder') + L('：', ': ') + body, 6000); } catch (e) { /* ignore */ }
  }
}

export function checkStudyReminder(ctx) {
  if (ctx) ctxRef = ctx;
  if (!ctxRef || (typeof document !== 'undefined' && document.hidden)) return false;
  let s;
  try { s = loadSettings(); } catch (e) { s = currentSettings(); }
  if (s.notifyBrowser !== true) return false;
  // 权限被浏览器撤销、或从云端/备份恢复了开关但新设备尚未授权时，不静默失效：
  // 继续按计划触发，由 fireStudyReminder 退回站内通知 + toast 兜底。
  const due = getDueCount(ctxRef);
  if (s.reminderOnlyDue !== false && due <= 0) return false;
  const now = Date.now();
  const st = syncScheduleOnSettings(s);
  let fire = false;
  if (s.reminderMode === 'interval') {
    const intervalMs = Math.max(1, Number(s.reminderInterval) || 60) * 60000;
    if (!st.lastIntervalAt) {
      st.lastIntervalAt = now;
      writeSchedule(st);
      return false;
    }
    if (now - st.lastIntervalAt >= intervalMs) {
      fire = true;
      st.lastIntervalAt = now;
    }
  } else {
    const today = dayKey(now);
    const d = new Date(now);
    const nowMin = d.getHours() * 60 + d.getMinutes();
    if (st.lastDailyKey !== today && nowMin >= parseHM(s.reminderTime)) {
      fire = true;
      st.lastDailyKey = today;
    }
  }
  if (!fire) return false;
  st.lastFiredAt = now;
  writeSchedule(st);
  fireStudyReminder(s, due, now);
  return true;
}

export async function sendTestNotification(ctx) {
  if (ctx) ctxRef = ctx;
  let perm = notificationPermission();
  if (perm === 'default') perm = await requestNotificationPermission();
  const due = getDueCount(ctxRef);
  const zhBase = due > 0
    ? '通知功能正常。今天有 ' + due + ' 道错题待复习。'
    : '通知功能正常。到点会像这样提醒你学习。';
  const enBase = due > 0
    ? 'Notifications are working. You have ' + due + ' mistake' + (due === 1 ? '' : 's') + ' due today.'
    : 'Notifications are working. This is how a study reminder will look.';
  const title = lang() === 'en' ? 'Sanbashua · Test notification' : '三把刷 · 测试通知';
  const body = lang() === 'en' ? enBase : zhBase;
  const sysOk = perm === 'granted' ? showSystemNotification(title, body, '') : false;
  const sysTextZh = sysOk ? ' 已同时发送浏览器系统通知。' : (perm === 'unsupported' ? ' 仅站内送达（当前浏览器不支持系统通知）。' : ' 仅站内送达（浏览器通知未授权）。');
  const sysTextEn = sysOk ? ' Also sent as a browser notification.' : (perm === 'unsupported' ? ' Delivered in-app only (system notifications are not supported in this browser).' : ' Delivered in-app only (browser notifications not granted).');
  addNotification({
    id: 'test:' + Date.now(),
    kind: 'test',
    title: '测试通知',
    titleEn: 'Test notification',
    body: zhBase + sysTextZh,
    bodyEn: enBase + sysTextEn,
    at: Date.now(),
    link: 'settings:notifications'
  });
  return { permission: perm, system: sysOk, inApp: true };
}

// ---------- 初始化与刷新 ----------
export function refreshNotifications(ctx) {
  if (ctx) ctxRef = ctx;
  if (!ctxRef) return;
  syncScheduleOnSettings(ctxRef.settings || currentSettings());
  syncDueDigest(ctxRef);
  paintBell();
  if (panelOpen) renderPanel();
}

export function initNotifications(ctx) {
  ctxRef = ctx || ctxRef;
  if (initialized) { refreshNotifications(ctxRef); return; }
  initialized = true;
  try { ensurePanel(); } catch (e) { /* ignore */ }
  ensureSystemNotice();
  syncQuotaNotices();
  syncScheduleOnSettings(currentSettings());

  document.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('[data-notif-toggle]') : null;
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    togglePanel(btn);
  }, true);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && panelOpen) {
      e.preventDefault();
      e.stopPropagation();
      closePanel(true);
    }
  }, true);
  document.addEventListener('cuoti:quota-alert', (e) => onQuotaAlert(e && e.detail));
  document.addEventListener('cuoti:cloud-state', (e) => onCloudState(e && e.detail));
  window.addEventListener('hashchange', () => { if (panelOpen) closePanel(false); });
  window.addEventListener('storage', (e) => {
    if (!e) return;
    if (e.key === STORE_KEY) refreshUi();
    else if (e.key === 'cuoti:studio:settings:v1') {
      if (ctxRef) ctxRef.settings = loadSettings();
      refreshNotifications(ctxRef);
      checkStudyReminder(ctxRef);
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    refreshNotifications(ctxRef);
    checkStudyReminder(ctxRef);
  });
  window.addEventListener('focus', () => { checkStudyReminder(ctxRef); });
  if (remindTimer) clearInterval(remindTimer);
  remindTimer = setInterval(() => {
    if (document.hidden) return;
    checkStudyReminder(ctxRef);
  }, 30000);

  try {
    window.__cuotiNotify = {
      checkReminder: () => checkStudyReminder(ctxRef),
      refresh: () => refreshNotifications(ctxRef),
      unread: () => unreadNotificationCount()
    };
  } catch (e) { /* ignore */ }

  refreshNotifications(ctxRef);
  checkStudyReminder(ctxRef);
}