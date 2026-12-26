// 三把刷 · 阅读：题库首页 / 阅读训练 / 答题结果
// 题库正文来自 assets/reading/bank.json；未录入题目时页面保留完整结构并展示清晰空态。
import { icon } from '../icons.js';
import {
  escapeHtml, fmtClock, fmtDuration, uid, getCardProgress, cardStatus, statusLabel, fmtRelative,
  sanitizeShortcuts, normalizeShortcutKey, markLocalDirty
} from '../store.js';
import { toast, confirmDialog, openModal, closeModal, enterExamFullscreen, exitExamFullscreen } from '../ui.js';
import { readingTypeLabel } from '../insights.js';
import { REFERENCE_SECTIONS, refCardHtml, calcTransform, fmtCalc, CALC_KEYS, CALC_ARIA } from './question.js';
import {
  READING_SPECIAL_IDS, READING_CATEGORY_MAP,
  categoryInfo, categoryCounts, loadReadingBank, resetReadingBankCache,
  questionsForFilter, setsForTab, readingStats, wrongReadingQuestions
} from '../readingBank.js';

const HISTORY_KEY = 'cuoti:reading:history:v1';
const DRAFT_KEY = 'cuoti:reading:draft:v1';
const WRONG_KEY = 'cuoti:reading:wrong:v1';
const LAST_KEY = 'cuoti:reading:last:v1';
const TABS = ['all', 'skim', 'grammar', 'special', 'paper'];
const TAB_LABEL = { all: '全部', skim: '略读', grammar: '语法', special: '专项', paper: '套卷' };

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
function loadHistory() {
  const h = readLocal(HISTORY_KEY, []);
  return Array.isArray(h) ? h : [];
}
function loadWrong() {
  const w = readLocal(WRONG_KEY, {});
  return w && typeof w === 'object' && !Array.isArray(w) ? w : {};
}
function loadDraft() {
  const d = readLocal(DRAFT_KEY, null);
  return d && typeof d === 'object' && d.v === 1 && Array.isArray(d.qids) && d.qids.length && !d.finished ? d : null;
}
function loadLast() {
  const d = readLocal(LAST_KEY, null);
  return d && typeof d === 'object' && d.v === 1 && Array.isArray(d.items) ? d : null;
}

// ---------- 计时与草稿 ----------
function elapsedOf(sess) {
  return Math.max(0, Number(sess && sess.elapsedMs) || 0) + (sess && sess.runningSince ? Math.max(0, Date.now() - sess.runningSince) : 0);
}
function pauseClock(sess) {
  if (!sess) return;
  sess.elapsedMs = elapsedOf(sess);
  sess.runningSince = null;
}
function resumeClock(sess) {
  if (!sess || sess.finished) return;
  if (!sess.runningSince) sess.runningSince = Date.now();
}
function snapshotDraft(sess) {
  if (!sess) return null;
  return Object.assign({}, sess, { elapsedMs: elapsedOf(sess), runningSince: null });
}
function saveDraftSnapshot(sess) {
  writeLocal(DRAFT_KEY, snapshotDraft(sess));
}
function persistDraft(sess) {
  saveDraftSnapshot(sess);
}

// ---------- 组卷 ----------
function filterMeta(filter) {
  if (filter === 'wrong') return { title: '阅读错题回顾', sub: '只练做错过的题' };
  if (filter === 'all') return { title: '阅读训练', sub: '全题型混合训练' };
  if (filter === 'special') return { title: '阅读专项训练', sub: '词汇 · 细节 · 综合' };
  const c = READING_CATEGORY_MAP.get(filter);
  return c ? { title: c.label + '训练', sub: c.desc } : { title: '阅读训练', sub: '' };
}
function shuffled(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}
function buildFilterSession(bank, filter, settings) {
  const meta = filterMeta(filter);
  let qs;
  if (filter === 'wrong') qs = wrongReadingQuestions(bank, loadWrong()).map((x) => x.q);
  else qs = questionsForFilter(bank, filter);
  if (!qs.length) return null;
  let qids = qs.map((q) => q.id);
  if (settings && settings.shuffle === true && qids.length > 1) qids = shuffled(qids);
  return {
    v: 1, id: uid('rd'), kind: 'filter', filter, setId: '', mode: 'drill',
    title: meta.title, sub: meta.sub, source: '',
    qids, answers: {}, graded: {}, marked: {}, idx: 0,
    passageHtml: {}, notes: {}, elim: {},
    limitMs: 0, startedAt: Date.now(), elapsedMs: 0, runningSince: null, finished: false
  };
}
function buildSetSession(bank, set, settings) {
  if (!set || !set.questions.length) return null;
  const paper = set.kind === 'paper';
  let qids = set.questions.map((q) => q.id);
  if (!paper && settings && settings.shuffle === true && qids.length > 1) qids = shuffled(qids);
  return {
    v: 1, id: uid('rd'), kind: 'set', filter: '', setId: set.id, mode: paper ? 'paper' : 'drill',
    title: set.title, sub: set.subtitle || (set.questions.length + ' 题'), source: set.source,
    qids, answers: {}, graded: {}, marked: {}, idx: 0,
    passageHtml: {}, notes: {}, elim: {},
    limitMs: paper && set.minutes ? set.minutes * 60000 : 0,
    startedAt: Date.now(), elapsedMs: 0, runningSince: null, finished: false
  };
}
function askOverwriteDraft(oldDraft) {
  const title = oldDraft && oldDraft.title ? oldDraft.title : '阅读训练';
  return confirmDialog({
    title: '覆盖上次阅读训练？',
    message: '还有一场没做完的「' + title + '」。开始新的训练会覆盖上次断点，已完成的记录不受影响。',
    confirmText: '重新开始', cancelText: '再想想'
  });
}
async function launchSessionWithConfirm(ctx, sess) {
  const old = loadDraft();
  if (old) {
    const ok = await askOverwriteDraft(old);
    if (!ok) return;
  }
  saveDraftSnapshot(sess);
  window.location.hash = '#/reading/practice';
}
async function beginFilter(ctx, bank, filter) {
  const sess = buildFilterSession(bank, filter, ctx.settings);
  if (!sess) {
    if (filter === 'wrong') toast('还没有做错的阅读题');
    else toast('这个分类还没有题目');
    return;
  }
  await launchSessionWithConfirm(ctx, sess);
}
async function beginSet(ctx, bank, setId, opts) {
  const o = opts || {};
  const set = bank.setsById.get(setId);
  if (!set) { toast('找不到这套阅读题'); return; }
  const old = loadDraft();
  if (old && old.kind === 'set' && old.setId === setId && !o.forceNew) {
    if (o.qid) {
      const i = old.qids.indexOf(o.qid);
      if (i >= 0) { old.idx = i; saveDraftSnapshot(old); }
    }
    if (window.location.hash === '#/reading/practice') ctx.rerender();
    else window.location.hash = '#/reading/practice';
    return;
  }
  if (old && !o.forceNew) {
    const ok = await askOverwriteDraft(old);
    if (!ok) return;
  }
  const sess = buildSetSession(bank, set, ctx.settings);
  if (!sess) { toast('这套题还没有有效题目'); return; }
  if (o.qid) {
    const i = sess.qids.indexOf(o.qid);
    if (i >= 0) sess.idx = i;
  }
  saveDraftSnapshot(sess);
  if (window.location.hash === '#/reading/practice') ctx.rerender();
  else window.location.hash = '#/reading/practice';
}

