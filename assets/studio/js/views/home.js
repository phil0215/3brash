// 三把刷 · 工作台首页
import {
  escapeHtml, fmtRelative, fmtDateTime, dayKey, DAY, summarizeCards, getCardProgress,
  cardStatus, computeStreak, recordAccuracy, recordAnswered
} from '../store.js';
import { icon } from '../icons.js';
import { boardCardHtml, bindBoardCards } from '../boardcard.js';
import { emptyBlock, modeChip, confirmDialog, toast } from '../ui.js';

function greeting() {
  const h = new Date().getHours();
  if (h < 6) return '夜深了';
  if (h < 11) return '早上好';
  if (h < 14) return '中午好';
  if (h < 18) return '下午好';
  return '晚上好';
}

function buildWeek(history) {
  const out = [];
  const now = new Date();
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const labels = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(base.getTime() - i * DAY);
    const key = dayKey(d.getTime());
    const recs = history.filter((r) => r && dayKey(r.finishedAt) === key);
    const total = recs.reduce((a, r) => a + recordAnswered(r), 0);
    const correct = recs.reduce((a, r) => a + (r.correct || 0), 0);
    const graded = recs.reduce((a, r) => a + (r.correct || 0) + (r.wrong || 0) + (r.pending || 0), 0);
    out.push({ key, label: i === 0 ? '今天' : labels[d.getDay()], total, correct, graded, sessions: recs.length });
  }
  return out;
}

