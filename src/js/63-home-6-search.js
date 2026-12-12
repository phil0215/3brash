  /* 搜索框与侧栏折叠（拆分自原文件，顺序由文件名决定，别改名） */
  /* ---------- 搜错题 ---------- */
  var searchEl = document.getElementById("homeSearch");
  if (searchEl) {
    searchEl.addEventListener("input", function () {
      query = (searchEl.value || "").trim();
      if (query) { renderMain(); } else { renderMain(); }
    });
    searchEl.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        searchEl.value = ""; query = ""; renderMain(); searchEl.blur();
      }
      e.stopPropagation();
    });
  }

  elBody.addEventListener("click", function (e) {
    if (e.target.closest("[data-empty-new]")) {
      var nb = document.getElementById("newBtn");
      if (nb) nb.click();
    }
  });

  /* ---------- 收起 / 展开侧栏 ---------- */
  var FOLD = "cuoti:side-folded";
  function setFold(on) {
    var home = document.getElementById("home");
    if (!home) return;
    home.classList.toggle("folded", !!on);
    try { localStorage.setItem(FOLD, on ? "1" : "0"); } catch (e) {}
  }
  var foldBtn = document.getElementById("sideFold");
  var openBtn = document.getElementById("sideOpen");
  if (foldBtn) foldBtn.addEventListener("click", function () { setFold(true); });
  if (openBtn) openBtn.addEventListener("click", function () { setFold(false); });
  try { if (localStorage.getItem(FOLD) === "1") setFold(true); } catch (e) {}

  window.HOME2_REFRESH = renderAll;
  /* 从哪个文件夹点「新建」，就建哪种：阅读文件夹里建出来的是阅读错题 */
  window.HOME2_MODE = function () { return cur === "read" ? "read" : "math"; };
  window.setTimeout(renderAll, 300);
})();
