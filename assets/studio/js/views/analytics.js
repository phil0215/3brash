// 三把刷 · 错题分析（学习报告）
import {
  escapeHtml, dayKey, DAY, fmtDateTime, fmtDuration, summarizeCards,
  getCardProgress, cardStatus, computeStreak, recordAccuracy, recordAnswered, loadStudyHistory, STREAK_RULE_TEXT
} from '../store.js';
import { cardPointKey } from '../points.js';
import { icon } from '../icons.js';
import { emptyBlock, simpleDonut, downloadText, toast } from '../ui.js';
import { buildMathCauseStats, flatCauseStats } from '../mathcauses.js';
import { readingDailySeries, readingCurveSvg, questionTypeStats, subjectSplit, statusSplit } from '../insights.js';

function rangeHistory(history, range, now) {
  // 与下方按自然日分桶的活动图对齐：今天 + 前 range-1 天，而不是滚动的 range×24 小时
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (range - 1));
  const from = start.getTime();
  return history.filter((r) => r && r.finishedAt && r.finishedAt >= from && r.finishedAt <= now);
}

function activityBuckets(history, range, now) {
  const out = [];
  const base = new Date(now);
  base.setHours(0, 0, 0, 0);
  const labels = ['日', '一', '二', '三', '四', '五', '六'];
  for (let i = range - 1; i >= 0; i--) {
    const d = new Date(base.getTime() - i * DAY);
    const key = dayKey(d.getTime());
    const recs = history.filter((r) => r && r.finishedAt && r.finishedAt <= now && dayKey(r.finishedAt) === key);
    const total = recs.reduce((a, r) => a + recordAnswered(r), 0);
    const correct = recs.reduce((a, r) => a + (r.correct || 0), 0);
    const minutes = Math.round(recs.reduce((a, r) => a + (r.durationMs || 0), 0) / 60000);
    out.push({
      key, total, correct, minutes, sessions: recs.length,
      label: range <= 7 ? (i === 0 ? '今天' : '周' + labels[d.getDay()]) : ((d.getMonth() + 1) + '/' + d.getDate()),
      showLabel: range <= 7 || i % Math.ceil(range / 8) === 0 || i === 0,
      dayNum: d.getDate()
    });
  }
  return out;
}