// ---------- 首页（阅读页） ----------
function hubHeadHtml(stats, bank, loading) {
  return '<div class="page-head rd-head">' +
    '<div><div class="eyebrow">READING</div><h1>阅读</h1>' +
      '<p class="lede">略读 · 语法 · 专项 · 阅读训练</p></div>' +
    '<div class="page-actions">' +
      (bank && bank.total
        ? '<button class="btn primary" type="button" data-rd-start-all>' + icon('play', 'sm') + '<span>开始阅读训练</span></button>'
        : '') +
      '<a class="btn" href="#/notebook?mode=read">' + icon('read', 'sm') + '<span>阅读错题本</span></a>' +
      '<a class="btn" href="#/notebook?mode=read&amp;new=1">' + icon('edit', 'sm') + '<span>新增阅读错题</span></a>' +
    '</div>' +
  '</div>' +
  (loading ? '' : '<div class="rd-stats panel">' +
    '<div><span>题库题目</span><b>' + (stats ? stats.total : 0) + '<small>题</small></b></div>' +
    '<div><span>已练</span><b>' + (stats ? stats.done : 0) + '<small>题</small></b></div>' +
    '<div><span>正确率</span><b>' + (stats && stats.accuracy != null ? stats.accuracy + '%' : '—') + '</b></div>' +
    '<div><span>题库错题</span><b>' + (stats ? stats.wrong : 0) + '<small>题</small></b></div>' +
  '</div>');
}
function doneIdsFromHistory(bank, history) {
  const set = new Set();
  (Array.isArray(history) ? history : []).forEach((rec) => {
    ((rec && rec.items) || []).forEach((it) => {
      if (it && it.qid && !it.blank && bank.questionsById.has(it.qid)) set.add(it.qid);
    });
  });
  return set;
}
function moduleCardHtml(id, count, done, title, sub, iconName, tone) {
  const pct = count ? Math.round(done / count * 100) : 0;
  return '<button class="board-card rd-mod tone-' + tone + (count ? '' : ' is-empty') + '" type="button" data-rd-mod="' + id + '" title="' + escapeHtml(sub) + '">' +
    '<span class="bc-top"><span class="bc-ic">' + icon(iconName) + '</span><span class="bc-count">' + count + ' 题</span></span>' +
    '<span class="bc-title">' + escapeHtml(title) + '</span>' +
    '<span class="bc-sub">' + escapeHtml(sub) + '</span>' +
    '<span class="bc-foot"><span class="bc-progress"><span class="bar"><i style="width:' + pct + '%"></i></span>' +
      '<span class="bc-progress-label">' + (count ? '已练 ' + done + ' / ' + count : '待录入题目') + '</span></span>' +
      '<span class="bc-go">' + icon('arrowRight', 'sm') + '</span></span>' +
  '</button>';
}
function setListHtml(bank, tab, doneSet) {
  if (!bank || !bank.total) {
    return '<div class="rd-empty">' +
      '<span class="rd-empty-ic">' + icon('read') + '</span>' +
      '<b>题库待录入</b><span>PDF 题目整理后会出现在这里</span>' +
    '</div>';
  }
  const rows = setsForTab(bank, tab);
  if (!rows.length) {
    return '<div class="rd-empty small">' +
      '<span class="rd-empty-ic">' + icon('folder') + '</span>' +
      '<b>这个分类暂无题目</b>' +
      '<button class="btn sm" type="button" data-rd-tab="all">看全部题目</button>' +
    '</div>';
  }
  return '<div class="rd-set-list">' + rows.map(({ set }) => {
    const total = set.questions.length;
    const done = set.questions.filter((q) => doneSet.has(q.id)).length;
    const pct = total ? Math.round(done / total * 100) : 0;
    const catLabel = set.category === 'mixed' ? '混合' : categoryInfo(set.category).label;
    const meta = [];
    meta.push('<span>' + total + ' 题</span>');
    if (set.passages.length) meta.push('<span>' + set.passages.length + ' 篇</span>');
    if (set.minutes) meta.push('<span>' + set.minutes + ' 分钟</span>');
    meta.push('<span>已练 ' + done + ' / ' + total + '</span>');
    return '<div class="rd-set" data-rd-set="' + escapeHtml(set.id) + '">' +
      '<div class="rd-set-main">' +
        '<div class="rd-set-top"><b>' + escapeHtml(set.title) + '</b>' +
          '<span class="chip ' + (set.kind === 'paper' ? 'amber' : 'blue') + '">' + (set.kind === 'paper' ? '套卷' : '练习') + '</span>' +
          '<span class="chip gray">' + escapeHtml(catLabel) + '</span>' +
          (set.tags || []).slice(0, 2).map((t) => '<span class="chip">' + escapeHtml(t) + '</span>').join('') +
        '</div>' +
        (set.subtitle || set.source
          ? '<div class="rd-set-sub">' + escapeHtml([set.subtitle, set.source].filter(Boolean).join(' · ')) + '</div>'
          : '') +
        '<div class="rd-set-meta">' + meta.join('<span class="dot">·</span>') + '</div>' +
      '</div>' +
      '<div class="rd-set-side">' +
        '<div class="rd-set-progress"><span class="bar"><i style="width:' + pct + '%"></i></span><small>' + pct + '%</small></div>' +
        '<button class="btn primary sm" type="button" data-rd-set-start="' + escapeHtml(set.id) + '">' + icon('play', 'sm') + '<span>开始</span></button>' +
      '</div>' +
    '</div>';
  }).join('') + '</div>';
}
function readingWrongRow(card, ctx, now) {
  const st = cardStatus(getCardProgress(ctx.progress, card.id), now);
  const qImgs = card.questionImages || [];
  const thumb = qImgs[0];
  const tone = st === 'mastered' ? 'green' : st === 'wrong' ? 'red' : st === 'new' ? 'gray' : 'amber';
  return '<div class="hub-wrow">' +
    '<div class="hub-wthumb' + (thumb ? '' : ' no-img') + '">' + (thumb
      ? '<img src="' + escapeHtml(thumb) + '" alt="题目缩略图" loading="lazy">'
      : icon('read', 'sm')) + '</div>' +
    '<div class="hub-wmain">' +
      '<div class="hub-wtitle"><b>' + escapeHtml(card.title) + '</b>' +
        '<span class="chip blue">' + escapeHtml(readingTypeLabel(card)) + '</span>' +
        '<span class="chip ' + tone + '">' + statusLabel(st) + '</span></div>' +
      '<div class="hub-wmeta">' + icon('folder', 'sm') + '<span>' + escapeHtml(card.docTitle) + '</span>' +
        (card.updatedAt ? '<span>· ' + fmtRelative(card.updatedAt) + '更新</span>' : '') + '</div>' +
    '</div>' +
    '<div class="hub-wactions">' +
      '<button class="btn sm primary" type="button" data-start-card="' + escapeHtml(card.id) + '">' + icon('play', 'sm') + '<span>练这题</span></button>' +
      '<button class="btn sm" type="button" data-open-card="' + escapeHtml(card.id) + '">' + icon('eye', 'sm') + '<span>详情</span></button>' +
    '</div>' +
  '</div>';
}

export function renderReading(root, ctx) {
  let alive = true;
  let bank = null;
  let tab = TABS.indexOf(ctx.params && ctx.params.tab) >= 0 ? ctx.params.tab : 'all';
  if (ctx.params && ctx.params.tab === 'vocab') tab = 'special';
  ctx.setCleanup(() => { alive = false; root.removeEventListener('click', onClick); });

  root.innerHTML = '<section class="page rd-view">' + hubHeadHtml(null, null, true) +
    '<div class="panel rd-loading"><span class="rd-spinner" aria-hidden="true"></span><span>正在加载阅读题库…</span></div>' +
  '</section>';

  function hubHtml() {
    const history = loadHistory();
    const wrongMap = loadWrong();
    const draft = loadDraft();
    const stats = readingStats(bank, history, wrongMap);
    const counts = categoryCounts(bank);
    const doneSet = doneIdsFromHistory(bank, history);
    const doneOf = (ids) => bank.questions.filter((q) => ids.indexOf(q.category) >= 0 && doneSet.has(q.id)).length;
    const specialDone = doneOf(READING_SPECIAL_IDS);
    const doneAll = bank.questions.filter((q) => doneSet.has(q.id)).length;
    const answered = draft ? draft.qids.filter((id) => draft.answers && draft.answers[id]).length : 0;
    const readCards = ((ctx.data && ctx.data.cards) || []).filter((c) => c.mode === 'read')
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    const now = Date.now();
    const resume = draft
      ? '<div class="resume-banner rd-resume" data-rd-resume-banner>' +
          '<div class="rb-main"><span class="rb-ic">' + icon('play') + '</span>' +
            '<div><b>上次阅读训练还没做完：' + escapeHtml(draft.title || '阅读训练') + '</b>' +
              '<span class="small muted">已作答 ' + answered + ' / ' + draft.qids.length + ' 题</span></div></div>' +
          '<div class="row"><button class="btn primary" type="button" data-rd-resume>' + icon('play', 'sm') + '<span>继续训练</span></button>' +
            '<button class="btn ghost" type="button" data-rd-drop>放弃</button></div>' +
        '</div>'
      : '';
    const tabs = TABS.map((t) => '<button class="rd-tab' + (t === tab ? ' active' : '') + '" type="button" role="tab" aria-selected="' + (t === tab ? 'true' : 'false') + '" data-rd-tab="' + t + '">' + TAB_LABEL[t] + '</button>').join('');
    return hubHeadHtml(stats, bank) +
      resume +
      '<section class="rd-section">' +
        '<div class="rd-modules">' +
          moduleCardHtml('skim', counts.skim, doneOf(['skim']), '略读训练', '结构与主旨', 'read', 'blue') +
          moduleCardHtml('grammar', counts.grammar, doneOf(['grammar']), '语法训练', '句子结构', 'function', 'violet') +
          moduleCardHtml('special', counts.special, specialDone, '专项训练', '词汇 · 细节 · 综合', 'focus', 'amber') +
          moduleCardHtml('all', counts.all, doneAll, '阅读训练', '全题型混合训练', 'layers', 'green') +
        '</div>' +
      '</section>' +
      '<section class="panel rd-bank" id="rd-bank">' +
        '<div class="rd-bank-head">' +
          '<div><h2>阅读题库</h2><span class="hint">' +
            (bank.total ? '共 ' + bank.total + ' 题 · ' + bank.sets.length + ' 套' : '暂无题目') + '</span></div>' +
          '<div class="rd-tabs" role="tablist" aria-label="阅读题库分类">' + tabs + '</div>' +
        '</div>' +
        (bank.issues && bank.issues.length
          ? '<div class="banner warn rd-issues">' + icon('alert', 'sm') + '<span>题库有 ' + bank.issues.length + ' 处数据问题：' + escapeHtml(bank.issues[0]) + '</span></div>'
          : '') +
        '<div class="rd-bank-main" data-rd-bank-main>' + setListHtml(bank, tab, doneSet) + '</div>' +
      '</section>' +
      '<section class="panel rd-wrong-panel">' +
        '<div class="panel-head">' +
          '<div><h2>阅读错题</h2><span class="hint">' + readCards.length + ' 道 · 按照错题本原模板</span></div>' +
          '<div class="rd-panel-actions">' +
            '<a class="btn ghost sm" href="#/library?mode=read">全部阅读错题 ' + icon('arrowRight', 'sm') + '</a>' +
            '<a class="btn sm" href="#/notebook?mode=read">' + icon('read', 'sm') + '<span>打开阅读错题本</span></a>' +
          '</div>' +
        '</div>' +
        '<div class="rd-wrong-body">' +
          (readCards.length
            ? '<div class="hub-wlist">' + readCards.slice(0, 3).map((c) => readingWrongRow(c, ctx, now)).join('') + '</div>'
            : '<div class="mini-empty">还没有阅读错题</div>') +
        '</div>' +
      '</section>';
  }

  function paintHub() {
    if (!alive) return;
    const v = root.querySelector('.rd-view');
    if (!v) return;
    v.innerHTML = hubHtml();
  }
  function updateBankList() {
    if (!alive || !bank) return;
    root.querySelectorAll('.rd-tab').forEach((b) => {
      const on = b.getAttribute('data-rd-tab') === tab;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    const main = root.querySelector('[data-rd-bank-main]');
    if (main) main.innerHTML = setListHtml(bank, tab, doneIdsFromHistory(bank, loadHistory()));
  }
  function setTab(next, scroll) {
    if (TABS.indexOf(next) < 0) return;
    tab = next;
    updateBankList();
    if (scroll) {
      const el = root.querySelector('#rd-bank');
      if (el) {
        const reduce = ctx.settings && ctx.settings.reduceMotion;
        try { el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' }); } catch (e) { el.scrollIntoView(); }
      }
    }
  }
  async function onClick(ev) {
    const t = ev.target;
    if (!t || !t.closest) return;
    const tabBtn = t.closest('[data-rd-tab]');
    if (tabBtn) { setTab(tabBtn.getAttribute('data-rd-tab'), false); return; }
    const mod = t.closest('[data-rd-mod]');
    if (mod) {
      const id = mod.getAttribute('data-rd-mod');
      const counts = categoryCounts(bank);
      const count = id === 'all' ? counts.all : id === 'special' ? counts.special : (counts[id] || 0);
      if (!count) { setTab(id === 'special' ? 'special' : id, true); return; }
      if (id === 'special') { openBankSpecialModal(ctx, bank); return; }
      await beginFilter(ctx, bank, id);
      return;
    }
    if (t.closest('[data-rd-start-all]')) { await beginFilter(ctx, bank, 'all'); return; }
    const startSet = t.closest('[data-rd-set-start]');
    if (startSet) { await beginSet(ctx, bank, startSet.getAttribute('data-rd-set-start')); return; }
    if (t.closest('[data-rd-resume]')) { window.location.hash = '#/reading/practice'; return; }
    if (t.closest('[data-rd-drop]')) {
      const ok = await confirmDialog({
        title: '放弃上次阅读训练？',
        message: '当前未交卷的作答记录会被丢弃，已经完成的练习记录不受影响。',
        confirmText: '放弃训练', cancelText: '再想想', danger: true
      });
      if (!ok) return;
      writeLocal(DRAFT_KEY, null);
      toast('已放弃上次阅读训练');
      paintHub();
      return;
    }
    if (t.closest('[data-rd-retry]')) {
      root.removeEventListener('click', onClick);
      alive = false;
      resetReadingBankCache();
      renderReading(root, ctx);
      return;
    }
    const startCard = t.closest('[data-start-card]');
    if (startCard) { ctx.startCard(startCard.getAttribute('data-start-card')); return; }
    const openCard = t.closest('[data-open-card]');
    if (openCard) { ctx.openCardModal(openCard.getAttribute('data-open-card')); }
  }
  root.addEventListener('click', onClick);

  loadReadingBank().then((b) => {
    if (!alive) return;
    bank = b;
    paintHub();
  }).catch((err) => {
    if (!alive) return;
    root.innerHTML = '<section class="page rd-view">' + hubHeadHtml(null, null, true) +
      '<div class="panel rd-error">' +
        '<span class="rd-empty-ic">' + icon('alert') + '</span>' +
        '<b>阅读题库加载失败</b>' +
        '<span>' + escapeHtml(err && err.message ? err.message : '请检查网络后重试') + '</span>' +
        '<button class="btn primary" type="button" data-rd-retry>' + icon('refresh', 'sm') + '<span>重新加载</span></button>' +
      '</div></section>';
  });
}

function openBankSpecialModal(ctx, bank) {
  const counts = categoryCounts(bank);
  const rows = READING_SPECIAL_IDS.map((id) => {
    const c = READING_CATEGORY_MAP.get(id);
    const n = counts[id] || 0;
    return '<div class="preview-row rs-row">' +
      '<span class="pr-ic">' + icon(c.icon, 'sm') + '</span>' +
      '<span class="pr-main"><b>' + escapeHtml(c.full) + ' <span class="chip ' + (n ? 'gray' : 'red') + '">' + n + ' 题</span></b>' +
        '<small>' + escapeHtml(c.desc) + '</small></span>' +
      '<button class="btn sm ' + (n ? 'primary' : '') + '" type="button" data-rs-bank-start="' + id + '"' + (n ? '' : ' disabled') + '>' +
        icon(n ? 'play' : 'note', 'sm') + '<span>' + (n ? '开始' : '暂无') + '</span></button>' +
    '</div>';
  }).join('');
  openModal({
    title: '阅读 · 专项训练',
    wide: true,
    body: '<div class="rs-modal"><div class="preview-list">' + rows + '</div></div>',
    foot: '<button class="btn primary" type="button" data-modal-close>关闭</button>',
    onMount(modal) {
      modal.querySelectorAll('[data-rs-bank-start]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-rs-bank-start');
          closeModal();
          beginFilter(ctx, bank, id);
        });
      });
    }
  });
}

