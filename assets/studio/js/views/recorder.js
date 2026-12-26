// 三把刷 · 录错题
// 题目放进画布 → 用触控笔 / 手指 / 鼠标直接写讲解 → 画布 + 麦克风录成视频
// 视频自动存进浏览器本机的 IndexedDB（离线也能回看），同时支持下载。
import { icon } from '../icons.js';
import { toast, openModal, closeModal, confirmDialog } from '../ui.js';
import { escapeHtml } from '../store.js';

const W = 1280;
const H = 800;
const DB_NAME = 'sanbashua_recorder';
const STORE_NAME = 'videos';
const LS_MIC = 'cuoti:record:mic:v1';
const MAX_IMAGE_BYTES = 24 * 1024 * 1024;

const COLORS = [
  { key: 'ink', label: '黑色', value: '#1f1c19' },
  { key: 'red', label: '红色', value: '#c2410c' },
  { key: 'blue', label: '蓝色', value: '#2f6fb0' }
];

// ---------- 本机视频库（独立 IndexedDB，不碰旧错题本的 cuoti 库） ----------
let dbPromise = null;
let persistAsked = false;

function openDB() {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('本机存储不可用'));
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      let req;
      try { req = indexedDB.open(DB_NAME, 1); } catch (e) { reject(e); return; }
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          try { store.createIndex('createdAt', 'createdAt', { unique: false }); } catch (e) { /* 旧环境忽略 */ }
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          try { db.close(); } catch (e) { /* ignore */ }
          dbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => reject(req.error || new Error('打开本机存储失败'));
      req.onblocked = () => reject(new Error('本机存储被其他页面占用'));
    });
  }
  return dbPromise.catch((err) => { dbPromise = null; throw err; });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('写入失败'));
    tx.onabort = () => reject(tx.error || new Error('写入被中止'));
  });
}

async function getAllVideos() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    let req;
    try {
      req = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).getAll();
    } catch (e) { reject(e); return; }
    req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
    req.onerror = () => reject(req.error || new Error('读取失败'));
  });
}

async function putVideo(rec) {
  const db = await openDB();
  const tx = db.transaction(STORE_NAME, 'readwrite');
  tx.objectStore(STORE_NAME).put(rec);
  await txDone(tx);
}

async function deleteVideoFromDB(id) {
  const db = await openDB();
  const tx = db.transaction(STORE_NAME, 'readwrite');
  tx.objectStore(STORE_NAME).delete(id);
  await txDone(tx);
}

function askPersist() {
  if (persistAsked) return;
  persistAsked = true;
  try {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      navigator.storage.persist().catch(() => {});
    }
  } catch (e) { /* ignore */ }
}

// ---------- 小工具 ----------
function fmtClock(ms) {
  const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}

function fmtSize(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return Math.max(1, Math.round(n / 1024)) + ' KB';
  if (n < 1024 * 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + ' MB';
  return (n / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
}

function fmtWhen(ts) {
  const d = new Date(Number(ts) || Date.now());
  const now = new Date();
  const hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  const md = (d.getMonth() + 1) + '月' + d.getDate() + '日';
  if (d.getFullYear() === now.getFullYear()) return md + ' ' + hm;
  return d.getFullYear() + '年' + md + ' ' + hm;
}

function defaultTitle(ts) {
  const d = new Date(Number(ts) || Date.now());
  const hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  return '录题 · ' + (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + hm;
}

function downloadName(title, ext) {
  const base = String(title || '录题')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/-+/g, '-')
    .replace(/^[-\s]+|[-\s]+$/g, '')
    .slice(0, 60) || '录题';
  const d = new Date();
  const stamp = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0')
    + '-' + String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0');
  return base + '-' + stamp + '.' + (ext || 'webm');
}

function pickMime() {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return '';
  const cands = [
    // Safari 支持完整 MP4（H.264 + AAC）时优先 MP4；Chromium 不支持 AAC，走 WebM，保证本机可回放
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
    'video/mp4'
  ];
  for (let i = 0; i < cands.length; i++) {
    try { if (MediaRecorder.isTypeSupported(cands[i])) return cands[i]; } catch (e) { /* ignore */ }
  }
  return '';
}

function loadMicPref() {
  try { return localStorage.getItem(LS_MIC) !== '0'; } catch (e) { return true; }
}
function saveMicPref(on) {
  try { localStorage.setItem(LS_MIC, on ? '1' : '0'); } catch (e) { /* ignore */ }
}

function loadImageSrc(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const remote = /^https?:/i.test(src);
    if (remote) img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!img.naturalWidth || !img.naturalHeight) { reject(new Error('图片内容为空')); return; }
      resolve(img);
    };
    img.onerror = () => reject(new Error(remote ? '这张网络图片不允许放进画布，请先保存后上传' : '图片读取失败，换一张试试'));
    img.src = src;
  });
}


