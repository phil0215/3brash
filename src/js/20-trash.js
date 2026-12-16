  /* ---------------- 回收站：删掉的先放这儿，10 天后自动清掉 ---------------- */
  var TRASH_MS = 10 * 864e5;

  function trashKey(id) {
    return "trash:" + id;
  }

  function trashList() {
    if (!lib.trash) lib.trash = [];
    return lib.trash;
  }

  function trashDaysLeft(t) {
    var left = TRASH_MS - (Date.now() - (t || 0));
    return Math.max(0, Math.ceil(left / 864e5));
  }

  /* 每次打开顺手清掉过期的（纯前端没有后台定时，只能这么干） */
  function trashPurge() {
    var arr = trashList();
    if (!arr.length) return;
    var now = Date.now(), keep = [], changed = false;
    arr.forEach(function (x) {
      if (now - (x.deletedAt || 0) > TRASH_MS) {
        kvDel(trashKey(x.id)).catch(function () {});
        changed = true;
      } else keep.push(x);
    });
    if (changed) {
      lib.trash = keep;
      saveLib(true);
    }
  }

  function trashPut(meta, data) {
    var arr = trashList();
    arr.unshift(meta);
    if (data) kvSet(trashKey(meta.id), data).catch(function () {});
    /* 最多留 80 条，太老的直接腾地方 */
    while (arr.length > 80) {
      var x = arr.pop();
      kvDel(trashKey(x.id)).catch(function () {});
    }
  }

  function trashRestore(id) {
    var arr = trashList(), meta = null;
    for (var i = 0; i < arr.length; i++) if (arr[i].id === id) meta = arr[i];
    if (!meta) return;
    kvGet(trashKey(id)).then(function (data) {
      if (!data) {
        toast("这条的数据已经不在了");
        return;
      }
      lib.trash = trashList().filter(function (x) { return x.id !== id; });
      kvDel(trashKey(id)).catch(function () {});
      lib.items.unshift({
        id: meta.id, mode: meta.mode, title: meta.title || "",
        updated: Date.now(), tag: meta.tag || "", pc: meta.pc || 0, data: data
      });
      saveLib(true);
      libTab = meta.mode === "read" ? "read" : "math";
      Array.prototype.forEach.call(libPanel.querySelectorAll(".lib-tab"), function (b) {
        b.classList.toggle("on", b.getAttribute("data-lib") === libTab);
      });
      renderLib();
      toast("已找回「" + (meta.title || "未命名") + "」");
    });
  }

  async function trashDelForever(id) {
    var arr = trashList();
    var meta = null;
    for (var i = 0; i < arr.length; i++) if (arr[i].id === id) meta = arr[i];
    if (!meta) return;
    if (!(await ask("彻底删掉「" + (meta.title || "未命名") + "」？\n这一步找不回来了。"))) return;
    lib.trash = arr.filter(function (x) { return x.id !== id; });
    kvDel(trashKey(id)).catch(function () {});
    saveLib(true);
    renderLib();
  }

  /* 真正把一条挪进回收站。silent=true 给「重做」用，不再弹提示也不再压撤回栈 */
  function trashTake(e, idx, data, silent) {
    if (!e) return;
    if (!silent) undoPush({ kind: "del", index: idx, item: e, data: data, text: "删掉「" + (e.title || "未命名") + "」" });
    trashPut({
      id: e.id, mode: e.mode, title: e.title || "", tag: e.tag || "",
      pc: e.pc || (data && data.cards ? data.cards.length : 0),
      deletedAt: Date.now()
    }, data);
    lib.items = lib.items.filter(function (x) { return x.id !== e.id; });
    if (CURID === e.id) { CURID = null; }
    if (_itId === e.id) { _itId = null; }
    kvDel(itemKey(e.id)).catch(function () {});
    saveLib(true);
    renderLib();
  }

  async function delEntry(id) {
    var e = entryOf(id);
    if (!e) return;
    if (!(await ask("删掉「" + (e.title || "未命名") + "」？\n会先进回收站，10 天内都能找回。"))) return;
    var idx = lib.items.indexOf(e);
    var go = function (data) {
      trashTake(e, idx, data, false);
      toast("已放进回收站，10 天内可找回", 5000, "撤回", undoLast);
    };
    if (e.data) go(e.data);
    else kvGet(itemKey(id)).then(function (d) { go(d || null); }).catch(function () { go(null); });
  }

  var titleWrap = document.getElementById("titleWrap");
  var titleInput = document.getElementById("titleInput");
  var libPanel = document.getElementById("libPanel");
  var libList = document.getElementById("libList");
  var libCount = document.getElementById("libCount");

  function setTitleUI(show) {
    var e = curEntry();
    if (titleInput) titleInput.value = e ? (e.title || "") : "";
    if (titleWrap) titleWrap.hidden = !show;
  }

  if (titleInput) {
    titleInput.addEventListener("input", function () {
      var e = curEntry();
      if (!e) { dirty = true; persist(); e = curEntry(); }
      if (!e) return;
      e.title = titleInput.value.slice(0, 40);
      clearTimeout(saveTimer);
      saveTimer = setTimeout(saveLib, 300);
    });
    titleInput.addEventListener("blur", function () { persist(); });
    titleInput.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter") { ev.preventDefault(); titleInput.blur(); }
    });
  }

  function libHead(d) {
    var t = d.srcType || "";
    if (MODE === "read") {
      if (t === "train") {
        return "训练 · " + (d.skill || "-") + (d.level ? " · " + d.level : "");
      }
      if (t === "grammar") return "语法";
    } else if (t === "train") return "专训题 Topic " + (d.topic || "-");
    if (t === "freq") return "高频题";
    if (t === "td") return "TD 单元 " + (d.unitNo || "-");
    if (t === "real") {
      var b = [];
      if (d.year) b.push(d.year + " 年");
      if (d.month) b.push(d.month + " 月");
      if (d.paper) b.push(d.paper);
      return b.join(" ") || "真题模考";
    }
    return d.grade || "";
  }

  function fmtDay(t) {
    var d = new Date(t || Date.now());
    return (d.getMonth() + 1) + " 月 " + d.getDate() + " 日";
  }

  /* 回收站：可以勾选着批量还原 / 批量删除 */
  var trashSel = {};

  function trashSelIds() {
    var arr = lib.trash || [], out = [];
    arr.forEach(function (x) { if (trashSel[x.id]) out.push(x.id); });
    return out;
  }

  function syncTrashBar() {
    var bar = document.getElementById("trBar");
    var all = document.getElementById("trSelAll");
    var num = document.getElementById("trNum");
    var rAll = document.getElementById("trRestoreAll");
    var del = document.getElementById("trDelete");
    var arr = lib.trash || [];
    var sel = trashSelIds();
    if (bar) bar.hidden = !arr.length;
    if (all) {
      all.checked = arr.length > 0 && sel.length === arr.length;
      all.indeterminate = sel.length > 0 && sel.length < arr.length;
      all.disabled = !arr.length;
    }
    if (num) num.textContent = sel.length ? "已选 " + sel.length + " 个" : "";
    if (rAll) rAll.textContent = sel.length ? "还原选中 " + sel.length : "全部还原";
    if (del) del.textContent = sel.length ? "删除选中 " + sel.length : "清空回收站";
  }

  function renderTrash() {
    if (!libList) return;
    trashPurge();
    var arr = (lib.trash || []).slice();
    /* 清掉已经不在回收站里的选中项 */
    Object.keys(trashSel).forEach(function (id) {
      if (!arr.some(function (x) { return x.id === id; })) delete trashSel[id];
    });
    if (libCount) libCount.textContent = arr.length ? arr.length + " 条" : "空的";
    if (!arr.length) {
      libList.innerHTML = '<div class="cz-empty">' +
        '<span class="ce-i"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V5h6v2M7 7l1 12h8l1-12" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg></span>' +
        "<b>回收站是空的</b>" +
        "<p>删掉的东西会在这儿躺 10 天，点「恢复」就能放回原处。</p></div>";
      syncTrashBar();
      return;
    }
    var out = "";
    arr.forEach(function (x) {
      var left = trashDaysLeft(x.deletedAt);
      out += '<div class="lib-row trash-row' + (trashSel[x.id] ? " sel" : "") + '">' +
        '<label class="tr-ck"><input type="checkbox" data-trck="' + esc(x.id) + '"' +
        (trashSel[x.id] ? " checked" : "") + '></label>' +
        '<button class="lib-item stat tr-open" type="button" data-trview="' + esc(x.id) + '">' +
        '<span class="lib-nm">' + esc(x.title || "未命名") + '</span>' +
        '<span class="lib-sub">' + (x.mode === "read" ? "阅读" : "数学") + " · " +
        (x.pc || 0) + ' 张 · 还剩 ' + left + ' 天</span></button>' +
        '<button class="tr-btn" type="button" data-trrestore="' + esc(x.id) + '">恢复</button>' +
        '<button class="lib-del" type="button" data-trdel="' + esc(x.id) + '" aria-label="彻底删除">×</button>' +
        "</div>";
    });
    libList.innerHTML = out;
    syncTrashBar();
  }

  /* 首页两张卡上显示真实存了几道，比只写「8 个格子」有信息量 */
  function renderHomeStats() {
    var m = 0, r = 0;
    (lib.items || []).forEach(function (e) { if (e.mode === "read") r++; else m++; });
    var a = document.getElementById("mathCount");
    var b = document.getElementById("readCount");
    if (a) a.textContent = m ? " · 已存 " + m + " 道" : "";
    if (b) b.textContent = r ? " · 已存 " + r + " 道" : "";
  }

  function renderLib() {
    renderHomeStats();
    if (libTab === "trash") { renderTrash(); return; }
    if (libCount) libCount.textContent = lib.items.length ? lib.items.length + " 道" : "还空着";
    if (!libList) return;
    var arr = lib.items.filter(function (x) { return x.mode === libTab; });
    arr.sort(function (a, b) { return (b.updated || 0) - (a.updated || 0); });
    if (!arr.length) {
      libList.innerHTML = '<div class="cz-empty">' +
        '<span class="ce-i"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h9l5 5v11H5z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" fill="none"/><path d="M14 4v5h5" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" fill="none"/></svg></span>' +
        "<b>" + (libTab === "read" ? "阅读" : "数学") + "这边还空着</b>" +
        "<p>回首页点上面那张卡，写一道就进来了。</p></div>";
      return;
    }
    var out = "";
    for (var i = 0; i < arr.length; i++) {
      var e = arr[i];
      var pc = e.data && e.data.cards ? e.data.cards.length : (e.pc || 0);
      var bits = [];
      var tag = e.tag || (e.data ? libHead(e.data) : "");
      if (tag) bits.push(tag);
      bits.push(pc + " 张");
      bits.push(fmtDay(e.updated));
      out += '<div class="lib-row">' +
        '<button class="lib-item" type="button" data-open="' + e.id + '">' +
        '<span class="lib-nm">' + esc(e.title || "未命名") + '</span>' +
        '<span class="lib-sub">' + esc(bits.join(" · ")) + '</span>' +
        '<span class="lib-go">打开 →</span>' +
        '</button>' +
        '<button class="lib-del" type="button" data-del="' + e.id + '" aria-label="删除">×</button>' +
        '</div>';
    }
    libList.innerHTML = out;
    updateCzCount();
  }

  var libMask = document.getElementById("libMask");

  /* 面板互斥：之前几个面板各开各的，点仓库再点设置会两层遮罩叠一起，
     整页糊成一片，Escape 也只关得掉一层。这里统一在打开前把别的一律收起。 */

  /* ---------------- 回收站预览：删之前先看清楚，别靠记忆 ---------------- */
  var trPrev = document.getElementById("trPreview");
  var trPrevBody = document.getElementById("trPrevBody");
  var trPrevTitle = document.getElementById("trPrevTitle");
  var trPrevMeta = document.getElementById("trPrevMeta");
  var trPrevAct = document.getElementById("trPrevRestore");
  var trPrevDel = document.getElementById("trPrevDel");
  var trPrevId = null;

  function trPrevClose() {
    if (!trPrev) return;
    trPrev.hidden = true;
    trPrevId = null;
    var m = document.getElementById("trPrevMask");
    if (m) m.hidden = true;
    if (libPanel) libPanel.hidden = false;
  }

  function trCardHtml(c, mode) {
    var out = '<div class="tp-card">';
    var d = c.doc || {};
    var bits = [];
    if (d.paper) bits.push(d.paper);
    if (d.year) bits.push(d.year + " 年");
    if (d.month) bits.push(d.month + " 月");
    if (d.point) bits.push(d.point);
    out += '<div class="tp-head">' + esc(bits.join(" · ") || "—") + "</div>";

    var imgs = c.images || {};
    var keep = mode === "read" ? ["board", "blank", "solution"] : ["draft", "blank", "solution", "solution2"];
    var th = "";
    keep.forEach(function (k) {
      (imgs[k] || []).forEach(function (src) {
        th += '<img src="' + src + '" alt="">';
      });
    });
    /* 手写墨迹是单独存的 PNG，别漏掉——不然写满字的题在预览里像空白 */
    var ink = c.ink || {};
    Object.keys(ink).forEach(function (k) {
      var v = ink[k];
      if (typeof v === "string" && v.slice(0, 5) === "data:") {
        th += '<img class="tp-ink" src="' + v + '" alt="">';
      }
    });
    if (th) out += '<div class="tp-imgs">' + th + "</div>";

    var t = c.text || {};
    var labels = mode === "read"
      ? { cod: "COD", improve: "改进", trans: "考点翻译", right: "正确选项", wrongopt: "错误选项", vocab: "生词" }
      : { point: "考点", answer: "答案", wrong: "怎么错", improve: "如何改进", solution: "解法一", solution2: "解法二" };
    Object.keys(labels).forEach(function (k) {
      var v = plainOf(t[k] || "").trim();
      if (!v) return;
      out += '<div class="tp-row"><b>' + labels[k] + "</b><span>" + esc(v) + "</span></div>";
    });
    return out + "</div>";
  }

  function openTrPrev(id) {
    if (!trPrev) return;
    var meta = (lib.trash || []).filter(function (x) { return x.id === id; })[0];
    if (!meta) return;
    trPrevId = id;
    trPrevTitle.textContent = meta.title || "未命名";
    trPrevMeta.textContent = (meta.mode === "read" ? "阅读" : "数学") + " · " +
      (meta.pc || 0) + " 张 · 删除于 " + fmtDay(meta.deletedAt);
    trPrevBody.innerHTML = '<div class="tp-load">正在读取…</div>';
    if (libPanel) libPanel.hidden = true;      /* 预览盖在回收站上面，一层就够 */
    trPrev.hidden = false;
    var m = document.getElementById("trPrevMask");
    if (m) m.hidden = false;
    kvGet(trashKey(id)).then(function (data) {
      if (!trPrevId) return;
      if (!data || !data.cards || !data.cards.length) {
        trPrevBody.innerHTML = '<div class="tp-load">这条的数据已经不在了，只能丢掉了。</div>';
        return;
      }
      trPrevBody.innerHTML = data.cards.map(function (c) { return trCardHtml(c, meta.mode); }).join("");
    }).catch(function () {
      trPrevBody.innerHTML = '<div class="tp-load">读取失败。</div>';
    });
  }

  if (trPrev) {
    trPrev.addEventListener("click", function (e) { e.stopPropagation(); });
    var tpc = document.getElementById("trPrevClose");
    if (tpc) tpc.addEventListener("click", trPrevClose);
    var tpm = document.getElementById("trPrevMask");
    if (tpm) tpm.addEventListener("click", trPrevClose);
    if (trPrevAct) trPrevAct.addEventListener("click", function () {
      if (!trPrevId) return;
      var id = trPrevId;
      trPrevClose();
      trashRestore(id);
    });
    if (trPrevDel) trPrevDel.addEventListener("click", function () {
      if (!trPrevId) return;
      var id = trPrevId;
      trPrevClose();
      trashDelForever(id);
    });
  }

