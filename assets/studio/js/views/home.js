// 三把刷 · 首页（按「阅读 → 数学 → 错题训练 → 错题分布」编排）
import {
  escapeHtml, fmtRelative, dayKey, getCardProgress, cardStatus,
  statusLabel, computeStreak, recordAnswered, loadStudyHistory
} from '../store.js';
import { icon } from '../icons.js';
import { boardCardHtml, bindBoardCards, boardProgressPct } from '../boardcard.js';
import { buildMathCauseStats, flatCauseStats } from '../mathcauses.js';
import {
  readingDailySeries, readingCurveSvg, questionTypeStats, subjectSplit, statusSplit,
  readingTypeLabel, mathTypeLabel
} from '../insights.js';
import { bindReadingSpecialTriggers } from '../reading.js';
import { confirmDialog, toast } from '../ui.js';

function greeting() {
  const h = new Date().getHours();
  if (h < 6) return '夜深了';
  if (h < 11) return '早上好';
  if (h < 14) return '中午好';
  if (h < 18) return '下午好';
  return '晚上好';
}

function pad2(n) { return String(n).padStart(2, '0'); }
function heroDateLabel(d) {
  const weekNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ' · ' + (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日 · ' + weekNames[d.getDay()];
}

function statusChip(st) {
  const tone = st === 'mastered' ? 'green' : st === 'wrong' ? 'red' : st === 'new' ? 'gray' : 'amber';
  return '<span class="chip ' + tone + '">' + statusLabel(st) + '</span>';
}

function sectionHead(num, kicker, title, desc, actions) {
  return '<div class="hub-sec-head">' +
    '<div class="hub-sec-title"><span class="hub-sec-num">' + num + '</span>' +
      '<div><h2>' + title + '</h2>' + (desc ? '<p class="hub-sec-sub">' + desc + '</p>' : '') + '</div></div>' +
    (actions ? '<div class="hub-sec-actions">' + actions + '</div>' : '') +
  '</div>';
}

function wrongRow(card, ctx, now) {
  const st = cardStatus(getCardProgress(ctx.progress, card.id), now);
  const qImgs = card.questionImages || [];
  const thumb = qImgs[0];
  const isRead = card.mode === 'read';
  const typeLabel = isRead ? readingTypeLabel(card) : mathTypeLabel(card);
  const reasons = isRead ? [] : (card.reasons || []).slice(0, 2);
  return '<div class="hub-wrow" data-hub-card="' + escapeHtml(card.id) + '">' +
    '<div class="hub-wthumb' + (thumb ? '' : ' no-img') + '">' + (thumb
      ? '<img src="' + escapeHtml(thumb) + '" alt="题目缩略图" loading="lazy">'
      : icon(isRead ? 'read' : 'book', 'sm')) + '</div>' +
    '<div class="hub-wmain">' +
      '<div class="hub-wtitle"><b>' + escapeHtml(card.title) + '</b>' +
        '<span class="chip ' + (isRead ? 'blue' : 'accent') + '">' + escapeHtml(typeLabel) + '</span>' + statusChip(st) + '</div>' +
      '<div class="hub-wmeta">' + icon('folder', 'sm') + '<span>' + escapeHtml(card.docTitle) + '</span>' +
        (card.updatedAt ? '<span>· ' + fmtRelative(card.updatedAt) + '更新</span>' : '') +
        reasons.map((r) => '<span class="chip red">' + escapeHtml(r) + '</span>').join('') +
      '</div>' +
    '</div>' +
    '<div class="hub-wactions">' +
      '<button class="btn sm primary" type="button" data-start-card="' + escapeHtml(card.id) + '">' + icon('play', 'sm') + '<span>练这题</span></button>' +
      '<button class="btn sm" type="button" data-open-card="' + escapeHtml(card.id) + '">' + icon('eye', 'sm') + '<span>详情</span></button>' +
    '</div>' +
  '</div>';
}

function wrongListHtml(list, ctx, now, opts) {
  const o = opts || {};
  if (!list.length) {
    return '<div class="mini-empty hub-wrong-empty">' + (o.emptyText || '还没有错题。') + '</div>';
  }
  return '<div class="hub-wlist">' + list.slice(0, o.limit || 3).map((c) => wrongRow(c, ctx, now)).join('') + '</div>';
}

function subjectTrainPanel(mode, ctx, now) {
  const isRead = mode === 'read';
  const subject = ctx.boardDefs.subject && ctx.boardDefs.subject[mode];
  if (!subject) return '';
  const all = subject.all;
  const due = subject.due;
  const wrong = subject.wrong;
  const fresh = subject.new;
  const mastered = subject.mastered;
  const pct = boardProgressPct(all, ctx.progress, now);
  const primary = due.count ? due : all;
  const primaryLabel = !all.count ? '暂无可练题目' : (due.count ? '开始今日训练' : (isRead ? '开始阅读训练' : '开始数学训练'));
  const title = isRead ? '阅读错题训练' : '数学错题训练';
  const addHref = '#/notebook?mode=' + mode + '&new=1';
  const nbHref = '#/notebook?mode=' + mode;
  return '<section class="panel hub-train-panel ' + (isRead ? 'is-read' : 'is-math') + '" data-train-subject="' + mode + '">' +
    '<div class="htp-head"><span class="htp-ic tone-' + (isRead ? 'blue' : 'ink') + '">' + icon(isRead ? 'read' : 'function') + '</span>' +
      '<div><h3>' + title + '</h3></div>' +
      '<span class="chip ' + (all.count ? 'gray' : 'red') + '">' + all.count + ' 道</span></div>' +
    '<div class="htp-stats">' +
      '<button class="htp-stat" type="button" data-start-board="' + escapeHtml(due.id) + '"' + (due.count ? '' : ' disabled') + '><span>今日待重做</span><b>' + due.count + '</b></button>' +
      '<button class="htp-stat" type="button" data-start-board="' + escapeHtml(wrong.id) + '"' + (wrong.count ? '' : ' disabled') + '><span>又错了</span><b>' + wrong.count + '</b></button>' +
      '<button class="htp-stat" type="button" data-start-board="' + escapeHtml(fresh.id) + '"' + (fresh.count ? '' : ' disabled') + '><span>从未练习</span><b>' + fresh.count + '</b></button>' +
      '<button class="htp-stat" type="button" data-start-board="' + escapeHtml(mastered.id) + '"' + (mastered.count ? '' : ' disabled') + '><span>已掌握</span><b>' + mastered.count + '</b></button>' +
    '</div>' +
    '<div class="htp-progress"><div class="bar ' + (isRead ? 'blue' : '') + '"><i style="width:' + pct + '%"></i></div>' +
      '<span>掌握率 ' + pct + '%</span></div>' +
    '<div class="htp-actions">' +
      (all.count
        ? '<button class="btn primary" type="button" data-start-board="' + escapeHtml(primary.id) + '">' + icon('play', 'sm') + '<span>' + primaryLabel + (due.count ? ' ' + due.count + ' 题' : '') + '</span></button>'
        : '<a class="btn primary" href="' + addHref + '">' + icon('edit', 'sm') + '<span>去新增错题</span></a>') +
      (isRead ? '<button class="btn" type="button" data-open-read-special>' + icon('focus', 'sm') + '<span>阅读专项训练</span></button>' : '') +
    '</div>' +
    '<div class="htp-foot">' +
      '<a href="' + nbHref + '">' + icon('edit', 'sm') + '<span>' + (isRead ? '打开阅读错题本' : '打开数学错题本') + '</span></a>' +
      '<a href="' + addHref + '">' + icon('note', 'sm') + '<span>' + (isRead ? '新增阅读错题' : '新增数学错题') + '</span></a>' +
      '<a href="#/notebook?tab=record">' + icon('video', 'sm') + '<span>录讲解</span></a>' +
      '<a href="#/drill?mode=' + mode + '">' + icon('drill', 'sm') + '<span>进入' + (isRead ? '阅读' : '数学') + '错题训练</span></a>' +
    '</div>' +
  '</section>';
}

function typeRowsHtml(rows, total, emptyText) {
  if (!total) return '<div class="mini-empty">' + emptyText + '</div>';
  return '<div class="hub-type-rows">' + rows.map((r) => (
    '<div class="hub-type-row"><div class="hub-type-top"><span>' + escapeHtml(r.short) + '</span><b>' + r.count + '</b><small>' + r.pct + '%</small></div>' +
      '<div class="bar"><i style="width:' + r.pct + '%"></i></div></div>'
  )).join('') + '</div>';
}

export function renderHome(root, ctx) {
  const { data, progress, settings, boardDefs, history } = ctx;
  const cards = data.cards || [];
  const now = Date.now();
  const readCards = cards.filter((c) => c.mode === 'read');
  const mathCards = cards.filter((c) => c.mode !== 'read');
  const activeSess = typeof ctx.peekSession === 'function' ? ctx.peekSession() : null;
  const activeAnswered = activeSess ? ctx.sessionSummary(activeSess).stats.answered : 0;
  const dueBoard = boardDefs.byId.get('due');
  const dueIds = dueBoard ? dueBoard.cardIds : [];

  const todayKey = dayKey(now);
  // 今日目标与连续打卡统计全部做题记录（错题训练 + 数学训练/全真模考 + 阅读训练），与侧栏进度环同口径
  let studyHistory = history;
  try { studyHistory = loadStudyHistory(); } catch (e) { studyHistory = history; }
  const todayRecs = studyHistory.filter((r) => r && dayKey(r.finishedAt) === todayKey);
  const doneToday = todayRecs.reduce((a, r) => a + recordAnswered(r), 0);
  const goal = Math.max(1, Number(settings.dailyGoal) || 10);
  const doneClamped = Math.min(doneToday, goal);
  const goalPct = Math.round(doneClamped / goal * 100);
  const streak = computeStreak(studyHistory, now);
  const allBoard = boardDefs.byId.get('all');
  const hasAnyCards = !!(allBoard && allBoard.count);
  const heroStart = dueIds.length ? 'due' : (hasAnyCards ? 'all' : '');
  const d = new Date(now);
  const dateLabel = heroDateLabel(d);

  const readDue = boardDefs.byId.get('read:due') || { count: 0 };
  const readMastered = boardDefs.byId.get('read:mastered') || { count: 0 };
  const mathDue = boardDefs.byId.get('math:due') || { count: 0 };
  const mathMastered = boardDefs.byId.get('math:mastered') || { count: 0 };
  const readPct = readCards.length ? Math.round(readMastered.count / readCards.length * 100) : 0;
  const mathPct = mathCards.length ? Math.round(mathMastered.count / mathCards.length * 100) : 0;
  const readRecent = readCards.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const mathRecent = mathCards.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

  // 数学错因库（仅数学错题本；支持从 XMind 导入后同步显示）
  const causeStats = buildMathCauseStats(mathCards);
  const causeFlat = flatCauseStats(causeStats);
  const causeMax = Math.max(1, ...causeFlat.slice(0, 8).map((c) => c.count));
  const causeItemCount = causeStats.groups.reduce((a, g) => a + g.items.length, 0);
  const causeSourceLabel = causeStats.source === 'xmind' ? ' · XMind 导入' : '';

  // 错题分布
  const sp = subjectSplit(cards);
  const ss = statusSplit(cards, progress, now);
  const rseries = readingDailySeries(history, 14, now);
  const curveWidth = Math.max(280, Math.min(700, Math.round((root.clientWidth || 960) * 0.6) - 48));
  const typeStats = questionTypeStats(cards);

  const readModuleCard = (id) => {
    const b = boardDefs.byId.get(id);
    return b ? boardCardHtml(b, progress) : '';
  };

  const specialCard = '<button class="board-card tone-violet" type="button" data-open-read-special title="按阅读题型做专项训练">' +
    '<span class="bc-top"><span class="bc-ic">' + icon('focus') + '</span><span class="bc-count">' + readCards.length + ' 题</span></span>' +
    '<span class="bc-title">专项训练</span>' +
    '<span class="bc-sub">略读 / 语法 / 词汇 / 细节 / 综合</span>' +
    '<span class="bc-foot"><span class="bc-progress"><span class="bar"><i style="width:' + readPct + '%"></i></span>' +
      '<span class="bc-progress-label">5 类题型</span></span><span class="bc-go">' + icon('arrowRight', 'sm') + '</span></span>' +
  '</button>';

  // 错因库分组（数学错题本专属）
  const mclGroups = causeStats.groups.map((g) => (
    '<div class="mcl-group"><div class="mcl-group-head"><b>' + escapeHtml(g.g) + '</b><span>' + g.count + ' 题</span></div>' +
      '<div class="mcl-items">' + g.items.map((it) => (
        '<button class="mcl-item' + (it.count ? '' : ' is-zero') + '" type="button" data-mcl-train="1" data-mcl-kind="item" data-mcl-group="' + escapeHtml(g.g) + '" data-mcl-name="' + escapeHtml(it.name) + '"' + (it.count ? '' : ' disabled') +
          ' title="' + (it.count ? '开始练这 ' + it.count + ' 道数学错题' : '暂无错题使用这个错因') + '"><span>' + escapeHtml(it.name) + '</span><b>' + it.count + '</b></button>'
      )).join('') + '</div></div>'
  )).join('');
  const mclQuick = causeStats.quick.map((q) => (
    '<button class="mcl-quick-chip' + (q.count ? '' : ' is-zero') + '" type="button" data-mcl-train="1" data-mcl-kind="quick" data-mcl-name="' + escapeHtml(q.name) + '"' + (q.count ? '' : ' disabled') +
      ' title="' + (q.count ? '开始练这 ' + q.count + ' 道数学错题' : '暂无错题使用这个快捷错因') + '"><span>' + escapeHtml(q.name) + '</span><b>' + q.count + '</b></button>'
  )).join('');
  const mclCustom = causeStats.custom.length
    ? '<div class="mcl-custom"><span class="mcl-label">自定义错因</span><div class="mcl-chips">' + causeStats.custom.map((c) => (
        '<button class="mcl-quick-chip" type="button" data-mcl-train="1" data-mcl-kind="custom" data-mcl-name="' + escapeHtml(c.name) + '" title="开始练这 ' + c.count + ' 道数学错题"><span>' + escapeHtml(c.name) + '</span><b>' + c.count + '</b></button>'
      )).join('') + '</div></div>'
    : '';

  const curveHtml = '<div class="curve-chart">' + readingCurveSvg(rseries, { width: curveWidth, title: '近 14 天阅读每日错题曲线' }) + '</div>' +
    (rseries.total
      ? ''
      : '<div class="curve-empty-note">' + icon('chart', 'sm') + '<span>近 14 天暂无阅读作答记录</span></div>');

  const typeHtml = sp.total
    ? '<div class="hub-type-cols">' +
        '<div class="hub-type-col"><div class="hub-type-head"><b>阅读题型</b><span>' + typeStats.read.total + ' 道</span></div>' +
          typeRowsHtml(typeStats.read.rows, typeStats.read.total, '暂无阅读错题') + '</div>' +
        '<div class="hub-type-col"><div class="hub-type-head"><b>数学题型</b><span>' + typeStats.math.total + ' 道</span></div>' +
          typeRowsHtml(typeStats.math.rows, typeStats.math.total, '暂无数学错题') + '</div>' +
      '</div>'
    : '<div class="mini-empty">暂无数据</div>';

  const causeHtml = causeFlat.length
    ? '<div class="hub-cause-rows">' + causeFlat.slice(0, 8).map((c) => (
        '<div class="hub-cause-row"><div class="hub-cause-top"><span>' + escapeHtml(c.name) + '</span><b>' + c.count + ' 题</b><small>' + (mathCards.length ? Math.round(c.count / mathCards.length * 100) : 0) + '%</small></div>' +
          '<div class="bar accent"><i style="width:' + Math.round(c.count / causeMax * 100) + '%"></i></div></div>'
      )).join('') + '</div>'
    : '<div class="mini-empty">暂无错因数据</div>';

  root.innerHTML =
    '<section class="page hub-view">' +
      (data.storageOk === false
        ? '<div class="banner warn" style="margin-bottom:14px">' + icon('alert') + '<span>浏览器未开放本机存储，练习记录可能无法保存。</span></div>'
        : '') +
      (cards.length === 0
        ? '<div class="banner info" style="margin-bottom:14px">' + icon('info') + '<div>还没有错题，先到错题本录入。</div></div>'
        : '') +
      (activeSess
        ? '<div class="resume-banner" data-home-resume>' +
            '<div class="rb-main"><span class="rb-ic">' + icon('play') + '</span>' +
              '<div><b>上次练习还没做完：' + escapeHtml(activeSess.boardTitle || '练习') + '</b>' +
                '<span class="small muted">已作答 ' + activeAnswered + ' / ' + activeSess.questionIds.length + ' 题</span></div></div>' +
            '<div class="row"><button class="btn primary" type="button" data-home-resume-go>' + icon('play', 'sm') + '<span>继续练习</span></button>' +
              '<button class="btn ghost" type="button" data-home-resume-drop>放弃</button></div>' +
          '</div>'
        : '') +

      '<header class="hub-hero panel">' +
        '<div class="hub-hero-main">' +
          '<div class="hero-date" data-hero-date>' + dateLabel + '</div>' +
          '<h1 data-en-html="' + ({ '夜深了': 'Still up? Let’s', '早上好': 'Good morning — let’s', '中午好': 'Good afternoon — let’s', '下午好': 'Good afternoon — let’s', '晚上好': 'Good evening — let’s' }[greeting()] || 'Hello — let’s') + ' <em>nail today’s questions</em>.">' + greeting() + '，把今天的题<em>刷透</em>。</h1>' +
          '<div class="hero-actions">' +
            (heroStart
              ? '<button class="btn primary lg" type="button" data-start-board="' + heroStart + '">' + icon('play') + '<span>' + (dueIds.length ? '开始今日训练 · ' + dueIds.length + ' 题' : '开始全部错题训练') + '</span></button>'
              : '<a class="btn primary lg" href="#/notebook?new=1">' + icon('edit') + '<span>添加第一道错题</span></a>') +
            '<a class="btn lg" href="#/notebook">' + icon('edit') + '<span>打开错题本</span></a>' +
            '<a class="btn accent lg" href="#/sat">' + icon('sigma') + '<span>数学训练</span></a>' +
          '</div>' +
        '</div>' +
        '<div class="hero-goal">' +
          '<div class="hg-top"><span>今日目标</span><b>' + doneToday + '<small> / ' + goal + ' 题</small></b></div>' +
          '<div class="bar"><i style="width:' + goalPct + '%"></i></div>' +
          '<div class="hg-foot"><span>' + (doneToday >= goal ? '今天的目标已完成' : '再刷 ' + (goal - doneToday) + ' 题就达标') + '</span>' + (settings.showHomeStreak !== false ? '<span class="hg-streak">' + icon('fire', 'sm') + '连续 ' + streak + ' 天</span>' : '') + '</div>' +
        '</div>' +
      '</header>' +

      '<nav class="hub-index" aria-label="首页学习列表">' +
        '<button class="hub-index-item is-read" type="button" data-hub-jump="hub-reading"><span class="hi-num">01</span><span class="hi-main"><b>阅读</b></span><span class="hi-count">' + readCards.length + '</span></button>' +
        '<button class="hub-index-item is-math" type="button" data-hub-jump="hub-math"><span class="hi-num">02</span><span class="hi-main"><b>数学</b></span><span class="hi-count">' + mathCards.length + '</span></button>' +
        '<button class="hub-index-item is-train" type="button" data-hub-jump="hub-training"><span class="hi-num">03</span><span class="hi-main"><b>错题训练</b></span><span class="hi-count">' + dueIds.length + '</span></button>' +
        '<button class="hub-index-item is-dist" type="button" data-hub-jump="hub-analysis"><span class="hi-num">04</span><span class="hi-main"><b>错题分布</b></span><span class="hi-count">' + sp.total + '</span></button>' +
      '</nav>' +

      // ==================== 01 阅读 ====================
      '<section class="hub-section" id="hub-reading" data-hub-section="reading">' +
        sectionHead('01', 'READING', '阅读', '',
          '<a class="btn sm primary" href="#/reading">' + icon('play', 'sm') + '<span>阅读训练</span></a>' +
          '<a class="btn sm" href="#/notebook?mode=read">' + icon('read', 'sm') + '<span>阅读错题本</span></a>' +
          '<a class="btn sm" href="#/notebook?mode=read&amp;new=1">' + icon('edit', 'sm') + '<span>新增阅读错题</span></a>' +
          '<a class="btn sm" href="#/notebook?tab=record">' + icon('video', 'sm') + '<span>录讲解</span></a>') +
        '<div class="hub-module-grid">' +
          readModuleCard('read:skim') +
          readModuleCard('read:grammar') +
          specialCard +
          readModuleCard('read:all') +
        '</div>' +
        '<div class="hub-subblock panel">' +
          '<div class="hub-subhead"><div><h3>阅读错题</h3>' +
            '<span class="hint">' + readCards.length + ' 道 · 已掌握 ' + readMastered.count + ' 道 · 今日待重做 ' + readDue.count + ' 道</span></div>' +
            '<div class="hub-sub-actions"><a href="#/library?mode=read">全部阅读错题 ' + icon('arrowRight', 'sm') + '</a>' +
              '<a href="#/notebook?mode=read">打开阅读错题本</a></div></div>' +
          wrongListHtml(readRecent, ctx, now, {
            limit: 3,
            emptyText: '还没有阅读错题'
          }) +
        '</div>' +
      '</section>' +

      // ==================== 02 数学 ====================
      '<section class="hub-section" id="hub-math" data-hub-section="math">' +
        sectionHead('02', 'MATHEMATICS', '数学', '',
          '<a class="btn sm" href="#/notebook?mode=math">' + icon('wrongBook', 'sm') + '<span>数学错题本</span></a>' +
          '<a class="btn sm primary" href="#/notebook?mode=math&amp;new=1">' + icon('edit', 'sm') + '<span>新增数学错题</span></a>' +
          '<a class="btn sm" href="#/notebook?tab=record">' + icon('video', 'sm') + '<span>录讲解</span></a>') +
        '<div class="hub-math-grid">' +
          '<div class="hub-subblock panel hub-mathbook">' +
            '<div class="hub-subhead"><div><h3>数学错题本</h3>' +
              '<span class="hint">' + mathCards.length + ' 道 · 已掌握 ' + mathMastered.count + ' 道 · 今日待重做 ' + mathDue.count + ' 道</span></div>' +
              '<div class="hub-sub-actions"><a href="#/library?mode=math">全部数学错题 ' + icon('arrowRight', 'sm') + '</a></div></div>' +
            '<div class="hub-mini-stats">' +
              '<div><span>错题总量</span><b>' + mathCards.length + '</b></div>' +
              '<div><span>今日待重做</span><b>' + mathDue.count + '</b></div>' +
              '<div><span>已掌握</span><b>' + mathMastered.count + '</b></div>' +
              '<div><span>掌握率</span><b>' + mathPct + '%</b></div>' +
            '</div>' +
            wrongListHtml(mathRecent, ctx, now, {
              limit: 3,
              emptyText: '还没有数学错题'
            }) +
          '</div>' +
          '<div class="hub-subblock panel hub-cause-lib" data-math-cause-lib>' +
            '<div class="hub-subhead"><div><h3>数学错因库</h3>' +
              '<span class="hint">数学专属 · ' + causeStats.groups.length + ' 类 ' + causeItemCount + ' 项 · 已标 ' + causeStats.labeledCards + ' / ' + mathCards.length + ' 道' + causeSourceLabel + '</span></div>' +
              '<div class="hub-sub-actions">' +
                '<button class="btn sm" type="button" data-mcl-import-xmind title="导入 .xmind 错因导图">' + icon('upload', 'sm') + '<span>导入 XMind</span></button>' +
                '<a class="btn ghost sm" href="#/notebook?mode=math&amp;causes=1">' + icon('edit', 'sm') + '<span>管理错因库</span></a>' +
              '</div></div>' +
            (causeStats.quick.length ? '<div class="mcl-quick"><span class="mcl-label">卡片快捷错因</span><div class="mcl-chips">' + mclQuick + '</div></div>' : '') +
            '<div class="mcl-groups">' + mclGroups + '</div>' +
            mclCustom +
          '</div>' +
        '</div>' +
        '<div class="sat-strip hub-sat">' +
          '<span class="sat-strip-ic">' + icon('sigma') + '</span>' +
          '<div class="sat-strip-main"><b>数学训练</b><span class="small muted">1,245 题 · 27 专项 · 4 单元卷 · 44 题模考</span></div>' +
          '<div class="hub-sat-actions"><a class="btn sm primary" href="#/sat">进入数学训练</a><a class="btn sm" href="#/sat/practice?paper=mock">开始模考</a></div>' +
        '</div>' +
      '</section>' +

      // ==================== 03 错题训练 ====================
      '<section class="hub-section" id="hub-training" data-hub-section="training">' +
        sectionHead('03', 'WRONG-QUESTION TRAINING', '错题训练', '',
          '<a class="btn sm" href="#/drill">' + icon('drill', 'sm') + '<span>进入完整错题训练</span></a>') +
        '<div class="hub-train-grid">' +
          subjectTrainPanel('math', ctx, now) +
          subjectTrainPanel('read', ctx, now) +
        '</div>' +
      '</section>' +

      // ==================== 04 错题分布 ====================
      '<section class="hub-section" id="hub-analysis" data-hub-section="analysis">' +
        sectionHead('04', 'WRONG-QUESTION DISTRIBUTION', '错题分布', '',
          '<a class="btn sm" href="#/analytics">' + icon('chart', 'sm') + '<span>打开完整错题分析</span></a>') +
        '<div class="hub-dist-grid">' +
          '<section class="panel hub-dist-ratio">' +
            '<div class="panel-head"><div><h2>错题比例</h2><span class="hint">共 ' + sp.total + ' 道 · 数学与阅读</span></div></div>' +
            '<div class="panel-body">' +
              (sp.total
                ? '<div class="hub-ratio-nums">' +
                    '<div class="is-read"><span>阅读</span><b>' + sp.readPct + '<small>%</small></b><em>' + sp.read + ' 道</em></div>' +
                    '<div class="is-math"><span>数学</span><b>' + sp.mathPct + '<small>%</small></b><em>' + sp.math + ' 道</em></div>' +
                  '</div>' +
                  '<div class="stack-bar" role="img" aria-label="阅读 ' + sp.read + ' 道占 ' + sp.readPct + '%，数学 ' + sp.math + ' 道占 ' + sp.mathPct + '%">' +
                    (sp.readPct ? '<span class="stack-read" style="width:' + sp.readPct + '%"></span>' : '') +
                    (sp.mathPct ? '<span class="stack-math" style="width:' + sp.mathPct + '%"></span>' : '') +
                  '</div>' +
                  '<div class="hub-status-list">' +
                    [['未练习', ss.new, ss.newPct, 'gray'], ['又错了', ss.wrong, ss.wrongPct, 'red'], ['待复习', ss.due, ss.duePct, 'amber'], ['已掌握', ss.mastered, ss.masteredPct, 'green']].map(([label, val, pct, tone]) =>
                      '<div class="hub-status-row"><span class="hs-dot ' + tone + '"></span><span class="hs-name">' + label + '</span>' +
                        '<div class="bar ' + (tone === 'green' ? 'green' : tone === 'red' ? 'red' : tone === 'amber' ? 'amber' : '') + '"><i style="width:' + pct + '%"></i></div>' +
                        '<b>' + val + '</b><small>' + pct + '%</small></div>'
                    ).join('') +
                  '</div>'
                : '<div class="mini-empty">还没有错题</div>') +
            '</div>' +
          '</section>' +

          '<section class="panel hub-dist-curve">' +
            '<div class="panel-head"><div><h2>阅读每天平均错题</h2><span class="hint">近 14 天 · 蓝线每日 · 虚线日均</span></div></div>' +
            '<div class="panel-body">' +
              '<div class="curve-stats">' +
                '<div><span>累计阅读错题</span><b>' + rseries.total + '<small>道</small></b></div>' +
                '<div><span>日均错题</span><b>' + rseries.avg.toFixed(1) + '<small>道/天</small></b></div>' +
                '<div><span>有作答天数</span><b>' + rseries.activeDays + '<small>天</small></b></div>' +
                '<div><span>单日最高</span><b>' + rseries.max + '<small>道</small></b></div>' +
              '</div>' +
              curveHtml +
            '</div>' +
          '</section>' +

          '<section class="panel hub-dist-type">' +
            '<div class="panel-head"><div><h2>题型分布</h2></div>' +
              '<a class="btn ghost sm" href="#/special?group=domain">题型专项 ' + icon('arrowRight', 'sm') + '</a></div>' +
            '<div class="panel-body">' + typeHtml + '</div>' +
          '</section>' +

          '<section class="panel hub-dist-cause">' +
            '<div class="panel-head"><div><h2>错因分布</h2><span class="hint">仅数学</span></div>' +
              '<a class="btn ghost sm" href="#/notebook?mode=math&amp;causes=1">错因库 ' + icon('arrowRight', 'sm') + '</a></div>' +
            '<div class="panel-body">' + causeHtml +
              '<div class="hub-dist-foot"><span>已标注错因 <b>' + causeStats.labeledCards + '</b> / ' + mathCards.length + ' 道数学错题</span>' +
                '<a href="#/analytics">查看完整错题分析 ' + icon('arrowRight', 'sm') + '</a></div>' +
            '</div>' +
          '</section>' +
        '</div>' +
      '</section>' +
    '</section>';

  bindBoardCards(root, ctx);
  bindReadingSpecialTriggers(root, ctx);
  root.querySelectorAll('[data-start-card]').forEach((el) => {
    el.addEventListener('click', () => ctx.startCard(el.getAttribute('data-start-card')));
  });
  root.querySelectorAll('[data-open-card]').forEach((el) => {
    el.addEventListener('click', () => ctx.openCardModal(el.getAttribute('data-open-card')));
  });

  // 数学错因库：导入 XMind（首页直接换库，旧版错因库面板里也有入口）
  const mclImportBtn = root.querySelector('[data-mcl-import-xmind]');
  if (mclImportBtn) {
    mclImportBtn.addEventListener('click', () => {
      const api = window.CUOTI_XMIND;
      if (!api || typeof api.open !== 'function') {
        toast('XMind 导入脚本还没加载好，请刷新页面后再试');
        return;
      }
      api.open({
        source: 'home',
        onDone(meta) {
          if (meta && meta.message) toast(meta.message);
          if (typeof ctx.rerender === 'function') ctx.rerender();
        },
        onError() { toast('无法打开文件选择器，请再点一次'); }
      });
    });
  }

  // 数学错因库：点击已标注错因 → 只用数学错题开一组专项
  root.querySelectorAll('[data-mcl-train]').forEach((el) => {
    el.addEventListener('click', () => {
      const kind = el.getAttribute('data-mcl-kind');
      const name = el.getAttribute('data-mcl-name') || '';
      const groupName = el.getAttribute('data-mcl-group') || '';
      let stat = null;
      if (kind === 'item') {
        const g = causeStats.groups.find((x) => x.g === groupName);
        stat = g ? g.items.find((it) => it.name === name) : null;
      } else if (kind === 'quick') {
        stat = causeStats.quick.find((q) => q.name === name);
      } else if (kind === 'custom') {
        stat = causeStats.custom.find((c) => c.name === name);
      }
      if (!stat || !stat.cardIds || !stat.cardIds.length) { toast('这个错因还没有对应数学错题'); return; }
      ctx.startCustom(stat.cardIds, '数学错因 · ' + (kind === 'item' ? groupName + '·' + name : name), '来自数学错题本错因库');
    });
  });

  root.querySelectorAll('[data-hub-jump]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.getAttribute('data-hub-jump'));
      if (!target) return;
      const reduce = ctx.settings && ctx.settings.reduceMotion;
      try { target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' }); }
      catch (e) { target.scrollIntoView(); }
    });
  });

  const resumeGo = root.querySelector('[data-home-resume-go]');
  if (resumeGo) resumeGo.addEventListener('click', () => ctx.resumeActiveSession());
  if (root._homeClock) { clearInterval(root._homeClock); root._homeClock = null; }
  root._homeClock = setInterval(() => {
    const dateEl = root.querySelector('.hub-view [data-hero-date]');
    if (!dateEl) { clearInterval(root._homeClock); root._homeClock = null; return; }
    dateEl.textContent = heroDateLabel(new Date());
  }, 30000);

  const resumeDrop = root.querySelector('[data-home-resume-drop]');
  if (resumeDrop) resumeDrop.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: '放弃上次练习？',
      message: '当前未提交的作答记录会被丢弃，已经交卷的练习不受影响。',
      confirmText: '放弃练习',
      danger: true
    });
    if (!ok) return;
    ctx.dropActiveSession();
    toast('已放弃上次练习');
    renderHome(root, ctx);
  });
}
