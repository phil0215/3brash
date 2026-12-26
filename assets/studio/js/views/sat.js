// 三把刷 · 数学训练（专项训练 / 单元卷 / 全真模考）
// 题库数据在 assets/sat/data.js（约 2MB），只有进入数学训练时才动态载入，不拖慢工作台首屏。
import { icon } from '../icons.js';
import { escapeHtml, fmtDateTime, fmtDuration, fmtClock, uid, sanitizeShortcuts, normalizeShortcutKey, markLocalDirty } from '../store.js';
import { toast, confirmDialog, enterExamFullscreen, exitExamFullscreen } from '../ui.js';
import { getLang, translateText } from '../i18n.js';
import { REFERENCE_SECTIONS, refCardHtml, calcTransform, fmtCalc, CALC_KEYS, CALC_ARIA } from './question.js';

const HISTORY_KEY = 'cuoti:sat:history:v1';
const DRAFT_KEY = 'cuoti:sat:draft:v1';
const WRONG_KEY = 'cuoti:sat:wrong:v1';

let bankPromise = null;
const bankCache = { bank: null, map: null, topics: null };

function loadBank() {
  if (!bankPromise) {
    bankPromise = import('../../../sat/data.js').then((m) => {
      const bank = m.SAT_BANK;
      if (!bank || !Array.isArray(bank.questions)) throw new Error('数学训练题库数据不完整');
      bankCache.bank = bank;
      bankCache.map = new Map(bank.questions.map((q) => [q.id, q]));
      bankCache.topics = new Map(bank.topics.map((t) => [t.id, t]));
      return bank;
    }).catch((err) => { bankPromise = null; throw err; });
  }
  return bankPromise;
}

// ---------- 本机存取 ----------
function readLocal(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const v = JSON.parse(raw);
    return v == null ? fallback : v;
  } catch (e) { return fallback; }
}
function writeLocal(key, val) {
  try {
    if (val == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(val));
    return true;
  } catch (e) { return false; }
}
const loadHistory = () => { const h = readLocal(HISTORY_KEY, []); return Array.isArray(h) ? h : []; };
const loadWrong = () => { const w = readLocal(WRONG_KEY, {}); return w && typeof w === 'object' && !Array.isArray(w) ? w : {}; };
const loadDraft = () => {
  const d = readLocal(DRAFT_KEY, null);
  return d && typeof d === 'object' && d.v === 1 && Array.isArray(d.qids) && d.qids.length && !d.finished ? d : null;
};
const saveDraft = (s) => writeLocal(DRAFT_KEY, s || null);
// 题目字号：设置里的字号档位同时作用于 SAT 考场题干、选项与解析
function satScaleOf(ctx) {
  const n = Number(ctx && ctx.settings && ctx.settings.fontScale);
  return Math.min(1.3, Math.max(0.9, isFinite(n) && n > 0 ? n : 1));
}

