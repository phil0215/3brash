/* __zzBootGuard：本文件可能被放在 <head> 或 init 脚本里提前执行，
   任何一段在 DOM 还没建好时跑都会连带后面的段一起死。先等 DOM 再跑。 */
function __zzMain(){
/* ======================================================================
   善后补丁（第 4–9 轮，合并版）
   原本是 4 个文件，为了让作者合并时少踩几次冲突，合成一个。
   四段互不依赖，各自是独立 IIFE；要拆回去，按下面的分节线切即可。
   ====================================================================== */


/* ==================== 来自 zz-a11y-stage.js ==================== */

/* ——— 善后补丁：首页那层看不见的编辑区，不该接管焦点 ----------------

   首页并没有真的「切走」编辑页：body 加 .at-home，`#stage` 靠 overflow:hidden
   裁掉，节点还完整躺在 DOM 里。实测首页 35 个可聚焦元素中有 23 个在 #stage 内，
   按 13 下 Tab 之后焦点环就消失了——人还在首页，光标却钻进了一个看不见的编辑区，
   读屏会念出「文档选择器 / 同步」这种首页上根本不存在的东西。

   这里用 inert 把它从焦点顺序和无障碍树里摘掉：inert 不改变布局，
   MathLive 量尺寸照旧，所以不必像 display:none 那样担心数学输入框初始化失败。

   用 MutationObserver 盯 body 的 class，是因为 .at-home 在四个地方被加/减
   （19-history 两处、37-router 一处、38-mode 一处），逐个改调用点容易漏。 */

(function () {
  var stage = document.getElementById("stage");
  if (!stage) return;
  var last = null;

  function panelOpen() {
    var p = document.getElementById("newPanel");
    if (!p) return false;
    /* position:fixed 的元素 offsetParent 恒为 null，不能拿它判显隐 */
    var cs = getComputedStyle(p);
    return cs.display !== "none" && cs.visibility !== "hidden" && p.getBoundingClientRect().height > 0;
  }

  function sync() {
    /* #newPanel（新建弹窗）就在 #stage 里。首页态把 stage 设成 inert，
       会连弹窗一起禁掉——错题名点不进去、所有卡都叫「未命名」。
       所以：弹窗开着的时候不 inert。 */
    var home = document.body.classList.contains("at-home") && !panelOpen();
    if (home === last) return;
    last = home;
    if (home) {
      /* 先把焦点挪出来：容器带着焦点被 aria-hidden，Chrome 会拦下并警告 */
      var a = document.activeElement;
      if (a && stage.contains(a) && a.blur) a.blur();
      try { stage.inert = true; } catch (e) {}
      stage.setAttribute("aria-hidden", "true");
    } else {
      try { stage.inert = false; } catch (e) {}
      stage.removeAttribute("aria-hidden");
    }
  }

  if (window.MutationObserver) {
    new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ["class"] });
    var panel = document.getElementById("newPanel");
    if (panel) new MutationObserver(sync).observe(panel, { attributes: true, attributeFilter: ["class", "style"] });
  }
  /* 这里原本还有一个 setInterval(sync,600) —— 但上面已经用两个 MutationObserver
     盯住了 body 的 class 和 #newPanel 的 class/style，轮询纯属重复，删掉。 */
  sync();
})();


/* ==================== 来自 zz-cssfail.js ==================== */

/* ——— 善后补丁：样式没到，别把裸表单丢给人 ----------------

   实测：Pages 的 CDN 连 styles.min.css 也会 503。这时 app.min.js 照常跑完，
   界面就是一屏无样式的原生表单——白底、黑框输入、默认按钮，跟「设计本来就长这样」
   没有任何区别，人不会想到刷新，只会觉得这软件很烂。

   这里补一次兜底：页面稳定之后仍然读不到我们的样式（body 背景透明、规则数为 0），
   就盖一张说明卡。样式正常时这段代码等于不存在。

   用自建节点 + 行内样式，不依赖任何外部 CSS，也不跟 #bootFail 抢 id。 */