export function renderHome(root, ctx) {
  const { data, progress, settings, boardDefs, history, state } = ctx;
  const cards = data.cards || [];
  const cardMap = new Map(cards.map((c) => [c.id, c]));
  const summary = summarizeCards(cards, progress, Date.now());
  // 未交卷的断点练习：工作台是用户最常落地的首页，必须一眼看到「还有一场没做完」并能直接继续，不能只藏在训练中心
  const activeSess = typeof ctx.peekSession === 'function' ? ctx.peekSession() : null;
  const activeAnswered = activeSess ? ctx.sessionSummary(activeSess).stats.answered : 0;
  const dueBoard = boardDefs.byId.get('due');
  const dueIds = dueBoard ? dueBoard.cardIds : [];
  const recentDue = dueIds.slice(0, 4).map((id) => cardMap.get(id)).filter(Boolean);
  const dueNow = Date.now();
  const dueStatus = (id) => cardStatus(getCardProgress(progress, id), dueNow);
  const dueWrong = dueIds.filter((id) => dueStatus(id) === 'wrong').length;
  const dueNew = dueIds.filter((id) => dueStatus(id) === 'new').length;
  const dueReview = dueIds.length - dueWrong - dueNew;

  const todayKey = dayKey(Date.now());
  const todayRecs = history.filter((r) => r && dayKey(r.finishedAt) === todayKey);
  const doneToday = todayRecs.reduce((a, r) => a + recordAnswered(r), 0);
  const goal = Math.max(1, Number(settings.dailyGoal) || 10);
  const goalPct = Math.min(100, Math.round((doneToday / goal) * 100));

  const graded = history.reduce((a, r) => a + (r.correct || 0) + (r.wrong || 0) + (r.pending || 0), 0);
  const correctAll = history.reduce((a, r) => a + (r.correct || 0), 0);
  const accuracy = graded ? Math.round((correctAll / graded) * 100) : null;
  const streak = computeStreak(history, Date.now());
  const streakToday = todayRecs.some((r) => recordAnswered(r) > 0);
  const streakSub = streak ? (streakToday ? '今天已打卡，继续保持' : '今天练一场就能续上') : '今天练一场就点亮';
  const week = buildWeek(history);
  const weekMax = Math.max(1, ...week.map((d) => d.total));
  const weekTotal = week.reduce((a, d) => a + d.total, 0);
  const weekCorrect = week.reduce((a, d) => a + d.correct, 0);
  const weekGraded = week.reduce((a, d) => a + d.graded, 0);
  const weekAcc = weekGraded ? Math.round((weekCorrect / weekGraded) * 100) : null;

  // causes
  const causeCount = {};
  cards.forEach((c) => (c.reasons || []).forEach((r) => { causeCount[r] = (causeCount[r] || 0) + 1; }));
  const causes = Object.entries(causeCount).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const causeMax = Math.max(1, ...causes.map((x) => x[1]));

  // daily ring segments
  const doneClamped = Math.min(doneToday, goal);
  const ringSegs = [
    { value: doneClamped, color: 'var(--accent)' },
    { value: Math.max(0, goal - doneClamped), color: 'var(--surface-3)' }
  ];
  const R = 52, C = 2 * Math.PI * R;
  const ringDash = (doneClamped / goal) * C;

  // quick boards
  const quick = ['all', 'wrong', 'new', 'recent'].map((id) => boardDefs.byId.get(id)).filter(Boolean);
  const specialGroups = boardDefs.specialGroups || [];
  const specialCount = specialGroups.reduce((a, g) => a + g.boards.length, 0);

  const recentSessions = history.slice(0, 4);
  const recentDocs = (data.docs || []).slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 4);

  root.innerHTML =
    '<section class="page home-view">' +
      (data.storageOk === false
        ? '<div class="banner warn" style="margin-bottom:16px">' + icon('alert') + '<span>当前浏览器没有开放本机存储，练习记录可能无法保存。请换用 Chrome / Edge / Safari 正常窗口打开。</span></div>'
        : '') +
      (cards.length === 0
        ? '<div class="banner info" style="margin-bottom:16px">' + icon('info') + '<div><b>还没有读到错题。</b> 三把刷会自动读取「错题本」里的题目；如果还没有内容，请先点左侧「错题本」或「录入第一道错题」新建几道错题，再回来开始训练。</div></div>'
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
      '<div class="home-hero">' +
        '<div class="hero-main">' +
          '<div class="eyebrow">STUDY DESK · ' + new Date().getFullYear() + ' 年 ' + (new Date().getMonth() + 1) + ' 月 ' + new Date().getDate() + ' 日</div>' +
          (cards.length === 0
            ? '<h1>欢迎来到三把刷，<em>错题、刷题、测试一站式</em>。</h1>'
            : dueIds.length
              ? '<h1>' + greeting() + '，今天把 <em>' + dueIds.length + ' 道</em>错题真正弄懂。</h1>'
              : '<h1>' + greeting() + '，把每一道错题<em>真正弄懂</em>。</h1>') +
          '<p class="lede">三把刷是你的刷题与复盘中枢：从今天该重做的错题开始，用专项训练拆掉反复出错的考点；也可以直接刷 SAT 数学 27 个专项或开一套 44 题全真模考。</p>' +
          '<div class="hero-actions">' +
            (cards.length
              ? '<button class="btn primary lg" type="button" data-start-board="due"' + (dueIds.length ? '' : ' disabled') + '>' + icon('play') + '<span>开始今日训练</span></button>' +
                '<a class="btn accent lg" href="#/sat">' + icon('target') + '<span>SAT 数学</span></a>' +
                '<a class="btn lg" href="#/notebook">' + icon('edit') + '<span>错题本</span></a>'
              : '<a class="btn primary lg" href="#/notebook?new=1">' + icon('edit') + '<span>录入第一道错题</span></a>' +
                '<a class="btn accent lg" href="#/sat">' + icon('target') + '<span>SAT 数学</span></a>') +
            '<button class="btn lg" type="button" data-go="drill">' + icon('drill') + '<span>训练中心</span></button>' +
            '<button class="btn lg ghost" type="button" data-go="special">' + icon('special') + '<span>专项突破</span></button>' +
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
          '<div class="ring-caption">' + (doneToday >= goal ? '今日目标已完成，保持节奏。' : '再完成 ' + (goal - doneToday) + ' 题达成今日目标') + '</div>' +
        '</div>' +
      '</div>' +

      '<div class="kpi-grid">' +
        '<div class="kpi"><span class="kpi-ic ink">' + icon('layers') + '</span><div><span class="kpi-label">已收录错题</span><b class="kpi-val">' + summary.total + '</b><span class="kpi-sub">数学 ' + cards.filter((c) => c.mode !== 'read').length + ' · 阅读 ' + cards.filter((c) => c.mode === 'read').length + '</span></div></div>' +
        '<div class="kpi"><span class="kpi-ic amber">' + icon('clock') + '</span><div><span class="kpi-label">今日待重做</span><b class="kpi-val">' + dueIds.length + '</b><span class="kpi-sub">又错了 ' + dueWrong + ' · 未练习 ' + dueNew + (dueReview ? ' · 到期 ' + dueReview : '') + '</span></div></div>' +
        '<div class="kpi"><span class="kpi-ic green">' + icon('checkCircle') + '</span><div><span class="kpi-label">已掌握</span><b class="kpi-val">' + summary.mastered + '</b><span class="kpi-sub">掌握率 ' + (summary.total ? Math.round((summary.mastered / summary.total) * 100) : 0) + '%</span></div></div>' +
        '<div class="kpi"><span class="kpi-ic blue">' + icon('target') + '</span><div><span class="kpi-label">累计正确率</span><b class="kpi-val">' + (accuracy == null ? '—' : accuracy + '%') + '</b><span class="kpi-sub">共记录 ' + history.length + ' 场练习</span></div></div>' +
        '<div class="kpi"><span class="kpi-ic red">' + icon('fire') + '</span><div><span class="kpi-label">连续打卡</span><b class="kpi-val">' + streak + '<small>天</small></b><span class="kpi-sub">' + streakSub + '</span></div></div>' +
      '</div>' +

      '<section class="panel home-sat-strip">' +
        '<div class="hss-main"><span class="hss-ic">' + icon('target') + '</span>' +
          '<div><div class="eyebrow">SAT MATH · 题库与模考</div><h2>SAT 数学题库与模考卷</h2>' +
            '<p class="muted">1,245 道题 · 27 个专项训练 · 4 套单元卷 · 44 题全真模考（2 模块 × 35 分钟）。答完立即判分，错题自动收进 SAT 错题回顾。</p></div></div>' +
        '<div class="hss-actions"><a class="btn primary" href="#/sat">' + icon('target', 'sm') + '<span>进入 SAT 数学</span></a>' +
          '<a class="btn" href="#/sat/practice?paper=mock">' + icon('play', 'sm') + '<span>开始全真模考</span></a></div>' +
      '</section>' +

      '<div class="home-grid">' +
        '<section class="panel home-due span2">' +
          '<div class="panel-head"><div><h2>今日待重做</h2><span class="hint">按「未练习 → 又错了 → 到期复习」排队，共 ' + dueIds.length + ' 道</span></div>' +
            '<button class="btn sm" type="button" data-go="plan">' + icon('calendar', 'sm') + '<span>查看计划</span></button></div>' +
          '<div class="panel-body">' +
            (recentDue.length
              ? '<div class="due-list">' + recentDue.map((c) => {
                  const p = getCardProgress(progress, c.id);
                  const st = cardStatus(p, Date.now());
                  return '<div class="due-item">' +
                    '<span class="due-dot ' + st + '"></span>' +
                    '<div class="due-main"><div class="due-title">' + escapeHtml(c.title) + '</div>' +
                      '<div class="due-meta">' + modeChip(c.mode) + '<span>' + escapeHtml(c.folderName) + '</span>' +
                        (c.reasons && c.reasons.length ? '<span class="chip red">' + escapeHtml(c.reasons[0]) + '</span>' : '') +
                        '<span>' + (st === 'new' ? '还没练过' : st === 'wrong' ? '上次又错了' : '今天到期') + '</span>' +
                      '</div></div>' +
                    '<button class="btn sm" type="button" data-start-card="' + escapeHtml(c.id) + '">' + icon('play', 'sm') + '<span>练这题</span></button>' +
                  '</div>';
                }).join('') + '</div>' +
                '<div class="due-foot">' +
                (dueIds.length > recentDue.length
                  ? '<span class="small muted">还有 ' + (dueIds.length - recentDue.length) + ' 道在队列中</span>'
                  : '<span class="small muted">以上 ' + dueIds.length + ' 道题就是当前全部待重做</span>') +
                '<button class="btn primary" type="button" data-start-board="due" data-all="1">' + icon('play') + '<span>开始复习全部 ' + dueIds.length + ' 题</span></button></div>'
              : emptyBlock('checkCircle', cards.length ? '今天的队列清空了' : '还没有待重做的错题',
                  cards.length ? '当前没有到期或待重做的错题；已掌握的内容会在下次复习日自动回到队列，也可以去做一组专项保持手感。' : '先到错题本收录错题，训练队列会自动生成。',
                  cards.length
                    ? '<button class="btn" type="button" data-go="special">' + '去专项训练' + '</button>'
                    : '<a class="btn primary" href="#/notebook?new=1">' + '去添加错题' + '</a>')) +
          '</div>' +
        '</section>' +

        '<section class="panel home-quick">' +
          '<div class="panel-head"><h2>快捷训练</h2><button class="btn ghost sm" type="button" data-go="drill">全部板块 ' + icon('chevronRight', 'sm') + '</button></div>' +
          '<div class="panel-body quick-grid">' + quick.map((b) => boardCardHtml(b, progress, { compact: true })).join('') + '</div>' +
        '</section>' +

        '<section class="panel home-week span2">' +
          '<div class="panel-head"><div><h2>近 7 天学习节奏</h2><span class="hint">' + (weekTotal ? '完成 ' + weekTotal + ' 题 · 正确率 ' + (weekAcc == null ? '—' : weekAcc + '%') : '还没有练习记录') + '</span></div>' +
            '<div class="legend"><span><i class="lg-total"></i>题量</span><span><i class="lg-correct"></i>答对</span></div></div>' +
          '<div class="panel-body">' +
            '<div class="week-chart">' + week.map((d) => {
              const h = d.total ? Math.max(8, Math.round((d.total / weekMax) * 100)) : 3;
              const cp = d.total ? Math.round((d.correct / d.total) * 100) : 0;
              return '<div class="day-col" title="' + d.key + ' · ' + d.total + ' 题 · 答对 ' + d.correct + ' 题">' +
                '<span class="day-num">' + (d.total || '') + '</span>' +
                '<div class="day-track"><div class="day-total" style="height:' + h + '%"><i style="height:' + cp + '%"></i></div></div>' +
                '<span class="day-lab">' + d.label + '</span></div>';
            }).join('') + '</div>' +
            '<div class="week-foot"><span class="small muted">柱高代表当天完成的题量，深色部分代表答对比例。</span>' +
              '<button class="btn ghost sm" type="button" data-go="analytics">完整报告 ' + icon('arrowRight', 'sm') + '</button></div>' +
          '</div>' +
        '</section>' +

        '<section class="panel home-causes">' +
          '<div class="panel-head"><h2>错因分布</h2><span class="hint">来自错题本标记</span></div>' +
          '<div class="panel-body">' +
            (causes.length
              ? '<div class="cause-bars">' + causes.map(([name, n]) => '<div class="cause-row"><span class="cause-name">' + escapeHtml(name) + '</span>' +
                  '<span class="bar accent"><i style="width:' + Math.round((n / causeMax) * 100) + '%"></i></span><b>' + n + '</b></div>').join('') + '</div>'
              : '<div class="mini-empty">还没有错因标记。在错题本里勾选错因后，这里会给出分布。</div>') +
          '</div>' +
        '</section>' +

        '<section class="panel home-special">' +
          '<div class="panel-head"><div><h2>专项训练</h2><span class="hint">' + specialCount + ' 个专项 · ' + specialGroups.length + ' 类分组</span></div>' +
            '<button class="btn sm primary" type="button" data-go="special">' + icon('special', 'sm') + '<span>进入</span></button></div>' +
          '<div class="panel-body">' +
            (specialGroups.length
              ? '<div class="special-mini">' + specialGroups.map((g) => '<button class="sm-group" type="button" data-go="special?group=' + encodeURIComponent(g.id) + '">' +
                  '<span>' + escapeHtml(g.title) + '</span><b>' + g.boards.length + '</b></button>').join('') + '</div>' +
                '<div class="special-tip">按错因、学科模块、高频考点、题源和掌握度拆分的专项题组，即点即练。</div>'
              : '<div class="mini-empty">有错题后会自动生成错因、考点、题源等专项。</div>') +
          '</div>' +
        '</section>' +

        '<section class="panel home-history span2">' +
          '<div class="panel-head"><h2>最近练习</h2><button class="btn ghost sm" type="button" data-go="analytics">历次记录 ' + icon('chevronRight', 'sm') + '</button></div>' +
          '<div class="panel-body">' +
            (recentSessions.length
              ? '<div class="hist-list">' + recentSessions.map((r) => {
                  const ra = recordAccuracy(r);
                  const raText = ra == null ? '未作答' : ra + '% 正确率';
                  return '<div class="hist-row">' +
                  '<span class="hist-ic">' + icon(r.total ? 'drill' : 'note') + '</span>' +
                  '<div class="hist-main"><div class="hist-title">' + escapeHtml(r.boardTitle || '练习') + '</div>' +
                    '<div class="hist-meta">' + fmtDateTime(r.finishedAt) + ' · ' + (r.total || 0) + ' 题 · ' + raText + '</div></div>' +
                  '<span class="chip ' + (ra == null ? 'gray' : ra >= 80 ? 'green' : ra >= 50 ? 'amber' : 'red') + '">答对 ' + (r.correct || 0) + '</span>' +
                  '<button class="btn ghost sm" type="button" data-view-session="' + escapeHtml(r.id) + '">详情</button>' +
                '</div>';
                }).join('') + '</div>'
              : '<div class="mini-empty">完成第一场练习后，这里会记录每一场的正确率和用时。</div>') +
          '</div>' +
        '</section>' +

        '<section class="panel home-docs">' +
          '<div class="panel-head"><h2>最近错题本</h2><a class="btn ghost sm" href="#/notebook">打开错题本</a></div>' +
          '<div class="panel-body">' +
            (recentDocs.length
              ? '<div class="doc-mini-list">' + recentDocs.map((d) => '<a class="doc-mini" href="#/notebook?id=' + encodeURIComponent(d.id) + '&mode=' + (d.mode === 'read' ? 'read' : 'math') + '">' +
                  '<span class="doc-mini-ic">' + icon(d.mode === 'read' ? 'read' : 'book') + '</span>' +
                  '<span class="doc-mini-main"><b>' + escapeHtml(d.title) + '</b><small>' + d.cardCount + ' 道错题 · ' + fmtRelative(d.updatedAt) + '</small></span>' +
                  icon('chevronRight', 'sm') + '</a>').join('') + '</div>'
              : '<div class="mini-empty">在「错题本」中新建的错题本会自动同步到这里。</div>') +
          '</div>' +
        '</section>' +
      '</div>' +
    '</section>';

  bindBoardCards(root, ctx);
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
  root.querySelectorAll('[data-start-card]').forEach((el) => {
    el.addEventListener('click', () => ctx.startCard(el.getAttribute('data-start-card')));
  });
  root.querySelectorAll('[data-view-session]').forEach((el) => {
    el.addEventListener('click', () => ctx.showSessionModal(el.getAttribute('data-view-session')));
  });
}