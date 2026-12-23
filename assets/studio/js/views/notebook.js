// Cuoti Studio · 错题本（旧版完整录入/编辑能力，作为同一套界面的「错题本」视图嵌入）
// 旧版页面只负责读写原来的 IndexedDB `cuoti/kv`，Studio 继续只读同一份数据；
// 这里不改动任何旧数据、不清空任何 localStorage / IndexedDB，只做壳与旧编辑器的桥接。
import { icon } from '../icons.js';

// 错题本顶栏的计数文案：
// 错题本页面（旧版）自身的口径是「一篇错题 = 一页纸」（首页 KPI「N 道错题」「全部 N 道」都数文档），
// 而 Studio 的口径是「一道 = 一张错题卡」。顶栏只写卡片数时，同一屏会出现「10 道错题」对「3 道错题」。
// 这里把两个口径写在同一行：篇数与页面一致、道数（共 M 道）与工作台「已收录错题」一致。
export function notebookMetaText(data) {
  const docs = data && data.docs ? data.docs.length : 0;
  const cards = data && data.cards ? data.cards.length : 0;
  return cards ? docs + ' 篇错题 · 共 ' + cards + ' 道' : '0 篇错题';
}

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
          '<span class="notebook-meta" data-nb-meta>' + notebookMetaText(ctx.data) + '</span>' +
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
  // 地址栏跟着错题本的子视图走：停在编辑器时保留深链 id/mode；回到列表、笔记等视图时把 hash 收回干净值。
  // 否则从深链编辑器点「错题列表」后刷新/前进后退会又跳回编辑页；用 replaceState 同步，不触发 hashchange 重渲染。
  // 注意：带 ?id= 的深链刚加载时，旧页在读完题目进入编辑器之前会先报一次 home，那一次不能当成「退回列表」把深链抹掉。
  let lastNbView = '';
  const syncHashForView = (v) => {
    const h = location.hash || '';
    const from = lastNbView;
    lastNbView = v;
    if (!/^#\/notebook(\?|$)/.test(h)) return;
    const hasParams = /[?&](id|mode|view|new)=/.test(h);
    let want = '';
    if (v === 'notes') want = '#/notebook?view=notes';
    else if (v === 'editor') {
      // 编辑器自身不占子视图参数：去掉 view/new，但保留 ?id=…&mode=… 深链
      if (/[?&](view|new)=/.test(h)) want = '#/notebook';
    } else if (v === 'home') {
      if (from && from !== 'home' && hasParams) want = '#/notebook';
    } else if (hasParams) want = '#/notebook'; // trash / causes / settings 不占 URL 参数
    if (want && h !== want) {
      try { history.replaceState(null, '', want); } catch (e) { /* ignore */ }
    }
  };
  const onMessage = (e) => {
    if (e.origin !== location.origin || e.source !== frame.contentWindow) return;
    const d = e.data || {};
    if (d.type !== 'cuoti:state' && d.type !== 'cuoti:ready') return;
    const v = NB_VIEWS.indexOf(d.view) >= 0 ? d.view : 'home';
    if (viewEl) viewEl.setAttribute('data-nb-view', v);
    if (newLabel) newLabel.textContent = v === 'editor' ? '加一页' : '新建错题';
    setTab(v === 'editor' ? 'home' : v);
    syncHashForView(v);
  };
  window.addEventListener('message', onMessage);
  ctx.setCleanup(() => window.removeEventListener('message', onMessage));

  // 新建错题：旧版页面拿到 ?new=1 后会自己打开新建面板；这里把父级 hash 恢复成干净地址，避免刷新重复弹新建。
  if (wantsNew) {
    try { history.replaceState(null, '', '#/notebook'); } catch (e) { /* ignore */ }
  }
}