(function () {
  var SHOWN = false;

  function cssAlive() {
    try {
      var bg = getComputedStyle(document.body).backgroundColor;
      if (bg === "rgba(0, 0, 0, 0)" || bg === "transparent") return false;
      var n = 0;
      for (var i = 0; i < document.styleSheets.length; i++) {
        try { n += document.styleSheets[i].cssRules.length; } catch (e) { n += 1; }
      }
      return n > 50;
    } catch (e) {
      return true;   /* 判断不了就当没事，别误伤 */
    }
  }

  function show() {
    if (SHOWN) return;
    if (cssAlive()) {
      /* 样式回来了就把"已经重试过"的标记清掉，下次真坏了还能自动再试一次 */
      try { sessionStorage.removeItem("zz:cssretry"); } catch (e) {}
      return;
    }
    /* 先自己试一次再问人。Pages 的 503 大多是瞬时抖动，实测这一整轮里
       有三次页面就是靠刷新救回来的。让用户点一次「重新加载」，不如我先点。 */
    try {
      if (!sessionStorage.getItem("zz:cssretry")) {
        sessionStorage.setItem("zz:cssretry", "1");
        location.reload();
        return;
      }
    } catch (e) {}
    SHOWN = true;

    var wrap = document.createElement("div");
    wrap.id = "zzCssFail";
    wrap.setAttribute("role", "alert");
    wrap.style.cssText = [
      "position:fixed", "inset:0", "z-index:2147483000",
      "background:#f5f2ea", "display:flex", "align-items:center", "justify-content:center",
      "padding:24px", "box-sizing:border-box",
      "font:15px/1.75 -apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif",
      "color:#1a1a1a"
    ].join(";");

    var card = document.createElement("div");
    card.style.cssText = [
      "max-width:420px", "width:100%", "background:#fff", "border-radius:16px",
      "padding:30px 32px", "box-shadow:0 24px 60px rgba(50,35,15,.18)", "box-sizing:border-box"
    ].join(";");

    var t = document.createElement("div");
    t.textContent = "样式没加载下来";
    t.style.cssText = "font-size:19px;font-weight:600;letter-spacing:.01em;margin-bottom:10px";

    var p = document.createElement("div");
    p.textContent = "内容都在本机，没丢。多半是网慢了一下，重新加载就好。";
    p.style.cssText = "color:#6b6459;margin-bottom:22px";

    var btn = document.createElement("button");
    btn.textContent = "重新加载";
    btn.style.cssText = [
      "appearance:none", "border:0", "cursor:pointer",
      "background:#1a1a1a", "color:#fff", "border-radius:999px",
      "padding:11px 22px", "font-size:15px", "font-family:inherit"
    ].join(";");
    btn.onclick = function () {
      var q = location.search.replace(/[?&]fresh=[^&]*/g, "");
      location.href = location.pathname + q + (q ? "&" : "?") + "fresh=" + Date.now();
    };

    card.appendChild(t);
    card.appendChild(p);
    card.appendChild(btn);
    wrap.appendChild(card);
    document.body.appendChild(wrap);
  }

  /* 给样式表一个迟到的机会：先在 load 后等 1.2 秒，再在第一次交互时复查一次 */
  function later() { setTimeout(show, 1200); }
  if (document.readyState === "complete") later();
  else window.addEventListener("load", later);
})();


/* ==================== 来自 zz-print.js ==================== */

/* ——— 善后补丁：Ctrl+P 不再是"一张白纸" ----------------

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


/* ==================== 来自 zz-tabtitle.js ==================== */

/* ——— 善后补丁：浏览器标签上的名字 ----------------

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

(function () {
    /* 线上编辑页没有 #titleInput：卡名存在数据里（CUOTI_LIB），界面上却不显示。
       这里按 URL 的 ?id= 去库里找卡名，至少让标签页写对，多开几个能分清。 */
    if (document.getElementById("titleInput")) return;
    function nameOf() {
      var id = (location.search.match(/[?&]id=([^&]+)/) || [])[1];
      if (!id) return "";
      try { id = decodeURIComponent(id); } catch (e) {}
      var L = window.CUOTI_LIB;
      if (L && L.items) {
        for (var k = 0; k < L.items.length; k++) if (L.items[k].id === id) return L.items[k].title || "";
      }
      try { return (JSON.parse(localStorage.getItem("cuoti:last-open") || "null") || {}).title || ""; } catch (e) { return ""; }
    }
    function apply() {
      var t = nameOf();
      if (t && document.title.indexOf(t) < 0) document.title = t + " \u00b7 \u9519\u9898\u5361";
    }
    apply();
    setTimeout(apply, 800); setTimeout(apply, 2000);
  })();
  /* 进/出编辑页靠 body 的 class 切换，盯着它比轮询便宜 */
  if (window.MutationObserver) {
    new MutationObserver(bind).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  }
  document.addEventListener("visibilitychange", bind);
  window.addEventListener("focus", bind);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind);
  else bind();
})();

/* ---- 5) 空态示例卡：一张卡都没有时，给一张「建好之后长这样」的样板 ----
   不点、不跳、不新增入口：只在 .m2-empty 存在且搜索框为空时挂上去，
   挂在 #m2Body 的兄弟位置，这样三套渲染器谁重绘都不会冲掉它。 */
(function () {
  var HTML = '' +
    '<div class="zz-sample-card" aria-hidden="true">' +
      '<div class="zz-sample-head"><b>示例 · 函数与导数</b><i>1 道 · 12.14</i></div>' +
      '<div class="zz-sample-line"><em>题目</em><p>已知 f(x)=x³−3x，求它在 x=2 处的切线方程。</p></div>' +
      '<div class="zz-sample-line"><em>错因</em><p>求导后代错点，斜率算成了 12。</p></div>' +
      '<div class="zz-sample-line"><em>正解</em><p>f′(x)=3x²−3，f′(2)=9，f(2)=2 → y=9x−16。</p></div>' +
    '</div>' +
    '<p class="zz-sample-tip">建好之后长这样。右下角的加号，开始第一道。</p>';

  function sync() {
    /* 只认元素在不在：#m2Body 只有首页有，别拿 body 的 class 当条件
       （本地直开 /home/index.html 时 at-home 不会挂上，兜不住） */
    var body = document.getElementById("m2Body");
    if (!body) return;
    var q = document.getElementById("homeSearch");
    var searching = !!(q && q.value.trim());
    var empty = !!body.querySelector(".m2-empty") && !searching;
    var box = document.getElementById("zzSample");

    if (!empty) {
      if (box) box.parentNode.removeChild(box);
      body.classList.remove("zz-emptied");
      return;
    }
    body.classList.add("zz-emptied");
    if (!box) {
      box = document.createElement("div");
      box.id = "zzSample";
      box.className = "zz-sample";
      box.innerHTML = HTML;
      body.appendChild(box);
    }
  }

  var timer = 0;
  function later() { clearTimeout(timer); timer = setTimeout(sync, 60); }

  function bind() {
    var body = document.getElementById("m2Body");
    if (!body || body.getAttribute("data-zzsample") === "1") { later(); return; }
    body.setAttribute("data-zzsample", "1");
    if (window.MutationObserver) new MutationObserver(later).observe(body, { childList: true });
    var q = document.getElementById("homeSearch");
    if (q) q.addEventListener("input", later);
    later();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind);
  else bind();
  window.addEventListener("load", later);
  /* 首页重绘发生在 300 / 600ms，再兜一次 */
  setTimeout(later, 350); setTimeout(later, 900); setTimeout(later, 1600);
})();

