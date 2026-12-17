  /* ---------------- 真·PDF（自己写，不弹打印框） ---------------- */

  /* 只有 iPad / iPhone / 安卓手机才走「保存到文件」小卡；
     电脑一律直接下载（鸿蒙电脑带触屏也不能当成平板，否则会弹出系统分享/打印面板） */
  var TOUCH_UI = (function () {
    var ua = navigator.userAgent || "";
    if (/iPad|iPhone|iPod/.test(ua)) return true;
    if (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) return true;
    if (/Android/.test(ua) && /Mobile/.test(ua) &&
        Math.min(screen.width, screen.height) < 600) return true;
    return false;
  })();

  function jpegOf(canvas) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) {
        if (!blob) return reject(new Error("出图失败"));
        var fr = new FileReader();
        fr.onload = function () {
          resolve({
            bytes: new Uint8Array(fr.result),
            cw: canvas.width,
            ch: canvas.height,
            lines: canvas._lines || []
          });
        };
        fr.onerror = function () { reject(new Error("出图失败")); };
        fr.readAsArrayBuffer(blob);
      }, "image/jpeg", 0.92);
    });
  }

  /* 最小 PDF：每页一张整页 JPEG（A4 竖版） */
  /* 文字层：STSong-Light 是 PDF 里预定义的简体中文字体（不嵌字，靠阅读器自带），
     用来给图片盖一层看不见的字，复制、搜索、朗读才有内容。
     不嵌字体是因为嵌一套中文字库动辄几 MB，比整页图还大。 */
  function hex16(str) {
    var out = "";
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c === 0) continue;
      if (c >= 0xD800 && c <= 0xDBFF) { i++; continue; }   /* 生僻字/emoji 直接跳过，别把流写坏 */
      out += ("0000" + c.toString(16)).slice(-4);
    }
    return out;
  }

  function textStream(lines, wPt, hPt, W) {
    if (!lines || !lines.length) return "";
    var k = wPt / W;
    var out = ["BT", "3 Tr"];
    for (var i = 0; i < lines.length; i++) {
      var L = lines[i];
      var hx = hex16(L.t);
      if (!hx) continue;
      var size = Math.max(1, L.s * k);
      var bx = L.x * k;
      var by = hPt - (L.y + L.s * 0.82) * k;
      out.push("/F1 " + size.toFixed(2) + " Tf");
      out.push("1 0 0 1 " + bx.toFixed(2) + " " + by.toFixed(2) + " Tm");
      out.push("<" + hx + "> Tj");
    }
    out.push("ET");
    return out.join("\n") + "\n";
  }

  function pdfBlob(items, wPt) {
    var enc = new TextEncoder();
    var parts = [], len = 0, offsets = [];
    function put(str) { var b = enc.encode(str); parts.push(b); len += b.length; }
    function putBytes(u8) { parts.push(u8); len += u8.length; }

    put("%PDF-1.4\n");
    var n = items.length, i, kids = [];
    var FIRST = 6;                       /* 1~5 是目录、页树和字体 */
    for (i = 0; i < n; i++) kids.push(String(FIRST + i * 3) + " 0 R");

    offsets[1] = len; put("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
    offsets[2] = len;
    put("2 0 obj\n<< /Type /Pages /Kids [" + kids.join(" ") + "] /Count " + n + " >>\nendobj\n");

    offsets[3] = len;
    put("3 0 obj\n<< /Type /Font /Subtype /Type0 /BaseFont /STSong-Light /Encoding /UniGB-UCS2-H " +
        "/DescendantFonts [4 0 R] >>\nendobj\n");
    offsets[4] = len;
    put("4 0 obj\n<< /Type /Font /Subtype /CIDFontType0 /BaseFont /STSong-Light " +
        "/CIDSystemInfo << /Registry (Adobe) /Ordering (GB1) /Supplement 2 >> " +
        "/FontDescriptor 5 0 R /DW 1000 >>\nendobj\n");
    offsets[5] = len;
    put("5 0 obj\n<< /Type /FontDescriptor /FontName /STSong-Light /Flags 6 " +
        "/FontBBox [-25 -254 1000 880] /ItalicAngle 0 /Ascent 880 /Descent -120 " +
        "/CapHeight 880 /StemV 93 >>\nendobj\n");

    for (i = 0; i < n; i++) {
      var j = items[i];
      var pObj = FIRST + i * 3, cObj = pObj + 1, iObj = pObj + 2;
      var hPt = wPt * j.ch / j.cw;
      /* 纸跟着内容走：内容多高纸就多高，不留半页空白（用户明确讨厌空铺整页）。
         代价是纸高不是标准 A4，打印时靠阅读器"适应纸张"。 */
      var body = "q\n" + wPt + " 0 0 " + hPt.toFixed(2) + " 0 0 cm\n/Im0 Do\nQ\n" +
                 textStream(j.lines, wPt, hPt, (typeof EXPORT_W !== "undefined" ? EXPORT_W : 794));
      var cs = body;

      offsets[pObj] = len;
      put(pObj + " 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + wPt + " " + hPt.toFixed(2) +
          "] /Resources << /XObject << /Im0 " + iObj + " 0 R >> /Font << /F1 3 0 R >> >> " +
          "/Contents " + cObj + " 0 R >>\nendobj\n");

      offsets[cObj] = len;
      put(cObj + " 0 obj\n<< /Length " + enc.encode(cs).length + " >>\nstream\n" + cs + "endstream\nendobj\n");

      offsets[iObj] = len;
      put(iObj + " 0 obj\n<< /Type /XObject /Subtype /Image /Width " + j.cw + " /Height " + j.ch +
          " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + j.bytes.length +
          " >>\nstream\n");
      putBytes(j.bytes);
      put("\nendstream\nendobj\n");
    }

    var count = FIRST + n * 3, xref = len;
    var x = "xref\n0 " + count + "\n0000000000 65535 f \n";
    for (i = 1; i < count; i++) x += ("0000000000" + offsets[i]).slice(-10) + " 00000 n \n";
    put(x);
    put("trailer\n<< /Size " + count + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n");

    return new Blob(parts, { type: "application/pdf" });
  }

  /* 导出的文件名统一走这里：带上这份错题的名字和日期，下多了也分得清 */
  function nameHead(tag) {
    var d = new Date();
    var mm = ("0" + (d.getMonth() + 1)).slice(-2);
    var dd = ("0" + d.getDate()).slice(-2);
    var ce = curEntry();
    var head = (ce && ce.title) ? ce.title : (MODE === "read" ? "阅读错题本" : "数学错题本");
    head = head.replace(/[\\/:*?"<>|]/g, " ").trim().slice(0, 40) || "错题本";
    return head + "-" + d.getFullYear() + mm + dd + (tag ? "-" + tag : "");
  }

  function pdfName(tag) {
    return nameHead(tag) + ".pdf";
  }

  function downloadBlob(blob, name) {
    var url = URL.createObjectURL(blob);
    try {
      var a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.rel = "noopener";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      toast("PDF 已保存：" + name, 2600);
    } catch (e) {
      window.open(url, "_blank");
    }
  }

  /* 平板/手机：先给一个「保存」按钮，点了才算用户手势，分享才不被 Safari 拦 */
  /* 保存用的小卡：只在触屏上出现，点了才算手势，系统才允许存文件 */
  function thumbOf(blob) {
    return new Promise(function (resolve) {
      var img = new Image();
      var url = URL.createObjectURL(blob);
      img.onload = function () {
        var w = 260, h = Math.round(img.height * w / img.width);
        var c = document.createElement("canvas");
        c.width = w; c.height = h;
        var ctx = c.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL("image/jpeg", JPEG_Q));
      };
      img.onerror = function () { URL.revokeObjectURL(url); resolve(""); };
      img.src = url;
    });
  }

  function showSaveSheet(opt) {
    var wrap = document.createElement("div");
    wrap.className = "pdfsheet";
    var preview = opt.preview
      ? '<img class="pdfcard-pv" src="' + opt.preview + '" alt="">'
      : "";
    wrap.innerHTML =
      '<div class="pdfcard" role="dialog" aria-label="已生成">' +
      '<div class="pdfcard-t">' + opt.title + '</div>' +
      '<div class="pdfcard-s">' + opt.sub + '</div>' +
      preview +
      '<button class="btn primary pdfcard-go" type="button">' + (opt.btn || "保存到「文件」") + '</button>' +
      '<button class="btn ghost pdfcard-x" type="button">先不存</button>' +
      '</div>';

    function close() {
      wrap.remove();
      setTimeout(function () {
        (opt.urls || []).forEach(function (u) { URL.revokeObjectURL(u); });
      }, 1500);
    }

    wrap.querySelector(".pdfcard-x").addEventListener("click", close);
    wrap.addEventListener("click", function (e) { if (e.target === wrap) close(); });

    wrap.querySelector(".pdfcard-go").addEventListener("click", function () {
      var done = false;
      if (navigator.canShare && opt.files && opt.files.length) {
        try {
          if (navigator.canShare({ files: opt.files })) {
            done = true;
            navigator.share({ files: opt.files, title: opt.title }).then(function () {
              close(); toast("存好了", 1600);
            }).catch(function () {
              if (opt.urls && opt.urls.length) window.open(opt.urls[0], "_blank");
              close();
              toast(opt.hint || "在新页面里长按文件，选「存储到文件」", 3200);
            });
          }
        } catch (e) { done = false; }
      }
      if (!done) {
        if (opt.urls && opt.urls.length) window.open(opt.urls[0], "_blank");
        close();
        toast(opt.hint || "在新页面里长按文件，选「存储到文件」", 3200);
      }
    });

    document.body.appendChild(wrap);
  }

  /* PDF 走分享 */
  function showPDFSheet(blob, name, pages) {
    var url = URL.createObjectURL(blob);
    showSaveSheet({
      title: "PDF 已生成",
      sub: pages + " 页 · " + name,
      files: [new File([blob], name, { type: "application/pdf" })],
      urls: [url],
      hint: "在新页面里点「分享」→「存储到文件」"
    });
  }
  function savePDF(blob, name, pages) {
    if (TOUCH_UI) showPDFSheet(blob, name, pages);
    else downloadBlob(blob, name);
  }

  function exportPDF(builder) {
    var css, pages;
    busy(true, "准备中…");
    var scale = TOUCH_UI ? 1.8 : 2;

    loadExportCss()
      .then(function (c) { css = c; return collectPages(builder, false); })
      .then(function (p) {
        pages = p;
        var list = [];
        return pages.reduce(function (chain, page, i) {
          return chain.then(function () {
            busy(true, "生成 " + (i + 1) + "/" + pages.length);
            return rasterize(page, css, scale).then(jpegOf).then(function (j) { list.push(j); });
          });
        }, Promise.resolve()).then(function () { return list; });
      })
      .then(function (list) {
        if (!list.length) throw new Error("没有内容");
        /* 空白模板和正常导出常常连着下，文件名分开，别下成「xx (1).pdf」 */
        var name = pdfName(builder === buildBlank ? "空白" : "");
        var pw = 210;
        for (var pi = 0; pi < PAPER_SIZES.length; pi++) if (PAPER_SIZES[pi].id === LOOK.paper) pw = PAPER_SIZES[pi].w;
        savePDF(pdfBlob(list, Math.round(pw / 25.4 * 72 * 100) / 100), name, list.length);
        busy(false);
      })
      .catch(function (e) {
        busy(false);
        say("PDF 没生成出来：" + (e && e.message ? e.message : e) + "\n刷新一下再试，或者先用「单张图片」。");
      });
  }

  /* 空白模板：一页结构完整但全空的卡片，打印出来手写用 */
  function buildBlank() {
    var blank = {
      id: "blank",
      text: {},
      images: MODE === "read"
        ? { board: [], blank: [], solution: [] }
        : { draft: [], blank: [], solution: [], solution2: [] },
      reasons: [],
      solMode: "image",
      sol2Mode: "image",
      text: { solution2: "" }
    };
    naturalLayout = false;
    document.getElementById("print-root").innerHTML = '<div class="doc">' + printSheet(blank) + "</div>";
  }

