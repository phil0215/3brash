/* ---------------- 善后补丁：浏览器标签上的名字 ----------------

   实测：建好一张叫「台式机标题A」的卡，进编辑页后，页面上找不到任何显示这个名字的元素
   （线上连 #titleWrap 都没有了）。名字只活在首页卡片上，进了编辑器就消失。
   手机端更明显：一次只看得见一屏，20 道题翻来翻去，不知道自己在改哪张。

   版面我不敢动（那要重排题干条，属于作者的设计决定）。能做且不会错的是标签页：
   把当前卡的名字写进 document.title，浏览器标签、手机任务切换器、历史记录都跟着变。
   开五个标签页时，至少能分清哪个是哪个。

   读的是 #titleInput（仓库里在 .titlewrap 里，默认 hidden，值仍然是真的）。
   元素不在就什么都不做，纯降级。 */

(function () {
  var last = "";

  function sync() {
    var input = document.getElementById("titleInput");
    var t = input && input.value ? input.value.trim() : "";
    if (t === last) return;
    last = t;
    document.title = t ? t + " · 错题卡" : "错题卡";
  }

  function bind() {
    var input = document.getElementById("titleInput");
    if (input && !input.__zzBound) {
      input.__zzBound = true;
      input.addEventListener("input", sync);
      input.addEventListener("change", sync);
    }
    sync();
  }

  /* 进/出编辑页靠 body 的 class 切换，盯着它比轮询便宜 */
  if (window.MutationObserver) {
    new MutationObserver(bind).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  }
  document.addEventListener("visibilitychange", bind);
  window.addEventListener("focus", bind);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind);
  else bind();
})();