export function renderAnalytics(root, ctx) {
  const { data, progress, settings, history, state, boardDefs } = ctx;
  const now = Date.now();
  const range = Number(state.analyticsRange) || Number(settings.analyticsRange) || 30;
  // 学习报告口径：错题训练（主历史，带逐题结果）+ 数学训练/全真模考 + 阅读训练；
  // 侧栏 / 首页 / 复习计划 / 本页的今日题量、连续打卡、活跃天数、学习时长都用同一份全站记录。
  let studyHistory = history;
  try { studyHistory = loadStudyHistory(); } catch (e) { /* 读取失败沿用主历史 */ }
  const rh = rangeHistory(studyHistory, range, now);
  const rhMain = rangeHistory(history, range, now);
  const mainIds = new Set((history || []).map((h) => h && h.id).filter(Boolean));
  const cards = data.cards || [];
  const cardMap = new Map(cards.map((c) => [c.id, c]));
  const summary = summarizeCards(cards, progress, now);
  const graded = rh.reduce((a, r) => a + (r.correct || 0) + (r.wrong || 0) + (r.pending || 0), 0);
  const correct = rh.reduce((a, r) => a + (r.correct || 0), 0);
  const accuracy = graded ? Math.round((correct / graded) * 100) : null;
  const studyMs = rh.reduce((a, r) => a + (r.durationMs || 0), 0);
  const streak = computeStreak(studyHistory, now);
  const practiced = cards.filter((c) => { const p = progress.cards[c.id]; return p && p.attempts; }).length;
  const masteryPct = summary.total ? Math.round((summary.mastered / summary.total) * 100) : 0;
  const practicedPct = summary.total ? Math.round((practiced / summary.total) * 100) : 0;

  // activity
  const buckets = activityBuckets(studyHistory, range, now);
  const bMax = Math.max(1, ...buckets.map((b) => b.total));
  const activeDays = buckets.filter((b) => b.total > 0).length;
  const actTotal = buckets.reduce((a, b) => a + b.total, 0);

  // mastery donut
  const segs = [
    { label: '已掌握', value: summary.mastered, color: 'var(--green)' },
    { label: '待复习', value: summary.due || 0, color: 'var(--amber)' },
    { label: '又错了', value: summary.wrong, color: 'var(--red)' },
    { label: '未练习', value: summary.new, color: 'var(--faint)' }
  ];
  const donut = simpleDonut(segs, { size: 160, radius: 58, width: 18, centerTop: summary.total, centerBottom: '总错题' });

  // Cause distribution + accuracy（错因库属于数学错题本，只统计数学错题）
  const causeMap = new Map();
  cards.filter((c) => c.mode !== 'read').forEach((c) => (c.reasons || []).forEach((r) => {
    if (!causeMap.has(r)) causeMap.set(r, { name: r, count: 0, correct: 0, wrong: 0, pending: 0 });
    causeMap.get(r).count++;
  }));
  rhMain.forEach((r) => (r.results || []).forEach((res) => {
    if (res.grade !== 'correct' && res.grade !== 'wrong' && res.grade !== 'pending') return;
    const c = cardMap.get(res.cardId);
    if (!c || c.mode === 'read') return;
    (c.reasons || []).forEach((name) => {
      if (!causeMap.has(name)) causeMap.set(name, { name, count: 0, correct: 0, wrong: 0, pending: 0 });
      const m = causeMap.get(name);
      if (res.grade === 'correct') m.correct++;
      else if (res.grade === 'wrong') m.wrong++;
      else m.pending++;
    });
  }));
  const causes = Array.from(causeMap.values()).sort((a, b) => b.count - a.count).slice(0, 8);
  const causeMax = Math.max(1, ...causes.map((c) => c.count));

  // Weak points
  const pointMap = new Map();
  cards.forEach((c) => {
    // 数学取 point、阅读取考点翻译 trans；两者都没有才归到「未标注考点」。
    // 分组键必须与「考点专项」一致（cardPointKey），否则同一考点在两页显示不同名字。
    const p = cardPointKey(c) || '未标注考点';
    if (!pointMap.has(p)) pointMap.set(p, { point: p, cards: [], mastered: 0, attempts: 0, correct: 0, wrong: 0 });
    const g = pointMap.get(p);
    g.cards.push(c);
    const cp = getCardProgress(progress, c.id);
    if (cardStatus(cp, now) === 'mastered') g.mastered++;
    if (cp) { g.attempts += cp.attempts || 0; g.correct += cp.correct || 0; g.wrong += cp.wrong || 0; }
  });
  const points = Array.from(pointMap.values()).map((g) => Object.assign({}, g, {
    mastery: Math.round((g.mastered / g.cards.length) * 100),
    acc: (g.correct + g.wrong) ? Math.round((g.correct / (g.correct + g.wrong)) * 100) : null
  })).sort((a, b) => {
    if (a.mastery !== b.mastery) return a.mastery - b.mastery;
    if ((a.acc == null ? 101 : a.acc) !== (b.acc == null ? 101 : b.acc)) return (a.acc == null ? 101 : a.acc) - (b.acc == null ? 101 : b.acc);
    return b.cards.length - a.cards.length;
  }).slice(0, 8);

  // Subject split
  const subj = (mode) => {
    const list = cards.filter((c) => (mode === 'read' ? c.mode === 'read' : c.mode !== 'read'));
    let mastered = 0;
    list.forEach((c) => { if (cardStatus(getCardProgress(progress, c.id), now) === 'mastered') mastered++; });
    const res = rh.flatMap((r) => r.results || []).filter((x) => (mode === 'read' ? x.mode === 'read' : x.mode !== 'read'));
    const cg = res.filter((x) => x.grade === 'correct').length;
    const wg = res.filter((x) => x.grade === 'wrong' || x.grade === 'pending').length;
    return { total: list.length, mastered, mastery: list.length ? Math.round((mastered / list.length) * 100) : 0, acc: (cg + wg) ? Math.round((cg / (cg + wg)) * 100) : null, attempts: cg + wg };
  };
  const mathS = subj('math');
  const readS = subj('read');

  // 错题分布：两科比例、阅读每日错题曲线、题型分布、数学错因分布
  const subjectSp = subjectSplit(cards);
  const statusSp = statusSplit(cards, progress, now);
  const curveDays = Math.min(30, range);
  const readCurve = readingDailySeries(history, curveDays, now);
  const curveWidth = Math.max(280, Math.min(920, Math.round((root.clientWidth || 960) - 68)));
  const distTypes = questionTypeStats(cards);
  const mathCauseStats = buildMathCauseStats(cards);
  const mathCauseFlat = flatCauseStats(mathCauseStats).slice(0, 10);
  const mathCauseMax = Math.max(1, ...mathCauseFlat.map((c) => c.count));

  // Insights：诊断句含 <b> 动态数值，拆成多个文本节点后词典无法整句翻译；
  // 同时生成中文 HTML 与英文 HTML，通过 data-en-html 在切换语言时瞬时替换。
  const attrEn = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  const insights = [];
  const pushInsight = (ic, tone, text, en) => insights.push({ ic, tone, text, en });
  const dueCount = boardDefs.byId.get('due') ? boardDefs.byId.get('due').count : 0;
  if (dueCount) pushInsight('clock', 'amber',
    '今日待重做队列还有 <b>' + dueCount + '</b> 道题，先清队列再开新题。',
    'Today’s redo queue has <b>' + dueCount + '</b> questions — clear it before starting new ones.');
  if (summary.wrong) pushInsight('alert', 'red',
    '有 <b>' + summary.wrong + '</b> 道题最近一次重做仍出错，明天会回到重做队列，先看解析再练一遍。',
    '<b>' + summary.wrong + '</b> questions were still wrong on the last retry — they’ll return to tomorrow’s queue. Review the explanations, then try again.');
  const topCause = causes.find((c) => c.count > 0);
  const topCauseAnswered = topCause ? topCause.correct + topCause.wrong + topCause.pending : 0;
  if (topCause) {
    const causeName = escapeHtml(topCause.name);
    const causePct = topCauseAnswered ? Math.round((topCause.correct / topCauseAnswered) * 100) : 0;
    const zhTail = topCauseAnswered
      ? '，重做正确率 ' + causePct + '%' + (topCause.pending ? '（含 ' + topCause.pending + ' 题待自评）' : '') + '。'
      : '，建议开一组错因专项。';
    const enTail = topCauseAnswered
      ? ', retry accuracy ' + causePct + '%' + (topCause.pending ? ' (' + topCause.pending + ' awaiting self-check)' : '') + '.'
      : ' — try a focused cause drill.';
    pushInsight('tag', 'violet',
      '出现最多的错因是「<b>' + causeName + '</b>」（' + topCause.count + ' 道题）' + zhTail,
      'Most common cause: “<b>' + causeName + '</b>” (' + topCause.count + ' questions)' + enTail);
  }
  if (points.length) {
    const weak = points.find((p) => p.attempts > 0 && p.mastery < 100) || points.find((p) => p.mastery < 100);
    if (weak) {
      const weakName = escapeHtml(weak.point);
      pushInsight('target', 'blue',
        '当前最薄弱的考点是「<b>' + weakName + '</b>」：掌握率 ' + weak.mastery + '%，共 ' + weak.cards.length + ' 道题。',
        'Weakest topic: “<b>' + weakName + '</b>” — ' + weak.mastery + '% mastery across ' + weak.cards.length + ' questions.');
    } else if (points.every((p) => p.mastery === 100)) {
      pushInsight('checkCircle', 'green',
        '当前已标注考点都已掌握，隔几天抽查一次保持手感即可。',
        'All labeled topics are mastered — a quick spot check every few days keeps them fresh.');
    }
  }
  if (streak) pushInsight('fire', 'green',
    '已连续 <b>' + streak + '</b> 天保持练习，今天目标 ' + settings.dailyGoal + ' 题。',
    'Practiced <b>' + streak + '</b> days in a row; today’s goal is ' + settings.dailyGoal + ' questions.');
  if (!insights.length) pushInsight('spark', 'blue',
    '完成第一场练习后，这里会根据正确率、错因和掌握度生成针对性的学习建议。',
    'Finish your first practice and tailored study suggestions will appear here based on accuracy, causes and mastery.');

  root.innerHTML =
    '<section class="page analytics-view">' +
      '<div class="page-head">' +
        '<div><div class="eyebrow">INSIGHTS · 错题分析</div><h1>错题分析</h1></div>' +
        '<div class="page-actions">' +
          '<div class="seg" role="group" aria-label="统计范围">' +
            [7, 30, 90].map((n) => '<button type="button" class="' + (range === n ? 'on' : '') + '" aria-pressed="' + (range === n ? 'true' : 'false') + '" data-analytics-range="' + n + '">近 ' + n + ' 天</button>').join('') +
          '</div>' +
          '<button class="btn sm" type="button" data-export-report>' + icon('download', 'sm') + '<span>导出报告</span></button>' +
        '</div>' +
      '</div>' +

      '<div class="kpi-grid six">' +
        '<div class="kpi"><span class="kpi-ic ink">' + icon('layers') + '</span><div><span class="kpi-label">错题总量</span><b class="kpi-val">' + summary.total + '</b><span class="kpi-sub">已练习 ' + practiced + ' 道</span></div></div>' +
        '<div class="kpi"><span class="kpi-ic green">' + icon('checkCircle') + '</span><div><span class="kpi-label">已掌握</span><b class="kpi-val">' + summary.mastered + '</b><span class="kpi-sub">掌握率 ' + masteryPct + '%</span></div></div>' +
        '<div class="kpi"><span class="kpi-ic blue">' + icon('target') + '</span><div><span class="kpi-label">近 ' + range + ' 天正确率</span><b class="kpi-val">' + (accuracy == null ? '—' : accuracy + '%') + '</b><span class="kpi-sub">按已作答题目计算</span></div></div>' +
        '<div class="kpi"><span class="kpi-ic amber">' + icon('clock') + '</span><div><span class="kpi-label">学习时长</span><b class="kpi-val">' + (studyMs ? fmtDuration(studyMs) : '0 分') + '</b><span class="kpi-sub">近 ' + range + ' 天</span></div></div>' +
        '<div class="kpi" title="' + STREAK_RULE_TEXT + '"><span class="kpi-ic red">' + icon('fire') + '</span><div><span class="kpi-label">连续打卡</span><b class="kpi-val">' + streak + '<small>天</small></b><span class="kpi-sub">活跃 ' + activeDays + ' / ' + range + ' 天</span></div></div>' +
        '<div class="kpi"><span class="kpi-ic violet">' + icon('drill') + '</span><div><span class="kpi-label">练习场次</span><b class="kpi-val">' + rh.length + '</b><span class="kpi-sub">已答 ' + rh.reduce((a, r) => a + recordAnswered(r), 0) + ' 题</span></div></div>' +
      '</div>' +

      '<div class="analytics-grid">' +
        '<section class="panel an-activity span2">' +
          '<div class="panel-head"><div><h2>每日题量趋势</h2><span class="hint">近 ' + range + ' 天</span></div>' +
            (actTotal ? '<div class="legend"><span><i class="lg-total"></i>题量</span><span><i class="lg-correct"></i>答对</span></div>' : '') + '</div>' +
          '<div class="panel-body">' +
            (actTotal
              ? '<div class="act-scroll"><div class="act-chart' + (range > 45 ? ' dense' : '') + '" style="min-width:' + (range > 45 ? '900px' : '0') + '">' +
                  buckets.map((b) => {
                    const h = b.total ? Math.max(5, Math.round((b.total / bMax) * 100)) : 2;
                    const cp = b.total ? Math.round((b.correct / b.total) * 100) : 0;
                    return '<div class="act-col" title="' + b.key + '：' + b.total + ' 题，答对 ' + b.correct + ' 题' + (b.minutes ? '，' + b.minutes + ' 分钟' : '') + '">' +
                      '<div class="act-bar-wrap"><div class="act-bar" style="height:' + h + '%"><i style="height:' + cp + '%"></i></div></div>' +
                      '<span class="act-label">' + (b.showLabel ? b.label : '') + '</span></div>';
                  }).join('') +
                '</div></div>' +
                '<div class="act-summary"><span>本段共作答 <b>' + actTotal + '</b> 题</span>' +
                  '<span>活跃 <b>' + activeDays + '</b> 天</span><span>日均 <b>' + (activeDays ? Math.round(actTotal / activeDays) : 0) + '</b> 题</span></div>'
              // 区间内没有任何作答时，30 根 2% 高的空柱 + 大片留白看起来像图表没加载出来；改为明确空态（高度与图表一致，切范围不跳动）
              : '<div class="act-empty"><b>近 ' + range + ' 天暂无作答记录</b></div>') +
          '</div>' +
        '</section>' +

        '<section class="panel an-mastery">' +
          '<div class="panel-head"><h2>掌握度结构</h2></div>' +
          '<div class="panel-body mastery-body">' +
            '<div class="donut-wrap">' + donut + '</div>' +
            '<div class="donut-legend">' + segs.map((s) => '<div class="dl-row"><span class="dl-dot" style="background:' + s.color + '"></span><span>' + s.label + '</span><b>' + s.value + '</b><small>' + (summary.total ? Math.round((s.value / summary.total) * 100) : 0) + '%</small></div>').join('') + '</div>' +
          '</div>' +
        '</section>' +

        '<section class="panel an-weak span2">' +
          '<div class="panel-head"><div><h2>考点掌握度</h2><span class="hint">掌握率从低到高</span></div>' +
            '<button class="btn ghost sm" type="button" data-go="special">考点专项 ' + icon('arrowRight', 'sm') + '</button></div>' +
          '<div class="panel-body">' +
            (points.length
              ? '<div class="weak-list">' + points.map((p) => '<div class="weak-row">' +
                  '<div class="weak-main"><div class="weak-title"><b>' + escapeHtml(p.point) + '</b>' +
                    '<span class="chip gray">' + p.cards.length + ' 题</span>' +
                    (p.attempts ? '<span class="chip ' + (p.acc >= 80 ? 'green' : p.acc >= 50 ? 'amber' : 'red') + '">重做正确率 ' + (p.acc == null ? '—' : p.acc + '%') + '</span>' : '<span class="chip gray">未练习</span>') +
                  '</div>' +
                    '<div class="weak-bar"><span class="bar ' + (p.mastery >= 80 ? 'green' : p.mastery >= 40 ? 'amber' : 'red') + '"><i style="width:' + p.mastery + '%"></i></span>' +
                      '<span class="small muted">掌握率 ' + p.mastery + '%</span></div></div>' +
                  '<button class="btn sm" type="button" data-practice-point="' + escapeHtml(p.point) + '">' + icon('play', 'sm') + '<span>练这组</span></button>' +
                '</div>').join('') + '</div>'
              : '<div class="mini-empty">暂无带考点的错题</div>') +
          '</div>' +
        '</section>' +

        '<section class="panel an-causes">' +
          '<div class="panel-head"><h2>错因分析</h2><span class="hint">数学错因库 · 题数与重做正确率</span></div>' +
          '<div class="panel-body">' +
            (causes.length
              ? '<div class="cause-analytics">' + causes.map((c) => {
                  const causeAnswered = c.correct + c.wrong + c.pending;
                  return '<div class="ca-row"><div class="ca-top"><b>' + escapeHtml(c.name) + '</b><span class="small muted">' + c.count + ' 题 · ' + (causeAnswered ? '正确率 ' + Math.round((c.correct / causeAnswered) * 100) + '%' + (c.pending ? ' · 待自评 ' + c.pending : '') : '未重做') + '</span></div>' +
                  '<div class="bar accent"><i style="width:' + Math.round((c.count / causeMax) * 100) + '%"></i></div></div>';
                }).join('') + '</div>'
              : '<div class="mini-empty">暂无错因数据</div>') +
          '</div>' +
        '</section>' +

        '<section class="panel an-insights">' +
          '<div class="panel-head"><h2>智能诊断</h2></div>' +
          '<div class="panel-body"><div class="insight-list">' + insights.map((it) => '<div class="insight-row"><span class="in-ic ' + it.tone + '">' + icon(it.ic) + '</span><p' + (it.en ? ' data-en-html="' + attrEn(it.en) + '"' : '') + '>' + it.text + '</p></div>').join('') + '</div></div>' +
        '</section>' +

        '<section class="panel an-subject span2">' +
          '<div class="panel-head"><h2>学科结构</h2></div>' +
          '<div class="panel-body subject-grid">' +
            subjectCard('数学', mathS, 'accent', 'function') +
            subjectCard('阅读', readS, 'blue', 'read') +
            '<div class="subject-bars">' +
              '<div class="sb-row"><span>已练习覆盖</span><div class="bar"><i style="width:' + practicedPct + '%"></i></div><b>' + practicedPct + '%</b></div>' +
              '<div class="sb-row"><span>总体掌握率</span><div class="bar green"><i style="width:' + masteryPct + '%"></i></div><b>' + masteryPct + '%</b></div>' +
              '<div class="sb-row"><span>待复习 / 又错了</span><div class="bar amber"><i style="width:' + (summary.total ? Math.round((((summary.due || 0) + summary.wrong) / summary.total) * 100) : 0) + '%"></i></div><b>' + ((summary.due || 0) + summary.wrong) + ' 题</b></div>' +
            '</div>' +
          '</div>' +
        '</section>' +

        '<section class="panel an-history span2">' +
          '<div class="panel-head"><div><h2>练习记录</h2><span class="hint">近 ' + range + ' 天共 ' + rh.length + ' 场</span></div>' +
            '<button class="btn ghost sm" type="button" data-go="plan">查看复习计划 ' + icon('chevronRight', 'sm') + '</button></div>' +
          '<div class="panel-body">' +
            (rh.length
              ? '<div class="table-scroll"><table class="history-table"><thead><tr><th>时间</th><th>练习</th><th>题量</th><th>正确</th><th>又错</th><th>待自评</th><th>未答</th><th>正确率</th><th>用时</th><th></th></tr></thead><tbody>' +
                  rh.map((r) => {
                    const ra = recordAccuracy(r);
                    const raChip = ra == null ? 'gray' : ra >= 80 ? 'green' : ra >= 50 ? 'amber' : 'red';
                    const raText = ra == null ? '未作答' : ra + '%';
                    const isMain = mainIds.has(r.id);
                    const rowTitle = r.boardTitle || r.title || '练习';
                    const srcLabel = r.src === 'sat' ? '数学训练' : r.src === 'reading' ? '阅读训练' : r.src === 'vocab' ? '刷词' : '';
                    const rowSub = r.boardSub || (srcLabel && srcLabel !== rowTitle ? srcLabel : '');
                    const goRoute = r.src === 'sat' ? 'sat' : r.src === 'reading' ? 'reading' : r.src === 'vocab' ? 'vocab' : '';
                    return '<tr><td class="mono small">' + fmtDateTime(r.finishedAt) + '</td>' +
                    '<td><b>' + escapeHtml(rowTitle) + '</b>' + (rowSub ? '<div class="small muted">' + escapeHtml(rowSub) + '</div>' : '') + '</td>' +
                    '<td>' + (r.total || 0) + '</td><td class="num-green">' + (r.correct || 0) + '</td><td class="num-red">' + (r.wrong || 0) + '</td><td>' + (r.pending || 0) + '</td><td>' + (r.blank || 0) + '</td>' +
                    '<td><span class="chip ' + raChip + '">' + raText + '</span></td>' +
                    '<td class="small muted">' + fmtDuration(r.durationMs || 0) + '</td>' +
                    '<td>' + (isMain
                      ? '<button class="btn ghost sm" type="button" data-view-session="' + escapeHtml(r.id) + '">详情</button>'
                      : (goRoute ? '<button class="btn ghost sm" type="button" data-go="' + goRoute + '">' + srcLabel + '</button>' : '')) + '</td></tr>';
                  }).join('') +
                '</tbody></table></div>'
              : emptyBlock('chart', '所选时间范围内还没有练习记录', '',
                  '<button class="btn primary" type="button" data-go="drill">去训练中心</button>')) +
          '</div>' +
        '</section>' +
      '</div>' +

      '<section class="section-block analytics-dist" data-analytics-dist>' +
        '<div class="section-title"><h2>错题分布</h2>' +
          '<button class="btn ghost sm" type="button" data-go="home">回到首页编排 ' + icon('arrowRight', 'sm') + '</button></div>' +
        '<div class="hub-dist-grid">' +
          '<section class="panel hub-dist-ratio">' +
            '<div class="panel-head"><div><h2>错题比例</h2><span class="hint">共 ' + subjectSp.total + ' 道 · 数学与阅读</span></div></div>' +
            '<div class="panel-body">' +
              (subjectSp.total
                ? '<div class="hub-ratio-nums">' +
                    '<div class="is-read"><span>阅读</span><b>' + subjectSp.readPct + '<small>%</small></b><em>' + subjectSp.read + ' 道</em></div>' +
                    '<div class="is-math"><span>数学</span><b>' + subjectSp.mathPct + '<small>%</small></b><em>' + subjectSp.math + ' 道</em></div>' +
                  '</div>' +
                  '<div class="stack-bar" role="img" aria-label="阅读 ' + subjectSp.read + ' 道占 ' + subjectSp.readPct + '%，数学 ' + subjectSp.math + ' 道占 ' + subjectSp.mathPct + '%">' +
                    (subjectSp.readPct ? '<span class="stack-read" style="width:' + subjectSp.readPct + '%"></span>' : '') +
                    (subjectSp.mathPct ? '<span class="stack-math" style="width:' + subjectSp.mathPct + '%"></span>' : '') +
                  '</div>' +
                  '<div class="hub-status-list">' +
                    [['未练习', statusSp.new, statusSp.newPct, 'gray'], ['又错了', statusSp.wrong, statusSp.wrongPct, 'red'], ['待复习', statusSp.due, statusSp.duePct, 'amber'], ['已掌握', statusSp.mastered, statusSp.masteredPct, 'green']].map(([label, val, pct, tone]) =>
                      '<div class="hub-status-row"><span class="hs-dot ' + tone + '"></span><span class="hs-name">' + label + '</span>' +
                        '<div class="bar ' + (tone === 'green' ? 'green' : tone === 'red' ? 'red' : tone === 'amber' ? 'amber' : '') + '"><i style="width:' + pct + '%"></i></div>' +
                        '<b>' + val + '</b><small>' + pct + '%</small></div>'
                    ).join('') +
                  '</div>'
                : '<div class="mini-empty">还没有错题。</div>') +
            '</div>' +
          '</section>' +

          '<section class="panel hub-dist-curve">' +
            '<div class="panel-head"><div><h2>阅读每天平均错题</h2><span class="hint">近 ' + curveDays + ' 天 · 蓝线每日 · 虚线日均</span></div></div>' +
            '<div class="panel-body">' +
              '<div class="curve-stats">' +
                '<div><span>累计阅读错题</span><b>' + readCurve.total + '<small>道</small></b></div>' +
                '<div><span>日均错题</span><b>' + readCurve.avg.toFixed(1) + '<small>道/天</small></b></div>' +
                '<div><span>有作答天数</span><b>' + readCurve.activeDays + '<small>天</small></b></div>' +
                '<div><span>单日最高</span><b>' + readCurve.max + '<small>道</small></b></div>' +
              '</div>' +
              '<div class="curve-chart">' + readingCurveSvg(readCurve, { width: curveWidth, title: '近 ' + curveDays + ' 天阅读每日错题曲线' }) + '</div>' +
              (readCurve.total ? '' : '<div class="curve-empty-note">' + icon('chart', 'sm') + '<span>暂无阅读作答记录</span></div>') +

            '</div>' +
          '</section>' +

          '<section class="panel hub-dist-type">' +
            '<div class="panel-head"><div><h2>题型分布</h2></div>' +
              '<button class="btn ghost sm" type="button" data-go="special?group=domain">题型专项 ' + icon('arrowRight', 'sm') + '</button></div>' +
            '<div class="panel-body">' +
              (subjectSp.total
                ? '<div class="hub-type-cols">' +
                    '<div class="hub-type-col"><div class="hub-type-head"><b>阅读题型</b><span>' + distTypes.read.total + ' 道</span></div>' +
                      (distTypes.read.total ? '<div class="hub-type-rows">' + distTypes.read.rows.map((r) => '<div class="hub-type-row"><div class="hub-type-top"><span>' + escapeHtml(r.short) + '</span><b>' + r.count + '</b><small>' + r.pct + '%</small></div><div class="bar"><i style="width:' + r.pct + '%"></i></div></div>').join('') + '</div>' : '<div class="mini-empty">还没有阅读错题。</div>') + '</div>' +
                    '<div class="hub-type-col"><div class="hub-type-head"><b>数学题型</b><span>' + distTypes.math.total + ' 道</span></div>' +
                      (distTypes.math.total ? '<div class="hub-type-rows">' + distTypes.math.rows.map((r) => '<div class="hub-type-row"><div class="hub-type-top"><span>' + escapeHtml(r.short) + '</span><b>' + r.count + '</b><small>' + r.pct + '%</small></div><div class="bar accent"><i style="width:' + r.pct + '%"></i></div></div>').join('') + '</div>' : '<div class="mini-empty">还没有数学错题。</div>') + '</div>' +
                  '</div>'
                : '<div class="mini-empty">暂无数据</div>') +
            '</div>' +
          '</section>' +

          '<section class="panel hub-dist-cause">' +
            '<div class="panel-head"><div><h2>错因分布</h2><span class="hint">仅数学</span></div>' +
              '<a class="btn ghost sm" href="#/notebook?mode=math&amp;causes=1">错因库 ' + icon('arrowRight', 'sm') + '</a></div>' +
            '<div class="panel-body">' +
              (mathCauseFlat.length
                ? '<div class="hub-cause-rows">' + mathCauseFlat.map((c) => '<div class="hub-cause-row"><div class="hub-cause-top"><span>' + escapeHtml(c.name) + '</span><b>' + c.count + ' 题</b><small>' + (subjectSp.math ? Math.round(c.count / subjectSp.math * 100) : 0) + '%</small></div><div class="bar accent"><i style="width:' + Math.round(c.count / mathCauseMax * 100) + '%"></i></div></div>').join('') + '</div>'
                : '<div class="mini-empty">暂无错因数据</div>') +
              '<div class="hub-dist-foot"><span>已标注错因 <b>' + mathCauseStats.labeledCards + '</b> / ' + subjectSp.math + ' 道数学错题</span></div>' +
            '</div>' +
          '</section>' +
        '</div>' +
      '</section>' +
    '</section>';

  root.querySelectorAll('[data-analytics-range]').forEach((b) => b.addEventListener('click', () => {
    const next = Number(b.getAttribute('data-analytics-range'));
    state.analyticsRange = next;
    if (typeof ctx.applySettings === 'function') ctx.applySettings({ analyticsRange: next });
    renderAnalytics(root, ctx);
  }));
  root.querySelectorAll('[data-practice-point]').forEach((b) => b.addEventListener('click', () => {
    const point = b.getAttribute('data-practice-point');
    const list = cards.filter((c) => (cardPointKey(c) || '未标注考点') === point);
    if (list.length) ctx.startCustom(list.map((c) => c.id), '考点专项 · ' + point, '来自学习报告');
  }));
  root.querySelectorAll('[data-view-session]').forEach((b) => b.addEventListener('click', () => ctx.showSessionModal(b.getAttribute('data-view-session'))));
  const exp = root.querySelector('[data-export-report]');
  if (exp) exp.addEventListener('click', () => {
    const report = {
      exportedAt: new Date().toISOString(), rangeDays: range,
      summary, accuracy, studyMs, streak, activeDays,
      activity: buckets.map((b) => ({ date: b.key, total: b.total, correct: b.correct, minutes: b.minutes })),
      causes: causes.map((c) => ({ name: c.name, count: c.count, correct: c.correct, wrong: c.wrong, pending: c.pending })),
      points: points.map((p) => ({ point: p.point, cards: p.cards.length, mastery: p.mastery, accuracy: p.acc })),
      readingDailyWrong: readCurve.points.map((p) => ({ date: p.key, wrong: p.wrong, answered: p.answered, sessions: p.sessions })),
      readingDailyAvg: Number(readCurve.avg.toFixed(2)),
      questionTypes: { read: distTypes.read.rows.map((r) => ({ type: r.short, count: r.count, pct: r.pct })), math: distTypes.math.rows.map((r) => ({ type: r.short, count: r.count, pct: r.pct })) },
      mathCauses: mathCauseFlat.map((c) => ({ name: c.name, count: c.count })),
      sessions: rh
    };
    downloadText('cuoti-study-report-' + dayKey(now) + '.json', JSON.stringify(report, null, 2), 'application/json');
    toast('学习报告已导出');
  });
}

function subjectCard(name, s, tone, ic) {
  return '<div class="subject-card">' +
    '<div class="sc-head"><span class="sc-ic ' + tone + '">' + icon(ic) + '</span><div><b>' + name + '</b><small>' + s.total + ' 道错题 · 已练 ' + s.attempts + ' 题次</small></div></div>' +
    '<div class="sc-stats"><span><small>掌握率</small><b>' + s.mastery + '%</b></span><span><small>重做正确率</small><b>' + (s.acc == null ? '—' : s.acc + '%') + '</b></span></div>' +
    '<div class="bar ' + (tone === 'blue' ? 'blue' : '') + '"><i style="width:' + s.mastery + '%"></i></div>' +
  '</div>';
}