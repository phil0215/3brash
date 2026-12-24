// 三把刷 · 阅读训练入口与专项训练弹窗
import { escapeHtml } from './store.js';
import { icon } from './icons.js';
import { openModal, closeModal, toast } from './ui.js';
import { boardProgressPct } from './boardcard.js';

// 顺序按首页「阅读」的编排：略读 → 语法 → 专项（词汇/细节/综合）
export const READING_SPECIAL_TYPES = [
  { boardId: 'read:skim', title: '略读 · 结构与主旨', desc: '抓段落功能、主旨与作者态度', icon: 'read' },
  { boardId: 'read:grammar', title: '语法 · 句子结构', desc: '从句、时态、修饰与句子逻辑', icon: 'function' },
  { boardId: 'read:vocab', title: '词汇 · 语境词义', desc: '语境词义、指代与搭配', icon: 'book' },
  { boardId: 'read:evidence', title: '细节 · 证据定位', desc: '定位原文证据、排除干扰选项', icon: 'target' },
  { boardId: 'read:other', title: '综合 · 其他阅读题', desc: '暂未归入以上题型的阅读错题', icon: 'layers' }
];

export function openReadingSpecialModal(ctx) {
  const rows = READING_SPECIAL_TYPES.map((t) => {
    const b = ctx.boardDefs.byId.get(t.boardId);
    if (!b) return null;
    const pct = boardProgressPct(b, ctx.progress, Date.now());
    return '<div class="preview-row rs-row">' +
      '<span class="pr-ic">' + icon(t.icon, 'sm') + '</span>' +
      '<span class="pr-main"><b>' + escapeHtml(t.title) + ' <span class="chip ' + (b.count ? 'gray' : 'red') + '">' + b.count + ' 道</span></b>' +
        '<small>' + escapeHtml(t.desc) + (b.count ? ' · 已掌握 ' + pct + '%' : ' · 暂无对应错题') + '</small></span>' +
      '<button class="btn sm ' + (b.count ? 'primary' : '') + '" type="button" data-rs-start="' + escapeHtml(b.id) + '"' + (b.count ? '' : ' disabled') + '>' +
        icon('play', 'sm') + '<span>' + (b.count ? '开始' : '暂无') + '</span></button>' +
    '</div>';
  }).filter(Boolean).join('');
  const total = READING_SPECIAL_TYPES.reduce((a, t) => {
    const b = ctx.boardDefs.byId.get(t.boardId);
    return a + (b ? b.count : 0);
  }, 0);
  openModal({
    title: '阅读 · 专项训练',
    wide: true,
    body: '<div class="rs-modal">' +
      '<p class="small muted" style="line-height:1.65;margin-bottom:10px">按阅读错题的题型自动分组，共 ' + total + ' 道题次；点一项直接开始专项训练。同一道题可能同时出现在「略读」和「专项训练」里。</p>' +
      '<div class="preview-list">' + rows + '</div>' +
      '<div class="special-tip">还没有对应错题？先到阅读错题本录入，题型来自考点/翻译/题目信息，不需要手动分类。</div>' +
    '</div>',
    foot: '<a class="btn ghost" href="#/notebook?mode=read&amp;new=1" data-modal-close>' + icon('edit', 'sm') + '<span>新增阅读错题</span></a>' +
      '<button class="btn primary" type="button" data-modal-close>关闭</button>',
    onMount(modal) {
      modal.querySelectorAll('[data-rs-start]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-rs-start');
          const b = ctx.boardDefs.byId.get(id);
          if (!b || !b.count) { toast('这个专项还没有题目，先到阅读错题本收录'); return; }
          closeModal();
          ctx.startBoard(id);
        });
      });
    }
  });
}

export function bindReadingSpecialTriggers(root, ctx) {
  root.querySelectorAll('[data-open-read-special]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openReadingSpecialModal(ctx);
    });
  });
}
