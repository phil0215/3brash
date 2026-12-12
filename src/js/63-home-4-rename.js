  /* 行内改名（拆分自原文件，顺序由文件名决定，别改名） */
  /* ---------- 改名：直接在行里改 ---------- */
  function beginRename(id) {
    var host = document.querySelector('.fitem[data-folder="' + id + '"]');
    if (!host) return;
    var nameEl = host.querySelector(".fname");
    if (!nameEl) return;
    var old = nameEl.textContent;
    editingId = id;
    var inp = document.createElement("input");
    inp.className = "fname-edit";
    inp.value = old;
    inp.setAttribute("spellcheck", "false");
    nameEl.replaceWith(inp);
    inp.focus();
    inp.select();
    var done = false;
    function commit(ok) {
      if (done) return;
      done = true;
      editingId = null;
      var v = (inp.value || "").trim();
      if (ok && v && v !== old) setFolder(id, { name: v });
      else renderAll();
    }
    inp.addEventListener("click", function (e) { e.stopPropagation(); });
    inp.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); commit(true); }
      else if (e.key === "Escape") { commit(false); }
      e.stopPropagation();
    });
    inp.addEventListener("blur", function () { commit(true); });
  }
