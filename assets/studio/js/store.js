// Cuoti Studio · 数据层
// 本机错题本（IndexedDB `cuoti` / kv + localStorage，旧版与 Studio 共用；Studio 导入完整备份时会向其中合并错题）；
// 练习进度、会话、历史、设置都存在独立的 `cuoti:studio:*` 命名空间里。

export const DAY = 86400000;
export const KEYS = {
  progress: 'cuoti:studio:progress:v1',
  history: 'cuoti:studio:history:v1',
  session: 'cuoti:studio:session:v1',
  settings: 'cuoti:studio:settings:v1',
  profile: 'cuoti:studio:profile:v1',
  result: 'cuoti:studio:result:v1',
  vocab: 'cuoti:vocab:v1',
  vocabHistory: 'cuoti:vocab:history:v1'
};
// 数学训练 / 阅读训练 / 刷词各自的本地键（统一并入学习记录、完整备份、清空与重置）
const SAT_HISTORY_KEY = 'cuoti:sat:history:v1';
const SAT_WRONG_KEY = 'cuoti:sat:wrong:v1';
const SAT_DRAFT_KEY = 'cuoti:sat:draft:v1';
const READING_HISTORY_KEY = 'cuoti:reading:history:v1';
const READING_WRONG_KEY = 'cuoti:reading:wrong:v1';
const READING_LAST_KEY = 'cuoti:reading:last:v1';
const READING_DRAFT_KEY = 'cuoti:reading:draft:v1';
const VOCAB_HISTORY_MAX = 200;

export const INTERVALS = [1, 3, 7, 14, 30, 60, 120];
export const SOURCE_LABELS = {
  real: '真题模考', train: '专训题', high: '高频题', td: 'TD', paper: '卷子', other: '其他'
};

export const DEFAULT_SHORTCUTS = {
  prev: 'ArrowLeft',
  next: 'ArrowRight',
  submit: 'Enter',
  mark: 'M',
  scratch: 'S',
  calc: 'C'
};
export const SHORTCUT_IDS = ['prev', 'next', 'submit', 'mark', 'scratch', 'calc'];

// 只接受单键：字母/数字、方向键、Enter。字母统一大写，保证大小写写法不会变成两个不同按键。
export function normalizeShortcutKey(raw) {
  if (typeof raw !== 'string') return '';
  const s = raw.trim();
  if (s === 'ArrowLeft' || s === 'ArrowRight' || s === 'ArrowUp' || s === 'ArrowDown' || s === 'Enter') return s;
  if (/^[A-Za-z0-9]$/.test(s)) return s.toUpperCase();
  return '';
}

export function shortcutKeyLabel(key) {
  const k = normalizeShortcutKey(key);
  if (k === 'ArrowLeft') return '←';
  if (k === 'ArrowRight') return '→';
  if (k === 'ArrowUp') return '↑';
  if (k === 'ArrowDown') return '↓';
  return k || '—';
}

export function sanitizeShortcuts(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const out = {};
  const used = new Set();
  const pool = 'QWERTYUIOPASDFGHJKLZXCVBNM0123456789'.split('');
  SHORTCUT_IDS.forEach((id) => {
    let k = normalizeShortcutKey(src[id]);
    if (!k || used.has(k)) k = normalizeShortcutKey(DEFAULT_SHORTCUTS[id]);
    if (used.has(k)) k = pool.find((x) => !used.has(x)) || '';
    if (k) used.add(k);
    out[id] = k;
  });
  return out;
}

export const DEFAULT_SETTINGS = {
  dailyGoal: 10,
  sessionSize: 20,
  shuffle: false,
  showTimer: true,
  autoNext: false,
  autoNextDelay: 500,
  fontScale: 1,
  keyboard: true,
  shortcuts: sanitizeShortcuts(DEFAULT_SHORTCUTS),
  theme: 'light',
  reduceMotion: false,
  showNavBadge: true,
  showHomeStreak: true,
  showLastResult: true,
  analyticsRange: 30,
  openLastNotebook: false,
  notebookSolDir: 'col',
  // 个性化：主题色 / 圆角 / 界面密度 / 字体（默认保持原有靛蓝主题不变）
  accentColor: 'indigo',
  accentCustom: '#4F46E5',
  cornerStyle: 'standard',
  uiDensity: 'comfortable',
  fontStyle: 'system',
  // 云端备份：默认沿用自动同步；手动模式只在用户点「立即备份」时上传
  backupMode: 'auto',
  backupInterval: 15,
  // 通知中心与学习提醒（独立新增；旧版本读到也会忽略未知字段）
  notifyBadge: true,
  notifySystem: true,
  notifySync: true,
  notifyStudy: true,
  notifyBrowser: false,
  reminderMode: 'daily',
  reminderTime: '20:00',
  reminderInterval: 60,
  reminderOnlyDue: true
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

// 最近一次写入本机存储是否成功：localStorage 写满（QuotaExceeded）时 saveJSON 会静默返回 false，
// 界面不能还挂着「已自动保存」骗人 —— 答题页的保存胶囊据此显示「未保存：本机存储不足」。
let lastSaveOk = true;

// 本地数据发生真实变更后通知云同步模块打脏标记；云同步未启用时是纯空操作，
// 不引入任何依赖，也不改变原有读写语义。
function notifyLocalChange() {
  try {
    if (typeof window !== 'undefined' && typeof window.__STUDIO_LOCAL_CHANGE__ === 'function') {
      window.__STUDIO_LOCAL_CHANGE__();
    }
  } catch (e) { /* 云同步钩子异常绝不影响本机保存 */ }
}

export function saveJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    lastSaveOk = true;
    notifyLocalChange();
    return true;
  } catch (e) {
    lastSaveOk = false;
    return false;
  }
}

export function lastSaveFailed() {
  return !lastSaveOk;
}

