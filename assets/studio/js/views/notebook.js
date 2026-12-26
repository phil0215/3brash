// 三把刷 · 错题本（录入 / 编辑）
// 原独立错题首页（/home/）已移除：错题列表与检索统一在 Studio 的「错题资料库」，
// 这里只保留录入与编辑能力：数学/阅读错题直接嵌入旧版同源编辑器（读写同一份 IndexedDB），
// 新建错题通过编辑器自带的「新建错题」面板创建（支持数学 / 阅读两种模板）。
import { escapeHtml, fmtRelative } from '../store.js';
import { icon } from '../icons.js';
import { toast, confirmDialog } from '../ui.js';
import { mountRecorder } from './recorder.js';

// 录制中保护：录题视图是路由页，浏览器后退或程序改 hash 会触发路由重绘并销毁录制器。
// 录制开始时在当前地址上再压一条同 URL 的历史哨兵，后退先被哨兵与 app 的 popstate 守卫拦下；
// 程序跳转则由 app 的 hashchange 守卫退回，确保已录内容不会在用户不知情时丢失。
let liveRecApi = null;
let recGuardPushed = false;

export function isNotebookRecording() {
  return !!(liveRecApi && liveRecApi.isRecording());
}

function pushRecGuard(mode) {
  if (recGuardPushed) return;
  try {
    const base = history.state && typeof history.state === 'object' ? history.state : {};
    const m = mode === 'read' ? 'read' : 'math';
    history.pushState(Object.assign({}, base, { __sbRecGuard: 1 }), '', location.pathname + location.search + '#/notebook?mode=' + m + '&tab=record');
    recGuardPushed = true;
  } catch (e) { /* 压栈失败时仍由 hashchange 守卫兜底 */ }
}

function dropRecGuard() {
  if (!recGuardPushed) return;
  recGuardPushed = false;
  try { history.back(); } catch (e) { /* ignore */ }
}

// 极端兜底：旧 Service Worker 把旧版阅读/数学页和旧版工作台混在一起时，可能把编辑器地址重定向成第二层工作台。
// 这里清掉本项目缓存并带 ?fresh= 重载一次；15 秒内已经修过就不再自动重载，避免死循环。
function healStudioCacheAndReload() {
  let now = Date.now(), last = 0;
  try { last = Number(sessionStorage.getItem('cuoti:studio:heal-at:v1') || 0); } catch (e) { /* ignore */ }
  if (now - last < 15000) return false;
  try { sessionStorage.setItem('cuoti:studio:heal-at:v1', String(now)); } catch (e) { /* ignore */ }
  const jobs = [];
  try {
    if ('serviceWorker' in navigator && navigator.serviceWorker.getRegistrations) {
      jobs.push(navigator.serviceWorker.getRegistrations().then((rs) => Promise.all(rs.map((r) => r.unregister().catch(() => {})))).catch(() => {}));
    }
  } catch (e) { /* ignore */ }
  try {
    if (window.caches && caches.keys) {
      jobs.push(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.indexOf('cuoti-') === 0).map((k) => caches.delete(k).catch(() => {})))).catch(() => {}));
    }
  } catch (e) { /* ignore */ }
  Promise.all(jobs).catch(() => {}).then(() => {
    try {
      const u = new URL(location.href);
      u.searchParams.set('fresh', String(now));
      location.replace(u.pathname + u.search + u.hash);
    } catch (e) { location.reload(); }
  });
  return true;
}

// 顶栏计数按当前错题本学科独立统计，阅读错题本不再把数学篇数/道数混进来。
export function notebookMetaText(data, mode) {
  const read = mode === 'read';
  const docs = ((data && data.docs) || []).filter((d) => (read ? d.mode === 'read' : d.mode !== 'read')).length;
  const cards = ((data && data.cards) || []).filter((c) => (read ? c.mode === 'read' : c.mode !== 'read')).length;
  return cards ? docs + ' 篇错题 · 共 ' + cards + ' 道' : '0 篇错题';
}

function docsOf(ctx) {
  return (ctx.data && Array.isArray(ctx.data.docs)) ? ctx.data.docs : [];
}
function recentDoc(ctx, mode) {
  const list = docsOf(ctx).filter((d) => (mode === 'read' ? d.mode === 'read' : d.mode !== 'read'));
  list.sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
  return list[0] || null;
}
function editorSrc(mode, docId) {
  const base = '/3brash/' + (mode === 'read' ? 'reading' : 'math') + '/?embed=1';
  return base + (docId ? '&id=' + encodeURIComponent(docId) : '');
}

