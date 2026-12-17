/* ===================================================================
   右下角：跳页 + 缩放。
   缩放只用 transform（合成层缩放），不再每步重排整棵页面树。
   几何数据只在初次进入/尺寸变化时量一次；每一档缩放纯计算 + 一次
   样式写入 + 一次滚动定位，没有 layout thrash，也不会先 transform
   预览、过 190ms 再切 CSS zoom 重排。
   =================================================================== */
(function () {
  var ZKEY = "cuoti:zoom";
  var MIN = 0.4, MAX = 1.6, STEP = 0.05;
  var z = 1;
  try {
    var saved = parseFloat(localStorage.getItem(ZKEY) || "1");
    if (saved >= MIN && saved <= MAX) z = saved;
  } catch (e) {}

  var bar = null, pctEl = null, noEl = null, jumpEl = null;
  var lockUntil = 0;

  /* ---------- 滚动容器（普通模式滚窗口，分屏模式滚 #stage） ---------- */
  function bodySplit() {
    var b = document.body;
    return !!(b && (b.classList.contains("split") || b.classList.contains("splitv")));
  }
  function scEl() {
    return bodySplit() ? document.getElementById("stage") : null;
  }
  function vp() {
    var sc = scEl();
    if (sc) {
      var r = sc.getBoundingClientRect();
      var w = sc.clientWidth, h = sc.clientHeight;
      return { left: r.left + sc.clientLeft, top: r.top + sc.clientTop, width: w, height: h, cw: w, ch: h };
    }
    var de = document.documentElement;
    var cw = (document.body && document.body.clientWidth) || de.clientWidth || window.innerWidth || 1200;
    var ch = de.clientHeight || window.innerHeight || 800;
    return { left: 0, top: 0, width: cw, height: ch, cw: cw, ch: ch };
  }
  function getScroll() {
    var sc = scEl();
    if (sc) return { x: sc.scrollLeft || 0, y: sc.scrollTop || 0 };
    return { x: window.scrollX || window.pageXOffset || 0, y: window.scrollY || window.pageYOffset || 0 };
  }
  function setScroll(x, y) {
    var sc = scEl();
    if (sc) { sc.scrollLeft = x; sc.scrollTop = y; return; }
    try { window.scrollTo({ left: x, top: y, behavior: "auto" }); }
    catch (e) { window.scrollTo(x, y); }
  }
  function scrollSize() {
    var sc = scEl();
    if (sc) return { w: sc.scrollWidth, h: sc.scrollHeight };
    var de = document.documentElement;
    return {
      w: Math.max(de.scrollWidth, document.body ? document.body.scrollWidth : 0),
      h: Math.max(de.scrollHeight, document.body ? document.body.scrollHeight : 0)
    };
  }

  function pagesEl() { return document.getElementById("pages"); }

  function sheetList() {
    var p = pagesEl();
    if (!p) return [];
    var out = [];
    for (var i = 0; i < p.children.length; i++) {
      var el = p.children[i];
      if (el.tagName === "SECTION" && el.classList.contains("sheet")) out.push(el);
    }
    return out;
  }

  var sheetRelTops = [], sheetHeights = [];
  function curIndex() {
    var list = sheetList();
    var n = list.length;
    if (!n) return 0;
    if (sheetRelTops.length !== n) return 0;
    var s = getScroll();
    var g = calc(curZ);
    if (s.y >= g.maxY - 8) return n - 1;
    var lineY = s.y + vpC.height * 0.34;
    var idx = 0;
    for (var i = 0; i < n; i++) {
      var topContent = baseTop + sheetRelTops[i] * curZ;
      if (topContent <= lineY) idx = i;
    }
    return idx;
  }

  var lastNoTxt = "", lastPctTxt = "";
  function paintNo(i) {
    if (!noEl) return;
    var n = sheetList().length;
    var txt = n ? ((i + 1) + " / " + n) : "—";
    if (txt === lastNoTxt && noEl.textContent === txt) return;
    lastNoTxt = txt;
    noEl.textContent = txt;
  }

  function paintPct() {
    if (!pctEl) return;
    var txt = Math.round(z * 100) + "%";
    if (txt === lastPctTxt && pctEl.textContent === txt) return;
    lastPctTxt = txt;
    pctEl.textContent = txt;
  }

  function goTo(i) {
    var list = sheetList();
    var n = list.length;
    if (!n) return;
    i = Math.max(0, Math.min(n - 1, i));
    var s = getScroll();
    var top;
    if (sheetRelTops.length === n && geomReady) {
      top = baseTop + sheetRelTops[i] * curZ - 62;
    } else {
      var v = vp();
      var r = list[i].getBoundingClientRect();
      top = r.top - v.top + s.y - 62;
    }
    var g = calc(curZ);
    setScroll(s.x, Math.max(0, Math.min(g.maxY, top)));
    lockUntil = Date.now() + 700;
    viewAnchor = computeAnchor();
    paintNo(i);
  }

  /* ---------- 几何缓存 ---------- */
  var baseW = 0, pH = 0, baseLeft = 0, baseTop = 0, contLeft = 0, docW0 = 0, docH0 = 0, titleW0 = 0;
  var vpC = { left: 0, top: 0, width: 1200, height: 800, cw: 1200, ch: 800 };
  var curZ = 1, curML = 0, curMR = 0;
  var curPages = null;
  var geomReady = false;
  var recalcRaf = 0;
  var resizeTimer = 0;

  function splitWide() {
    return document.body && document.body.classList.contains("split");
  }
  function targetWidth() {
    var sc = document.getElementById("stage");
    var C = splitWide() && sc ? sc.clientWidth : (window.innerWidth || 1200);
    var floor = splitWide() ? 200 : 320;
    return Math.min(Math.max(floor, C - 108), 1520);
  }

  function titleAvail() {
    var sc = document.getElementById("stage");
    var C = splitWide() && sc ? sc.clientWidth : (window.innerWidth || 1200);
    return Math.min(Math.max(200, C - 108), 1520);
  }

  function calc(zv) {
    var pad = (zv - 1) * baseW / 2;
    var mL = 0, mR = 0;
    if (zv > 1.0001) {
      mL = Math.max(0, pad - baseLeft);
      mR = pad;
    }
    var visLeft = baseLeft + mL - pad;
    var visTop = baseTop;
    var visW = baseW * zv, visH = pH * zv;
    var sw = Math.max(docW0, baseLeft + mL + baseW + mR);
    var sh = Math.max(vpC.ch, docH0 + (zv - 1) * pH);
    return {
      pad: pad, mL: mL, mR: mR,
      visLeft: visLeft, visTop: visTop, visW: visW, visH: visH,
      maxX: Math.max(0, sw - vpC.cw),
      maxY: Math.max(0, sh - vpC.ch)
    };
  }

  function writeState(p, zv) {
    var g = calc(zv);
    p.style.width = baseW + "px";
    p.style.marginLeft = (baseLeft + g.mL - contLeft).toFixed(2) + "px";
    p.style.marginRight = g.mR.toFixed(2) + "px";
    p.style.marginBottom = ((zv - 1) * pH).toFixed(2) + "px";
    p.style.transformOrigin = "50% 0%";
    p.style.transform = "scale(" + zv + ")";
    p.style.willChange = "transform";
    /* 题名栏是塞在 #pages 里的宽栏：100% 时恢复它原来的容器宽度，不跟着纸面收窄；
       纸张比题名栏还宽（窄屏/放很大）时才让它跟着纸面一起缩放。 */
    var tw = document.getElementById("titleWrap");
    if (tw) {
      if (titleW0 <= baseW + 0.5 || baseW * zv > titleW0 + 0.5) {
        tw.style.width = baseW + "px";
        tw.style.marginLeft = "0px";
      } else {
        tw.style.width = (titleW0 / zv).toFixed(2) + "px";
        tw.style.marginLeft = ((contLeft - g.visLeft) / zv).toFixed(2) + "px";
      }
    }
    curZ = zv; curML = g.mL; curMR = g.mR;
    return g;
  }

  /* 只量一次：清掉缩放相关内联样式，拿 #pages 的原始布局坐标与文档尺寸。
     调用方负责在写回新状态之后恢复视觉锚点。 */
  function measure(p) {
    /* 先用原来的容器宽度量出真正纸面的左右边界；接下来把 #pages 收成纸面宽度，
       把空着的左右边距变成外边距 —— 这样缩放只围绕纸面，纸没超出屏幕就不会平白
       冒出横向滚动条。 */
    p.style.transform = "";
    p.style.transformOrigin = "";
    p.style.marginLeft = "0px";
    p.style.marginRight = "0px";
    p.style.marginBottom = "0px";
    var tw0 = document.getElementById("titleWrap");
    if (tw0) { tw0.style.width = ""; tw0.style.marginLeft = ""; }
    p.style.width = targetWidth() + "px";
    var v = vp();
    var s = getScroll();
    var pr = p.getBoundingClientRect();
    var slist = sheetList();
    var minL = 1e9, maxR = -1e9;
    for (var si = 0; si < slist.length; si++) {
      var sr = slist[si].getBoundingClientRect();
      if (sr.width < 1) continue;
      var l = sr.left - v.left + s.x;
      var rr = sr.right - v.left + s.x;
      if (l < minL) minL = l;
      if (rr > maxR) maxR = rr;
    }
    contLeft = pr.left - v.left + s.x;
    if (maxR > minL) {
      baseLeft = minL;
      baseW = maxR - minL;
    } else {
      baseLeft = contLeft;
      baseW = p.offsetWidth || targetWidth();
    }
    p.style.width = baseW + "px";
    p.style.marginLeft = (baseLeft - contLeft) + "px";
    var actualW = p.offsetWidth || baseW;
    if (Math.abs(actualW - baseW) > 1 && !(window.matchMedia && window.matchMedia("(max-width:520px)").matches)) {
      baseW = actualW;
      p.style.width = baseW + "px";
    }
    titleW0 = Math.max(baseW, titleAvail());
    pH = p.offsetHeight;
    baseTop = pr.top - v.top + s.y;
    sheetRelTops = [];
    sheetHeights = [];
    for (var sj = 0; sj < slist.length; sj++) {
      var sr2 = slist[sj].getBoundingClientRect();
      sheetRelTops.push(sr2.top - v.top + s.y - baseTop);
      sheetHeights.push(sr2.height);
    }
    vpC = v;
    var sz = scrollSize();
    docW0 = sz.w;
    docH0 = sz.h;
    curML = 0; curMR = 0; curZ = 1;
    geomReady = true;
  }

  var viewAnchor = null, geomDirty = false, lastSplitMode = bodySplit();

  /* 只用缓存几何算当前视线锚点，不在 DOM 变化后再去量（否则页面尺寸刚变就已经晚了） */
  function computeAnchor() {
    var n = sheetRelTops.length;
    if (!n || !geomReady) return null;
    var v = vp();
    var s = getScroll();
    var lineY = Math.min(v.height * 0.34, 240);
    var fx = 0.5;
    var contentLine = s.y + lineY;
    var best = 0, bestTop = -1e18;
    for (var i = 0; i < n; i++) {
      var top = baseTop + sheetRelTops[i] * curZ;
      if (top <= contentLine && top > bestTop) { bestTop = top; best = i; }
    }
    var h = (sheetHeights[best] || 0) * curZ;
    var relY = h > 0 ? (contentLine - (baseTop + sheetRelTops[best] * curZ)) / h : 0;
    var W = baseW * curZ;
    var g = calc(curZ);
    var relX = W > 0 ? (s.x + fx * v.width - g.visLeft) / W : 0;
    return { idx: best, relY: relY, relX: relX, lineY: lineY, fx: fx };
  }

  function restoreAnchor(a) {
    if (!a) return;
    var n = sheetRelTops.length;
    if (!n) return;
    var idx = Math.max(0, Math.min(n - 1, a.idx));
    var g = calc(curZ);
    var v = vpC;
    var h = (sheetHeights[idx] || 0) * curZ;
    var w = baseW * curZ;
    var sheetTop = baseTop + sheetRelTops[idx] * curZ;
    var sheetLeft = g.visLeft;
    var refY = v.top + (a.lineY != null ? a.lineY : a.fy * v.height);
    var refX = v.left + a.fx * v.width;
    var ny = sheetTop - (refY - v.top) + a.relY * h;
    var nx = sheetLeft - (refX - v.left) + a.relX * w;
    nx = Math.max(0, Math.min(g.maxX, nx));
    ny = Math.max(0, Math.min(g.maxY, ny));
    setScroll(nx, ny);
  }

  function recalc(preserveView) {
    var p = pagesEl();
    if (!p) return;
    if (window.__CUOTI_FIT_DRAG_LOCK && window.__CUOTI_FIT_DRAG_LOCK()) { geomDirty = true; return; }
    /* 进出分屏时滚动容器会在 window 和 #stage 之间切换：拿分屏里的相对锚点硬套回整页，
       会把纸张顶边滚出屏幕（实测 1440×900 关掉 Desmos 后 scrollY 被锚到 216，纸顶剩 -204）。
       刚切换的这一次不做锚点还原，只保留新容器当前的滚动位置并夹在范围内。 */
    var spNow = bodySplit(), spChanged = spNow !== lastSplitMode;
    lastSplitMode = spNow;
    var a = (preserveView === false || spChanged) ? null : viewAnchor;
    measure(p);
    var g = writeState(p, z);
    if (a) restoreAnchor(a);
    else {
      var s = getScroll();
      var ny = Math.max(0, Math.min(g.maxY, s.y));
      var nx = Math.max(0, Math.min(g.maxX, s.x));
      if (Math.abs(nx - s.x) > .5 || Math.abs(ny - s.y) > .5) setScroll(nx, ny);
    }
    viewAnchor = computeAnchor();
    geomDirty = false;
    paintPct();
    paintNo(curIndex());
    curPages = p;
  }

  function scheduleRecalc(preserve) {
    geomDirty = true;
    if (recalcRaf) return;
    recalcRaf = requestAnimationFrame(function () {
      recalcRaf = 0;
      if (preserve === "anchor") {
        resizeTimer = 0;
        recalc(true);
      } else if (preserve !== false) recalc(true);
      else recalc(false);
    });
  }

  /* ---------- 应用缩放：纯计算，不做任何布局读取 ---------- */
  function applyZoom(pt) {
    var p = pagesEl();
    if (!p || !geomReady || !baseW) return;
    var z0 = curZ;
    var g0 = calc(z0);
    var s0 = getScroll();
    var v = vpC;
    var probeX, probeY;
    if (pt) {
      probeX = Math.max(v.left, Math.min(v.left + v.width, pt.x));
      probeY = Math.max(v.top, Math.min(v.top + v.height, pt.y));
    } else {
      probeX = v.left + v.width * 0.5;
      probeY = v.top + v.height * 0.5;
    }
    var probeLX = probeX - v.left;
    var probeLY = probeY - v.top;
    var cx = s0.x + probeLX;
    var cy = s0.y + probeLY;
    var u = (cx - g0.visLeft) / z0;
    var w = (cy - g0.visTop) / z0;
    var wasTop = s0.y <= 2;
    var wasBottom = s0.y >= g0.maxY - 3;

    var g1 = writeState(p, z);

    var nx = g1.visLeft + u * z - probeLX;
    var ny = g1.visTop + w * z - probeLY;
    nx = Math.max(0, Math.min(g1.maxX, nx));
    ny = Math.max(0, Math.min(g1.maxY, ny));
    if (wasTop) ny = 0;
    else if (wasBottom) ny = g1.maxY;
    if (Math.abs(nx - s0.x) > 0.5 || Math.abs(ny - s0.y) > 0.5) setScroll(nx, ny);
    lockUntil = Date.now() + 180;
    viewAnchor = computeAnchor();
    paintPct();
  }

  var saveZTimer = 0;
  function saveZNow() {
    if (saveZTimer) { clearTimeout(saveZTimer); saveZTimer = 0; }
    try { localStorage.setItem(ZKEY, String(z)); } catch (e) {}
  }
  function queueSaveZ() {
    if (saveZTimer) clearTimeout(saveZTimer);
    saveZTimer = setTimeout(saveZNow, 180);
  }
  function setZ(v, pt) {
    v = Math.min(MAX, Math.max(MIN, v));
    v = Math.round(v * 1000) / 1000;
    if (Math.abs(v - z) < 0.0005) { paintPct(); return; }
    z = v;
    queueSaveZ();
    if (!geomReady) scheduleRecalc(true);
    else applyZoom(pt || null);
    paintIdle();
  }

  function paintIdle() {
    if (!bar) return;
    var p = pagesEl();
    var n = 0;
    if (p) for (var i = 0; i < p.children.length; i++) {
      var el = p.children[i];
      if (el.tagName === "SECTION" && el.classList.contains("sheet")) n++;
    }
    bar.classList.toggle("is-idle", n <= 1 && Math.abs(z - 1) < 0.001);
  }

  /* ---------- 建 UI ---------- */
  function build() {
    if (bar) return;
    bar = document.createElement("div");
    bar.className = "pgbar";
    bar.id = "pgBar";
    bar.innerHTML =
      '<button class="pg-b" id="pgFirst" type="button" aria-label="第一页" title="第一页">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5v14M18.5 6.5 11 12l7.5 5.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg></button>' +
      '<button class="pg-no" id="pgNo" type="button" aria-label="跳到第几页" title="点一下，输页码">1 / 1</button>' +
      '<input class="pg-jump" id="pgJump" type="text" inputmode="numeric" autocomplete="off" aria-label="页码" hidden>' +
      '<button class="pg-b" id="pgLast" type="button" aria-label="最后一页" title="最后一页">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 5v14M5.5 6.5 13 12l-7.5 5.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg></button>' +
      '<span class="pg-sep" aria-hidden="true"></span>' +
      '<button class="pg-b" id="zpOut" type="button" aria-label="缩小">−</button>' +
      '<button class="pg-pct" id="zpPct" type="button" aria-label="恢复 100%">100%</button>' +
      '<button class="pg-b" id="zpIn" type="button" aria-label="放大">＋</button>';
    document.body.appendChild(bar);

    pctEl = document.getElementById("zpPct");
    noEl = document.getElementById("pgNo");
    jumpEl = document.getElementById("pgJump");

    document.getElementById("pgFirst").addEventListener("click", function () { goTo(0); });
    document.getElementById("pgLast").addEventListener("click", function () { goTo(sheetList().length - 1); });
    document.getElementById("zpOut").addEventListener("click", function () { setZ(z - STEP, null); });
    document.getElementById("zpIn").addEventListener("click", function () { setZ(z + STEP, null); });
    pctEl.addEventListener("click", function () { setZ(1, null); });

    noEl.addEventListener("click", function () {
      var n = sheetList().length;
      if (!n) return;
      jumpEl.hidden = false;
      noEl.hidden = true;
      jumpEl.value = String(curIndex() + 1);
      jumpEl.select();
    });
    function closeJump() {
      jumpEl.hidden = true;
      noEl.hidden = false;
    }
    jumpEl.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        var vv = parseInt(jumpEl.value, 10);
        if (vv >= 1) goTo(vv - 1);
        closeJump();
      } else if (e.key === "Escape") {
        e.preventDefault();
        closeJump();
      }
    });
    jumpEl.addEventListener("blur", closeJump);
  }

  /* ---------- Ctrl / ⌘ + 滚轮 ---------- */
  var wheelPending = 0, wheelRaf = 0, wheelPt = null;
  function flushWheel() {
    wheelRaf = 0;
    if (!wheelPending) return;
    var d = wheelPending;
    wheelPending = 0;
    if (d > 480) d = 480;
    if (d < -480) d = -480;
    setZ(z - d * 0.00045, wheelPt);
  }
  window.addEventListener("wheel", function (e) {
    if (!(e.ctrlKey || e.metaKey)) return;
    if (document.body.classList.contains("at-home")) return;
    if (document.querySelector(".panel:not([hidden]), #cropWrap:not([hidden]), #inkWrap:not([hidden]), #exportMenu:not([hidden])")) return;
    var p = pagesEl();
    if (!p) return;
    e.preventDefault();
    var d = e.deltaY;
    if (e.deltaMode === 1) d *= 16;
    else if (e.deltaMode === 2) d *= 400;
    if (d > 160) d = 160;
    if (d < -160) d = -160;
    wheelPt = { x: e.clientX, y: e.clientY };
    wheelPending += d;
    if (!wheelRaf) wheelRaf = requestAnimationFrame(flushWheel);
  }, { passive: false });

  /* ---------- 放大后中键/空格拖动 ---------- */
  var panning = null, spaceDown = false;
  function isField(t) {
    if (!t || !t.tagName) return false;
    return /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable === true;
  }
  window.addEventListener("keydown", function (e) {
    if (e.code !== "Space" || isField(e.target)) return;
    if (z > 1.001) {
      e.preventDefault();
      spaceDown = true;
      document.body.classList.add("zp-pan");
    }
  });
  window.addEventListener("keyup", function (e) {
    if (e.code !== "Space") return;
    spaceDown = false;
    document.body.classList.remove("zp-pan");
  });
  window.addEventListener("blur", function () {
    spaceDown = false;
    document.body.classList.remove("zp-pan");
    document.body.classList.remove("zp-grabbing");
    panning = null;
  });
  window.addEventListener("pointerdown", function (e) {
    if (z <= 1.001 || document.body.classList.contains("at-home")) return;
    var mid = e.button === 1;
    var grab = spaceDown && e.button === 0;
    if (!mid && !grab) return;
    if (isField(e.target)) return;
    e.preventDefault();
    var s = getScroll();
    panning = { x: e.clientX, y: e.clientY, sx: s.x, sy: s.y };
    document.body.classList.add("zp-grabbing");
  }, { passive: false });
  window.addEventListener("pointermove", function (e) {
    if (!panning) return;
    setScroll(panning.sx - (e.clientX - panning.x), panning.sy - (e.clientY - panning.y));
  });
  function endPan() {
    if (!panning) return;
    panning = null;
    document.body.classList.remove("zp-grabbing");
  }
  window.addEventListener("pointerup", endPan);
  window.addEventListener("pointercancel", endPan);

  /* ---------- 窗口/分屏变化 ---------- */
  window.addEventListener("resize", function () {
    if (!pagesEl() || document.body.classList.contains("at-home")) return;
    geomDirty = true;
    /* 连续 resize 也保持跟手，但每帧最多重算一次 */
    scheduleRecalc(true);
  }, { passive: true });
  window.addEventListener("pagehide", saveZNow);
  window.addEventListener("beforeunload", saveZNow);
  var zStg = document.getElementById("stage");
  if (zStg && window.ResizeObserver) {
    try {
      var roStage = new ResizeObserver(function () {
        if (!pagesEl() || document.body.classList.contains("at-home")) return;
        if (bodySplit()) scheduleRecalc(true);
      });
      roStage.observe(zStg);
    } catch (e) {}
  }
  var roPages = null, roObserved = null, moPages = null;
  function ensureRO(p) {
    if (!window.ResizeObserver || roObserved === p) return;
    if (roPages) { try { roPages.disconnect(); } catch (e) {} }
    if (moPages) { try { moPages.disconnect(); } catch (e) {} }
    roObserved = p;
    if (!p) return;
    try {
      roPages = new ResizeObserver(function () {
        var cur = pagesEl();
        if (!cur || cur !== roObserved || document.body.classList.contains("at-home")) return;
        scheduleRecalc(true);
      });
      roPages.observe(p);
      if (window.MutationObserver) {
        moPages = new MutationObserver(function () {
          if (!recalcRaf) scheduleRecalc(true);
        });
        moPages.observe(p, { childList: true });
      }
    } catch (e) {}
  }

  /* ---------- 视图刷新 ---------- */
  function sync() {
    var atHome = document.body.classList.contains("at-home");
    var p = pagesEl();
    build();
    if (!p) { if (bar) bar.hidden = true; return; }
    if (bar) bar.hidden = atHome;
    if (atHome) {
      if (p.style.willChange) p.style.willChange = "";
      return;
    }
    ensureRO(p);
    if (!geomReady || curPages !== p) {
      curPages = p;
      geomReady = false;
      viewAnchor = null;
      recalc(false);
    } else if (Math.abs(z - 1) < 0.0005) {
      var s = getScroll();
      var g = calc(1);
      var ny = Math.max(0, Math.min(g.maxY, s.y));
      if (Math.abs(ny - s.y) > .5) setScroll(s.x, ny);
    }
    paintPct();
    paintIdle();
  }

  var tick = 0;
  function onAnyScroll() {
    if (tick) return;
    tick = requestAnimationFrame(function () {
      tick = 0;
      if (geomReady && !geomDirty) viewAnchor = computeAnchor();
      if (bar && !bar.hidden && Date.now() > lockUntil) paintNo(curIndex());
    });
  }
  window.addEventListener("scroll", onAnyScroll, { passive: true });
  var stgScroll = document.getElementById("stage");
  if (stgScroll) stgScroll.addEventListener("scroll", onAnyScroll, { passive: true });

  var lastHomeState = false, lastSplitState = false;
  if (window.MutationObserver && document.body) {
    try {
      lastHomeState = document.body.classList.contains("at-home");
      lastSplitState = bodySplit();
      var moBody = new MutationObserver(function () {
        var h = document.body.classList.contains("at-home");
        var sp = bodySplit();
        if (h === lastHomeState && sp === lastSplitState) return;
        lastHomeState = h;
        lastSplitState = sp;
        sync();
        var cur = pagesEl();
        if (cur && !h) { geomDirty = true; scheduleRecalc(true); }
      });
      moBody.observe(document.body, { attributes: true, attributeFilter: ["class"] });
    } catch (e) {}
  }

  var lastPageSig = "";
  try {
    lastPageSig = pageSignature();
  } catch (e) {}
  function pageSignature() {
    var root = document.documentElement;
    return [root.getAttribute("data-page-mode"), root.getAttribute("data-page-box"), root.getAttribute("data-page-height"),
      root.style.getPropertyValue("--page-w"), root.style.getPropertyValue("--page-h"), root.style.getPropertyValue("--page-ar")].join("|");
  }
  if (window.MutationObserver) {
    try {
      var moRoot = new MutationObserver(function () {
        var curSig = pageSignature();
        if (curSig === lastPageSig) return;
        lastPageSig = curSig;
        var cur = pagesEl();
        if (cur && !document.body.classList.contains("at-home")) {
          geomDirty = true;
          scheduleRecalc(true);
        }
      });
      moRoot.observe(document.documentElement, { attributes: true, attributeFilter: ["data-page-mode", "data-page-box", "data-page-height", "style"] });
    } catch (e) {}
  }

  window.ZOOMTOOL = {
    apply: sync,
    set: setZ,
    recalc: function () {
      var p = pagesEl();
      if (!p) return;
      geomReady = false;
      recalc(true);
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", sync);
  } else {
    sync();
  }
  var tries = 0;
  var timer = setInterval(function () {
    tries++;
    sync();
    if (tries > 20) clearInterval(timer);
  }, 400);
})();
