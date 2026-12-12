  /* ---------------- Desmos（左右分栏） ---------------- */

  var DESMOS_URL = "https://www.desmos.com/testing/collegeboard/graphing?lang=en";
  var SPLIT_STORE = "cuoti:split:v1";
  var SPLIT_OPEN = "cuoti:splitopen:v1";   /* 分屏是不是开着，刷新后照旧 */

  var desmosPane = document.getElementById("desmosPane");
  var desmosFrame = document.getElementById("desmosFrame");
  var splitBar = document.getElementById("splitBar");

  var splitOpen = false;
  var split = { w: 0.56, h: 0.52 };   /* 左右分栏记宽度比例，上下分栏记高度比例 */

  function loadSplit() {
    try {
      var o = JSON.parse(localStorage.getItem(SPLIT_STORE) || "{}");
      if (o && o.w > 0.2 && o.w < 0.9) split.w = o.w;
      if (o && o.h > 0.2 && o.h < 0.9) split.h = o.h;
    } catch (e) {}
  }

  function saveSplit() {
    try { localStorage.setItem(SPLIT_STORE, JSON.stringify(split)); } catch (e) {}
  }

  function splitVertical() {
    return window.innerWidth < 760;
  }

  function applySplit() {
    var body = document.body;
    body.classList.toggle("split", splitOpen && !splitVertical());
    body.classList.toggle("splitv", splitOpen && splitVertical());
    if (!splitOpen) {
      document.documentElement.style.removeProperty("--split-w");
      document.documentElement.style.removeProperty("--split-h");
      body.classList.remove("split-narrow");
      return;
    }
    if (splitVertical()) {
      var h = Math.round(window.innerHeight * split.h);
      document.documentElement.style.setProperty("--split-h", h + "px");
      body.classList.remove("split-narrow");
    } else {
      var w = Math.round(window.innerWidth * split.w);
      document.documentElement.style.setProperty("--split-w", w + "px");
      body.classList.toggle("split-narrow", w < 700);
    }
  }

  function openDesmos() {
    if (!desmosFrame.getAttribute("src") || desmosFrame.getAttribute("src") === "about:blank") {
      desmosFrame.src = DESMOS_URL;
    }
    var saved = null;
    try { saved = localStorage.getItem(SPLIT_STORE); } catch (e) {}
    if (!saved) {
      /* 第一次打开：让 Desmos 至少留出 520px，别把它挤坏 */
      if (splitVertical()) {
        split.h = 0.55;
      } else {
        var f = (window.innerWidth - 520) / window.innerWidth;
        split.w = Math.min(0.66, Math.max(0.34, f));
      }
    }
    splitOpen = true;
    try { localStorage.setItem(SPLIT_OPEN, "1"); } catch (e) {}
    openPanel(false);
    hideMbar();
    applySplit();
  }

  function closeDesmos() {
    splitOpen = false;
    try { localStorage.setItem(SPLIT_OPEN, "0"); } catch (e) {}
    applySplit();
  }

  /* 上次开着分屏，进到数学/阅读界面就自动开回来（首页不开，省得白加载） */
  function autoDesmos() {
    if (splitOpen) return;
    if (!homeEl || !homeEl.hidden) return;
    var on = false;
    try { on = localStorage.getItem(SPLIT_OPEN) === "1"; } catch (e) {}
    if (on) openDesmos();
  }

  var desmosBtn = document.getElementById("desmosBtn");
  if (desmosBtn) desmosBtn.addEventListener("click", openDesmos);
  var barDesmos = document.getElementById("barDesmos");
  if (barDesmos) {
    barDesmos.addEventListener("click", function () {
      hideMbar();
      var menu = document.getElementById("exportMenu");
      if (menu) menu.hidden = true;
      openDesmos();
    });
  }
  document.getElementById("desmosClose").addEventListener("click", closeDesmos);

  /* 拖动中间那条线调比例 */

  var dragging = false;

  function onDrag(e) {
    if (!dragging || !splitOpen) return;
    if (splitVertical()) {
      var h = e.clientY / window.innerHeight;
      split.h = Math.min(0.82, Math.max(0.22, h));
    } else {
      var w = e.clientX / window.innerWidth;
      split.w = Math.min(0.82, Math.max(0.22, w));
    }
    applySplit();
  }

  var dragShield = document.getElementById("dragShield");

  function endDrag() {
    if (!dragging) return;
    dragging = false;
    if (splitBar) splitBar.classList.remove("on");
    if (dragShield) dragShield.classList.remove("on");
    document.body.style.userSelect = "";
    saveSplit();
  }

  if (splitBar) {
    splitBar.addEventListener("pointerdown", function (e) {
      if (!splitOpen) return;
      dragging = true;
      splitBar.classList.add("on");
      if (dragShield) dragShield.classList.add("on");
      document.body.style.userSelect = "none";
      e.preventDefault();
    });
  }

  if (dragShield) {
    dragShield.addEventListener("pointermove", onDrag);
    dragShield.addEventListener("pointerup", endDrag);
    dragShield.addEventListener("pointercancel", endDrag);
    dragShield.addEventListener("mousemove", function (e) { if (dragging) onDrag(e); });
    dragShield.addEventListener("mouseup", endDrag);
    dragShield.addEventListener("touchmove", function (e) {
      if (!dragging) return;
      if (e.touches && e.touches[0]) onDrag({ clientX: e.touches[0].clientX, clientY: e.touches[0].clientY });
      e.preventDefault();
    }, { passive: false });
    dragShield.addEventListener("touchend", endDrag);
  }

  window.addEventListener("resize", function () { if (splitOpen) applySplit(); });