// 原始键快照 / 回滚：多键写入（交卷、导入备份、重置进度）失败时恢复到操作前的精确内容，
// 避免只写成功一半却告诉用户「已完成」。只在本模块内部使用，不新增对外导出。
function readRawStorage(key) {
  try { return localStorage.getItem(key); } catch (e) { return undefined; }
}
function restoreRawStorage(key, raw) {
  if (raw === undefined) return;
  try {
    if (raw === null) localStorage.removeItem(key);
    else localStorage.setItem(key, raw);
  } catch (e) { /* 回滚尽力而为，原值通常不比新值更长 */ }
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

function idbPut(db, key, value) {
  return new Promise((resolve, reject) => {
    try {
      const rq = db.transaction('kv', 'readwrite').objectStore('kv').put(value, key);
      rq.onsuccess = () => { notifyLocalChange(); resolve(true); };
      rq.onerror = () => reject(rq.error || new Error('idb-put-failed'));
    } catch (e) { reject(e); }
  });
}

function idbDelete(db, key) {
  return new Promise((resolve, reject) => {
    try {
      const rq = db.transaction('kv', 'readwrite').objectStore('kv').delete(key);
      rq.onsuccess = () => { notifyLocalChange(); resolve(true); };
      rq.onerror = () => reject(rq.error || new Error('idb-delete-failed'));
    } catch (e) { reject(e); }
  });
}

// 旧版编辑器（/reading/、/math/）只从 item:<id> 读取每本错题本的正文，并在启动时把 idx:<账户> 改写成不含 data 的轻量清单。
// 新工作台把正文内联在 idx 的 items[].data 里：不先把正文镜像成 item:<id>，旧编辑器会把内联正文当成空文档并永久抹掉。
// 这里在读取时一次性补齐 item:<id> 镜像，之后正文以 item:<id> 为准，两边读写同一份数据不再互相破坏。
async function mirrorLegacyItemData(db, items) {
  let keys = [];
  try { keys = await idbKeys(db); } catch (e) { keys = []; }
  const have = new Set(keys);
  const jobs = [];
  (items || []).forEach((it) => {
    if (!it || !it.id) return;
    const key = 'item:' + it.id;
    if (have.has(key)) return;
    const data = it.data;
    if (!data || typeof data !== 'object' || !Array.isArray(data.cards)) return;
    jobs.push(idbPut(db, key, data).catch(() => false));
  });
  if (jobs.length) { try { await Promise.all(jobs); } catch (e) { /* 镜像失败不阻塞读取 */ } }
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
      const parent = typeof f.parent === 'string' ? f.parent : '';
      out.push({ id, name: String(f.name || f.title || id), color: String(f.color || '#6b7280'), parent });
    });
  }
  out.forEach((f) => {
    if (f.path) return;
    const names = [];
    const seen = new Set();
    let cur = f;
    while (cur && !seen.has(cur.id) && names.length < 24) {
      seen.add(cur.id);
      names.unshift(cur.name);
      cur = cur.parent ? out.find((x) => x.id === cur.parent) : null;
    }
    f.path = names.join(' / ');
  });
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
  // 「人话」已从阅读卡与 Studio 中隐藏：只在 old plain 字段有字的旧卡会被读成没有内容的幽灵题，不再计入。
  const keys = ['point', 'solution', 'solution2', 'improve', 'answer', 'wrong', 'cod', 'trans', 'right', 'wrongopt', 'vocab', 'reasonOther'];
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
  // 训练题图优先「空题」（干净可重做）；旧卡缺少空题图时回退到原题图（阅读 board / 数学 draft），
  // 否则整道题会被误报成「没有上传题目图片」。只取一份，避免训练界面重复出现两张图。
  // 训练题面只放「空题」：原题照片与草稿里的标记/答案会毁掉重做的意义。
  // 没有空题图时由训练视图提示去错题本补图，而不是拿别的图顶上。
  const questionImages = images.blank.slice();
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
  // 阅读卡的 title 优先代号/考点翻译，避免同一篇阅读里多道没有 cod 的题都变成同一个文档名。
  const title = point || (isRead ? '' : wrong) || cod || (isRead ? cleanText(txt.trans) : '') || docTitle || '错题卡';
  return {
    id: String(raw.id || uid('c')),
    docId: String(item.id || ''),
    mode,
    folderId,
    folderName: folder ? folder.name : (isRead ? '阅读错题本' : '数学错题本'),
    folderPath: folder ? (folder.path || folder.name) : (isRead ? '阅读错题本' : '数学错题本'),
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
    // 卡片自己的收录时间优先（若有），否则退回所在错题本的收录时间
    createdAt: Number(raw.created || raw.createdAt || item.created || item.createdAt || item.updated || 0),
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
        // 两个键都读：idx 提供轻量清单，lib 还带着旧版的错因库/模板元数据；
        // 空壳索引（items 为空）不能挡住后面的 lib。
        if (key === 'lib:本机' || !meta) meta = v;
        if (!index && v.items.length) index = v;
      }
    } catch (e) { /* continue */ }
  }
  let items = index ? index.items.slice() : [];
  const causesOf = (v) => {
    if (Array.isArray(v)) return v.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim());
    if (v && typeof v === 'object') return Object.keys(v).filter(Boolean);
    return [];
  };
  const causesRaw = causesOf(index && index.causes).length ? (index && index.causes) : (meta && meta.causes);
  const causes = causesOf(causesRaw).length ? causesRaw : null;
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
  await mirrorLegacyItemData(db, items);
  const docs = [];
  for (const item of items) {
    let data = null;
    try { data = await readKV(db, 'item:' + item.id); } catch (e) { data = null; }
    if (!data) data = item.data;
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
  if (Array.isArray(causes)) {
    const list = causes.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim());
    if (list.length) causeDefs = list;
  } else if (causes && typeof causes === 'object') {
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

// ---------- 删除（Studio 错题资料库 / 详情弹窗；与旧编辑器共用 IndexedDB） ----------
async function readDocDataForDelete(db, docId) {
  let data = null;
  try { data = await readKV(db, 'item:' + docId); } catch (e) { data = null; }
  if (data && typeof data === 'object' && Array.isArray(data.cards)) return data;
  for (const key of ['idx:本机', 'lib:本机']) {
    let v = null;
    try { v = await readKV(db, key); } catch (e) { v = null; }
    const it = v && Array.isArray(v.items) ? v.items.find((x) => x && String(x.id) === String(docId)) : null;
    if (it && it.data && Array.isArray(it.data.cards)) return it.data;
  }
  return null;
}

async function updateIndicesAfterDelete(db, docId, patch, newData) {
  const keys = await idbKeys(db);
  for (const key of keys) {
    if (typeof key !== 'string') continue;
    if (key.indexOf('idx:') !== 0 && key.indexOf('lib:') !== 0) continue;
    let v = null;
    try { v = await readKV(db, key); } catch (e) { continue; }
    if (!v || !Array.isArray(v.items)) continue;
    const at = v.items.findIndex((it) => it && String(it.id) === String(docId));
    if (at < 0) continue;
    if (patch === null) {
      v.items.splice(at, 1);
      if (Array.isArray(v.trash)) v.trash = v.trash.filter((t) => t && String(t.id) !== String(docId));
    } else {
      Object.assign(v.items[at], patch);
      // 旧格式可能把正文内联在索引里；有内联就同步更新，没有就继续以 item:<id> 为准
      if (v.items[at].data && newData && Array.isArray(v.items[at].data.cards)) v.items[at].data = newData;
    }
    try { await idbPut(db, key, v); } catch (e) { /* 其它索引失败不影响主数据 */ }
  }
}

// 删除单道错题：从 item:<docId> 移除对应卡片（按 id 优先，其次按当前加载顺序 order），并同步所有 idx/lib 索引。
// 删到这本错题本一张不剩时，文档本体与索引项一并移除，避免留下看不见的空壳。
export async function deleteCuotiCard(docId, cardId, order) {
  const id = String(docId || '').trim();
  if (!id) return { ok: false, reason: 'missing-doc' };
  try {
    const db = await openCuotiDB();
    const data = await readDocDataForDelete(db, id);
    if (!data || !Array.isArray(data.cards)) return { ok: false, reason: 'missing-doc' };
    let at = -1;
    if (cardId) at = data.cards.findIndex((raw) => raw && String(raw.id || '') === String(cardId));
    if (at < 0 && Number.isInteger(order) && order >= 0 && order < data.cards.length) at = order;
    if (at < 0) return { ok: false, reason: 'missing-card' };
    data.cards.splice(at, 1);
    const docRemoved = data.cards.length === 0;
    if (docRemoved) {
      try { await idbDelete(db, 'item:' + id); } catch (e) { return { ok: false, reason: 'storage-error' }; }
      await updateIndicesAfterDelete(db, id, null, null);
    } else {
      const now = Date.now();
      data.updated = now;
      try { await idbPut(db, 'item:' + id, data); } catch (e) { return { ok: false, reason: 'storage-error' }; }
      await updateIndicesAfterDelete(db, id, { updated: now, pc: data.cards.length }, data);
    }
    if (cardId) {
      try {
        const p = loadProgress();
        if (p && p.cards && Object.prototype.hasOwnProperty.call(p.cards, cardId)) {
          delete p.cards[cardId];
          saveProgress(p);
        }
      } catch (e) { /* 进度清理失败不影响错题删除 */ }
    }
    return { ok: true, docRemoved, remaining: data.cards.length, docId: id };
  } catch (e) {
    return { ok: false, reason: 'storage-error' };
  }
}

// 删除整本错题本：移除 item:<docId> 与所有 idx/lib 索引项，不触碰其它错题本。
export async function deleteCuotiDoc(docId) {
  const id = String(docId || '').trim();
  if (!id) return { ok: false, reason: 'missing-doc' };
  try {
    const db = await openCuotiDB();
    const data = await readDocDataForDelete(db, id);
    if (!data) return { ok: false, reason: 'missing-doc' };
    const count = Array.isArray(data.cards) ? data.cards.length : 0;
    try { await idbDelete(db, 'item:' + id); } catch (e) { return { ok: false, reason: 'storage-error' }; }
    await updateIndicesAfterDelete(db, id, null, null);
    return { ok: true, removedCards: count, docId: id };
  } catch (e) {
    return { ok: false, reason: 'storage-error' };
  }
}

// 重命名错题本：只改所有 idx/lib 索引里的 title，不碰正文与纸张元数据（paper 是卷子标签，不是本名）。
// 旧编辑器与 Studio 都从 idx:<账户> 的 items[].title 读名字，改完双端同步生效。
export async function renameCuotiDoc(docId, title) {
  const id = String(docId || '').trim();
  const name = cleanText(title).replace(/\s+/g, ' ').slice(0, 60).trim();
  if (!id) return { ok: false, reason: 'missing-doc' };
  if (!name) return { ok: false, reason: 'empty-title' };
  try {
    const db = await openCuotiDB();
    const data = await readDocDataForDelete(db, id);
    if (!data) return { ok: false, reason: 'missing-doc' };
    let touched = 0;
    const keys = await idbKeys(db);
    for (const key of keys) {
      if (typeof key !== 'string') continue;
      if (key.indexOf('idx:') !== 0 && key.indexOf('lib:') !== 0) continue;
      let v = null;
      try { v = await readKV(db, key); } catch (e) { continue; }
      if (!v || !Array.isArray(v.items)) continue;
      const it = v.items.find((x) => x && String(x.id) === String(id));
      if (!it) continue;
      it.title = name;
      try { await idbPut(db, key, v); touched++; } catch (e) { return { ok: false, reason: 'storage-error' }; }
    }
    if (!touched) return { ok: false, reason: 'missing-doc' };
    return { ok: true, docId: id, title: name };
  } catch (e) {
    return { ok: false, reason: 'storage-error' };
  }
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
  out.autoNextDelay = enumNumber(src.autoNextDelay, [300, 500, 1000], DEFAULT_SETTINGS.autoNextDelay);
  out.fontScale = enumNumber(src.fontScale, [0.9, 1, 1.15, 1.3], DEFAULT_SETTINGS.fontScale);
  out.keyboard = src.keyboard !== false;
  out.shortcuts = sanitizeShortcuts(src.shortcuts);
  out.theme = (src.theme === 'dark' || src.theme === 'system') ? src.theme : 'light';
  out.reduceMotion = src.reduceMotion === true;
  out.showNavBadge = src.showNavBadge !== false;
  out.showHomeStreak = src.showHomeStreak !== false;
  out.showLastResult = src.showLastResult !== false;
  out.analyticsRange = enumNumber(src.analyticsRange, [7, 30, 90], DEFAULT_SETTINGS.analyticsRange);
  out.openLastNotebook = src.openLastNotebook === true;
  out.notebookSolDir = src.notebookSolDir === 'row' ? 'row' : 'col';
  out.accentCustom = /^#[0-9A-Fa-f]{6}$/.test(String(src.accentCustom || '')) ? String(src.accentCustom).toUpperCase() : DEFAULT_SETTINGS.accentCustom;
  out.accentColor = src.accentColor === 'custom'
    ? 'custom'
    : (['indigo', 'teal', 'rose', 'amber', 'violet', 'slate'].indexOf(src.accentColor) >= 0 ? src.accentColor : DEFAULT_SETTINGS.accentColor);
  out.cornerStyle = (src.cornerStyle === 'soft' || src.cornerStyle === 'sharp') ? src.cornerStyle : DEFAULT_SETTINGS.cornerStyle;
  out.uiDensity = src.uiDensity === 'compact' ? 'compact' : DEFAULT_SETTINGS.uiDensity;
  out.fontStyle = src.fontStyle === 'serif' ? 'serif' : DEFAULT_SETTINGS.fontStyle;
  out.backupMode = src.backupMode === 'manual' ? 'manual' : 'auto';
  out.backupInterval = enumNumber(src.backupInterval, [5, 15, 30, 60, 180, 360, 720, 1440, 4320, 10080], DEFAULT_SETTINGS.backupInterval);
  out.notifyBadge = src.notifyBadge !== false;
  out.notifySystem = src.notifySystem !== false;
  out.notifySync = src.notifySync !== false;
  out.notifyStudy = src.notifyStudy !== false;
  out.notifyBrowser = src.notifyBrowser === true;
  out.reminderMode = src.reminderMode === 'interval' ? 'interval' : 'daily';
  out.reminderTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(src.reminderTime || '')) ? String(src.reminderTime) : DEFAULT_SETTINGS.reminderTime;
  out.reminderInterval = enumNumber(src.reminderInterval, [15, 30, 60, 120, 180, 360], DEFAULT_SETTINGS.reminderInterval);
  out.reminderOnlyDue = src.reminderOnlyDue !== false;
  return out;
}

