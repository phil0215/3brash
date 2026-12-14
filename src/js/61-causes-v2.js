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

  /* 老版本错因库的大类名跟现在不是一套（"计算""读题"…），
     直接用会出现"明明记过，点进粗心问题却是空的"。加载时按别名归并一次，
     归并前留一份原始备份，免得改坏没处找。 */
  var ALIAS = {
    "计算": "粗心问题", "读题": "读题问题", "知识": "知识点问题", "知识点": "知识点问题",
    "思路": "思路问题", "流程": "流程问题", "时间": "时间不够", "时间管理": "时间不够"
  };
  function tidyKeys() {
    var names = {};
    TREE.forEach(function (c) { names[c.k] = 1; });
    var dirty = false;
    Object.keys(book).forEach(function (pid) {
      var bag0 = book[pid] || {}, next = {};
      Object.keys(bag0).forEach(function (k) {
        var p = k.split("|");
        if (names[p[0]]) { next[k] = bag0[k]; return; }
        var to = ALIAS[p[0]];
        if (!to) { next[k] = bag0[k]; return; }
        dirty = true;
        var nk = to + "|" + (p[1] || "其他") + "|" + (p[2] || p[0]);
        var old = next[nk];
        if (old) {
          old.n = (old.n || 0) + (bag0[k].n || 0);
          old.notes = (old.notes || []).concat(bag0[k].notes || []);
          old.t = Math.max(old.t || 0, bag0[k].t || 0);
        } else next[nk] = bag0[k];
      });
      book[pid] = next;
    });
    if (dirty) {
      try { localStorage.setItem("cuoti:causes:backup:v1", JSON.stringify(book)); } catch (e) {}
      save();
    }
  }
  function load() {
    try { book = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { book = {}; }
    tidyKeys();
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
  /* 排行榜里"最近一次"比次数更能说明问题：次数说明你犯了多少，时间说明你还在不在犯 */
  function ago(ts) {
    if (!ts) return "";
    var d = new Date(ts), now = new Date();
    var a = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    var b0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var days = Math.round((b0 - a) / 86400000);
    if (days <= 0) return "今天";
    if (days === 1) return "昨天";
    if (days < 30) return days + " 天前";
    return (d.getMonth() + 1) + "." + d.getDate();
  }

  function catCount(id, cat) {
    var b = book[id] || {}, n = 0;
    Object.keys(b).forEach(function (k) { if (k.indexOf(cat + "|") === 0) n += (b[k].n || 0); });
    return n;
  }

  /* 套卷 = 真的 SAT 真题卷（年月 + 地区 + A/B），不是错题本的名字 */
  var SAT_PAPERS = (function () {
    var out = [], months = [12, 11, 10, 9, 8, 6, 5, 3];
    var regions = ["美国", "国际", "亚洲", "北美"];
    for (var y = 2026; y >= 2023; y--) {
      for (var i = 0; i < months.length; i++) {
        for (var r = 0; r < regions.length; r++) {
          for (var f = 0; f < 2; f++) {
            out.push(y + "年" + months[i] + "月" + regions[r] + (f ? "B卷" : "A卷"));
          }
        }
      }
    }
    return out;
  })();

  /* 记过错因的卷子（按最近打开时间倒序，没时间的按名字排） */
  function usedPapers() {
    var lm = lastMap();
    return Object.keys(book)
      .filter(function (k) { return k.indexOf("p:") === 0; })
      .map(function (k) { return k.slice(2); })
      .filter(function (n) { return !!n; })
      .sort(function (a, b) {
        var d = (lm[b] || 0) - (lm[a] || 0);
        return d !== 0 ? d : a < b ? 1 : -1;
      });
  }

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

  /* 最近打开过哪几套卷子。错因库里 60 多套卷子按年份排，常用的却总在下面，
     记一下时间戳，顶上单独给三行 */
  var LASTK = "cuoti:paper-last:v1";
  function lastMap() {
    try { return JSON.parse(localStorage.getItem(LASTK) || "{}") || {}; } catch (e) { return {}; }
  }
  function touchPaper(name) {
    if (!name) return;
    var m = lastMap();
    m[name] = Date.now();
    try { localStorage.setItem(LASTK, JSON.stringify(m)); } catch (e) {}
  }

  /* 搜卷子时按空格分词，"2024 3 亚洲" 这种乱序也能搜到；命中的字眼标出来。 */
  function qWords(q) { return String(q || "").split(/\s+/).filter(Boolean); }
  /* 卷名全是「2025年12月亚洲A卷」这种，手机上切输入法打中文很烦。
     给一套只覆盖卷名用字的首字母表：打 yz 就找得到亚洲，打 gj 找国际。 */
  var ABBR = {
    "年": "n", "月": "y", "份": "f", "美": "m", "国": "g", "际": "j", "亚": "y", "洲": "z",
    "北": "b", "卷": "j", "真": "z", "题": "t", "模": "m", "考": "k", "上": "s", "下": "x",
    "套": "t", "年": "n", "秋": "q", "春": "c", "夏": "x", "冬": "d", "一": "y", "二": "e", "三": "s"
  };
  function abbr(s) {
    var out = "";
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i);
      out += ABBR[c] || (/[0-9a-z]/i.test(c) ? c.toLowerCase() : "");
    }
    return out;
  }
  function hitName(s, q) {
    var ws = qWords(q);
    if (!ws.length) return true;
    var az = abbr(s);
    for (var i = 0; i < ws.length; i++) {
      var w = ws[i];
      if (s.indexOf(w) >= 0) continue;
      if (az && az.indexOf(w.toLowerCase()) >= 0) continue;
      return false;
    }
    return true;
  }
  function markName(name, q) {
    if (!q) return esc2(name);
    var ws = qWords(q).filter(function (w) { return name.indexOf(w) >= 0; });
    if (!ws.length) return esc2(name);
    /* 逐字打命中标记，连着的命中字合并成一段 <mark>，多个词都能标上 */
    var hit = [], i, k;
    for (i = 0; i < name.length; i++) hit[i] = false;
    ws.forEach(function (w) {
      var at = 0;
      while ((at = name.indexOf(w, at)) >= 0) {
        for (k = at; k < at + w.length; k++) hit[k] = true;
        at += w.length;
      }
    });
    var out = "", seg = "", on = hit[0];
    for (i = 0; i <= name.length; i++) {
      if (i === name.length || hit[i] !== on) {
        out += on ? '<mark class="cp-mark">' + esc2(seg) + "</mark>" : esc2(seg);
        seg = "";
        if (i < name.length) on = hit[i];
      }
      if (i < name.length) seg += name[i];
    }
    return out;
  }

  function renderPapers() {
    var qi = document.getElementById("cpQ");
    var q = (qi && qi.value || "").trim();
    /* 目录里有六十多套卷子，但错因库是"我记过什么"，不是"卷子大全"：
       平常只列记过的，想加新的就在搜索框里打两个字 */
    var all = customPapers().concat(SAT_PAPERS).concat(usedPapers());
    /* 不搜索时也不能只列"记过错因的"：自己手动加的卷子要是没显示，
       用户会以为刚加的没了；所以自定义卷永远在列表里，跟记过的合并去重。 */
    var mine = customPapers(), used = usedPapers(), merged = mine.slice();
    used.forEach(function (n) { if (merged.indexOf(n) < 0) merged.push(n); });
    var list = q ? all.filter(function (s) { return hitName(s, q); }) : merged;
    if (!list.length) {
      elPapers.innerHTML = '<div class="cc-empty">' +
        (q ? '没搜到「' + esc2(q) + '」<br><span>换个词，或者点最下面的「＋ 加一套卷子」自己写</span>'
           : '还没有记过错因<br><span>在上面搜「2025年12月亚洲A卷」这样的卷名，选中就能开始记</span>') +
        '</div>';
      return;
    }
    var html = "", lastY = "", recent = [];
    if (q) html += '<div class="cp-hit">' + list.length + " 套</div>";
    if (!q) {
      var lm = lastMap();
      /* 只取"用过且排得进前三"的卷子；下面主列表要跳过它们，否则同一套卷子出现两遍。 */
      recent = Object.keys(lm)
        .filter(function (n) { return list.indexOf(n) >= 0 && lm[n]; })
        .sort(function (a, b) { return (lm[b] || 0) - (lm[a] || 0); })
        .slice(0, 3);
      if (recent.length) {
        html += '<div class="cp-year">最近打开</div>';
        recent.forEach(function (n) {
          var key = "p:" + n, cnt = paperTimes(key);
          html += '<button class="cp-item cp-recent' + (key === curPaper ? " on" : "") +
            '" data-paper="' + esc2(key) + '" type="button"><b>' + esc2(n) + '</b>' +
            (cnt ? "<i>" + cnt + " 题</i>" : "") + "</button>";
        });
        html += '<div class="cp-sep"></div>';
      }
    }
    list.forEach(function (name) {
      if (recent.indexOf(name) >= 0) return;
      var m = /(\d{4})年/.exec(name);
      var y = m ? m[1] : "自己加的";
      if (y !== lastY) { html += '<div class="cp-year">' + esc2(y === "自己加的" ? y : y + " 年") + "</div>"; lastY = y; }
      var key = "p:" + name, n = paperTimes(key);
      html += '<button class="cp-item' + (key === curPaper ? " on" : "") + '" data-paper="' + esc2(key) + '" type="button">' +
        "<b>" + markName(name, q) + "</b>" + (n ? "<i>" + n + " 题</i>" : "") + "</button>";
    });
    elPapers.innerHTML = html;
  }

  /* 手机上中列、明细列看不到左列，得让人知道自己在哪套卷子里；
     桌面上三栏并排，左列已经高亮，这条就藏起来。 */
  function crumb() {
    var n = String(curPaper || "").replace(/^p:/, "");
    return n ? '<div class="cc-crumb">' + esc2(n) + '</div>' : "";
  }

  function renderCats() {
    /* 没选卷子时别只写一句"先选一套"：把六类灰着列出来，
       人一眼就知道这里能记什么，也知道该往左点 */
    if (!curPaper) {
      elCats.innerHTML = TREE.map(function (c) {
        return '<button class="cc-item off" type="button" disabled>' +
          '<span>' + esc2(c.k) + '</span></button>';
      }).join("");
      return;
    }
    elCats.innerHTML = crumb() + TREE.map(function (c) {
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
        var rec = book[id][k] || {};
        var n = rec.n || 0;
        if (!n) return;
        var row = agg[k] || (agg[k] = { n: 0, last: 0, first: 0 });
        row.n += n;
        if (rec.t && rec.t > row.last) row.last = rec.t;
        var f = rec.f || rec.t;
        if (f && (!row.first || f < row.first)) row.first = f;
        total += n;
      });
    });
    var rows = Object.keys(agg).map(function (k) {
      return { k: k, n: agg[k].n, last: agg[k].last };
    }).sort(function (a, b) { return b.n - a.n; });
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
        '<i>' + esc2(p[0] + (p[1] ? " · " + p[1] : "")) +
          (r.last ? " · 最近 " + esc2(ago(r.last)) : "") + '</i>' +
        '<div class="co-bar"><span style="width:' + Math.round(r.n / max * 100) + '%"></span></div></div>' +
        '<span class="co-n">' + r.n + ' 次</span></div>';
    });
    html += '</div><div class="co-foot"><button class="co-more" type="button" data-rank="1">看全部排行</button></div>';
    elDetail.innerHTML = html;
  }

  /* 备注可能是两种形状：
     - 字符串：用户手填的「为什么错」
     - 对象 {q, at}：旧版从错题卡迁移过来时存的（q = 题号描述，at = 时间）
     不归一化的话，对象会被 String() 成 "[object Object]" 直接显示在输入框里。 */
  function noteText(v) {
    if (v && typeof v === "object") v = v.q || v.text || v.note || "";
    return v == null ? "" : String(v);
  }

  function notesHtml(key, rec) {
    var out = "", n = rec.n || 1, i;
    for (i = 0; i < n; i++) {
      out += '<textarea class="cd-note" rows="2" data-key="' + esc2(key) + '" data-i="' + i +
        '" placeholder="第 ' + (i + 1) + ' 题：为什么错（看到什么、漏了什么）">' +
        esc2(noteText((rec.notes || [])[i])) + "</textarea>";
    }
    return out;
  }
  function fillHtml(key, rec) {
    return '<div class="cd-fill"><label>错了几题</label>' +
      '<input class="cd-n" type="number" min="1" max="20" inputmode="numeric" value="' + (rec.n || 1) +
      '" data-key="' + esc2(key) + '"><label>题</label></div>' +
      '<div class="cd-notes">' + notesHtml(key, rec) + "</div>";
  }

  function renderDetail() {
    if (ranking) return renderRank();
    if (!curPaper || !curCat) return renderOverview();
    var cat = TREE.filter(function (c) { return c.k === curCat; })[0];
    var b = bag(curPaper);
    var html = crumb() + '<div class="cd-head"><b>' + esc2(cat.k) + '</b><span>勾上犯了哪几条，填错了几题，再一条条写当时怎么回事</span></div>';
    cat.subs.forEach(function (g) {
      html += '<div class="cd-group"><div class="cd-g">' + esc2(g.g) + '</div>';
      g.items.forEach(function (item) {
        var key = cat.k + "|" + g.g + "|" + item;
        var rec = b[key];
        html += '<div class="cd-item' + (rec ? " on" : "") + '" data-key="' + esc2(key) + '">' +
          '<button class="cd-box" type="button" aria-label="勾选">' + (rec ? "✓" : "") + '</button>' +
          '<div class="cd-main"><span class="cd-name">' + esc2(item) + '</span>' +
          (rec ? fillHtml(key, rec) : "") +
          '</div></div>';
      });
      html += '</div>';
    });
    /* 标准条目之外，老数据里还留着自定义条目——
       以前这里直接不画，用户会以为"记过的没了"。补一个尾巴组兜住。 */
    var known = {}, extra = [];
    cat.subs.forEach(function (g) { g.items.forEach(function (it) { known[g.g + "|" + it] = 1; }); });
    Object.keys(b).forEach(function (k) {
      var p = k.split("|");
      if (p[0] !== cat.k) return;
      if (known[p[1] + "|" + p[2]]) return;
      extra.push(k);
    });
    if (extra.length) {
      html += '<div class="cd-group"><div class="cd-g">以前的记录</div>';
      extra.forEach(function (key) {
        var rec = b[key], p = key.split("|");
        html += '<div class="cd-item' + (rec ? " on" : "") + '" data-key="' + esc2(key) + '">' +
          '<button class="cd-box" type="button" aria-label="勾选">' + (rec ? "✓" : "") + '</button>' +
          '<div class="cd-main"><span class="cd-name">' + esc2(p[2] || p[1]) + '</span>' +
          (rec ? fillHtml(key, rec) : "") + '</div></div>';
      });
      html += '</div>';
    }
    elDetail.innerHTML = html;
  }

  function renderRank() {
    var A = aggAll(), total = A.total;
    var rows = A.rows.map(function (r) { return [r.k, r.n, r.last]; });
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
        '<i>' + esc2(p[0] + (p[1] ? " · " + p[1] : "")) +
          (r[2] ? " · 最近 " + esc2(ago(r[2])) : "") + '</i>' +
        '<div class="rk-bar"><span style="width:' + Math.round(r[1] / max * 100) + '%"></span></div></div>' +
        '<span class="rk-n">' + r[1] + '</span></div>';
    }).join("") + '</div>' +
      '<div class="co-foot"><button class="co-more co-export" type="button" data-export="1">导出 Markdown</button>' +
      '<button class="co-more co-copy" type="button" data-copy="1">复制</button></div>';
    elDetail.innerHTML = html;
  }

  /* 手机上三栏塞不进 390：改成"套卷 → 错因 → 明细"一步一步走，
     面板上标个 data-step，CSS 只显示当前那一栏 */
  function isPhone() { return window.matchMedia("(max-width:700px)").matches; }
  function setStep(v) {
    panel.setAttribute("data-step", v);
    var bk = document.getElementById("causeBack");
    if (bk) bk.textContent = isPhone() && v !== "paper" ? "\u2039 返回" : "\u2039 首页";
  }
  function stepOf() { return panel.getAttribute("data-step") || "paper"; }

  /* 从首页点进来永远从"选卷子"这一屏开始；面板内部返回时才保留上次的进度。 */
  function openCause(fromHome) {
    load();
    migrateOld();
    ranking = false;
    panel.classList.remove("ranking");
    panel.hidden = false;
    document.body.classList.add("no-scroll");
    elTitle.textContent = "错因库";
    renderPapers(); renderCats(); renderDetail();
    setStep(fromHome === true ? "paper" : (curPaper ? (curCat ? "detail" : "cat") : "paper"));
  }
  function closeCause() {
    panel.hidden = true;
    document.body.classList.remove("no-scroll");
  }

  elPapers.addEventListener("click", function (e) {
    var t = e.target.closest("[data-paper]");
    if (!t) return;
    curPaper = t.getAttribute("data-paper");
    touchPaper(String(curPaper).replace(/^p:/, ""));
    bag(curPaper);   /* 先建个空袋：不然刚选中的卷子在左列立刻"消失" */
    curCat = null; ranking = false;
    panel.classList.remove("ranking");
    renderPapers(); renderCats(); renderDetail();
    if (isPhone()) setStep("cat");
  });
  elCats.addEventListener("click", function (e) {
    var t = e.target.closest("[data-cat]");
    if (!t) return;
    curCat = t.getAttribute("data-cat");
    ranking = false;
    renderCats(); renderDetail();
    if (isPhone()) setStep("detail");
  });
  /* 手机上点备注框，键盘一弹就把框整个盖住。
     聚焦时先把它滚到屏幕中间偏上，留出键盘的位置。 */
  document.addEventListener("focusin", function (e) {
    var t = e.target;
    if (!t || !t.classList || !t.classList.contains("cd-note")) return;
    if (!isPhone()) return;
    setTimeout(function () {
      try { t.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (err) {
        try { t.scrollIntoView(); } catch (e2) {}
      }
    }, 220);
  });

  elDetail.addEventListener("click", function (e) {
    if (e.target.closest("[data-export]")) { exportCause(); return; }
    if (e.target.closest("[data-copy]")) { copyCause(); return; }
    if (e.target.closest("[data-rank]")) {
      ranking = true;
      panel.classList.add("ranking");
      renderDetail();
      if (isPhone()) setStep("detail");
      return;
    }
    var box = e.target.closest(".cd-box");
    if (box) {
      var item = box.closest(".cd-item");
      var key = item.getAttribute("data-key");
      var b = bag(curPaper), main = item.querySelector(".cd-main");
      if (b[key]) {
        /* 取消勾选：只把这一行里的输入区摘掉，别整块重画——重画会把滚动条顶回最上面 */
        delete b[key];
        item.classList.remove("on");
        box.textContent = "";
        var f = main.querySelector(".cd-fill"), nn = main.querySelector(".cd-notes");
        if (f) f.parentNode.removeChild(f);
        if (nn) nn.parentNode.removeChild(nn);
      } else {
        b[key] = { n: 1, notes: [""], t: Date.now(), f: Date.now() };
        item.classList.add("on");
        box.textContent = "✓";
        main.insertAdjacentHTML("beforeend", fillHtml(key, b[key]));
        var nt = main.querySelector(".cd-note");
        if (nt) setTimeout(function () { try { nt.focus(); } catch (e) {} }, 30);
      }
      save(); renderCats();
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
      rec.t = Date.now();
      save();
      /* 只换这一行的备注框，其它行的输入和整页滚动都别动 */
      var box2 = t.closest(".cd-item"), notes = box2 && box2.querySelector(".cd-notes");
      if (notes) notes.innerHTML = notesHtml(key, rec);
      var pos = t.selectionStart;
      try { t.focus(); t.setSelectionRange(pos, pos); } catch (e2) {}
      return;
    }
    if (t.classList.contains("cd-note")) {
      var i = parseInt(t.getAttribute("data-i"), 10) || 0;
      rec.notes = rec.notes || [];
      rec.notes[i] = t.value;
      rec.t = Date.now();
      if (!rec.f) rec.f = rec.t;
      save();
    }
  });

  /* 搜索框用委托监听：这个面板的 DOM 在别处被整块重画过，
     直接绑在节点上的监听会跟着旧节点一起失效。 */
  document.addEventListener("input", function (e) {
    var t = e.target;
    if (t && t.id === "cpQ") renderPapers();
  }, true);
  /* 导成 Markdown：错因库现在只能看不能带走，复习时想打印/贴到别处就断了 */
  function causeMd() {
    var lines = ["# 错因库", ""];
    var papers = Object.keys(book).filter(function (k) { return k.indexOf("p:") === 0; });
    papers.sort(function (a, b) {
      var la = 0, lb = 0;
      Object.keys(book[a] || {}).forEach(function (k) { la = Math.max(la, book[a][k].t || 0); });
      Object.keys(book[b] || {}).forEach(function (k) { lb = Math.max(lb, book[b][k].t || 0); });
      return lb - la;
    });
    var total = 0;
    papers.forEach(function (id) {
      var b = book[id] || {}, keys = Object.keys(b);
      if (!keys.length) return;
      lines.push("## " + id.replace(/^p:/, ""));
      TREE.forEach(function (c) {
        var subs = {};
        keys.forEach(function (k) {
          var p = k.split("|");
          if (p[0] !== c.k) return;
          (subs[p[1]] || (subs[p[1]] = [])).push({ item: p[2], rec: b[k] });
        });
        var any = Object.keys(subs).some(function (g) { return subs[g].length; });
        if (!any) return;
        lines.push("### " + c.k);
        Object.keys(subs).forEach(function (g) {
          subs[g].forEach(function (x) {
            var rec = x.rec || {}, n = rec.n || 0;
            total += n;
            lines.push("- **" + x.item + "** × " + n + " 题" +
              (rec.t ? "（最近 " + ago(rec.t) + "）" : ""));
            (rec.notes || []).forEach(function (t) {
              /* 备注里用户自己会写"第 3 题"，这里再套一遍题号只会重复 */
              t = noteText(t);
              if (t.trim()) lines.push("  - " + t.replace(/\n+/g, " "));
            });
          });
        });
        lines.push("");
      });
    });
    if (!total) return "";
    lines[0] = "# 错因库 · 共 " + total + " 条 · " + fmtDay(Date.now());
    return lines.join("\n");
  }

  function exportCause() {
    var text = causeMd();
    if (!text) {
      if (window.CUOTI_TOAST) window.CUOTI_TOAST("还没有记过错因");
      else alert("还没有记过错因");
      return;
    }
    var blob = new Blob([text], { type: "text/markdown;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "错因库-" + fmtDay(Date.now()).replace(/\./g, "-") + ".md";
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 400);
  }
  var cpExp = document.getElementById("causeExport");
  if (cpExp) cpExp.addEventListener("click", exportCause);
  /* 手机上下载一个 .md 多半躺在"下载"里没人打开，
     顺手给个"复制"，能直接贴进聊天框/备忘录。 */
  function copyCause() {
    var text = causeMd();
    if (!text) { if (window.CUOTI_TOAST) window.CUOTI_TOAST("还没有记过错因"); return; }
    function done() { if (window.CUOTI_TOAST) window.CUOTI_TOAST("已复制，去贴吧"); }
    function fallback() {
      var ta = document.createElement("textarea");
      ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); done(); } catch (e) {}
      ta.remove();
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else fallback();
  }
  window.CUOTI_EXPORT_CAUSE = exportCause;
  window.CUOTI_COPY_CAUSE = copyCause;

  /* 原来点"加一套卷子"会弹 window.prompt。
     手机上 prompt 一堆坑：微信/各家内置浏览器会直接屏蔽，返回 null，
     点下去像没反应；输入框也没法联想、没法校验。
     改成原地长出一行输入框，回车就加，Esc 就撤。 */
  var cpAdd = document.getElementById("cpAdd");
  if (cpAdd) cpAdd.addEventListener("click", function () {
    if (document.getElementById("cpNew")) {
      document.getElementById("cpNew").focus();
      return;
    }
    var wrap = document.createElement("div");
    wrap.className = "cp-new";
    wrap.innerHTML = '<input id="cpNew" type="text" maxlength="40" ' +
      'placeholder="2026年3月国际A卷" aria-label="新卷子的名字">' +
      '<button class="cp-new-ok" type="button" aria-label="加上">✓</button>' +
      '<button class="cp-new-x" type="button" aria-label="取消">×</button>';
    cpAdd.parentNode.insertBefore(wrap, cpAdd);
    cpAdd.hidden = true;
    var inp = document.getElementById("cpNew");
    inp.focus();

    function shut() { wrap.remove(); cpAdd.hidden = false; }
    function commit() {
      var name = String(inp.value || "").replace(/\s+/g, " ").trim();
      var known = SAT_PAPERS.concat(customPapers()).concat(usedPapers());
      var dup = known.indexOf(name) >= 0;
      shut();
      if (!name) { renderPapers(); return; }
      addPaper(name);
      curPaper = "p:" + name;
      ranking = false;
      if (panel) panel.classList.remove("ranking");
      renderPapers(); renderCats(); renderDetail();
      if (window.CUOTI_TOAST) window.CUOTI_TOAST(dup ? "这套本来就在列表里，直接用了" : "加好了：" + name);
    }
    inp.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); commit(); }
      else if (e.key === "Escape") { e.preventDefault(); shut(); renderPapers(); }
      e.stopPropagation();
    });
    wrap.querySelector(".cp-new-ok").addEventListener("click", commit);
    wrap.querySelector(".cp-new-x").addEventListener("click", function () {
      shut(); renderPapers();
    });
  });
  document.getElementById("causeBack").addEventListener("click", function (e) {
    var st = stepOf();
    if (isPhone() && st !== "paper") {
      e.preventDefault(); e.stopImmediatePropagation();
      if (st === "detail") { curCat = null; ranking = false; panel.classList.remove("ranking");
        renderCats(); renderDetail(); setStep(curPaper ? "cat" : "paper"); }
      else { curPaper = null; curCat = null; renderPapers(); renderCats(); renderDetail(); setStep("paper"); }
      return;
    }
    closeCause();
  }, true);
  document.getElementById("causeClose").addEventListener("click", function () { closeCause(); });
  document.getElementById("causeRank").addEventListener("click", function () {
    ranking = !ranking;
    panel.classList.toggle("ranking", ranking);
    this.textContent = ranking ? "返回" : "排行";
    elTitle.textContent = ranking ? "错因排行" : "错因库";
    renderDetail();
    /* 手机上右栏默认是藏着的，不切过去点"排行"等于没反应 */
    if (isPhone()) setStep("detail");
  });
  panel.addEventListener("click", function (e) { if (e.target === panel) closeCause(); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && !panel.hidden) closeCause();
  });
  window.openCausePanel = openCause;
})();