// ---------- 练习页 ----------
function targetFromParams(params) {
  const p = params || {};
  if (p.set) return { kind: 'set', setId: String(p.set), qid: p.q ? String(p.q) : '' };
  if (p.cat) {
    const cat = String(p.cat);
    const ok = cat === 'all' || cat === 'special' || cat === 'wrong' || READING_CATEGORY_MAP.has(cat);
    return { kind: 'filter', filter: ok ? cat : 'all' };
  }
  if (p.wrong === '1') return { kind: 'filter', filter: 'wrong' };
  return null;
}
function targetMatchesDraft(target, draft) {
  if (!target || !draft) return false;
  if (target.kind === 'set') return draft.kind === 'set' && draft.setId === target.setId;
  return draft.kind === 'filter' && draft.filter === target.filter;
}
function createSessionForTarget(bank, target, settings) {
  if (!target) return null;
  if (target.kind === 'set') {
    const set = bank.setsById.get(target.setId);
    const sess = buildSetSession(bank, set, settings);
    if (sess && target.qid) {
      const i = sess.qids.indexOf(target.qid);
      if (i >= 0) sess.idx = i;
    }
    return sess;
  }
  return buildFilterSession(bank, target.filter, settings);
}

function optionClass(q, opt, sess) {
  const ans = sess.answers[q.id] || '';
  const graded = sess.mode === 'drill' && Object.prototype.hasOwnProperty.call(sess.graded, q.id);
  let cls = 'rd-opt';
  if (ans === opt.key) cls += ' is-selected';
  if (sess.elim && sess.elim[q.id] && sess.elim[q.id][opt.key]) cls += ' is-elim';
  if (graded) {
    if (opt.key === q.answer) cls += ' is-correct';
    else if (ans === opt.key) cls += ' is-wrong';
    else cls += ' is-dim';
  }
  return cls;
}
function optsHtml(q, sess) {
  const graded = sess.mode === 'drill' && Object.prototype.hasOwnProperty.call(sess.graded, q.id);
  const elim = (sess.elim && sess.elim[q.id]) || {};
  return q.options.map((o) => {
    const mark = graded && o.key === q.answer ? icon('check', 'sm') : (graded && sess.answers[q.id] === o.key ? icon('close', 'sm') : '');
    const off = !!elim[o.key];
    return '<div class="rd-opt-row' + (off ? ' is-elim' : '') + '">' +
      '<button class="' + optionClass(q, o, sess) + '" type="button" role="radio" aria-checked="' + (sess.answers[q.id] === o.key ? 'true' : 'false') + '" data-rd-opt="' + escapeHtml(o.key) + '"' + (graded ? ' disabled' : '') + '>' +
        '<span class="rd-opt-key">' + escapeHtml(o.key) + '</span>' +
        '<span class="rd-opt-text">' + escapeHtml(o.text).replace(/\n/g, '<br>') + '</span>' +
        (mark ? '<span class="rd-opt-mark">' + mark + '</span>' : '') +
      '</button>' +
      '<button class="rd-opt-x" type="button" data-rd-elim="' + escapeHtml(o.key) + '" aria-pressed="' + (off ? 'true' : 'false') + '" aria-label="划掉选项 ' + escapeHtml(o.key) + '" title="划掉选项">' +
        '<svg class="ic sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="m6.5 17.5 11-11"/></svg>' +
      '</button>' +
    '</div>';
  }).join('');
}
function vocabHtml(vocab) {
  if (!vocab || !vocab.length) return '';
  return '<div class="rd-vocab"><span class="rd-block-label">词汇</span><div class="rd-vocab-list">' +
    vocab.map((v) => '<span class="rd-vocab-item">' +
      (v.w ? '<b>' + escapeHtml(v.w) + '</b>' : '') +
      (v.pos ? '<i>' + escapeHtml(v.pos) + '</i>' : '') +
      (v.zh ? '<span>' + escapeHtml(v.zh) + '</span>' : '') +
    '</span>').join('') + '</div></div>';
}
function explanationHtml(q) {
  let html = '';
  if (q.explanation) {
    html += '<div class="rd-explain"><span class="rd-block-label">解析</span><p>' + escapeHtml(q.explanation).replace(/\n/g, '<br>') + '</p></div>';
  }
  html += vocabHtml(q.vocab);
  return html;
}
function passageHtml(passages, sess) {
  if (!passages.length) return '<div class="mini-empty">这篇阅读没有原文</div>';
  return passages.map((p) => {
    const saved = sess && sess.passageHtml && typeof sess.passageHtml[p.id] === 'string' ? sess.passageHtml[p.id] : p.html;
    const notes = (sess && sess.notes && Array.isArray(sess.notes[p.id])) ? sess.notes[p.id] : [];
    const notesHtml = notes.length
      ? '<div class="rd-notes"><div class="rd-notes-h">' + icon('note', 'sm') + '<span>批注</span><i>' + notes.length + '</i></div>' +
          notes.map((n) =>
            '<div class="rd-note">' +
              '<div class="rd-note-main">' +
                (n.quote ? '<div class="rd-note-q">“' + escapeHtml(n.quote) + '”</div>' : '') +
                (n.text ? '<p>' + escapeHtml(n.text).replace(/\n/g, '<br>') + '</p>' : '') +
              '</div>' +
              '<button class="rd-note-del" type="button" data-rd-note-del="' + escapeHtml(p.id + '|' + n.id) + '" aria-label="删除批注" title="删除批注">' + icon('close', 'sm') + '</button>' +
            '</div>'
          ).join('') + '</div>'
      : '';
    return '<section class="rd-passage">' +
      '<div class="rd-passage-label">' + escapeHtml(p.label || 'Passage') + '</div>' +
      (p.title ? '<h3 class="rd-passage-title">' + escapeHtml(p.title) + '</h3>' : '') +
      (saved ? '<div class="rd-passage-body" data-rd-passage-body="' + escapeHtml(p.id) + '">' + saved + '</div>' : '') +
      (p.image ? '<figure class="rd-fig"><img src="' + escapeHtml(p.image) + '" alt="' + escapeHtml(p.imageAlt || p.label || 'Passage figure') + '" loading="lazy"></figure>' : '') +
      notesHtml +
    '</section>';
  }).join('');
}
function drawerHeadHtml(title) {
  return '<div class="rd-drawer-head"><b>' + escapeHtml(title) + '</b>' +
    '<button class="rd-drawer-close" type="button" data-rd-tool-close aria-label="关闭工具" title="关闭">' + icon('close', 'sm') + '</button></div>';
}
function calcDrawerHtml() {
  return drawerHeadHtml('计算器') +
    '<div class="rd-drawer-body"><div class="calc-box rd-calc-box">' +
      '<div class="calc-display"><div class="calc-expr" data-rd-calc-expr>0</div><div class="calc-preview" data-rd-calc-preview></div></div>' +
      '<div class="calc-grid">' + CALC_KEYS.map(([k, t]) => '<button type="button" class="calc-key ' + t + '" data-rd-calc-key="' + escapeHtml(k) + '"' + (CALC_ARIA[k] ? ' aria-label="' + CALC_ARIA[k] + '"' : '') + '>' + k + '</button>').join('') + '</div>' +
      '<div class="small muted calc-hint">Enter 或 = 结算，C 清空</div>' +
    '</div></div>';
}
function refDrawerHtml() {
  const body = REFERENCE_SECTIONS.map((sec) =>
    '<section' + (sec.id ? ' data-ref-sec="' + sec.id + '"' : '') + '><h4>' + sec.title + '</h4>' +
    sec.cards.map((c) => refCardHtml(c)).join('') +
    '</section>').join('');
  return drawerHeadHtml('Reference') + '<div class="rd-drawer-body"><div class="ref-sheet rd-ref-sheet">' + body + '</div></div>';
}
function annDrawerHtml(sess, passages) {
  const noted = [];
  const notesMap = (sess && sess.notes) || {};
  Object.keys(notesMap).forEach((pid) => {
    (Array.isArray(notesMap[pid]) ? notesMap[pid] : []).forEach((n) => noted.push({ pid, n }));
  });
  const hlCount = Object.keys((sess && sess.passageHtml) || {}).reduce((sum, pid) => {
    const html = sess.passageHtml[pid];
    return sum + (typeof html === 'string' ? (html.match(/class="rd-ann-hl"/g) || []).length : 0);
  }, 0);
  const pids = (passages || []).map((p) => p.id);
  const pageHasMark = pids.some((pid) => {
    const html = sess && sess.passageHtml && sess.passageHtml[pid];
    const ns = sess && sess.notes && sess.notes[pid];
    return (typeof html === 'string' && html.indexOf('rd-ann-hl') >= 0) || (Array.isArray(ns) && ns.length > 0);
  });
  const list = noted.length
    ? '<div class="rd-ann-list">' + noted.map(({ pid, n }) =>
        '<div class="rd-ann-item">' +
          '<div class="rd-ann-item-main">' +
            (n.quote ? '<div class="rd-ann-quote">“' + escapeHtml(n.quote) + '”</div>' : '') +
            (n.text ? '<p>' + escapeHtml(n.text).replace(/\n/g, '<br>') + '</p>' : '') +
          '</div>' +
          '<button class="rd-note-del" type="button" data-rd-note-del="' + escapeHtml(pid + '|' + n.id) + '" aria-label="删除批注" title="删除批注">' + icon('close', 'sm') + '</button>' +
        '</div>').join('') + '</div>'
    : '<div class="rd-ann-empty">' + icon('pen', 'sm') + '<span>在原文中划选文字，即可高亮或添加批注；点击选项右侧的划掉按钮可排除选项。</span></div>';
  return drawerHeadHtml('标注') +
    '<div class="rd-drawer-body rd-ann-drawer">' +
      '<div class="rd-ann-summary"><span>' + icon('pen', 'sm') + '高亮 <b>' + hlCount + '</b></span><span>' + icon('note', 'sm') + '批注 <b>' + noted.length + '</b></span></div>' +
      list +
      (pageHasMark ? '<button class="btn sm ghost rd-ann-clear" type="button" data-rd-ann-clear>' + icon('eraser', 'sm') + '<span>清除本页标注</span></button>' : '') +
    '</div>';
}
function practiceHtml(bank, sess, q, showTimer) {
  const timerVisible = showTimer !== false;
  const set = bank.setsById.get(q.setId);
  const passages = (q.passageIds || []).map((id) => set && set.passageMap.get(id)).filter(Boolean);
  const total = sess.qids.length;
  const idx = sess.idx;
  const cat = categoryInfo(q.category);
  const ans = sess.answers[q.id] || '';
  const marked = !!(sess.marked && sess.marked[q.id]);
  const graded = sess.mode === 'drill' && Object.prototype.hasOwnProperty.call(sess.graded, q.id);
  const ok = graded && ans === q.answer;
  const dur = sess.limitMs || 0;
  const remain = dur ? Math.max(0, dur - elapsedOf(sess)) : elapsedOf(sess);
  const isLast = idx >= total - 1;
  const answeredCount = sess.qids.filter((id) => !!sess.answers[id]).length;
  let primary = '';
  if (sess.mode === 'paper') {
    primary = isLast
      ? '<button class="btn primary rd-main-btn" type="button" data-rd-submit-paper>' + icon('check', 'sm') + '<span>交卷</span></button>'
      : '<button class="btn primary rd-main-btn" type="button" data-rd-next><span>下一题</span>' + icon('arrowRight', 'sm') + '</button>';
  } else if (!graded) {
    primary = '<button class="btn primary rd-main-btn" type="button" data-rd-submit' + (ans ? '' : ' disabled') + '>' + icon('check', 'sm') + '<span>提交本题</span></button>';
  } else if (isLast) {
    primary = '<button class="btn primary rd-main-btn" type="button" data-rd-next>' + icon('award', 'sm') + '<span>查看结果</span></button>';
  } else {
    primary = '<button class="btn primary rd-main-btn" type="button" data-rd-next>' + icon('arrowRight', 'sm') + '<span>下一题</span></button>';
  }
  const feedback = graded
    ? '<div class="rd-feedback ' + (ok ? 'is-ok' : 'is-bad') + '" role="status">' +
        '<div class="rd-fb-head">' + icon(ok ? 'checkCircle' : 'xCircle', 'sm') +
          '<b>' + (ok ? '回答正确' : '回答错误') + '</b>' +
          '<span>' + (ok ? '正确答案：' + escapeHtml(q.answer) : '你的答案：' + escapeHtml(ans) + ' · 正确答案：' + escapeHtml(q.answer)) + '</span>' +
        '</div>' + explanationHtml(q) +
      '</div>'
    : '';
  const sheetBtn = '<button class="btn sm rd-sheet-btn" type="button" data-rd-sheet>' + icon('grid', 'sm') + '<span class="rd-btn-label">答题卡</span></button>';
  const toolBtn = (tool, iconName, label) =>
    '<button class="btn ghost sm rd-tool-btn" type="button" data-rd-tool="' + tool + '" aria-expanded="false" aria-controls="rdToolDrawer" title="' + escapeHtml(label) + '" aria-label="' + escapeHtml(label) + '">' +
      icon(iconName, 'sm') + '<span class="rd-btn-label">' + escapeHtml(label) + '</span></button>';
  return '<div class="rd-practice-page" data-rd-practice>' +
    '<div class="rd-pbar">' +
      '<button class="btn ghost sm rd-exit" type="button" data-rd-exit aria-label="退出" title="退出">' + icon('arrowLeft', 'sm') + '<span class="rd-btn-label">退出</span></button>' +
      '<div class="rd-pbar-title"><b>' + escapeHtml(sess.title || '阅读训练') + '</b><span>' + (idx + 1) + ' / ' + total + '</span></div>' +
      '<div class="rd-pbar-tools">' +
        toolBtn('calc', 'calculator', '计算器') +
        toolBtn('ref', 'sigma', 'Reference') +
        toolBtn('ann', 'pen', '标注') +
        (timerVisible ? '<span class="rd-timer' + (dur && remain <= 60000 ? ' is-low' : '') + '" title="' + (dur ? '剩余时间' : '用时') + '">' + icon('clock', 'sm') + '<span data-rd-timer>' + fmtClock(remain) + '</span></span>' : '') +
        sheetBtn +
        (sess.mode === 'paper' ? '<button class="btn primary sm rd-submit-top" type="button" data-rd-submit-paper>' + icon('check', 'sm') + '<span>交卷</span></button>' : '') +
      '</div>' +
    '</div>' +
    '<div class="rd-progress-line"><span class="bar ' + (sess.mode === 'paper' ? 'blue' : '') + '"><i style="width:' + Math.round((idx + 1) / total * 100) + '%"></i></span>' +
      '<small>第 ' + (idx + 1) + ' / ' + total + ' 题</small></div>' +
    '<div class="rd-tool-drawer" id="rdToolDrawer" data-rd-drawer hidden></div>' +
    '<div class="rd-split">' +
      '<article class="panel rd-passage-panel" aria-label="阅读原文">' +
        '<div class="rd-panel-top"><span class="rd-panel-tag">' + icon('read', 'sm') + '<span>原文</span></span>' +
          (q.setSource ? '<span class="rd-source">' + escapeHtml(q.setSource) + '</span>' : '') + '</div>' +
        passageHtml(passages, sess) +
      '</article>' +
      '<section class="panel rd-qpanel" aria-label="题目">' +
        '<div class="rd-qhead"><span class="chip ' + cat.tone + '">' + escapeHtml(cat.full) + '</span>' +
          (q.skill ? '<span class="rd-skill">' + escapeHtml(q.skill) + '</span>' : '') +
          '<span class="rd-qno">第 ' + (idx + 1) + ' / ' + total + ' 题</span></div>' +
        '<div class="rd-stem">' + escapeHtml(q.stem).replace(/\n/g, '<br>') + '</div>' +
        (q.image ? '<figure class="rd-fig rd-qfig"><img src="' + escapeHtml(q.image) + '" alt="' + escapeHtml(q.imageAlt || 'Question figure') + '" loading="lazy"></figure>' : '') +
        '<div class="rd-options" role="radiogroup" aria-label="选项">' + optsHtml(q, sess) + '</div>' +
        feedback +
      '</section>' +
    '</div>' +
    '<div class="rd-qfoot rd-tfoot">' +
      '<div class="rd-tfoot-info"><b>第 ' + (idx + 1) + ' / ' + total + ' 题</b><span>已答 ' + answeredCount + ' / ' + total + ' 题</span></div>' +
      '<div class="rd-tfoot-btns">' +
        '<button class="btn ghost rd-mark-btn' + (marked ? ' is-on' : '') + '" type="button" data-rd-mark aria-pressed="' + (marked ? 'true' : 'false') + '" title="' + (marked ? '取消标记' : '标记本题') + '" aria-label="' + (marked ? '取消标记' : '标记本题') + '">' + icon('flag', 'sm') + '<span class="rd-btn-label">' + (marked ? '已标记' : '标记') + '</span></button>' +
        '<button class="btn rd-prev-btn" type="button" data-rd-prev aria-label="上一题" title="上一题"' + (idx <= 0 ? ' disabled' : '') + '>' + icon('arrowLeft', 'sm') + '<span class="rd-btn-label">上一题</span></button>' +
        primary +
      '</div>' +
    '</div>' +
    '<div class="rd-ann-bar" data-rd-ann-bar hidden>' +
      '<button type="button" class="rd-ann-act" data-rd-ann-highlight>' + icon('pen', 'sm') + '<span>高亮</span></button>' +
      '<button type="button" class="rd-ann-act" data-rd-ann-note>' + icon('note', 'sm') + '<span>批注</span></button>' +
    '</div>' +
    '<div class="rd-note-pop" data-rd-note-pop hidden>' +
      '<div class="rd-note-quote" data-rd-note-quote></div>' +
      '<textarea data-rd-note-input rows="3" placeholder="输入批注内容…"></textarea>' +
      '<div class="rd-note-actions"><button class="btn sm ghost" type="button" data-rd-note-cancel>取消</button><button class="btn sm primary" type="button" data-rd-note-save>保存批注</button></div>' +
    '</div>' +
  '</div>';
}

