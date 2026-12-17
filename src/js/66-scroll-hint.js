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

    /* 一整页 DOM 的变化都盯着的话，打字时每敲一个字都会重新量一遍布局（读 scrollWidth 要强制回流），
       打一百来个字就卡成幻灯片。改成：变化只记一个「脏」标记，一帧最多量一次。 */
    var dirty = false, rafId = 0;
    function later() {
      if (dirty) return;
      dirty = true;
      rafId = requestAnimationFrame(function () {
        dirty = false;
        if (document.visibilityState === "hidden") return;
        scan();
      });
    }

    window.CUOTI_SCROLLHINT = later;
    scan();
    window.addEventListener("resize", later, { passive: true });
    if (window.MutationObserver) {
      var mo = new MutationObserver(function (records) {
        for (var i = 0; i < records.length; i++) {
          var t = records[i].target;
          if (t && t.closest && t.closest("#pgBar,.pgbar,#toast,.toast,.zz-toast")) continue;
          later();
          break;
        }
      });
      mo.observe(document.body, { childList: true, subtree: true });
      document.addEventListener("visibilitychange", function () {
        if (document.visibilityState === "visible") later();
      });
    }
    setTimeout(scan, 400);
    setTimeout(scan, 1200);
  })();
