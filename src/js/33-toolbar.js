  /* ---------------- 数学工具条 ---------------- */

  var mbarFor = null;

  function placeMbar() {
    if (!mbar) return;
    if (MODE !== "math") { mbar.hidden = true; return; }
    mbar.hidden = false;
    var a = document.querySelector(".bar");
    var off = a ? Math.max(0, window.innerHeight - a.getBoundingClientRect().top) : 76;
    mbar.style.bottom = off + 10 + "px";
  }

  function hideMbar() {
    if (mbar) mbar.hidden = true;
    mbarFor = null;
  }

  function afterEdit(ed) {
    var key = ed.getAttribute("data-text");
    if (!key) return;
    var p = key.split(":");
    var card = findCard(p[0]);
    if (!card) return;
    card.text[p[1]] = ed.innerHTML;
    save();
  }

  if (mbar) {
    mbar.addEventListener("mousedown", function (e) { e.preventDefault(); });

    mbar.addEventListener("click", function (e) {
      var b = e.target.closest("[data-ins]");
      if (!b) return;
      insertAtom(b.getAttribute("data-ins"));
    });
  }

