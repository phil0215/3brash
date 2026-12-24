// 三把刷 · 错题本（录入 / 编辑）
// 原独立错题首页（/home/）已移除：错题列表与检索统一在 Studio 的「错题资料库」，
// 这里只保留录入与编辑能力：数学/阅读错题直接嵌入旧版同源编辑器（读写同一份 IndexedDB），
// 新建错题通过编辑器自带的「新建错题」面板创建（支持数学 / 阅读两种模板）。
import { icon } from '../icons.js';
import { toast } from '../ui.js';
import { mountRecorder } from './recorder.js';

// 顶栏计数：篇数与旧版页面一致，道数与工作台「已收录错题」一致。
export function notebookMetaText(data) {
  const docs = data && data.docs ? data.docs.length : 0;
  const cards = data && data.cards ? data.cards.length : 0;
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
  if (docId) return '/cuoti/' + (mode === 'read' ? 'reading' : 'math') + '/?embed=1&id=' + encodeURIComponent(docId);
  // 没有指定文档时统一进数学编辑器；它的「新建错题」面板可以选择数学或阅读模板
  return '/cuoti/math/?embed=1';
}

export function renderNotebook(root, ctx) {
  const p = ctx.params || {};
  const wantsNew = p.new === '1' || p.new === 'true';
  const wantsRecord = p.tab === 'record' || p.record === '1';
  const wantsCauses = p.causes === '1';
  let curMode = p.mode === 'read' || p.mode === 'reading' ? 'read' : (p.mode === 'math' ? 'math' : '');
  let frameDocId = p.id || '';
  if (!curMode) {
    if (frameDocId) {
      const d = docsOf(ctx).find((x) => x.id === frameDocId);
      curMode = d && d.mode === 'read' ? 'read' : 'math';
    } else {
      curMode = 'math';
    }
  }
  let src = editorSrc(curMode, frameDocId);
  if (!frameDocId) {
    if (curMode === 'read') {
      const rd = recentDoc(ctx, 'read');
      if (rd) { frameDocId = rd.id; src = editorSrc('read', rd.id); }
      else {
        // 还没有阅读错题时先用最近数学错题打开编辑器，新建面板可选「阅读」模板
        const md = recentDoc(ctx, 'math');
        frameDocId = md ? md.id : '';
        src = editorSrc('math', frameDocId);
      }
    } else {
      const md = recentDoc(ctx, 'math');
      if (md) { frameDocId = md.id; src = editorSrc('math', md.id); }
    }
  }

  root.innerHTML =
    '<section class="notebook-view" data-nb-view="editor">' +
      '<header class="notebook-bar">' +
        '<div class="notebook-tabs" role="group" aria-label="错题本工具">' +
          '<button class="nb-tab' + (!wantsRecord && curMode === 'math' ? ' active' : '') + '" type="button" data-nb-mode="math">' + icon('function', 'sm') + '<span>数学错题本</span></button>' +
          '<button class="nb-tab' + (!wantsRecord && curMode === 'read' ? ' active' : '') + '" type="button" data-nb-mode="read">' + icon('read', 'sm') + '<span>阅读错题本</span></button>' +
          '<button class="nb-tab' + (wantsRecord ? ' active' : '') + '" type="button" data-nb-record>' + icon('video', 'sm') + '<span>录错题</span></button>' +
          '<a class="nb-tab" href="#/library" title="查看全部错题、搜索与筛选">' + icon('library', 'sm') + '<span>错题资料库</span></a>' +
        '</div>' +
        '<div class="notebook-actions">' +
          '<span class="notebook-meta" data-nb-meta>' + notebookMetaText(ctx.data) + '</span>' +
          '<button class="btn sm" type="button" data-nb-causes title="打开数学错题本的错因库">' + icon('alert', 'sm') + '<span>数学错因库</span></button>' +
          '<button class="btn sm primary" type="button" data-nb-new>' + icon('note', 'sm') + '<span>新建错题</span></button>' +
        '</div>' +
      '</header>' +
      '<div class="notebook-note">在这里直接录入、编辑数学与阅读错题，也可以切到「录错题」边写边讲；错题列表与筛选在「错题资料库」，学习与重做在「工作台 / 训练中心」。</div>' +
      '<div class="notebook-frame-wrap">' +
        '<iframe id="notebookFrame" name="sanbashua-notebook" class="notebook-frame" src="' + src + '" title="三把刷错题本 · 录入与编辑" allow="clipboard-read; clipboard-write"></iframe>' +
      '</div>' +
      '<div class="notebook-rec-wrap" data-nb-rec hidden></div>' +
    '</section>';

  const frame = root.querySelector('#notebookFrame');
  const newBtn = root.querySelector('[data-nb-new]');
  const causesBtn = root.querySelector('[data-nb-causes]');
  let pendingNew = wantsNew;
  let pendingCauses = wantsCauses;
  let recActive = false;
  let recApi = null;

  function clickNewInFrame() {
    try {
      const doc = frame.contentDocument;
      const btn = doc && doc.getElementById('newBtn');
      if (btn) { btn.click(); return true; }
    } catch (e) { /* 跨域或未就绪 */ }
    return false;
  }
  function openNew() {
    if (clickNewInFrame()) return;
    setTimeout(() => { if (!clickNewInFrame()) toast('新建面板还在加载，请稍后再点一次'); }, 350);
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
    if (curMode !== 'math') { toast('错因库属于数学错题本，请先切到数学错题本'); return; }
    if (clickCauseInFrame()) return;
    setTimeout(() => { if (!clickCauseInFrame()) toast('数学错因库还在加载，请稍后再点一次'); }, 350);
  }
  function setModeUI(mode) {
    root.querySelectorAll('[data-nb-mode]').forEach((b) => b.classList.toggle('active', b.getAttribute('data-nb-mode') === mode));
    const recTab = root.querySelector('[data-nb-record]');
    if (recTab) recTab.classList.remove('active');
    if (causesBtn) causesBtn.hidden = mode !== 'math' || recActive;
  }
  function setRecActive(active) {
    const next = !!active;
    if (next === recActive) return;
    const view = root.querySelector('.notebook-view');
    const wrap = root.querySelector('[data-nb-rec]');
    const frameWrap = root.querySelector('.notebook-frame-wrap');
    const recTab = root.querySelector('[data-nb-record]');
    if (next) {
      if (wrap) wrap.hidden = false;
      if (wrap && !recApi) {
        try {
          recApi = mountRecorder(wrap, ctx);
        } catch (e) {
          wrap.hidden = true;
          toast('录错题视图加载失败，请刷新页面后再试');
          return;
        }
      }
      recActive = true;
      if (frameWrap) frameWrap.hidden = true;
      if (newBtn) newBtn.hidden = true;
      if (causesBtn) causesBtn.hidden = true;
      if (view) view.classList.add('rec-active');
      document.body.classList.add('notebook-rec-open');
      if (recTab) recTab.classList.add('active');
      root.querySelectorAll('[data-nb-mode]').forEach((b) => b.classList.remove('active'));
      try { history.replaceState(null, '', '#/notebook?tab=record'); } catch (e) { /* ignore */ }
    } else {
      recActive = false;
      if (wrap) wrap.hidden = true;
      if (frameWrap) frameWrap.hidden = false;
      if (newBtn) newBtn.hidden = false;
      if (causesBtn) causesBtn.hidden = curMode !== 'math';
      if (view) view.classList.remove('rec-active');
      document.body.classList.remove('notebook-rec-open');
      try {
        if (location.hash.indexOf('tab=record') !== -1) history.replaceState(null, '', '#/notebook');
      } catch (e) { /* ignore */ }
      setModeUI(curMode);
    }
  }
  function loadMode(mode, opts) {
    const o = opts || {};
    curMode = mode;
    setModeUI(mode);
    let id = '';
    let needNew = !!o.wantsNew;
    if (mode === 'read') {
      const rd = recentDoc(ctx, 'read');
      if (rd) id = rd.id;
      else needNew = true;
    } else {
      const md = recentDoc(ctx, 'math');
      if (md) id = md.id;
    }
    frameDocId = id;
    pendingNew = needNew;
    frame.src = editorSrc(mode, id);
    if (needNew && mode === 'read' && !id) {
      // 没有阅读错题时，数学编辑器的新建面板会用来创建第一篇阅读错题
      setTimeout(() => toast('还没有阅读错题：请在新建面板里选择「阅读」模板'), 200);
    }
  }

  frame.addEventListener('load', () => {
    if (pendingNew) {
      pendingNew = false;
      openNew();
    }
    if (pendingCauses) {
      pendingCauses = false;
      if (curMode === 'math') setTimeout(() => { clickCauseInFrame(); }, 80);
    }
    // 旧编辑器里的「首页 / 错题本首页」按钮在嵌入模式下不应把 iframe 带去已删除的 /home/
    try {
      const doc = frame.contentDocument;
      if (doc && !doc.__sbNavGuard) {
        doc.__sbNavGuard = true;
        doc.addEventListener('click', (e) => {
          const btn = e.target && e.target.closest && e.target.closest('#backBtn, [data-nav="home"], .backbtn');
          if (btn) { e.preventDefault(); e.stopPropagation(); window.location.hash = '#/library'; }
        }, true);
      }
    } catch (e) { /* 同源失败不影响编辑 */ }
  });

  root.querySelectorAll('[data-nb-mode]').forEach((btn) => btn.addEventListener('click', () => {
    if (recApi && recApi.isRecording()) { toast('正在录制，请先结束并保存'); return; }
    const mode = btn.getAttribute('data-nb-mode');
    const wasRec = recActive;
    if (wasRec) setRecActive(false);
    if (mode === curMode && !pendingNew) {
      if (wasRec) setModeUI(curMode);
      return;
    }
    loadMode(mode);
  }));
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
    try { history.replaceState(null, '', '#/notebook'); } catch (e) { /* ignore */ }
  }
  ctx.setCleanup(() => {
    pendingNew = false;
    pendingCauses = false;
    document.body.classList.remove('notebook-rec-open');
    if (recApi) {
      try { recApi.destroy(); } catch (e) { /* ignore */ }
      recApi = null;
    }
  });
}