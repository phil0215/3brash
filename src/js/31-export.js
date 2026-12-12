  /* ---------------- 导出 ---------------- */

  function penOf(card, key) {
    return (card.ink || {})["i:" + key] || "";
  }

  function imgsHtml(list, penUrl, cls) {
    if (!list || !list.length) return '<div class="ph">（未贴图）</div>';
    var multi = list.length > 1 && !penUrl;
    return '<div class="imgs' + (multi ? " multi" : "") + (penUrl ? " pens" : "") + (cls ? " " + cls : "") + '">' +
      list.map(function (s) { return '<img src="' + s + '" alt="">'; }).join("") +
      (penUrl ? '<img class="ink-img" src="' + penUrl + '" alt="">' : "") +
      "</div>";
  }

  function printSheetMath(card) {
    var L = FORM.labels;

    function imgs(list, key) {
      return imgsHtml(list, key ? penOf(card, key) : "");
    }

    function box(html, cls) {
      var h = sanitize(html);
      var txt = plainOf(h).trim();
      if (!txt) return '<div class="val-box empty' + (cls ? " " + cls : "") + '">\u2014</div>';
      return '<div class="val-box' + (cls ? " " + cls : "") + '">' + h + "</div>";
    }

    var picked = (card.reasons || []).map(function (v) {
      var k = v.indexOf("\u00b7");
      return k > 0 ? v.slice(k + 1) : v;
    });
    var checks = picked.length ? picked.join("\u3001") : "\u2014";

    var other = (card.text.reasonOther || "").trim();

    /* 解法两栏，各自可能是文字或图片 */
    function solCell(txtKey, imgKey, inkUrl, ratio) {
      var hasI = (card.images[imgKey] || []).length > 0;
      var hasT = plainOf(card.text[txtKey] || "").trim().length > 0;
      if (!hasI && !hasT && !inkUrl) return '<div class="sol-cell"><div class="val-box empty">\u2014</div></div>';
      var parts = [];
      if (hasT) parts.push(box(card.text[txtKey], "fill"));
      if (hasI) parts.push(imgs(card.images[imgKey], imgKey));
      var inner = parts.length > 1
        ? '<div class="sol-stack">' + parts.join("") + "</div>"
        : (parts[0] || '<div class="val-box empty">\u2014</div>');
      if (!inkUrl) return '<div class="sol-cell">' + inner + "</div>";
      return '<div class="sol-cell ink-host">' + inner +
        '<img class="ink-img" src="' + inkUrl + '" alt="">' +
        "</div>";
    }

    var ink = card.ink || {};
    var inkAr = card.inkAspect || {};
    var cellA = solCell("solution", "solution", ink.p1 || "", inkAr.p1);
    var cellB = solCell("solution2", "solution2", ink.p2 || "", inkAr.p2);
    var solBody;
    if (cellA || cellB) {
      solBody = '<div class="sol-duo-print">' + cellA + cellB + "</div>";
    } else {
      solBody = '<div class="sol-duo-print">' +
        '<div class="sol-cell"><div class="val-box empty">\u2014</div></div>' +
        '<div class="sol-cell"><div class="val-box empty">\u2014</div></div>' +
        "</div>";
    }

    var PB = {
      draft: '<div class="c c-draft">' +
        '<div class="c-h"><span class="t-orange">' + esc(L.draft[0]) + '</span> <i class="t-note">' +
          esc(card.draftMode === "paper" ? "（直接写）" : L.draft[1]) + "</i></div>" +
        '<div class="c-b">' + (card.draftMode === "paper" && (card.ink || {}).draft
          ? '<div class="paper-print"><img src="' + card.ink.draft + '" alt=""></div>'
          : imgs(card.images.draft, "draft")) + "</div></div>",

      wrong: '<div class="c c-wrong">' +
        '<div class="c-h"><span class="t-purple">' + esc(L.wrong) + "</span></div>" +
        '<div class="c-b">' + box(card.text.wrong) + "</div></div>",

      blank: '<div class="c c-blank">' +
        '<div class="c-h"><span class="t-orange">' + esc(L.blank[0]) + '</span> <i class="t-note">' + esc(L.blank[1]) + "</i></div>" +
        '<div class="c-b">' + imgs(card.images.blank, "blank") + "</div></div>",

      point: '<div class="c c-point">' +
        '<div class="c-h"><span class="t-blue">' + esc(L.point) + "</span></div>" +
        '<div class="c-b">' + box(esc(card.text.point)) + "</div></div>",

      reason: '<div class="c c-reason">' +
        '<div class="c-h"><span class="t-red">' + esc(L.reason) + "</span></div>" +
        '<div class="c-b"><div class="checks cz-print">' + checks + "</div>" +
        (other ? '<div class="other">其他：' + esc(other) + "</div>" : "") +
        "</div></div>",

      sol: '<div class="c c-sol">' +
        '<div class="c-h"><span class="t-green">' + esc(L.solution) + "</span></div>" +
        '<div class="c-b">' + solBody + "</div></div>",

      improve: '<div class="c c-improve">' +
        '<div class="c-h"><span class="t-green">' + esc(L.improve) + "</span></div>" +
        '<div class="c-b">' + box(card.text.improve) + "</div></div>",

      answer: '<div class="c c-answer">' +
        '<div class="c-h"><span class="t-ink">' + esc(L.answer) + "</span></div>" +
        box(card.text.answer) + "</div>"
    };
    var plo = layoutOf("math");

    return '<section class="sheet">' +
      '<div class="doc-head">' + headStatic(card) + "</div>" +
      '<div class="cols">' +
      '<div class="col left">' + plo.left.map(function (k) { return withH(PB[k], "math", k); }).join("") + "</div>" +
      '<div class="col right">' + plo.right.map(function (k) { return withH(PB[k], "math", k); }).join("") + "</div>" +
      "</div></section>";
  }

  function printSheetRead(card) {
    var L = READ.labels;

    function imgs(list, key) {
      return imgsHtml(list, key ? penOf(card, key) : "");
    }

    function box(html, cls) {
      var h = sanitize(html);
      var txt = plainOf(h).trim();
      if (!txt) return '<div class="val-box empty' + (cls ? " " + cls : "") + '">\u2014</div>';
      return '<div class="val-box' + (cls ? " " + cls : "") + '">' + h + "</div>";
    }

    function c(cls, tone, label, note, body) {
      return '<div class="c ' + cls + '">' +
        '<div class="c-h"><span class="' + tone + '">' + esc(label) + "</span>" +
        (note ? ' <i class="t-note">' + esc(note) + "</i>" : "") +
        '</div><div class="c-b">' + body + "</div></div>";
    }

    var hasImg = card.images.solution.length > 0;
    var hasTxt = plainOf(card.text.solution).trim().length > 0;
    var solBody;
    if (card.solMode === "image" && hasImg) solBody = imgs(card.images.solution, "solution");
    else if (hasTxt) solBody = box(card.text.solution, "fill");
    else if (hasImg) solBody = imgs(card.images.solution, "solution");
    else solBody = '<div class="val-box empty fill">\u2014</div>';

    var RB = {
      board: c("c-board", "t-blue", L.board[0],
        card.boardMode === "paper" ? "（直接写）" : L.board[1],
        (card.boardMode === "paper" && (card.ink || {}).board
          ? '<div class="paper-print"><img src="' + card.ink.board + '" alt=""></div>'
          : imgs(card.images.board, "board"))),
      sol: '<div class="c c-sol"><div class="c-h"><span class="t-green">' + esc(L.sol[0]) + "</span> " +
        '<i class="t-note">' + esc(L.sol[1]) + '</i></div><div class="c-b">' + solBody + "</div></div>",
      blank: c("c-blank", "t-orange", L.blank[0], L.blank[1], imgs(card.images.blank, "blank")),
      cod: c("c-cod", "t-purple", L.cod, "", box(card.text.cod)),
      improve: c("c-improve", "t-green", L.improve, "", box(card.text.improve)),
      trans: c("c-trans", "t-blue", L.trans, "", box(card.text.trans)),
      right: c("c-right", "t-green", L.right, "", box(card.text.right)),
      wrongopt: c("c-wrongopt", "t-red", L.wrongopt, "", box(card.text.wrongopt)),
      vocab: c("c-vocab", "t-orange", L.vocab, "", box(card.text.vocab))
    };
    var rlo = layoutOf("read");

    return '<section class="sheet">' +
      '<div class="doc-head">' + headStatic(card) + "</div>" +
      '<div class="cols">' +
      '<div class="col left">' + rlo.left.map(function (k) { return withH(RB[k], "read", k); }).join("") + "</div>" +
      '<div class="col right">' + rlo.right.map(function (k) { return withH(RB[k], "read", k); }).join("") + "</div>" +
      "</div></section>";
  }

  /* 按当前模式挑排版 */
  function printSheet(card) {
    return MODE === "read" ? printSheetRead(card) : printSheetMath(card);
  }

  var naturalLayout = true;      /* true = 按内容裁高；空白模板仍用整张 A4 */

  function buildPrint(natural) {
    naturalLayout = natural !== false;
    document.getElementById("print-root").innerHTML =
      '<div class="doc' + (naturalLayout ? " natural" : "") + '">' + state.cards.map(printSheet).join("") + "</div>";
  }

  /* 老版的 window.print 路径已彻底移除：导出一律生成文件，不再弹打印框 */

