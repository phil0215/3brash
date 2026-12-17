/* ===================================================================
   编辑页左侧一条竖栏：首页在最上，中间隔开是功能，下半部分是操作
   —— 功能不再是「一个按钮 + 一个挡屏的面板」，三项直接摊在竖栏里，
      点哪个就在它旁边长出一小块，纸不会被盖住
   =================================================================== */
(function () {
  var rail = document.getElementById("rail");
  if (!rail) return;
  var top = document.getElementById("railTop");
  var mid = document.getElementById("railMid");
  var ops = document.getElementById("railOps");

  var back = document.getElementById("backBtn");
  if (back && top) top.appendChild(back);

  var fn = document.getElementById("setBtn");
  if (fn) fn.hidden = true;            /* 老的单入口不要了，三项直接摊开 */



  var PANEL = document.getElementById("lookPanel");

  function syncOn(which) {
    if (!mid) return;
    Array.prototype.forEach.call(mid.querySelectorAll(".rail-fn"), function (b) {
      b.classList.toggle("on", !!which && b.getAttribute("data-railfn") === which);
    });
  }

  if (mid) {
    mid.innerHTML = "";
    [["look", "外观"], ["layout", "排版"], ["ops", "操作"]].forEach(function (p) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "rail-fn";
      b.setAttribute("data-railfn", p[0]);
      b.innerHTML = '<span class="rf-t">' + p[1] + "</span>" +
        '<svg class="rf-a" viewBox="0 0 24 24" aria-hidden="true">' +
        '<path d="M9.5 6.5 15 12l-5.5 5.5" fill="none" stroke="currentColor" ' +
        'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      b.addEventListener("click", function (e) {
        e.stopPropagation();
        var open = PANEL && !PANEL.hidden;
        var same = open && PANEL.getAttribute("data-lktab") === p[0];
        if (same) {
          if (window.CUOTI_LOOK_CLOSE) window.CUOTI_LOOK_CLOSE();
          syncOn(null);
          return;
        }
        if (window.CUOTI_LOOK) window.CUOTI_LOOK(p[0], b);
        syncOn(p[0]);
      });
      mid.appendChild(b);
    });
  }

  /* 阅读模式的「标准」原来横在顶栏，和竖栏三项不是一个层级；
     挪进来之后按 rail-fn 的样子走，像一项真功能 */
  var std = document.getElementById("stdBtn");
  if (std && mid) {
    std.className = "rail-fn rail-fn-std";
    std.setAttribute("data-railfn", "std");
    mid.appendChild(std);
  }

  /* 回收站和设置以前是直接 hidden 掉的：编辑页里想清个回收站，
     得先退回首页。现在挂到竖栏底下（工具条上面），手机上也一样够得着。 */
  /* 手机只露第一颗，它代表的是整个「功能」面板，不能还叫「外观」 */
  (function funcLabel() {
    var mq = window.matchMedia ? window.matchMedia("(max-width:620px)") : null;
    function tune() {
      var b = mid && mid.querySelector(".rail-fn");
      if (!b) return;
      var t = b.querySelector(".rf-t");
      if (!t) return;
      var phone = mq ? mq.matches : false;
      t.textContent = phone ? "功能" : "外观";
      b.removeAttribute("aria-label"); /* 可见文字即无障碍名称，窄屏「功能」/桌面「外观」永远一致 */
    }
    tune();
    if (mq) {
      if (mq.addEventListener) mq.addEventListener("change", tune);
      else if (mq.addListener) mq.addListener(tune);
    }
  })();

  var acts = document.getElementById("topActs");
  if (acts && ops) {
    acts.hidden = false;
    acts.classList.add("rail-acts");
    ops.insertBefore(acts, ops.firstChild);
  }

  var bar = document.querySelector(".bar");
  if (bar && ops) ops.appendChild(bar);

  /* 面板从别处关掉（Esc、点外面、跳转）时，竖栏的高亮也得跟着落下来 */
  document.addEventListener("click", function (e) {
    if (!PANEL) return;
    if (PANEL.hidden) { syncOn(null); return; }
    if (!e.target.closest || !e.target.closest("#lookPanel")) syncOn(null);
  });
})();
