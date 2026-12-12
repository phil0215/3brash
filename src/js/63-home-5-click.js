  /* 首页点击代理：侧栏、列表、上次打开（拆分自原文件，顺序由文件名决定，别改名） */
  /* ---------- 点击 ---------- */
  /* 「⋯」必须在 pointerdown 就开：改成 click 的话，
     手指/鼠标按下的那一下会先把行内改名框 blur 掉，blur 里 renderAll()
     把整排重画，等 click 冒上来时节点已经是新的（旧的被拆了），
     于是第一次点「⋯」永远没反应 —— 以前就是这个毛病。 */
  if (scroller) scroller.addEventListener("pointerdown", function (e) {
    var more = e.target.closest("[data-more]");
    if (!more) return;
    e.preventDefault();
    e.stopPropagation();
    var mid = more.getAttribute("data-more");
    if (MENU && !MENU.hidden && menuFor === mid) closeMenu();
    else openMenu(mid, more);
  });

  if (scroller) scroller.addEventListener("click", function (e) {
    var more = e.target.closest("[data-more]");
    if (more) {
      e.preventDefault();
      e.stopPropagation();
      var mid = more.getAttribute("data-more");
      if (!MENU || MENU.hidden) openMenu(mid, more);
      return;
    }
    var t = e.target.closest("[data-folder]");
    if (!t) return;
    cur = t.getAttribute("data-folder");
    try { localStorage.setItem(CKEY, cur); } catch (e2) {}
    renderAll();
  });

  elBody.addEventListener("click", function (e) {
    var im = e.target.closest("[data-imenu]");
    if (im) {
      e.preventDefault();
      e.stopPropagation();
      var iid = im.getAttribute("data-imenu");
      if (IMENU && !IMENU.hidden && imenuFor === iid) closeIMenu();
      else openIMenu(iid, im);
      return;
    }
    var d = e.target.closest("[data-del]");
    if (d) {
      e.stopPropagation();
      var id = d.getAttribute("data-del");
      if (window.CUOTI_DEL) window.CUOTI_DEL(id);
      setTimeout(renderAll, 600);
      return;
    }
    var o = e.target.closest("[data-open]");
    if (o && window.CUOTI_OPEN) window.CUOTI_OPEN(o.getAttribute("data-open"));
  });

  /* 键盘用户 Tab 到列表行，回车/空格就该同鼠标点一下 */
  elBody.addEventListener("keydown", function (e) {
    if (e.key !== "Enter" && e.key !== " ") return;
    var row = e.target.closest && e.target.closest(".mitem[data-open]");
    if (!row) return;
    e.preventDefault();
    if (window.CUOTI_OPEN) window.CUOTI_OPEN(row.getAttribute("data-open"));
  });

  document.getElementById("sideAdd").addEventListener("click", function () {
    var all = loadFolders();
    var n = all.filter(function (f) { return !f.builtin; }).length + 1;
    var f = { id: "f" + Date.now().toString(36), name: "文件夹 " + n, color: COLORS[all.length % COLORS.length] };
    all.push(f);
    saveExtra(all);
    cur = f.id;
    try { localStorage.setItem(CKEY, cur); } catch (eX) {}
    renderAll();
    beginRename(f.id);
  });

  document.getElementById("sideLast").addEventListener("click", function () {
    var last = null;
    try { last = JSON.parse(localStorage.getItem("cuoti:last-open") || "null"); } catch (e) {}
    if (!last || !last.id) { renderSide(); return; }
    var it = allItems().filter(function (x) { return x.id === last.id; })[0];
    if (it && window.CUOTI_OPEN) window.CUOTI_OPEN(it.id);
  });

  /* 数据是异步载进来的，隔一会儿对一次，省得首页空白。
     半秒一次太密：页面切到后台还在跑，白烧电池。放慢到 0.9s，藏起来就不跑。 */
  setInterval(function () {
    if (document.visibilityState === "hidden") return;
    var ns = sigOf();
    if (ns !== sig) renderAll();
  }, 900);
