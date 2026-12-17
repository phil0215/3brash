  /* ---------------- 外观：模板 / 字体 / 字号 / 颜色 ---------------- */

  var LOOK_STORE = "cuoti:look:v1";

  var TEMPLATES = [
    { id: "beige", name: "素白", card: "#fbf9f5", line: "#eae4d8", fieldLine: "#e9e2d6", slot: "#fdfdfb" },
    { id: "white", name: "纯白", card: "#ffffff", line: "#e4e1da", fieldLine: "#e8e6e0", slot: "#fdfdfd" },
    { id: "cream", name: "奶油", card: "#fffaf0", line: "#f0e2c8", fieldLine: "#eddfc4", slot: "#fffefa" },
    { id: "mist", name: "淡青", card: "#edf4f3", line: "#cfe0db", fieldLine: "#d8e6e2", slot: "#f8fbfa" },
    { id: "sky", name: "浅蓝", card: "#eef4fb", line: "#d3e1f0", fieldLine: "#dae6f3", slot: "#f9fcff" },
    { id: "leaf", name: "浅绿", card: "#f0f7ee", line: "#d8e6d2", fieldLine: "#ddeada", slot: "#fbfdf9" },
    { id: "rose", name: "浅粉", card: "#fdf2f0", line: "#efd8d3", fieldLine: "#f1ded9", slot: "#fffbfa" },
    { id: "grey", name: "暖灰", card: "#f4f2ee", line: "#ddd8cf", fieldLine: "#e3ded6", slot: "#faf9f6" }
  ];

  /* 纸张：都是 √2 比例，A5/B5 就是把 A4 版式缩印 */
  /* 固定纸张改成横向宽纸比例 1.12，导出 PDF 的页面比例跟屏幕纸张一致 */
  var PAPER_SIZES = [
    { id: "A4", name: "A4", w: 210, h: 187.5 },
    { id: "B5", name: "B5", w: 176, h: 157 },
    { id: "A5", name: "A5", w: 148, h: 132 }
  ];

  /* 取一个色再压深一点当边线，自定义纸色用 */
  function mixHex(hex, k) {
    var h = (hex || "#ffffff").replace("#", "");
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
    if (isNaN(r) || isNaN(g) || isNaN(b)) return "#e6e0d4";
    function c(v) { return Math.max(0, Math.min(255, Math.round(v * (1 - k)))); }
    return "#" + [c(r), c(g), c(b)].map(function (v) {
      return ("0" + v.toString(16)).slice(-2);
    }).join("");
  }

  function tplOf() {
    if (LOOK.tpl === "custom" && LOOK.custom) {
      var card = LOOK.custom;
      return { id: "custom", name: "自定义", card: card, line: mixHex(card, 0.09),
        fieldLine: mixHex(card, 0.13), slot: mixHex(card, 0.01) };
    }
    return pick(TEMPLATES, LOOK.tpl);
  }

  var FONTS = [
    { id: "sys", name: "默认", css: '-apple-system, BlinkMacSystemFont, "Segoe UI", "HarmonyOS Sans SC", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif' },
    { id: "hei", name: "黑体", css: '"Heiti SC", "STHeiti", "SimHei", "黑体", "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif' },
    { id: "song", name: "宋体", css: '"Songti SC", "STSong", "SimSun", "宋体", "Noto Serif SC", "Noto Serif CJK SC", serif' },
    { id: "kai", name: "楷体", css: '"Kaiti SC", "STKaiti", "KaiTi", "KaiTi_GB2312", "楷体", "AR PL UKai CN", serif' },
    { id: "fang", name: "仿宋", css: '"FangSong", "STFangsong", "FangSong_GB2312", "仿宋", "Noto Serif CJK SC", serif' },
    { id: "mono", name: "等宽", css: '"SFMono-Regular", Consolas, "Courier New", monospace' }
  ];

  var INKS = [
    { id: "ink", name: "墨黑", color: "#1a1a1a" },
    { id: "navy", name: "藏蓝", color: "#1c3a63" },
    { id: "brown", name: "深棕", color: "#5a4030" },
    { id: "graph", name: "石墨", color: "#4a4a4a" },
    { id: "moss", name: "墨绿", color: "#1f4437" }
  ];

  var SKINS = [
    { id: "beige", name: "米白", c1: "#fdf6e7", c2: "#b45309", bg: "#fffdf7" },
    { id: "celadon", name: "青瓷", c1: "#f2f7f2", c2: "#2c6a5f", bg: "#eef4f0" },
    { id: "inkblue", name: "靛蓝", c1: "#f3f6fc", c2: "#34548f", bg: "#eef2f9" },
    { id: "sakura", name: "樱粉", c1: "#fdf4f6", c2: "#b0586f", bg: "#fbf1f4" }
  ];

  var LOOK = { tpl: "beige", font: "sys", size: 100, ink: "ink", auto: true, custom: "", paper: "A4",
    theme: "auto", bgLight: "", bgDark: "", skin: "beige" };

  function pick(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return list[0];
  }

  function loadLook() {
    try {
      var raw = localStorage.getItem(LOOK_STORE);
      if (raw) {
        var o = JSON.parse(raw) || {};
        LOOK.tpl = o.tpl === "custom" && o.custom ? "custom" : pick(TEMPLATES, o.tpl).id;
        LOOK.custom = typeof o.custom === "string" ? o.custom : "";
        LOOK.paper = ["A4", "B5", "A5"].indexOf(o.paper) >= 0 ? o.paper : "A4";
        LOOK.font = pick(FONTS, o.font).id;
        LOOK.ink = pick(INKS, o.ink).id;
        var n = parseInt(o.size, 10);
        LOOK.size = n && n >= 90 && n <= 125 ? n : 100;
        LOOK.auto = o.auto !== false;
        LOOK.theme = (o.theme === "light" || o.theme === "dark") ? o.theme : "auto";
        LOOK.bgLight = typeof o.bgLight === "string" ? o.bgLight : "";
        LOOK.bgDark = typeof o.bgDark === "string" ? o.bgDark : "";
        LOOK.skin = pick(SKINS, o.skin).id;
      }
    } catch (e) { /* 读不到就按默认来 */ }
  }

  function saveLook() {
    try { localStorage.setItem(LOOK_STORE, JSON.stringify(LOOK)); } catch (e) {}
  }

