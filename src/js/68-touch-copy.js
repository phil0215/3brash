/* ===================================================================
   触屏上的话得换个说法。
   原来空槽写着"拖进来 / Ctrl+V 粘贴"——手机没有鼠标、没有 Ctrl；
   导入面板也写着"拖图片 / PDF 进来"。这些话在手机上等于没说，
   还会让人以为自己用错了。这里只换文案，不动结构。
   注意 FORM 是 config 里的 const，不在 window 上，别用 window.FORM 判空。
   =================================================================== */
(function () {
  var touch = window.matchMedia && window.matchMedia("(hover:none) and (pointer:coarse)").matches;
  if (!touch) return;

  var SLOT_TIP = "点一下选图，或长按粘贴";

  if (typeof FORM !== "undefined" && FORM && FORM.hints) {
    try {
      FORM.hints.draft = SLOT_TIP;
      FORM.hints.blank = SLOT_TIP;
    } catch (e) {}
  }

  /* 空槽是渲染出来的，改配置不一定赶得上；直接把已有的那句换掉，
     再看一眼后面新长出来的。 */
  function fixSlots(root) {
    var list = (root || document).querySelectorAll(".slot-empty");
    Array.prototype.forEach.call(list, function (el) {
      if (el.getAttribute("data-tip") === "1") return;
      el.setAttribute("data-tip", "1");
      Array.prototype.forEach.call(el.childNodes, function (n) {
        if (n.nodeType === 3 && /上传|粘贴|拖/.test(n.nodeValue || "")) n.nodeValue = SLOT_TIP;
      });
    });
  }
  fixSlots();
  try {
    new MutationObserver(function () { fixSlots(); }).observe(document.body, { childList: true, subtree: true });
  } catch (e) {}

  var drop = document.getElementById("importDrop");
  if (drop) {
    var b = drop.querySelector("b");
    var sp = drop.querySelector("span");
    var em = drop.querySelector("em");
    if (b) b.textContent = "点这里选图片 / PDF";
    if (sp) {
      sp.textContent = "图片按整页进「空题」格，多出来的点图右下角「裁」拖掉。" +
        "PDF 会照着草稿、正确解法、空题、COD、考点翻译这些标题自动分格，认不出就整页放进来。";
    }
    if (em) em.textContent = "也可以长按输入框，粘贴刚截的图";
  }
})();
