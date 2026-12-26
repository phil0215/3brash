// Cuoti Studio · 通用 UI helpers
import { escapeHtml } from './store.js';
import { icon } from './icons.js';

let modalLayer = null;
let modalOnClose = null;
let modalPrevFocus = null;
let modalSeq = 0;
let pageScrollLock = null;

// 模态层打开期间锁住背景页面滚动（平板/触屏拖拽不会把弹窗后面的页面带着走）；
// 桌面端同时补上滚动条宽度，避免弹窗一开页面左右抖一下。
function lockPageScroll() {
  if (pageScrollLock) return;
  const gap = Math.max(0, window.innerWidth - document.documentElement.clientWidth);
  pageScrollLock = { overflow: document.body.style.overflow, paddingRight: document.body.style.paddingRight };
  document.body.style.overflow = 'hidden';
  if (gap > 0) {
    const cur = parseFloat(window.getComputedStyle(document.body).paddingRight) || 0;
    document.body.style.paddingRight = (cur + gap) + 'px';
  }
}
function unlockPageScroll() {
  if (!pageScrollLock) return;
  document.body.style.overflow = pageScrollLock.overflow;
  document.body.style.paddingRight = pageScrollLock.paddingRight;
  pageScrollLock = null;
}

export function toast(msg, ms) {
  let wrap = document.querySelector('.st-toast-wrap');
  if (!wrap) {
    wrap = document.createElement('div');
    wrap.className = 'st-toast-wrap';
    wrap.setAttribute('role', 'status');
    document.body.appendChild(wrap);
  }
  while (wrap.children.length >= 3) wrap.removeChild(wrap.firstChild);
  const el = document.createElement('div');
  el.className = 'st-toast';
  el.textContent = msg;
  wrap.appendChild(el);
  setTimeout(() => {
    el.style.transition = 'opacity .2s';
    el.style.opacity = '0';
    setTimeout(() => el.remove(), 220);
  }, ms || 2200);
}

export function closeModal() {
  if (modalLayer) {
    const layer = modalLayer;
    const cb = modalOnClose;
    const prev = modalPrevFocus;
    modalLayer = null;
    modalOnClose = null;
    modalPrevFocus = null;
    unlockPageScroll();
    layer.remove();
    if (prev && document.contains(prev) && typeof prev.focus === 'function') {
      try { prev.focus({ preventScroll: true }); } catch (e) { /* 旧浏览器忽略焦点恢复 */ }
    }
    if (typeof cb === 'function') {
      try { cb(); } catch (e) { /* 关闭回调失败不影响浮层移除 */ }
    }
  }
}

export function openModal(opts) {
  const o = opts || {};
  closeModal();
  lockPageScroll();
  modalPrevFocus = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
  const layer = document.createElement('div');
  layer.className = 'st-modal-layer';
  // 对话框必须有可访问名称：用标题 h3 作为 aria-labelledby，读屏才会播报「对话框 · 标题」而不是只念「对话框」
  const titleId = 'st-modal-title-' + (++modalSeq);
  layer.innerHTML =
    '<div class="st-modal ' + (o.wide ? 'wide' : '') + (o.xwide ? ' xwide' : '') + '" role="dialog" aria-modal="true" aria-labelledby="' + titleId + '" tabindex="-1">' +
      '<div class="st-modal-head"><h3 id="' + titleId + '">' + escapeHtml(o.title || '') + '</h3>' +
        '<button class="icon-btn" data-modal-close type="button" aria-label="关闭">' + icon('close') + '</button></div>' +
      '<div class="st-modal-body">' + (o.body || '') + '</div>' +
      (o.foot ? '<div class="st-modal-foot">' + o.foot + '</div>' : '') +
    '</div>';
  document.body.appendChild(layer);
  modalLayer = layer;
  modalOnClose = typeof o.onClose === 'function' ? o.onClose : null;
  layer.addEventListener('click', (e) => {
    if (e.target === layer || e.target.closest('[data-modal-close]')) closeModal();
  });
  // 键盘焦点锁在弹窗内：Tab / Shift+Tab 不会跑到遮罩后的页面上
  layer.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const modal = layer.querySelector('.st-modal');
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
  });
  const modal = layer.querySelector('.st-modal');
  // 可选的首选焦点：确认框等有明确主操作的弹窗直接把焦点放到按钮上，键盘用户不用先 Tab 过关闭按钮
  const preferred = o.initialFocus ? modal.querySelector(o.initialFocus) : null;
  const focusTarget = preferred || modal;
  if (focusTarget && typeof focusTarget.focus === 'function') {
    try { focusTarget.focus({ preventScroll: true }); } catch (e) { /* 忽略老环境参数差异 */ }
  }
  if (typeof o.onMount === 'function') o.onMount(modal, closeModal);
  return layer;
}

