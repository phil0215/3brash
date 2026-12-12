  /* ---------------- 存档 ---------------- */

  /* 读存档并补齐字段，读不到返回 null */

  /* 有没有真的写过东西（纯空卡片不算）。
     mode 可选：判断别的条目时必须带上它，否则会拿当前页的字段名去查，
     阅读的条目会被当成空的。 */
  function hasContent(d, mode) {
    if (!d || !d.cards) return false;
    var _m0 = MODE;
    if (mode) MODE = (mode === "read") ? "read" : "math";
    try {
      return _hasContentIn(d);
    } finally {
      MODE = _m0;
    }
  }

  function _hasContentIn(d) {
    return d.cards.some(function (c) {
      if (c.reasons && c.reasons.length) return true;
      var t = c.text || {};
      var tk = textKeys();
      for (var i = 0; i < tk.length; i++) {
        if (plainOf(t[tk[i]] || "").trim()) return true;
      }
      var im = c.images || {};
      var ik = imgKeys();
      for (var j = 0; j < ik.length; j++) {
        if ((im[ik[j]] || []).length) return true;
      }
      /* 手写也算写过：存的是 dataURL，空白画布串很短，超过这个长度才算落过笔 */
      var ink = c.ink || {};
      for (var kk in ink) {
        if (ink[kk] && String(ink[kk]).length > 200) return true;
      }
      return false;
    });
  }

  /* 打开先给全新一张；上次有内容的话挂在「继续上次」上，点了才回来 */
  var pendingSaved = null;

