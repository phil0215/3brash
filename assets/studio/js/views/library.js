// 三把刷 · 错题资料库
import {
  escapeHtml, fmtRelative, getCardProgress, cardStatus, statusLabel
} from '../store.js';
import { icon } from '../icons.js';
import { emptyBlock, downloadText, toast, confirmDialog } from '../ui.js';

let searchTimer = null;
function clearSearchTimer() {
  if (searchTimer) { clearTimeout(searchTimer); searchTimer = null; }
}

// 错题卷：把（当前筛选出的）错题排成一份可打印的 A4 页面。
// 题目区只放题干图 + 考点/错因，答案与解析统一放最后，方便先自己重做再对答案。
function worksheetHtml(list, heading, day) {
  const esc = escapeHtml;
  const qs = [];
  const ans = [];
  list.forEach((c, i) => {
    const imgs = (c.questionImages || []).map((u) => '<img src="' + esc(u) + '" alt="第 ' + (i + 1) + ' 题题图">').join('');
    const meta = [c.folderPath || c.folderName, c.point ? '考点：' + c.point : '', (c.reasons || []).length ? '错因：' + c.reasons.join('、') : ''].filter(Boolean).join(' · ');
    qs.push('<section class="q">' +
      '<div class="qh"><span class="no">' + (i + 1) + '</span><b>' + esc(c.title) + '</b><span class="tag">' + (c.mode === 'read' ? '阅读' : '数学') + '</span></div>' +
      (meta ? '<div class="meta">' + esc(meta) + '</div>' : '') +
      (imgs ? '<div class="imgs">' + imgs + '</div>' : '<div class="noimg">（这道题在错题本里还没有传题目图，可在错题本里补图后重新导出）</div>') +
      '<div class="blank"></div>' +
      '</section>');
    const sol = (c.solutionText || c.solution || '').trim();
    const hasAns = c.answer || sol || (c.solutionImages || []).length;
    ans.push('<div class="a"><b>' + (i + 1) + '.</b> ' +
      (c.answer ? '<span>答案：<b>' + esc(c.answer) + '</b></span> ' : '') +
      (sol ? '<span class="sol">' + esc(sol).replace(/\n/g, '<br>') + '</span>' : '') +
      ((c.solutionImages || []).length ? '<div class="imgs">' + c.solutionImages.map((u) => '<img src="' + esc(u) + '" alt="第 ' + (i + 1) + ' 题解析图">').join('') + '</div>' : '') +
      (!hasAns ? '<span class="sol">（错题本里还没写答案与解析）</span>' : '') +
      '</div>');
  });
  return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + esc(heading) + '</title><style>' +
    '*{box-sizing:border-box}body{margin:0;padding:28px 32px;font:15px/1.6 -apple-system,"PingFang SC","Microsoft YaHei",sans-serif;color:#111;background:#fff}' +
    'h1{font-size:22px;margin:0 0 2px}.sub{color:#666;font-size:12px;margin-bottom:18px}' +
    '.q{padding:14px 0 18px;border-bottom:1px solid #e5e5e5;break-inside:avoid}' +
    '.qh{display:flex;align-items:baseline;gap:8px}.qh .no{font-weight:700;color:#444}.qh b{font-size:16px}.qh .tag{font-size:11px;color:#666;border:1px solid #ccc;border-radius:99px;padding:0 7px}' +
    '.meta{color:#666;font-size:12px;margin:2px 0 8px}' +
    '.imgs img{display:block;max-width:100%;max-height:520px;margin:6px 0;border:1px solid #e5e5e5}' +
    '.noimg{color:#999;font-size:12px;margin:6px 0}' +
    '.blank{height:70px}' +
    '.answers{break-before:page;border-top:2px solid #111;margin-top:24px;padding-top:14px}' +
    '.answers h2{font-size:18px;margin:0 0 10px}.a{padding:6px 0;border-bottom:1px dashed #ddd;break-inside:avoid}' +
    '.a .sol{color:#333}' +
    '@media print{body{padding:12mm 14mm}}' +
    '</style></head><body>' +
    '<h1>' + esc(heading) + '</h1><div class="sub">三把刷 · 错题卷 · ' + esc(day) + ' · 共 ' + list.length + ' 道</div>' +
    qs.join('') +
    '<div class="answers"><h2>参考答案与解析</h2>' + ans.join('') + '</div>' +
    '</body></html>';
}

