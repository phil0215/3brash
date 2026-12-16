  /* ---------------- 图片 ---------------- */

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
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return c.toDataURL("image/jpeg", JPEG_Q);
  }

  function readFile(file) {
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\//.test(file.type)) return reject(new Error("not image"));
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

  function addFiles(slotKey, files) {
    if (!slotKey) return;
    var parts = slotKey.split(":");
    var card = findCard(parts[0]);
    if (!card) return;
    var key = parts[1];

    var list = Array.prototype.slice.call(files || []).filter(function (f) {
      return /^image\//.test(f.type);
    });
    if (!list.length) return;

    var limit = FORM.maxImages || 3;
    var room = limit - card.images[key].length;
    if (room <= 0) { say("这一格最多贴 " + limit + " 张图"); return; }
    list = list.slice(0, room);

    Promise.all(list.map(readFile)).then(function (urls) {
      card.images[key] = card.images[key].concat(urls.filter(Boolean));
      renderThumbs(slotKey);
      save();
    }).catch(function () {
      say("有张图读不出来，换一张试试");
    });
  }

  function removeImage(slotKey, i) {
    var parts = slotKey.split(":");
    var card = findCard(parts[0]);
    if (!card) return;
    card.images[parts[1]].splice(i, 1);
    if (!card.images[parts[1]].length && card.ink) {
      delete card.ink["i:" + slotKey];
      var sl = document.querySelector('.slot[data-slot="' + slotKey + '"]');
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
    var parts = slotKey.split(":");
    var card = findCard(parts[0]);
    if (!card) return;
    var list = card.images[parts[1]] || [];

    slot.classList.toggle("has", list.length > 0);
    slot.classList.toggle("multi", list.length > 1);

    var acts = slot.querySelector(".slot-acts");
    if (!acts) {
      acts = document.createElement("span");
      acts.className = "slot-acts";
      acts.setAttribute("role", "group");
      acts.setAttribute("aria-label", "图片操作");
      var oldPlus = slot.querySelector(".slot-plus");
      var oldPen = slot.querySelector(".slot-pen");
      if (oldPlus) acts.appendChild(oldPlus);
      if (oldPen) acts.appendChild(oldPen);
      slot.appendChild(acts);
    }
    /* 单图时裁切/删除挂进右上角统一工具栏；重绘前先清掉旧的，免得越叠越多 */
    Array.prototype.slice.call(acts.querySelectorAll(".thumb-crop,.thumb-del")).forEach(function (x) { x.remove(); });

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

    var limit = FORM.maxImages || 3;
    var plus = slot.querySelector(".slot-plus");
    if (plus) plus.hidden = !(list.length && list.length < limit);
  }
