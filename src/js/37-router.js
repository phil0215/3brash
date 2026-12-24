  /* ---------------- 地址路由：/home /math /reading ---------------- */

  var ROOT = window.__ROOT || "";

  function routeNow() {
    var p = location.pathname;
    if (ROOT && p.indexOf(ROOT) === 0) p = p.slice(ROOT.length);
    p = p.replace(/\/+$/, "");
    var mm = /[?&]id=([^&]*)/.exec(location.search);
    var id = mm ? decodeURIComponent(mm[1]) : null;
    /* 不靠 ROOT 精确匹配：/3brash 前缀算错一次就整页掉回首页，这个坑踩过。
       直接看尾巴，怎么拼都能认出来。 */
    var v = "";
    if (/\/(reading)$/.test(p)) v = "reading";
    else if (/\/(math)$/.test(p)) v = "math";
    else if (/\/(home)$/.test(p) || p === "" || p === "/") v = "home";
    return { v: v, id: id };
  }

  function routePath(v, id) {
    return ROOT + "/" + v + (id ? "?id=" + encodeURIComponent(id) : "");
  }

  function go(v, id) {
    var url = routePath(v, id);
    try {
      if (location.pathname + location.search === url) return;
      history.pushState({ v: v, id: id || null }, "", url);
    } catch (e) {}
  }

  function viewName() { return MODE === "read" ? "reading" : "math"; }

  /* 当前编辑的是哪道题，地址栏跟着走，刷新/换设备回来还是这一道 */
  /* 地址栏跟着「眼前这张」走，而不是跟着 MODE 走。
     踩过的坑：在编辑页打完字 400ms 内点回首页，防抖的保存才落地，
     persist() 里调到这里时人已经在首页了，URL 却被改成 /math，
     于是地址写 math、画面是首页，非得刷新才回去。所以先问一句现在到底在哪。 */
  function syncUrl() {
    try {
      if (document.body.classList.contains("at-home")) {
        history.replaceState({ v: "home" }, "", routePath("home"));
        return;
      }
      history.replaceState({ v: viewName(), id: CURID }, "", routePath(viewName(), CURID));
    } catch (e) {}
  }

  /* 兜底对账：地址和画面只要对不上，就照地址来（地址是唯一事实）。
     切回标签页、从缓存恢复页面时查一次，够用了，不做定时轮询。 */
  function reconcile() {
    if (document.documentElement.className.indexOf("routing") >= 0) return;
    var r = routeNow();
    var atHome = document.body.classList.contains("at-home");
    var wantHome = r.v === "home" || !r.v;
    if (wantHome === atHome) return;
    applyRoute(r);
  }
  window.addEventListener("focus", reconcile);
  window.addEventListener("pageshow", function (e) { if (e.persisted) reconcile(); });

  function enterModeFresh(m) {
    try { flushCurrentSave(); } catch (eF) {}
    hideMbar();
    openPanel(false);
    MODE = m;
    try { localStorage.setItem(MODE_STORE, m); } catch (e) {}
    memStates = { math: null, read: null };
    applyModeChrome();
    state = defaultState();
    dirty = false;
    CURID = null;
    setTitleUI(true);
    renderAll();
    document.body.classList.remove("at-home");
    if (homeEl) homeEl.hidden = true;
    autoDesmos();
    window.scrollTo(0, 0);
  }

  function applyRoute(r) {
    var root = document.documentElement;
    try {
      applyRouteInner(r);
    } catch (e) {
      /* 路由里任何一步炸了都不能把首页顶上来，宁可进空白编辑器也别「卡」在首页 */
      try { enterModeFresh(localStorage.getItem(MODE_STORE) === "read" ? "read" : "math"); } catch (e2) {}
    } finally {
      if (root.className) root.className = root.className.replace(/\s*routing\b/, "");
    }
  }

  function applyRouteInner(r) {
    if (!r || r.v === "home" || !r.v) {
      goHome(true);
      if (r && !r.v) {
        try { history.replaceState({}, "", routePath("home")); } catch (e) {}
      }
      return;
    }
    var m = r.v === "reading" ? "read" : "math";
    if (r.id && entryOf(r.id)) { openEntry(r.id, true); return; }
    /* 没指定就只有两种可能：这条链接是新开的，或者题被删了 */
    var last = null;
    for (var i = 0; i < lib.items.length; i++) {
      var it = lib.items[i];
      if (!it.isNew && (it.mode === "read") === (m === "read")) {
        if (!last || it.updated > last.updated) last = it;
      }
    }
    if (last && !r.id) openEntry(last.id, true);
    else enterModeFresh(m);
  }

  /* 首页上打开任何面板时，把首页让到面板下面去；关完又自动回来 */
  (function watchPanels() {
    var setOverlay = function () {
      var any = false;
      Array.prototype.forEach.call(document.querySelectorAll(".panel"), function (p) {
        if (!p.hidden) any = true;
      });
      document.body.classList.toggle("panel-open", any);
    };
    var obs = new MutationObserver(setOverlay);
    Array.prototype.forEach.call(document.querySelectorAll(".panel"), function (p) {
      obs.observe(p, { attributes: true, attributeFilter: ["hidden"] });
    });
    setOverlay();
  })();

  /* 滚动状态：顶栏那几个按钮据此从"贴着页面"变成"玻璃浮起来" */
  (function watchScroll() {
    var ticking = false;
    function sync() {
      var y = window.scrollY || document.documentElement.scrollTop || 0;
      document.body.classList.toggle("scrolled", y > 6);
      ticking = false;
    }
    window.addEventListener("scroll", function () {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(sync);
    }, { passive: true });
    sync();
  })();

  /* 按 Esc 关掉当前浮层，不用去瞄准那个小叉 */
  /* Esc 统一交给下面那个按层级关的监听，这里不重复处理（原来两个都跑，一次 Esc 会把两层一起关掉） */

  window.addEventListener("popstate", function () {
    applyRoute(routeNow());
  });

  /* 线上有新版本时只提醒，不替用户刷新（正在写的东西会没） */
  window.cuotiOfferUpdate = function (v) {
    if (document.getElementById("updBar")) return;

    /* 这一张上什么都没写的时候，不用问，直接换成新版本——
       否则人一直点"稍后"，看到的永远是旧界面，改了等于没改。 */
    var blank = false;
    try {
      blank = typeof hasContent === "function" ? !hasContent(state) : false;
    } catch (e) { blank = false; }
    var KEY = "cuoti:autoupd";
    if (blank && sessionStorage.getItem(KEY) !== v) {
      try { sessionStorage.setItem(KEY, v); } catch (e) {}
      var u0 = routePath(viewName(), CURID);
      u0 += (u0.indexOf("?") >= 0 ? "&" : "?") + "_r=" + Date.now();
      location.replace(u0);
      return;
    }

    var bar = document.createElement("div");
    bar.id = "updBar";
    bar.className = "upd-bar";
    bar.innerHTML = '<span>有新版本</span><button type="button" id="updGo">更新</button><button type="button" id="updX" aria-label="稍后">×</button>';
    document.body.appendChild(bar);
    bar.querySelector("#updGo").addEventListener("click", function () {
      persist();
      saveLib(true);
      /* 同地址直接跳会吃到 HTML 缓存，加个一次性参数绕过去，页面加载时会自动清掉 */
      var u = routePath(viewName(), CURID);
      u += (u.indexOf("?") >= 0 ? "&" : "?") + "_r=" + Date.now();
      location.href = u;
    });
    bar.querySelector("#updX").addEventListener("click", function () { bar.remove(); });
  };

