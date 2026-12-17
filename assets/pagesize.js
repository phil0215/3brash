/* 1689: 页面大小 —— 固定纸张尺寸 / 自定义页面大小
   固定大小时，每一页都用同一张纸的宽高（A4 / B5 / A5），图片和文字只在页内排版，不能把纸撑大；
   关掉固定大小后，纸张按钮变灰，自定义宽高和「高度随内容」启用，回到以前随内容长高的手感。 */
(function () {
  "use strict";

  var KEY = "cuoti:page:v1";
  var LOOK_KEY = "cuoti:look:v1";
  /* 纸张毫米尺寸（和 39-look.js 的 PAPER_SIZES 对齐），屏幕按 96dpi 换算成像素，版面比例跟真实纸张一致 */
  var PAPERS = {
    A4: { w: 280, h: 250, pxw: 1120, pxh: 1000 },
    B5: { w: 245, h: 219, pxw: 980, pxh: 875 },
    A5: { w: 210, h: 188, pxw: 840, pxh: 750 }
  };
  var state = { fixed: true, w: 1140, h: 1123, autoH: true };

  function clamp(n, lo, hi, d) {
    n = parseInt(n, 10);
    if (!isFinite(n)) return d;
    return Math.max(lo, Math.min(hi, n));
  }

  function load() {
    try {
      var o = JSON.parse(localStorage.getItem(KEY) || "{}") || {};
      state.fixed = o.fixed !== false;
      state.w = clamp(o.w, 480, 1600, 1140);
      state.h = clamp(o.h, 360, 2400, 1123);
      state.autoH = o.autoH !== false;
    } catch (e) { /* 默认固定 A4 */ }
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
  }

  function currentPaper() {
    var on = document.querySelector("#paperRow .opt.on[data-paper]");
    if (on && PAPERS[on.getAttribute("data-paper")]) return on.getAttribute("data-paper");
    try {
      var o = JSON.parse(localStorage.getItem(LOOK_KEY) || "{}") || {};
      if (o && PAPERS[o.paper]) return o.paper;
    } catch (e) {}
    return "A4";
  }

  function isEn() {
    try {
      if (window.CUOTI_LANG) return window.CUOTI_LANG() === "en";
      return localStorage.getItem("cuoti:lang") === "en";
    } catch (e) { return false; }
  }

  function applyGeometry() {
    var root = document.documentElement;
    if (state.fixed) {
      var id = currentPaper();
      var p = PAPERS[id] || PAPERS.A4;
      root.setAttribute("data-page-mode", "fixed");
      root.setAttribute("data-page-box", "fixed");
      root.setAttribute("data-page-height", "fixed");
      root.style.setProperty("--page-w", p.pxw + "px");
      root.style.setProperty("--page-h", p.pxh + "px");
      root.style.setProperty("--page-ar", p.pxw + " / " + p.pxh);
    } else {
      root.setAttribute("data-page-mode", "custom");
      root.setAttribute("data-page-height", state.autoH ? "auto" : "fixed");
      root.setAttribute("data-page-box", state.autoH ? "auto" : "fixed");
      root.style.setProperty("--page-w", state.w + "px");
      root.style.setProperty("--page-h", state.h + "px");
      root.style.setProperty("--page-ar", state.w + " / " + state.h);
    }
  }

  var rzT = null;
  function pingResize() {
    clearTimeout(rzT);
    rzT = setTimeout(function () {
      try { window.dispatchEvent(new Event("resize")); } catch (e) {}
    }, 90);
  }

  function byId(id) { return document.getElementById(id); }

  function syncUI() {
    var fixed = byId("pgFixed");
    if (!fixed) return;
    fixed.checked = state.fixed;

    var paperRow = byId("paperRow");
    if (paperRow) {
      var btns = paperRow.querySelectorAll("[data-paper]");
      for (var i = 0; i < btns.length; i++) {
        btns[i].disabled = !state.fixed;
        btns[i].setAttribute("aria-disabled", state.fixed ? "false" : "true");
      }
    }
    var paperVal = byId("paperVal");
    if (paperVal) paperVal.textContent = state.fixed ? currentPaper() : (isEn() ? "Off" : "停用");

    var wIn = byId("pgW"), hIn = byId("pgH"), autoH = byId("pgAutoH");
    var row = byId("pgCustomRow");
    if (row) row.classList.toggle("is-disabled", state.fixed);
    if (wIn) {
      wIn.disabled = state.fixed;
      if (document.activeElement !== wIn) wIn.value = state.w;
    }
    if (hIn) {
      hIn.disabled = state.fixed || state.autoH;
      if (document.activeElement !== hIn) hIn.value = state.h;
    }
    if (autoH) {
      autoH.checked = state.autoH;
      autoH.disabled = state.fixed;
    }
    var customVal = byId("pgCustomVal");
    if (customVal) customVal.textContent = state.fixed
      ? (isEn() ? "Off" : "已关闭")
      : (state.autoH ? (isEn() ? "Auto height" : "高度随内容") : (isEn() ? "Fixed" : "固定宽高"));

    var hint = byId("pgFixedHint");
    if (hint) hint.textContent = state.fixed
      ? (isEn() ? "Every page is the same paper size; images fit inside." : "所有页统一尺寸，图片不会把纸撑大")
      : (isEn() ? "Paper size is off; use custom page size below." : "已关闭固定大小，改由下面自定义页面宽高");
  }

  function syncLang() {
    var en = isEn();
    var map = {
      pgTitle: ["页面大小", "Page size"],
      pgFixedLabel: ["固定大小", "Fixed size"],
      pgPaperLabel: ["纸张尺寸", "Paper size"],
      pgCustomLabel: ["自定义页面大小", "Custom page size"],
      pgAutoLabel: ["高度随内容", "Auto height"],
      pgSizeTip: [
        "固定大小：选 A4 / B5 / A5 后，每一页都是同一张横向宽纸，内容会自动按比例缩放，整页放进纸里，不再在纸内滚动。关掉固定大小后，可以自己填页面宽高，或让高度随内容长。",
        "Fixed size: every page uses the chosen wide A4 / B5 / A5 sheet and auto-scales its content to fit the whole page — no inner scrolling. Turn it off to set a custom width/height."
      ],
      pgWLabel: ["宽", "W"],
      pgHLabel: ["高", "H"]
    };
    Object.keys(map).forEach(function (id) {
      var el = byId(id);
      if (el) el.textContent = en ? map[id][1] : map[id][0];
    });
    syncUI();
  }

  function initUI() {
    var fixed = byId("pgFixed");
    if (!fixed) return;

    fixed.addEventListener("change", function () {
      state.fixed = !!fixed.checked;
      save();
      applyGeometry();
      syncUI();
      pingResize();
    });

    var paperRow = byId("paperRow");
    if (paperRow) {
      paperRow.addEventListener("click", function (e) {
        var b = e.target.closest && e.target.closest("[data-paper]");
        if (!b || state.fixed === false) return;
        /* 现有外观脚本会在 document 点击里写 LOOK；等它写完再读 */
        setTimeout(function () {
          applyGeometry();
          syncUI();
          pingResize();
        }, 0);
      });
    }

    var wIn = byId("pgW");
    if (wIn) {
      wIn.addEventListener("input", function () {
        var v = parseInt(wIn.value, 10);
        if (!isFinite(v)) return;
        state.w = clamp(v, 480, 1600, state.w);
        save(); applyGeometry(); syncUI(); pingResize();
      });
      wIn.addEventListener("change", function () {
        state.w = clamp(wIn.value, 480, 1600, 1140);
        wIn.value = state.w;
        save(); applyGeometry(); syncUI(); pingResize();
      });
    }
    var hIn = byId("pgH");
    if (hIn) {
      hIn.addEventListener("input", function () {
        var v = parseInt(hIn.value, 10);
        if (!isFinite(v)) return;
        state.h = clamp(v, 360, 2400, state.h);
        save(); applyGeometry(); syncUI(); pingResize();
      });
      hIn.addEventListener("change", function () {
        state.h = clamp(hIn.value, 360, 2400, 1123);
        hIn.value = state.h;
        save(); applyGeometry(); syncUI(); pingResize();
      });
    }
    var autoH = byId("pgAutoH");
    if (autoH) {
      autoH.addEventListener("change", function () {
        state.autoH = !!autoH.checked;
        save(); applyGeometry(); syncUI(); pingResize();
      });
    }

    /* 语言切换后，新加的文案也跟着切 */
    document.addEventListener("click", function (e) {
      if (e.target && e.target.closest && e.target.closest("[data-lang-opt]")) {
        setTimeout(syncLang, 30);
      }
    });

    /* buildLookUI 可能在页面加载后异步重画 paperRow，按钮一插进来就同步禁用态；
       undo/redo 或其它脚本切换纸张时只改 .on 不改按钮，也要跟着把纸面尺寸换过去 */
    var lastPaper = currentPaper();
    if (paperRow && window.MutationObserver) {
      var mo = new MutationObserver(function () {
        var np = currentPaper();
        if (np !== lastPaper || !paperRow.querySelector("[data-paper]")) {
          lastPaper = np;
          if (state.fixed) { applyGeometry(); syncUI(); pingResize(); }
        } else {
          syncUI();
        }
      });
      mo.observe(paperRow, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
    }
    window.addEventListener("storage", function (e) {
      if (!e || (e.key !== KEY && e.key !== LOOK_KEY)) return;
      load();
      applyGeometry();
      syncUI();
      pingResize();
    });

    syncLang();
    applyGeometry();
    syncUI();
    pingResize();
  }

  load();
  applyGeometry();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initUI);
  } else {
    initUI();
  }
  /* 应用脚本稍晚初始化时兜底再同步一次 */
  setTimeout(function () { if (byId("pgFixed")) { applyGeometry(); syncUI(); } }, 350);
})();
