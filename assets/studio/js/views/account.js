// 三把刷 · 侧栏底部账户栏 + 账户面板（昵称 / 头像 / 学习概览）
import { escapeHtml, loadProfile, saveProfile, sanitizeProfile, summarizeCards, computeStreak } from '../store.js';
import { icon } from '../icons.js';
import { toast } from '../ui.js';
import { getLang, translateText, translateTree } from '../i18n.js';

let layer = null;
let ctxRef = null;
let returnFocus = null;
let closing = false;
let closeTimer = null;
let keyHandler = null;
let scrollLock = null;
let nameTimer = null;
let picking = false;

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

export function accountFootHtml() {
  const profile = loadProfile();
  const name = profileDisplayName(profile);
  return '<div class="st-side-foot">' +
    '<div class="st-account-bar">' +
      '<button class="st-account-btn" type="button" data-account-open aria-haspopup="dialog" aria-label="账户" title="账户">' +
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

function accountSheetHtml(ctx) {
  const profile = loadProfile();
  return '<div class="st-set-layer st-account-layer">' +
    '<div class="st-set-backdrop" data-acct-close></div>' +
    '<div class="st-set-sheet st-account-sheet" role="dialog" aria-modal="true" aria-labelledby="stAcctTitle" tabindex="-1">' +
      '<header class="st-set-head">' +
        '<div class="st-set-title">' + icon('user') + '<h2 id="stAcctTitle">账户</h2></div>' +
        '<button class="icon-btn st-set-close" type="button" data-acct-close aria-label="关闭账户" title="关闭账户">' + icon('close') + '</button>' +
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