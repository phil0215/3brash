/* 2026121714：手机/窄屏左栏只剩「功能」按钮，词典入口以前跟着被藏掉；
   在功能面板的「去哪」里补一个「查词典」，点了复用原词典模块，不改它的逻辑。 */
(function () {
  var opening = false;
  function openDict() {
    if (opening) return;
    opening = true;
    setTimeout(function () {
      opening = false;
      var btn = document.querySelector('.rail-fn[data-railfn="dict"]');
      if (window.CUOTI_DICT_TOGGLE) window.CUOTI_DICT_TOGGLE(btn);
      else if (btn) btn.click();
    }, 0);
  }
  function addDictJump() {
    var grid = document.querySelector(".jump-grid");
    if (!grid || grid.querySelector('[data-jump="dict"]')) return;
    var b = document.createElement("button");
    b.type = "button";
    b.className = "jump";
    b.setAttribute("data-jump", "dict");
    b.textContent = "查词典";
    var ref = grid.querySelector('[data-jump="set"]');
    if (ref && ref.parentNode === grid) grid.insertBefore(b, ref); else grid.appendChild(b);
    grid.addEventListener("click", function (e) {
      var t = e.target && e.target.closest ? e.target.closest('[data-jump="dict"]') : null;
      if (t) openDict();
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", addDictJump);
  else addDictJump();
})();
