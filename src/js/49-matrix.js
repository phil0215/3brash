  /* ---------------- 错因矩阵：卷子 × M1/M2 × 错因，格子填题数 ---------------- */
  var GRID_DEFAULT_PAPERS = [
    "美国A卷", "美国B卷",
    "亚洲A卷", "亚洲B卷",
    "北美A卷", "北美B卷",
    "国际A卷", "国际B卷"
  ];

  /* 以前的行是「2026年5月 美国A卷」，现在统一成「美国A卷」，
     年月交给卡片自己带，表格里不再按月份拆行（不然 8 种卷型要摊成 32 行） */
  function normPaperKey(p) {
    var m = /(美国|亚洲|北美|国际)\s*([AB])\s*卷/.exec(p || "");
    return m ? m[1] + m[2] + "卷" : (p || "");
  }

  function migrateGrid() {
    if (!lib.grid) return;
    var out = {}, changed = false;
    Object.keys(lib.grid).forEach(function (p) {
      var np = normPaperKey(p), pm = lib.grid[p] || {};
      if (np !== p) changed = true;
      if (!out[np]) out[np] = {};
      Object.keys(pm).forEach(function (m) {
        if (!out[np][m]) out[np][m] = {};
        Object.keys(pm[m] || {}).forEach(function (c) {
          var nk = cause6(c);
          if (nk !== c) changed = true;
          if (!nk) { changed = true; return; }
          out[np][m][nk] = (out[np][m][nk] || 0) + (parseInt(pm[m][c], 10) || 0);
        });
      });
    });
    lib.grid = out;
    var ps = (lib.papers || []).map(normPaperKey).filter(function (x, i, a) { return x && a.indexOf(x) === i; });
    if (!ps.length) ps = GRID_DEFAULT_PAPERS.slice();
    if (JSON.stringify(ps) !== JSON.stringify(lib.papers || [])) changed = true;
    lib.papers = ps;
    if (changed) saveLib();
  }

  var czTab = "entry";   /* 默认直接给人看表格 */

  var _gridMigrated = false;
  function ensureGrid() {
    if (!lib.papers) lib.papers = [];
    if (!lib.grid) lib.grid = {};
    if (!_gridMigrated) { _gridMigrated = true; migrateGrid(); }
    return lib.grid;
  }

  function paperList() {
    ensureGrid();
    if (!lib.papers.length) lib.papers = GRID_DEFAULT_PAPERS.slice();
    /* 8 种标准卷型永远排在前面，自己加的跟在后面 */
    var rest = lib.papers.filter(function (p) { return GRID_DEFAULT_PAPERS.indexOf(p) < 0; });
    return GRID_DEFAULT_PAPERS.concat(rest);
  }

  /* 手填的汇总：错因 -> 总数 + 每一处「哪套卷 · 哪个 Module · 几题」 */
  function gridSum() {
    var g = ensureGrid(), out = {};
    paperList().forEach(function (p) {
      var pm = g[p] || {};
      ["M1", "M2"].forEach(function (m) {
        var cell = pm[m] || {};
        Object.keys(cell).forEach(function (k) {
          var n = parseInt(cell[k], 10) || 0;
          if (!n) return;
          if (!out[k]) out[k] = { n: 0, rows: [] };
          out[k].n += n;
          out[k].rows.push({ p: p, m: m, n: n });
        });
      });
    });
    return out;
  }

  function gridTotal() {
    var g = gridSum(), t = 0;
    Object.keys(g).forEach(function (k) { t += g[k].n; });
    return t;
  }

  function setGridCell(p, m, c, n) {
    var g = ensureGrid();
    if (!g[p]) g[p] = {};
    if (!g[p][m]) g[p][m] = {};
    if (n > 0) g[p][m][c] = n;
    else delete g[p][m][c];
    saveLib();
  }

  function czSumHtml() {
    var d = collectCauses();
    var hand = gridTotal();
    /* 卡片上勾一处算一处，不是一道题；这里分开写，免得看着像"我明明没填怎么有 12 题" */
    return '<b>' + (hand + d.marks) + '</b> 处 · 手填 <b>' + hand + '</b> 处 · 错题卡 <b>' + d.marks +
      "</b> 处（" + d.marked + " 道题）";
  }

  function czTabsHtml() {
    function b(id, txt) {
      return '<button type="button" data-cztab="' + id + '"' + (czTab === id ? ' class="on"' : "") + ">" + txt + "</button>";
    }
    return '<div class="cz-tabs">' + b("entry", "表格") + b("stats", "统计") + b("def", "说明") + "</div>";
  }

  /* 统计：按错因总题数从多到少排，点开看是哪几套卷、哪个 Module */
  function czStatsHtml() {
    var cc = collectCauses();
    var hand = gridSum(), auto = cc.counts, autoSrc = cc.srcs || {};
    var names = [], seen = {};
    CAUSE6.forEach(function (k) { seen[k] = 1; names.push(k); });
    /* 错因表里填过、但这一项后来被删掉的，也要露出来，不然合计对不上 */
    Object.keys(hand).forEach(function (k) {
      if (!seen[k]) { seen[k] = 1; names.push(k); }
    });
    /* 卡片上那 6 项里，有的在旧库里没有对应项（比如「计算错误」），
       它们只存在于自动统计里，别让它们在合计里凭空消失 */
    Object.keys(auto).forEach(function (k) {
      if (!seen[k]) { seen[k] = 1; names.push(k); }
    });
    var normHand = {};
    Object.keys(hand).forEach(function (k) {
      var nk = cause6(k) || k;
      if (!normHand[nk]) normHand[nk] = { n: 0, rows: [] };
      normHand[nk].n += hand[k].n;
      normHand[nk].rows = normHand[nk].rows.concat(hand[k].rows);
    });
    if (Object.keys(normHand).length) hand = normHand;
    var list = names.map(function (k) {
      var h = hand[k] ? hand[k].n : 0;
      var a = auto[k] || 0;
      return { k: k, h: h, a: a, n: h + a, rows: hand[k] ? hand[k].rows : [] };
    }).filter(function (x) { return x.n > 0; });

    if (!list.length) {
      return '<div class="cz-empty">' +
        '<span class="ce-i"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19V9.5M10 19V5.5M15 19v-6.5M20 19v-4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" fill="none"/></svg></span>' +
        "<b>还没有数</b>" +
        "<p>切到「表格」，按卷子把每类错因错了多少题填进去，这里就会按从多到少排出来，点开还能看到是哪套卷、哪个 Module。</p></div>";
    }
    list.sort(function (x, y) { return y.n - x.n; });
    var max = list[0].n;
    var html = "";
    list.forEach(function (x) {
      html += '<details class="czg"><summary>' +
        '<span class="czg-n">' + esc(x.k) + "</span>" +
        '<span class="czg-bar"><i style="width:' + Math.max(6, Math.round(x.n / max * 100)) + '%"></i></span>' +
        '<b class="czg-v">' + x.n + "</b></summary>" +
        '<div class="czg-d">';
      x.rows.sort(function (p, q) { return q.n - p.n; }).forEach(function (r) {
        html += '<div class="czg-r"><span>' + esc(r.p) + " \u00b7 " + r.m + "</span><b>" + r.n + "</b></div>";
      });
      if (x.a) {
        html += '<div class="czg-r czg-src"><span>错题卡上标的（没落到具体卷子）</span><b>' + x.a + "</b></div>";
        var seenSrc = {};
        (autoSrc[x.k] || []).forEach(function (q) {
          if (seenSrc[q.id]) return;
          seenSrc[q.id] = 1;
          html += '<div class="czg-r czg-src"><span>· ' + esc(q.t || "未命名") + "</span><b></b></div>";
        });
      }
      html += "</div></details>";
    });
    if (cc.marks) {
      html += '<div class="cz-wipe"><button class="p-btn" type="button" data-czwipe="1">清空错题卡上的错因标记</button>' +
        '<div class="cz-tip">只清「卡片上勾的那些」，手填的卷子数据一张不动。清完上面的数就归零。</div></div>';
    }
    return html;
  }

  /* 表格：8 种卷型 × M1/M2 × 6 项死因。列就是卡片上那 6 项，一格不多一格不少 */
  function czEntryHtml() {
    var papers = paperList();
    var g = ensureGrid();

    var head = '<th class="mt-name" scope="col">卷型</th>' +
      '<th class="mt-m" scope="col">Module</th>';
    CAUSE6.forEach(function (k) {
      head += '<th class="mt-c" scope="col">' + esc(k) + "</th>";
    });
    head += '<th class="mt-sum" scope="col">合计</th>';

    var body = "";
    papers.forEach(function (p) {
      var pm = g[p] || {};
      ["M1", "M2"].forEach(function (m, mi) {
        var cell = pm[m] || {};
        var sum = 0;
        body += '<tr data-paper="' + esc(p) + '" data-mod="' + m + '">';
        body += '<th class="mt-name" scope="row"><span class="mt-pn" title="' + esc(p) + '">' + esc(p) +
          '</span>' + (mi ? '' : '<button class="mt-del" type="button" data-czgdelp="' + esc(p) + '" aria-label="删掉这套">×</button>') + '</th>';
        body += '<td class="mt-m">' + m + "</td>";
        CAUSE6.forEach(function (k) {
          var v = parseInt(cell[k], 10) || 0;
          sum += v;
          body += '<td class="mt-cell"><input type="text" inputmode="numeric" maxlength="2" value="' + (v || "") +
            '" data-gp="' + esc(p) + '" data-gm="' + m + '" data-gc="' + esc(k) +
            '" aria-label="' + esc(p + " " + m + " " + k) + '"></td>';
        });
        body += '<td class="mt-rowsum" data-sum="' + esc(p + "|" + m) + '">' + (sum || "") + "</td></tr>";
      });
    });

    var foot = '<tr><th class="mt-name" colspan="2" scope="row">合计</th>';
    CAUSE6.forEach(function (k) {
      foot += '<td class="mt-colsum" data-col="' + esc(k) + '"></td>';
    });
    foot += '<td class="mt-allsum"></td></tr>';

    return '<div class="mt-bar">' +
      '<input class="mt-search" id="mtSearch" type="search" placeholder="搜卷型" aria-label="搜卷型">' +
      '<label class="mt-chk"><input type="checkbox" id="mtOnly"><span>只看填过的</span></label>' +
      '<span class="mt-sp"></span>' +
      '<button class="czg-btn" type="button" data-czgaddp>＋ 卷子</button>' +
      "</div>" +
      '<div class="mt-wrap"><table class="mt">' +
      '<colgroup><col class="mt-col-name"><col class="mt-col-m">' +
      CAUSE6.map(function () { return '<col class="mt-col-c">'; }).join("") +
      '<col class="mt-col-sum"></colgroup>' +
      "<thead><tr>" + head + "</tr></thead>" +
      "<tbody>" + body + "</tbody>" +
      "<tfoot>" + foot + "</tfoot>" +
      "</table></div>" +
      '<div class="czg-tip">格子直接填题数，填完自动存。列就是卡片上那 6 项死因，两边一起算进合计。</div>';
  }

  /* 表格里的合计数，改一格就跟着重算，不整表重画（不然焦点会跳） */
  function recalcMt() {
    var tb = document.querySelector("#czBody .mt");
    if (!tb) return;
    var cols = {}, rows = {}, all = 0;
    Array.prototype.forEach.call(tb.querySelectorAll("tbody tr"), function (tr) {
      var key = tr.getAttribute("data-paper") + "|" + tr.getAttribute("data-mod");
      var sum = 0;
      Array.prototype.forEach.call(tr.querySelectorAll("input[data-gp]"), function (inp) {
        var n = parseInt(inp.value, 10) || 0;
        sum += n;
        var c = inp.getAttribute("data-gc");
        cols[c] = (cols[c] || 0) + n;
      });
      rows[key] = sum;
      all += sum;
      tr.setAttribute("data-zero", sum ? "0" : "1");
    });
    Array.prototype.forEach.call(tb.querySelectorAll("td.mt-rowsum"), function (td) {
      var v = rows[td.getAttribute("data-sum")] || 0;
      td.textContent = v || "";
    });
    Array.prototype.forEach.call(tb.querySelectorAll("td.mt-colsum"), function (td) {
      var v = cols[td.getAttribute("data-col")] || 0;
      td.textContent = v || "";
    });
    var a = tb.querySelector(".mt-allsum");
    if (a) a.textContent = all || "";
    applyMtFilter(tb);
  }

  /* 搜索 + 只看填过的 */
  function applyMtFilter(tb) {
    tb = tb || document.querySelector("#czBody .mt");
    if (!tb) return;
    var q = (document.getElementById("mtSearch") || {}).value || "";
    q = q.trim().toLowerCase();
    var only = !!(document.getElementById("mtOnly") || {}).checked;
    var group = {};
    Array.prototype.forEach.call(tb.querySelectorAll("tbody tr"), function (tr) {
      var p = tr.getAttribute("data-paper");
      if (!group[p]) group[p] = { zero: true, hit: false, rows: [] };
      group[p].rows.push(tr);
      if (tr.getAttribute("data-zero") !== "1") group[p].zero = false;
    });
    Object.keys(group).forEach(function (p) {
      var show = true;
      if (only && group[p].zero) show = false;
      if (q && p.toLowerCase().indexOf(q) < 0) show = false;
      group[p].rows.forEach(function (tr) { tr.hidden = !show; });
      var nameCell = group[p].rows[0].querySelector("th.mt-name");
      if (nameCell) nameCell.hidden = !show;
    });
  }

  function _renderCauseStats() {
    if (!czPanel || czPanel.hidden) return;
    czPanel.setAttribute("data-cztab", czTab);
    var footA = document.querySelector(".cz-foot");
    if (footA) footA.hidden = czTab !== "entry";

    if (czTab === "def") {
      if (czSum) {
        var d2 = collectCauses();
        czSum.innerHTML = "<b>" + CAUSE6.length + "</b> 项 · 卡片标了 <b>" + d2.marks + "</b> 处（" +
          d2.marked + " 道题）· 手填 <b>" + gridTotal() + "</b> 处";
      }
      czBody.innerHTML = czTabsHtml() + editHtml();
      return;
    }

    if (czSum) czSum.innerHTML = czSumHtml();

    var foot0 = document.querySelector(".cz-foot");
    if (foot0) foot0.hidden = czTab !== "entry";

    if (czTab === "entry") {
      czBody.innerHTML = czTabsHtml() + czEntryHtml();
      recalcMt();   /* 合计先算出来，不用等谁去动一下格子 */
      return;
    }
    czBody.innerHTML = czTabsHtml() + czStatsHtml();
  }


  function headTextOf(st) {
    var t = (st && st.srcType) || "";
    if (MODE === "read") {
      if (t === "train") return "训练·" + (st.skill || "-") + (st.level ? "·" + st.level : "");
      if (t === "grammar") return "语法";
    } else if (t === "train") return "专训题·Topic " + (st.topic || "-");
    if (t === "freq") return "高频题";
    if (t === "td") return "TD·单元 " + (st.unitNo || "-");
    var b = [];
    if (st && st.year) b.push(st.year + "年");
    if (st && st.month) b.push(st.month + "月");
    if (st && st.paper) b.push(st.paper);
    return b.join(" ") || "没标来源";
  }

  function csvCell(v) {
    var t = String(v == null ? "" : v);
    return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
  }

  function exportCauseCsv() {
    withAllData(_exportCauseCsv);
  }

  /* 导出的就是卷型 × 错因那张表，行是「卷型 + Module」，列是那 6 项 */
  function _exportCauseCsv() {
    var cols = CAUSE6.slice();
    var papers = paperList();
    var g = ensureGrid();
    var lines = [];
    lines.push(["卷型", "Module"].concat(cols).concat(["合计"]).map(csvCell).join(","));
    var colSum = {}, all = 0;
    papers.forEach(function (p) {
      ["M1", "M2"].forEach(function (m) {
        var cell = (g[p] || {})[m] || {};
        var row = [p, m], sum = 0;
        cols.forEach(function (k) {
          var n = parseInt(cell[k], 10) || 0;
          sum += n;
          colSum[k] = (colSum[k] || 0) + n;
          row.push(n || "");
        });
        all += sum;
        row.push(sum || "");
        lines.push(row.map(csvCell).join(","));
      });
    });
    lines.push(["合计", ""].concat(cols.map(function (k) { return colSum[k] || ""; })).concat([all || ""]).map(csvCell).join(","));

    /* 错题卡上标了、但没填到具体卷子的，单独放在表格下面 */
    var auto = collectCauses();
    var extra = [];
    Object.keys(auto.counts).forEach(function (k) {
      if (auto.counts[k] > 0) extra.push([k, auto.counts[k]]);
    });
    if (extra.length) {
      extra.sort(function (x, y) { return y[1] - x[1]; });
      lines.push("");
      lines.push("错题卡上标的（没填到具体卷子）");
      lines.push("错因,题数");
      extra.forEach(function (x) { lines.push([x[0], x[1]].map(csvCell).join(",")); });
    }

    var csv = "\ufeff" + lines.join("\r\n");
    var blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "错因库 " + (function () { var d = new Date(), p = function (n) { return (n < 10 ? "0" : "") + n; }; return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()); })() + ".csv";
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  }


