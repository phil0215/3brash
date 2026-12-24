/* Cuoti · 文件夹多层嵌套与新建面板文件夹入口（2026-12-23，2.4.3.9.2）
   只读写原有 cuoti:folders:v1 数组，在原对象上增加可选 parent 字段；旧扁平文件夹自动视为顶层。
   不删除任何既有文件夹、错题、资源与回收站数据。 */
(function () {
  'use strict';
  var KEY = 'cuoti:folders:v1';
  var COLORS = ['#b0603f', '#54748f', '#5d7d5d', '#a8813f', '#7d6b91', '#77736c'];
  var BUILTIN = [
    { id: 'math', name: '数学错题本', color: '#b0603f', builtin: 'math' },
    { id: 'read', name: '阅读错题本', color: '#54748f', builtin: 'read' }
  ];
  var pickedColor = COLORS[0];

  function isEn() {
    try {
      if (typeof window.CUOTI_LANG === 'function') return window.CUOTI_LANG() === 'en';
      return localStorage.getItem('cuoti:lang') === 'en';
    } catch (e) { return false; }
  }
  function T(zh, en) { return isEn() ? en : zh; }
  function $(s, r) { try { return (r || document).querySelector(s); } catch (e) { return null; } }
  function $$(s, r) { try { return Array.prototype.slice.call((r || document).querySelectorAll(s)); } catch (e) { return []; } }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function readRaw() {
    try {
      var a = JSON.parse(localStorage.getItem(KEY) || '[]');
      return Array.isArray(a) ? a : [];
    } catch (e) { return []; }
  }
  function cleanUsers() {
    var raw = readRaw();
    if (window.__zzFoldClean) {
      try { return window.__zzFoldClean(raw).list; } catch (e) { /* fall through */ }
    }
    return raw.filter(function (f) {
      return f && typeof f === 'object' && !Array.isArray(f) && typeof f.id === 'string' &&
        f.id && f.id !== 'math' && f.id !== 'read';
    });
  }
  function writeUsers(list) {
    try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) { /* ignore */ }
  }
  function allFolders() {
    if (window.HOME2_API && typeof window.HOME2_API.folders === 'function') {
      try {
        var arr = window.HOME2_API.folders();
        if (Array.isArray(arr) && arr.length) return arr;
      } catch (e) { /* fall through */ }
    }
    var out = BUILTIN.map(function (x) { return { id: x.id, name: x.name, color: x.color, builtin: x.id }; });
    cleanUsers().forEach(function (f) {
      var item = { id: f.id, name: String(f.name || '文件夹'), color: String(f.color || '#c98a63') };
      if (typeof f.parent === 'string' && f.parent) item.parent = f.parent;
      out.push(item);
    });
    return out;
  }
  function parentOf(f, all) {
    if (!f || f.builtin) return '';
    var p = typeof f.parent === 'string' ? f.parent : '';
    if (!p || p === f.id) return '';
    for (var i = 0; i < all.length; i++) if (all[i] && all[i].id === p) return p;
    return '';
  }
  function kidsMap(all) {
    var m = {};
    all.forEach(function (f) {
      var p = parentOf(f, all);
      if (!p) return;
      (m[p] || (m[p] = [])).push(f);
    });
    return m;
  }
  function preorder(all) {
    var kids = kidsMap(all), out = [], seen = {};
    function walk(f) {
      if (!f || seen[f.id]) return;
      seen[f.id] = 1;
      out.push(f);
      var ch = kids[f.id] || [];
      for (var i = 0; i < ch.length; i++) walk(ch[i]);
    }
    var roots = all.filter(function (f) { return f.builtin || !parentOf(f, all); });
    for (var i = 0; i < roots.length; i++) walk(roots[i]);
    all.forEach(function (f) { if (!seen[f.id]) walk(f); });
    return out;
  }
  function pathOf(id, all) {
    var map = {};
    all.forEach(function (f) { map[f.id] = f; });
    var parts = [], seen = {}, cur = map[id];
    while (cur && !seen[cur.id]) {
      seen[cur.id] = 1;
      parts.unshift(cur.name || '文件夹');
      if (cur.builtin) break;
      cur = map[parentOf(cur, all)];
    }
    return parts.join(' / ');
  }
  function defaultParentForNew() {
    var all = allFolders(), cur = '', nav = '';
    try { cur = localStorage.getItem('cuoti:cur-folder') || ''; } catch (e) {}
    try { nav = localStorage.getItem('cuoti:nav') || ''; } catch (e) {}
    if (nav === 'notes' && (cur === 'math' || cur === 'read' || all.some(function (f) { return f.id === cur; }))) return cur;
    return '';
  }
  function nextNumber(all) {
    var used = {}, i = 1;
    all.forEach(function (f) {
      var m = /^(?:文件夹|Folder)\s*(\d+)$/i.exec(String(f && f.name || '').trim());
      if (m) used[+m[1]] = 1;
    });
    while (used[i]) i++;
    return i;
  }
  function folderNameTaken(name, all) {
    var v = String(name || '').trim();
    if (!v) return false;
    var builtinNames = { math: ['数学错题本', 'Math'], read: ['阅读错题本', 'Reading'] };
    for (var i = 0; i < all.length; i++) {
      var f = all[i];
      if (!f) continue;
      if (f.builtin && builtinNames[f.builtin]) {
        if (builtinNames[f.builtin].indexOf(v) >= 0) return true;
        continue;
      }
      if (String(f.name || '').trim() === v) return true;
    }
    return false;
  }
  function uid(list) {
    var id;
    do {
      id = 'f' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
    } while (list.some(function (f) { return f.id === id; }));
    return id;
  }

  var bound = false;
  function ensureUI() {
    var panel = document.getElementById('newPanel');
    var row = document.getElementById('npTplRow');
    if (!panel || !row) return;
    var left = panel.querySelector('.np-left');
    var right = panel.querySelector('.np-right');
    var tplLab = row.previousElementSibling;
    if (tplLab && tplLab.classList && tplLab.classList.contains('np-lab')) tplLab.id = 'npTplLab';
    if (!row.querySelector('[data-tpl="folder"]')) {
      var b = document.createElement('button');
      b.className = 'ntpl ntpl-folder';
      b.type = 'button';
      b.setAttribute('data-tpl', 'folder');
      b.setAttribute('aria-label', T('文件夹', 'Folder'));
      b.innerHTML = '<span class="ntpl-folder-ico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 7.5c0-.8.7-1.5 1.5-1.5h4l1.8 2h7.7c.8 0 1.5.7 1.5 1.5v8c0 .8-.7 1.5-1.5 1.5H5c-.8 0-1.5-.7-1.5-1.5z"/></svg></span><b>文件夹</b>';
      row.appendChild(b);
    }
    var fl = row.querySelector('[data-tpl="folder"] b');
    if (fl) fl.textContent = T('文件夹', 'Folder');
    var fbtn = row.querySelector('[data-tpl="folder"]');
    if (fbtn) fbtn.setAttribute('aria-label', T('文件夹', 'Folder'));
    if (left) {
      Array.prototype.forEach.call(left.children, function (el) {
        if (el === tplLab || el === row) return;
        if (el.classList.contains('np-folder-only')) return;
        el.setAttribute('data-np-card-only', '1');
      });
    }
    if (right) {
      Array.prototype.forEach.call(right.children, function (el) {
        if (el.id === 'newTitle') return;
        if (el.tagName === 'LABEL' && el.getAttribute('for') === 'newTitle') return;
        if (el.classList.contains('np-folder-only')) return;
        el.setAttribute('data-np-card-only', '1');
      });
    }
    if (!document.getElementById('npFoldColorRow')) {
      var lab = document.createElement('div');
      lab.className = 'np-lab np-folder-only';
      lab.id = 'npFoldColorLab';
      lab.textContent = T('文件夹颜色', 'Folder color');
      var cr = document.createElement('div');
      cr.className = 'nclr-row np-folder-only';
      cr.id = 'npFoldColorRow';
      cr.setAttribute('role', 'group');
      cr.setAttribute('aria-labelledby', 'npFoldColorLab');
      COLORS.forEach(function (c, i) {
        var cb = document.createElement('button');
        cb.type = 'button';
        cb.className = 'nclr fcol';
        cb.setAttribute('data-fcol', c);
        cb.setAttribute('aria-label', T('文件夹颜色 ', 'Folder color ') + (i + 1));
        cb.style.background = c;
        cr.appendChild(cb);
      });
      row.parentNode.insertBefore(lab, row.nextSibling);
      row.parentNode.insertBefore(cr, lab.nextSibling);
    }
    if (right && !document.getElementById('npFolderFields')) {
      var fw = document.createElement('div');
      fw.id = 'npFolderFields';
      fw.className = 'np-folder-only';
      fw.innerHTML = '<label class="np-lab" for="newFolderParent" id="npFolderParentLab"></label><select class="np-in np-folder-sel" id="newFolderParent"></select><p class="np-hint" id="npFolderHint"></p>';
      right.appendChild(fw);
    }
    if (bound) return;
    bound = true;

    var colorRow = document.getElementById('npFoldColorRow');
    if (colorRow) colorRow.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-fcol]') : null;
      if (!b) return;
      pickedColor = b.getAttribute('data-fcol');
      paintColors();
    });

    document.addEventListener('click', function (e) {
      var tab = e.target && e.target.closest ? e.target.closest('#npTplRow .ntpl') : null;
      if (!tab) return;
      setTimeout(function () { syncFromTabs(); }, 0);
    });

    var ok = document.getElementById('newOk');
    if (ok) ok.addEventListener('click', function (e) {
      var p = document.getElementById('newPanel');
      if (!p || !p.classList.contains('folder-mode')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      e.stopPropagation();
      createFolderFromPanel();
    }, true);

    var sel = document.getElementById('newFolderParent');
    if (sel) sel.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        var p = document.getElementById('newPanel');
        if (p && p.classList.contains('folder-mode')) createFolderFromPanel();
        return;
      }
      if (e.key === 'Escape' || e.key === 'Esc') return; /* 让 Esc 冒泡到面板关闭逻辑 */
      e.stopPropagation();
    });

    try {
      if (window.MutationObserver && panel) {
        new MutationObserver(function () {
          if (panel.hidden) {
            if (panel.classList.contains('folder-mode')) syncFolderMode(false);
            return;
          }
          setTimeout(function () { syncFromTabs(); }, 0);
        }).observe(panel, { attributes: true, attributeFilter: ['hidden'] });
      }
    } catch (e) { /* ignore */ }
  }

  function paintColors() {
    $$('#npFoldColorRow .fcol').forEach(function (b) {
      var on = b.getAttribute('data-fcol') === pickedColor;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function refreshParentOptions(preset, keep) {
    var sel = document.getElementById('newFolderParent');
    if (!sel) return;
    var all = allFolders(), target;
    if (typeof preset === 'string') target = preset;
    else if (keep) target = sel.value || '';
    else target = defaultParentForNew();
    var html = '<option value="">' + esc(T('顶层（不放进其他文件夹）', 'Top level (no parent folder)')) + '</option>';
    preorder(all).forEach(function (f) {
      html += '<option value="' + esc(f.id) + '">' + esc(pathOf(f.id, all)) + '</option>';
    });
    sel.innerHTML = html;
    if (target && (target === '' || all.some(function (f) { return f.id === target; }))) sel.value = target;
    else sel.value = '';
  }

  function titlePlaceholderFor(tab) {
    if (tab === 'read') return T('比如 亚太 A 卷 M1 词汇', 'e.g. Practice Test A M1 Vocabulary');
    return T('比如 亚太 A 卷 M1 函数', 'e.g. Practice Test A M1 Functions');
  }

  function syncFolderMode(on, opts) {
    ensureUI();
    var panel = document.getElementById('newPanel');
    if (!panel) return;
    opts = opts || {};
    panel.classList.toggle('folder-mode', !!on);
    $$('[data-np-card-only]', panel).forEach(function (el) { el.classList.toggle('np-hide', !!on); });
    var h3 = panel.querySelector('.fp-head h3');
    var title = document.getElementById('newTitle');
    var titleLab = panel.querySelector('.np-right label[for="newTitle"]');
    var ok = document.getElementById('newOk');
    var fLab = document.getElementById('npFolderParentLab');
    var fHint = document.getElementById('npFolderHint');
    var tabNow = panel.querySelector('#npTplRow .ntpl.on');
    var tabVal = tabNow ? tabNow.getAttribute('data-tpl') : 'math';
    if (on) {
      if (h3) h3.textContent = T('新建文件夹', 'New folder');
      if (titleLab) titleLab.textContent = T('文件夹名', 'Folder name');
      if (title) title.placeholder = T('比如 函数与导数', 'e.g. Functions & derivatives');
      if (ok) ok.textContent = T('创建文件夹', 'Create folder');
      if (fLab) fLab.textContent = T('放到哪里', 'Place in');
      if (fHint) fHint.textContent = T('可不选，直接放顶层；选一个文件夹就放进去了，支持多层叠放。', 'Optional. Leave empty for top level, or choose a folder to nest it.');
      if (opts.resetColor || !pickedColor) {
        var all = allFolders();
        pickedColor = COLORS[all.length % COLORS.length];
      }
      paintColors();
      refreshParentOptions(opts.parent, opts.keepParent);
    } else {
      if (h3) h3.textContent = T('新建错题', 'New mistake');
      if (titleLab) titleLab.textContent = T('错题名', 'Mistake title');
      if (title) title.placeholder = titlePlaceholderFor(tabVal);
      if (ok) ok.textContent = T('创建', 'Create');
    }
  }

  function syncFromTabs() {
    ensureUI();
    var panel = document.getElementById('newPanel');
    if (!panel) return;
    $$('#npTplRow .ntpl', panel).forEach(function (b) {
      b.setAttribute('aria-pressed', b.classList.contains('on') ? 'true' : 'false');
    });
    var tab = panel.querySelector('#npTplRow .ntpl.on');
    var want = !!(tab && tab.getAttribute('data-tpl') === 'folder');
    var cur = panel.classList.contains('folder-mode');
    if (want === cur) {
      if (want) syncFolderMode(true, { keepParent: true, keepColor: true });
      return;
    }
    if (want) {
      var all = allFolders();
      pickedColor = COLORS[all.length % COLORS.length];
      syncFolderMode(true, { parent: defaultParentForNew(), resetColor: true });
    } else {
      syncFolderMode(false);
    }
  }

  function createFolderFromPanel() {
    var panel = document.getElementById('newPanel');
    var all = allFolders();
    var title = document.getElementById('newTitle');
    var name = title ? Array.from(String(title.value || '').trim()).slice(0, 40).join('').trim() : '';
    if (!name) name = T('文件夹 ', 'Folder ') + nextNumber(all);
    if (folderNameTaken(name, all)) {
      if (window.CUOTI_TOAST) window.CUOTI_TOAST(T('已经有同名文件夹了，换个名字', 'A folder with that name already exists — choose another name'));
      if (title) {
        try { title.focus(); title.select(); } catch (e) {}
      }
      return;
    }
    var sel = document.getElementById('newFolderParent');
    var parent = sel ? String(sel.value || '') : '';
    if (parent && parent !== 'math' && parent !== 'read' && !all.some(function (f) { return f.id === parent; })) parent = '';
    var list = cleanUsers();
    var id = uid(list);
    var item = { id: id, name: name, color: pickedColor || COLORS[0] };
    if (parent) item.parent = parent;
    list.push(item);
    writeUsers(list);
    var closeBtn = document.getElementById('newClose');
    if (closeBtn) closeBtn.click();
    else if (panel) {
      panel.hidden = true;
      document.body.classList.remove('np-open', 'no-scroll');
    }
    if (window.CUOTI_RENDER) { try { window.CUOTI_RENDER(); } catch (e) {} }
    setTimeout(function () {
      try {
        if (window.__CUOTI_SELECT_FOLDER_VISIBLE) window.__CUOTI_SELECT_FOLDER_VISIBLE(id);
      } catch (e) {}
      if (window.CUOTI_TOAST) window.CUOTI_TOAST(T('已新建文件夹「' + name + '」', 'Folder created: ' + name));
    }, 30);
  }

  window.__CUOTI_NEW_FOLDER = function (parentId) {
    ensureUI();
    try { if (window.__CUOTI_EFR_CLOSE_FOR_MODAL) window.__CUOTI_EFR_CLOSE_FOR_MODAL(); } catch (e) {}
    var btn = document.getElementById('newBtn');
    if (!btn) return;
    try { btn.click(); } catch (e) { return; }
    setTimeout(function () {
      var panel = document.getElementById('newPanel');
      var row = document.getElementById('npTplRow');
      if (!panel || !row) return;
      $$('#npTplRow .ntpl', panel).forEach(function (b) {
        var on = b.getAttribute('data-tpl') === 'folder';
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      var all = allFolders();
      pickedColor = COLORS[all.length % COLORS.length];
      syncFolderMode(true, { parent: typeof parentId === 'string' ? parentId : defaultParentForNew(), resetColor: true });
      var t = document.getElementById('newTitle');
      if (t) {
        t.value = '';
        try { t.focus({ preventScroll: true }); } catch (e) {}
      }
    }, 80);
  };

  function setupEmbedRail() {
    var rail = document.getElementById('embedFolderRail');
    if (!rail) return;
    var openBtn = document.getElementById('embedFoldOpen');
    var mask = document.getElementById('embedFoldMask');
    var addBtn = document.getElementById('embedFoldAdd');
    /* 英文界面：静态 HTML 的 aria-label/title 不在应用旧词典内，在这里按当前语言统一补齐 */
    (function localizeRail() {
      var ob = document.getElementById('embedFoldOpen');
      if (ob) { ob.setAttribute('aria-label', T('打开文件夹', 'Open folders')); ob.setAttribute('title', T('打开文件夹', 'Open folders')); }
      var ab = document.getElementById('embedFoldAdd');
      if (ab) { ab.setAttribute('aria-label', T('新建文件夹', 'New folder')); ab.setAttribute('title', T('新建文件夹', 'New folder')); }
      var cl = document.getElementById('embedSearchClear');
      if (cl) cl.setAttribute('aria-label', T('清空搜索', 'Clear search'));
      var rl = document.getElementById('embedFolderRail');
      if (rl) {
        rl.setAttribute('aria-label', T('文件夹', 'Folders'));
        var hd = rl.querySelector('.efr-head>span');
        if (hd) hd.textContent = T('文件夹', 'Folders');
      }
      var es = document.getElementById('embedSearch');
      if (es) { es.placeholder = T('搜索错题', 'Search mistakes'); es.setAttribute('aria-label', T('搜索错题', 'Search mistakes')); }
    })();
    var mq = window.matchMedia ? window.matchMedia('(max-width: 980px)') : null;
    function isNarrow() { return !!(mq && mq.matches); }
    function isOpen() { return document.body.classList.contains('efr-open'); }
    function focusables() {
      var sel = 'button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
      var out = $$(sel, rail).filter(function (el) {
        if (el.hidden || !el.getClientRects().length) return false;
        try { var cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden'; } catch (e) { return true; }
      });
      var menu = document.querySelector('.fold-menu:not([hidden])');
      if (menu && menu.getClientRects().length) {
        $$(sel, menu).forEach(function (el) {
          if (!el.hidden && el.getClientRects().length) out.push(el);
        });
      }
      return out;
    }
    function focusFirstInRail() {
      if (!rail.contains(document.activeElement)) {
        var t = rail.querySelector('.fitem.on') || rail.querySelector('.efr-body .fitem') || addBtn;
        if (t) { try { t.focus({ preventScroll: true }); } catch (e) { try { t.focus(); } catch (x) {} } }
      }
    }
    function syncRailAttrs() {
      if (!isNarrow()) {
        rail.inert = false;
        rail.removeAttribute('aria-hidden');
        document.body.classList.remove('efr-open');
        if (mask) mask.hidden = true;
        if (openBtn) openBtn.setAttribute('aria-expanded', 'false');
        return;
      }
      var open = isOpen();
      rail.inert = !open;
      if (open) rail.removeAttribute('aria-hidden');
      else rail.setAttribute('aria-hidden', 'true');
      if (mask) mask.hidden = !open;
      if (openBtn) openBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
    function setOpen(on, opts) {
      opts = opts || {};
      var wasOpen = isOpen();
      if (on && isNarrow()) document.body.classList.add('efr-open');
      else if (!on) document.body.classList.remove('efr-open');
      syncRailAttrs();
      if (!isNarrow()) return;
      if (on) {
        if (openBtn) openBtn.setAttribute('aria-expanded', 'true');
        setTimeout(focusFirstInRail, 0);
      } else if (wasOpen && opts.restore !== false && openBtn) {
        try { openBtn.focus({ preventScroll: true }); } catch (e) {}
      }
    }
    window.__CUOTI_EFR_CLOSED = function () {
      syncRailAttrs();
      if (isNarrow() && openBtn) { try { openBtn.focus({ preventScroll: true }); } catch (e) {} }
    };
    window.__CUOTI_EFR_CLOSE_FOR_MODAL = function () {
      if (isNarrow() && isOpen()) setOpen(false, { restore: false });
    };
    if (openBtn) openBtn.addEventListener('click', function () {
      if (isNarrow()) setOpen(!isOpen());
      else syncRailAttrs();
    });
    if (mask) mask.addEventListener('click', function () { setOpen(false); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' || e.key === 'Esc') {
        if (document.querySelector('.fold-menu:not([hidden])')) return; /* 顶层菜单先关，抽屉保持 */
        if (isOpen()) { setOpen(false); }
        return;
      }
      if (e.key !== 'Tab' || !isNarrow() || !isOpen()) return;
      var list = focusables();
      if (!list.length) return;
      var ae = document.activeElement;
      var inRail = !!(ae && rail.contains(ae));
      var inMenu = !!(ae && ae.closest && ae.closest('.fold-menu'));
      if (!e.shiftKey) {
        if (ae === openBtn || ae === list[list.length - 1]) {
          e.preventDefault();
          list[0].focus();
        }
      } else if (ae === list[0] || (!inRail && !inMenu)) {
        e.preventDefault();
        list[list.length - 1].focus();
      }
    }, true);
    function onViewportChange() {
      if (!isNarrow() && isOpen()) setOpen(false, { restore: false });
      else syncRailAttrs();
    }
    if (mq) {
      if (mq.addEventListener) mq.addEventListener('change', onViewportChange);
      else if (mq.addListener) mq.addListener(onViewportChange);
    }
    window.addEventListener('resize', onViewportChange);
    syncRailAttrs();

    function isMenuOpenFor(id) {
      var m = document.querySelector('.fold-menu:not([hidden])');
      return !!(m && m.getAttribute('data-for') === id);
    }
    function activateMore(more) {
      var id = more.getAttribute('data-more');
      if (isMenuOpenFor(id)) {
        if (window.__CUOTI_CLOSE_FOLDER_MENU) window.__CUOTI_CLOSE_FOLDER_MENU();
        return;
      }
      if (window.__CUOTI_FOLDER_MENU) window.__CUOTI_FOLDER_MENU(id, more);
    }

    /* 文件夹「⋯」是 role=button 的键盘入口：Enter/空格开合，Esc 还给触发器 */
    window.addEventListener('keydown', function (e) {
      var menu = document.querySelector('.fold-menu:not([hidden])');
      if (menu) {
        if (e.key === 'Escape' || e.key === 'Esc') {
          e.preventDefault(); e.stopPropagation();
          var mid = menu.getAttribute('data-for'), trig = null;
          if (mid) {
            var cand = document.querySelectorAll('[data-more]');
            for (var ci = 0; ci < cand.length; ci++) {
              if (cand[ci].getAttribute('data-more') === mid && cand[ci].getClientRects().length && !(cand[ci].closest && cand[ci].closest('[inert]'))) { trig = cand[ci]; break; }
            }
          }
          if (window.__CUOTI_CLOSE_FOLDER_MENU) window.__CUOTI_CLOSE_FOLDER_MENU();
          else menu.hidden = true;
          if (trig) { try { trig.focus({ preventScroll: true }); } catch (x) {} }
          return;
        }
      }
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
        var t = e.target, more = t && t.closest ? t.closest('[data-more]') : null;
        if (!more) return;
        e.preventDefault(); e.stopPropagation();
        var id2 = more.getAttribute('data-more');
        var openNow = document.querySelector('.fold-menu:not([hidden])');
        if (openNow && openNow.getAttribute('data-for') === id2) {
          if (window.__CUOTI_CLOSE_FOLDER_MENU) window.__CUOTI_CLOSE_FOLDER_MENU();
          else openNow.hidden = true;
          try { more.focus({ preventScroll: true }); } catch (x) {}
        } else if (window.__CUOTI_FOLDER_MENU) {
          window.__CUOTI_FOLDER_MENU(id2, more);
          setTimeout(function () {
            var m = document.querySelector('.fold-menu:not([hidden])');
            if (!m) return;
            var first = m.querySelector('button:not([hidden])');
            if (first && first.getClientRects().length) { try { first.focus({ preventScroll: true }); } catch (x) {} }
          }, 20);
        }
      }
    }, true);
    /* 嵌入时的搜索：独立竖栏没有旧侧栏的 #homeSearch，这里同步到同一个搜索状态 */
    var embSearch = document.getElementById('embedSearch');
    var embClear = document.getElementById('embedSearchClear');
    var embRow = document.getElementById('embedSearchRow');
    var legSearch = document.getElementById('homeSearch');
    function syncSearchClear() {
      var has = !!(embSearch && String(embSearch.value || '').trim());
      if (embRow) embRow.classList.toggle('has-val', has);
      if (embClear) embClear.hidden = !has;
    }
    if (embSearch) {
      embSearch.addEventListener('input', function () {
        syncSearchClear();
        if (legSearch) {
          legSearch.value = embSearch.value;
          try { legSearch.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
        }
      });
      embSearch.addEventListener('keydown', function (e) {
        if (e.key !== 'Escape' && e.key !== 'Esc') return;
        if (embSearch.value) {
          e.preventDefault();
          e.stopPropagation();
          embSearch.value = '';
          try { embSearch.dispatchEvent(new Event('input', { bubbles: true })); } catch (x) {}
        }
      });
      syncSearchClear();
    }
    if (embClear) embClear.addEventListener('click', function () {
      if (!embSearch) return;
      embSearch.value = '';
      try { embSearch.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
      try { embSearch.focus({ preventScroll: true }); } catch (x) {}
    });

    if (addBtn) addBtn.addEventListener('click', function () {
      if (isNarrow() && isOpen()) setOpen(false, { restore: false });
      var p = defaultParentForNew();
      if (window.__CUOTI_NEW_FOLDER) window.__CUOTI_NEW_FOLDER(p);
    });
    rail.addEventListener('pointerdown', function (e) {
      var t = e.target;
      var more = t && t.closest ? t.closest('[data-more]') : null;
      if (!more) return;
      e.preventDefault(); e.stopPropagation();
      var id = more.getAttribute('data-more') || '';
      var open = document.querySelector('.fold-menu:not([hidden])');
      if (open && more.getAttribute('aria-expanded') === 'true') {
        open.hidden = true;
        more.setAttribute('aria-expanded', 'false');
        return;
      }
      $$('#embedFolderRail [data-more][aria-expanded="true"]').forEach(function (b) { b.setAttribute('aria-expanded', 'false'); });
      if (window.__CUOTI_FOLDER_MENU) window.__CUOTI_FOLDER_MENU(id, more);
    }, true);
    rail.addEventListener('click', function (e) {
      var t = e.target;
      var more = t && t.closest ? t.closest('[data-more]') : null;
      if (more) {
        e.preventDefault(); e.stopPropagation();
        activateMore(more);
        return;
      }
      var chev = t && t.closest ? t.closest('[data-fchev]') : null;
      if (chev) {
        e.preventDefault(); e.stopPropagation();
        if (window.__CUOTI_TOGGLE_FOLDER) window.__CUOTI_TOGGLE_FOLDER(chev.getAttribute('data-fchev'));
        return;
      }
      var row = t && t.closest ? t.closest('.fitem[data-folder]') : null;
      if (row) {
        e.preventDefault();
        if (window.__CUOTI_SELECT_FOLDER_VISIBLE) window.__CUOTI_SELECT_FOLDER_VISIBLE(row.getAttribute('data-folder'));
        if (!isNarrow()) {
          setTimeout(function () {
            var on = rail.querySelector('.fitem.on');
            if (on) { try { on.focus({ preventScroll: true }); } catch (x) {} }
          }, 0);
        }
      }
    });
  }

  function bindDashBooks() {
    document.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('#m2Body .dbk[data-folder]') : null;
      if (!b) return;
      e.preventDefault();
      if (window.__CUOTI_SELECT_FOLDER_VISIBLE) window.__CUOTI_SELECT_FOLDER_VISIBLE(b.getAttribute('data-folder'));
    });
  }

  function init() {
    ensureUI();
    setupEmbedRail();
    bindDashBooks();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
