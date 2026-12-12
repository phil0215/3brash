  /* ---------------- 本机数据库（IndexedDB，比 localStorage 大得多） ---------------- */

  var IDB_NAME = "cuoti";
  var IDB_VER = 1;
  var _db = null;

  function idbOpen() {
    if (_db) return Promise.resolve(_db);
    return new Promise(function (res, rej) {
      if (!window.indexedDB) { rej(new Error("no-idb")); return; }
      var r = indexedDB.open(IDB_NAME, IDB_VER);
      r.onupgradeneeded = function () {
        var db = r.result;
        if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
      };
      r.onsuccess = function () { _db = r.result; res(_db); };
      r.onerror = function () { rej(r.error || new Error("idb")); };
    });
  }

  function kvDel(k) {
    return idbOpen().then(function (db) {
      return new Promise(function (res) {
        var q = db.transaction("kv", "readwrite").objectStore("kv").delete(k);
        q.onsuccess = function () { res(true); };
        q.onerror = function () { res(false); };
      });
    });
  }

  function kvGet(k) {
    return idbOpen().then(function (db) {
      return new Promise(function (res, rej) {
        var q = db.transaction("kv", "readonly").objectStore("kv").get(k);
        q.onsuccess = function () { res(q.result); };
        q.onerror = function () { rej(q.error); };
      });
    }).then(function (v) {
      if (!v || v.t !== GZ_TAG || !v.b) return v;
      return v.b.arrayBuffer().then(function (buf) {
        var ds = new DecompressionStream("gzip");
        var w = ds.writable.getWriter();
        w.write(new Uint8Array(buf));
        w.close();
        return new Response(ds.readable).arrayBuffer();
      }).then(function (buf) {
        return JSON.parse(new TextDecoder().decode(buf));
      });
    });
  }

  /* 大对象（错题库、备份）压缩后存成 Blob：base64 图片压得掉两三成，
     存储层透明处理，上层拿到的还是原对象 */
  var GZ_MIN = 24000;
  var GZ_TAG = "__gzblob";

  function canGz() {
    return typeof CompressionStream === "function" && typeof DecompressionStream === "function";
  }
  function gzBytes(str) {
    var cs = new CompressionStream("gzip");
    var w = cs.writable.getWriter();
    w.write(new TextEncoder().encode(str));
    w.close();
    return new Response(cs.readable).arrayBuffer().then(function (buf) { return new Blob([buf]); });
  }
  function kvSet(k, v) {
    return idbOpen().then(function (db) {
      var write = function (val) {
        return new Promise(function (res, rej) {
          var q = db.transaction("kv", "readwrite").objectStore("kv").put(val, k);
          q.onsuccess = function () { res(true); };
          q.onerror = function () { rej(q.error); };
        });
      };
      if (!canGz() || !window.Blob || typeof v !== "object" || v === null) return write(v);
      var json;
      try { json = JSON.stringify(v); } catch (e) { return write(v); }
      if (!json || json.length < GZ_MIN) return write(v);
      return gzBytes(json)
        .then(function (blob) { return write({ t: GZ_TAG, n: json.length, b: blob }); })
        .catch(function () { return write(v); });
    });
  }