// 没有题目图的文字错题：生成一张干净的题目纸作为画布底图，仍然可以直接书写、录制
function wrapSheetLines(g, text, maxWidth, maxLines) {
  const raw = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
  if (!raw) return [];
  const lines = [];
  let cur = '';
  let truncated = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    const test = cur + ch;
    if (cur && g.measureText(test).width > maxWidth) {
      lines.push(cur);
      cur = ch;
      if (lines.length >= maxLines) { truncated = true; cur = ''; break; }
    } else {
      cur = test;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  else if (cur && lines.length >= maxLines) truncated = true;
  if (truncated && lines.length) {
    const last = lines[lines.length - 1] || '';
    lines[lines.length - 1] = last.slice(0, Math.max(1, last.length - 1)) + '…';
  }
  return lines;
}

function makeCardSheet(card) {
  const isRead = card && card.mode === 'read';
  const sheet = document.createElement('canvas');
  sheet.width = W;
  sheet.height = H;
  const g = sheet.getContext('2d');
  if (!g) return '';
  const font = '"HarmonyOS Sans SC", "Noto Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#f4f0e8';
  g.fillRect(0, 0, W, 88);
  g.fillStyle = '#7a6a5a';
  g.font = '600 25px ' + font;
  g.fillText('三把刷 · 错题本 · ' + (isRead ? '阅读' : '数学'), 64, 56);

  let y = 156;
  const title = String((card && card.title) || '未命名错题').trim();
  g.fillStyle = '#1f1c19';
  g.font = '700 46px ' + font;
  wrapSheetLines(g, title, W - 128, 4).forEach((line) => {
    g.fillText(line, 64, y);
    y += 64;
  });

  const meta = [(card && card.docTitle), (card && card.paper), (card && card.topic)].filter((v, i, arr) => v && arr.indexOf(v) === i).join(' · ');
  if (meta) {
    g.fillStyle = '#7b746b';
    g.font = '400 24px ' + font;
    wrapSheetLines(g, meta, W - 128, 1).forEach((line) => { g.fillText(line, 64, y); });
    y += 42;
  }

  g.strokeStyle = '#e5dfd4';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(64, y);
  g.lineTo(W - 64, y);
  g.stroke();
  y += 64;

  const rows = [];
  if (card && card.point && card.point !== title) rows.push(['考点', card.point]);
  if (card && Array.isArray(card.reasons) && card.reasons.length) rows.push(['错因', card.reasons.join(' / ')]);
  if (card && card.wrong) rows.push(['怎么做错的', card.wrong]);
  rows.slice(0, 3).forEach(([label, value]) => {
    if (y > H - 210) return;
    g.fillStyle = '#9a5b3c';
    g.font = '700 23px ' + font;
    g.fillText(label, 64, y);
    y += 42;
    g.fillStyle = '#2b2722';
    g.font = '400 29px ' + font;
    const lines = wrapSheetLines(g, value, W - 128, 3);
    lines.forEach((line) => {
      if (y > H - 92) return;
      g.fillText(line, 64, y);
      y += 44;
    });
    y += 26;
  });

  g.fillStyle = '#a39b90';
  g.font = '400 21px ' + font;
  g.fillText('在画布上直接书写讲解', 64, H - 44);
  try { return sheet.toDataURL('image/png'); } catch (e) { return ''; }
}

// ---------- 录题视图 ----------
export function mountRecorder(host, ctx, opts) {
  const onPhase = opts && typeof opts.onPhase === 'function' ? opts.onPhase : null;
  // 从数学/阅读错题本进入录题时只列当前学科的错题；从工作台直接进入仍可看到全部错题
  const subject = opts && (opts.subject === 'read' || opts.subject === 'math') ? opts.subject : '';
  let destroyed = false;
  let strokes = [];
  let currentStroke = null;
  let bgImg = null;
  let bgLabel = '';
  let bgToken = 0;
  let tool = 'pen';
  let penColor = COLORS[0].value;
  let penSize = 5;
  let lastPenAt = 0;

  // 录制状态：idle | starting | recording | stopping
  let phase = 'idle';
  let mediaRecorder = null;
  let recStream = null;
  let micStream = null;
  let chunks = [];
  let startedAt = 0;
  let recordingDuration = 0;
  let timerId = 0;
  let startingCancelled = false;

  let records = [];
  let recordsLoaded = false;
  let storeError = false;
  let rafId = 0;

  const supported = typeof MediaRecorder === 'function'
    && typeof HTMLCanvasElement !== 'undefined'
    && typeof HTMLCanvasElement.prototype.captureStream === 'function';

  host.innerHTML =
    '<div class="rec-view" data-rec-view data-phase="idle">' +
      '<div class="rec-intro">' +
        '<div>' +
          '<div class="rec-eyebrow">' + icon('video', 'sm') + '<span>录错题</span></div>' +
          '<h1>录错题视频</h1>' +
        '</div>' +
        '<div class="rec-local-tip">' + icon('info', 'sm') + '<span>仅存本机</span></div>' +
      '</div>' +

      '<div class="rec-stage">' +
        '<div class="rec-board-col">' +
          '<div class="rec-board-wrap" data-rec-board>' +
            '<canvas id="recCanvas" class="rec-canvas" width="' + W + '" height="' + H + '" aria-label="录题画布：用触控笔、手指或鼠标直接在题目上书写讲解">你的浏览器不支持画布。</canvas>' +
            '<div class="rec-board-empty" data-rec-empty>' +
              icon('video') +
              '<b>选择或上传题目</b>' +
            '</div>' +
          '</div>' +
          '<div class="rec-tools" role="toolbar" aria-label="书写工具">' +
            '<div class="rec-toolgroup">' +
              '<button class="rec-tool active" type="button" data-rec-tool="pen" aria-pressed="true" title="用笔书写">' + icon('pen', 'sm') + '<span>笔</span></button>' +
              '<button class="rec-tool" type="button" data-rec-tool="eraser" aria-pressed="false" title="橡皮擦">' + icon('eraser', 'sm') + '<span>橡皮</span></button>' +
            '</div>' +
            '<span class="rec-sep" aria-hidden="true"></span>' +
            '<div class="rec-toolgroup rec-colors" role="group" aria-label="笔色">' +
              COLORS.map((c, i) => '<button class="rec-color' + (i === 0 ? ' active' : '') + '" type="button" data-rec-color="' + c.value + '" aria-label="' + c.label + '" aria-pressed="' + (i === 0 ? 'true' : 'false') + '" title="' + c.label + '"><i style="background:' + c.value + '"></i></button>').join('') +
            '</div>' +
            '<div class="rec-toolgroup rec-sizes" role="group" aria-label="笔粗">' +
              '<button class="rec-size" type="button" data-rec-size="3" aria-pressed="false" title="细笔">细</button>' +
              '<button class="rec-size active" type="button" data-rec-size="5" aria-pressed="true" title="中笔">中</button>' +
              '<button class="rec-size" type="button" data-rec-size="8" aria-pressed="false" title="粗笔">粗</button>' +
            '</div>' +
            '<span class="rec-sep" aria-hidden="true"></span>' +
            '<div class="rec-toolgroup">' +
              '<button class="rec-tool" type="button" data-rec-undo title="撤销上一笔（Ctrl / ⌘ + Z）" disabled>' + icon('undo', 'sm') + '<span>撤销</span></button>' +
              '<button class="rec-tool" type="button" data-rec-clear-ink title="清空画布上的笔迹（保留题目）" disabled>' + icon('trash', 'sm') + '<span>清空笔迹</span></button>' +
            '</div>' +
          '</div>' +
        '</div>' +

        '<aside class="rec-side">' +
          '<section class="rec-card rec-card-bg" aria-labelledby="recBgTitle">' +
            '<h2 id="recBgTitle">' + icon('note', 'sm') + '<span>题目</span></h2>' +
            '<div class="rec-bgrow">' +
              '<p class="rec-bgname" data-rec-bgname>还没有题目图</p>' +
              '<button class="rec-bgclear" type="button" data-rec-bg-clear hidden title="移除题目图，保留笔迹">移除</button>' +
            '</div>' +
            '<div class="rec-bgbtns">' +
              '<button class="btn sm" type="button" data-rec-pick-card>' + icon('book', 'sm') + '<span>从错题本选</span></button>' +
              '<button class="btn sm" type="button" data-rec-upload>' + icon('upload', 'sm') + '<span>上传题目图</span></button>' +
            '</div>' +
            '<input type="file" accept="image/*" data-rec-file hidden aria-label="选择题目图片">' +
          '</section>' +

          '<section class="rec-card rec-card-run" aria-labelledby="recRunTitle">' +
            '<h2 id="recRunTitle">' + icon('record', 'sm') + '<span>录制讲解</span></h2>' +
            '<div class="rec-statusrow">' +
              '<span class="rec-badge" data-rec-badge><i></i><span data-rec-badge-text>待录制</span></span>' +
              '<span class="rec-clock" data-rec-clock>00:00</span>' +
            '</div>' +
            '<label class="rec-field"><span>标题（可选）</span><input class="rec-input" type="text" maxlength="60" data-rec-title autocomplete="off"></label>' +
            '<label class="rec-mic" data-rec-micwrap><input type="checkbox" data-rec-mic><span class="rec-mic-ui">' + icon('mic', 'sm') + '<span>同时录麦克风讲解</span></span></label>' +
            '<button class="btn primary rec-mainbtn" type="button" data-rec-start>' + icon('record', 'sm') + '<span>开始录制</span></button>' +
            '<button class="btn danger rec-mainbtn" type="button" data-rec-stop hidden>' + icon('stop', 'sm') + '<span data-rec-stop-text>结束并保存</span></button>' +
            '<p class="rec-hint" data-rec-status role="status" aria-live="polite">' + (supported ? '' : '浏览器不支持画布录制，请换用新版 Chrome / Edge / Safari。') + '</p>' +
          '</section>' +
        '</aside>' +
      '</div>' +

      '<section class="rec-library" aria-labelledby="recLibTitle">' +
        '<div class="rec-lib-head">' +
          '<div>' +
            '<h2 id="recLibTitle">已保存的录题视频 <span class="chip" data-rec-count>0</span></h2>' +
            '<p data-rec-store-note></p>' +
          '</div>' +
        '</div>' +
        '<div class="rec-list" data-rec-list></div>' +
      '</section>' +
    '</div>';

  const view = host.querySelector('[data-rec-view]');
  const canvas = host.querySelector('#recCanvas');
  const boardWrap = host.querySelector('[data-rec-board]');
  const emptyOverlay = host.querySelector('[data-rec-empty]');
  const fileInput = host.querySelector('[data-rec-file]');
  const titleInput = host.querySelector('[data-rec-title]');
  const micToggle = host.querySelector('[data-rec-mic]');
  const startBtn = host.querySelector('[data-rec-start]');
  const stopBtn = host.querySelector('[data-rec-stop]');
  const stopText = host.querySelector('[data-rec-stop-text]');
  const badge = host.querySelector('[data-rec-badge]');
  const badgeText = host.querySelector('[data-rec-badge-text]');
  const clockEl = host.querySelector('[data-rec-clock]');
  const statusEl = host.querySelector('[data-rec-status]');
  const bgNameEl = host.querySelector('[data-rec-bgname]');
  const bgClearBtn = host.querySelector('[data-rec-bg-clear]');
  const undoBtn = host.querySelector('[data-rec-undo]');
  const clearInkBtn = host.querySelector('[data-rec-clear-ink]');
  const countEl = host.querySelector('[data-rec-count]');
  const storeNoteEl = host.querySelector('[data-rec-store-note]');
  const listEl = host.querySelector('[data-rec-list]');
  const micWrap = host.querySelector('[data-rec-micwrap]');

  if (!canvas || !canvas.getContext) { host.innerHTML = '<div class="rec-card">当前浏览器不支持画布。</div>'; return { isRecording: () => false, destroy() {} }; }
  const displayCtx = canvas.getContext('2d');
  const bgCanvas = document.createElement('canvas');
  bgCanvas.width = W; bgCanvas.height = H;
  const bgCtx = bgCanvas.getContext('2d');
  const inkCanvas = document.createElement('canvas');
  inkCanvas.width = W; inkCanvas.height = H;
  const inkCtx = inkCanvas.getContext('2d');
  if (!displayCtx || !bgCtx || !inkCtx) { host.innerHTML = '<div class="rec-card">当前浏览器不支持画布。</div>'; return { isRecording: () => false, destroy() {} }; }

  // ---------- 画布绘制 ----------
  function paint() {
    displayCtx.save();
    displayCtx.globalCompositeOperation = 'source-over';
    displayCtx.fillStyle = '#ffffff';
    displayCtx.fillRect(0, 0, W, H);
    displayCtx.drawImage(bgCanvas, 0, 0);
    displayCtx.drawImage(inkCanvas, 0, 0);
    displayCtx.restore();
  }
  function schedulePaint() {
    if (rafId) return;
    rafId = requestAnimationFrame(() => { rafId = 0; if (!destroyed) paint(); });
  }
  function flushPaint() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    paint();
  }
  function drawBg() {
    bgCtx.save();
    bgCtx.globalCompositeOperation = 'source-over';
    bgCtx.fillStyle = '#ffffff';
    bgCtx.fillRect(0, 0, W, H);
    if (bgImg) {
      const iw = bgImg.naturalWidth || bgImg.width || 1;
      const ih = bgImg.naturalHeight || bgImg.height || 1;
      const pad = 26;
      const scale = Math.min((W - pad * 2) / iw, (H - pad * 2) / ih);
      const dw = iw * scale;
      const dh = ih * scale;
      bgCtx.drawImage(bgImg, (W - dw) / 2, (H - dh) / 2, dw, dh);
    }
    bgCtx.restore();
  }

  function applyStrokeStyle(c, s) {
    c.globalCompositeOperation = s.tool === 'eraser' ? 'destination-out' : 'source-over';
    c.strokeStyle = s.tool === 'eraser' ? '#000000' : s.color;
    c.fillStyle = s.tool === 'eraser' ? '#000000' : s.color;
    c.lineCap = 'round';
    c.lineJoin = 'round';
  }
  function drawDot(c, p, s) {
    applyStrokeStyle(c, s);
    c.beginPath();
    c.arc(p.x, p.y, Math.max(0.8, p.w / 2), 0, Math.PI * 2);
    c.fill();
  }
  function drawSeg(c, a, b, s) {
    applyStrokeStyle(c, s);
    c.lineWidth = Math.max(0.8, (a.w + b.w) / 2);
    c.beginPath();
    c.moveTo(a.x, a.y);
    c.lineTo(b.x, b.y);
    c.stroke();
  }
  function drawWholeStroke(c, s) {
    const pts = s.points || [];
    if (!pts.length) return;
    if (pts.length === 1) { drawDot(c, pts[0], s); return; }
    for (let i = 1; i < pts.length; i++) drawSeg(c, pts[i - 1], pts[i], s);
  }
  function redrawInk() {
    inkCtx.save();
    inkCtx.globalCompositeOperation = 'source-over';
    inkCtx.clearRect(0, 0, W, H);
    inkCtx.restore();
    strokes.forEach((s) => drawWholeStroke(inkCtx, s));
  }
  function syncEmptyOverlay() {
    if (emptyOverlay) emptyOverlay.hidden = !!(bgImg || strokes.length || currentStroke);
  }
  function syncToolButtons() {
    undoBtn.disabled = !strokes.length || phase === 'stopping';
    clearInkBtn.disabled = !strokes.length || phase !== 'idle';
  }

  function clearInk(andToast) {
    if (!strokes.length) return;
    strokes = [];
    currentStroke = null;
    inkCtx.save();
    inkCtx.globalCompositeOperation = 'source-over';
    inkCtx.clearRect(0, 0, W, H);
    inkCtx.restore();
    flushPaint();
    syncEmptyOverlay();
    syncToolButtons();
    if (andToast) toast('已清空笔迹，题目保留');
  }
  function undoStroke() {
    if (!strokes.length || phase === 'stopping') return;
    strokes.pop();
    currentStroke = null;
    redrawInk();
    flushPaint();
    syncEmptyOverlay();
    syncToolButtons();
  }

  function evtPos(e) {
    const r = canvas.getBoundingClientRect();
    const rw = r.width || 1;
    const rh = r.height || 1;
    const x = Math.max(0, Math.min(W, (e.clientX - r.left) * (W / rw)));
    const y = Math.max(0, Math.min(H, (e.clientY - r.top) * (H / rh)));
    return { x, y, w: 0 };
  }
  function pointWidth(e, base, kind) {
    if (kind === 'eraser') {
      if (base <= 3) return 26;
      if (base <= 5) return 40;
      return 54;
    }
    if (e.pointerType === 'pen' && typeof e.pressure === 'number' && e.pressure > 0) {
      return base * (0.55 + Math.min(1, e.pressure) * 0.75);
    }
    return base;
  }

  function onPointerMove(e) {
    const s = currentStroke;
    if (!s || s._pid !== e.pointerId) return;
    if (e.pointerType === 'pen') lastPenAt = Date.now();
    e.preventDefault();
    const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
    const raw = events && events.length ? events : [e];
    for (let i = 0; i < raw.length; i++) {
      const ev = raw[i];
      const p = evtPos(ev);
      p.w = pointWidth(ev, penSize, s.tool);
      const prev = s.points[s.points.length - 1];
      if (prev && Math.hypot(p.x - prev.x, p.y - prev.y) < 0.35) continue;
      s.points.push(p);
      drawSeg(inkCtx, prev, p, s);
    }
    schedulePaint();
  }
  function endStroke(e) {
    const s = currentStroke;
    if (!s) return;
    if (e && e.pointerId !== undefined && s._pid && e.pointerId !== s._pid) return;
    if (e && e.clientX !== undefined && e.clientY !== undefined) {
      const p = evtPos(e);
      p.w = pointWidth(e, penSize, s.tool);
      const prev = s.points[s.points.length - 1];
      if (prev && Math.hypot(p.x - prev.x, p.y - prev.y) >= 0.35) {
        s.points.push(p);
        drawSeg(inkCtx, prev, p, s);
      }
    }
    if (e && e.pointerType === 'pen') lastPenAt = Date.now();
    try { if (e && e.pointerId !== undefined) canvas.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    currentStroke = null;
    flushPaint();
    syncEmptyOverlay();
    syncToolButtons();
  }
  function onPointerCancel(e) {
    if (!currentStroke) return;
    if (e && e.pointerId !== undefined && currentStroke._pid && e.pointerId !== currentStroke._pid) return;
    currentStroke = null;
    flushPaint();
    syncEmptyOverlay();
    syncToolButtons();
  }

  function bindCanvasEvents() {
    canvas.addEventListener('pointerdown', (e) => {
      if (phase === 'stopping' || phase === 'starting') return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (tool === 'eraser' && !strokes.some((st) => st.tool === 'pen')) return;
      if (e.pointerType === 'touch') {
        // 防手掌误触：只在笔正按着画布（一笔没写完）时忽略手指/手掌；笔一抬起，手指随时能画
        if (currentStroke) return;
      }
      if (e.pointerType === 'pen') {
        lastPenAt = Date.now();
        // 手掌先落下时把误触的那一笔撤掉，改由触控笔开始
        if (currentStroke && currentStroke._type === 'touch') {
          const idx = strokes.indexOf(currentStroke);
          if (idx !== -1) strokes.splice(idx, 1);
          currentStroke = null;
          redrawInk();
        }
      }
      if (currentStroke) return;
      e.preventDefault();
      const p = evtPos(e);
      p.w = pointWidth(e, penSize, tool);
      const s = { tool, color: penColor, points: [p], _pid: e.pointerId, _type: e.pointerType || 'mouse' };
      currentStroke = s;
      strokes.push(s);
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      drawDot(inkCtx, p, s);
      flushPaint();
      syncEmptyOverlay();
      syncToolButtons();
    });
    // 手指也能画（iOS Safari / 各安卓 WebView 兜底）：画布上的触摸不许被浏览器拿去滚动/缩放/长按
    canvas.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    canvas.addEventListener('touchmove', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    canvas.addEventListener('pointermove', onPointerMove, { passive: false });
    canvas.addEventListener('pointerup', endStroke);
    canvas.addEventListener('pointercancel', onPointerCancel);
    canvas.addEventListener('lostpointercapture', () => {
      if (currentStroke) { currentStroke = null; flushPaint(); syncEmptyOverlay(); syncToolButtons(); }
    });
    canvas.addEventListener('contextmenu', (e) => { if (phase !== 'idle') e.preventDefault(); });
  }
  bindCanvasEvents();

  // ---------- 题目背景 ----------
  function updateBgUI() {
    if (bgNameEl) bgNameEl.textContent = bgImg ? (bgLabel || '题目已就位') : '还没有题目图';
    if (bgNameEl) bgNameEl.classList.toggle('ready', !!bgImg);
    if (bgClearBtn) bgClearBtn.hidden = !bgImg || phase !== 'idle';
    const disableBg = phase !== 'idle';
    host.querySelectorAll('[data-rec-pick-card], [data-rec-upload]').forEach((b) => { b.disabled = disableBg; });
    if (bgClearBtn) bgClearBtn.disabled = disableBg;
  }

  async function setBackground(src, label) {
    if (phase !== 'idle') { toast('正在录制，暂时不能更换题目'); return false; }
    const token = ++bgToken;
    let img;
    try {
      img = await loadImageSrc(src);
    } catch (e) {
      if (!destroyed && token === bgToken) toast((e && e.message) || '题目图片加载失败');
      return false;
    }
    if (destroyed || token !== bgToken) return false;
    if (phase !== 'idle') { toast('正在录制，暂时不能更换题目'); return false; }
    if (strokes.length) {
      const ok = await confirmDialog({
        title: '更换题目？',
        message: '更换题目会清空画布上的手写笔迹，当前书写会丢失。',
        confirmText: '换题目',
        cancelText: '保留当前题目'
      });
      if (!ok || destroyed || token !== bgToken) return false;
      if (phase !== 'idle') { toast('正在录制，暂时不能更换题目'); return false; }
    }
    clearInk(false);
    bgImg = img;
    bgLabel = label || '题目已就位';
    drawBg();
    flushPaint();
    updateBgUI();
    syncEmptyOverlay();
    return true;
  }

  function handleFile(file) {
    if (!file) return;
    const isImg = (file.type && /^image\//i.test(file.type)) || /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name || '');
    if (!isImg) { toast('请选择题目图片（PNG、JPG、WebP 等）'); return; }
    if (file.size && file.size > MAX_IMAGE_BYTES) { toast('图片超过 24MB，请先压缩后再上传'); return; }
    if (phase !== 'idle') { toast('正在录制，暂时不能更换题目'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      if (destroyed) return;
      setBackground(String(reader.result || ''), '题目 · ' + (file.name || '图片'));
    };
    reader.onerror = () => toast('图片读取失败，请再试一次');
    reader.readAsDataURL(file);
  }

  function pickFromCards() {
    if (phase !== 'idle') { toast('正在录制，暂时不能更换题目'); return; }
    const cards = ((ctx && ctx.data && Array.isArray(ctx.data.cards)) ? ctx.data.cards : [])
      .filter((c) => c && c.id && (!subject || (subject === 'read' ? c.mode === 'read' : c.mode !== 'read')));
    const nbLabel = subject === 'read' ? '阅读错题本' : subject === 'math' ? '数学错题本' : '错题本';
    const newHref = subject === 'read' ? '#/notebook?mode=read&new=1' : (subject === 'math' ? '#/notebook?mode=math&new=1' : '#/notebook?new=1');
    if (!cards.length) {
      openModal({
        title: '从' + nbLabel + '选题目',
        body: '<div class="rec-picker"><p class="rec-picker-tip">' + nbLabel + '还是空的。</p></div>',
        foot: '<button class="btn ghost" type="button" data-modal-close>关闭</button>' +
          '<a class="btn primary" href="' + newHref + '" data-modal-close>' + icon('note', 'sm') + '<span>去新增错题</span></a>'
      });
      return;
    }
    const sorted = cards.slice().sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
    const items = [];
    sorted.forEach((c) => {
      const imgs = (Array.isArray(c.questionImages) ? c.questionImages : []).filter((src) => typeof src === 'string' && src);
      const title = c.title || c.docTitle || '未命名错题';
      const sub = [c.docTitle, c.mode === 'read' ? '阅读' : '数学'].filter(Boolean).join(' · ');
      if (imgs.length) {
        imgs.forEach((src) => items.push({ kind: 'image', src, title, sub }));
      } else {
        // 没有题目图的错题也列出来：带入时自动生成题目纸，不再只剩「没有带图的错题」一句提示
        items.push({ kind: 'text', card: c, title, sub: sub + ' · 文字题纸' });
      }
    });
    if (!items.length) { toast('没有找到可用的错题'); return; }
    const capped = items.length > 120;
    const shown = capped ? items.slice(0, 120) : items;
    let html = '<div class="rec-picker">' + (capped ? '<p class="rec-picker-tip">仅显示最近 120 道。</p>' : '') + '<div class="rec-picker-list">';
    shown.forEach((it, i) => {
      const thumb = it.kind === 'image'
        ? '<span class="rec-pick-thumb"><img loading="lazy" alt="" src="' + escapeHtml(it.src) + '"></span>'
        : '<span class="rec-pick-thumb" style="display:flex;align-items:center;justify-content:center;background:var(--surface-2);color:var(--muted)">' + icon('note') + '</span>';
      html += '<button class="rec-pick-item" type="button" data-rec-pick="' + i + '">' +
        thumb +
        '<span class="rec-pick-text"><b>' + escapeHtml(it.title) + '</b><small>' + escapeHtml(it.sub || '') + '</small></span>' +
      '</button>';
    });
    html += '</div></div>';
    openModal({
      title: '从' + nbLabel + '选题目',
      wide: true,
      body: html,
      onMount(modal) {
        modal.querySelectorAll('[data-rec-pick]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const idx = Number(btn.getAttribute('data-rec-pick'));
            const it = shown[idx];
            if (!it) return;
            if (it.kind === 'text') {
              const sheet = makeCardSheet(it.card);
              if (!sheet) { toast('这道题生成题目纸失败，可以改用上传题目图片'); return; }
              closeModal();
              setBackground(sheet, '错题 · ' + it.title);
              return;
            }
            closeModal();
            setBackground(it.src, '错题 · ' + it.title);
          });
        });
      }
    });
  }

  function removeBackground() {
    if (phase !== 'idle') { toast('正在录制，暂时不能移除题目'); return; }
    if (!bgImg) return;
    bgToken++;
    bgImg = null;
    bgLabel = '';
    drawBg();
    flushPaint();
    updateBgUI();
    syncEmptyOverlay();
  }

  // ---------- 工具与按钮 ----------
  function setTool(next) {
    tool = next === 'eraser' ? 'eraser' : 'pen';
    host.querySelectorAll('[data-rec-tool]').forEach((b) => {
      const on = b.getAttribute('data-rec-tool') === tool;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    canvas.style.cursor = tool === 'eraser' ? 'cell' : 'crosshair';
  }
  function setColor(value) {
    const found = COLORS.find((c) => c.value === value);
    if (!found) return;
    penColor = found.value;
    host.querySelectorAll('[data-rec-color]').forEach((b) => {
      const on = b.getAttribute('data-rec-color') === penColor;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (tool === 'eraser') setTool('pen');
  }
  function setSize(value) {
    const n = Number(value);
    if (![3, 5, 8].includes(n)) return;
    penSize = n;
    host.querySelectorAll('[data-rec-size]').forEach((b) => {
      const on = Number(b.getAttribute('data-rec-size')) === penSize;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function updateStatus(text) {
    if (statusEl) statusEl.textContent = text;
  }

  function updateTimer(ms) {
    if (clockEl) clockEl.textContent = fmtClock(ms);
  }

  function stopTimer() {
    if (timerId) { clearInterval(timerId); timerId = 0; }
  }
  function startTimer() {
    stopTimer();
    updateTimer(0);
    timerId = setInterval(() => {
      if (destroyed) return;
      if (phase === 'recording') {
        updateTimer(Date.now() - startedAt);
        // 定时补画当前帧：即使关了麦克风又没有落笔，视频时长也不会停在上一帧
        flushPaint();
      }
    }, 250);
  }

  function updateButtons() {
    const busy = phase !== 'idle';
    view.setAttribute('data-phase', phase);
    view.classList.toggle('is-recording', phase === 'recording');
    if (badgeText) {
      badgeText.textContent = phase === 'recording' ? '录制中' : phase === 'starting' ? '准备中' : phase === 'stopping' ? '保存中' : '待录制';
    }
    if (badge) badge.classList.toggle('live', phase === 'recording');
    startBtn.hidden = busy;
    startBtn.disabled = !supported || busy;
    stopBtn.hidden = !busy;
    stopBtn.disabled = phase === 'stopping';
    stopBtn.classList.toggle('danger', phase !== 'starting');
    stopBtn.classList.toggle('ghost', phase === 'starting');
    if (stopText) stopText.textContent = phase === 'starting' ? '取消' : phase === 'stopping' ? '正在保存…' : '结束并保存';
    if (titleInput) titleInput.disabled = busy;
    if (micToggle) micToggle.disabled = busy;
    if (undoBtn) undoBtn.disabled = !strokes.length || phase === 'stopping';
    if (clearInkBtn) clearInkBtn.disabled = !strokes.length || phase !== 'idle';
    const disableBg = busy;
    host.querySelectorAll('[data-rec-pick-card], [data-rec-upload]').forEach((b) => { b.disabled = disableBg; });
    if (bgClearBtn) bgClearBtn.hidden = !bgImg || busy;
    host.querySelectorAll('[data-rec-tool], [data-rec-color], [data-rec-size]').forEach((b) => {
      b.disabled = phase === 'starting' || phase === 'stopping';
    });
  }

  function setPhase(next) {
    const prev = phase;
    phase = next;
    updateButtons();
    if (prev !== next && onPhase) { try { onPhase(next); } catch (e) { /* 阶段回调失败不影响录制 */ } }
  }

  // ---------- 录制 ----------
  function stopMediaTracks() {
    try { if (recStream) recStream.getTracks().forEach((t) => { try { t.stop(); } catch (e) {} }); } catch (e) {}
    try { if (micStream) micStream.getTracks().forEach((t) => { try { t.stop(); } catch (e) {} }); } catch (e) {}
  }

  function makeThumb() {
    try {
      const tc = document.createElement('canvas');
      tc.width = 360;
      tc.height = 225;
      const tctx = tc.getContext('2d');
      if (!tctx) return '';
      tctx.fillStyle = '#ffffff';
      tctx.fillRect(0, 0, tc.width, tc.height);
      // 16:10 缩略图：先铺满白底，再等比放大裁切中间部分
      const srcRatio = W / H;
      const dstRatio = tc.width / tc.height;
      let sw = W, sh = H, sx = 0, sy = 0;
      if (srcRatio > dstRatio) { sw = H * dstRatio; sx = (W - sw) / 2; }
      else { sh = W / dstRatio; sy = (H - sh) / 2; }
      tctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, tc.width, tc.height);
      return tc.toDataURL('image/jpeg', 0.7);
    } catch (e) { return ''; }
  }

  function failRecording(message, quiet) {
    stopTimer();
    stopMediaTracks();
    mediaRecorder = null;
    recStream = null;
    micStream = null;
    chunks = [];
    startingCancelled = false;
    if (destroyed) return;
    updateTimer(0);
    setPhase('idle');
    if (message) {
      updateStatus(message);
      if (!quiet) toast(message);
    }
  }

  async function startRecording() {
    if (phase !== 'idle' || destroyed) return;
    if (!supported) { toast('当前浏览器不支持画布录制，请换用新版 Chrome / Edge / Safari'); return; }
    startingCancelled = false;
    setPhase('starting');
    updateTimer(0);
    updateStatus(micToggle && micToggle.checked ? '正在准备录制，如弹出麦克风授权请允许…' : '正在准备录制…');

    let audioStream = null;
    let micNote = '';
    if (micToggle && micToggle.checked) {
      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
        micNote = '当前环境无法使用麦克风，将录制无声视频';
      } else {
        try {
          const p = navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true },
            video: false
          });
          audioStream = await p;
        } catch (e) {
          micNote = (e && e.name === 'NotAllowedError') ? '未获得麦克风权限，将录制无声视频' : '麦克风不可用，将录制无声视频';
        }
      }
    }
    if (destroyed || startingCancelled || phase !== 'starting') {
      try { if (audioStream) audioStream.getTracks().forEach((t) => t.stop()); } catch (e) {}
      if (!destroyed && phase === 'starting') setPhase('idle');
      return;
    }
    if (micNote) {
      toast(micNote);
      updateStatus(micNote + '，正在录制…');
    }

    let stream;
    try {
      stream = canvas.captureStream(30);
    } catch (e) {
      try { if (audioStream) audioStream.getTracks().forEach((t) => t.stop()); } catch (err) {}
      failRecording('无法捕获画布画面，请换用新版浏览器再试');
      return;
    }
    if (audioStream) {
      audioStream.getAudioTracks().forEach((t) => { try { stream.addTrack(t); } catch (e) {} });
    }

    let mr = null;
    const mime = pickMime();
    try {
      const opts = { videoBitsPerSecond: 2200000 };
      if (mime) opts.mimeType = mime;
      if (audioStream) opts.audioBitsPerSecond = 96000;
      mr = new MediaRecorder(stream, opts);
    } catch (e) {
      try { mr = new MediaRecorder(stream); } catch (e2) {
        try { stream.getTracks().forEach((t) => t.stop()); } catch (err) {}
        try { if (audioStream) audioStream.getTracks().forEach((t) => t.stop()); } catch (err) {}
        failRecording('这台设备无法启动录制，请换用新版浏览器再试');
        return;
      }
    }

    mediaRecorder = mr;
    recStream = stream;
    micStream = audioStream;
    chunks = [];
    recordingDuration = 0;

    mr.ondataavailable = (e) => {
      if (e && e.data && e.data.size) chunks.push(e.data);
    };
    mr.onerror = (ev) => {
      if (destroyed) return;
      const err = (ev && ev.error) || null;
      const msg = err && err.name === 'NotAllowedError' ? '录制权限被拒绝' : '录制出错，请再录一次';
      failRecording(msg, false);
    };
    mr.onstop = () => { finalizeRecording(); };

    try {
      mr.start(250);
    } catch (e) {
      failRecording('录制启动失败，请再试一次');
      return;
    }
    startedAt = Date.now();
    setPhase('recording');
    startTimer();
    updateStatus(micNote ? (micNote + '，正在录制，可继续书写。') : '录制中，可继续书写、擦除或撤销；结束后自动保存到本机。');
    // 捕获流启动后补一帧，保证从第一秒起画面就是完整的题目与笔迹
    setTimeout(() => { if (!destroyed && phase === 'recording') flushPaint(); }, 80);
  }

  function requestStop() {
    if (destroyed) return;
    if (phase === 'starting') {
      startingCancelled = true;
      stopTimer();
      setPhase('idle');
      updateTimer(0);
      updateStatus('已取消录制。');
      return;
    }
    if (phase !== 'recording' || !mediaRecorder) return;
    recordingDuration = Math.max(0, Date.now() - startedAt);
    updateTimer(recordingDuration);
    stopTimer();
    setPhase('stopping');
    updateStatus('正在生成并保存视频…');
    flushPaint();
    try {
      if (mediaRecorder.state !== 'inactive') mediaRecorder.stop();
      else finalizeRecording();
    } catch (e) {
      failRecording('保存视频失败，请再录一次');
    }
  }

  async function finalizeRecording() {
    if (destroyed || phase !== 'stopping') return;
    const mr = mediaRecorder;
    const actualMime = (mr && mr.mimeType) || (chunks[0] && chunks[0].type) || 'video/webm';
    const blob = new Blob(chunks, { type: actualMime });
    stopMediaTracks();
    mediaRecorder = null;
    recStream = null;
    micStream = null;
    chunks = [];
    if (!blob || blob.size < 500) {
      setPhase('idle');
      updateTimer(0);
      updateStatus('没有录到画面，请重新点「开始录制」。');
      toast('没有录到内容，请再录一次');
      return;
    }
    flushPaint();
    const thumb = makeThumb();
    const ext = /mp4/i.test(actualMime) ? 'mp4' : 'webm';
    const now = Date.now();
    const title = ((titleInput && titleInput.value) || '').trim() || defaultTitle(now);
    const rec = {
      id: 'rec_' + now + '_' + Math.random().toString(36).slice(2, 7),
      title,
      createdAt: now,
      durationMs: Math.max(1000, Math.round(recordingDuration || 0)),
      size: blob.size,
      mime: actualMime,
      ext,
      blob,
      thumb,
      stored: false
    };
    try {
      rec.stored = true;
      await putVideo(rec);
      askPersist();
    } catch (e) {
      rec.stored = false;
      const quota = e && e.name === 'QuotaExceededError';
      toast((quota ? '本机存储空间不足' : '本机存储暂时不可用') + '，视频先留在本次页面，可点「下载」保存');
    }
    if (destroyed) return;
    records.unshift(rec);
    if (titleInput) titleInput.value = '';
    renderList();
    setPhase('idle');
    updateTimer(0);
    updateStatus(rec.stored
      ? '已保存到本机缓存 · 可随时回看或下载，也能继续写下一段。'
      : '视频没能写入本机缓存，已留在列表中，请先点「下载」保存。');
    if (rec.stored) toast('录题视频已保存到本机');
  }

  // ---------- 视频库 ----------
  function updateStoreNote() {
    if (!countEl) return;
    countEl.textContent = String(records.length);
    if (!storeNoteEl) return;
    if (storeError) {
      storeNoteEl.textContent = '本机存储不可用（可能是隐私模式或存储空间受限）；本次录制的视频可先下载保存。';
      storeNoteEl.classList.add('warn');
    } else {
      // 正常状态不写“仅保存在本机”这类多余提示；只在存储不可用时保留真实警告
      storeNoteEl.textContent = '';
      storeNoteEl.classList.remove('warn');
    }
  }

  function cardHtml(r) {
    const id = escapeHtml(String(r.id || ''));
    const title = escapeHtml(r.title || '未命名录题');
    const thumb = typeof r.thumb === 'string' && r.thumb.indexOf('data:image/') === 0 ? r.thumb : '';
    return '<article class="rec-vcard" data-rec-card="' + id + '">' +
      '<div class="rec-thumb">' +
        (thumb ? '<img alt="录题视频缩略图" loading="lazy" src="' + thumb + '">' : '<span class="rec-thumb-empty">' + icon('video') + '</span>') +
        '<span class="rec-dur">' + fmtClock(r.durationMs) + '</span>' +
        (r.stored === false ? '<span class="rec-temp">仅本次</span>' : '') +
      '</div>' +
      '<div class="rec-vbody">' +
        '<h3 class="rec-vtitle" title="' + title + '">' + title + '</h3>' +
        '<p class="rec-vsub">' + fmtWhen(r.createdAt) + ' · ' + fmtSize(r.size) + ' · ' + String(r.ext || 'webm').toUpperCase() + '</p>' +
        '<div class="rec-vactions">' +
          '<button class="btn sm primary" type="button" data-rec-act="play" data-rec-id="' + id + '">' + icon('play', 'sm') + '<span>回看</span></button>' +
          '<button class="btn sm" type="button" data-rec-act="download" data-rec-id="' + id + '">' + icon('download', 'sm') + '<span>下载</span></button>' +
          '<button class="btn sm ghost icon" type="button" data-rec-act="delete" data-rec-id="' + id + '" aria-label="删除「' + title + '」" title="删除">' + icon('trash', 'sm') + '</button>' +
        '</div>' +
      '</div>' +
    '</article>';
  }

  function renderList() {
    updateStoreNote();
    if (!listEl) return;
    if (!recordsLoaded) {
      listEl.innerHTML = '<div class="rec-list-empty"><b>正在读取本机录题视频…</b></div>';
      return;
    }
    if (!records.length) {
      listEl.innerHTML = '<div class="rec-list-empty">' + icon('video') +
        '<b>暂无录题视频</b></div>';
      return;
    }
    listEl.innerHTML = records.map(cardHtml).join('');
  }

  function findRecord(id) {
    return records.find((r) => String(r.id) === String(id)) || null;
  }

  function openPlayer(r) {
    if (!r || !r.blob) { toast('视频文件不可用'); return; }
    let url;
    try { url = URL.createObjectURL(r.blob); } catch (e) { toast('视频无法打开'); return; }
    let videoEl = null;
    openModal({
      title: r.title || '录题视频',
      wide: true,
      body: '<div class="rec-player"><video class="rec-video" data-rec-player controls playsinline preload="metadata" src="' + url + '"></video>' +
        '<p class="rec-player-meta">' + fmtWhen(r.createdAt) + ' · ' + fmtClock(r.durationMs) + ' · ' + fmtSize(r.size) + ' · ' + (r.stored === false ? '仅本次打开可下载' : '已保存在本机缓存') + '</p></div>',
      onMount(modal) {
        videoEl = modal.querySelector('[data-rec-player]');
        if (videoEl) {
          try { const p = videoEl.play(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* ignore */ }
        }
      },
      onClose() {
        try { if (videoEl) videoEl.pause(); } catch (e) {}
        setTimeout(() => { try { URL.revokeObjectURL(url); } catch (e) {} }, 300);
      }
    });
  }

  function downloadRecord(r) {
    if (!r || !r.blob) { toast('视频文件不可用'); return; }
    let url;
    try { url = URL.createObjectURL(r.blob); } catch (e) { toast('视频无法下载'); return; }
    const a = document.createElement('a');
    a.href = url;
    a.download = downloadName(r.title, r.ext || 'webm');
    a.style.display = 'none';
    document.body.appendChild(a);
    try { a.click(); } catch (e) { /* ignore */ }
    a.remove();
    setTimeout(() => { try { URL.revokeObjectURL(url); } catch (e) {} }, 4000);
    toast('已开始下载视频');
  }

  async function deleteRecord(r) {
    if (!r) return;
    const ok = await confirmDialog({
      title: '删除这段录题视频？',
      message: '「' + (r.title || '未命名录题') + '」将从本机记录中删除，删除后无法恢复；已经下载的文件不受影响。',
      confirmText: '删除',
      cancelText: '取消',
      danger: true
    });
    if (!ok || destroyed) return;
    if (r.stored) {
      try { await deleteVideoFromDB(r.id); } catch (e) { toast('删除失败，请稍后再试'); return; }
    }
    if (destroyed) return;
    records = records.filter((x) => String(x.id) !== String(r.id));
    renderList();
    toast('已删除');
  }

  // ---------- 事件绑定 ----------
  host.querySelectorAll('[data-rec-tool]').forEach((b) => b.addEventListener('click', () => setTool(b.getAttribute('data-rec-tool'))));
  host.querySelectorAll('[data-rec-color]').forEach((b) => b.addEventListener('click', () => setColor(b.getAttribute('data-rec-color'))));
  host.querySelectorAll('[data-rec-size]').forEach((b) => b.addEventListener('click', () => setSize(b.getAttribute('data-rec-size'))));
  undoBtn.addEventListener('click', undoStroke);
  clearInkBtn.addEventListener('click', () => clearInk(true));

  host.querySelector('[data-rec-upload]').addEventListener('click', () => {
    if (phase !== 'idle') { toast('正在录制，暂时不能更换题目'); return; }
    fileInput.click();
  });
  fileInput.addEventListener('change', () => {
    const f = fileInput.files && fileInput.files[0];
    fileInput.value = '';
    handleFile(f);
  });
  host.querySelector('[data-rec-pick-card]').addEventListener('click', pickFromCards);
  bgClearBtn.addEventListener('click', removeBackground);

  startBtn.addEventListener('click', startRecording);
  stopBtn.addEventListener('click', requestStop);

  if (micToggle) {
    micToggle.checked = loadMicPref();
    if (micWrap) micWrap.classList.toggle('off', !micToggle.checked);
    micToggle.addEventListener('change', () => {
      saveMicPref(micToggle.checked);
      if (micWrap) micWrap.classList.toggle('off', !micToggle.checked);
    });
  }

  // 拖入图片
  boardWrap.addEventListener('dragover', (e) => {
    e.preventDefault();
    if (phase === 'idle') boardWrap.classList.add('dragging');
  });
  boardWrap.addEventListener('dragleave', (e) => {
    if (!boardWrap.contains(e.relatedTarget)) boardWrap.classList.remove('dragging');
  });
  boardWrap.addEventListener('drop', (e) => {
    e.preventDefault();
    boardWrap.classList.remove('dragging');
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) handleFile(f);
  });

  // 顶层浮层打开时，录题页的全局粘贴 / Ctrl+Z 不能穿透到被遮住的画布
  function overlayOpen() {
    return !!document.querySelector('.st-modal-layer, .st-search-layer, .st-set-layer, .st-account-layer, #mobileMoreSheet:not([hidden]), #identityGate.is-modal:not([hidden])');
  }

  // 粘贴题目截图（只在录题视图可见且焦点不在输入框时生效）
  function onPaste(e) {
    if (destroyed || !host.isConnected || host.hidden) return;
    if (overlayOpen()) return;
    const ae = document.activeElement;
    if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable)) return;
    const items = e.clipboardData && e.clipboardData.items;
    if (!items || !items.length) return;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it && it.type && it.type.indexOf('image/') === 0) {
        const f = it.getAsFile();
        if (f) {
          e.preventDefault();
          handleFile(f);
          return;
        }
      }
    }
  }
  document.addEventListener('paste', onPaste);

  // Ctrl / ⌘ + Z 撤销上一笔
  function onKeydown(e) {
    if (destroyed || !host.isConnected || host.hidden) return;
    if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
    if (String(e.key || '').toLowerCase() !== 'z') return;
    const ae = document.activeElement;
    if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable)) return;
    if (overlayOpen()) return;
    if (!strokes.length) return;
    e.preventDefault();
    undoStroke();
  }
  document.addEventListener('keydown', onKeydown);

  // 录制中阻止离开本页 / 切换导航导致视频丢失
  function isBusy() { return phase === 'recording' || phase === 'starting' || phase === 'stopping'; }
  function onBeforeUnload(e) {
    if (!isBusy()) return undefined;
    e.preventDefault();
    e.returnValue = '';
    return '';
  }
  window.addEventListener('beforeunload', onBeforeUnload);

  function onNavGuard(e) {
    if (destroyed || !isBusy()) return;
    if (document.querySelector('.st-modal-layer')) return;
    const t = e.target;
    const nav = t && t.closest && t.closest('a[href^="#/"], .st-nav-item, .st-side-link, [data-nb-mode], [data-nb-record]');
    if (!nav) return;
    // 录题视图内部的按钮不匹配这些选择器；只有真正的导航/切页会被拦下
    e.preventDefault();
    e.stopPropagation();
    toast('正在录制，请先点「结束并保存」或取消录制');
  }
  document.addEventListener('click', onNavGuard, true);

  listEl.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest && e.target.closest('[data-rec-act]');
    if (!btn) return;
    const r = findRecord(btn.getAttribute('data-rec-id'));
    if (!r) return;
    const act = btn.getAttribute('data-rec-act');
    if (act === 'play') openPlayer(r);
    else if (act === 'download') downloadRecord(r);
    else if (act === 'delete') deleteRecord(r);
  });

  // 初始绘制 + 拉取已保存视频
  drawBg();
  flushPaint();
  updateBgUI();
  syncEmptyOverlay();
  syncToolButtons();
  updateButtons();
  setTool('pen');
  renderList();

  (async () => {
    try {
      const list = await getAllVideos();
      if (destroyed) return;
      const stored = (list || []).filter((r) => r && r.id && r.blob);
      const storedIds = new Set(stored.map((r) => String(r.id)));
      const sessionOnly = records.filter((r) => !storedIds.has(String(r.id)));
      records = sessionOnly.concat(stored).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      recordsLoaded = true;
      storeError = false;
    } catch (e) {
      if (destroyed) return;
      recordsLoaded = true;
      storeError = true;
    }
    if (!destroyed) renderList();
  })();

  return {
    isRecording() { return phase !== 'idle'; },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      try { closeModal(); } catch (e) { /* ignore */ }
      stopTimer();
      stopMediaTracks();
      try { if (mediaRecorder && mediaRecorder.state !== 'inactive') mediaRecorder.stop(); } catch (e) {}
      mediaRecorder = null;
      recStream = null;
      micStream = null;
      chunks = [];
      currentStroke = null;
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      document.removeEventListener('paste', onPaste);
      document.removeEventListener('keydown', onKeydown);
      document.removeEventListener('click', onNavGuard, true);
      window.removeEventListener('beforeunload', onBeforeUnload);
    }
  };
}