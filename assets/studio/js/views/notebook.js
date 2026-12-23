// Cuoti Studio · 错题本（旧版完整录入/编辑能力，作为同一套界面的「错题本」视图嵌入）
// 旧版页面只负责读写原来的 IndexedDB `cuoti/kv`，Studio 继续只读同一份数据；
// 这里不改动任何旧数据、不清空任何 localStorage / IndexedDB，只做壳与旧编辑器的桥接。
import { icon } from '../icons.js';

export function renderNotebook(root, ctx) {
  const p = ctx.params || {};
  const mode = p.mode === 'read' || p.mode === 'reading' ? 'read' : 'math';
  const hasCard = !!p.id;
  const view = hasCard ? 'editor' : (p.view === 'notes' ? 'notes' : 'home');
  const wantsNew = p.new === '1' || p.new === 'true';
  let src = '/cuoti/home/?embed=1';
  if (hasCard) {
    src = '/cuoti/' + (mode === 'read' ? 'reading' : 'math') + '/?embed=1&id=' + encodeURIComponent(p.id);
  } else {
    if (view === 'notes') src += '&v=notes';
    if (wantsNew) src += '&new=1';
  }
  const total = (ctx.data && ctx.data.cards ? ctx.data.cards.length : 0);

  root.innerHTML =
    '<section class="notebook-view" data-nb-view="' + view + '">' +
      '<header class="notebook-bar">' +
        '<div class="notebook-tabs" role="group" aria-label="错题本工具">' +
          '<button class="nb-tab' + (view === 'home' || view === 'editor' ? ' active' : '') + '" type="button" data-nb-cmd="home">' + icon('note', 'sm') + '<span>错题列表</span></button>' +
          '<button class="nb-tab' + (view === 'notes' ? ' active' : '') + '" type="button" data-nb-cmd="notes">笔记</button>' +
          '<button class="nb-tab" type="button" data-nb-cmd="trash">回收站</button>' +
          '<button class="nb-tab" type="button" data-nb-cmd="causes">错因库</button>' +
          '<button class="nb-tab" type="button" data-nb-cmd="settings">设置</button>' +
        '</div>' +
        '<div class="notebook-actions">' +
          '<span class="notebook-meta" data-nb-meta>' + total + ' 道错题</span>' +
          '<button class="btn sm primary" type="button" data-nb-cmd="new"><span data-nb-new-label>' + '新建错题' + '</span></button>' +
          '<a class="btn sm ghost notebook-full" href="/cuoti/home/" target="_blank" rel="noopener" title="在新标签页打开旧版完整页面">独立打开</a>' +
        '</div>' +
      '</header>' +
      '<div class="notebook-frame-wrap">' +
        '<iframe id="notebookFrame" name="cuoti-notebook" class="notebook-frame" src="' + src + '" title="Cuoti 错题本 · 录入与编辑" allow="clipboard-read; clipboard-write"></iframe>' +
      '</div>' +
    '</section>';

  const viewEl = root.querySelector('.notebook-view');
  const frame = root.querySelector('#notebookFrame');
  const newLabel = root.querySelector('[data-nb-new-label]');
  const setTab = (name) => {
    root.querySelectorAll('.nb-tab').forEach((b) => b.classList.toggle('active', b.getAttribute('data-nb-cmd') === name));
  };
  const post = (msg) => {
    try { if (frame && frame.contentWindow) frame.contentWindow.postMessage(msg, location.origin); } catch (e) { /* ignore */ }
  };

  frame.addEventListener('load', () => {
    post({ type: 'cuoti:ping' });
  });

  root.querySelectorAll('[data-nb-cmd]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.getAttribute('data-nb-cmd');
      const cmd = tab;
      if (tab === 'home' || tab === 'notes' || tab === 'trash' || tab === 'causes' || tab === 'settings') setTab(tab);
      post({ type: 'cuoti:cmd', cmd });
    });
  });

  const NB_VIEWS = ['editor', 'notes', 'home', 'trash', 'causes', 'settings'];
  const onMessage = (e) => {
    if (e.origin !== location.origin || e.source !== frame.contentWindow) return;
    const d = e.data || {};
    if (d.type !== 'cuoti:state' && d.type !== 'cuoti:ready') return;
    const v = NB_VIEWS.indexOf(d.view) >= 0 ? d.view : 'home';
    if (viewEl) viewEl.setAttribute('data-nb-view', v);
    if (newLabel) newLabel.textContent = v === 'editor' ? '加一页' : '新建错题';
    setTab(v === 'editor' ? 'home' : v);
  };
  window.addEventListener('message', onMessage);
  ctx.setCleanup(() => window.removeEventListener('message', onMessage));

  // 新建错题：旧版页面拿到 ?new=1 后会自己打开新建面板；这里把父级 hash 恢复成干净地址，避免刷新重复弹新建。
  if (wantsNew) {
    try { history.replaceState(null, '', '#/notebook'); } catch (e) { /* ignore */ }
  }
}