  /* ---------------- 错因：卡片和错因库只用这一套 6 项 ----------------
     以前卡片 6 项、库 15 项，两套对不上，统计里就长出些莫名其妙的列。
     现在全部收敛到 6 项，老数据按 CAUSE_ALIAS 并进来。 */
  var CAUSE6 = ["读题/漏信息", "没思路", "粗心", "计算错误", "知识点不清", "时间不够"];
  var CAUSE_HINT = {
    "读题/漏信息": "没读懂、条件看漏了",
    "没思路": "不知道从哪下手",
    "粗心": "会做，手滑、抄错、按错",
    "计算错误": "算错数、符号错",
    "知识点不清": "公式定理记混了",
    "时间不够": "来不及，或者死磕一题"
  };
  var CAUSE_ALIAS = {
    "读题·没有读懂题目": "读题/漏信息",
    "读题·读题时漏信息": "读题/漏信息",
    "转图文·看错数字/符号": "粗心",
    "转图文·抄错数字/符号": "粗心",
    "算题·心算": "计算错误",
    "算题·看错数字/符号": "计算错误",
    "算题·写错数字/符号": "计算错误",
    "算题·按错 Casio/Desmos": "粗心",
    "算题·思路错误": "没思路",
    "算题·没思路": "没思路",
    "算题·知识点记错/不熟": "知识点不清",
    "填答案·算对了但填错了": "粗心",
    "其他·检查时改错了": "粗心",
    "其他·时间不够": "时间不够",
    "其他·死不肯跳题导致晕&其他题时间不够等": "时间不够"
  };
  /* 任何来源的写法都归到 6 项之一，归不了就返回空 */
  function cause6(v) {
    if (!v) return "";
    if (CAUSE6.indexOf(v) >= 0) return v;
    if (CAUSE_ALIAS[v]) return CAUSE_ALIAS[v];
    var raw = String(v).replace(/^.*·/, "");
    for (var i = 0; i < CAUSE6.length; i++) if (CAUSE6[i].indexOf(raw) >= 0 || raw.indexOf(CAUSE6[i]) >= 0) return CAUSE6[i];
    return "";
  }

  /* 错因库是可以自己改的：改过的存在 lib.causes 里，备份文件会一起带上 */
  /* 表头一格只有 50 来像素，全名塞不下；这里给每项一个 ≤4 字的短名，鼠标停着看全名 */
  var CAUSE_SHORT = {
    "\u8bfb\u9898\u00b7\u6ca1\u6709\u8bfb\u61c2\u9898\u76ee": "\u6ca1\u8bfb\u61c2",
    "\u8bfb\u9898\u00b7\u8bfb\u9898\u65f6\u6f0f\u4fe1\u606f": "\u6f0f\u4fe1\u606f",
    "\u8f6c\u56fe\u6587\u00b7\u770b\u9519\u6570\u5b57/\u7b26\u53f7": "\u770b\u9519\u7b26",
    "\u8f6c\u56fe\u6587\u00b7\u6284\u9519\u6570\u5b57/\u7b26\u53f7": "\u6284\u9519\u7b26",
    "\u7b97\u9898\u00b7\u5fc3\u7b97": "\u5fc3\u7b97",
    "\u7b97\u9898\u00b7\u601d\u8def\u9519\u8bef": "\u601d\u8def\u9519",
    "\u7b97\u9898\u00b7\u6ca1\u601d\u8def": "\u6ca1\u601d\u8def",
    "\u7b97\u9898\u00b7\u77e5\u8bc6\u70b9\u8bb0\u9519/\u4e0d\u719f": "\u77e5\u8bc6\u70b9",
    "\u7b97\u9898\u00b7\u770b\u9519\u6570\u5b57/\u7b26\u53f7": "\u770b\u9519\u7b26",
    "\u7b97\u9898\u00b7\u5199\u9519\u6570\u5b57/\u7b26\u53f7": "\u5199\u9519\u7b26",
    "\u7b97\u9898\u00b7\u6309\u9519 Casio/Desmos": "\u6309\u9519\u673a",
    "\u586b\u7b54\u6848\u00b7\u7b97\u5bf9\u4e86\u4f46\u586b\u9519\u4e86": "\u586b\u9519\u7b54",
    "\u5176\u4ed6\u00b7\u68c0\u67e5\u65f6\u6539\u9519\u4e86": "\u6539\u9519\u4e86",
    "\u5176\u4ed6\u00b7\u65f6\u95f4\u4e0d\u591f": "\u65f6\u95f4\u4e0d\u591f",
    "\u5176\u4ed6\u00b7\u6b7b\u4e0d\u80af\u8df3\u9898\u5bfc\u81f4\u6655&\u5176\u4ed6\u9898\u65f6\u95f4\u4e0d\u591f\u7b49": "\u6b7b\u78d5"
  };

  function causeGroups() {
    if (lib && lib.causes && lib.causes.length) return lib.causes;
    return FORM.causeGroups;
  }

  function ensureCauses() {
    if (!lib.causes) {
      lib.causes = causeGroups().map(function (g) { return { g: g.g, items: g.items.slice() }; });
    }
    return lib.causes;
  }

  function saveCauses() {
    lib.causes = causeGroups().map(function (g) {
      return { g: g.g, items: g.items.slice() };
    });
    saveLib();
    renderAll();
    updateCzCount();
  }

  function causeOf(v) {
    if (!v) return "";
    if (v.indexOf("·") > 0) return v;
    return OLD_CAUSE[v] || "";
  }

  function mathEntries() {
    return lib.items.filter(function (e) {
      return e.mode !== "read" && e.data && e.data.cards;
    });
  }

  function collectCauses() {
    var counts = {}, srcs = {}, total = 0, marked = 0, marks = 0, old = 0;
    var valid = {};
    CAUSE6.forEach(function (v) { valid[v] = 1; });
    mathEntries().forEach(function (e) {
      (e.data.cards || []).forEach(function (c) {
        total++;
        var rs = c.reasons || [];
        if (!rs.length) return;
        marked++;
        rs.forEach(function (v) {
          /* 卡片存什么就认什么；老卡片的「算题·没思路」这类写法由 cause6 归并 */
          var k = cause6(v);
          if (k && valid[k]) {
            counts[k] = (counts[k] || 0) + 1;
            (srcs[k] = srcs[k] || []).push({ id: e.id, t: e.tag || (e.data && libHead(e.data)) || "未命名" });
            marks++;
          } else { old++; marks++; }
        });
      });
    });
    return { counts: counts, srcs: srcs, total: total, marked: marked, marks: marks, old: old, n: mathEntries().length };
  }

  function updateCzCount() {
    if (!czCount) return;
    withAllData(function () {
      var d = collectCauses();
      var n = d.marks + (lib.grid ? gridTotal() : 0);
      czCount.textContent = n ? n + " 处" : "还没记";
    });
  }

  /* 「说明」页：6 项口径写清楚，不再是可增删的 15 项编辑台 —— 两套库并存才是乱的根源 */
  function editHtml() {
    var h = '<div class="cz-def">';
    h += '<p class="cz-def-t">数学卡片的「错因」就是下面这 6 项，错因库按同一套统计。只有一套口径，数字才对得上。</p>';
    h += '<div class="cz-def-grid">';
    CAUSE6.forEach(function (k) {
      h += '<div class="cz-def-i"><b>' + esc(k) + '</b><span>' + esc(CAUSE_HINT[k] || "") + "</span></div>";
    });
    h += "</div>";
    h += '<div class="cz-def-note"><b>两个数怎么来的</b>' +
      '<p>卡片上勾一处算一处（同一道题勾两项就是两处）；表格里手填的是「这套卷、这个 Module、这类错了多少题」。分开统计再相加，互不影响。</p></div>';
    h += '<div class="cz-def-note"><b>拿不准选哪个</b>' +
      '<p>会做但手滑、抄错、按错计算器，归「粗心」；数字或正负号真算错了，归「计算错误」。</p></div>';
    h += "</div>";
    return h;
  }

  function renderCauseStats() {
    if (!czPanel || czPanel.hidden) return;
    withAllData(_renderCauseStats);
  }

