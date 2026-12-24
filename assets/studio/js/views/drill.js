// 三把刷 · 训练中心（板块选择）
import { escapeHtml, recordAccuracy } from '../store.js';
import { icon } from '../icons.js';
import { boardCardHtml, boardIcon, boardProgressPct, bindBoardCards, boardToneClass } from '../boardcard.js';
import { loadOrHydrateSession, loadLastResult } from '../session.js';
import { emptyBlock, confirmDialog, toast } from '../ui.js';

export function renderDrill(root, ctx) {
  const { data, progress, settings, boardDefs, state } = ctx;
  const cards = data.cards || [];
  const session = ctx.peekSession ? ctx.peekSession() : loadOrHydrateSession();
  const last = loadLastResult();
  const featured = boardDefs.featured;
  const units = boardDefs.units;
  const groups = boardDefs.specialGroups || [];
  const modeFilter = state.unitMode || 'all';
  const cardMap = new Map(cards.map((c) => [c.id, c]));
  const unitModes = (u) => {
    const modes = new Set();
    if (u.id === 'unit:math') modes.add('math');
    if (u.id === 'unit:read') modes.add('read');
    (u.cardIds || []).forEach((id) => {
      const c = cardMap.get(id);
      if (c) modes.add(c.mode === 'read' ? 'read' : 'math');
    });
    return modes;
  };
  const unitToShow = units.filter((u) => {
    if (modeFilter === 'all') return true;
    return unitModes(u).has(modeFilter);
  });

  const totalCards = boardDefs.byId.get('all').count;
  const dueCount = boardDefs.byId.get('due').count;

  root.innerHTML =
    '<section class="page drill-view">' +
      '<div class="page-head">' +
        '<div><div class="eyebrow">TRAINING HUB</div><h1>训练中心</h1>' +
          '<p class="lede">选一个板块直接开练。题量、顺序和计时会按你的训练设置生效，答题过程和断点会自动保存。</p></div>' +
        '<div class="page-actions">' +
          '<span class="pill-stat">' + icon('layers', 'sm') + ' 共 ' + totalCards + ' 道错题</span>' +
          '<span class="pill-stat amber">' + icon('clock', 'sm') + ' 待重做 ' + dueCount + '</span>' +
        '</div>' +
      '</div>' +

      '<div class="sat-strip"><span class="sat-strip-ic">' + icon('target') + '</span>' +
        '<div class="sat-strip-main"><b>SAT 数学 · 专项训练与全真模考卷</b><span class="small muted">1,245 道题 · 27 个专项 · 4 套单元卷 · 44 题模考，答完立即判分</span></div>' +
        '<a class="btn sm primary" href="#/sat">进入 SAT 数学</a>' +
      '</div>' +

      '<div class="train-options panel">' +
        '<div class="to-item"><span class="to-label">' + icon('filterList', 'sm') + ' 本次题量</span>' +
          '<select class="input sm-input" data-set-session-size aria-label="本次题量">' +
            [10, 20, 30, 50, 0].map((n) => '<option value="' + n + '"' + (Number(settings.sessionSize) === n ? ' selected' : '') + '>' + (n ? n + ' 题' : '全部') + '</option>').join('') +
          '</select></div>' +
        '<div class="to-item"><span class="to-label">' + icon('refresh', 'sm') + ' 出题顺序</span>' +
          '<div class="seg" role="group" aria-label="出题顺序">' +
            '<button type="button" class="' + (!settings.shuffle ? 'on' : '') + '" aria-pressed="' + (!settings.shuffle ? 'true' : 'false') + '" data-set-shuffle="0">按顺序</button>' +
            '<button type="button" class="' + (settings.shuffle ? 'on' : '') + '" aria-pressed="' + (settings.shuffle ? 'true' : 'false') + '" data-set-shuffle="1">随机打乱</button>' +
          '</div></div>' +
        '<div class="to-item grow"><span class="to-label">' + icon('info', 'sm') + ' 规则</span>' +
          '<span class="small muted">答对进入下一轮间隔复习，答错或不会会自动回到明日队列；作答前不会显示答案与解析。</span></div>' +
        '<button class="btn sm" type="button" data-go="settings">' + icon('settings', 'sm') + '<span>训练设置</span></button>' +
      '</div>' +

      (session
        ? '<div class="resume-banner">' +
            '<div class="rb-main"><span class="rb-ic">' + icon('play') + '</span>' +
              '<div><b>上次练习没有做完：' + escapeHtml(session.boardTitle || '练习') + '</b>' +
                '<span class="small muted">已作答 ' + ctx.sessionSummary(session).stats.answered + ' / ' + session.questionIds.length + ' 题 · 自动保存</span></div></div>' +
            '<div class="row"><button class="btn primary" type="button" data-resume-session>' + icon('play', 'sm') + '<span>继续练习</span></button>' +
              '<button class="btn ghost" type="button" data-drop-session>放弃</button></div>' +
          '</div>'
        : '') +

      (last
        ? (() => {
            const lastAcc = recordAccuracy(last);
            const lastAccText = lastAcc == null ? '' : ' · ' + lastAcc + '% 正确率';
            return '<div class="last-result-strip"><span>' + icon('award', 'sm') + ' 上一场：<b>' + escapeHtml(last.boardTitle) + '</b> · 答对 ' + (last.correct || 0) + (last.blank ? ' · 未答 ' + last.blank : '') + lastAccText + '</span>' +
              '<button class="btn ghost sm" type="button" data-open-last-result>查看结果 ' + icon('arrowRight', 'sm') + '</button></div>';
          })()
        : '') +

      (cards.length
        ? '' :
        '<div class="panel" style="margin-bottom:20px">' +
          emptyBlock('book', '还没有可训练的错题', '三把刷会实时读取「错题本」。请先去错题本收录错题，再回到这里开始训练。',
            '<div class="row" style="margin-top:8px"><a class="btn primary" href="#/notebook?new=1">去添加错题</a>' +
            '<button class="btn" type="button" data-refresh-data>' + icon('refresh', 'sm') + '刷新数据</button></div>') +
        '</div>') +

      '<section class="section-block">' +
        '<div class="section-title"><h2>快速开始</h2><span class="hint">按复习状态和收录时间快速进入</span></div>' +
        '<div class="board-grid featured-grid">' + featured.map((b) => boardCardHtml(b, progress)).join('') + '</div>' +
      '</section>' +

      '<section class="section-block">' +
        '<div class="section-title"><h2>错题本</h2>' +
          '<div class="seg" role="group" aria-label="学科筛选">' +
            '<button type="button" class="' + (modeFilter === 'all' ? 'on' : '') + '" aria-pressed="' + (modeFilter === 'all' ? 'true' : 'false') + '" data-unit-mode="all">全部</button>' +
            '<button type="button" class="' + (modeFilter === 'math' ? 'on' : '') + '" aria-pressed="' + (modeFilter === 'math' ? 'true' : 'false') + '" data-unit-mode="math">数学</button>' +
            '<button type="button" class="' + (modeFilter === 'read' ? 'on' : '') + '" aria-pressed="' + (modeFilter === 'read' ? 'true' : 'false') + '" data-unit-mode="read">阅读</button>' +
          '</div></div>' +
        '<div class="unit-grid">' + unitToShow.map((u) => unitCardHtml(u, progress)).join('') +
          '<a class="unit-add" href="#/notebook?new=1"><span class="ua-ic">' + icon('edit') + '</span><b>新建 / 编辑错题</b><span>录入错题或整理已有错题本</span></a>' +
        '</div>' +
      '</section>' +

      '<section class="section-block">' +
        '<div class="section-title"><h2>专项训练</h2><span class="hint">' + groups.length + ' 类专项分组</span>' +
          '<button class="btn ghost sm" type="button" data-go="special">全部专项 ' + icon('arrowRight', 'sm') + '</button></div>' +
        (groups.length
          ? '<div class="special-preview-grid">' + groups.map((g) => '<a class="special-preview panel" href="#/special?group=' + encodeURIComponent(g.id) + '">' +
              '<div class="sp-head"><span class="sp-ic">' + icon(g.id === 'cause' ? 'alert' : g.id === 'domain' ? 'target' : g.id === 'point' ? 'focus' : g.id === 'source' ? 'source' : 'award') + '</span>' +
                '<div><b>' + escapeHtml(g.title) + '</b><span>' + g.boards.length + ' 个专项 · ' + g.boards.reduce((a, b) => a + b.count, 0) + ' 题次</span></div>' +
                icon('chevronRight', 'sm') + '</div>' +
              '<p>' + escapeHtml(g.desc) + '</p>' +
              '<div class="sp-tags">' + g.boards.slice(0, 3).map((b) => '<span class="chip">' + escapeHtml(b.title) + ' ' + b.count + '</span>').join('') +
                (g.boards.length > 3 ? '<span class="chip gray">+' + (g.boards.length - 3) + '</span>' : '') + '</div>' +
            '</a>').join('') + '</div>'
          : '<div class="panel">' + emptyBlock('special', '暂无可用的专项', '收录错题并标记错因后，会自动按错因、考点、题源与掌握度生成专项。') + '</div>') +
      '</section>' +
    '</section>';

  bindBoardCards(root, ctx);
  const sel = root.querySelector('[data-set-session-size]');
  if (sel) sel.addEventListener('change', () => {
    ctx.applySettings({ sessionSize: Number(sel.value) });
    toast(Number(sel.value) ? '每次最多练 ' + sel.value + ' 题' : '每次练习全部题目');
  });
  root.querySelectorAll('[data-set-shuffle]').forEach((b) => b.addEventListener('click', () => {
    ctx.applySettings({ shuffle: b.getAttribute('data-set-shuffle') === '1' });
    renderDrill(root, ctx);
  }));
  root.querySelectorAll('[data-unit-mode]').forEach((b) => b.addEventListener('click', () => {
    state.unitMode = b.getAttribute('data-unit-mode');
    renderDrill(root, ctx);
  }));
  const resume = root.querySelector('[data-resume-session]');
  if (resume) resume.addEventListener('click', () => ctx.resumeActiveSession());
  const drop = root.querySelector('[data-drop-session]');
  if (drop) drop.addEventListener('click', async () => {
    const ok = await confirmDialog({ title: '放弃上次练习？', message: '当前未提交的作答记录会被丢弃，已经交卷的练习不受影响。', confirmText: '放弃练习', danger: true });
    if (ok) { ctx.dropActiveSession(); renderDrill(root, ctx); }
  });
  const lastBtn = root.querySelector('[data-open-last-result]');
  if (lastBtn) lastBtn.addEventListener('click', () => { window.location.hash = '#/drill/result'; });
  const refresh = root.querySelector('[data-refresh-data]');
  if (refresh) refresh.addEventListener('click', () => ctx.reloadData());
}

function unitCardHtml(u, progress) {
  const pctv = boardProgressPct(u, progress, Date.now());
  const tone = boardToneClass(u.tone);
  return '<button class="unit-card panel" type="button" data-start-board="' + escapeHtml(u.id) + '"' + (u.count ? '' : ' disabled') + '>' +
    '<span class="uc-top"><span class="uc-ic tone-' + tone + '">' + icon(boardIcon(u)) + '</span>' +
      '<span class="chip ' + (u.count ? 'gray' : 'red') + '">' + u.count + ' 道</span></span>' +
    '<span class="uc-title">' + escapeHtml(u.title) + '</span>' +
    '<span class="uc-sub">' + escapeHtml(u.sub || '') + '</span>' +
    '<span class="uc-progress"><span class="bar ' + (tone === 'blue' ? 'blue' : '') + '"><i style="width:' + pctv + '%"></i></span>' +
      '<span class="small muted">' + (u.count ? '已掌握 ' + pctv + '%' : '暂无错题') + '</span></span>' +
  '</button>';
}