// 多选：只在内存里记 id，不碰任何错题数据；筛选条件一变就自动剔除不在当前结果里的 id，
// 保证「已选 N 道」和眼前看到的列表永远对得上。
function selOf(state) {
  if (!state.libSel || typeof state.libSel !== 'object') state.libSel = {};
  return state.libSel;
}
function pruneSelection(state, list) {
  const sel = selOf(state);
  const keep = new Set((list || []).map((c) => c.id));
  Object.keys(sel).forEach((id) => { if (!keep.has(id)) delete sel[id]; });
}
function todayStamp() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function matchQuery(card, q) {
  if (!q) return true;
  const hay = [
    card.title, card.point, card.docTitle, card.paper, card.topic, card.skill,
    card.answer, card.solutionText || card.solution, card.solution2, card.cod, card.trans, card.right, card.wrongopt,
    card.wrong, card.improve, card.vocab, card.srcLabel,
    (card.reasons || []).join(' '), card.folderName, card.folderPath
  ].join(' ').toLowerCase();
  return q.split(/\s+/).every((w) => hay.includes(w));
}

function computeLibrary(ctx) {
  const { data, progress, state } = ctx;
  const now = Date.now();
  const cards = data.cards || [];
  const q = (state.libQuery || '').trim().toLowerCase();
  const mode = state.libMode || 'all';
  const status = state.libStatus || 'all';
  const docId = state.libDoc || 'all';
  const sort = state.libSort || 'recent';
  const limit = state.libLimit || 30;
  const folder = state.libFolder || 'all';

  // 文件夹面板的计数只随学科/文档变化，不随状态/关键词跳动，切换状态时按钮不会突然消失
  const base = cards.filter((c) => {
    if (mode !== 'all' && c.mode !== mode) return false;
    if (docId !== 'all' && c.docId !== docId) return false;
    return true;
  });
  const fmap = new Map();
  base.forEach((c) => {
    const fp = (c.folderPath || c.folderName || '').trim();
    if (!fp) return;
    fmap.set(fp, (fmap.get(fp) || 0) + 1);
  });
  const folders = Array.from(fmap, (kv) => ({ path: kv[0], count: kv[1] }))
    .sort((a, b) => a.path.localeCompare(b.path, 'zh-CN'));
  // 切换文档/学科后，之前选中的文件夹可能已经不在当前范围里：自动回到「全部」，不留下看不见的筛选条件
  const folderActive = folder !== 'all' && folders.some((f) => f.path === folder) ? folder : 'all';

  let list = base.filter((c) => {
    if (folderActive !== 'all' && (c.folderPath || c.folderName || '') !== folderActive) return false;
    if (status !== 'all' && cardStatus(getCardProgress(progress, c.id), now) !== status) return false;
    return matchQuery(c, q);
  });
  const rank = { new: 0, wrong: 1, due: 2, mastered: 3 };
  if (sort === 'recent') list = list.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  if (sort === 'oldest') list = list.slice().sort((a, b) => (a.updatedAt || 0) - (b.updatedAt || 0));
  if (sort === 'title') list = list.slice().sort((a, b) => a.title.localeCompare(b.title, 'zh-CN'));
  if (sort === 'status') list = list.slice().sort((a, b) => rank[cardStatus(getCardProgress(progress, a.id), now)] - rank[cardStatus(getCardProgress(progress, b.id), now)]);
  if (sort === 'doc') list = list.slice().sort((a, b) => (a.docTitle || '').localeCompare(b.docTitle || '', 'zh-CN'));

  const shown = list.slice(0, limit);
  const docs = (data.docs || []).slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const counts = {
    all: cards.length,
    math: cards.filter((c) => c.mode !== 'read').length,
    read: cards.filter((c) => c.mode === 'read').length
  };
  return { cards, progress, state, now, q, mode, status, docId, sort, limit, folder: folderActive, folders, list, shown, docs, counts };
}

