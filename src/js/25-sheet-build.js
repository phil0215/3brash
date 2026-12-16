  /* ---------------- 生成页面 ---------------- */

  function slotHTML(card, key, hint) {
    var k = card.id + ":" + key;
    return '<div class="slot" data-slot="' + k + '" role="button" tabindex="0" aria-label="上传图片">' +
      '<div class="slot-empty">' + esc(hint) + "</div>" +
      '<div class="thumbs" data-thumbs="' + k + '"></div>' +
      '<canvas class="img-ink" data-inkimg="' + k + '"></canvas>' +
      '<span class="slot-acts" role="group" aria-label="图片操作">' +
      '<button class="slot-plus" type="button" data-add="' + k + '" aria-label="再加一张" title="再加一张">+</button>' +
      '<button class="slot-pen" type="button" data-pen="' + k + '" aria-label="在图上手写" title="在图上手写">' +
      '<svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">' +
      '<path d="M4 17.2V20h2.8l9.4-9.4-2.8-2.8L4 17.2Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>' +
      '<path d="M14.2 6.6l3.2 3.2L20 7.4a1.4 1.4 0 0 0 0-2l-1.4-1.4a1.4 1.4 0 0 0-2 0l-2.4 2.6Z" fill="currentColor"/></svg>' +
      "</button>" +
      "</span>" +
      "</div>";
  }

  function mfHTML(card, key, hint, cls) {
    return '<div class="mf' + (cls ? " " + cls : "") + '" contenteditable="true" spellcheck="false"' +
      ' role="textbox" data-text="' + card.id + ":" + key + '" data-ph="' + esc(hint) + '">' +
      sanitize(card.text[key]) + "</div>";
  }

