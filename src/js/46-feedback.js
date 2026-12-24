  /* ---------------- 反馈 ---------------- */

  var FB_STORE = "cuoti:fb:v1";
  var fbPanel = document.getElementById("fbPanel");
  var fbMask = document.getElementById("fbMask");
  var fbText = document.getElementById("fbText");
  var fbKind = "bug";
  var KIND_LABEL = { bug: "哪里不对", idea: "想要的功能", other: "其他" };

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
    fbTipSet("点「复制」，把文字和截图复制下来，再发给 NoxCat Studio。");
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
      time: (function () { var d = new Date(), p = function (n) { return (n < 10 ? "0" : "") + n; }; return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes()); })(),
      mode: MODE === "read" ? "阅读" : "数学",
      page: location.pathname,
      ua: navigator.userAgent
    };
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

  if (document.getElementById("fbCopy")) {
    document.getElementById("fbCopy").addEventListener("click", function () {
      var p = fbPayload();
      if (!p) { say("先写两句吧。"); return; }
      var txt = "【" + KIND_LABEL[p.kind] + "】" + p.text + "\n（" + p.time + " · " + p.mode + "模式）";
      var done = function () {
        var btn = document.getElementById("fbCopy");
        var o = btn.textContent;
        btn.textContent = "已复制";
        setTimeout(function () { btn.textContent = o; }, 1200);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(done, function () { say(txt); });
      } else {
        try {
          fbText.select();
          document.execCommand("copy");
          done();
        } catch (e) { say(txt); }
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

