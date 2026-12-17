  /* ---------------- 版式拖拽：换位置 / 拉高矮 ---------------- */

  var dragB = null, dragY0 = 0, dragLive = false;
  var gripB = null, gripY0 = 0, gripH0 = 0;

  function nearBottom(el, y) {
    var r = el.getBoundingClientRect();
    return y > r.bottom - 12 && y <= r.bottom + 3;
  }

  function layoutMode() { return MODE === "read" ? "read" : "math"; }

  pages.addEventListener("pointerdown", function (e) {
    var blk = e.target.closest ? e.target.closest("[data-blk]") : null;
    if (!blk || window.matchMedia("(max-width:700px)").matches) return;
    var inField = e.target.closest("button, input, select, textarea, [contenteditable]");
    if (!inField && nearBottom(blk, e.clientY)) {
      gripB = blk;
      gripY0 = e.clientY;
      gripH0 = blk.getBoundingClientRect().height;
      e.preventDefault();
      return;
    }
    var hd = e.target.closest(".c-h");
    if (!hd || inField) return;
    dragB = blk;
    dragY0 = e.clientY;
    dragLive = false;
  });

  document.addEventListener("pointermove", function (e) {
    if (gripB) {
      var h = Math.max(80, Math.round(gripH0 + e.clientY - gripY0));
      gripB.style.minHeight = h + "px";
      return;
    }
    if (!dragB) return;
    if (!dragLive) {
      if (Math.abs(e.clientY - dragY0) < 6) return;
      dragLive = true;
      dragB.classList.add("blk-drag");
      document.body.classList.add("dragging-blk");
    }
    var over = document.elementFromPoint(e.clientX, e.clientY);
    var tgt = over && over.closest ? over.closest("[data-blk]") : null;
    if (!tgt || tgt === dragB) return;
    var r = tgt.getBoundingClientRect();
    if (e.clientY > r.top + r.height / 2) tgt.parentNode.insertBefore(dragB, tgt.nextSibling);
    else tgt.parentNode.insertBefore(dragB, tgt);
  });

  document.addEventListener("pointerup", function () {
    if (gripB) {
      var gk = layoutMode() + ":" + gripB.getAttribute("data-blk");
      state.layout = state.layout || {};
      state.layout.h = state.layout.h || {};
      state.layout.h[gk] = Math.round(gripB.getBoundingClientRect().height);
      save();
      gripB = null;
      /* 格子被拉高/压低之后，里面的手写层要按新高度重画 */
      setTimeout(function () { if (typeof remeasureInk === "function") remeasureInk(); }, 60);
      return;
    }
    if (!dragB) return;
    if (dragLive) {
      dragB.classList.remove("blk-drag");
      document.body.classList.remove("dragging-blk");
      var sheet = dragB.closest(".sheet");
      if (sheet) {
        var mode = layoutMode();
        ["left", "right"].forEach(function (col) {
          var box = sheet.querySelector(".col." + col);
          if (!box) return;
          var keys = [].map.call(box.querySelectorAll("[data-blk]"), function (el) {
            return el.getAttribute("data-blk");
          });
          setLayout(mode, col, keys);
        });
      }
    }
    dragB = null;
    dragLive = false;
  });

  pages.addEventListener("click", function (e) {
    var more = e.target.closest ? e.target.closest("[data-czmore]") : null;
    if (more) {
      var mc = findCard(more.getAttribute("data-czmore"));
      if (mc) { mc._czAll = !mc._czAll; renderAll(); }
      return;
    }
    var b = e.target.closest ? e.target.closest("[data-cause]") : null;
    if (!b) return;
    e.preventDefault();
    var card = findCard(b.getAttribute("data-cause"));
    if (!card) return;
    var val = b.getAttribute("data-val");
    var alt = b.getAttribute("data-alt");
    var had = false;
    for (var i = card.reasons.length - 1; i >= 0; i--) {
      if (card.reasons[i] === val || (alt && card.reasons[i] === alt)) {
        card.reasons.splice(i, 1);
        had = true;
      }
    }
    if (!had) card.reasons.push(val);
    b.classList.toggle("on", !had);
    save();
    if (czPanel && !czPanel.hidden) renderCauseStats();
  });

  pages.addEventListener("change", function (e) {
    var r = e.target;
    if (!r.dataset || !r.dataset.reason) return;
    var card = findCard(r.dataset.reason);
    if (!card) return;
    var i = card.reasons.indexOf(r.value);
    if (r.checked && i < 0) card.reasons.push(r.value);
    if (!r.checked && i >= 0) card.reasons.splice(i, 1);
    save();
  });

  pages.addEventListener("dragover", function (e) {
    var s = e.target.closest && e.target.closest(".slot");
    if (s) { e.preventDefault(); s.classList.add("is-over"); }
  });

  pages.addEventListener("dragleave", function (e) {
    var s = e.target.closest && e.target.closest(".slot");
    if (s) s.classList.remove("is-over");
  });

  pages.addEventListener("drop", function (e) {
    var s = e.target.closest && e.target.closest(".slot");
    if (!s) return;
    e.preventDefault();
    s.classList.remove("is-over");
    addFiles(s.getAttribute("data-slot"), e.dataTransfer.files);
  });

  document.addEventListener("paste", function (e) {
    var t = e.target;
    if (t.classList && t.classList.contains("mf")) return;
    var tag = String((t && t.tagName) || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select" || t.isContentEditable) return;
    var items = (e.clipboardData && e.clipboardData.items) || [];
    var files = [];
    for (var i = 0; i < items.length; i++) {
      if (items[i].kind === "file" && /^image\//.test(items[i].type)) {
        var f = items[i].getAsFile();
        if (f) files.push(f);
      }
    }
    if (!files.length) return;
    e.preventDefault();

    if (importPanel && !importPanel.hidden) { importFiles(files); return; }

    /* 只在明确点过的空白槽位上粘贴；绝不退回“整本第一格”去乱塞 */
    if (activeSlot && slotHasImage(activeSlot)) {
      toast("这一格已经有图了，要换图先点 × 删掉原来的");
      return;
    }
    var target = slotPasteReady();
    if (!target) {
      toast(document.body.classList.contains("at-home") ? "先打开一道题，点一下空白图框再粘贴" : "先点一下空白图框，再粘贴图片");
      return;
    }
    addFiles(target, [files[0]]);
  });

  fileInput.addEventListener("change", function () {
    var target = pendingSlot;
    pendingSlot = null;
    addFiles(target, fileInput.files);
    fileInput.value = "";
  });
  fileInput.addEventListener("cancel", function () {
    pendingSlot = null;
    fileInput.value = "";
  });

  /* 一次最多加 999 张，整本也最多 999 张（再多存不动） */
  var MAX_CARDS = 999;

  document.getElementById("addBtn").addEventListener("click", function () {
    var box = document.getElementById("pageCount");
    var n = parseInt(box.value, 10);
    if (!n || n < 1) n = 1;
    if (n > MAX_CARDS) n = MAX_CARDS;

    var have = state.cards ? state.cards.length : 0;
    var room = MAX_CARDS - have;
    if (room <= 0) {
      toast("已经 " + MAX_CARDS + " 张了，加不动了");
      box.value = 1;
      return;
    }
    if (n > room) {
      n = room;
      toast("最多 " + MAX_CARDS + " 张，这次加 " + n + " 张");
    }
    box.value = n;

    hideMbar();
    for (var i = 0; i < n; i++) state.cards.push(emptyCard());
    undoPush({ kind: "add", text: "加了 " + n + " 张空题", n: n });
    appendNewCards(n, function () {
      save();
      var sheets = document.querySelectorAll(".sheet");
      if (sheets.length) scrollToSheet(sheets[sheets.length - 1]);
    });
    save();
  });

  document.getElementById("clearBtn").addEventListener("click", async function () {
    if (!(await ask("清空所有内容？\n清完可以点「撤回」，或者按 Ctrl+Z 找回来。"))) return;
    hideMbar();
    pendingSaved = null;
    if (resumeBar) resumeBar.hidden = true;
    try { undoPush({ kind: "clear", id: CURID, data: JSON.parse(JSON.stringify(state)), text: "清空这道题" }); } catch (eU) {}
    if (CURID) snapNow(CURID, "清空前", true);
    state = defaultState();
    try { localStorage.removeItem(storeKey()); } catch (e) {}
    persist();
    renderAll();
    window.scrollTo({ top: 0 });
  });


/* 自己的对话框：一个框管三件事 —— 问一句（ask）、说一句（say）、要一段字（askText）。
   原生的 confirm / alert / prompt 一弹就是系统窗口，整套界面都被打断。 */
function dialog(opts){
  return new Promise(function(resolve){
    var m = document.getElementById("askMask");
    var t = document.getElementById("askTxt");
    var yes = document.getElementById("askYes");
    var no = document.getElementById("askNo");
    var inp = document.getElementById("askIn");
    if (!m || !t || !yes || !no || !inp) {
      if (opts.input) resolve(window.prompt(opts.msg, opts.value || ""));
      else if (opts.cancel) resolve(window.confirm(opts.msg));
      else { window.alert(opts.msg); resolve(true); }
      return;
    }
    var hasInput = !!opts.input;
    t.textContent = String(opts.msg == null ? "" : opts.msg);
    inp.hidden = !hasInput;
    if (hasInput) {
      inp.value = opts.value == null ? "" : String(opts.value);
      inp.placeholder = opts.placeholder || "";
    }
    no.hidden = !opts.cancel;
    yes.textContent = opts.okText || "确定";
    no.textContent = opts.cancelText || "取消";
    m.hidden = false;
    var hadLock = document.body.classList.contains("no-scroll");
    document.body.classList.add("no-scroll");
    var done = false;
    function close(v){
      if (done) return; done = true;
      m.hidden = true;
      inp.hidden = true;
      no.hidden = false;
      yes.textContent = "确定";
      no.textContent = "取消";
      if (!hadLock) document.body.classList.remove("no-scroll");
      yes.removeEventListener("click", onYes);
      no.removeEventListener("click", onNo);
      m.removeEventListener("click", onMask);
      document.removeEventListener("keydown", onKey, true);
      resolve(v);
    }
    function onYes(){
      if (hasInput) close(inp.value);
      else close(true);
    }
    function onNo(){ close(hasInput ? null : false); }
    function onMask(e){ if (e.target === m) close(hasInput ? null : false); }
    function onKey(e){
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(hasInput ? null : false); }
      else if (e.key === "Enter" && !hasInput) { e.preventDefault(); e.stopPropagation(); close(true); }
    }
    yes.addEventListener("click", onYes);
    no.addEventListener("click", onNo);
    m.addEventListener("click", onMask);
    document.addEventListener("keydown", onKey, true);
    setTimeout(function(){
      try { (hasInput ? inp : yes).focus(); } catch(e){}
    }, 30);
  });
}

function ask(msg){ return dialog({ msg: msg, cancel: true }); }
function say(msg){ return dialog({ msg: msg, cancel: false, okText: "知道了" }); }
function askText(msg, val, ph){ return dialog({ msg: msg, cancel: true, input: true, value: val, placeholder: ph }); }

/* 首页那些小菜单在自己的闭包里，够不到 ask / toast，这里开个口子 */
window.CUOTI_ASK = ask;
window.CUOTI_SAY = say;

