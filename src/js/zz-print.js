/* ---------------- 善后补丁：Ctrl+P 不再是"一张白纸" ----------------

   打印样式里写着 `body > *:not(#print-root){display:none}`，
   而 #print-root 只有走「导出」那条链路时才会被填上。
   于是直接按 Ctrl+P / 菜单打印，得到的是一张几乎全白的 A4——
   实测 1121 字节、渲染出来只有顶部一条灰线。

   试过在 beforeprint 时把 .sheet 克隆进 #print-root：纸面出来了，
   但 MathLive 那几格是自绘的，克隆过去是空的，等于把学生写的解题过程吞掉。
   所以放弃"自己造一份打印稿"，改成把 Ctrl+P 导到应用自己的导出口：

   导出 → PDF 这条路是好的（实测 49KB、A4 595×842pt、一页一张、带日期文件名），
   菜单文案本身就写着"PDF 直接下载文件，一页一张 A4"，不需要再解释。 */

(function () {
  document.addEventListener("keydown", function (e) {
    if (!(e.ctrlKey || e.metaKey)) return;
    if (e.key !== "p" && e.key !== "P") return;
    var btn = document.getElementById("exportBtn");
    /* 首页没有导出按钮：那里的人多半是想打印整本，交给浏览器默认行为 */
    if (!btn || btn.offsetParent === null) return;
    e.preventDefault();
    btn.click();
  }, true);
})();
