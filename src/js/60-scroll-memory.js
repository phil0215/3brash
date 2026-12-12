/* ============================================================
   滚动位置记忆
   数学 / 阅读各自记一份，记住的是"这张纸滚到哪儿"。
   三处要还原：开或关 Desmos（滚动容器从 window 换成 #stage，
   位置会丢）、刷新、在数学和阅读之间来回切。
   ============================================================ */
(function () {
  var KEY = "cuoti:scroll:v1";
  var stage = document.getElementById("stage");
  if (!stage) return;

  var lastY = 0;

  function isSplit() {
    return document.body.classList.contains("split") || document.body.classList.contains("splitv");
  }
  function scroller() {
    return isSplit() ? stage : (document.scrollingElement || document.documentElement);
  }
  function mode() {
    /* 先认地址：刷新那一刻 #home 可能还没隐藏，按 DOM 判会误判成首页，
       于是每次刷新都恢复不了。 */
    if (/\/reading\/?$/.test(location.pathname)) return "reading";
    if (/\/math\/?$/.test(location.pathname)) return "math";
    if (document.body.classList.contains("mode-read")) return "reading";
    var home = document.getElementById("home");
    if (home && !home.hidden) return "home";
    return "math";
  }
  function all() {
    try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (e) { return {}; }
  }
  /* 位置按「模式 + 这道题的 id」分开存：同一模式下换一道题，
     不该继承上一道题的滚动位置。 */
  function slot() {
    var m = mode();
    if (m === "home") return "";
    var id = "";
    try { id = new URLSearchParams(location.search).get("id") || ""; } catch (e) {}
    return m + (id ? ":" + id : "");
  }
  function put() {
    var k = slot();
    if (!k) return;
    var o = all();
    o[k] = Math.round(lastY);
    try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {}
  }
  function read() {
    var k = slot();
    if (!k) return 0;
    var o = all();
    var v = o[k];
    if (typeof v !== "number" || v <= 0) {
      /* 老版本只按模式存过一次，兼容一下 */
      var legacy = o[mode()];
      v = (typeof legacy === "number") ? legacy : 0;
    }
    return v > 0 ? v : 0;
  }

  function track() {
    var s = scroller();
    var y = s === stage ? s.scrollTop : (window.scrollY || s.scrollTop || 0);
    if (y > 0) lastY = y;
  }

  var saving = 0;
  function onScroll() {
    track();
    if (saving) return;
    saving = setTimeout(function () { saving = 0; put(); }, 180);
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  stage.addEventListener("scroll", onScroll, { passive: true });

  var retry = 0;
  function apply(y, tries) {
    if (!y) return;
    var s = scroller();
    s.scrollTop = y;
    if (!isSplit()) {
      try { window.scrollTo(0, y); } catch (e) {}
    }
    lastY = y;
    if (tries > 0) {
      clearTimeout(retry);
      retry = setTimeout(function () {
        if (Math.abs(scroller().scrollTop - y) > 6) apply(y, tries - 1);
      }, 200);
    }
  }
  function restore(tries) {
    var y = read();
    if (y) apply(y, typeof tries === "number" ? tries : 5);
  }

  /* 容器或模式变了：先把位置搬过去，再等版面稳定重试 */
  var wasSplit = isSplit();
  var wasMode = mode();
  new MutationObserver(function () {
    var ns = isSplit();
    var nm = mode();
    if (ns !== wasSplit) {
      wasSplit = ns;
      setTimeout(function () { apply(lastY, 5); }, 50);
      return;
    }
    if (nm !== wasMode) {
      wasMode = nm;
      setTimeout(function () { restore(7); }, 240);
    }
  }).observe(document.body, { attributes: true, attributeFilter: ["class"] });

  window.addEventListener("load", function () { setTimeout(function () { restore(8); }, 100); });
  setTimeout(function () { restore(6); }, 400);
  setTimeout(function () { restore(6); }, 1100);
  setTimeout(function () { restore(4); }, 2000);
  window.addEventListener("beforeunload", function () { track(); put(); });
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden") { track(); put(); }
  });
})();


