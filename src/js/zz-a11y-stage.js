/* ---------------- 善后补丁：首页那层看不见的编辑区，不该接管焦点 ----------------

   首页并没有真的「切走」编辑页：body 加 .at-home，`#stage` 靠 overflow:hidden
   裁掉，节点还完整躺在 DOM 里。实测首页 35 个可聚焦元素中有 23 个在 #stage 内，
   按 13 下 Tab 之后焦点环就消失了——人还在首页，光标却钻进了一个看不见的编辑区，
   读屏会念出「文档选择器 / 同步」这种首页上根本不存在的东西。

   这里用 inert 把它从焦点顺序和无障碍树里摘掉：inert 不改变布局，
   MathLive 量尺寸照旧，所以不必像 display:none 那样担心数学输入框初始化失败。

   用 MutationObserver 盯 body 的 class，是因为 .at-home 在四个地方被加/减
   （19-history 两处、37-router 一处、38-mode 一处），逐个改调用点容易漏。 */

(function () {
  var stage = document.getElementById("stage");
  if (!stage) return;
  var last = null;

  function sync() {
    var home = document.body.classList.contains("at-home");
    if (home === last) return;
    last = home;
    if (home) {
      /* 先把焦点挪出来：容器带着焦点被 aria-hidden，Chrome 会拦下并警告 */
      var a = document.activeElement;
      if (a && stage.contains(a) && a.blur) a.blur();
      try { stage.inert = true; } catch (e) {}
      stage.setAttribute("aria-hidden", "true");
    } else {
      try { stage.inert = false; } catch (e) {}
      stage.removeAttribute("aria-hidden");
    }
  }

  if (window.MutationObserver) {
    new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  }
  sync();
})();
