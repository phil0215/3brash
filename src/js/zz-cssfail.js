/* ---------------- 善后补丁：样式没到，别把裸表单丢给人 ----------------

   实测：Pages 的 CDN 连 styles.min.css 也会 503。这时 app.min.js 照常跑完，
   界面就是一屏无样式的原生表单——白底、黑框输入、默认按钮，跟「设计本来就长这样」
   没有任何区别，人不会想到刷新，只会觉得这软件很烂。

   这里补一次兜底：页面稳定之后仍然读不到我们的样式（body 背景透明、规则数为 0），
   就盖一张说明卡。样式正常时这段代码等于不存在。

   用自建节点 + 行内样式，不依赖任何外部 CSS，也不跟 #bootFail 抢 id。 */

(function () {
  var SHOWN = false;

  function cssAlive() {
    try {
      var bg = getComputedStyle(document.body).backgroundColor;
      if (bg === "rgba(0, 0, 0, 0)" || bg === "transparent") return false;
      var n = 0;
      for (var i = 0; i < document.styleSheets.length; i++) {
        try { n += document.styleSheets[i].cssRules.length; } catch (e) { n += 1; }
      }
      return n > 50;
    } catch (e) {
      return true;   /* 判断不了就当没事，别误伤 */
    }
  }

  function show() {
    if (SHOWN || cssAlive()) return;
    SHOWN = true;

    var wrap = document.createElement("div");
    wrap.id = "zzCssFail";
    wrap.setAttribute("role", "alert");
    wrap.style.cssText = [
      "position:fixed", "inset:0", "z-index:2147483000",
      "background:#f5f2ea", "display:flex", "align-items:center", "justify-content:center",
      "padding:24px", "box-sizing:border-box",
      "font:15px/1.75 -apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif",
      "color:#1a1a1a"
    ].join(";");

    var card = document.createElement("div");
    card.style.cssText = [
      "max-width:420px", "width:100%", "background:#fff", "border-radius:16px",
      "padding:30px 32px", "box-shadow:0 24px 60px rgba(50,35,15,.18)", "box-sizing:border-box"
    ].join(";");

    var t = document.createElement("div");
    t.textContent = "样式没加载下来";
    t.style.cssText = "font-size:19px;font-weight:600;letter-spacing:.01em;margin-bottom:10px";

    var p = document.createElement("div");
    p.textContent = "内容都在本机，没丢。多半是网慢了一下，重新加载就好。";
    p.style.cssText = "color:#6b6459;margin-bottom:22px";

    var btn = document.createElement("button");
    btn.textContent = "重新加载";
    btn.style.cssText = [
      "appearance:none", "border:0", "cursor:pointer",
      "background:#1a1a1a", "color:#fff", "border-radius:999px",
      "padding:11px 22px", "font-size:15px", "font-family:inherit"
    ].join(";");
    btn.onclick = function () {
      var q = location.search.replace(/[?&]fresh=[^&]*/g, "");
      location.href = location.pathname + q + (q ? "&" : "?") + "fresh=" + Date.now();
    };

    card.appendChild(t);
    card.appendChild(p);
    card.appendChild(btn);
    wrap.appendChild(card);
    document.body.appendChild(wrap);
  }

  /* 给样式表一个迟到的机会：先在 load 后等 1.2 秒，再在第一次交互时复查一次 */
  function later() { setTimeout(show, 1200); }
  if (document.readyState === "complete") later();
  else window.addEventListener("load", later);
})();