function finalizeSession(ctx, bank, sess, auto) {
  if (!sess || sess.finished) return;
  const now = Date.now();
  const elapsedMs = elapsedOf(sess);
  sess.runningSince = null;
  sess.elapsedMs = elapsedMs;
  sess.finished = true;
  const items = [];
  let correct = 0, wrong = 0, blank = 0;
  sess.qids.forEach((qid, i) => {
    const q = bank.questionsById.get(qid);
    if (!q) return;
    const completed = sess.mode === 'paper' ? true : Object.prototype.hasOwnProperty.call(sess.graded || {}, qid);
    const ans = completed ? String((sess.answers && sess.answers[qid]) || '') : '';
    const isBlank = !ans;
    const ok = !isBlank && ans === q.answer;
    if (ok) correct++; else if (isBlank) blank++; else wrong++;
    items.push({ qid, no: q.no || (i + 1), ans, answer: q.answer, ok, blank: isBlank });
  });
  const wrongMap = loadWrong();
  items.forEach((it) => {
    if (it.blank) return;
    if (it.ok) delete wrongMap[it.qid];
    else {
      const old = wrongMap[it.qid] || { count: 0, lastAt: 0 };
      wrongMap[it.qid] = { count: (old.count || 0) + 1, lastAt: now };
    }
  });
  writeLocal(WRONG_KEY, wrongMap);
  const record = {
    id: sess.id || uid('rd'), at: now, mode: sess.mode, kind: sess.kind, filter: sess.filter || '',
    setId: sess.setId || '', title: sess.title || '阅读训练', sub: sess.sub || '', source: sess.source || '',
    total: items.length, correct, wrong, blank, elapsedMs, items
  };
  const history = loadHistory();
  history.unshift(Object.assign({ v: 1 }, record));
  writeLocal(HISTORY_KEY, history.slice(0, 80));
  writeLocal(LAST_KEY, Object.assign({ v: 1 }, record));
  writeLocal(DRAFT_KEY, null);
  markLocalDirty();
  try { window.dispatchEvent(new CustomEvent('cuoti:study-record')); } catch (e) { /* ignore */ }
  if (auto) toast('时间到，已自动交卷');
  window.location.hash = '#/reading/result';
}