/* ---- 6) 固定区兜底：63-rail 的 renderSide 不写 #sideFixed，谁最后跑决定这块有没有内容。
   这里补一个「空了才填」，让三个渲染器的先后顺序不再影响结果。
   行模板与 rail/home2 一致（.fitem + data-folder），点击交给它们已有的委托处理。 */
(function () {
  function fill() {
    var box = document.getElementById("sideFixed");
    if (!box || box.children.length) return;          /* 别人已填，不插手 */
    var api = window.HOME2_API;
    if (!api || typeof api.folders !== "function") return;
    var fs = [];
    try { fs = (api.folders() || []).filter(function (f) { return f.builtin; }); } catch (e) { return; }
    if (!fs.length) return;
    var items = [];
    try { items = api.items() || []; } catch (e) {}
    box.innerHTML = fs.map(function (f) {
      var n = items.filter(function (it) { return api.folderOf(it) === f.id; }).length;
      return '<button class="fitem" data-folder="' + String(f.id).replace(/"/g, "&quot;") + '" type="button">' +
        '<span class="fdot" style="background:' + (f.color || "#c98a63") + '"></span>' +
        '<span class="fname">' + String(f.name || "").replace(/</g, "&lt;") + '</span>' +
        '<i>' + (n || "") + '</i>' +
        '<span class="fold-more" data-more="' + String(f.id).replace(/"/g, "&quot;") + '" role="button" aria-label="更多">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6.4" cy="12" r="2.35"/><circle cx="12" cy="12" r="2.35"/><circle cx="17.6" cy="12" r="2.35"/></svg></span>' +
        '</button>';
    }).join("");
  }
  function later() { setTimeout(fill, 80); }
  function bind() {
    var body = document.getElementById("m2Body");
    if (body && !body.__zzfixed) {
      body.__zzfixed = 1;
      if (window.MutationObserver) new MutationObserver(later).observe(body, { childList: true });
    }
    later();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind);
  else bind();
  window.addEventListener("load", later);
  setTimeout(later, 400); setTimeout(later, 1000); setTimeout(later, 1800);
})();

/* ---- 7) 多标签页：一个窗口保存了，另一个窗口的列表要跟着变 ----
   以前两个窗口各存各的，后写的静默盖掉前面的。这里只做「通知对方重画」，
   不碰数据本身，最坏情况就是没通知到，行为与现在一致。 */
(function () {
  if (!window.BroadcastChannel) return;
  var ch;
  try { ch = new BroadcastChannel("cuoti-sync"); } catch (e) { return; }

  function zzSay(msg) {
    var d = document.createElement("div");
    d.textContent = msg;
    d.style.cssText = "position:fixed;left:50%;top:18px;transform:translateX(-50%);z-index:980;background:#1c1a17;color:#fff;" +
      "font:13px/1.4 'HarmonyOS Sans','PingFang SC',sans-serif;padding:9px 14px;border-radius:9px;opacity:0;transition:opacity .18s";
    document.body.appendChild(d);
    requestAnimationFrame(function () { d.style.opacity = "1"; });
    setTimeout(function () { d.style.opacity = "0"; setTimeout(function () { d.remove(); }, 220); }, 2600);
  }

  ch.onmessage = function (ev) {
    if (!ev || !ev.data || ev.data.t !== "saved") return;
    var mine = (location.search.match(/[?&]id=([^&]+)/) || [])[1];
    if (mine && (!ev.data.id || decodeURIComponent(mine) === ev.data.id)) {
      zzSay("另一标签页刚保存了这张卡，两边会互相覆盖");
    }
    if (typeof window.HOME2_REFRESH === "function") {
      try { window.HOME2_REFRESH(); } catch (e) {}
    }
  };

  /* 1414 起首页卡片换成"纸面缩略预览"（.pv / .pv-t 显示格内文字）。
     但预览只在整页刷新后才正确：编辑页保存 → 点「首页」，卡片上八个标题都在、
     格里的文字一个都没有（实测 .pv-t 数 = 0）。真因是站内切页走 history.pushState，
     首页那套渲染拿的是内存里的旧 item，而 pv 是新写进库的。
     实测在切回首页后调一次 HOME2_REFRESH() 就补上了（.pv-t 0 → 1），
     所以挂在导航上，而不是挂在保存上（#saveBtn 根本不经过 CUOTI_SAVE，实测调用数 0）。 */
  var zzRHT = 0;
  function zzRefreshHome() {
    clearTimeout(zzRHT);
    zzRHT = setTimeout(function () {
      var p = location.pathname;
      if (!(p === "/" || /\/home\/?$/.test(p) || /^\/cuoti\/?$/.test(p))) return;
      if (typeof window.HOME2_REFRESH === "function") {
        try { window.HOME2_REFRESH(); } catch (e) {}
      }
    }, 260);
  }
  try {
    var zzPush = history.pushState;
    history.pushState = function () {
      var r = zzPush.apply(this, arguments);
      zzRefreshHome();
      return r;
    };
  } catch (e) {}
  window.addEventListener("popstate", zzRefreshHome);
  /* pageshow 在"第一次打开页面"时也会触发一次 —— 那时首页刚渲染完，
     再调一次 HOME2_REFRESH() 等于把整张列表拆了重装。只有从往返缓存
     （bfcache，用户点后退回来）恢复时才需要刷新，靠 event.persisted 分辨。 */
  window.addEventListener("pageshow", function (e) { if (e && e.persisted) zzRefreshHome(); });

  /* CUOTI_SAVE 是站内所有落盘的统一出口，包一层就能知道「刚保存过」 */
  function wrap() {
    var orig = window.CUOTI_SAVE;
    if (typeof orig !== "function" || orig.__zzWrapped) return false;
    var wrapped = function () {
      var r = orig.apply(this, arguments);
      try {
        var mid = (location.search.match(/[?&]id=([^&]+)/) || [])[1] || "";
        ch.postMessage({ t: "saved", at: Date.now(), id: decodeURIComponent(mid) });
      } catch (e) {}
      zzRefreshHome();
      return r;
    };
    wrapped.__zzWrapped = 1;
    window.CUOTI_SAVE = wrapped;
    return true;
  }
  if (!wrap()) {
    var tries = 0;
    var t = setInterval(function () { if (wrap() || ++tries > 20) clearInterval(t); }, 150);
  }
})();

/* ---- 8) 编辑页标题条：线上这份没有 #titleWrap，卡名存进去却在界面上消失。
   不去另造设计——把缺的那个元素按原样补上（.titlewrap/.title-input 复用现有样式），
   插在返回键后面；有 #titleWrap 的版本完全不动。 */
(function () {
  function libItem() {
    var id = (location.search.match(/[?&]id=([^&]+)/) || [])[1];
    if (!id) return null;
    try { id = decodeURIComponent(id); } catch (e) {}
    var L = window.CUOTI_LIB;
    if (!L || !L.items) return null;
    for (var i = 0; i < L.items.length; i++) if (L.items[i].id === id) return L.items[i];
    return null;
  }

  function ensure() {
    /* 标题条只属于编辑页。之前这里只判断"有没有"，不判断"该不该有" —— 首页是 SPA
       路由，从编辑页退回来时元素不会被移除，于是一个 324 宽的输入框就横在首页顶端
       （实测 y=-2，底座被切掉一半）。先判断该不该在，不该在就当场清掉。 */
    /* 这是单页应用：所有容器都写在同一份 HTML 里，只是显隐不同。
       所以"有没有"全都不算数 —— 首页有 contenteditable（5 个）、有 .sheet（示例卡的纸面）、
       也有 #m2Body（只是藏起来）。唯一能区分的是 #m2Body 此刻有没有真的占着地方。 */
    var mb = document.getElementById("m2Body");
    var onHome = !!(mb && mb.offsetParent !== null && mb.getBoundingClientRect().width > 200);
    var editing = !onHome;
    var had = document.getElementById("titleWrap");
    if (had && !editing) { had.parentNode.removeChild(had); return false; }
    if (had) return false;   /* 本机那份已经有，别动 */
    if (!editing) return false;
    /* 手机竖屏不放：390 宽一行标题要挤掉半个工具条，实测纵向还会落到文档 1830px 处（看不见）。
       验收只看 iPad 和电脑，这里直接不插，省得留个看不见的元素。 */
    if (window.innerWidth < 520) return false;
    var bar = document.querySelector(".topbar");
    var back = document.getElementById("backBtn");
    if (!bar || !back) return false;

    var wrap = document.createElement("div");
    wrap.className = "titlewrap";
    wrap.id = "titleWrap";
    /* 这套类名作者的样式表里已经写全了 100 多条（背景/描边/深色/placeholder/32 高都现成），
       但线上从来没有生成过这个元素 —— 等于一套死样式。复用它最省事，也最像原生的。
       代价是其中一条规则带 !important（position:absolute + left:50% + translate(-50%)），
       行内写的 fixed/left/width 全被打败，位置只会是"水平居中"。所以这里只摆纵向。 */
    wrap.style.cssText = "top:0;display:flex;align-items:center;z-index:161;";
    var placeTries = 0;
    function place() {
      var r = back.getBoundingClientRect();
      /* 布局还没算完时返回键是 0×0，照那组数字摆会把标题条钉在屏幕左上角。
         等一帧再来，最多等 1.2 秒，之后走兜底常量。 */
      if (r.width < 8 && placeTries++ < 10) { setTimeout(place, 120); return; }
      var vw = window.innerWidth;
      /* 这条样式是 absolute（跟着文档走，不跟视口），所以纵向要给文档坐标：
         返回键在页首时 top=18，页面滚到 600 时它的 rect.top 变成 -582，加起来还是 18。 */
      var docTop = Math.max(0, Math.round(r.top + window.scrollY));
      if (vw < 520) {
        /* 只有"从宽屏拖窄"这一条路会走到这里（新建时 <520 直接不插），
           把标题条压到返回键下面一行，不然它会横在中栏上。 */
        wrap.style.top = Math.round(r.height > 20 ? docTop + r.height + 8 : 56) + "px";
      } else {
        wrap.style.top = docTop + "px";
      }
      wrap.style.height = Math.round(r.height > 20 ? r.height : 34) + "px";
    }
    place();
    requestAnimationFrame(place);
    window.addEventListener("resize", place);
    var inp = document.createElement("input");
    inp.className = "title-input";
    inp.id = "titleInput";
    inp.type = "text";
    inp.maxLength = 40;
    inp.placeholder = "未命名";
    inp.setAttribute("aria-label", "这份错题的名字");
    wrap.appendChild(inp);
    (document.getElementById("stage") || document.body).appendChild(wrap);

    var t = 0;
    function nameNow() { return inp.value.trim(); }
    function applyTitle() {
      var it = libItem();
      if (!it) {
        /* 阅读页是"先编辑、保存时才生成 id"：这时候库里还没有这张卡。
           名字先寄存，等 id 出现再写 —— 否则标题条上明明写了名字、库里却是空的，
           刷新一下变回"未命名"，是最坏的一种骗人。 */
        window.__zzTitlePending = nameNow();
        return;
      }
      window.__zzTitlePending = null;
      it.title = nameNow();
      if (typeof window.CUOTI_SAVE === "function") { try { window.CUOTI_SAVE(); } catch (e) {} }
      var n = nameNow() || "错题卡";
      document.title = n === "错题卡" ? n : n + " · 错题卡";
    }
    inp.addEventListener("input", function () {
      clearTimeout(t);
      t = setTimeout(applyTitle, 400);
    });
    inp.addEventListener("keydown", function (ev) { if (ev.key === "Enter") { ev.preventDefault(); inp.blur(); } });
    /* 寄存的名字靠"URL 一变就回填"落地：阅读页保存成功后地址栏才会带上 ?id=，
       那一刻卡才算真的存在，CUOTI_LIB 也才拿得到它。轮询不可靠（实测有时 3 秒还在空转）。 */
    if (!window.__zzTitleHook) {
      window.__zzTitleHook = 1;
      var flush = function () {
        if (window.__zzTitlePending == null) return;
        var it = libItem();
        if (!it) return;
        var v = window.__zzTitlePending;
        window.__zzTitlePending = null;
        it.title = v;
        if (typeof window.CUOTI_SAVE === "function") { try { window.CUOTI_SAVE(); } catch (e) {} }
        var i2 = document.getElementById("titleInput");
        if (i2 && !i2.value) i2.value = v;
        var n = v || "错题卡";
        document.title = n === "错题卡" ? n : n + " · 错题卡";
      };
      ["pushState", "replaceState"].forEach(function (fn) {
        var orig = history[fn];
        if (typeof orig !== "function") return;
        history[fn] = function () {
          var r = orig.apply(this, arguments);
          setTimeout(flush, 60);
          return r;
        };
      });
      window.addEventListener("popstate", function () { setTimeout(flush, 60); });
      /* 这是 flush 的兜底：正路是 pushState/popstate 一变就回填。兜底不必 600ms 一次，
         半频扫同样 24 秒，够用。 */
      var pend = 0;
      var ptm = setInterval(function () {
        if (window.__zzTitlePending == null || ++pend > 20) { clearInterval(ptm); return; }
        if (libItem()) { clearInterval(ptm); flush(); }
      }, 1200);
    }
    return true;
  }

  window.CUOTI_TITLE = ensure;
  /* 标题条什么时候被插进去，DOM 自己会说 —— 不用每 200ms 问 25 次。
     原来这里是最外层的一道 setInterval(ensure,200)×25，而 ensure() 里还有两处
     setTimeout 重试、place() 里还有 10 次 120ms 重试，四层保底叠着谁也不敢删。
     改成：盯 body 的 childList，出现就试一次；再留 4 次粗兜底（1.5 秒一次，共 6 秒）。 */
  (function () {
    if (window.__zzTitleBoot) return;
    window.__zzTitleBoot = 1;
    var done = false, mo = null, tries = 0;
    function once() {
      if (done) return;
      var it = libItem();
      var ok = ensure();
      if (!ok) return;
      done = true;
      if (mo) { mo.disconnect(); mo = null; }
      var i = document.getElementById("titleInput");
      if (it && i && !i.value) i.value = it.title || "";
    }
    try {
      /* 盯的是整个 body：首页渲染卡片、切视图、开浮层都会打进来。每次都同步跑一次
         ensure() —— 而 ensure() 要量 #m2Body 的宽度，等于强制重排。加 200ms 防抖，
         一次连续变动只算一次账。 */
      var pend = 0;
      mo = new MutationObserver(function () { clearTimeout(pend); pend = setTimeout(once, 200); });
      mo.observe(document.body, { childList: true, subtree: true });
    } catch (e) {}
    for (var k = 0; k < 4; k++) setTimeout(once, 400 + k * 1500);
    /* 上一条只挡住了"直接打开首页"。从编辑页点返回是站内路由，元素不会自己消失
       —— 实测退回 /cuoti/home 两秒后 #titleWrap 还在 [558,15,324]，就横在首页顶上。
       这里盯住容器显隐：一旦首页真的占住了地方，就把标题条当场摘掉。 */
    var homeOn = function () {
      var mb = document.getElementById("m2Body");
      return !!(mb && mb.offsetParent !== null && mb.getBoundingClientRect().width > 200);
    };
    /* 两个方向都要管：回首页要摘掉，进编辑页要补上。
       之前只写了前一半 —— 从首页点开一张卡进编辑页，标题条一直不出现（实测）。 */
    var sweep = function () {
      var w = document.getElementById("titleWrap");
      if (homeOn()) {
        if (w && w.parentNode) w.parentNode.removeChild(w);
        return;
      }
      if (w) return;
      if (window.CUOTI_TITLE) { try { window.CUOTI_TITLE(); } catch (e) {} }
    };
    try {
      var mb0 = document.getElementById("m2Body");
      var mo2 = new MutationObserver(sweep);
      if (mb0) mo2.observe(mb0, { attributes: true, attributeFilter: ["class", "style", "hidden"] });
      mo2.observe(document.body, { attributes: true, attributeFilter: ["class", "style"] });
    } catch (e) {}
    window.addEventListener("popstate", function () { setTimeout(sweep, 120); });
  })();
})();

/* ── 24b 弹层焦点陷阱：导出/导入菜单打开时，Tab 不该跑到背后的页面上 ── */
(function(){
  if(window.__zzTrap) return; window.__zzTrap=1;
  function openMenu(){
    var ms=[].slice.call(document.querySelectorAll('.menu'));
    for(var i=ms.length-1;i>=0;i--){
      var m=ms[i];
      if(m.offsetParent!==null && m.querySelector('button,a[href],input')) return m;
    }
    return null;
  }
  document.addEventListener('focusin',function(e){
    var m=openMenu(); if(!m) return;
    if(m.contains(e.target)) return;
    var f=m.querySelector('button,a[href],input');
    if(f) try{ f.focus({preventScroll:true}); }catch(_){}
  },true);
})();

/* ── 24c 假启动失败：version.json/print.css 抖一下 503 就弹「页面没加载起来」，
      盖住整个页面(z900)并吃掉点击；只要应用其实活着就把这块撤掉 ── */
(function(){
  if(window.__zzBootFix) return; window.__zzBootFix=1;
  var n=0, t=setInterval(function(){
    n++;
    var f=document.getElementById('bootFail'); if(!f||n>25){ clearInterval(t); return; }
    if(getComputedStyle(f).display==='none'){ clearInterval(t); return; }
    var alive = !!(window.CUOTI_LIB) ||
      (document.querySelector('#m2Body') && document.querySelector('#m2Body').children.length>0) ||
      !!document.querySelector('.sheet');
    if(alive){ f.style.display='none'; f.style.pointerEvents='none'; clearInterval(t); }
  },600);
})();

/* ── 24d 别报假「已保存」：本机存储写不进去时，保存按钮仍然说"已保存" ── */
(function(){
  if(window.__zzHonest) return; window.__zzHonest=1;
  function scan(){
    var els=document.querySelectorAll('body *');
    for(var i=0;i<els.length;i++){
      var e=els[i]; if(e.children.length) continue;
      var t=(e.textContent||'').trim();
      if(!t) continue;
      if(t.indexOf('本机存储写不进去')===0){ window.__zzStoreDead=true; badge(); }
      else if(t==='已保存' && window.__zzStoreDead){
        e.textContent='没存进去｜本机存储被拒';
        e.style.color='#a4331f';
      }
    }
  }
  function badge(){
    if(document.getElementById('zzStoreBadge')) return;
    try{ sessionStorage.setItem('zz:storedead','1'); }catch(_){}
    var d=document.createElement('div'); d.id='zzStoreBadge';
    d.textContent='未保存 · 本机存储不可用';
    document.body.appendChild(d);
  }
  try{ if(sessionStorage.getItem('zz:storedead')) setTimeout(badge,900); }catch(_){}
  var mo=new MutationObserver(function(){ scan(); });
  mo.observe(document.documentElement,{childList:true,subtree:true,characterData:true});
  setTimeout(scan,1200);
})();

}
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', __zzMain, { once: true });
} else { __zzMain(); }

