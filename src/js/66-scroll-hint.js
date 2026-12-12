  /* 滚动提示：内容被切在边缘时，边上给一点点渐隐，
     让人一眼看出「右边还有」「下面还有」。纯装饰，不影响点击。 */
  (function () {
    var TARGETS = [
      /* [选择器, 方向] */
      [".doc-head", "x"],
      [".side-scroll", "y"],
      [".p-tabs", "x"]
    ];

    function tune(el, axis) {
      if (!el) return;
      if (axis === "x") {
        var canL = el.scrollLeft > 2;
        var canR = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
        el.classList.toggle("sh-l", canL);
        el.classList.toggle("sh-r", canR);
      } else {
        var canT = el.scrollTop > 2;
        var canB = el.scrollTop + el.clientHeight < el.scrollHeight - 2;
        el.classList.toggle("sh-t", canT);
        el.classList.toggle("sh-b", canB);
      }
    }

    function bind(el, axis) {
      if (el.__shBound) { tune(el, axis); return; }
      el.__shBound = true;
      el.addEventListener("scroll", function () { tune(el, axis); }, { passive: true });
      if (window.ResizeObserver) {
        new ResizeObserver(function () { tune(el, axis); }).observe(el);
      }
      tune(el, axis);
    }

    function scan() {
      TARGETS.forEach(function (t) {
        var list = document.querySelectorAll(t[0]);
        for (var i = 0; i < list.length; i++) bind(list[i], t[1]);
      });
    }

    window.CUOTI_SCROLLHINT = scan;
    scan();
    window.addEventListener("resize", scan, { passive: true });
    /* 列表是异步画的，内容变了要重新量一次 */
    if (window.MutationObserver) {
      var mo = new MutationObserver(function () {
        scan();
      });
      mo.observe(document.body, { childList: true, subtree: true });
    }
    setTimeout(scan, 400);
    setTimeout(scan, 1200);
  })();
