  /* ---------------- 本机容量 + 备份文件 ---------------- */

  function fmtSize(n) {
    if (typeof n !== "number" || !isFinite(n)) return "—";
    var u = ["B", "KB", "MB", "GB", "TB"], i = 0;
    while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
    return (i === 0 ? Math.round(n) : n.toFixed(n >= 10 ? 0 : 1)) + " " + u[i];
  }

  /* 让浏览器别在空间紧张时把我们的数据当临时缓存清掉 */
  function requestPersist() {
    try {
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
    } catch (e) {}
  }

  function refreshStore() {
    var bar = document.getElementById("storeFill");
    var txt = document.getElementById("storeState");
    if (!txt) return;
    if (!navigator.storage || !navigator.storage.estimate) { txt.textContent = "本机"; return; }
    navigator.storage.estimate().then(function (e) {
      var used = e.usage || 0, quota = e.quota || 0;
      txt.textContent = fmtSize(used) + " / " + fmtSize(quota);
      if (bar) {
        var p = quota ? (used / quota) * 100 : 0;
        bar.style.width = Math.max(Math.min(p, 100), 0.8) + "%";
        bar.classList.toggle("warn", p > 85);
      }
      var tip = document.getElementById("storeTip");
      if (tip && quota) {
        var room = Math.max(0, quota - used);
        var cnt = lib && lib.items ? lib.items.length : 0;
        /* 有实物就按当前平均每题体积算，没有就按一张题图 + 手写估 */
        var avg = cnt ? Math.max(used / cnt * 0.85, 48 * 1024) : 200 * 1024;
        var left = Math.floor(room / avg);
        var line = cnt
          ? "每道题平均约 " + fmtSize(avg) + "，按这个体积还能放大约 " + left + " 道。"
          : "还没写题。按一张题图加手写算，还能放大约 " + left + " 道。";
        tip.textContent = line + " 额度由浏览器分配（Chrome 一般几个 G，Safari 少得多），快满了先下载备份再清。";
      }
    }).catch(function () { txt.textContent = "本机"; });
  }

  function stampNow() {
    var d = new Date(), p = function (x) { return (x < 10 ? "0" : "") + x; };
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + "-" + p(d.getHours()) + p(d.getMinutes());
  }

  function ensureAllData() {
    var jobs = lib.items.map(function (e) {
      if (e.data) return Promise.resolve(e);
      return kvGet(itemKey(e.id)).then(function (d) { e.data = d || {}; return e; })
        .catch(function () { e.data = {}; return e; });
    });
    return Promise.all(jobs);
  }

  /* 题目正文是按需加载的，统计/导出这类要「全库」的活先把它补齐 */
  var _allP = null;
  function withAllData(fn) {
    var need = false;
    for (var i = 0; i < lib.items.length; i++) {
      if (lib.items[i].mode !== "read" && !lib.items[i].data) { need = true; break; }
    }
    if (!need) { fn(); return; }
    if (!_allP) {
      _allP = ensureAllData().catch(function () {}).then(function () {
        setTimeout(function () { _allP = null; }, 0);
      });
    }
    _allP.then(function () { fn(); });
  }

  /* 空闲时悄悄把正文读进内存：之后错因统计、导出、备份都不用再等 */
  function warmAllData() {
    setTimeout(function () { ensureAllData().catch(function () {}); }, 2500);
  }

  var _libReady = null;

  function doBackup() {
    var go = function () {
      try { persist(); flushLib(); } catch (e) {}
      ensureAllData().then(function () {
        writeBackup();
        return null;
      });
    };
    /* 库还没加载完就点了备份：等它读完，别导出一个空的 */
    if (_libReady) _libReady.then(go).catch(go);
    else go();
  }

  function writeBackup() {
    /* 回收站里的也一起带上，换设备时删错的还能捞回来 */
    var jobs = (lib.trash || []).map(function (x) {
      return kvGet(trashKey(x.id))
        .then(function (d) { return { meta: x, data: d || null }; })
        .catch(function () { return { meta: x, data: null }; });
    });
    Promise.all(jobs).then(function (tr) {
      var payload = {
        app: "cuoti", kind: "backup", at: Date.now(),
        lib: {
          items: (lib.items || []).map(function (e) {
            return { id: e.id, mode: e.mode, title: e.title || "", updated: e.updated || 0, data: e.data || null };
          }),
          causes: lib.causes || null,
          grid: lib.grid || null,
          papers: lib.papers || null,
          paperCur: lib.paperCur || "",
          trash: tr
        }
      };
      var raw = JSON.stringify(payload);
      var name = "错题本备份-" + stampNow() + ".json";
      var gz = canGz() && typeof Response === "function" && typeof Blob !== "undefined" && typeof CompressionStream === "function";
      var make = gz
        ? gzBytes(raw).then(function (b) { return { blob: b, name: name + ".gz" }; })
        : Promise.resolve({ blob: new Blob([raw], { type: "application/json" }), name: name });
      make.then(function (r) { saveBackup(r.blob, r.name, raw.length); });
    });
  }

  function saveBackup(blob, name, origin) {
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.style.display = "none";
    /* 点这个假链接会冒泡到 document，把设置面板一起关掉，这里挡住 */
    a.addEventListener("click", function (ev) { ev.stopPropagation(); });
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); if (a.parentNode) a.remove(); }, 4000);
    toast("备份已下载：" + name, 2600);
    setTimeout(refreshStore, 1200);
  }

  function readBackup(file) {
    return file.arrayBuffer().then(function (buf) {
      var u8 = new Uint8Array(buf);
      var isGz = u8.length > 2 && u8[0] === 0x1f && u8[1] === 0x8b;
      if (!isGz) return new TextDecoder().decode(u8);
      var ds = new DecompressionStream("gzip");
      var w = ds.writable.getWriter();
      w.write(u8);
      w.close();
      return new Response(ds.readable).arrayBuffer().then(function (b) {
        return new TextDecoder().decode(b);
      });
    });
  }

  function doRestore(file) {
    if (!file) return;
    readBackup(file).then(function (text) {
      var o = null;
      try { o = JSON.parse(text); } catch (e) {}
      var src = o && o.lib && o.lib.items ? o.lib : (o && o.items ? o : null);
      if (!src || !src.items || !src.items.length) {
        alert("这个文件里没有错题。\n选的是「错题本备份-日期.json」吗？");
        return;
      }
      var have = {};
      (lib.items || []).forEach(function (x) { if (x && x.id) have[x.id] = 1; });
      var add = 0, skip = 0, bad = 0, jobs = [];
      src.items.forEach(function (x) {
        if (!x || !x.id) { bad++; return; }
        if (have[x.id]) { skip++; return; }
        have[x.id] = 1;
        var data = null;
        try { data = normalizeData(x.data, x.mode); } catch (e) { data = null; }
        /* 结构坏了会归一成一堆空卡，这种别往库里塞，不然恢复完多出一串空题 */
        if (!data || !data.cards || !data.cards.length) { bad++; return; }
        var hasThing = data.cards.some(function (c) { return !cardIsEmpty(c); });
        if (!hasThing) { bad++; return; }
        var e = { id: x.id, mode: x.mode === "read" ? "read" : "math", title: x.title || "",
          updated: x.updated || 0, tag: libHead(data), pc: data.cards.length, data: data };
        lib.items.unshift(e);
        jobs.push(kvSet(itemKey(e.id), e.data).catch(function () {}));
        add++;
      });
      var czAdd = false;
      if (src.causes && src.causes.length && (!lib.causes || !lib.causes.length)) {
        lib.causes = src.causes;
        czAdd = true;
      }
      /* 错因矩阵：本机还是空的才用备份里的，别把这边填过的冲掉 */
      var gridAdd = false;
      if (src.papers && src.papers.length && !(lib.papers && lib.papers.length)) {
        lib.papers = src.papers.slice();
        lib.paperCur = src.paperCur || lib.papers[0] || "";
        if (src.grid) lib.grid = src.grid;
        gridAdd = true;
      }
      /* 回收站：按 id 去重后补进来 */
      var trAdd = 0;
      if (src.trash && src.trash.length) {
        var hadTr = {};
        (lib.trash || []).forEach(function (x) { hadTr[x.id] = 1; });
        src.trash.forEach(function (x) {
          if (!x || !x.meta || !x.meta.id || hadTr[x.meta.id]) return;
          hadTr[x.meta.id] = 1;
          trashList().push(x.meta);
          if (x.data) kvSet(trashKey(x.meta.id), x.data).catch(function () {});
          trAdd++;
        });
      }
      lib.items.sort(function (a, b) { return (b.updated || 0) - (a.updated || 0); });
      Promise.all(jobs).then(function () {
        saveLib(true);
        renderLib();
        updateCzCount();
        refreshStore();
        var msg = add ? "恢复完成：新增 " + add + " 道" : "没新增题目";
        if (skip) msg += "，已有 " + skip + " 道跳过";
        if (bad) msg += "，" + bad + " 条读不出来已忽略";
        if (!add && !skip && bad) msg = "这个文件里的题都读不出来，可能坏了或者不是错题本的备份。";
        var extra2 = [];
        if (czAdd) extra2.push("错因库");
        if (gridAdd) extra2.push("错因表");
        if (trAdd) extra2.push("回收站 " + trAdd + " 条");
        alert(msg + (extra2.length ? "。" + extra2.join("、") + "也一起恢复了。" : "。"));
      });
    }).catch(function () {
      alert("这个文件读不开。\n是不是选了被压过的 .gz 但浏览器不支持解压？换成 Chrome 内核的浏览器试试。");
    });
  }

  (function () {
    var up = document.getElementById("bkUp");
    var dn = document.getElementById("bkDown");
    var fl = document.getElementById("bkFile");
    if (up) up.addEventListener("click", doBackup);
    if (dn && fl) dn.addEventListener("click", function () { fl.value = ""; fl.click(); });
    if (fl) fl.addEventListener("change", function () { if (fl.files && fl.files[0]) doRestore(fl.files[0]); });
  })();

    /* ---------------- 启动 ---------------- */

  try { if (localStorage.getItem(MODE_STORE) === "read") MODE = "read"; } catch (e) {}
  applyModeChrome();

  loadLook();
  loadSplit();
  applySkin();
  applyTheme();
  buildSetUI();
  buildLookUI();
  applyLook();

  /* 不设账户也不登录：打开就是本机那一份 */
  loadAccounts().then(function () {
    updateAccUI();
    return enterApp("本机");
  }).catch(function () {
    return enterApp("本机");
  }).then(function () {
    requestPersist();
    refreshStore();
    window.CUOTI_LIB = lib;
    window.CUOTI_OPEN = openEntry;
    window.CUOTI_DEL = delEntry;
  });