// 「打开时直接进入上次的错题本」设置开启时用：记住每个学科最后一次打开的错题本文件 id
const LAST_DOC_KEY = 'cuoti:studio:last-notebook:v1';
function readLastDocs() {
  try {
    const v = JSON.parse(localStorage.getItem(LAST_DOC_KEY) || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch (e) { return {}; }
}
function lastDocId(mode) {
  const v = readLastDocs()[mode === 'read' ? 'read' : 'math'];
  return typeof v === 'string' ? v : '';
}
function rememberLastDoc(mode, id) {
  if (!id) return;
  try {
    const map = readLastDocs();
    map[mode === 'read' ? 'read' : 'math'] = String(id);
    localStorage.setItem(LAST_DOC_KEY, JSON.stringify(map));
  } catch (e) { /* 存不下只影响下次直达，不影响编辑 */ }
}
function forgetLastDoc(mode, id) {
  try {
    const key = mode === 'read' ? 'read' : 'math';
    const map = readLastDocs();
    if (map[key] === String(id)) { delete map[key]; localStorage.setItem(LAST_DOC_KEY, JSON.stringify(map)); }
  } catch (e) { /* ignore */ }
}

// 点击错题本名字原地改名：回车/失焦保存，Esc 取消；空白名不保存。
function startDocRename(btn, doc, ctx) {
  if (!btn || !doc || !btn.isConnected || btn.dataset.renaming === '1') return;
  btn.dataset.renaming = '1';
  const titleWrap = btn.closest('.nb-doc-title');
  if (titleWrap) titleWrap.classList.add('is-renaming');
  const old = String(doc.title || '');
  const input = document.createElement('input');
  input.className = 'nb-doc-name-input';
  input.type = 'text';
  input.maxLength = 60;
  input.value = old;
  input.setAttribute('aria-label', '错题本名字');
  input.setAttribute('autocomplete', 'off');
  input.setAttribute('enterkeyhint', 'done');
  btn.replaceWith(input);
  let done = false;
  const restore = () => {
    delete btn.dataset.renaming;
    if (titleWrap) titleWrap.classList.remove('is-renaming');
    if (input.isConnected) input.replaceWith(btn);
  };
  const finish = async (save) => {
    if (done) return;
    done = true;
    const val = input.value.replace(/\s+/g, ' ').trim().slice(0, 60).trim();
    if (!save || !val || val === old) { restore(); return; }
    input.disabled = true;
    if (ctx && typeof ctx.renameCuotiDoc === 'function') {
      const res = await ctx.renameCuotiDoc(doc.id, val);
      if (res && res.ok) { if (res.title && res.title !== val) toast('已改名为《' + res.title + '》'); else toast('已改名为《' + val + '》'); return; }
    }
    input.disabled = false;
    restore();
    toast('改名失败，请再试一次');
  };
  input.addEventListener('click', (e) => e.stopPropagation());
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); finish(true); }
    else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
  });
  input.addEventListener('blur', () => { finish(true); });
  try { input.focus({ preventScroll: true }); input.select(); } catch (e) { input.focus(); }
}

