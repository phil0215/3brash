  /* ---------------- 模式：数学 / 阅读 ---------------- */

  var homeEl = document.getElementById("home");

  function applyModeChrome() {
    document.body.classList.toggle("mode-read", MODE === "read");
    var dl = document.getElementById("pointList");
    if (dl) dl.style.display = MODE === "read" ? "none" : "";
    var sb = document.getElementById("stdBtn");
    if (sb) sb.hidden = MODE !== "read";
  }

  var memStates = { math: null, read: null };

  function switchMode(m) {
    if (m !== "read") m = "math";
    if (m === MODE) return;
    hideMbar();
    memStates[MODE] = state;
    MODE = m;
    try { localStorage.setItem(MODE_STORE, m); } catch (e) {}
    pendingSaved = null;
    if (resumeBar) resumeBar.hidden = true;
    applyModeChrome();
    if (memStates[MODE]) {
      state = memStates[MODE];
    } else {
      load(true);
    }
    renderAll();
    showResume();
    window.scrollTo(0, 0);
  }


  /* 一次性把所有浮层收干净：面板、遮罩、导出菜单。
     以前只关了一部分，从面板里直接点「返回首页」会留下遮罩盖住首页，看着像卡死 */
  function closeAllOverlays() {
    try { openPanel(false); } catch (e1) {}
    try { closeLib(); } catch (e2) {}
    try { openCz(false); } catch (e3) {}
    try { openStd(false); } catch (e4) {}
    Array.prototype.forEach.call(document.querySelectorAll(".panel"), function (p) {
      p.hidden = true;
    });
    Array.prototype.forEach.call(document.querySelectorAll(".lib-mask,.cz-mask"), function (m) {
      m.hidden = true;
    });
    var setb = document.getElementById("setBtn");
    if (setb) setb.setAttribute("aria-expanded", "false");
    var em = document.getElementById("exportMenu");
    if (em) em.hidden = true;
    document.body.classList.remove("dragging-blk");
  }

  function goHome(silent) {
    /* 先把没落盘的改动写完再走：不写的话它会在 400ms 后自己蹦出来
       把地址栏改成 /math，人就卡在「地址 math、画面首页」那个状态里 */
    try { clearTimeout(saveTimer); persist(); } catch (eH) {}
    hideMbar();
    closeAllOverlays();
    /* 首页不画图，分屏也一起收掉，不然 body 还锁着滚动 */
    try { closeDesmos(); } catch (e) {}
    document.body.classList.add("at-home");
    if (titleWrap) titleWrap.hidden = true;
    if (exportMenu) exportMenu.hidden = true;
    if (homeEl) homeEl.hidden = false;
    updateCzCount();
    if (!silent) go("home");
    window.scrollTo(0, 0);
  }

  if (homeEl) {
    homeEl.addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("[data-enter]") : null;
      if (!b) return;
      newEntry(b.getAttribute("data-enter"));
    });
  }

  var backBtn = document.getElementById("backBtn");
  if (backBtn) backBtn.addEventListener("click", function () { goHome(); });

  var saveBtn = document.getElementById("saveBtn");
  if (saveBtn) {
    saveBtn.addEventListener("click", function () {
      hideMbar();
      if (exportMenu) exportMenu.hidden = true;
      persist();
      if (CURID) snapNow(CURID, "手动保存", true);
      var old = saveBtn.textContent;
      saveBtn.textContent = "已保存";
      saveBtn.classList.add("done");
      clearTimeout(saveBtn._t);
      /* 1.4 秒太短：手点完去看内容，回头看按钮已经变回「保存」，
         会以为没存上又点一次（每点一次还会多一个快照）。给到 2.4 秒。 */
      saveBtn._t = setTimeout(function () {
        saveBtn.textContent = old;
        saveBtn.classList.remove("done");
      }, 2400);
    });
  }

  var exportBtn = document.getElementById("exportBtn");
  var exportMenu = document.getElementById("exportMenu");

  exportBtn.addEventListener("click", function (e) {
    e.stopPropagation();
    hideMbar();
    if (exporting) { toast("正在导出，等一下"); return; }
    exportMenu.hidden = !exportMenu.hidden;
  });

  exportMenu.addEventListener("click", function (e) {
    var b = e.target.closest("[data-mode]");
    if (!b) return;
    e.stopPropagation();
    exportMenu.hidden = true;
    var mode = b.getAttribute("data-mode");
    if (exporting) { toast("正在导出，等一下"); return; }
    if (mode === "pdf") exportPDF();
    else if (mode === "png") exportImages();
    else if (mode === "long") exportLong();
    else if (mode === "blank") exportPDF(buildBlank);
  });

  document.addEventListener("click", function () {
    if (exportMenu) exportMenu.hidden = true;
    if (lookPanel && !lookPanel.hidden) openPanel(false);
  });

  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    if (exportMenu && !exportMenu.hidden) { exportMenu.hidden = true; return; }
    if (typeof setPanel !== "undefined" && setPanel && !setPanel.hidden) { openSet(false); return; }
    if (lookPanel && !lookPanel.hidden) { openPanel(false); return; }
    if (typeof stdPanel !== "undefined" && stdPanel && !stdPanel.hidden) { openStd(false); return; }
    if (czPanel && !czPanel.hidden) { openCz(false); return; }
    if (libPanel && !libPanel.hidden) { closeLib(); return; }
    if (fbPanel && !fbPanel.hidden) { fbClose(); return; }
    if (typeof importPanel !== "undefined" && importPanel && !importPanel.hidden) { closeImport(); return; }
    if (splitOpen) closeDesmos();
  });

