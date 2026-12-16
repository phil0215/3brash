  /* 列表行「⋯」：移到文件夹、删除（拆分自原文件，顺序由文件名决定，别改名） */
  /* ---------- 改题名 / 移到别的文件夹：列表里那个「⋯」 ---------- */
  var IMENU = null, imenuFor = null;

  function closeIMenu() { if (IMENU) IMENU.hidden = true; imenuFor = null; }

  function openIMenu(id, anchor) {
    if (!IMENU) {
      IMENU = document.createElement("div");
      IMENU.className = "fold-menu imenu";
      IMENU.hidden = true;
      document.body.appendChild(IMENU);
      IMENU.addEventListener("mousedown", function (e) { e.stopPropagation(); });
      IMENU.addEventListener("click", function (e) {
        var mv = e.target.closest("[data-move]");
        if (mv && imenuFor) {
          var to = mv.getAttribute("data-move");
          var it = allItems().filter(function (x) { return x.id === imenuFor; })[0];
          closeIMenu();
          if (!it) return;
          it.folder = to === "math" || to === "read" ? "" : to;
          if (window.CUOTI_SAVE) window.CUOTI_SAVE();
          renderAll();
          var tf = loadFolders().filter(function (x) { return x.id === (to === "math" || to === "read" ? it.mode : to); })[0];
          if (tf && window.CUOTI_TOAST) window.CUOTI_TOAST("已移到「" + tf.name + "」");
          return;
        }
        var dl = e.target.closest("[data-idel]");
        if (dl && imenuFor) {
          var xid = imenuFor;
          closeIMenu();
          if (window.CUOTI_DEL) window.CUOTI_DEL(xid);
          setTimeout(renderAll, 600);
        }
      });
    }
    imenuFor = id;
    var it = allItems().filter(function (x) { return x.id === id; })[0];
    var here = it ? folderOf(it) : "";
    var rows = loadFolders().filter(function (f) {
      /* 数学题进阅读本是另一套版式，不给这个入口，免得搬过去排版全乱 */
      if (f.builtin && !(it && f.id === it.mode)) return false;
      /* 「移到」里露出本题现在所在的文件夹没有意义，点也点不动 */
      return f.id !== here;
    }).map(function (f) {
      return '<button class="fm-i" data-move="' + esc(f.id) + '" type="button">' +
        '<span class="fm-dot" style="background:' + esc(f.color || "#c98a63") + '"></span>' + esc(f.name) + '</button>';
    }).join("");
    if (!rows) rows = '<div class="fm-none">没有可移到的自建文件夹<br><span>点侧栏「文件夹」旁的 ＋ 新建一个，就能搬进去</span></div>';
    IMENU.innerHTML = '<div class="fm-lab">移到</div>' + rows +
      '<div class="fm-sep"></div>' +
      '<button class="fm-i danger" data-idel="1" type="button">删除这道题</button>';
    IMENU.hidden = false;
    var r = anchor.getBoundingClientRect();
    var w = IMENU.offsetWidth || 180, h = IMENU.offsetHeight || 200;
    var left = Math.min(r.right - w, window.innerWidth - w - 12);
    if (left < 12) left = 12;
    var top = r.bottom + 6;
    if (top + h > window.innerHeight - 12) top = Math.max(12, r.top - h - 6);
    IMENU.style.left = left + "px";
    IMENU.style.top = top + "px";
  }

  document.addEventListener("mousedown", function (e) {
    if (!IMENU || IMENU.hidden) return;
    if (e.target.closest && (e.target.closest(".imenu") || e.target.closest("[data-imenu]"))) return;
    closeIMenu();
  }, true);
