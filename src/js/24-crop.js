  /* ---------------- 裁切：导入整页之后，只留题目那一块 ---------------- */

  var cropEl = null, cropImg = null, cropBox = null, cropStage = null;
  var cropTarget = null;          /* {cardId, key, index, src} */
  var cropRect = { x: 0, y: 0, w: 0, h: 0 };
  var cropDrag = null;

  function ensureCrop() {
    if (cropEl) return cropEl;
    cropEl = document.createElement("div");
    cropEl.id = "cropWrap";
    cropEl.hidden = true;
    cropEl.innerHTML =
      '<div class="crop-stage"><img alt="">' +
      '<div class="crop-box"><i data-h="nw"></i><i data-h="ne"></i><i data-h="sw"></i><i data-h="se"></i></div></div>' +
      '<div class="crop-bar">' +
      '<span class="crop-hint">拖框选要留下的部分</span>' +
      '<button class="crop-b" type="button" data-crop="cancel">取消</button>' +
      '<button class="crop-b on" type="button" data-crop="ok">裁成这样</button>' +
      '</div>';
    document.body.appendChild(cropEl);
    cropStage = cropEl.querySelector(".crop-stage");
    cropImg = cropEl.querySelector("img");
    cropBox = cropEl.querySelector(".crop-box");

    cropEl.addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("[data-crop]") : null;
      if (!b) return;
      if (b.getAttribute("data-crop") === "cancel") closeCrop();
      else applyCrop();
    });
    cropEl.addEventListener("pointerdown", function (e) {
      /* 只有点在图片区域里才算拖框，点底下的「取消/裁成这样」不能动框 */
      if (!cropStage || !cropStage.contains(e.target)) return;
      if (!cropImg.getBoundingClientRect().width) return;
      var box = cropBox.getBoundingClientRect();
      var hd = e.target.getAttribute && e.target.getAttribute("data-h");
      var inside = e.clientX >= box.left && e.clientX <= box.right &&
                   e.clientY >= box.top && e.clientY <= box.bottom;
      if (!hd && !inside) {
        /* 点空白：以点击处为左上角拉一个新框 */
        var ir = cropImg.getBoundingClientRect();
        cropRect = {
          x: Math.max(0, Math.min(e.clientX - ir.left, ir.width - 20)),
          y: Math.max(0, Math.min(e.clientY - ir.top, ir.height - 20)),
          w: 40, h: 40
        };
        cropDrag = { mode: "se", sx: e.clientX, sy: e.clientY, r0: Object.assign({}, cropRect) };
        paintCrop();
        return;
      }
      cropDrag = { mode: hd || "move", sx: e.clientX, sy: e.clientY, r0: Object.assign({}, cropRect) };
      if (e.preventDefault) e.preventDefault();
    });
    window.addEventListener("pointermove", function (e) {
      if (!cropDrag || cropEl.hidden) return;
      var ir = cropImg.getBoundingClientRect();
      var dx = e.clientX - cropDrag.sx, dy = e.clientY - cropDrag.sy;
      var r = Object.assign({}, cropDrag.r0);
      var m = cropDrag.mode;
      if (m === "move") {
        r.x = Math.max(0, Math.min(r.x + dx, ir.width - r.w));
        r.y = Math.max(0, Math.min(r.y + dy, ir.height - r.h));
      } else {
        if (m.indexOf("e") >= 0) r.w = Math.max(24, Math.min(r.w + dx, ir.width - r.x));
        if (m.indexOf("s") >= 0) r.h = Math.max(24, Math.min(r.h + dy, ir.height - r.y));
        if (m.indexOf("w") >= 0) {
          var nw = Math.max(24, Math.min(r.w - dx, r.x + r.w));
          r.x = r.x + (r.w - nw); r.w = nw;
        }
        if (m.indexOf("n") >= 0) {
          var nh = Math.max(24, Math.min(r.h - dy, r.y + r.h));
          r.y = r.y + (r.h - nh); r.h = nh;
        }
      }
      cropRect = r;
      paintCrop();
    });
    window.addEventListener("pointerup", function () { cropDrag = null; });
    return cropEl;
  }

  function imgOffset() {
    if (!cropImg || !cropStage) return { x: 0, y: 0, w: 0, h: 0 };
    var ir = cropImg.getBoundingClientRect();
    var sr = cropStage.getBoundingClientRect();
    return { x: ir.left - sr.left, y: ir.top - sr.top, w: ir.width, h: ir.height };
  }

  function paintCrop() {
    if (!cropBox || !cropImg) return;
    var off = imgOffset();
    cropBox.style.left = (off.x + cropRect.x) + "px";
    cropBox.style.top = (off.y + cropRect.y) + "px";
    cropBox.style.width = cropRect.w + "px";
    cropBox.style.height = cropRect.h + "px";
  }

  function openCrop(src, cardId, key, index) {
    var el = ensureCrop();
    cropTarget = { cardId: cardId, key: key, index: index, src: src };
    el.hidden = false;
    cropImg.onload = function () {
      var ir = cropImg.getBoundingClientRect();
      cropRect = { x: ir.width * 0.04, y: ir.height * 0.04, w: ir.width * 0.92, h: ir.height * 0.92 };
      paintCrop();
    };
    cropImg.src = src;
    requestAnimationFrame(function () {
      var ir = cropImg.getBoundingClientRect();
      if (ir.width) {
        cropRect = { x: ir.width * 0.04, y: ir.height * 0.04, w: ir.width * 0.92, h: ir.height * 0.92 };
        paintCrop();
      }
    });
  }

  function closeCrop() {
    if (cropEl) cropEl.hidden = true;
    cropTarget = null;
  }

  function applyCrop() {
    if (!cropTarget || !cropImg || !cropImg.naturalWidth) { closeCrop(); return; }
    var ir = cropImg.getBoundingClientRect();
    if (!ir.width || !ir.height) { closeCrop(); return; }
    var k = cropImg.naturalWidth / ir.width;
    var sx = Math.max(0, Math.round(cropRect.x * k));
    var sy = Math.max(0, Math.round(cropRect.y * k));
    var sw = Math.min(cropImg.naturalWidth - sx, Math.round(cropRect.w * k));
    var sh = Math.min(cropImg.naturalHeight - sy, Math.round(cropRect.h * k));
    if (sw < 8 || sh < 8) { closeCrop(); return; }
    var cv = document.createElement("canvas");
    cv.width = sw; cv.height = sh;
    cv.getContext("2d").drawImage(cropImg, sx, sy, sw, sh, 0, 0, sw, sh);
    var out = cv.toDataURL("image/jpeg", 0.92);
    var card = findCard(cropTarget.cardId);
    var list = card && card.images ? card.images[cropTarget.key] : null;
    if (list && typeof cropTarget.index === "number" && list[cropTarget.index] !== undefined) {
      list[cropTarget.index] = out;
      var sk = cropTarget.cardId + ":" + cropTarget.key;
      renderThumbs(sk);
      save();
      toast("裁好了");
    }
    closeCrop();
  }

  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    if (cropEl && !cropEl.hidden) { closeCrop(); e.stopPropagation(); return; }
    if (viewerEl && viewerEl.classList.contains("on")) {
      viewerEl.classList.remove("on");
      e.stopPropagation();
    }
  });

