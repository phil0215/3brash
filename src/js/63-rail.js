/* ===================================================================
   首页 v2：左边文件夹（数学 / 阅读 / 自己加的），右边这一堆错题
   —— 文件夹能改颜色、能重命名；右下角常驻一个加号
   =================================================================== */
(function () {
  var FKEY = "cuoti:folders:v1";
  var CKEY = "cuoti:cur-folder";
  var COLORS = ["#c98a63", "#8fa8c8", "#8fb89b", "#c9a35f", "#b58fb8", "#9a9a9a"];
  var BUILTIN = [
    { id: "math", name: "数学", color: "#c98a63", builtin: "math" },
    { id: "read", name: "阅读", color: "#8fa8c8", builtin: "read" }
  ];

  var elFolders = document.getElementById("sideFolders");
  var elTitle = document.getElementById("m2Title");
  var elCount = document.getElementById("m2Count");
  var elBody = document.getElementById("m2Body");
  var elLastName = document.getElementById("sideLastName");
  if (!elFolders || !elBody) return;

  var cur = "math";
  try { cur = localStorage.getItem(CKEY) || "math"; } catch (e) {}

  function loadFolders() {
    var extra = [];
    try { extra = JSON.parse(localStorage.getItem(FKEY) || "[]") || []; } catch (e) { extra = []; }
    return BUILTIN.concat(extra.filter(function (f) { return f && f.id && f.id !== "math" && f.id !== "read"; }));
  }
  function saveExtra(all) {
    var extra = all.filter(function (f) { return !f.builtin; });
    try { localStorage.setItem(FKEY, JSON.stringify(extra)); } catch (e) {}
  }
  function allItems() {
    var L = window.CUOTI_LIB;
    return (L && L.items) ? L.items : [];
  }
  function folderOf(it) { return it.folder || (it.mode === "read" ? "read" : "math"); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }
  function day(ts) {
    var d = new Date(ts || Date.now());
    return d.getFullYear() + "." + (d.getMonth() + 1) + "." + d.getDate();
  }

  function renderSide() {
    var folders = loadFolders();
    var items = allItems();
    elFolders.innerHTML = folders.map(function (f) {
      var n = items.filter(function (it) { return folderOf(it) === f.id; }).length;
      return '<button class="fitem' + (f.id === cur ? " on" : "") + '" data-folder="' + esc(f.id) + '" type="button">' +
        '<span class="fdot" style="background:' + esc(f.color || "#c98a63") + '"></span>' +
        '<span class="fname">' + esc(f.name) + '</span>' +
        '<i>' + (n || "") + '</i></button>';
    }).join("");
    /* 上次打开 */
    var last = null;
    try { last = JSON.parse(localStorage.getItem("cuoti:last-open") || "null"); } catch (e) {}
    if (last && last.title) {
      elLastName.textContent = last.title;
      elLastName.classList.add("has");
    } else {
      elLastName.textContent = "还没有";
      elLastName.classList.remove("has");
    }
  }

  function renderMain() {
    var folders = loadFolders();
    var f = folders.filter(function (x) { return x.id === cur; })[0] || folders[0];
    if (!f) return;
    elTitle.textContent = f.name;
    elTitle.style.setProperty("--fc", f.color || "#c98a63");
    var items = allItems().filter(function (it) { return folderOf(it) === f.id; })
      .sort(function (a, b) { return (b.updated || 0) - (a.updated || 0); });
    elCount.textContent = items.length ? items.length + " 份" : "";
    if (!items.length) {
      elBody.innerHTML = '<div class="m2-empty"><b>这里还空着</b><span>右下角的加号，选个模板就开始了</span></div>';
      return;
    }
    elBody.innerHTML = items.map(function (it) {
      var n = it.pc || (it.data && it.data.cards ? it.data.cards.length : 0);
      return '<div class="mitem" data-open="' + esc(it.id) + '">' +
        '<span class="mfolder"><span class="fdot" style="background:' + esc(f.color || "#c98a63") + '"></span></span>' +
        '<div class="mmain"><b>' + esc(it.title || "未命名") + '</b>' +
        '<i>' + day(it.updated) + (n ? " · " + n + " 道" : "") + '</i></div>' +
        '<button class="mopen" data-open="' + esc(it.id) + '" type="button">打开 →</button>' +
        '<button class="mdel" data-del="' + esc(it.id) + '" type="button" aria-label="删除">×</button>' +
        '</div>';
    }).join("");
  }

  function renderAll() { renderSide(); renderMain(); }

  elFolders.addEventListener("click", function (e) {
    var t = e.target.closest("[data-folder]");
    if (!t) return;
    cur = t.getAttribute("data-folder");
    try { localStorage.setItem(CKEY, cur); } catch (e2) {}
    renderAll();
  });

  elBody.addEventListener("click", function (e) {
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

  document.getElementById("sideAdd").addEventListener("click", function () {
    var folders = loadFolders();
    var n = folders.filter(function (f) { return !f.builtin; }).length + 1;
    var f = { id: "f" + Date.now().toString(36), name: "文件夹 " + n, color: COLORS[(folders.length) % COLORS.length] };
    folders.push(f);
    saveExtra(folders);
    cur = f.id;
    try { localStorage.setItem(CKEY, cur); } catch (eX) {}
    renderAll();
    var btn = elFolders.querySelector('[data-folder="' + f.id + '"]');
    if (btn) {
      btn.addEventListener("contextmenu", function (ev) {
        ev.preventDefault();
        var name = window.prompt("文件夹名字", f.name);
        if (name) { rename(f.id, name.trim()); }
      });
    }
  });

  function rename(id, name) {
    var all = loadFolders();
    all.forEach(function (f) { if (f.id === id) f.name = name; });
    saveExtra(all);
    renderAll();
  }

  /* 自定义文件夹：右键改名、点色点换颜色 */
  elFolders.addEventListener("contextmenu", function (e) {
    var t = e.target.closest("[data-folder]");
    if (!t) return;
    var id = t.getAttribute("data-folder");
    var f = loadFolders().filter(function (x) { return x.id === id; })[0];
    if (!f || f.builtin) return;
    e.preventDefault();
    var name = window.prompt("文件夹名字", f.name);
    if (name) rename(id, name.trim());
  });
  elFolders.addEventListener("click", function (e) {
    var dot = e.target.closest(".fdot");
    if (!dot) return;
    e.stopPropagation();
    var t = dot.closest("[data-folder]");
    var id = t.getAttribute("data-folder");
    var all = loadFolders();
    var f = all.filter(function (x) { return x.id === id; })[0];
    if (!f || f.builtin) return;
    var i = COLORS.indexOf(f.color);
    f.color = COLORS[(i + 1) % COLORS.length];
    saveExtra(all);
    renderAll();
  });

  document.getElementById("sideLast").addEventListener("click", function () {
    var last = null;
    try { last = JSON.parse(localStorage.getItem("cuoti:last-open") || "null"); } catch (e) {}
    if (!last || !last.id) { renderSide(); return; }
    var it = allItems().filter(function (x) { return x.id === last.id; })[0];
    if (it && window.CUOTI_OPEN) window.CUOTI_OPEN(it.id);
  });

  /* 数据是异步载进来的，隔一会儿对一次，省得首页空白 */
  var sig = "";
  setInterval(function () {
    var ns = allItems().length + "|" + cur + "|" + (window.CUOTI_LIB ? 1 : 0);
    if (ns !== sig) { sig = ns; renderAll(); }
  }, 500);

  window.HOME2_REFRESH = renderAll;
  window.setTimeout(renderAll, 300);
})();

