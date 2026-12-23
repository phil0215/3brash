// Cuoti Studio · 数据层
// 只读错题本（IndexedDB `cuoti` / kv + localStorage，旧版与 Studio 共用）并兼容其数据；
// 练习进度、会话、历史、设置都存在独立的 `cuoti:studio:*` 命名空间里。

export const DAY = 86400000;
export const KEYS = {
  progress: 'cuoti:studio:progress:v1',
  history: 'cuoti:studio:history:v1',
  session: 'cuoti:studio:session:v1',
  settings: 'cuoti:studio:settings:v1',
  ui: 'cuoti:studio:ui:v1'
};

export const INTERVALS = [1, 3, 7, 14, 30, 60, 120];
export const SOURCE_LABELS = {
  real: '真题模考', train: '专训题', high: '高频题', td: 'TD', paper: '卷子', other: '其他'
};
export const CAUSE_ORDER = ['读题/漏信息', '计算错误', '没思路', '知识点不清', '粗心', '时间不够'];

export const DEFAULT_SETTINGS = {
  dailyGoal: 10,
  sessionSize: 20,
  shuffle: false,
  showTimer: true,
  autoNext: false,
  fontScale: 1,
  keyboard: true,
  theme: 'light',
  reduceMotion: false
};

// ---------- localStorage helpers ----------
export function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return clone(fallback);
    const val = JSON.parse(raw);
    return val == null ? clone(fallback) : val;
  } catch (e) {
    return clone(fallback);
  }
}

export function saveJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (e) {
    return false;
  }
}

export function clone(v) {
  return JSON.parse(JSON.stringify(v));
}

export function uid(prefix) {
  return (prefix || 's') + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
}

