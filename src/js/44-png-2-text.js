  /* 图片内联 + 纸上文字按行抽取（PDF 文字层用）（拆分自原文件，顺序由文件名决定，别改名） */
  /* 把 blob: 图片换成 data:，否则 SVG 画布里读不到（跨源被拦） */
  function inlineImages(root) {
    var imgs = Array.prototype.slice.call(root.querySelectorAll("img"));
    return Promise.all(imgs.map(function (im) {
      var src = im.getAttribute("src") || "";
      if (!/^blob:/.test(src)) return Promise.resolve();
      return fetch(src)
        .then(function (r) { return r.blob(); })
        .then(function (bl) {
          return new Promise(function (res) {
            var fr = new FileReader();
            fr.onload = function () { im.setAttribute("src", fr.result); res(); };
            fr.onerror = function () { res(); };
            fr.readAsDataURL(bl);
          });
        })
        .catch(function () {});
    }));
  }

  function everyCardBlank() {
    if (!state.cards.length) return true;
    for (var i = 0; i < state.cards.length; i++) {
      if (!cardIsBlank(state.cards[i])) return false;
    }
    return true;
  }

  function collectPages(builder, natural) {
    /* PDF 要整张 A4（卡片撑开、答案贴底）；PNG / 长图按内容裁高，别留白 */
    if (natural !== undefined) naturalLayout = !!natural;
    var fx = document.documentElement.getAttribute("data-page-box") === "fixed";
    if (fx) naturalLayout = true;
    if (builder) builder();
    else buildPrint(naturalLayout);
    var root = document.getElementById("print-root");
    if (fx) {
      naturalLayout = true;
      var d0 = root.firstElementChild;
      if (d0 && d0.classList && d0.classList.contains("doc")) d0.classList.add("natural");
    }
    root.classList.toggle("natural", !!naturalLayout);
    root.classList.add("measuring");

    return inlineImages(root).then(function () {
      var imgs = Array.prototype.slice.call(root.querySelectorAll("img"));
      var waits = imgs.map(function (im) {
        if (im.complete && im.naturalWidth) return Promise.resolve();
        return new Promise(function (r) { im.onload = r; im.onerror = r; });
      });
      return Promise.all(waits);
    }).then(function () {
      var sheets = Array.prototype.slice.call(root.querySelectorAll(".sheet"));
      var fixedH = 0;
      try { fixedH = window.__CUOTI_FIT_PRINT ? window.__CUOTI_FIT_PRINT(root) : 0; } catch (e) { fixedH = 0; }
      var pages = sheets.map(function (sh) {
        if (fixedH > 0) return { node: sh, h: fixedH };
        var raw = sh.getBoundingClientRect().height;
        if (naturalLayout) {
          var cols = sh.querySelectorAll(".col");
          var mh = 0;
          Array.prototype.forEach.call(cols, function (c) {
            mh = Math.max(mh, c.getBoundingClientRect().height);
          });
          raw = Math.max(mh, raw);
          /* 只按内容裁：别再参考整张纸的高度，否则底下会白一大截 */
          var h = Math.max(Math.ceil(mh) + 40, 440);
          /* 阅读的空模板给整张纸方便打印；已经有内容的按内容裁高，别留一截空白 */
          if (MODE === "read" && everyCardBlank()) h = Math.max(h, A4H - PAD * 2);
          return { node: sh, h: h };
        }
        /* 非裁高：整张 A4，但别超过一页 */
        /* 以前这里把高度硬拉到 A4（Math.max(..., A4H)），内容只有半页也铺成整页，
           纸上于是永远空下半截。现在按内容走，短就短一页，和屏幕一致。 */
        return { node: sh, h: Math.ceil(Math.max(Math.min(raw, A4H - PAD * 2), 300)) };
      });
      /* 趁还在量尺状态（display 还开着）把字抠出来，之后打印根会被 display:none */
      pages.forEach(function (pg) {
        try { pg.lines = pdfLines(pg.node, EXPORT_W); } catch (eL) { pg.lines = []; }
      });
      root.classList.remove("measuring");
      return pages;
    });
  }

  /* 把纸上的字按「行」抠出来（坐标相对纸的左上角）。
     导出 PDF 时这些字会以不可见文字盖在图上，复制、搜索、朗读才有东西。 */
  function pdfLines(node, W) {
    var out = [];
    var base = node.getBoundingClientRect();
    if (!base.width) return out;
    var k = W / base.width;
    var walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, null, false);
    var n, guard = 0;
    while ((n = walker.nextNode()) && guard++ < 5000) {
      var t = n.nodeValue;
      if (!t || !/[^\s]/.test(t)) continue;
      var par = n.parentElement;
      if (!par) continue;
      var cs = getComputedStyle(par);
      if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) === 0) continue;
      var fs = parseFloat(cs.fontSize) || 12;
      var row = null;
      var flush = function () {
        if (!row) return;
        var txt = row.buf.join("").replace(/\s+/g, " ").trim();
        if (txt) out.push({ x: row.x, y: row.y, s: row.s, t: txt });
        row = null;
      };
      for (var i = 0; i < t.length; i++) {
        var ch = t.charAt(i);
        if (!ch.trim()) { if (row) row.buf.push(" "); continue; }
        var rg = document.createRange();
        rg.setStart(n, i);
        rg.setEnd(n, i + 1);
        var rc = rg.getBoundingClientRect();
        if (!rc || (!rc.width && !rc.height)) continue;
        var x = (rc.left - base.left) * k;
        var y = (rc.top - base.top) * k;
        if (!row || Math.abs(y - row.y) > fs * 0.6) {
          flush();
          row = { x: x, y: y, s: fs * k, buf: [] };
        }
        if (x < row.x) row.x = x;
        row.buf.push(ch);
      }
      flush();
    }
    return out;
  }

  function rasterize(page, css, scale) {
    var W = EXPORT_W;
    var H = Math.ceil(page.h + PAD * 2);

    /* 必须序列化成合法 XML：<br> 之类的空标签在 SVG 里不能单写 */
    var html = new XMLSerializer().serializeToString(page.node);

    var svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '">' +
      '<foreignObject x="0" y="0" width="' + W + '" height="' + H + '">' +
      '<div xmlns="http://www.w3.org/1999/xhtml" class="doc' +
      (naturalLayout ? " natural" : "") + (MODE === "read" ? " doc-read" : "") + '" style="width:' + W +
      'px;height:' + H + 'px;overflow:hidden;">' +
      "<style>" + css + "\n.doc{" + lookCss() + "}</style>" +
      html +
      "</div></foreignObject></svg>";

    /* 用 data: 而不是 blob:，blob 会让 canvas 被标记为污染、toBlob 失败 */
    var url = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);

    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () {
        var c = document.createElement("canvas");
        c.width = Math.round(W * scale);
        c.height = Math.round(H * scale);
        var ctx = c.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0, c.width, c.height);
        c._lines = page.lines || [];
        resolve(c);
      };
      img.onerror = function () { reject(new Error("页面渲染失败")); };
      img.src = url;
    });
  }

  function saveCanvas(canvas, name) {
    return new Promise(function (resolve) {
      canvas.toBlob(function (blob) {
        if (!blob) return resolve(false);
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); resolve(true); }, 1200);
      }, "image/png");
    });
  }

  var toastTimer = null;
  function toast(msg, ms, actLabel, actFn) {
    var el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    if (actLabel && typeof actFn === "function") {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "toast-act";
      b.textContent = actLabel;
      b.addEventListener("click", function () {
        el.hidden = true;
        actFn();
      });
      el.appendChild(b);
    }
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, ms || 2800);
  }
  window.CUOTI_TOAST = toast;
