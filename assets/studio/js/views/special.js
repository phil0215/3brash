// 三把刷 · 专项训练
import { escapeHtml, getCardProgress, cardStatus, statusLabel } from '../store.js';
import { icon } from '../icons.js';
import { specialRowHtml, bindBoardCards, boardProgressPct, addHrefForBoard } from '../boardcard.js';
import { emptyBlock, openModal } from '../ui.js';

const GROUP_ICONS = { all: 'grid', cause: 'alert', domain: 'target', point: 'focus', source: 'source', mastery: 'award' };
let searchTimer = null;
function clearSearchTimer() {
  if (searchTimer) { clearTimeout(searchTimer); searchTimer = null; }
}

function computeSpecialBoards(ctx, groups, activeGroup, query, sort) {
  const { progress, boardDefs } = ctx;
  let boards = [];
  if (activeGroup === 'all') {
    groups.forEach((g) => boards.push(...g.boards.map((b) => Object.assign({ _group: g.title }, b))));
  } else {
    const g = groups.find((x) => x.id === activeGroup);
    if (g) boards = g.boards.map((b) => Object.assign({ _group: g.title }, b));
  }
  if (query) {
    boards = boards.filter((b) => (b.title + ' ' + (b.sub || '') + ' ' + (b.desc || '') + ' ' + (b._group || '')).toLowerCase().includes(query));
  }
  // de-dup boards between groups by id when showing all
  if (activeGroup === 'all') {
    const seen = new Set();
    boards = boards.filter((b) => { if (seen.has(b.id)) return false; seen.add(b.id); return true; });
  }
  if (sort === 'count') boards = boards.slice().sort((a, b) => b.count - a.count);
  if (sort === 'weak') boards = boards.slice().sort((a, b) => boardProgressPct(a, progress, Date.now()) - boardProgressPct(b, progress, Date.now()));
  if (sort === 'name') boards = boards.slice().sort((a, b) => a.title.localeCompare(b.title, 'zh-CN'));
  return boards;
}

function specialResultsHtml(boards, activeDef, activeGroup, progress) {
  return '<div class="special-list-head"><div><h2>' + escapeHtml(activeGroup === 'all' ? '全部专项' : activeDef.title) + '</h2>' +
      '<span class="small muted">当前 ' + boards.length + ' 个</span></div>' +
      '<span class="chip gray">' + boards.reduce((a, b) => a + b.count, 0) + ' 题次</span></div>' +
    (boards.length
      ? '<div class="special-list">' + boards.map((b) => specialRowHtml(b, progress)).join('') + '</div>'
      : '<div class="panel">' + emptyBlock('search', '没有匹配的专项', '换个关键词试试。') + '</div>');
}

function bindSpecialResults(host, ctx, cardMap, progress) {
  if (!host) return;
  bindBoardCards(host, ctx);
  host.querySelectorAll('.special-row').forEach((row) => {
    row.addEventListener('click', (e) => {
      clearSearchTimer();
      if (e.target.closest('[data-start-board], a, button')) return;
      const id = row.getAttribute('data-special-id');
      const b = ctx.boardDefs.byId.get(id);
      if (b) openBoardPreview(b, cardMap, progress, ctx);
    });
  });
  host.querySelectorAll('button, a, select').forEach((el) => el.addEventListener('click', clearSearchTimer));
}

