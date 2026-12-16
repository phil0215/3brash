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
  /* 手机上侧栏 148px 一摊，390 宽的屏只剩一半给列表，条目挤成两行。
     手机上默认收起来，要用点心那个「展开」；没点过的人也不用先去关一次。
     注意：这里只加类，不写存储——免得在手机上自动收起之后，回头用电脑也一直收着。 */
  function autoFoldPhone() {
    var homeEl2 = document.getElementById("home");
    if (window.matchMedia && window.matchMedia("(max-width:620px)").matches) {
      if (homeEl2) homeEl2.classList.add("folded");
      return;
    }
    var pref = null;
    try { pref = localStorage.getItem(FOLD); } catch (e) {}
    if (pref === "1") setFold(true);
  }
  autoFoldPhone();

  /* 点抽屉外面（那层暗色）就收回去 */
  var homeBox = document.getElementById("home");
  if (homeBox) homeBox.addEventListener("click", function (e) {
    if (!window.matchMedia || !window.matchMedia("(max-width:620px)").matches) return;
    if (e.target === homeBox) setFold(true);
  });

  /* 手机抽屉：点完文件夹就收回去，不挡着看列表 */
  document.addEventListener("click", function (e) {
    if (!window.matchMedia || !window.matchMedia("(max-width:620px)").matches) return;
    var f = e.target.closest && e.target.closest("[data-folder]");
    if (f) setFold(true);
  }, true);

  /* 点导航、上次打开、回收站、错因库、反馈、关于，也把抽屉收回去 */
  document.addEventListener("click", function (e) {
    if (!window.matchMedia || !window.matchMedia("(max-width:620px)").matches) return;
    var t = e.target;
    if (t && t.closest && (t.closest("[data-nav]") || t.closest("#fabTrash") || t.closest("#czBtn") ||
        t.closest("#sideLast") || t.closest("#fabFeed") || t.closest("#aboutBtn"))) setFold(true);
  }, true);

  window.HOME2_REFRESH = renderAll;
  /* 给 63-home-7-drag.js 用：拖拽要拿题目、文件夹和重绘，别复制一份逻辑 */
  window.HOME2_API = {
    items: allItems, folders: loadFolders, folderOf: folderOf, render: renderAll,
    move: function (id, to) {
      var it = allItems().filter(function (x) { return x.id === id; })[0];
      if (!it) return null;
      var here = folderOf(it);
      if (here === to) return null;
      it.folder = to === "math" || to === "read" ? "" : to;
      if (window.CUOTI_SAVE) window.CUOTI_SAVE();
      renderAll();
      var tf = loadFolders().filter(function (x) { return x.id === to; })[0];
      if (tf && window.CUOTI_TOAST) window.CUOTI_TOAST("已移到「" + tf.name + "」");
      return tf || null;
    }
  };
  /* 从哪个文件夹点「新建」，就建哪种：阅读文件夹里建出来的是阅读错题 */
  window.HOME2_MODE = function () { return cur === "read" ? "read" : "math"; };
  window.setTimeout(renderAll, 300);
})();
