  /* ---------------- 面板一开，后面的页面就别动了 ----------------
     用 MutationObserver 盯着所有浮层的 hidden，任何一层露出来就锁 body。
     不用在每个 open/close 里各写一遍，以后新加面板也不会漏。 */
  (function () {
    var IDS = ["setPanel", "lookPanel", "stdPanel", "czPanel", "libPanel",
               "fbPanel", "importPanel", "histPanel", "inkPanel"];
    var MASKS = ["lookMask", "libMask", "czMask", "stdMask", "fbMask", "importMask", "inkMask", "setMask"];

    function anyOpen() {
      for (var i = 0; i < IDS.length; i++) {
        var el = document.getElementById(IDS[i]);
        if (el && !el.hidden) return true;
      }
      for (var j = 0; j < MASKS.length; j++) {
        var m = document.getElementById(MASKS[j]);
        if (m && !m.hidden) return true;
      }
      return false;
    }
    function sync() {
      document.body.classList.toggle("no-scroll", anyOpen());
    }
    function watch(id) {
      var el = document.getElementById(id);
      if (!el || !window.MutationObserver) return;
      new MutationObserver(sync).observe(el, { attributes: true, attributeFilter: ["hidden"] });
    }
    IDS.concat(MASKS).forEach(watch);
    document.addEventListener("DOMContentLoaded", sync);
    sync();
    window.__syncScrollLock = sync;
  })();

  function hideOtherPanels(keep) {
    ["setPanel", "lookPanel", "stdPanel", "czPanel", "libPanel", "fbPanel", "importPanel"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el && el !== keep) el.hidden = true;
    });
    ["libMask", "czMask", "fbMask", "lookMask", "setMask"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.hidden = true;
    });
  }

  /* 仓库和回收站是两回事：同一个面板，两种视图。
     开仓库 → 标题「仓库」，上面是 阅读/数学 两个 tab；
     开回收站 → 标题「回收站」，没有 tab，只有删掉的那些。 */
  function setLibView(view) {
    var title = document.getElementById("libTitle");
    var tabs = document.getElementById("libTabs");
    var tip = document.getElementById("libTip");
    var isTrash = view === "trash";
    if (title) title.textContent = isTrash ? "回收站" : "全部笔记";
    if (tabs) tabs.hidden = isTrash;
    if (tip) tip.hidden = !isTrash;
    var bar = document.getElementById("trBar");
    if (bar) { if (isTrash) { try { syncTrashBar(); } catch (e) {} } else bar.hidden = true; }
    if (libPanel) libPanel.classList.toggle("is-trash", isTrash);
  }

  function openLib() {
    if (!libPanel) return;
    hideOtherPanels(libPanel);
    setLibView("lib");
    /* 默认给人看有东西的那一边：正在写数学就开数学，那边空了才切到阅读 */
    var hasMath = false, hasRead = false;
    for (var i = 0; i < lib.items.length; i++) {
      if (lib.items[i].mode === "read") hasRead = true; else hasMath = true;
    }
    var want = (MODE === "read") ? "read" : "math";
    if (want === "math" && !hasMath && hasRead) want = "read";
    if (want === "read" && !hasRead && hasMath) want = "math";
    libTab = want;
    Array.prototype.forEach.call(libPanel.querySelectorAll(".lib-tab"), function (b) {
      b.classList.toggle("on", b.getAttribute("data-lib") === want);
    });
    renderLib();
    libPanel.hidden = false;
    if (libMask) libMask.hidden = false;
  }

  function openTrash() {
    if (!libPanel) return;
    hideOtherPanels(libPanel);
    libTab = "trash";
    trashSel = {};
    setLibView("trash");
    renderLib();
    libPanel.hidden = false;
    if (libMask) libMask.hidden = false;
  }

  function openLibTab(tab) {
    if (!libPanel) return;
    if (tab === "trash") { openTrash(); return; }
    openLib();
    if (!tab) return;
    libTab = tab;
    Array.prototype.forEach.call(libPanel.querySelectorAll(".lib-tab"), function (b) {
      b.classList.toggle("on", b.getAttribute("data-lib") === tab);
    });
    renderLib();
  }

  function closeLib() {
    if (libPanel) libPanel.hidden = true;
    if (libMask) libMask.hidden = true;
  }

  if (libMask) libMask.addEventListener("click", closeLib);
  var setMaskEl = document.getElementById("setMask");
  if (setMaskEl) setMaskEl.addEventListener("click", function () { openSet(false); });

  /* 编辑页右上角那两颗：随时能到回收站和设置，不用先退回首页 */
  (function topActs() {
    var t = document.getElementById("topTrash");
    if (t) t.addEventListener("click", function (e) {
      e.stopPropagation();
      if (typeof openLibTab === "function") openLibTab("trash");
    });
    var st = document.getElementById("topSet");
    if (st) st.addEventListener("click", function (e) {
      e.stopPropagation();
      if (typeof openSet === "function") openSet(true);
    });
  })();

  var libBtn = document.getElementById("libBtn");
  if (libBtn) libBtn.addEventListener("click", openLib);
  var libClose = document.getElementById("libClose");
  if (libClose) libClose.addEventListener("click", closeLib);
  if (libPanel) {
    libPanel.addEventListener("click", async function (e) {
      var tb = e.target.closest ? e.target.closest("[data-lib]") : null;
      if (tb) {
        var want = tb.getAttribute("data-lib");
        libTab = want === "math" ? "math" : (want === "trash" ? "trash" : "read");
        Array.prototype.forEach.call(libPanel.querySelectorAll(".lib-tab"), function (b) {
          b.classList.toggle("on", b === tb);
        });
        libList.scrollTop = 0;
        renderLib();
        return;
      }
      var del = e.target.closest ? e.target.closest("[data-del]") : null;
      if (del) { delEntry(del.getAttribute("data-del")); return; }
      var trv = e.target.closest ? e.target.closest("[data-trview]") : null;
      if (trv) { openTrPrev(trv.getAttribute("data-trview")); return; }
      var trs = e.target.closest ? e.target.closest("[data-trrestore]") : null;
      if (trs) { trashRestore(trs.getAttribute("data-trrestore")); return; }
      var trd = e.target.closest ? e.target.closest("[data-trdel]") : null;
      if (trd) { trashDelForever(trd.getAttribute("data-trdel")); return; }
      var op = e.target.closest ? e.target.closest("[data-open]") : null;
      if (op) openEntry(op.getAttribute("data-open"));
      return;
    });

    /* 勾选：点一行里那个小方框 */
    libPanel.addEventListener("change", function (e) {
      var t = e.target;
      if (!t) return;
      var ck = t.closest ? t.closest("[data-trck]") : null;
      if (ck) {
        var id = ck.getAttribute("data-trck");
        if (ck.checked) trashSel[id] = 1; else delete trashSel[id];
        renderTrash();
        return;
      }
      if (t.id === "trSelAll") {
        trashSel = {};
        if (t.checked) (lib.trash || []).forEach(function (x) { trashSel[x.id] = 1; });
        renderTrash();
      }
    });

    /* 批量：还原 / 删除 / 清空 */
    libPanel.addEventListener("click", async function (e) {
      var t = e.target;
      if (!t) return;
      if (t.id === "trRestoreAll") {
        var ids = trashSelIds();
        var all = !ids.length;
        var list = all ? (lib.trash || []).map(function (x) { return x.id; }) : ids;
        if (!list.length) return;
        list.forEach(function (id) { trashRestore(id); });
        trashSel = {};
        toast(all ? "已全部放回原处" : "已放回 " + list.length + " 个");
        return;
      }
      if (t.id === "trDelete") {
        var sids = trashSelIds();
        var sall = !sids.length;
        var del = sall ? (lib.trash || []).map(function (x) { return x.id; }) : sids;
        if (!del.length) return;
        var msg = sall
          ? "清空回收站？这 " + del.length + " 个就彻底没了，找不回来。"
          : "删除选中的 " + del.length + " 个？删了就找不回来。";
        if (!(await ask(msg))) return;
        del.forEach(function (id) { trashDelForever(id); });
        trashSel = {};
        renderTrash();
        toast(sall ? "回收站空了" : "删掉了 " + del.length + " 个");
      }
    });
  }

  function load() {
    state = defaultState();
    trashPurge();
  }

  /* 关页面/切后台时立刻落盘，避免最后几个字没写上 */
  function flushSave() {
    clearTimeout(saveTimer);
    persist();
  }
  window.addEventListener("pagehide", flushSave);
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden") flushSave();
  });

  function save() {
    dirty = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(persist, 400);
  }

