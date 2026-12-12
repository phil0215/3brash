/* ===================================================================
   首页列表的缩略图。
   错题本第一眼想认出"是哪道题"，看的是那张题图，不是标题。
   所以每道题存一张 88×116 的小 JPEG（约 6KB），塞在索引里，
   老卡片没有这张图就先不显示，打开过一次、保存一次就补上。
   生成放在保存之后异步做，不挡保存、不挡打字。
   =================================================================== */
(function () {
  if (window.CUOTI_THUMB) return;
  var tried = {};   /* id → 上次那张图的指纹，换了图要重算 */

  function firstImage(d) {
    var cards = (d && d.cards) || [];
    var order = ["draft", "blank", "cod", "sol", "answer", "ans"];
    for (var c = 0; c < cards.length; c++) {
      var im = cards[c].images || {};
      for (var i = 0; i < order.length; i++) {
        var a = im[order[i]];
        if (a && a.length && a[0]) return a[0];
      }
    }
    for (var c2 = 0; c2 < cards.length; c2++) {
      var m = cards[c2].images || {};
      for (var k in m) {
        if (m.hasOwnProperty(k) && m[k] && m[k].length && m[k][0]) return m[k][0];
      }
    }
    return "";
  }

  /* entry: 索引里那一条（有 data 的那个）; done: 生成完回调 */
  window.CUOTI_THUMB = function (entry, done) {
    if (!entry || !entry.id || !entry.data) return;
    var src = firstImage(entry.data);
    if (!src) { tried[entry.id] = ""; return; }
    /* 同一道题换过图，缩略图还留着上一张——用长度 + 末位字符当指纹，
       不一样就重算。比整串 dataURL 比较省事，也不会漏得太勤。 */
    var sig = src.length + ":" + src.charCodeAt(src.length - 1);
    if (tried[entry.id] === sig) return;
    tried[entry.id] = sig;
    setTimeout(function () {
      var img = new Image();
      img.onload = function () {
        try {
          var W = 88, H = 116;
          var cv = document.createElement("canvas");
          cv.width = W; cv.height = H;
          var g = cv.getContext("2d");
          g.fillStyle = "#ffffff";
          g.fillRect(0, 0, W, H);
          var s = Math.min(W / img.width, H / img.height);
          var w = Math.max(1, Math.round(img.width * s));
          var h = Math.max(1, Math.round(img.height * s));
          g.drawImage(img, Math.round((W - w) / 2), Math.round((H - h) / 2), w, h);
          entry.thumb = cv.toDataURL("image/jpeg", 0.7);
          if (typeof done === "function") done();
        } catch (e) {}
      };
      img.onerror = function () {};
      img.src = src;
    }, 0);
  };
})();
