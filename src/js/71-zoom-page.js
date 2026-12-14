/* ===================================================================
   右下角那条：跳页 + 缩放。
   一张错题卡就是一页（#pages > section.sheet），题多了能到七八页，
   滚着找太慢。所以给三件事：
     1. ⤒ 第一页 / ⤓ 最后一页（点一下就到）
     2. 中间写「1 / 5」，点开可以直接输页码
     3. − 100% +，跟 WPS 一样；Ctrl/⌘ + 滚轮也能缩
   缩放只作用于 #pages，左栏、顶栏、面板都不动。
   =================================================================== */
(function () {
  var ZKEY = "cuoti:zoom";
  /* 一档 3%。10% 像开关，5% 还是"一动就一大截"。
     1.4 倍已经能把格子里的小字看得很清楚，再大只会横向溢出。 */
  var MIN = 0.5, MAX = 1.4, STEP = 0.03;

  var z = 1;
  try {
    var saved = parseFloat(localStorage.getItem(ZKEY) || "1");
    if (saved >= MIN && saved <= MAX) z = saved;
  } catch (e) {}

  var bar = null, pctEl = null, noEl = null, jumpEl = null, listEl = null;
  var wcTimer = 0;
  /* 平滑滚动是渐进的，中途每一帧都会重算"当前第几页"，页码会先跳 5 再跳 6。
     点下去就锁半秒，先按你要去的那页显示。 */
  var lockUntil = 0;

  function pagesEl() { return document.getElementById("pages"); }

  function sheetList() {
    var p = pagesEl();
    if (!p) return [];
    var out = [];
    for (var i = 0; i < p.children.length; i++) {
      var el = p.children[i];
      if (el.tagName === "SECTION" && el.classList.contains("sheet")) out.push(el);
    }
    return out;
  }

  function curIndex() {
    var list = sheetList();
    if (!list.length) return 0;
    /* 滚到底就是最后一页 —— 不这么写，最后一页永远差半个视口，页码停在 n-1 */
    var de = document.documentElement;
    if (window.scrollY + window.innerHeight >= de.scrollHeight - 8) return list.length - 1;
    var line = window.scrollY + window.innerHeight * 0.34;
    var idx = 0;
    for (var i = 0; i < list.length; i++) {
      var top = list[i].getBoundingClientRect().top + window.scrollY;
      if (top <= line) idx = i;
    }
    return idx;
  }

  function goTo(i) {
    var list = sheetList();
    if (!list.length) return;
    i = Math.max(0, Math.min(list.length - 1, i));
    var top = list[i].getBoundingClientRect().top + window.scrollY - 62;
    try {
      window.scrollTo({ top: top, behavior: "auto" });
    } catch (e) {
      window.scrollTo(0, top);
    }
    lockUntil = Date.now() + 700;
    paintNo(i);
  }

  function paintNo(i) {
    if (!noEl) return;
    var n = sheetList().length;
    if (!n) { noEl.textContent = "—"; return; }
    noEl.textContent = (i + 1) + " / " + n;
  }

  function paintPct() {
    if (!pctEl) return;
    pctEl.textContent = Math.round(z * 100) + "%";
  }

  var lastZ = 1;
  var baseW = 0;
  /* 左边多留出来的滚动余量。只有"以屏幕左侧为锚点放大"时才长，
     平时是 0 —— 否则滑到最左会先撞上一大片空白。 */
  var leadPx = 0;
  /* 一次连续缩放（滚轮连推、连点）必须钉死在同一个元素上：
     每帧重新 elementFromPoint，画面一动命中的就是隔壁元素，比例一换，
     几帧下来就悄悄漂几十像素，看着像"缩放的时候画面自己滑"。 */
  var lockAnchor = null, lockAx = 0, lockAy = 0, lockPt = null, lockAt = 0;

  /* transform 不占布局位：放大后左右溢出的那半截，浏览器只把一点零头算进
     scrollWidth，而 scrollX 又永远 >= 0 —— 左边溢出去的部分根本滚不回来，
     草稿正好在纸的左边，于是就"看不见也滑不回去"。
     解法：把 #pages 的布局宽度锁死，左右各给 (z-1)*宽/2 的外边距，让它的
     视觉左边界正好落在 0，多出来的宽度全在右侧，横向就能一路拖到头。
     宽度必须先锁成 px，否则块级的 auto 宽度会被 margin 吃掉，纸越缩越窄。 */
  function zoomBox(p, vw) {
    if (!baseW) {
      p.style.width = "";
      p.style.marginLeft = "0px";
      p.style.marginRight = "0px";
      baseW = p.offsetWidth;
    }
    if (baseW) p.style.width = baseW + "px";
    if (z <= 1.0001) {
      /* 没放大时左右 auto，纸老老实实居中 */
      p.style.marginLeft = "auto";
      p.style.marginRight = "auto";
      leadPx = 0;
      return 0;
    }
    var pad = (z - 1) * baseW / 2;
    var cap = Math.ceil((z - 1) * vw);
    if (leadPx > cap) leadPx = cap;
    p.style.marginLeft = (pad + leadPx).toFixed(1) + "px";
    p.style.marginRight = pad.toFixed(1) + "px";
    return pad;
  }

  function applyZoom(keepAnchor, pt) {
    var p = pagesEl();
    if (!p) return;
    paintPct();

    var vw = window.innerWidth || 1200;
    var vh = window.innerHeight || 800;
    var pH = p.offsetHeight;
    var st0 = window.scrollY || 0;
    var sx0 = window.scrollX || 0;
    var maxBeforeY = Math.max(0, document.documentElement.scrollHeight - vh);
    var atTop = st0 <= 2;
    var atBottom = st0 >= maxBeforeY - 3;

    /* 高度没变、比例也没变，就不用再来一遍（sync 每次都调这儿）。
       baseW 被清掉（转屏）时必须重算，不能在这儿走出去 */
    if (baseW && p.style.transform && Math.abs(z - lastZ) < 0.0001 && p.getAttribute("data-ph") === String(pH)) return;

    /* 缩放要围着"鼠标指着的那一点"转，不能老围着屏幕中心。
       滚轮缩放把鼠标坐标传进来；点 +/- 没有鼠标语义，退回视口中心 42% 高。 */
    var anchor = null, ax = 0, ay = 0;
    var probeX = pt ? Math.max(0, Math.min(vw, Math.round(pt.x))) : Math.round(vw * 0.5);
    var probeY = pt ? Math.max(0, Math.min(vh, Math.round(pt.y))) : Math.round(vh * 0.42);
    if (keepAnchor) {
      var nowT = Date.now();
      var sameSpot = pt && lockPt && Math.abs(pt.x - lockPt.x) < 14 && Math.abs(pt.y - lockPt.y) < 14;
      if (lockAnchor && sameSpot && (nowT - lockAt) < 320 && document.documentElement.contains(lockAnchor)) {
        /* 同一次手势里接着上一帧的锚点，不再重新命中 */
        anchor = lockAnchor;
        ax = lockAx;
        ay = lockAy;
      } else {
        /* 直接问浏览器：这一点底下最细的元素是谁。
           锚到命中元素本身（一行字、一个输入框），它钉住才是真钉住；
           以前拿整张卡当锚点，卡一千多像素高，放大 3% 卡顶就要移二十几像素，看着还在动。
           编辑页左右两栏并排，所以必须带 X 一起命中 —— 只比 top/bottom 会抓到左栏的卡。 */
        var hitEl = document.elementFromPoint(probeX, probeY);
        if (hitEl && p.contains(hitEl)) {
          anchor = hitEl;
        } else if (hitEl && hitEl.closest) {
          anchor = hitEl.closest("section.sheet");
        }
        /* 鼠标落在纸外（左栏、页面空白）：整块纸当锚点，比例算法一样成立 */
        if (!anchor) anchor = p;
        var rr = anchor.getBoundingClientRect();
        ax = rr.width > 0 ? (probeX - rr.left) / rr.width : 0;
        ay = rr.height > 0 ? (probeY - rr.top) / rr.height : 0;
        lockAnchor = anchor; lockAx = ax; lockAy = ay; lockPt = pt;
        /* 想扒缩放选中了谁：地址后面加 #zdebug 再缩一次 */
        if (location.hash === "#zdebug") {
          try {
            window.__ZOOMDBG = {
              px: probeX, py: probeY,
              hit: hitEl ? (hitEl.className || hitEl.tagName) + "" : "",
              anchor: anchor ? (anchor.className || anchor.tagName) + "" : "",
              ax: +ax.toFixed(3), ay: +ay.toFixed(3)
            };
          } catch (e) {}
        }
      }
      lockAt = nowT;
      lockAnchor = anchor;
    }

    /* 锚点比例是在"画面还没动"的时候量的，所以撑宽要放在量完之后，
       否则 margin 已经把纸推走，比例就全错了 */
    zoomBox(p, vw);

    p.style.transformOrigin = "top center";
    /* 缩放那一下先提到合成层，免得每帧重绘整张纸闪一下；停手 400ms 就撤，
       常驻 will-change 在平板上白吃显存 */
    p.style.willChange = "transform";
    clearTimeout(wcTimer);
    wcTimer = setTimeout(function () { if (p) p.style.willChange = ""; }, 400);
    p.style.transform = "scale(" + z + ")";
    /* transform 不占位：把多出来（或少掉）的高度还给文档流，滚动条才对得上 */
    p.style.marginBottom = ((z - 1) * pH) + "px";
    p.setAttribute("data-ph", String(pH));

    var maxAfterY = Math.max(0, document.documentElement.scrollHeight - vh);
    var maxAfterX = Math.max(0, document.documentElement.scrollWidth - vw);

    if (keepAnchor && anchor) {
      /* 把锚点上那一点（比例 ax/ay）钉回鼠标底下，横向纵向一起补。
         放大后纸张比屏幕宽，横向不跟着走，人就只能看见中间一竖条。 */
      var r1 = anchor.getBoundingClientRect();
      var dx = r1.left + ax * r1.width - probeX;
      var dy = r1.top + ay * r1.height - probeY;
      var nx = sx0 + dx, ny = st0 + dy;
      /* scrollX 不能是负的：鼠标停在屏幕左半边放大时，往左要不到位置，
         那就把纸整体往右顶同样多（长出来的这段就是之后能滑回去的余量），
         锚点一样钉得住，滑到最左也不会撞上一片空白。 */
      if (nx < -0.5) {
        var grow = -nx;
        if (leadPx + grow <= Math.ceil((z - 1) * vw) + 2) {
          leadPx += grow;
          zoomBox(p, vw);
          maxAfterX = Math.max(0, document.documentElement.scrollWidth - vw);
          nx = 0;
        } else {
          nx = 0;
        }
      }
      nx = Math.min(maxAfterX, Math.max(0, nx));
      ny = Math.min(maxAfterY, Math.max(0, ny));
      if (Math.abs(nx - sx0) > 0.5 || Math.abs(ny - st0) > 0.5) window.scrollTo(nx, ny);
    } else if (atTop) {
      /* 人在最顶上：放大就该从顶上开始长，别自作聪明往下推 */
      if (st0 !== 0) window.scrollTo(sx0, 0);
    } else if (atBottom) {
      /* 人在最底下：缩完还贴着底，不然会突然看见一片空白 */
      if (Math.abs(st0 - maxAfterY) > 1) window.scrollTo(sx0, maxAfterY);
    }
    lastZ = z;
  }

  function setZ(v, pt) {
    /* 不再往 1% 取整：滚轮微调一帧只走千分之几，取整会把它抹平，
       连续推的时候就像"推了半天不动、突然跳一格"。取整只放在显示上。 */
    z = Math.min(MAX, Math.max(MIN, v));
    z = Math.round(z * 1000) / 1000;
    try { localStorage.setItem(ZKEY, String(z)); } catch (e) {}
    applyZoom(true, pt);
    paintIdle();
  }

  /* 只有一张纸、没缩过的时候，「1 / 1」和「100%」两个数字等于噪声，
     天天挂在右下角告诉用户"什么都没发生"。淡到两成，鼠标过去再亮。
     多了一张纸或者缩过，立刻恢复正常。 */
  function paintIdle() {
    if (!bar) return;
    var n = sheetList().length;
    bar.classList.toggle("is-idle", n <= 1 && Math.abs(z - 1) < 0.001);
  }

  /* ---------- 建 UI ---------- */
  function build() {
    if (bar) return;
    bar = document.createElement("div");
    bar.className = "pgbar";
    bar.id = "pgBar";
    bar.innerHTML =
      '<button class="pg-b" id="pgFirst" type="button" aria-label="第一页" title="第一页">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5v14M18.5 6.5 11 12l7.5 5.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg></button>' +
      '<button class="pg-no" id="pgNo" type="button" aria-label="跳到第几页" title="点一下，输页码">1 / 1</button>' +
      '<input class="pg-jump" id="pgJump" type="text" inputmode="numeric" autocomplete="off" aria-label="页码" hidden>' +
      '<button class="pg-b" id="pgLast" type="button" aria-label="最后一页" title="最后一页">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 5v14M5.5 6.5 13 12l-7.5 5.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg></button>' +
      '<span class="pg-sep" aria-hidden="true"></span>' +
      '<button class="pg-b" id="zpOut" type="button" aria-label="缩小">−</button>' +
      '<button class="pg-pct" id="zpPct" type="button" aria-label="恢复 100%">100%</button>' +
      '<button class="pg-b" id="zpIn" type="button" aria-label="放大">＋</button>';
    document.body.appendChild(bar);

    pctEl = document.getElementById("zpPct");
    noEl = document.getElementById("pgNo");
    jumpEl = document.getElementById("pgJump");
    listEl = document.getElementById("pgLast");

    document.getElementById("pgFirst").addEventListener("click", function () { goTo(0); });
    listEl.addEventListener("click", function () { goTo(sheetList().length - 1); });
    /* 按钮没有鼠标位置可言，就以视口中心为准；连点的时候锚点会沿用上一帧，
       不会每点一下重新挑一个元素、越点越偏 */
    function centerPt() {
      return {
        x: Math.round((window.innerWidth || 1200) * 0.5),
        y: Math.round((window.innerHeight || 800) * 0.42)
      };
    }
    document.getElementById("zpOut").addEventListener("click", function () { setZ(z - STEP, centerPt()); });
    document.getElementById("zpIn").addEventListener("click", function () { setZ(z + STEP, centerPt()); });
    pctEl.addEventListener("click", function () { setZ(1, centerPt()); });

    /* 点页码 → 变成输入框 */
    noEl.addEventListener("click", function () {
      var n = sheetList().length;
      if (!n) return;
      jumpEl.hidden = false;
      noEl.hidden = true;
      jumpEl.value = String(curIndex() + 1);
      jumpEl.select();
    });
    function closeJump() {
      jumpEl.hidden = true;
      noEl.hidden = false;
    }
    jumpEl.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        var v = parseInt(jumpEl.value, 10);
        if (v >= 1) goTo(v - 1);
        closeJump();
      } else if (e.key === "Escape") {
        e.preventDefault();
        closeJump();
      }
    });
    jumpEl.addEventListener("blur", closeJump);
  }

  /* ---------- Ctrl / ⌘ + 滚轮 ----------
     以前每个 wheel 事件都直接 ±10%，而触控板一次轻扫能发几十个事件，
     手指刚碰上就已经从 100% 冲到 150% —— 这就是"太敏感"的来源。
     现在按位移量等比例微调（鼠标滚轮一格 ≈ 5%），一帧只算一次，
     推多少变多少，回推也立刻跟手，不再有"攒了半格"的滞涩。 */
  var wheelPending = 0, wheelRaf = 0, wheelPt = null;
  function flushWheel() {
    wheelRaf = 0;
    if (!wheelPending) return;
    var d = wheelPending;
    wheelPending = 0;
    /* 一帧最多折算 6%：鼠标猛甩时也不是"嗖"地跳一大截，而是连着几帧推过去 */
    if (d > 300) d = 300;
    if (d < -300) d = -300;
    /* 缩放中心 = 最后一次滚轮时鼠标停的地方，不是屏幕正中 */
    setZ(z - d * 0.0002, wheelPt);      /* deltaY=100（滚轮一格）→ 约 2% */
  }
  window.addEventListener("wheel", function (e) {
    if (!(e.ctrlKey || e.metaKey)) return;
    if (document.body.classList.contains("at-home")) return;
    var p = pagesEl();
    if (!p) return;
    e.preventDefault();
    var d = e.deltaY;
    if (e.deltaMode === 1) d *= 16;        /* 按行滚 */
    else if (e.deltaMode === 2) d *= 400;  /* 按页滚 */
    /* 单次事件最多折算 8%，免得某些设备一次性甩出巨大的 deltaY */
    if (d > 160) d = 160;
    if (d < -160) d = -160;
    wheelPt = { x: e.clientX, y: e.clientY };
    wheelPending += d;
    if (!wheelRaf) wheelRaf = requestAnimationFrame(flushWheel);
  }, { passive: false });

  /* ---------- 放大后拖着走 ----------
     触控板横滑、触屏单指划，浏览器本来就能滑；桌面鼠标想平移只能靠拖：
     按住中键，或者按住空格再拖（挑空格是为了不抢文字选中）。
     只有放大过（>100%）才接管，100% 时拖动还是选区/点按钮。 */
  var panning = null, spaceDown = false;
  function isField(t) {
    if (!t || !t.tagName) return false;
    return /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable === true;
  }
  window.addEventListener("keydown", function (e) {
    if (e.code !== "Space" || isField(e.target)) return;
    if (z > 1.001) {
      e.preventDefault();                 /* 别让空格顺手把页面翻一屏 */
      spaceDown = true;
      document.body.classList.add("zp-pan");
    }
  });
  window.addEventListener("keyup", function (e) {
    if (e.code !== "Space") return;
    spaceDown = false;
    document.body.classList.remove("zp-pan");
  });
  window.addEventListener("blur", function () {
    spaceDown = false;
    document.body.classList.remove("zp-pan");
    document.body.classList.remove("zp-grabbing");
    panning = null;
  });
  window.addEventListener("pointerdown", function (e) {
    if (z <= 1.001 || document.body.classList.contains("at-home")) return;
    var mid = e.button === 1;
    var grab = spaceDown && e.button === 0;
    if (!mid && !grab) return;
    if (isField(e.target)) return;
    e.preventDefault();
    panning = { x: e.clientX, y: e.clientY, sx: window.scrollX, sy: window.scrollY };
    document.body.classList.add("zp-grabbing");
  }, { passive: false });
  window.addEventListener("pointermove", function (e) {
    if (!panning) return;
    window.scrollTo(panning.sx - (e.clientX - panning.x), panning.sy - (e.clientY - panning.y));
  });
  function endPan() {
    if (!panning) return;
    panning = null;
    document.body.classList.remove("zp-grabbing");
  }
  window.addEventListener("pointerup", endPan);
  window.addEventListener("pointercancel", endPan);

  /* 转屏/改窗口：垫块宽度得跟着变，不然横向滚到一半就顶住了 */
  var rzTimer = 0;
  window.addEventListener("resize", function () {
    clearTimeout(rzTimer);
    rzTimer = setTimeout(function () { baseW = 0; applyZoom(false); }, 120);
  });

  /* ---------- 视图刷新 ---------- */
  var lastPages = null;
  function sync() {
    var atHome = document.body.classList.contains("at-home");
    var p = pagesEl();
    if (p && p !== lastPages) { baseW = 0; lastPages = p; }
    build();
    if (!p) { if (bar) bar.hidden = true; return; }
    if (bar) bar.hidden = atHome;
    if (atHome) return;
    applyZoom();
    paintNo(curIndex());
    paintIdle();
  }

  var tick = 0;
  window.addEventListener("scroll", function () {
    if (tick) return;
    tick = requestAnimationFrame(function () {
      tick = 0;
      if (bar && !bar.hidden && Date.now() > lockUntil) paintNo(curIndex());
    });
  }, { passive: true });

  window.ZOOMTOOL = { apply: sync, set: setZ };

  /* 页面里的渲染是异步的（库先读出来才画纸），别只在 DOMContentLoaded 摸一次 */
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", sync);
  } else {
    sync();
  }
  var tries = 0;
  var timer = setInterval(function () {
    tries++;
    sync();
    if (tries > 20) clearInterval(timer);
  }, 400);
})();