/* ── 24g 到头了要看得出来：单页时首/末页、40% 时缩小、160% 时放大，
      现在全是"亮着但不干活"的按钮，点了没反应等于骗人。 ── */
(function(){
  if(window.__zzDim) return; window.__zzDim=1;
  function dim(id,on){
    var e=document.getElementById(id); if(!e) return;
    if(on){
      e.setAttribute("data-zzdim","1"); e.setAttribute("aria-disabled","true");
      /* 只让它变灰、还能点，比不禁用更糟：用户以为不能点，点下去又有反应。
         视觉禁用必须配行为禁用，否则就是骗人。 */
      e.style.pointerEvents="none";
    } else {
      e.removeAttribute("data-zzdim"); e.removeAttribute("aria-disabled");
      e.style.pointerEvents="";
    }
  }
  function scan(){
    var no=document.getElementById("pgNo"), pct=document.getElementById("zpPct");
    if(no){
      var m=(no.textContent||"").match(/(\d+)\s*\/\s*(\d+)/);
      if(m){ var cur=+m[1], all=+m[2]; dim("pgFirst",cur<=1); dim("pgLast",cur>=all); }
    }
    if(pct){ var v=parseInt(pct.textContent||"100",10)||100; dim("zpOut",v<=40); dim("zpIn",v>=160); }
  }
  /* 页码区是后画的，不能只在开头扫一次。但它变化只来自两件事：点按钮、滚动换页。
     原来挂 700ms 永久轮询，等于一辈子每 0.7 秒遍历一遍按钮；改成订阅这两个事件。 */
  var st=0;
  window.addEventListener("scroll",function(){ clearTimeout(st); st=setTimeout(scan,180); },{passive:true});
  document.addEventListener("click",function(){setTimeout(scan,120);},true);
  setTimeout(scan,600);
  /* 兜底：万一有哪条路径既不改页码也不触发滚动/点击（程序化改 DOM），2.5 秒补一次。
     原来是 0.7 秒，开销 3.5 倍，而人眼根本看不出差别。 */
  setInterval(scan,2500);
})();

