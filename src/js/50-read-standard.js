  /* ---------------- 阅读错题本标准（做的时候点开对照） ---------------- */
  var READ_STD = [
    { t: "遮蔽文章、选项废话", d: "文章遮蔽 2 分 · 选项废话 4 分", p: "6" },
    { t: "重复 phrases 用字母代替", d: "代替一个加 1 分（附加）", p: "+N" },
    { t: "错误答案的错因标注", d: "一个 1 分，一共 3 分", p: "3" },
    { t: "正确答案拉丝", d: "拉 2 条，2 分", p: "2" },
    { t: "COD 深挖原因 + 解决办法", d: "必须深挖原因 3 分 · 明确且有效的解决方法 3 分", p: "6" },
    { t: "考点逻辑转图文", d: "把考点逻辑拉出来，转成图", p: "3" },
    { t: "其他复杂部分转图文", d: "附加分", p: "+1" },
    { t: "正确答案翻译成人话", d: "10 字以内 5 分 · 10–15 字 3 分 · 15 字以上 0 分", p: "5/3/0" },
    { t: "生词", d: "记一个加 1 分（附加）", p: "+1" },
    { t: "整洁", d: "卷面干净（附加）", p: "+1" }
  ];

  var READ_GRADE = [
    { g: "S", r: "22 分及以上" },
    { g: "A", r: "20 分及以上" },
    { g: "B", r: "16–19" },
    { g: "C", r: "13–15" },
    { g: "D", r: "10–12" },
    { g: "D-", r: "0–9" }
  ];

  var stdBtn = document.getElementById("stdBtn");
  var stdPanel = document.getElementById("stdPanel");
  var stdMask = document.getElementById("stdMask");
  var stdBody = document.getElementById("stdBody");
  var stdBuilt = false;

  function buildStd() {
    if (stdBuilt || !stdBody) return;
    stdBuilt = true;
    var h = '<ol class="std-list">';
    READ_STD.forEach(function (x, i) {
      h += '<li><span class="std-n">' + (i < 9 ? "0" : "") + (i + 1) + "</span>" +
        '<span class="std-main"><b>' + esc(x.t) + "</b><i>" + esc(x.d) + "</i></span>" +
        '<em class="std-p">' + esc(x.p) + "</em></li>";
    });
    h += "</ol>";
    h += '<div class="std-total"><span>满分 25 分</span><span>给分写法：23+3</span></div>';
    h += '<div class="std-grades">' + READ_GRADE.map(function (x) {
      return '<span class="std-g"><b>' + esc(x.g) + "</b><i>" + esc(x.r) + "</i></span>";
    }).join("") + "</div>";
    stdBody.innerHTML = h;
  }

  function openStd(on) {
    if (!stdPanel) return;
    if (on) buildStd();
    stdPanel.hidden = !on;
    if (stdMask) stdMask.hidden = !on;
  }

  if (stdBtn) stdBtn.addEventListener("click", function () { openStd(true); });
  if (stdMask) stdMask.addEventListener("click", function () { openStd(false); });
  if (document.getElementById("stdClose")) {
    document.getElementById("stdClose").addEventListener("click", function () { openStd(false); });
  }

  function openCz(on) {
    if (on) hideOtherPanels(document.getElementById("czPanel"));
    if (!czPanel) return;
    if (!on) {
      /* 关掉再打开还停在原来那页，别每次都弹回统计 */
      czEditing = false;
      if (czEditBtn) {
        czEditBtn.textContent = "说明";
        czEditBtn.classList.remove("on");
      }
    }
    czPanel.hidden = !on;
    if (czMask) czMask.hidden = !on;
    if (on) renderCauseStats();
  }

  if (czBtn) czBtn.addEventListener("click", function () { if (window.openCausePanel) window.openCausePanel(true); else openCz(true); });
  if (czMask) czMask.addEventListener("click", function () { openCz(false); });
  if (document.getElementById("czClose")) {
    document.getElementById("czClose").addEventListener("click", function () { openCz(false); });
  }
  if (czEditBtn) {
    czEditBtn.addEventListener("click", function () {
      czTab = czTab === "def" ? "stats" : "def";
      czEditing = czTab === "def";
      czEditBtn.textContent = czEditing ? "看统计" : "说明";
      czEditBtn.classList.toggle("on", czEditing);
      renderCauseStats();
    });
  }

  if (czBody) {
    czBody.addEventListener("click", function (e) {
      var t = e.target.closest ? e.target.closest("button") : null;
      if (!t) return;
      var gs = ensureCauses();

      if (t.hasAttribute("data-cztab")) {
        czTab = t.getAttribute("data-cztab");
        czEditing = czTab === "def";
        if (czEditBtn) {
          czEditBtn.textContent = czEditing ? "看统计" : "说明";
          czEditBtn.classList.toggle("on", czEditing);
        }
        renderCauseStats();
        return;
      }

      if (t.hasAttribute("data-czwipe")) {
        ask("把每道数学错题卡上勾的「错因」全清掉？\n手填的卷子数据不受影响，清了撤不回来。").then(function (ok) {
        if (!ok) return;
        var wiped = 0;
        mathEntries().forEach(function (en) {
          var hit = 0;
          (en.data.cards || []).forEach(function (c) {
            if (c.reasons && c.reasons.length) { hit += c.reasons.length; c.reasons = []; }
          });
          if (hit) { wiped += hit; kvSet(itemKey(en.id), en.data).catch(function () {}); }
        });
        var ce = curEntry();
        if (ce && ce.data && ce.data.cards && MODE !== "read") {
          ce.data.cards.forEach(function (c) { if (c.reasons) c.reasons = []; });
          renderAll();
        }
        updateCzCount();
        renderCauseStats();
        toast(wiped ? "清掉了 " + wiped + " 处标记" : "本来就干净");
        });
        return;
      }

      if (t.hasAttribute("data-czgaddp")) {
        askText("加卷子，名字写全（比如「2026年5月 美国A卷」）。\n一次加很多也行：一行一个，或者用逗号隔开。", "", "2026年5月 美国A卷").then(function (np) {
          np = (np || "").trim();
          if (!np) return;
          var parts = np.split(/[\n,，;；]+/).map(function (s) { return s.trim(); }).filter(Boolean);
          var list = paperList(), added = 0, dup = 0;
          parts.forEach(function (name) {
            if (list.indexOf(name) >= 0) { dup++; return; }
            list.push(name);
            added++;
          });
          if (!added) { say("这些都加过了。"); return; }
          lib.paperCur = parts[parts.length - 1];
          saveLib();
          renderCauseStats();
          if (dup) toast("加了 " + added + " 套，" + dup + " 套本来就有");
        });
        return;
      }

      if (t.hasAttribute("data-czgdelp")) {
        var ps = paperList();
        if (ps.length <= 1) { say("至少留一套。"); return; }
        var cur0 = t.getAttribute("data-czgdelp") || lib.paperCur || ps[0];
        ask("把「" + cur0 + "」这套卷子连同填过的数一起删掉？").then(function (ok) {
          if (!ok) return;
          var g0 = ensureGrid();
          delete g0[cur0];
          lib.papers = ps.filter(function (x) { return x !== cur0; });
          lib.paperCur = lib.papers[0];
          saveLib();
          renderCauseStats();
        });
        return;
      }

      if (t.hasAttribute("data-czdel")) {
        var val = t.getAttribute("data-czdel");
        var k = val.indexOf("\u00b7");
        var gname = val.slice(0, k), item = val.slice(k + 1);
        for (var i = 0; i < gs.length; i++) {
          if (gs[i].g !== gname) continue;
          gs[i].items = gs[i].items.filter(function (x) { return x !== item; });
        }
        saveCauses();
        renderCauseStats();
        return;
      }

      if (t.hasAttribute("data-czadd")) {
        var g2 = t.getAttribute("data-czadd");
        askText("往「" + g2 + "」里加一项，写错因：", "", "比如：抄错符号").then(function (name) {
          name = (name || "").trim();
          if (!name) return;
          for (var j = 0; j < gs.length; j++) {
            if (gs[j].g !== g2) continue;
            if (gs[j].items.indexOf(name) >= 0) { say("这一项已经有了。"); return; }
            gs[j].items.push(name);
          }
          saveCauses();
          renderCauseStats();
        });
        return;
      }

      if (t.hasAttribute("data-czgdel")) {
        var g3 = t.getAttribute("data-czgdel");
        var grp = null;
        for (var m = 0; m < gs.length; m++) if (gs[m].g === g3) grp = gs[m];
        if (!grp) return;
        ask("删掉「" + g3 + "」这一组（" + grp.items.length + " 项）？").then(function (ok) {
          if (!ok) return;
          lib.causes = gs.filter(function (x) { return x.g !== g3; });
          saveCauses();
          renderCauseStats();
        });
        return;
      }

      if (t.id === "czAddGroup") {
        askText("新大类的名字（比如「审题」「验算」）：", "", "新大类").then(function (gn) {
          gn = (gn || "").trim();
          if (!gn) return;
          if (gs.some(function (x) { return x.g === gn; })) { say("这个大类已经有了。"); return; }
          return askText("「" + gn + "」下面的第一项叫什么？", "", "第一项").then(function (it) {
            it = (it || "").trim();
            var next = causeGroups().map(function (g) { return { g: g.g, items: g.items.slice() }; });
            next.push({ g: gn, items: it ? [it] : [] });
            lib.causes = next;
            saveCauses();
            renderCauseStats();
          });
        });
      }
    });
  }

  if (czBody) {
    czBody.addEventListener("input", function (e) {
      var el = e.target;
      if (!el || !el.hasAttribute || !el.hasAttribute("data-gp")) return;
      var n = parseInt(el.value, 10);
      if (isNaN(n) || n < 0) n = 0;
      if (n > 99) { n = 99; el.value = "99"; }
      setGridCell(el.getAttribute("data-gp"), el.getAttribute("data-gm"), el.getAttribute("data-gc"), n);
      recalcMt();
      if (czSum) czSum.innerHTML = czSumHtml();
    });
    czBody.addEventListener("change", function (e) {
      var el = e.target;
      if (!el || el.id !== "czgPaper") return;
      lib.paperCur = el.value;
      saveLib();
      renderCauseStats();
    });
    czBody.addEventListener("input", function (e) {
      if (e.target && e.target.id === "mtSearch") applyMtFilter();
    });
    czBody.addEventListener("change", function (e) {
      if (e.target && e.target.id === "mtOnly") applyMtFilter();
    });

  }

  if (document.getElementById("czCsv")) {
    document.getElementById("czCsv").addEventListener("click", exportCauseCsv);
  }

