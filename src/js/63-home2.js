/* ===================================================================
   首页 v2：左边一栏，上面固定几项，下面才是自己加的文件夹
   —— 每个文件夹右边一个「⋯」，点开能改名、能换颜色
   =================================================================== */
(function () {
  var FKEY = "cuoti:folders:v1";
  var CKEY = "cuoti:cur-folder";
  var COLORS = ["#c98a63", "#8fa8c8", "#8fb89b", "#c9a35f", "#b58fb8", "#9a9a9a"];
  var BUILTIN = [
    { id: "math", name: "数学错题本", color: "#c98a63" },
    { id: "read", name: "阅读错题本", color: "#8fa8c8" }
  ];

  var scroller = document.querySelector(".side-scroll");
  var elFixed = document.getElementById("sideFixed");
  var elFolders = document.getElementById("sideFolders");
  var elTitle = document.getElementById("m2Title");
  var elCount = document.getElementById("m2Count");
  var elBody = document.getElementById("m2Body");
  var elLastName = document.getElementById("sideLastName");
  if (!elFolders || !elBody || !elFixed) return;

  var cur = "math";
  try { cur = localStorage.getItem(CKEY) || "math"; } catch (e) {}
  var query = "";

  function rawExtra() {
    var a = [];
    try { a = JSON.parse(localStorage.getItem(FKEY) || "[]") || []; } catch (e) { a = []; }
    return Array.isArray(a) ? a : [];
  }
  function loadFolders() {
    var extra = rawExtra();
    var over = {};
    extra.forEach(function (f) {
      if (f && (f.id === "math" || f.id === "read")) over[f.id] = f;
    });
    var base = BUILTIN.map(function (b) {
      var o = over[b.id] || {};
      return { id: b.id, name: o.name || b.name, color: o.color || b.color, builtin: b.id };
    });
    var custom = extra.filter(function (f) { return f && f.id && f.id !== "math" && f.id !== "read"; });
    return base.concat(custom);
  }
  function saveExtra(all) {
    try { localStorage.setItem(FKEY, JSON.stringify(all.filter(function (f) { return !f.builtin; }))); } catch (e) {}
  }
  function setFolder(id, patch) {
    var extra = rawExtra();
    var f = extra.filter(function (x) { return x && x.id === id; })[0];
    if (f) { for (var k in patch) { if (Object.prototype.hasOwnProperty.call(patch, k)) f[k] = patch[k]; } }
    else {
      var o = { id: id };
      for (var k2 in patch) { if (Object.prototype.hasOwnProperty.call(patch, k2)) o[k2] = patch[k2]; }
      extra.push(o);
    }
    saveExtra(extra);
    renderAll();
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

  function rowHtml(f, n) {
    return '<button class="fitem' + (f.id === cur ? " on" : "") + '" data-folder="' + esc(f.id) + '" type="button">' +
      '<span class="fdot" style="background:' + esc(f.color || "#c98a63") + '"></span>' +
      '<span class="fname">' + esc(f.name) + '</span>' +
      '<i>' + (n || "") + '</i>' +
      '<span class="fold-more" data-more="' + esc(f.id) + '" role="button" aria-label="更多">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6.4" cy="12" r="2.35"/><circle cx="12" cy="12" r="2.35"/><circle cx="17.6" cy="12" r="2.35"/></svg></span>' +
      '</button>';
  }

  function renderSide() {
    var folders = loadFolders();
    var items = allItems();
    function nOf(id) {
      return items.filter(function (it) { return folderOf(it) === id; }).length;
    }
    elFixed.innerHTML = folders.filter(function (f) { return f.builtin; })
      .map(function (f) { return rowHtml(f, nOf(f.id)); }).join("");
    elFolders.innerHTML = folders.filter(function (f) { return !f.builtin; })
      .map(function (f) { return rowHtml(f, nOf(f.id)); }).join("");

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
    var items = allItems();

    if (query) {
      var q = query.toLowerCase();
      var hits = items.filter(function (it) {
        var hay = [it.title || "", (it.data && it.data.paper) || "", folderName(folders, folderOf(it))].join(" ");
        if (hay.toLowerCase().indexOf(q) >= 0) return true;
        if (fuzzy(hay.toLowerCase(), q)) return true;
        var cards = (it.data && it.data.cards) || [];
        for (var i = 0; i < cards.length; i++) {
          var d = cards[i].doc || {};
          var t = [d.point, d.paper, d.year, d.month].join(" ") + " " + JSON.stringify(cards[i].text || {});
          if (String(t).toLowerCase().indexOf(q) >= 0) return true;
        }
        return false;
      }).sort(function (a, b) { return (b.updated || 0) - (a.updated || 0); });

      elTitle.textContent = "搜索";
      elTitle.style.setProperty("--fc", "#9a9a9a");
      elCount.textContent = hits.length ? hits.length + " 条" : "";
      if (!hits.length) {
        elBody.innerHTML = '<div class="m2-empty"><b>没搜到「' + esc(query) + '」</b>' +
          '<span>换个词试试，或者清掉搜素框回到文件夹</span></div>';
        return;
      }
      elBody.innerHTML = hits.map(function (it) {
        var ff = folders.filter(function (x) { return x.id === folderOf(it); })[0] || f;
        return itemHtml(it, ff);
      }).join("");
      return;
    }

    elTitle.textContent = f.name;
    elTitle.style.setProperty("--fc", f.color || "#c98a63");
    items = items.filter(function (it) { return folderOf(it) === f.id; })
      .sort(function (a, b) { return (b.updated || 0) - (a.updated || 0); });
    elCount.textContent = items.length ? items.length + " 份" : "";
    if (!items.length) {
      elBody.innerHTML = '<div class="m2-empty"><b>这里还空着</b>' +
        '<span>点一下就开始，模板会帮你把格子摆好</span>' +
        '<button class="m2-empty-btn" type="button" data-empty-new>' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true">' +
          '<path d="M12 5.5v13M5.5 12h13"/></svg><span>新建一道</span></button></div>';
      return;
    }
    elBody.innerHTML = items.map(function (it) { return itemHtml(it, f); }).join("");
  }

  /* 搜索：先按原样子串找，找不到再按「字母依次出现」兜一层，
     手快打漏一个字母也能捞回来；命中处标黄，命中的是正文就带一行上下文 */
  function fuzzy(hay, q) {
    var i = 0;
    for (var k = 0; k < hay.length && i < q.length; k++) if (hay.charAt(k) === q.charAt(i)) i++;
    return i === q.length;
  }

  function escRe(t) { return String(t).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

  function hl(t) {
    var txt = esc(t);
    if (!query) return txt;
    try {
      return txt.replace(new RegExp(escRe(esc(query)), "gi"), function (m) { return "<mark>" + m + "</mark>"; });
    } catch (e) { return txt; }
  }

  function snippetOf(it) {
    if (!query) return "";
    var q = query.toLowerCase();
    var cards = (it.data && it.data.cards) || [];
    for (var i = 0; i < cards.length; i++) {
      var t = cards[i].text || {};
      for (var k in t) {
        var v = String(t[k] || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
        var at = v.toLowerCase().indexOf(q);
        if (at >= 0) {
          var a = Math.max(0, at - 24), b = Math.min(v.length, at + q.length + 34);
          return (a > 0 ? "…" : "") + v.slice(a, b) + (b < v.length ? "…" : "");
        }
      }
    }
    return "";
  }

  function folderName(folders, id) {
    var f = folders.filter(function (x) { return x.id === id; })[0];
    return f ? f.name : "";
  }

  function itemHtml(it, f) {
    var n = it.pc || (it.data && it.data.cards ? it.data.cards.length : 0);
    var snip = query ? snippetOf(it) : "";
    return '<div class="mitem" data-open="' + esc(it.id) + '">' +
      '<span class="mfolder"><span class="fdot" style="background:' + esc(f.color || "#c98a63") + '"></span></span>' +
      '<div class="mmain"><b>' + hl(it.title || "未命名") + '</b>' +
      '<i>' + day(it.updated) + (n ? " · " + n + " 道" : "") + (query ? " · " + hl(f.name) : "") + '</i>' +
      (snip ? '<span class="msnip">' + hl(snip) + '</span>' : '') +
      '</div>' +
      '<button class="mopen" data-open="' + esc(it.id) + '" type="button">打开 →</button>' +
      '<button class="mmore" data-imenu="' + esc(it.id) + '" type="button" aria-label="更多">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6.4" cy="12" r="2.15"/><circle cx="12" cy="12" r="2.15"/><circle cx="17.6" cy="12" r="2.15"/></svg>' +
      '</button>' +
      '</div>';
  }

  var editingId = null, sig = "";
  function sigOf() {
    return allItems().length + "|" + cur + "|" + (window.CUOTI_LIB ? 1 : 0);
  }
  function renderAll() {
    if (editingId) { renderMain(); sig = sigOf(); return; }
    renderSide();
    renderMain();
    sig = sigOf();
  }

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
      return !f.builtin || (it && f.id === it.mode);
    }).map(function (f) {
      var on = f.id === here || (f.builtin && f.id === here);
      return '<button class="fm-i' + (on ? " on" : "") + '" data-move="' + esc(f.id) + '" type="button"' +
        (on ? ' disabled' : '') + '>' +
        '<span class="fm-dot" style="background:' + esc(f.color || "#c98a63") + '"></span>' + esc(f.name) + '</button>';
    }).join("");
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

  /* ---------- 改名：直接在行里改 ---------- */
  function beginRename(id) {
    var host = document.querySelector('.fitem[data-folder="' + id + '"]');
    if (!host) return;
    var nameEl = host.querySelector(".fname");
    if (!nameEl) return;
    var old = nameEl.textContent;
    editingId = id;
    var inp = document.createElement("input");
    inp.className = "fname-edit";
    inp.value = old;
    inp.setAttribute("spellcheck", "false");
    nameEl.replaceWith(inp);
    inp.focus();
    inp.select();
    var done = false;
    function commit(ok) {
      if (done) return;
      done = true;
      editingId = null;
      var v = (inp.value || "").trim();
      if (ok && v && v !== old) setFolder(id, { name: v });
      else renderAll();
    }
    inp.addEventListener("click", function (e) { e.stopPropagation(); });
    inp.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); commit(true); }
      else if (e.key === "Escape") { commit(false); }
      e.stopPropagation();
    });
    inp.addEventListener("blur", function () { commit(true); });
  }

  /* ---------- 点击 ---------- */
  if (scroller) scroller.addEventListener("click", function (e) {
    var more = e.target.closest("[data-more]");
    if (more) {
      e.preventDefault();
      e.stopPropagation();
      var mid = more.getAttribute("data-more");
      if (MENU && !MENU.hidden && menuFor === mid) closeMenu();
      else openMenu(mid, more);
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

  /* 数据是异步载进来的，隔一会儿对一次，省得首页空白 */
  setInterval(function () {
    var ns = sigOf();
    if (ns !== sig) renderAll();
  }, 500);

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
  (function autoFoldPhone() {
    var home = document.getElementById("home");
    if (window.matchMedia && window.matchMedia("(max-width:620px)").matches) {
      if (home) home.classList.add("folded");
      return;
    }
    try { if (localStorage.getItem(FOLD) === "1") setFold(true); } catch (e) {}
  })();

  window.HOME2_REFRESH = renderAll;
  /* 从哪个文件夹点「新建」，就建哪种：阅读文件夹里建出来的是阅读错题 */
  window.HOME2_MODE = function () { return cur === "read" ? "read" : "math"; };
  window.setTimeout(renderAll, 300);
})();
