  /* ---------------- 富文本：只留我们自己的节点 ---------------- */

  function cleanInto(src, dest) {
    for (var n = src.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3) {
        dest.appendChild(document.createTextNode(n.data));
        continue;
      }
      if (n.nodeType !== 1) continue;

      var tag = n.tagName;

      if (tag === "BR") {
        dest.appendChild(document.createElement("br"));
        continue;
      }

      if (tag === "DIV" || tag === "P") {
        if (dest.childNodes.length) dest.appendChild(document.createElement("br"));
        cleanInto(n, dest);
        continue;
      }

      if (tag === "SPAN") {
        var cls = (n.getAttribute("class") || "").split(/\s+/).filter(function (c) {
          return c === "rad" || c === "rad-sym" || c === "rad-in" ||
                 c === "frac" || c === "num" || c === "den";
        });
        var sp = document.createElement("span");
        if (cls.length) sp.className = cls.join(" ");
        cleanInto(n, sp);
        dest.appendChild(sp);
        continue;
      }

      if (tag === "SUP" || tag === "SUB" || tag === "B" || tag === "I") {
        var el = document.createElement(tag.toLowerCase());
        cleanInto(n, el);
        dest.appendChild(el);
        continue;
      }

      cleanInto(n, dest);
    }
  }

  function sanitize(html) {
    if (!html) return "";
    var box = document.createElement("div");
    box.innerHTML = String(html);
    var out = document.createElement("div");
    cleanInto(box, out);
    return out.innerHTML;
  }

  function plainOf(html) {
    var box = document.createElement("div");
    box.innerHTML = sanitize(html);
    return (box.textContent || "").replace(/\u200b/g, "");
  }

