  /* ---------------- 反馈 ---------------- */

  var FB_STORE = "cuoti:fb:v1";
  var FB_HOOK = "cuoti:fb:hook";
  /* 内置收件通道：提交后直接落到这里，不用人再去复制转发 */
  var FB_CHANNEL = "https://ntfy.sh/cuoti-fb-7q2m9x";
  var fbPanel = document.getElementById("fbPanel");
  var fbMask = document.getElementById("fbMask");
  var fbText = document.getElementById("fbText");
  var fbKind = "bug";
  var KIND_LABEL = { bug: "哪里不对", idea: "想要的功能", other: "其他" };

  function fbHookGet() {
    try { return (localStorage.getItem(FB_HOOK) || "").trim(); } catch (e) { return ""; }
  }
  function fbHookSet(v) {
    try {
      if (v) localStorage.setItem(FB_HOOK, v); else localStorage.removeItem(FB_HOOK);
    } catch (e) {}
  }

  /* 字数：2000 封顶，一个汉字算一个 */
  function fbCountUp() {
    var el = document.getElementById("fbCount");
    if (!fbText || !el) return;
    var n = fbText.value.length;
    el.textContent = n + " / 2000";
    el.classList.toggle("over", n >= 2000);
  }

  function fbTipSet(s) {
    var t = document.getElementById("fbTip");
    if (t) t.textContent = s;
  }

  function fbOpen() {
    if (!fbPanel) return;
    hideOtherPanels(fbPanel);
    try {
      var last = localStorage.getItem(FB_STORE + ":draft");
      if (last && fbText && !fbText.value) fbText.value = last;
    } catch (e) {}
    fbPanel.hidden = false;
    if (fbMask) fbMask.hidden = false;
    fbCountUp();
    var inp = document.getElementById("fbHookIn");
    if (inp && !inp.value) inp.value = fbHookGet();
    fbTipSet(fbHookGet() ? "提交会发到你自己的地址。" : "提交后直接发给我，不用再复制。");
    setTimeout(function () { if (fbText) fbText.focus(); }, 80);
  }

  function fbClose() {
    if (fbPanel) fbPanel.hidden = true;
    if (fbMask) fbMask.hidden = true;
  }

  function fbPayload() {
    var body = (fbText ? fbText.value : "").trim();
    if (!body) return null;
    return {
      kind: fbKind,
      text: body,
      time: new Date().toISOString().slice(0, 16).replace("T", " "),
      mode: MODE === "read" ? "阅读" : "数学",
      page: location.pathname,
      ua: navigator.userAgent
    };
  }

  function fbStore(p) {
    try {
      var list = JSON.parse(localStorage.getItem(FB_STORE) || "[]");
      if (!Array.isArray(list)) list = [];
      list.unshift(p);
      localStorage.setItem(FB_STORE, JSON.stringify(list.slice(0, 20)));
      localStorage.removeItem(FB_STORE + ":draft");
    } catch (e) {}
  }

  if (document.getElementById("fbBtn")) {
    document.getElementById("fbBtn").addEventListener("click", fbOpen);
  }
  if (document.getElementById("fbClose")) {
    document.getElementById("fbClose").addEventListener("click", fbClose);
  }
  if (fbMask) fbMask.addEventListener("click", fbClose);
  if (fbPanel) {
    fbPanel.addEventListener("click", function (e) {
      var k = e.target.closest ? e.target.closest("[data-kind]") : null;
      if (!k) return;
      fbKind = k.getAttribute("data-kind");
      Array.prototype.forEach.call(fbPanel.querySelectorAll("[data-kind]"), function (b) {
        b.classList.toggle("on", b === k);
      });
    });
  }

  if (fbText) {
    fbText.addEventListener("input", function () {
      try { localStorage.setItem(FB_STORE + ":draft", fbText.value); } catch (e) {}
      fbCountUp();
    });
  }

  if (document.getElementById("fbSend")) {
    document.getElementById("fbSend").addEventListener("click", function () {
      var p = fbPayload();
      if (!p) { alert("先写两句吧，空白我这边收不到。"); return; }
      if (p.text.length > 2000) {
        alert("写了 " + p.text.length + " 字，超过 2000 了，砍掉一点再发。");
        return;
      }
      var txt = "【反馈·" + KIND_LABEL[p.kind] + "】" + p.text + "\n\n---\n时间：" + p.time +
        "\n模式：" + p.mode + "\n页面：" + p.page + "\n浏览器：" + p.ua;
      var clearAll = function () {
        if (fbText) fbText.value = "";
        fbCountUp();
        try { localStorage.removeItem(FB_STORE + ":draft"); } catch (e) {}
      };
      var hook = fbHookGet();
      /* 没填接收地址也照样发：走内置通道，提交完这边就能读到，
         不用再复制粘贴。填了自己的 webhook 就优先用自己的。 */
      var url = hook || FB_CHANNEL;
      var body = hook
        ? JSON.stringify({ msg_type: "text", content: { text: txt } })
        : txt;
      var btn = document.getElementById("fbSend");
      var old = btn ? btn.textContent : "";
      if (btn) { btn.disabled = true; btn.textContent = "发送中"; }
      var back = function () {
        if (btn) { btn.disabled = false; btn.textContent = old; }
      };
      fbStore(p);
      fetch(url, {
        method: "POST",
        mode: "no-cors",
        /* text/plain 是为了绕开跨域预检 */
        headers: { "Content-Type": "text/plain;charset=UTF-8" },
        body: body
      }).then(function () {
        back();
        clearAll();
        fbClose();
        toast(hook ? "发到你的地址了" : "已发出，我这边能收到", 3200);
      }).catch(function () {
        back();
        clearAll();
        fbClose();
        toast("没发出去，已经存在本机了", 4200);
      });
    });
  }

  /* 接收地址：填一次就一直用。空着也能用，只是会退回本机存储 */
  (function fbHookUI() {
    var bar = document.getElementById("fbHookBar");
    var inp = document.getElementById("fbHookIn");
    var open = document.getElementById("fbHook");
    var save = document.getElementById("fbHookSave");
    if (open && bar) {
      open.addEventListener("click", function () {
        bar.hidden = !bar.hidden;
        if (!bar.hidden && inp) { inp.value = fbHookGet(); inp.focus(); }
      });
    }
    if (save && inp) {
      save.addEventListener("click", function () {
        var v = (inp.value || "").trim();
        fbHookSet(v);
        if (bar) bar.hidden = true;
        fbTipSet(v ? "提交会发到你自己的地址。" : "提交后直接发给我，不用再复制。");
        toast(v ? "接收地址记下了" : "已清空接收地址", 2600);
      });
    }
  })();

  if (document.getElementById("fbCopy")) {
    document.getElementById("fbCopy").addEventListener("click", function () {
      var p = fbPayload();
      if (!p) { alert("先写两句吧。"); return; }
      var txt = "【" + KIND_LABEL[p.kind] + "】" + p.text + "\n（" + p.time + " · " + p.mode + "模式）";
      var done = function () {
        var btn = document.getElementById("fbCopy");
        var o = btn.textContent;
        btn.textContent = "已复制";
        setTimeout(function () { btn.textContent = o; }, 1200);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(done, function () { alert(txt); });
      } else {
        try {
          fbText.select();
          document.execCommand("copy");
          done();
        } catch (e) { alert(txt); }
      }
    });
  }

  function enterApp(name) {
    CUR_ACC = name || "本机";
    try { localStorage.setItem(ACC_KEY, CUR_ACC); } catch (e) {}
    updateAccUI();
    var p = loadLib().then(function () {
      load();
      renderPoints();
      renderAll();
      renderLib();
      applyRoute(routeNow());
    });
    _libReady = p;
    return p;
  }