export function renderReadingPractice(root, ctx) {
  let alive = true;
  let bank = null;
  let sess = null;
  let tickTimer = null;
  let autoNextTimer = null;
  let keyHandler = null;
  let pageHideHandler = null;
  let pageShowHandler = null;
  let finishing = false;
  let confirmOpen = false;
  let activeTool = '';
  let calcExpr = '';
  let calcJustEval = false;
  let pendingSel = null;
  let noteEditing = null;
  let selTimer = null;
  let selHandler = null;
  let onBarDown = null;

  document.body.classList.add('st-testing');
  document.documentElement.classList.add('st-testing');
  enterExamFullscreen();

  function cleanup() {
    alive = false;
    document.body.classList.remove('st-testing');
    document.documentElement.classList.remove('st-testing');
    exitExamFullscreen();
    if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
    if (autoNextTimer) { clearTimeout(autoNextTimer); autoNextTimer = null; }
    if (selTimer) { clearTimeout(selTimer); selTimer = null; }
    if (selHandler) { document.removeEventListener('selectionchange', selHandler); selHandler = null; }
    if (onBarDown) { root.removeEventListener('mousedown', onBarDown); onBarDown = null; }
    if (keyHandler) { document.removeEventListener('keydown', keyHandler, true); keyHandler = null; }
    if (pageHideHandler) { window.removeEventListener('pagehide', pageHideHandler); pageHideHandler = null; }
    if (pageShowHandler) { window.removeEventListener('pageshow', pageShowHandler); pageShowHandler = null; }
    root.removeEventListener('click', onClick);
    if (sess && !sess.finished) {
      pauseClock(sess);
      saveDraftSnapshot(sess);
    }
  }
  ctx.setCleanup(cleanup);
  ctx.setLiveApply(function () {
    if (!alive || !sess || !bank) return;
    const wrap = root.querySelector('.rd-practice-page');
    if (!wrap) return;
    const scale = String((ctx.settings && ctx.settings.fontScale) || 1);
    if (wrap.style.getPropertyValue('--rd-scale') !== scale) wrap.style.setProperty('--rd-scale', scale);
    const wantTimer = ctx.settings ? ctx.settings.showTimer !== false : true;
    const hasTimer = !!wrap.querySelector('.rd-timer');
    if (wantTimer !== hasTimer) paint({ keepScroll: true });
  });

  root.innerHTML = '<section class="rd-practice-page is-loading"><div class="rd-loading rd-loading-lg"><span class="rd-spinner" aria-hidden="true"></span><span>正在准备阅读训练…</span></div></section>';

  function showMissing(msg) {
    if (!alive) return;
    root.innerHTML = '<section class="rd-practice-page is-missing"><div class="rd-empty">' +
      '<span class="rd-empty-ic">' + icon('read') + '</span><b>' + escapeHtml(msg) + '</b>' +
      '<a class="btn primary" href="#/reading">返回阅读</a></div></section>';
  }

  function currentQ() {
    if (!sess || !bank) return null;
    return bank.questionsById.get(sess.qids[sess.idx]) || null;
  }
  function currentPassages() {
    const q = currentQ();
    if (!q) return [];
    const set = bank && bank.setsById.get(q.setId);
    return (q.passageIds || []).map((id) => set && set.passageMap.get(id)).filter(Boolean);
  }

  function updateTimer() {
    if (!alive || !sess) return;
    const dur = sess.limitMs || 0;
    const elMs = elapsedOf(sess);
    const remain = dur ? Math.max(0, dur - elMs) : elMs;
    const el = root.querySelector('[data-rd-timer]');
    if (el) {
      el.textContent = fmtClock(remain);
      const wrap = el.closest('.rd-timer');
      if (wrap && dur) wrap.classList.toggle('is-low', remain <= 60000);
    }
    if (dur && remain <= 0 && !finishing && !sess.finished) {
      finishing = true;
      if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
      finalizeSession(ctx, bank, sess, true);
    }
  }

  // ---------- 计算器工具 ----------
  function calcPreview(expr) {
    try { return '= ' + fmtCalc(calcTransform(expr)); } catch (e) { return ''; }
  }
  function syncCalc() {
    const exprEl = root.querySelector('[data-rd-calc-expr]');
    if (!exprEl) return;
    exprEl.textContent = calcExpr || '0';
    exprEl.scrollLeft = exprEl.scrollWidth;
    const prevEl = root.querySelector('[data-rd-calc-preview]');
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
        const prevEl = root.querySelector('[data-rd-calc-preview]');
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

  // ---------- 工具抽屉 ----------
  function renderToolDrawer() {
    const page = root.querySelector('.rd-practice-page');
    if (!page) return;
    const dr = page.querySelector('[data-rd-drawer]');
    page.classList.toggle('has-tool', !!activeTool);
    page.querySelectorAll('[data-rd-tool]').forEach((b) => {
      const on = b.getAttribute('data-rd-tool') === activeTool;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-expanded', on ? 'true' : 'false');
    });
    if (!dr) return;
    if (!activeTool) { dr.hidden = true; dr.innerHTML = ''; return; }
    dr.hidden = false;
    if (activeTool === 'calc') { dr.innerHTML = calcDrawerHtml(); syncCalc(); }
    else if (activeTool === 'ref') { dr.innerHTML = refDrawerHtml(); }
    else { dr.innerHTML = annDrawerHtml(sess, currentPassages()); }
  }

  // ---------- 原文标注（高亮 / 批注） ----------
  function hideAnnUi() {
    const bar = root.querySelector('[data-rd-ann-bar]');
    const pop = root.querySelector('[data-rd-note-pop]');
    if (bar) bar.hidden = true;
    if (pop) pop.hidden = true;
  }
  function closeNotePop() {
    noteEditing = null;
    pendingSel = null;
    const pop = root.querySelector('[data-rd-note-pop]');
    if (pop) pop.hidden = true;
  }
  function selectionInPassage() {
    const selObj = window.getSelection ? window.getSelection() : null;
    if (!selObj || !selObj.rangeCount || selObj.isCollapsed) return null;
    const range = selObj.getRangeAt(0);
    const quote = String(selObj.toString() || '').replace(/\s+/g, ' ').trim();
    if (!quote) return null;
    const startNode = range.startContainer;
    const endNode = range.endContainer;
    const startEl = startNode.nodeType === 1 ? startNode : startNode.parentElement;
    const endEl = endNode.nodeType === 1 ? endNode : endNode.parentElement;
    const sb = startEl && startEl.closest ? startEl.closest('.rd-passage-body') : null;
    const eb = endEl && endEl.closest ? endEl.closest('.rd-passage-body') : null;
    if (!sb || !eb || sb !== eb || !root.contains(sb)) return null;
    return { range: range.cloneRange(), passageId: sb.getAttribute('data-rd-passage-body') || '', quote: quote.slice(0, 300), rect: range.getBoundingClientRect(), bodyEl: sb };
  }
  function positionAnnBar(bar, rect) {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = Math.min(Math.max(70, rect.left + rect.width / 2), vw - 70);
    let top = rect.top - 48;
    if (top < 64) top = Math.min(vh - 70, rect.bottom + 10);
    bar.style.left = left + 'px';
    bar.style.top = top + 'px';
  }
  function updateAnnBar() {
    if (!alive || !sess) return;
    const page = root.querySelector('.rd-practice-page');
    if (!page) return;
    if (noteEditing) return;
    const active = document.activeElement;
    if (active && active.matches && active.matches('[data-rd-note-input], textarea, input')) return;
    const cur = selectionInPassage();
    const bar = page.querySelector('[data-rd-ann-bar]');
    if (!cur) { if (bar) bar.hidden = true; return; }
    pendingSel = cur;
    if (bar) {
      bar.hidden = false;
      positionAnnBar(bar, cur.rect);
    }
  }
  function scheduleAnnBar() {
    if (selTimer) clearTimeout(selTimer);
    selTimer = setTimeout(() => { selTimer = null; if (alive) updateAnnBar(); }, 110);
  }
  function highlightPendingSelection() {
    if (!pendingSel || !sess) { hideAnnUi(); return; }
    const bodyEl = pendingSel.bodyEl;
    if (!bodyEl || !bodyEl.isConnected) { pendingSel = null; hideAnnUi(); return; }
    const mark = document.createElement('mark');
    mark.className = 'rd-ann-hl';
    try {
      pendingSel.range.surroundContents(mark);
    } catch (e) {
      try {
        const frag = pendingSel.range.extractContents();
        mark.appendChild(frag);
        pendingSel.range.insertNode(mark);
      } catch (e2) {
        toast('无法高亮这段文字');
        return;
      }
    }
    if (!sess.passageHtml || typeof sess.passageHtml !== 'object') sess.passageHtml = {};
    sess.passageHtml[pendingSel.passageId] = bodyEl.innerHTML;
    try { window.getSelection().removeAllRanges(); } catch (e) { /* ignore */ }
    pendingSel = null;
    persistDraft(sess);
    paint({ keepScroll: true });
  }
  function openNotePopover() {
    if (!pendingSel) { hideAnnUi(); return; }
    const pop = root.querySelector('[data-rd-note-pop]');
    if (!pop) return;
    noteEditing = { passageId: pendingSel.passageId, quote: pendingSel.quote };
    const bar = root.querySelector('[data-rd-ann-bar]');
    if (bar) bar.hidden = true;
    const quoteEl = pop.querySelector('[data-rd-note-quote]');
    if (quoteEl) quoteEl.textContent = '“' + pendingSel.quote + '”';
    const ta = pop.querySelector('[data-rd-note-input]');
    if (ta) ta.value = '';
    const vw = window.innerWidth, vh = window.innerHeight;
    const r = pendingSel.rect;
    const w = Math.min(320, vw - 24);
    let left = Math.min(Math.max(12, r.left), Math.max(12, vw - w - 12));
    let top = r.bottom + 10;
    if (top > vh - 185) top = Math.max(70, r.top - 175);
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';
    pop.hidden = false;
    setTimeout(() => { if (alive && ta) ta.focus(); }, 0);
  }
  function saveNote() {
    if (!noteEditing || !sess) return;
    const ta = root.querySelector('[data-rd-note-input]');
    const text = String(ta && ta.value || '').trim();
    if (!text) { toast('请输入批注内容'); if (ta) ta.focus(); return; }
    if (!sess.notes || typeof sess.notes !== 'object') sess.notes = {};
    const pid = noteEditing.passageId;
    if (!Array.isArray(sess.notes[pid])) sess.notes[pid] = [];
    sess.notes[pid].push({ id: uid('rn'), quote: noteEditing.quote || '', text: text.slice(0, 1000), at: Date.now() });
    noteEditing = null;
    pendingSel = null;
    persistDraft(sess);
    paint({ keepScroll: true });
  }
  async function clearPageAnnotations() {
    if (!sess) return;
    const passages = currentPassages();
    const pids = passages.map((p) => p.id).filter(Boolean);
    if (!pids.length) return;
    const ok = await confirmDialog({
      title: '清除本页标注？',
      message: '本页原文的高亮和批注会被清除，其他页面的标注不受影响。',
      confirmText: '清除', cancelText: '保留'
    });
    if (!ok || !alive || !sess) return;
    pids.forEach((pid) => {
      if (sess.passageHtml) delete sess.passageHtml[pid];
      if (sess.notes) delete sess.notes[pid];
    });
    persistDraft(sess);
    paint({ keepScroll: true });
    toast('已清除本页标注');
  }

  function paint(opts) {
    if (!alive || !sess || !bank) return;
    const q = currentQ();
    if (!q) { showMissing('这道题已不在题库中'); return; }
    const oldPassage = root.querySelector('.rd-passage-panel');
    const oldQpanel = root.querySelector('.rd-qpanel');
    const oldSplit = root.querySelector('.rd-split');
    const pScroll = oldPassage ? oldPassage.scrollTop : 0;
    const qScroll = oldQpanel ? oldQpanel.scrollTop : 0;
    const splitScroll = oldSplit ? oldSplit.scrollTop : 0;
    pendingSel = null;
    noteEditing = null;
    root.innerHTML = practiceHtml(bank, sess, q, ctx.settings ? ctx.settings.showTimer !== false : true);
    const wrap = root.querySelector('.rd-practice-page');
    if (wrap) wrap.style.setProperty('--rd-scale', String((ctx.settings && ctx.settings.fontScale) || 1));
    if (opts && opts.keepScroll) {
      const np = root.querySelector('.rd-passage-panel');
      const nq = root.querySelector('.rd-qpanel');
      const ns = root.querySelector('.rd-split');
      if (np) np.scrollTop = pScroll;
      if (nq) nq.scrollTop = qScroll;
      if (ns) ns.scrollTop = splitScroll;
    } else {
      window.scrollTo(0, 0);
      const np = root.querySelector('.rd-passage-panel');
      if (np) np.scrollTop = 0;
    }
    renderToolDrawer();
    resumeClock(sess);
    updateTimer();
    if (!tickTimer) tickTimer = setInterval(updateTimer, 500);
  }

  function clearAutoNext() {
    if (autoNextTimer) { clearTimeout(autoNextTimer); autoNextTimer = null; }
  }
  function scheduleAutoNext(q, idx) {
    clearAutoNext();
    const st = ctx.settings || {};
    if (st.autoNext !== true) return;
    if (!sess || sess.mode === 'paper') return;
    if (idx >= sess.qids.length - 1) return;
    const delay = Math.max(150, Number(st.autoNextDelay) || 500);
    autoNextTimer = setTimeout(() => {
      autoNextTimer = null;
      if (!alive || !sess || sess.finished) return;
      if (sess.idx !== idx) return;
      if (window.location.hash.indexOf('/reading/practice') < 0) return;
      if (activeTool || noteEditing) return;
      if (document.querySelector('.st-modal-layer, .st-search-layer, .st-set-layer, .st-account-layer, #mobileMoreSheet:not([hidden]), #identityGate.is-modal:not([hidden])')) return;
      const cur = currentQ();
      if (!cur || cur.id !== q.id) return;
      if (!Object.prototype.hasOwnProperty.call(sess.graded || {}, q.id)) return;
      if (sess.answers[q.id] !== q.answer) return;
      goTo(idx + 1);
    }, delay);
  }
  function goTo(index) {
    if (!sess || index < 0 || index >= sess.qids.length) return;
    if (index === sess.idx) return;
    clearAutoNext();
    sess.idx = index;
    persistDraft(sess);
    paint();
  }
  function toggleCurrentMark() {
    clearAutoNext();
    const q = currentQ();
    if (!q || !sess) return;
    if (!sess.marked || typeof sess.marked !== 'object') sess.marked = {};
    if (sess.marked[q.id]) delete sess.marked[q.id]; else sess.marked[q.id] = true;
    persistDraft(sess);
    paint({ keepScroll: true });
  }
  function selectOption(key) {
    const q = currentQ();
    if (!q || !q.options.some((o) => o.key === key)) return;
    if (sess.mode === 'drill' && Object.prototype.hasOwnProperty.call(sess.graded, q.id)) return;
    sess.answers[q.id] = key;
    persistDraft(sess);
    paint({ keepScroll: true });
  }
  function submitCurrent() {
    const q = currentQ();
    if (!q || sess.mode === 'paper') return;
    if (!sess.answers[q.id]) return;
    if (!Object.prototype.hasOwnProperty.call(sess.graded, q.id)) {
      sess.graded[q.id] = true;
      persistDraft(sess);
      paint({ keepScroll: true });
      if (sess.answers[q.id] === q.answer) scheduleAutoNext(q, sess.idx);
    }
  }
  async function nextOrFinish() {
    const q = currentQ();
    if (!q || !sess) return;
    clearAutoNext();
    if (sess.mode === 'drill' && !Object.prototype.hasOwnProperty.call(sess.graded, q.id)) {
      submitCurrent();
      return;
    }
    if (sess.idx < sess.qids.length - 1) { goTo(sess.idx + 1); return; }
    if (sess.mode === 'drill') {
      const undone = sess.qids.filter((qid) => !Object.prototype.hasOwnProperty.call(sess.graded || {}, qid)).length;
      if (undone > 0 && !finishing) {
        if (confirmOpen) return;
        confirmOpen = true;
        const ok = await confirmDialog({
          title: '查看结果？',
          message: '还有 ' + undone + ' 题未提交，直接查看结果会按未作答处理。',
          confirmText: '查看结果', cancelText: '继续作答'
        });
        confirmOpen = false;
        if (!ok || !alive || !sess) return;
      }
      if (finishing) return;
      finishing = true;
      finalizeSession(ctx, bank, sess, false);
    } else {
      await submitPaper(false);
    }
  }
  async function submitPaper(auto) {
    if (!sess || sess.mode !== 'paper' || finishing) return;
    if (!auto) {
      if (confirmOpen) return;
      const total = sess.qids.length;
      const answered = sess.qids.filter((id) => sess.answers[id]).length;
      const unanswered = total - answered;
      confirmOpen = true;
      const ok = await confirmDialog({
        title: '交卷？',
        message: '全卷 ' + total + ' 题，已作答 ' + answered + ' 题' + (unanswered ? '，还有 ' + unanswered + ' 题未作答' : '') + '。交卷后立即判分，不能再修改答案。',
        confirmText: '交卷', cancelText: '再检查一下'
      });
      confirmOpen = false;
      if (!ok || !alive || !sess) return;
    }
    if (finishing) return;
    finishing = true;
    finalizeSession(ctx, bank, sess, auto);
  }
  function openSheetModal() {
    if (!sess || !bank) return;
    const answered = sess.qids.filter((id) => sess.mode === 'paper' ? !!sess.answers[id] : Object.prototype.hasOwnProperty.call(sess.graded || {}, id)).length;
    const cells = sess.qids.map((qid, i) => {
      const q = bank.questionsById.get(qid);
      const ans = (sess.answers && sess.answers[qid]) || '';
      const done = sess.mode === 'paper' ? !!ans : Object.prototype.hasOwnProperty.call(sess.graded || {}, qid);
      let cls = 'rd-sheet-cell';
      if (i === sess.idx) cls += ' is-cur';
      if (sess.marked && sess.marked[qid]) cls += ' is-marked';
      if (done) {
        if (sess.mode === 'drill') cls += (q && ans === q.answer) ? ' is-ok' : ' is-bad';
        else cls += ' is-ans';
      }
      return '<button class="' + cls + '" type="button" data-rd-jump="' + i + '" aria-label="第 ' + (i + 1) + ' 题">' + (i + 1) + '</button>';
    }).join('');
    openModal({
      title: '答题卡',
      body: '<div class="rd-sheet-info">' + escapeHtml(sess.title || '阅读训练') + ' · 已答 ' + answered + ' / ' + sess.qids.length + ' 题</div>' +
        '<div class="rd-sheet-legend"><span><i class="lg is-cur"></i>当前</span><span><i class="lg is-ans"></i>已答</span><span><i class="lg is-mark"></i>已标记</span>' + (sess.mode === 'drill' ? '<span><i class="lg is-ok"></i>正确</span><span><i class="lg is-bad"></i>错误</span>' : '') + '</div>' +
        '<div class="rd-sheet-grid">' + cells + '</div>',
      foot: sess.mode === 'paper'
        ? '<button class="btn ghost" type="button" data-modal-close>继续作答</button><button class="btn primary" type="button" data-rd-sheet-submit>' + icon('check', 'sm') + '<span>交卷</span></button>'
        : '<button class="btn primary" type="button" data-modal-close>继续作答</button>',
      onMount(modal) {
        modal.addEventListener('click', (ev) => {
          const jump = ev.target.closest && ev.target.closest('[data-rd-jump]');
          if (jump) {
            const i = parseInt(jump.getAttribute('data-rd-jump'), 10);
            closeModal();
            if (i === sess.idx) return;
            sess.idx = i;
            persistDraft(sess);
            paint();
            return;
          }
          if (ev.target.closest && ev.target.closest('[data-rd-sheet-submit]')) {
            closeModal();
            submitPaper(false);
          }
        });
      }
    });
  }

  async function onClick(ev) {
    const t = ev.target;
    if (!t || !t.closest) return;
    const toolBtn = t.closest('[data-rd-tool]');
    if (toolBtn) {
      clearAutoNext();
      if (noteEditing) closeNotePop();
      const bar = root.querySelector('[data-rd-ann-bar]');
      if (bar) bar.hidden = true;
      const tool = toolBtn.getAttribute('data-rd-tool');
      activeTool = activeTool === tool ? '' : tool;
      renderToolDrawer();
      return;
    }
    if (t.closest('[data-rd-tool-close]')) { activeTool = ''; renderToolDrawer(); return; }
    const calcKey = t.closest('[data-rd-calc-key]');
    if (calcKey) { pressCalc(calcKey.getAttribute('data-rd-calc-key')); return; }
    if (t.closest('[data-rd-ann-highlight]')) { highlightPendingSelection(); return; }
    if (t.closest('[data-rd-ann-note]')) { openNotePopover(); return; }
    if (t.closest('[data-rd-note-cancel]')) { closeNotePop(); return; }
    if (t.closest('[data-rd-note-save]')) { saveNote(); return; }
    const elim = t.closest('[data-rd-elim]');
    if (elim) {
      const q = currentQ();
      if (!q || !sess) return;
      const key = elim.getAttribute('data-rd-elim');
      if (!sess.elim || typeof sess.elim !== 'object') sess.elim = {};
      if (!sess.elim[q.id] || typeof sess.elim[q.id] !== 'object') sess.elim[q.id] = {};
      if (sess.elim[q.id][key]) delete sess.elim[q.id][key];
      else sess.elim[q.id][key] = true;
      persistDraft(sess);
      paint({ keepScroll: true });
      return;
    }
    const noteDel = t.closest('[data-rd-note-del]');
    if (noteDel) {
      const raw = noteDel.getAttribute('data-rd-note-del') || '';
      const cut = raw.indexOf('|');
      const pid = raw.slice(0, cut);
      const nid = raw.slice(cut + 1);
      if (sess && sess.notes && Array.isArray(sess.notes[pid])) {
        sess.notes[pid] = sess.notes[pid].filter((n) => n.id !== nid);
        if (!sess.notes[pid].length) delete sess.notes[pid];
        persistDraft(sess);
        paint({ keepScroll: true });
      }
      return;
    }
    if (t.closest('[data-rd-ann-clear]')) { await clearPageAnnotations(); return; }
    const opt = t.closest('[data-rd-opt]');
    if (opt) { selectOption(opt.getAttribute('data-rd-opt')); return; }
    if (t.closest('[data-rd-mark]')) { toggleCurrentMark(); return; }
    if (t.closest('[data-rd-prev]')) { goTo(sess.idx - 1); return; }
    if (t.closest('[data-rd-submit]')) { submitCurrent(); return; }
    if (t.closest('[data-rd-next]')) { await nextOrFinish(); return; }
    if (t.closest('[data-rd-sheet]')) { clearAutoNext(); openSheetModal(); return; }
    if (t.closest('[data-rd-submit-paper]')) { await submitPaper(false); return; }
    if (t.closest('[data-rd-exit]')) {
      if (sess && !sess.finished) {
        pauseClock(sess);
        saveDraftSnapshot(sess);
      }
      toast('进度已保存');
      window.location.hash = '#/reading';
    }
  }
  root.addEventListener('click', onClick);

  function attachKeys() {
    keyHandler = (ev) => {
      if (!alive || !sess) return;
      if (document.querySelector('.st-modal-layer, .st-search-layer, .st-set-layer, .st-account-layer, #mobileMoreSheet:not([hidden]), #identityGate.is-modal:not([hidden])')) return;
      if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey) return;
      if (ev.defaultPrevented || ev.isComposing || ev.keyCode === 229) return;
      const tag = ev.target && ev.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (ev.target && ev.target.isContentEditable)) {
        if (ev.key === 'Escape') {
          if (noteEditing) closeNotePop();
          else if (ev.target && ev.target.blur) ev.target.blur();
        }
        return;
      }
      if (activeTool === 'calc') {
        if (ev.key === 'Escape') { activeTool = ''; renderToolDrawer(); ev.preventDefault(); return; }
        if (ev.key === 'Tab') return;
        if (calcKeyboard(ev)) ev.preventDefault();
        return;
      }
      if (ev.key === 'Escape') {
        if (noteEditing) { closeNotePop(); ev.preventDefault(); return; }
        if (activeTool) { activeTool = ''; renderToolDrawer(); ev.preventDefault(); return; }
        const abar = root.querySelector('[data-rd-ann-bar]');
        if (abar && !abar.hidden) { abar.hidden = true; ev.preventDefault(); return; }
      }
      const q = currentQ();
      if (!q) return;
      const keyboardOn = ctx.settings ? ctx.settings.keyboard !== false : true;
      if (!keyboardOn) return;
      // 每次按键读取最新设置：在设置里改完快捷键，回到考场立即生效
      const sc = sanitizeShortcuts(ctx.settings && ctx.settings.shortcuts);
      const key = normalizeShortcutKey(ev.key);
      if (key && key === sc.prev) { ev.preventDefault(); goTo(sess.idx - 1); return; }
      if (key && key === sc.next) { ev.preventDefault(); if (sess.idx < sess.qids.length - 1) goTo(sess.idx + 1); return; }
      const pressed = String(ev.key || '').toUpperCase();
      const optionKeys = (q.options || []).map((o) => o.key);
      const rdGraded = sess.mode === 'drill' && Object.prototype.hasOwnProperty.call(sess.graded || {}, q.id);
      const isOptionKey = !rdGraded && optionKeys.indexOf(pressed) >= 0;
      if (!isOptionKey && key && key === sc.mark) { ev.preventDefault(); toggleCurrentMark(); return; }
      // 工具键只在当前按键不是选项键时生效（如默认 C 遇选项 C 仍先选 C，无选项冲突时开计算器；草稿 S 始终可用）
      if (!isOptionKey && key) {
        if (key === sc.calc) { ev.preventDefault(); activeTool = activeTool === 'calc' ? '' : 'calc'; renderToolDrawer(); return; }
        if (key === sc.scratch) { ev.preventDefault(); activeTool = activeTool === 'ann' ? '' : 'ann'; renderToolDrawer(); return; }
      }
      let pick = '';
      if (isOptionKey) pick = pressed;
      else if (!rdGraded && /^[1-9]$/.test(ev.key)) {
        const opt = q.options[parseInt(ev.key, 10) - 1];
        if (opt) pick = opt.key;
      }
      if (pick) { ev.preventDefault(); selectOption(pick); return; }
      if (key && key === sc.submit) {
        if (ev.key === 'Enter' && ev.target && ev.target.closest && ev.target.closest('button, a')) return;
        ev.preventDefault();
        if (sess.mode === 'drill' && !Object.prototype.hasOwnProperty.call(sess.graded, q.id)) submitCurrent();
        else nextOrFinish();
      }
    };
    document.addEventListener('keydown', keyHandler, true);
    selHandler = scheduleAnnBar;
    document.addEventListener('selectionchange', selHandler);
    onBarDown = (ev) => {
      if (ev.target && ev.target.closest && ev.target.closest('[data-rd-ann-bar]')) ev.preventDefault();
    };
    root.addEventListener('mousedown', onBarDown);
    pageHideHandler = () => {
      if (sess && !sess.finished) { pauseClock(sess); saveDraftSnapshot(sess); }
    };
    pageShowHandler = () => {
      if (sess && !sess.finished && !sess.runningSince) resumeClock(sess);
    };
    window.addEventListener('pagehide', pageHideHandler);
    window.addEventListener('pageshow', pageShowHandler);
  }

  loadReadingBank().then(async (b) => {
    if (!alive) return;
    bank = b;
    const target = targetFromParams(ctx.params);
    let draft = loadDraft();
    if (target) {
      if (draft && targetMatchesDraft(target, draft)) {
        if (target.qid) {
          const i = draft.qids.indexOf(target.qid);
          if (i >= 0) draft.idx = i;
        }
        sess = draft;
      } else if (draft) {
        if (confirmOpen) return;
        confirmOpen = true;
        const ok = await askOverwriteDraft(draft);
        confirmOpen = false;
        if (!alive) return;
        if (!ok) { window.location.hash = '#/reading'; return; }
        sess = createSessionForTarget(bank, target, ctx.settings);
      } else {
        sess = createSessionForTarget(bank, target, ctx.settings);
      }
    } else if (draft) {
      sess = draft;
    }
    if (!sess) { toast('没有找到对应的阅读题目'); window.location.hash = '#/reading'; return; }
    // 清理题库更新后已经不存在的题
    sess.qids = sess.qids.filter((id) => bank.questionsById.has(id));
    if (!sess.qids.length) {
      writeLocal(DRAFT_KEY, null);
      showMissing('这次训练的题目已不在题库中');
      return;
    }
    sess.answers = sess.answers && typeof sess.answers === 'object' ? sess.answers : {};
    sess.graded = sess.graded && typeof sess.graded === 'object' ? sess.graded : {};
    sess.passageHtml = sess.passageHtml && typeof sess.passageHtml === 'object' ? sess.passageHtml : {};
    sess.notes = sess.notes && typeof sess.notes === 'object' ? sess.notes : {};
    sess.elim = sess.elim && typeof sess.elim === 'object' ? sess.elim : {};
    sess.marked = sess.marked && typeof sess.marked === 'object' && !Array.isArray(sess.marked) ? sess.marked : {};
    sess.idx = Math.max(0, Math.min(sess.qids.length - 1, Number(sess.idx) || 0));
    sess.runningSince = null;
    saveDraftSnapshot(sess);
    attachKeys();
    paint();
  }).catch((err) => {
    if (!alive) return;
    root.innerHTML = '<section class="rd-practice-page"><div class="rd-empty">' +
      '<span class="rd-empty-ic">' + icon('alert') + '</span><b>阅读题库加载失败</b>' +
      '<span>' + escapeHtml(err && err.message ? err.message : '请检查网络后重试') + '</span>' +
      '<a class="btn primary" href="#/reading">返回阅读</a></div></section>';
  });
}

