// 三把刷 · 首页（精简实用版：今日目标与待练 + 最近错题 + 快捷入口）
import {
  escapeHtml, fmtRelative, dayKey, getCardProgress, cardStatus,
  statusLabel, computeStreak, recordAnswered, loadStudyHistory
} from '../store.js';
import { icon } from '../icons.js';
import { bindBoardCards, boardProgressPct } from '../boardcard.js';
import { readingTypeLabel, mathTypeLabel } from '../insights.js';
import { confirmDialog, toast } from '../ui.js';

function greeting() {
  const h = new Date().getHours();
  if (h < 6) return '夜深了';
  if (h < 11) return '早上好';
  if (h < 14) return '中午好';
  if (h < 18) return '下午好';
  return '晚上好';
}

function pad2(n) { return String(n).padStart(2, '0'); }
function heroDateLabel(d) {
  const weekNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ' · ' + (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日 · ' + weekNames[d.getDay()];
}

function statusChip(st) {
  const tone = st === 'mastered' ? 'green' : st === 'wrong' ? 'red' : st === 'new' ? 'gray' : 'amber';
  return '<span class="chip ' + tone + '">' + statusLabel(st) + '</span>';
}

function wrongRow(card, ctx, now) {
  const st = cardStatus(getCardProgress(ctx.progress, card.id), now);
  const qImgs = card.questionImages || [];
  const thumb = qImgs[0];
  const isRead = card.mode === 'read';
  const typeLabel = isRead ? readingTypeLabel(card) : mathTypeLabel(card);
  const reasons = isRead ? [] : (card.reasons || []).slice(0, 2);
  return '<div class="hub-wrow" data-hub-card="' + escapeHtml(card.id) + '">' +
    '<div class="hub-wthumb' + (thumb ? '' : ' no-img') + '">' + (thumb
      ? '<img src="' + escapeHtml(thumb) + '" alt="题目缩略图" loading="lazy">'
      : icon(isRead ? 'read' : 'book', 'sm')) + '</div>' +
    '<div class="hub-wmain">' +
      '<div class="hub-wtitle"><b>' + escapeHtml(card.title) + '</b>' +
        '<span class="chip ' + (isRead ? 'blue' : 'accent') + '">' + escapeHtml(typeLabel) + '</span>' + statusChip(st) + '</div>' +
      '<div class="hub-wmeta">' + icon('folder', 'sm') + '<span>' + escapeHtml(card.docTitle) + '</span>' +
        (card.updatedAt ? '<span>· ' + fmtRelative(card.updatedAt) + '更新</span>' : '') +
        reasons.map((r) => '<span class="chip red">' + escapeHtml(r) + '</span>').join('') +
      '</div>' +
    '</div>' +
    '<div class="hub-wactions">' +
      '<button class="btn sm primary" type="button" data-start-card="' + escapeHtml(card.id) + '">' + icon('play', 'sm') + '<span>练这题</span></button>' +
      '<button class="btn sm" type="button" data-open-card="' + escapeHtml(card.id) + '">' + icon('eye', 'sm') + '<span>详情</span></button>' +
    '</div>' +
  '</div>';
}

function recentListHtml(list, ctx, now, limit) {
  if (!list.length) return '<div class="mini-empty home-empty">还没有错题，先录入一道吧。</div>';
  return '<div class="home-wlist">' + list.slice(0, limit || 5).map((c) => wrongRow(c, ctx, now)).join('') + '</div>';
}

function subjectPanel(mode, ctx, now) {
  const isRead = mode === 'read';
  const subject = ctx.boardDefs.subject && ctx.boardDefs.subject[mode];
  if (!subject) return '';
  const all = subject.all;
  const due = subject.due;
  const mastered = subject.mastered;
  const pct = boardProgressPct(all, ctx.progress, now);
  const primary = due.count ? due : all;
  const nbHref = '#/notebook?mode=' + mode;
  const addHref = '#/notebook?mode=' + mode + '&new=1';
  const trainHref = isRead ? '#/reading' : '#/sat';
  const subjectName = isRead ? '阅读' : '数学';
  return '<section class="home-subject panel" data-home-subject="' + mode + '">' +
    '<div class="hs-head">' +
      '<span class="hs-ic' + (isRead ? ' is-read' : ' is-math') + '">' + icon(isRead ? 'read' : 'function') + '</span>' +
      '<div class="hs-title"><h3>' + subjectName + '错题</h3><p>共 ' + all.count + ' 道 · 已掌握 ' + mastered.count + ' 道</p></div>' +
      '<div class="hs-due' + (due.count ? '' : ' is-zero') + '"><b>' + due.count + '</b><small>今日待练</small></div>' +
    '</div>' +
    '<div class="hs-bar"><div class="bar' + (isRead ? ' blue' : '') + '"><i style="width:' + pct + '%"></i></div><span>掌握率 ' + pct + '%</span></div>' +
    '<div class="hs-actions">' +
      (all.count
        ? '<button class="btn primary sm" type="button" data-start-board="' + escapeHtml(primary.id) + '">' + icon('play', 'sm') +
            '<span>' + (due.count ? '开始今日训练 · ' + due.count + ' 题' : '开始' + subjectName + '训练') + '</span></button>'
        : '<a class="btn primary sm" href="' + addHref + '">' + icon('edit', 'sm') + '<span>新增' + subjectName + '错题</span></a>') +
      '<a class="btn sm" href="' + nbHref + '">' + subjectName + '错题本</a>' +
      '<a class="btn ghost sm" href="' + trainHref + '">' + subjectName + '训练</a>' +
    '</div>' +
  '</section>';
}

function quickLink(href, iconName, label) {
  return '<a href="' + href + '">' + icon(iconName) + '<span>' + label + '</span></a>';
}

export function renderHome(root, ctx) {
  const { data, progress, settings, boardDefs, history } = ctx;
  const cards = data.cards || [];
  const now = Date.now();
  const activeSess = typeof ctx.peekSession === 'function' ? ctx.peekSession() : null;
  const activeAnswered = activeSess ? ctx.sessionSummary(activeSess).stats.answered : 0;
  const dueBoard = boardDefs.byId.get('due');
  const dueIds = dueBoard ? dueBoard.cardIds : [];
  const allBoard = boardDefs.byId.get('all');
  const hasAnyCards = !!(allBoard && allBoard.count);
  const heroStart = dueIds.length ? 'due' : (hasAnyCards ? 'all' : '');

  const todayKey = dayKey(now);
  // 今日目标与连续打卡统计全部做题记录（错题训练 + 数学训练/全真模考 + 阅读训练），与侧栏进度环同口径
  let studyHistory = history;
  try { studyHistory = loadStudyHistory(); } catch (e) { studyHistory = history; }
  const todayRecs = studyHistory.filter((r) => r && dayKey(r.finishedAt) === todayKey);
  const doneToday = todayRecs.reduce((a, r) => a + recordAnswered(r), 0);
  const goal = Math.max(1, Number(settings.dailyGoal) || 10);
  const doneClamped = Math.min(doneToday, goal);
  const goalPct = Math.round(doneClamped / goal * 100);
  const streak = computeStreak(studyHistory, now);

  const dateLabel = heroDateLabel(new Date(now));
  const recentCards = cards.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

  root.innerHTML =
    '<section class="page home-view">' +
      (data.storageOk === false
        ? '<div class="banner warn">' + icon('alert') + '<span>浏览器未开放本机存储，练习记录可能无法保存。</span></div>'
        : '') +
      (cards.length === 0
        ? '<div class="banner info">' + icon('info') + '<div>还没有错题，先到错题本录入。</div></div>'
        : '') +
      (activeSess
        ? '<div class="resume-banner" data-home-resume>' +
            '<div class="rb-main"><span class="rb-ic">' + icon('play') + '</span>' +
              '<div><b>上次练习还没做完：' + escapeHtml(activeSess.boardTitle || '练习') + '</b>' +
                '<span class="small muted">已作答 ' + activeAnswered + ' / ' + activeSess.questionIds.length + ' 题</span></div></div>' +
            '<div class="row"><button class="btn primary" type="button" data-home-resume-go>' + icon('play', 'sm') + '<span>继续练习</span></button>' +
              '<button class="btn ghost" type="button" data-home-resume-drop>放弃</button></div>' +
          '</div>'
        : '') +

      '<header class="home-hero panel">' +
        '<div class="home-hero-main">' +
          '<div class="hero-date" data-hero-date>' + dateLabel + '</div>' +
          '<h1 data-en-html="' + ({ '夜深了': 'Still up? Let’s', '早上好': 'Good morning — let’s', '中午好': 'Good afternoon — let’s', '下午好': 'Good afternoon — let’s', '晚上好': 'Good evening — let’s' }[greeting()] || 'Hello — let’s') + ' <em>nail today’s questions</em>.">' + greeting() + '，把今天的题<em>刷透</em>。</h1>' +
          '<div class="home-actions">' +
            (heroStart
              ? '<button class="btn primary lg" type="button" data-start-board="' + heroStart + '">' + icon('play') + '<span>' + (dueIds.length ? '开始今日训练 · ' + dueIds.length + ' 题' : '开始全部错题训练') + '</span></button>'
              : '<a class="btn primary lg" href="#/notebook?new=1">' + icon('edit') + '<span>添加第一道错题</span></a>') +
            '<a class="btn lg" href="#/notebook">' + icon('edit') + '<span>打开错题本</span></a>' +
            '<a class="btn lg" href="#/notebook?new=1">' + icon('plusCircle') + '<span>新增错题</span></a>' +
          '</div>' +
        '</div>' +
        '<div class="home-goal">' +
          '<div class="hg-top"><span>今日目标</span><b>' + doneToday + '<small> / ' + goal + ' 题</small></b></div>' +
          '<div class="bar"><i style="width:' + goalPct + '%"></i></div>' +
          '<div class="hg-foot"><span>' + (doneToday >= goal ? '今天的目标已完成' : '再刷 ' + (goal - doneToday) + ' 题就达标') + '</span>' +
            (settings.showHomeStreak !== false ? '<span class="hg-streak">' + icon('fire', 'sm') + '连续 ' + streak + ' 天</span>' : '') +
          '</div>' +
        '</div>' +
      '</header>' +

      '<section class="home-section">' +
        '<div class="home-sec-head"><div><h2>今日待练</h2><p>按学科汇总今天要重做的错题，点一下直接开始。</p></div>' +
          '<a class="home-link" href="#/drill">完整错题训练 ' + icon('arrowRight', 'sm') + '</a></div>' +
        '<div class="home-subject-grid">' +
          subjectPanel('math', ctx, now) +
          subjectPanel('read', ctx, now) +
        '</div>' +
      '</section>' +

      '<section class="home-section">' +
        '<div class="home-sec-head"><div><h2>最近错题</h2><p>刚录入或刚更新的错题，可以直接练这一题。</p></div>' +
          '<div class="home-sec-links"><a href="#/library?mode=math">数学错题</a><a href="#/library?mode=read">阅读错题</a></div></div>' +
        '<div class="panel home-recent-panel">' + recentListHtml(recentCards, ctx, now, 5) + '</div>' +
      '</section>' +

      '<nav class="home-quick" aria-label="快捷入口">' +
        quickLink('#/drill', 'drill', '错题训练') +
        quickLink('#/sat', 'sigma', '数学训练') +
        quickLink('#/reading', 'read', '阅读训练') +
        quickLink('#/analytics', 'chart', '错题分析') +
      '</nav>' +
    '</section>';

  bindBoardCards(root, ctx);
  root.querySelectorAll('[data-start-card]').forEach((el) => {
    el.addEventListener('click', () => ctx.startCard(el.getAttribute('data-start-card')));
  });
  root.querySelectorAll('[data-open-card]').forEach((el) => {
    el.addEventListener('click', () => ctx.openCardModal(el.getAttribute('data-open-card')));
  });

  const resumeGo = root.querySelector('[data-home-resume-go]');
  if (resumeGo) resumeGo.addEventListener('click', () => ctx.resumeActiveSession());
  if (root._homeClock) { clearInterval(root._homeClock); root._homeClock = null; }
  root._homeClock = setInterval(() => {
    const dateEl = root.querySelector('.home-view [data-hero-date]');
    if (!dateEl) { clearInterval(root._homeClock); root._homeClock = null; return; }
    dateEl.textContent = heroDateLabel(new Date());
  }, 30000);

  const resumeDrop = root.querySelector('[data-home-resume-drop]');
  if (resumeDrop) resumeDrop.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: '放弃上次练习？',
      message: '当前未提交的作答记录会被丢弃，已经交卷的练习不受影响。',
      confirmText: '放弃练习',
      danger: true
    });
    if (!ok) return;
    ctx.dropActiveSession();
    toast('已放弃上次练习');
    renderHome(root, ctx);
  });
}
