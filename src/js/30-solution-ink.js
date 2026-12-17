  /* ---------------- 解法手写 ---------------- */

  function inkPaint(cv, src) {
    if (!src) { var c0 = cv.getContext("2d"); c0.clearRect(0, 0, cv.width, cv.height); return; }
    var img = new Image();
    img.onload = function () {
      var ctx = cv.getContext("2d");
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.drawImage(img, 0, 0, cv.width, cv.height);
    };
    img.src = src;
  }

  function inkResize(cv, src) {
    var host = cv.parentElement;
    if (!host) return;
    var w = host.clientWidth, h = host.clientHeight;
    if (w < 2 || h < 2) return;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var nw = Math.max(1, Math.round(w * dpr));
    var nh = Math.max(1, Math.round(h * dpr));
    if (cv.width === nw && cv.height === nh) return;
    cv.width = nw; cv.height = nh;
    inkPaint(cv, src);
  }

  /* 解法栏手写：中点二次贝塞尔 + 速度变粗细，写出来是笔不是折线 */
  var INK_COLOR = "#23324d";
  var INK_W = { 1: 0.72, 2: 1, 3: 1.42 };

  function initInk(root) {
    var list = (root || pages).querySelectorAll("canvas.ink-layer");
    Array.prototype.forEach.call(list, function (cv) {
      var key = cv.getAttribute("data-ink") || "";
      var i = key.lastIndexOf(":");
      var card = findCard(key.slice(0, i));
      var which = key.slice(i + 1);
      if (!card) return;
      card.ink = card.ink || {};

      inkResize(cv, card.ink[which]);

      if (cv._inkBound) return;
      cv._inkBound = true;

      var drawing = false, last = null, mid = null, lastT = 0, base = 2.6, ctx = null;

      function pos(ev) {
        var r = cv.getBoundingClientRect();
        return {
          x: (ev.clientX - r.left) * (cv.width / Math.max(1, r.width)),
          y: (ev.clientY - r.top) * (cv.height / Math.max(1, r.height))
        };
      }

      function penColor() {
        return colorOf(card.inkColor || penDefaultColor());
      }

      /* 三支笔的差别：圆珠笔顺手就有粗细变化，钢笔一根细线到底，
         马克笔粗一点、压半透明，叠上去像真的荧光笔 */
      function penProfile() {
        var t = penType();
        if (t === "fountain") return { flat: true, k: 0.8, alpha: 1 };
        if (t === "marker") return { flat: true, k: 2.2, alpha: 0.72 };
        return { flat: false, k: 1, alpha: 1 };
      }

      /* 橡皮：把画过的像素抹成透明，不是整块清掉 */
      function eraserW() {
        var dpr = cv.width / Math.max(1, cv.clientWidth);
        return Math.max(7, 12 * dpr);
      }
      function erasing() { return !!card.inkEraser; }

      function widthFor(ev, speed) {
        var dpr = cv.width / Math.max(1, cv.clientWidth);
        var pf = penProfile();
        var b = base * dpr * (INK_W[card.inkW || penDefaultW()] || 1) * pf.k;
        /* 压感笔优先用真实压力，手指/鼠标按速度模拟 */
        if (ev && ev.pointerType === "pen" && ev.pressure > 0 && ev.pressure < 1) {
          return b * (0.35 + ev.pressure * 1.05);
        }
        if (pf.flat) return b;
        return b * (1.14 - 0.44 * speed);
      }

      cv.addEventListener("pointerdown", function (ev) {
        var pane = cv.closest(".sol-pane");
        var paper = cv.closest("[data-paper]");
        var solCard = cv.closest(".c-sol");
        if (!paper && !(pane && pane.classList.contains("mode-ink")) &&
            !(solCard && solCard.classList.contains("mode-ink"))) return;
        ev.preventDefault();
        inkResize(cv, card.ink[which]);   /* 尺寸变了先对齐，别让旧笔迹错位 */
        try { cv.setPointerCapture(ev.pointerId); } catch (e) {}
        ctx = cv.getContext("2d");
        drawing = true;
        var p = pos(ev);
        last = p; mid = p;
        lastT = ev.timeStamp || performance.now();
        var er = erasing();
        ctx.globalCompositeOperation = er ? "destination-out" : "source-over";
        var w = er ? eraserW() : widthFor(ev, 0);
        ctx.globalAlpha = er ? 1 : penProfile().alpha;
        ctx.fillStyle = er ? "#000" : penColor();
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(0.7, w * 0.46), 0, Math.PI * 2);
        ctx.fill();
      });

      cv.addEventListener("pointermove", function (ev) {
        if (!drawing || !ctx) return;
        ev.preventDefault();
        var evs = (ev.getCoalescedEvents && ev.getCoalescedEvents().length) ? ev.getCoalescedEvents() : [ev];
        for (var k = 0; k < evs.length; k++) {
          var e2 = evs[k];
          var p = pos(e2);
          var dx = p.x - last.x, dy = p.y - last.y;
          var d = Math.sqrt(dx * dx + dy * dy);
          if (d < 0.7) continue;
          var now = e2.timeStamp || performance.now();
          var dt = Math.max(1, now - lastT);
          var speed = Math.min(1, (d / dt) / 1.7);
          var m = { x: (last.x + p.x) / 2, y: (last.y + p.y) / 2 };
          var erM = erasing();
          ctx.globalCompositeOperation = erM ? "destination-out" : "source-over";
          ctx.strokeStyle = erM ? "#000" : penColor();
          ctx.globalAlpha = erM ? 1 : penProfile().alpha;
          ctx.lineWidth = erM ? eraserW() : Math.max(0.6, widthFor(e2, speed));
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.beginPath();
          ctx.moveTo(mid.x, mid.y);
          ctx.quadraticCurveTo(last.x, last.y, m.x, m.y);
          ctx.stroke();
          mid = m; last = p; lastT = now;
        }
      });

      function finish() {
        if (!drawing) return;
        drawing = false;
        if (ctx) {
          var erF = erasing();
          ctx.globalCompositeOperation = erF ? "destination-out" : "source-over";
          ctx.strokeStyle = erF ? "#000" : penColor();
          ctx.globalAlpha = erF ? 1 : penProfile().alpha;
          ctx.lineWidth = erF ? eraserW() : Math.max(0.6, widthFor(null, 0.35));
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(mid.x, mid.y);
          ctx.lineTo(last.x, last.y);
          ctx.stroke();
          ctx.globalCompositeOperation = "source-over";
        }
        card.ink[which] = cv.toDataURL("image/png");
        card.inkAspect = card.inkAspect || {};
        var host = cv.parentElement;
        if (host && host.clientHeight > 4) {
          card.inkAspect[which] = +(host.clientWidth / host.clientHeight).toFixed(3);
        }
        var mark = cv.closest(".sol-pane");
        var pb = mark && mark.querySelector(".seg-ink");
        if (pb) pb.classList.add("has");
        save();
      }
      cv.addEventListener("pointerup", finish);
      cv.addEventListener("pointercancel", finish);
      cv.addEventListener("pointerleave", function () { if (drawing) finish(); });

      cv.addEventListener("dblclick", function (ev) { ev.preventDefault(); });
    });
  }

  /* 图片上的手写：点铅笔进画笔模式，笔迹跟着图走 */
  function initImgInk(root) {
    Array.prototype.forEach.call((root || pages).querySelectorAll("canvas.img-ink"), function (cv) {
      var key = cv.getAttribute("data-inkimg") || "";
      var c = key.lastIndexOf(":");
      var card = findCard(key.slice(0, c));
      if (!card) return;
      var which = "i:" + key.slice(c + 1);
      card.ink = card.ink || {};
      inkResize(cv, card.ink[which]);
      if (cv._penBound) return;
      cv._penBound = true;

      var drawing = false, last = null;

      function pos(ev) {
        var r = cv.getBoundingClientRect();
        return {
          x: (ev.clientX - r.left) * (cv.width / Math.max(1, r.width)),
          y: (ev.clientY - r.top) * (cv.height / Math.max(1, r.height))
        };
      }

      cv.addEventListener("pointerdown", function (ev) {
        var slot = cv.closest(".slot");
        if (!slot || !slot.classList.contains("pen")) return;
        ev.preventDefault();
        inkResize(cv, card.ink[which]);
        try { cv.setPointerCapture(ev.pointerId); } catch (e) {}
        drawing = true;
        var p = pos(ev);
        last = p;
        var ctx = cv.getContext("2d");
        ctx.lineCap = "round"; ctx.lineJoin = "round";
        var erI = !!card.inkEraser;
        ctx.globalCompositeOperation = erI ? "destination-out" : "source-over";
        ctx.strokeStyle = erI ? "#000" : "#d1483f";
        ctx.fillStyle = erI ? "#000" : "#d1483f";
        ctx.lineWidth = erI ? Math.max(10, cv.width * 0.014) : Math.max(2, cv.width * 0.003);
        ctx.beginPath();
        ctx.arc(p.x, p.y, ctx.lineWidth / 2, 0, Math.PI * 2);
        ctx.fill();
      });

      cv.addEventListener("pointermove", function (ev) {
        if (!drawing) return;
        ev.preventDefault();
        var p = pos(ev);
        var ctx = cv.getContext("2d");
        var erJ = !!card.inkEraser;
        ctx.globalCompositeOperation = erJ ? "destination-out" : "source-over";
        ctx.strokeStyle = erJ ? "#000" : "#d1483f";
        ctx.lineWidth = erJ ? Math.max(10, cv.width * 0.014) : Math.max(2, cv.width * 0.003);
        ctx.beginPath();
        ctx.moveTo(last.x, last.y);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
        last = p;
      });

      function finish() {
        if (!drawing) return;
        drawing = false;
        try { cv.getContext("2d").globalCompositeOperation = "source-over"; } catch (e) {}
        card.ink[which] = cv.toDataURL("image/png");
        card.inkAspect = card.inkAspect || {};
        var host = cv.parentElement;
        if (host && host.clientHeight > 4) {
          card.inkAspect[which] = +(host.clientWidth / host.clientHeight).toFixed(3);
        }
        save();
      }
      cv.addEventListener("pointerup", finish);
      cv.addEventListener("pointercancel", finish);
      cv.addEventListener("pointerleave", finish);
    });
  }

  /* 只要卡片尺寸变了（转屏、改字号、换纸张、换字体），手写层就得按新尺寸重画，
     否则笔迹会被拉伸、跟底图错位 */
  function remeasureInk() {
    if (!state || !pages) return;   /* 刷新刚开始、数据还没落地的瞬间别量 */
    Array.prototype.forEach.call(pages.querySelectorAll("canvas.ink-layer"), function (cv) {
      var key = cv.getAttribute("data-ink") || "";
      var i = key.lastIndexOf(":");
      var card = findCard(key.slice(0, i));
      if (card) inkResize(cv, (card.ink || {})[key.slice(i + 1)]);
    });
    Array.prototype.forEach.call(pages.querySelectorAll("canvas.img-ink"), function (cv) {
      var key = cv.getAttribute("data-inkimg") || "";
      var i = key.lastIndexOf(":");
      var card = findCard(key.slice(0, i));
      if (card) inkResize(cv, (card.ink || {})["i:" + key.slice(i + 1)]);
    });
  }

  var inkRz;
  window.addEventListener("resize", function () {
    clearTimeout(inkRz);
    inkRz = setTimeout(remeasureInk, 220);
  });

  function renderAll() {
    if (!state || !pages) return;   /* 还没取到数据（刚刷新那一下）就先别画，免得空指针 */
    activeSlot = null;              /* 重画后旧槽位可能已换题，粘贴目标必须重新点 */
    pendingSlot = null;
    state.cards = state.cards || [];
    pages.innerHTML = state.cards.map(function (c, i) {
      return MODE === "read" ? sheetHTMLRead(c, i) : sheetHTML(c, i);
    }).join("");
    state.cards.forEach(function (c) {
      imgKeys().forEach(function (k) { renderThumbs(c.id + ":" + k); });
    });
    initInk();
    initImgInk();
  }

  /* 只是往后加卡的时候，别把前面十几张卡整个重建一遍 */
  /* 一次加几十上百张时，一张一张同步建会卡死主线程
     （每个格子都要量尺寸、绑手写，全文档查询又是平方级）。
     这里分片建，每片 20 张，中间让浏览器喘一口气。 */
  var appendBusy = false;

  function appendNewCards(n, done) {
    if (!state || !pages) return;
    if (appendBusy) return;
    var start = Math.max(0, state.cards.length - n);
    if (start >= state.cards.length) { if (done) done(); return; }

    var map = {};
    state.cards.forEach(function (c) { map[c.id] = c; });

    var i = start;
    appendBusy = true;
    (function chunk() {
      var prevCount = i;
      var end = Math.min(i + 20, state.cards.length);
      var html = "";
      for (; i < end; i++) {
        html += MODE === "read" ? sheetHTMLRead(state.cards[i], i) : sheetHTML(state.cards[i], i);
      }
      if (!html) { appendBusy = false; if (done) done(); return; }
      pages.insertAdjacentHTML("beforeend", html);

      /* 只处理刚插进去的那几张，别对全文档 querySelector */
      var added = [], el = pages.lastElementChild;
      var want = end - prevCount;
      while (el && added.length < want) {
        if (el.tagName === "SECTION") added.push(el);
        el = el.previousElementSibling;
      }
      added.reverse();

      added.forEach(function (sec) {
        var card = map[sec.getAttribute("data-card")];
        if (!card) return;
        imgKeys().forEach(function (k) { renderThumbs(card.id + ":" + k, sec); });
        initInk(sec);
        initImgInk(sec);
      });

      if (i < state.cards.length) {
        if (i - start >= 120 && (i - start) % 120 === 0) toast("正在放第 " + i + " 张…", 1200);
        setTimeout(chunk, 0);
      } else {
        syncDoc();
        appendBusy = false;
        if (done) done();
      }
    })();
  }

  function syncDoc() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-sync="grade"]'), function (n) {
      n.textContent = state.grade;
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-sync="unit"]'), function (n) {
      n.textContent = state.unit;
    });
  }

  function renderPoints() {
    var dl = document.getElementById("pointList");
    if (!dl) return;
    dl.innerHTML = (FORM.points || []).map(function (p) {
      return '<option value="' + esc(p) + '"></option>';
    }).join("");
  }

