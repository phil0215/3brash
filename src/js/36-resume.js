  /* ---------------- 继续上次的草稿 ---------------- */

  var resumeBar = document.getElementById("resumeBar");

  function showResume() {
    if (!pendingSaved || !resumeBar) return;
    document.getElementById("resumeN").textContent = String(pendingSaved.cards.length);
    resumeBar.hidden = false;
    try { if ("scrollRestoration" in history) history.scrollRestoration = "manual"; } catch (e) {}
    window.scrollTo({ top: 0 });
    setTimeout(function () { window.scrollTo({ top: 0 }); }, 120);
  }

  if (resumeBar) {
    document.getElementById("resumeGo").addEventListener("click", async function () {
      if (!pendingSaved) return;
      if (hasContent(state) && !(await ask("现在这张上写了东西，换成上次的草稿会被覆盖，继续吗？"))) return;
      state = pendingSaved;
      pendingSaved = null;
      resumeBar.hidden = true;
      renderAll();
      save();
      window.scrollTo({ top: 0 });
    });

    document.getElementById("resumeDrop").addEventListener("click", function () {
      pendingSaved = null;
      resumeBar.hidden = true;
      try { localStorage.removeItem(storeKey()); } catch (e) {}
      renderAll();
    });
  }