export function escapeHtml(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function fmtDate(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

export function fmtDateTime(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return fmtDate(ts) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}

export function dayKey(ts) {
  return fmtDate(ts);
}

export function fmtDuration(ms) {
  const total = Math.max(0, Math.round((ms || 0) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return h + ' 小时 ' + m + ' 分';
  if (m > 0) return m + ' 分 ' + s + ' 秒';
  return s + ' 秒';
}

export function fmtClock(ms) {
  const total = Math.max(0, Math.floor((ms || 0) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const p = (n) => String(n).padStart(2, '0');
  return h > 0 ? h + ':' + p(m) + ':' + p(s) : p(m) + ':' + p(s);
}

export function fmtRelative(ts) {
  if (!ts) return '—';
  const diff = Date.now() - ts;
  if (diff < 60000) return '刚刚';
  if (diff < 3600000) return Math.max(1, Math.round(diff / 60000)) + ' 分钟前';
  if (diff < DAY) return Math.round(diff / 3600000) + ' 小时前';
  if (diff < 7 * DAY) return Math.round(diff / DAY) + ' 天前';
  return fmtDate(ts);
}

// ---------- IndexedDB (old Cuoti store, read only) ----------
let dbPromise = null;
export function openCuotiDB() {
  if (dbPromise) return dbPromise;
  const p = new Promise((resolve, reject) => {
    if (!window.indexedDB) { reject(new Error('no-indexeddb')); return; }
    let req;
    try { req = indexedDB.open('cuoti', 1); } catch (e) { reject(e); return; }
    req.onupgradeneeded = () => {
      try {
        const db = req.result;
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      } catch (e) { /* ignore */ }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('idb-open-failed'));
  });
  dbPromise = p;
  // 失败不永久缓存：浏览器稍后恢复存储权限时，重新读取数据还能重试
  p.catch(() => { if (dbPromise === p) dbPromise = null; });
  return p;
}

function idbGet(db, key) {
  return new Promise((resolve, reject) => {
    try {
      const rq = db.transaction('kv', 'readonly').objectStore('kv').get(key);
      rq.onsuccess = () => resolve(rq.result);
      rq.onerror = () => reject(rq.error || new Error('idb-get-failed'));
    } catch (e) { reject(e); }
  });
}

function idbKeys(db) {
  return new Promise((resolve) => {
    try {
      const rq = db.transaction('kv', 'readonly').objectStore('kv').getAllKeys();
      rq.onsuccess = () => resolve(Array.isArray(rq.result) ? rq.result : []);
      rq.onerror = () => resolve([]);
    } catch (e) { resolve([]); }
  });
}

async function decodeKV(raw) {
  if (raw && typeof raw === 'object' && raw.t === '__gzblob' && raw.b) {
    if (typeof DecompressionStream !== 'function') return raw;
    try {
      const stream = new Blob([raw.b]).stream().pipeThrough(new DecompressionStream('gzip'));
      const text = await new Response(stream).text();
      return JSON.parse(text);
    } catch (e) { return raw; }
  }
  return raw;
}

export function readKV(db, key) {
  return idbGet(db, key).then(decodeKV);
}

// ---------- Folders ----------
export function loadFolders() {
  let raw = loadJSON('cuoti:folders:v1', []);
  if (raw && !Array.isArray(raw) && Array.isArray(raw.list)) raw = raw.list;
  const out = [
    { id: 'math', name: '数学错题本', color: '#9a5b3c', builtin: true },
    { id: 'read', name: '阅读错题本', color: '#486b8a', builtin: true }
  ];
  if (Array.isArray(raw)) {
    raw.forEach((f) => {
      if (!f) return;
      if (typeof f === 'string') { out.push({ id: f, name: f, color: '#6b7280' }); return; }
      const id = String(f.id || f.key || '').trim();
      if (!id || out.some((x) => x.id === id)) return;
      out.push({ id, name: String(f.name || f.title || id), color: String(f.color || '#6b7280') });
    });
  }
  return out;
}

// ---------- Normalize old cards ----------
function imgList(v) {
  if (!Array.isArray(v)) return [];
  const out = [];
  v.forEach((it) => {
    if (!it) return;
    if (typeof it === 'string') out.push(it);
    else if (typeof it === 'object' && typeof it.src === 'string') out.push(it.src);
  });
  return out.filter((s) => /^data:image\//i.test(s) || /^https?:/i.test(s) || /^blob:/i.test(s));
}

function normalizeImages(images) {
  const src = images && typeof images === 'object' ? images : {};
  const out = {};
  ['draft', 'blank', 'board', 'solution', 'solution2'].forEach((k) => {
    out[k] = imgList(src[k]);
  });
  return out;
}

export function cleanText(v) {
  return String(v == null ? '' : v).replace(/\u200b/g, '').trim();
}

// 错题详情/训练反馈统一字段顺序：数学/阅读共用同一套结构；
// 「考点翻译」和「人话」都占整行，保证「人话」始终紧贴在「考点翻译」正下方。
export function cardDetailFields(card, opts) {
  const c = card || {};
  const skip = new Set((opts && opts.skip) || []);
  const right = c.right && c.right !== c.answer ? c.right : '';
  const defs = [
    ['point', '考点', c.point, ''],
    ['answer', '参考答案', c.answer, ''],
    ['wrong', '怎么做错的', c.wrong, ''],
    ['improve', '如何改进', c.improve, ''],
    ['solution', '解析', c.solutionText, 'wide'],
    ['cod', 'COD', c.cod, 'wide'],
    ['trans', '考点翻译', c.trans, 'wide'],
    ['plain', '人话', c.plain, 'wide'],
    ['right', '正确选项', right, ''],
    ['wrongopt', '错误选项', c.wrongopt, ''],
    ['vocab', '生词', c.vocab, '']
  ];
  return defs
    .filter(([key, , val]) => !skip.has(key) && val)
    .map(([key, label, val, cls]) => ({ key, label, value: val, wide: cls === 'wide' }));
}

function cardHasContent(c) {
  const t = c.text || {};
  const keys = ['point', 'solution', 'solution2', 'improve', 'answer', 'wrong', 'cod', 'trans', 'plain', 'right', 'wrongopt', 'vocab', 'reasonOther'];
  if (keys.some((k) => cleanText(t[k]))) return true;
  if (cleanText(c.draft)) return true;
  if (Array.isArray(c.reasons) && c.reasons.length) return true;
  const imgs = c.images || {};
  for (const k of Object.keys(imgs)) if (Array.isArray(imgs[k]) && imgs[k].length) return true;
  if (c.ink && Object.keys(c.ink).some((k) => String(c.ink[k] || '').length > 200)) return true;
  return false;
}

export function normalizeCard(raw, doc, item, folders) {
  const mode = item.mode === 'read' ? 'read' : 'math';
  const txt = raw.text && typeof raw.text === 'object' ? raw.text : {};
  const docMeta = Object.assign({}, doc || {}, raw.doc || {});
  const images = normalizeImages(raw.images);
  const isRead = mode === 'read';
  const questionImages = isRead
    ? images.board.concat(images.blank)
    : images.draft.concat(images.blank);
  const solutionImages = isRead ? images.solution.slice() : images.solution.concat(images.solution2);
  const point = cleanText(txt.point);
  const wrong = cleanText(txt.wrong);
  const improve = cleanText(txt.improve);
  const right = cleanText(txt.right);
  const answer = cleanText(txt.answer) || (isRead ? right : '');
  const cod = cleanText(txt.cod);
  const solution = cleanText(txt.solution);
  const solution2 = cleanText(txt.solution2);
  const reasons = (Array.isArray(raw.reasons) ? raw.reasons : []).map(cleanText).filter(Boolean);
  const docTitle = cleanText(item.title) || cleanText(docMeta.paper) || '未命名错题本';
  const folderId = item.folder || (isRead ? 'read' : 'math');
  const folder = (folders || []).find((f) => f.id === folderId);
  const paper = cleanText(docMeta.paper);
  const topic = cleanText(docMeta.topic);
  const srcType = cleanText(docMeta.srcType) || cleanText(doc.srcType) || 'real';
  const promptBits = [];
  if (point) promptBits.push(point);
  else if (docTitle && docTitle !== '未命名错题本') promptBits.push(docTitle);
  const title = point || wrong || cod || docTitle || '错题卡';
  return {
    id: String(raw.id || uid('c')),
    docId: String(item.id || ''),
    mode,
    folderId,
    folderName: folder ? folder.name : (isRead ? '阅读错题本' : '数学错题本'),
    folderColor: folder ? folder.color : (isRead ? '#486b8a' : '#9a5b3c'),
    docTitle,
    paper,
    topic,
    skill: cleanText(docMeta.skill),
    level: cleanText(docMeta.level),
    srcType,
    srcLabel: SOURCE_LABELS[srcType] || srcType || '其他',
    year: cleanText(docMeta.year),
    month: cleanText(docMeta.month),
    unitNo: cleanText(docMeta.unitNo),
    title,
    point,
    wrong,
    improve,
    answer,
    cod,
    solution,
    solution2,
    trans: cleanText(txt.trans),
    plain: cleanText(txt.plain),
    right,
    wrongopt: cleanText(txt.wrongopt),
    vocab: cleanText(txt.vocab),
    solutionText: [solution, solution2].filter(Boolean).join('\n\n'),
    reasons,
    questionImages,
    solutionImages,
    allImages: images,
    solMode: raw.solMode || 'image',
    updatedAt: Number(item.updated || item.updatedAt || 0),
    createdAt: Number(item.created || item.createdAt || item.updated || 0),
    hasAnswer: !!answer,
    hasSolution: !!(solution || solution2 || solutionImages.length || improve || wrong)
  };
}

async function loadItemsFromDB(db) {
  let index = null;
  let meta = null;
  for (const key of ['idx:本机', 'lib:本机']) {
    try {
      const v = await readKV(db, key);
      if (v && Array.isArray(v.items)) {
        if (!meta) meta = v;
        // 索引为空数组时继续看下一个键，避免空壳索引挡住真正的错题清单
        if (v.items.length) { index = v; break; }
      }
    } catch (e) { /* continue */ }
  }
  let items = index ? index.items.slice() : [];
  const causes = (index && index.causes) || (meta && meta.causes) || null;
  if (!items.length) {
    try {
      const keys = await idbKeys(db);
      const libKeys = keys.filter((k) => typeof k === 'string' && k.indexOf('lib:') === 0 && k !== 'lib:本机');
      const loaded = await Promise.all(libKeys.map((k) => readKV(db, k).catch(() => null)));
      loaded.forEach((lib) => {
        if (lib && Array.isArray(lib.items)) items = items.concat(lib.items);
      });
    } catch (e) { /* ignore */ }
  }
  // de-dup by id
  const seen = new Set();
  items = items.filter((it) => {
    if (!it || !it.id || seen.has(it.id)) return false;
    seen.add(it.id);
    return true;
  });
  const docs = [];
  for (const item of items) {
    let data = item.data;
    if (!data) {
      try { data = await readKV(db, 'item:' + item.id); } catch (e) { data = null; }
    }
    if (!data || typeof data !== 'object' || !Array.isArray(data.cards)) continue;
    docs.push({
      id: String(item.id),
      title: cleanText(item.title) || cleanText(data.paper) || '未命名错题本',
      mode: item.mode === 'read' ? 'read' : 'math',
      folder: item.folder || (item.mode === 'read' ? 'read' : 'math'),
      tag: cleanText(item.tag),
      updatedAt: Number(item.updated || 0),
      createdAt: Number(item.created || item.updated || 0),
      causes: Array.isArray(item.cz) ? item.cz : [],
      data
    });
  }
  return { docs, causes, tpl: (index && index.tpl) || (meta && meta.tpl) || null };
}

export async function loadCuotiData() {
  const folders = loadFolders();
  let docs = [];
  let causes = null;
  let storageOk = false;
  let storageError = '';
  try {
    const db = await openCuotiDB();
    const res = await loadItemsFromDB(db);
    docs = res.docs;
    causes = res.causes;
    storageOk = true;
  } catch (e) {
    storageError = String(e && e.message || e || 'indexeddb unavailable');
  }
  const cards = [];
  const cleanDocs = [];
  docs.forEach((d) => {
    const items = [];
    (d.data.cards || []).forEach((raw, idx) => {
      if (!raw || !cardHasContent(raw)) return;
      const card = normalizeCard(raw, d.data, { id: d.id, title: d.title, mode: d.mode, folder: d.folder, tag: d.tag, updated: d.updatedAt, created: d.createdAt }, folders);
      card.order = idx;
      items.push(card);
      cards.push(card);
    });
    if (items.length) {
      cleanDocs.push({
        id: d.id, title: d.title, mode: d.mode, folder: d.folder,
        folderName: (folders.find((f) => f.id === d.folder) || {}).name || (d.mode === 'read' ? '阅读错题本' : '数学错题本'),
        updatedAt: d.updatedAt, createdAt: d.createdAt, cardCount: items.length,
        cards: items
      });
    }
  });
  // causes from saved library or derived from cards
  let causeDefs = null;
  if (causes && typeof causes === 'object' && !Array.isArray(causes)) {
    // old format may be object keyed by cause name; keep only keys
    const list = Object.keys(causes).filter(Boolean);
    if (list.length) causeDefs = list;
  }
  return {
    storageOk, storageError,
    folders,
    docs: cleanDocs,
    cards,
    causes: causeDefs,
    loadedAt: Date.now()
  };
}

// ---------- Progress & scheduler ----------
function toNonNegInt(v, max) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return 0;
  const out = Math.floor(n);
  return max != null ? Math.min(out, max) : out;
}

function toTimestamp(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function normalizeProgressCard(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  return {
    status: v.status === 'correct' || v.status === 'wrong' ? v.status : 'new',
    reps: toNonNegInt(v.reps, 30),
    lapses: toNonNegInt(v.lapses),
    streak: toNonNegInt(v.streak),
    interval: toNonNegInt(v.interval, 3650),
    dueAt: toTimestamp(v.dueAt),
    attempts: toNonNegInt(v.attempts),
    correct: toNonNegInt(v.correct),
    wrong: toNonNegInt(v.wrong),
    totalMs: toNonNegInt(v.totalMs),
    lastAt: toTimestamp(v.lastAt),
    lastGrade: v.lastGrade === 'correct' || v.lastGrade === 'wrong' ? v.lastGrade : ''
  };
}

// 统一收敛每道题的学习进度：坏备份/旧缓存里的字符串或对象不能让 attempts+1 变成字符串拼接、dueAt 变 Invalid Date
export function sanitizeProgress(raw) {
  const out = { version: 1, cards: {} };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !raw.cards ||
    typeof raw.cards !== 'object' || Array.isArray(raw.cards)) return out;
  Object.keys(raw.cards).forEach((id) => {
    if (!id || id === '__proto__' || id === 'prototype' || id === 'constructor') return;
    const card = normalizeProgressCard(raw.cards[id]);
    if (card) out.cards[id] = card;
  });
  return out;
}

export function loadProgress() {
  return sanitizeProgress(loadJSON(KEYS.progress, { version: 1, cards: {} }));
}

export function saveProgress(p) {
  return saveJSON(KEYS.progress, sanitizeProgress(p));
}

export function getCardProgress(progress, cardId) {
  return (progress && progress.cards && progress.cards[cardId]) || null;
}

export function applyGrade(prev, grade, now, durationMs) {
  const t = now || Date.now();
  const p = prev ? Object.assign({}, prev) : {
    status: 'new', reps: 0, lapses: 0, streak: 0, interval: 0, dueAt: 0,
    attempts: 0, correct: 0, wrong: 0, totalMs: 0, lastAt: 0, lastGrade: ''
  };
  p.attempts = (p.attempts || 0) + 1;
  p.totalMs = (p.totalMs || 0) + Math.max(0, Math.min(30 * 60 * 1000, durationMs || 0));
  p.lastAt = t;
  p.lastGrade = grade === 'correct' ? 'correct' : 'wrong';
  if (grade === 'correct') {
    p.correct = (p.correct || 0) + 1;
    p.status = 'correct';
    p.reps = Math.min((p.reps || 0) + 1, 30);
    p.streak = (p.streak || 0) + 1;
    p.interval = INTERVALS[Math.min(p.reps - 1, INTERVALS.length - 1)];
    p.dueAt = t + p.interval * DAY;
  } else {
    p.wrong = (p.wrong || 0) + 1;
    p.status = 'wrong';
    p.reps = 0;
    p.streak = 0;
    p.lapses = (p.lapses || 0) + 1;
    p.interval = 1;
    p.dueAt = t + DAY;
  }
  return p;
}

export function ensureProgressEntry(progress, cardId) {
  if (!progress.cards[cardId]) {
    progress.cards[cardId] = {
      status: 'new', reps: 0, lapses: 0, streak: 0, interval: 0, dueAt: 0,
      attempts: 0, correct: 0, wrong: 0, totalMs: 0, lastAt: 0, lastGrade: ''
    };
  }
  return progress.cards[cardId];
}

// 复习到期按自然日比较：到期日当天任意时刻即算到期，不能拖到答题时刻 +24h 才回队列
export function dueDayOnOrBefore(dueAt, now) {
  const t = now || Date.now();
  if (!dueAt) return true;
  return dayKey(dueAt) <= dayKey(t);
}

export function isDue(p, now) {
  const t = now || Date.now();
  if (!p || p.status === 'new' || !p.attempts) return true;
  // 答错/看解析后 applyGrade 会把 dueAt 设为次日；旧数据没有 dueAt 时仍按待重做处理
  if (p.status === 'wrong') return !p.dueAt || dueDayOnOrBefore(p.dueAt, t);
  return dueDayOnOrBefore(p.dueAt, t);
}

export function cardStatus(p, now) {
  const t = now || Date.now();
  if (!p || !p.attempts || p.status === 'new') return 'new';
  if (p.status === 'wrong') return 'wrong';
  if (dueDayOnOrBefore(p.dueAt, t)) return 'due';
  return 'mastered';
}

export function statusLabel(st) {
  return { new: '未练习', wrong: '又错了', due: '待复习', mastered: '已掌握' }[st] || '未练习';
}

// 正确率统一口径：答对 ÷ 已作答（答对 + 又错 + 待自评），未作答不计；
// 历史记录兼容：若三者都缺失，回退旧的 accuracy 字段。
export function recordAccuracy(rec) {
  if (!rec) return null;
  const c = toNonNegInt(rec.correct);
  const w = toNonNegInt(rec.wrong);
  const p = toNonNegInt(rec.pending);
  const answered = c + w + p;
  if (answered > 0) return Math.round((c / answered) * 100);
  if (rec.correct === undefined && rec.wrong === undefined && rec.pending === undefined) {
    if (rec.accuracy === null || rec.accuracy === undefined || rec.accuracy === '') return null;
    const old = Number(rec.accuracy);
    return Number.isFinite(old) ? Math.max(0, Math.min(100, Math.round(old))) : null;
  }
  return null;
}

// ---------- Settings / UI / Session / History ----------
function enumNumber(v, allowed, fallback) {
  let n;
  if (typeof v === 'number') n = v;
  else if (typeof v === 'string' && v.trim() !== '') n = Number(v);
  else return fallback;
  return Number.isFinite(n) && allowed.indexOf(n) >= 0 ? n : fallback;
}

// 统一收敛设置类型与枚举：坏备份/手工改 localStorage 不能让下拉框空白、字号 NaN 或主题失效。
export function sanitizeSettings(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const out = Object.assign({}, DEFAULT_SETTINGS);
  out.dailyGoal = enumNumber(src.dailyGoal, [5, 10, 15, 20, 30, 40, 60], DEFAULT_SETTINGS.dailyGoal);
  out.sessionSize = enumNumber(src.sessionSize, [10, 20, 30, 50, 0], DEFAULT_SETTINGS.sessionSize);
  out.shuffle = src.shuffle === true;
  out.showTimer = src.showTimer !== false;
  out.autoNext = src.autoNext === true;
  out.fontScale = enumNumber(src.fontScale, [0.9, 1, 1.15, 1.3], DEFAULT_SETTINGS.fontScale);
  out.keyboard = src.keyboard !== false;
  out.theme = (src.theme === 'dark' || src.theme === 'system') ? src.theme : 'light';
  out.reduceMotion = src.reduceMotion === true;
  return out;
}

export function loadSettings() {
  return sanitizeSettings(loadJSON(KEYS.settings, {}));
}
export function saveSettings(s) {
  return saveJSON(KEYS.settings, sanitizeSettings(s));
}
export function loadUI() {
  const raw = loadJSON(KEYS.ui, {});
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return {
    theme: (src.theme === 'dark' || src.theme === 'system') ? src.theme : 'light',
    sidebarCollapsed: src.sidebarCollapsed === true
  };
}
export function saveUI(u) {
  const src = u && typeof u === 'object' && !Array.isArray(u) ? u : {};
  return saveJSON(KEYS.ui, {
    theme: (src.theme === 'dark' || src.theme === 'system') ? src.theme : 'light',
    sidebarCollapsed: src.sidebarCollapsed === true
  });
}
export function loadActiveSession() {
  const s = loadJSON(KEYS.session, null);
  if (!s || !Array.isArray(s.questionIds) || !s.questionIds.length) return null;
  return s;
}
export function saveActiveSession(s) {
  return saveJSON(KEYS.session, s);
}
export function clearActiveSession() {
  try { localStorage.removeItem(KEYS.session); } catch (e) { /* ignore */ }
}
function sanitizeHistoryResult(r) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
  const grade = r.grade === 'correct' || r.grade === 'wrong' || r.grade === 'pending' || r.grade === 'blank' ? r.grade : 'blank';
  return {
    cardId: typeof r.cardId === 'string' ? r.cardId : '',
    title: typeof r.title === 'string' ? r.title : '',
    mode: typeof r.mode === 'string' ? r.mode : '',
    folderName: typeof r.folderName === 'string' ? r.folderName : '',
    answer: typeof r.answer === 'string' ? r.answer : '',
    reference: typeof r.reference === 'string' ? r.reference : '',
    grade,
    revealed: r.revealed === true,
    marked: r.marked === true,
    spentMs: toNonNegInt(r.spentMs),
    reasons: (Array.isArray(r.reasons) ? r.reasons : []).filter((x) => typeof x === 'string'),
    point: typeof r.point === 'string' ? r.point : ''
  };
}

export function sanitizeSessionRecord(r) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
  const out = {
    id: typeof r.id === 'string' ? r.id : '',
    boardId: typeof r.boardId === 'string' ? r.boardId : '',
    boardTitle: typeof r.boardTitle === 'string' ? r.boardTitle : '',
    boardSub: typeof r.boardSub === 'string' ? r.boardSub : '',
    boardKind: typeof r.boardKind === 'string' ? r.boardKind : '',
    startedAt: toTimestamp(r.startedAt),
    finishedAt: toTimestamp(r.finishedAt),
    durationMs: toNonNegInt(r.durationMs),
    total: toNonNegInt(r.total),
    blank: toNonNegInt(r.blank),
    marked: toNonNegInt(r.marked),
    updatedCards: toNonNegInt(r.updatedCards),
    partial: r.partial === true,
    results: (Array.isArray(r.results) ? r.results : []).map(sanitizeHistoryResult).filter(Boolean)
  };
  // 旧记录可能只有 accuracy 没有三项计数：保留缺省状态，让 recordAccuracy 能回退旧口径
  if (r.correct !== undefined || r.wrong !== undefined || r.pending !== undefined) {
    out.correct = toNonNegInt(r.correct);
    out.wrong = toNonNegInt(r.wrong);
    out.pending = toNonNegInt(r.pending);
  }
  if (r.accuracy !== undefined && r.accuracy !== null && r.accuracy !== '') {
    const old = Number(r.accuracy);
    if (Number.isFinite(old)) out.accuracy = Math.max(0, Math.min(100, Math.round(old)));
  }
  return out;
}

export function sanitizeHistory(raw) {
  return (Array.isArray(raw) ? raw : []).map(sanitizeSessionRecord).filter((r) => r && r.finishedAt > 0);
}

export function loadHistory() {
  return sanitizeHistory(loadJSON(KEYS.history, []));
}
export function saveHistory(h) {
  return saveJSON(KEYS.history, sanitizeHistory(h).slice(0, 200));
}
export function addHistory(rec) {
  const h = loadHistory();
  h.unshift(rec);
  saveHistory(h);
  return h;
}

// ---------- Aggregate helpers ----------
// 实际作答题数：全未作答的交卷场次不算学习进度、连续打卡和活跃天；旧记录无三项计数时回退 total-blank
export function recordAnswered(rec) {
  if (!rec) return 0;
  const c = toNonNegInt(rec.correct);
  const w = toNonNegInt(rec.wrong);
  const p = toNonNegInt(rec.pending);
  if (rec.correct !== undefined || rec.wrong !== undefined || rec.pending !== undefined) return c + w + p;
  return Math.max(0, toNonNegInt(rec.total) - toNonNegInt(rec.blank));
}

export function computeStreak(history, now) {
  const days = new Set();
  (history || []).forEach((s) => { if (s && s.finishedAt && recordAnswered(s) > 0) days.add(dayKey(s.finishedAt)); });
  let streak = 0;
  let d = new Date(now || Date.now());
  d.setHours(0, 0, 0, 0);
  // if today has no session, streak can still count up to yesterday? conventional: streak stops unless today done; we count today or yesterday-start
  if (!days.has(dayKey(d.getTime()))) d.setTime(d.getTime() - DAY);
  while (days.has(dayKey(d.getTime()))) {
    streak++;
    d.setTime(d.getTime() - DAY);
  }
  return streak;
}

export function todayMinutes(history, now) {
  const key = dayKey(now || Date.now());
  let ms = 0;
  (history || []).forEach((s) => { if (s && dayKey(s.finishedAt) === key) ms += s.durationMs || 0; });
  return ms;
}

export function summarizeCards(cards, progress, now) {
  const t = now || Date.now();
  const out = { total: cards.length, new: 0, wrong: 0, due: 0, mastered: 0, dueTotal: 0 };
  cards.forEach((c) => {
    const p = getCardProgress(progress, c.id);
    const st = cardStatus(p, t);
    out[st] = (out[st] || 0) + 1;
    if (isDue(p, t)) out.dueTotal++;
  });
  return out;
}

export function studioExport() {
  return {
    app: 'cuoti-studio', version: 1, exportedAt: Date.now(),
    progress: loadProgress(),
    history: loadHistory(),
    settings: loadSettings(),
    ui: loadUI()
  };
}

const SETTINGS_KEYS = ['dailyGoal', 'sessionSize', 'shuffle', 'showTimer', 'autoNext', 'fontScale', 'keyboard', 'theme', 'reduceMotion'];

function isPlainObj(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function isValidBackupProgress(progress) {
  if (!isPlainObj(progress) || !isPlainObj(progress.cards)) return false;
  return Object.keys(progress.cards).every((id) => isPlainObj(progress.cards[id]));
}

function isValidBackupHistory(history) {
  if (!Array.isArray(history)) return false;
  return history.every((r) => {
    if (!isPlainObj(r)) return false;
    const ft = Number(r.finishedAt);
    if (!Number.isFinite(ft) || ft <= 0) return false;
    if (Object.prototype.hasOwnProperty.call(r, 'results')) {
      if (!Array.isArray(r.results) || !r.results.every(isPlainObj)) return false;
    }
    return true;
  });
}

function backupParts(obj) {
  if (!isPlainObj(obj) || obj.app !== 'cuoti-studio') return null;
  const own = (k) => Object.prototype.hasOwnProperty.call(obj, k);
  // 出现过的 section 必须全部合法：坏进度/坏历史备份不能假导入成功再丢数据
  if (own('progress') && !isValidBackupProgress(obj.progress)) return null;
  if (own('history') && !isValidBackupHistory(obj.history)) return null;
  if (own('settings') && !isPlainObj(obj.settings)) return null;
  if (own('ui') && !isPlainObj(obj.ui)) return null;
  const hasProgress = own('progress');
  const hasHistory = own('history');
  const hasSettings = own('settings') && SETTINGS_KEYS.some((k) => Object.prototype.hasOwnProperty.call(obj.settings, k));
  const hasUI = own('ui') && (Object.prototype.hasOwnProperty.call(obj.ui, 'theme') || Object.prototype.hasOwnProperty.call(obj.ui, 'sidebarCollapsed'));
  if (!hasProgress && !hasHistory && !hasSettings && !hasUI) return null;
  return { progress: hasProgress, history: hasHistory, settings: hasSettings, ui: hasUI };
}

export function isStudioBackup(obj) {
  return backupParts(obj) !== null;
}

export function studioImport(obj) {
  const parts = backupParts(obj);
  if (!parts) throw new Error('bad-backup');
  if (parts.progress) {
    saveProgress(obj.progress);
    clearActiveSession();
  }
  if (parts.history) {
    saveHistory(obj.history);
    try { localStorage.removeItem('cuoti:studio:result:v1'); } catch (e) { /* ignore */ }
  }
  if (parts.settings) saveSettings(obj.settings);
  if (parts.ui) saveUI(obj.ui);
  return true;
}

export function resetStudioProgress() {
  saveProgress({ version: 1, cards: {} });
  saveHistory([]);
  clearActiveSession();
  try { localStorage.removeItem('cuoti:studio:result:v1'); } catch (e) { /* ignore */ }
}

export function parseAnswerLetters(answer) {
  const a = cleanText(answer).toUpperCase();
  if (!a) return [];
  if (/^[A-H]$/.test(a)) return [a];
  const m = /^([A-H])[\s.、:：)）]/.exec(a);
  if (m && a.length <= 80) return [m[1]];
  return [];
}

export function normalizeAnswer(s) {
  return cleanText(s).toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[，。；：]/g, (ch) => ({ '，': ',', '。': '.', '；': ';', '：': ':' }[ch] || ch))
    .replace(/^\$+|\$+$/g, '')
    .replace(/^(?:x|y|n|k|t)\s*=\s*/i, '');
}

export function checkAnswer(user, reference) {
  const u = cleanText(user).toUpperCase();
  const r = cleanText(reference).toUpperCase();
  if (!u || !r) return null;
  const letters = parseAnswerLetters(reference);
  if (letters.length) {
    const ul = parseAnswerLetters(user);
    if (ul.length) return ul[0] === letters[0];
    return u.replace(/[^A-H]/g, '') === letters[0] && u.replace(/[^A-H]/g, '').length === 1;
  }
  const nu = normalizeAnswer(user);
  const nr = normalizeAnswer(reference);
  if (!nu || !nr) return null;
  return nu === nr;
}