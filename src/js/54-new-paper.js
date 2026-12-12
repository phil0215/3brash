/* ===================================================================
   新建面板里的「卷子」：点右边那个箭头挑
   —— 题目 / 年数 / 月份 / 卷型，跟编辑页顶栏那排一模一样
   —— 选完直接落到 state 上，创建出来的卡就是这套卷
   =================================================================== */
(function () {
  var inp = document.getElementById("newPaper");
  var btn = document.getElementById("newPaperPick");
  if (!inp || !btn) return;

  var M = window.DOC_META || null;
  if (!M) return;

  var POP = null;
  var DOC = blank();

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

  function render() {
    if (!POP) return;
    var list = types();
    if (!list.some(function (o) { return o.k === DOC.srcType; })) DOC.srcType = "real";

    var h = '<div class="pp-row"><span>题目</span><div class="pp-btns">' +
      list.map(function (o) {
        return '<button type="button" class="pp-c' + (o.k === DOC.srcType ? " on" : "") +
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

    h += '<div class="pp-foot"><b>' + label() + "</b>" +
      '<button type="button" class="pp-ok"' + (ready() ? "" : " disabled") + ">用这套</button></div>";
    POP.innerHTML = h;
  }

  function open() {
    if (!POP) {
      POP = document.createElement("div");
      POP.className = "pp-pop";
      POP.addEventListener("mousedown", function (e) { e.stopPropagation(); });
      POP.addEventListener("click", function (e) {
        var c = e.target.closest("[data-k]");
        if (c) {
          DOC.srcType = c.getAttribute("data-v");
          render();
          return;
        }
        if (e.target.closest(".pp-ok")) commit();
      });
      POP.addEventListener("change", function (e) {
        var s = e.target.closest("[data-sel]");
        if (!s) return;
        DOC[s.getAttribute("data-sel")] = s.value;
        render();
      });
      document.body.appendChild(POP);
    }
    render();
    POP.hidden = false;
    var r = inp.getBoundingClientRect();
    var w = Math.max(r.width, 340);
    var h = POP.offsetHeight || 200;
    var left = Math.min(r.left, window.innerWidth - w - 12);
    var top = r.bottom + 6;
    if (top + h > window.innerHeight - 12) top = Math.max(12, r.top - h - 6);
    POP.style.left = Math.max(12, left) + "px";
    POP.style.top = top + "px";
    POP.style.width = w + "px";
  }

  function close() { if (POP) POP.hidden = true; }
  function commit() {
    if (!ready()) return;
    inp.value = label();
    window.NP_DOC = { srcType: DOC.srcType, year: DOC.year, month: DOC.month, paper: DOC.paper,
      unitNo: DOC.unitNo, topic: DOC.topic, skill: DOC.skill, level: DOC.level };
    close();
  }

  btn.addEventListener("click", function (e) {
    e.preventDefault();
    e.stopPropagation();
    if (POP && !POP.hidden) close(); else open();
  });

  /* 自己手打就把结构化那份丢掉，回到「就按这行字」 */
  inp.addEventListener("input", function () {
    if (inp.value.trim() === "") window.NP_DOC = null;
  });

  document.addEventListener("mousedown", function (e) {
    if (!POP || POP.hidden) return;
    if (e.target === inp || POP.contains(e.target) || e.target.closest("#newPaperPick")) return;
    close();
  }, true);
  window.addEventListener("resize", close);
  document.addEventListener("scroll", close, true);

  /* 切数学 / 阅读，选项跟着换 */
  document.addEventListener("click", function (e) {
    if (!e.target.closest || !e.target.closest("#npTplRow .ntpl")) return;
    if (!POP || POP.hidden) return;
    DOC = blank();
    render();
  }, true);

  /* 每次打开新建面板，从干净的一份开始 */
  document.addEventListener("click", function (e) {
    if (!e.target.closest) return;
    if (!e.target.closest("#newBtn") && !e.target.closest("#listNew")) return;
    close();
    setTimeout(function () { DOC = blank(); window.NP_DOC = null; }, 30);
  }, true);
})();