export function loadSettings() {
  return sanitizeSettings(loadJSON(KEYS.settings, {}));
}
export function saveSettings(s) {
  return saveJSON(KEYS.settings, sanitizeSettings(s));
}

// 本机账户档案：只保存昵称和压缩后的头像（不放账号密码，不参与联网）
export function sanitizeProfile(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const name = typeof src.name === 'string'
    ? Array.from(src.name.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, 20).join('').trim()
    : '';
  let avatar = '';
  if (typeof src.avatar === 'string' && src.avatar.length <= 600000 && /^data:image\/(?:png|jpeg|jpg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(src.avatar)) avatar = src.avatar;
  return { name, avatar };
}
export function loadProfile() {
  return sanitizeProfile(loadJSON(KEYS.profile, {}));
}
export function saveProfile(p) {
  const clean = sanitizeProfile(p);
  if (!saveJSON(KEYS.profile, clean)) return null;
  // 记录本机资料最后修改时间，用于刷新/恢复会话时防止云端旧资料反向覆盖本机新改动
  try { localStorage.setItem('cuoti:studio:profile-at:v1', String(Date.now())); } catch (e) { /* ignore */ }
  // 资料改动即时上云：不依赖 5 秒防抖的全量同步，避免改完名字/头像立刻刷新被旧资料覆盖
  try {
    if (typeof window !== 'undefined' && typeof window.__STUDIO_PROFILE_CHANGE__ === 'function') {
      window.__STUDIO_PROFILE_CHANGE__(clean);
    }
  } catch (e) { /* 云同步钩子异常绝不影响本机保存 */ }
  return clean;
}

export function profileSavedAt() {
  try { return Number(localStorage.getItem('cuoti:studio:profile-at:v1')) || 0; } catch (e) { return 0; }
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
// 刷词每一轮的记录（答题过程中实时更新同一条，刷新/中途退出都不丢已作答进度）
function sanitizeVocabRound(r) {
  if (!isPlainObj(r)) return null;
  const at = toTimestamp(r.finishedAt || r.at);
  if (!at) return null;
  return {
    id: typeof r.id === 'string' && r.id ? r.id.slice(0, 60) : 'vw-' + at,
    startedAt: toTimestamp(r.startedAt) || at,
    finishedAt: at,
    total: toNonNegInt(r.total),
    correct: toNonNegInt(r.correct),
    wrong: toNonNegInt(r.wrong),
    blank: toNonNegInt(r.blank),
    durationMs: toNonNegInt(r.durationMs)
  };
}
export function loadVocabHistory() {
  try {
    const raw = loadJSON(KEYS.vocabHistory, []);
    return (Array.isArray(raw) ? raw : []).map(sanitizeVocabRound).filter(Boolean);
  } catch (e) { return []; }
}
export function saveVocabRound(rec) {
  const clean = sanitizeVocabRound(rec);
  if (!clean || !(clean.total > 0)) return false;
  const list = loadVocabHistory().filter((r) => r.id !== clean.id);
  list.unshift(clean);
  list.sort((a, b) => b.finishedAt - a.finishedAt);
  return saveJSON(KEYS.vocabHistory, list.slice(0, VOCAB_HISTORY_MAX));
}

// 全站做题记录（错题训练 + 数学训练/全真模考 + 阅读训练 + 刷词）：给「今日目标 / 做题进度环 / 连续打卡 / 学习报告」统计用。
// 数学训练、阅读训练、刷词各自写在自己的历史键里，不并入主历史（不改动任何已有列表）；
// 返回的是归一化副本（主历史记录原样保留），附加记录补齐时长 / 标题 / 来源，供学习报告展示。
export function loadStudyHistory() {
  const out = loadHistory().slice();
  const push = (r, src, fallbackTitle) => {
    if (!r || typeof r !== 'object') return;
    const at = toTimestamp(r.finishedAt || r.at);
    if (!at) return;
    const title = String(r.title == null ? '' : r.title).trim().slice(0, 80);
    const rawDur = r.durationMs != null ? r.durationMs : r.elapsedMs;
    out.push({
      id: typeof r.id === 'string' ? r.id : '', finishedAt: at,
      total: toNonNegInt(r.total), correct: toNonNegInt(r.correct), wrong: toNonNegInt(r.wrong),
      blank: toNonNegInt(r.blank), pending: 0,
      durationMs: toNonNegInt(rawDur),
      title: title || fallbackTitle,
      src
    });
  };
  [
    [SAT_HISTORY_KEY, 'sat', '数学训练'],
    [READING_HISTORY_KEY, 'reading', '阅读训练'],
    [KEYS.vocabHistory, 'vocab', '刷词']
  ].forEach(([key, src, fallbackTitle]) => {
    try {
      const list = loadJSON(key, []);
      if (Array.isArray(list)) list.forEach((r) => push(r, src, fallbackTitle));
    } catch (e) { /* 单个附加历史损坏不影响另外的来源 */ }
  });
  return out;
}
export function saveHistory(h) {
  return saveJSON(KEYS.history, sanitizeHistory(h).slice(0, 200));
}
// 兼容旧版缓存模块的导出（上一版 session.js 仍会 import 它）；新版交卷走 saveHistory 原子事务。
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

// 连续打卡门槛：每天有效学习（错题训练 + 数学训练/全真模考 + 阅读训练 + 刷词）累计满 10 分钟记 1 天。
export const STREAK_MIN_MS = 10 * 60 * 1000;
export const STREAK_RULE_TEXT = '每天学习满 10 分钟算 1 天（错题本 / 数学 / 阅读 / 刷词）';
export function computeStreak(history, now) {
  // 按自然日累加每场有效学习（答过题的记录）的用时；当天合计满 10 分钟才算打卡一天。
  // 今天还没满 10 分钟时先按截至昨天计算，避免白天尚未学满时把连续天数误清零。
  const dayMs = {};
  (history || []).forEach((s) => {
    if (!s || !s.finishedAt || recordAnswered(s) <= 0) return;
    const ms = Math.max(0, Number(s.durationMs) || 0);
    if (!ms) return;
    const key = dayKey(s.finishedAt);
    dayMs[key] = (dayMs[key] || 0) + ms;
  });
  const days = new Set();
  Object.keys(dayMs).forEach((key) => { if (dayMs[key] >= STREAK_MIN_MS) days.add(key); });
  let streak = 0;
  let d = new Date(now || Date.now());
  d.setHours(0, 0, 0, 0);
  if (!days.has(dayKey(d.getTime()))) d.setTime(d.getTime() - DAY);
  while (days.has(dayKey(d.getTime()))) {
    streak++;
    d.setTime(d.getTime() - DAY);
  }
  return streak;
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
  const out = {
    app: 'cuoti-studio', version: 1, exportedAt: Date.now(),
    progress: loadProgress(),
    history: loadHistory(),
    settings: loadSettings()
  };
  // 刷词进度存在才带上，避免老备份格式无谓变化；坏数据绝不伪造成功导入
  const vocab = loadJSON(KEYS.vocab, null);
  if (isPlainObj(vocab)) out.vocab = vocab;
  // 数学训练 / 阅读训练 / 刷词的历史与掌握状态：存在才带上（老备份无这些字段仍可正常导入）
  const satHistory = safeStudyList(SAT_HISTORY_KEY, 60);
  const readingHistory = safeStudyList(READING_HISTORY_KEY, 120);
  const vocabHistory = safeStudyList(KEYS.vocabHistory, VOCAB_HISTORY_MAX);
  if (satHistory.length) out.satHistory = satHistory;
  if (readingHistory.length) out.readingHistory = readingHistory;
  if (vocabHistory.length) out.vocabHistory = vocabHistory;
  const satWrong = safePlainMap(SAT_WRONG_KEY);
  const readingWrong = safePlainMap(READING_WRONG_KEY);
  if (satWrong && Object.keys(satWrong).length) out.satWrong = satWrong;
  if (readingWrong && Object.keys(readingWrong).length) out.readingWrong = readingWrong;
  // 阅读上一场成绩：跨设备/恢复备份后阅读结果页仍能打开，不再是「还没有阅读训练记录」
  const readingLast = safeReadingLast();
  if (readingLast) out.readingLast = readingLast;
  return out;
}

// 读取附加历史列表（只收结构合法、时间有效的记录；坏数据整段丢弃而不是让整份备份失败）
function safeStudyList(key, cap) {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter((r) => isPlainObj(r) && toTimestamp(r.finishedAt || r.at) > 0).slice(0, cap);
  } catch (e) { return []; }
}
function safePlainMap(key) {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || 'null');
    return isPlainObj(raw) ? raw : null;
  } catch (e) { return null; }
}
// 阅读上一场成绩（阅读结果页读取）：旧备份没有该字段；出现即须为 v1 + 合法时间 + 带 qid 的明细数组
function isValidReadingLast(v) {
  if (!isPlainObj(v) || v.v !== 1 || !(toTimestamp(v.at) > 0) || !Array.isArray(v.items)) return false;
  return v.items.every((it) => isPlainObj(it) && typeof it.qid === 'string' && it.qid);
}
function safeReadingLast() {
  try {
    const raw = JSON.parse(localStorage.getItem(READING_LAST_KEY) || 'null');
    return isValidReadingLast(raw) ? raw : null;
  } catch (e) { return null; }
}
// 合并两份按时间倒序的记录：按 id 去重，保留双方全部记录（导入/云端合并绝不丢本机新记录）
function mergeStudyList(localList, incoming, cap, timeOf) {
  const seen = new Set();
  const out = [];
  localList.concat(incoming).forEach((r) => {
    if (!isPlainObj(r)) return;
    const id = typeof r.id === 'string' && r.id ? r.id : '';
    if (id) { if (seen.has(id)) return; seen.add(id); }
    out.push(r);
  });
  out.sort((a, b) => (timeOf(b) || 0) - (timeOf(a) || 0));
  return out.slice(0, cap);
}
const recTime = (r) => toTimestamp(r && (r.finishedAt || r.at));

