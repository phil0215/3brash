  /* 真正的导出流程：rasterize / 单页 / 长图 / 进度与重入锁（拆分自原文件，顺序由文件名决定，别改名） */
  /* 导出是一串异步活儿，共用同一个 print-root：跑着的时候再点一次会把正在出的那张弄丢，
     所以用一个标志位挡住重入（busy 是所有导出流程唯一的总开关） */
  var exporting = false;

  function busy(on, text) {
    var btn = document.getElementById("exportBtn");
    document.documentElement.classList.toggle("exporting", !!on);
    btn.disabled = on;
    btn.textContent = text || (on ? "导出中…" : "导出");
    exporting = !!on;
  }

  function exportImages() {
    var css, pages;
    busy(true, "准备中…");

    loadExportCss()
      .then(function (c) {
        css = c;
        return collectPages(null, true);
      })
      .then(function (p) {
        pages = p;
        var list = [];
        return pages.reduce(function (chain, page, i) {
          return chain.then(function () {
            busy(true, "生成 " + (i + 1) + "/" + pages.length);
            return rasterize(page, css, 2).then(function (c) { list.push(c); });
          });
        }, Promise.resolve()).then(function () { return list; });
      })
      .then(function (list) {
        busy(false);
        if (!list.length) return;

        if (TOUCH_UI) {
          var base = nameHead() + "-";
          return Promise.all(list.map(function (c) {
            return new Promise(function (res) { c.toBlob(function (b) { res(b); }, "image/png"); });
          })).then(function (blobs) {
            blobs = blobs.filter(Boolean);
            if (!blobs.length) return;
            var urls = blobs.map(function (b) { return URL.createObjectURL(b); });
            var files = blobs.map(function (b, i) {
              return new File([b], base + (i + 1) + ".png", { type: "image/png" });
            });
            return thumbOf(blobs[0]).then(function (pv) {
              showSaveSheet({
                title: blobs.length > 1 ? "图片已生成 · " + blobs.length + " 张" : "图片已生成",
                sub: base + "1.png" + (blobs.length > 1 ? " 等 " + blobs.length + " 个文件" : "") + " · PNG",
                preview: pv,
                files: files,
                urls: urls,
                btn: "保存到「文件」",
                hint: "在新页面里长按图片 →「存储到照片」"
              });
            });
          });
        }

        var i = 0;
        (function next() {
          if (i >= list.length) {
            toast("已保存 " + list.length + " 张图片");
            return;
          }
          var n = i + 1;
          saveCanvas(list[i], nameHead() + "-" + n + ".png").then(function () {
            i++;
            setTimeout(next, 280);
          });
        })();
      })
      .catch(function (e) {
        busy(false);
        say("出图失败了：" + (e && e.message ? e.message : e) + "\n刷新一下页面再试，或者改用「PDF」导出。");
      });
  }

  function exportLong() {
    var css, pages;
    busy(true, "准备中…");

    loadExportCss()
      .then(function (c) {
        css = c;
        return collectPages(null, true);
      })
      .then(function (p) {
        pages = p;
        var scale = 2;
        var LIMIT = 24000;                          /* 超过这个高度浏览器吃不消 */
        if (pages.length * A4H * scale > LIMIT) {
          scale = Math.max(0.65, LIMIT / (pages.length * A4H));
        }
        var list = [];
        return pages.reduce(function (chain, page, i) {
          return chain.then(function () {
            busy(true, "生成 " + (i + 1) + "/" + pages.length);
            return rasterize(page, css, scale).then(function (c) { list.push(c); });
          });
        }, Promise.resolve()).then(function () { return list; });
      })
      .then(function (list) {
        if (!list.length) { busy(false); return; }

        var w = list[0].width;
        var total = list.reduce(function (s, c) { return s + c.height; }, 0);

        /* 画布高度有硬上限（Chrome 约 32767px，越界直接空白，不报错）。
           页数多或者某页内容特别长时会撞上，这里按比例整体缩一次，宁可糊一点也不能导出空白 */
        var HARD = 30000;
        var k = total > HARD ? HARD / total : 1;
        var outW = Math.max(1, Math.round(w * k));
        var outH = Math.max(1, Math.round(total * k));

        var out = document.createElement("canvas");
        out.width = outW;
        out.height = outH;
        var ctx = out.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, outW, outH);

        var y = 0;
        list.forEach(function (c) {
          ctx.drawImage(c, 0, Math.round(y * k), outW, Math.round(c.height * k));
          y += c.height;
        });
        total = outH;

        busy(false);
        if (TOUCH_UI) {
          return new Promise(function (res) { out.toBlob(res, "image/png"); }).then(function (blob) {
            if (!blob) return;
            var url = URL.createObjectURL(blob);
            var file = new File([blob], nameHead("长图") + ".png", { type: "image/png" });
            return thumbOf(blob).then(function (pv) {
              showSaveSheet({
                title: "长图已生成",
                sub: w + " × " + total + " · PNG",
                preview: pv,
                files: [file],
                urls: [url],
                btn: "保存到「文件」",
                hint: "在新页面里长按图片 →「存储到照片」"
              });
            });
          });
        }
        return saveCanvas(out, nameHead("长图") + ".png").then(function () {
          toast("长图已保存：" + w + " × " + total);
        });
      })
      .catch(function (e) {
        busy(false);
        say("出图失败了：" + (e && e.message ? e.message : e) + "\n刷新一下页面再试，或者改用「PDF」导出。");
      });
  }


