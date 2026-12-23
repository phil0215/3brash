// Cuoti Studio · 错题详情弹窗
import { escapeHtml, getCardProgress, cardStatus, statusLabel } from '../store.js';
import { icon } from '../icons.js';
import { openModal, closeModal, statusChip } from '../ui.js';

export function openCardModal(ctx, cardId) {
  const card = ctx.cardMap.get(cardId);
  if (!card) { openModal({ title: '错题详情', body: '<div class="mini-empty">这道题已经从旧版错题本中删除或暂时读不到。</div>' }); return; }
  const st = cardStatus(getCardProgress(ctx.progress, card.id), Date.now());
  const oldHref = '/cuoti/' + (card.mode === 'read' ? 'reading' : 'math') + '/?id=' + encodeURIComponent(card.docId || '');
  const qImgs = card.questionImages || [];
  const sImgs = card.solutionImages || [];
  const extra = [
    ['考点', card.point], ['参考答案', card.answer],
    ['怎么做错的', card.wrong], ['如何改进', card.improve],
    ['解析', card.solutionText], ['COD', card.cod], ['考点翻译', card.trans],
    ['正确选项', card.right], ['错误选项', card.wrongopt], ['生词', card.vocab]
  ].filter(([k, v]) => v && !(k === '正确选项' && card.right === card.answer));
  const body =
    '<div class="card-modal">' +
      '<div class="cm-head">' +
        '<div class="cm-title">' + escapeHtml(card.title) + '</div>' +
        '<div class="cm-meta">' +
          (card.mode === 'read' ? '<span class="chip blue">阅读</span>' : '<span class="chip accent">数学</span>') +
          statusChip(st) +
          '<span class="chip">' + escapeHtml(card.folderName) + '</span>' +
          '<span class="small muted">' + escapeHtml(card.docTitle || '') + (card.paper ? ' · ' + escapeHtml(card.paper) : '') + '</span>' +
        '</div>' +
        ((card.reasons || []).length ? '<div class="cm-tags">' + card.reasons.map((r) => '<span class="chip red">' + escapeHtml(r) + '</span>').join('') + '</div>' : '') +
      '</div>' +
      '<div class="cm-section"><h4>原题图片</h4>' +
        (qImgs.length
          ? '<div class="cm-img-grid">' + qImgs.map((src, i) => '<button type="button" class="cm-img" data-cm-zoom="q:' + i + '"><img src="' + escapeHtml(src) + '" alt="原题图 ' + (i + 1) + '" loading="lazy"></button>').join('') + '</div>'
          : '<div class="mini-empty">这道题没有上传题目图片。</div>') +
      '</div>' +
      '<div class="cm-section"><h4>内容与解析</h4>' +
        (extra.length
          ? '<div class="cm-fields">' + extra.map(([k, v]) => '<div class="cm-field' + (k === '解析' ? ' wide' : '') + '"><small>' + k + '</small><p>' + escapeHtml(v) + '</p></div>').join('') + '</div>'
          : '<div class="mini-empty">旧版中还没有填写这道题的考点、答案与解析。</div>') +
        (sImgs.length ? '<div class="cm-img-grid sol">' + sImgs.map((src, i) => '<button type="button" class="cm-img" data-cm-zoom="s:' + i + '"><img src="' + escapeHtml(src) + '" alt="解析图 ' + (i + 1) + '" loading="lazy"></button>').join('') + '</div>' : '') +
      '</div>' +
      '<div class="cm-links"><a class="btn ghost sm" href="' + oldHref + '" target="_blank" rel="noopener">' + icon('external', 'sm') + '<span>在旧版中编辑</span></a></div>' +
    '</div>';
  openModal({
    title: '错题详情',
    wide: true,
    body,
    foot: '<button class="btn ghost" type="button" data-modal-close>关闭</button>' +
      '<button class="btn primary" type="button" data-cm-start>' + icon('play', 'sm') + '<span>单题重练</span></button>',
    onMount(modal, close) {
      const start = modal.querySelector('[data-cm-start]');
      if (start) start.addEventListener('click', () => { close(); ctx.startCard(card.id); });
      modal.querySelectorAll('[data-cm-zoom]').forEach((b) => b.addEventListener('click', () => {
        const [kind, idx] = b.getAttribute('data-cm-zoom').split(':');
        close();
        ctx.openLightbox(kind === 's' ? sImgs : qImgs, Number(idx) || 0);
      }));
    }
  });
}