  /* 撤回 / 历史版本：快照、撤回重做栈、历史面板（拆分自原文件，顺序由文件名决定，别改名） */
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
