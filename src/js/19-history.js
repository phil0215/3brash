  /* ---------------- 历史版本 & 撤回 ---------------- */

  var HIST_MAX = 8;
  var HIST_GAP = 45 * 1000;   /* 自动保存 45 秒内合成一份；手动点保存每次都留 */

  function histKey(id) { return "hist:" + id; }

  /* 给某道题留一份快照；force=true 无视时间间隔 */
  function snapNow(id, label, force) {
    if (!id || !state) return Promise.resolve();
    var json;
    try { json = JSON.stringify(state); } catch (e) { return Promise.resolve(); }
    return kvGet(histKey(id)).then(function (arr) {
      arr = Array.isArray(arr) ? arr.slice() : [];
      var t = Date.now();
      if (!force && arr[0] && t - arr[0].t < HIST_GAP) return;
      if (arr[0] && arr[0].j === json) return;
      arr.unshift({ t: t, label: label || "", j: json, pc: (state.cards || []).length });
      if (arr.length > HIST_MAX) arr.length = HIST_MAX;
      return kvSet(histKey(id), arr);
    }).catch(function () {});
  }

  function snapList(id) {
    if (!id) return Promise.resolve([]);
    return kvGet(histKey(id)).then(function (a) { return Array.isArray(a) ? a : []; }).catch(function () { return []; });
  }

  /* 撤回栈：只记"会让人后悔"的动作，编辑本身靠历史版本 */
  var UNDO = [];
  var REDO = [];
  function undoPush(x) {
    UNDO.push(x);
    if (UNDO.length > 20) UNDO.shift();
    REDO.length = 0;                 /* 有了新动作，之前能重做的那条线就断了 */
    syncUndoUI();
  }
  function redoPush(x) {
    REDO.push(x);
    if (REDO.length > 20) REDO.shift();
    syncUndoUI();
  }
  function snapState() {
    try { return JSON.parse(JSON.stringify(state)); } catch (e) { return null; }
  }
  function syncUndoUI() {
    var b = document.getElementById("undoBtn"), tip = document.getElementById("undoTip");
    var rb = document.getElementById("redoBtn");
    var top = UNDO[UNDO.length - 1];
    if (rb) {
      rb.classList.toggle("has", REDO.length > 0);
      rb.disabled = !REDO.length;
      rb.title = REDO.length ? "重做：" + REDO[REDO.length - 1].text : "没有可以重做的";
    }
    if (b) b.classList.toggle("has", !!top);
    if (tip) {
      tip.textContent = top
        ? "上一步：" + top.text + "（点撤回就能还原）"
        : "删题、清空都能撤回来，电脑上按 Ctrl+Z 也行。";
    }
  }

  function undoLast() {
    var x = UNDO.pop();
    if (!x) { toast("没有可以撤回的操作"); return; }
    syncUndoUI();
    if (x.kind === "del") {
      lib.items.splice(Math.min(x.index, lib.items.length), 0, x.item);
      if (x.data) kvSet(itemKey(x.item.id), x.data).catch(function () {});
      lib.trash = (lib.trash || []).filter(function (t) { return t.id !== x.item.id; });
      kvDel(trashKey(x.item.id)).catch(function () {});
      saveLib(true);
      renderLib();
      redoPush({ kind: "del", index: x.index, item: x.item, data: x.data, text: x.text });
      toast("已撤回，题目回来了");
      return;
    }
    if (x.kind === "clear") {
      var afterClear = snapState();
      state = normalizeData(x.data, MODE);
      if (!CURID) CURID = x.id || null;
      persist();
      renderAll();
      redoPush({ kind: "state", id: x.id, data: afterClear, text: "再清空一次" });
      toast("已撤回，内容回来了");
      return;
    }
    if (x.kind === "add") {
      var k = Math.min(x.n || 1, state.cards.length - 1);
      if (k > 0) {
        state.cards.splice(state.cards.length - k, k);
        renderAll();
        save();
        snapNow(CURID, "撤回加卡", true);
        redoPush({ kind: "add", n: k, text: "再加 " + k + " 张" });
        toast("已撤回，删掉刚加的 " + k + " 张");
      }
      return;
    }
    if (x.kind === "hist" || x.kind === "state") {
      var keep = snapState();
      var id = x.id || CURID;
      if (id) {
        var e = entryOf(id);
        if (e) {
          e.data = normalizeData(x.data, e.mode);
          e.updated = Date.now();
          queueItem(id);
          saveLib();
        }
      }
      state = normalizeData(x.data, MODE);
      persist();
      renderAll();
      redoPush({ kind: "state", id: x.id, data: keep, text: "再换回去" });
      toast("已回到恢复之前的样子");
    }
  }

  /* 重做：把刚才撤回的那一步再做一遍。做完压回撤回栈，可以来回倒 */
  function redoLast() {
    var x = REDO.pop();
    if (!x) { toast("没有可以重做的操作"); return; }
    syncUndoUI();
    if (x.kind === "del") {
      if (typeof trashTake === "function") trashTake(x.item, x.index, x.data, true);
      UNDO.push({ kind: "del", index: x.index, item: x.item, data: x.data, text: x.text });
      syncUndoUI();
      toast("已重做：又删掉一次");
      return;
    }
    if (x.kind === "add") {
      var n = x.n || 1;
      for (var i = 0; i < n; i++) state.cards.push(emptyCard());
      renderAll();
      save();
      UNDO.push({ kind: "add", n: n, text: "加了 " + n + " 张空题" });
      syncUndoUI();
      toast("已重做：又加了 " + n + " 张");
      return;
    }
    if (x.kind === "state") {
      var back = snapState();
      state = normalizeData(x.data, MODE);
      persist();
      renderAll();
      UNDO.push({ kind: "state", id: x.id, data: back, text: "重做" });
      syncUndoUI();
      toast("已重做");
    }
  }


  function persist() {
    if (!state) return;
    var e = curEntry();
    if (!e) {
      if (!hasContent(state) && !dirty) return;   /* 一张白纸就别占仓库了 */
      CURID = uid();
      e = { id: CURID, mode: MODE, title: "", updated: Date.now(), data: state };
      lib.items.unshift(e);
    }
    e.data = state;
    e.mode = MODE;
    e.updated = Date.now();
    e.tag = libHead(state);
    e.pc = state.cards ? state.cards.length : 0;
    e.peek = window.CUOTI_PEEK ? window.CUOTI_PEEK(state) : "";
    queueItem(e.id);
    saveLib();
    syncUrl();
    updateCzCount();
    snapNow(e.id, "保存");
    dirty = false;
  }

  /* 切题/回首页前把 400ms 防抖里的当前题写掉，并立刻把正文/索引落盘。
     不然刚贴的图还在计时器里，换题后计时器写的是新题，旧题图片就丢了 */
  function flushCurrentSave() {
    var hadPending = !!saveTimer || !!dirty;
    try { clearTimeout(saveTimer); } catch (e) {}
    saveTimer = null;
    if (state && hadPending) { try { persist(); } catch (e1) {} }
    try { flushItem(); } catch (e2) {}
    try { flushLib(); } catch (e3) {}
  }

  function newEntry(m, silent) {
    flushCurrentSave();
    if (m !== "read") m = "math";
    MODE = m;
    try { localStorage.setItem(MODE_STORE, m); } catch (e) {}
    memStates = { math: null, read: null };
    applyModeChrome();
    state = defaultState();
    dirty = false;
    /* 只在内存里起一张新纸，不写进仓库：真正落过字（或图、笔迹）才由 persist() 建档，
       否则点一下数学就多一个空文件，仓库和回收站里全是「未命名」。 */
    CURID = uid();
    setTitleUI(true);
    renderAll();
    document.body.classList.remove("at-home");
    if (homeEl) homeEl.hidden = true;
    if (!silent) go(m === "read" ? "reading" : "math", CURID);
    autoDesmos();
    window.scrollTo(0, 0);
  }

  function openEntry(id, silent) {
    var e = entryOf(id);
    if (!e) return;
    flushCurrentSave();
    MODE = e.mode === "read" ? "read" : "math";
    try { localStorage.setItem(MODE_STORE, MODE); } catch (ev) {}
    memStates = { math: null, read: null };
    CURID = id;
    try {
      localStorage.setItem("cuoti:last-open", JSON.stringify({ id: id, title: e.title || "未命名", mode: MODE }));
    } catch (ev2) {}
    applyModeChrome();
    closeLib();
    document.body.classList.remove("at-home");
    if (homeEl) homeEl.hidden = true;
    if (!silent) go(MODE === "read" ? "reading" : "math", CURID);

    var paint = function () {
      if (CURID !== id) return;          /* 中途又点了别的题，这次的结果丢掉 */
      e.data = normalizeData(e.data, e.mode);
      state = e.data;
      e.data = state;
      setTitleUI(true);
      renderAll();
      autoDesmos();
      window.scrollTo(0, 0);
    };

    if (e.data) { paint(); return; }
    /* 还没读过：只取这一道（几十到几百 KB），不再把整库解压一遍 */
    state = null;
    kvGet(itemKey(id)).then(function (d) {
      e.data = normalizeData(d, e.mode);
    }).catch(function () {
      e.data = defaultState();
    }).then(paint);
  }

