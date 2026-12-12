/* ===================================================================
   错因库 v2：先挑套卷 → 挑错因大类 → 勾具体毛病 → 填「错几题」+ 逐条写原因
   统计按「大类|分组|条目」聚合，出排行。
   =================================================================== */
(function () {
  var KEY = "cuoti:causes:v1";
  var TREE = [
    { k: "粗心问题", subs: [
      { g: "读题", items: ["题目信息遗漏/看错", "求的东西错"] },
      { g: "转图文", items: ["信息抄错", "写得不清楚", "压根没转"] },
      { g: "计算", items: ["运算出错", "跳步没列式", "没简化"] },
      { g: "计算机", items: ["输入错"] },
      { g: "其他", items: ["点错选项"] }
    ] },
    { k: "读题问题", subs: [
      { g: "没读懂", items: ["心急被绕进去，看不懂题", "题目理解错，概念用错"] }
    ] },
    { k: "知识点问题", subs: [
      { g: "代数", items: ["基础运算/公式记错"] },
      { g: "data & statistics", items: ["比例关系理解错"] },
      { g: "advance math", items: ["指数函数", "多项式", "radical & rational"] },
      { g: "几何", items: ["三角形", "圆", "体积"] }
    ] },
    { k: "思路问题", subs: [
      { g: "被题目吓到", items: ["语言怪，一眼没思路"] },
      { g: "没识别出考点", items: ["马甲换了就不认识"] },
      { g: "没用上题目信息", items: ["条件摆着没使"] },
      { g: "对题目有预设", items: ["先入为主，算偏了"] }
    ] },
    { k: "流程问题", subs: [
      { g: "细致读题", items: ["转图文", "关键坑点", "所求"] },
      { g: "落笔核查", items: ["落笔不心算", "核查：题目→草稿纸", "核查：草稿纸→计算器", "核查：计算器→答案框"] },
      { g: "简单核查", items: ["答案回代/量级"] },
      { g: "跳题和时间管理", items: ["卡住没跳，后面没时间"] }
    ] },
    { k: "时间不够", subs: [
      { g: "速度", items: ["整体来不及"] }
    ] }
  ];

  var panel = document.getElementById("causePanel");
  if (!panel) return;
  var elPapers = document.getElementById("causePapers");
  var elCats = document.getElementById("causeCats");
  var elDetail = document.getElementById("causeDetail");
  var elTitle = document.getElementById("causeTitle");

  var book = {};
  var curPaper = null, curCat = null, ranking = false;

  function load() {
    try { book = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { book = {}; }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(book)); } catch (e) {}
  }
  window.CAUSE_MIGRATE = function () { migrateOld(); };
  function bag(id) {
    if (!book[id]) book[id] = {};
    return book[id];
  }
  function esc2(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }
  function fmtDay(ts) {
    var d = new Date(ts || Date.now());
    return d.getFullYear() + "." + (d.getMonth() + 1) + "." + d.getDate();
  }
  function catCount(id, cat) {
    var b = book[id] || {}, n = 0;
    Object.keys(b).forEach(function (k) { if (k.indexOf(cat + "|") === 0) n += (b[k].n || 0); });
    return n;
  }

  /* 套卷 = 真的 SAT 真题卷（年月 + 地区 + A/B），不是错题本的名字 */
  var SAT_PAPERS = (function () {
    var out = [], months = [12, 11, 10, 9, 8, 6, 5, 3];
    for (var y = 2026; y >= 2023; y--) {
      for (var i = 0; i < months.length; i++) {
        for (var r = 0; r < 2; r++) {
          for (var f = 0; f < 2; f++) {
            out.push(y + "年" + months[i] + "月" + (r ? "国际" : "美国") + (f ? "B卷" : "A卷"));
          }
        }
      }
    }
    return out;
  })();

  function customPapers() {
    try { return JSON.parse(localStorage.getItem("cuoti:papers:v1") || "[]") || []; } catch (e) { return []; }
  }
  function addPaper(name) {
    name = String(name || "").trim();
    if (!name) return;
    var l = customPapers();
    if (l.indexOf(name) < 0) {
      l.unshift(name);
      try { localStorage.setItem("cuoti:papers:v1", JSON.stringify(l)); } catch (e) {}
    }
  }
  function paperTimes(key) {
    var b = book[key] || {}, n = 0;
    Object.keys(b).forEach(function (k) { n += (b[k].n || 0); });
    return n;
  }
  function migrateOld() {
    var dirty = false;
    Object.keys(book).forEach(function (k) {
      if (k.indexOf("p:") === 0) return;
      var dst = "p:以前记的";
      book[dst] = book[dst] || {};
      Object.keys(book[k]).forEach(function (kk) {
        var a = book[dst][kk], b2 = book[k][kk];
        if (!a) { book[dst][kk] = b2; }
        else {
          a.n = (a.n || 0) + (b2.n || 0);
          a.notes = (a.notes || []).concat(b2.notes || []);
        }
      });
      delete book[k];
      dirty = true;
    });
    if (dirty) save();
  }

  function renderPapers() {
    var qi = document.getElementById("cpQ");
    var q = (qi && qi.value || "").trim();
    var list = customPapers().concat(SAT_PAPERS);
    if (q) list = list.filter(function (s) { return s.indexOf(q) >= 0; });
    if (!list.length) {
      elPapers.innerHTML = '<div class="cc-empty">没搜到这套卷子<br><span>点下面的「＋ 加一套卷子」自己写</span></div>';
      return;
    }
    var html = "", lastY = "";
    list.forEach(function (name) {
      var m = /(\d{4})年/.exec(name);
      var y = m ? m[1] : "自己加的";
      if (y !== lastY) { html += '<div class="cp-year">' + esc2(y === "自己加的" ? y : y + " 年") + "</div>"; lastY = y; }
      var key = "p:" + name, n = paperTimes(key);
      html += '<button class="cp-item' + (key === curPaper ? " on" : "") + '" data-paper="' + esc2(key) + '" type="button">' +
        "<b>" + esc2(name) + "</b>" + (n ? "<i>" + n + " 题</i>" : "") + "</button>";
    });
    elPapers.innerHTML = html;
  }

  function renderCats() {
    if (!curPaper) { elCats.innerHTML = '<div class="cc-empty">先选一套卷子</div>'; return; }
    elCats.innerHTML = TREE.map(function (c) {
      var n = catCount(curPaper, c.k);
      return '<button class="cc-item' + (c.k === curCat ? " on" : "") + '" data-cat="' + esc2(c.k) + '" type="button">' +
        '<span>' + esc2(c.k) + '</span>' + (n ? '<b>' + n + '</b>' : '') + '</button>';
    }).join("");
  }

  /* 聚合所有套卷的错因，按次数排 */
  function aggAll() {
    var agg = {}, total = 0;
    Object.keys(book).forEach(function (id) {
      Object.keys(book[id] || {}).forEach(function (k) {
        var n = (book[id][k] && book[id][k].n) || 0;
        if (!n) return;
        agg[k] = (agg[k] || 0) + n; total += n;
      });
    });
    var rows = Object.keys(agg).map(function (k) { return { k: k, n: agg[k] }; })
      .sort(function (a, b) { return b.n - a.n; });
    return { rows: rows, total: total, papers: Object.keys(book).length };
  }

  /* 一进来什么都没选的时候别留一整片白：先把"最常犯的几条"摊出来，
     这一眼就是用户最想知道的答案；再教他怎么记第一条。 */
  function renderOverview() {
    var a = aggAll();
    if (!a.rows.length) {
      elDetail.innerHTML = '<div class="cd-head"><b>还没记过错因</b>' +
        '<span>记一次就有排名，两次就能看出习惯</span></div>' +
        '<ol class="co-steps">' +
          '<li><b>左边点一套卷子</b><span>没有就点最下面的「＋ 加一套卷子」</span></li>' +
          '<li><b>勾一条你犯的错</b><span>三栏：读题、知识、方法，找最像的那个</span></li>' +
          '<li><b>写第几题、当时怎么想的</b><span>一两句就行，下次翻回来能看懂就够</span></li>' +
        '</ol>';
      return;
    }
    var max = a.rows[0].n || 1;
    var html = '<div class="cd-head"><b>最常犯的 ' + Math.min(6, a.rows.length) + ' 条</b>' +
      '<span>' + a.papers + ' 套卷 · 一共记了 ' + a.total + ' 次</span></div>' +
      '<div class="co-list">';
    a.rows.slice(0, 6).forEach(function (r, i) {
      var p = r.k.split("|");
      html += '<div class="co-row">' +
        '<span class="co-no">' + (i + 1) + '</span>' +
        '<div class="co-main"><b>' + esc2(p[2] || p[1] || p[0]) + '</b>' +
        '<i>' + esc2(p[0] + (p[1] ? " · " + p[1] : "")) + '</i>' +
        '<div class="co-bar"><span style="width:' + Math.round(r.n / max * 100) + '%"></span></div></div>' +
        '<span class="co-n">' + r.n + ' 次</span></div>';
    });
    html += '</div><div class="co-foot"><button class="co-more" type="button" data-rank="1">看全部排行 →</button></div>';
    elDetail.innerHTML = html;
  }

  function renderDetail() {
    if (ranking) return renderRank();
    if (!curPaper || !curCat) return renderOverview();
    var cat = TREE.filter(function (c) { return c.k === curCat; })[0];
    var b = bag(curPaper);
    var html = '<div class="cd-head"><b>' + esc2(cat.k) + '</b><span>勾上犯了哪几条，填错了几题，再一条条写当时怎么回事</span></div>';
    cat.subs.forEach(function (g) {
      html += '<div class="cd-group"><div class="cd-g">' + esc2(g.g) + '</div>';
      g.items.forEach(function (item) {
        var key = cat.k + "|" + g.g + "|" + item;
        var rec = b[key];
        html += '<div class="cd-item' + (rec ? " on" : "") + '" data-key="' + esc2(key) + '">' +
          '<button class="cd-box" type="button" aria-label="勾选">' + (rec ? "✓" : "") + '</button>' +
          '<div class="cd-main"><span class="cd-name">' + esc2(item) + '</span>';
        if (rec) {
          html += '<div class="cd-fill"><label>错了几题</label>' +
            '<input class="cd-n" type="number" min="1" max="20" value="' + (rec.n || 1) + '" data-key="' + esc2(key) + '">' +
            '<label>题</label></div><div class="cd-notes">';
          for (var i = 0; i < (rec.n || 1); i++) {
            html += '<textarea class="cd-note" rows="2" data-key="' + esc2(key) + '" data-i="' + i + '" placeholder="第 ' + (i + 1) + ' 题：为什么错（看到什么、漏了什么）">' + esc2((rec.notes || [])[i] || "") + '</textarea>';
          }
          html += '</div>';
        }
        html += '</div></div>';
      });
      html += '</div>';
    });
    elDetail.innerHTML = html;
  }

  function renderRank() {
    var A = aggAll(), total = A.total;
    var rows = A.rows.map(function (r) { return [r.k, r.n]; });
    var html = '<div class="cd-head"><b>错因排行</b><span>所有套卷加起来，共 ' + total + ' 次</span></div>';
    if (!rows.length) {
      html += '<div class="cd-empty">还没记过任何错因</div>';
      elDetail.innerHTML = html; return;
    }
    var max = rows[0][1] || 1;
    html += '<div class="rk-list">' + rows.map(function (r, i) {
      var p = r[0].split("|");
      return '<div class="rk-row">' +
        '<span class="rk-no">' + (i + 1) + '</span>' +
        '<div class="rk-main"><b>' + esc2(p[2] || p[1] || p[0]) + '</b>' +
        '<i>' + esc2(p[0] + (p[1] ? " · " + p[1] : "")) + '</i>' +
        '<div class="rk-bar"><span style="width:' + Math.round(r[1] / max * 100) + '%"></span></div></div>' +
        '<span class="rk-n">' + r[1] + '</span></div>';
    }).join("") + '</div>';
    elDetail.innerHTML = html;
  }

  function openCause() {
    load();
    migrateOld();
    ranking = false;
    panel.classList.remove("ranking");
    panel.hidden = false;
    document.body.classList.add("no-scroll");
    elTitle.textContent = "错因库";
    renderPapers(); renderCats(); renderDetail();
  }
  function closeCause() {
    panel.hidden = true;
    document.body.classList.remove("no-scroll");
  }

  elPapers.addEventListener("click", function (e) {
    var t = e.target.closest("[data-paper]");
    if (!t) return;
    curPaper = t.getAttribute("data-paper");
    curCat = null; ranking = false;
    panel.classList.remove("ranking");
    renderPapers(); renderCats(); renderDetail();
  });
  elCats.addEventListener("click", function (e) {
    var t = e.target.closest("[data-cat]");
    if (!t) return;
    curCat = t.getAttribute("data-cat");
    ranking = false;
    renderCats(); renderDetail();
  });
  elDetail.addEventListener("click", function (e) {
    if (e.target.closest("[data-rank]")) {
      ranking = true;
      panel.classList.add("ranking");
      renderDetail();
      return;
    }
    var box = e.target.closest(".cd-box");
    if (box) {
      var item = box.closest(".cd-item");
      var key = item.getAttribute("data-key");
      var b = bag(curPaper);
      if (b[key]) delete b[key];
      else b[key] = { n: 1, notes: [""] };
      save(); renderDetail(); renderCats();
    }
  });
  elDetail.addEventListener("input", function (e) {
    var t = e.target, key = t.getAttribute("data-key");
    if (!key) return;
    var b = bag(curPaper), rec = b[key];
    if (!rec) return;
    if (t.classList.contains("cd-n")) {
      var n = Math.max(1, Math.min(20, parseInt(t.value, 10) || 1));
      rec.n = n;
      rec.notes = rec.notes || [];
      while (rec.notes.length < n) rec.notes.push("");
      rec.notes.length = n;
      save();
      var pos = t.selectionStart;
      renderDetail();
      var again = elDetail.querySelector('.cd-n[data-key="' + key + '"]');
      if (again) { again.focus(); try { again.setSelectionRange(pos, pos); } catch (e2) {} }
      return;
    }
    if (t.classList.contains("cd-note")) {
      var i = parseInt(t.getAttribute("data-i"), 10) || 0;
      rec.notes = rec.notes || [];
      rec.notes[i] = t.value;
      save();
    }
  });

  var cpQ = document.getElementById("cpQ");
  if (cpQ) cpQ.addEventListener("input", function () { renderPapers(); });
  var cpAdd = document.getElementById("cpAdd");
  if (cpAdd) cpAdd.addEventListener("click", function () {
    var name = window.prompt("哪一套卷子？写成 2026年3月国际A卷 这样", "");
    if (!name) return;
    addPaper(name);
    curPaper = "p:" + String(name).trim();
    renderPapers(); renderCats(); renderDetail();
  });
  document.getElementById("causeBack").addEventListener("click", function () { closeCause(); });
  document.getElementById("causeClose").addEventListener("click", function () { closeCause(); });
  document.getElementById("causeRank").addEventListener("click", function () {
    ranking = !ranking;
    panel.classList.toggle("ranking", ranking);
    this.textContent = ranking ? "返回" : "排行";
    elTitle.textContent = ranking ? "错因排行" : "错因库";
    renderDetail();
  });
  panel.addEventListener("click", function (e) { if (e.target === panel) closeCause(); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && !panel.hidden) closeCause();
  });
  window.openCausePanel = openCause;
})();

