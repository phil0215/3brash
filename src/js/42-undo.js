  /* ---- 撤回 / 历史版本 ---- */

  var histPanel = document.getElementById("histPanel");
  var histListEl = document.getElementById("histList");

  function fmtWhen(t) {
    var d = Date.now() - t;
    if (d < 60e3) return "刚刚";
    if (d < 3600e3) return Math.floor(d / 60e3) + " 分钟前";
    if (d < 86400e3) return Math.floor(d / 3600e3) + " 小时前";
    var dt = new Date(t);
    return (dt.getMonth() + 1) + " 月 " + dt.getDate() + " 日 " +
      ("0" + dt.getHours()).slice(-2) + ":" + ("0" + dt.getMinutes()).slice(-2);
  }

  function renderHist() {
    if (!histListEl) return;
    var id = CURID;
    if (!id) {
      histListEl.innerHTML = '<div class="hist-empty">这道题还没保存过，先点「保存」，之后每改一次就会留一份记录。</div>';
      return;
    }
    snapList(id).then(function (arr) {
      if (!arr.length) {
        histListEl.innerHTML = '<div class="hist-empty">还没有历史记录。点「保存」几次之后这里就有了。</div>';
        return;
      }
      histListEl.innerHTML = arr.map(function (h, i) {
        var pc = h.pc || 0, brief = "";
        try {
          var d = JSON.parse(h.j);
          brief = briefOf(d);
        } catch (e) {}
        return '<div class="hist-item"><div class="hist-when">' + esc(fmtWhen(h.t)) +
          "<i>" + esc((h.label || "自动保存") + " · " + pc + " 张" + (brief ? " · " + brief : "")) + "</i></div>" +
          '<button class="hist-go" type="button" data-hist="' + i + '">恢复</button></div>';
      }).join("");
    });
  }

  /* 从快照里抓一段文字当摘要，让人知道点的是哪一版 */
  function briefOf(d) {
    if (!d || !d.cards || !d.cards.length) return "空白";
    for (var i = 0; i < d.cards.length; i++) {
      var c = d.cards[i] || {};
      var pools = [c.text, c.sol];
      for (var p = 0; p < pools.length; p++) {
        var o = pools[p];
        if (!o || typeof o !== "object") continue;
        for (var k in o) {
          if (typeof o[k] === "string" && o[k].trim()) {
            var s = o[k].trim().replace(/\s+/g, " ");
            return s.length > 14 ? s.slice(0, 14) + "…" : s;
          }
        }
      }
    }
    return (d.cards.length || 0) + " 张空白";
  }

  async function histRestore(i) {
    var id = CURID;
    if (!id) return;
    if (!(await ask("把这道题换回这个时间点的内容？\n换完还能再撤回。"))) return;
    snapList(id).then(function (arr) {
      var h = arr[i];
      if (!h) return;
      var cur = null;
      try { cur = JSON.parse(JSON.stringify(state)); } catch (e) {}
      histListEl.innerHTML = "";
      snapNow(id, "恢复前", true);
      var d = JSON.parse(h.j);
      var e = entryOf(id);
      if (e) {
        e.data = normalizeData(d, e.mode);
        e.updated = Date.now();
        queueItem(id);
        saveLib();
      }
      state = normalizeData(d, MODE);
      undoPush({ kind: "hist", id: id, data: cur, text: "恢复到 " + fmtWhen(h.t) });
      renderAll();
      renderHist();
      toast("已恢复到 " + fmtWhen(h.t));
    });
  }

  function openHist(on) {
    if (!histPanel) return;
    histPanel.hidden = !on;
    if (on) { renderHist(); openPanel(false); openSet(false); }
  }

  var undoBtn = document.getElementById("undoBtn");
  if (undoBtn) undoBtn.addEventListener("click", function () { undoLast(); });
  var redoBtn = document.getElementById("redoBtn");
  if (redoBtn) redoBtn.addEventListener("click", function () { redoLast(); });
  var histBtn = document.getElementById("histBtn");
  if (histBtn) histBtn.addEventListener("click", function () { openHist(true); });
  var histClose = document.getElementById("histClose");
  if (histClose) histClose.addEventListener("click", function () { openHist(false); });
  if (histListEl) {
    histListEl.addEventListener("click", function (e) {
      var b = e.target.closest("[data-hist]");
      if (b) histRestore(parseInt(b.getAttribute("data-hist"), 10) || 0);
    });
  }

  /* Ctrl+Z / ⌘Z：输入框里让浏览器自己撤销，别抢 */
  document.addEventListener("keydown", function (e) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    var k = String(e.key).toLowerCase();
    var redo = (k === "z" && e.shiftKey) || (k === "y" && !e.shiftKey);
    if (!redo && (k !== "z" || e.shiftKey)) return;
    var t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    e.preventDefault();
    if (redo) redoLast(); else undoLast();
  });

  var setBtn = document.getElementById("setBtn");
  var lookPanel = document.getElementById("lookPanel");

  /* 功能面板分三页：外观 / 排版 / 操作。原来八段一路排下来，得滚半屏才看得见字体 */
  function lookTab(v) {
    var tabs = document.getElementById("lkTabs");
    if (!tabs || !v) return;
    lookPanel.setAttribute("data-lktab", v);
    Array.prototype.forEach.call(tabs.querySelectorAll("button[data-lktab]"), function (b) {
      var on = b.getAttribute("data-lktab") === v;
      b.classList.toggle("on", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
  }
  (function () {
    var tabs = document.getElementById("lkTabs");
    if (!tabs) return;
    tabs.addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("button[data-lktab]") : null;
      if (b) lookTab(b.getAttribute("data-lktab"));
    });
    lookTab(lookPanel.getAttribute("data-lktab") || "look");
  })();

  /* 浮层贴着竖栏里那一项长出来：高度量完再收进视口，别半截跑屏幕外面 */
  function placeLook(anchor) {
    if (!anchor) return;
    var r = anchor.getBoundingClientRect();
    lookPanel.style.left = Math.max(184, Math.round(r.right + 10)) + "px";
    lookPanel.style.top = "0px";
    var h = lookPanel.offsetHeight || 420;
    var top = Math.round(r.top - 14);
    var maxTop = window.innerHeight - h - 14;
    if (top > maxTop) top = maxTop;
    if (top < 14) top = 14;
    lookPanel.style.top = top + "px";
  }

  function openPanel(on, tab, anchor) {
    if (on) hideOtherPanels(document.getElementById("lookPanel"));
    if (on && tab) lookTab(tab);
    lookPanel.hidden = !on;
    if (on && anchor) {
      lookPanel.classList.add("pop");
      placeLook(anchor);
    } else if (!on) {
      lookPanel.classList.remove("pop");
      lookPanel.style.left = lookPanel.style.top = "";
    }
    var lookMask = document.getElementById("lookMask");
    if (lookMask) lookMask.hidden = true;
    if (setBtn) setBtn.setAttribute("aria-expanded", on ? "true" : "false");
    if (on) {
      hideMbar();
      /* 面板不许叠：功能、设置、历史、回收站、错因库、标准、导入、反馈，一次只开一层 */
      if (typeof setPanel !== "undefined" && setPanel && !setPanel.hidden) setPanel.hidden = true;
      if (histPanel && !histPanel.hidden) histPanel.hidden = true;
      if (typeof closeLib === "function") closeLib();
      if (typeof openCz === "function") openCz(false);
      if (typeof openStd === "function") openStd(false);
      if (typeof importPanel !== "undefined" && importPanel && !importPanel.hidden) {
        if (typeof closeImport === "function") closeImport(); else importPanel.hidden = true;
      }
      if (typeof fbPanel !== "undefined" && fbPanel && !fbPanel.hidden && typeof fbClose === "function") fbClose();
      if (typeof refreshStore === "function") refreshStore();
    }
  }

  setBtn.addEventListener("click", function (e) {
    e.stopPropagation();
    openPanel(lookPanel.hidden);
  });

  (function () {
    var lm = document.getElementById("lookMask");
    if (lm) lm.addEventListener("click", function () { openPanel(false); });
  })();

  document.getElementById("panelClose").addEventListener("click", function () {
    openPanel(false);
  });

  /* 给竖栏用的入口：点哪一项，就在哪一项旁边开那一页 */
  window.CUOTI_LOOK = function (tab, anchor) { openPanel(true, tab, anchor); };
  window.CUOTI_LOOK_CLOSE = function () { openPanel(false); };
  window.CUOTI_LOOK_OPEN = function () { return !lookPanel.hidden; };

  lookPanel.addEventListener("click", function (e) {
    e.stopPropagation();
    var jp = e.target.closest("[data-jump]");
    if (jp) {
      var to = jp.getAttribute("data-jump");
      openPanel(false);
      if (to === "cz" && typeof openCz === "function") openCz(true);
      else if (to === "lib" && typeof openLib === "function") openLib();
      else if (to === "trash" && typeof openLibTab === "function") openLibTab("trash");
      else if (to === "set" && typeof openSet === "function") openSet(true);
      else if (to === "import" && typeof openImport === "function") openImport(); else if (to === "feed") {
        if (typeof fbOpen === "function") fbOpen();
        else {
          var fp = document.getElementById("fbPanel");
          if (fp) { fp.hidden = false; var fm = document.getElementById("fbMask"); if (fm) fm.hidden = false; }
        }
      }
      return;
    }
    var t = e.target.closest("[data-tpl]");
    var f = e.target.closest("[data-font]");
    var k = e.target.closest("[data-ink]");
    var pp = e.target.closest("[data-paper]");
    if (t) {
      var tid = t.getAttribute("data-tpl");
      if (tid === "custom") {
        var cc = document.getElementById("customColor");
        if (cc) {
          cc.value = LOOK.custom || (tplOf().card || "#fdf6e7");
          cc.click();
          return;
        }
      }
      LOOK.tpl = tid;
      applyLook();
    } else if (pp) {
      LOOK.paper = pp.getAttribute("data-paper");
      applyLook();
    }
    else if (f) { LOOK.font = f.getAttribute("data-font"); applyLook(); }
    else if (k) { LOOK.ink = k.getAttribute("data-ink"); applyLook(); }
  });

  var autoBox = document.getElementById("autoResume");
  if (autoBox) {
    autoBox.addEventListener("change", function () {
      LOOK.auto = !!autoBox.checked;
      saveLook();
    });
  }

  var resetLayout = document.getElementById("resetLayout");
  if (resetLayout) {
    resetLayout.addEventListener("click", async function () {
      if (!(await ask("把每块的位置和高度都恢复成默认？"))) return;
      state.layout = null;
      save();
      renderAll();
      toast("已恢复默认排版");
    });
  }

  /* 自定义纸色的取色器是动态生成的，用委托接 */
  lookPanel.addEventListener("input", function (e) {
    if (e.target && e.target.id === "customColor") {
      LOOK.custom = e.target.value;
      LOOK.tpl = "custom";
      applyLook();
    }
  });

  fsRange.addEventListener("input", function () {
    LOOK.size = parseInt(fsRange.value, 10) || 100;
    applyLook();
  });

