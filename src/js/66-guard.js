/* ===================================================================
   兜底：脚本哪儿炸了，别让人对着一片白屏发呆
   —— 只在第一次出错时提示，别刷屏；错误本身照样丢控制台
   =================================================================== */
(function () {
  var shown = false;
  function tip(msg) {
    if (shown) return;
    shown = true;
    try {
      var d = document.createElement("div");
      d.className = "guard-tip";
      d.innerHTML = '<span>这边出了点小状况，已经记下来了。换个页面或者刷新一下就好。</span>' +
        '<button type="button">知道了</button>';
      d.querySelector("button").addEventListener("click", function () { d.remove(); });
      document.body.appendChild(d);
      setTimeout(function () { if (d.parentNode) d.remove(); }, 12000);
      if (window.console && console.error) console.error("[cuoti]", msg);
    } catch (e) {}
  }
  window.addEventListener("error", function (e) {
    tip(e && e.message ? e.message : "script error");
  });
  window.addEventListener("unhandledrejection", function (e) {
    var r = e && e.reason;
    tip(r && r.message ? r.message : String(r || "promise"));
  });
})();
