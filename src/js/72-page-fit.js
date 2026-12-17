  /* ---------------- 固定纸张：整页自动缩放适配（纸内不滚动） ---------------- */
  (function () {
    "use strict";
    var PRINT_W = 794;
    var PAD_PX = (10 / 25.4) * 96;

    function isFixed() {
      return document.documentElement.getAttribute("data-page-box") === "fixed";
    }
    function narrow() {
      return (window.innerWidth || document.documentElement.clientWidth || 0) <= 820;
    }
    function canFitScreen() {
      return isFixed() && !narrow();
    }
    function dims() {
      var cs = getComputedStyle(document.documentElement);
      var w = parseFloat(cs.getPropertyValue("--page-w"));
      var h = parseFloat(cs.getPropertyValue("--page-h"));
      if (!(w > 0) || !(h > 0)) return { w: 1120, h: 1000 };
      return { w: w, h: h };
    }
    function headH(sheet) {
      var dh = sheet.querySelector(".doc-head");
      if (!dh || !dh.getClientRects().length) return 0;
      var cs = getComputedStyle(dh);
      return dh.getBoundingClientRect().height + (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0);
    }
    function fitOne(sheet, targetH, printMode) {
      var cols = sheet.querySelector(".cols");
      if (!cols) return;
      sheet.style.setProperty("--zzfit-s", "1");
      if (printMode) {
        sheet.classList.add("zzfit");
        sheet.style.setProperty("--zzfit-h", targetH.toFixed(2) + "px");
      }
      var natural = cols.scrollHeight || cols.getBoundingClientRect().height || 0;
      var avail = targetH - headH(sheet);
      var scale = 1;
      if (natural > 0 && avail > 0) scale = Math.min(1, Math.max(0.25, (avail - 1) / natural));
      if (scale > 0.999) scale = 1;
      sheet.style.setProperty("--zzfit-s", String(Math.round(scale * 10000) / 10000));
    }
    function fitScreenOne(sh, avail) {
      var cols = sh.querySelector(".cols");
      if (!cols) return;
      var s = parseFloat(sh.style.getPropertyValue("--zzfit-s"));
      if (!(s > 0.25 && s <= 1)) s = 1;
      if (!sh.style.getPropertyValue("--zzfit-s")) sh.style.setProperty("--zzfit-s", String(s));
      /* 列宽跟 --zzfit-s 成反比补偿：缩放后排版宽度会变，图片/文字折行高度也跟着变，
         一次测量算出的比例可能仍然溢出纸张。这里从当前比例出发迭代收敛到刚好收进纸里。 */
      for (var it = 0; it < 10; it++) {
        var h = cols.scrollHeight || 0;
        if (!(h > 0)) return;
        var vis = h * s;
        if (vis <= avail + 0.5 && vis >= avail * 0.985) return;
        var target = avail / h;
        if (target > s) target = Math.min(1, s + (target - s) * 0.65);
        target = Math.max(0.25, Math.min(1, target));
        target = Math.round(target * 10000) / 10000;
        if (Math.abs(target - s) < 0.0004) {
          if (vis > avail + 0.5) {
            s = Math.max(0.25, Math.round(s * (avail / vis) * 0.998 * 10000) / 10000);
            sh.style.setProperty("--zzfit-s", String(s));
          }
          return;
        }
        s = target;
        sh.style.setProperty("--zzfit-s", String(s));
      }
    }
    function fitScreen() {
      /* 手机/窄屏 CSS 已经取消固定纸缩放，这里直接不跑，避免长页反复强制回流 */
      if (!canFitScreen()) return;
      var sheets = document.querySelectorAll("#stage .sheet");
      Array.prototype.forEach.call(sheets, function (sh) {
        if (sh.closest && sh.closest("#print-root")) return;
        if (!sh.getClientRects().length) return;
        var cs = getComputedStyle(sh);
        var innerH = sh.clientHeight - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0);
        if (innerH <= 0) return;
        var avail = innerH - headH(sh);
        if (avail <= 0) return;
        fitScreenOne(sh, avail);
      });
    }
    function fitPrint(root) {
      if (!isFixed() || !root) return 0;
      var d = dims();
      var totalH = PRINT_W * d.h / d.w;
      var contentH = Math.max(200, totalH - PAD_PX * 2);
      try { root.getBoundingClientRect(); } catch (e) {}
      var sheets = root.querySelectorAll(".sheet");
      if (!sheets.length) return 0;
      Array.prototype.forEach.call(sheets, function (sh) {
        var cs = getComputedStyle(sh);
        fitOne(sh, contentH - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0), true);
      });
      return contentH;
    }
    window.__CUOTI_FIT_PRINT = fitPrint;
    window.__CUOTI_FIT_ALL = fitScreen;

    var timer = 0, pending = false, scrolling = false, scrollTimer = 0;
    function run() {
      timer = 0;
      if (!canFitScreen()) return;
      if (scrolling) { pending = true; return; }
      fitScreen();
    }
    function schedule() {
      if (!canFitScreen()) return;
      clearTimeout(timer);
      timer = setTimeout(run, 140);
    }
    function onScroll() {
      if (!canFitScreen()) return;
      scrolling = true;
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(function () {
        scrolling = false;
        if (pending) { pending = false; schedule(); }
      }, 160);
    }
    function boot() {
      if (canFitScreen()) schedule();
      window.addEventListener("scroll", onScroll, { passive: true });
      try {
        var host = document.getElementById("pages") || document.body;
        new MutationObserver(function (records) {
          if (!canFitScreen()) return;
          for (var i = 0; i < records.length; i++) {
            var t = records[i].target;
            if (t && t.closest && t.closest("#pgBar,.pgbar,#toast,.toast,.zz-toast")) continue;
            schedule();
            break;
          }
        }).observe(host, { childList: true, subtree: true, characterData: true });
      } catch (e) {}
      document.addEventListener("input", schedule, true);
      document.addEventListener("change", schedule, true);
      document.addEventListener("load", function (e) {
        if (!canFitScreen()) return;
        if (e.target && e.target.tagName === "IMG") schedule();
      }, true);
      window.addEventListener("resize", schedule);
      window.addEventListener("cuoti:pagesize", schedule);
      setTimeout(function () { if (canFitScreen()) schedule(); }, 450);
      setTimeout(function () { if (canFitScreen()) schedule(); }, 1200);
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  })();