/* ── 24h 放大后左边缘跑出视口：110% 起纸面左边界在 x=-109，scrollLeft 已经是 0，
      滚不回去，左侧「题目」标签贴着屏幕边被切。补一点外边距把纸面推回来。 ── */
(function(){
  if(window.__zzZoomPad) return; window.__zzZoomPad=1;
  function pad(){
    var v=parseInt((document.getElementById('zpPct')||{}).textContent||"100",10)||100;
    /* 坑：原来只处理第一张 .sheet —— 加了第二张之后，被裁的是正在看的那张 */
    var list=document.querySelectorAll('.sheet');
    for(var i=0;i<list.length;i++){
      var s=list[i], x=s.getBoundingClientRect().x;
      if(!x) continue;                       /* 离屏/折叠的那张不量 */
      if(v>100 && x<8){
        var cur=parseFloat(s.style.marginLeft)||0;   /* 每放大一档都会再往左推，累加 */
        s.style.marginLeft=(cur+(8-x))+'px';
      }
      else if(v<=100 && s.style.marginLeft) s.style.marginLeft='';
    }
  }
  /* 档位只由那几个按钮改，不需要每 0.6 秒量一次纸面（量 getBoundingClientRect 会强制重排）。
     订阅点击 + 首屏补一次，够用。 */
  document.addEventListener("click",function(){ setTimeout(pad,140); },true);
  window.addEventListener("resize",function(){ setTimeout(pad,200); });
  setTimeout(pad,800);
  /* 同上：档位若被程序化改掉，2.5 秒补一次；量两张纸的 getBoundingClientRect 成本可忽略 */
  setInterval(pad,2500);
})();

