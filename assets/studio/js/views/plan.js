// Cuoti Studio · 复习计划
import {
  escapeHtml, DAY, dayKey, fmtDate, fmtRelative, getCardProgress,
  cardStatus, statusLabel, isDue, summarizeCards, computeStreak, loadProgress, saveProgress,
  recordAnswered
} from '../store.js';
import { icon } from '../icons.js';
import { emptyBlock, confirmDialog, toast } from '../ui.js';

function startOfDay(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function forecast(progress, cards, now) {
  const today = startOfDay(now);
  const out = [];
  for (let i = 0; i < 7; i++) {
    const from = today + i * DAY;
    const to = from + DAY;
    let count = 0;
    const key = dayKey(from);
    cards.forEach((c) => {
      const p = progress.cards[c.id];
      const scheduled = p && p.attempts && (p.status === 'correct' || p.status === 'wrong') && p.dueAt && dayKey(p.dueAt) === key;
      if (i === 0) {
        if (isDue(p, now) || scheduled) count++;
      } else if (scheduled) {
        count++;
      }
    });
    out.push({ i, from, label: i === 0 ? '今天' : (i === 1 ? '明天' : (new Date(from).getMonth() + 1) + '/' + new Date(from).getDate()), count });
  }
  return out;
}

function heatmap(history, goal, now) {
  const today = startOfDay(now);
  const dayOfWeek = (new Date(today).getDay() + 6) % 7; // 0 = Monday
  const weeks = 17;
  const end = today + (6 - dayOfWeek) * DAY;
  const start = end - (weeks * 7 - 1) * DAY;
  const counts = {};
  history.forEach((r) => {
    if (!r || !r.finishedAt) return;
    const k = dayKey(r.finishedAt);
    if (!counts[k]) counts[k] = { total: 0, correct: 0, sessions: 0 };
    counts[k].total += recordAnswered(r);
    counts[k].correct += r.correct || 0;
    counts[k].sessions++;
  });
  const cells = [];
  for (let i = 0; i < weeks * 7; i++) {
    const ts = start + i * DAY;
    const key = dayKey(ts);
    const c = counts[key] || { total: 0, correct: 0, sessions: 0 };
    let lv = 0;
    if (c.total > 0) {
      const ratio = c.total / Math.max(1, goal);
      lv = ratio >= 1.5 ? 4 : ratio >= 1 ? 3 : ratio >= 0.5 ? 2 : 1;
    }
    cells.push({ ts, key, future: ts > today, today: ts === today, total: c.total, correct: c.correct, lv, sessions: c.sessions });
  }
  return { cells, weeks, start, end, today };
}

export function renderPlan(root, ctx) {
  const { data, progress, settings, history, state, boardDefs } = ctx;
  const now = Date.now();
  const cards = data.cards || [];
  const cardMap = new Map(cards.map((c) => [c.id, c]));
  const summary = summarizeCards(cards, progress, now);
  const dueIds = boardDefs.byId.get('due') ? boardDefs.byId.get('due').cardIds : [];
  const rank = (id) => {
    const st = cardStatus(getCardProgress(progress, id), now);
    return st === 'new' ? 0 : st === 'wrong' ? 1 : st === 'due' ? 2 : 3;
  };
  const queue = dueIds.slice().sort((a, b) => {
    const ra = rank(a), rb = rank(b);
    if (ra !== rb) return ra - rb;
    return (cardMap.get(a)?.updatedAt || 0) - (cardMap.get(b)?.updatedAt || 0);
  });
  const todayKey = dayKey(now);
  const todayTotal = history.filter((r) => r && dayKey(r.finishedAt) === todayKey).reduce((a, r) => a + recordAnswered(r), 0);
  const goal = Math.max(1, Number(settings.dailyGoal) || 10);
  const goalPct = Math.min(100, Math.round((todayTotal / goal) * 100));
  const fc = forecast(progress, cards, now);
  const fcMax = Math.max(1, ...fc.map((f) => f.count));
  const hm = heatmap(history, goal, now);
  const streak = computeStreak(history, now);

  // upcoming scheduled cards
  const scheduled = cards.map((c) => ({ c, p: progress.cards[c.id] }))
    .filter((x) => x.p && x.p.attempts && x.p.status === 'correct' && x.p.dueAt && dayKey(x.p.dueAt) > todayKey)
    .sort((a, b) => a.p.dueAt - b.p.dueAt)
    .slice(0, 8);

  const estMin = Math.round(queue.length * 1.5);

  root.innerHTML =
    '<section class="page plan-view">' +
      '<div class="page-head">' +
        '<div><div class="eyebrow">STUDY PLAN</div><h1>复习计划</h1>' +
          '<p class="lede">按间隔复习安排今天的重做队列：做对拉长间隔，做错或不会自动回到明日队列，没练过的题优先排进今天。</p></div>' +
        '<div class="page-actions">' +
          '<button class="btn" type="button" data-rebuild-plan>' + icon('refresh', 'sm') + '<span>重建计划</span></button>' +
          '<button class="btn primary" type="button" data-start-board="due"' + (queue.length ? '' : ' disabled') + '>' + icon('play', 'sm') + '<span>开始今日复习</span></button>' +
        '</div>' +
      '</div>' +

      '<div class="plan-hero panel">' +
        '<div class="ph-main">' +
          '<div class="ph-kicker">' + icon('calendar', 'sm') + ' 今日计划 · ' + fmtDate(now) + '</div>' +
          '<h2>' + (queue.length ? '今天还有 <em>' + queue.length + '</em> 道错题等你重做' : (cards.length ? '今天的复习队列已经清空' : '还没有可安排复习的错题')) + '</h2>' +
          '<div class="ph-meta">' +
            '<span>' + icon('clock', 'sm') + ' 预计 ' + (estMin ? '约 ' + estMin + ' 分钟' : (cards.length ? '已完成' : '暂无安排')) + '</span>' +
            '<span>' + icon('fire', 'sm') + ' 连续打卡 ' + streak + ' 天</span>' +
            '<span>' + icon('layers', 'sm') + ' 已掌握 ' + summary.mastered + ' / ' + summary.total + '</span>' +
          '</div>' +
          '<div class="ph-goal">' +
            '<div class="row between"><span class="small">今日题量目标 <b>' + todayTotal + ' / ' + goal + '</b></span>' +
              '<div class="row"><span class="small muted">每日目标</span>' +
                '<select class="input sm-input" data-daily-goal aria-label="每日目标">' +
                  [5, 10, 15, 20, 30, 40, 60].map((n) => '<option value="' + n + '"' + (goal === n ? ' selected' : '') + '>' + n + ' 题</option>').join('') +
                '</select></div></div>' +
            '<div class="bar accent"><i style="width:' + goalPct + '%"></i></div>' +
          '</div>' +
        '</div>' +
        '<div class="ph-side">' +
          '<div class="ph-stat"><span>未练习</span><b>' + summary.new + '</b></div>' +
          '<div class="ph-stat red"><span>又错了</span><b>' + summary.wrong + '</b></div>' +
          '<div class="ph-stat amber"><span>到期复习</span><b>' + (summary.due || 0) + '</b></div>' +
          '<div class="ph-stat green"><span>已掌握</span><b>' + summary.mastered + '</b></div>' +
        '</div>' +
      '</div>' +

      '<div class="plan-grid">' +
        '<section class="panel plan-queue span2">' +
          '<div class="panel-head"><div><h2>今日队列</h2><span class="hint">未练习 → 又错了 → 到期复习，共 ' + queue.length + ' 道</span></div>' +
            (queue.length ? '<button class="btn sm primary" type="button" data-start-board="due" data-all="1">' + icon('play', 'sm') + '<span>全部开始</span></button>' : '') + '</div>' +
          '<div class="panel-body">' +
            (queue.length
              ? '<div class="queue-list">' + queue.slice(0, 10).map((id, idx) => {
                  const c = cardMap.get(id);
                  if (!c) return '';
                  const p = progress.cards[id];
                  const st = cardStatus(p, now);
                  return '<div class="queue-row">' +
                    '<span class="q-num">' + (idx + 1) + '</span>' +
                    '<div class="q-main"><div class="q-title">' + escapeHtml(c.title) + '</div>' +
                      '<div class="q-meta">' + (c.mode === 'read' ? '<span class="chip blue">阅读</span>' : '<span class="chip accent">数学</span>') +
                        '<span>' + escapeHtml(c.folderName) + '</span>' +
                        (c.reasons && c.reasons.length ? '<span class="chip red">' + escapeHtml(c.reasons[0]) + '</span>' : '') +
                        (p && p.lastAt ? '<span>' + fmtRelative(p.lastAt) + '练过</span>' : '<span>还没练过</span>') + '</div></div>' +
                    '<span class="chip ' + (st === 'new' ? 'gray' : st === 'wrong' ? 'red' : 'amber') + '">' + statusLabel(st) + '</span>' +
                    '<button class="btn sm" type="button" data-start-card="' + escapeHtml(c.id) + '">' + icon('play', 'sm') + '<span>练这题</span></button>' +
                  '</div>';
                }).join('') + '</div>' +
                (queue.length > 10 ? '<div class="small muted" style="margin-top:10px">只显示前 10 道，剩余 ' + (queue.length - 10) + ' 道会在整组练习里出现。</div>' : '')
              : emptyBlock('checkCircle', cards.length ? '队列已清空' : '还没有错题可计划', cards.length ? '今天该复习的题都做完了。可以去做专项训练，或者明天再来。' : '错题本里还没有错题，先收录几道再来安排计划。',
                  cards.length ? '<button class="btn" type="button" data-go="special">去专项训练</button>' : '<a class="btn primary" href="#/notebook">去错题本添加错题</a>')) +
          '</div>' +
        '</section>' +

        '<section class="panel plan-forecast">' +
          '<div class="panel-head"><div><h2>未来 7 天预测</h2><span class="hint">按当前复习间隔推算</span></div></div>' +
          '<div class="panel-body">' +
            '<div class="fc-chart">' + fc.map((f) => '<div class="fc-col" title="' + fmtDate(f.from) + '：' + f.count + ' 道">' +
              '<span class="fc-num">' + (f.count || '') + '</span>' +
              '<div class="fc-track"><div class="fc-bar' + (f.i === 0 ? ' today' : '') + '" style="height:' + (f.count ? Math.max(10, Math.round((f.count / fcMax) * 100)) : 3) + '%"></div></div>' +
              '<span class="fc-label">' + f.label + '</span></div>').join('') + '</div>' +
            '<div class="small muted" style="margin-top:10px">答对后的下一次复习间隔会按 1 → 3 → 7 → 14 → 30 → 60 → 120 天逐渐拉长。</div>' +
          '</div>' +
        '</section>' +

        '<section class="panel plan-heat span2">' +
          '<div class="panel-head"><div><h2>学习热力图</h2><span class="hint">最近 17 周 · 完成量相对每日目标</span></div>' +
            '<div class="hm-legend"><span>少</span><i class="lv0"></i><i class="lv1"></i><i class="lv2"></i><i class="lv3"></i><i class="lv4"></i><span>多</span></div></div>' +
          '<div class="panel-body">' +
            '<div class="heatmap-wrap">' +
              '<div class="hm-days"><span>一</span><span></span><span>三</span><span></span><span>五</span><span></span><span>日</span></div>' +
              '<div class="hm-grid" style="grid-template-rows:repeat(7,14px);grid-template-columns:repeat(' + hm.weeks + ',14px)">' +
                hm.cells.map((c) => '<span class="hm-cell lv' + c.lv + (c.future ? ' future' : '') + (c.today ? ' today' : '') + '" title="' + c.key + (c.future ? '：还没到这一天，暂无记录' : '：' + c.total + ' 题' + (c.total ? '，答对 ' + c.correct + ' 题' : '')) + '"></span>').join('') +
              '</div>' +
            '</div>' +
            '<div class="hm-foot"><span class="small muted">从 ' + fmtDate(hm.start) + ' 到 ' + (hm.end > hm.today ? '今天' : fmtDate(hm.end)) + '</span>' +
              '<span class="small muted">已连续打卡 <b>' + streak + '</b> 天</span></div>' +
          '</div>' +
        '</section>' +

        '<section class="panel plan-upcoming">' +
          '<div class="panel-head"><h2>即将到期</h2><span class="hint">已掌握待复习</span></div>' +
          '<div class="panel-body">' +
            (scheduled.length
              ? '<div class="up-list">' + scheduled.map(({ c, p }) => '<div class="up-row"><span class="up-dot"></span>' +
                  '<div class="up-main"><b>' + escapeHtml(c.title) + '</b><small>' + (c.mode === 'read' ? '阅读' : '数学') + ' · 间隔 ' + p.interval + ' 天 · ' + fmtRelative(p.lastAt) + '练过</small></div>' +
                  '<span class="chip amber">' + fmtDate(p.dueAt) + '</span></div>').join('') + '</div>'
              : '<div class="mini-empty">还没有等待到期的已掌握题目。做对一道题后，它会按间隔出现在这里。</div>') +
          '</div>' +
        '</section>' +

        '<section class="panel plan-rules span2">' +
          '<div class="panel-head"><h2>复习规则</h2><span class="hint">透明、可解释的间隔复习</span></div>' +
          '<div class="panel-body rules-grid">' +
            '<div class="rule"><span class="rule-n">1</span><b>未练习优先</b><p>新收录的错题立即进入今日队列，排在队列最前面。</p></div>' +
            '<div class="rule"><span class="rule-n">2</span><b>做对拉长间隔</b><p>连续做对会依次安排 1、3、7、14、30、60、120 天后的复习。</p></div>' +
            '<div class="rule"><span class="rule-n">3</span><b>又错了回到明日</b><p>答错或点「不会」会标记为「又错了」，连续做对次数归零并回到队列。</p></div>' +
            '<div class="rule"><span class="rule-n">4</span><b>数据只在本机</b><p>复习进度存在浏览器 localStorage，不登录、不上传；可在设置里备份和恢复。</p></div>' +
          '</div>' +
        '</section>' +
      '</div>' +
    '</section>';

  const startBoardBind = root.querySelectorAll('[data-start-board]');
  startBoardBind.forEach((el) => el.addEventListener('click', () => {
    const all = el.getAttribute('data-all') === '1';
    ctx.startBoard(el.getAttribute('data-start-board'), all ? { limit: 0 } : undefined);
  }));
  root.querySelectorAll('[data-start-card]').forEach((el) => el.addEventListener('click', () => ctx.startCard(el.getAttribute('data-start-card'))));
  const goalSel = root.querySelector('[data-daily-goal]');
  if (goalSel) goalSel.addEventListener('change', () => {
    ctx.applySettings({ dailyGoal: Number(goalSel.value) });
    toast('每日目标已调整为 ' + goalSel.value + ' 题');
    renderPlan(root, ctx);
  });
  const rebuild = root.querySelector('[data-rebuild-plan]');
  if (rebuild) rebuild.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: '按当前掌握度重建复习计划？',
      message: '会重新计算「已掌握」题目的下次复习日期（按上次练习时间 + 当前间隔），不会改变任何答题记录与错题内容。',
      confirmText: '重建计划'
    });
    if (!ok) return;
    const p = loadProgress();
    const t = Date.now();
    Object.keys(p.cards).forEach((id) => {
      const cp = p.cards[id];
      if (!cp || !cp.attempts || cp.status !== 'correct') return;
      const base = cp.lastAt || t;
      cp.dueAt = base + (cp.interval || 1) * DAY;
    });
    if (!saveProgress(p)) {
      toast('重建失败：本机存储空间不足，原有复习计划未改动');
      return;
    }
    ctx.reloadProgress();
    toast('复习计划已按当前掌握度重建');
    renderPlan(root, ctx);
  });
}