function resultsHtml(m) {
  const { cards, progress, state, now, q, docId, folder, list, shown } = m;
  const sel = state.libSel || {};
  const selCount = list.filter((c) => sel[c.id]).length;
  const allOn = list.length > 0 && selCount === list.length;
  return '<div class="lib-summary"><span>找到 <b>' + list.length + '</b> 道错题</span>' +
      (list.length ? '<label class="lib-selall" title="全选当前筛选出的错题"><input type="checkbox" class="lc-checkbox" data-lib-check-all aria-label="全选当前筛选出的错题"' + (allOn ? ' checked' : '') + '><span>全选</span></label>' : '') +
      (docId !== 'all' ? '<span class="chip accent">已按文档筛选 <button type="button" data-lib-doc="all" class="chip-x" aria-label="清除文档筛选">×</button></span>' : '') +
      (folder !== 'all' ? '<span class="chip accent">文件夹：' + escapeHtml(folder) + '<button type="button" data-lib-folder="all" class="chip-x" aria-label="清除文件夹筛选">×</button></span>' : '') +
      (q ? '<span class="chip">关键词：' + escapeHtml(state.libQuery || '') + '</span>' : '') +
      '<button class="btn ghost sm" type="button" data-lib-reset>重置筛选</button></div>' +
    '<div class="lib-list">' +
      (shown.length
        ? shown.map((c) => {
            const st = cardStatus(getCardProgress(progress, c.id), now);
            const qImgs = c.questionImages || [];
            const extraReasons = c.reasons || [];
            const thumb = qImgs[0];
            const hasTags = extraReasons.length || c.solutionText || c.answer || qImgs.length;
            const picked = !!sel[c.id];
            return '<div class="lib-card panel' + (picked ? ' is-sel' : '') + '" data-card-id="' + escapeHtml(c.id) + '">' +
              '<label class="lc-check" title="选择这道错题"><input type="checkbox" class="lc-checkbox" data-lib-check="' + escapeHtml(c.id) + '" aria-label="选择这道错题：' + escapeHtml(c.title) + '"' + (picked ? ' checked' : '') + '></label>' +
              '<div class="lc-thumb' + (thumb ? '' : ' no-img') + '">' + (thumb ? '<img src="' + escapeHtml(thumb) + '" alt="题目缩略图" loading="lazy">' : icon(c.mode === 'read' ? 'read' : 'book', 'lg')) + '</div>' +
              '<div class="lc-main">' +
                '<div class="lc-title-row"><b>' + escapeHtml(c.title) + '</b>' +
                  (c.mode === 'read' ? '<span class="chip blue">阅读</span>' : '<span class="chip accent">数学</span>') +
                  '<span class="chip ' + (st === 'mastered' ? 'green' : st === 'wrong' ? 'red' : st === 'new' ? 'gray' : 'amber') + '">' + statusLabel(st) + '</span>' +
                '</div>' +
                '<div class="lc-meta">' + icon('folder', 'sm') + '<span>' + escapeHtml(c.docTitle) + '</span>' +
                  (c.paper && c.paper !== c.docTitle ? '<span>· ' + escapeHtml(c.paper) + '</span>' : '') +
                  (c.srcLabel && c.srcLabel !== c.docTitle && c.srcLabel !== c.paper ? '<span>· ' + escapeHtml(c.srcLabel) + '</span>' : '') +
                  (c.updatedAt ? '<span>· ' + fmtRelative(c.updatedAt) + '更新</span>' : '') + '</div>' +
                (hasTags
                  ? '<div class="lc-tags">' + extraReasons.slice(0, 4).map((r) => '<span class="chip red">' + escapeHtml(r) + '</span>').join('') +
                    (c.answer ? '<span class="chip">答案 ' + escapeHtml(c.answer.slice(0, 24)) + '</span>' : '') +
                    (c.solutionText ? '<span class="chip gray">含解析</span>' : '') +
                    (qImgs.length ? '<span class="chip gray">' + qImgs.length + ' 张题图</span>' : '') + '</div>'
                  : '') +
              '</div>' +
              '<div class="lc-actions">' +
                '<button class="btn sm primary" type="button" data-start-card="' + escapeHtml(c.id) + '">' + icon('play', 'sm') + '<span>练这题</span></button>' +
                '<button class="btn sm" type="button" data-open-card="' + escapeHtml(c.id) + '">' + icon('eye', 'sm') + '<span>详情</span></button>' +
                '<button class="btn ghost sm lc-del" type="button" data-del-card="' + escapeHtml(c.id) + '" aria-label="删除这道错题：' + escapeHtml(c.title) + '" title="删除这道错题">' + icon('trash', 'sm') + '<span>删除</span></button>' +
              '</div>' +
            '</div>';
          }).join('')
        : '<div class="panel">' + (cards.length
            ? emptyBlock('search', '没有符合条件的错题', '换个条件试试。', '<button class="btn" type="button" data-lib-reset>重置筛选</button>')
            : emptyBlock('book', '错题资料库还是空的', '', '<a class="btn primary" href="#/notebook?new=1">去添加错题</a>')) +
          '</div>') +
    '</div>' +
    (list.length > shown.length
      ? '<div class="lib-more"><button class="btn" type="button" data-lib-more>再显示 30 道（还剩 ' + (list.length - shown.length) + ' 道）</button></div>'
      : '');
}