export function confirmDialog(opts) {
  const o = opts || {};
  return new Promise((resolve) => {
    let settled = false;
    openModal({
      title: o.title || '确认操作',
      // 危险操作默认聚焦「取消」，普通操作默认聚焦主按钮；按 Enter 即可完成最常用选择，又不会误删数据
      initialFocus: o.danger ? '[data-act="no"]' : '[data-act="yes"]',
      body: '<p style="font-size:14px;line-height:1.65;color:var(--ink-2)">' + (o.html || escapeHtml(o.message || '')) + '</p>',
      foot: '<button class="btn ghost" data-act="no" type="button">' + escapeHtml(o.cancelText || '取消') + '</button>' +
        '<button class="btn ' + (o.danger ? 'danger' : 'primary') + '" data-act="yes" type="button">' + escapeHtml(o.confirmText || '确定') + '</button>',
      // 点 ×、遮罩或按 Esc 也必须结束等待，不能让调用方永远挂起
      onClose() {
        if (settled) return;
        settled = true;
        resolve(false);
      },
      onMount(modal, close) {
        modal.querySelector('[data-act="no"]').addEventListener('click', () => {
          if (settled) return;
          settled = true; close(); resolve(false);
        });
        modal.querySelector('[data-act="yes"]').addEventListener('click', () => {
          if (settled) return;
          settled = true; close(); resolve(true);
        });
      }
    });
  });
}