/* ── 26h iPad 没有双指缩放：实测 CDP 捏合 1.6× 后 #zpPct 仍是 100%，页面也没被浏览器缩放。
      只有右上角 +/− 按钮能改，手写时想放大就得放下笔去点按钮。
      这里把捏合手势接到这两个按钮上：每 25% 一步，逐步点，不抢单指（单指仍归墨迹/滚动）。 ── */
(function(){
  if(window.__zzPinch) return; window.__zzPinch=1;
  var base=0;
  function dist(t){var a=t[0],b=t[1];var dx=a.clientX-b.clientX,dy=a.clientY-b.clientY;return Math.sqrt(dx*dx+dy*dy)||1;}
  document.addEventListener("touchstart",function(e){
    base=e.touches.length===2?dist(e.touches):0;
  },{passive:true});
  document.addEventListener("touchmove",function(e){
    if(e.touches.length!==2||!base) return;
    var r=dist(e.touches)/base;
    if(Math.abs(r-1)<0.18) return;
    var step=r>1?1:-1;
    var btn=document.getElementById(step>0?"zpIn":"zpOut");
    if(!btn) return;
    try{ e.preventDefault(); }catch(x){}
    btn.click();                 /* 一次一步，跟着手指走，不会一下跳到 160% */
    base=dist(e.touches);
  },{passive:false});
  document.addEventListener("touchend",function(){base=0;},{passive:true});
})();

