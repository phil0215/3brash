/* ===================================================================
   关于 / 条款 / 隐私：走向公开要备的东西，一处讲清楚
   =================================================================== */
(function () {
  var panel = document.getElementById("aboutPanel");
  var open = document.getElementById("aboutBtn");
  if (!panel || !open) return;
  function show() {
    try { if (window.hideOtherPanels) window.hideOtherPanels(panel); } catch (e) {}
    panel.hidden = false;
    document.body.classList.add("no-scroll");
  }
  function hide() {
    panel.hidden = true;
    document.body.classList.remove("no-scroll");
  }
  open.addEventListener("click", show);
  var b = document.getElementById("aboutBack"), c = document.getElementById("aboutClose");
  if (b) b.addEventListener("click", hide);
  if (c) c.addEventListener("click", hide);
  panel.addEventListener("click", function (e) { if (e.target === panel) hide(); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && !panel.hidden) hide();
  });
  window.openAbout = show;
})();
