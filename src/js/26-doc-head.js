  /* ---------------- 数学表头：来源 / Topic / 年月份卷型 / 单元 ---------------- */

  var SRC_TYPES = [
    { k: "train", t: "专训题" },
    { k: "freq", t: "高频题" },
    { k: "real", t: "真题模考" },
    { k: "td", t: "TD" }
  ];
  /* 阅读跟数学不是一套题型：它没有 Topic 1-26，也没有高频题，
     只有训练 / 语法 / 真题模考三类。训练的题名后面原来都挂着 "-hard"，
     难度其实是独立的一维，拆出来做成单独的下拉。 */
  var READ_SRC_TYPES = [
    { k: "train", t: "训练" },
    { k: "grammar", t: "语法" },
    { k: "real", t: "真题模考" }
  ];
  var READ_SKILLS = [
    "Inference",
    "Central idea and details",
    "Words in context",
    "Structure and purpose",
    "Crosstexts",
    "Command of Evidence"
  ];
  var READ_LEVELS = ["Hard", "Medium", "Easy"];
  var MONTHS = ["3", "4", "5", "6", "8", "10", "11", "12"];
  /* 四种卷各给 A / B 两套 */
  var PAPERS = [
    "亚洲 A 卷", "亚洲 B 卷",
    "北美 A 卷", "北美 B 卷",
    "国际 A 卷", "国际 B 卷",
    "美国 A 卷", "美国 B 卷"
  ];
  var YEARS = (function () {
    var a = [];
    for (var y = 2027; y >= 2015; y--) a.push(String(y));
    return a;
  })();
  var TOPICS = (function () {
    var a = [];
    for (var i = 1; i <= 26; i++) a.push(String(i));
    return a;
  })();
  var UNITS = ["1", "2", "3", "4"];   /* TD 只有 4 个单元 */

  function opts(list, cur, suffix) {
    var h = "";
    if (cur !== "" && cur != null && list.indexOf(String(cur)) < 0) list = [String(cur)].concat(list);
    for (var i = 0; i < list.length; i++) {
      var v = list[i];
      h += '<option value="' + esc(v) + '"' + (String(cur) === String(v) ? " selected" : "") + ">" +
        esc(v + (suffix || "")) + "</option>";
    }
    return h;
  }

  /* 题源信息（题目/年/月/卷型）现在是一张卡一份：同一本里既有 2024 的卷
     也有 2025 的，共用一个表头根本填不对。老数据没有 card.doc，就沿用全局那份。 */
  function docOf(src) {
    var s = src || {};
    return {
      srcType: s.srcType || "real",
      topic: s.topic || "",
      unitNo: s.unitNo || "",
      year: s.year || "",
      month: s.month || "",
      paper: s.paper || "",
      skill: s.skill || "",
      level: s.level || ""
    };
  }
  function cardDoc(card) {
    if (card && card.doc) return docOf(card.doc);
    return docOf(state);
  }

  function headText(card) {
    var d = cardDoc(card);
    var t = d.srcType || "real";
    if (MODE === "read") {
      if (t === "train") {
        return "训练 · " + (d.skill || "—") + (d.level ? " · " + d.level : "");
      }
      if (t === "grammar") return "语法";
    } else if (t === "train") return "专训题 · Topic " + (d.topic || "—");
    if (t === "freq") return "高频题";
    if (t === "td") return "TD · 单元 " + (d.unitNo || "—");
    var bits = [];
    if (d.year) bits.push(d.year + " 年");
    if (d.month) bits.push(d.month + " 月");
    if (d.paper) bits.push(d.paper);
    return bits.length ? bits.join(" ") : "真题模考";
  }

  /* 表头展开/收起：默认按"这套卷填全了没有"自动决定，
     填全了就收成一行摘要，写题的地方多出一指宽；手动点过一次就按人点的来 */
  var docOpen = null;
  /* 还差哪几项没填：折叠着的时候直接写在摘要后面，
     不然只剩一行"2024 年 3 月"，谁知道卷型没选 */
  function missingOf(d) {
    var t = d.srcType || "real", out = [];
    if (t === "real") {
      if (!d.year) out.push("年份");
      if (!d.month) out.push("月份");
      if (!d.paper) out.push("卷型");
    } else if (t === "td") {
      if (!d.unitNo) out.push("单元");
    } else if (t === "train") {
      if (MODE === "read") {
        if (!d.skill) out.push("题型");
        if (!d.level) out.push("难度");
      } else if (!d.topic) out.push("Topic");
    }
    return out;
  }
  function complete(d) { return !missingOf(d).length; }
  /* 换了题目类型，字段整套都变了，把"你上次点过收起"这件事忘掉，重新按完整度来 */
  window.DOC_RESET = function () { docOpen = null; };
  /* 换类型时必须摊开：用户刚改完"这道是 TD"，下一步八成就是要选单元，
     这时候还收着，等于把刚变出来的下拉藏起来 */
  window.DOC_OPEN_NOW = function () { docOpen = true; };

  /* 每张卡一份可改的题源信息条。带着 data-card，改哪张就只动哪张。 */
  function headEdit(card) {
    var d = cardDoc(card);
    var cid = card ? card.id : "";
    var attr = cid ? ' data-card="' + esc(cid) + '"' : "";
    var t = d.srcType || "real";
    var isRead = MODE === "read";
    var types = isRead ? READ_SRC_TYPES : SRC_TYPES;
    var open = docOpen === null ? !complete(d) : docOpen;
    var summary = headText(card);
    var miss = open ? [] : missingOf(d);
    var out = '<button class="doc-fold" type="button" data-docfold="1" aria-expanded="' + (open ? "true" : "false") + '">' +
      '<span class="doc-fold-k">题源</span><b>' + esc(summary) + '</b>' +
      (miss.length ? '<i class="doc-miss">还差 ' + miss.join("、") + '</i>' : '') +
      '<svg class="doc-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
      "</button>";
    var h = '<div class="doc-fields">';
    h += '<label class="doc-f"><span class="doc-k">题目</span>' +
      '<select class="doc-sel" data-pick="srcType"' + attr + ">" +
      types.map(function (o) {
        return '<option value="' + o.k + '"' + (o.k === t ? " selected" : "") + ">" + o.t + "</option>";
      }).join("") + "</select></label>";

    var realBits = function () {
      var s = '<label class="doc-f"><span class="doc-k">年数</span>' +
        '<select class="doc-sel" data-pick="year"' + attr + '><option value="">—</option>' + opts(YEARS, d.year) + "</select></label>";
      s += '<label class="doc-f"><span class="doc-k">月份</span>' +
        '<select class="doc-sel" data-pick="month"' + attr + '><option value="">—</option>' + opts(MONTHS, d.month, " 月") + "</select></label>";
      s += '<label class="doc-f"><span class="doc-k">卷型</span>' +
        '<select class="doc-sel" data-pick="paper"' + attr + '><option value="">—</option>' + opts(PAPERS, d.paper) + "</select></label>";
      return s;
    };

    if (isRead) {
      /* 阅读：训练 → 题型 + 难度；真题模考 → 年月卷；语法没有子项 */
      if (t === "train") {
        h += '<label class="doc-f"><span class="doc-k">题型</span>' +
          '<select class="doc-sel" data-pick="skill"' + attr + '><option value="">—</option>' + opts(READ_SKILLS, d.skill) + "</select></label>";
        h += '<label class="doc-f"><span class="doc-k">难度</span>' +
          '<select class="doc-sel" data-pick="level"' + attr + '><option value="">—</option>' + opts(READ_LEVELS, d.level) + "</select></label>";
      } else if (t === "real") {
        h += realBits();
      }
    } else if (t === "train") {
      h += '<label class="doc-f"><span class="doc-k">Topic</span>' +
        '<select class="doc-sel" data-pick="topic"' + attr + ">" + '<option value="">—</option>' + opts(TOPICS, d.topic) + "</select></label>";
    } else if (t === "td") {
      h += '<label class="doc-f"><span class="doc-k">单元</span>' +
        '<select class="doc-sel" data-pick="unitNo"' + attr + ">" + '<option value="">—</option>' + opts(UNITS, d.unitNo) + "</select></label>";
    } else if (t === "real") {
      h += realBits();
    }
    if (card) {
      h += '<button type="button" class="doc-sync" data-docsync="' + esc(cid) + '"' +
        ' title="把这张的题源信息套到后面所有卡片">套用全部</button>';
    }
    h += '<button class="doc-fold-x" type="button" data-docfold="1">收起</button>';
    h += "</div>";
    return out + h;
  }

  /* 整块表头（含 .doc-head 外壳）：初始展开还是收起只有这里说了算，
     布局文件别自己再拼一遍 class，否则会拼出"没填完却收着"的错状态 */
  window.DOC_HEAD_HTML = function (card) {
    var open = docOpen === null ? !complete(cardDoc(card)) : docOpen;
    return '<div class="doc-head' + (open ? " open" : "") + '">' + headEdit(card) + "</div>";
  };

  /* 点「题源」那一行展开，点「收起」收回去；收起后只剩一行摘要 */
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-docfold]");
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    var head = b.closest(".doc-head");
    if (!head) return;
    var open = !head.classList.contains("open");
    docOpen = open;
    /* 不能只切 class：收起那行的「还差 卷型」是渲染时算的，
       光切 class 摘要还是老样子，得整块重画一次 */
    var sec = head.closest(".sheet");
    var card = sec ? findCard(sec.getAttribute("data-card")) : null;
    if (window.DOC_HEAD_HTML) {
      var box = document.createElement("div");
      box.innerHTML = window.DOC_HEAD_HTML(card);
      if (box.firstChild) { head.replaceWith(box.firstChild); return; }
    }
    head.classList.toggle("open", open);
    var f = head.querySelector("[data-docfold][aria-expanded]");
    if (f) f.setAttribute("aria-expanded", open ? "true" : "false");
  }, true);

  /* 打印用：静态文字，一行显示完整四段 */
  function headStatic(card) {
    var d = cardDoc(card);
    var t = d.srcType || "real";
    var isRead = MODE === "read";
    /* 只写类型名。写 headText 会把年月卷再念一遍，跟后面三格重复 */
    var tName = isRead
      ? (t === "train" ? "训练" : t === "grammar" ? "语法" : "真题模考")
      : (t === "train" ? "专训题" : t === "freq" ? "高频题" : t === "td" ? "TD" : "真题模考");
    var out = '<span class="doc-f"><span class="doc-k">题目</span><span class="doc-v">' + esc(tName) + "</span></span>";
    if (t === "real") {
      out += '<span class="doc-f"><span class="doc-k">年数</span><span class="doc-v">' + esc(d.year || "—") + "</span></span>";
      out += '<span class="doc-f"><span class="doc-k">月份</span><span class="doc-v">' + esc(d.month ? d.month + " 月" : "—") + "</span></span>";
      out += '<span class="doc-f"><span class="doc-k">卷型</span><span class="doc-v">' + esc(d.paper || "—") + "</span></span>";
    } else if (isRead) {
      if (t === "train") {
        out += '<span class="doc-f"><span class="doc-k">题型</span><span class="doc-v">' + esc(d.skill || "—") + "</span></span>";
        out += '<span class="doc-f"><span class="doc-k">难度</span><span class="doc-v">' + esc(d.level || "—") + "</span></span>";
      }
    } else if (t === "train") {
      out += '<span class="doc-f"><span class="doc-k">Topic</span><span class="doc-v">' + esc(d.topic || "—") + "</span></span>";
    } else if (t === "td") {
      out += '<span class="doc-f"><span class="doc-k">单元</span><span class="doc-v">' + esc(d.unitNo || "—") + "</span></span>";
    }
    return out;
  }


  /* 新建面板要用同一套选项，这里把它交出去 */
  window.DOC_META = {
    SRC_TYPES: SRC_TYPES,
    READ_SRC_TYPES: READ_SRC_TYPES,
    READ_SKILLS: READ_SKILLS,
    READ_LEVELS: READ_LEVELS,
    MONTHS: MONTHS,
    PAPERS: PAPERS,
    YEARS: YEARS,
    TOPICS: TOPICS,
    UNITS: UNITS,
    docOf: docOf,
    headText: headText
  };
