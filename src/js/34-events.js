  /* ---------------- 事件 ---------------- */

  pages.addEventListener("input", function (e) {
    var t = e.target;

    if (t.classList && t.classList.contains("mf")) {
      afterEdit(t);
      return;
    }

    if (t.dataset && t.dataset.text) {
      var p = t.dataset.text.split(":");
      var card = findCard(p[0]);
      if (card) {
        card.text[p[1]] = t.value;
        save();
      }
      return;
    }

    if (t.dataset && t.dataset.doc) {
      state[t.dataset.doc] = t.value;
      syncDoc();
      save();
    }
  });

  /* 手机上弹出键盘会盖住下半屏：写字时把当前这一格挪到中间，
     别让人一边打字一边猜字写在哪 */
  var SMALL_SCREEN = window.matchMedia ? window.matchMedia("(max-width:700px)") : null;
  pages.addEventListener("focusin", function (e) {
    var t = e.target;
    if (!SMALL_SCREEN || !SMALL_SCREEN.matches) return;
    if (!t.classList || !t.classList.contains("mf")) return;
    setTimeout(function () {
      try { t.scrollIntoView({ block: "center", behavior: "smooth" }); }
      catch (err) { t.scrollIntoView(); }
    }, 320);
  });

  pages.addEventListener("paste", function (e) {
    var t = e.target;
    if (!t.classList || !t.classList.contains("mf")) return;
    e.preventDefault();
    var txt = ((e.clipboardData || window.clipboardData).getData("text/plain") || "").replace(/\r/g, "");
    var lines = txt.split("\n");
    var frag = document.createDocumentFragment();
    lines.forEach(function (line, i) {
      if (i) frag.appendChild(document.createElement("br"));
      frag.appendChild(document.createTextNode(line));
    });
    var sel = window.getSelection();
    if (!sel.rangeCount) return;
    var r = sel.getRangeAt(0);
    r.deleteContents();
    r.insertNode(frag);
    afterEdit(t);
  });

  pages.addEventListener("focusin", function (e) {
    var t = e.target;
    if (t.classList && t.classList.contains("mf")) {
      mbarFor = t;
      placeMbar();
    }
  });

  pages.addEventListener("focusout", function (e) {
    var t = e.target;
    if (!t.classList || !t.classList.contains("mf")) return;
    setTimeout(function () {
      var a = document.activeElement;
      if (a && a.classList && a.classList.contains("mf")) return;
      if (mbar && mbar.contains(a)) return;
      hideMbar();
    }, 120);
  });

  window.addEventListener("scroll", function () {
    if (mbarFor) placeMbar();
    /* 顶栏玻璃：滚动之后变实，纸从下面滑过去能看出隔了一层 */
    var on = window.scrollY > 6;
    if (document.body.classList.contains("scrolled") !== on) {
      document.body.classList.toggle("scrolled", on);
    }
  }, { passive: true });

  pages.addEventListener("change", function (e) {
    var sel = e.target.closest ? e.target.closest("[data-pick]") : null;
    if (!sel) return;
    var key = sel.getAttribute("data-pick");
    var cid = sel.getAttribute("data-card");

    /* 卡片自己那份 */
    if (cid) {
      var card = findCard(cid);
      if (card) {
        card.doc = card.doc || docOf(state);
        card.doc[key] = sel.value;
        save();
        if (key === "srcType") {
          /* 换个题目类型，字段个数会变（真题四个、专训两个），
             只重画这一张的表头，别整页重建——不然滚动位置和焦点全丢 */
          if (window.DOC_OPEN_NOW) window.DOC_OPEN_NOW();
          var sec = sel.closest(".sheet");
          var hd = sec && sec.querySelector(".doc-head");
          if (hd) {
            if (window.DOC_HEAD_HTML) {
              var box = document.createElement("div");
              box.innerHTML = window.DOC_HEAD_HTML(card);
              if (box.firstChild) hd.replaceWith(box.firstChild);
            } else { hd.innerHTML = headEdit(card); }
          }
        }
      }
      return;
    }

    /* 没有归属的（老数据兜底）还是写全局 */
    state[key] = sel.value;
    save();
    if (key === "srcType") { if (window.DOC_OPEN_NOW) window.DOC_OPEN_NOW(); renderAll(); }
  });

  pages.addEventListener("click", async function (e) {
    /* 「套用全部」：一张张改题源太累，填好一张点一下，后面全跟它走 */
    var syncBtn = e.target.closest("[data-docsync]");
    if (syncBtn) {
      var fromCard = findCard(syncBtn.getAttribute("data-docsync"));
      if (fromCard) {
        var srcDoc = cardDoc(fromCard);
        var n = 0;
        state.cards.forEach(function (cc) {
          if (cc.id !== fromCard.id) {
            cc.doc = {
              srcType: srcDoc.srcType, topic: srcDoc.topic, unitNo: srcDoc.unitNo,
              year: srcDoc.year, month: srcDoc.month, paper: srcDoc.paper,
              skill: srcDoc.skill, level: srcDoc.level
            };
            n++;
          }
        });
        state.srcType = srcDoc.srcType;
        state.topic = srcDoc.topic;
        state.unitNo = srcDoc.unitNo;
        state.year = srcDoc.year;
        state.month = srcDoc.month;
        state.paper = srcDoc.paper;
        state.skill = srcDoc.skill;
        state.level = srcDoc.level;
        save();
        renderAll();
        toast(n ? "后面 " + n + " 张都改成这份信息了" : "只有这一张，没别的要改");
      }
      return;
    }

    var sb = e.target.closest("[data-solmode]");
    if (sb) {
      var cardEl = sb.closest("[data-sol]");
      var card = findCard(cardEl.getAttribute("data-sol"));
      if (!card) return;
      var mode = sb.getAttribute("data-solmode");
      var pane = sb.closest(".sol-pane");

      if (pane) {
        var which = pane.getAttribute("data-pane");
        if (which === "2") card.sol2Mode = mode;
        else card.solMode = mode;
        pane.classList.remove("mode-text", "mode-image", "mode-ink");
        pane.classList.add("mode-" + mode);
        Array.prototype.forEach.call(pane.querySelectorAll("[data-solmode]"), function (b) {
          b.classList.toggle("on", b.getAttribute("data-solmode") === mode);
        });
        if (mode === "ink") {
          var cvI = pane.querySelector("canvas.ink-layer");
          var inp0 = pane.querySelector(".mf");
          if (inp0) inp0.blur();
          setTimeout(function () {
            if (!cvI) return;
            var kI = cvI.getAttribute("data-ink") || "";
            var jI = kI.lastIndexOf(":");
            var cI = findCard(kI.slice(0, jI));
            if (cI) inkResize(cvI, (cI.ink || {})[kI.slice(jI + 1)]);
          }, 30);
        }
      } else {
        card.solMode = mode;
        cardEl.classList.remove("mode-text", "mode-image", "mode-ink");
        cardEl.classList.add("mode-" + mode);
        Array.prototype.forEach.call(cardEl.querySelectorAll("[data-solmode]"), function (b) {
          b.classList.toggle("on", b.getAttribute("data-solmode") === mode);
        });
        if (mode === "ink") {
          var inpR = cardEl.querySelector(".mf");
          if (inpR) inpR.blur();
          var cvR = cardEl.querySelector(".c-b > canvas.ink-layer");
          setTimeout(function () {
            if (cvR) inkResize(cvR, (card.ink || {}).solution);
          }, 30);
        }
      }
      save();
      return;
    }

    var pen = e.target.closest("[data-ink-pen]");
    if (pen) {
      var paneEl = pen.closest(".sol-pane");
      if (paneEl) {
        var on = !paneEl.classList.contains("inking");
        paneEl.classList.toggle("inking", on);
        pen.setAttribute("aria-pressed", on ? "true" : "false");
        pen.classList.toggle("on", on);
        if (on) {
          var inp = paneEl.querySelector(".mf");
          if (inp) inp.blur();
        }
      }
      return;
    }

    var wd = e.target.closest("[data-inkw]");
    if (wd) {
      var paneW = wd.closest(".sol-pane");
      var cardW = paneW ? findCard(paneW.closest("[data-sol]").getAttribute("data-sol")) : null;
      if (cardW) {
        cardW.inkW = parseInt(wd.getAttribute("data-inkw"), 10) || 2;
        Array.prototype.forEach.call(pages.querySelectorAll("[data-inkw]"), function (b) {
          b.classList.toggle("on", parseInt(b.getAttribute("data-inkw"), 10) === cardW.inkW);
        });
        save();
      }
      return;
    }

    var dm = e.target.closest("[data-draftmode]");
    if (dm) {
      var hostC = dm.closest(".c");
      var cardD = hostC ? findCard(hostC.closest("[data-card]").getAttribute("data-card")) : null;
      if (cardD) {
        var mD = dm.getAttribute("data-draftmode");
        if (hostC.classList.contains("c-board")) cardD.boardMode = mD;
        else cardD.draftMode = mD;
        renderAll();
        save();
      }
      return;
    }

    var cl = e.target.closest("[data-inkc]");
    if (cl) {
      var hostC2 = cl.closest("[data-card]");
      var cardC2 = hostC2 ? findCard(hostC2.getAttribute("data-card")) : null;
      if (cardC2) {
        cardC2.inkColor = cl.getAttribute("data-inkc") || "ink";
        Array.prototype.forEach.call(pages.querySelectorAll("[data-inkc]"), function (b) {
          b.classList.toggle("on", b.getAttribute("data-inkc") === cardC2.inkColor);
        });
        save();
      }
      return;
    }

    /* 放大写：把这一格铺满整屏 */
    var ex = e.target.closest("[data-inkexpand]");
    if (ex) {
      /* 按钮在 .c-h 里，画布在同级 .c-b 里，所以要从整张卡往下找 */
      var hostX = ex.closest(".c") || ex.closest(".sol-pane");
      var cvX = hostX ? hostX.querySelector("canvas.ink-layer") : null;
      if (cvX) openBig(cvX);
      return;
    }

    var erBtn = e.target.closest("[data-inkeraser]");
    if (erBtn) {
      var hostE = erBtn.closest("[data-card]");
      var cardE = hostE ? findCard(hostE.getAttribute("data-card")) : null;
      if (cardE) {
        cardE.inkEraser = !cardE.inkEraser;
        Array.prototype.forEach.call(pages.querySelectorAll("[data-inkeraser]"), function (b) {
          b.classList.toggle("on", !!cardE.inkEraser);
        });
        document.body.classList.toggle("ink-eraser", !!cardE.inkEraser);
        toast(cardE.inkEraser ? "橡皮擦：划哪儿擦哪儿" : "回到笔");
        save();
      }
      return;
    }

    var del = e.target.closest("[data-del]");
    if (del) {
      var id = del.getAttribute("data-del");
      if (await ask("删除这一张错题卡？\n删了可以按 Ctrl+Z 撤回。")) {
        state.cards = state.cards.filter(function (c) { return c.id !== id; });
        renderAll();
        save();
      }
      return;
    }

    var pen = e.target.closest("[data-pen]");
    if (pen) {
      e.stopPropagation();
      var sp = pen.closest(".slot");
      if (sp) {
        sp.classList.toggle("pen");
        pen.classList.toggle("on", sp.classList.contains("pen"));
      }
      return;
    }

    var td = e.target.closest(".thumb-del");
    if (td) {
      e.stopPropagation();
      removeImage(td.getAttribute("data-card") + ":" + td.getAttribute("data-slot"),
        parseInt(td.getAttribute("data-i"), 10));
      return;
    }

    var slot = e.target.closest(".slot");
    if (slot && !slot.classList.contains("has")) {
      var sk = slot.getAttribute("data-slot");
      if (!sk || slotHasImage(sk)) return;
      pendingSlot = sk;
      activeSlot = sk;
      fileInput.click();
    }
  });

  /* 点任何不属于空白图框的地方（文字、标题、别的卡片、空白处）都清掉待贴图槽位，
     否则过很久在别处 Ctrl+V，截图会悄悄塞进上一道题的格子里。
     长按空白图框不触发 click，这里按下时就把它记成当前槽位，长按粘贴才认得准。 */
  document.addEventListener("pointerdown", function (e) {
    var t = e.target;
    var s = t && t.closest ? t.closest(".slot") : null;
    if (!s || s.classList.contains("has")) {
      pendingSlot = null;
      activeSlot = null;
      return;
    }
    activeSlot = s.getAttribute("data-slot");
    pendingSlot = activeSlot;
  }, true);

  pages.addEventListener("focusin", function (e) {
    var t = e.target;
    var s = t && t.closest ? t.closest(".slot") : null;
    if (s && !s.classList.contains("has")) activeSlot = s.getAttribute("data-slot");
  });

  var KEY_RE = /(?:^|[^\w]|\d)(sqrt|cbrt|pi|theta|alpha|beta|delta|le|ge|ne|approx|times|div|pm|deg|infty|angle|perp|parallel)$/;

  function doConvert(ed, node, start, word, follow) {
    if (!node || !node.isConnected) return;
    var end = Math.min(node.data.length, start + word.length);
    if (end <= start) return;

    var r = document.createRange();
    r.setStart(node, start);
    r.setEnd(node, end);
    r.deleteContents();

    var a = buildAtom(SYMBOLS[word] || word);
    r.insertNode(a.node);

    if (follow) {
      /* 关键字后面跟的是运算符：光标放到原子后面，再补上那个字符 */
      caretAfter(a.node);
      var sel = window.getSelection();
      if (sel.rangeCount) {
        var tn = document.createTextNode(follow);
        sel.getRangeAt(0).insertNode(tn);
        setCaret(tn, true);
      }
    } else {
      var cn = a.caret ? (a.caret.firstChild || a.caret) : a.node;
      setCaret(cn, true);
      setTimeout(function () {
        if (cn.isConnected) setCaret(cn, true);
      }, 0);
    }

    afterEdit(ed);
  }

  pages.addEventListener("beforeinput", function (e) {
    var t = e.target;
    if (!t.classList || !t.classList.contains("mf")) return;
    if (e.inputType !== "insertText" || !e.data) return;

    var sel = window.getSelection();
    if (!sel.rangeCount) return;
    var r = sel.getRangeAt(0);
    if (!r.collapsed) return;

    var node = r.startContainer;
    if (node.nodeType !== 3) return;

    var before = node.data.slice(0, r.startOffset);
    var ch = e.data;

    /* 斜杠：把前面的数字/字母变成分子，光标跳进分母（Desmos 那种） */
    if (ch === "/") {
      var tok = /([A-Za-z0-9.π]+)$/.exec(before);
      if (!tok) return;
      e.preventDefault();
      var st = r.startOffset - tok[1].length;
      var cut = document.createRange();
      cut.setStart(node, st);
      cut.setEnd(node, r.startOffset);
      cut.deleteContents();

      var frac = document.createElement("span");
      frac.className = "frac";
      var num = document.createElement("span");
      num.className = "num";
      num.textContent = tok[1];
      var den = document.createElement("span");
      den.className = "den";
      den.textContent = ZW;
      frac.appendChild(num);
      frac.appendChild(den);
      cut.insertNode(frac);
      setCaret(den.firstChild, true);
      afterEdit(t);
      return;
    }

    /* <= >= != -> 这种两字符运算符直接合成一个符号，* 变 × */
    var PAIRS = { "<=": "\u2264", ">=": "\u2265", "!=": "\u2260", "->": "\u2192", "+-": "\u00b1" };
    var two = before.slice(-1) + ch;
    if (PAIRS[two] || ch === "*") {
      e.preventDefault();
      var node2 = document.createTextNode(PAIRS[two] || "\u00d7");
      if (PAIRS[two]) {
        var cut2 = document.createRange();
        cut2.setStart(node, Math.max(0, r.startOffset - 1));
        cut2.setEnd(node, r.startOffset);
        cut2.deleteContents();
        cut2.insertNode(node2);
      } else {
        var ins2 = document.createRange();
        ins2.setStart(node, r.startOffset);
        ins2.setEnd(node, r.startOffset);
        ins2.insertNode(node2);
      }
      setCaret(node2, true);
      afterEdit(t);
      return;
    }

    if (/^[A-Za-z0-9]$/.test(ch)) {
      /* 刚打完关键字的最后一个字母：只有 sqrt / cbrt 打完立刻变，
         其它词（pi / perp / times…）等空格或运算符再变，
         否则 "perpendicular" 会被拆成 "⊥endicular" */
      var m1 = (before + ch).match(KEY_RE);
      if (!m1) return;
      if (m1[1] !== "sqrt" && m1[1] !== "cbrt") return;
      e.preventDefault();
      doConvert(t, node, r.startOffset + 1 - m1[1].length, m1[1], "");
      return;
    }

    /* 空格 / 运算符 / 括号：先把前面的关键字换成符号 */
    var m2 = before.match(KEY_RE);
    if (!m2) return;
    e.preventDefault();
    doConvert(t, node, r.startOffset - m2[1].length, m2[1], ch === "(" ? "" : ch);
  });

  pages.addEventListener("keydown", function (e) {
    var t = e.target;

    if (t.classList && t.classList.contains("mf")) {
      var sel = window.getSelection();
      var rgSel = sel.rangeCount ? sel.getRangeAt(0) : null;
      var atom = rgSel ? atomAround(rgSel.startContainer, t) : null;

      /* Chrome 有时把光标停成「元素级」offset（就贴在根号/上标后面），
         这时容器是编辑区本身，得看前后兄弟节点才知道挨着哪个原子 */
      var bnd = null;
      if (!atom && rgSel && rgSel.collapsed && rgSel.startContainer === t) {
        var kk = rgSel.startOffset;
        var pv = kk > 0 ? t.childNodes[kk - 1] : null;
        var nx = kk < t.childNodes.length ? t.childNodes[kk] : null;
        if (pv && isAtomEl(pv)) bnd = { el: pv, side: "after" };
        else if (nx && isAtomEl(nx)) bnd = { el: nx, side: "before" };
      }

      var fr = fracAround(sel.rangeCount ? sel.getRangeAt(0).startContainer : null, t);
      if (fr && e.key === "Backspace") {
        var den = fr.querySelector(".den");
        if (den && !den.textContent.replace(/\u200b/g, "")) {
          e.preventDefault();
          var numEl = fr.querySelector(".num");
          var tn = document.createTextNode((numEl ? numEl.textContent : "") + "/");
          fr.parentNode.replaceChild(tn, fr);
          setCaret(tn, true);
          afterEdit(t);
          return;
        }
      }

      if (atom) {
        if (e.key === " " || e.key === "Spacebar") {
          e.preventDefault();
          /* 根号还空着的时候按空格不算结束，省得手滑就跳出去 */
          if ((atom.textContent || "").replace(/\u200b/g, "").length) {
            exitAtom(atom, true);
            afterEdit(t);
          }
          return;
        }
        if (e.key === "Enter") {
          e.preventDefault();
          exitAtom(atom, false);
          lineBreak();
          afterEdit(t);
          return;
        }
        /* 光标停在根号/上标末尾按 → ，或者开头按 ← ，就跳出去 */
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          var rg = sel.rangeCount ? sel.getRangeAt(0) : null;
          if (rg && rg.collapsed) {
            var tail = document.createRange();
            tail.selectNodeContents(atom);
            tail.setStart(rg.endContainer, rg.endOffset);
            var emptyTail = !tail.toString().replace(/\u200b/g, "");
            if (e.key === "ArrowRight" && emptyTail) {
              e.preventDefault();
              exitAtom(atom, false);
              return;
            }
            if (e.key === "ArrowLeft") {
              var head = document.createRange();
              head.selectNodeContents(atom);
              head.setEnd(rg.startContainer, rg.startOffset);
              if (!head.toString().replace(/\u200b/g, "")) {
                e.preventDefault();
                caretBefore(outerAtom(atom));
                return;
              }
            }
          }
        }
      } else if (bnd) {
        var bText = (bnd.el.textContent || "").replace(/\u200b/g, "").length > 0;
        if ((e.key === " " || e.key === "Spacebar") && bnd.side === "after" && bText) {
          e.preventDefault();
          exitAtom(bnd.el, true);
          afterEdit(t);
          return;
        }
        if (e.key === "ArrowRight" && bnd.side === "after") {
          e.preventDefault();
          exitAtom(bnd.el, false);
          return;
        }
        if (e.key === "ArrowLeft" && bnd.side === "before") {
          e.preventDefault();
          caretBefore(outerAtom(bnd.el));
          return;
        }
      } else if (e.key === "^" || e.key === "_") {
        e.preventDefault();
        insertAtom(e.key === "^" ? "sup" : "sub");
        return;
      }
    }

    var slot = e.target.closest && e.target.closest(".slot");
    if (slot && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      if (!slot.classList.contains("has")) {
        pendingSlot = slot.getAttribute("data-slot");
        activeSlot = pendingSlot;
        fileInput.click();
      }
    }
  });

