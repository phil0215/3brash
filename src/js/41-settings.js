  /* ---------------- 设置面板 ---------------- */

  var BG_PRESETS = [
    { id: "", name: "默认", css: "linear-gradient(135deg,#f4f4f2 0 50%,#0b0b0c 50% 100%)" },
    { id: "#f6f4ef", name: "暖白", css: "#f6f4ef" },
    { id: "#f7f1e6", name: "暖沙", css: "#f7f1e6" },
    { id: "#eef2f6", name: "雾蓝", css: "#eef2f6" },
    { id: "#eff4ec", name: "浅绿", css: "#eff4ec" },
    { id: "#f3eff6", name: "淡紫", css: "#f3eff6" },
    { id: "#1c1c1e", name: "夜色", css: "#1c1c1e" }
  ];

  var themeRow = document.getElementById("themeRow");
  var bgRow = document.getElementById("bgRow");
  var setPanel = document.getElementById("setPanel");

  function buildSetUI() {
    var sk = document.getElementById("skinRow");
    if (sk && !sk.getAttribute("data-built")) {
      sk.innerHTML = SKINS.map(function (k) {
        return '<button type="button" class="skin-sw" data-skin="' + k.id + '" data-name="' + k.name +
          '" title="' + k.name + '" aria-label="' + k.name + '" style="background:' + k.bg + '">' +
          '<i style="background:linear-gradient(135deg,' + k.c1 + ' 0 62%,' + k.c2 + ' 62% 100%)"></i></button>';
      }).join("");
      sk.setAttribute("data-built", "1");
    }
    if (!bgRow) return;
    bgRow.innerHTML = BG_PRESETS.map(function (b) {
      return '<button type="button" class="bg-sw" data-bg="' + b.id + '" title="' + b.name +
        '" aria-label="' + b.name + '" style="background:' + b.css + '"></button>';
    }).join("") +
      '<button type="button" class="bg-sw bg-custom" id="bgCustom" title="自定义" aria-label="自定义颜色" ' +
      'style="background:conic-gradient(#f8b4b4,#f9e3a9,#b9e6bd,#a9d6f5,#cdbdf7,#f8b4b4)"></button>' +
      '<input type="color" id="bgColor" class="custom-color" value="#f4f4f2" aria-label="自定义背景色">';
  }

  function syncThemeUI() {
    if (themeRow) {
      [].forEach.call(themeRow.querySelectorAll("[data-theme-opt]"), function (b) {
        b.classList.toggle("on", b.getAttribute("data-theme-opt") === LOOK.theme);
      });
    }
    if (!bgRow) return;
    var cur = LOOK[bgKey()] || "";
    [].forEach.call(bgRow.querySelectorAll("[data-bg]"), function (b) {
      b.classList.toggle("on", (b.getAttribute("data-bg") || "") === cur);
    });
    var cu = document.getElementById("bgCustom");
    if (cu) cu.classList.toggle("on", !!cur && !BG_PRESETS.some(function (x) { return x.id === cur; }));
    var cc = document.getElementById("bgColor");
    if (cc && cur) cc.value = cur;
  }

  /* 设置：左边导航，右边内容，像桌面软件那样一窗看全 */
  var setTab = "general";
  var SET_TITLE = { general: "通用", look: "外观", data: "数据与备份", about: "关于" };
  function syncSetTab(t) {
    if (!setPanel) return;
    if (t) setTab = t;
    var nav = setPanel.querySelectorAll("[data-setnav]");
    [].forEach.call(nav, function (b) {
      var k = b.getAttribute("data-setnav");
      var on = k === setTab;
      if (b.tagName === "BUTTON") b.classList.toggle("on", on);
      else b.hidden = !on;
    });
    var empty = document.getElementById("setEmpty");
    if (empty) empty.hidden = true;
  }
  (function initSetTabs() {
    var navs = setPanel ? setPanel.querySelectorAll(".set-nav-i") : [];
    [].forEach.call(navs, function (b) {
      b.addEventListener("click", function () {
        var s = document.getElementById("setSearch");
        if (s) s.value = "";
        syncSetTab(b.getAttribute("data-setnav"));
      });
    });
    syncSetTab("general");
    var ab = document.getElementById("aboutBuild");
    if (ab) ab.textContent = window.__BUILD || "—";
    var ver = document.getElementById("setVer");
    if (ver) ver.textContent = "v" + (window.__BUILD || "—");
    var sf = document.getElementById("setFeed");
    if (sf) sf.addEventListener("click", function () {
      openSet(false);
      if (typeof fbOpen === "function") fbOpen();
      else {
        var fp = document.getElementById("fbPanel");
        if (fp) { fp.hidden = false; var m = document.getElementById("fbMask"); if (m) m.hidden = false; }
      }
    });
    var st2 = document.getElementById("setTrash");
    if (st2) st2.addEventListener("click", function () {
      openSet(false);
      if (typeof openLibTab === "function") openLibTab("trash");
    });
    var tp = document.getElementById("setOpenTpl");
    if (tp) tp.addEventListener("click", function () {
      openSet(false);
      if (typeof openPanel === "function") {
        openPanel(true);
        var tab = document.querySelector('#lkTabs [data-lktab="look"]');
        if (tab) tab.click();
      }
    });
    /* 书写：默认笔型 / 颜色 / 粗细，存在本机，格子里新写的立刻用这套 */
    function syncPenRow() {
      var t = penType(), col = penDefaultColor(), w = penDefaultW();
      Array.prototype.forEach.call(setPanel.querySelectorAll("[data-pentype]"), function (b) {
        b.classList.toggle("on", b.getAttribute("data-pentype") === t);
      });
      Array.prototype.forEach.call(setPanel.querySelectorAll("[data-pencolor]"), function (b) {
        b.classList.toggle("on", b.getAttribute("data-pencolor") === col);
      });
      Array.prototype.forEach.call(setPanel.querySelectorAll("[data-penw]"), function (b) {
        b.classList.toggle("on", parseInt(b.getAttribute("data-penw"), 10) === w);
      });
    }
    Array.prototype.forEach.call(setPanel.querySelectorAll("[data-pentype]"), function (b) {
      b.addEventListener("click", function () {
        try { localStorage.setItem("cuoti.pen.type", b.getAttribute("data-pentype")); } catch (e) {}
        syncPenRow();
        renderAll();
        toast("默认笔改成 " + b.textContent);
      });
    });
    Array.prototype.forEach.call(setPanel.querySelectorAll("[data-pencolor]"), function (b) {
      b.addEventListener("click", function () {
        try { localStorage.setItem("cuoti.pen.color", b.getAttribute("data-pencolor")); } catch (e) {}
        syncPenRow();
        renderAll();
        toast("默认颜色换成 " + b.getAttribute("title").replace("笔", ""));
      });
    });
    Array.prototype.forEach.call(setPanel.querySelectorAll("[data-penw]"), function (b) {
      b.addEventListener("click", function () {
        try { localStorage.setItem("cuoti.pen.w", b.getAttribute("data-penw")); } catch (e) {}
        syncPenRow();
        renderAll();
      });
    });
    syncPenRow();

    /* 搜索：按行里的字过滤，命中的段自动露出来 */
    var srch = document.getElementById("setSearch");
    if (srch) srch.addEventListener("input", function () {
      var q = (srch.value || "").trim().toLowerCase();
      var secs = setPanel.querySelectorAll(".set-sec");
      var empty = document.getElementById("setEmpty");
      if (!q) { syncSetTab(setTab); if (empty) empty.hidden = true; return; }
      var any = false;
      [].forEach.call(secs, function (sec) {
        var rows = sec.querySelectorAll(".sr");
        var hit = 0;
        [].forEach.call(rows, function (r) {
          var ok = (r.textContent || "").toLowerCase().indexOf(q) >= 0;
          r.hidden = !ok;
          if (ok) hit++;
        });
        sec.hidden = !hit;
        if (hit) any = true;
      });
      if (empty) empty.hidden = any;
    });
  })();

  function openSet(on) {
    if (!setPanel) return;
    if (on) { buildSetUI(); syncThemeUI(); syncSetTab(); if (typeof refreshStore === "function") refreshStore(); }
    setPanel.hidden = !on;
    if (on) {
      openPanel(false);
      closeLib();
      openCz(false);
      openStd(false);
      if (histPanel) histPanel.hidden = true;
    }
    /* 遮罩最后设：上面几个 close 会顺手把其它遮罩全收掉 */
    var sm = document.getElementById("setMask");
    if (sm) sm.hidden = !on;
  }

  var skinRowEl = document.getElementById("skinRow");
  if (skinRowEl) {
    skinRowEl.addEventListener("click", function (e) {
      var b = e.target.closest("[data-skin]");
      if (!b) return;
      LOOK.skin = pick(SKINS, b.getAttribute("data-skin")).id;
      saveLook();
      applySkin();
    });
  }

  if (themeRow) {
    themeRow.addEventListener("click", function (e) {
      var b = e.target.closest("[data-theme-opt]");
      if (!b) return;
      LOOK.theme = b.getAttribute("data-theme-opt");
      applyTheme();
      syncThemeUI();
    });
  }

  if (bgRow) {
    bgRow.addEventListener("click", function (e) {
      var b = e.target.closest("[data-bg]");
      if (!b) return;
      LOOK[bgKey()] = b.getAttribute("data-bg") || "";
      applyTheme();
    });
    bgRow.addEventListener("click", function (e) {
      if (!e.target.closest("#bgCustom")) return;
      var cc = document.getElementById("bgColor");
      if (!cc) return;
      cc.value = LOOK[bgKey()] || (themeNow() === "dark" ? "#1c1c1e" : "#f4f4f2");
      cc.click();
    });
    bgRow.addEventListener("input", function (e) {
      if (!e.target || e.target.id !== "bgColor") return;
      LOOK[bgKey()] = e.target.value;
      applyTheme();
    });
  }

  /* 清理缓存：只删"没人引用"的残留，错题一道不动 */
  async function clearCacheNow() {
    if (!(await ask("清理缓存？\n\n会把删掉的题留下的图片和手写、过期回收站扫一遍删干净。\n正在用的错题一张都不会少。"))) return;
    var freed = 0, gone = 0;
    var keep = {};
    keep[libKey()] = 1;
    keep[idxKey()] = 1;
    lib.items.forEach(function (it) { keep[itemKey(it.id)] = 1; });
    (lib.trash || []).forEach(function (t) { keep[trashKey(t.id)] = 1; });

    trashPurge();

    var btn = document.getElementById("clearCache");
    if (btn) { btn.disabled = true; btn.textContent = "正在清理…"; }

    idbOpen().then(function (db) {
      return new Promise(function (res) {
        var store = db.transaction("kv", "readonly").objectStore("kv");
        var req = store.getAllKeys();
        req.onsuccess = function () { res(req.result || []); };
        req.onerror = function () { res([]); };
      });
    }).then(function (keys) {
      var jobs = [];
      keys.forEach(function (k) {
        if (typeof k !== "string") return;
        if (keep[k]) return;
        if (/^hist:/.test(k)) {
          var hid = k.slice(5);
          if (lib.items.some(function (it) { return it.id === hid; })) return;
          if ((lib.trash || []).some(function (t) { return t.id === hid; })) return;
          jobs.push(kvDel(k).then(function () { gone++; }));
          return;
        }
        if (!/^(item|trash):/.test(k)) return;
        jobs.push(kvDel(k).then(function () { gone++; }));
      });
      return Promise.all(jobs);
    }).then(function () {
      if (typeof refreshStore === "function") refreshStore();
      toast(gone ? "清理完成，删掉了 " + gone + " 条没用的残留" : "已经很干净了，没什么可清的");
    }).catch(function () {
      toast("清理失败，刷新一次再试");
    }).then(function () {
      var btn2 = document.getElementById("clearCache");
      if (btn2) { btn2.disabled = false; btn2.textContent = "清理缓存"; }
    });
  }

  var openSetBtn = document.getElementById("openSet");
  if (openSetBtn) openSetBtn.addEventListener("click", function () { openSet(true); });
  var clearBtn = document.getElementById("clearCache");
  if (clearBtn) clearBtn.addEventListener("click", clearCacheNow);
  var setCloseBtn = document.getElementById("setClose");
  if (setCloseBtn) setCloseBtn.addEventListener("click", function () { openSet(false); });
  var homeSetBtn = document.getElementById("homeSet");
  if (homeSetBtn) homeSetBtn.addEventListener("click", function () { openSet(true); });

  var fabTrash = document.getElementById("fabTrash");
  if (fabTrash) fabTrash.addEventListener("click", function () { openLibTab("trash"); });
  var fabSet = document.getElementById("fabSet");
  if (fabSet) fabSet.addEventListener("click", function () { openSet(true); });
  /* 反馈也放在右下角这一组里，跟回收站/设置同一层，别藏进面板 */
  var fabFeed = document.getElementById("fabFeed");
  if (fabFeed) fabFeed.addEventListener("click", function () { fbOpen(); });

  /* 系统主题变了，跟着切（用户选了具体深浅色就不动） */
  try {
    var mqDark = window.matchMedia("(prefers-color-scheme: dark)");
    var onScheme = function () { if (LOOK.theme === "auto") applyTheme(); };
    if (mqDark.addEventListener) mqDark.addEventListener("change", onScheme);
    else if (mqDark.addListener) mqDark.addListener(onScheme);
  } catch (e) {}