const SETTINGS_KEYS = ['dailyGoal', 'sessionSize', 'shuffle', 'showTimer', 'autoNext', 'autoNextDelay', 'fontScale', 'keyboard', 'shortcuts', 'openLastNotebook', 'theme', 'reduceMotion', 'showNavBadge', 'showHomeStreak', 'showLastResult', 'analyticsRange', 'notebookSolDir', 'accentColor', 'accentCustom', 'cornerStyle', 'uiDensity', 'fontStyle', 'backupMode', 'backupInterval', 'notifyBadge', 'notifySystem', 'notifySync', 'notifyStudy', 'notifyBrowser', 'reminderMode', 'reminderTime', 'reminderInterval', 'reminderOnlyDue'];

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
  if (own('vocab') && !isPlainObj(obj.vocab)) return null;
  // 附加学习数据（1.0.5.39.3 起）：出现即须合法，坏数据不能假导入成功
  const studyLists = ['satHistory', 'readingHistory', 'vocabHistory'];
  for (const k of studyLists) {
    if (own(k) && !isValidStudyList(obj[k])) return null;
  }
  const studyMaps = ['satWrong', 'readingWrong'];
  for (const k of studyMaps) {
    if (own(k) && !isPlainObj(obj[k])) return null;
  }
  // 旧版备份里可能带 ui 段（已废弃的侧栏折叠/旧主题镜像），只要不是对象就仍判非法；合法时导入阶段直接忽略
  if (own('ui') && !isPlainObj(obj.ui)) return null;
  const hasProgress = own('progress');
  const hasHistory = own('history');
  const hasSettings = own('settings') && SETTINGS_KEYS.some((k) => Object.prototype.hasOwnProperty.call(obj.settings, k));
  const hasVocab = own('vocab');
  if (own('readingLast') && !isValidReadingLast(obj.readingLast)) return null;
  const study = { readingLast: own('readingLast') };
  studyLists.concat(studyMaps).forEach((k) => { study[k] = own(k); });
  const hasStudy = Object.keys(study).some((k) => study[k]);
  if (!hasProgress && !hasHistory && !hasSettings && !hasVocab && !hasStudy) return null;
  return { progress: hasProgress, history: hasHistory, settings: hasSettings, vocab: hasVocab, study };
}

function isValidStudyList(v) {
  if (!Array.isArray(v)) return false;
  return v.every((r) => isPlainObj(r) && toTimestamp(r.finishedAt || r.at) > 0);
}

export function isStudioBackup(obj) {
  return backupParts(obj) !== null;
}

// 云同步拉取合并用：同一张错题卡的进度取最近一次作答（lastAt 更新者），时间相同取次数多者 —— 两端各自练的题都保留
function mergeProgressState(local, incoming) {
  const a = sanitizeProgress(local);
  const b = sanitizeProgress(incoming);
  const cards = Object.assign({}, b.cards);
  Object.keys(a.cards).forEach((id) => {
    const x = a.cards[id];
    const y = cards[id];
    if (!y) { cards[id] = x; return; }
    const xt = Number(x.lastAt) || 0;
    const yt = Number(y.lastAt) || 0;
    if (xt > yt || (xt === yt && (Number(x.attempts) || 0) >= (Number(y.attempts) || 0))) cards[id] = x;
  });
  return { version: 1, cards };
}

// 云同步拉取合并用：本机偏好（词库/模式/题量）不被动，等级/累计取较大值，每个词取作答次数更多的那份记录，今日计数同日取大
function mergeVocabState(local, incoming) {
  const a = isPlainObj(local) ? local : null;
  const b = isPlainObj(incoming) ? incoming : null;
  if (!a) return b;
  if (!b) return a;
  const out = Object.assign({}, a, b);
  ['deck', 'group', 'mode', 'roundSize', 'sound', 'timer'].forEach((k) => { if (a[k] !== undefined) out[k] = a[k]; });
  const num = (v) => Math.max(0, Number(v) || 0);
  out.xp = Math.max(num(a.xp), num(b.xp));
  out.totalAnswers = Math.max(num(a.totalAnswers), num(b.totalAnswers));
  out.totalCorrect = Math.max(num(a.totalCorrect), num(b.totalCorrect));
  out.bestStreak = Math.max(num(a.bestStreak), num(b.bestStreak));
  const sa = isPlainObj(a.stats) ? a.stats : {};
  const sb = isPlainObj(b.stats) ? b.stats : {};
  const stats = Object.assign({}, sb);
  Object.keys(sa).forEach((id) => {
    const x = sa[id];
    const y = stats[id];
    if (!isPlainObj(x)) return;
    if (!isPlainObj(y)) { stats[id] = x; return; }
    const xa = num(x.attempts);
    const ya = num(y.attempts);
    if (xa > ya || (xa === ya && num(x.mastery) >= num(y.mastery))) stats[id] = x;
  });
  out.stats = stats;
  const da = isPlainObj(a.daily) ? a.daily : null;
  const db = isPlainObj(b.daily) ? b.daily : null;
  if (da && db) {
    out.daily = da.date === db.date
      ? { date: da.date, count: Math.max(num(da.count), num(db.count)) }
      : (String(da.date || '') > String(db.date || '') ? da : db);
  } else if (da || db) out.daily = da || db;
  return out;
}

