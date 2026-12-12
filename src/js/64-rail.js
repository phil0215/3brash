/* ===================================================================
   编辑页改成左侧一条竖栏：首页在最上，中间隔开是功能，下半部分是操作
   —— 直接把原来的按钮搬过来，点击逻辑一行不用改
   =================================================================== */
(function () {
  var rail = document.getElementById("rail");
  if (!rail) return;
  var top = document.getElementById("railTop");
  var mid = document.getElementById("railMid");
  var ops = document.getElementById("railOps");

  var back = document.getElementById("backBtn");
  if (back && top) top.appendChild(back);

  var fn = document.getElementById("setBtn");
  var std = document.getElementById("stdBtn");
  if (fn && mid) mid.appendChild(fn);
  if (std && mid) mid.appendChild(std);

  var acts = document.getElementById("topActs");
  if (acts) acts.hidden = true;           /* 回收站、设置这两个不要了 */

  var bar = document.querySelector(".bar");
  if (bar && ops) ops.appendChild(bar);
})();

