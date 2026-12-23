// Cuoti Studio · 检查作答 / 本场结果 / 历史场次详情
import {
  escapeHtml, fmtDateTime, fmtDuration, fmtClock, loadHistory, recordAccuracy
} from '../store.js';
import {
  sessionStats, goToQuestion, loadLastResult, pruneMissingQuestions
} from '../session.js';
import { icon } from '../icons.js';
import { emptyBlock, openModal, confirmDialog, toast, simpleDonut } from '../ui.js';

// ---------- Check answers ----------
export function renderCheck(root, ctx) {
  if (ctx.resetCleanup) ctx.resetCleanup();
  const session = ctx.session || ctx.loadSessionIntoMemory();
  if (!session) { window.location.hash = '#/drill'; return; }
  ctx.session = session;
  const pruned = pruneMissingQuestions(session, ctx.cardMap);
  if (!pruned.total) {
    ctx.session = null;
    toast('本次练习的题目已全部从错题本删除，请重新开始练习');
    window.location.hash = '#/drill';
    return;
  }
  const stats = sessionStats(session);
  const total = session.questionIds.length;

  root.innerHTML =
    '<section class="page check-view narrow">' +
      '<div class="page-head">' +
        '<div><div class="eyebrow">REVIEW ANSWERS</div><h1>检查作答</h1>' +
          '<p class="lede">交卷前确认一下：已答、未答和标记的题目都在这里。点题号可以回到那道题重新检查、校准判定或查看解析。</p></div>' +
        '<div class="page-actions"><button class="btn" type="button" data-back-session>' + icon('arrowLeft', 'sm') + '<span>返回做题</span></button></div>' +
      '</div>' +

      '<div class="check-summary panel">' +
        '<div class="cs-stats">' +
          '<div class="cs-stat"><span>已作答</span><b>' + stats.answered + '</b></div>' +
          '<div class="cs-stat amber"><span>未作答</span><b>' + stats.unanswered + '</b></div>' +
          '<div class="cs-stat pink"><span>已标记</span><b>' + stats.marked + '</b></div>' +
          '<div class="cs-stat blue"><span>待自评</span><b>' + stats.pending + '</b></div>' +
          '<div class="cs-stat green"><span>做对</span><b>' + stats.correct + '</b></div>' +
          '<div class="cs-stat red"><span>记错</span><b>' + stats.wrong + '</b></div>' +
        '</div>' +
        '<div class="cs-legends">' +
          '<span><i class="dot cur"></i>当前题</span><span><i class="dot ok"></i>已答 / 做对</span><span><i class="dot bad"></i>又错了</span>' +
          '<span><i class="dot pend"></i>待自评</span><span><i class="dot"></i>未答</span><span><i class="dot marked"></i>已标记</span>' +
        '</div>' +
        '<div class="check-grid">' + session.questionIds.map((id, i) => {
          const q = session.questions[id] || {};
          const c = ctx.cardMap.get(id);
          let cls = i === session.index ? 'cur ' : '';
          if (q.marked) cls += 'marked ';
          if (q.submitted) cls += q.grade === 'correct' ? 'ok ' : q.grade === 'wrong' ? 'bad ' : 'pend ';
          return '<button type="button" class="chk-btn ' + cls.trim() + '" data-check-index="' + i + '">' +
            '<span class="chk-n">' + (i + 1) + '</span>' +
            '<span class="chk-t">' + escapeHtml(c ? c.title : '题目 ' + (i + 1)) + '</span>' +
            '<span class="chk-s">' + (q.submitted ? (q.grade === 'correct' ? '做对' : q.grade === 'wrong' ? '又错了' : '待自评') : '未答') + (q.marked ? ' · 标记' : '') + '</span>' +
          '</button>';
        }).join('') + '</div>' +
      '</div>' +

      '<div class="check-foot panel">' +
        '<div class="cf-info">' +
          ((stats.unanswered || stats.pending)
            ? icon('alert') + '<div><b>还有 ' + (stats.unanswered ? stats.unanswered + ' 题未作答' : '') + (stats.unanswered && stats.pending ? '，' : '') + (stats.pending ? stats.pending + ' 题待自评' : '') + '</b>' +
              '<span>未作答会在结果里记为未答；待自评可以回到题目里选择「做对了 / 又错了」。</span></div>'
            : icon('checkCircle') + '<div><b>所有题目都已作答并完成判定</b><span>确认无误后即可提交本场，系统会更新每道题的复习计划。</span></div>') +
        '</div>' +
        '<div class="cf-actions">' +
          '<button class="btn" type="button" data-back-session>返回修改</button>' +
          '<button class="btn primary lg" type="button" data-submit-session>' + icon('checkCircle', 'sm') + '<span>提交本场</span></button>' +
        '</div>' +
      '</div>' +
    '</section>';

  const back = () => { window.location.hash = '#/drill/session'; };
  root.querySelectorAll('[data-back-session]').forEach((b) => b.addEventListener('click', back));
  root.querySelectorAll('[data-check-index]').forEach((b) => b.addEventListener('click', () => {
    goToQuestion(ctx.session, Number(b.getAttribute('data-check-index')));
    window.location.hash = '#/drill/session';
  }));
  root.querySelector('[data-submit-session]').addEventListener('click', async () => {
    const s = ctx.session;
    if (!s) return;
    const st = sessionStats(s);
    let msg = '提交后将生成结果页，并按每道题的判定更新复习进度，错题本原题不会被修改。';
    if (st.unanswered || st.pending) {
      msg += '\n\n当前还有 ' + (st.unanswered ? st.unanswered + ' 题未作答' : '') +
        (st.unanswered && st.pending ? '、' : '') + (st.pending ? st.pending + ' 题待自评' : '') + '，会按实际情况计入结果。';
    }
    const ok = await confirmDialog({ title: '提交本场练习？', message: msg, confirmText: '提交并查看结果' });
    if (ok) ctx.finishSession();
  });
}

