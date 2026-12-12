  /* 文件夹「⋯」：重命名、换色、删除（拆分自原文件，顺序由文件名决定，别改名） */
  /* ---------- 「⋯」小菜单 ---------- */
  var MENU = null, menuFor = null;

  function buildMenu() {
    MENU = document.createElement("div");
    MENU.className = "fold-menu";
    MENU.hidden = true;
    MENU.innerHTML = '<button class="fm-i" data-act="rename" type="button">重命名</button>' +
      '<div class="fm-lab">颜色</div><div class="fm-colors"></div>' +
      '<div class="fm-sep"></div>' +
      '<button class="fm-i danger" data-act="drop" type="button" hidden>删除文件夹</button>';
    document.body.appendChild(MENU);
    MENU.addEventListener("mousedown", function (e) { e.stopPropagation(); });
    MENU.addEventListener("click", function (e) {
      var c = e.target.closest(".fm-c");
      if (c && menuFor) { setFolder(menuFor, { color: c.getAttribute("data-c") }); closeMenu(); return; }
      var r = e.target.closest('[data-act="rename"]');
      if (r && menuFor) { var id = menuFor; closeMenu(); beginRename(id); return; }
      var dr = e.target.closest('[data-act="drop"]');
      if (dr && menuFor) { var did = menuFor; closeMenu(); dropFolder(did); }
    });
    return MENU;
  }

  function openMenu(id, anchor) {
    if (!MENU) buildMenu();
    menuFor = id;
    var f = loadFolders().filter(function (x) { return x.id === id; })[0] || {};
    MENU.querySelector(".fm-colors").innerHTML = COLORS.map(function (c) {
      return '<button class="fm-c' + (c === f.color ? " on" : "") + '" type="button" data-c="' + c +
        '" style="background:' + c + '" aria-label="' + c + '"></button>';
    }).join("");
    MENU.querySelector('[data-act="drop"]').hidden = !!f.builtin;
    MENU.hidden = false;
    var r = anchor.getBoundingClientRect();
    var w = MENU.offsetWidth || 168, h = MENU.offsetHeight || 96;
    /* 右对齐到侧栏内侧：原来骑在侧栏分界线上，看着像掉在半空 */
    var side = document.querySelector(".side");
    var box = side ? side.getBoundingClientRect() : null;
    var left = box ? Math.min(r.right - w, box.right - 8 - w) : r.right - w;
    if (left < 8) left = 8;
    if (left + w > window.innerWidth - 10) left = Math.max(10, window.innerWidth - w - 10);
    var top = r.bottom + 4;
    if (top + h > window.innerHeight - 10) top = Math.max(10, r.top - h - 4);
    MENU.style.left = Math.max(10, left) + "px";
    MENU.style.top = top + "px";
  }
  function closeMenu() { if (MENU) MENU.hidden = true; menuFor = null; }

  document.addEventListener("mousedown", function (e) {
    if (!MENU || MENU.hidden) return;
    if (e.target.closest && (e.target.closest(".fold-menu") || e.target.closest("[data-more]"))) return;
    closeMenu();
  }, true);
  window.addEventListener("resize", closeMenu);
  document.addEventListener("scroll", closeMenu, true);

  function dropFolder(id) {
    var folders = loadFolders();
    var f = folders.filter(function (x) { return x.id === id; })[0];
    if (!f || f.builtin) return;
    var n = allItems().filter(function (it) { return folderOf(it) === id; }).length;
    var msg = n ? ("删掉「" + f.name + "」？里面的 " + n + " 道题会退回数学 / 阅读，不会丢。")
                : ("删掉空文件夹「" + f.name + "」？");
    var askFn = window.CUOTI_ASK || function (m) { return Promise.resolve(window.confirm(m)); };
    askFn(msg).then(function (ok) {
      if (!ok) return;
      allItems().forEach(function (it) {
        if (folderOf(it) === id) it.folder = "";
      });
      if (window.CUOTI_SAVE) window.CUOTI_SAVE();
      saveExtra(rawExtra().filter(function (x) { return x.id !== id; }));
      if (cur === id) { cur = "math"; try { localStorage.setItem(CKEY, cur); } catch (e) {} }
      renderAll();
    });
  }
