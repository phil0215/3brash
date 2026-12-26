// 三把刷 · 每账户 500 MB 云端备份额度、颜色分档、分级通知与超限宽限
// 纯地基模块：不依赖云 SDK，不改动任何用户数据；只读取体积、渲染口径、发出提醒与计算裁剪方案。
// 用量口径 = 完整备份 JSON 的 UTF-8 字节数（与云端 sync_state.payload 一致，中文与图片按真实字节计）。
// 颜色分档：100–200 MB 蓝、200–300 MB 绿、300–400 MB 黄、400–500 MB 红（<100 MB 为安全色）。
// 通知档位：≥450 MB 提醒（内存不多、推荐升级）、≥500 MB 警告、≥550 MB 超限警告并启动 7 天宽限。
// 超限规则：最多允许超出到 550 MB；持续满 7 天且未清理/导出/扩容，则警告后清除多余的约 50 MB（回到 500 MB 内）。

export const QUOTA_MB = 500;
export const OVER_MB = 550;
export const GRACE_DAYS = 7;
export const GRACE_MS = GRACE_DAYS * 24 * 60 * 60 * 1000;
const MB = 1024 * 1024;
const STATE_KEY = 'cuoti:quota:alert:v1';
const OVER_KEY = 'cuoti:quota:over:v1';
const NOTICES_KEY = 'cuoti:quota:notices:v1';
const MAX_NOTICES = 20;
const LEVEL_RANK = { none: 0, remind: 1, warn: 2, danger: 3, over: 4 };

function strUtf8Bytes(s) {
  if (!s) return 0;
  try { if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s).length; } catch (e) { /* 回退 */ }
  try { if (typeof Blob !== 'undefined') return new Blob([s]).size; } catch (e) { /* 回退 */ }
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xD800 && c <= 0xDBFF) { n += 4; i++; }
    else n += 3;
  }
  return n;
}

// 与 JSON.stringify(value) 的 UTF-8 字节数完全一致，但不生成整份巨型字符串：
// 550 MB 级备份若一次性 JSON.stringify，会触发 V8 单串长度上限而抛错，导致超限检查失效。
export function utf8Bytes(value) {
  if (value == null) return 0;
  if (typeof value === 'string') return strUtf8Bytes(value);
  const walk = (v) => {
    if (v == null) return 4; // null
    const t = typeof v;
    if (t === 'string') return strUtf8Bytes(JSON.stringify(v));
    if (t === 'number' || t === 'boolean' || t === 'bigint') return String(v).length;
    if (t === 'undefined' || t === 'function') return 4; // 数组中的 undefined 序列化为 null
    if (Array.isArray(v)) {
      let n = 2;
      for (let i = 0; i < v.length; i++) { if (i) n += 1; n += walk(v[i]); }
      return n;
    }
    if (t === 'object') {
      let n = 2, first = true;
      for (const k of Object.keys(v)) {
        const val = v[k];
        if (val === undefined || typeof val === 'function') continue;
        if (!first) n += 1;
        first = false;
        n += strUtf8Bytes(JSON.stringify(String(k))) + 1 + walk(val);
      }
      return n;
    }
    return 0;
  };
  return walk(value);
}

export function mbOf(bytes) {
  return Math.max(0, (Number(bytes) || 0) / MB);
}

// 颜色分档：100–200 蓝、200–300 绿、300–400 黄、400 及以上红（含 400–500 与 500–550 超限）
export function bandOf(mb) {
  const v = Number(mb) || 0;
  if (v >= 400) return { key: 'red', cls: 'is-red', label: '已达上限' };
  if (v >= 300) return { key: 'yellow', cls: 'is-yellow', label: '空间偏多' };
  if (v >= 200) return { key: 'green', cls: 'is-green', label: '正常' };
  if (v >= 100) return { key: 'blue', cls: 'is-blue', label: '正常' };
  return { key: 'safe', cls: 'is-safe', label: '空间充足' };
}