// ---------- Result ----------
export function renderResult(root, ctx) {
  if (ctx.resetCleanup) ctx.resetCleanup();
  const rawResult = loadLastResult();
  const result = rawResult && typeof rawResult === 'object' && !Array.isArray(rawResult) && Array.isArray(rawResult.results)
    ? rawResult : null;
  if (!result) {
    root.innerHTML = '<section class="page result-view narrow">' +
      '<div class="panel">' + emptyBlock('award', '还没有练习结果', '完成一场练习并提交后，这里会展示正确率、逐题结果和错题回顾。',
        '<div class="row" style="margin-top:8px"><button class="btn primary" type="button" data-go="drill">去训练中心</button><button class="btn" type="button" data-go="analytics">学习报告</button></div>') + '</div></section>';
    return;
  }
  const filter = ctx.state.resultFilter || 'all';
  const num = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0; };
  const all = Array.isArray(result.results)
    ? result.results.filter((r) => r && typeof r === 'object' && !Array.isArray(r)) : [];
  const total = num(result.total) || all.length;
  const correct = num(result.correct);
  const wrong = num(result.wrong);
  const blank = num(result.blank);
  const pending = num(result.pending);
  const accuracy = recordAccuracy(result);
  const accText = accuracy == null ? '—' : accuracy + '%';
  const wrongItems = all.filter((r) => r.grade !== 'correct');
  const shown = filter === 'wrong' ? wrongItems : all;
  const donut = simpleDonut([
    { value: correct, color: 'var(--green)' },
    { value: wrong, color: 'var(--red)' },
    { value: pending, color: 'var(--amber)' },
    { value: blank, color: 'var(--faint)' }
  ], { size: 180, radius: 66, width: 20, centerTop: accText, centerBottom: '正确率', centerSize: 30 });
  const praise = accuracy == null ? '这一场还没有作答，先看看题目与解析，再练一次。' : accuracy >= 90 ? '几乎全对，这一组已经非常稳了。' : accuracy >= 75 ? '发挥不错，把错题再过一遍就更稳了。' : accuracy >= 50 ? '基础在，重点看错题解析和错因复盘。' : '这一组暴露了不少漏洞，先逐题看解析，再重练错题。';
  const gradeChip = (g, revealed) => {
    if (g === 'correct') return '<span class="chip green">' + icon('check', 'sm') + '答对</span>';
    if (g === 'wrong') return '<span class="chip red">' + icon('close', 'sm') + (revealed ? '看了解析' : '又错了') + '</span>';
    if (g === 'pending') return '<span class="chip amber">待自评</span>';
    return '<span class="chip gray">未作答</span>';
  };
  const retryIds = wrongItems.map((r) => r.cardId).filter((id) => ctx.cardMap.has(id));

  root.innerHTML =
    '<section class="page result-view">' +
      '<div class="page-head">' +
        '<div><div class="eyebrow">SESSION RESULT</div><h1>本场练习完成</h1>' +
          '<p class="lede">' + escapeHtml(result.boardTitle || '练习') + (result.boardSub ? ' · ' + escapeHtml(result.boardSub) : '') + ' · ' + fmtDateTime(result.finishedAt) + '</p></div>' +
        '<div class="page-actions">' +
          '<button class="btn" type="button" data-go="analytics">' + icon('chart', 'sm') + '<span>学习报告</span></button>' +
          '<button class="btn" type="button" data-result-drill>' + icon('drill', 'sm') + '<span>返回训练中心</span></button>' +
        '</div>' +
      '</div>' +

      '<div class="result-hero panel">' +
        '<div class="rh-ring">' + donut + '</div>' +
        '<div class="rh-main">' +
          '<div class="rh-kicker">' + icon('award', 'sm') + ' ' + praise + '</div>' +
          '<div class="rh-stats">' +
            '<div class="rs ok"><b>' + correct + '</b><span>答对</span></div>' +
            '<div class="rs bad"><b>' + wrong + '</b><span>又错了</span></div>' +
            '<div class="rs pend"><b>' + pending + '</b><span>待自评</span></div>' +
            '<div class="rs blank"><b>' + blank + '</b><span>未作答</span></div>' +
            '<div class="rs"><b>' + total + '</b><span>总题数</span></div>' +
            '<div class="rs"><b>' + fmtClock(result.durationMs || 0) + '</b><span>本场用时</span></div>' +
          '</div>' +
          '<div class="rh-actions">' +
            (result.boardId && ctx.boardDefs.byId.get(result.boardId) && ctx.boardDefs.byId.get(result.boardId).count
              ? '<button class="btn primary" type="button" data-result-again>' + icon('refresh', 'sm') + '<span>再练一场</span></button>'
              : '<button class="btn primary" type="button" data-go="drill">' + icon('refresh', 'sm') + '<span>再去练一组</span></button>') +
            (retryIds.length
              ? '<button class="btn accent" type="button" data-result-wrong>' + icon('alert', 'sm') + '<span>只练本场未做对 ' + retryIds.length + '</span></button>'
              : '') +
            '<button class="btn" type="button" data-go="plan">' + icon('calendar', 'sm') + '<span>查看复习计划</span></button>' +
          '</div>' +
        '</div>' +
        '<div class="rh-side">' +
          '<div class="rh-side-row"><span>掌握状态变化</span><b>' + (result.updatedCards != null ? result.updatedCards : Math.min(total, correct + wrong)) + ' 题已更新</b></div>' +
          '<div class="rh-side-row"><span>标记</span><b>' + (result.marked || 0) + ' 题</b></div>' +
          '<div class="rh-side-row"><span>正确率</span><b>' + accText + '</b></div>' +
          '<div class="bar ' + (accuracy == null ? '' : accuracy >= 80 ? 'green' : accuracy >= 50 ? 'amber' : 'red') + '"><i style="width:' + (accuracy || 0) + '%"></i></div>' +
          (blank > 0 ? '<div class="small muted" style="margin-top:6px">按已作答 ' + Math.max(0, total - blank) + ' 题计算，未作答不计入</div>' : '') +
        '</div>' +
      '</div>' +

      '<div class="result-tabs">' +
        '<button type="button" class="' + (filter === 'all' ? 'active' : '') + '" data-result-filter="all">全部题目 <b>' + all.length + '</b></button>' +
        '<button type="button" class="' + (filter === 'wrong' ? 'active' : '') + '" data-result-filter="wrong">只看未做对 <b>' + wrongItems.length + '</b></button>' +
      '</div>' +

      '<div class="result-list">' +
        (shown.length
          ? shown.map((r) => {
              const idx = all.indexOf(r) + 1;
              const card = ctx.cardMap.get(r.cardId);
              return '<div class="result-row panel">' +
                '<span class="rr-num">' + idx + '</span>' +
                '<div class="rr-main">' +
                  '<div class="rr-title">' + gradeChip(r.grade, r.revealed) + '<b>' + escapeHtml(r.title || (card ? card.title : '错题 ' + idx)) + '</b>' +
                    (r.mode === 'read' ? '<span class="chip blue">阅读</span>' : '<span class="chip accent">数学</span>') +
                    (r.marked ? '<span class="chip amber">已标记</span>' : '') +
                  '</div>' +
                  '<div class="rr-meta">' +
                    '<span>你的答案：<b>' + escapeHtml(r.answer || '—') + '</b></span>' +
                    '<span>参考答案：<b>' + escapeHtml(r.reference || '—') + '</b></span>' +
                    '<span>用时 ' + fmtClock(r.spentMs || 0) + '</span>' +
                    ((r.reasons || []).slice(0, 2).map((x) => '<span class="chip red">' + escapeHtml(x) + '</span>').join('')) +
                  '</div>' +
                '</div>' +
                '<div class="rr-actions">' +
                  (card
                    ? '<button class="btn sm" type="button" data-result-open="' + escapeHtml(r.cardId) + '">' + icon('eye', 'sm') + '<span>查看解析</span></button>' +
                      '<button class="btn sm" type="button" data-result-retry="' + escapeHtml(r.cardId) + '">' + icon('refresh', 'sm') + '<span>重练这题</span></button>'
                    : '<span class="small muted">原题已不在错题本</span>') +
                '</div>' +
              '</div>';
            }).join('')
          : '<div class="panel">' + emptyBlock('checkCircle', '本场没有错题', '全部题目都答对了，可以再练一组巩固，或者去学习报告看看掌握度变化。',
              '<button class="btn primary" type="button" data-go="drill">再练一组</button>') + '</div>') +
      '</div>' +
    '</section>';

  root.querySelectorAll('[data-result-filter]').forEach((b) => b.addEventListener('click', () => {
    ctx.state.resultFilter = b.getAttribute('data-result-filter');
    renderResult(root, ctx);
  }));
  const drillBtn = root.querySelector('[data-result-drill]');
  if (drillBtn) drillBtn.addEventListener('click', () => { window.location.hash = '#/drill'; });
  const again = root.querySelector('[data-result-again]');
  if (again) again.addEventListener('click', () => ctx.startBoard(result.boardId));
  const wrongBtn = root.querySelector('[data-result-wrong]');
  if (wrongBtn) wrongBtn.addEventListener('click', () => ctx.startCustom(retryIds, '错题重练 · ' + (result.boardTitle || '练习'), '本场错题'));
  root.querySelectorAll('[data-result-open]').forEach((b) => b.addEventListener('click', () => ctx.openCardModal(b.getAttribute('data-result-open'))));
  root.querySelectorAll('[data-result-retry]').forEach((b) => b.addEventListener('click', () => ctx.startCard(b.getAttribute('data-result-retry'))));
}

