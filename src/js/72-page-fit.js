  /* ---------------- 固定纸张：整页自动缩放适配（纸内不滚动） ---------------- */
  (function () {
    "use strict";
    var PRINT_W = 794;
    var PAD_PX = (10 / 25.4) * 96;

    function isFixed() {
      return document.documentElement.getAttribute("data-page-box") === "fixed";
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
    function fitScreen() {
      if (!isFixed()) return;
      var sheets = document.querySelectorAll(".sheet");
      Array.prototype.forEach.call(sheets, function (sh) {
        if (sh.closest && sh.closest("#print-root")) return;
        if (!sh.getClientRects().length) return;
        var cs = getComputedStyle(sh);
        var innerH = sh.clientHeight - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0);
        if (innerH <= 0) return;
        fitOne(sh, innerH, false);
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

    var timer = null;
    function schedule() {
      if (timer) return;
      timer = setTimeout(function () { timer = null; fitScreen(); }, 80);
    }
    function boot() {
      schedule();
      try {
        new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true, characterData: true });
      } catch (e) {}
      document.addEventListener("input", schedule, true);
      document.addEventListener("change", schedule, true);
      document.addEventListener("click", schedule, true);
      document.addEventListener("load", function (e) {
        if (e.target && e.target.tagName === "IMG") schedule();
      }, true);
      window.addEventListener("resize", schedule);
      window.addEventListener("cuoti:pagesize", schedule);
      setTimeout(schedule, 450);
      setTimeout(schedule, 1200);
      setInterval(schedule, 4000);
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  })();