// ---------- 结果页 ----------
function resultItemHtml(it, idx, bank) {
  const q = bank.questionsById.get(it.qid);
  if (!q) return '';
  const cat = categoryInfo(q.category);
  const cls = it.ok ? 'is-ok' : it.blank ? 'is-blank' : 'is-wrong';
  const label = it.ok ? '答对' : it.blank ? '未答' : '答错';
  const iconName = it.ok ? 'checkCircle' : it.blank ? 'clock' : 'xCircle';
  const ansText = it.blank ? '未作答' : it.ans;
  const opts = q.options.map((o) => {
    let oc = 'rd-ro-opt';
    if (o.key === q.answer) oc += ' is-correct';
    else if (!it.blank && o.key === it.ans) oc += ' is-wrong';
    return '<div class="' + oc + '"><span class="rd-opt-key">' + escapeHtml(o.key) + '</span><span>' + escapeHtml(o.text) + '</span>' +
      (o.key === q.answer ? icon('check', 'sm') : (!it.blank && o.key === it.ans ? icon('close', 'sm') : '')) + '</div>';
  }).join('');
  const set = bank.setsById.get(q.setId);
  const passages = (q.passageIds || []).map((id) => set && set.passageMap.get(id)).filter(Boolean);
  const passageBlock = passages.length
    ? '<details class="rd-res-passage"><summary>' + icon('read', 'sm') + '<span>查看原文</span></summary>' + passageHtml(passages) + '</details>'
    : '';
  return '<details class="rd-res-item ' + cls + '"' + (it.ok ? '' : ' open') + '>' +
    '<summary>' +
      '<span class="rd-res-no">' + (idx + 1) + '</span>' +
      '<span class="rd-res-main"><b>' + escapeHtml(q.stem) + '</b>' +
        '<small><span>' + escapeHtml(q.setTitle) + '</span> · <span>' + escapeHtml(cat.full) + '</span></small></span>' +
      '<span class="chip ' + (it.ok ? 'green' : it.blank ? 'gray' : 'red') + '">' + icon(iconName, 'sm') + label + '</span>' +
    '</summary>' +
    '<div class="rd-res-body">' +
      '<div class="rd-res-ans"><span>你的答案：' + escapeHtml(ansText) + ' · 参考答案：' + escapeHtml(q.answer) + '</span></div>' +
      '<div class="rd-ro-opts">' + opts + '</div>' +
      explanationHtml(q) +
      passageBlock +
    '</div>' +
  '</details>';
}

