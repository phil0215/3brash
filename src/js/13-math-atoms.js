  /* ---------------- 数学原子 ---------------- */

  var SYMBOLS = {
    sqrt: null, cbrt: null,
    pi: "π", theta: "θ", alpha: "α", beta: "β", delta: "Δ",
    le: "≤", ge: "≥", ne: "≠", approx: "≈",
    times: "×", div: "÷", pm: "±", deg: "°",
    infty: "∞", angle: "∠", perp: "⊥", parallel: "∥"
  };

  var WORD_RE = new RegExp(
    "(?:^|[\\s(\\[{\\u200b])(sqrt|cbrt|pi|theta|alpha|beta|delta|le|ge|ne|approx|times|div|pm|deg|infty|angle|perp|parallel)([\\s]?)$"
  );

  function buildAtom(kind) {
    var wrap;
    if (kind === "sqrt" || kind === "cbrt") {
      wrap = document.createElement("span");
      wrap.className = "rad";
      var sym = document.createElement("span");
      sym.className = "rad-sym";
      sym.textContent = kind === "sqrt" ? "\u221a" : "\u221b";
      var body = document.createElement("span");
      body.className = "rad-in";
      body.textContent = ZW;
      wrap.appendChild(sym);
      wrap.appendChild(body);
      return { node: wrap, caret: body };
    }
    if (kind === "sup" || kind === "sub") {
      var s = document.createElement(kind);
      s.textContent = ZW;
      return { node: s, caret: s };
    }
    return { node: document.createTextNode(kind), caret: null };
  }

  function insertAtom(kind) {
    var ed = document.activeElement;
    if (!ed || !ed.classList || !ed.classList.contains("mf")) return;

    var sel = window.getSelection();
    var r = sel.rangeCount ? sel.getRangeAt(0) : null;
    if (!r || !ed.contains(r.startContainer)) {
      r = document.createRange();
      r.selectNodeContents(ed);
      r.collapse(false);
    }
    r.deleteContents();

    var a = buildAtom(kind);
    r.insertNode(a.node);

    if (a.caret) setCaret(a.caret.firstChild || a.caret, true);
    else if (a.node.nodeType === 3) setCaret(a.node, true);

    afterEdit(ed);
  }

