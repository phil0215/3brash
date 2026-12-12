  /* 功能浮层：外观 / 排版 / 操作三页的打开、定位、贴边（拆分自原文件，顺序由文件名决定，别改名） */
  /* 功能面板分三页：外观 / 排版 / 操作。原来八段一路排下来，得滚半屏才看得见字体 */
  function lookTab(v) {
    var tabs = document.getElementById("lkTabs");
    if (!tabs) return;
    /* 只要三页里的一页；传进来的值不认识就退回"外观"，
       否则 data-lktab 变成别的词，三块全被 display:none 吃掉，面板开出来是空的 */
    if (v !== "look" && v !== "layout" && v !== "ops") v = "look";
    lookPanel.setAttribute("data-lktab", v);
    Array.prototype.forEach.call(tabs.querySelectorAll("button[data-lktab]"), function (b) {
      var on = b.getAttribute("data-lktab") === v;
      b.classList.toggle("on", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
  }
  (function () {
    var tabs = document.getElementById("lkTabs");
    if (!tabs) return;
    tabs.addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("button[data-lktab]") : null;
      if (b) lookTab(b.getAttribute("data-lktab"));
    });
    lookTab(lookPanel.getAttribute("data-lktab") || "look");
  })();

  /* 浮层贴着竖栏里那一项长出来：高度量完再收进视口，别半截跑屏幕外面 */
  function placeLook(anchor) {
    if (!anchor) return;
    /* 外部（控制台、测试脚本）传选择器字符串进来过，别让整条链路
       因为一个 "addgrp" 就 getBoundingClientRect 报错。 */
    if (typeof anchor === "string") anchor = document.querySelector(anchor);
    if (!anchor || typeof anchor.getBoundingClientRect !== "function") return;
    var r = anchor.getBoundingClientRect();
    lookPanel.style.left = Math.max(184, Math.round(r.right + 10)) + "px";
    lookPanel.style.top = "0px";
    var h = lookPanel.offsetHeight || 420;
    var top = Math.round(r.top - 14);
    var maxTop = window.innerHeight - h - 14;
    if (top > maxTop) top = maxTop;
    if (top < 14) top = 14;
    lookPanel.style.top = top + "px";
  }

  function openPanel(on, tab, anchor) {
    if (on) hideOtherPanels(document.getElementById("lookPanel"));
    if (on && tab) lookTab(tab);
    lookPanel.hidden = !on;
    if (on && anchor) {
      lookPanel.classList.add("pop");
      placeLook(anchor);
    } else if (!on) {
      lookPanel.classList.remove("pop");
      lookPanel.style.left = lookPanel.style.top = "";
    }
    var lookMask = document.getElementById("lookMask");
    if (lookMask) lookMask.hidden = true;
    if (setBtn) setBtn.setAttribute("aria-expanded", on ? "true" : "false");
    if (on) {
      hideMbar();
      /* 面板不许叠：功能、设置、历史、回收站、错因库、标准、导入、反馈，一次只开一层 */
      if (typeof setPanel !== "undefined" && setPanel && !setPanel.hidden) setPanel.hidden = true;
      if (histPanel && !histPanel.hidden) histPanel.hidden = true;
      if (typeof closeLib === "function") closeLib();
      if (typeof openCz === "function") openCz(false);
      if (typeof openStd === "function") openStd(false);
      if (typeof importPanel !== "undefined" && importPanel && !importPanel.hidden) {
        if (typeof closeImport === "function") closeImport(); else importPanel.hidden = true;
      }
      if (typeof fbPanel !== "undefined" && fbPanel && !fbPanel.hidden && typeof fbClose === "function") fbClose();
      if (typeof refreshStore === "function") refreshStore();
    }
  }

  setBtn.addEventListener("click", function (e) {
    e.stopPropagation();
    openPanel(lookPanel.hidden);
  });

  (function () {
    var lm = document.getElementById("lookMask");
    if (lm) lm.addEventListener("click", function () { openPanel(false); });
  })();

  document.getElementById("panelClose").addEventListener("click", function () {
    openPanel(false);
  });
