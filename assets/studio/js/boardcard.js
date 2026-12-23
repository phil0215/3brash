// Cuoti Studio · board card helpers
import { escapeHtml, getCardProgress, cardStatus } from './store.js';
import { icon } from './icons.js';
import { toast } from './ui.js';

const TONE_ICON = {
  ink: 'layers', amber: 'clock', red: 'alert', blue: 'spark', green: 'check',
  violet: 'star', gray: 'tag', 'tone-0': 'tag', 'tone-1': 'target', 'tone-2': 'book',
  'tone-3': 'source', 'tone-4': 'focus'
};

export function boardIcon(board) {
  if (board.id && board.id.indexOf('domain:math:') === 0) return 'target';
  if (board.id && board.id.indexOf('domain:read:') === 0) return 'read';
  if (board.id && board.id.indexOf('point:') === 0) return 'target';
  if (board.id && board.id.indexOf('cause:') === 0) return 'alert';
  if (board.id && board.id.indexOf('src:') === 0) return 'source';
  if (board.id && board.id.indexOf('mastery:') === 0) return 'award';
  return board.icon || TONE_ICON[board.tone] || 'layers';
}

export function boardToneClass(tone) {
  const t = String(tone || '');
  if (/^tone-\d$/.test(t)) {
    const palette = ['ink', 'blue', 'violet', 'amber', 'gray'];
    return palette[Number(t.slice(-1)) % palette.length];
  }
  return ['ink', 'amber', 'red', 'blue', 'green', 'violet', 'gray'].indexOf(t) >= 0 ? t : 'ink';
}

export function boardProgressText(board, progress, now) {
  if (!board.count) return '';
  let mastered = 0;
  board.cardIds.forEach((id) => {
    if (cardStatus(getCardProgress(progress, id), now) === 'mastered') mastered++;
  });
  return mastered + '/' + board.count + ' 已掌握';
}

export function boardProgressPct(board, progress, now) {
  if (!board.count) return 0;
  let mastered = 0;
  board.cardIds.forEach((id) => {
    if (cardStatus(getCardProgress(progress, id), now) === 'mastered') mastered++;
  });
  return Math.round((mastered / board.count) * 100);
}

export function boardCardHtml(board, progress, opts) {
  const o = opts || {};
  const now = Date.now();
  const tone = boardToneClass(board.tone);
  const pctv = boardProgressPct(board, progress, now);
  const empty = !board.count;
  return '<button class="board-card tone-' + tone + (empty ? ' is-empty' : '') + (o.compact ? ' compact' : '') + '" type="button" data-start-board="' + escapeHtml(board.id) + '"' +
    ' title="' + escapeHtml(board.desc || board.title) + '">' +
    '<span class="bc-top">' +
      '<span class="bc-ic">' + icon(boardIcon(board)) + '</span>' +
      '<span class="bc-count">' + board.count + ' 题</span>' +
    '</span>' +
    '<span class="bc-title">' + escapeHtml(board.title) + '</span>' +
    '<span class="bc-sub">' + escapeHtml(board.sub || '') + '</span>' +
    '<span class="bc-foot">' +
      '<span class="bc-progress"><span class="bar"><i style="width:' + pctv + '%"></i></span>' +
      '<span class="bc-progress-label">' + (empty ? '暂无题目' : (o.compact ? '已掌握 ' + pctv + '%' : boardProgressText(board, progress, now))) + '</span></span>' +
      '<span class="bc-go">' + icon(empty ? 'info' : 'arrowRight', 'sm') + '</span>' +
    '</span>' +
  '</button>';
}

export function specialRowHtml(board, progress, opts) {
  const o = opts || {};
  const now = Date.now();
  const tone = boardToneClass(board.tone);
  const pctv = boardProgressPct(board, progress, now);
  return '<div class="special-row' + (o.active ? ' active' : '') + '" data-special-id="' + escapeHtml(board.id) + '">' +
    '<span class="sr-ic tone-' + tone + '">' + icon(boardIcon(board)) + '</span>' +
    '<span class="sr-main">' +
      '<span class="sr-title">' + escapeHtml(board.title) + ' <span class="chip ' + (board.count ? 'gray' : 'red') + '">' + board.count + ' 题</span></span>' +
      '<span class="sr-sub">' + escapeHtml(board.sub || '') + (board.desc ? ' · ' + escapeHtml(board.desc) : '') + '</span>' +
      '<span class="sr-bar"><span class="bar ' + (tone === 'red' ? 'red' : tone === 'blue' ? 'blue' : '') + '"><i style="width:' + pctv + '%"></i></span>' +
      '<span class="small muted">已掌握 ' + pctv + '%</span></span>' +
    '</span>' +
    '<button class="btn ' + (board.count ? 'primary' : '') + ' sm" type="button" data-start-board="' + escapeHtml(board.id) + '"' + (board.count ? '' : ' disabled') + '>' +
    icon('play', 'sm') + '<span>开始</span></button>' +
  '</div>';
}

export function bindBoardCards(root, ctx) {
  root.querySelectorAll('[data-start-board]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = el.getAttribute('data-start-board');
      const b = ctx.boardDefs.byId.get(id);
      if (!b || !b.count) { toast('这个板块还没有题目，先去旧版错题本收录错题吧'); return; }
      ctx.startBoard(id, el.getAttribute('data-all') === '1' ? { limit: 0 } : undefined);
    });
  });
}