export function downloadText(filename, text, mime) {
  const blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

export function emptyBlock(ic, title, text, actionHtml) {
  return '<div class="empty"><div class="empty-ic">' + icon(ic || 'note', 'lg') + '</div><b>' + escapeHtml(title) + '</b>' +
    '<p>' + escapeHtml(text || '') + '</p>' + (actionHtml || '') + '</div>';
}

export function statusChip(st) {
  const map = {
    new: ['gray', '未练习'], wrong: ['red', '又错了'], due: ['amber', '待复习'], mastered: ['green', '已掌握']
  };
  const m = map[st] || map.new;
  return '<span class="chip ' + m[0] + '">' + m[1] + '</span>';
}

export function normalizeTheme(theme) {
  if (theme === 'dark') return 'dark';
  if (theme === 'system') {
    return (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
  }
  return 'light';
}

function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mixHex(hex, target, ratio) {
  const a = hexToRgb(hex), b = hexToRgb(target);
  if (!a || !b) return hex;
  const t = Math.max(0, Math.min(1, ratio));
  const mix = (i) => Math.round(a[i] + (b[i] - a[i]) * t);
  return '#' + [mix(0), mix(1), mix(2)].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
}

export function applyTheme(theme, reduceMotion, prefs) {
  const resolved = normalizeTheme(theme);
  const root = document.documentElement;
  root.setAttribute('data-theme', resolved);
  // head 里的 boot-reduce 只负责首屏防闪；运行后交给 body.reduce-motion，才能即时关闭
  root.classList.remove('boot-reduce');
  document.body.classList.toggle('reduce-motion', !!reduceMotion);
  // 个性化设置：只在开启相关偏好时改 CSS 变量/根属性，默认值与旧版视觉完全一致
  if (prefs && typeof prefs === 'object') {
    const accents = ['indigo', 'teal', 'rose', 'amber', 'violet', 'slate'];
    const customHex = /^#[0-9A-Fa-f]{6}$/.test(String(prefs.accentCustom || '')) ? String(prefs.accentCustom).toUpperCase() : '';
    const useCustom = prefs.accentColor === 'custom' && !!customHex;
    root.setAttribute('data-accent', useCustom ? 'custom' : (accents.indexOf(prefs.accentColor) >= 0 ? prefs.accentColor : 'indigo'));
    if (useCustom) {
      // 浅色用原色 + 加深/浅底；深色把主色提亮，避免色盘选深蓝/深红后在暗底上看不清
      const vars = resolved === 'dark'
        ? { accent: mixHex(customHex, '#FFFFFF', 0.38), strong: mixHex(customHex, '#FFFFFF', 0.6), soft: mixHex(customHex, '#0D0F14', 0.78) }
        : { accent: customHex, strong: mixHex(customHex, '#000000', 0.18), soft: mixHex(customHex, '#FFFFFF', 0.88) };
      root.style.setProperty('--accent', vars.accent);
      root.style.setProperty('--accent-strong', vars.strong);
      root.style.setProperty('--accent-soft', vars.soft);
    } else {
      root.style.removeProperty('--accent');
      root.style.removeProperty('--accent-strong');
      root.style.removeProperty('--accent-soft');
    }
    root.setAttribute('data-corners', prefs.cornerStyle === 'soft' || prefs.cornerStyle === 'sharp' ? prefs.cornerStyle : 'standard');
    root.setAttribute('data-density', prefs.uiDensity === 'compact' ? 'compact' : 'comfortable');
    root.setAttribute('data-font', prefs.fontStyle === 'serif' ? 'serif' : 'system');
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', resolved === 'dark' ? '#0D0F14' : '#F4F6F9');
}

// 沉浸考场：开始测试时把整页切到浏览器全屏（不支持或被拒绝时仍由 CSS 的 st-testing 全宽布局兜底）。
// 只在进入/离开考场时调用；用户中途按 Esc 退出全屏后，不会在下一题又强行抢回全屏。
export function enterExamFullscreen() {
  if (document.fullscreenElement || document.webkitFullscreenElement) return;
  const el = document.documentElement;
  const req = el && (el.requestFullscreen || el.webkitRequestFullscreen);
  if (!req) return;
  try {
    const ret = req.call(el, { navigationUI: 'hide' });
    if (ret && typeof ret.catch === 'function') ret.catch(() => {});
  } catch (e) { /* ignore */ }
}

export function exitExamFullscreen() {
  if (!document.fullscreenElement && !document.webkitFullscreenElement) return;
  const exit = document.exitFullscreen || document.webkitExitFullscreen;
  if (!exit) return;
  try {
    const ret = exit.call(document);
    if (ret && typeof ret.catch === 'function') ret.catch(() => {});
  } catch (e) { /* ignore */ }
}

export function simpleDonut(segments, opts) {
  const o = opts || {};
  const total = segments.reduce((a, s) => a + (s.value || 0), 0);
  const size = o.size || 148;
  const r = o.radius || 54;
  const c = 2 * Math.PI * r;
  let acc = 0;
  const bg = '<circle cx="' + (size / 2) + '" cy="' + (size / 2) + '" r="' + r + '" fill="none" stroke="var(--surface-3)" stroke-width="' + (o.width || 16) + '"/>';
  const arcs = total ? segments.map((s) => {
    const frac = (s.value || 0) / total;
    const dash = frac * c;
    const el = '<circle cx="' + (size / 2) + '" cy="' + (size / 2) + '" r="' + r + '" fill="none" stroke="' + s.color + '" stroke-width="' + (o.width || 16) + '" stroke-dasharray="' + dash + ' ' + (c - dash) + '" stroke-dashoffset="' + (-acc) + '" transform="rotate(-90 ' + (size / 2) + ' ' + (size / 2) + ')" stroke-linecap="butt"/>';
    acc += dash;
    return el;
  }).join('') : '';
  return '<svg class="donut-svg" width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '" aria-hidden="true">' + bg + arcs +
    (o.centerTop != null ? '<text x="50%" y="47%" text-anchor="middle" font-size="' + (o.centerSize || 26) + '" font-weight="750" fill="var(--ink)">' + escapeHtml(o.centerTop) + '</text>' : '') +
    (o.centerBottom ? '<text x="50%" y="63%" text-anchor="middle" font-size="11" fill="var(--muted)">' + escapeHtml(o.centerBottom) + '</text>' : '') + '</svg>';
}