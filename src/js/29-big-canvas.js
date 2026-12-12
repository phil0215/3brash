  /* ---------------- 放大画布 ----------------
     格子只有巴掌大，写起来手忙脚乱。点右上角那颗箭头，把这一格原比例铺满整屏，
     笔迹还是同一份：写完缩回去，格子里看到的就是刚才写的。 */
  var BIG = {
    panel: null, mask: null, cv: null, stage: null,
    card: null, which: "", src: null,
    eraser: false, color: "ink", w: 2,
    undo: [], redo: [], drawing: false, last: null, mid: null, lastT: 0, ctx: null
  };

  function bigReady() {
    if (BIG.panel) return true;
    BIG.panel = document.getElementById("inkPanel");
    BIG.mask = document.getElementById("inkMask");
    BIG.cv = document.getElementById("inkBig");
    BIG.stage = document.getElementById("ikStage");
    return !!(BIG.panel && BIG.cv && BIG.stage);
  }

  function bigPaint(src) {
    var cv = BIG.cv, ctx = cv.getContext("2d");
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    if (!src) return;
    var img = new Image();
    img.onload = function () { ctx.drawImage(img, 0, 0, cv.width, cv.height); };
    img.src = src;
  }

  function bigFillFromSrc() {
    var ctx = BIG.cv.getContext("2d");
    ctx.clearRect(0, 0, BIG.cv.width, BIG.cv.height);
    if (BIG.src && BIG.src.width) ctx.drawImage(BIG.src, 0, 0, BIG.cv.width, BIG.cv.height);
  }

  function bigLayout() {
    var src = BIG.src;
    if (!src) return;
    var r = src.width / Math.max(1, src.height);
    var aw = Math.max(200, BIG.stage.clientWidth - 6);
    var ah = Math.max(160, BIG.stage.clientHeight - 6);
    var w = aw, h = w / r;
    if (h > ah) { h = ah; w = h * r; }
    BIG.cv.style.width = Math.round(w) + "px";
    BIG.cv.style.height = Math.round(h) + "px";
    var dpr = 2;
    var pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    if (BIG.cv.width !== pw || BIG.cv.height !== ph) {
      var old = document.createElement("canvas");
      old.width = BIG.cv.width; old.height = BIG.cv.height;
      var has = old.width > 1 && old.height > 1;
      if (has) old.getContext("2d").drawImage(BIG.cv, 0, 0);
      BIG.cv.width = pw; BIG.cv.height = ph;
      if (has) BIG.cv.getContext("2d").drawImage(old, 0, 0, pw, ph);
      else bigFillFromSrc();
    }
  }

  function bigPush() {
    try {
      BIG.undo.push(BIG.cv.toDataURL("image/webp", 0.72));
      if (BIG.undo.length > 14) BIG.undo.shift();
      BIG.redo.length = 0;
    } catch (e) {}
  }

  function bigUndo() {
    if (BIG.undo.length < 2) { toast("到头了"); return; }
    BIG.redo.push(BIG.undo.pop());
    bigPaint(BIG.undo[BIG.undo.length - 1]);
  }

  function bigRedo() {
    if (!BIG.redo.length) { toast("没有可重做的"); return; }
    var s = BIG.redo.pop();
    BIG.undo.push(s);
    bigPaint(s);
  }

  function openBig(cvEl) {
    if (!bigReady()) return;
    var key = cvEl.getAttribute("data-ink") || "";
    var i = key.lastIndexOf(":");
    var card = findCard(key.slice(0, i));
    if (!card) return;
    BIG.card = card;
    BIG.which = key.slice(i + 1);
    BIG.src = cvEl;
    BIG.eraser = false;
    BIG.color = card.inkColor || penDefaultColor();
    BIG.w = card.inkW || penDefaultW();
    BIG.undo = []; BIG.redo = []; BIG.drawing = false;
    BIG.cv.width = 2; BIG.cv.height = 2;

    BIG.panel.hidden = false;
    BIG.mask.hidden = false;
    document.body.classList.add("inking-big");
    bigLayout();
    bigFillFromSrc();
    bigPush();

    var penBtn = document.getElementById("ikPen");
    var eraBtn = document.getElementById("ikEra");
    if (penBtn) penBtn.classList.toggle("on", true);
    if (eraBtn) eraBtn.classList.toggle("on", false);
    Array.prototype.forEach.call(BIG.panel.querySelectorAll("[data-bigc]"), function (b) {
      b.classList.toggle("on", b.getAttribute("data-bigc") === BIG.color);
    });
    Array.prototype.forEach.call(BIG.panel.querySelectorAll("[data-bigw]"), function (b) {
      b.classList.toggle("on", parseInt(b.getAttribute("data-bigw"), 10) === BIG.w);
    });
  }

  function closeBig(keep) {
    if (!BIG.panel) return;
    if (keep && BIG.card && BIG.src && BIG.cv.width > 2) {
      var ctx = BIG.src.getContext("2d");
      ctx.clearRect(0, 0, BIG.src.width, BIG.src.height);
      ctx.drawImage(BIG.cv, 0, 0, BIG.src.width, BIG.src.height);
      BIG.card.ink = BIG.card.ink || {};
      BIG.card.ink[BIG.which] = BIG.src.toDataURL("image/png");
      var pane = BIG.src.closest(".sol-pane");
      if (pane) {
        var seg = pane.querySelector(".seg-ink");
        if (seg) seg.classList.add("has");
      }
      save();
    }
    BIG.panel.hidden = true;
    BIG.mask.hidden = true;
    document.body.classList.remove("inking-big");
    BIG.card = null; BIG.src = null;
    BIG.undo = []; BIG.redo = []; BIG.drawing = false;
  }

  (function bindBig() {
    if (!bigReady()) return;
    var cv = BIG.cv;

    function pos(ev) {
      var r = cv.getBoundingClientRect();
      return {
        x: (ev.clientX - r.left) * (cv.width / Math.max(1, r.width)),
        y: (ev.clientY - r.top) * (cv.height / Math.max(1, r.height))
      };
    }
    /* 大画布上的笔自然要跟着放大，不然写在 2 倍屏上细得像头发 */
    function scale() { return cv.width / Math.max(1, cv.clientWidth); }

    function profile() {
      var t = penType();
      if (t === "fountain") return { flat: true, k: 0.8, alpha: 1 };
      if (t === "marker") return { flat: true, k: 2.2, alpha: 0.72 };
      return { flat: false, k: 1, alpha: 1 };
    }

    function wFor(ev, speed) {
      var pf = profile();
      var b = 2.6 * scale() * (INK_W[BIG.w] || 1) * pf.k;
      if (ev && ev.pointerType === "pen" && ev.pressure > 0 && ev.pressure < 1) {
        return b * (0.35 + ev.pressure * 1.05);
      }
      if (pf.flat) return b;
      return b * (1.14 - 0.44 * speed);
    }
    /* 橡皮跟着粗细走：细笔擦小地方，粗笔擦一大片 */
    function eraserW() { return Math.max(10, (10 + BIG.w * 6) * scale()); }

    cv.addEventListener("pointerdown", function (ev) {
      ev.preventDefault();
      try { cv.setPointerCapture(ev.pointerId); } catch (e) {}
      BIG.ctx = cv.getContext("2d");
      BIG.drawing = true;
      var p = pos(ev);
      BIG.last = p; BIG.mid = p; BIG.lastT = ev.timeStamp || performance.now();
      var er = BIG.eraser;
      BIG.ctx.globalCompositeOperation = er ? "destination-out" : "source-over";
      BIG.ctx.globalAlpha = er ? 1 : profile().alpha;
      var w = er ? eraserW() : wFor(ev, 0);
      BIG.ctx.fillStyle = er ? "#000" : colorOf(BIG.color);
      BIG.ctx.beginPath();
      BIG.ctx.arc(p.x, p.y, Math.max(0.8, w * 0.46), 0, Math.PI * 2);
      BIG.ctx.fill();
      BIG.ctx.globalAlpha = 1;
    });

    cv.addEventListener("pointermove", function (ev) {
      if (!BIG.drawing || !BIG.ctx) return;
      ev.preventDefault();
      var evs = (ev.getCoalescedEvents && ev.getCoalescedEvents().length) ? ev.getCoalescedEvents() : [ev];
      var pf = profile();
      for (var k = 0; k < evs.length; k++) {
        var e2 = evs[k];
        var p = pos(e2);
        var dx = p.x - BIG.last.x, dy = p.y - BIG.last.y;
        var d = Math.sqrt(dx * dx + dy * dy);
        if (d < 0.7) continue;
        var now = e2.timeStamp || performance.now();
        var dt = Math.max(1, now - BIG.lastT);
        var speed = Math.min(1, (d / dt) / 1.7);
        var m = { x: (BIG.last.x + p.x) / 2, y: (BIG.last.y + p.y) / 2 };
        var er = BIG.eraser;
        BIG.ctx.globalCompositeOperation = er ? "destination-out" : "source-over";
        BIG.ctx.globalAlpha = er ? 1 : pf.alpha;
        BIG.ctx.strokeStyle = er ? "#000" : colorOf(BIG.color);
        BIG.ctx.lineWidth = er ? eraserW() : Math.max(0.7, wFor(e2, speed));
        BIG.ctx.lineCap = "round";
        BIG.ctx.lineJoin = "round";
        BIG.ctx.beginPath();
        BIG.ctx.moveTo(BIG.mid.x, BIG.mid.y);
        BIG.ctx.quadraticCurveTo(BIG.last.x, BIG.last.y, m.x, m.y);
        BIG.ctx.stroke();
        BIG.mid = m; BIG.last = p; BIG.lastT = now;
      }
      BIG.ctx.globalAlpha = 1;
    });

    function end() {
      if (!BIG.drawing) return;
      BIG.drawing = false;
      if (BIG.ctx) {
        var er = BIG.eraser, pf = profile();
        BIG.ctx.globalCompositeOperation = er ? "destination-out" : "source-over";
        BIG.ctx.globalAlpha = er ? 1 : pf.alpha;
        BIG.ctx.strokeStyle = er ? "#000" : colorOf(BIG.color);
        BIG.ctx.lineWidth = er ? eraserW() : Math.max(0.7, wFor(null, 0.35));
        BIG.ctx.lineCap = "round";
        BIG.ctx.beginPath();
        BIG.ctx.moveTo(BIG.mid.x, BIG.mid.y);
        BIG.ctx.lineTo(BIG.last.x, BIG.last.y);
        BIG.ctx.stroke();
        BIG.ctx.globalAlpha = 1;
        BIG.ctx.globalCompositeOperation = "source-over";
      }
      bigPush();
    }
    cv.addEventListener("pointerup", end);
    cv.addEventListener("pointercancel", end);
    cv.addEventListener("pointerleave", function () { if (BIG.drawing) end(); });
    cv.addEventListener("dblclick", function (e) { e.preventDefault(); });

    var mEl = BIG.mask;
    if (mEl) mEl.addEventListener("click", function () { closeBig(true); });
    var doneEl = document.getElementById("ikDone");
    if (doneEl) doneEl.addEventListener("click", function () { closeBig(true); });

    var penEl = document.getElementById("ikPen");
    if (penEl) penEl.addEventListener("click", function () {
      BIG.eraser = false;
      penEl.classList.add("on");
      var e2 = document.getElementById("ikEra"); if (e2) e2.classList.remove("on");
    });
    var eraEl = document.getElementById("ikEra");
    if (eraEl) eraEl.addEventListener("click", function () {
      BIG.eraser = true;
      eraEl.classList.add("on");
      if (penEl) penEl.classList.remove("on");
    });
    Array.prototype.forEach.call(BIG.panel.querySelectorAll("[data-bigc]"), function (b) {
      b.addEventListener("click", function () {
        BIG.color = b.getAttribute("data-bigc");
        BIG.eraser = false;
        if (penEl) penEl.classList.add("on");
        if (eraEl) eraEl.classList.remove("on");
        Array.prototype.forEach.call(BIG.panel.querySelectorAll("[data-bigc]"), function (x) {
          x.classList.toggle("on", x === b);
        });
      });
    });
    Array.prototype.forEach.call(BIG.panel.querySelectorAll("[data-bigw]"), function (b) {
      b.addEventListener("click", function () {
        BIG.w = parseInt(b.getAttribute("data-bigw"), 10) || 2;
        Array.prototype.forEach.call(BIG.panel.querySelectorAll("[data-bigw]"), function (x) {
          x.classList.toggle("on", x === b);
        });
      });
    });
    var uEl = document.getElementById("ikUndo");
    if (uEl) uEl.addEventListener("click", bigUndo);
    var rEl = document.getElementById("ikRedo");
    if (rEl) rEl.addEventListener("click", bigRedo);

    window.addEventListener("resize", function () {
      if (BIG.panel && !BIG.panel.hidden) bigLayout();
    });
    document.addEventListener("keydown", function (e) {
      if (!BIG.panel || BIG.panel.hidden) return;
      if (e.key === "Escape") { e.preventDefault(); closeBig(true); }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) bigRedo(); else bigUndo();
      }
    });
  })();

  function sheetHTMLRead(card, i) {
    var L = READ.labels;
    var H = READ.hints;
    var cid = card.id;

    function box(cls, tone, label, note, body) {
      return '<div class="c ' + cls + '">' +
        '<div class="c-h"><span class="' + tone + '">' + esc(label) + "</span>" +
        (note ? ' <i class="t-note">' + esc(note) + "</i>" : "") +
        '</div><div class="c-b">' + body + "</div></div>";
    }

    var bPaper = card.boardMode === "paper";
    var board = '<div class="c c-board' + (bPaper ? " is-paper" : "") + '">' +
      '<div class="c-h"><span class="t-blue">' + esc(L.board[0]) + "</span>" +
      ' <i class="t-note">' + esc(bPaper ? "（直接写）" : L.board[1]) + "</i>" + draftSeg(card, card.boardMode) + "</div>" +
      '<div class="c-b" data-inkhost>' +
      (bPaper ? paperWrap(cid, "board") : slotHTML(card, "board", H.board)) + "</div></div>";
    var blank = box("c-blank", "t-orange", L.blank[0], L.blank[1], slotHTML(card, "blank", H.blank));

    var sm = card.solMode === "image" ? "image" : (card.solMode === "ink" ? "ink" : "text");
    var hasInk = !!(card.ink && card.ink.solution);
    var sol = '<div class="c c-sol mode-' + sm + '" data-sol="' + cid + '">' +
      '<div class="c-h"><span class="t-green">' + esc(L.sol[0]) + "</span> " +
      '<i class="t-note">' + esc(L.sol[1]) + "</i>" +
      '<span class="seg">' +
      '<button type="button" data-solmode="text"' + (sm === "text" ? ' class="on"' : "") + ">" + esc(READ.solutionModes.text) + "</button>" +
      '<button type="button" data-solmode="image"' + (sm === "image" ? ' class="on"' : "") + ">" + esc(READ.solutionModes.image) + "</button>" +
      '<button type="button" class="seg-ink' + (sm === "ink" ? " on" : "") + (hasInk ? " has" : "") +
      '" data-solmode="ink" title="\u62ff\u7b14\u5728\u8fd9\u5199">\u270e</button>' +
      "</span>" +
      '<span class="ink-tools">' + inkBtns(card, '<button type="button" class="ink-done" data-solmode="text" title="\u5199\u5b8c\u4e86">\u2713</button>') + "</span>" +
      "</div>" +
      '<div class="c-b" data-inkhost>' +
      '<div class="pane pane-text">' + mfHTML(card, "solution", H.sol, "mf-fill") + "</div>" +
      '<div class="pane pane-image">' + slotHTML(card, "solution", H.blank) + "</div>" +
      '<canvas class="ink-layer" data-ink="' + cid + ':solution"></canvas>' +
      "</div></div>";

    var cod = box("c-cod", "t-purple", L.cod, "", mfHTML(card, "cod", H.cod));
    var improve = box("c-improve", "t-green", L.improve, "", mfHTML(card, "improve", H.improve));
    var trans = box("c-trans", "t-blue", L.trans, "", mfHTML(card, "trans", H.trans));
    var right = box("c-right", "t-green", L.right, "", mfHTML(card, "right", H.right));
    var wrongopt = box("c-wrongopt", "t-red", L.wrongopt, "", mfHTML(card, "wrongopt", H.wrongopt));
    var vocab = box("c-vocab", "t-orange", L.vocab, "", mfHTML(card, "vocab", H.vocab));

    var delBtn = state.cards.length > 1
      ? '<button class="del" data-del="' + cid + '" type="button" title="删除这张">\u00d7</button>'
      : "";

    var RB = {
      board: board, sol: sol, blank: blank,
      cod: cod, improve: improve, trans: trans, right: right, wrongopt: wrongopt, vocab: vocab
    };
    var rlo = layoutOf("read");

    return '<section class="sheet sheet-read" data-card="' + cid + '">' + delBtn +
      (window.DOC_HEAD_HTML ? window.DOC_HEAD_HTML(card) : '<div class="doc-head">' + headEdit(card) + "</div>") +
      '<div class="cols">' +
      '<div class="col left">' + colHTML(rlo.left, RB, "read") + "</div>" +
      '<div class="col right">' + colHTML(rlo.right, RB, "read") + "</div>" +
      "</div></section>";
  }