// 本机设置是否仍是出厂默认：只有默认状态的设备（如刚装好的新设备）在云拉取合并时才接受云端设置，
// 已有自定义设置的设备保持本机设置，避免一次同步把本机刚改的设置悄悄覆盖回旧值
function settingsLookDefault(s) {
  if (!isPlainObj(s)) return true;
  return SETTINGS_KEYS.every((k) => {
    if (k === 'shortcuts') {
      const cur = s.shortcuts;
      return !isPlainObj(cur) || SHORTCUT_IDS.every((id) => cur[id] === DEFAULT_SETTINGS.shortcuts[id]);
    }
    return s[k] === DEFAULT_SETTINGS[k];
  });
}

// opts.merge=true 用于云端拉取合并：进度按卡片取较新、主历史按 id 并集、刷词累计取大、本机偏好与自定义设置保留、不中断本机断点；
// 不带 opts 用于手动导入备份：按备份恢复进度/历史/设置（界面确认弹窗已明确告知「恢复/覆盖」）。
export function studioImport(obj, opts) {
  const merge = !!(opts && opts.merge);
  const parts = backupParts(obj);
  if (!parts) throw new Error('bad-backup');
  const keys = [KEYS.progress, KEYS.history, KEYS.settings, KEYS.result, KEYS.session, KEYS.vocab,
    KEYS.vocabHistory, SAT_HISTORY_KEY, READING_HISTORY_KEY, READING_LAST_KEY, SAT_WRONG_KEY, READING_WRONG_KEY];
  const snapshot = {};
  keys.forEach((k) => { snapshot[k] = readRawStorage(k); });
  const fail = () => {
    keys.forEach((k) => restoreRawStorage(k, snapshot[k]));
    throw new Error('storage-full');
  };
  if (parts.progress) {
    const nextProgress = merge ? mergeProgressState(loadProgress(), obj.progress) : obj.progress;
    if (!saveProgress(nextProgress)) fail();
  }
  if (parts.history) {
    if (merge) {
      const mergedMain = mergeStudyList(loadHistory(), obj.history, 200, recTime);
      if (!saveJSON(KEYS.history, mergedMain)) fail();
    } else {
      if (!saveHistory(obj.history)) fail();
      try { localStorage.removeItem(KEYS.result); } catch (e) { /* ignore */ }
    }
  }
  if (parts.settings) {
    if (!merge || settingsLookDefault(loadSettings())) {
      if (!saveSettings(obj.settings)) fail();
    }
  }
  if (parts.vocab) {
    const nextVocab = merge ? mergeVocabState(loadJSON(KEYS.vocab, null), obj.vocab) : obj.vocab;
    if (!saveJSON(KEYS.vocab, nextVocab)) fail();
  }
  const st = parts.study || {};
  if (st.satHistory) {
    const merged = mergeStudyList(safeStudyList(SAT_HISTORY_KEY, 200), obj.satHistory, 60, recTime);
    if (!saveJSON(SAT_HISTORY_KEY, merged)) fail();
  }
  if (st.readingHistory) {
    const merged = mergeStudyList(safeStudyList(READING_HISTORY_KEY, 300), obj.readingHistory, 120, recTime);
    if (!saveJSON(READING_HISTORY_KEY, merged)) fail();
  }
  if (st.vocabHistory) {
    const merged = mergeStudyList(loadVocabHistory(), obj.vocabHistory, VOCAB_HISTORY_MAX, recTime);
    if (!saveJSON(KEYS.vocabHistory, merged)) fail();
  }
  if (st.satWrong) {
    const cur = safePlainMap(SAT_WRONG_KEY) || {};
    if (!saveJSON(SAT_WRONG_KEY, Object.assign({}, obj.satWrong, cur))) fail();
  }
  if (st.readingWrong) {
    const cur = safePlainMap(READING_WRONG_KEY) || {};
    if (!saveJSON(READING_WRONG_KEY, Object.assign({}, obj.readingWrong, cur))) fail();
  }
  if (st.readingLast) {
    // 手动导入：按备份恢复阅读上一场；云拉取合并：与本机上一场取较新的一份，本机缺失时补齐
    const cur = merge ? safeReadingLast() : null;
    const takeIncoming = !cur || (toTimestamp(obj.readingLast.at) || 0) > (toTimestamp(cur.at) || 0);
    if (takeIncoming && !saveJSON(READING_LAST_KEY, obj.readingLast)) fail();
  }
  if (!merge) clearActiveSession();
  return true;
}


// ---------- 完整备份：错题本正文 + 图片 + 文件夹 + 错因库 + 练习进度 ----------
// 导出格式与旧版编辑器（/math/、/reading/）的「错题本备份」保持同一条 `cuoti-backup` 血脉：
// { app:'cuoti', kind:'backup', v:2, at, lib:{ items:[...], folders, causes, causeBook, causeTree, grid, papers, paperCur, trash }, studio:{ Studio 进度/历史/设置 } }
// 这样旧编辑器导入它照样能恢复错题，Studio 也能读旧编辑器导出的备份。
function readRawFolders() {
  try {
    const raw = JSON.parse(localStorage.getItem('cuoti:folders:v1') || '[]');
    if (raw && !Array.isArray(raw) && Array.isArray(raw.list)) return raw.list.slice();
    return Array.isArray(raw) ? raw.slice() : [];
  } catch (e) { return []; }
}

function libIndexMeta(raw, data) {
  const id = String(raw.id || '').trim();
  if (!id) return null;
  const mode = raw.mode === 'read' ? 'read' : 'math';
  return {
    id, mode,
    title: cleanText(raw.title) || cleanText(data && data.paper) || '未命名错题本',
    created: Number(raw.created) || Date.now(),
    updated: Number(raw.updated) || Date.now(),
    opened: Number(raw.opened) || 0,
    bytes: Number(raw.bytes) || 0,
    peek: typeof raw.peek === 'string' ? raw.peek : '',
    thumb: typeof raw.thumb === 'string' ? raw.thumb : '',
    folder: typeof raw.folder === 'string' ? raw.folder : (mode === 'read' ? 'read' : 'math'),
    cover: typeof raw.cover === 'string' && raw.cover ? raw.cover : 'paper',
    tag: typeof raw.tag === 'string' ? raw.tag : '',
    pc: Number(raw.pc) || 0, rs: Number(raw.rs) || 0, rsAt: Number(raw.rsAt) || 0, next: Number(raw.next) || 0
  };
}

// 轻量检测本机是否已有学习数据（错题本 / 进度 / 历史），供首屏身份引导识别存量本地用户。
export async function hasLocalData() {
  try {
    const p = loadProgress();
    if (p && p.cards && Object.keys(p.cards).length) return true;
    const h = loadHistory();
    if (Array.isArray(h) && h.length) return true;
    const db = await openCuotiDB();
    const keys = await idbKeys(db);
    return keys.some((k) => k === 'idx:本机' || k === 'lib:本机' || String(k).indexOf('item:') === 0);
  } catch (e) { return false; }
}

