/* ===== zzz: 2026121700 运行时善后（功能面板切页 / 文件夹菜单 / 搜索复位 / 导航高亮 / 返回刷新） ===== */
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }
  function onReady(fn) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fn);
    else fn();
  }

  /* ---------- 1. 功能面板三页 tab：兜底补 DOM + 自己会切 ---------- */
  function setLookTab(panel, tabs, t) {
    if (t !== "look" && t !== "layout" && t !== "ops") t = "look";
    panel.setAttribute("data-lktab", t);
    var bs = tabs.querySelectorAll("button[data-lktab]"), i;
    for (i = 0; i < bs.length; i++) {
      var on = bs[i].getAttribute("data-lktab") === t;
      bs[i].classList.toggle("on", on);
      bs[i].setAttribute("aria-selected", on ? "true" : "false");
    }
    var h = panel.querySelector(".p-head > b");
    if (h) {
      var en = window.CUOTI_LANG && window.CUOTI_LANG() === "en";
      h.textContent = en
        ? (t === "layout" ? "Layout" : t === "ops" ? "Actions" : "Look")
        : (t === "layout" ? "排版" : t === "ops" ? "操作" : "外观");
    }
  }
  function ensureLookTabs() {
    var p = $("lookPanel");
    if (!p || $("lkTabs")) return;
    var head = p.querySelector(".p-head");
    if (!head) return;
    var tabs = document.createElement("div");
    tabs.className = "p-tabs";
    tabs.id = "lkTabs";
    tabs.setAttribute("role", "tablist");
    tabs.setAttribute("aria-label", "功能分区");
    tabs.innerHTML =
      '<button class="on" type="button" role="tab" data-lktab="look" aria-selected="true">外观</button>' +
      '<button type="button" role="tab" data-lktab="layout" aria-selected="false">排版</button>' +
      '<button type="button" role="tab" data-lktab="ops" aria-selected="false">操作</button>';
    head.insertAdjacentElement("afterend", tabs);
    tabs.addEventListener("click", function (e) {
      var b = e.target && e.target.closest ? e.target.closest("button[data-lktab]") : null;
      if (b) setLookTab(p, tabs, b.getAttribute("data-lktab"));
    });
    setLookTab(p, tabs, p.getAttribute("data-lktab") || "look");
  }

  /* ---------- 2. 文件夹「⋯」：鼠标/触屏/键盘都只开菜单，别顺手把文件夹选中、别把手机抽屉关掉 ---------- */
  window.addEventListener("click", function (e) {
    var m = e.target && e.target.closest ? e.target.closest("[data-more]") : null;
    if (!m) return;
    if (!e.detail) {
      /* 键盘 Enter / 空格走 fixFold 的 m.click()，没有 pointerdown，这里补一个把菜单打开 */
      try {
        m.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true, view: window }));
      } catch (err) {
        try { m.dispatchEvent(new Event("pointerdown", { bubbles: true, cancelable: true })); } catch (x) {}
      }
      setTimeout(function () {
        var menu = document.querySelector(".fold-menu:not([hidden])");
        if (!menu) return;
        var first = menu.querySelector('input:not([hidden]),button.fm-i,button:not([disabled])');
        if (first) { try { first.focus({ preventScroll: true }); } catch (e) {} }
      }, 0);
    }
    e.stopPropagation();
    if (e.cancelable) e.preventDefault();
  }, true);

  /* ---------- 3. 搜索中点侧栏文件夹：进文件夹前先把搜索状态清掉，别留在旧搜索结果页 ---------- */
  window.addEventListener("click", function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    if (t.closest("[data-more]")) return;
    if (!t.closest(".side [data-folder]")) return;
    var s = $("homeSearch");
    if (!s || !s.value) return;
    s.value = "";
    try { s.dispatchEvent(new Event("input", { bubbles: true })); } catch (err) {}
    queueSync();
  }, true);

  /* ---------- 4. 侧栏高亮：进了文件夹只亮文件夹，不同时亮「笔记」 ---------- */
  var navTimer = 0;
  function syncNav() {
    var side = document.querySelector(".side");
    if (!side) return;
    var f = side.querySelector(".fitem.on");
    var notes = side.querySelector('.snrow[data-nav="notes"]');
    if (f) {
      if (notes) {
        if (notes.classList.contains("on")) notes.classList.remove("on");
        if (notes.getAttribute("aria-current") === "page") notes.removeAttribute("aria-current");
      }
      if (f.getAttribute("aria-current") !== "page") f.setAttribute("aria-current", "page");
    } else if (notes) {
      var on = notes.classList.contains("on");
      if (on && notes.getAttribute("aria-current") !== "page") notes.setAttribute("aria-current", "page");
      if (!on && notes.hasAttribute("aria-current")) notes.removeAttribute("aria-current");
    }
    var cur = side.querySelectorAll('[aria-current="page"]'), i;
    for (i = 0; i < cur.length; i++) {
      var el = cur[i];
      if (!el.classList.contains("on")) el.removeAttribute("aria-current");
    }
  }
  function queueSync() {
    if (navTimer) return;
    navTimer = setTimeout(function () { navTimer = 0; syncNav(); }, 16);
  }

  /* ---------- 5. 从编辑器返回首页：把首页标题和数量重画一遍 ---------- */
  function refreshHome() {
    if (!document.body.classList.contains("at-home")) return;
    try {
      if (window.HOME2_API && typeof window.HOME2_API.render === "function") window.HOME2_API.render();
      else if (typeof window.CUOTI_RENDER === "function") window.CUOTI_RENDER();
    } catch (err) {}
    queueSync();
  }
  function scheduleHomeRefresh() {
    [0, 80, 240, 520].forEach(function (ms) { setTimeout(refreshHome, ms); });
  }

  onReady(function () {
    ensureLookTabs();
    syncNav();
    var side = document.querySelector(".side");
    if (side && window.MutationObserver) {
      try { new MutationObserver(queueSync).observe(side, { childList: true, subtree: true }); } catch (err) {}
    }
  });
  setTimeout(ensureLookTabs, 400);
  setTimeout(syncNav, 300);

  document.addEventListener("click", function () {
    setTimeout(queueSync, 0);
    setTimeout(queueSync, 90);
  }, false);
  window.addEventListener("click", function (e) {
    var t = e.target;
    if (t && t.closest && t.closest("#backBtn")) scheduleHomeRefresh();
  }, true);
  window.addEventListener("popstate", scheduleHomeRefresh);
  window.addEventListener("pageshow", function (e) { if (e.persisted) scheduleHomeRefresh(); });
})();

