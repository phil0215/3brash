  /* ---------------- 小工具 ---------------- */

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  var ZW = "\u200b";

  function uid() {
    return Math.random().toString(36).slice(2, 9);
  }

  function findCard(id) {
    if (!state || !state.cards) return null;
    for (var i = 0; i < state.cards.length; i++) {
      if (state.cards[i].id === id) return state.cards[i];
    }
    return null;
  }

  function emptyCard() {
    if (MODE === "read") {
      return {
        id: uid(),
        doc: docOf(state),
        images: { board: [], blank: [], solution: [] },
        solMode: "image",
        solMigrated: 1,
        reasons: [],
        text: { solution: "", cod: "", improve: "", trans: "", right: "", wrongopt: "", vocab: "" }
      };
    }
    return {
      id: uid(),
      doc: docOf(state),
      images: { draft: [], blank: [], solution: [], solution2: [] },
      reasons: [],
      solMode: "image",
      sol2Mode: "image",
      solMigrated: 1,
      ink: { p1: "", p2: "" },
      text: { point: "", solution: "", solution2: "", improve: "", answer: "", wrong: "", reasonOther: "" }
    };
  }

  /* 点「添加」前看看最后一张是不是还空着：手抖连点几次会堆一摞空卡，删起来很烦 */
  function plainText(s) {
    return String(s == null ? "" : s)
      .replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ")
      .replace(/[\s\u200b]/g, "");
  }
  function cardIsEmpty(c) {
    if (!c) return true;
    var t = c.text || {}, k;
    for (k in t) { if (plainText(t[k])) return false; }
    if (c.reasons && c.reasons.length) return false;
    var im = c.images || {};
    for (k in im) { if (im[k] && im[k].length) return false; }
    if (c.ink && (c.ink.p1 || c.ink.p2)) return false;
    return true;
  }

  /* 顶栏是 fixed 的，直接 scrollIntoView 会把卡片头塞到顶栏底下 */
  function scrollToSheet(el) {
    if (!el || !el.getBoundingClientRect) return;
    var top = el.getBoundingClientRect().top;
    var sc = document.scrollingElement || document.documentElement;
    var y = (top + (sc.scrollTop || window.pageYOffset || 0)) - 84;
    try { window.scrollTo({ top: Math.max(0, y), behavior: "smooth" }); }
    catch (e) { window.scrollTo(0, Math.max(0, y)); }
  }

  function formCfg() { return MODE === "read" ? READ : FORM; }

  /* 列表要显示"这题写了什么"，但正文是按题分文件存的，索引里拿不到。
     保存时顺手算一句摘要塞进索引，最多 48 字，省得列表去挨个读正文。 */
  function peekOf(d) {
    var c0 = (d && d.cards && d.cards[0]) || {};
    var t = c0.text || {};
    var keys = ["point", "answer", "cod", "wrong", "improve", "reasonOther", "trans"];
    for (var i = 0; i < keys.length; i++) {
      var v = String(t[keys[i]] || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
      if (v) return v.length > 48 ? v.slice(0, 48) + "\u2026" : v;
    }
    var rs = (c0.reasons || []).map(function (x) {
      var k = String(x).indexOf("\u00b7");
      return k > 0 ? String(x).slice(k + 1) : String(x);
    }).filter(Boolean);
    if (rs.length) return "错因 " + rs.slice(0, 3).join("、");
    var im = c0.images || {};
    if ((im.draft || []).length || (im.blank || []).length) return "贴了题图";
    return "";
  }
  window.CUOTI_PEEK = peekOf;

  function defaultState() {
    var cfg = formCfg();
    return {
      grade: cfg.grade || "", unit: cfg.unit || "",
      /* topic / unitNo 以前默认 "1"：等于替用户声称"这是 Topic 1 / 单元 1"，
         而"填没填完"也是靠这个判断的，于是新卡永远算"填完了"。默认空着。 */
      srcType: "real", topic: "", year: "", month: "", paper: "", unitNo: "",
      cards: [emptyCard()]
    };
  }

  /* 死因固定成这 6 项。以前按 15 项大库勾的旧题，进来时折到最近的一项，
     免得出现"数据里勾了、卡片上没打勾"的情况 */
  var OLD_CAUSE_6 = {
    "没有读懂题目": "读题/漏信息", "读题时漏信息": "读题/漏信息",
    "没思路": "没思路", "思路错误": "没思路",
    "知识点记错/不熟": "知识点不清", "知识点不清": "知识点不清",
    "心算": "计算错误", "看错数字/符号": "计算错误", "抄错数字/符号": "计算错误",
    "写错数字/符号": "计算错误", "算对了但填错了": "计算错误",
    "按错 Casio/Desmos": "计算错误", "计算错误": "计算错误",
    "检查时改错了": "粗心", "粗心": "粗心",
    "时间不够": "时间不够", "死不肯跳题导致晕&其他题时间不够等": "时间不够"
  };
  function normReasons(rs) {
    var order = FORM.quickCauses || [];
    var out = [];
    rs.forEach(function (v) {
      if (typeof v !== "string") return;
      var tail = v.indexOf("\u00b7") > 0 ? v.split("\u00b7")[1] : v;
      var n = OLD_CAUSE_6[tail] || tail;
      if (order.indexOf(n) >= 0 && out.indexOf(n) < 0) out.push(n);
    });
    out.sort(function (a, b) { return order.indexOf(a) - order.indexOf(b); });
    return out;
  }

  /* 老备份、别人给的备份字段可能不全，缺什么补什么，别让渲染直接崩 */
  function normalizeData(d, mode) {
    var old = MODE;
    MODE = mode === "read" ? "read" : "math";
    try {
      var base = defaultState();
      if (!d || typeof d !== "object") d = base;
      ["grade", "unit", "srcType", "topic", "year", "month", "paper", "unitNo"].forEach(function (k) {
        if (d[k] === undefined || d[k] === null) d[k] = base[k];
      });
      if (!Array.isArray(d.cards) || !d.cards.length) d.cards = [emptyCard()];
      d.cards = d.cards.map(function (c) {
        var e = emptyCard();
        if (!c || typeof c !== "object") return e;
        c.id = c.id || e.id;
        c.images = Object.assign({}, e.images, c.images && typeof c.images === "object" ? c.images : {});
        c.ink = Object.assign({}, e.ink, c.ink && typeof c.ink === "object" ? c.ink : {});
        c.text = Object.assign({}, e.text, c.text && typeof c.text === "object" ? c.text : {});
        c.reasons = Array.isArray(c.reasons) ? normReasons(c.reasons) : [];
        c.solMode = c.solMode || e.solMode || "image";
        if (e.sol2Mode !== undefined) c.sol2Mode = c.sol2Mode || e.sol2Mode || "image";
        /* 旧版默认把解法存成了「打字」，但里面一个字都没写：升级后一次性改回默认的「贴图」；
           已经写过内容或手写过的、或者用户自己切到打字的（迁移标记已写）都不动。 */
        if (!c.solMigrated) {
          c.solMigrated = 1;
          var inkAny = false;
          for (var ik in c.ink) { if (c.ink[ik]) { inkAny = true; break; } }
          if (!inkAny) {
            if (c.solMode === "text" && !plainText(c.text.solution || "")) c.solMode = "image";
            if (c.sol2Mode === "text" && !plainText(c.text.solution2 || "")) c.sol2Mode = "image";
          }
        }
        /* 空的图片槽不要留 null，渲染时按数组用 */
        Object.keys(c.images).forEach(function (k) {
          if (!Array.isArray(c.images[k])) c.images[k] = [];
          if (c.images[k].length > 1) {
            c.legacyImages = c.legacyImages || {};
            c.legacyImages[k] = (c.legacyImages[k] || []).concat(c.images[k]);
            c.images[k] = [];
          }
        });
        return c;
      });
      return d;
    } finally {
      MODE = old;
    }
  }