// 通知档位：450 提醒（内存不多、推荐升级）、500 警告、550 超限警告；跌回 450 以下重新武装
export function alertLevelOf(mb) {
  const v = Number(mb) || 0;
  if (v >= OVER_MB) return 'over';
  if (v >= QUOTA_MB) return 'danger';
  if (v >= 450) return 'warn';
  return 'none';
}

export function titleFor(level) {
  if (level === 'over') return '超限警告';
  if (level === 'danger') return '空间警告';
  if (level === 'warn') return '空间提醒';
  return '';
}

export function messageFor(level, mb) {
  const v = (Number(mb) || 0).toFixed(1);
  if (level === 'over') return '云空间已用 ' + v + ' MB，已超过 500 MB 上限并达到 550 MB 缓冲上限。请在 7 天内清理错题与图片、导出完整备份或申请扩容，否则 7 天后将发出警告并清除多出的约 50 MB。';
  if (level === 'danger') return '云空间已用 ' + v + ' MB / 500 MB，已达上限警告！请立即清理、导出备份或申请扩容；最多可临时超出到 550 MB。';
  if (level === 'warn') return '云空间已用 ' + v + ' MB / 500 MB，内存不太多了，建议尽快清理不再需要的错题与图片，或申请扩容升级空间。';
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

// 超限宽限状态：since 为首次达到 550 MB 的时间戳；导出/申请扩容/降回 550 以下都会清空 since。
export function readOverState() {
  try {
    const o = JSON.parse(localStorage.getItem(OVER_KEY) || 'null');
    if (!o || typeof o !== 'object') return { since: 0, lastTrimAt: 0, lastTrimMb: 0, lastTrimDetail: null, cancelReason: '', cancelAt: 0 };
    return {
      since: Number(o.since) || 0,
      lastTrimAt: Number(o.lastTrimAt) || 0,
      lastTrimMb: Number(o.lastTrimMb) || 0,
      lastTrimDetail: o.lastTrimDetail || null,
      cancelReason: String(o.cancelReason || ''),
      cancelAt: Number(o.cancelAt) || 0,
    };
  } catch (e) { return { since: 0, lastTrimAt: 0, lastTrimMb: 0, lastTrimDetail: null, cancelReason: '', cancelAt: 0 }; }
}

export function writeOverState(state) {
  try { localStorage.setItem(OVER_KEY, JSON.stringify(state)); } catch (e) { /* 忽略 */ }
}

// 计算 550 MB 超限后的 7 天宽限状态；不改动任何用户数据，只读写宽限状态键。
// 返回 { over, started, due, daysLeft, since, msLeft }
export function evaluateOverLimit(mb, now) {
  const v = Number(mb) || 0;
  const t = Number(now) || Date.now();
  const st = readOverState();
  if (v < OVER_MB) {
    if (st.since) writeOverState(Object.assign({}, st, { since: 0 }));
    return { over: false, started: false, due: false, daysLeft: 0, since: 0, msLeft: 0 };
  }
  let since = st.since;
  let started = false;
  if (!since) {
    since = t;
    writeOverState(Object.assign({}, st, { since, cancelReason: '', cancelAt: 0 }));
    started = true;
  }
  const msLeft = Math.max(0, GRACE_MS - (t - since));
  return { over: true, started, due: msLeft <= 0, daysLeft: Math.ceil(msLeft / (24 * 60 * 60 * 1000)), since, msLeft };
}

// 用户在宽限期内完成清理 / 导出 / 申请扩容时取消倒计时
export function cancelOverLimit(reason) {
  const st = readOverState();
  writeOverState(Object.assign({}, st, { since: 0, cancelReason: String(reason || ''), cancelAt: Date.now() }));
}

export function markOverLimitTrim(result) {
  const st = readOverState();
  const next = Object.assign({}, st, {
    since: 0,
    lastTrimAt: Date.now(),
    lastTrimMb: Number((Number(result && result.mb) || 0).toFixed(1)),
    lastTrimDetail: (result && result.detail) || null,
  });
  writeOverState(next);
  return next;
}

// 返回本次是否触发了新档位提醒；opts = { phone, queueSms }
// queueSms(info) 由云同步模块注入，负责写入云端通知留档表；前端绝不谎报「短信/邮件已送达」。
export function evaluateQuota(mb, opts) {
  const v = Number(mb) || 0;
  const level = alertLevelOf(v);
  const st = readAlertState();
  // 跌回 450 MB 以下后重新武装，下次再涨上来仍会按档提醒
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

// 纯函数：从完整备份里裁剪掉多余的约 50 MB，返回裁剪后的备份与明细。
// 优先级（尽量保护学习数据）：练习历史 → 回收站 → 错题里的 base64 图片附件；
// 绝不删除错题卡本体、题目文字、错因、文件夹、复习进度、设置与账号资料。
// 仅用于「超过 550 MB 且警告满 7 天仍未处理」的超限兜底，绝不在普通版本更新中调用。
export function trimBackupToLimit(payload, targetBytes) {
  const out = JSON.parse(JSON.stringify(payload || {}));
  const target = Number(targetBytes) || QUOTA_MB * MB;
  const detail = { history: 0, satHistory: 0, readingHistory: 0, vocabHistory: 0, trash: 0, imageItems: 0, images: 0 };
  // 用增量估算避免每裁一张图就全量 JSON.stringify 550 MB（会卡死主线程）；最后再精算一次。
  let cur = utf8Bytes(out);

  const trimList = (obj, key, keep) => {
    const arr = obj && Array.isArray(obj[key]) ? obj[key] : null;
    if (!arr || arr.length <= keep) return;
    const sorted = arr.slice().sort((a, b) => (Number(b && (b.finishedAt || b.at)) || 0) - (Number(a && (a.finishedAt || a.at)) || 0));
    const cut = sorted.slice(keep);
    cur = Math.max(0, cur - utf8Bytes(cut));
    obj[key] = sorted.slice(0, keep);
    detail[key] = cut.length;
  };

  if (cur > target) {
    trimList(out.studio, 'history', 20);
    trimList(out.studio, 'satHistory', 20);
    trimList(out.studio, 'readingHistory', 20);
    trimList(out.studio, 'vocabHistory', 20);
  }
  if (cur > target && out.lib && Array.isArray(out.lib.trash) && out.lib.trash.length) {
    cur = Math.max(0, cur - utf8Bytes(out.lib.trash));
    detail.trash = out.lib.trash.length;
    out.lib.trash = [];
  }
  const IMG_KEYS = ['draft', 'blank', 'board', 'solution', 'solution2'];
  if (cur > target && out.lib && Array.isArray(out.lib.items)) {
    // 按最旧错题优先剥离图片附件，题目/答案/错因文字一律保留
    const items = out.lib.items.slice().sort((a, b) => (Number(a && a.updatedAt) || 0) - (Number(b && b.updatedAt) || 0));
    for (const item of items) {
      if (cur <= target) break;
      const cards = item && item.data && Array.isArray(item.data.cards) ? item.data.cards : [];
      let hit = false;
      for (const card of cards) {
        const images = card && card.images;
        if (!images || typeof images !== 'object') continue;
        for (const k of IMG_KEYS) {
          if (!Array.isArray(images[k])) continue;
          for (let i = 0; i < images[k].length; i++) {
            const src = images[k][i];
            if (typeof src === 'string' && /^data:image\//i.test(src)) {
              cur = Math.max(0, cur - utf8Bytes(src) + 2);
              images[k][i] = '';
              detail.images++;
              hit = true;
              if (cur <= target) break;
            }
          }
          if (cur <= target) break;
        }
        if (cur <= target) break;
      }
      if (hit) detail.imageItems++;
    }
  }
  const finalBytes = utf8Bytes(out);
  return { payload: out, removedBytes: Math.max(0, utf8Bytes(payload) - finalBytes), finalBytes, detail };
}
