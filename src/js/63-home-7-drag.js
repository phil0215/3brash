/* ===================================================================
   列表行拖到左边文件夹里 —— 比点「⋯ → 移到」快一步。
   自己写 pointer 拖，不用 HTML5 drag：手机上 dragstart 根本不来。
   =================================================================== */
(function () {
  var HOLD = 300;          /* 触屏要按住这么久才算拖，免得上下一滑就搬家 */
  var SLOP = 7;            /* 鼠标移出 7px 才开始，手抖不算 */
  var st = null;           /* 当前这次按下的状态 */
  var ghost = null, target = null, mutedUntil = 0;

  function api() { return window.HOME2_API; }

  function okTarget(el) {
    var a = api();
    if (!el || !a || !st) return null;
    var f = el.closest && el.closest(".fitem");
    if (!f) return null;
    var id = f.getAttribute("data-folder");
    var all = a.folders();
    var fo = all.filter(function (x) { return x.id === id; })[0];
    if (!fo) return null;
    if (a.folderOf(st.it) === id) return null;              /* 已经在这儿 */
    if (fo.builtin && fo.builtin !== st.it.mode) return null; /* 数学题不进阅读本 */
    return f;
  }

  function setTarget(f) {
    if (target === f) return;
    if (target) target.classList.remove("drop-on");
    target = f;
    if (f) f.classList.add("drop-on");
  }

  function makeGhost() {
    ghost = document.createElement("div");
    ghost.className = "drag-ghost";
    ghost.textContent = st.it.title || "未命名";
    document.body.appendChild(ghost);
  }

  function moveGhost(x, y) {
    if (!ghost) return;
    ghost.style.transform = "translate(" + (x + 12) + "px," + (y - 16) + "px)";
  }

  function start(x, y) {
    /* 拖的时候别顺手把整行文字刷成蓝色选中 */
    try { var sel = window.getSelection(); if (sel) sel.removeAllRanges(); } catch (er) {}
    st.on = true;
    st.row.classList.add("drag-src");
    document.body.classList.add("is-dragging");
    makeGhost(); moveGhost(x, y);
  }

  function end(commit) {
    var a = api();
    if (st && st.on) {
      mutedUntil = Date.now() + 350;          /* 松手那一下别顺手把题打开 */
      if (commit && target && a) a.move(st.id, target.getAttribute("data-folder"));
    }
    setTarget(null);
    if (ghost) { ghost.remove(); ghost = null; }
    document.body.classList.remove("is-dragging");
    if (st && st.row) st.row.classList.remove("drag-src");
    if (st && st.hold) { clearTimeout(st.hold); st.hold = 0; }
    try { var s2 = window.getSelection(); if (s2 && !s2.isCollapsed) s2.removeAllRanges(); } catch (er) {}
    st = null;
  }

  document.addEventListener("pointerdown", function (e) {
    if (e.button && e.button !== 0) return;
    var row = e.target.closest && e.target.closest(".mitem");
    if (!row) return;
    if (e.target.closest("button, .mmore, .mopen")) return;
    var id = row.getAttribute("data-open");
    var a = api();
    if (!id || !a) return;
    var it = a.items().filter(function (x) { return x.id === id; })[0];
    if (!it) return;
    st = { id: id, it: it, row: row, x0: e.clientX, y0: e.clientY, on: false, hold: 0 };
    if (e.pointerType === "touch") {
      st.hold = setTimeout(function () {
        if (!st || st.on) return;
        start(st.x0, st.y0);
        if (navigator.vibrate) { try { navigator.vibrate(12); } catch (er) {} }
      }, HOLD);
    }
  }, { passive: true });

  document.addEventListener("pointermove", function (e) {
    if (!st) return;
    var dx = e.clientX - st.x0, dy = e.clientY - st.y0;
    if (!st.on) {
      if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return;
      if (e.pointerType === "touch") { if (st.hold) { clearTimeout(st.hold); st.hold = 0; } return; }
      start(e.clientX, e.clientY);
    }
    if (e.cancelable) e.preventDefault();
    moveGhost(e.clientX, e.clientY);
    setTarget(okTarget(document.elementFromPoint(e.clientX, e.clientY)));
  }, { passive: false });

  function up(e) {
    if (!st) return;
    var dragged = st.on;
    end(dragged && !!target && e.type === "pointerup");
  }
  document.addEventListener("pointerup", up, true);
  document.addEventListener("pointercancel", function (e) { if (st) end(false); }, true);
  window.addEventListener("blur", function () { if (st) end(false); });
  window.addEventListener("scroll", function () { if (st && st.on && target) setTarget(null); }, true);

  /* 拖完的 click 会落在行上，把题打开——拦掉 */
  document.addEventListener("click", function (e) {
    if (Date.now() < mutedUntil && e.target.closest && e.target.closest(".mitem")) {
      e.stopPropagation(); e.preventDefault();
    }
  }, true);
})();
