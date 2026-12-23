// Cuoti Studio · 通用 UI helpers
import { escapeHtml } from './store.js';
import { icon } from './icons.js';

let modalLayer = null;
let modalOnClose = null;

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
    modalLayer = null;
    modalOnClose = null;
    layer.remove();
    if (typeof cb === 'function') {
      try { cb(); } catch (e) { /* 关闭回调失败不影响浮层移除 */ }
    }
  }
}

export function openModal(opts) {
  const o = opts || {};
  closeModal();
  const layer = document.createElement('div');
  layer.className = 'st-modal-layer';
  layer.innerHTML =
    '<div class="st-modal ' + (o.wide ? 'wide' : '') + (o.xwide ? ' xwide' : '') + '" role="dialog" aria-modal="true">' +
      '<div class="st-modal-head"><h3>' + escapeHtml(o.title || '') + '</h3>' +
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
  if (typeof o.onMount === 'function') o.onMount(layer.querySelector('.st-modal'), closeModal);
  return layer;
}

export function confirmDialog(opts) {
  const o = opts || {};
  return new Promise((resolve) => {
    let settled = false;
    openModal({
      title: o.title || '确认操作',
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

export function pct(n, d) {
  if (!d) return 0;
  return Math.round((n / d) * 100);
}

export function clamp(n, a, b) {
  return Math.max(a, Math.min(b, n));
}

export function btn(attrs, label, cls, ic) {
  return '<button class="' + (cls || 'btn') + '" ' + (attrs || '') + ' type="button">' + (ic ? icon(ic) : '') + '<span>' + label + '</span></button>';
}

export function emptyBlock(ic, title, text, actionHtml) {
  return '<div class="empty"><div class="empty-ic">' + icon(ic || 'note', 'lg') + '</div><b>' + escapeHtml(title) + '</b>' +
    '<p>' + escapeHtml(text || '') + '</p>' + (actionHtml || '') + '</div>';
}

export function modeChip(mode) {
  return mode === 'read'
    ? '<span class="chip blue">阅读</span>'
    : '<span class="chip accent">数学</span>';
}

export function statusChip(st) {
  const map = {
    new: ['gray', '未练习'], wrong: ['red', '又错了'], due: ['amber', '待复习'], mastered: ['green', '已掌握']
  };
  const m = map[st] || map.new;
  return '<span class="chip ' + m[0] + '">' + m[1] + '</span>';
}

export function boardTone(tone) {
  return ['ink', 'amber', 'red', 'blue', 'green', 'violet', 'gray'].indexOf(tone) >= 0 ? tone : 'tone-0';
}

export function normalizeTheme(theme) {
  if (theme === 'dark') return 'dark';
  if (theme === 'system') {
    return (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
  }
  return 'light';
}

export function applyTheme(theme, reduceMotion) {
  const resolved = normalizeTheme(theme);
  document.documentElement.setAttribute('data-theme', resolved);
  // head 里的 boot-reduce 只负责首屏防闪；运行后交给 body.reduce-motion，才能即时关闭
  document.documentElement.classList.remove('boot-reduce');
  document.body.classList.toggle('reduce-motion', !!reduceMotion);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', resolved === 'dark' ? '#161513' : '#f5f2ec');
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