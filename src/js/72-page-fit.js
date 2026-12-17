  /* ---------------- 固定纸张：整页等比缩放适配（纸内不滚动） ---------------- */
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
    function zoomOf(sh) {
      var z = parseFloat(sh.style.getPropertyValue("zoom"));
      return z > 0 ? z : 1;
    }
    function headH(sheet) {
      var dh = sheet.querySelector(".doc-head");
      if (!dh || !dh.getClientRects().length) return 0;
      var cs = getComputedStyle(dh);
      return dh.offsetHeight + (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0);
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
      /* 每次都从 1 开始解同一个不动点：同一份内容在任何窗口/分屏宽度下结果完全一致，
         不会因为上一次停在哪而漂移。 */
      var s = 1;
      sh.style.setProperty("--zzfit-s", "1");
      /* 纸张内部排版宽度始终是固定的 A4/B5/A5 画布宽；--zzfit-s 只负责把内容放进纸内，
         外面再由 zoom 把整张纸等比缩小，所以列宽和模块形状不会随窗口/分屏宽度变。 */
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

    /* 固定纸画布之外，留给这张“图片”的可见空间（分屏时看 #stage 的实际内容区） */
    function availBox() {
      var body = document.body;
      var st = document.getElementById("stage");
      var split = !!(body && (body.classList.contains("split") || body.classList.contains("splitv")));
      var w = 0, h = 0;
      if (st) {
        var cs = getComputedStyle(st);
        var pl = parseFloat(cs.paddingLeft) || 0;
        var pr = parseFloat(cs.paddingRight) || 0;
        var pt = parseFloat(cs.paddingTop) || 0;
        var pb = parseFloat(cs.paddingBottom) || 0;
        w = st.clientWidth - pl - pr;
        if (split) {
          h = st.clientHeight - pt - pb;
          /* 纸上面还有题名栏和 #pages 的上下内边距，都要算进“可用高度”，
             否则整页缩完底边还会被推出可视区，分屏里冒出竖向滚动条。 */
          var twEl = document.getElementById("titleWrap");
          if (twEl && twEl.getClientRects().length) h -= twEl.offsetHeight || 0;
          var pg = document.getElementById("pages");
          if (pg) {
            var ps = getComputedStyle(pg);
            h -= (parseFloat(ps.paddingTop) || 0) + (parseFloat(ps.paddingBottom) || 0);
          }
        }
      } else {
        w = window.innerWidth || 1200;
      }
      if (!(w > 0)) w = window.innerWidth || 1200;
      return { w: w, h: h };
    }
    function applyOuterZoom(sh, box) {
      var k = Math.round(targetOuterK(sh, box) * 10000) / 10000;
      var old = parseFloat(sh.style.getPropertyValue("zoom")) || 1;
      if (k >= 0.9999) {
        if (sh.style.getPropertyValue("zoom")) sh.style.removeProperty("zoom");
      } else if (Math.abs(old - k) > 0.0004 || !sh.style.getPropertyValue("zoom")) {
        sh.style.setProperty("zoom", String(k));
      }
    }
    function resetScreen() {
      dragActive = false;
      clearTimeout(dragEndTimer);
      if (previewOn) endPreview();
      var sheets = document.querySelectorAll("#stage .sheet");
      Array.prototype.forEach.call(sheets, function (sh) {
        if (sh.style.getPropertyValue("zoom")) sh.style.removeProperty("zoom");
        if (sh.style.getPropertyValue("--zzfit-s")) sh.style.removeProperty("--zzfit-s");
      });
    }
    function visibleSheets() {
      var sheets = document.querySelectorAll("#stage .sheet");
      var out = [];
      Array.prototype.forEach.call(sheets, function (sh) {
        if (sh.closest && sh.closest("#print-root")) return;
        if (!sh.getClientRects().length) return;
        out.push(sh);
      });
      return out;
    }
    function targetOuterK(sh, box) {
      var d = dims();
      var k = Math.min(1, box.w / d.w);
      if (box.h > 0) {
        var mb = 0;
        try { mb = parseFloat(getComputedStyle(sh).marginBottom) || 0; } catch (e) {}
        k = Math.min(k, Math.max(0.15, (box.h - mb) / d.h));
      }
      return Math.max(0.15, Math.min(1, k));
    }
    var previewOn = false, previewSheets = null, dragActive = false, dragEndTimer = 0, origRecalc = null, recalcBound = false;
    /* 分屏拖动中：只用 transform 预览整张纸缩小（合成层，不触发布局），松手后再落成 zoom。
       多页一起预览，整本笔记都按同一比例缩，不会只有第一页顺滑。 */
    function syncPreviewShell(sheets, k, box) {
      if (!sheets || !sheets.length) return false;
      var pg = document.getElementById("pages");
      if (!pg) return false;
      var tr = pg.style.transform || "";
      var mm = /^\s*scale\(\s*([0-9.]+)\s*\)\s*$/.exec(tr);
      if (tr && (!mm || Math.abs((parseFloat(mm[1]) || 1) - 1) > 0.001)) return false;
      var d = dims();
      var wNew = Math.round(d.w * k * 100) / 100;
      if (!(wNew > 0)) return false;
      /* 和 ZOOMTOOL.measure/writeState 保持同一套几何：它按 C-108 的基准栏居中纸面，
         预览时也照这个算，松手落成 zoom 时才不会左右或标题栏宽度跳一下。 */
      var stEl = document.getElementById("stage");
      var isSp = document.body && document.body.classList.contains("split");
      var C = isSp && stEl ? stEl.clientWidth : (window.innerWidth || 1200);
      var targetW = Math.min(Math.max(isSp ? 200 : 320, C - 108), 1520);
      var left = Math.max(0, (targetW - wNew) / 2);
      pg.style.width = wNew + "px";
      pg.style.marginLeft = left.toFixed(2) + "px";
      var tw = document.getElementById("titleWrap");
      if (tw) {
        if (wNew + 0.5 >= targetW) { tw.style.width = wNew + "px"; tw.style.marginLeft = "0px"; }
        else { tw.style.width = targetW + "px"; tw.style.marginLeft = (-left).toFixed(2) + "px"; }
      }
      for (var i = 0; i < sheets.length; i++) {
        var sh = sheets[i];
        var kOld = zoomOf(sh);
        sh.style.setProperty("margin-left", "0px", "important");
        sh.style.setProperty("margin-right", "0px", "important");
        var r = k / kOld;
        if (Math.abs(r - 1) > 0.0002) {
          sh.style.transformOrigin = "top left";
          sh.style.transform = "scale(" + (Math.round(r * 10000) / 10000) + ")";
          sh.style.willChange = "transform";
        } else if (sh.style.transform) {
          sh.style.transform = "";
          sh.style.willChange = "";
        }
      }
      previewOn = true; previewSheets = sheets;
      return true;
    }
    function clearPreviewSheet(sh) {
      if (!sh) return;
      if (sh.style.transform) sh.style.removeProperty("transform");
      sh.style.removeProperty("transform-origin");
      sh.style.removeProperty("will-change");
      sh.style.removeProperty("margin-left");
      sh.style.removeProperty("margin-right");
    }
    function endPreview() {
      if (!previewOn) return;
      previewOn = false;
      var arr = previewSheets || []; previewSheets = null;
      for (var i = 0; i < arr.length; i++) clearPreviewSheet(arr[i]);
    }
    function easeOuter() {
      if (!canFitScreen()) return;
      var box = availBox();
      var sheets = visibleSheets();
      var split = !!(document.body && (document.body.classList.contains("split") || document.body.classList.contains("splitv")));
      if (dragActive && split && sheets.length) {
        var k = targetOuterK(sheets[0], box);
        /* 页面自身的底部缩放不是 100% 时，走原来的 zoom 路径，避免和 ZOOMTOOL 的 transform 打架 */
        if (syncPreviewShell(sheets, k, box)) return;
      }
      if (previewOn) endPreview();
      for (var i = 0; i < sheets.length; i++) applyOuterZoom(sheets[i], box);
    }
    function wrapZoomTool() {
      var zt = window.ZOOMTOOL;
      if (recalcBound || !zt || typeof zt.recalc !== "function") return;
      origRecalc = zt.recalc.bind(zt);
      var wrapped = function () {
        if (dragActive && canFitScreen() && document.body && document.body.classList.contains("split")) return;
        return origRecalc.apply(null, arguments);
      };
      wrapped.__cuotiWrapped = true;
      zt.recalc = wrapped;
      recalcBound = true;
    }
    function beginDrag() {
      dragActive = true;
      window.__CUOTI_FIT_DRAG_LOCK = function () { return dragActive && previewOn; };
      clearTimeout(dragEndTimer);
      dragEndTimer = setTimeout(function () {
        dragActive = false;
        if (previewOn) { endPreview(); if (canFitScreen()) { fitScreen(); if (origRecalc) { try { origRecalc(); } catch (e) {} } } }
      }, 150);
    }
    function fitScreen() {
      /* 手机/窄屏 CSS 已经取消固定纸缩放，这里直接不跑，避免长页反复强制回流 */
      if (!canFitScreen()) { resetScreen(); return; }
      if (previewOn) endPreview();
      var box = availBox();
      var sheets = visibleSheets();
      /* 先在无外层 zoom 的原始画布尺寸下算纸内排版比例：这样同一份内容在任何窗口/
         分屏宽度下解出的比例完全一致，不会因为 zoom 的小数像素取整而慢慢走样。 */
      Array.prototype.forEach.call(sheets, function (sh) {
        if (sh.style.getPropertyValue("zoom")) sh.style.removeProperty("zoom");
      });
      try {
        var d = dims();
        Array.prototype.forEach.call(sheets, function (sh) {
          var cs = getComputedStyle(sh);
          var innerH = d.h - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0);
          if (innerH <= 0) return;
          var avail = innerH - headH(sh);
          if (avail <= 0) return;
          fitScreenOne(sh, avail);
        });
      } finally {
        Array.prototype.forEach.call(sheets, function (sh) {
          applyOuterZoom(sh, box);
        });
      }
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
    window.__CUOTI_FIT_EASE = easeOuter;

    var timer = 0, pending = false, scrolling = false, scrollTimer = 0;
    function run() {
      timer = 0;
      if (!canFitScreen()) return;
      if (scrolling) { pending = true; return; }
      if (previewOn) {
        endPreview();
        fitScreen();
        if (origRecalc) { try { origRecalc(); } catch (e) {} }
        return;
      }
      fitScreen();
    }
    function schedule() {
      if (!canFitScreen()) { clearTimeout(timer); timer = 0; return; }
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
      if (canFitScreen()) {
        try { fitScreen(); } catch (e) {}
        schedule();
      }
      wrapZoomTool();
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
        /* 分屏宽度写在 <html style="--split-w"> 上；拖分隔线时即时更新整页 zoom */
        new MutationObserver(function () {
          if (!canFitScreen()) return;
          beginDrag();
          easeOuter();
          schedule();
        }).observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
        new MutationObserver(function () {
          if (!canFitScreen()) { resetScreen(); return; }
          if (document.body.classList.contains("split") || document.body.classList.contains("splitv")) beginDrag();
          easeOuter();
          schedule();
        }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
      } catch (e) {}
      document.addEventListener("input", schedule, true);
      document.addEventListener("change", schedule, true);
      document.addEventListener("load", function (e) {
        if (!canFitScreen()) return;
        if (e.target && e.target.tagName === "IMG") schedule();
      }, true);
      window.addEventListener("resize", function () {
        if (!canFitScreen()) { resetScreen(); return; }
        easeOuter();
        schedule();
      });
      window.addEventListener("cuoti:pagesize", function () {
        if (!canFitScreen()) { resetScreen(); return; }
        easeOuter();
        schedule();
      });
      setTimeout(function () { if (canFitScreen()) schedule(); }, 450);
      setTimeout(function () { if (canFitScreen()) schedule(); }, 1200);
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  })();