export function renderLibrary(root, ctx) {
  clearSearchTimer();
  const { data, state } = ctx;
  const cards = data.cards || [];
  // 首页「全部阅读错题 / 全部数学错题」通过 ?mode=read|math 直达筛选；只在地址栏模式变化时应用一次
  // 从某一学科错题本顶栏进来时额外带 scope=read|math：整页只展示该学科（文档、统计、结果都隔离）。
  let hashMode = '';
  let scopeParam = '';
  try {
    const qi = (window.location.hash || '').indexOf('?');
    if (qi >= 0) {
      const qs = new URLSearchParams(window.location.hash.slice(qi + 1));
      const mm = qs.get('mode');
      const ss = qs.get('scope');
      if (mm === 'read' || mm === 'math' || mm === 'all') hashMode = mm;
      if (ss === 'read' || ss === 'math') scopeParam = ss;
    }
  } catch (e) { /* ignore */ }
  const scopedMode = scopeParam;
  if (scopedMode) {
    const key = 'scope:' + scopedMode;
    if (state.libMode !== scopedMode || state.libModeParam !== key) {
      state.libMode = scopedMode;
      state.libModeParam = key;
      state.libDoc = 'all';
      state.libLimit = 30;
    }
  } else if (hashMode) {
    if (state.libModeParam !== hashMode) {
      state.libMode = hashMode;
      state.libModeParam = hashMode;
      state.libDoc = 'all';
      state.libLimit = 30;
    }
  } else if (state.libModeParam) {
    // 从「仅阅读/仅数学」资料库返回普通资料库时恢复全部，不把学科范围遗留在页面状态里
    state.libMode = 'all';
    state.libModeParam = '';
    state.libDoc = 'all';
    state.libLimit = 30;
  }

  const m0 = computeLibrary(ctx);
  const { mode, status, sort, counts } = m0;
  const pageTitle = scopedMode === 'read' ? '阅读错题资料库' : (scopedMode === 'math' ? '数学错题资料库' : '错题资料库');

  root.innerHTML =
    '<section class="page library-view">' +
      '<div class="page-head">' +
        '<div><div class="eyebrow">LIBRARY</div><h1>' + pageTitle + '</h1></div>' +
        '<div class="page-actions">' +
          '<button class="btn" type="button" data-lib-paper title="把当前筛选出的错题导成可打印的错题卷（HTML）">' + icon('download', 'sm') + '<span>导出错题卷</span></button>' +
          '<a class="btn" href="#/notebook" data-lib-open-nb>' + icon('edit', 'sm') + '<span>打开错题本</span></a>' +
        '</div>' +
      '</div>' +
      '<div data-lib-docs></div>' +
      '<div data-lib-folders></div>' +

      '<div class="lib-toolbar panel">' +
        '<div class="search-box grow"><span>' + icon('search', 'sm') + '</span>' +
          '<input class="input" type="search" data-lib-search placeholder="搜索标题、考点、错因、解析、复盘、文件夹…" value="' + escapeHtml(state.libQuery || '') + '"></div>' +
        (scopedMode ? '' : '<div class="seg" role="group" aria-label="学科筛选">' +
          '<button type="button" class="' + (mode === 'all' ? 'on' : '') + '" aria-pressed="' + (mode === 'all' ? 'true' : 'false') + '" data-lib-mode="all">全部 ' + counts.all + '</button>' +
          '<button type="button" class="' + (mode === 'math' ? 'on' : '') + '" aria-pressed="' + (mode === 'math' ? 'true' : 'false') + '" data-lib-mode="math">数学 ' + counts.math + '</button>' +
          '<button type="button" class="' + (mode === 'read' ? 'on' : '') + '" aria-pressed="' + (mode === 'read' ? 'true' : 'false') + '" data-lib-mode="read">阅读 ' + counts.read + '</button>' +
        '</div>') +
        '<select class="input lib-status" data-lib-status aria-label="状态筛选">' +
          [['all', '全部状态'], ['new', '未练习'], ['wrong', '又错了'], ['due', '待复习'], ['mastered', '已掌握']].map(([v, l]) => '<option value="' + v + '"' + (status === v ? ' selected' : '') + '>' + l + '</option>').join('') +
        '</select>' +
        '<select class="input lib-sort" data-lib-sort aria-label="排序">' +
          [['recent', '最近更新'], ['oldest', '最早更新'], ['status', '按掌握状态'], ['doc', '按错题本'], ['title', '按标题']].map(([v, l]) => '<option value="' + v + '"' + (sort === v ? ' selected' : '') + '>' + l + '</option>').join('') +
        '</select>' +
      '</div>' +

      '<div data-lib-results></div>' +
      '<div class="lib-selbar" data-lib-selbar role="region" aria-label="已选错题操作" hidden></div>' +
    '</section>';

  const resultsHost = root.querySelector('[data-lib-results]');
  const docsHost = root.querySelector('[data-lib-docs]');
  const foldersHost = root.querySelector('[data-lib-folders]');
  const search = root.querySelector('[data-lib-search]');
  const statusSel = root.querySelector('[data-lib-status]');
  const sortSel = root.querySelector('[data-lib-sort]');

  const docsHtml = (m) => {
    const dm = m.mode || 'all';
    const visibleDocs = m.docs.filter((d) => (dm === 'all' ? true : (dm === 'read' ? d.mode === 'read' : d.mode !== 'read')));
    const totalCards = dm === 'all' ? m.counts.all : (dm === 'read' ? m.counts.read : m.counts.math);
    if (!totalCards) return '';
    const docsTitle = scopedMode === 'read' ? '阅读错题本文档' : (scopedMode === 'math' ? '数学错题本文档' : '错题本文档');
    const docId = state.libDoc || 'all';
    return '<section class="lib-docs">' +
        '<div class="section-title"><h2>' + docsTitle + '</h2><span class="hint">' + visibleDocs.length + ' 个文档</span></div>' +
        '<div class="lib-doc-row">' +
          '<button class="lib-doc' + (docId === 'all' ? ' active' : '') + '" type="button" aria-pressed="' + (docId === 'all' ? 'true' : 'false') + '" data-lib-doc="all">' +
            '<span class="ld-ic">' + icon('grid') + '</span><div><b>全部文档</b><small>' + totalCards + ' 道错题</small></div></button>' +
          visibleDocs.map((d) => '<div class="lib-doc-wrap' + (docId === d.id ? ' active' : '') + '">' +
            '<button class="lib-doc" type="button" aria-pressed="' + (docId === d.id ? 'true' : 'false') + '" data-lib-doc="' + escapeHtml(d.id) + '">' +
              '<span class="ld-ic ' + (d.mode === 'read' ? 'blue' : '') + '">' + icon(d.mode === 'read' ? 'read' : 'book') + '</span>' +
              '<div><b>' + escapeHtml(d.title) + '</b><small>' + d.cardCount + ' 道 · ' + fmtRelative(d.updatedAt) + '</small></div>' +
            '</button>' +
            '<a class="ld-open" href="#/notebook?id=' + encodeURIComponent(d.id) + '&mode=' + (d.mode === 'read' ? 'read' : 'math') + '" title="在错题本中打开">' + icon('edit', 'sm') + '</a>' +
            '<button class="ld-del" type="button" data-lib-del-doc="' + escapeHtml(d.id) + '" title="删除这本错题本" aria-label="删除错题本：' + escapeHtml(d.title) + '">' + icon('trash', 'sm') + '</button>' +
          '</div>').join('') +
        '</div>' +
      '</section>';
  };
  // 文件夹面板：消费旧编辑器侧栏建的文件夹（多层路径由 store.js 拼成 folderPath）
  // 没有自建文件夹、所有题都只是默认的「数学错题本 / 阅读错题本」时不出这一排：只有「全部」和「数学错题本」两个等价选项，纯属重复噪音
  const DEFAULT_FOLDER_PATHS = ['数学错题本', '阅读错题本'];
  const foldersHtml = (m) => {
    const fs = m.folders || [];
    if (!fs.length) return '';
    if (fs.every((f) => DEFAULT_FOLDER_PATHS.indexOf(f.path) >= 0)) return '';
    const cur = m.folder || 'all';
    const total = fs.reduce((n, f) => n + f.count, 0);
    return '<section class="lib-folders">' +
        '<div class="section-title"><h2>错题文件夹</h2><span class="hint">' + fs.length + ' 个 · ' + total + ' 道</span></div>' +
        '<div class="lib-folder-row">' +
          '<button class="lib-folder' + (cur === 'all' ? ' active' : '') + '" type="button" aria-pressed="' + (cur === 'all' ? 'true' : 'false') + '" data-lib-folder="all"><span>' + icon('grid', 'sm') + '</span><b>全部</b><small>' + total + '</small></button>' +
          fs.map((f) => '<button class="lib-folder' + (cur === f.path ? ' active' : '') + '" type="button" aria-pressed="' + (cur === f.path ? 'true' : 'false') + '" data-lib-folder="' + escapeHtml(f.path) + '" title="' + escapeHtml(f.path) + '"><b>' + escapeHtml(f.path) + '</b><small>' + f.count + '</small></button>').join('') +
        '</div>' +
      '</section>';
  };
  const bindFolders = () => {
    if (!foldersHost) return;
    foldersHost.querySelectorAll('[data-lib-folder]').forEach((b) => b.addEventListener('click', () => {
      clearSearchTimer();
      state.libFolder = b.getAttribute('data-lib-folder');
      state.libLimit = 30;
      syncControls();
      paintResults();
    }));
  };
  const paintFolders = () => {
    if (!foldersHost) return;
    foldersHost.innerHTML = foldersHtml(computeLibrary(ctx));
    bindFolders();
  };

  const bindDocs = () => {
    if (!docsHost) return;
    docsHost.querySelectorAll('[data-lib-doc]').forEach((b) => b.addEventListener('click', () => {
      clearSearchTimer();
      state.libDoc = b.getAttribute('data-lib-doc'); state.libLimit = 30;
      state.libFolder = 'all';
      syncControls();
      paintFolders();
      paintResults();
    }));
    docsHost.querySelectorAll('[data-lib-del-doc]').forEach((b) => b.addEventListener('click', async (e) => {
      e.preventDefault(); e.stopPropagation();
      clearSearchTimer();
      const id = b.getAttribute('data-lib-del-doc');
      const doc = ((ctx.data && ctx.data.docs) || []).find((d) => d.id === id);
      if (!doc) return;
      const ok = await confirmDialog({
        title: '删除这本错题本？',
        message: '《' + doc.title + '》里的 ' + doc.cardCount + ' 道错题会一起永久删除，无法恢复。',
        confirmText: '删除整本', danger: true
      });
      if (!ok) return;
      const res = await ctx.deleteCuotiDoc(id);
      if (res && res.ok) toast('已删除错题本《' + doc.title + '》');
      else toast('删除失败，请再试一次');
    }));
  };
  const paintDocs = () => {
    if (!docsHost) return;
    docsHost.innerHTML = docsHtml(computeLibrary(ctx));
    bindDocs();
  };

  const syncControls = () => {
    root.querySelectorAll('[data-lib-mode]').forEach((b) => {
      const on = b.getAttribute('data-lib-mode') === (state.libMode || 'all');
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const openNb = root.querySelector('[data-lib-open-nb]');
    if (openNb) {
      const mm = state.libMode === 'read' ? 'read' : (state.libMode === 'math' ? 'math' : '');
      openNb.setAttribute('href', mm ? '#/notebook?mode=' + mm : '#/notebook');
    }
    root.querySelectorAll('.lib-docs [data-lib-doc]').forEach((b) => {
      const on = b.getAttribute('data-lib-doc') === (state.libDoc || 'all');
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      const wrap = b.closest('.lib-doc-wrap');
      if (wrap) wrap.classList.toggle('active', on);
    });
    const activeFolder = computeLibrary(ctx).folder || 'all';
    root.querySelectorAll('.lib-folder-row [data-lib-folder]').forEach((b) => {
      const on = b.getAttribute('data-lib-folder') === activeFolder;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (search && search.value !== (state.libQuery || '')) search.value = state.libQuery || '';
    if (statusSel) statusSel.value = state.libStatus || 'all';
    if (sortSel) sortSel.value = state.libSort || 'recent';
  };

  const bindResults = () => {
    if (!resultsHost) return;
    resultsHost.querySelectorAll('[data-lib-reset]').forEach((b) => b.addEventListener('click', resetFilters));
    resultsHost.querySelectorAll('[data-lib-folder]').forEach((b) => b.addEventListener('click', () => {
      clearSearchTimer();
      state.libFolder = b.getAttribute('data-lib-folder');
      state.libLimit = 30;
      syncControls();
      paintResults();
    }));
    resultsHost.querySelectorAll('[data-lib-doc]').forEach((b) => b.addEventListener('click', () => {
      clearSearchTimer();
      state.libDoc = b.getAttribute('data-lib-doc');
      state.libLimit = 30;
      syncControls();
      paintResults();
    }));
    const more = resultsHost.querySelector('[data-lib-more]');
    if (more) more.addEventListener('click', () => {
      clearSearchTimer();
      state.libLimit = (state.libLimit || 30) + 30;
      paintResults();
    });
    const paperBtn = root.querySelector('[data-lib-paper]');
    if (paperBtn) paperBtn.addEventListener('click', () => {
      clearSearchTimer();
      const m = computeLibrary(ctx);
      if (!m.list.length) { toast('当前筛选下没有错题，先调一下筛选再导出'); return; }
      const day = todayStamp();
      const scopeName = scopedMode === 'read' ? '阅读' : (scopedMode === 'math' ? '数学' : '');
      const bits = [scopeName, m.folder !== 'all' ? m.folder : '', m.q ? '搜索「' + m.q + '」' : ''].filter(Boolean).join(' · ');
      downloadText('错题卷-' + day + '.html', worksheetHtml(m.list, '错题卷' + (bits ? ' · ' + bits : ''), day), 'text/html;charset=utf-8');
      toast('错题卷已导出：' + m.list.length + ' 道 · 用浏览器打开即可打印或存 PDF');
    });
    resultsHost.querySelectorAll('[data-start-card]').forEach((b) => b.addEventListener('click', () => {
      clearSearchTimer();
      ctx.startCard(b.getAttribute('data-start-card'));
    }));
    resultsHost.querySelectorAll('[data-open-card]').forEach((b) => b.addEventListener('click', () => {
      clearSearchTimer();
      ctx.openCardModal(b.getAttribute('data-open-card'));
    }));
    resultsHost.querySelectorAll('[data-del-card]').forEach((b) => b.addEventListener('click', async () => {
      clearSearchTimer();
      const id = b.getAttribute('data-del-card');
      const card = ((ctx.data && ctx.data.cards) || []).find((c) => c.id === id);
      if (!card) return;
      const ok = await confirmDialog({
        title: '删除这道错题？',
        message: '「' + card.title + '」会从错题本中永久删除，无法恢复。',
        confirmText: '删除', danger: true
      });
      if (!ok) return;
      const res = await ctx.deleteCuotiCard(id);
      if (res && res.ok) toast(res.docRemoved ? '已删除这道错题（错题本已空，已一并移除）' : '已删除这道错题');
      else toast('删除失败，请再试一次');
    }));
    // 多选：只更新勾选态和底部操作条，不整块重绘，勾选时不丢滚动位置、不闪
    resultsHost.querySelectorAll('[data-lib-check]').forEach((cb) => cb.addEventListener('change', () => {
      clearSearchTimer();
      const sel = selOf(state);
      const id = cb.getAttribute('data-lib-check');
      if (cb.checked) sel[id] = 1; else delete sel[id];
      const cardEl = cb.closest('.lib-card');
      if (cardEl) cardEl.classList.toggle('is-sel', cb.checked);
      syncSelAllBox();
      paintSelBar();
    }));
    const allBox = resultsHost.querySelector('[data-lib-check-all]');
    if (allBox) allBox.addEventListener('change', () => {
      clearSearchTimer();
      const cur = computeLibrary(ctx);
      state.libSel = {};
      if (allBox.checked) cur.list.forEach((c) => { state.libSel[c.id] = 1; });
      paintResults();
    });
  };

  // ---- 错题资料库多选操作条（只在有选中时出现）----
  const selbarHost = root.querySelector('[data-lib-selbar]');
  // 「全选」框的三态：全没选 / 选了一部分（横线）/ 全选
  function syncSelAllBox() {
    const all = resultsHost.querySelector('[data-lib-check-all]');
    if (!all) return;
    const cur = computeLibrary(ctx);
    const sel = selOf(state);
    const n = cur.list.filter((c) => sel[c.id]).length;
    all.checked = cur.list.length > 0 && n === cur.list.length;
    all.indeterminate = n > 0 && n < cur.list.length;
  }
  const paintSelBar = () => {
    if (!selbarHost) return;
    const sel = selOf(state);
    const ids = Object.keys(sel);
    if (!ids.length) {
      if (!selbarHost.hidden) { selbarHost.hidden = true; selbarHost.innerHTML = ''; }
      return;
    }
    selbarHost.hidden = false;
    selbarHost.innerHTML =
      '<span class="lsb-count">已选 ' + ids.length + ' 道</span>' +
      '<span class="lsb-grow"></span>' +
      '<button class="btn primary sm" type="button" data-lib-sel-drill>' + icon('play', 'sm') + '<span>练所选</span></button>' +
      '<button class="btn sm" type="button" data-lib-sel-paper>' + icon('download', 'sm') + '<span>导出所选</span></button>' +
      '<button class="btn ghost sm" type="button" data-lib-sel-clear><span>取消选择</span></button>';
    selbarHost.querySelector('[data-lib-sel-drill]').addEventListener('click', () => {
      clearSearchTimer();
      const cur = selOf(state);
      const chosen = computeLibrary(ctx).list.filter((c) => cur[c.id]).map((c) => c.id);
      if (!chosen.length) { toast('还没有选中的错题'); return; }
      ctx.startCustom(chosen, '错题资料库 · 已选 ' + chosen.length + ' 道', '来自错题资料库的多选');
    });
    selbarHost.querySelector('[data-lib-sel-paper]').addEventListener('click', () => {
      clearSearchTimer();
      const cur = selOf(state);
      const chosen = computeLibrary(ctx).list.filter((c) => cur[c.id]);
      if (!chosen.length) { toast('还没有选中的错题'); return; }
      const day = todayStamp();
      downloadText('错题卷-所选-' + day + '.html', worksheetHtml(chosen, '错题卷 · 所选 ' + chosen.length + ' 道', day), 'text/html;charset=utf-8');
      toast('已导出所选错题卷：' + chosen.length + ' 道 · 用浏览器打开即可打印或存 PDF');
    });
    selbarHost.querySelector('[data-lib-sel-clear]').addEventListener('click', () => {
      clearSearchTimer();
      state.libSel = {};
      paintResults();
    });
  };

  // 局部刷新结果区：输入搜索、切筛选、加载更多都不重建工具条/搜索框，不丢焦点、不闪整页
  const paintResults = () => {
    if (!resultsHost) return;
    const m = computeLibrary(ctx);
    pruneSelection(state, m.list);
    resultsHost.innerHTML = resultsHtml(m);
    bindResults();
    syncSelAllBox();
    paintSelBar();
  };

  function resetFilters() {
    clearSearchTimer();
    state.libQuery = '';
    state.libMode = scopedMode || 'all';
    state.libModeParam = scopedMode ? 'scope:' + scopedMode : '';
    state.libStatus = 'all'; state.libDoc = 'all'; state.libFolder = 'all'; state.libSort = 'recent'; state.libLimit = 30;
    try {
      history.replaceState(null, '', scopedMode ? '#/library?mode=' + scopedMode + '&scope=' + scopedMode : '#/library');
    } catch (e) { /* ignore */ }
    syncControls();
    paintDocs();
    paintFolders();
    paintResults();
  }

  syncControls();
  paintDocs();
  paintFolders();
  paintResults();

  if (search) {
    let composing = false;
    const schedule = () => {
      clearSearchTimer();
      const expect = state.libQuery;
      searchTimer = setTimeout(() => {
        searchTimer = null;
        if (state.route !== 'library' || state.libQuery !== expect) return;
        paintResults();
      }, 160);
    };
    const commit = () => {
      state.libQuery = search.value;
      state.libLimit = 30;
    };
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
  root.querySelectorAll('[data-lib-mode]').forEach((b) => b.addEventListener('click', () => {
    clearSearchTimer();
    const nextMode = b.getAttribute('data-lib-mode');
    state.libMode = nextMode; state.libModeParam = ''; state.libLimit = 30;
    state.libDoc = 'all'; state.libFolder = 'all';
    try { history.replaceState(null, '', nextMode === 'all' ? '#/library' : '#/library?mode=' + nextMode); } catch (e) { /* ignore */ }
    syncControls();
    paintDocs();
    paintFolders();
    paintResults();
  }));
  if (statusSel) statusSel.addEventListener('change', () => {
    clearSearchTimer();
    state.libStatus = statusSel.value; state.libLimit = 30;
    paintResults();
  });
  if (sortSel) sortSel.addEventListener('change', () => {
    clearSearchTimer();
    state.libSort = sortSel.value;
    paintResults();
  });
  root.querySelectorAll('button, a, select').forEach((el) => el.addEventListener('click', clearSearchTimer));
  // 离开资料库就把多选清掉：多选只是一次性操作，下次进来不应还挂着一排「已选」
  if (ctx.setCleanup) ctx.setCleanup(() => { clearSearchTimer(); state.libSel = {}; });
}
