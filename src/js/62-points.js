/* ===================================================================
   考点联想：在「考点」框里打字母，下面就能列出来
   —— 英文前缀 > 单词前缀 > 中文前缀 > 中间包含，点一下/回车直接填上
   =================================================================== */
(function () {
  if (typeof FORM === "undefined" || !FORM.points || !FORM.points.length) return;

  function unesc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }
  function parse(v) {
    var m = /^(.+?)（(.+)）$/.exec(v);
    return m ? { en: m[1].trim(), zh: m[2].trim(), full: v } : { en: String(v).trim(), zh: "", full: v };
  }
  var DB = FORM.points.map(parse);
  var POP = null, cur = null, acIdx = -1;

  function build() {
    POP = document.createElement("div");
    POP.className = "pt-pop";
    POP.hidden = true;
    document.body.appendChild(POP);
    POP.addEventListener("mousedown", function (e) {
      var it = e.target.closest ? e.target.closest(".pt-it") : null;
      if (!it) return;
      e.preventDefault();
      pick(parseInt(it.getAttribute("data-i"), 10));
    });
    return POP;
  }

  function score(d, q) {
    var en = d.en.toLowerCase(), zh = d.zh, ql = q.toLowerCase();
    if (!ql) return 0;
    if (en.indexOf(ql) === 0) return 1000 - en.length;
    var words = en.split(/[^a-z0-9]+/);
    for (var i = 0; i < words.length; i++) {
      if (words[i] && words[i].indexOf(ql) === 0) return 800 - en.length;
    }
    if (zh && zh.indexOf(q) === 0) return 700 - zh.length;
    if (en.indexOf(ql) > 0) return 500 - en.length;
    if (zh && zh.indexOf(q) > 0) return 400 - zh.length;
    return 0;
  }

  function search(q) {
    var hits = [];
    for (var i = 0; i < DB.length; i++) {
      var s = score(DB[i], q);
      if (s > 0) hits.push([s, i]);
    }
    hits.sort(function (a, b) {
      var sa = Math.floor(a[0] / 100), sb = Math.floor(b[0] / 100);
      if (sa !== sb) return sb - sa;
      var ea = DB[a[1]].en.toLowerCase(), eb = DB[b[1]].en.toLowerCase();
      return ea < eb ? -1 : (ea > eb ? 1 : 0);
    });
    return hits.slice(0, 8).map(function (x) { return x[1]; });
  }

  function hide() {
    if (POP) POP.hidden = true;
    acIdx = -1;
  }

  function show(input) {
    var q = (input.value || "").trim();
    if (!q) return hide();
    var ids = search(q);
    if (!ids.length) return hide();
    if (!POP) build();
    cur = input;
    acIdx = -1;
    POP.innerHTML = ids.map(function (id) {
      var d = DB[id];
      return '<button type="button" class="pt-it" data-i="' + id + '">' +
        "<b>" + unesc(d.en) + "</b>" + (d.zh ? "<span>" + unesc(d.zh) + "</span>" : "") + "</button>";
    }).join("");
    POP.hidden = false;
    var r = input.getBoundingClientRect();
    var h = Math.min(POP.scrollHeight || 300, 320);
    var top = r.bottom + 6;
    if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 6);
    POP.style.left = Math.max(8, Math.min(r.left, window.innerWidth - 340)) + "px";
    POP.style.top = top + "px";
    POP.style.width = Math.max(r.width, 320) + "px";
  }

  function pick(id) {
    if (!cur || isNaN(id) || !DB[id]) return;
    cur.value = DB[id].full;
    cur.dispatchEvent(new Event("input", { bubbles: true }));
    hide();
    try { cur.focus(); cur.setSelectionRange(cur.value.length, cur.value.length); } catch (e) {}
  }

  function mark() {
    if (!POP) return;
    var its = POP.querySelectorAll(".pt-it");
    for (var i = 0; i < its.length; i++) its[i].classList.toggle("on", i === acIdx);
  }

  document.addEventListener("input", function (e) {
    var t = e.target;
    if (t && t.matches && t.matches('input[data-text$=":point"]')) show(t);
  }, true);

  document.addEventListener("keydown", function (e) {
    if (!POP || POP.hidden) return;
    if (!cur || document.activeElement !== cur) return;
    var its = POP.querySelectorAll(".pt-it");
    if (!its.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault(); acIdx = (acIdx + 1) % its.length; mark();
    } else if (e.key === "ArrowUp") {
      e.preventDefault(); acIdx = (acIdx - 1 + its.length) % its.length; mark();
    } else if (e.key === "Enter") {
      if (acIdx >= 0) { e.preventDefault(); pick(parseInt(its[acIdx].getAttribute("data-i"), 10)); }
    } else if (e.key === "Escape") {
      hide();
    }
  }, true);

  document.addEventListener("mousedown", function (e) {
    if (!POP || POP.hidden) return;
    if (e.target === cur || POP.contains(e.target)) return;
    hide();
  }, true);

  window.addEventListener("resize", hide);
  document.addEventListener("scroll", hide, true);
})();