export async function studioExportFull() {
  const studio = studioExport();
  // libOk 只在本机错题本读取失败时置 false：界面据此如实提示「仅导出进度与设置」，
  // 绝不能把读不到错题本的半成品当成「完整备份已导出」骗用户。
  let libOk = true;
  const lib = { items: [], folders: readRawFolders(), causes: null, causeBook: null, causeTree: null, grid: null, papers: null, paperCur: '', trash: [] };
  try { const cb = JSON.parse(localStorage.getItem('cuoti:causes:v1') || 'null'); if (isPlainObj(cb)) lib.causeBook = cb; } catch (e) { /* ignore */ }
  try { const ct = JSON.parse(localStorage.getItem('cuoti:ctree:v2') || 'null'); if (Array.isArray(ct) && ct.length) lib.causeTree = ct; } catch (e) { /* ignore */ }
  try {
    const db = await openCuotiDB();
    const keys = await idbKeys(db);
    let idx = null;
    for (const key of ['idx:本机', 'lib:本机']) {
      let v = null;
      try { v = await readKV(db, key); } catch (e) { v = null; }
      if (v && Array.isArray(v.items) && v.items.length) { if (!idx || key === 'lib:本机') idx = Object.assign({}, v); }
      if (!idx && v && Array.isArray(v.items)) idx = Object.assign({}, v);
    }
    const list = idx ? idx.items : [];
    if (!keys.length && list.length) libOk = false;
    const seen = new Set();
    for (const raw of list) {
      if (!raw || !raw.id || seen.has(String(raw.id))) continue;
      const id = String(raw.id);
      seen.add(id);
      let data = null;
      try { data = await readKV(db, 'item:' + id); } catch (e) { data = null; }
      if (!data) data = raw.data || null;
      const meta = libIndexMeta(raw, data);
      if (!meta) continue;
      meta.data = (data && Array.isArray(data.cards)) ? data : null;
      if (!meta.data) libOk = false;
      lib.items.push(meta);
    }
    // 索引里漏掉、但 item:<id> 还在的文档也一并带上，避免备份缺本
    for (const k of keys) {
      if (typeof k !== 'string' || k.indexOf('item:') !== 0) continue;
      const id = k.slice(5);
      if (seen.has(id)) continue;
      let data = null;
      try { data = await readKV(db, k); } catch (e) { data = null; }
      if (!data || !Array.isArray(data.cards)) continue;
      seen.add(id);
      const mode = cleanText(data.mode) === 'read' ? 'read' : 'math';
      const meta = libIndexMeta({ id, mode, title: data.paper || '', folder: mode === 'read' ? 'read' : 'math' }, data);
      if (meta) { meta.data = data; lib.items.push(meta); }
    }
    if (idx) {
      if (Array.isArray(idx.causes) && idx.causes.length) lib.causes = idx.causes;
      if (idx.grid) lib.grid = idx.grid;
      if (idx.papers) lib.papers = idx.papers;
      if (typeof idx.paperCur === 'string') lib.paperCur = idx.paperCur;
    }
    for (const k of keys) {
      if (typeof k !== 'string' || k.indexOf('trash:') !== 0) continue;
      try { const v = await readKV(db, k); if (v) lib.trash.push(v); } catch (e) { /* ignore */ }
    }
  } catch (e) { libOk = false; /* 读不到 IndexedDB 时仍导出能导出的部分：进度/设置 + 文件夹，但必须标记不完整 */ }
  return { app: 'cuoti', kind: 'backup', v: 2, at: Date.now(), lib, studio, libOk };
}

// 上传合并（「同步」只上传、不改本机）：以云端已有快照为底，合入本机快照。
// 云端有、本机没有的内容原样保留；本机有、云端没有的补上去；两边都有的本机优先（本机是本次上传方）。
// 返回可写回云端的新快照，不触碰本机存储。
function mergeUploadList(baseList, mineList, cap) {
  const map = new Map();
  const extra = [];
  const take = (arr, prefer) => (Array.isArray(arr) ? arr : []).forEach((r, i) => {
    if (!isPlainObj(r)) return;
    const id = typeof r.id === 'string' && r.id ? r.id : '';
    if (id) map.set(id, r);
    else extra.push(r);
  });
  take(baseList, false);
  take(mineList, true);
  return Array.from(map.values()).concat(extra).sort((a, b) => (recTime(b) || 0) - (recTime(a) || 0)).slice(0, cap);
}

function mergeUploadLib(base, mine) {
  if (!isPlainObj(base)) return mine;
  if (!isPlainObj(mine)) return base;
  const out = Object.assign({}, base, mine);
  if (Array.isArray(base.items) || Array.isArray(mine.items)) {
    const byId = new Map();
    (Array.isArray(base.items) ? base.items : []).forEach((it) => {
      if (isPlainObj(it) && it.id) byId.set(String(it.id), it);
    });
    (Array.isArray(mine.items) ? mine.items : []).forEach((it) => {
      if (!isPlainObj(it) || !it.id) return;
      const id = String(it.id);
      const old = byId.get(id);
      const mineOk = isPlainObj(it.data) && Array.isArray(it.data.cards);
      const tu = Number(it.updated) || 0;
      const ou = Number(old && old.updated) || 0;
      if (!old || (mineOk && tu >= ou)) byId.set(id, it);
    });
    out.items = Array.from(byId.values());
  }
  if (Array.isArray(base.folders) || Array.isArray(mine.folders)) {
    const byKey = new Map();
    const keyOf = (f) => typeof f === 'string' ? f : (isPlainObj(f) && (f.id || f.key) ? String(f.id || f.key) : JSON.stringify(f));
    [...(Array.isArray(base.folders) ? base.folders : []), ...(Array.isArray(mine.folders) ? mine.folders : [])].forEach((f) => {
      if (f === null || f === undefined) return;
      byKey.set(keyOf(f), f);
    });
    out.folders = Array.from(byKey.values());
  }
  if (Array.isArray(base.trash) || Array.isArray(mine.trash)) {
    const byKey = new Map();
    [...(Array.isArray(base.trash) ? base.trash : []), ...(Array.isArray(mine.trash) ? mine.trash : [])].forEach((t) => {
      const k = isPlainObj(t) && t.id ? 'id:' + String(t.id) : JSON.stringify(t);
      byKey.set(k, t);
    });
    out.trash = Array.from(byKey.values());
  }
  ['causes', 'causeBook', 'causeTree'].forEach((k) => {
    const mv = mine[k];
    const hasMine = mv !== undefined && mv !== null && !(Array.isArray(mv) && !mv.length);
    if (hasMine) out[k] = mv;
    else if (base[k] !== undefined) out[k] = base[k];
  });
  ['grid', 'papers', 'paperCur'].forEach((k) => {
    const mv = mine[k];
    const hasMine = mv !== undefined && mv !== null && mv !== '';
    if (hasMine) out[k] = mv;
    else if (base[k] !== undefined) out[k] = base[k];
  });
  return out;
}

function mergeUploadStudio(base, mine) {
  const b = isPlainObj(base) ? base : {};
  const m = isPlainObj(mine) ? mine : {};
  const out = Object.assign({}, b, m);
  out.app = 'cuoti-studio';
  out.version = 1;
  out.exportedAt = Date.now();
  if (isPlainObj(m.progress)) out.progress = isPlainObj(b.progress) ? mergeProgressState(m.progress, b.progress) : m.progress;
  else if (isPlainObj(b.progress)) out.progress = b.progress;
  if (Array.isArray(m.history) || Array.isArray(b.history)) out.history = mergeUploadList(b.history, m.history, 200);
  if (isPlainObj(m.settings)) out.settings = m.settings;
  else if (isPlainObj(b.settings)) out.settings = b.settings;
  if (isPlainObj(m.vocab) || isPlainObj(b.vocab)) {
    out.vocab = isPlainObj(m.vocab) ? mergeVocabState(m.vocab, b.vocab) : b.vocab;
  }
  [['satHistory', 60], ['readingHistory', 120], ['vocabHistory', VOCAB_HISTORY_MAX]].forEach(([k, cap]) => {
    if (Array.isArray(m[k]) || Array.isArray(b[k])) out[k] = mergeUploadList(b[k], m[k], cap);
  });
  [['satWrong'], ['readingWrong']].forEach(([k]) => {
    if (isPlainObj(m[k]) || isPlainObj(b[k])) out[k] = Object.assign({}, isPlainObj(b[k]) ? b[k] : {}, isPlainObj(m[k]) ? m[k] : {});
  });
  if (isValidReadingLast(m.readingLast) || isValidReadingLast(b.readingLast)) {
    const mt = isValidReadingLast(m.readingLast) ? (toTimestamp(m.readingLast.at) || 0) : -1;
    const bt = isValidReadingLast(b.readingLast) ? (toTimestamp(b.readingLast.at) || 0) : -1;
    out.readingLast = mt >= bt ? m.readingLast : b.readingLast;
  }
  return out;
}