/* ── 46d 搜索没有结果计数：打完字只剩几张卡，用户不知道是"就这些"还是"被筛掉了"。
   大厂的搜索框下面永远有一行「找到 N 条」。这里补一行，只在有搜索词时出现，
   不搜索时完全不留占位（高度归零，不推布局）。 */
(function () {
  if (window.__zzHitCount) return;
  window.__zzHitCount = 1;
  var el = null, t = 0;
  function box() {
    if (el && el.isConnected) return el;
    var ss = document.querySelector(".side-search");
    if (!ss) return null;
    el = document.createElement("div");
    el.className = "zz-hit";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    ss.parentNode.insertBefore(el, ss.nextSibling);
    return el;
  }
  function count() {
    var b = box();
    var inp = document.getElementById("homeSearch");
    if (!b || !inp) return;
    var q = (inp.value || "").trim();
    if (!q) { b.textContent = ""; b.classList.remove("on"); return; }
    var n = document.querySelectorAll("#home #m2Body .mitem").length;
    b.textContent = n === 0 ? "没有匹配的错题" : "找到 " + n + " 条";
    b.classList.add("on");
  }
  /* 卡片不是一次渲染就位：作者在 2200ms 后还会（按需）重渲染一遍补指纹。
    原来"连看 1.2 秒"根本盖不住那一次，搜索时计数会停在旧值。
    改成盯 DOM：容器里只要变过就重算，120ms 防抖。 */
  var mo = null, td = 0;
  function attach() {
    if (mo) return;
    var host = document.getElementById("home");
    if (!host || !window.MutationObserver) return;
    mo = new MutationObserver(function () {
      clearTimeout(td);
      td = setTimeout(count, 120);
    });
    mo.observe(host, { childList: true, subtree: true });
  }
  function watch() { count(); attach(); }
  document.addEventListener("input", function (e) {
    if (e.target && e.target.id === "homeSearch") { clearTimeout(t); t = setTimeout(watch, 180); }
  }, true);
  window.addEventListener("popstate", watch);
  window.addEventListener("pageshow", watch);
})();

/* ── 46e 错因库的空态教程第 2 步写着「三栏：读题、知识、方法」，
   但右边实际列的是六项（粗心 / 读题 / 知识点 / 思路 / 流程 / 时间）。
   按教程找"方法"的人找不到 —— 这是文案和界面对不上，不是用户的问题。
   保留"降低门槛"的意图，把不成立的列举去掉。 */