/* 1700/1703: 编辑页双指捏合缩放（不再让系统把整页放大成奇怪的视觉视口平移）
   - 触屏 / 鸿蒙浏览器走 touch 两指；
   - iPadOS / macOS Safari 走 gesturestart/change/end（Safari 的捏合不一定给两指 touchmove）；
   - 所有移动合并到一帧一次，避免一帧多次写布局/存 localStorage。 */
(function () {
  function curZoom() {
    var el = document.getElementById("zpPct");
    var v = el ? parseInt(el.textContent, 10) : 100;
    return isFinite(v) && v > 0 ? v / 100 : 1;
  }
  function isBlocked(e) {
    if (!window.ZOOMTOOL || !window.ZOOMTOOL.set) return true;
    var b = document.body;
    if (!b || b.classList.contains("at-home")) return true;
    var t = e && e.target;
    if (t && t.closest) {
      if (t.closest(".side, #rail, #topbar, #pgBar, #exportMenu, .panel, #cropWrap, #inkWrap, #viewer, #printerRoot")) return true;
    }
    return false;
  }
  function tdist(ts) {
    var a = ts[0], b = ts[1];
    return Math.hypot((a.clientX || 0) - (b.clientX || 0), (a.clientY || 0) - (b.clientY || 0)) || 1;
  }
  function tmid(ts) {
    return { x: ((ts[0].clientX || 0) + (ts[1].clientX || 0)) / 2, y: ((ts[0].clientY || 0) + (ts[1].clientY || 0)) / 2 };
  }
  function viewerOn() {
    var v = document.getElementById("viewer");
    return !!(v && v.classList.contains("on"));
  }
  var pz = null, gestureOn = false, raf = 0, pending = null;
  function flush() {
    raf = 0;
    if (!pending) return;
    var p = pending; pending = null;
    window.ZOOMTOOL.set(p.z, { x: p.x, y: p.y });
  }
  function queueZoom(nz, x, y) {
    pending = { z: nz, x: x, y: y };
    if (!raf) raf = requestAnimationFrame(flush);
  }
  window.addEventListener("touchstart", function (e) {
    if (gestureOn) return;
    if (!e.touches || e.touches.length !== 2 || isBlocked(e)) { pz = null; return; }
    pz = { d0: tdist(e.touches), z0: curZoom() };
  }, { passive: true });
  window.addEventListener("touchmove", function (e) {
    if (!e.touches || e.touches.length !== 2) { pz = null; return; }
    if (viewerOn()) return;
    if (e.cancelable) e.preventDefault();
    if (gestureOn) return;
    if (!pz || isBlocked(e)) return;
    var d = tdist(e.touches);
    var m = tmid(e.touches);
    var nz = Math.max(0.4, Math.min(1.6, pz.z0 * d / pz.d0));
    queueZoom(nz, m.x, m.y);
  }, { passive: false });
  function end(e) { if (!e.touches || e.touches.length < 2) pz = null; }
  window.addEventListener("touchend", end, { passive: true });
  window.addEventListener("touchcancel", function () { pz = null; }, { passive: true });

  window.addEventListener("gesturestart", function (e) {
    if (viewerOn()) return;
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
    gestureOn = true;
    pz = isBlocked(e) ? null : { z0: curZoom(), x: e.clientX || innerWidth / 2, y: e.clientY || innerHeight / 2 };
  }, { capture: true, passive: false });
  window.addEventListener("gesturechange", function (e) {
    if (viewerOn()) return;
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
    if (!pz) return;
    var sc = typeof e.scale === "number" && isFinite(e.scale) && e.scale > 0 ? e.scale : 1;
    var nz = Math.max(0.4, Math.min(1.6, pz.z0 * sc));
    queueZoom(nz, e.clientX || pz.x, e.clientY || pz.y);
  }, { capture: true, passive: false });
  window.addEventListener("gestureend", function (e) {
    if (viewerOn()) return;
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
    gestureOn = false; pz = null;
  }, { capture: true, passive: false });
})();