export function mergeCloudUploadPayload(cloudPayload, localPayload) {
  const local = isPlainObj(localPayload) ? localPayload : null;
  if (!local) return cloudPayload;
  const cloud = isPlainObj(cloudPayload) && cloudPayload.app === 'cuoti' && cloudPayload.kind === 'backup' ? cloudPayload : null;
  if (!cloud) {
    // 早期云端只存了 Studio 进度段：仍然合并保留，再补上本机错题本
    if (isPlainObj(cloudPayload) && cloudPayload.app === 'cuoti-studio' && isPlainObj(local.studio)) {
      const out = Object.assign({}, local);
      out.studio = mergeUploadStudio(cloudPayload, local.studio);
      out.at = Date.now();
      return out;
    }
    return local;
  }
  const localLibHasData = (() => {
    if (!isPlainObj(local.lib) || !Array.isArray(local.lib.items)) return false;
    return local.lib.items.some((it) => isPlainObj(it) && isPlainObj(it.data) && Array.isArray(it.data.cards));
  })();
  const out = {
    app: 'cuoti', kind: 'backup', v: 2, at: Date.now(),
    lib: mergeUploadLib(cloud.lib, local.lib),
    studio: mergeUploadStudio(cloud.studio, local.studio),
    libOk: local.libOk !== false || localLibHasData || Boolean(isPlainObj(cloud.lib) && Array.isArray(cloud.lib.items) && cloud.lib.items.length)
  };
  return out;
}

export function backupKind(obj) {
  if (!isPlainObj(obj)) return null;
  if (backupParts(obj)) return 'studio';
  const lib = isPlainObj(obj.lib) && Array.isArray(obj.lib.items) ? obj.lib
    : (Array.isArray(obj.items) && (obj.kind === 'backup' || isPlainObj(obj.lib) || obj.paper !== undefined || obj.causes !== undefined) ? obj : null);
  if (lib) return (isPlainObj(obj.studio) || obj.kind === 'backup') ? 'full' : 'lib';
  return null;
}

// 把备份里的错题本合并进本机：只补本机没有的 id，已有的一律不动（绝不覆盖用户手上的错题）。
// 严格区分「条目无效跳过」与「IndexedDB 写盘失败」：后者必须报 storage-full，
// 由上层 studioImportBackup 统一回滚，绝不能把写满/权限被拒伪装成「本机已有，未改动」。
async function importLibBackup(lib) {
  const out = { added: 0, skipped: 0, folders: 0, saved: 0, addedKeys: [], prevIndexRaw: undefined, storageFailed: false };
  if (!isPlainObj(lib) || !Array.isArray(lib.items)) return out;
  const db = await openCuotiDB();
  try { out.prevIndexRaw = await idbGet(db, 'idx:本机'); } catch (e) { out.prevIndexRaw = undefined; }
  let cur = null;
  let alt = null;
  try { const v = await readKV(db, 'idx:本机'); if (isPlainObj(v) && Array.isArray(v.items)) cur = v; } catch (e) { /* ignore */ }
  try { const v = await readKV(db, 'lib:本机'); if (isPlainObj(v) && Array.isArray(v.items)) alt = v; } catch (e) { /* ignore */ }
  const base = cur || alt || { items: [] };
  const items = Array.isArray(base.items) ? base.items.slice() : [];
  const have = new Set(items.map((it) => (it && it.id ? String(it.id) : '')).filter(Boolean));
  const addedMeta = [];
  for (const raw of lib.items) {
    if (!isPlainObj(raw) || !raw.id) continue;
    const id = String(raw.id);
    if (have.has(id)) { out.skipped++; continue; }
    const data = isPlainObj(raw.data) && Array.isArray(raw.data.cards) ? raw.data : null;
    if (!data) { out.skipped++; continue; }
    const meta = libIndexMeta(raw, data);
    if (!meta) { out.skipped++; continue; }
    const key = 'item:' + id;
    try { await idbPut(db, key, data); } catch (e) { out.storageFailed = true; continue; }
    out.addedKeys.push(key);
    items.push(meta); addedMeta.push(meta); have.add(id);
    out.added++;
  }
  if (addedMeta.length) {
    const next = Object.assign({}, base, { items });
    // 索引里不想塞整本正文：Studio 与旧编辑器都以 item:<id> 为准
    try { await idbPut(db, 'idx:本机', next); out.saved = 1; } catch (e) { out.storageFailed = true; }
  }
  // 文件夹：按 id 合并，本机已有同名/同 id 的不动
  const folders = readRawFolders();
  const haveF = new Set(folders.map((f) => (typeof f === 'string' ? f : (f && (f.id || f.key)) || '')).filter(Boolean));
  (Array.isArray(lib.folders) ? lib.folders : []).forEach((f) => {
    const fid = typeof f === 'string' ? f : (f && (f.id || f.key) ? String(f.id || f.key) : '');
    if (!fid || haveF.has(fid)) return;
    folders.push(f); haveF.add(fid); out.folders++;
  });
  if (out.folders && !saveJSON('cuoti:folders:v1', folders)) out.storageFailed = true;
  // 错因库：本机没有时才写入，避免把用户已改的错因库冲掉
  try {
    if (isPlainObj(lib.causeBook) && !localStorage.getItem('cuoti:causes:v1') && !saveJSON('cuoti:causes:v1', lib.causeBook)) out.storageFailed = true;
    if (Array.isArray(lib.causeTree) && lib.causeTree.length && !localStorage.getItem('cuoti:ctree:v2') && !saveJSON('cuoti:ctree:v2', lib.causeTree)) out.storageFailed = true;
  } catch (e) { out.storageFailed = true; }
  return out;
}

// 整份备份（错题本 + 图片 + 文件夹 + 错因库 + 进度/历史/设置）是一次事务：
// 先做完所有合法性校验，再记录本机全量快照；lib 与 studio 任一段写盘失败，
// 都把 localStorage 与 IndexedDB 回滚到导入前的精确内容，再抛 storage-full。
// 这样「导入失败：原有数据未改动」才是一句真话，不会出现进度被覆盖而错题没导进来的半截状态。
export async function studioImportBackup(obj, opts) {
  const kind = backupKind(obj);
  if (!kind) throw new Error('bad-backup');
  const studioObj = kind === 'studio' ? obj
    : (kind === 'full' && isPlainObj(obj.studio) ? obj.studio : null);
  const libObj = kind === 'full' && isPlainObj(obj.lib) ? obj.lib
    : (kind === 'lib' ? (Array.isArray(obj.items) ? obj : obj.lib) : null);
  if (studioObj && !backupParts(studioObj)) throw new Error('bad-backup');
  const lsKeys = [KEYS.progress, KEYS.history, KEYS.settings, KEYS.result, KEYS.session, KEYS.vocab,
    KEYS.vocabHistory, SAT_HISTORY_KEY, READING_HISTORY_KEY, READING_LAST_KEY, SAT_WRONG_KEY, READING_WRONG_KEY,
    'cuoti:folders:v1', 'cuoti:causes:v1', 'cuoti:ctree:v2'];
  const snap = {};
  lsKeys.forEach((k) => { snap[k] = readRawStorage(k); });
  let db = null;
  let addedKeys = [];
  let prevIndexRaw = undefined;
  const rollback = async () => {
    lsKeys.forEach((k) => restoreRawStorage(k, snap[k]));
    if (db) {
      for (const key of addedKeys) { try { await idbDelete(db, key); } catch (e) { /* ignore */ } }
      if (prevIndexRaw !== undefined) {
        try {
          if (prevIndexRaw === null) await idbDelete(db, 'idx:本机');
          else await idbPut(db, 'idx:本机', prevIndexRaw);
        } catch (e) { /* ignore */ }
      }
    }
  };
  let res = { added: 0, skipped: 0, folders: 0 };
  try {
    if (libObj) {
      db = await openCuotiDB();
      const libRes = await importLibBackup(libObj);
      res = libRes;
      addedKeys = libRes.addedKeys || [];
      prevIndexRaw = libRes.prevIndexRaw;
      if (libRes.storageFailed) throw new Error('storage-full');
    }
    if (studioObj) studioImport(studioObj, opts);
    return { kind, studio: !!studioObj, added: res.added, skipped: res.skipped, folders: res.folders };
  } catch (e) {
    await rollback();
    throw e;
  }
}

