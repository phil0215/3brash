  /* 出图常量与页收集（拆分自原文件，顺序由文件名决定，别改名） */
  /* ---------------- 出图：单页 PNG / 长图 ---------------- */

  var EXPORT_W = 794;                       /* A4 宽 @96dpi */
  var PAD = (10 / 25.4) * 96;               /* 10mm */
  var A4H = (297 / 25.4) * 96;              /* A4 高 */

  var exportCss = null;

  function fetchCss(href, tries) {
    return fetch(href, { cache: "no-cache" })
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.text();
      })
      .then(function (t) {
        if (t.indexOf(".doc") < 0) throw new Error("样式内容异常");
        return t;
      })
      .catch(function (e) {
        if (tries <= 0) throw e;
        /* Pages 的 CDN 会时不时抽一下（404/503），多等两轮再放弃 */
        var wait = 600 + (4 - tries) * 900;
        return new Promise(function (res) { setTimeout(res, wait); })
          .then(function () { return fetchCss(href, tries - 1); });
      });
  }

  function loadExportCss() {
    if (exportCss) return Promise.resolve(exportCss);
    /* 构建后引用的是 print.min.css，这里按「print」找，别写死后缀 */
    var link = document.querySelector('link[href*="print"]');
    /* link.href 是活的：地址被改成无尾斜杠后会解析偏一级（线上 404 就栽在这），
       优先用 head 里提前存好的绝对地址 */
    var href = window.__PRINT_CSS || (link ? link.href : (window.__ROOT || "") + "/print.css");
    return fetchCss(href, 4).then(function (t) {
      /* 屏幕上的"屏外卡片先不渲染"（content-visibility）会跟着样式表一起进导出，
         在离屏 SVG 里就变成空白页，这里强制关掉 */
      exportCss = t + "\n.doc .sheet{content-visibility:visible !important; contain-intrinsic-size:none !important;}";
      return exportCss;
    });
  }