export function renderSpecial(root, ctx) {
  clearSearchTimer();
  const { data, progress, boardDefs, state, params } = ctx;
  const groups = boardDefs.specialGroups || [];
  const cardMap = new Map((data.cards || []).map((c) => [c.id, c]));

  if (params && params.group && state.specialGroup !== params.group) {
    state.specialGroup = params.group;
  }
  if (!state.specialGroup || (state.specialGroup !== 'all' && !groups.some((g) => g.id === state.specialGroup))) {
    state.specialGroup = groups.length ? (groups[0].id === 'cause' && groups.length > 1 ? 'all' : groups[0].id) : 'all';
  }
  const activeGroup = state.specialGroup;
  // 分组写进地址栏（replaceState：不新增历史、不触发 hashchange）：刷新 / 前进后退 / 分享都停在同一个分组，
  // 从侧栏「专项训练」进来时也把上次记住的分组带回来。
  if (state.route === 'special') {
    const wantHash = '#/special?group=' + encodeURIComponent(activeGroup);
    if (window.location.hash !== wantHash) {
      try { history.replaceState(null, '', wantHash); } catch (e) { /* ignore */ }
    }
  }
  const totalSpecial = groups.reduce((a, g) => a + g.boards.length, 0);
  const totalTouches = groups.reduce((a, g) => a + g.boards.reduce((x, b) => x + b.count, 0), 0);
  const activeDef = groups.find((g) => g.id === activeGroup);
  const sort = state.specialSort || 'default';

  root.innerHTML =
    '<section class="page special-view">' +
      '<div class="page-head">' +
        '<div><div class="eyebrow">SPECIAL DRILLS</div><h1>专项训练</h1></div>' +
        '<div class="page-actions">' +
          '<button class="btn" type="button" data-go="drill">' + icon('drill', 'sm') + '<span>训练中心</span></button>' +
          '<button class="btn primary" type="button" data-start-board="due"' + (boardDefs.byId.get('due').count ? '' : ' disabled') + '>' + icon('play', 'sm') + '<span>今日待重做 ' + boardDefs.byId.get('due').count + '</span></button>' +
        '</div>' +
      '</div>' +

      (totalSpecial
        ? '<div class="special-layout">' +
            '<aside class="special-side panel">' +
              '<div class="ss-title">' + icon('layers', 'sm') + ' 专项目录</div>' +
              '<button class="ss-item' + (activeGroup === 'all' ? ' active' : '') + '" type="button" aria-pressed="' + (activeGroup === 'all' ? 'true' : 'false') + '" data-special-group="all">' +
                '<span class="ssi-ic">' + icon(GROUP_ICONS.all) + '</span><span class="ssi-main"><b>全部专项</b><small>' + totalSpecial + ' 个专项</small></span><span class="ssi-n">' + totalTouches + '</span></button>' +
              groups.map((g) => '<button class="ss-item' + (activeGroup === g.id ? ' active' : '') + '" type="button" aria-pressed="' + (activeGroup === g.id ? 'true' : 'false') + '" data-special-group="' + escapeHtml(g.id) + '">' +
                '<span class="ssi-ic">' + icon(GROUP_ICONS[g.id] || 'tag') + '</span><span class="ssi-main"><b>' + escapeHtml(g.title) + '</b><small>' + g.boards.length + ' 个专项</small></span>' +
                '<span class="ssi-n">' + g.boards.reduce((a, b) => a + b.count, 0) + '</span></button>').join('') +
            '</aside>' +
            '<div class="special-main">' +
              '<div class="special-toolbar panel">' +
                '<div class="search-box grow"><span>' + icon('search', 'sm') + '</span>' +
                  '<input class="input" type="search" data-special-search placeholder="搜索专项、考点或错因…" value="' + escapeHtml(state.specialQuery || '') + '"></div>' +
                '<select class="input sort-input" data-special-sort aria-label="专项排序">' +
                  '<option value="default"' + (sort === 'default' ? ' selected' : '') + '>默认排序</option>' +
                  '<option value="count"' + (sort === 'count' ? ' selected' : '') + '>按题量从多到少</option>' +
                  '<option value="weak"' + (sort === 'weak' ? ' selected' : '') + '>先练掌握度最低</option>' +
                  '<option value="name"' + (sort === 'name' ? ' selected' : '') + '>按名称排序</option>' +
                '</select>' +
              '</div>' +
              '<div data-special-results></div>' +
            '</div>' +
          '</div>'
        : '<div class="panel">' + emptyBlock('special', '还没有可用的专项训练', '收录错题后自动生成。',
            '<a class="btn primary" href="#/notebook?new=1">去添加错题</a>') + '</div>') +
    '</section>';

  bindBoardCards(root, ctx);
  const resultsHost = root.querySelector('[data-special-results]');
  const paintResults = () => {
    if (!resultsHost) return;
    const query = (state.specialQuery || '').trim().toLowerCase();
    const sort = state.specialSort || 'default';
    const boards = computeSpecialBoards(ctx, groups, activeGroup, query, sort);
    resultsHost.innerHTML = specialResultsHtml(boards, activeDef, activeGroup, progress);
    bindSpecialResults(resultsHost, ctx, cardMap, progress);
  };
  paintResults();
  root.querySelectorAll('[data-special-group]').forEach((b) => {
    b.addEventListener('click', () => {
      clearSearchTimer();
      state.specialGroup = b.getAttribute('data-special-group');
      state.specialQuery = '';
      renderSpecial(root, ctx);
    });
  });
  const search = root.querySelector('[data-special-search]');
  if (search) {
    let composing = false;
    const schedule = () => {
      clearSearchTimer();
      const expect = state.specialQuery;
      searchTimer = setTimeout(() => {
        searchTimer = null;
        if (state.route !== 'special' || state.specialQuery !== expect) return;
        paintResults();
      }, 160);
    };
    const commit = () => { state.specialQuery = search.value; };
    search.addEventListener('compositionstart', () => {
      composing = true;
      clearSearchTimer();
    });
    search.addEventListener('input', () => {
      commit();
      if (composing) return;
      schedule();
    });
    search.addEventListener('compositionend', () => {
      composing = false;
      commit();
      schedule();
    });
  }
  const sortSel = root.querySelector('[data-special-sort]');
  if (sortSel) sortSel.addEventListener('change', () => { clearSearchTimer(); state.specialSort = sortSel.value; paintResults(); });
  root.querySelectorAll('button, a, select').forEach((el) => el.addEventListener('click', clearSearchTimer));
  if (ctx.setCleanup) ctx.setCleanup(clearSearchTimer);


}

