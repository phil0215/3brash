// 三把刷 · 首页（按「阅读 → 数学 → 错题训练 → 错题分布」编排）
import {
  escapeHtml, fmtRelative, dayKey, getCardProgress, cardStatus,
  statusLabel, computeStreak, recordAnswered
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

function statusChip(st) {
  const tone = st === 'mastered' ? 'green' : st === 'wrong' ? 'red' : st === 'new' ? 'gray' : 'amber';
  return '<span class="chip ' + tone + '">' + statusLabel(st) + '</span>';
}

function sectionHead(num, kicker, title, desc, actions) {
  return '<div class="hub-sec-head">' +
    '<div class="hub-sec-title"><span class="hub-sec-num">' + num + '</span>' +
      '<div><div class="eyebrow">' + kicker + '</div><h2>' + title + '</h2><p class="hub-sec-sub">' + desc + '</p></div></div>' +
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
  const sub = isRead ? '略读、语法、专项与阅读训练都在这一科里，按状态直接开局。' : '按数学错题本的状态开练，错因库只作用于数学错题。';
  const addHref = '#/notebook?mode=' + mode + '&new=1';
  const nbHref = '#/notebook?mode=' + mode;
  return '<section class="panel hub-train-panel ' + (isRead ? 'is-read' : 'is-math') + '" data-train-subject="' + mode + '">' +
    '<div class="htp-head"><span class="htp-ic tone-' + (isRead ? 'blue' : 'ink') + '">' + icon(isRead ? 'read' : 'function') + '</span>' +
      '<div><h3>' + title + '</h3><p>' + sub + '</p></div>' +
      '<span class="chip ' + (all.count ? 'gray' : 'red') + '">' + all.count + ' 道</span></div>' +
    '<div class="htp-stats">' +
      '<div><span>今日待重做</span><b>' + due.count + '</b></div>' +
      '<div><span>又错了</span><b>' + wrong.count + '</b></div>' +
      '<div><span>从未练习</span><b>' + fresh.count + '</b></div>' +
      '<div><span>已掌握</span><b>' + mastered.count + '</b></div>' +
    '</div>' +
    '<div class="htp-progress"><div class="bar ' + (isRead ? 'blue' : '') + '"><i style="width:' + pct + '%"></i></div>' +
      '<span>掌握率 ' + pct + '%</span></div>' +
    '<div class="htp-actions">' +
      '<button class="btn primary" type="button" data-start-board="' + escapeHtml(primary.id) + '"' + (all.count ? '' : ' disabled') + '>' +
        icon('play', 'sm') + '<span>' + primaryLabel + (all.count && due.count ? ' ' + due.count + ' 题' : '') + '</span></button>' +
      '<button class="btn sm" type="button" data-start-board="' + escapeHtml(wrong.id) + '"' + (wrong.count ? '' : ' disabled') + '>又错了 ' + wrong.count + '</button>' +
      '<button class="btn sm" type="button" data-start-board="' + escapeHtml(fresh.id) + '"' + (fresh.count ? '' : ' disabled') + '>从未练习 ' + fresh.count + '</button>' +
      '<button class="btn sm" type="button" data-start-board="' + escapeHtml(all.id) + '"' + (all.count ? '' : ' disabled') + '>全部 ' + all.count + '</button>' +
      (isRead ? '<button class="btn sm ghost" type="button" data-open-read-special>' + icon('focus', 'sm') + '<span>专项训练</span></button>' : '') +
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
  const todayRecs = history.filter((r) => r && dayKey(r.finishedAt) === todayKey);
  const doneToday = todayRecs.reduce((a, r) => a + recordAnswered(r), 0);
  const goal = Math.max(1, Number(settings.dailyGoal) || 10);
  const doneClamped = Math.min(doneToday, goal);
  const R = 52;
  const C = 2 * Math.PI * R;
  const ringDash = (doneClamped / goal) * C;
  const streak = computeStreak(history, now);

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
    '<span class="bc-sub">按题型：略读 / 语法 / 词汇 / 细节 / 综合</span>' +
    '<span class="bc-foot"><span class="bc-progress"><span class="bar"><i style="width:' + readPct + '%"></i></span>' +
      '<span class="bc-progress-label">5 类题型 · 点开选择</span></span><span class="bc-go">' + icon('arrowRight', 'sm') + '</span></span>' +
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
      : '<div class="curve-empty-note">' + icon('chart', 'sm') + '<span>近 14 天还没有阅读作答记录；完成阅读训练后，这里会自动画出每天的错题曲线。</span></div>');

  const typeHtml = sp.total
    ? '<div class="hub-type-cols">' +
        '<div class="hub-type-col"><div class="hub-type-head"><b>阅读题型</b><span>' + typeStats.read.total + ' 道</span></div>' +
          typeRowsHtml(typeStats.read.rows, typeStats.read.total, '还没有阅读错题。') + '</div>' +
        '<div class="hub-type-col"><div class="hub-type-head"><b>数学题型</b><span>' + typeStats.math.total + ' 道</span></div>' +
          typeRowsHtml(typeStats.math.rows, typeStats.math.total, '还没有数学错题。') + '</div>' +
      '</div>'
    : '<div class="mini-empty">收录错题后，这里会按阅读题型和数学题型分别统计占比。</div>';

  const causeHtml = causeFlat.length
    ? '<div class="hub-cause-rows">' + causeFlat.slice(0, 8).map((c) => (
        '<div class="hub-cause-row"><div class="hub-cause-top"><span>' + escapeHtml(c.name) + '</span><b>' + c.count + ' 题</b><small>' + (mathCards.length ? Math.round(c.count / mathCards.length * 100) : 0) + '%</small></div>' +
          '<div class="bar accent"><i style="width:' + Math.round(c.count / causeMax * 100) + '%"></i></div></div>'
      )).join('') + '</div>'
    : '<div class="mini-empty">数学错题还没有标记错因。在数学错题本里勾选错因后，这里会按错因库统计分布。</div>';

  root.innerHTML =
    '<section class="page hub-view">' +
      (data.storageOk === false
        ? '<div class="banner warn" style="margin-bottom:14px">' + icon('alert') + '<span>当前浏览器没有开放本机存储，练习记录可能无法保存。请换用 Chrome / Edge / Safari 正常窗口打开。</span></div>'
        : '') +
      (cards.length === 0
        ? '<div class="banner info" style="margin-bottom:14px">' + icon('info') + '<div><b>还没有读到错题。</b> 三把刷会自动读取「错题本」里的题目；先到错题本录入数学或阅读错题，首页的阅读训练、数学错题本和错题分布就会自动填满。</div></div>'
        : '') +
      (activeSess
        ? '<div class="resume-banner" data-home-resume>' +
            '<div class="rb-main"><span class="rb-ic">' + icon('play') + '</span>' +
              '<div><b>上次练习还没做完：' + escapeHtml(activeSess.boardTitle || '练习') + '</b>' +
                '<span class="small muted">已作答 ' + activeAnswered + ' / ' + activeSess.questionIds.length + ' 题 · 自动保存</span></div></div>' +
            '<div class="row"><button class="btn primary" type="button" data-home-resume-go>' + icon('play', 'sm') + '<span>继续练习</span></button>' +
              '<button class="btn ghost" type="button" data-home-resume-drop>放弃</button></div>' +
          '</div>'
        : '') +

      '<header class="hub-hero panel">' +
        '<div class="hub-hero-main">' +
          '<div class="eyebrow">三把刷 · STUDY MAP · ' + new Date(now).getFullYear() + ' 年 ' + (new Date(now).getMonth() + 1) + ' 月 ' + new Date(now).getDate() + ' 日</div>' +
          '<h1>' + greeting() + '，按顺序把今天的学习<em>刷透</em>。</h1>' +
          '<p class="lede">阅读 → 数学 → 错题训练 → 错题分布：阅读卷子与训练置顶，数学错题本带着专属错因库；两科分开练，每天的数据自动汇总。</p>' +
          '<div class="hero-actions">' +
            '<button class="btn primary lg" type="button" data-start-board="due"' + (dueIds.length ? '' : ' disabled') + '>' + icon('play') + '<span>开始今日训练' + (dueIds.length ? ' ' + dueIds.length + ' 题' : '') + '</span></button>' +
            '<a class="btn lg" href="#/notebook">' + icon('edit') + '<span>打开错题本</span></a>' +
            '<a class="btn accent lg" href="#/sat">' + icon('target') + '<span>SAT 数学</span></a>' +
          '</div>' +
        '</div>' +
        '<div class="hero-ring">' +
          '<div class="ring-wrap">' +
            '<svg width="128" height="128" viewBox="0 0 128 128" aria-hidden="true">' +
              '<circle cx="64" cy="64" r="52" fill="none" stroke="var(--surface-3)" stroke-width="12"/>' +
              '<circle cx="64" cy="64" r="52" fill="none" stroke="var(--accent)" stroke-width="12" stroke-linecap="round" stroke-dasharray="' + ringDash + ' ' + (C - ringDash) + '" transform="rotate(-90 64 64)"/>' +
            '</svg>' +
            '<div class="ring-center"><b>' + doneToday + '<small>/' + goal + '</small></b><span>今日题量</span></div>' +
          '</div>' +
          '<div class="ring-caption">' + (doneToday >= goal ? '今日目标已完成，保持节奏。' : '再完成 ' + (goal - doneToday) + ' 题达成目标 · 连续 ' + streak + ' 天') + '</div>' +
        '</div>' +
      '</header>' +

      '<nav class="hub-index" aria-label="首页学习列表">' +
        '<button class="hub-index-item is-read" type="button" data-hub-jump="hub-reading"><span class="hi-num">01</span><span class="hi-main"><b>阅读</b><small>略读 · 语法 · 专项训练 · 阅读训练 · 阅读错题</small></span><span class="hi-count">' + readCards.length + '</span></button>' +
        '<button class="hub-index-item is-math" type="button" data-hub-jump="hub-math"><span class="hi-num">02</span><span class="hi-main"><b>数学</b><small>数学错题本 · 数学错因库 · SAT 数学</small></span><span class="hi-count">' + mathCards.length + '</span></button>' +
        '<button class="hub-index-item is-train" type="button" data-hub-jump="hub-training"><span class="hi-num">03</span><span class="hi-main"><b>错题训练</b><small>数学、阅读分两部分直接开局</small></span><span class="hi-count">' + dueIds.length + '</span></button>' +
        '<button class="hub-index-item is-dist" type="button" data-hub-jump="hub-analysis"><span class="hi-num">04</span><span class="hi-main"><b>错题分布</b><small>比例 · 阅读每日错题曲线 · 题型 · 错因</small></span><span class="hi-count">' + sp.total + '</span></button>' +
      '</nav>' +

      // ==================== 01 阅读 ====================
      '<section class="hub-section" id="hub-reading" data-hub-section="reading">' +
        sectionHead('01', 'READING', '阅读',
          '阅读卷子与训练都在这一段：先做略读、语法、专项训练或阅读训练，下面接阅读错题（沿用原本的错题模板）。',
          '<a class="btn sm" href="#/notebook?mode=read">' + icon('read', 'sm') + '<span>阅读错题本</span></a>' +
          '<a class="btn sm primary" href="#/notebook?mode=read&amp;new=1">' + icon('edit', 'sm') + '<span>新增阅读错题</span></a>' +
          '<a class="btn sm" href="#/notebook?tab=record">' + icon('video', 'sm') + '<span>录讲解</span></a>') +
        '<div class="hub-module-grid">' +
          readModuleCard('read:skim') +
          readModuleCard('read:grammar') +
          specialCard +
          readModuleCard('read:all') +
        '</div>' +
        '<div class="hub-subblock panel">' +
          '<div class="hub-subhead"><div><h3>阅读错题</h3>' +
            '<span class="hint">' + readCards.length + ' 道 · 已掌握 ' + readMastered.count + ' 道（' + readPct + '%）· 今日待重做 ' + readDue.count + ' 道</span></div>' +
            '<div class="hub-sub-actions"><a href="#/library?mode=read">全部阅读错题 ' + icon('arrowRight', 'sm') + '</a>' +
              '<a href="#/notebook?mode=read">打开阅读错题本</a></div></div>' +
          wrongListHtml(readRecent, ctx, now, {
            limit: 3,
            emptyText: '还没有阅读错题。点右上角「新增阅读错题」或打开阅读错题本，用原本的错题模板录入后，这一块就会显示题目、题型和掌握状态；复习时也可以点「录讲解」边写边讲录成视频。'
          }) +
        '</div>' +
      '</section>' +

      // ==================== 02 数学 ====================
      '<section class="hub-section" id="hub-math" data-hub-section="math">' +
        sectionHead('02', 'MATHEMATICS', '数学',
          '数学错题本只使用数学自己的错因库（' + causeStats.groups.length + ' 类 ' + causeItemCount + ' 项）；上面是错题本，下面旁边就是错因库，再往下接 SAT 数学题库。',
          '<a class="btn sm" href="#/notebook?mode=math">' + icon('function', 'sm') + '<span>数学错题本</span></a>' +
          '<a class="btn sm primary" href="#/notebook?mode=math&amp;new=1">' + icon('edit', 'sm') + '<span>新增数学错题</span></a>' +
          '<a class="btn sm" href="#/notebook?tab=record">' + icon('video', 'sm') + '<span>录讲解</span></a>') +
        '<div class="hub-math-grid">' +
          '<div class="hub-subblock panel hub-mathbook">' +
            '<div class="hub-subhead"><div><h3>数学错题本</h3>' +
              '<span class="hint">' + mathCards.length + ' 道 · 已掌握 ' + mathMastered.count + ' 道（' + mathPct + '%）· 今日待重做 ' + mathDue.count + ' 道</span></div>' +
              '<div class="hub-sub-actions"><a href="#/library?mode=math">全部数学错题 ' + icon('arrowRight', 'sm') + '</a></div></div>' +
            '<div class="hub-mini-stats">' +
              '<div><span>错题总量</span><b>' + mathCards.length + '</b></div>' +
              '<div><span>今日待重做</span><b>' + mathDue.count + '</b></div>' +
              '<div><span>已掌握</span><b>' + mathMastered.count + '</b></div>' +
              '<div><span>掌握率</span><b>' + mathPct + '%</b></div>' +
            '</div>' +
            wrongListHtml(mathRecent, ctx, now, {
              limit: 3,
              emptyText: '还没有数学错题。点右上角「新增数学错题」打开数学错题本，录入后会自动按数学错因库统计；也可以点「录讲解」直接录视频讲解。'
            }) +
          '</div>' +
          '<div class="hub-subblock panel hub-cause-lib" data-math-cause-lib>' +
            '<div class="hub-subhead"><div><h3>数学错因库</h3>' +
              '<span class="hint">数学错题本专属 · ' + causeStats.groups.length + ' 类 ' + causeItemCount + ' 项 · 已标 ' + causeStats.labeledCards + ' / ' + mathCards.length + ' 道' + causeSourceLabel + '</span></div>' +
              '<div class="hub-sub-actions">' +
                '<button class="btn sm" type="button" data-mcl-import-xmind title="导入 .xmind 错因导图">' + icon('upload', 'sm') + '<span>导入 XMind</span></button>' +
                '<a class="btn ghost sm" href="#/notebook?mode=math&amp;causes=1">' + icon('edit', 'sm') + '<span>管理错因库</span></a>' +
              '</div></div>' +
            (causeStats.quick.length ? '<div class="mcl-quick"><span class="mcl-label">卡片快捷错因</span><div class="mcl-chips">' + mclQuick + '</div></div>' : '') +
            '<div class="mcl-groups">' + mclGroups + '</div>' +
            mclCustom +
            '<div class="mcl-tip">' + icon('info', 'sm') + '<span>点任意已标注的错因，直接开始练这类数学错题；阅读错题不套用这套错因库。</span></div>' +
          '</div>' +
        '</div>' +
        '<div class="sat-strip hub-sat">' +
          '<span class="sat-strip-ic">' + icon('target') + '</span>' +
          '<div class="sat-strip-main"><b>SAT 数学 · 题库、专项训练与模考卷</b><span class="small muted">1,245 道题 · 27 个专项 · 4 套单元卷 · 44 题全真模考（2 模块 × 35 分钟）</span></div>' +
          '<div class="hub-sat-actions"><a class="btn sm primary" href="#/sat">进入 SAT 数学</a><a class="btn sm" href="#/sat/practice?paper=mock">开始模考</a></div>' +
        '</div>' +
      '</section>' +

      // ==================== 03 错题训练 ====================
      '<section class="hub-section" id="hub-training" data-hub-section="training">' +
        sectionHead('03', 'WRONG-QUESTION TRAINING', '错题训练',
          '错题训练分成数学和阅读两部分：各自有今日待重做、又错了、从未练习和全部入口，互不串科。',
          '<a class="btn sm" href="#/drill">' + icon('drill', 'sm') + '<span>进入完整错题训练</span></a>') +
        '<div class="hub-train-grid">' +
          subjectTrainPanel('math', ctx, now) +
          subjectTrainPanel('read', ctx, now) +
        '</div>' +
      '</section>' +

      // ==================== 04 错题分布 ====================
      '<section class="hub-section" id="hub-analysis" data-hub-section="analysis">' +
        sectionHead('04', 'WRONG-QUESTION DISTRIBUTION', '错题分布',
          '先看数学 / 阅读比例与状态，再看阅读每天平均错题曲线，最后看题型分布和数学错因分布。',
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
                : '<div class="mini-empty">还没有错题。收录数学或阅读错题后，这里会显示两科占比与掌握状态比例。</div>') +
            '</div>' +
          '</section>' +

          '<section class="panel hub-dist-curve">' +
            '<div class="panel-head"><div><h2>阅读每天平均错题</h2><span class="hint">近 14 天 · 蓝线为每日阅读错题数，虚线为日均</span></div></div>' +
            '<div class="panel-body">' +
              '<div class="curve-stats">' +
                '<div><span>累计阅读错题</span><b>' + rseries.total + '<small>道</small></b></div>' +
                '<div><span>日均错题</span><b>' + rseries.avg.toFixed(1) + '<small>道/天</small></b></div>' +
                '<div><span>有作答天数</span><b>' + rseries.activeDays + '<small>天</small></b></div>' +
                '<div><span>单日最高</span><b>' + rseries.max + '<small>道</small></b></div>' +
              '</div>' +
              curveHtml +
              '<div class="curve-foot">统计口径：阅读练习结果中判错的题数；没有练习的日期按 0 计入日均。</div>' +
            '</div>' +
          '</section>' +

          '<section class="panel hub-dist-type">' +
            '<div class="panel-head"><div><h2>题型分布</h2><span class="hint">阅读按题型 · 数学按知识模块</span></div>' +
              '<a class="btn ghost sm" href="#/special?group=domain">题型专项 ' + icon('arrowRight', 'sm') + '</a></div>' +
            '<div class="panel-body">' + typeHtml + '</div>' +
          '</section>' +

          '<section class="panel hub-dist-cause">' +
            '<div class="panel-head"><div><h2>错因分布</h2><span class="hint">来自数学错因库 · 仅统计数学错题</span></div>' +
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