// ---------- History session detail modal ----------
export function showSessionModal(ctx, sessionId) {
  const list = loadHistory();
  let rec = list.find((r) => r && r.id === sessionId) || null;
  if (!rec) {
    const last = loadLastResult();
    if (last && last.id === sessionId) rec = last;
  }
  if (!rec) { toast('找不到这场练习的记录'); return; }
  const gradeChip = (g, revealed) => {
    if (g === 'correct') return '<span class="chip green">答对</span>';
    if (g === 'wrong') return '<span class="chip red">' + (revealed ? '看了解析' : '又错了') + '</span>';
    if (g === 'pending') return '<span class="chip amber">待自评</span>';
    return '<span class="chip gray">未作答</span>';
  };
  const results = Array.isArray(rec.results)
    ? rec.results.filter((r) => r && typeof r === 'object' && !Array.isArray(r)) : [];
  const wrongIds = results.filter((r) => r.grade !== 'correct' && ctx.cardMap.has(r.cardId)).map((r) => r.cardId);
  const recAcc = recordAccuracy(rec);
  const recAccText = recAcc == null ? '—' : recAcc + '%';
  const body =
    '<div class="sess-modal">' +
      '<div class="sm-top">' +
        '<div class="sm-title">' + escapeHtml(rec.boardTitle || '练习') + '</div>' +
        '<div class="small muted">' + fmtDateTime(rec.finishedAt) + ' · 用时 ' + fmtDuration(rec.durationMs || 0) + ' · ' + (rec.total || 0) + ' 题 · 正确率 ' + recAccText + '</div>' +
      '</div>' +
      '<div class="sm-stats">' +
        '<span class="ok">答对 <b>' + (rec.correct || 0) + '</b></span>' +
        '<span class="bad">又错了 <b>' + (rec.wrong || 0) + '</b></span>' +
        '<span class="pend">待自评 <b>' + (rec.pending || 0) + '</b></span>' +
        '<span>未答 <b>' + (rec.blank || 0) + '</b></span>' +
        '<span>标记 <b>' + (rec.marked || 0) + '</b></span>' +
      '</div>' +
      '<div class="sm-list">' + results.map((r, i) => '<div class="sm-row">' +
        '<span class="sm-num">' + (i + 1) + '</span>' +
        '<div class="sm-main"><b>' + escapeHtml(r.title || '错题 ' + (i + 1)) + '</b>' +
          '<small>你的答案：' + escapeHtml(r.answer || '—') + ' · 参考答案：' + escapeHtml(r.reference || '—') + (r.spentMs ? ' · 用时 ' + fmtClock(r.spentMs) : '') + '</small></div>' +
        gradeChip(r.grade, r.revealed) +
        (ctx.cardMap.has(r.cardId) ? '<button class="btn ghost sm" type="button" data-sm-open="' + escapeHtml(r.cardId) + '">解析</button>' : '') +
      '</div>').join('') + '</div>' +
    '</div>';
  openModal({
    title: '练习详情',
    wide: true,
    body,
    foot: (wrongIds.length ? '<button class="btn accent" type="button" data-sm-retry>' + icon('refresh', 'sm') + '<span>只练本场未做对 ' + wrongIds.length + '</span></button>' : '') +
      '<button class="btn primary" type="button" data-modal-close>关闭</button>',
    onMount(modal, close) {
      modal.querySelectorAll('[data-sm-open]').forEach((b) => b.addEventListener('click', () => {
        const id = b.getAttribute('data-sm-open');
        close();
        ctx.openCardModal(id);
      }));
      const retry = modal.querySelector('[data-sm-retry]');
      if (retry) retry.addEventListener('click', () => {
        close();
        ctx.startCustom(wrongIds, '错题重练 · ' + (rec.boardTitle || '练习'), '历史场次');
      });
    }
  });
}