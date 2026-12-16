  /* ============================================================
     错题列表 + 新建错题
     首页那两个「打开数学 / 打开阅读」进的是整屏列表，
     新建走一个模板面板：选数学/阅读、选纸色、填名字，然后建一张纸。
     ============================================================ */
  var listPanel = document.getElementById("listPanel");
  var listBody = document.getElementById("listBody");
  var listTitleEl = document.getElementById("listTitle");
  var newPanel = document.getElementById("newPanel");
  var listMode = "math";
  var npMode = "math", npColor = "cream";

  function fmtCN(ts) {
    var d = new Date(ts || Date.now());
    return d.getFullYear() + " 年 " + (d.getMonth() + 1) + " 月 " + d.getDate() + " 日";
  }

  function lockBody(on) {
    if (on) document.body.classList.add("no-scroll");
    else document.body.classList.remove("no-scroll");
  }

  function openList(m) {
    if (!listPanel) return;
    listMode = (m === "read") ? "read" : "math";
    hideOtherPanels(listPanel);
    if (listTitleEl) listTitleEl.textContent = listMode === "read" ? "阅读错题" : "数学错题";
    renderList();
    listPanel.hidden = false;
    lockBody(true);
    window.scrollTo(0, 0);
  }

  function closeList() {
    if (listPanel) listPanel.hidden = true;
    lockBody(false);
  }

  function renderList() {
    if (!listBody) return;
    var arr = (lib.items || []).filter(function (x) { return x.mode === listMode; });
    arr.sort(function (a, b) { return (b.updated || 0) - (a.updated || 0); });
    if (!arr.length) {
      var w = listMode === "read" ? "阅读" : "数学";
      listBody.innerHTML = '<div class="lp-empty"><b>还没有' + w + '错题</b>' +
        '<p>点右上角「＋ 新建」，选个模板就开始了。</p></div>';
      return;
    }
    var out = "";
    for (var i = 0; i < arr.length; i++) {
      var e = arr[i];
      var col = (e.data && e.data.paperColor) || "";
      var n = (e.data && e.data.cards) ? e.data.cards.length : (e.pc || 0);
      out += '<div class="lp-row">' +
        '<button class="lp-item" type="button" data-listopen="' + e.id + '">' +
        '<span class="lp-dot ' + (col ? "c-" + col : "") + '" aria-hidden="true"></span>' +
        '<span class="lp-main"><b>' + esc(e.title || "未命名") + "</b>" +
        "<i>" + fmtCN(e.updated) + (n ? " · " + n + " 道" : "") + "</i></span>" +
        '<span class="lp-go">打开 →</span>' +
        "</button>" +
        '<button class="lp-del" type="button" data-listdel="' + e.id + '" aria-label="删除">×</button>' +
        "</div>";
    }
    listBody.innerHTML = out;
  }

  function openNew(m) {
    document.body.classList.add("np-open");
    if (!newPanel) return;
    npMode = (m === "read") ? "read" : "math";
    npColor = "cream";
    hiddenAllForNew();
    newPanel.hidden = false;
    lockBody(true);
    var t = document.getElementById("newTitle");
    var pd = document.getElementById("newPaper");
    var dt = document.getElementById("newDate");
    if (t) t.value = "";
    if (pd) pd.value = "";
    if (dt) dt.textContent = fmtCN(Date.now());
    syncNewUI();
    /* 触屏别自动聚焦：一弹出键盘就盖住模板/颜色，320 小屏还会把弹窗滚到中间、顶部露出半截字。桌面鼠标保留聚焦。 */
    if (t && window.matchMedia && window.matchMedia("(hover:hover) and (pointer:fine)").matches) setTimeout(function () { try { t.focus(); } catch (e) {} }, 80);
  }

  function hiddenAllForNew() {
    try { hideOtherPanels(newPanel); } catch (e) {}
  }

  function closeNew() {
    document.body.classList.remove("np-open");
    if (newPanel) newPanel.hidden = true;
    lockBody(false);
  }

  function syncNewUI() {
    Array.prototype.forEach.call(document.querySelectorAll("#npTplRow .ntpl"), function (b) {
      b.classList.toggle("on", b.getAttribute("data-tpl") === npMode);
    });
    Array.prototype.forEach.call(document.querySelectorAll("#npClrRow .nclr"), function (b) {
      b.classList.toggle("on", b.getAttribute("data-clr") === npColor);
    });
  }

  function doCreate() {
    var nameEl = document.getElementById("newTitle");
    var paperEl = document.getElementById("newPaper");
    var name = nameEl ? nameEl.value.trim() : "";
    var paper = paperEl ? paperEl.value.trim() : "";
    if (!name) name = "未命名";
    var m = npMode, color = npColor;
    if (newPanel) newPanel.hidden = true;
    document.body.classList.remove("np-open");
    lockBody(false);
    newEntry(m);                       /* 直接进编辑页 */
    if (state) {
      /* 面板上挑过卷子就按结构化那份走，没挑就照手写那行字 */
      var D = window.NP_DOC;
      if (D && D.srcType) {
        state.srcType = D.srcType;
        state.year = D.year || "";
        state.month = D.month || "";
        state.paper = D.paper || "";
        state.unitNo = D.unitNo || "";
        state.topic = D.topic || "";
        state.skill = D.skill || "";
        state.level = D.level || "";
      } else {
        state.paper = paper;
      }
      state.paperColor = color;
      /* 新卡是照 state 拍的一份快照，拍完得把刚设的这身信息补回去 */
      try {
        if (state.cards && state.cards[0] && window.DOC_META) {
          state.cards[0].doc = window.DOC_META.docOf(state);
        }
      } catch (e0) {}
    }
    window.NP_DOC = null;
    if (titleInput) {
      titleInput.value = name;
      try { titleInput.dispatchEvent(new Event("input", { bubbles: true })); } catch (e) {}
    }
    try { persist(); } catch (e) {}
    /* 表头是照 state 画的，改完得重画一遍，不然新卡顶上还是空的 */
    try { if (typeof renderAll === "function") renderAll(); } catch (eR) {}
    try {
      var cf = localStorage.getItem("cuoti:cur-folder") || m;
      var ent = entryOf(CURID);
      if (ent) ent.folder = cf;
      saveLib(true);
      localStorage.setItem("cuoti:last-open", JSON.stringify({ id: CURID, title: name, mode: m }));
    } catch (e3) {}
    try { renderHomeStats(); } catch (e) {}
    try { renderList(); } catch (e) {}
  }

  document.addEventListener("click", function (ev) {
    var t = ev.target;
    if (!t || !t.closest) return;
    var el;
    if ((el = t.closest("#newBtn"))) { openNew(window.HOME2_MODE ? window.HOME2_MODE() : MODE); return; }
    if ((el = t.closest("#m2New"))) { openNew(window.HOME2_MODE ? window.HOME2_MODE() : MODE); return; }
    if ((el = t.closest("[data-open-list]"))) { openList(el.getAttribute("data-open-list")); return; }
    if ((el = t.closest("#listBack"))) { closeList(); return; }
    if ((el = t.closest("#listNew"))) { closeList(); openNew(listMode); return; }
    if ((el = t.closest("#newClose")) || (el = t.closest("#newCancel"))) { closeNew(); return; }
    if ((el = t.closest("#newOk"))) { doCreate(); return; }
    if ((el = t.closest("#npTplRow .ntpl"))) { npMode = el.getAttribute("data-tpl"); syncNewUI(); return; }
    if ((el = t.closest("#npClrRow .nclr"))) { npColor = el.getAttribute("data-clr"); syncNewUI(); return; }
    if ((el = t.closest("[data-listopen]"))) {
      var id = el.getAttribute("data-listopen");
      closeList();
      openEntry(id);
      return;
    }
    if ((el = t.closest("[data-listdel]"))) {
      var did = el.getAttribute("data-listdel");
      if (typeof delEntry === "function") { delEntry(did); }
      return;
    }
  });

  document.addEventListener("keydown", function (ev) {
    if (ev.key !== "Escape") return;
    if (newPanel && !newPanel.hidden) { closeNew(); return; }
    if (listPanel && !listPanel.hidden) { closeList(); }
  });

  if (newPanel) {
    newPanel.addEventListener("click", function (ev) {
      if (ev.target === newPanel) closeNew();
    });
    /* 面板不再铺满屏幕，点外面那圈暗掉的背景就关掉 */
    document.addEventListener("mousedown", function (ev) {
      if (newPanel.hidden) return;
      if (newPanel.contains(ev.target)) return;
      if (ev.target.closest && (ev.target.closest("#newBtn") || ev.target.closest(".pp-pop"))) return;
      closeNew();
    }, true);
  }

})();

/* 浮层残局兜底：
   以前几个面板互相切换、或按 Esc 关掉面板时，只把面板 hidden 了，
   遮罩（那层盖满屏幕的 div）还留在上面，于是整页都点不动，只能刷新。
   这里在每次按键/点击后检查一次：面板都关了，遮罩就不许留着。 */
(function () {
  var PANELS = ["setPanel", "lookPanel", "stdPanel", "czPanel", "libPanel",
                "fbPanel", "importPanel", "histPanel", "inkPanel"];
  var MASKS = ["lookMask", "libMask", "czMask", "stdMask", "fbMask", "importMask", "inkMask", "setMask"];
  function sweep() {
    var any = false;
    for (var i = 0; i < PANELS.length; i++) {
      var el = document.getElementById(PANELS[i]);
      if (el && !el.hidden) { any = true; break; }
    }
    if (any) return;
    for (var j = 0; j < MASKS.length; j++) {
      var m = document.getElementById(MASKS[j]);
      if (m && !m.hidden) m.hidden = true;
    }
  }

  document.addEventListener("keydown", function () { setTimeout(sweep, 0); }, true);
  document.addEventListener("click", function () { setTimeout(sweep, 0); }, true);
})();

