  /* ---------------- 仓库：存多份错题 ---------------- */

  var lib = { items: [] };
  var CURID = null;
  var dirty = false;
  var libTab = "read";

  function libKey() { return "lib:" + (CUR_ACC || "local"); }
  function idxKey() { return "idx:" + (CUR_ACC || "local"); }
  function itemKey(id) { return "item:" + id; }

  /* 索引里只放能列表显示的东西；正文按题另存一条，打开哪道读哪道 */
  function metaOf(e) {
    return {
      id: e.id, mode: e.mode, title: e.title || "", updated: e.updated || 0,
      tag: e.tag || "", pc: e.pc || 0,
      /* 页面关得快时 persist 可能没跑到，索引里的 peek 还是旧的；
         手上正好有正文就现算一份 */
      peek: e.peek || (e.data && window.CUOTI_PEEK ? window.CUOTI_PEEK(e.data) : ""),
      /* 少了这一行，刷新之后题就不在文件夹里了（索引里没存归属） */
      folder: e.folder || "",
      /* 列表左边那张小图。它不属于正文，按题另存会多读一次 IndexedDB；
         一张 1.5KB，一百道也就 150KB，直接跟着索引走 */
      thumb: e.thumb || ""
    };
  }

  function allLibKeys() {
    return idbOpen().then(function (db) {
      return new Promise(function (res) {
        var r = db.transaction("kv", "readonly").objectStore("kv").getAllKeys();
        r.onsuccess = function () { res(r.result || []); };
        r.onerror = function () { res([]); };
      });
    }).catch(function () { return []; });
  }

  /* 以前是按账户名存的（lib:小李 …），现在只留一份本机。
     老的坑：只认「题多不多」，导致只有错因库、还没写题的那份被当成空的丢掉 */
  function mergeItems(a, b) {
    var out = [], seen = {};
    (a || []).concat(b || []).forEach(function (x) {
      if (!x || !x.id || seen[x.id]) return;
      seen[x.id] = 1;
      out.push(x);
    });
    return out;
  }

  function adoptOldLib(mine) {
    var keep = mine && mine.items ? mine.items : [];
    var keepCz = mine && mine.causes ? mine.causes : null;
    var put = function (items, cz) {
      lib = { items: items, causes: cz || keepCz || null };
    };
    return allLibKeys().then(function (keys) {
      var cand = keys.filter(function (k) {
        return typeof k === "string" && k.indexOf("lib:") === 0 && k !== libKey();
      });
      if (!cand.length) { put(keep); return; }
      return Promise.all(cand.map(function (k) { return kvGet(k); })).then(function (arr) {
        var items = keep, cz = keepCz;
        arr.forEach(function (v) {
          if (!v) return;
          items = mergeItems(items, v.items);
          if (!cz && v.causes && v.causes.length) cz = v.causes;
        });
        put(items, cz);
      });
    }).catch(function () { put(keep); });
  }

  function loadLib() {
    return kvGet(idxKey()).then(function (ix) {
      /* 索引里有东西才算数：空索引是上一次「空库加载」留下的，不能因为它漏掉老数据 */
      /* 回收站里还有东西也得算数：仓库清空了不代表回收站也空 */
      if (ix && ix.items && (ix.items.length || (ix.causes && ix.causes.length) ||
          (ix.trash && ix.trash.length))) {
        lib = {
          items: ix.items.slice(), causes: ix.causes || null,
          trash: ix.trash || [], grid: ix.grid || null,
          papers: ix.papers || null, paperCur: ix.paperCur || ""
        };
        return;
      }
      /* 老格式：整个库压在一条记录里。读出来拆成「索引 + 每题一条」 */
      return kvGet(libKey()).then(function (o) {
        var mine = (o && o.items) ? o : null;
        return adoptOldLib(mine).then(function () {
          return splitLegacy();
        });
      });
    }).catch(function () {
      lib = { items: [] };
    }).then(function () {
      if (!lib) lib = { items: [] };
      if (!lib.items) lib.items = [];
      /* 更早的版本只留了一份草稿，也搬进来，别丢 */
      if (!lib.items.length) {
        var legacy = [
          { m: "read", k: STORE_READ, t: "上次的阅读" },
          { m: "math", k: STORE, t: "上次的数学" }
        ];
        for (var i = 0; i < legacy.length; i++) {
          try {
            var r = localStorage.getItem(legacy[i].k);
            if (!r) continue;
            var d = JSON.parse(r);
            if (!hasContent(d)) continue;
            var id = uid();
            lib.items.push({ id: id, mode: legacy[i].m, title: legacy[i].t, updated: Date.now(),
              tag: "", pc: (d.cards || []).length, data: d });
          } catch (e) {}
        }
      }
      warmAllData();
      pruneEmptyLib();
      return lib;
    });
  }

  /* 清掉以前留下的空文件：点一下就自动建档那会儿，仓库里堆了一堆「未命名」。
     只删「没有标题、正文也是空的」那几条，有字有图有笔迹的一律不动。 */
  function pruneEmptyLib() {
    var list = (lib.items || []).slice();
    var gone = 0;
    var one = function (e) {
      if (!e || !e.id || e.id === CURID) return Promise.resolve();
      if (e.title) return Promise.resolve();
      /* 读失败就当作「不确定」，一个字都不动；读出来是 undefined 才是真没正文 */
      var check = e.data ? Promise.resolve(e.data)
        : kvGet(itemKey(e.id)).then(function (d) { return d; }, function () { return "ERR"; });
      return check.then(function (d) {
        if (d === "ERR") return;
        if (hasContent(d, e.mode)) return;
        lib.items = lib.items.filter(function (x) { return x.id !== e.id; });
        if (e.data) delete e.data;
        kvDel(itemKey(e.id)).catch(function () {});
        gone++;
      });
    };
    var chain = Promise.resolve();
    list.forEach(function (e) { chain = chain.then(function () { return one(e); }); });
    chain.then(function () {
      /* 回收站里那些「未命名 · 1 张」也是同一批垃圾，一并清掉 */
      var trs = (lib.trash || []).slice();
      var tchain = Promise.resolve();
      trs.forEach(function (t) {
        tchain = tchain.then(function () {
          return kvGet(trashKey(t.id)).then(function (d) { return d; }, function () { return "ERR"; })
            .then(function (d) {
              if (d === "ERR") return;
              if (hasContent(d, t.mode)) return;
              lib.trash = trashList().filter(function (x) { return x.id !== t.id; });
              kvDel(trashKey(t.id)).catch(function () {});
              gone++;
            });
        });
      });
      return tchain;
    }).then(function () {
      if (!gone) return;
      saveLib(true);
      if (typeof renderHomeStats === "function") { try { renderHomeStats(); } catch (er) {} }
      if (typeof renderLib === "function" && libPanel && !libPanel.hidden) { try { renderLib(); } catch (er) {} }
      if (typeof toast === "function") toast("清掉了 " + gone + " 道空错题（没写东西的不进回收站）", 4200);
    }).catch(function () {});
  }

  /* 把老的单条库拆成逐题存储：正文进 item:<id>，剩下的写索引 */
  function splitLegacy() {
    var items = lib.items || [];
    var jobs = [];
    for (var i = 0; i < items.length; i++) {
      var e = items[i];
      if (!e || !e.id) continue;
      e.tag = e.data ? libHead(e.data) : (e.tag || "");
      e.pc = e.data && e.data.cards ? e.data.cards.length : (e.pc || 0);
      if (e.data) jobs.push(kvSet(itemKey(e.id), e.data));
    }
    if (!items.length) return Promise.resolve();
    return Promise.all(jobs).then(function () {
      saveLib(true);
      /* 老的整库记录留着没用，删掉省空间 */
      return kvDel(libKey()).catch(function () {});
    });
  }

  var _saveT = null;
  var _saveQ = false;
  var _itT = null;
  var _itId = null;

  /* 写的是索引（几百字节一条），不碰正文 */
  function writeLib() {
    _saveT = null;
    _saveQ = false;
    var ix = {
      items: lib.items.map(metaOf), causes: lib.causes || null,
      trash: lib.trash || null, grid: lib.grid || null,
      papers: lib.papers || null, paperCur: lib.paperCur || ""
    };
    kvSet(idxKey(), ix).catch(function (e) {
      if (!warnedQuota) {
        warnedQuota = true;
        say("本机存储写不进去了，新的内容可能没保存。\n先在设置里「备份到文件」，再删掉几道旧的。");
      }
    });
  }

  function saveLib(now) {
    if (libCount) libCount.textContent = lib.items.length ? lib.items.length + " 道" : "还空着";
    if (now) { clearTimeout(_saveT); writeLib(); return; }
    if (_saveT) { _saveQ = true; return; }
    _saveT = setTimeout(writeLib, 550);
  }

  /* 真正把某一道正文写进 IndexedDB；索引摘要和首页缩略图顺带更新 */
  function writeItemEntry(e) {
    if (!e || !e.data) return;
    e.peek = window.CUOTI_PEEK ? window.CUOTI_PEEK(e.data) : e.peek;
    e.tag = typeof libHead === "function" ? libHead(e.data) : e.tag;
    kvSet(itemKey(e.id), e.data).catch(function () {});
    if (window.CUOTI_THUMB) try { window.CUOTI_THUMB(e, saveLib); } catch (_e) {}
  }

  /* 当前这一道的正文：只写它自己。
     换题时如果上一道还在 420ms 防抖里，先把上一道写掉再挂新 id；
     以前直接覆盖 _itId，上一道刚贴的图/刚打的字没进 IndexedDB 就没了 */
  function queueItem(id) {
    if (_itT && _itId !== id) {
      clearTimeout(_itT);
      _itT = null;
      var prev = _itId ? entryOf(_itId) : null;
      if (prev && prev.data) writeItemEntry(prev);
    }
    _itId = id;
    if (_itT) return;
    _itT = setTimeout(function () {
      _itT = null;
      var e = entryOf(_itId);
      if (!e || !e.data) return;
      writeItemEntry(e);
      /* 索引里那句摘要也得跟着更新，不然首页永远显示上一次的样子 */
      saveLib();
    }, 420);
  }

  function flushItem() {
    if (_itT) { clearTimeout(_itT); _itT = null; }
    var e = _itId ? entryOf(_itId) : null;
    if (e && e.data) writeItemEntry(e);
  }

  function flushLib() {
    flushItem();
    if (_saveT) { clearTimeout(_saveT); writeLib(); }
    else if (_saveQ) writeLib();
  }

  window.addEventListener("pagehide", flushLib);
  window.addEventListener("beforeunload", flushLib);
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden") flushLib();
  });

  function entryOf(id) {
    for (var i = 0; i < lib.items.length; i++) if (lib.items[i].id === id) return lib.items[i];
    return null;
  }

  function curEntry() { return CURID ? entryOf(CURID) : null; }

  /* 把当前 state 写回它那一份；还没有就现开一份 */
  /* 万一某个操作抛错，至少别把用户正在写的东西丢了，也别让页面像死了一样 */
  var _errShown = 0;
  window.addEventListener("error", function () {
    try { if (typeof persist === "function") persist(); } catch (e) {}
    if (_errShown++ < 2 && typeof toast === "function") {
      toast("刚才那一步没走完，写的东西已经存下了");
    }
  });
  window.addEventListener("unhandledrejection", function () {
    try { if (typeof persist === "function") persist(); } catch (e) {}
  });

/* 改过还没落盘就关标签页，浏览器会问一句 —— 这一句能救回一整道题 */
window.addEventListener("beforeunload", function (e) {
  try {
    if (!dirty) return;
    if (document.body.classList.contains("at-home")) return;
    e.preventDefault();
    e.returnValue = "";
  } catch (err) {}
});

  /* 首页移动 / 删文件夹之后要让索引落盘，这里给外面一个入口 */
  window.CUOTI_SAVE = function () { try { saveLib(true); } catch (e) {} };