// 错题本列表（仓库）：从侧栏点「数学错题本 / 阅读错题本」先看到该学科的全部分本，
// 点某一本再进入它在旧编辑器里的文件；设置里可开启「直接打开上次的错题」跳过这个列表。
function renderNotebookList(root, ctx, curMode) {
  const isRead = curMode === 'read';
  const ctxLabel = isRead ? '阅读错题本' : '数学错题本';
  const recLabel = isRead ? '录阅读错题' : '录数学错题';
  const libLabel = isRead ? '阅读错题资料库' : '数学错题资料库';
  const libTitle = isRead ? '查看阅读错题资料库' : '查看数学错题资料库';
  const newLabel = isRead ? '新建阅读错题' : '新建数学错题';
  const toolsLabel = isRead ? '阅读错题本工具' : '数学错题本工具';
  const list = docsOf(ctx)
    .filter((d) => (isRead ? d.mode === 'read' : d.mode !== 'read'))
    .slice()
    .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
  const totalCards = list.reduce((n, d) => n + (d.cardCount || 0), 0);

  const docCard = (d) => {
    const cards = Array.isArray(d.cards) ? d.cards : [];
    const first = cards[0] || {};
    const thumb = (first.questionImages || [])[0] || '';
    const defaultFolder = isRead ? '阅读错题本' : '数学错题本';
    const folder = d.folderName && d.folderName !== defaultFolder ? d.folderName : '';
    const preview = cards.slice(0, 3).map((c) => c.point || c.title || c.wrong || '').filter(Boolean);
    return '<article class="nb-doc-card" data-nb-doc="' + escapeHtml(d.id) + '">' +
      '<div class="nb-doc-open" role="button" tabindex="0" data-doc-open="' + escapeHtml(d.id) + '" aria-label="打开错题本：' + escapeHtml(d.title) + '">' +
        '<span class="nb-doc-thumb' + (thumb ? '' : ' no-img') + '">' + (thumb ? '<img src="' + escapeHtml(thumb) + '" alt="" loading="lazy">' : icon(isRead ? 'read' : 'book', 'lg')) + '</span>' +
        '<span class="nb-doc-info">' +
          '<span class="nb-doc-title"><span class="nb-doc-name">' + escapeHtml(d.title) + '</span><button class="nb-doc-edit" type="button" data-doc-rename="' + escapeHtml(d.id) + '" title="重命名错题本" aria-label="重命名错题本：' + escapeHtml(d.title) + '">' + icon('pen', 'sm') + '</button></span>' +
          '<small>' + (d.cardCount || 0) + ' 道错题 · ' + fmtRelative(d.updatedAt) + '更新' + (folder ? ' · ' + escapeHtml(folder) : '') + '</small>' +
          (preview.length ? '<em>' + escapeHtml(preview.join(' / ')) + '</em>' : '') +
        '</span>' +
        icon('chevronRight', 'nb-doc-go') +
      '</div>' +
      '<button class="nb-doc-del" type="button" data-doc-del="' + escapeHtml(d.id) + '" title="删除这本错题本" aria-label="删除错题本：' + escapeHtml(d.title) + '">' + icon('trash', 'sm') + '</button>' +
    '</article>';
  };

  root.innerHTML =
    '<section class="notebook-view nb-list-view" data-nb-list="' + curMode + '">' +
      '<h1 class="nb-sr-title">' + ctxLabel + '列表</h1>' +
      '<header class="notebook-bar">' +
        '<div class="notebook-tabs" role="group" aria-label="' + toolsLabel + '">' +
          '<a class="nb-tab" href="#/' + (isRead ? 'reading' : 'sat') + '">' + icon(isRead ? 'read' : 'sigma', 'sm') + '<span>' + (isRead ? '阅读训练' : '数学训练') + '</span></a>' +
          '<span class="nb-tab active nb-tab-current" aria-current="page">' + icon(isRead ? 'read' : 'wrongBook', 'sm') + '<span>' + ctxLabel + '</span></span>' +
          '<a class="nb-tab" href="#/notebook?mode=' + curMode + '&tab=record">' + icon('video', 'sm') + '<span>' + recLabel + '</span></a>' +
          '<a class="nb-tab" href="#/library?mode=' + curMode + '&scope=' + curMode + '" title="' + libTitle + '">' + icon('library', 'sm') + '<span>' + libLabel + '</span></a>' +
        '</div>' +
        '<div class="notebook-actions">' +
          '<span class="notebook-meta" data-nb-meta>' + (list.length ? list.length + ' 本错题本 · 共 ' + totalCards + ' 道' : '0 本错题本') + '</span>' +
          (isRead ? '' : '<a class="btn sm" href="#/notebook?mode=math&causes=1" title="打开数学错题本的错因库">' + icon('alert', 'sm') + '<span>数学错因库</span></a>') +
          '<button class="btn sm primary" type="button" data-nb-new>' + icon('note', 'sm') + '<span>' + newLabel + '</span></button>' +
        '</div>' +
      '</header>' +
      '<div class="nb-list-body">' +
        (list.length
          ? '<div class="nb-list-head"><div><h2>全部' + ctxLabel + '</h2><p>点开一本错题本继续编辑；删除错题本会同时移除里面的错题。</p></div></div>' +
            '<div class="nb-doc-grid">' + list.map(docCard).join('') + '</div>'
          : '<div class="nb-list-empty">' +
              '<span class="nb-empty-ic">' + icon(isRead ? 'read' : 'wrongBook', 'lg') + '</span>' +
              '<h2>还没有' + ctxLabel + '</h2>' +
              '<p>新建第一本错题本，开始整理错题。</p>' +
              '<button class="btn primary" type="button" data-nb-new>' + icon('note', 'sm') + '<span>' + newLabel + '</span></button>' +
            '</div>') +
      '</div>' +
    '</section>';

  root.querySelectorAll('[data-nb-new]').forEach((b) => b.addEventListener('click', () => {
    window.location.hash = '#/notebook?mode=' + curMode + '&new=1';
  }));
  root.querySelectorAll('[data-doc-open]').forEach((b) => {
    const open = () => {
      const id = b.getAttribute('data-doc-open');
      if (id) window.location.hash = '#/notebook?mode=' + curMode + '&id=' + encodeURIComponent(id);
    };
    b.addEventListener('click', (e) => {
      if (e.target && e.target.closest && e.target.closest('[data-doc-rename]')) return;
      open();
    });
    b.addEventListener('keydown', (e) => {
      if (e.target !== b || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault(); open();
    });
  });
  root.querySelectorAll('[data-doc-rename]').forEach((b) => b.addEventListener('click', (e) => {
    e.preventDefault(); e.stopPropagation();
    const id = b.getAttribute('data-doc-rename');
    const doc = list.find((d) => d.id === id);
    const titleEl = b.closest('.nb-doc-title') && b.closest('.nb-doc-title').querySelector('.nb-doc-name');
    if (doc && titleEl) startDocRename(titleEl, doc, ctx);
  }));
  root.querySelectorAll('[data-doc-del]').forEach((b) => b.addEventListener('click', async (e) => {
    e.preventDefault(); e.stopPropagation();
    const id = b.getAttribute('data-doc-del');
    const doc = list.find((d) => d.id === id);
    if (!doc) return;
    const ok = await confirmDialog({
      title: '删除这本错题本？',
      message: '《' + doc.title + '》里的 ' + (doc.cardCount || 0) + ' 道错题会一起永久删除，无法恢复。',
      confirmText: '删除整本', danger: true
    });
    if (!ok) return;
    forgetLastDoc(curMode, id);
    const res = await ctx.deleteCuotiDoc(id);
    if (res && res.ok) toast('已删除错题本《' + doc.title + '》');
    else toast('删除失败，请再试一次');
  }));
}

// 总仓库：数学 + 阅读的全部错题本合并在这里，不属于任何学科分类；
// 点开任意一本进入对应学科的编辑器查看与编辑，返回时回到总仓库。
export function renderWarehouse(root, ctx) {
  const allDocs = docsOf(ctx)
    .filter((d) => d && d.id)
    .slice()
    .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
  const counts = {
    all: allDocs.length,
    math: allDocs.filter((d) => d.mode !== 'read').length,
    read: allDocs.filter((d) => d.mode === 'read').length
  };
  const totalCards = allDocs.reduce((n, d) => n + (d.cardCount || 0), 0);
  const st = ctx.state || (ctx.state = {});
  if (st.warehouseMode !== 'math' && st.warehouseMode !== 'read') st.warehouseMode = 'all';
  let mode = st.warehouseMode;

  const openHref = (d) => '#/notebook?mode=' + (d.mode === 'read' ? 'read' : 'math') +
    '&id=' + encodeURIComponent(d.id) + '&from=warehouse';

  const docCard = (d) => {
    const isRead = d.mode === 'read';
    const cards = Array.isArray(d.cards) ? d.cards : [];
    const first = cards[0] || {};
    const thumb = (first.questionImages || [])[0] || '';
    const defaultFolder = isRead ? '阅读错题本' : '数学错题本';
    const folder = d.folderName && d.folderName !== defaultFolder ? d.folderName : '';
    const preview = cards.slice(0, 3).map((c) => c.point || c.title || c.wrong || '').filter(Boolean);
    return '<article class="nb-doc-card wh-doc-card" data-wh-doc="' + escapeHtml(d.id) + '">' +
      '<div class="nb-doc-open" role="button" tabindex="0" data-wh-open="' + escapeHtml(d.id) + '" data-wh-doc-mode="' + (isRead ? 'read' : 'math') + '" aria-label="打开并编辑错题本：' + escapeHtml(d.title) + '" title="查看并编辑">' +
        '<span class="nb-doc-thumb' + (thumb ? '' : ' no-img') + '">' + (thumb ? '<img src="' + escapeHtml(thumb) + '" alt="" loading="lazy">' : icon(isRead ? 'read' : 'book', 'lg')) + '</span>' +
        '<span class="nb-doc-info">' +
          '<span class="wh-doc-head"><span class="nb-doc-title"><span class="nb-doc-name">' + escapeHtml(d.title) + '</span><button class="nb-doc-edit" type="button" data-wh-rename="' + escapeHtml(d.id) + '" title="重命名错题本" aria-label="重命名错题本：' + escapeHtml(d.title) + '">' + icon('pen', 'sm') + '</button></span><span class="chip ' + (isRead ? 'blue' : 'accent') + '">' + (isRead ? '阅读' : '数学') + '</span></span>' +
          '<small>' + (d.cardCount || 0) + ' 道错题 · ' + fmtRelative(d.updatedAt) + '更新' + (folder ? ' · ' + escapeHtml(folder) : '') + '</small>' +
          (preview.length ? '<em>' + escapeHtml(preview.join(' / ')) + '</em>' : '') +
        '</span>' +
        icon('chevronRight', 'nb-doc-go') +
      '</div>' +
      '<button class="nb-doc-del" type="button" data-wh-del="' + escapeHtml(d.id) + '" title="删除这本错题本" aria-label="删除错题本：' + escapeHtml(d.title) + '">' + icon('trash', 'sm') + '</button>' +
    '</article>';
  };

  const resultsHtml = (list) => {
    if (allDocs.length && list.length) {
      return '<div class="nb-doc-grid wh-doc-grid">' + list.map(docCard).join('') + '</div>';
    }
    if (!allDocs.length) {
      return '<div class="panel wh-empty">' +
        '<span class="wh-empty-ic">' + icon('layers', 'lg') + '</span>' +
        '<h2>总仓库还是空的</h2>' +
        '<p>新建数学或阅读错题，之后都会出现在这里。</p>' +
        '<div class="wh-empty-actions">' +
          '<a class="btn primary" href="#/notebook?mode=math&new=1&from=warehouse">' + icon('note', 'sm') + '<span>新建数学错题</span></a>' +
          '<a class="btn primary" href="#/notebook?mode=read&new=1&from=warehouse">' + icon('note', 'sm') + '<span>新建阅读错题</span></a>' +
        '</div>' +
      '</div>';
    }
    return '<div class="panel wh-empty">' +
      '<span class="wh-empty-ic">' + icon('search', 'lg') + '</span>' +
      '<h2>当前筛选下还没有错题本</h2>' +
      '<p>换个条件试试。</p>' +
      '<button class="btn primary" type="button" data-wh-mode="all">重置筛选</button>' +
    '</div>';
  };

  root.innerHTML =
    '<section class="page warehouse-view" data-warehouse-view>' +
      '<div class="page-head">' +
        '<div><h1>总仓库</h1>' +
          '<p class="lede">数学与阅读的全部错题本都在这里，点开任意一本就能查看和编辑。</p></div>' +
        '<div class="page-actions">' +
          '<a class="btn" href="#/notebook?mode=math&new=1&from=warehouse">' + icon('note', 'sm') + '<span>新建数学错题</span></a>' +
          '<a class="btn" href="#/notebook?mode=read&new=1&from=warehouse">' + icon('note', 'sm') + '<span>新建阅读错题</span></a>' +
        '</div>' +
      '</div>' +
      '<div class="wh-toolbar panel">' +
        '<div class="seg" role="group" aria-label="学科筛选">' +
          [['all', '全部'], ['math', '数学'], ['read', '阅读']].map(([v, label]) =>
            '<button type="button" class="' + (mode === v ? 'on' : '') + '" aria-pressed="' + (mode === v ? 'true' : 'false') + '" data-wh-mode="' + v + '">' + label + ' ' + counts[v] + '</button>').join('') +
        '</div>' +
        '<span class="wh-meta" data-wh-meta>共 ' + counts.all + ' 本 · ' + totalCards + ' 道</span>' +
      '</div>' +
      '<div data-wh-results></div>' +
    '</section>';

  const resultsHost = root.querySelector('[data-wh-results]');

  const syncControls = () => {
    root.querySelectorAll('[data-wh-mode]').forEach((b) => {
      const on = b.getAttribute('data-wh-mode') === mode;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  };

  const bindResults = () => {
    resultsHost.querySelectorAll('[data-wh-open]').forEach((b) => {
      const open = () => {
        const id = b.getAttribute('data-wh-open');
        const doc = allDocs.find((d) => d.id === id);
        if (!doc) return;
        window.location.hash = openHref(doc);
      };
      b.addEventListener('click', (e) => {
        if (e.target && e.target.closest && e.target.closest('[data-wh-rename]')) return;
        open();
      });
      b.addEventListener('keydown', (e) => {
        if (e.target !== b || (e.key !== 'Enter' && e.key !== ' ')) return;
        e.preventDefault(); open();
      });
    });
    resultsHost.querySelectorAll('[data-wh-rename]').forEach((b) => b.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      const id = b.getAttribute('data-wh-rename');
      const doc = allDocs.find((d) => d.id === id);
      const titleEl = b.closest('.nb-doc-title') && b.closest('.nb-doc-title').querySelector('.nb-doc-name');
      if (doc && titleEl) startDocRename(titleEl, doc, ctx);
    }));
    resultsHost.querySelectorAll('[data-wh-del]').forEach((b) => b.addEventListener('click', async (e) => {
      e.preventDefault(); e.stopPropagation();
      const id = b.getAttribute('data-wh-del');
      const doc = allDocs.find((d) => d.id === id);
      if (!doc) return;
      const ok = await confirmDialog({
        title: '删除这本错题本？',
        message: '《' + doc.title + '》里的 ' + (doc.cardCount || 0) + ' 道错题会一起永久删除，无法恢复。',
        confirmText: '删除整本', danger: true
      });
      if (!ok) return;
      forgetLastDoc(doc.mode === 'read' ? 'read' : 'math', id);
      const res = await ctx.deleteCuotiDoc(id);
      if (res && res.ok) toast('已删除错题本《' + doc.title + '》');
      else toast('删除失败，请再试一次');
    }));
    resultsHost.querySelectorAll('[data-wh-mode]').forEach((b) => b.addEventListener('click', () => {
      st.warehouseMode = 'all';
      paint();
    }));
  };

  const paint = () => {
    mode = st.warehouseMode === 'math' || st.warehouseMode === 'read' ? st.warehouseMode : 'all';
    const list = allDocs.filter((d) => {
      if (mode === 'all') return true;
      return mode === 'read' ? d.mode === 'read' : d.mode !== 'read';
    });
    syncControls();
    resultsHost.innerHTML = resultsHtml(list);
    bindResults();
  };

  root.querySelectorAll('[data-wh-mode]').forEach((b) => b.addEventListener('click', () => {
    const next = b.getAttribute('data-wh-mode');
    st.warehouseMode = next === 'math' || next === 'read' ? next : 'all';
    paint();
  }));
  paint();
}

export function renderNotebook(root, ctx) {
  const p = ctx.params || {};
  const wantsNew = p.new === '1' || p.new === 'true';
  const wantsRecord = p.tab === 'record' || p.record === '1';
  const wantsCauses = p.causes === '1';
  const fromWarehouse = p.from === 'warehouse';
  let curMode = p.mode === 'read' || p.mode === 'reading' ? 'read' : (p.mode === 'math' ? 'math' : '');
  let frameDocId = p.id || '';
  // 失效的旧链接（文档已删除）不能把空白编辑器塞给用户：回到最近一篇同科错题
  if (frameDocId && !docsOf(ctx).some((d) => d.id === frameDocId)) frameDocId = '';
  // 错因库只属于数学错题本：旧链接若带 mode=read&causes=1，直接切到数学错题本再打开
  if (wantsCauses && curMode !== 'math') {
    window.location.hash = '#/notebook?mode=math&causes=1';
    return;
  }
  if (!curMode) {
    if (frameDocId) {
      const d = docsOf(ctx).find((x) => x.id === frameDocId);
      curMode = d && d.mode === 'read' ? 'read' : 'math';
    } else {
      curMode = 'math';
    }
  }
  const isRead = curMode === 'read';
  const recSubject = (wantsRecord && !p.mode) ? '' : curMode;
  const wantsEditor = !!(frameDocId || wantsNew || wantsRecord || wantsCauses);
  let src = editorSrc(curMode, frameDocId);
  if (!wantsEditor) {
    // 默认先展示该学科的全部错题本列表；设置里勾选「直接打开上次的错题」且记得上次那本时才直达；
    // 带 list=1（编辑器里的「返回 / 全部错题本」）时强制回列表，避免开启设置后返回又被弹回文件
    const forceList = p.list === '1';
    const last = lastDocId(curMode);
    const canAuto = !forceList && !!(ctx.settings && ctx.settings.openLastNotebook === true && last &&
      docsOf(ctx).some((d) => d.id === last && (isRead ? d.mode === 'read' : d.mode !== 'read')));
    if (canAuto) {
      frameDocId = last;
      src = editorSrc(curMode, frameDocId);
    } else {
      renderNotebookList(root, ctx, curMode);
      return;
    }
  }
  if (!frameDocId) {
    const recent = recentDoc(ctx, curMode);
    if (recent) {
      frameDocId = recent.id;
      src = editorSrc(curMode, frameDocId);
    }
  }
  if (frameDocId) rememberLastDoc(curMode, frameDocId);
  const ctxLabel = isRead ? '阅读错题本' : '数学错题本';
  const recLabel = isRead ? '录阅读错题' : '录数学错题';
  const libLabel = isRead ? '阅读错题资料库' : '数学错题资料库';
  const libTitle = isRead ? '查看阅读错题资料库' : '查看数学错题资料库';
  const newLabel = isRead ? '新建阅读错题' : '新建数学错题';
  const toolsLabel = isRead ? '阅读错题本工具' : '数学错题本工具';
  const frameTitle = isRead ? '阅读错题本 · 录入与编辑' : '数学错题本 · 录入与编辑';
  const fromQS = fromWarehouse ? '&from=warehouse' : '';
  const listHref = fromWarehouse ? '#/warehouse' : '#/notebook?mode=' + curMode + '&list=1';
  const listLabel = fromWarehouse ? '返回总仓库' : '全部错题本';
  const listTitle = fromWarehouse ? '返回总仓库' : '返回错题本列表';

  root.innerHTML =
    '<section class="notebook-view" data-nb-view="editor" data-nb-context="' + curMode + '">' +
      '<h1 class="nb-sr-title">' + frameTitle + '</h1>' +
      '<header class="notebook-bar">' +
        '<div class="notebook-tabs" role="group" aria-label="' + toolsLabel + '">' +
          '<a class="nb-tab" href="#/' + (isRead ? 'reading' : 'sat') + '">' + icon(isRead ? 'read' : 'sigma', 'sm') + '<span>' + (isRead ? '阅读训练' : '数学训练') + '</span></a>' +
          '<span class="nb-tab nb-tab-current active" data-nb-context-tab aria-current="page">' + icon(isRead ? 'read' : 'wrongBook', 'sm') + '<span>' + ctxLabel + '</span></span>' +
          '<button class="nb-tab' + (wantsRecord ? ' active' : '') + '" type="button" data-nb-record>' + icon('video', 'sm') + '<span>' + recLabel + '</span></button>' +
          '<a class="nb-tab" href="#/library?mode=' + curMode + '&scope=' + curMode + '" data-nb-library title="' + libTitle + '">' + icon('library', 'sm') + '<span>' + libLabel + '</span></a>' +
        '</div>' +
        '<div class="notebook-actions">' +
          '<a class="btn ghost sm nb-all-btn" href="' + listHref + '" title="' + listTitle + '">' + icon('grid', 'sm') + '<span>' + listLabel + '</span></a>' +
          '<span class="notebook-meta" data-nb-meta>' + notebookMetaText(ctx.data, curMode) + '</span>' +
          (isRead ? '' : '<button class="btn sm" type="button" data-nb-causes title="打开数学错题本的错因库">' + icon('alert', 'sm') + '<span>数学错因库</span></button>') +
          '<button class="btn sm primary" type="button" data-nb-new>' + icon('note', 'sm') + '<span>' + newLabel + '</span></button>' +
        '</div>' +
      '</header>' +
      '<div class="notebook-frame-wrap">' +
        '<iframe id="notebookFrame" name="sanbashua-notebook" class="notebook-frame" src="' + src + '" title="' + frameTitle + '" allow="clipboard-read; clipboard-write"></iframe>' +
      '</div>' +
      '<div class="notebook-rec-wrap" data-nb-rec hidden></div>' +
    '</section>';

  // 旧编辑器包体大，首次打开要先铺一层占位，避免白屏；久等不来给一次手动重试
  const frameTip = document.createElement('div');
  frameTip.className = 'notebook-frame-tip';
  frameTip.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;gap:10px;background:var(--bg,#fff);color:var(--muted,#6b7280);font-size:13px;z-index:2';
  frameTip.textContent = '正在打开错题本编辑器…';
  const frameWrap = root.querySelector('.notebook-frame-wrap');
  if (frameWrap) {
    if (getComputedStyle(frameWrap).position === 'static') frameWrap.style.position = 'relative';
    frameWrap.appendChild(frameTip);
  }
  const frame = root.querySelector('#notebookFrame');
  let canvasRO = null;
  let canvasRaf = 0;
  let lastCanvasWrapW = 0;
  function syncCanvasFrame() {
    if (!frame || !frameWrap || !frame.isConnected || frameWrap.hidden) return;
    const needScroll = frameWrap.scrollWidth > frameWrap.clientWidth + 1;
    const wrapW = frameWrap.clientWidth;
    frameWrap.classList.toggle('is-scrollx', needScroll);
    if (needScroll) frame.style.height = Math.max(0, frameWrap.clientHeight) + 'px';
    else frame.style.height = '';
    try {
      const fdoc = frame.contentDocument;
      const docEl = fdoc && fdoc.documentElement;
      if (docEl) docEl.classList.toggle('cuoti-canvas-narrow', needScroll);
    } catch (e) { /* ignore */ }
    if (!needScroll || wrapW !== lastCanvasWrapW) frameWrap.scrollLeft = 0;
    lastCanvasWrapW = wrapW;
  }
  function scheduleCanvasSync() {
    if (!frame || !frameWrap) return;
    if (canvasRaf) cancelAnimationFrame(canvasRaf);
    canvasRaf = requestAnimationFrame(() => {
      canvasRaf = 0;
      syncCanvasFrame();
    });
  }
  function adoptZoomBar() {
    try {
      const doc = frame.contentDocument;
      const view = root.querySelector('.notebook-view');
      if (!doc || !view) return false;
      const bar = doc.getElementById('pgBar');
      if (!bar) return false;
      const existing = view.querySelector(':scope > #pgBar');
      if (existing && existing !== bar) existing.remove();
      if (bar.parentNode !== view) view.appendChild(bar);
      return true;
    } catch (e) { return false; }
  }
  if (frame && frameWrap) {
    if (window.ResizeObserver) {
      canvasRO = new ResizeObserver(() => {
        if (!frameWrap.isConnected) { try { canvasRO.disconnect(); } catch (e) { /* ignore */ } return; }
        scheduleCanvasSync();
      });
      canvasRO.observe(frameWrap);
    }
    window.addEventListener('resize', scheduleCanvasSync, { passive: true });
  }
  if (frame) {
    const clearTip = () => { if (frameTip.isConnected) frameTip.remove(); };
    frame.addEventListener('load', () => {
      clearTip();
      const bootBar = () => { adoptZoomBar(); scheduleCanvasSync(); };
      bootBar();
      setTimeout(bootBar, 120);
      setTimeout(bootBar, 420);
    });
    setTimeout(() => {
      if (!frameTip.isConnected) return;
      frameTip.innerHTML = '<span>编辑器加载有点慢</span><button type="button" class="btn sm" data-nb-retry>重新加载</button>';
      const retry = frameTip.querySelector('[data-nb-retry]');
      if (retry) retry.addEventListener('click', () => { try { frame.src = frame.getAttribute('src'); } catch (e) { /* ignore */ } });
    }, 12000);
  }
  const newBtn = root.querySelector('[data-nb-new]');
  const causesBtn = root.querySelector('[data-nb-causes]');
  let pendingNew = wantsNew;
  let pendingCauses = wantsCauses;
  let recActive = false;
  let recApi = null;
  let newRetryTimer = 0;
  let causeRetryTimer = 0;

  function selectTemplateInFrame(tpl) {
    if (tpl !== 'read') return;
    try {
      const doc = frame.contentDocument;
      const panel = doc && doc.getElementById('newPanel');
      if (!panel || panel.hidden) return;
      const t = panel.querySelector('.ntpl[data-tpl="read"]');
      if (t && !t.classList.contains('on')) t.click();
    } catch (e) { /* 跨域或未就绪 */ }
  }
  function clickNewInFrame(tpl) {
    try {
      const doc = frame.contentDocument;
      const btn = doc && doc.getElementById('newBtn');
      if (btn) {
        btn.click();
        // 阅读错题本里新建错题，自动把新建面板切到「阅读」模板
        if (tpl === 'read') setTimeout(() => selectTemplateInFrame('read'), 60);
        return true;
      }
    } catch (e) { /* 跨域或未就绪 */ }
    return false;
  }
  // 不靠一次性的 350ms 猜测：iframe 慢加载时持续等最多 3 秒，期间用户点一次就够，不再「点了没反应」
  function openNew() {
    const tpl = curMode === 'read' ? 'read' : '';
    if (newRetryTimer) clearTimeout(newRetryTimer);
    let tries = 0;
    const tick = () => {
      newRetryTimer = 0;
      if (clickNewInFrame(tpl)) return;
      tries++;
      if (tries < 15) newRetryTimer = setTimeout(tick, 200);
      else toast('新建面板没有响应：请刷新页面后再试');
    };
    tick();
  }
  function clickCauseInFrame() {
    try {
      const doc = frame.contentDocument;
      const jump = doc && doc.querySelector('[data-jump="cz"]');
      if (jump) { jump.click(); return true; }
      const panel = doc && doc.getElementById('causePanel');
      if (panel) { panel.hidden = false; return true; }
    } catch (e) { /* 跨域或未就绪 */ }
    return false;
  }
  function openCauses() {
    if (!causesBtn || curMode !== 'math') return;
    if (causeRetryTimer) clearTimeout(causeRetryTimer);
    let tries = 0;
    const tick = () => {
      causeRetryTimer = 0;
      if (clickCauseInFrame()) return;
      tries++;
      if (tries < 15) causeRetryTimer = setTimeout(tick, 200);
      else toast('数学错因库没有响应：请刷新页面后再试');
    };
    tick();
  }
  function syncTabState(recOn) {
    const ctxTab = root.querySelector('[data-nb-context-tab]');
    const recTab = root.querySelector('[data-nb-record]');
    if (ctxTab) ctxTab.classList.toggle('active', !recOn);
    if (recTab) recTab.classList.toggle('active', !!recOn);
    if (causesBtn) causesBtn.hidden = !!recOn || curMode !== 'math';
  }
  function setRecActive(active) {
    const next = !!active;
    if (next === recActive) return;
    const view = root.querySelector('.notebook-view');
    const wrap = root.querySelector('[data-nb-rec]');
    const frameWrap = root.querySelector('.notebook-frame-wrap');
    if (next) {
      if (wrap) wrap.hidden = false;
      if (wrap && !recApi) {
        try {
          recApi = mountRecorder(wrap, ctx, {
            subject: recSubject,
            onPhase(phase) {
              if (phase === 'idle') dropRecGuard();
              else pushRecGuard(curMode);
            }
          });
          liveRecApi = recApi;
        } catch (e) {
          wrap.hidden = true;
          liveRecApi = null;
          toast('录错题视图加载失败，请刷新页面后再试');
          return;
        }
      }
      recActive = true;
      if (frameWrap) frameWrap.hidden = true;
      if (newBtn) newBtn.hidden = true;
      if (view) view.classList.add('rec-active');
      document.body.classList.add('notebook-rec-open');
      syncTabState(true);
      try { history.replaceState(null, '', '#/notebook?mode=' + curMode + fromQS + '&tab=record'); } catch (e) { /* ignore */ }
    } else {
      recActive = false;
      if (wrap) wrap.hidden = true;
      if (frameWrap) frameWrap.hidden = false;
      if (newBtn) newBtn.hidden = false;
      if (view) view.classList.remove('rec-active');
      document.body.classList.remove('notebook-rec-open');
      try {
        if (location.hash.indexOf('tab=record') !== -1) history.replaceState(null, '', '#/notebook?mode=' + curMode + fromQS);
      } catch (e) { /* ignore */ }
      syncTabState(false);
    }
  }

  let nestedGuardTries = 0;
  function repairNestedStudio() {
    // 只允许一层工作台外壳：iframe 里出现 .st-app 说明拿到的是被旧缓存带偏的重定向页
    if (nestedGuardTries === 0) {
      nestedGuardTries++;
      try { frame.src = src + (src.indexOf('?') >= 0 ? '&' : '?') + '_r=' + Date.now(); return true; } catch (e) { /* fallthrough */ }
    }
    try {
      frameWrap.innerHTML = '<div class="notebook-frame-tip"><span>正在清理旧缓存并重新打开编辑器…</span><button type="button" class="btn sm" data-nb-heal>立即重试</button></div>';
      const again = frameWrap.querySelector('[data-nb-heal]');
      if (again) again.addEventListener('click', () => { location.reload(); });
    } catch (e) { /* ignore */ }
    setTimeout(() => { healStudioCacheAndReload(); }, 80);
    return true;
  }

  frame.addEventListener('load', () => {
    try {
      const fdoc = frame.contentDocument;
      if (fdoc && fdoc.querySelector('.st-app')) {
        if (repairNestedStudio()) return;
      }
    } catch (e) { /* 跨域时交给外层保护 */ }
    if (pendingNew) {
      pendingNew = false;
      openNew();
    }
    if (pendingCauses) {
      pendingCauses = false;
      if (curMode === 'math') setTimeout(openCauses, 80);
    }
    // 旧编辑器里的「首页」按钮在嵌入模式下不应把 iframe 带去已删除的 /home/：
    // 把它改为「返回」（窄栏只放得下两个字，长文案会溢出被裁），点击回到当前学科的资料库。
    try {
      const doc = frame.contentDocument;
      if (doc && !doc.__sbNavGuard) {
        doc.__sbNavGuard = true;
        const back = doc.getElementById('backBtn');
        if (back) {
          const backTitle = fromWarehouse ? '返回总仓库' : (isRead ? '返回阅读错题本列表' : '返回数学错题本列表');
          back.title = backTitle;
          back.setAttribute('aria-label', backTitle);
          Array.prototype.forEach.call(back.childNodes, (n) => {
            if (n.nodeType === 3 && n.textContent.trim()) n.textContent = '返回';
          });
        }
        doc.addEventListener('click', (e) => {
          const btn = e.target && e.target.closest && e.target.closest('#backBtn, [data-nav="home"], .backbtn');
          if (btn) { e.preventDefault(); e.stopPropagation(); window.location.hash = fromWarehouse ? '#/warehouse' : '#/notebook?mode=' + curMode + '&list=1'; }
        }, true);
      }
    } catch (e) { /* 同源失败不影响编辑 */ }
  });

  const recTab = root.querySelector('[data-nb-record]');
  if (recTab) recTab.addEventListener('click', () => {
    if (recApi && recApi.isRecording()) { toast('正在录制，请先结束并保存'); return; }
    if (recActive) return;
    setRecActive(true);
  });
  if (newBtn) newBtn.addEventListener('click', openNew);
  if (causesBtn) causesBtn.addEventListener('click', openCauses);

  if (wantsRecord) {
    setRecActive(true);
  } else if (wantsNew) {
    try { history.replaceState(null, '', '#/notebook?mode=' + curMode + fromQS); } catch (e) { /* ignore */ }
  }
  ctx.setCleanup(() => {
    pendingNew = false;
    pendingCauses = false;
    if (newRetryTimer) { clearTimeout(newRetryTimer); newRetryTimer = 0; }
    if (causeRetryTimer) { clearTimeout(causeRetryTimer); causeRetryTimer = 0; }
    document.body.classList.remove('notebook-rec-open');
    if (recApi) {
      try { recApi.destroy(); } catch (e) { /* ignore */ }
      recApi = null;
    }
    liveRecApi = null;
    if (recGuardPushed) {
      recGuardPushed = false;
      try {
        const st = history.state && typeof history.state === 'object' ? Object.assign({}, history.state) : {};
        if (st.__sbRecGuard) delete st.__sbRecGuard;
        history.replaceState(Object.keys(st).length ? st : null, '', location.href);
      } catch (e) { /* ignore */ }
    }
  });
}