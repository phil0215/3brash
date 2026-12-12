  /* 竖栏入口与取色器委托（拆分自原文件，顺序由文件名决定，别改名） */
  /* 给竖栏用的入口：点哪一项，就在哪一项旁边开那一页 */
  window.CUOTI_LOOK = function (tab, anchor) { openPanel(true, tab, anchor); };

  /* 面板里的「清空这道题」只是把点击转给底栏那颗：
     手机上它被收进面板了，但逻辑只留一份，别两处各写一遍。 */
  (function () {
    var b = document.getElementById("opsClear");
    if (!b) return;
    b.addEventListener("click", function () {
      var c = document.getElementById("clearBtn");
      if (c) c.click();
    });
  })();
  window.CUOTI_LOOK_CLOSE = function () { openPanel(false); };
  window.CUOTI_LOOK_OPEN = function () { return !lookPanel.hidden; };

  lookPanel.addEventListener("click", function (e) {
    e.stopPropagation();
    var jp = e.target.closest("[data-jump]");
    if (jp) {
      var to = jp.getAttribute("data-jump");
      openPanel(false);
      if (to === "cz" && typeof openCz === "function") openCz(true);
      else if (to === "lib" && typeof openLib === "function") openLib();
      else if (to === "trash" && typeof openLibTab === "function") openLibTab("trash");
      else if (to === "set" && typeof openSet === "function") openSet(true);
      else if (to === "import" && typeof openImport === "function") openImport(); else if (to === "feed") {
        if (typeof fbOpen === "function") fbOpen();
        else {
          var fp = document.getElementById("fbPanel");
          if (fp) { fp.hidden = false; var fm = document.getElementById("fbMask"); if (fm) fm.hidden = false; }
        }
      }
      return;
    }
    var t = e.target.closest("[data-tpl]");
    var f = e.target.closest("[data-font]");
    var k = e.target.closest("[data-ink]");
    var pp = e.target.closest("[data-paper]");
    if (t) {
      var tid = t.getAttribute("data-tpl");
      if (tid === "custom") {
        var cc = document.getElementById("customColor");
        if (cc) {
          cc.value = LOOK.custom || (tplOf().card || "#fdf6e7");
          cc.click();
          return;
        }
      }
      LOOK.tpl = tid;
      applyLook();
    } else if (pp) {
      LOOK.paper = pp.getAttribute("data-paper");
      applyLook();
    }
    else if (f) { LOOK.font = f.getAttribute("data-font"); applyLook(); }
    else if (k) { LOOK.ink = k.getAttribute("data-ink"); applyLook(); }
  });

  var autoBox = document.getElementById("autoResume");
  if (autoBox) {
    autoBox.addEventListener("change", function () {
      LOOK.auto = !!autoBox.checked;
      saveLook();
    });
  }

  var resetLayout = document.getElementById("resetLayout");
  if (resetLayout) {
    resetLayout.addEventListener("click", async function () {
      if (!(await ask("把每块的位置和高度都恢复成默认？"))) return;
      state.layout = null;
      save();
      renderAll();
      toast("已恢复默认排版");
    });
  }

  /* 自定义纸色的取色器是动态生成的，用委托接 */
  lookPanel.addEventListener("input", function (e) {
    if (e.target && e.target.id === "customColor") {
      LOOK.custom = e.target.value;
      LOOK.tpl = "custom";
      applyLook();
    }
  });

  fsRange.addEventListener("input", function () {
    LOOK.size = parseInt(fsRange.value, 10) || 100;
    applyLook();
  });