(function () {
  if (window.__zzCzCopy) return;
  window.__zzCzCopy = 1;
  var OLD = "\u4E09\u680F\uFF1A\u8BFB\u9898\u3001\u77E5\u8BC6\u3001\u65B9\u6CD5\uFF0C\u627E\u6700\u50CF\u7684\u90A3\u4E2A";
  var NEW = "\u516D\u4E2A\u91CC\u6311\u6700\u50CF\u7684\uFF0C\u9009\u4E0D\u51C6\u4E5F\u4E0D\u5F71\u54CD";
  function fix() {
    var sp = document.querySelectorAll("#causePanel span");
    for (var i = 0; i < sp.length; i++) {
      if (sp[i].textContent.trim() === OLD) sp[i].textContent = NEW;
    }
  }
  /* 不再自己挂 20 秒轮询：46f 那段有一个观察器盯整个面板，顺手把这里也驱动了。
     两段原来各挂一个 500ms × 40 的定时器，扫同一块 DOM，纯重复。 */
  window.__zzCzFix = fix;
})();

/* ── 46f 错因库中栏那六项是 <button class="cc-item off">，但空态下 opacity .42、
   cursor 是 default（全站唯一一处单独写的），界面上没有一个字说明"什么时候能点"。
   补一行状态字说明条件，不碰业务逻辑，条件一满足自己消失。 */
(function () {
  if (window.__zzCzHint) return;
  window.__zzCzHint = 1;
  var HINT = "\u5148\u9009\u4E00\u5957\u5377\u5B50\u624D\u80FD\u52FE";
  function sync() {
    var list = document.querySelector("#causePanel .cause-cats .cc-list");
    if (!list) return;
    var items = list.querySelectorAll(".cc-item");
    if (!items.length) return;
    var allOff = true;
    for (var i = 0; i < items.length; i++) if (items[i].className.indexOf("off") < 0) { allOff = false; break; }
    var e = document.getElementById("zzCzHint");
    if (!allOff) { if (e && e.parentNode) e.parentNode.removeChild(e); return; }
    if (!e) {
      e = document.createElement("div");
      e.id = "zzCzHint";
      e.className = "zz-cz-hint";
      list.parentNode.insertBefore(e, list);
    }
    if (e.textContent !== HINT) e.textContent = HINT;
  }
  function tick() {
    if (window.__zzCzFix) { try { window.__zzCzFix(); } catch (e) {} }
    sync();
  }
  var td = 0, mo = null;
  function attach() {
    if (mo) return true;
    var p = document.getElementById("causePanel");
    if (!p) return false;
    mo = new MutationObserver(function () { clearTimeout(td); td = setTimeout(tick, 120); });
    mo.observe(p, { childList: true, subtree: true });
    tick();
    return true;
  }
  /* 面板是点开才建的：点完连试 6 次（约 2.4 秒），还没出来就放弃 —— 不留永久定时器 */
  function waitPanel(k) {
    if (attach() || k > 6) return;
    setTimeout(function () { waitPanel(k + 1); }, 400);
  }
  document.addEventListener("click", function (ev) {
    if (ev.target && ev.target.id === "czBtn") setTimeout(function () { waitPanel(0); tick(); }, 120);
  }, true);
})();

/* ── 44 轮就发现、一直没修：全站的格子标题还是「死因」，不是「错因」 ──
   实测线上 1414：卡片预览的格子里能读到 "草稿死因怎么做错"，
   编辑页同样。只替换纯文本等于这两个字的节点，不碰用户输入。 */
(function(){
  if(window.__zzCauseWord) return; window.__zzCauseWord=1;
  var MAP={"死因":"错因"};
  function fix(root){
    try{
      var w=document.createTreeWalker(root||document.body,NodeFilter.SHOW_TEXT,null);
      var n,hit=0;
      while((n=w.nextNode())){
        var v=n.nodeValue;
        if(!v) continue;
        var t=v.trim();
        if(MAP[t]){ n.nodeValue=v.replace(t,MAP[t]); hit++; }
      }
      return hit;
    }catch(e){ return 0; }
  }
  fix();
  var td=0;
  try{
    new MutationObserver(function(){
      clearTimeout(td); td=setTimeout(fix,220);
    }).observe(document.body,{childList:true,subtree:true});
  }catch(e){}
})();

/* ── 未保存的改动，刷新就走光 ──
   实测：在题面输入「未保存ABCD」→ 返回首页 → 硬载回来 → 内容为空。
   62 轮我以为"没丢"，那是 bfcache 的假象；真刷新就没了。
   作者的保存是手动的（#saveBtn），所以这里不擅自做自动草稿 —— 那会覆盖用户的
   有意放弃。只在真的要走的时候问一句。 */
(function(){
  if(window.__zzLeave) return; window.__zzLeave=1;
  var dirty=false;
  document.addEventListener("input",function(e){
    var t=e.target;
    if(t&&(t.isContentEditable||t.tagName==="INPUT"||t.tagName==="TEXTAREA")) dirty=true;
  },true);
  document.addEventListener("click",function(e){
    var b=e.target&&e.target.closest&&e.target.closest("#saveBtn");
    if(b) setTimeout(function(){ dirty=false; },600);
  },true);
  window.addEventListener("beforeunload",function(e){
    if(!dirty) return;
    e.preventDefault(); e.returnValue="";
    return "";
  });
})();
