  /* ---------------- 图片 ---------------- */

  function hasAlpha(img) {
    try {
      var p = document.createElement("canvas");
      p.width = 32; p.height = 32;
      var pc = p.getContext("2d");
      pc.drawImage(img, 0, 0, 32, 32);
      var d = pc.getImageData(0, 0, 32, 32).data;
      for (var i = 3; i < d.length; i += 4) if (d[i] < 250) return true;
    } catch (e) {}
    return false;
  }

  function compress(img) {
    var w = img.naturalWidth || img.width;
    var h = img.naturalHeight || img.height;
    var k = Math.min(1, MAX_SIDE / Math.max(w, h));
    w = Math.max(1, Math.round(w * k));
    h = Math.max(1, Math.round(h * k));

    var c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    var ctx = c.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    var keepAlpha = hasAlpha(img);
    if (!keepAlpha) {
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(img, 0, 0, w, h);
    return c.toDataURL(keepAlpha ? "image/png" : "image/jpeg", JPEG_Q);
  }

  /* 相册选出的照片在部分安卓/华为浏览器里 file.type 可能为空，不能只靠 MIME 判断 */
  function isImageLike(f) {
    if (!f) return false;
    if (/^image\//.test(f.type || "")) return true;
    return /\.(png|jpe?g|gif|webp|bmp|avif|heic|heif|ico|svg)$/i.test(f.name || "");
  }

  function readFile(file) {
    return new Promise(function (resolve, reject) {
      if (!isImageLike(file)) return reject(new Error("not image"));
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        try { resolve(compress(img)); } catch (e) { reject(e); }
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error("load failed"));
      };
      img.src = url;
    });
  }

  /* 找到槽位节点（data-slot 里有冒号，走属性比对稳一点） */
  function slotElOf(slotKey) {
    if (!slotKey) return null;
    var nodes = document.querySelectorAll(".slot[data-slot]");
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].getAttribute("data-slot") === slotKey) return nodes[i];
    }
    return null;
  }

  function slotHasImage(slotKey) {
    if (!slotKey) return false;
    var p = String(slotKey).split(":");
    var c = findCard(p[0]);
    return !!(c && c.images && Array.isArray(c.images[p[1]]) && c.images[p[1]].length);
  }

  /* 粘贴图片只认「眼前刚点过的那个空格」；跨卡片、跨页面留下的旧槽位一律作废 */
  function slotPasteReady() {
    if (!activeSlot) return null;
    var parts = String(activeSlot).split(":");
    var card = findCard(parts[0]);
    if (!card || !parts[1]) return null;
    if (!card.images) card.images = {};
    if (!Array.isArray(card.images[parts[1]])) card.images[parts[1]] = [];
    if (card.images[parts[1]].length) return null;
    var el = slotElOf(activeSlot);
    if (!el || !el.getClientRects || !el.getClientRects().length) return null;
    return activeSlot;
  }

  function addFiles(slotKey, files) {
    if (!slotKey) return;
    var parts = String(slotKey).split(":");
    var card = findCard(parts[0]);
    if (!card) return;
    var key = parts[1];
    if (!key || imgKeys().indexOf(key) < 0) return;
    if (!card.images) card.images = {};
    if (!Array.isArray(card.images[key])) card.images[key] = [];

    var list = Array.prototype.slice.call(files || []).filter(isImageLike);
    if (!list.length) return;

    /* 一格只放一张：多选或拖多张只取第一张，绝不把别的题的图堆进同一格 */
    if (card.images[key].length) {
      toast("这一格已经有图了，要换图先点 × 删掉原来的");
      return;
    }
    if (list.length > 1) toast("一次只能贴一张图，已放第一张");
    var file = list[0];

    readFile(file).then(function (url) {
      var now = findCard(parts[0]);
      if (!now || !url) return;
      if (!now.images) now.images = {};
      if (!Array.isArray(now.images[key])) now.images[key] = [];
      /* 读图是异步的：期间要是这张卡已删除/槽里已有图，就不能再写进去 */
      if (now.images[key].length) {
        toast("这一格已经有图了，要换图先点 × 删掉原来的");
        return;
      }
      now.images[key] = [url];
      renderThumbs(parts[0] + ":" + key);
      save();
    }).catch(function () {
      toast("有张图读不出来，换一张试试");
    });
  }

  function removeImage(slotKey, i) {
    var parts = String(slotKey).split(":");
    var card = findCard(parts[0]);
    if (!card || !card.images || !Array.isArray(card.images[parts[1]])) return;
    var arr = card.images[parts[1]];
    if (!(i >= 0 && i < arr.length)) return;
    arr.splice(i, 1);
    if (!arr.length && card.ink) {
      delete card.ink["i:" + slotKey];
      var sl = slotElOf(slotKey);
      if (sl) {
        sl.classList.remove("pen");
        var pb = sl.querySelector(".slot-pen");
        if (pb) pb.classList.remove("on");
        var cv = sl.querySelector("canvas.img-ink");
        if (cv) { var cc = cv.getContext("2d"); cc.clearRect(0, 0, cv.width, cv.height); }
      }
    }
    renderThumbs(slotKey);
    save();
  }

  function renderThumbs(slotKey, root) {
    var slot = (root || document).querySelector('[data-slot="' + slotKey + '"]');
    if (!slot) return;
    var parts = String(slotKey).split(":");
    var card = findCard(parts[0]);
    if (!card) return;
    var list = (card.images && Array.isArray(card.images[parts[1]])) ? card.images[parts[1]] : [];
    if (list.length > 1) list = [];

    slot.classList.toggle("has", list.length > 0);
    slot.classList.toggle("multi", list.length > 1);

    var acts = slot.querySelector(".slot-acts");
    if (!acts) {
      acts = document.createElement("span");
      acts.className = "slot-acts";
      acts.setAttribute("role", "group");
      acts.setAttribute("aria-label", "图片操作");
      var oldPen = slot.querySelector(".slot-pen");
      if (oldPen) acts.appendChild(oldPen);
      slot.appendChild(acts);
    }
    /* 单图时裁切/删除挂进右上角统一工具栏；重绘前先清掉旧的，免得越叠越多 */
    Array.prototype.slice.call(acts.querySelectorAll(".thumb-crop,.thumb-del")).forEach(function (x) { x.remove(); });
    Array.prototype.slice.call(slot.querySelectorAll(".slot-plus")).forEach(function (x) { x.remove(); });

    var box = slot.querySelector(".thumbs");
    if (!box) return;
    box.innerHTML = "";

    list.forEach(function (src, i) {
      var t = document.createElement("div");
      t.className = "thumb";

      var img = document.createElement("img");
      /* 一次导十几页的时候卡片会有几十张大图，不让浏览器一口气全解码 */
      img.loading = "lazy";
      img.decoding = "async";
      img.src = src;
      img.alt = "";
      img.title = "\u70b9\u4e00\u4e0b\u770b\u5927\u56fe";
      img.addEventListener("click", function (ev) {
        ev.stopPropagation();
        openViewer(src);
      });

      var del = document.createElement("button");
      del.type = "button";
      del.className = "thumb-del";
      del.title = "删除这张图";
      del.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
      del.setAttribute("aria-label", "删除这张图");
      del.setAttribute("data-card", card.id);
      del.setAttribute("data-slot", parts[1]);
      del.setAttribute("data-i", String(i));

      var cropBtn = document.createElement("button");
      cropBtn.type = "button";
      cropBtn.className = "thumb-crop";
      cropBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' +
        '<path d="M6 3v13a2 2 0 0 0 2 2h13M3 6h13a2 2 0 0 1 2 2v13" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      cropBtn.title = "裁掉多余的部分";
      cropBtn.setAttribute("aria-label", "裁切这张图");
      cropBtn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        openCrop(src, card.id, parts[1], i);
      });

      t.appendChild(img);
      if (list.length === 1) {
        acts.appendChild(cropBtn);
        acts.appendChild(del);
      } else {
        var tacts = document.createElement("span");
        tacts.className = "thumb-acts";
        tacts.appendChild(cropBtn);
        tacts.appendChild(del);
        t.appendChild(tacts);
      }
      box.appendChild(t);
    });
  }
