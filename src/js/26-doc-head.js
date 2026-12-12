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

  /* 每张卡一份可改的题源信息条。带着 data-card，改哪张就只动哪张。 */
  function headEdit(card) {
    var d = cardDoc(card);
    var cid = card ? card.id : "";
    var attr = cid ? ' data-card="' + esc(cid) + '"' : "";
    var t = d.srcType || "real";
    var isRead = MODE === "read";
    var types = isRead ? READ_SRC_TYPES : SRC_TYPES;
    var h = '<label class="doc-f"><span class="doc-k">题目</span>' +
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
        '<select class="doc-sel" data-pick="topic"' + attr + ">" + opts(TOPICS, d.topic) + "</select></label>";
    } else if (t === "td") {
      h += '<label class="doc-f"><span class="doc-k">单元</span>' +
        '<select class="doc-sel" data-pick="unitNo"' + attr + ">" + opts(UNITS, d.unitNo) + "</select></label>";
    } else if (t === "real") {
      h += realBits();
    }
    if (card) {
      h += '<button type="button" class="doc-sync" data-docsync="' + esc(cid) + '"' +
        ' title="把这张的题源信息套到后面所有卡片">套用全部</button>';
    }
    return h;
  }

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
