  /* ---------------- 光标 ---------------- */

  function setCaret(node, atEnd) {
    var r = document.createRange();
    if (node.nodeType === 3) {
      r.setStart(node, atEnd ? node.data.length : 0);
    } else {
      r.selectNodeContents(node);
      r.collapse(false);
    }
    r.collapse(true);
    var s = window.getSelection();
    s.removeAllRanges();
    s.addRange(r);
  }

  function caretAfter(el) {
    /* 光标必须落在文本节点里，直接给元素级 offset 浏览器会插进原子内部 */
    var t = el.nextSibling;
    if (!t || t.nodeType !== 3) {
      t = document.createTextNode(ZW);
      el.parentNode.insertBefore(t, el.nextSibling);
    } else if (!t.data.length) {
      t.data = ZW;   /* 空的文本节点浏览器会把光标挪进原子，补一个零宽字符 */
    }
    setCaret(t, true);
  }

  function atomAround(node, ed) {
    var n = node.nodeType === 1 ? node : node.parentNode;
    while (n && n !== ed) {
      if (n.classList && n.classList.contains("rad-in")) return n;
      if (n.classList && n.classList.contains("frac")) return n;
      var t = n.tagName;
      if (t === "SUP" || t === "SUB") return n;
      n = n.parentNode;
    }
    return null;
  }

  function isAtomEl(el) {
    if (!el || el.nodeType !== 1) return false;
    var tg = el.tagName;
    if (tg === "SUP" || tg === "SUB") return true;
    return !!(el.classList && (el.classList.contains("rad") || el.classList.contains("frac")));
  }

  function fracAround(node, ed) {
    var n = node ? (node.nodeType === 1 ? node : node.parentNode) : null;
    while (n && n !== ed) {
      if (n.classList && n.classList.contains("frac")) return n;
      n = n.parentNode;
    }
    return null;
  }

  /* 根号内层 → 整个根号 */
  function outerAtom(el) {
    var p = el.parentNode;
    if (el.classList && el.classList.contains("rad-in") &&
        p && p.classList && p.classList.contains("rad")) return p;
    return el;
  }

  function caretBefore(el) {
    var t = el.previousSibling;
    if (!t || t.nodeType !== 3) {
      t = document.createTextNode(ZW);
      el.parentNode.insertBefore(t, el);
    } else if (!t.data.length) {
      t.data = ZW;
    }
    setCaret(t, false);
  }

  function exitAtom(el, withSpace) {
    var out = outerAtom(el);
    caretAfter(out);
    if (withSpace) {
      var t = document.createTextNode(" ");
      var r = window.getSelection().getRangeAt(0);
      r.insertNode(t);
      setCaret(t, true);
    }
  }

  function lineBreak() {
    var sel = window.getSelection();
    if (!sel.rangeCount) return;
    var r = sel.getRangeAt(0);
    var br = document.createElement("br");
    var t = document.createTextNode(ZW);
    r.insertNode(br);
    br.parentNode.insertBefore(t, br.nextSibling);
    setCaret(t, true);
  }

