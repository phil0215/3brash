  /* ---------------- 看大图 ---------------- */

  var viewerEl = null;
  function ensureViewer() {
    if (viewerEl) return viewerEl;
    viewerEl = document.createElement("div");
    viewerEl.id = "viewer";
    viewerEl.innerHTML = '<img alt=""><button type="button" aria-label="\u5173\u95ed">\u00d7</button>';
    document.body.appendChild(viewerEl);
    viewerEl.addEventListener("click", function () { viewerEl.classList.remove("on"); });
    return viewerEl;
  }
  function openViewer(src) {
    var v = ensureViewer();
    var im = v.querySelector("img");
    im.src = src;
    v.classList.add("on");
  }
