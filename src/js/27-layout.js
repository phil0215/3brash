  /* ---------------- 版式：每栏放什么、多大 ---------------- */

  var LAYOUT_DEF = {
    math: {
      left: ["draft", "blank", "reason", "wrong", "improve"],
      right: ["point", "answer", "sol"]
    },
    read: {
      left: ["board", "sol", "blank"],
      right: ["cod", "improve", "trans", "right", "wrongopt", "vocab"]
    }
  };

  /* 屏幕上拉过的高度，导出时按 96dpi 换成 mm */
  function withH(html, mode, key) {
    var px = state.layout && state.layout.h && state.layout.h[mode + ":" + key];
    if (!px || !html) return html;
    return html.replace('<div class="c ', '<div style="min-height:' + (px * 0.2646).toFixed(1) + 'mm" class="c ');
  }

  function layoutOf(mode) {
    /* 数学卡换了版式顺序，旧的自定义顺序一次性作废，别把新块挤到末尾 */
    if (mode === "math" && !state.layoutV) {
      if (state.layout && state.layout.math) delete state.layout.math;
      state.layoutV = 1;
      try { persist(); } catch (e) {}
    }
    var d = LAYOUT_DEF[mode];
    var cur = (state.layout || {})[mode] || {};
    var out = {};
    ["left", "right"].forEach(function (col) {
      var list = Array.isArray(cur[col]) ? cur[col].filter(function (k) {
        return d[col].indexOf(k) >= 0;
      }) : [];
      /* 手改过的顺序里可能缺项，补到末尾，不能丢内容 */
      d[col].forEach(function (k) {
        if (list.indexOf(k) < 0) list.push(k);
      });
      out[col] = list;
    });
    return out;
  }

  function blkH(mode, key) {
    var h = state.layout && state.layout.h && state.layout.h[mode + ":" + key];
    return h ? " style=\"min-height:" + h + "px\"" : "";
  }

  function wrapBlk(html, key, mode) {
    if (!html) return "";
    return html
      .replace(/^<div class="c /, '<div data-blk="' + key + '" class="c ')
      .replace(/^<div data-blk="([^"]+)" class="(c [^"]*)"/, '<div data-blk="$1" class="$2"' + blkH(mode, key));
  }

  function colHTML(order, map, mode) {
    return order.map(function (k) { return wrapBlk(map[k], k, mode); }).join("");
  }

  function setLayout(mode, col, list) {
    state.layout = state.layout || {};
    state.layout[mode] = state.layout[mode] || {};
    state.layout[mode][col] = list;
    save();
  }

  function solModeOf(v) {
    if (v === "image" || v === "img") return "image";
    if (v === "ink") return "ink";
    return "text";
  }

  var INK_SIZES = [[1, "\u7ec6"], [2, "\u4e2d"], [3, "\u7c97"]];

  /* 只有三支笔：黑、蓝、红。再多也用不上，工具条也塞不下 */
  var INK_COLORS = [
    { k: "ink", c: "#1f1f1e", n: "\u9ed1\u7b14" },
    { k: "blue", c: "#2b5cab", n: "\u84dd\u7b14" },
    { k: "red", c: "#c8453c", n: "\u7ea2\u7b14" }
  ];

  function colorOf(k) {
    for (var i = 0; i < INK_COLORS.length; i++) if (INK_COLORS[i].k === k) return INK_COLORS[i].c;
    return INK_COLORS[0].c;
  }

  /* 笔型：默认圆珠笔，设置里能改。钢笔是恒宽细线，马克笔粗且半透明 */
  var PEN_TYPES = [
    { k: "ball", n: "\u5706\u73e0\u7b14" },
    { k: "fountain", n: "\u94a2\u7b14" },
    { k: "marker", n: "\u9a6c\u514b\u7b14" }
  ];
  function penType() {
    try {
      var t = localStorage.getItem("cuoti.pen.type");
      for (var i = 0; i < PEN_TYPES.length; i++) if (PEN_TYPES[i].k === t) return t;
    } catch (e) {}
    return "ball";
  }
  function penDefaultColor() {
    try {
      var v = localStorage.getItem("cuoti.pen.color");
      for (var i = 0; i < INK_COLORS.length; i++) if (INK_COLORS[i].k === v) return v;
    } catch (e) {}
    return "ink";
  }
  function penDefaultW() {
    var v = 0;
    try { v = parseInt(localStorage.getItem("cuoti.pen.w"), 10) || 0; } catch (e) {}
    return v >= 1 && v <= 3 ? v : 2;
  }

  /* 橡皮的图标：一块斜着的橡皮 */
  var ERASER_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true">' +
    '<path d="M14.6 4.4 4.9 14.1a1.9 1.9 0 0 0 0 2.7l2.3 2.3c.7.7 1.9.7 2.7 0l9.7-9.7-4.9-4.9z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>' +
    '<path d="M9.2 9.8l4.9 4.9" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>' +
    '</svg>';

  /* 右上角那颗：把这一格放大成一整块画布 */
  var EXPAND_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true">' +
    '<path d="M9 5h10v10" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<path d="M19 5 9.5 14.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>' +
    '<path d="M15 19H5V9" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>';

  /* 笔的颜色 / 粗细 / 橡皮 / 放大，几块画板共用 */
  function inkBtns(card, extra) {
    var w = card.inkW || penDefaultW();
    var cur = card.inkColor || penDefaultColor();
    var dots = INK_COLORS.map(function (it) {
      return '<button type="button" class="cd cd-' + it.k + (cur === it.k ? " on" : "") +
        '" data-inkc="' + it.k + '" title="' + it.n + '" style="--cd:' + it.c + '"></button>';
    }).join("");
    var sizes = INK_SIZES.map(function (it) {
      return '<button type="button" class="wdot w' + it[0] + (w === it[0] ? " on" : "") +
        '" data-inkw="' + it[0] + '" title="' + it[1] + '\u7b14"><i></i></button>';
    }).join("");
    return '<span class="ink-dots">' + dots + "</span>" +
      '<span class="ink-sep"></span>' +
      '<span class="ink-sizes">' + sizes + "</span>" +
      '<button type="button" class="ink-btn ink-eraser' + (card.inkEraser ? " on" : "") +
      '" data-inkeraser="1" title="\u6a61\u76ae\u64e6">' + ERASER_SVG + "</button>" +
      '<button type="button" class="ink-btn ink-expand" data-inkexpand="1" title="\u653e\u5927\u5199">' +
      EXPAND_SVG + "</button>" +
      (extra || "");
  }

  /* 解法栏右上：打字 / 贴图 / 手写，进手写后换成笔工具 */
  function segHTML(card, n, m) {
    var hasInk = !!(card.ink && card.ink["p" + n]);
    return '<span class="seg seg-mini">' +
      '<button type="button" data-solmode="text"' + (m === "text" ? ' class="on"' : "") + ">" + esc(FORM.solutionModes.text) + "</button>" +
      '<button type="button" data-solmode="image"' + (m === "image" ? ' class="on"' : "") + ">" + esc(FORM.solutionModes.image) + "</button>" +
      '<button type="button" class="seg-ink' + (m === "ink" ? " on" : "") + (hasInk ? " has" : "") +
      '" data-solmode="ink" title="\u62ff\u7b14\u5728\u8fd9\u5199">\u270e</button>' +
      "</span>" +
      '<span class="ink-tools">' + inkBtns(card, '<button type="button" class="ink-done" data-solmode="text" title="\u5199\u5b8c\u4e86">\u2713</button>') + "</span>";
  }

  /* 草稿格：贴图 or 直接在上面写 */
  function paperWrap(cid, key) {
    return '<div class="paper-box" data-paper>' +
      '<canvas class="ink-layer" data-ink="' + cid + ":" + key + '"></canvas></div>';
  }

  function draftSeg(card, mode) {
    var paper = mode === "paper";
    if (paper) {
      return '<span class="ink-tools">' + inkBtns(card,
        '<button type="button" class="ink-done" data-draftmode="image" title="\u5199\u5b8c\u4e86">\u2713</button>') + "</span>";
    }
    return '<span class="seg seg-mini">' +
      '<button type="button" data-draftmode="image" class="on">\u8d34\u56fe</button>' +
      '<button type="button" data-draftmode="paper" title="\u76f4\u63a5\u5728\u8fd9\u5199">\u270e ' + (MODE === "read" ? "\u767d\u7eb8" : "\u8349\u7a3f\u7eb8") + '</button>' +
      "</span>";
  }

  function sheetHTML(card, i) {
    var L = FORM.labels;
    var H = FORM.hints;
    var cid = card.id;

    var head = headEdit(card);

    var dPaper = card.draftMode === "paper";
    var draft = '<div class="c c-draft' + (dPaper ? " is-paper" : "") + '">' +
      '<div class="c-h"><span class="t-orange">' + esc(L.draft[0]) + '</span> <i class="t-note">' +
      esc(dPaper ? "拿笔在纸上写" : "原题、随手推算") + "</i>" +
      draftSeg(card, card.draftMode) + "</div>" +
      '<div class="c-b" data-inkhost>' +
      (dPaper ? paperWrap(cid, "draft") : slotHTML(card, "draft", H.draft)) + "</div></div>";

    var wrong = '<div class="c c-wrong">' +
      '<div class="c-h"><span class="t-purple">' + esc(L.wrong) + "</span></div>" +
      '<div class="c-b">' + mfHTML(card, "wrong", H.wrong) + "</div></div>";

    var blank = '<div class="c c-blank">' +
      '<div class="c-h"><span class="t-orange">' + esc(L.blank[0]) + '</span> <i class="t-note">' + esc(L.blank[1]) + "</i></div>" +
      '<div class="c-b">' + slotHTML(card, "blank", H.blank) + "</div></div>";

    var point = '<div class="c c-point">' +
      '<div class="c-h"><span class="t-blue">' + esc(L.point) + "</span></div>" +
      '<div class="c-b"><input class="input-line" autocomplete="off" data-text="' + cid + ':point"' +
      ' placeholder="' + esc(H.point) + '" value="' + esc(card.text.point) + '"></div></div>';

    function czChip(val, label, alt) {
      var on = card.reasons.indexOf(val) >= 0 || (alt && card.reasons.indexOf(alt) >= 0);
      return '<button type="button" class="cz' + (on ? " on" : "") + '" data-cause="' + cid +
        '" data-val="' + esc(val) + '"' + (alt ? ' data-alt="' + esc(alt) + '"' : "") + ">" + esc(label) + "</button>";
    }

    /* 死因就是这 6 个，两列三个，勾选式（照用户那份纸的版式） */
    var czBlock = '<div class="cz2">' +
      (FORM.quickCauses || []).map(function (v) {
        var t = QUICK_MAP[v];
        var on = card.reasons.indexOf(v) >= 0 || (t && card.reasons.indexOf(t) >= 0);
        return '<button type="button" class="cz2-i' + (on ? " on" : "") + '" data-cause="' + cid +
          '" data-val="' + esc(v) + '"' + (t ? ' data-alt="' + esc(t) + '"' : "") + ">" +
          '<span class="cz2-box" aria-hidden="true"></span><span class="cz2-t">' + esc(v) + "</span></button>";
      }).join("") + "</div>";

    var reason = '<div class="c c-reason">' +
      '<div class="c-h"><span class="t-red">' + esc(L.reason) + "</span></div>" +
      '<div class="c-b"><div class="cz-wrap">' + czBlock + "</div></div></div>";

    var m1 = solModeOf(card.solMode);
    var m2 = solModeOf(card.sol2Mode);
    var seg1 = segHTML(card, 1, m1);
    var seg2 = segHTML(card, 2, m2);
    var pen1 = "", pen2 = "";

    var sol = '<div class="c c-sol sol-split" data-sol="' + cid + '">' +
      '<div class="c-h"><span class="t-green">' + esc(L.solution) + "</span>" +
      ' <i class="t-note">两种都行，左边先写，右边换个思路</i></div>' +
      '<div class="c-b sol-duo">' +
      '<div class="sol-pane mode-' + m1 + '" data-pane="1" data-inkhost>' +
      '<div class="pane-seg">' + seg1 + pen1 + "</div>" +
      '<div class="pane-body">' +
      '<div class="pane-text">' + mfHTML(card, "solution", H.solution, "mf-fill") + "</div>" +
      '<div class="pane-image">' + slotHTML(card, "solution", H.blank) + "</div>" +
      '<canvas class="ink-layer" data-ink="' + cid + ':p1"></canvas>' +
      "</div></div>" +
      '<div class="sol-pane mode-' + m2 + '" data-pane="2" data-inkhost>' +
      '<div class="pane-seg">' + seg2 + pen2 + "</div>" +
      '<div class="pane-body">' +
      '<div class="pane-text">' + mfHTML(card, "solution2", H.solution, "mf-fill") + "</div>" +
      '<div class="pane-image">' + slotHTML(card, "solution2", H.blank) + "</div>" +
      '<canvas class="ink-layer" data-ink="' + cid + ':p2"></canvas>' +
      "</div></div>" +
      "</div></div>";

    var improve = '<div class="c c-improve">' +
      '<div class="c-h"><span class="t-green">' + esc(L.improve) + "</span></div>" +
      '<div class="c-b">' + mfHTML(card, "improve", H.improve) + "</div></div>";

    var answer = '<div class="c c-answer">' +
      '<div class="c-h"><span class="t-ink">' + esc(L.answer) + "</span></div>" +
      '<div class="c-b">' + mfHTML(card, "answer", H.answer, "mf-line") + "</div></div>";

    var delBtn = state.cards.length > 1
      ? '<button class="del" data-del="' + cid + '" type="button" title="删除这张">\u00d7</button>'
      : "";

    var B = {
      draft: draft, wrong: wrong, blank: blank,
      point: point, reason: reason, sol: sol, improve: improve, answer: answer
    };
    var lo = layoutOf("math");

    return '<section class="sheet" data-card="' + cid + '">' + delBtn +
      (window.DOC_HEAD_HTML ? window.DOC_HEAD_HTML(card) : '<div class="doc-head">' + head + "</div>") +
      '<div class="cols">' +
      '<div class="col left">' + colHTML(lo.left, B, "math") + "</div>" +
      '<div class="col right">' + colHTML(lo.right, B, "math") + "</div>" +
      "</div></section>";
  }

