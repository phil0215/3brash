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
  /* 今年的日期只写 月.日（列表里那一长串年份纯占宽度）；跨年才带年份。 */
  function day(ts) {
    var d = new Date(ts || Date.now()), y = d.getFullYear(), now = new Date().getFullYear();
    var md = (d.getMonth() + 1) + "." + d.getDate();
    return y === now ? md : y + "." + md;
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
    document.body.classList.toggle("home-query", !!query);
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
          '<span>换个词试试，或者清掉搜索框回到文件夹</span></div>';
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
        '<span>点右下角的 ＋ 新建一道，模板会帮你把格子摆好</span>' +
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

  /* 不搜索时也给一行"这题写了什么"：保存时算好的 peek 优先，
     没 peek（老数据）就退回题源，别让第二行空着。 */
  function previewOf(it) {
    if (it.peek) return it.peek;
    if (window.CUOTI_PEEK && it.data) {
      try { var p = window.CUOTI_PEEK(it.data); if (p) return p; } catch (e) {}
    }
    /* 摘要只放真内容：拿"真题模考"这种卷型凑数等于没写，留着反而像坏了 */
    return "";
  }

  function itemHtml(it, f) {
    var n = it.pc || (it.data && it.data.cards ? it.data.cards.length : 0);
    var snip = query ? snippetOf(it) : previewOf(it);
    /* 左边已经有那张题图了，第三行再写"贴了题图"等于废话 */
    if (!query && it.thumb && snip === "贴了题图") snip = "";
    /* 没图的卡也得占住那张纸的位置：否则有的行左边有图、有的没有，
       标题一个从 349 起、一个从 294 起，一列字歪成锯齿。 */
    var th = it.thumb
      ? '<img class="mthumb" src="' + esc(it.thumb) + '" alt="" loading="lazy" decoding="async">'
      : '<span class="mthumb mthumb-blank" aria-hidden="true"></span>';
    return '<div class="mitem" tabindex="0" role="link" data-open="' + esc(it.id) + '"' +
      ' aria-label="打开 ' + esc(it.title || "未命名") + '">' +
      th +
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