function openBoardPreview(board, cardMap, progress, ctx) {
  const now = Date.now();
  const cards = board.cardIds.map((id) => cardMap.get(id)).filter(Boolean);
  if (!cards.length) {
    openModal({
      title: board.title + ' · 暂无题目',
      body: '<p class="small muted" style="line-height:1.7">这个专项还没有可练的题目，等你收录对应错题后会自动生成。</p>',
      foot: '<button class="btn ghost" data-modal-close type="button">关闭</button>' +
        '<a class="btn primary" href="' + addHrefForBoard(board.id) + '">' + icon('note', 'sm') + '<span>去新增错题</span></a>'
    });
    return;
  }
  const list = cards.slice(0, 40).map((c) => {
    const st = cardStatus(getCardProgress(progress, c.id), now);
    return '<div class="preview-row"><span class="pr-ic">' + icon(c.mode === 'read' ? 'read' : 'book') + '</span>' +
      '<div class="pr-main"><b>' + escapeHtml(c.title) + '</b><small>' + escapeHtml(c.folderName) + ' · ' + escapeHtml(c.docTitle) + (c.reasons.length ? ' · ' + escapeHtml(c.reasons.join(' / ')) : '') + '</small></div>' +
      '<span class="chip ' + (st === 'mastered' ? 'green' : st === 'wrong' ? 'red' : st === 'new' ? 'gray' : 'amber') + '">' + statusLabel(st) + '</span></div>';
  }).join('');
  openModal({
    title: board.title + ' · ' + board.count + ' 题',
    wide: true,
    body: '<p class="small muted" style="margin-bottom:12px">' + escapeHtml(board.desc || '') + '</p><div class="preview-list">' + list +
      (cards.length > 40 ? '<div class="small muted" style="padding:8px 2px">还有 ' + (cards.length - 40) + ' 道题未显示…</div>' : '') + '</div>',
    foot: '<button class="btn ghost" data-modal-close type="button">关闭</button>' +
      '<button class="btn primary" type="button" data-preview-start>' + icon('play', 'sm') + '<span>开始这个专项</span></button>',
    onMount(modal, close) {
      const btn = modal.querySelector('[data-preview-start]');
      btn.addEventListener('click', () => { close(); ctx.startBoard(board.id); });
    }
  });
}