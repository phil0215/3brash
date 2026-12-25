// Cuoti Studio · 错题详情弹窗
import { escapeHtml, getCardProgress, cardStatus, cardDetailFields } from '../store.js';
import { icon } from '../icons.js';
import { openModal, statusChip, toast, confirmDialog } from '../ui.js';

export function openCardModal(ctx, cardId) {
  const card = ctx.cardMap.get(cardId);
  if (!card) { openModal({ title: '错题详情', body: '<div class="mini-empty">这道题已经从错题本中删除或暂时读不到。</div>' }); return; }
  const st = cardStatus(getCardProgress(ctx.progress, card.id), Date.now());
  const oldHref = '#/notebook?id=' + encodeURIComponent(card.docId || '') + '&mode=' + (card.mode === 'read' ? 'read' : 'math');
  const qImgs = card.questionImages || [];
  const sImgs = card.solutionImages || [];
  const extra = cardDetailFields(card);
  const metaParts = [card.docTitle, card.paper].filter((v, i, arr) => v && arr.indexOf(v) === i).join(' · ');
  const folderLabel = card.folderPath || card.folderName || '';
  const showFolder = folderLabel && folderLabel !== card.docTitle && folderLabel !== card.paper;
  const body =
    '<div class="card-modal">' +
      '<div class="cm-head">' +
        '<div class="cm-title">' + escapeHtml(card.title) + '</div>' +
        '<div class="cm-meta">' +
          (card.mode === 'read' ? '<span class="chip blue">阅读</span>' : '<span class="chip accent">数学</span>') +
          statusChip(st) +
          (showFolder ? '<span class="chip">' + escapeHtml(folderLabel) + '</span>' : '') +
          (metaParts ? '<span class="small muted">' + escapeHtml(metaParts) + '</span>' : '') +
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
          ? '<div class="cm-fields">' + extra.map((f) => '<div class="cm-field' + (f.wide ? ' wide' : '') + '" data-cm-field="' + f.key + '"><small>' + f.label + '</small><p>' + escapeHtml(f.value) + '</p></div>').join('') + '</div>'
          : '<div class="mini-empty">错题本里还没有填写这道题的考点、答案与解析。</div>') +
        (sImgs.length ? '<div class="cm-img-grid sol">' + sImgs.map((src, i) => '<button type="button" class="cm-img" data-cm-zoom="s:' + i + '"><img src="' + escapeHtml(src) + '" alt="解析图 ' + (i + 1) + '" loading="lazy"></button>').join('') + '</div>' : '') +
      '</div>' +
      '<div class="cm-links"><a class="btn ghost sm" href="' + oldHref + '" data-modal-close-link>' + icon('edit', 'sm') + '<span>在错题本中编辑</span></a></div>' +
    '</div>';
  openModal({
    title: '错题详情',
    xwide: true,
    body,
    foot: '<button class="btn ghost danger" type="button" data-cm-del>' + icon('trash', 'sm') + '<span>删除这道错题</span></button>' +
      '<button class="btn ghost" type="button" data-modal-close>关闭</button>' +
      '<button class="btn primary" type="button" data-cm-start>' + icon('play', 'sm') + '<span>单题重练</span></button>',
    onMount(modal, close) {
      const start = modal.querySelector('[data-cm-start]');
      if (start) start.addEventListener('click', () => { close(); ctx.startCard(card.id); });
      const del = modal.querySelector('[data-cm-del]');
      if (del) del.addEventListener('click', async () => {
        const ok = await confirmDialog({
          title: '删除这道错题？',
          message: '「' + card.title + '」会从错题本中永久删除，无法恢复。',
          confirmText: '删除', danger: true
        });
        if (!ok) return;
        const res = await ctx.deleteCuotiCard(card.id);
        if (res && res.ok) toast(res.docRemoved ? '已删除这道错题（错题本已空，已一并移除）' : '已删除这道错题');
        else toast('删除失败，请再试一次');
      });
      modal.querySelectorAll('[data-cm-zoom]').forEach((b) => b.addEventListener('click', () => {
        const [kind, idx] = b.getAttribute('data-cm-zoom').split(':');
        close();
        ctx.openLightbox(kind === 's' ? sImgs : qImgs, Number(idx) || 0);
      }));
    }
  });
}