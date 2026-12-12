/* ===================================================================
   快捷键：Ctrl/Cmd + S 存，Ctrl/Cmd + N 新建
   —— 这东西用的人一天几十次，没有的话每次都要去找按钮
   =================================================================== */
(function () {
  document.addEventListener("keydown", function (e) {
    if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
    var k = (e.key || "").toLowerCase();
    if (k === "s") {
      var sv = document.getElementById("saveBtn");
      if (!sv || sv.offsetParent === null) return;
      e.preventDefault();
      sv.click();
    } else if (k === "n") {
      var nb = document.getElementById("newBtn");
      if (!nb) return;
      e.preventDefault();
      nb.click();
    }
  }, true);
})();