// 500 MB 配额超限兜底：把 trimBackupToLimit 的裁剪结果同步回本机。
// 只删除「原备份里有、裁剪后已移除」的历史条目、回收站条目、图片 base64 附件；
// 绝不删错题卡本体、题目文字、错因、文件夹、复习进度与设置，也不覆盖裁剪期间用户新产生的数据。
// 仅由云端「超过 550 MB 且警告满 7 天仍未处理」流程调用，不在普通版本更新中调用。
export async function studioApplyQuotaTrim(trimmed, original) {
  if (!isPlainObj(trimmed) || !isPlainObj(original)) return { ok: false, history: 0, trash: 0, images: 0 };
  const out = { ok: true, history: 0, trash: 0, images: 0 };
  const oStudio = isPlainObj(original.studio) ? original.studio : {};
  const tStudio = isPlainObj(trimmed.studio) ? trimmed.studio : {};
  const keyOf = (r) => { try { return JSON.stringify(r); } catch (e) { return ''; } };

  // 1. 练习历史：只删被裁剪掉的旧记录，本机新增的记录原样保留
  const HISTORY_FIELDS = [
    [KEYS.history, 'history'], [SAT_HISTORY_KEY, 'satHistory'],
    [READING_HISTORY_KEY, 'readingHistory'], [KEYS.vocabHistory, 'vocabHistory'],
  ];
  for (const [lsKey, field] of HISTORY_FIELDS) {
    const orig = Array.isArray(oStudio[field]) ? oStudio[field] : null;
    const keep = Array.isArray(tStudio[field]) ? tStudio[field] : null;
    if (!orig || !keep) continue;
    const keepSet = new Set(keep.map(keyOf));
    const removed = new Set(orig.filter((r) => !keepSet.has(keyOf(r))).map(keyOf));
    if (!removed.size) continue;
    const cur = loadJSON(lsKey, []);
    if (!Array.isArray(cur)) continue;
    const next = cur.filter((r) => !removed.has(keyOf(r)));
    if (next.length !== cur.length && saveJSON(lsKey, next)) out.history += cur.length - next.length;
  }

  // 2. 回收站：只删原备份里被裁掉的 trash:<id> 键
  const oTrash = original.lib && Array.isArray(original.lib.trash) ? original.lib.trash : [];
  const tTrash = trimmed.lib && Array.isArray(trimmed.lib.trash) ? trimmed.lib.trash : [];
  const keepTrash = new Set(tTrash.map((t) => String(t && t.id)).filter(Boolean));
  const removedTrash = new Set(oTrash.map((t) => String(t && t.id)).filter(Boolean).filter((id) => !keepTrash.has(id)));

  // 3. 错题图片附件：按 item:<id> 逐卡逐图清空被裁剪掉的 data:image base64，其余字段不动
  const oItems = original.lib && Array.isArray(original.lib.items) ? original.lib.items : [];
  const tItems = trimmed.lib && Array.isArray(trimmed.lib.items) ? trimmed.lib.items : [];
  const tById = new Map(tItems.map((it) => [String(it && it.id), it]));
  const IMG_KEYS = ['draft', 'blank', 'board', 'solution', 'solution2'];
  try {
    const db = await openCuotiDB();
    const keys = await idbKeys(db);
    for (const k of keys) {
      if (typeof k !== 'string') continue;
      if (k.indexOf('trash:') === 0 && removedTrash.has(k.slice(6))) {
        if (await idbDelete(db, k)) out.trash++;
      }
    }
    for (const oi of oItems) {
      const id = String(oi && oi.id || '');
      const ti = tById.get(id);
      const oCards = oi && oi.data && Array.isArray(oi.data.cards) ? oi.data.cards : [];
      const tCards = ti && ti.data && Array.isArray(ti.data.cards) ? ti.data.cards : [];
      if (!id || !oCards.length || tCards.length !== oCards.length) continue;
      const cur = await readKV(db, 'item:' + id);
      if (!isPlainObj(cur) || !Array.isArray(cur.cards) || cur.cards.length !== oCards.length) continue;
      // 本机在裁剪后有新编辑则跳过，绝不覆盖用户新数据
      if ((Number(cur.updatedAt) || 0) > (Number(oi.updatedAt) || 0)) continue;
      let hit = false;
      for (let i = 0; i < oCards.length; i++) {
        const oc = oCards[i], tc = tCards[i], cc = cur.cards[i];
        if (!isPlainObj(oc) || !isPlainObj(tc) || !isPlainObj(cc)) continue;
        const oi2 = oc.images, ti2 = tc.images, ci2 = cc.images;
        if (!isPlainObj(oi2) || !isPlainObj(ti2) || !isPlainObj(ci2)) continue;
        for (const ik of IMG_KEYS) {
          const a = oi2[ik], b = ti2[ik], c = ci2[ik];
          if (!Array.isArray(a) || !Array.isArray(b) || !Array.isArray(c) || a.length !== b.length) continue;
          for (let j = 0; j < a.length; j++) {
            if (b[j] === '' && typeof a[j] === 'string' && /^data:image\//i.test(a[j]) && c[j] === a[j]) {
              ci2[ik][j] = '';
              out.images++;
              hit = true;
            }
          }
        }
      }
      if (hit) { try { await idbPut(db, 'item:' + id, cur); } catch (e) { /* 单本失败不影响其余 */ } }
    }
  } catch (e) { out.ok = false; }
  return out;
}

// 把刷词「今日已答」归零（保留已掌握/错词舱/XP），用于清空记录与重置进度后与侧栏口径保持一致
function resetVocabDailyRaw() {
  try {
    const raw = localStorage.getItem(KEYS.vocab);
    if (!raw) return true;
    const v = JSON.parse(raw);
    if (!isPlainObj(v)) return true;
    v.daily = { date: '', count: 0 };
    localStorage.setItem(KEYS.vocab, JSON.stringify(v));
    return true;
  } catch (e) { return false; }
}
// 清空全部历史练习记录（错题训练 + 数学训练 + 阅读训练 + 刷词），保留每道题的掌握进度；失败整体回滚
export function clearStudyRecords() {
  const keys = [KEYS.history, KEYS.result, KEYS.vocabHistory, SAT_HISTORY_KEY, READING_HISTORY_KEY, READING_LAST_KEY];
  const snap = {};
  keys.forEach((k) => { snap[k] = readRawStorage(k); });
  const vocabSnap = readRawStorage(KEYS.vocab);
  const fail = () => {
    keys.forEach((k) => restoreRawStorage(k, snap[k]));
    restoreRawStorage(KEYS.vocab, vocabSnap);
    return false;
  };
  if (!saveHistory([])) return false;
  try {
    localStorage.removeItem(KEYS.result);
    localStorage.removeItem(KEYS.vocabHistory);
    localStorage.removeItem(SAT_HISTORY_KEY);
    localStorage.removeItem(READING_HISTORY_KEY);
    localStorage.removeItem(READING_LAST_KEY);
  } catch (e) { return fail(); }
  if (!resetVocabDailyRaw()) return fail();
  notifyLocalChange();
  return true;
}
// 重置全部复习进度：错题掌握状态、复习间隔、历史记录、断点与数学/阅读错题回顾、刷词今日计数
export function resetStudioProgress() {
  const keys = [KEYS.progress, KEYS.history, KEYS.result, KEYS.session, KEYS.vocabHistory,
    SAT_HISTORY_KEY, READING_HISTORY_KEY, READING_LAST_KEY, SAT_WRONG_KEY, READING_WRONG_KEY,
    SAT_DRAFT_KEY, READING_DRAFT_KEY];
  const snapshot = {};
  keys.forEach((k) => { snapshot[k] = readRawStorage(k); });
  const vocabSnap = readRawStorage(KEYS.vocab);
  const fail = () => {
    keys.forEach((k) => restoreRawStorage(k, snapshot[k]));
    restoreRawStorage(KEYS.vocab, vocabSnap);
    return false;
  };
  if (!saveProgress({ version: 1, cards: {} }) || !saveHistory([])) return fail();
  try {
    [KEYS.result, KEYS.vocabHistory, SAT_HISTORY_KEY, READING_HISTORY_KEY, READING_LAST_KEY,
      SAT_WRONG_KEY, READING_WRONG_KEY, SAT_DRAFT_KEY, READING_DRAFT_KEY].forEach((k) => localStorage.removeItem(k));
  } catch (e) { return fail(); }
  if (!resetVocabDailyRaw()) return fail();
  notifyLocalChange();
  clearActiveSession();
  return true;
}
// 数学训练 / 阅读训练的未完成断点题数（错题训练断点由页面 peekSession 单独统计），用于「数据与备份」面板如实显示断点总数
export function countStudyDrafts() {
  const n = (key) => {
    try {
      const d = JSON.parse(localStorage.getItem(key) || 'null');
      return isPlainObj(d) && Array.isArray(d.qids) ? d.qids.length : 0;
    } catch (e) { return 0; }
  };
  return { sat: n(SAT_DRAFT_KEY), reading: n(READING_DRAFT_KEY) };
}
// 清除全部未提交断点（错题训练 + 数学训练 + 阅读训练）：只删断点，不动任何历史记录与错题本；失败整体回滚
export function clearStudyDrafts() {
  const keys = [KEYS.session, SAT_DRAFT_KEY, READING_DRAFT_KEY];
  const snap = {};
  keys.forEach((k) => { snap[k] = readRawStorage(k); });
  try {
    keys.forEach((k) => localStorage.removeItem(k));
  } catch (e) {
    keys.forEach((k) => restoreRawStorage(k, snap[k]));
    return false;
  }
  notifyLocalChange();
  return true;
}
// 给使用独立 localStorage 键的模块（数学训练 / 阅读训练）用：数据落盘后通知云同步打脏标记
export function markLocalDirty() {
  notifyLocalChange();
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