// ---------- 判分 ----------
function parseNum(raw) {
  if (raw == null) return null;
  let s = String(raw).trim().replace(/[\u2212\u2013\u2014]/g, '-').replace(/[,\s]/g, '');
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(\/[-+]?(\d+\.?\d*|\.\d+))?$/.test(s)) return null;
  const parts = s.split('/');
  if (parts.length === 2) {
    const a = Number(parts[0]), b = Number(parts[1]);
    if (!isFinite(a) || !isFinite(b) || b === 0) return null;
    return a / b;
  }
  const n = Number(s);
  return isFinite(n) ? n : null;
}
function answerAccepts(q, raw) {
  const input = String(raw == null ? '' : raw).trim();
  if (!input) return false;
  if (q.type === 'mcq') return input.toUpperCase() === String(q.answer || '').trim().toUpperCase();
  const v = parseNum(input);
  if (v == null) return false;
  const alts = String(q.answer || '').split(/\s*(?:,|\||\bor\b)\s*/i).map((s) => s.trim()).filter(Boolean);
  for (const alt of alts) {
    const t = parseNum(alt);
    if (t == null) continue;
    const tol = Math.max(1e-5, Math.abs(t) * 1e-4);
    if (Math.abs(v - t) <= tol) return true;
  }
  return false;
}
function cleanText(html) {
  return String(html || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}
function answerLabel(q, raw) {
  if (q.type === 'mcq') {
    const L = String(q.answer || '').toUpperCase();
    const c = (q.choices || []).find((x) => x.l === L);
    const txt = c ? (c.txt || cleanText(c.html)).slice(0, 70) : '';
    return L + (txt ? ' · ' + txt : '');
  }
  return String(q.answer || '');
}
function yourLabel(q, raw) {
  const v = String(raw == null ? '' : raw).trim();
  if (!v) return '未作答';
  if (q.type === 'mcq') {
    const L = v.toUpperCase();
    const c = (q.choices || []).find((x) => x.l === L);
    const txt = c ? (c.txt || cleanText(c.html)).slice(0, 70) : '';
    return L + (txt ? ' · ' + txt : '');
  }
  return v;
}

// 公开常见模考换算区间（线性插值），只作参考估分
function scaleScore(raw) {
  const anchors = [[0, 200], [8, 430], [12, 490], [16, 540], [20, 580], [24, 610], [28, 640], [31, 670], [34, 700], [37, 730], [40, 760], [43, 790], [44, 800]];
  for (let i = 0; i < anchors.length - 1; i++) {
    const [r1, s1] = anchors[i], [r2, s2] = anchors[i + 1];
    if (raw <= r2) {
      const v = s1 + (s2 - s1) * ((raw - r1) / (r2 - r1));
      return Math.max(200, Math.min(800, Math.round(v / 10) * 10));
    }
  }
  return 800;
}

// ---------- 组卷 ----------
const MOCK_PLAN = [
  { unit: 1, m1: { total: 8, grid: 2 }, m2: { total: 7, grid: 1 } },
  { unit: 2, m1: { total: 3, grid: 1 }, m2: { total: 4, grid: 1 } },
  { unit: 3, m1: { total: 8, grid: 1 }, m2: { total: 7, grid: 3 } },
  { unit: 4, m1: { total: 3, grid: 1 }, m2: { total: 4, grid: 1 } }
];
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function buildMockQids(bank) {
  const specialRe = /\.\d*T\d+$/;
  const pool = bank.questions.filter((q) => !specialRe.test(String(q.section || '')) && !/专项/.test(String(q.paper || '')));
  const used = new Set();
  const take = (unit, moduleKey) => {
    const plan = MOCK_PLAN.find((p) => p.unit === unit)[moduleKey];
    const needGrid = plan.grid, needMcq = plan.total - plan.grid;
    const gridPool = shuffle(pool.filter((q) => q.unit === unit && q.type === 'grid' && !used.has(q.id)));
    const mcqPool = shuffle(pool.filter((q) => q.unit === unit && q.type === 'mcq' && !used.has(q.id)));
    const picked = [];
    gridPool.slice(0, needGrid).forEach((q) => picked.push(q));
    mcqPool.slice(0, needMcq).forEach((q) => picked.push(q));
    if (picked.length < plan.total) {
      const rest = shuffle(pool.filter((q) => q.unit === unit && !used.has(q.id) && !picked.some((x) => x.id === q.id)));
      picked.push(...rest.slice(0, plan.total - picked.length));
    }
    picked.forEach((q) => used.add(q.id));
    return shuffle(picked).map((q) => q.id);
  };
  const m1 = [], m2 = [];
  MOCK_PLAN.forEach((p) => { m1.push(...take(p.unit, 'm1')); m2.push(...take(p.unit, 'm2')); });
  return m1.concat(m2);
}
function unitPaperMinutes(n) { return Math.max(10, Math.ceil(n * 1.5)); }

function paperInfo(bank, id) {
  if (id === 'mock') {
    return { id: 'mock', tag: '全真模考', title: '全真模考卷', desc: '按 4 个 Unit 配比组卷：模块一 22 题 35 分钟，模块二 22 题 35 分钟。交卷后给出原始分与参考估分。', count: 44, minutes: 70 };
  }
  const p = bank.unitPapers.find((x) => x.id === id);
  if (!p) return null;
  return { id: p.id, tag: 'Unit ' + p.unit, title: p.title, desc: p.desc || '', count: p.ids.length, minutes: unitPaperMinutes(p.ids.length) };
}
function createPaperSession(bank, paperId) {
  const info = paperInfo(bank, paperId);
  if (!info) return null;
  let qids, modules;
  if (paperId === 'mock') {
    qids = buildMockQids(bank);
    modules = [{ label: '模块一', start: 0, end: 22, sec: 2100 }, { label: '模块二', start: 22, end: 44, sec: 2100 }];
  } else {
    const up = bank.unitPapers.find((x) => x.id === paperId);
    qids = up.ids.slice();
    modules = [{ label: '单元卷', start: 0, end: qids.length, sec: unitPaperMinutes(qids.length) * 60 }];
  }
  const now = Date.now();
  return {
    v: 1, kind: 'paper', id: paperId, title: info.title, sub: `${qids.length} 题 · 建议 ${info.minutes} 分钟`,
    qids, answers: {}, graded: {}, marked: {}, idx: 0, moduleIdx: 0, modules, startedAt: now,
    moduleEndsAt: now + modules[0].sec * 1000, finished: false, results: null
  };
}
function createTopicSession(bank, topicId, settings) {
  const t = bank.topics.find((x) => x.id === topicId);
  if (!t) return null;
  const unit = bank.units.find((u) => u.id === t.unit);
  let qids = t.ids.slice();
  if (settings && settings.shuffle === true && qids.length > 1) qids = shuffle(qids);
  return {
    v: 1, kind: 'topic', id: t.id, title: cleanTopicName(t), sub: `Unit ${t.unit} · ${unit ? unit.cn : ''} · ${t.count} 题`,
    qids, answers: {}, graded: {}, marked: {}, idx: 0, startedAt: Date.now(), finished: false, results: null
  };
}
function createWrongSession(bank, wrongMap, onlyIds, settings) {
  let ids = onlyIds && onlyIds.length ? onlyIds.slice() : Object.keys(wrongMap || {});
  ids = ids.filter((id) => bankCache.map.has(id));
  if (!ids.length) return null;
  ids.sort((a, b) => ((wrongMap[b] && wrongMap[b].lastAt) || 0) - ((wrongMap[a] && wrongMap[a].lastAt) || 0));
  if (settings && settings.shuffle === true && ids.length > 1) ids = shuffle(ids);
  return {
    v: 1, kind: 'wrong', id: 'wrong', title: '数学训练错题回顾', sub: `${ids.length} 道错题`,
    qids: ids, answers: {}, graded: {}, marked: {}, idx: 0, startedAt: Date.now(), finished: false, results: null
  };
}
function createQuestionSession(bank, qid) {
  const id = String(qid || '').trim();
  const q = bank.questions.find((x) => x.id === id);
  if (!q) return null;
  return {
    v: 1, kind: 'question', id: 'q:' + id, title: '数学训练 · ' + id,
    sub: 'Unit ' + q.unit + ' · ' + id, qids: [id], answers: {}, graded: {}, marked: {}, idx: 0,
    startedAt: Date.now(), finished: false, results: null
  };
}
function cleanTopicName(t) {
  return String(t.title || '').replace(/^Topic\s*\d+\s*·\s*/i, '').trim() || String(t.title || '');
}
function isPracticeKind(session) {
  return !!session && (session.kind === 'topic' || session.kind === 'wrong' || session.kind === 'question');
}
function sessionKindLabel(kind, target) {
  if (kind === 'paper') return target === 'mock' ? '全真模考' : '单元卷';
  if (kind === 'wrong') return '错题回顾';
  if (kind === 'question') return '单题练习';
  return '专项训练';
}
function metaText(s) {
  const raw = String(s || '').trim();
  if (!raw) return '';
  if (getLang() !== 'en') return raw;
  const t = translateText(raw);
  return /[\u4e00-\u9fff]/.test(t) ? '' : t;
}
function questionTopicLabel(q) {
  const raw = String((q && q.topic) || '').trim();
  if (!raw) return '';
  if (getLang() !== 'en') return raw;
  const t = translateText(raw);
  if (!/[\u4e00-\u9fff]/.test(t)) return t;
  const m = raw.match(/^(\d+(?:\.\d+)*)/);
  return m ? 'Topic ' + m[1] : '';
}
// 历史/断点标题可能是中文模式下写入的；英文界面统一兜底，避免整段中文标题泄露
function sessionTitleOf(title, kind, target) {
  const raw = String(title || '').trim();
  if (getLang() !== 'en' || !/[\u4e00-\u9fff]/.test(raw)) return raw;
  const t = translateText(raw);
  if (t && !/[\u4e00-\u9fff]/.test(t)) return t;
  if (kind === 'question' && /^q:/.test(String(target || ''))) return '数学训练 · ' + String(target).slice(2);
  if (kind === 'topic') {
    const m = raw.match(/^(\d+(?:\.\d+)*)/);
    if (m) return 'Topic ' + m[1];
  }
  return sessionKindLabel(kind, target);
}

// ---------- 结果与记录 ----------
function gradeAll(session) {
  const items = [];
  let correct = 0, wrong = 0, blank = 0;
  session.qids.forEach((qid, i) => {
    const q = bankCache.map.get(qid);
    if (!q) return;
    const ans = String((session.answers && session.answers[qid]) == null ? '' : session.answers[qid]).trim();
    const isBlank = !ans;
    const ok = !isBlank && answerAccepts(q, ans);
    if (ok) correct++; else if (isBlank) blank++; else wrong++;
    items.push({ qid, no: i + 1, ans, answer: q.answer, ok, blank: isBlank });
  });
  return { total: items.length, correct, wrong, blank, raw: correct, items };
}
function recordWrongItems(session, results) {
  const map = loadWrong();
  const now = Date.now();
  results.items.forEach((it) => {
    if (!it.ok) {
      const old = map[it.qid] || { count: 0, lastAt: 0 };
      map[it.qid] = { count: (old.count || 0) + 1, lastAt: now };
    } else if (isPracticeKind(session)) {
      delete map[it.qid];
    }
  });
  writeLocal(WRONG_KEY, map);
  markLocalDirty();
}
function saveHistoryRecord(session, results) {
  const rec = {
    id: uid('sat'), at: Date.now(), kind: session.kind, target: session.id, title: session.title,
    total: results.total, correct: results.correct, wrong: results.wrong, blank: results.blank,
    raw: results.raw, scaled: results.scaled == null ? null : results.scaled,
    durationMs: Math.max(0, (session.finishedAt || Date.now()) - (session.startedAt || Date.now()))
  };
  const list = loadHistory();
  list.unshift(rec);
  writeLocal(HISTORY_KEY, list.slice(0, 40));
  markLocalDirty();
}
function finalize(session) {
  const results = gradeAll(session);
  if (session.kind === 'paper' && session.id === 'mock') results.scaled = scaleScore(results.raw);
  session.finishedAt = Date.now();
  session.finished = true;
  session.results = results;
  recordWrongItems(session, results);
  saveHistoryRecord(session, results);
  saveDraft(null);
  try { window.dispatchEvent(new CustomEvent('cuoti:study-record')); } catch (e) { /* ignore */ }
  return results;
}

// ---------- 通用小视图 ----------
function loadingHtml(text) {
  return '<section class="page"><div class="sat-loading"><div class="boot-mark">刷</div><b>' + escapeHtml(text || '正在载入数学训练题库…') + '</b></div></section>';
}
function errorHtml(msg) {
  return '<section class="page"><div class="panel" style="padding:24px"><h2>数学训练没能打开</h2>' +
    '<p class="muted" style="margin:8px 0 16px">' + escapeHtml(msg || '题库数据载入失败') + '</p>' +
    '<div class="row"><a class="btn primary" href="#/home">返回首页</a><button class="btn" onclick="location.reload()">重新加载</button></div></div></section>';
}
function unitLabel(bank, unitId) {
  const u = bank.units.find((x) => x.id === Number(unitId));
  return u ? 'Unit ' + u.id + ' · ' + u.cn : 'Unit ' + unitId;
}

// ---------- Hub ----------
export function renderSat(root, ctx) {
  const token = { dead: false };
  ctx.setCleanup(() => { token.dead = true; });
  root.innerHTML = loadingHtml('正在载入数学训练题库…');
  loadBank().then((bank) => {
    if (token.dead) return;
    drawHub(root, ctx, bank, token);
  }).catch((err) => {
    if (token.dead) return;
    console.error('[sat] load failed', err);
    root.innerHTML = errorHtml(err && err.message);
  });
}

function drawHub(root, ctx, bank, token) {
  const history = loadHistory();
  const wrong = loadWrong();
  const wrongIds = Object.keys(wrong).filter((id) => bankCache.map.has(id));
  const draft = loadDraft();
  const st = bank.stats || { q: bank.questions.length, topics: bank.topics.length, special: 0 };
  const unitCards = bank.unitPapers.map((p) => {
    const info = paperInfo(bank, p.id);
    return '<article class="sat-paper">' +
      '<div class="sat-paper-top"><span class="chip gray">' + escapeHtml(info.tag) + '</span><span class="chip">' + info.count + ' 题</span></div>' +
      '<h3>' + escapeHtml(info.title) + '</h3>' +
      '<p>' + escapeHtml(info.desc) + '</p>' +
      '<div class="sat-paper-foot"><span class="muted">建议 ' + info.minutes + ' 分钟</span>' +
      '<button class="btn accent sm" type="button" data-sat-paper="' + p.id + '">' + icon('play') + '开始做卷</button></div>' +
    '</article>';
  }).join('');
  const topicsByUnit = bank.units.map((u) => {
    const ts = bank.topics.filter((t) => t.unit === u.id);
    if (!ts.length) return '';
    return '<div class="sat-unit">' +
      '<div class="sat-unit-head"><h3>' + escapeHtml('Unit ' + u.id + ' · ' + u.cn) + '</h3><span class="muted">' + ts.length + ' 个专项 · ' + ts.reduce((a, t) => a + t.count, 0) + ' 题</span></div>' +
      '<div class="sat-topics">' + ts.map((t, i) => {
        const num = String(t.num || i + 1).padStart(2, '0');
        return '<button class="sat-topic" type="button" data-sat-topic="' + escapeHtml(t.id) + '" title="' + escapeHtml(t.title) + '">' +
          '<span class="sat-topic-num">' + num + '</span>' +
          '<span class="sat-topic-name">' + escapeHtml(cleanTopicName(t)) + '</span>' +
          '<span class="sat-topic-count">' + t.count + ' 题</span>' +
        '</button>';
      }).join('') + '</div>' +
    '</div>';
  }).join('');
  const histHtml = history.length ? history.slice(0, 10).map((h) => {
    const acc = h.total ? Math.round(h.correct / h.total * 100) : 0;
    const kindLabel = sessionKindLabel(h.kind, h.target);
    return '<div class="sat-hist-row">' +
      '<div class="sat-hist-main"><b>' + escapeHtml(sessionTitleOf(h.title, h.kind, h.target)) + '</b><span class="muted">' + fmtDateTime(h.at) + ' · ' + escapeHtml(kindLabel) + '</span></div>' +
      '<div class="sat-hist-score"><b>' + h.correct + '/' + h.total + '</b><span class="muted">正确率 ' + acc + '%' + (h.scaled ? ' · 估分 ' + h.scaled : '') + '</span></div>' +
    '</div>';
  }).join('') : '<p class="sat-empty-line">暂无练习记录</p>';
  const resumeHtml = draft ? (() => {
    const answered = Object.keys(draft.answers || {}).filter((k) => String(draft.answers[k] || '').trim()).length;
    const kindLabel = sessionKindLabel(draft.kind, draft.id);
    return '<div class="panel sat-resume">' +
      '<div class="sat-resume-text"><span class="chip accent">' + escapeHtml(kindLabel) + ' · 未完成</span><b>' + escapeHtml(sessionTitleOf(draft.title, draft.kind, draft.id)) + '</b>' +
      '<span class="muted">已作答 ' + answered + ' / ' + draft.qids.length + ' 题' + (draft.kind === 'paper' ? ' · 计时仍在继续' : '') + '</span></div>' +
      '<div class="row"><button class="btn primary" type="button" data-sat-resume>继续练习</button><button class="btn ghost" type="button" data-sat-drop>放弃</button></div>' +
    '</div>';
  })() : '';

  root.innerHTML =
    '<section class="page sat-page">' +
      '<div class="page-head">' +
        '<div><div class="eyebrow">数学训练 · 三把刷专项题库</div><h1>数学训练</h1></div>' +
        '<div class="row"><button class="btn primary" type="button" data-sat-paper="mock">' + icon('play') + '开始全真模考</button></div>' +
      '</div>' +
      '<div class="sat-stats">' +
        '<div class="sat-stat"><b>' + (st.q || 1245).toLocaleString('en-US') + '</b><span>道可练题目</span></div>' +
        '<div class="sat-stat"><b>' + (st.topics || 27) + '</b><span>个专项训练</span></div>' +
        '<div class="sat-stat"><b>' + bank.unitPapers.length + '</b><span>套单元卷</span></div>' +
        '<div class="sat-stat"><b>44</b><span>题全真模考</span></div>' +
      '</div>' +
      resumeHtml +
      '<section class="panel sat-section">' +
        '<div class="panel-head"><h2>' + icon('layers') + '试卷与模考</h2></div>' +
        '<div class="panel-body">' +
          '<article class="sat-paper sat-paper-mock">' +
            '<div class="sat-paper-top"><span class="chip accent">全真模考</span><span class="chip">44 题 · 2 模块</span><span class="chip gray">70 分钟</span></div>' +
            '<h3>全真模考卷</h3>' +
            '<p>4 个 Unit 配比 · 2 模块 × 22 题 × 35 分钟</p>' +
            '<div class="sat-paper-foot"><span class="muted">每次开卷重新抽题</span>' +
            '<button class="btn primary" type="button" data-sat-paper="mock">' + icon('play') + '开始模考</button></div>' +
          '</article>' +
          '<div class="sat-papers">' + unitCards + '</div>' +
        '</div>' +
      '</section>' +
      '<section class="panel sat-section">' +
        '<div class="panel-head"><h2>' + icon('target') + '专项训练</h2><span class="hint">27 个专项 · 695 题</span></div>' +
        '<div class="panel-body sat-units">' + topicsByUnit + '</div>' +
      '</section>' +
      '<section class="panel sat-section">' +
        '<div class="panel-head"><h2>' + icon('book') + '数学训练错题回顾与练习记录</h2><span class="hint">仅存本机</span></div>' +
        '<div class="panel-body">' +
          (wrongIds.length ?
            '<div class="sat-wrong-banner"><div><b>错题回顾 · 已收集 ' + wrongIds.length + ' 道数学训练错题</b><span class="muted">答错或未作答的题 · 做对后移除</span></div>' +
            '<div class="row"><button class="btn accent sm" type="button" data-sat-wrong>' + icon('refresh') + '重练数学训练错题</button><button class="btn ghost sm" type="button" data-sat-clearwrong>清空</button></div></div>'
            : '<p class="sat-empty-line">暂无错题回顾</p>') +
          '<div class="sat-hist">' + histHtml + '</div>' +
        '</div>' +
      '</section>' +
      '<p class="sat-credit">' + escapeHtml(bank.source || '') + '</p>' +
    '</section>';

  if (token.dead) return;

  const goPractice = (hash) => { window.location.hash = hash; };
  root.querySelectorAll('[data-sat-paper]').forEach((btn) => btn.addEventListener('click', async () => {
    const id = btn.getAttribute('data-sat-paper');
    const existing = loadDraft();
    if (existing) {
      const ok = await confirmDialog({ title: '开始新的试卷？', message: '还有一场没有做完的「' + sessionTitleOf(existing.title, existing.kind, existing.id) + '」。开始新试卷会覆盖上次断点，已经完成的记录不受影响。', confirmText: '开始新试卷', cancelText: '再想想' });
      if (!ok) return;
    }
    const sess = createPaperSession(bank, id);
    if (!sess) { toast('没有找到这套试卷'); return; }
    saveDraft(sess);
    goPractice('#/sat/practice?resume=1');
  }));
  root.querySelectorAll('[data-sat-topic]').forEach((btn) => btn.addEventListener('click', async () => {
    const id = btn.getAttribute('data-sat-topic');
    const existing = loadDraft();
    if (existing) {
      const ok = await confirmDialog({ title: '开始新的专项？', message: '还有一场没有做完的「' + sessionTitleOf(existing.title, existing.kind, existing.id) + '」。开始新专项会覆盖上次断点，已经完成的记录不受影响。', confirmText: '开始新专项', cancelText: '再想想' });
      if (!ok) return;
    }
    const sess = createTopicSession(bank, id, ctx.settings);
    if (!sess) { toast('没有找到这个专项'); return; }
    saveDraft(sess);
    goPractice('#/sat/practice?resume=1');
  }));
  const resumeBtn = root.querySelector('[data-sat-resume]');
  if (resumeBtn) resumeBtn.addEventListener('click', () => goPractice('#/sat/practice?resume=1'));
  const dropBtn = root.querySelector('[data-sat-drop]');
  if (dropBtn) dropBtn.addEventListener('click', async () => {
    const ok = await confirmDialog({ title: '放弃这场练习？', message: '放弃后这场练习的作答和计时会被清除，不会记入练习记录。', confirmText: '放弃', cancelText: '继续保留' });
    if (!ok) return;
    saveDraft(null);
    toast('已放弃未完成的练习');
    drawHub(root, ctx, bank, token);
  });
  const wrongBtn = root.querySelector('[data-sat-wrong]');
  if (wrongBtn) wrongBtn.addEventListener('click', () => {
    const existing = loadDraft();
    if (existing) {
      confirmDialog({ title: '开始错题回顾？', message: '还有一场没有做完的「' + sessionTitleOf(existing.title, existing.kind, existing.id) + '」，开始错题回顾会覆盖上次断点。', confirmText: '开始回顾', cancelText: '再想想' }).then((ok) => {
        if (!ok) return;
        const sess = createWrongSession(bank, loadWrong(), null, ctx.settings);
        if (!sess) { toast('数学训练错题库是空的'); return; }
        saveDraft(sess); goPractice('#/sat/practice?resume=1');
      });
      return;
    }
    const sess = createWrongSession(bank, loadWrong(), null, ctx.settings);
    if (!sess) { toast('数学训练错题库是空的'); return; }
    saveDraft(sess); goPractice('#/sat/practice?resume=1');
  });
  const clearWrongBtn = root.querySelector('[data-sat-clearwrong]');
  if (clearWrongBtn) clearWrongBtn.addEventListener('click', async () => {
    const ok = await confirmDialog({ title: '清空数学训练错题回顾？', message: '只清空数学训练里的错题清单，不影响三把刷错题本和练习记录。', confirmText: '清空', cancelText: '取消' });
    if (!ok) return;
    writeLocal(WRONG_KEY, {});
    markLocalDirty();
    toast('数学训练错题回顾已清空');
    drawHub(root, ctx, bank, token);
  });
}

// ---------- 全屏考场工具（计算器 / Reference / 草稿） ----------
function satDrawerHead(title) {
  return '<div class="rd-drawer-head"><b>' + escapeHtml(title) + '</b>' +
    '<button class="rd-drawer-close" type="button" data-sat-tool-close aria-label="关闭工具" title="关闭">' + icon('close', 'sm') + '</button></div>';
}
function satCalcDrawerHtml() {
  return satDrawerHead('计算器') +
    '<div class="rd-drawer-body"><div class="calc-box rd-calc-box">' +
      '<div class="calc-display"><div class="calc-expr" data-sat-calc-expr>0</div><div class="calc-preview" data-sat-calc-preview></div></div>' +
      '<div class="calc-grid">' + CALC_KEYS.map(([k, t]) => '<button type="button" class="calc-key ' + t + '" data-sat-calc-key="' + escapeHtml(k) + '"' + (CALC_ARIA[k] ? ' aria-label="' + CALC_ARIA[k] + '"' : '') + '>' + k + '</button>').join('') + '</div>' +
      '<div class="small muted calc-hint">Enter 或 = 结算，C 清空</div>' +
    '</div></div>';
}
function satRefDrawerHtml() {
  // 考场 Reference 只留数学图形/公式，不放阅读长段策略，避免考试时被文字淹没；几何图形排最前
  const secs = REFERENCE_SECTIONS.filter((sec) => sec.id !== 'reading');
  const body = secs.map((sec) =>
    '<section' + (sec.id ? ' data-ref-sec="' + sec.id + '"' : '') + '><h4>' + sec.title + '</h4>' +
    sec.cards.map((c) => refCardHtml(c)).join('') +
    '</section>').join('');
  return satDrawerHead('Reference') + '<div class="rd-drawer-body"><div class="ref-sheet rd-ref-sheet">' + body + '</div></div>';
}
function satScratchDrawerHtml() {
  return satDrawerHead('草稿') +
    '<div class="rd-drawer-body sat-scratch-wrap">' +
      '<div class="sat-scratch-note">在草稿上随手演算，切换题目时会保留</div>' +
      '<canvas class="sat-scratch-canvas" data-sat-scratch-canvas aria-label="手写草稿"></canvas>' +
      '<div class="row sat-scratch-actions"><button class="btn sm ghost" type="button" data-sat-scratch-clear>' + icon('eraser', 'sm') + '<span>清除本题草稿</span></button></div>' +
    '</div>';
}

function satHlQuote(h) {
  return typeof h === 'string' ? h : (h && typeof h.quote === 'string' ? h.quote : '');
}

function satAnnDrawerHtml(ann) {
  const hls = ann && Array.isArray(ann.hls) ? ann.hls : [];
  const notes = ann && Array.isArray(ann.notes) ? ann.notes : [];
  const items = [];
  hls.forEach((quote, i) => {
    items.push('<div class="rd-ann-item"><div class="rd-ann-item-main"><div class="rd-ann-quote">' + escapeHtml(satHlQuote(quote)) + '</div></div>' +
      '<button class="rd-note-del" type="button" data-sat-ann-del-hl="' + i + '" aria-label="删除高亮" title="删除高亮">' + icon('close', 'sm') + '</button></div>');
  });
  notes.forEach((n, i) => {
    const q = n && n.quote ? '<div class="rd-ann-quote">' + escapeHtml(n.quote) + '</div>' : '';
    items.push('<div class="rd-ann-item"><div class="rd-ann-item-main">' + q + '<p>' + escapeHtml(n && n.text ? n.text : '') + '</p></div>' +
      '<button class="rd-note-del" type="button" data-sat-ann-del-note="' + i + '" aria-label="删除批注" title="删除批注">' + icon('close', 'sm') + '</button></div>');
  });
  return satDrawerHead('标注') +
    '<div class="rd-drawer-body sat-ann-wrap">' +
      '<div class="sat-scratch-note">划选题干或选项文字可高亮或写批注</div>' +
      '<div class="rd-ann-summary"><span><b>' + hls.length + '</b> 处高亮</span><span><b>' + notes.length + '</b> 条批注</span></div>' +
      (items.length ? '<div class="rd-ann-list">' + items.join('') + '</div>' : '<div class="rd-ann-empty">' + icon('pen') + '<span>本题还没有标注</span></div>') +
      (items.length ? '<button class="btn sm ghost rd-ann-clear" type="button" data-sat-ann-clear>' + icon('eraser', 'sm') + '<span>清除本题标注</span></button>' : '') +
    '</div>';
}

// ---------- 练习/考试 ----------
export function renderSatPractice(root, ctx) {
  const token = { dead: false };
  let timer = null;
  const cleanupTimer = () => { if (timer) { clearInterval(timer); timer = null; } };
  ctx.setCleanup(() => { token.dead = true; cleanupTimer(); });

  root.innerHTML = loadingHtml('正在准备题目…');
  loadBank().then(async (bank) => {
    if (token.dead) return;
    const params = ctx.params || {};
    const focusQ = params.q ? String(params.q).trim() : '';
    let session = null;
    if (params.resume) {
      session = loadDraft();
      if (!session) { toast('没有找到未完成的数学训练练习'); window.location.hash = '#/sat'; return; }
    } else if (params.paper) {
      const existing = loadDraft();
      if (existing) {
        const ok = await confirmDialog({ title: '开始新的试卷？', message: '还有一场没有做完的「' + sessionTitleOf(existing.title, existing.kind, existing.id) + '」。开始新试卷会覆盖上次断点，已经完成的记录不受影响。', confirmText: '开始新试卷', cancelText: '再想想' });
        if (token.dead) return;
        if (!ok) { window.location.hash = '#/sat'; return; }
      }
      session = createPaperSession(bank, params.paper);
    } else if (params.topic) {
      const existing = loadDraft();
      if (existing) {
        const ok = await confirmDialog({ title: '开始新的专项？', message: '还有一场没有做完的「' + sessionTitleOf(existing.title, existing.kind, existing.id) + '」。开始新专项会覆盖上次断点，已经完成的记录不受影响。', confirmText: '开始新专项', cancelText: '再想想' });
        if (token.dead) return;
        if (!ok) { window.location.hash = '#/sat'; return; }
      }
      session = createTopicSession(bank, params.topic, ctx.settings);
    } else if (params.wrong) {
      session = createWrongSession(bank, loadWrong(), null, ctx.settings);
    } else if (focusQ) {
      const exists = bank.questions.some((q) => q.id === focusQ);
      if (!exists) { toast('没有找到这道题'); window.location.hash = '#/sat'; return; }
      const existing = loadDraft();
      if (existing) {
        const ok = await confirmDialog({ title: '开始新的单题练习？', message: '还有一场没有做完的「' + sessionTitleOf(existing.title, existing.kind, existing.id) + '」。开始单题练习会覆盖上次断点，已经完成的记录不受影响。', confirmText: '开始单题练习', cancelText: '再想想' });
        if (token.dead) return;
        if (!ok) { window.location.hash = '#/sat'; return; }
      }
      session = createQuestionSession(bank, focusQ);
    } else {
      session = loadDraft();
    }
    if (!session) { toast('这场数学训练练习已经结束或不存在'); window.location.hash = '#/sat'; return; }
    // 防御：题库里找不到的题目直接剔除，避免空白页
    session.qids = session.qids.filter((id) => bankCache.map.has(id));
    if (!session.qids.length) { saveDraft(null); toast('题目已失效，请重新开始'); window.location.hash = '#/sat'; return; }
    if (focusQ && session.kind !== 'paper') {
      const focusIdx = session.qids.indexOf(focusQ);
      if (focusIdx >= 0) session.idx = focusIdx;
    }
    if (session.idx < 0 || session.idx >= session.qids.length) session.idx = 0;
    session.marked = session.marked && typeof session.marked === 'object' && !Array.isArray(session.marked) ? session.marked : {};
    if (session.kind === 'paper') {
      if (!Array.isArray(session.modules) || !session.modules.length) { session = createPaperSession(bank, session.id) || session; }
      if (!session.moduleEndsAt) {
        const mod = session.modules[session.moduleIdx] || session.modules[0];
        session.moduleEndsAt = Date.now() + mod.sec * 1000;
      }
    }
    if (token.dead) return;
    saveDraft(session);
    runSession(root, ctx, bank, session, token, { setTimer: (fn) => { cleanupTimer(); if (fn) timer = setInterval(fn, 1000); }, clearTimer: cleanupTimer });
  }).catch((err) => {
    if (token.dead) return;
    console.error('[sat] practice load failed', err);
    root.innerHTML = errorHtml(err && err.message);
  });
}

function currentModule(session) {
  return (session.modules && session.modules[session.moduleIdx]) || { label: '', start: 0, end: session.qids.length, sec: 0 };
}

function runSession(root, ctx, bank, session, token, tm) {
  let sheetOpen = false;
  let elimMode = false;
  let examTimerHidden = false;
  let resultUi = { showAll: false };
  let activeTool = '';
  let calcExpr = '';
  let calcJustEval = false;
  const scratchMap = {};
  let scratchCur = null;
  let autoNextTimer = null;
  let satPendingSel = null;
  let satSelTimer = null;
  let satNoteEditing = null;
  let examModeOn = false;

  const save = () => saveDraft(session);
  const qAt = (i) => bankCache.map.get(session.qids[i]);
  session.marked = session.marked && typeof session.marked === 'object' && !Array.isArray(session.marked) ? session.marked : {};
  const timerVisible = () => (ctx.settings ? ctx.settings.showTimer !== false : true);
  function isMarked(qid) { return !!(session.marked && session.marked[qid]); }
  function clearAutoNext() {
    if (autoNextTimer) { clearTimeout(autoNextTimer); autoNextTimer = null; }
  }
  function scheduleAutoNext(qid, idx) {
    clearAutoNext();
    const st = ctx.settings || {};
    if (st.autoNext !== true) return;
    if (!isPracticeKind(session)) return;
    if (idx >= session.qids.length - 1) return;
    const delay = Math.max(150, Number(st.autoNextDelay) || 500);
    autoNextTimer = setTimeout(() => {
      autoNextTimer = null;
      if (token.dead || session.finished) return;
      if (!isPracticeKind(session)) return;
      if (session.idx !== idx) return;
      if (window.location.hash.indexOf('/sat/practice') < 0) return;
      if (activeTool || sheetOpen) return;
      if (document.querySelector('.st-modal-layer, .st-search-layer, .st-set-layer, .st-account-layer, #mobileMoreSheet:not([hidden]), #identityGate.is-modal:not([hidden])')) return;
      const cur = qAt(idx);
      if (!cur || !answerAccepts(cur, session.answers && session.answers[qid])) return;
      if (!session.graded || session.graded[qid] !== true) return;
      goIdx(idx + 1);
    }, delay);
  }
  function toggleMark() {
    clearAutoNext();
    const qid = session.qids[session.idx];
    if (!qid) return;
    if (!session.marked || typeof session.marked !== 'object') session.marked = {};
    if (session.marked[qid]) delete session.marked[qid]; else session.marked[qid] = true;
    save();
    const on = isMarked(qid);
    root.querySelectorAll('[data-sat-mark]').forEach((b) => {
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.setAttribute('title', on ? '取消标记' : '标记待复查');
      b.setAttribute('aria-label', on ? '取消标记' : '标记待复查');
      const lb = b.querySelector('[data-sat-mark-label]');
      if (lb) lb.textContent = on ? '已标记' : '标记待复查';
    });
    const cell = root.querySelector('[data-sat-jump="' + session.idx + '"]');
    if (cell) cell.classList.toggle('marked', on);
  }

  function setExamMode(on) {
    on = !!on;
    document.body.classList.toggle('st-testing', on);
    document.documentElement.classList.toggle('st-testing', on);
    if (on && !examModeOn) enterExamFullscreen();
    else if (!on && examModeOn) exitExamFullscreen();
    examModeOn = on;
  }

  function exitToHub() {
    window.location.hash = '#/sat';
  }

  function advanceModule(auto) {
    if (session.moduleIdx < session.modules.length - 1) {
      session.moduleIdx++;
      const mod = session.modules[session.moduleIdx];
      clearAutoNext();
      session.idx = mod.start;
      session.moduleEndsAt = Date.now() + mod.sec * 1000;
      save();
      toast(auto ? '本模块时间到，已自动进入' + mod.label : '已进入' + mod.label + '（' + Math.round(mod.sec / 60) + ' 分钟）');
      paint({ resetScroll: true });
      startTimer();
      return;
    }
    // 最后模块：自动交卷 / 手动交卷
    const res = finalize(session);
    tm.clearTimer();
    toast('已交卷：答对 ' + res.correct + ' / ' + res.total + ' 题');
    paint({ resetScroll: true });
  }

  function tick() {
    if (token.dead || session.finished) return;
    const el = root.querySelector('[data-sat-timer]');
    if (session.kind === 'paper') {
      const remaining = Math.max(0, (session.moduleEndsAt || 0) - Date.now());
      if (el) {
        el.textContent = fmtClock(remaining);
        el.classList.toggle('urgent', remaining <= 5 * 60000);
      }
      if (remaining <= 0) {
        tm.clearTimer();
        advanceModule(true);
      }
      return;
    }
    // 专项 / 错题回顾 / 单题练习：像真实考场一样显示本场已用时，不设倒计时也不自动交卷。
    if (el) el.textContent = fmtClock(Math.max(0, Date.now() - (session.startedAt || Date.now())));
  }
  function startTimer() {
    if (session.finished) { tm.setTimer(null); return; }
    tm.setTimer(tick);
    tick();
  }

  async function requestSubmitPaper() {
    const isLast = session.moduleIdx >= session.modules.length - 1;
    const answered = session.qids.filter((id) => String((session.answers || {})[id] || '').trim()).length;
    const left = session.qids.length - answered;
    if (isLast) {
      const ok = await confirmDialog({
        title: '确认交卷？',
        message: '全卷 ' + session.qids.length + ' 题，已作答 ' + answered + ' 题' + (left ? '，还有 ' + left + ' 题未作答' : '') + '。交卷后立即判分，不能再修改答案。',
        confirmText: '确认交卷', cancelText: '继续检查'
      });
      if (!ok || token.dead) return;
      advanceModule(false);
    } else {
      const mod = currentModule(session);
      const modAns = session.qids.slice(mod.start, mod.end).filter((id) => String((session.answers || {})[id] || '').trim()).length;
      const modLeft = (mod.end - mod.start) - modAns;
      const nextMod = session.modules[session.moduleIdx + 1];
      const ok = await confirmDialog({
        title: '完成' + mod.label + '？',
        message: mod.label + '已作答 ' + modAns + ' / ' + (mod.end - mod.start) + ' 题' + (modLeft ? '，还有 ' + modLeft + ' 题未作答' : '') + '。提交后本模块答案锁定，并立即开始' + nextMod.label + '（' + Math.round(nextMod.sec / 60) + ' 分钟）。',
        confirmText: '提交并进入' + nextMod.label, cancelText: '再检查一下'
      });
      if (!ok || token.dead) return;
      advanceModule(false);
    }
  }

  function submitTopicCurrent() {
    const qid = session.qids[session.idx];
    const q = qAt(session.idx);
    if (!q) return;
    const ans = String((session.answers || {})[qid] == null ? '' : session.answers[qid]).trim();
    if (!ans) { toast(q.type === 'mcq' ? '请先选择一个选项' : '请先填写答案'); return; }
    session.graded = session.graded || {};
    const wasGraded = session.graded[qid] != null;
    session.graded[qid] = answerAccepts(q, ans);
    save();
    paint();
    if (!wasGraded && session.graded[qid] === true) scheduleAutoNext(qid, session.idx);
  }

  function finishTopic() {
    clearAutoNext();
    const res = finalize(session);
    tm.clearTimer();
    toast('本组完成：答对 ' + res.correct + ' / ' + res.total + ' 题');
    paint();
  }

  function goIdx(i) {
    if (i < 0 || i >= session.qids.length) return;
    clearAutoNext();
    // 模考中禁止跨模块跳题（答题卡、键盘方向键、章末导航统一在这里兜底）
    if (session.kind === 'paper') {
      const cur = currentModule(session);
      if (i < cur.start || i >= cur.end) return;
    }
    session.idx = i;
    save();
    sheetOpen = false;
    elimMode = false;
    paint({ resetScroll: true });
  }

  function selectChoice(letter) {
    const q = qAt(session.idx);
    if (!q || !q.choices) return;
    const qid = q.id;
    if (isPracticeKind(session)) {
      if (session.graded && session.graded[qid] != null) return;
    }
    session.answers[qid] = letter;
    save();
    // 只更新当前题目的选中态，避免整页重绘造成闪烁或滚动跳动
    const page = root.querySelector('.sat-exam');
    if (!page) return;
    page.querySelectorAll('.sat-choice[data-sat-choice]').forEach((b) => {
      const on = b.getAttribute('data-sat-choice') === letter;
      b.classList.toggle('is-sel', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    const cell = root.querySelector('.sat-sheet [data-sat-jump="' + session.idx + '"]');
    if (cell) cell.classList.toggle('answered', !!String(session.answers[qid] || '').trim());
  }
  function toggleElim(letter) {
    const qid = session.qids[session.idx];
    const q = qAt(session.idx);
    if (!qid || !letter) return;
    if (isPracticeKind(session) && session.graded && session.graded[qid] != null) return;
    if (!session.elim || typeof session.elim !== 'object') session.elim = {};
    const list = Array.isArray(session.elim[qid]) ? session.elim[qid].slice() : [];
    const at = list.indexOf(letter);
    if (at >= 0) list.splice(at, 1); else list.push(letter);
    session.elim[qid] = list;
    save();
    const off = list.indexOf(letter) >= 0;
    const row = root.querySelector('.sat-choice-row[data-sat-opt-row="' + letter + '"]');
    if (row) row.classList.toggle('is-elim', off);
    root.querySelectorAll('[data-sat-elim="' + letter + '"]').forEach((b) => b.setAttribute('aria-pressed', off ? 'true' : 'false'));
  }

  // 答题卡原地开合：只同步格子状态并显示/隐藏已有浮层，不再整页 paint，避免题目与选项重播闪烁
  function syncSheetCells() {
    const total = session.qids.length;
    let qNo = session.idx + 1, qTotal = total;
    if (session.kind === 'paper') {
      const mod = currentModule(session);
      if (mod) { qNo = session.idx - mod.start + 1; qTotal = mod.end - mod.start; }
    }
    const cnt = root.querySelector('.sat-sheet-count');
    if (cnt) cnt.textContent = qNo + ' / ' + qTotal;
    const isTopic = isPracticeKind(session);
    root.querySelectorAll('.sat-sheet [data-sat-jump]').forEach((b) => {
      const i = Number(b.getAttribute('data-sat-jump'));
      const qid = session.qids[i];
      const ans = String((session.answers || {})[qid] || '').trim();
      b.classList.toggle('answered', !!ans);
      b.classList.toggle('current', i === session.idx);
      b.classList.toggle('marked', isMarked(qid));
      b.classList.toggle('wrong', !!(isTopic && session.graded && session.graded[qid] != null && session.graded[qid] === false));
    });
  }
  function setSheetOpen(open) {
    const page = root.querySelector('.sat-exam');
    const sheet = root.querySelector('.sat-sheet');
    const backdrop = root.querySelector('.sat-sheet-backdrop');
    const btn = root.querySelector('[data-sat-sheet-btn]');
    if (!page || !sheet) { sheetOpen = false; return; }
    sheetOpen = !!open;
    if (sheetOpen) {
      activeTool = '';
      elimMode = false;
      page.classList.remove('has-tool', 'is-elim-mode');
      renderToolDrawer();
      syncSheetCells();
      if (backdrop) backdrop.hidden = false;
      sheet.hidden = false;
      sheet.classList.add('open');
      if (btn) btn.setAttribute('aria-expanded', 'true');
      const closeBtn = sheet.querySelector('[data-sat-sheet-close]');
      if (closeBtn) { try { closeBtn.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    } else {
      if (backdrop) backdrop.hidden = true;
      sheet.hidden = true;
      sheet.classList.remove('open');
      if (btn) {
        btn.setAttribute('aria-expanded', 'false');
        try { btn.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
      }
    }
  }

  // ---------- 工具：计算器 / Reference / 草稿 ----------
  function scratchFor(qid) {
    if (!scratchMap[qid]) scratchMap[qid] = [];
    return scratchMap[qid];
  }
  function toggleTool(name) {
    clearAutoNext();
    activeTool = activeTool === name ? '' : name;
    renderToolDrawer();
  }
  function calcPreview(expr) {
    try { return '= ' + fmtCalc(calcTransform(expr)); } catch (e) { return ''; }
  }
  function syncCalc() {
    const exprEl = root.querySelector('[data-sat-calc-expr]');
    if (!exprEl) return;
    exprEl.textContent = calcExpr || '0';
    exprEl.scrollLeft = exprEl.scrollWidth;
    const prevEl = root.querySelector('[data-sat-calc-preview]');
    if (prevEl) prevEl.textContent = calcExpr ? calcPreview(calcExpr) : '';
  }
  function pressCalc(k) {
    if (k === 'C') { calcExpr = ''; calcJustEval = false; syncCalc(); return; }
    if (k === '⌫') { calcExpr = calcExpr.slice(0, -1); calcJustEval = false; syncCalc(); return; }
    if (k === '=') {
      if (!calcExpr) return;
      try {
        calcExpr = fmtCalc(calcTransform(calcExpr));
        calcJustEval = true;
        syncCalc();
      } catch (e) {
        const prevEl = root.querySelector('[data-sat-calc-preview]');
        if (prevEl) prevEl.textContent = '表达式无法计算';
      }
      return;
    }
    if (calcJustEval) {
      if (['+', '−', '×', '÷', '^', '%'].indexOf(k) >= 0) calcJustEval = false;
      else { calcExpr = ''; calcJustEval = false; }
    }
    if (k === 'x²') calcExpr += '^2';
    else if (k === '√') calcExpr += '√(';
    else if (['sin', 'cos', 'tan', 'ln', 'log'].indexOf(k) >= 0) calcExpr += k + '(';
    else calcExpr += k;
    syncCalc();
  }
  function calcKeyboard(ev) {
    const key = ev.key;
    if (/^[0-9]$/.test(key)) { pressCalc(key); return true; }
    if (key === 'c' || key === 'C') { pressCalc('C'); return true; }
    const map = { '*': '×', '/': '÷', '-': '−', '+': '+', '.': '.', '(': '(', ')': ')', '^': '^', '%': '%' };
    if (map[key]) { pressCalc(map[key]); return true; }
    if (key === 'Enter' || key === '=') { pressCalc('='); return true; }
    if (key === 'Backspace') { pressCalc('⌫'); return true; }
    return false;
  }
  function scratchColor() {
    const cs = window.getComputedStyle(document.documentElement);
    return (cs.getPropertyValue('--ink') || '#222').trim() || '#222';
  }
  function drawScratch() {
    const cv = root.querySelector('[data-sat-scratch-canvas]');
    if (!cv) return;
    const qid = session.qids[session.idx];
    const list = scratchFor(qid);
    const rect = cv.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
    }
    const g = cv.getContext('2d');
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.strokeStyle = scratchColor();
    g.fillStyle = scratchColor();
    g.lineWidth = 2.2;
    list.forEach((st) => {
      const pts = st.pts || [];
      if (!pts.length) return;
      if (pts.length === 1) {
        g.beginPath();
        g.arc(pts[0][0] * w, pts[0][1] * h, 1.2, 0, Math.PI * 2);
        g.fill();
        return;
      }
      g.beginPath();
      g.moveTo(pts[0][0] * w, pts[0][1] * h);
      for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0] * w, pts[i][1] * h);
      g.stroke();
    });
  }
  function initScratch() {
    const cv = root.querySelector('[data-sat-scratch-canvas]');
    if (!cv) return;
    const pos = (ev) => {
      const r = cv.getBoundingClientRect();
      return [
        Math.min(1, Math.max(0, (ev.clientX - r.left) / Math.max(1, r.width))),
        Math.min(1, Math.max(0, (ev.clientY - r.top) / Math.max(1, r.height)))
      ];
    };
    // 手指也能画（iOS Safari / 各安卓 WebView 兜底）：画布上的触摸不许被浏览器拿去滚动/缩放/长按
    cv.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    cv.addEventListener('touchmove', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    cv.addEventListener('pointerdown', (ev) => {
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      ev.preventDefault();
      try { cv.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
      const list = scratchFor(session.qids[session.idx]);
      scratchCur = { pts: [pos(ev)] };
      list.push(scratchCur);
      drawScratch();
    });
    cv.addEventListener('pointermove', (ev) => {
      if (!scratchCur) return;
      const p = pos(ev);
      const last = scratchCur.pts[scratchCur.pts.length - 1];
      const dx = (p[0] - last[0]) * Math.max(1, cv.clientWidth);
      const dy = (p[1] - last[1]) * Math.max(1, cv.clientHeight);
      if (dx * dx + dy * dy < 1.4) return;
      scratchCur.pts.push(p);
      drawScratch();
    });
    const end = () => { scratchCur = null; };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
    drawScratch();
  }
  function clearScratch() {
    scratchMap[session.qids[session.idx]] = [];
    scratchCur = null;
    drawScratch();
  }

  // ---------- 标注：高亮 / 批注（按题保存） ----------
  function annFor(qid) {
    if (!qid) return { hls: [], notes: [] };
    if (!session.ann || typeof session.ann !== 'object' || Array.isArray(session.ann)) session.ann = {};
    let a = session.ann[qid];
    if (!a || typeof a !== 'object' || Array.isArray(a)) a = session.ann[qid] = {};
    if (!Array.isArray(a.hls)) a.hls = [];
    if (!Array.isArray(a.notes)) a.notes = [];
    return a;
  }
  function hideSatAnnBar() {
    const bar = root.querySelector('[data-sat-ann-bar]');
    if (bar) bar.hidden = true;
    satPendingSel = null;
  }
  function hideSatNotePop() {
    const pop = root.querySelector('[data-sat-note-pop]');
    if (pop) pop.hidden = true;
    satNoteEditing = null;
  }
  function annTextNodes(block) {
    const out = [];
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT, null);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const parent = node.parentElement;
      if (!parent || parent.closest('svg, .sat-fig, script, style')) continue;
      out.push(node);
    }
    return out;
  }
  function annOffsetAt(container, offset, nodes) {
    let total = 0;
    if (container && container.nodeType === 3) {
      for (const node of nodes) {
        if (node === container) return total + Math.max(0, Math.min(Number(offset) || 0, (node.nodeValue || '').length));
        total += (node.nodeValue || '').length;
      }
      return total;
    }
    let boundary = null;
    try { boundary = document.createRange(); boundary.setStart(container, offset); boundary.collapse(true); } catch (e) { return 0; }
    for (const node of nodes) {
      const len = (node.nodeValue || '').length;
      let p0 = 1, p1 = 1;
      try { p0 = boundary.comparePoint(node, 0); p1 = boundary.comparePoint(node, len); } catch (e) { return total; }
      if (p0 >= 0) return total;
      if (p1 >= 0) return total + len;
      total += len;
    }
    return total;
  }
  function selectionInSat() {
    const sel = window.getSelection ? window.getSelection() : null;
    if (!sel || !sel.rangeCount || sel.isCollapsed) return null;
    const range = sel.getRangeAt(0);
    const raw = String(sel.toString() || '').replace(/\s+/g, ' ').trim();
    if (!raw) return null;
    const anchor = range.commonAncestorContainer;
    const el = anchor && anchor.nodeType === 1 ? anchor : anchor && anchor.parentElement;
    if (!el || !el.closest) return null;
    if (el.closest('.sat-sheet, .rd-tool-drawer, .rd-note-pop, .rd-ann-bar, .sat-fig, svg, .rd-opt-x, .sat-choice-l')) return null;
    if (!el.closest('.sat-stem, .sat-choice-body, .sat-choice')) return null;
    if (!el.closest('.sat-bmain')) return null;
    const startEl = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
    const endEl = range.endContainer.nodeType === 1 ? range.endContainer : range.endContainer.parentElement;
    if (!startEl || !endEl) return null;
    if (startEl.closest('.sat-fig, svg, .sat-choice-l') || endEl.closest('.sat-fig, svg, .sat-choice-l')) return null;
    const startBlock = startEl.closest('.sat-stem, .sat-choice-body');
    const endBlock = endEl.closest('.sat-stem, .sat-choice-body');
    if (!startBlock || startBlock !== endBlock) return null;
    const blocks = Array.from(root.querySelectorAll('.sat-qcard .sat-stem, .sat-qcard .sat-choice-body'));
    const blockIndex = blocks.indexOf(startBlock);
    if (blockIndex < 0) return null;
    const nodes = annTextNodes(startBlock);
    const start = annOffsetAt(range.startContainer, range.startOffset, nodes);
    const end = annOffsetAt(range.endContainer, range.endOffset, nodes);
    if (!(end > start)) return null;
    let rect = null;
    try { rect = range.getBoundingClientRect(); } catch (e) { /* ignore */ }
    if (!rect || (!rect.width && !rect.height)) {
      try { const rs = range.getClientRects(); if (rs && rs.length) rect = rs[0]; } catch (e) { /* ignore */ }
    }
    if (!rect) return null;
    return { range: range.cloneRange(), quote: raw.slice(0, 160), rect: rect, inChoice: !!el.closest('.sat-choice'), block: blockIndex, start: start, end: end };
  }
  function updateSatAnnBar() {
    if (token.dead || !session || session.finished) return;
    if (satNoteEditing) return;
    // 先处理弹层/输入框，避免搜索框或设置层打开后浮条残留在底层。
    if (document.querySelector('.st-modal-layer, .st-search-layer, .st-set-layer, .st-account-layer, #mobileMoreSheet:not([hidden]), #identityGate.is-modal:not([hidden])')) {
      const b0 = root.querySelector('[data-sat-ann-bar]');
      if (b0) b0.hidden = true;
      return;
    }
    const ae = document.activeElement;
    if (ae && ae.matches && ae.matches('textarea, input')) {
      const b1 = root.querySelector('[data-sat-ann-bar]');
      if (b1) b1.hidden = true;
      return;
    }
    const cur = selectionInSat();
    const bar = root.querySelector('[data-sat-ann-bar]');
    if (!cur) {
      if (bar) bar.hidden = true;
      satPendingSel = null;
      return;
    }
    satPendingSel = cur;
    if (!bar) return;
    bar.hidden = false;
    const vw = window.innerWidth, vh = window.innerHeight;
    const bw = bar.offsetWidth || 136, bh = bar.offsetHeight || 38;
    let left = Math.min(Math.max(bw / 2 + 8, cur.rect.left + cur.rect.width / 2), vw - bw / 2 - 8);
    // 浮条不能压住题号/考点，也不要在划选题干时盖住下面或上面的选项；
    // 上下都放不下时退到页脚上方的空白处，绝不挡题。
    const blockers = Array.from(root.querySelectorAll('.sat-qmeta, .sat-choice'))
      .filter((el) => !(cur.inChoice && el.classList.contains('sat-choice')))
      .map((el) => el.getBoundingClientRect());
    const hits = (top) => blockers.some((r) => !(left + bw / 2 <= r.left || left - bw / 2 >= r.right || top + bh <= r.top || top >= r.bottom));
    const above = cur.rect.top - bh - 10;
    const below = cur.rect.bottom + 10;
    let top;
    if (above >= 64 && !hits(above)) top = above;
    else if (below + bh <= vh - 76 && !hits(below)) top = below;
    else { top = Math.max(64, vh - bh - 88); left = vw / 2; }
    bar.style.left = left + 'px';
    bar.style.top = top + 'px';
  }
  function onSatSelectionChange() {
    if (token.dead) return;
    if (satSelTimer) clearTimeout(satSelTimer);
    satSelTimer = setTimeout(function () { satSelTimer = null; if (!token.dead) updateSatAnnBar(); }, 110);
  }
  function onSatBarDown(ev) {
    if (ev.target && ev.target.closest && ev.target.closest('[data-sat-ann-bar]')) ev.preventDefault();
  }
  function onSatScroll(ev) {
    const t = ev.target;
    if (t && t.classList && t.classList.contains('sat-bmain')) {
      const bar = root.querySelector('[data-sat-ann-bar]');
      if (bar) bar.hidden = true;
    }
  }
  function clearSatSelection() {
    try { window.getSelection().removeAllRanges(); } catch (e) { /* ignore */ }
  }
  function wrapQuoteInBlock(block, re) {
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT, null);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach((node) => {
      const parent = node.parentElement;
      if (!parent || parent.closest('svg, .sat-fig, .rd-ann-hl, script, style')) return;
      const text = node.nodeValue || '';
      re.lastIndex = 0;
      if (!re.test(text)) return;
      re.lastIndex = 0;
      const frag = document.createDocumentFragment();
      let last = 0, m, changed = false;
      while ((m = re.exec(text))) {
        if (!m[0]) { re.lastIndex++; continue; }
        if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
        const mark = document.createElement('mark');
        mark.className = 'rd-ann-hl sat-ann-hl';
        mark.textContent = m[0];
        frag.appendChild(mark);
        last = m.index + m[0].length;
        changed = true;
      }
      if (!changed) return;
      if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
      node.parentNode.replaceChild(frag, node);
    });
  }
  function wrapTextRangeInBlock(block, start, end) {
    const nodes = annTextNodes(block);
    let pos = 0;
    const targets = [];
    nodes.forEach((node) => {
      const len = (node.nodeValue || '').length;
      const from = Math.max(start, pos) - pos;
      const to = Math.min(end, pos + len) - pos;
      if (to > from) targets.push({ node: node, from: from, to: to });
      pos += len;
    });
    targets.forEach((t) => {
      const node = t.node;
      const text = node.nodeValue || '';
      const frag = document.createDocumentFragment();
      if (t.from > 0) frag.appendChild(document.createTextNode(text.slice(0, t.from)));
      const mark = document.createElement('mark');
      mark.className = 'rd-ann-hl sat-ann-hl';
      mark.textContent = text.slice(t.from, t.to);
      frag.appendChild(mark);
      if (t.to < text.length) frag.appendChild(document.createTextNode(text.slice(t.to)));
      if (node.parentNode) node.parentNode.replaceChild(frag, node);
    });
  }
  function annHlOverlaps(h, entry) {
    if (!h) return false;
    if (typeof h === 'string') return h === entry.quote;
    if (Number.isInteger(h.block) && Number.isFinite(h.start) && Number.isFinite(h.end)) {
      return h.block === entry.block && entry.start < h.end && entry.end > h.start;
    }
    return h.quote === entry.quote;
  }
  function applyAnnHighlights(qid) {
    const a = session.ann && session.ann[qid];
    if (!a || !Array.isArray(a.hls) || !a.hls.length) return;
    const blocks = Array.from(root.querySelectorAll('.sat-qcard .sat-stem, .sat-qcard .sat-choice-body'));
    const legacyQuote = (quote) => {
      if (!quote) return;
      const pat = String(quote).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
      if (!pat) return;
      let re;
      try { re = new RegExp(pat, 'g'); } catch (e) { return; }
      blocks.forEach((block) => wrapQuoteInBlock(block, re));
    };
    a.hls.forEach((h) => {
      if (!h) return;
      if (typeof h === 'object' && Number.isInteger(h.block) && Number.isFinite(h.start) && Number.isFinite(h.end) && h.end > h.start) {
        const block = blocks[h.block];
        if (block) { wrapTextRangeInBlock(block, h.start, h.end); return; }
        legacyQuote(h.quote);
        return;
      }
      legacyQuote(h);
    });
  }
  function addSatHighlight() {
    if (!satPendingSel) return;
    const sel = satPendingSel;
    const quote = sel.quote;
    const qid = session.qids[session.idx];
    const a = annFor(qid);
    const entry = { quote: quote, block: sel.block, start: sel.start, end: sel.end };
    if (a.hls.some((h) => annHlOverlaps(h, entry))) {
      hideSatAnnBar();
      toast('这段文字已经高亮');
      return;
    }
    const before = root.querySelectorAll('.sat-ann-hl').length;
    a.hls.push(entry);
    save();
    satPendingSel = null;
    clearSatSelection();
    paint();
    const after = root.querySelectorAll('.sat-ann-hl').length;
    if (after <= before) {
      const at = a.hls.indexOf(entry);
      if (at >= 0) a.hls.splice(at, 1);
      save();
      paint();
      toast('这段文字无法高亮，请调整选区');
    }
  }
  function openSatNotePop() {
    if (!satPendingSel) return;
    const pop = root.querySelector('[data-sat-note-pop]');
    if (!pop) return;
    satNoteEditing = { quote: satPendingSel.quote, rect: satPendingSel.rect };
    const bar = root.querySelector('[data-sat-ann-bar]');
    if (bar) bar.hidden = true;
    const quoteEl = pop.querySelector('[data-sat-note-quote]');
    if (quoteEl) quoteEl.textContent = satNoteEditing.quote;
    const ta = pop.querySelector('[data-sat-note-input]');
    if (ta) ta.value = '';
    const vw = window.innerWidth, vh = window.innerHeight;
    const r = satNoteEditing.rect;
    const w = Math.min(320, vw - 24);
    let left = Math.min(Math.max(12, r.left), Math.max(12, vw - w - 12));
    let top = r.bottom + 10;
    if (top > vh - 185) top = Math.max(70, r.top - 175);
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';
    pop.hidden = false;
    setTimeout(() => { if (!token.dead && ta) ta.focus(); }, 0);
  }
  function saveSatNote() {
    if (!satNoteEditing) return;
    const ta = root.querySelector('[data-sat-note-input]');
    const text = String(ta && ta.value || '').trim();
    if (!text) { toast('请输入批注内容'); if (ta) ta.focus(); return; }
    const qid = session.qids[session.idx];
    const a = annFor(qid);
    a.notes.push({ quote: satNoteEditing.quote || '', text: text.slice(0, 1000), at: Date.now() });
    save();
    satNoteEditing = null;
    satPendingSel = null;
    clearSatSelection();
    paint();
  }
  function onSatAnnClick(ev) {
    const t = ev.target;
    if (!t || !t.closest) return;
    const openDirs = root.querySelector('.sat-bdirs-wrap[open]');
    if (openDirs && !t.closest('.sat-bdirs-wrap')) openDirs.removeAttribute('open');
    if (t.closest('[data-sat-ann-hl]')) { addSatHighlight(); return; }
    if (t.closest('[data-sat-ann-note]')) { openSatNotePop(); return; }
    if (t.closest('[data-sat-note-cancel]')) { hideSatNotePop(); hideSatAnnBar(); clearSatSelection(); return; }
    if (t.closest('[data-sat-note-save]')) { saveSatNote(); return; }
    const qid = session.qids[session.idx];
    const delHl = t.closest('[data-sat-ann-del-hl]');
    if (delHl) {
      const i = Number(delHl.getAttribute('data-sat-ann-del-hl'));
      const a = annFor(qid);
      if (Number.isInteger(i) && i >= 0 && i < a.hls.length) {
        a.hls.splice(i, 1);
        save();
        paint();
      }
      return;
    }
    const delNote = t.closest('[data-sat-ann-del-note]');
    if (delNote) {
      const i = Number(delNote.getAttribute('data-sat-ann-del-note'));
      const a = annFor(qid);
      if (Number.isInteger(i) && i >= 0 && i < a.notes.length) {
        a.notes.splice(i, 1);
        save();
        paint();
      }
      return;
    }
    if (t.closest('[data-sat-ann-clear]')) {
      const a = annFor(qid);
      a.hls = [];
      a.notes = [];
      save();
      hideSatAnnBar();
      hideSatNotePop();
      paint();
      toast('已清除本题标注');
    }
  }
  function renderToolDrawer(quiet) {
    const page = root.querySelector('.sat-exam');
    if (!page) return;
    page.classList.toggle('has-tool', !!activeTool);
    root.querySelectorAll('[data-sat-tool]').forEach((b) => {
      const on = b.getAttribute('data-sat-tool') === activeTool;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-expanded', on ? 'true' : 'false');
    });
    const dr = page.querySelector('[data-sat-drawer]');
    if (!dr) return;
    if (!activeTool) { dr.hidden = true; dr.innerHTML = ''; dr.classList.remove('no-enter'); return; }
    dr.hidden = false;
    // 切题重建时工具抽屉保持原位刷新，不重播入场动画
    dr.classList.toggle('no-enter', !!quiet);
    if (activeTool === 'calc') { dr.innerHTML = satCalcDrawerHtml(); syncCalc(); }
    else if (activeTool === 'ref') { dr.innerHTML = satRefDrawerHtml(); }
    else if (activeTool === 'ann') { dr.innerHTML = satAnnDrawerHtml(annFor(session.qids[session.idx])); }
    else if (activeTool === 'scratch') { dr.innerHTML = satScratchDrawerHtml(); initScratch(); }
    else { dr.hidden = true; dr.innerHTML = ''; }
  }
  function scratchResize() { if (activeTool === 'scratch') drawScratch(); }
  window.addEventListener('resize', scratchResize);

  function stepNext() {
    if (sheetOpen) return;
    const isTopic = isPracticeKind(session);
    const q = qAt(session.idx);
    if (!q) return;
    if (isTopic) {
      const graded = session.graded && session.graded[q.id] != null;
      if (!graded) return;
      if (session.idx >= session.qids.length - 1) finishTopic();
      else goIdx(session.idx + 1);
      return;
    }
    const mod = currentModule(session);
    if (session.idx >= mod.end - 1) requestSubmitPaper();
    else goIdx(session.idx + 1);
  }

  function onKeyDown(e) {
    if (token.dead || session.finished) return;
    if (e.defaultPrevented || e.isComposing || e.keyCode === 229) return;
    if (document.querySelector('.st-modal-layer, .st-search-layer, .st-set-layer, .st-account-layer, #mobileMoreSheet:not([hidden]), #identityGate.is-modal:not([hidden])')) return;
    const tgt = e.target;
    const tag = (tgt && tgt.tagName) || '';
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag) || (tgt && tgt.isContentEditable)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') {
      const openDirs = root.querySelector('.sat-bdirs-wrap[open]');
      if (openDirs) { openDirs.removeAttribute('open'); e.preventDefault(); return; }
      if (satNoteEditing) { hideSatNotePop(); hideSatAnnBar(); clearSatSelection(); e.preventDefault(); return; }
      if (activeTool) { activeTool = ''; renderToolDrawer(); e.preventDefault(); return; }
      if (sheetOpen) { setSheetOpen(false); e.preventDefault(); return; }
      return;
    }
    if (activeTool === 'calc') {
      if (e.key === 'Tab') return;
      if (calcKeyboard(e)) e.preventDefault();
      return;
    }
    const keyboardOn = ctx.settings ? ctx.settings.keyboard !== false : true;
    if (!keyboardOn) return;
    const q = qAt(session.idx);
    if (!q) return;
    const isTopic = isPracticeKind(session);
    const graded = isTopic && session.graded && session.graded[q.id] != null;
    const sc = sanitizeShortcuts(ctx.settings && ctx.settings.shortcuts);
    const key = normalizeShortcutKey(e.key);
    if (key && key === sc.prev) { e.preventDefault(); goIdx(session.idx - 1); return; }
    if (key && key === sc.next) { e.preventDefault(); stepNext(); return; }
    if (key && key === sc.submit) {
      if (isTopic && !graded) { e.preventDefault(); submitTopicCurrent(); return; }
      if (isTopic || session.kind === 'paper') { e.preventDefault(); stepNext(); return; }
    }
    const options = (q.choices || []).map((c) => c.l);
    const pressed = String(e.key || '').toUpperCase();
    const isOptionKey = !graded && options.indexOf(pressed) >= 0;
    if (!isOptionKey && key && key === sc.mark) { e.preventDefault(); toggleMark(); return; }
    if (!isOptionKey && key && key === sc.calc) { e.preventDefault(); toggleTool('calc'); return; }
    if (!isOptionKey && key && key === sc.scratch) { e.preventDefault(); toggleTool('scratch'); return; }
    if (isOptionKey && !graded) { e.preventDefault(); if (elimMode) toggleElim(pressed); else selectChoice(pressed); return; }
    if (/^[1-8]$/.test(e.key) && !graded) {
      const opt = options[parseInt(e.key, 10) - 1];
      if (opt) { e.preventDefault(); if (elimMode) toggleElim(opt); else selectChoice(opt); }
    }
  }
  document.addEventListener('keydown', onKeyDown);
  // 路由切换时 renderRoute 会调用我们登记的 cleanup；把按键监听也挂进去
  ctx.setCleanup(() => {
    token.dead = true;
    clearAutoNext();
    setExamMode(false);
    document.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('resize', scratchResize);
    document.removeEventListener('selectionchange', onSatSelectionChange);
    if (satSelTimer) { clearTimeout(satSelTimer); satSelTimer = null; }
    root.removeEventListener('mousedown', onSatBarDown);
    root.removeEventListener('click', onSatAnnClick);
    root.removeEventListener('scroll', onSatScroll, true);
    tm.clearTimer();
  });
  document.addEventListener('selectionchange', onSatSelectionChange);
  root.addEventListener('mousedown', onSatBarDown);
  root.addEventListener('click', onSatAnnClick);
  root.addEventListener('scroll', onSatScroll, true);

  // 结果页「再练一次 / 只重练错题」：换一个新 token 与 cleanup，避免旧监听干扰新一局
  function relaunch(ns) {
    saveDraft(ns);
    tm.clearTimer();
    ctx.resetCleanup();
    const nextToken = { dead: false };
    runSession(root, ctx, bank, ns, nextToken, tm);
  }

  // ---------- 绘制 ----------
  function paint(opts) {
    if (token.dead) return;
    if (session.finished && session.results) { paintResult(); return; }
    const q = qAt(session.idx);
    if (!q) { toast('题目丢失'); exitToHub(); return; }
    setExamMode(true);
    const oldMain = root.querySelector('.sat-bmain');
    const oldScroll = oldMain && !(opts && opts.resetScroll) ? oldMain.scrollTop : 0;
    const total = session.qids.length;
    const isTopic = isPracticeKind(session);
    const mod = session.kind === 'paper' ? currentModule(session) : null;
    const idxInMod = mod ? session.idx - mod.start : session.idx;
    const modCount = mod ? mod.end - mod.start : total;
    const qid = q.id;
    const ans = (session.answers && session.answers[qid]) != null ? String(session.answers[qid]) : '';
    const graded = isTopic && session.graded && session.graded[qid] != null ? session.graded[qid] : null;
    const isPaper = session.kind === 'paper';
    const isEn = getLang() === 'en';
    const eyebrow = isPaper ? '数学训练 · 试卷' : session.kind === 'wrong' ? '数学训练 · 错题回顾' : session.kind === 'question' ? '数学训练 · 单题练习' : '数学训练 · 专项训练';
    const qTopic = questionTopicLabel(q);
    const qSource = metaText(q.source);
    const qNo = isPaper ? idxInMod + 1 : session.idx + 1;
    const qTotal = isPaper ? modCount : total;
    const canElim = !(isTopic && graded != null);
    const lastMod = isPaper && session.moduleIdx >= session.modules.length - 1;
    const elim = canElim && session.elim && Array.isArray(session.elim[qid]) ? session.elim[qid] : [];

    let choicesHtml = '';
    if (q.choices && q.choices.length) {
      choicesHtml = '<div class="sat-choices' + (q.choices.some((x) => x.vis) ? ' has-visual' : '') + '" role="radiogroup" aria-label="选项">' + q.choices.map((c) => {
        const sel = ans.toUpperCase() === c.l;
        const off = elim.indexOf(c.l) >= 0;
        let cls = 'sat-choice' + (c.vis ? ' is-visual' : '');
        if (sel) cls += ' is-sel';
        if (graded != null) {
          if (c.l === String(q.answer).toUpperCase()) cls += ' is-correct';
          else if (sel) cls += ' is-wrong';
          else cls += ' is-dim';
        }
        const undo = graded != null ? '' :
          '<button class="sat-undel" type="button" data-sat-elim="' + c.l + '" aria-pressed="' + (off ? 'true' : 'false') + '" aria-label="撤销排除选项 ' + c.l + '" title="撤销排除">撤销</button>';
        return '<div class="sat-choice-row' + (off ? ' is-elim' : '') + '" data-sat-opt-row="' + c.l + '">' +
          '<button class="' + cls + '" type="button" data-sat-choice="' + c.l + '" role="radio" aria-checked="' + (sel ? 'true' : 'false') + '"' + (graded != null ? ' disabled' : '') + '>' +
          '<span class="sat-choice-l">' + c.l + '</span><span class="sat-choice-body">' + (c.html || escapeHtml(c.txt || '')) + '</span></button>' +
          undo +
        '</div>';
      }).join('') + '</div>';
    } else {
      choicesHtml = '<div class="sat-gridwrap"><input class="sat-grid" data-sat-grid type="text" inputmode="text" autocomplete="off" spellcheck="false" placeholder="输入答案" value="' + escapeHtml(ans) + '" aria-label="填空答案" data-qid="' + escapeHtml(qid) + '"' + (graded != null ? ' disabled' : '') + '>' +
        '<p class="sat-grid-hint">数字或分数；多解填任意一个。</p></div>';
    }

    let feedbackHtml = '';
    if (graded != null) {
      const ok = graded === true;
      const fbHint = metaText(q.hint);
      const fbSource = metaText(q.source);
      feedbackHtml = '<div class="sat-feedback ' + (ok ? 'ok' : 'bad') + '">' +
        '<div class="sat-feedback-head">' + icon(ok ? 'checkCircle' : 'xCircle') + '<b>' + (ok ? '回答正确' : '回答错误') + '</b>' +
        '<span class="sat-feedback-ans">你的答案：' + escapeHtml(yourLabel(q, ans)) + '　正确答案：' + escapeHtml(answerLabel(q)) + '</span></div>' +
        '<div class="sat-feedback-body">' + (fbHint ? '<p><b>解析提示：</b>' + escapeHtml(fbHint) + '</p>' : '<p class="muted">暂无解析提示。</p>') +
        (fbSource ? '<p class="sat-source">来源：' + escapeHtml(fbSource) + '</p>' : '') + '</div>' +
      '</div>';
    }

    let prevDisabled = session.idx <= 0;
    if (mod) prevDisabled = session.idx <= mod.start;
    let primary = '';
    if (isTopic) {
      const isLast = session.idx >= total - 1;
      if (graded == null) {
        primary = '<button class="btn primary sat-mainbtn" type="button" data-sat-topic-submit>' + (isEn ? 'Submit' : '提交答案') + '</button>';
      } else if (isLast) {
        primary = '<button class="btn primary sat-mainbtn" type="button" data-sat-topic-finish>' + (isEn ? 'See Results' : '查看本组结果') + '</button>';
      } else {
        primary = '<button class="btn primary sat-mainbtn" type="button" data-sat-next>' + (isEn ? 'Next' : '下一题') + '</button>';
      }
    } else if (idxInMod >= modCount - 1) {
      primary = '<button class="btn primary sat-mainbtn" type="button" data-sat-paper-submit>' + (lastMod ? (isEn ? 'Submit' : '交卷') : (isEn ? 'Finish Module' : '完成本模块')) + '</button>';
    } else {
      primary = '<button class="btn primary sat-mainbtn" type="button" data-sat-next>' + (isEn ? 'Next' : '下一题') + '</button>';
    }
    const markedNow = isMarked(qid);
    const markBtn = '<button class="sat-mark-btn' + (markedNow ? ' is-on' : '') + '" type="button" data-sat-mark aria-pressed="' + (markedNow ? 'true' : 'false') + '" title="' + (markedNow ? '取消标记' : '标记待复查') + '" aria-label="' + (markedNow ? '取消标记' : '标记待复查') + '">' + icon('bookmark', 'sm') + '<span data-sat-mark-label>' + (markedNow ? '已标记' : '标记待复查') + '</span></button>';
    const questionLabel = isPaper ? 'Question ' + qNo + ' of ' + qTotal : '第 ' + qNo + ' / ' + qTotal + ' 题';
    const questionShort = qNo + ' / ' + qTotal;
    const footHtml = '<footer class="sat-foot">' +
      '<span class="sat-foot-side" aria-hidden="true"></span>' +
      '<button class="sat-qmenu-btn" type="button" data-sat-sheet-btn aria-haspopup="dialog" aria-expanded="' + (sheetOpen ? 'true' : 'false') + '" title="打开题目导航">' +
        '<span class="sat-qmenu-full">' + questionLabel + '</span><span class="sat-qmenu-short">' + questionShort + '</span>' + icon('chevronDown', 'sm') +
      '</button>' +
      '<div class="sat-foot-btns">' +
        '<button class="btn sat-prev-btn" type="button" data-sat-prev' + (prevDisabled ? ' disabled' : '') + '>' + (isEn ? 'Back' : '上一题') + '</button>' +
        primary +
      '</div>' +
    '</footer>';

    const secLabel = isPaper ? 'Section 2, Module ' + (session.moduleIdx + 1) + ': Math' : eyebrow;
    const secShort = isPaper ? 'Math · M' + (session.moduleIdx + 1) : session.kind === 'wrong' ? '数学训练 · 错题' : session.kind === 'question' ? '数学训练 · 单题' : '数学训练 · 专项';
    const timerText = isPaper
      ? fmtClock(Math.max(0, (session.moduleEndsAt || 0) - Date.now()))
      : fmtClock(Math.max(0, Date.now() - (session.startedAt || Date.now())));
    const timerLabel = isPaper ? '本模块剩余时间' : '本场用时';
    const urgent = isPaper && (session.moduleEndsAt || 0) - Date.now() <= 5 * 60000;
    const toolBtn = (tool, ic, label) =>
      '<button class="sat-tool-btn" type="button" data-sat-tool="' + tool + '" aria-expanded="' + (activeTool === tool ? 'true' : 'false') + '" aria-controls="satToolDrawer" title="' + escapeHtml(label) + '" aria-label="' + escapeHtml(label) + '">' +
        icon(ic, 'sm') + '<span class="sat-tool-label">' + escapeHtml(label) + '</span></button>';
    const clockHtml = timerVisible()
      ? '<div class="sat-bclock' + (examTimerHidden ? ' is-hidden' : '') + '" data-sat-clock>' +
          '<span class="sat-timer' + (urgent ? ' urgent' : '') + '" role="timer" data-sat-timer title="' + timerLabel + '">' + timerText + '</span>' +
          '<button class="sat-clock-toggle" type="button" data-sat-timer-toggle aria-label="' + (isEn ? (examTimerHidden ? 'Show timer' : 'Hide timer') : (examTimerHidden ? '显示计时器' : '隐藏计时器')) + '">' + (isEn ? (examTimerHidden ? 'Show' : 'Hide') : (examTimerHidden ? '显示' : '隐藏')) + '</button>' +
        '</div>'
      : '<div class="sat-bclock sat-bclock-empty" aria-hidden="true"></div>';
    const dirsItems = isPaper
      ? (isEn
          ? '<li>This module has ' + modCount + ' questions and a ' + Math.round(((mod && mod.sec) || 0) / 60) + '-minute limit. It advances automatically when time runs out.</li>' +
            '<li>You may use the calculator, Reference and scratch tools. Answers are saved automatically.</li>' +
            '<li>Select the bookmark to mark a question for review, then use the question menu at the bottom to return to it.</li>' +
            '<li>Select ABC beside the question number to cross out options; use Undo to restore one.</li>' +
            '<li>Once you enter the next module, you cannot return to change answers in this module.</li>'
          : '<li>本模块共 ' + modCount + ' 题，限时 ' + Math.round(((mod && mod.sec) || 0) / 60) + ' 分钟；时间结束会自动进入下一模块。</li>' +
            '<li>可使用计算器、Reference 和草稿；答案会自动保存。</li>' +
            '<li>点击书签可标记待复查，通过底部题号导航返回本题。</li>' +
            '<li>点击题号旁的 ABC 进入排除模式，再点选项即可划掉，可用「撤销」恢复。</li>' +
            '<li>进入下一模块后不能返回上一模块修改答案。</li>')
      : (isEn
          ? '<li>This set has ' + total + ' questions and no time limit. Each question is graded after submission.</li>' +
            '<li>You may use the calculator, Reference and scratch tools. Answers are saved automatically.</li>' +
            '<li>Select the bookmark to mark a question for review, then use the question menu at the bottom to return to it.</li>' +
            '<li>Select ABC beside the question number to cross out options; use Undo to restore one.</li>'
          : '<li>本组共 ' + total + ' 题，不限时；提交后逐题判定并显示解析。</li>' +
            '<li>可使用计算器、Reference 和草稿；答案会自动保存。</li>' +
            '<li>点击书签可标记待复查，通过底部题号导航返回本题。</li>' +
            '<li>点击题号旁的 ABC 进入排除模式，再点选项即可划掉，可用「撤销」恢复。</li>');
    const dirsHtml = '<details class="sat-bdirs-wrap">' +
      '<summary class="sat-bdirs">Directions' + icon('chevronDown', 'sm') + '</summary>' +
      '<div class="sat-dirs-pop" role="dialog" aria-label="Directions">' +
        '<div class="sat-dirs-head"><b>Directions</b><span>' + escapeHtml(secLabel) + '</span></div>' +
        '<ul>' + dirsItems + '</ul>' +
      '</div>' +
    '</details>';
    const qctx = !isPaper ? qTopic : '';
    const elimToggle = canElim
      ? '<button class="sat-elim-toggle' + (elimMode ? ' is-on' : '') + '" type="button" data-sat-elim-toggle aria-pressed="' + (elimMode ? 'true' : 'false') + '" title="排除选项：开启后点击选项即可划掉" aria-label="排除选项"><span class="sat-elim-mark" aria-hidden="true">ABC</span></button>'
      : '';
    const pageClass = 'sat-run sat-exam' + (activeTool ? ' has-tool' : '') + (elimMode ? ' is-elim-mode' : '');

    root.innerHTML =
      '<section class="' + pageClass + '" style="--sat-scale:' + satScaleOf(ctx) + ';">' +
        '<header class="sat-bbar">' +
          '<div class="sat-bbar-left">' +
            '<button class="sat-exit" type="button" data-sat-exit aria-label="退出并保存" title="退出并保存">' + icon('arrowLeft', 'sm') + '</button>' +
            '<div class="sat-bsec">' +
              '<span class="sat-bsec-title"><span class="sat-bsec-full">' + escapeHtml(secLabel) + '</span><span class="sat-bsec-short">' + escapeHtml(secShort) + '</span></span>' +
              dirsHtml +
            '</div>' +
          '</div>' +
          clockHtml +
          '<div class="sat-run-tools">' +
            toolBtn('calc', 'calculator', '计算器') +
            toolBtn('ref', 'sigma', 'Reference') +
            toolBtn('scratch', 'pen', '草稿') +
            toolBtn('ann', 'note', '标注') +
          '</div>' +
        '</header>' +
        '<div class="sat-bmain">' +
          '<section class="sat-qcard">' +
            '<div class="sat-qhead">' +
              '<span class="sat-qno">' + qNo + '</span>' +
              markBtn +
              (qctx ? '<span class="sat-qctx">' + escapeHtml(qctx) + '</span>' : '') +
              '<span class="sat-qhead-spacer"></span>' +
              elimToggle +
            '</div>' +
            '<div class="sat-qbody">' +
              '<div class="sat-stem">' + q.stem + (q.fig ? '<div class="sat-fig">' + q.fig + '</div>' : '') + '</div>' +
              choicesHtml +
              feedbackHtml +
            '</div>' +
          '</section>' +
        '</div>' +
        footHtml +
        '<div class="rd-ann-bar" data-sat-ann-bar hidden>' +
          '<button type="button" class="rd-ann-act" data-sat-ann-hl>' + icon('pen', 'sm') + '<span>高亮</span></button>' +
          '<button type="button" class="rd-ann-act" data-sat-ann-note>' + icon('note', 'sm') + '<span>批注</span></button>' +
        '</div>' +
        '<div class="rd-note-pop" data-sat-note-pop hidden>' +
          '<div class="rd-note-quote" data-sat-note-quote></div>' +
          '<textarea data-sat-note-input rows="3" placeholder="输入批注内容…"></textarea>' +
          '<div class="rd-note-actions"><button class="btn sm ghost" type="button" data-sat-note-cancel>取消</button><button class="btn sm primary" type="button" data-sat-note-save>保存批注</button></div>' +
        '</div>' +
        '<div class="rd-tool-drawer sat-tool-drawer" id="satToolDrawer" data-sat-drawer hidden></div>' +
        '<div class="sat-sheet-backdrop" data-sat-sheet-close' + (sheetOpen ? '' : ' hidden') + '></div>' +
        '<aside class="sat-sheet' + (sheetOpen ? ' open' : '') + '" role="dialog" aria-modal="true" aria-label="答题卡"' + (sheetOpen ? '' : ' hidden') + '>' +
          '<div class="sat-sheet-head"><b>答题卡</b><span class="sat-sheet-count">' + qNo + ' / ' + qTotal + '</span><button class="btn icon sm ghost" type="button" data-sat-sheet-close aria-label="关闭答题卡">' + icon('close') + '</button></div>' +
          '<div class="sat-sheet-legend"><span><i class="lg answered"></i>已答</span><span><i class="lg blank"></i>未答</span><span><i class="lg current"></i>当前</span><span><i class="lg marked"></i>已标记</span>' + (isTopic ? '<span><i class="lg wrong"></i>答错</span>' : '') + '</div>' +
          sheetHtml(isTopic) +
        '</aside>' +
      '</section>';

    // ---- 绑定 ----
    root.querySelector('[data-sat-exit]').addEventListener('click', () => { save(); exitToHub(); });
    root.querySelectorAll('.sat-choice[data-sat-choice]').forEach((b) => b.addEventListener('click', () => {
      if (b.disabled) return;
      if (elimMode) { toggleElim(b.getAttribute('data-sat-choice')); return; }
      if (b.closest('.sat-choice-row.is-elim')) return;
      selectChoice(b.getAttribute('data-sat-choice'));
    }));
    root.querySelectorAll('[data-sat-elim]').forEach((b) => b.addEventListener('click', (ev) => {
      ev.preventDefault();
      toggleElim(b.getAttribute('data-sat-elim'));
    }));
    const elimToggleEl = root.querySelector('[data-sat-elim-toggle]');
    if (elimToggleEl) elimToggleEl.addEventListener('click', () => {
      elimMode = !elimMode;
      elimToggleEl.classList.toggle('is-on', elimMode);
      elimToggleEl.setAttribute('aria-pressed', elimMode ? 'true' : 'false');
      const page = root.querySelector('.sat-exam');
      if (page) page.classList.toggle('is-elim-mode', elimMode);
    });
    const clockToggle = root.querySelector('[data-sat-timer-toggle]');
    if (clockToggle) clockToggle.addEventListener('click', () => {
      examTimerHidden = !examTimerHidden;
      const clock = root.querySelector('[data-sat-clock]');
      if (clock) clock.classList.toggle('is-hidden', examTimerHidden);
      const enNow = getLang() === 'en';
      clockToggle.textContent = enNow ? (examTimerHidden ? 'Show' : 'Hide') : (examTimerHidden ? '显示' : '隐藏');
      clockToggle.setAttribute('aria-label', enNow ? (examTimerHidden ? 'Show timer' : 'Hide timer') : (examTimerHidden ? '显示计时器' : '隐藏计时器'));
    });
    const gridEl = root.querySelector('[data-sat-grid]');
    if (gridEl) {
      gridEl.addEventListener('input', () => {
        session.answers[qid] = gridEl.value;
        save();
      });
      gridEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); if (isTopic && graded == null) submitTopicCurrent(); else if (session.kind === 'paper') { const next = root.querySelector('.sat-foot [data-sat-next]'); if (next) next.click(); else { const sb = root.querySelector('.sat-foot [data-sat-paper-submit]'); if (sb) sb.click(); } } }
      });
    }
    root.querySelectorAll('[data-sat-mark]').forEach((b) => b.addEventListener('click', toggleMark));
    root.querySelectorAll('[data-sat-prev]').forEach((b) => b.addEventListener('click', () => goIdx(session.idx - 1)));
    root.querySelectorAll('[data-sat-next]').forEach((b) => b.addEventListener('click', () => goIdx(session.idx + 1)));
    root.querySelectorAll('[data-sat-topic-submit]').forEach((b) => b.addEventListener('click', submitTopicCurrent));
    root.querySelectorAll('[data-sat-topic-finish]').forEach((b) => b.addEventListener('click', finishTopic));
    root.querySelectorAll('[data-sat-paper-submit]').forEach((b) => b.addEventListener('click', requestSubmitPaper));
    root.querySelectorAll('[data-sat-sheet-btn]').forEach((b) => b.addEventListener('click', () => setSheetOpen(true)));
    root.querySelectorAll('[data-sat-sheet-close]').forEach((b) => b.addEventListener('click', () => setSheetOpen(false)));
    root.querySelectorAll('[data-sat-jump]').forEach((b) => b.addEventListener('click', () => goIdx(Number(b.getAttribute('data-sat-jump')))));
    root.querySelectorAll('[data-sat-tool]').forEach((b) => b.addEventListener('click', () => toggleTool(b.getAttribute('data-sat-tool'))));
    const drawerEl = root.querySelector('[data-sat-drawer]');
    if (drawerEl) drawerEl.addEventListener('click', (ev) => {
      const target = ev.target;
      if (!target || !target.closest) return;
      if (target.closest('[data-sat-tool-close]')) { activeTool = ''; renderToolDrawer(); return; }
      const keyBtn = target.closest('[data-sat-calc-key]');
      if (keyBtn) { pressCalc(keyBtn.getAttribute('data-sat-calc-key')); return; }
      if (target.closest('[data-sat-scratch-clear]')) { clearScratch(); }
    });
    renderToolDrawer(true);
    wrapWideTables(root);
    applyAnnHighlights(qid);
    if (oldScroll) {
      const newMain = root.querySelector('.sat-bmain');
      if (newMain) newMain.scrollTop = oldScroll;
    }
    startTimer();
  }

  function sheetHtml(isTopic) {
    const total = session.qids.length;
    let start = 0, end = total, label = '', isPaper = false;
    if (session.kind === 'paper') {
      const mod = currentModule(session);
      start = mod.start; end = mod.end; label = mod.label; isPaper = true;
    }
    let cells = '';
    for (let i = start; i < end; i++) {
      const qid = session.qids[i];
      const ans = String((session.answers || {})[qid] || '').trim();
      let cls = 'sat-sheet-cell';
      if (ans) cls += ' answered';
      if (i === session.idx) cls += ' current';
      if (isMarked(qid)) cls += ' marked';
      if (isTopic && session.graded && session.graded[qid] != null && session.graded[qid] === false) cls += ' wrong';
      cells += '<button class="' + cls + '" type="button" data-sat-jump="' + i + '">' + (isPaper ? (i - start + 1) : (i + 1)) + '</button>';
    }
    return (label ? '<div class="sat-sheet-label">' + escapeHtml(label) + ' · 共 ' + (end - start) + ' 题</div>' : '') + '<div class="sat-sheet-grid">' + cells + '</div>' +
      (isPaper ? '<p class="sat-sheet-note">当前仅显示本模块题目；进入下一模块后上一模块锁定。</p>' : '');
  }

  // 宽表格在手机上改为横向滚动，避免列被挤到逐字断行
  function wrapWideTables(scope) {
    if (!scope) return;
    scope.querySelectorAll('.sat-stem table, .sat-fig table, .sat-choice-body table, .sat-review-body table').forEach((tb) => {
      if (tb.parentNode && tb.parentNode.classList && tb.parentNode.classList.contains('td-table-scroll')) return;
      const wrap = document.createElement('div');
      wrap.className = 'td-table-scroll';
      tb.parentNode.insertBefore(wrap, tb);
      wrap.appendChild(tb);
    });
  }

  // ---------- 结果页 ----------
  function paintResult() {
    tm.clearTimer();
    setExamMode(false);
    const r = session.results;
    const acc = r.total ? Math.round(r.correct / r.total * 100) : 0;
    const dur = Math.max(0, (session.finishedAt || Date.now()) - (session.startedAt || Date.now()));
    const wrongItems = r.items.filter((it) => !it.ok);
    const kindLabel = sessionKindLabel(session.kind, session.id);
    let heroExtra = '';
    if (session.kind === 'paper' && session.id === 'mock' && r.scaled != null) {
      heroExtra = '<div class="sat-score-box"><span>参考估分</span><b>' + r.scaled + '</b><small>/ 800</small></div>';
    }
    const reviewHtml = wrongItems.length ? wrongItems.map((it) => {
      const q = bankCache.map.get(it.qid);
      if (!q) return '';
      const rTopic = questionTopicLabel(q);
      const rSource = metaText(q.source);
      const rPaper = metaText(q.paper);
      const rHint = metaText(q.hint);
      return '<details class="sat-review-item">' +
        '<summary><span class="chip red">第 ' + it.no + ' 题</span>' + (rTopic ? '<span class="sat-review-title">' + escapeHtml(rTopic) + '</span>' : '') +
        '<span class="sat-review-score">你的答案：' + escapeHtml(yourLabel(q, it.ans)) + '　正确答案：' + escapeHtml(answerLabel(q)) + '</span></summary>' +
        '<div class="sat-review-body">' +
          '<div class="sat-qmeta"><span class="chip gray">' + (q.type === 'mcq' ? '选择题' : '填空题') + '</span>' + (rSource ? '<span class="chip gray">' + escapeHtml(rSource) + '</span>' : '') + (rPaper ? '<span class="chip gray">' + escapeHtml(rPaper) + '</span>' : '') + '</div>' +
          '<div class="sat-stem">' + q.stem + (q.fig ? '<div class="sat-fig">' + q.fig + '</div>' : '') + '</div>' +
          (q.choices ? '<div class="sat-review-choices">' + q.choices.map((c) => '<div class="sat-review-choice' + (c.l === String(q.answer).toUpperCase() ? ' is-correct' : (c.l === String(it.ans).toUpperCase() ? ' is-wrong' : '')) + '"><span class="sat-choice-l">' + c.l + '</span><span class="sat-choice-body">' + (c.html || escapeHtml(c.txt || '')) + '</span></div>').join('') + '</div>' : '') +
          '<div class="sat-feedback bad" style="margin-top:12px"><div class="sat-feedback-head">' + icon('info') + '<b>正确答案：' + escapeHtml(answerLabel(q)) + '</b></div>' +
          (rHint ? '<div class="sat-feedback-body"><p><b>解析提示：</b>' + escapeHtml(rHint) + '</p></div>' : '') + '</div>' +
        '</div>' +
      '</details>';
    }).join('') : '<p class="sat-empty-line">这套题全部答对了，没有需要回顾的错题。</p>';

    root.innerHTML =
      '<section class="page sat-result" style="--sat-scale:' + satScaleOf(ctx) + ';">' +
        '<div class="panel sat-result-hero">' +
          '<div class="sat-result-main">' +
            '<span class="eyebrow">数学训练 · ' + escapeHtml(kindLabel) + '</span>' +
            '<h1>' + escapeHtml(sessionTitleOf(session.title, session.kind, session.id)) + ' · 已完成</h1>' +
            '<div class="sat-result-stats">' +
              '<div class="sat-stat"><b>' + r.correct + ' / ' + r.total + '</b><span>答对题数</span></div>' +
              '<div class="sat-stat"><b>' + acc + '%</b><span>正确率</span></div>' +
              '<div class="sat-stat"><b>' + r.wrong + '</b><span>答错</span></div>' +
              '<div class="sat-stat"><b>' + r.blank + '</b><span>未作答</span></div>' +
              '<div class="sat-stat"><b>' + fmtDuration(dur) + '</b><span>用时</span></div>' +
            '</div>' +
            '<div class="row sat-result-actions">' +
              '<button class="btn primary" type="button" data-sat-again>' + icon('refresh') + (session.kind === 'paper' && session.id === 'mock' ? '再开一套模考' : '再练一次') + '</button>' +
              (wrongItems.length ? '<button class="btn accent" type="button" data-sat-retrywrong>' + icon('target') + '只重练错题（' + wrongItems.length + '）</button>' : '') +
              '<a class="btn" href="#/sat">返回数学训练</a>' +
            '</div>' +
          '</div>' +
          heroExtra +
        '</div>' +
        '<section class="panel sat-section">' +
          '<div class="panel-head"><h2>' + icon('book') + '错题核对</h2><span class="hint">' + (wrongItems.length ? '点击题目展开题干、选项与解析提示' : '本套全对') + '</span></div>' +
          '<div class="panel-body sat-review-list">' + reviewHtml + '</div>' +
        '</section>' +
      '</section>';
    wrapWideTables(root);

    const again = root.querySelector('[data-sat-again]');
    if (again) again.addEventListener('click', () => {
      const ns = session.kind === 'paper' ? createPaperSession(bank, session.id) : session.kind === 'topic' ? createTopicSession(bank, session.id, ctx.settings) : session.kind === 'question' ? createQuestionSession(bank, session.qids[0]) : createWrongSession(bank, loadWrong(), null, ctx.settings);
      if (!ns) { toast('暂时没有可重练的题目'); window.location.hash = '#/sat'; return; }
      relaunch(ns);
    });
    const retry = root.querySelector('[data-sat-retrywrong]');
    if (retry) retry.addEventListener('click', () => {
      const ids = wrongItems.map((it) => it.qid);
      const ns = createWrongSession(bank, loadWrong(), ids, ctx.settings) || {
        v: 1, kind: 'wrong', id: 'wrong-result', title: '错题重练', sub: ids.length + ' 题', qids: ids, answers: {}, graded: {}, marked: {}, idx: 0, startedAt: Date.now(), finished: false, results: null
      };
      ns.title = getLang() === 'en'
        ? ('Mistake drill · ' + sessionTitleOf(session.title, session.kind, session.id))
        : ('错题重练 · ' + session.title);
      ns.id = 'wrong-result';
      relaunch(ns);
    });
  }

  ctx.setLiveApply(function () {
    if (token.dead) return;
    const page = root.querySelector('.sat-run, .sat-result');
    if (!page) return;
    page.style.setProperty('--sat-scale', String(satScaleOf(ctx)));
    if (!session.finished) {
      const want = ctx.settings ? ctx.settings.showTimer !== false : true;
      const has = !!page.querySelector('.sat-timer');
      if (want !== has) paint();
    }
  });

  paint();
  startTimer();
}