/* ===================================================================
   新建面板里的「卷子」：直接摊在输入框下面，勾完就写回输入框
   —— 题目 / 年数 / 月份 / 卷型，跟编辑页顶栏那排一模一样
   —— 以前是个藏在右侧小箭头里的浮层，很多人根本不知道能挑
   =================================================================== */
(function () {
  var inp = document.getElementById("newPaper");
  var box = document.getElementById("newDoc");
  if (!inp || !box) return;

  var M = window.DOC_META || null;
  if (!M) return;

  var DOC = blank();
  var MANUAL = false;

  function blank() {
    return { srcType: "real", year: "", month: "", paper: "", unitNo: "", topic: "", skill: "", level: "" };
  }
  function mode() {
    var b = document.querySelector("#npTplRow .ntpl.on");
    return b ? b.getAttribute("data-tpl") : "math";
  }
  function types() {
    return mode() === "read" ? M.READ_SRC_TYPES : M.SRC_TYPES;
  }
  function label() {
    var t = DOC.srcType, d = DOC;
    if (mode() === "read") {
      if (t === "train") return "训练 · " + (d.skill || "—") + (d.level ? " · " + d.level : "");
      if (t === "grammar") return "语法";
    } else {
      if (t === "train") return "专训题 · Topic " + (d.topic || "—");
      if (t === "freq") return "高频题";
      if (t === "td") return "TD · 单元 " + (d.unitNo || "—");
    }
    var bits = [];
    if (d.year) bits.push(d.year + " 年");
    if (d.month) bits.push(d.month + " 月");
    if (d.paper) bits.push(d.paper);
    return bits.length ? bits.join(" ") : "真题模考";
  }
  function ready() {
    var t = DOC.srcType;
    if (t === "real") return !!(DOC.year && DOC.month && DOC.paper);
    if (t === "td") return !!DOC.unitNo;
    if (t === "train") return mode() === "read" ? !!(DOC.skill && DOC.level) : !!DOC.topic;
    return true;
  }

  function sel(key, list, cur, suffix, empty) {
    var h = '<select class="pp-sel" data-sel="' + key + '">';
    h += '<option value="">' + (empty || "—") + "</option>";
    var has = false;
    for (var i = 0; i < list.length; i++) {
      var v = String(list[i]);
      if (v === String(cur)) has = true;
      h += '<option value="' + v + '"' + (v === String(cur) ? " selected" : "") + ">" + v + (suffix || "") + "</option>";
    }
    if (cur && !has) h += '<option value="' + cur + '" selected>' + cur + "</option>";
    return h + "</select>";
  }

  function hint() {
    var el = document.getElementById("newPaperHint");
    if (!el) return;
    el.textContent = mode() === "read"
      ? "阅读：训练按题型 + 难度；真题模考按「年 / 月 / 卷型」；语法没有子项。"
      : "数学：真题模考按「年 / 月 / 卷型」，专训题按 Topic，TD 按单元。";
    /* 错题名的例子也跟着换：阅读不该举「M1 函数」 */
    var t = document.getElementById("newTitle");
    if (t) t.placeholder = mode() === "read" ? "比如 亚太 A 卷 M1 词汇" : "比如 亚太 A 卷 M1 函数";
  }

  function render() {
    if (!box) return;
    var list = types();
    hint();
    if (!list.some(function (o) { return o.k === DOC.srcType; })) DOC.srcType = "real";

    /* 手写过就按手写的那行字算，面板只是留着方便再挑一次 */
    box.classList.toggle("manual", MANUAL);

    var h = '<div class="pp-row"><span>题目</span><div class="pp-btns">' +
      list.map(function (o) {
        return '<button type="button" class="pp-c' + (o.k === DOC.srcType && !MANUAL ? " on" : "") +
          '" data-k="srcType" data-v="' + o.k + '">' + o.t + "</button>";
      }).join("") + "</div></div>";

    var isRead = mode() === "read";
    if (DOC.srcType === "real") {
      h += '<div class="pp-row"><span>卷子</span><div class="pp-btns pp-line">' +
        sel("year", M.YEARS, DOC.year, " 年", "年") +
        sel("month", M.MONTHS, DOC.month, " 月", "月") +
        sel("paper", M.PAPERS, DOC.paper, "", "卷型") + "</div></div>";
    } else if (DOC.srcType === "td") {
      h += '<div class="pp-row"><span>单元</span><div class="pp-btns pp-line">' +
        sel("unitNo", M.UNITS, DOC.unitNo, " 单元", "单元") + "</div></div>";
    } else if (DOC.srcType === "train" && !isRead) {
      h += '<div class="pp-row"><span>Topic</span><div class="pp-btns pp-line">' +
        sel("topic", M.TOPICS, DOC.topic, "", "Topic") + "</div></div>";
    } else if (DOC.srcType === "train" && isRead) {
      h += '<div class="pp-row"><span>题型</span><div class="pp-btns pp-line">' +
        sel("skill", M.READ_SKILLS, DOC.skill, "", "题型") +
        sel("level", M.READ_LEVELS, DOC.level, "", "难度") + "</div></div>";
    }

    h += '<div class="pp-foot"><b>' + (MANUAL ? "按手写的这行字" : label()) + "</b>" +
      '<button type="button" class="pp-clear">清空</button></div>';
    box.innerHTML = h;
  }

  /* 勾完立刻写回输入框，不用再点一次「用这套」 */
  function sync() {
    if (MANUAL) return;
    inp.value = ready() ? label() : "";
    window.NP_DOC = ready() ? { srcType: DOC.srcType, year: DOC.year, month: DOC.month, paper: DOC.paper,
      unitNo: DOC.unitNo, topic: DOC.topic, skill: DOC.skill, level: DOC.level } : null;
  }

  box.addEventListener("click", function (e) {
    var c = e.target.closest("[data-k]");
    if (c) {
      DOC.srcType = c.getAttribute("data-v");
      MANUAL = false;
      render(); sync();
      return;
    }
    if (e.target.closest(".pp-clear")) {
      DOC = blank(); MANUAL = false; inp.value = ""; window.NP_DOC = null;
      render();
    }
  });
  box.addEventListener("change", function (e) {
    var s = e.target.closest("[data-sel]");
    if (!s) return;
    DOC[s.getAttribute("data-sel")] = s.value;
    MANUAL = false;
    render(); sync();
  });

  /* 手打：结构化那份就作废，回到「就按这行字」 */
  inp.addEventListener("input", function () {
    MANUAL = !!inp.value.trim();
    window.NP_DOC = null;
    render();
  });

  /* 切数学 / 阅读，选项跟着换。
     这里原来是捕获阶段（第三个参数 true），在 53-boot 把 .on 挪过去之前就
     重画了，读到的还是上一个模板 —— 于是选阅读显示数学的题型，选数学显示
     阅读的题型，正好反着。改成冒泡，再等一拍，让 .on 先落定。 */
  document.addEventListener("click", function (e) {
    if (!e.target.closest || !e.target.closest("#npTplRow .ntpl")) return;
    DOC = blank(); MANUAL = false; window.NP_DOC = null; inp.value = "";
    setTimeout(function () { render(); sync(); }, 0);
  });

  /* 每次打开新建面板，从干净的一份开始 */
  document.addEventListener("click", function (e) {
    if (!e.target.closest) return;
    if (!e.target.closest("#newBtn") && !e.target.closest("#listNew")) return;
    setTimeout(function () {
      DOC = blank(); MANUAL = false; window.NP_DOC = null;
      render();
    }, 30);
  }, true);

  render();
})();
