  /* ---------------- 导入：截图 → 卡片 ---------------- */

  var importBtn = document.getElementById("importBtn");
  var importPanel = document.getElementById("importPanel");
  var importDrop = document.getElementById("importDrop");
  var importFile = document.getElementById("importFile");
  var importText = document.getElementById("importText");
  var importParse = document.getElementById("importParse");
  var importClose = document.getElementById("importClose");

  function openImport() {
    if (!importPanel) return;
    var lp = document.getElementById("lookPanel");
    if (lp) lp.hidden = true;
    importPanel.hidden = false;
    var im = document.getElementById("importMask");
    if (im) im.hidden = false;
    if (importBtn) importBtn.setAttribute("aria-expanded", "true");
  }

  (function () {
    var im = document.getElementById("importMask");
    if (im) im.addEventListener("click", function () { closeImport(); });
  })();

  function closeImport() {
    if (!importPanel) return;
    importPanel.hidden = true;
    var im2 = document.getElementById("importMask");
    if (im2) im2.hidden = true;
    if (importBtn) importBtn.setAttribute("aria-expanded", "false");
  }

  /* 截图四周的白边裁掉，导出时图才占得住位置 */
  function trimEdge(url) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () {
        try {
          var w = img.naturalWidth, h = img.naturalHeight;
          if (!w || !h || w < 60 || h < 60) return resolve(url);

          var cv = document.createElement("canvas");
          cv.width = w;
          cv.height = h;
          var g = cv.getContext("2d");
          g.drawImage(img, 0, 0);
          var d = g.getImageData(0, 0, w, h).data;

          function bg(x, y) {
            var i = (y * w + x) * 4;
            return d[i] > 243 && d[i + 1] > 243 && d[i + 2] > 243;
          }
          function rowEmpty(y) { for (var x = 0; x < w; x += 3) if (!bg(x, y)) return false; return true; }
          function colEmpty(x) { for (var y = 0; y < h; y += 3) if (!bg(x, y)) return false; return true; }

          var top = 0, bottom = h - 1, left = 0, right = w - 1, hit = false;
          for (var y = 0; y < h; y++) if (!rowEmpty(y)) { top = y; hit = true; break; }
          if (!hit) return resolve(url);
          for (var y2 = h - 1; y2 >= 0; y2--) if (!rowEmpty(y2)) { bottom = y2; break; }
          for (var x2 = 0; x2 < w; x2++) if (!colEmpty(x2)) { left = x2; break; }
          for (var x3 = w - 1; x3 >= 0; x3--) if (!colEmpty(x3)) { right = x3; break; }

          var pad = Math.round(Math.min(w, h) * 0.012) + 4;
          left = Math.max(0, left - pad);
          top = Math.max(0, top - pad);
          right = Math.min(w - 1, right + pad);
          bottom = Math.min(h - 1, bottom + pad);

          var cw = right - left + 1, ch = bottom - top + 1;
          if (cw >= w * 0.97 && ch >= h * 0.97) return resolve(url);
          if (cw < 40 || ch < 40) return resolve(url);

          var cv2 = document.createElement("canvas");
          cv2.width = cw;
          cv2.height = ch;
          var g2 = cv2.getContext("2d");
          g2.fillStyle = "#fff";
          g2.fillRect(0, 0, cw, ch);
          g2.imageSmoothingQuality = "high";
          g2.drawImage(img, left, top, cw, ch, 0, 0, cw, ch);
          resolve(cv2.toDataURL("image/jpeg", JPEG_Q));
        } catch (e) {
          resolve(url);
        }
      };
      img.onerror = function () { resolve(url); };
      img.src = url;
    });
  }

  function cardIsBlank(card) {
    if (!card) return false;
    if (card.reasons && card.reasons.length) return false;
    var tk = TEXT_KEYS_BY[MODE] || [];
    for (var i = 0; i < tk.length; i++) if ((card.text[tk[i]] || "").trim()) return false;
    var ik = IMG_KEYS_BY[MODE] || [];
    for (var j = 0; j < ik.length; j++) if ((card.images[ik[j]] || []).length) return false;
    return true;
  }

  function pushImported(cards) {
    if (!cards || !cards.length) return;
    var startAt = state.cards.length;
    if (state.cards.length === 1 && cardIsBlank(state.cards[0])) {
      state.cards = [];
      startAt = 0;
    }
    cards.forEach(function (c) { state.cards.push(c); });
    hideMbar();
    renderAll();
    save();

    var sheets = pages.querySelectorAll(".sheet");
    var target = sheets[startAt] || sheets[sheets.length - 1];
    if (target) scrollToSheet(target);
    toast("导入 " + cards.length + " 页，每一格都能改");
  }

  function importImages(files) {
    var list = Array.prototype.slice.call(files || []).filter(function (f) {
      return /^image\//.test(f.type);
    });
    if (!list.length) return;
    if (list.length > 12) list = list.slice(0, 12);
    if (importDrop) importDrop.classList.add("busy");

    Promise.all(list.map(function (f) {
      return readFile(f).then(trimEdge);
    })).then(function (urls) {
      var cards = [];
      urls.filter(Boolean).forEach(function (u) {
        var c = emptyCard();
        /* 一张图只放一个格子，而且放「空题（贴错题）」那一格：
           导入的是题目本身，不是草稿。阅读页对应「原题」。 */
        if (MODE === "read") c.images.board = [u];
        else c.images.blank = [u];
        cards.push(c);
      });
      if (!cards.length) throw new Error("empty");
      pushImported(cards);
      closeImport();
      toast("图放进「" + (MODE === "read" ? "原题" : "空题") + "」格了 · 多余的点图右下角「裁」切掉", 5200);
    }).catch(function () {
      say("图没读出来，换一张截图再试");
    }).then(function () {
      if (importDrop) importDrop.classList.remove("busy");
    });
  }

  /* 导入码：把一段 JSON 直接灌成卡片（图可以是 data URL 或 http 链接） */
  function cardFromObject(obj) {
    var c = emptyCard();
    var t = obj.text || obj;
    Object.keys(t || {}).forEach(function (k) {
      if (typeof c.text[k] === "string" && typeof t[k] === "string" && t[k]) c.text[k] = t[k];
    });
    if (Object.prototype.toString.call(obj.reasons) === "[object Array]") {
      c.reasons = obj.reasons.filter(function (x) { return typeof x === "string"; }).slice(0, 20);
    }
    if (obj.images && typeof obj.images === "object") {
      Object.keys(c.images).forEach(function (k) {
        var v = obj.images[k];
        if (Object.prototype.toString.call(v) === "[object Array]" && v.length) {
          c.images[k] = v.filter(function (x) { return typeof x === "string"; }).slice(0, 3);
        }
      });
    }
    var sm = ["text", "image", "img", "ink"];
    if (sm.indexOf(obj.solMode) >= 0) c.solMode = solModeOf(obj.solMode);
    if (sm.indexOf(obj.sol2Mode) >= 0) c.sol2Mode = solModeOf(obj.sol2Mode);
    if (obj.inkW >= 1 && obj.inkW <= 3) c.inkW = obj.inkW | 0;
    return c;
  }

  /* 纯文字：认选项 + 答案 */
  function cardsFromText(raw) {
    var txt = (raw || "").replace(/\r/g, "").trim();
    if (!txt) return null;

    if (txt.charAt(0) === "{" || txt.charAt(0) === "[") {
      try {
        var j = JSON.parse(txt);
        var arr = Object.prototype.toString.call(j) === "[object Array]"
          ? j : (j && Object.prototype.toString.call(j.cards) === "[object Array]" ? j.cards : [j]);
        var made = arr.filter(function (o) { return o && typeof o === "object"; }).map(cardFromObject);
        if (made.length) return made;
      } catch (e) {}
    }

    var opts = {};
    var order = [];
    txt.split("\n").forEach(function (line) {
      var m = line.match(/^\s*\(?([A-H])\)?\s*[\.\)．、:：]\s*(\S.*)$/);
      if (!m) return;
      if (opts[m[1]]) return;
      opts[m[1]] = m[2].trim().replace(/\s+/g, " ");
      order.push(m[1]);
    });

    var key = "";
    var ansVal = "";
    var am = txt.match(/(?:正确答案|答案|answer)\s*[:：]?\s*([^\n]{1,60})/i);
    if (am) {
      ansVal = am[1].trim().replace(/^[\(（\s]+|[\)）\s]+$/g, "");
      if (/^[A-H]$/i.test(ansVal)) key = ansVal.toUpperCase();
    }

    if (!order.length && !ansVal) return null;

    var c = emptyCard();

    if (MODE === "read") {
      if (!order.length) return null;
      if (key && opts[key]) {
        c.text.right = key + ". " + opts[key];
        c.text.wrongopt = order.filter(function (k) { return k !== key; })
          .map(function (k) { return k + ". " + opts[k]; }).join("\n");
      } else {
        c.text.wrongopt = order.map(function (k) { return k + ". " + opts[k]; }).join("\n");
      }
      return [c];
    }

    if (key) {
      c.text.answer = opts[key] && opts[key].length <= 28 ? opts[key] : key;
    } else if (ansVal) {
      c.text.answer = ansVal;
    } else {
      return null;
    }
    return [c];
  }


  /* PDF：用 pdf.js 一页一页渲染成图，一页就是一张卡 */
  var pdfjsLoading = null;

  function loadPDFJS() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (pdfjsLoading) return pdfjsLoading;
    var v = (typeof BUILD !== "undefined" && BUILD) ? BUILD : "1";
    pdfjsLoading = new Promise(function (resolve, reject) {
      var sc = document.createElement("script");
      /* 必须是绝对路径：在 /math/ 这种子目录页面里，相对路径会去找 /math/pdf.min.js 然后 404 */
      sc.src = ROOT + "/assets/pdf.min.js?v=" + v;
      sc.onload = function () {
        if (!window.pdfjsLib) return reject(new Error("pdf.js 没起来"));
        try {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc = ROOT + "/assets/pdf.worker.min.js?v=" + v;
        } catch (e) {}
        resolve(window.pdfjsLib);
      };
      sc.onerror = function () { reject(new Error("pdf.min.js 下载失败")); };
      document.head.appendChild(sc);
    });
    return pdfjsLoading;
  }

  function importFiles(files) {
    var list = Array.prototype.slice.call(files || []);
    var pdfs = list.filter(function (f) {
      return /pdf/i.test(f.type) || /\.pdf$/i.test(f.name || "");
    });
    var imgs = list.filter(function (f) { return /^image\//.test(f.type); });
    var ntbs = list.filter(function (f) { return /\.ntb$/i.test(f.name || ""); });
    if (imgs.length) importImages(imgs);
    /* 一次拖好几个文件时挨个导，别只认第一个 */
    var queue = ntbs.concat(pdfs);
    if (!queue.length) return;
    if (queue.length === 1) {
      if (ntbs.length) importNtb(ntbs[0]); else importPDF(pdfs[0]);
      return;
    }
    var qi = 0;
    (function step() {
      if (qi >= queue.length) return;
      var f = queue[qi++];
      var run = /\.ntb$/i.test(f.name || "") ? importNtb(f) : importPDF(f);
      if (run && run.then) run.then(step, step);
      else step();
    })();
  }

  var impFrom = document.getElementById("impFrom");
  var impTo = document.getElementById("impTo");

  /* .ntb 是个 zip（笔记 App 在 PDF 上写批注后导出的），里面就是那份 PDF。
     在浏览器里拆 zip 不用装库：先找目录区，再按偏移取那条 .pdf 的字节 */
  function unzipPdfFromNtb(buf) {
    var u8 = new Uint8Array(buf);
    var dv = new DataView(buf);
    var eocd = -1, i;
    var stop = Math.max(0, u8.length - 66000);
    for (i = u8.length - 22; i >= stop; i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) return null;
    var n = dv.getUint16(eocd + 10, true);
    var p = dv.getUint32(eocd + 16, true);
    var best = null;
    for (var k = 0; k < n && p + 46 <= u8.length; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      var method = dv.getUint16(p + 10, true);
      var csize = dv.getUint32(p + 20, true);
      var nlen = dv.getUint16(p + 28, true);
      var elen = dv.getUint16(p + 30, true);
      var clen = dv.getUint16(p + 32, true);
      var lho = dv.getUint32(p + 42, true);
      var name = "";
      for (var j = 0; j < nlen; j++) name += String.fromCharCode(u8[p + 46 + j]);
      if (/\.pdf$/i.test(name) && (!best || csize > best.csize)) {
        best = { method: method, csize: csize, lho: lho, name: name };
      }
      p += 46 + nlen + elen + clen;
    }
    if (!best) return null;
    if (dv.getUint32(best.lho, true) !== 0x04034b50) return null;
    var lnl = dv.getUint16(best.lho + 26, true);
    var lel = dv.getUint16(best.lho + 28, true);
    var start = best.lho + 30 + lnl + lel;
    return {
      method: best.method,
      name: best.name.replace(/^.*\//, ""),
      data: u8.subarray(start, Math.min(u8.length, start + best.csize))
    };
  }

  /* zip 里存的没压缩是常态；真压缩过就用浏览器自带的解压 */
  function inflateRaw(u8) {
    if (typeof DecompressionStream !== "function") return Promise.reject(new Error("这个浏览器不支持解压，换 Chrome/Edge 再试"));
    var ds = new DecompressionStream("deflate-raw");
    var stream = new Blob([u8]).stream().pipeThrough(ds);
    return new Response(stream).arrayBuffer();
  }

  function importNtb(file) {
    toast("正在拆笔记包…");
    return file.arrayBuffer().then(function (buf) {
      var z = unzipPdfFromNtb(buf);
      if (!z) throw new Error("这个 .ntb 里没找到 PDF");
      if (z.method === 0) {
        return importPDF(new File([z.data], z.name || "笔记.pdf", { type: "application/pdf" }));
      }
      return inflateRaw(z.data).then(function (raw) {
        importPDF(new File([raw], z.name || "笔记.pdf", { type: "application/pdf" }));
      });
    }).catch(function (e) {
      say("这个 .ntb 没拆开：" + (e && e.message ? e.message : e));
    });
  }

  /* 大文件不整份读进内存：用 File.slice 按 pdf.js 要的范围一段段给 */
  function openPDFDoc(lib, file) {
    var CHUNK = 1024 * 1024;
    if (lib.PDFDataRangeTransport && file.size > CHUNK * 3) {
      return new Promise(function (resolve, reject) {
        file.slice(0, CHUNK).arrayBuffer().then(function (buf) {
          var transport = new lib.PDFDataRangeTransport(file.size, new Uint8Array(buf), false);
          transport.requestDataRange = function (begin, end) {
            file.slice(begin, end).arrayBuffer().then(function (b) {
              transport.onDataRange(begin, new Uint8Array(b));
            }).catch(function (e) { transport.onDataError(e); });
          };
          lib.getDocument({
            range: transport,
            disableAutoFetch: true,
            disableStream: true
          }).promise.then(resolve).catch(function () {
            if (file.size > 160 * 1024 * 1024) {
              reject(new Error("这份 PDF 结构特殊，浏览器没法只读需要的那几页"));
              return;
            }
            readAll(lib, file).then(resolve).catch(reject);
          });
        }).catch(reject);
      });
    }
    return readAll(lib, file);
  }

  function readAll(lib, file) {
    return new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onload = function () { res(new Uint8Array(fr.result)); };
      fr.onerror = function () { rej(new Error("文件读不出来")); };
      fr.readAsArrayBuffer(file);
    }).then(function (buf) {
      return lib.getDocument({ data: buf }).promise;
    });
  }

  /* 把一页的文字按行拼回来（PDF 里文字是散的点，得自己排版） */
  /* 返回 { text, lines:[{y,str}] }；y 是 PDF 坐标（从页面底部量） */
  function pageText(page) {
    return page.getTextContent({ normalizeWhitespace: true }).then(function (tc) {
      var items = (tc.items || []).filter(function (i) {
        return i && typeof i.str === "string" && i.str.trim();
      });
      if (!items.length) return { text: "", lines: [] };
      var rows = {};
      items.forEach(function (it) {
        var y = Math.round(it.transform[5] / 4) * 4;
        (rows[y] = rows[y] || []).push(it);
      });
      var ys = Object.keys(rows).map(Number).sort(function (a, b) { return b - a; });
      var raw = ys.map(function (y) {
        return {
          y: y,
          str: rows[y]
            .sort(function (a, b) { return a.transform[4] - b.transform[4]; })
            .map(function (i) { return i.str; })
            .join(" ")
            .replace(/\s+/g, " ")
            .trim()
        };
      }).filter(function (o) { return o.str; });

      var merged = [];
      raw.forEach(function (o) {
        var prev = merged.length ? merged[merged.length - 1] : null;
        if (prev && /[a-z,;]$/.test(prev.str) && /^[a-z(]/.test(o.str)) {
          prev.str = prev.str + " " + o.str;
        } else {
          merged.push({ y: o.y, str: o.str });
        }
      });

      return {
        text: merged.map(function (o) { return o.str; }).join("\n"),
        lines: merged
      };
    }).catch(function () { return { text: "", lines: [] }; });
  }

  /* PDF 一行一行吐字，句子常被折断；把小写接小写的两行缝回去 */

  /* 只保留上面 keep 比例的部分（keep=1 就是整张） */

  /* 答案 / 解析 从这一行往上就切掉，图里只留题目和选项 */
  function answerLineY(lines) {
    for (var i = 0; i < lines.length; i++) {
      if (/^(?:正确答案|答案|answer)\s*[:：]/i.test(lines[i].str)) return lines[i].y;
    }
    return null;
  }

  /* 从一页文字里认出选项、答案、解析 */
  function fieldsFromText(txt) {
    var out = { opts: {}, order: [], key: "", expl: "" };
    if (!txt) return out;

    txt.split("\n").forEach(function (line) {
      var m = line.match(/^\s*\(?([A-D])\)?\s*[\.\)．、:：]\s*(\S.{0,100})$/);
      if (m && !out.opts[m[1]]) {
        out.opts[m[1]] = m[2].trim();
        out.order.push(m[1]);
      }
    });

    var am = txt.match(/(?:正确答案|答案|answer)\s*[:：]?\s*\(?([A-D])\)?(?:\s|$)/i);
    if (am) out.key = am[1].toUpperCase();

    var ex = txt.match(/(?:解析|详解|explanation|solution)\s*[:：]?\s*([\s\S]{10,1400})/i);
    if (ex) {
      var body = ex[1];
      var cut = body.search(/(?:正确答案|答案|answer)\s*[:：]/i);
      if (cut > 0) body = body.slice(0, cut);
      out.expl = body.replace(/\n{2,}/g, "\n").trim();
    }
    return out;
  }

  /* ============================================================
     PDF 按模块拆：认页面上的标签（草稿 / COD / 正确选项 …），
     把每块裁成自己的图、每块文字填进自己的格子。
     各家模板长得不一样，但标签是同一套词，所以按词认。
     ============================================================ */

  var ZONE_ALIAS = {
    draft:    ["草稿", "draft", "board", "原题", "题目"],
    sol:      ["正确解法", "解法", "solution"],
    blank:    ["空题", "restate"],
    point:    ["考点翻译", "考点", "translate", "翻译"],
    reason:   ["错因分析", "错因", "死因", "cause", "cod"],
    improve:  ["改进方法", "改进", "improve", "方法"],
    answer:   ["答案", "answer"],
    right:    ["正确选项", "correct"],
    wrongopt: ["错误选项", "wrong"],
    vocab:    ["生词", "vocabulary"]
  };

  /* pdf.js 抽出来的常是"康熙部首"区字形（⼈ ⽤ ⻄），看着像错字，换成常用汉字 */
  var GLYPH_FIX = {"⺟":"母","⻳":"龟","⼀":"一","⼁":"丨","⼂":"丶","⼃":"丿","⼄":"乙","⼅":"亅","⼆":"二","⼇":"亠","⼈":"人","⼉":"儿","⼊":"入","⼋":"八","⼌":"冂","⼍":"冖","⼎":"冫","⼏":"几","⼐":"凵","⼑":"刀","⼒":"力","⼓":"勹","⼔":"匕","⼕":"匚","⼖":"匸","⼗":"十","⼘":"卜","⼙":"卩","⼚":"厂","⼛":"厶","⼜":"又","⼝":"口","⼞":"囗","⼟":"土","⼠":"士","⼡":"夂","⼢":"夊","⼣":"夕","⼤":"大","⼥":"女","⼦":"子","⼧":"宀","⼨":"寸","⼩":"小","⼪":"尢","⼫":"尸","⼬":"屮","⼭":"山","⼮":"巛","⼯":"工","⼰":"己","⼱":"巾","⼲":"干","⼳":"幺","⼴":"广","⼵":"廴","⼶":"廾","⼷":"弋","⼸":"弓","⼹":"彐","⼺":"彡","⼻":"彳","⼼":"心","⼽":"戈","⼾":"戶","⼿":"手","⽀":"支","⽁":"攴","⽂":"文","⽃":"斗","⽄":"斤","⽅":"方","⽆":"无","⽇":"日","⽈":"曰","⽉":"月","⽊":"木","⽋":"欠","⽌":"止","⽍":"歹","⽎":"殳","⽏":"毋","⽐":"比","⽑":"毛","⽒":"氏","⽓":"气","⽔":"水","⽕":"火","⽖":"爪","⽗":"父","⽘":"爻","⽙":"爿","⽚":"片","⽛":"牙","⽜":"牛","⽝":"犬","⽞":"玄","⽟":"玉","⽠":"瓜","⽡":"瓦","⽢":"甘","⽣":"生","⽤":"用","⽥":"田","⽦":"疋","⽧":"疒","⽨":"癶","⽩":"白","⽪":"皮","⽫":"皿","⽬":"目","⽭":"矛","⽮":"矢","⽯":"石","⽰":"示","⽱":"禸","⽲":"禾","⽳":"穴","⽴":"立","⽵":"竹","⽶":"米","⽷":"糸","⽸":"缶","⽹":"网","⽺":"羊","⽻":"羽","⽼":"老","⽽":"而","⽾":"耒","⽿":"耳","⾀":"聿","⾁":"肉","⾂":"臣","⾃":"自","⾄":"至","⾅":"臼","⾆":"舌","⾇":"舛","⾈":"舟","⾉":"艮","⾊":"色","⾋":"艸","⾌":"虍","⾍":"虫","⾎":"血","⾏":"行","⾐":"衣","⾑":"襾","⾒":"見","⾓":"角","⾔":"言","⾕":"谷","⾖":"豆","⾗":"豕","⾘":"豸","⾙":"貝","⾚":"赤","⾛":"走","⾜":"足","⾝":"身","⾞":"車","⾟":"辛","⾠":"辰","⾡":"辵","⾢":"邑","⾣":"酉","⾤":"釆","⾥":"里","⾦":"金","⾧":"長","⾨":"門","⾩":"阜","⾪":"隶","⾫":"隹","⾬":"雨","⾭":"靑","⾮":"非","⾯":"面","⾰":"革","⾱":"韋","⾲":"韭","⾳":"音","⾴":"頁","⾵":"風","⾶":"飛","⾷":"食","⾸":"首","⾹":"香","⾺":"馬","⾻":"骨","⾼":"高","⾽":"髟","⾾":"鬥","⾿":"鬯","⿀":"鬲","⿁":"鬼","⿂":"魚","⿃":"鳥","⿄":"鹵","⿅":"鹿","⿆":"麥","⿇":"麻","⿈":"黃","⿉":"黍","⿊":"黑","⿋":"黹","⿌":"黽","⿍":"鼎","⿎":"鼓","⿏":"鼠","⿐":"鼻","⿑":"齊","⿒":"齒","⿓":"龍","⿔":"龜","⿕":"龠","豈":"豈","更":"更","車":"車","賈":"賈","滑":"滑","串":"串","句":"句","龜":"龜","龜":"龜","契":"契","金":"金","喇":"喇","奈":"奈","懶":"懶","癩":"癩","羅":"羅","蘿":"蘿","螺":"螺","裸":"裸","邏":"邏","樂":"樂","洛":"洛","烙":"烙","珞":"珞","落":"落","酪":"酪","駱":"駱","亂":"亂","卵":"卵","欄":"欄","爛":"爛","蘭":"蘭","鸞":"鸞","嵐":"嵐","濫":"濫","藍":"藍","襤":"襤","拉":"拉","臘":"臘","蠟":"蠟","廊":"廊","朗":"朗","浪":"浪","狼":"狼","郎":"郎","來":"來","冷":"冷","勞":"勞","擄":"擄","櫓":"櫓","爐":"爐","盧":"盧","老":"老","蘆":"蘆","虜":"虜","路":"路","露":"露","魯":"魯","鷺":"鷺","碌":"碌","祿":"祿","綠":"綠","菉":"菉","錄":"錄","鹿":"鹿","論":"論","壟":"壟","弄":"弄","籠":"籠","聾":"聾","牢":"牢","磊":"磊","賂":"賂","雷":"雷","壘":"壘","屢":"屢","樓":"樓","淚":"淚","漏":"漏","累":"累","縷":"縷","陋":"陋","勒":"勒","肋":"肋","凜":"凜","凌":"凌","稜":"稜","綾":"綾","菱":"菱","陵":"陵","讀":"讀","拏":"拏","樂":"樂","諾":"諾","丹":"丹","寧":"寧","怒":"怒","率":"率","異":"異","北":"北","磻":"磻","便":"便","復":"復","不":"不","泌":"泌","數":"數","索":"索","參":"參","塞":"塞","省":"省","葉":"葉","說":"說","殺":"殺","辰":"辰","沈":"沈","拾":"拾","若":"若","掠":"掠","略":"略","亮":"亮","兩":"兩","凉":"凉","梁":"梁","糧":"糧","良":"良","諒":"諒","量":"量","勵":"勵","呂":"呂","女":"女","廬":"廬","旅":"旅","濾":"濾","礪":"礪","閭":"閭","驪":"驪","麗":"麗","黎":"黎","力":"力","曆":"曆","歷":"歷","轢":"轢","年":"年","憐":"憐","戀":"戀","撚":"撚","漣":"漣","煉":"煉","璉":"璉","秊":"秊","練":"練","聯":"聯","輦":"輦","蓮":"蓮","連":"連","鍊":"鍊","列":"列","劣":"劣","咽":"咽","烈":"烈","裂":"裂","說":"說","廉":"廉","念":"念","捻":"捻","殮":"殮","簾":"簾","獵":"獵","令":"令","囹":"囹","寧":"寧","嶺":"嶺","怜":"怜","玲":"玲","瑩":"瑩","羚":"羚","聆":"聆","鈴":"鈴","零":"零","靈":"靈","領":"領","例":"例","禮":"禮","醴":"醴","隸":"隸","惡":"惡","了":"了","僚":"僚","寮":"寮","尿":"尿","料":"料","樂":"樂","燎":"燎","療":"療","蓼":"蓼","遼":"遼","龍":"龍","暈":"暈","阮":"阮","劉":"劉","杻":"杻","柳":"柳","流":"流","溜":"溜","琉":"琉","留":"留","硫":"硫","紐":"紐","類":"類","六":"六","戮":"戮","陸":"陸","倫":"倫","崙":"崙","淪":"淪","輪":"輪","律":"律","慄":"慄","栗":"栗","率":"率","隆":"隆","利":"利","吏":"吏","履":"履","易":"易","李":"李","梨":"梨","泥":"泥","理":"理","痢":"痢","罹":"罹","裏":"裏","裡":"裡","里":"里","離":"離","匿":"匿","溺":"溺","吝":"吝","燐":"燐","璘":"璘","藺":"藺","隣":"隣","鱗":"鱗","麟":"麟","林":"林","淋":"淋","臨":"臨","立":"立","笠":"笠","粒":"粒","狀":"狀","炙":"炙","識":"識","什":"什","茶":"茶","刺":"刺","切":"切","度":"度","拓":"拓","糖":"糖","宅":"宅","洞":"洞","暴":"暴","輻":"輻","行":"行","降":"降","見":"見","廓":"廓","兀":"兀","嗀":"嗀","塚":"塚","晴":"晴","凞":"凞","猪":"猪","益":"益","礼":"礼","神":"神","祥":"祥","福":"福","靖":"靖","精":"精","羽":"羽","蘒":"蘒","諸":"諸","逸":"逸","都":"都","飯":"飯","飼":"飼","館":"館","鶴":"鶴","郞":"郞","隷":"隷","侮":"侮","僧":"僧","免":"免","勉":"勉","勤":"勤","卑":"卑","喝":"喝","嘆":"嘆","器":"器","塀":"塀","墨":"墨","層":"層","屮":"屮","悔":"悔","慨":"慨","憎":"憎","懲":"懲","敏":"敏","既":"既","暑":"暑","梅":"梅","海":"海","渚":"渚","漢":"漢","煮":"煮","爫":"爫","琢":"琢","碑":"碑","社":"社","祉":"祉","祈":"祈","祐":"祐","祖":"祖","祝":"祝","禍":"禍","禎":"禎","穀":"穀","突":"突","節":"節","練":"練","縉":"縉","繁":"繁","署":"署","者":"者","臭":"臭","艹":"艹","艹":"艹","著":"著","褐":"褐","視":"視","謁":"謁","謹":"謹","賓":"賓","贈":"贈","辶":"辶","逸":"逸","難":"難","響":"響","頻":"頻","恵":"恵","𤋮":"𤋮","舘":"舘","並":"並","况":"况","全":"全","侀":"侀","充":"充","冀":"冀","勇":"勇","勺":"勺","喝":"喝","啕":"啕","喙":"喙","嗢":"嗢","塚":"塚","墳":"墳","奄":"奄","奔":"奔","婢":"婢","嬨":"嬨","廒":"廒","廙":"廙","彩":"彩","徭":"徭","惘":"惘","慎":"慎","愈":"愈","憎":"憎","慠":"慠","懲":"懲","戴":"戴","揄":"揄","搜":"搜","摒":"摒","敖":"敖","晴":"晴","朗":"朗","望":"望","杖":"杖","歹":"歹","殺":"殺","流":"流","滛":"滛","滋":"滋","漢":"漢","瀞":"瀞","煮":"煮","瞧":"瞧","爵":"爵","犯":"犯","猪":"猪","瑱":"瑱","甆":"甆","画":"画","瘝":"瘝","瘟":"瘟","益":"益","盛":"盛","直":"直","睊":"睊","着":"着","磌":"磌","窱":"窱","節":"節","类":"类","絛":"絛","練":"練","缾":"缾","者":"者","荒":"荒","華":"華","蝹":"蝹","襁":"襁","覆":"覆","視":"視","調":"調","諸":"諸","請":"請","謁":"謁","諾":"諾","諭":"諭","謹":"謹","變":"變","贈":"贈","輸":"輸","遲":"遲","醙":"醙","鉶":"鉶","陼":"陼","難":"難","靖":"靖","韛":"韛","響":"響","頋":"頋","頻":"頻","鬒":"鬒","龜":"龜","𢡊":"𢡊","𢡄":"𢡄","𣏕":"𣏕","㮝":"㮝","䀘":"䀘","䀹":"䀹","𥉉":"𥉉","𥳐":"𥳐","𧻓":"𧻓","齃":"齃","龎":"龎","⻄":"西","⻅":"见","⻆":"角","⻉":"贝","⻋":"车","⻓":"长","⻔":"门","⻘":"青","⻙":"韦","⻚":"页","⻛":"风","⻜":"飞","⻠":"食","⻢":"马","⻥":"鱼","⻦":"鸟","⻧":"卤","⻩":"黄","⻮":"齿","⻰":"龙","⻈":"讠","⻊":"足","⻍":"辶","⻎":"辶","⻏":"阝","⻐":"钅","⻑":"長","⻒":"镸","⻝":"食","⻞":"飠","⻟":"飠"};
  var GLYPH_RE = /[\u2E80-\u2EFF\u2F00-\u2FDF\uF900-\uFAFF]/g;
  function fixGlyph(v) {
    var t = String(v == null ? "" : v);
    if (!GLYPH_RE.test(t)) return t;
    GLYPH_RE.lastIndex = 0;
    return t.replace(GLYPH_RE, function (ch) { return GLYPH_FIX[ch] || ch; });
  }

  function normLabel(v) {
    return fixGlyph(v === null || v === undefined ? "" : v)
      .replace(/[\u3000\s]+/g, "")
      .replace(/[：:]+$/g, "")
      .replace(/[（(].*?[）)]/g, "")
      .toLowerCase();
  }

  /* 这个短串像不像某个模块标题？返回 key 或 null */
  function zoneKeyOf(str) {
    var raw = String(str || "").trim();
    if (!raw || raw.length > 16) return null;
    var s = normLabel(raw);
    if (!s) return null;
    var best = null, bestLen = 0;
    for (var k in ZONE_ALIAS) {
      var list = ZONE_ALIAS[k];
      for (var i = 0; i < list.length; i++) {
        var a = list[i];
        var hit = s === a ||
          (s.indexOf(a) === 0 && s.length <= a.length + 10) ||
          (s.indexOf(a) > 0 && s.length <= a.length * 2 + 6);
        if (hit) {
          if (a.length > bestLen) { best = k; bestLen = a.length; }
        }
      }
    }
    return best;
  }

  /* 整行判断：pdf.js 常把一个标题拆成两段（"改进" + "⽅法："），
     按行拼回来才认得准；顺便把标题后面的残留（"答案：C" 里的 C）留下来 */
  function zoneLineOf(text) {
    var t = fixGlyph(text).trim();
    if (!t) return null;
    var s2 = normLabel(t);
    if (!s2) return null;
    var best = null, bestLen = 0, alias = "";
    for (var k in ZONE_ALIAS) {
      var list = ZONE_ALIAS[k];
      for (var i = 0; i < list.length; i++) {
        var a = list[i];
        if ((s2 === a || s2.indexOf(a) === 0) && a.length > bestLen) { best = k; bestLen = a.length; alias = a; }
      }
    }
    if (!best) return null;
    if (s2.length > bestLen + 26) return null;    /* 这行只是开头碰巧一样 */
    var rest = t.slice(Math.min(t.length, alias.length)).replace(/^[：:、\s]+/, "").trim();
    return { key: best, label: t, rest: rest.length <= 40 ? rest : "" };
  }

  /* —— 把 PDF 里真正嵌着的图（题目截图那种）直接抽出来，比从页面上裁干净 —— */
  function imgObjToUrl(o) {
    if (!o || !o.width || !o.height) return null;
    var w = o.width, h = o.height;
    if (w < 40 || h < 30 || w * h > 40000000) return null;
    var d = o.data;
    if (!d || !d.length) return null;
    var cv = document.createElement("canvas");
    cv.width = w; cv.height = h;
    var g = cv.getContext("2d");
    try {
      if (o.kind === 3 && d.length >= w * h * 4) {
        var im = g.createImageData(w, h);
        for (var i = 0, j = 0; i < w * h; i++, j += 4) {
          im.data[j] = d[j]; im.data[j + 1] = d[j + 1];
          im.data[j + 2] = d[j + 2];
          im.data[j + 3] = d[j + 3] == null ? 255 : d[j + 3];
        }
        g.putImageData(im, 0, 0);
      } else if (o.kind === 2 && d.length >= w * h * 3) {
        var im2 = g.createImageData(w, h);
        for (var i2 = 0, j2 = 0; i2 < w * h; i2++, j2 += 3) {
          im2.data[i2 * 4] = d[j2]; im2.data[i2 * 4 + 1] = d[j2 + 1];
          im2.data[i2 * 4 + 2] = d[j2 + 2]; im2.data[i2 * 4 + 3] = 255;
        }
        g.putImageData(im2, 0, 0);
      } else {
        cv.width = cv.height = 0;
        return null;
      }
    } catch (e) { cv.width = cv.height = 0; return null; }
    var u = cv.toDataURL("image/jpeg", 0.88);
    cv.width = cv.height = 0;
    return u;
  }

  /* 每张嵌入图贴在页面的哪个位置：跟着 pdf.js 的矩阵栈走一遍就行。
     扫描件型 PDF 没有文字标题，靠这个才知道"一块题图从哪到哪" */
  function pageImageBoxes(page, vp) {
    var lib = window.pdfjsLib;
    var OPS = lib && lib.OPS;
    if (!page || !page.getOperatorList || !OPS || !vp) return Promise.resolve([]);
    return page.getOperatorList().then(function (ops) {
      var ctm = [1, 0, 0, 1, 0, 0];
      var stack = [];
      var boxes = [];
      function mul(m, t) {
        return [
          m[0] * t[0] + m[2] * t[1],
          m[1] * t[0] + m[3] * t[1],
          m[0] * t[2] + m[2] * t[3],
          m[1] * t[2] + m[3] * t[3],
          m[0] * t[4] + m[2] * t[5] + m[4],
          m[1] * t[4] + m[3] * t[5] + m[5]
        ];
      }
      for (var i = 0; i < ops.fnArray.length; i++) {
        var f = ops.fnArray[i], a = ops.argsArray[i];
        if (f === OPS.save) { stack.push(ctm.slice()); }
        else if (f === OPS.restore) { if (stack.length) ctm = stack.pop(); }
        else if (f === OPS.transform) { ctm = mul(ctm, a); }
        else if (f === OPS.paintImageXObject || f === OPS.paintJpegXObject) {
          /* 图默认画在单位方块里：横向由 (a,b)，纵向由 (c,d)，原点 (e,f) */
          var p1 = vp.convertToViewportPoint(ctm[4], ctm[5]);
          var p2 = vp.convertToViewportPoint(ctm[4] + ctm[0], ctm[5] + ctm[1]);
          var p3 = vp.convertToViewportPoint(ctm[4] + ctm[2], ctm[5] + ctm[3]);
          var p4 = vp.convertToViewportPoint(ctm[4] + ctm[0] + ctm[2], ctm[5] + ctm[1] + ctm[3]);
          var x0 = Math.min(p1[0], p2[0], p3[0], p4[0]), x1 = Math.max(p1[0], p2[0], p3[0], p4[0]);
          var y0 = Math.min(p1[1], p2[1], p3[1], p4[1]), y1 = Math.max(p1[1], p2[1], p3[1], p4[1]);
          if (x1 - x0 > 80 && y1 - y0 > 60) {
            boxes.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
          }
        }
      }
      boxes.sort(function (a, b) { return a.y - b.y; });
      return boxes;
    }).catch(function () { return []; });
  }

  /* 这页里面积最大的那张嵌入图（题目截图）；小图标、徽章扔掉 */
  function pickPageImage(page) {
    var lib = window.pdfjsLib;
    var OPS = lib && lib.OPS;
    if (!page || !page.getOperatorList || !page.objs || !OPS) return Promise.resolve(null);
    return page.getOperatorList().then(function (ops) {
      var ids = [], i, f;
      for (i = 0; i < ops.fnArray.length; i++) {
        f = ops.fnArray[i];
        if (f === OPS.paintImageXObject || f === OPS.paintJpegXObject || f === OPS.paintImageMaskXObject) {
          var id = ops.argsArray[i][0];
          if (typeof id === "string" && ids.indexOf(id) < 0) ids.push(id);
        }
      }
      var best = null, bestArea = 0;
      for (i = 0; i < ids.length; i++) {
        var o = null;
        try { o = page.objs.get(ids[i]); } catch (e) { o = null; }
        if (!o || !o.width || !o.height) continue;
        var area = o.width * o.height;
        if (area > bestArea) { bestArea = area; best = o; }
      }
      if (!best || best.width < 160 || best.height < 110) return null;
      return imgObjToUrl(best);
    }).catch(function () { return null; });
  }

  /* 页面中间那条竖白缝在哪：靠它分左右栏，比"页宽一半"准得多
     有些卷子左栏的题图会伸过中线，按一半切会把题切断 */
  function findGutter(cv, y0, y1) {
    var W = cv.width, H = cv.height;
    y0 = Math.max(0, Math.round(y0));
    y1 = Math.min(H, Math.round(y1));
    if (y1 - y0 < 40 || W < 200) return null;
    var g;
    try { g = cv.getContext("2d"); } catch (e) { return null; }
    var data;
    try { data = g.getImageData(0, y0, W, y1 - y0).data; } catch (e) { return null; }
    var h = y1 - y0;
    var samples = Math.ceil(h / 2);
    var maxInk = Math.max(3, Math.round(samples * 0.012));  /* 横表格线会扫过每条竖线，容一点 */
    var runStart = -1, best = null;
    for (var x = Math.round(W * 0.18); x < Math.round(W * 0.9); x++) {
      var ink = 0;
      for (var y = 0; y < h; y += 2) {
        var i = (y * W + x) * 4;
        /* 浅灰底（题目截图的 #f2f2f2 那种）不算墨，否则整块灰底会把白缝填死 */
        if (data[i] < 232 && data[i + 1] < 232 && data[i + 2] < 232) { ink++; if (ink > maxInk) break; }
      }
      if (ink <= maxInk) {
        if (runStart < 0) runStart = x;
      } else if (runStart >= 0) {
        if (!best || x - runStart > best[1] - best[0]) best = [runStart, x];
        runStart = -1;
      }
    }
    if (runStart >= 0 && (!best || W - runStart > best[1] - best[0])) best = [runStart, W];
    if (!best || best[1] - best[0] < 6) return null;
    return Math.round((best[0] + best[1]) / 2);
  }

  /* 这个 item 本身就是个光秃秃的标题（"COD：""生词：""Board"），正文里不该出现 */
  function isBareLabel(str) {
    var raw = String(str || "").trim();
    if (!raw || raw.length > 18) return false;
    var s = normLabel(raw);
    if (!s) return false;
    for (var k in ZONE_ALIAS) {
      var list = ZONE_ALIAS[k];
      for (var i = 0; i < list.length; i++) if (s === list[i]) return true;
    }
    return false;
  }

  /* 把一页切成若干块：{ key, top, bottom, left, right }（canvas 像素） */
  function zonesOfPage(page, vp, cvRef) {
    return page.getTextContent({ normalizeWhitespace: true }).then(function (tc) {
      var W = vp.width, H = vp.height;
      var items = [];
      (tc.items || []).forEach(function (it) {
        var str = it && it.str;
        if (!str || !str.trim()) return;
        var p;
        try { p = vp.convertToViewportPoint(it.transform[4], it.transform[5]); } catch (e) { return; }
        items.push({ str: str, x: p[0], y: p[1] });
      });
      /* 先按页宽一半把左右分开再聚行：左右两栏同一高度上的字
         如果混成一行，"正确选项：" 会被前面的正文吃掉，标题就认不出来了 */
      var halfW = W / 2;
      var lines = [];
      function cluster(list) {
        list.sort(function (a, b) { return a.y - b.y; });
        var out = [];
        list.forEach(function (o) {
          var L = out[out.length - 1];
          if (L && Math.abs(o.y - L.y) <= 6) L.parts.push(o);
          else out.push({ y: o.y, parts: [o] });
        });
        return out;
      }
      lines = cluster(items.filter(function (o) { return o.x < halfW; }))
        .concat(cluster(items.filter(function (o) { return o.x >= halfW; })));
      var marks = [];
      lines.forEach(function (L) {
        L.parts.sort(function (a, b) { return a.x - b.x; });
        var text = L.parts.map(function (p) { return p.str; }).join("").trim();
        var hit = zoneLineOf(text);
        if (!hit) return;
        marks.push({ key: hit.key, x: L.parts[0].x, y: L.y, str: hit.label, rest: hit.rest });
      });
      if (!marks.length) return [];

      /* 分栏：右栏的标题本身就站在右栏的左沿，拿它当分界最准；
         靠"页宽一半"会把伸过中线的题图切断（这几种卷子都这样） */
      var mid = W / 2;
      var leftM = marks.filter(function (m) { return m.x < W * 0.5; });
      var rightM = marks.filter(function (m) { return m.x >= W * 0.5; });
      if (leftM.length && rightM.length) {
        var minR = Math.min.apply(null, rightM.map(function (m) { return m.x; }));
        if (minR > W * 0.35 && minR < W * 0.92) mid = minR - 8;
      } else if (leftM.length || rightM.length) {
        /* 只有一栏的标签：当整页一栏处理，别硬分 */
        leftM = marks; rightM = []; mid = W;
      }

      var groups = rightM.length ? [leftM, rightM] : [leftM];
      var zones = [];
      groups.forEach(function (g, gi) {
        if (!g.length) return;
        g.sort(function (a, b) { return a.y - b.y; });
        var x0 = gi === 0 ? 0 : mid;
        var x1 = gi === 0 ? mid : W;
        for (var i = 0; i < g.length; i++) {
          var top = Math.max(0, g[i].y - 10);
          var bottom = i + 1 < g.length ? g[i + 1].y - 8 : H - 4;
          if (bottom - top < 24) bottom = Math.min(H - 2, top + 24);
          zones.push({
            key: g[i].key, label: g[i].str, rest: g[i].rest || "",
            lx: g[i].x, ly: g[i].y,
            top: top, bottom: bottom,
            ibot: Math.max(top + 20, bottom - 14),
            left: x0, right: x1
          });
        }
      });
      return zones;
    }).catch(function () { return []; });
  }

  /* 所有块的文字一次分完，按行拼好 */
  function textsForZones(page, vp, zones) {
    return page.getTextContent({ normalizeWhitespace: true }).then(function (tc) {
      var out = {};
      zones.forEach(function (z) {
        var rows = {};
        (tc.items || []).forEach(function (it) {
          if (!it || !it.str || !it.str.trim()) return;
          var p;
          try { p = vp.convertToViewportPoint(it.transform[4], it.transform[5]); } catch (e) { return; }
          if (p[0] < z.left - 4 || p[0] > z.right + 4) return;
          if (p[1] < z.top + 5 || p[1] > z.bottom + 8) return;
          /* 块的标题行别进正文（"错误选项：" 不该掉进上一块）。
             只按"贴着标题起点、同一行"判，不许按字数删——
             这种卷子的正文常被拆成一字一个 item，按字数删会把"第一""yy"整字吃掉 */
          var bad = false;
          for (var mi = 0; mi < zones.length; mi++) {
            var mz = zones[mi];
            var dy = Math.abs(p[1] - mz.ly);
            var tiny = it.str.trim().length <= 3;
            if (p[0] >= mz.lx - 4 && p[0] <= mz.lx + 110 && (dy <= 9 || (tiny && dy <= 22))) { bad = true; break; }
          }
          if (bad) return;
          var ry = Math.round(p[1] / 4) * 4;
          (rows[ry] = rows[ry] || []).push({ it: it, x: p[0] });
        });
        var ys = Object.keys(rows).map(Number).sort(function (a, b) { return a - b; });
        var lines = ys.map(function (y) {
          return rows[y].sort(function (a, b) { return a.x - b.x; })
            .map(function (o) { return o.it.str; }).join("");
        }).map(function (t) { return t.replace(/\s+/g, " ").trim(); })
          .filter(function (t) { return t && !/^[\s:：·,，.。;；、\-—_]+$/.test(t); });
        if (z.rest) lines.unshift(z.rest);
        /* 行怎么接：中文被换行截断的直接拼回（"排出"+"来"），
           英文断词补一个空格，句末标点后面才真的换行 */
        var joined = "";
        lines.forEach(function (t, i) {
          if (i === 0) { joined = t; return; }
          var prev = joined.slice(-1), cur = t.charAt(0);
          if (/[。！？；.!?;:：]$/.test(prev)) { joined += "\n" + t; return; }
          if (/[A-Za-z0-9,)]$/.test(prev) && /[A-Za-z0-9(]/.test(cur)) { joined += " " + t; return; }
          joined += t;
        });
        out[z.key] = fixGlyph(joined.trim())
          .replace(/^[：:\s]+/, "").replace(/\n[：:\s]+/g, "\n").trim();
      });
      return out;
    }).catch(function () { return {}; });
  }

  /* 裁出来的块四周常有整片空白（题图只占中间一块），把白边收掉，
     看起来才像"把题目扣下来"，而不是"截了一块纸" */
  function trimCanvas(cv) {
    var w = cv.width, h = cv.height;
    if (w < 24 || h < 24) return cv;
    var g = cv.getContext("2d");
    var d;
    try { d = g.getImageData(0, 0, w, h).data; } catch (e) { return cv; }
    var minX = w, minY = h, maxX = -1, maxY = -1;
    for (var y = 0; y < h; y += 2) {
      for (var x = 0; x < w; x += 2) {
        var i = (y * w + x) * 4;
        if (d[i] < 242 || d[i + 1] < 242 || d[i + 2] < 242) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < 0) return cv;
    var pad = 12;
    minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad);
    maxX = Math.min(w - 1, maxX + pad); maxY = Math.min(h - 1, maxY + pad);
    var nw = maxX - minX + 1, nh = maxY - minY + 1;
    if (nw >= w - 6 && nh >= h - 6) return cv;
    if (nw < 24 || nh < 24) return cv;
    var out = document.createElement("canvas");
    out.width = nw; out.height = nh;
    var o = out.getContext("2d");
    o.fillStyle = "#fff";
    o.fillRect(0, 0, nw, nh);
    o.drawImage(cv, minX, minY, nw, nh, 0, 0, nw, nh);
    cv.width = cv.height = 0;
    return out;
  }

  /* 从整页 canvas 上按块裁一张小图 */
  function cropCanvas(src, z) {
    var pad = 6;
    var x = Math.max(0, Math.round(z.left + pad));
    var y = Math.max(0, Math.round(z.ly + 8));
    var w = Math.min(src.width - x, Math.round(z.right - z.left - pad * 2));
    var h = Math.min(src.height - y, Math.round((z.ibot || z.bottom) - y - pad));
    if (w < 12 || h < 12) return null;
    var cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    var g = cv.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, w, h);
    g.drawImage(src, x, y, w, h, 0, 0, w, h);
    return trimCanvas(cv);
  }

  /* 按识别出来的块拼成一张卡 */
  function cardFromZones(zones, cv, texts, cleanImg) {
    var byKey = {};
    zones.forEach(function (z) { if (!byKey[z.key]) byKey[z.key] = z; });
    var c = emptyCard();
    var used = 0;

    function putImg(slot, key) {
      var z = byKey[key];
      if (!z) return false;
      var cc = cropCanvas(cv, z);
      if (!cc) return false;
      var url = cc.toDataURL("image/jpeg", 0.82);
      cc.width = cc.height = 0;
      if (!c.images[slot]) c.images[slot] = [];
      c.images[slot] = [url];
      used++;
      return true;
    }
    function putText(field, key) {
      var t = texts[key];
      if (!t) return false;
      c.text[field] = t;
      used++;
      return true;
    }

    function zoneUrl(key) {
      var z = byKey[key];
      if (!z) return null;
      var cc = cropCanvas(cv, z);
      if (!cc) return null;
      var u = cc.toDataURL("image/jpeg", 0.82);
      cc.width = cc.height = 0;
      return u;
    }

    /* 原题 / 草稿这一格：先放从 PDF 里扣出来的干净题图，再放页面上那块带手写的。
       这样第一张就是"题目本身"，翻第二张才是自己写的 */
    function putBoard(slot, key) {
      var clean = cleanImg;
      var crop = zoneUrl(key);
      var list = [];
      if (clean) list.push(clean);
      if (crop && crop !== clean) list.push(crop);
      if (!list.length) return false;
      c.images[slot] = list;
      used++;
      return true;
    }

    /* 空题这一格：PDF 里嵌着的原题图更干净（没有手写批注），优先用它 */
    function putBlank() {
      if (cleanImg) {
        c.images.blank = [cleanImg];
        used++;
      } else {
        putImg("blank", "blank");
      }
    }

    if (MODE === "read") {
      putBoard("board", "draft");
      putBlank();
      if (putImg("solution", "sol")) c.solMode = "image";
      else putText("solution", "sol");
      putText("cod", "reason");
      putText("improve", "improve");
      putText("trans", "point");
      putText("right", "right");
      putText("wrongopt", "wrongopt");
      putText("vocab", "vocab");
    } else {
      putBoard("draft", "draft");
      putBlank();
      if (putImg("solution", "sol")) c.solMode = "image";
      else putText("solution", "sol");
      putText("point", "point");
      putText("wrong", "reason");
      putText("improve", "improve");
      putText("answer", "answer");
    }
    return used ? c : null;
  }

  function cardFromPage(url, blankUrl, f) {
    var c = emptyCard();
    var b = blankUrl || url;
    if (MODE === "read") {
      c.images.board = [url];
      c.images.blank = [b];
      if (f.key && f.opts[f.key]) {
        c.text.right = f.key + ". " + f.opts[f.key];
        c.text.wrongopt = f.order.filter(function (k) { return k !== f.key; })
          .map(function (k) { return k + ". " + f.opts[k]; }).join("\n");
      } else if (f.order.length) {
        c.text.wrongopt = f.order.map(function (k) { return k + ". " + f.opts[k]; }).join("\n");
      }
    } else {
      c.images.draft = [url];
      c.images.blank = [b];
      if (f.key) {
        c.text.answer = (f.opts[f.key] && f.opts[f.key].length <= 28) ? f.opts[f.key] : f.key;
      }
    }
    return c;
  }

  function importPDF(file, force) {
    if (!file) return;
    if (!force && file.size > 100 * 1024 * 1024) {
      var mb = Math.round(file.size / 1048576);
      return ask("这份 PDF 有 " + mb + "MB，浏览器一边读一边转图会慢，扫描件更慢。\n只导页范围里的那几页，继续？")
        .then(function (ok) { if (ok) return importPDF(file, true); });
    }
    if (importDrop) importDrop.classList.add("busy");
    var made = [];
    var doc = null;

    return loadPDFJS().then(function (lib) {
      return openPDFDoc(lib, file);
    }).then(function (d) {
      doc = d;
      var total = d.numPages;
      var from = Math.max(1, parseInt(impFrom && impFrom.value, 10) || 1);
      var to = parseInt(impTo && impTo.value, 10) || total;   /* 不填就导到最后一页 */
      if (to < from) to = from;
      if (from > total) from = total;
      if (to > total) to = total;
      if (to - from + 1 > 20) to = from + 19;

      var count = to - from + 1;
      var seq = Promise.resolve();
      for (var p = from; p <= to; p++) {
        (function (idx, step) {
          seq = seq.then(function () {
            toast("正在读第 " + step + " / " + count + " 页（共 " + total + " 页）");
            return doc.getPage(idx).then(function (page) {
              var base = page.getViewport({ scale: 2 });
              var k = Math.min(1, 1700 / Math.max(base.width, base.height));
              var vp = page.getViewport({ scale: 2 * k });
              var cv = document.createElement("canvas");
              cv.width = Math.round(vp.width);
              cv.height = Math.round(vp.height);
              var g = cv.getContext("2d");
              g.fillStyle = "#fff";
              g.fillRect(0, 0, cv.width, cv.height);

              var txtP = pageText(page);
              var pageH = (page.view && page.view[3] - page.view[1]) || 0;

              return page.render({ canvasContext: g, viewport: vp, background: "#fff" }).promise.then(function () {
                /* 先看这页认不认得出模块：认得出就按块拆，认不出再退回"整页一张图" */
                return zonesOfPage(page, vp, cv).then(function (zones) {
                  if (zones.length >= 2) {
                    return Promise.all([textsForZones(page, vp, zones), pickPageImage(page)]).then(function (res) {

                      var card = cardFromZones(zones, cv, res[0], res[1]);
                      if (card) { made.push({ card: card, zones: zones.length }); return; }
                      return fallbackOnePage(false);
                    });
                  }
                  return fallbackOnePage(zones.length < 2);
                }).catch(function () { return fallbackOnePage(false); });

                /* 一页上认不出任何模块标题：多半整页都是图片（扫描件、别人的模板）。
                   退两步：先按中间的白缝只留原题那一栏，再在栏内按横向空白切成
                   「原题 / 解法 / 空题」几块，总比把整页糊上去强 */
                function bandSplit(src, x0, x1) {
                  var w = Math.max(1, Math.round(x1 - x0));
                  var H = src.height;
                  var d;
                  try { d = src.getContext("2d").getImageData(Math.round(x0), 0, w, H).data; } catch (e) { return []; }
                  var empty = new Uint8Array(H);
                  for (var y = 0; y < H; y++) {
                    var has = 0;
                    for (var x = 0; x < w; x += 2) {
                      var i = (y * w + x) * 4;
                      if (d[i] < 232 && d[i + 1] < 232 && d[i + 2] < 232) { has = 1; break; }
                    }
                    empty[y] = has ? 0 : 1;
                  }
                  var bands = [], cur = -1, gap = 0;
                  for (var yy = 0; yy < H; yy++) {
                    if (!empty[yy]) {
                      if (cur < 0) cur = yy;
                      gap = 0;
                    } else if (cur >= 0) {
                      gap++;
                      if (gap >= 15) { bands.push([cur, yy - gap]); cur = -1; gap = 0; }
                    }
                  }
                  if (cur >= 0) bands.push([cur, H - 1]);
                  bands = bands.filter(function (b) { return b[1] - b[0] > H * 0.03; });
                  /* 页眉那种一窄条标题并进下一块，别单独成一张 */
                  var merged = [];
                  bands.forEach(function (b) {
                    if (merged.length && (merged[merged.length - 1][1] - merged[merged.length - 1][0]) < H * 0.14) {
                      merged[merged.length - 1][1] = b[1];
                    } else {
                      merged.push([b[0], b[1]]);
                    }
                  });
                  if (merged.length >= 2 && (merged[merged.length - 1][1] - merged[merged.length - 1][0]) < H * 0.10) {
                    merged[merged.length - 2][1] = merged[merged.length - 1][1];
                    merged.pop();
                  }
                  return merged;
                }

                function cropBox(src, x0, y0, x1, y1) {
                  var w = Math.max(1, Math.round(x1 - x0));
                  var h = Math.max(1, Math.round(y1 - y0));
                  var cc = document.createElement("canvas");
                  cc.width = w; cc.height = h;
                  var g2 = cc.getContext("2d");
                  g2.fillStyle = "#fff";
                  g2.fillRect(0, 0, w, h);
                  g2.drawImage(src, Math.round(x0), Math.round(y0), w, h, 0, 0, w, h);
                  var u = cc.toDataURL("image/jpeg", 0.85);
                  cc.width = cc.height = 0;
                  return u;
                }

                function singleColumnCard(boxes) {
                  var gut = findGutter(cv, 0, cv.height);
                  if (!gut || gut < cv.width * 0.3 || gut > cv.width * 0.8) return null;
                  var c = emptyCard();
                  var x1 = gut - 4;
                  var first = null, sol = null, last = null;

                  /* 一栏里有好几张题目图（草稿版 / 解法版 / 空题版）时，
                     按这些图的位置把栏切成几块，比按空白切准 */
                  var list = (boxes || []).filter(function (b) { return b.x + b.w / 2 < gut; });
                  var groups = [];
                  var gap = cv.height * 0.03;
                  list.forEach(function (b) {
                    var g = groups[groups.length - 1];
                    if (g && b.y - (g.y + g.h) < gap) {
                      g.y2 = Math.max(g.y2, b.y + b.h);
                    } else {
                      groups.push({ y: b.y, y2: b.y + b.h });
                    }
                  });

                  if (groups.length >= 2) {
                    /* 一块到下一块的起点为止，这样标题和选项都跟着自己那块走 */
                    var tops = groups.map(function (g) { return Math.max(0, g.y - 46); });
                    var n = groups.length;
                    first = cropBox(cv, 0, tops[0], x1, tops[1] - 4);
                    last = cropBox(cv, 0, tops[n - 1], x1, cv.height - 1);
                    if (n >= 3) sol = cropBox(cv, 0, tops[1], x1, tops[n - 1] - 4);
                  } else {
                    /* 找不到多张图，退回按空白切 */
                    var bands = bandSplit(cv, 0, x1);
                    var top = 0, bot = cv.height - 1;
                    if (bands.length) { top = bands[0][0]; bot = bands[bands.length - 1][1]; }
                    first = cropBox(cv, 0, top, x1, bot);
                    if (bands.length >= 3) {
                      last = cropBox(cv, 0, bands[bands.length - 1][0], x1, bands[bands.length - 1][1]);
                    }
                  }
                  if (!first) return null;

                  if (MODE === "read") {
                    c.images.board = [first];
                    if (last) c.images.blank = [last];
                    if (sol) { c.images.solution = [sol]; c.solMode = "image"; }
                  } else {
                    c.images.draft = [first];
                    if (last) c.images.blank = [last];
                    if (sol) { c.images.solution = [sol]; c.solMode = "image"; }
                  }
                  return c;
                }

                function fallbackOnePage(allowSplit) {
                var pre = allowSplit ? pageImageBoxes(page, vp) : Promise.resolve([]);
                return pre.then(function (boxes) {
                if (allowSplit) {
                  var oneCol = singleColumnCard(boxes);
                  if (oneCol) { made.push({ card: oneCol }); return; }
                }
                return txtP.then(function (t) {
                  var f = fieldsFromText(t.text);

                  /* 原题 = 整页；空题 = 把答案和解析那块涂白，重做时看不见答案 */
                  var full = cv.toDataURL("image/jpeg", JPEG_Q);
                  var blank = full;

                  var ay = answerLineY(t.lines);
                  if (ay != null && pageH) {
                    var yImg = Math.round((1 - ay / pageH) * cv.height) - Math.round(cv.height * 0.02);
                    yImg = Math.max(0, Math.min(cv.height - 8, yImg));
                    if (yImg > cv.height * 0.18) {
                      g.fillStyle = "#fff";
                      g.fillRect(0, yImg, cv.width, cv.height - yImg);
                      blank = cv.toDataURL("image/jpeg", 0.9);
                    }
                  }

                  cv.width = 0;
                  cv.height = 0;

                  return Promise.all([trimEdge(full), trimEdge(blank), pickPageImage(page)]).then(function (pair) {
                    made.push({ url: pair[0], blankUrl: pair[2] || pair[1], f: f });
                  });
                });
                });
                }
              });
            });
          });
        })(p, p - from + 1);
      }
      return seq.then(function () { return { total: total, from: from, to: to }; });
    }).then(function (info) {
      if (!made.length) throw new Error("一页都没渲染出来");
      var cards = made.map(function (it) {
        return it.card || cardFromPage(it.url, it.blankUrl, it.f);
      }).filter(Boolean);
      pushImported(cards);
      closeImport();

      var nAns = 0, nOpt = 0, nExpl = 0;
      made.forEach(function (o) {
        if (!o.f) return;   /* 按模块拆出来的卡没有 f，别去读它 */
        if (o.f.key) nAns++;
        if (o.f.order && o.f.order.length >= 2) nOpt++;
        if (o.f.expl) nExpl++;
      });
      var tips = [];
      if (nAns) tips.push("答案 " + nAns + " 个");
      if (MODE === "read" && nOpt) tips.push("选项 " + nOpt + " 组");
      if (nExpl) tips.push("解析 " + nExpl + " 段（留在原 PDF，没抄进卡）");
      var msg = "导入 " + cards.length + " 页" + (tips.length ? "，已填 " + tips.join(" / ") : "（没提取到文字，只出了图）");
      if (info.total > info.to) msg += "；全份共 " + info.total + " 页";
      toast(msg, 4200);
    }).catch(function (e) {
      try { console.error("IMPORT_FAIL", e && e.stack || e); } catch (x) {}
      say("这个 PDF 没读出来：" + (e && e.message ? e.message : e) + "\n可以改小页码范围再试，或者先用截图导。");
    }).then(function () {
      if (doc && doc.destroy) { try { doc.destroy(); } catch (e) {} }
      if (importDrop) importDrop.classList.remove("busy");
    });
  }

  if (importBtn) {
    importBtn.addEventListener("click", function () {
      if (importPanel.hidden) openImport();
      else closeImport();
    });
  }
  if (importClose) importClose.addEventListener("click", closeImport);
  if (importDrop) {
    importDrop.addEventListener("click", function () { importFile.click(); });
    importDrop.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        importFile.click();
      }
    });
    importDrop.addEventListener("dragover", function (e) {
      e.preventDefault();
      importDrop.classList.add("is-over");
    });
    importDrop.addEventListener("dragleave", function () {
      importDrop.classList.remove("is-over");
    });
    importDrop.addEventListener("drop", function (e) {
      e.preventDefault();
      importDrop.classList.remove("is-over");
      importFiles(e.dataTransfer.files);
    });
  }
  if (importFile) {
    importFile.addEventListener("change", function () {
      importFiles(importFile.files);
      importFile.value = "";
    });
  }
  if (importParse) {
    importParse.addEventListener("click", function () {
      var made = cardsFromText(importText.value);
      if (!made) {
        toast("没认出选项或答案，再粘一次？");
        return;
      }
      importText.value = "";
      pushImported(made);
      closeImport();
    });
  }

  window.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && importPanel && !importPanel.hidden) closeImport();
  });

