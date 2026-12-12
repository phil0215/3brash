  /* ---------------- 深浅色 + 页面底色 ---------------- */

  function themeNow() {
    if (LOOK.theme === "light" || LOOK.theme === "dark") return LOOK.theme;
    try {
      return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    } catch (e) { return "light"; }
  }

  function bgKey() { return themeNow() === "dark" ? "bgDark" : "bgLight"; }

  function hexRgb(hex) {
    var h = String(hex || "").replace("#", "");
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (h.length !== 6) return null;
    var r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
    if (isNaN(r) || isNaN(g) || isNaN(b)) return null;
    return [r, g, b];
  }

  function brightOf(hex) {
    var c = hexRgb(hex);
    if (!c) return 1;
    return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
  }

  function applySkin() {
    var de = document.documentElement;
    if (LOOK.skin && LOOK.skin !== "beige") de.setAttribute("data-skin", LOOK.skin);
    else de.removeAttribute("data-skin");
    var row = document.getElementById("skinRow");
    if (row) [].forEach.call(row.querySelectorAll("[data-skin]"), function (b) {
      b.classList.toggle("on", b.getAttribute("data-skin") === (LOOK.skin || "beige"));
    });
  }

  function applyTheme() {
    var de = document.documentElement, root = de.style;
    var th = themeNow();
    var bg = LOOK[th === "dark" ? "bgDark" : "bgLight"];

    /* 自己挑了底色就以底色定明暗：选了浅底就整套切浅色，不然白字会糊在米色上 */
    if (bg && hexRgb(bg)) th = brightOf(bg) > 0.62 ? "light" : "dark";
    /* 一律写上 data-theme：以前跟随系统时把属性删掉，靠 CSS 的媒体查询兜底，
       结果一堆只写了 html[data-theme="dark"] 的组件在「跟随系统」下永远是浅色 */
    de.setAttribute("data-theme", th);
    var c = hexRgb(bg);
    if (c) {
      root.setProperty("--ui-bg", bg);
      root.setProperty("--bar", "rgba(" + c[0] + "," + c[1] + "," + c[2] + ",.93)");
      /* 底色亮就配黑字，底色暗就配白字，不然字会糊在背景里 */
      if (brightOf(bg) > 0.62) {
        root.setProperty("--ui-fg", "#16161a");
        root.setProperty("--ui-muted", "#7b7b80");
      } else {
        root.setProperty("--ui-fg", "#eceded");
        root.setProperty("--ui-muted", "#8d8d93");
      }
    } else {
      root.removeProperty("--ui-bg");
      root.removeProperty("--bar");
      root.removeProperty("--ui-fg");
      root.removeProperty("--ui-muted");
    }

    var meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.setAttribute("name", "theme-color");
      document.head.appendChild(meta);
    }
    meta.setAttribute("content", bg || (themeNow() === "dark" ? "#0b0b0c" : "#f4f4f2"));
    syncThemeUI();
    saveLook();
  }

  /* 导出时要用同一套变量，所以拼成字符串 */
  function lookCss() {
    var t = tplOf(), f = pick(FONTS, LOOK.font), k = pick(INKS, LOOK.ink);
    return "--card:" + t.card +
      ";--card-line:" + t.line +
      ";--field-line:" + t.fieldLine +
      ";--ink:" + k.color +
      ";--fs:" + (LOOK.size / 100) +
      ";--ck-cols:" + (LOOK.size >= 110 ? 2 : 3) +
      ";--doc-font:" + f.css + ";";
  }

  function applyLook() {
    var t = tplOf(), f = pick(FONTS, LOOK.font), k = pick(INKS, LOOK.ink);
    var root = document.documentElement.style;
    root.setProperty("--card", t.card);
    root.setProperty("--card-line", t.line);
    root.setProperty("--field-line", t.fieldLine);
    root.setProperty("--ink", k.color);
    root.setProperty("--fs", String(LOOK.size / 100));
    root.setProperty("--ck-cols", LOOK.size >= 110 ? "2" : "3");
    root.setProperty("--slot", t.slot);
    root.setProperty("--doc-font", f.css);
    syncLookUI();
    saveLook();
    /* 字号/字体/纸张一变，卡片高度就变，手写层得跟着重算，不然笔迹和底图对不上 */
    clearTimeout(inkRz);
    inkRz = setTimeout(function () { if (typeof remeasureInk === "function") remeasureInk(); }, 120);
  }

  var tplRow = document.getElementById("tplRow");
  var fontRow = document.getElementById("fontRow");
  var inkRow = document.getElementById("inkRow");
  var fsRange = document.getElementById("fsRange");
  var fsVal = document.getElementById("fsVal");

  function buildLookUI() {
    tplRow.innerHTML = TEMPLATES.map(function (t) {
      return '<button type="button" class="tpl" data-tpl="' + t.id + '">' +
        '<span class="tpl-sw" style="background:' + t.card + ';--sw-line:' + t.line + '"></span>' +
        "<span>" + t.name + "</span></button>";
    }).join("") +
      '<button type="button" class="tpl tpl-custom" data-tpl="custom" title="自己挑一个纸色">' +
      '<span class="tpl-sw" id="customSw" style="--sw-line:#ddd"></span>' +
      '<span>自定义</span></button>' +
      '<input type="color" id="customColor" class="custom-color" value="#fdf6e7" aria-label="自定义纸色">';

    var paperRow = document.getElementById("paperRow");
    if (paperRow) {
      paperRow.innerHTML = PAPER_SIZES.map(function (p) {
        return '<button type="button" class="opt" data-paper="' + p.id + '">' + p.name + "</button>";
      }).join("");
    }

    fontRow.innerHTML = FONTS.map(function (f) {
      return '<button type="button" class="opt" data-font="' + f.id + '" style="font-family:' +
        f.css.replace(/"/g, "&quot;") + '">' + f.name + "</button>";
    }).join("");

    inkRow.innerHTML = INKS.map(function (k) {
      return '<button type="button" class="ink" data-ink="' + k.id + '" title="' + k.name +
        '" aria-label="' + k.name + '" style="background:' + k.color + '"></button>';
    }).join("");

    fsRange.value = LOOK.size;
    var autoBox = document.getElementById("autoResume");
    if (autoBox) autoBox.checked = LOOK.auto;
    syncLookUI();
  }

  function syncLookUI() {
    if (!tplRow) return;
    [].forEach.call(tplRow.querySelectorAll("[data-tpl]"), function (b) {
      b.classList.toggle("on", b.getAttribute("data-tpl") === LOOK.tpl);
    });
    var sw = document.getElementById("customSw");
    if (sw) sw.style.background = LOOK.custom || "#fdf6e7";
    var cc = document.getElementById("customColor");
    if (cc && LOOK.custom) cc.value = LOOK.custom;
    [].forEach.call(document.querySelectorAll("[data-paper]"), function (b) {
      b.classList.toggle("on", b.getAttribute("data-paper") === LOOK.paper);
    });
    [].forEach.call(fontRow.children, function (b) {
      b.classList.toggle("on", b.getAttribute("data-font") === LOOK.font);
    });
    [].forEach.call(inkRow.children, function (b) {
      b.classList.toggle("on", b.getAttribute("data-ink") === LOOK.ink);
    });
    fsVal.textContent = LOOK.size + "%";
  }