export function renderReadingResult(root, ctx) {
  let alive = true;
  ctx.setCleanup(() => { alive = false; });
  root.innerHTML = '<section class="page rd-result-page"><div class="panel rd-loading"><span class="rd-spinner" aria-hidden="true"></span><span>正在生成结果…</span></div></section>';
  loadReadingBank().then((bank) => {
    if (!alive) return;
    const last = loadLast();
    if (!last) {
      root.innerHTML = '<section class="page rd-result-page"><div class="rd-empty"><span class="rd-empty-ic">' + icon('award') + '</span><b>还没有阅读训练记录</b><a class="btn primary" href="#/reading">去阅读</a></div></section>';
      return;
    }
    const items = last.items.filter((it) => bank.questionsById.has(it.qid));
    const total = last.total || items.length;
    const answered = Math.max(0, total - (last.blank || 0));
    const accuracy = answered ? Math.round((last.correct || 0) / answered * 100) : 0;
    const wrongItems = items.filter((it) => !it.ok && !it.blank);
    const listHtml = items.length
      ? items.map((it, i) => resultItemHtml(it, i, bank)).join('')
      : '<div class="mini-empty">题库已更新，本场题目无法回看</div>';
    root.innerHTML = '<section class="page rd-result-page">' +
      '<div class="page-head rd-head">' +
        '<div><div class="eyebrow">READING RESULT</div><h1>训练完成</h1>' +
          '<p class="lede">' + escapeHtml(last.title || '阅读训练') + (last.sub ? ' · ' + escapeHtml(last.sub) : '') + '</p></div>' +
        '<div class="page-actions">' +
          '<a class="btn ghost" href="#/reading">' + icon('arrowLeft', 'sm') + '<span>返回阅读</span></a>' +
          '<button class="btn" type="button" data-rd-retry>' + icon('refresh', 'sm') + '<span>再练一次</span></button>' +
          (wrongItems.length ? '<button class="btn primary" type="button" data-rd-wrong-retry>' + icon('play', 'sm') + '<span>只练错题（' + wrongItems.length + '）</span></button>' : '') +
        '</div>' +
      '</div>' +
      '<div class="rd-result-summary panel">' +
        '<div class="rd-score"><span>正确率</span><b>' + accuracy + '<small>%</small></b>' +
          '<div class="bar ' + (accuracy >= 80 ? 'green' : accuracy >= 60 ? 'amber' : 'red') + '"><i style="width:' + accuracy + '%"></i></div></div>' +
        '<div class="rd-result-stats">' +
          '<div><span>答对</span><b>' + (last.correct || 0) + '</b></div>' +
          '<div><span>答错</span><b>' + (last.wrong || 0) + '</b></div>' +
          '<div><span>未答</span><b>' + (last.blank || 0) + '</b></div>' +
          '<div><span>题数</span><b>' + total + '</b></div>' +
          '<div><span>用时</span><b>' + escapeHtml(fmtDuration(last.elapsedMs || 0)) + '</b></div>' +
        '</div>' +
      '</div>' +
      '<section class="rd-result-list">' + listHtml + '</section>' +
    '</section>';
    root.querySelector('[data-rd-retry]').addEventListener('click', async () => {
      if (last.kind === 'set' && last.setId) await beginSet(ctx, bank, last.setId, { forceNew: true });
      else await beginFilter(ctx, bank, last.filter || last.target && last.target.filter || 'all');
    });
    const wr = root.querySelector('[data-rd-wrong-retry]');
    if (wr) wr.addEventListener('click', async () => { await beginFilter(ctx, bank, 'wrong'); });
  }).catch((err) => {
    if (!alive) return;
    root.innerHTML = '<section class="page rd-result-page"><div class="rd-empty">' +
      '<span class="rd-empty-ic">' + icon('alert') + '</span><b>阅读题库加载失败</b>' +
      '<span>' + escapeHtml(err && err.message ? err.message : '请检查网络后重试') + '</span>' +
      '<a class="btn primary" href="#/reading">返回阅读</a></div></section>';
  });
}