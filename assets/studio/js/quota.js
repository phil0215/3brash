// 三把刷 · 每人 500 MB 空间配额与分级通知
// 纯地基模块：不依赖云 SDK，不改动任何用户数据；只读取体积、渲染口径与发出提醒。
// 用量口径 = 完整备份 JSON 的 UTF-8 字节数（与云端 sync_state.payload 一致，中文与图片按真实字节计）。
// 颜色分档：100–250 MB 蓝、251–350 MB 黄、351–500 MB 红（<100 MB 为安全色）。
// 通知档位：≥400 MB 提醒、≥450 MB 预警、≥470 MB 警告；每档首次跨越触发一次，跌回 400 以下重新武装。

export const QUOTA_MB = 500;
const MB = 1024 * 1024;
const STATE_KEY = 'cuoti:quota:alert:v1';
const NOTICES_KEY = 'cuoti:quota:notices:v1';
const MAX_NOTICES = 20;
const LEVEL_RANK = { none: 0, remind: 1, warn: 2, danger: 3 };

export function utf8Bytes(value) {
  if (value == null) return 0;
  const str = typeof value === 'string' ? value : JSON.stringify(value);
  if (!str) return 0;
  try {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str).length;
  } catch (e) { /* 回退 Blob */ }
  try {
    if (typeof Blob !== 'undefined') return new Blob([str]).size;
  } catch (e) { /* 回退字符估算 */ }
  return str.length;
}

export function mbOf(bytes) {
  return Math.max(0, (Number(bytes) || 0) / MB);
}

export function bandOf(mb) {
  const v = Number(mb) || 0;
  if (v >= 351) return { key: 'red', cls: 'is-red', label: '已接近上限' };
  if (v >= 251) return { key: 'yellow', cls: 'is-yellow', label: '空间偏多' };
  if (v >= 100) return { key: 'blue', cls: 'is-blue', label: '正常' };
  return { key: 'safe', cls: 'is-safe', label: '空间充足' };
}

export function alertLevelOf(mb) {
  const v = Number(mb) || 0;
  if (v >= 470) return 'danger';
  if (v >= 450) return 'warn';
  if (v >= 400) return 'remind';
  return 'none';
}

export function messageFor(level, mb) {
  const v = (Number(mb) || 0).toFixed(1);
  if (level === 'danger') return '云空间已用 ' + v + ' MB / 500 MB，已进入 470–500 MB 警告区间，请尽快导出完整备份并清理不再需要的错题与图片。';
  if (level === 'warn') return '云空间已用 ' + v + ' MB / 500 MB，即将接近 500 MB 上限，建议现在导出备份并整理。';
  if (level === 'remind') return '云空间已用 ' + v + ' MB / 500 MB，建议适时清理不再需要的错题与图片，避免后续无法同步。';
  return '';
}

export function titleFor(level) {
  if (level === 'danger') return '空间警告';
  if (level === 'warn') return '空间预警';
  if (level === 'remind') return '空间提醒';
  return '';
}

export function readAlertState() {
  try {
    const o = JSON.parse(localStorage.getItem(STATE_KEY) || 'null');
    if (!o || typeof o !== 'object') return { highest: 'none', lastAt: 0 };
    return { highest: LEVEL_RANK[o.highest] ? o.highest : 'none', lastAt: Number(o.lastAt) || 0 };
  } catch (e) { return { highest: 'none', lastAt: 0 }; }
}

function writeAlertState(state) {
  try { localStorage.setItem(STATE_KEY, JSON.stringify(state)); } catch (e) { /* 忽略 */ }
}

export function readNotices() {
  try {
    const a = JSON.parse(localStorage.getItem(NOTICES_KEY) || '[]');
    return Array.isArray(a) ? a.slice(0, MAX_NOTICES) : [];
  } catch (e) { return []; }
}

function addNotice(n) {
  try {
    const list = readNotices();
    list.unshift(n);
    localStorage.setItem(NOTICES_KEY, JSON.stringify(list.slice(0, MAX_NOTICES)));
  } catch (e) { /* 忽略 */ }
}

// 返回本次是否触发了新档位提醒；opts = { phone, queueSms }
// queueSms(info) 由云同步模块注入，负责写入云端通知留档表；前端绝不谎报「短信已发送」。
export function evaluateQuota(mb, opts) {
  const v = Number(mb) || 0;
  const level = alertLevelOf(v);
  const st = readAlertState();
  // 跌回 400 MB 以下后重新武装，下次再涨上来仍会按档提醒
  if (level === 'none') {
    if (st.highest !== 'none') writeAlertState({ highest: 'none', lastAt: st.lastAt });
    return { level, band: bandOf(v), triggered: false };
  }
  if (LEVEL_RANK[level] <= LEVEL_RANK[st.highest]) {
    return { level, band: bandOf(v), triggered: false };
  }
  const info = { level, mb: v, title: titleFor(level), message: messageFor(level, v), phone: (opts && opts.phone) || '', at: Date.now() };
  writeAlertState({ highest: level, lastAt: info.at });
  addNotice({ level, mb: Number(v.toFixed(1)), title: info.title, message: info.message, at: info.at });
  try {
    document.dispatchEvent(new CustomEvent('cuoti:quota-alert', { detail: info }));
  } catch (e) { /* 非浏览器环境忽略 */ }
  if (opts && typeof opts.queueSms === 'function') {
    try { Promise.resolve(opts.queueSms(info)).catch(() => {}); } catch (e) { /* 不影响主流程 */ }
  }
  return { level, band: bandOf(v), triggered: true, info };
}

export function quotaLabel(mb) {
  const v = (Number(mb) || 0).toFixed(1);
  return v + ' MB / ' + QUOTA_MB + ' MB';
}
