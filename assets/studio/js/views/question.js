// Cuoti Studio · 答题界面（做题视图 + 草稿板 / 公式参考 / 计算器 / 做题轨迹 / 答题卡）
import {
  escapeHtml, fmtClock, fmtDateTime, parseAnswerLetters, getCardProgress, cardStatus, cardDetailFields,
  lastSaveFailed, sanitizeShortcuts, normalizeShortcutKey, shortcutKeyLabel
} from '../store.js';
import { cardPoint } from '../points.js';
import {
  currentCardId, currentQuestion, sessionElapsed, goToQuestion, submitAnswer, setSelfGrade,
  toggleMark, touchSession, pauseSession, sessionStats, pruneMissingQuestions
} from '../session.js';
import { icon } from '../icons.js';
import { toast, openModal, closeModal, confirmDialog, statusChip } from '../ui.js';

const FONT_STEPS = [0.9, 1, 1.15, 1.3];
let saveWarned = false;

// 保存状态胶囊：写本机成功才敢说「已自动保存」；写失败（配额满/隐私模式）显示真实状态。
function saveChipHtml(failed) {
  return '<span class="save-chip' + (failed ? ' fail' : '') + '" data-save-chip title="' +
    (failed ? '本机存储空间不足，最近的作答没有写进本机；请先清理浏览器存储或导出备份' : '作答会自动保存在这台设备的浏览器里') + '">' +
    icon(failed ? 'alert' : 'check', 'sm') + '<span>' + (failed ? '未保存：本机存储不足' : '已自动保存') + '</span></span>';
}

// 同一段「写盘失败」只提示一次；成功落盘一次后才重新武装
function warnSaveFailure(failed) {
  if (failed && !saveWarned) {
    saveWarned = true;
    toast('本机存储空间不足，刚才的作答没有保存成功');
  } else if (!failed) {
    saveWarned = false;
  }
}

export function renderQuestion(root, ctx) {
  if (ctx.resetCleanup) ctx.resetCleanup();
  // 任一浮层压在做题页上时，单键快捷键和自动下一题都必须停手：
  // 搜索/设置/账户/更多面板与工具层、确认框、灯箱一样属于顶层交互，不能穿透改变底层的选项或切题。
  const overlayOpen = () => !!document.querySelector('.tool-layer, .st-modal-layer, .st-lightbox, .st-search-layer, .st-set-layer, .st-account-layer, #mobileMoreSheet:not([hidden]), #identityGate.is-modal:not([hidden])');
  const session = ctx.session || ctx.loadSessionIntoMemory();
  if (!session) { window.location.hash = '#/drill'; return; }
  ctx.session = session;
  const cardMap = ctx.cardMap;
  const pruned = pruneMissingQuestions(session, cardMap);
  if (!pruned.total) {
    ctx.session = null;
    toast('本次练习的题目已全部从错题本删除，请重新选择题目');
    window.location.hash = '#/drill';
    return;
  }
  const card = cardMap.get(currentCardId(session));
  if (!card) { toast('找不到题目数据'); window.location.hash = '#/drill'; return; }
  const q = currentQuestion(session);
  if (q && !q.submitted && !q.activeSince) q.activeSince = Date.now();
  const idx = session.index;
  const total = session.questionIds.length;
  const submitted = !!q.submitted;
  const live = (ctx.settings && typeof ctx.settings === 'object') ? ctx.settings : (session.settings || {});
  const shortcuts = sanitizeShortcuts(live.shortcuts);
  const scaleRaw = Number(live.fontScale);
  const scale = [0.9, 1, 1.15, 1.3].indexOf(scaleRaw) >= 0 ? scaleRaw : 1;
  const letters = parseAnswerLetters(card.answer);
  const mc = letters.length > 0;
  const correctLetter = letters[0] || '';
  const optionCount = mc ? Math.max(4, 'ABCDEFGH'.indexOf(correctLetter) + 1) : 0;
  const options = mc ? 'ABCDEFGH'.slice(0, optionCount).split('') : [];
  const st = cardStatus(getCardProgress(ctx.progress, card.id), Date.now());
  const showTimer = live.showTimer !== false;
  const timerChipHtml = () => '<span class="timer-chip">' + icon('clock', 'sm') + '<b data-session-timer class="mono">' + fmtClock(sessionElapsed(session)) + '</b></span>';
  const oldHref = '#/notebook?id=' + encodeURIComponent(card.docId || '') + '&mode=' + (card.mode === 'read' ? 'read' : 'math');
  const isLast = idx >= total - 1;
  const saveFailed = lastSaveFailed();
  warnSaveFailure(saveFailed);
  // 阅读题没有 point 时把「考点翻译」当考点展示，和数学的考点位对齐；
  // 标签统一叫「考点」，避免用户填的内容自带「考点翻译：」时出现重复字样。
  const pointText = cardPoint(card);

  root.innerHTML =
    '<section class="page session-view" style="--q-scale:' + scale + '" data-card-id="' + escapeHtml(card.id) + '">' +
      '<div class="session-top panel">' +
        '<button class="icon-btn" type="button" data-exit-session title="保存并退出练习" aria-label="保存并退出练习">' + icon('arrowLeft') + '</button>' +
        '<div class="sp-title"><b>' + escapeHtml(session.boardTitle || '练习') + '</b>' +
          '<span>' + escapeHtml(session.boardSub || card.folderName) + ' · 第 ' + (idx + 1) + ' / ' + total + ' 题</span></div>' +
        '<div class="sp-meta">' +
          (showTimer ? timerChipHtml() : '') +
          saveChipHtml(saveFailed) +
        '</div>' +
        '<div class="sp-actions">' +
          '<button class="tool-btn mark' + (q.marked ? ' on' : '') + '" type="button" data-mark title="标记本题">' + icon('flag', 'sm') + '<span data-mark-label>' + (q.marked ? '已标记' : '标记') + '</span></button>' +
          '<button class="tool-btn" type="button" data-font title="切换题目字号">' + icon('type', 'sm') + '<span>Aa</span></button>' +
          '<button class="tool-btn" type="button" data-tool="nav">' + icon('grid', 'sm') + '<span>答题卡</span></button>' +
        '</div>' +
      '</div>' +

      '<div class="session-tools">' +
        '<button type="button" class="tool-pill" data-tool="scratch">' + icon('pen', 'sm') + '<span>草稿板</span></button>' +
        '<button type="button" class="tool-pill" data-tool="reference">' + icon('formula', 'sm') + '<span>公式参考</span></button>' +
        '<button type="button" class="tool-pill" data-tool="calc">' + icon('calculator', 'sm') + '<span>计算器</span></button>' +
        '<button type="button" class="tool-pill" data-tool="trail">' + icon('route', 'sm') + '<span>做题轨迹</span></button>' +
        '<span class="spacer"></span>' +
        '<a class="tool-pill ghost-link" href="' + oldHref + '&new=0">' + icon('edit', 'sm') + '<span>打开原题本</span></a>' +
      '</div>' +

      '<div class="q-layout">' +
        '<article class="q-card panel">' +
          '<div class="q-meta-row">' +
            '<div class="q-meta-left">' +
              (card.mode === 'read' ? '<span class="chip blue">阅读</span>' : '<span class="chip accent">数学</span>') +
              '<span class="chip">' + escapeHtml(card.folderName) + '</span>' +
              (card.docTitle ? '<span class="q-doc">' + escapeHtml(card.docTitle) + '</span>' : '') +
              (card.paper && card.paper !== card.docTitle ? '<span class="q-doc">· ' + escapeHtml(card.paper) + '</span>' : '') +
            '</div>' +
            '<div class="q-meta-right">' + statusChip(st) + '</div>' +
          '</div>' +
          ((card.reasons && card.reasons.length)
            ? '<div class="q-reasons">' + card.reasons.slice(0, 4).map((r) => '<span class="chip red">' + escapeHtml(r) + '</span>').join('') + '</div>'
            : '') +

          '<div class="q-prompt">' +
            (pointText ? '<div class="q-point"><span class="q-point-label">考点</span><span>' + escapeHtml(pointText) + '</span></div>' : '') +
            (card.questionImages.length
              ? '<div class="qimg-grid n' + Math.min(card.questionImages.length, 4) + '">' +
                  card.questionImages.map((src, i) => '<button type="button" class="qimg" data-zoom-q="' + i + '" title="点击放大">' +
                    '<img src="' + escapeHtml(src) + '" alt="题目图片 ' + (i + 1) + '" loading="lazy"></button>').join('') +
                '</div>'
              : '<div class="q-noimg">' +
                  '<span class="q-noimg-ic">' + icon('note', 'lg') + '</span>' +
                  '<b>暂无题目图</b>' +
                  '<p><a href="' + oldHref + '">去错题本补图</a></p>' +
                '</div>') +
          '</div>' +

          '<div class="q-answer-area">' +
            (!submitted
              ? renderAnswerWidget(card, q, mc, options, shortcuts)
              : renderFeedback(card, q, oldHref, ctx)) +
          '</div>' +
        '</article>' +

        '<aside class="q-side">' +
          '<div class="q-side-card panel">' +
            '<h3>本场进度</h3>' +
            '<div class="qs-stats">' +
              '<div><b>' + (idx + 1) + '<small>/' + total + '</small></b><span>当前题号</span></div>' +
              '<div><b>' + sessionStats(session).answered + '</b><span>已作答</span></div>' +
              '<div><b>' + sessionStats(session).marked + '</b><span>已标记</span></div>' +
            '</div>' +
            '<div class="bar accent"><i style="width:' + Math.round(((idx + 1) / total) * 100) + '%"></i></div>' +
          '</div>' +
          '<div class="q-side-card panel">' +
            '<h3>快捷操作</h3>' +
            '<div class="q-side-links">' +
              '<button type="button" class="qs-link" data-tool="scratch">' + icon('pen', 'sm') + '打开草稿板</button>' +
              '<button type="button" class="qs-link" data-tool="calc">' + icon('calculator', 'sm') + '打开计算器</button>' +
              '<button type="button" class="qs-link" data-tool="reference">' + icon('formula', 'sm') + '公式参考</button>' +
              '<button type="button" class="qs-link" data-tool="trail">' + icon('route', 'sm') + '查看做题轨迹</button>' +
              '<button type="button" class="qs-link" data-tool="nav">' + icon('grid', 'sm') + '打开答题卡</button>' +
            '</div>' +
          '</div>' +
        '</aside>' +
      '</div>' +

      '<div class="session-foot panel">' +
        '<button class="btn" type="button" data-prev' + (idx === 0 ? ' disabled' : '') + '>' + icon('chevronLeft', 'sm') + '<span>上一题</span></button>' +
        '<div class="sf-center"><span class="small muted">第 ' + (idx + 1) + ' / ' + total + ' 题</span>' +
          '<div class="sf-dots">' +
            (() => {
              const dotTotal = Math.min(total, 14);
              const dotStart = total <= 14 ? 0 : Math.max(0, Math.min(idx - Math.floor(14 / 2), total - 14));
              return (dotStart > 0 ? '<span class="small muted">…</span>' : '') +
                Array.from({ length: dotTotal }).map((_, k) => {
                  const i = dotStart + k;
                  const qq = session.questions[session.questionIds[i]];
                  return '<i title="第 ' + (i + 1) + ' 题" class="' + (i === idx ? 'cur' : '') + (qq && qq.submitted ? (qq.grade === 'correct' ? ' ok' : qq.grade === 'wrong' ? ' bad' : ' pend') : '') + '"></i>';
                }).join('') +
                (dotStart + dotTotal < total ? '<span class="small muted">…</span>' : '');
            })() + '</div>' +
        '</div>' +
        '<div class="sf-actions">' +
          '<button class="btn ghost" type="button" data-check>' + icon('grid', 'sm') + '<span>检查作答</span></button>' +
          '<button class="btn primary" type="button" data-next>' + icon(isLast ? 'checkCircle' : 'arrowRight', 'sm') + '<span>' + (isLast ? '检查并交卷' : '下一题') + '</span></button>' +
        '</div>' +
      '</div>' +
    '</section>';

  // ---- timers / save ----
  let timerId = null;
  const startTimer = () => {
    if (timerId) return;
    timerId = setInterval(() => {
      const el = root.querySelector('[data-session-timer]');
      if (el && ctx.session) el.textContent = fmtClock(sessionElapsed(ctx.session));
    }, 500);
  };
  const stopTimer = () => {
    if (!timerId) return;
    clearInterval(timerId);
    timerId = null;
  };
  if (showTimer) startTimer();
  let draftSaveTimer = null;
  let autoNextTimer = null;
  // 保存胶囊就地刷新（不重绘整页）：每次 touchSession 落盘之后调用，失败立刻变成红色警示态
  const refreshSaveChip = () => {
    const failed = lastSaveFailed();
    const chip = root.querySelector('[data-save-chip]');
    if (chip) chip.outerHTML = saveChipHtml(failed);
    warnSaveFailure(failed);
  };

  // ---- basic navigation ----
  const rerender = (toTop) => {
    renderQuestion(root, ctx);
    if (toTop) window.scrollTo(0, 0);
  };
  const goNext = () => {
    if (!ctx.session) return;
    if (autoNextTimer) { clearTimeout(autoNextTimer); autoNextTimer = null; }
    if (isLast) { window.location.hash = '#/drill/check'; return; }
    goToQuestion(ctx.session, ctx.session.index + 1);
    rerender(true);
  };
  const goPrev = () => {
    if (!ctx.session || ctx.session.index <= 0) return;
    if (autoNextTimer) { clearTimeout(autoNextTimer); autoNextTimer = null; }
    goToQuestion(ctx.session, ctx.session.index - 1);
    rerender(true);
  };
  // 键盘 → 与底栏「下一题 / 检查并交卷」走同一道闸：本题没提交就提示，不允许静默跳走。
  // 需要跳题时仍可用「答题卡」显式选择题号。
  const nextStep = () => {
    if (!ctx.session) return;
    const qq = currentQuestion(ctx.session);
    if (!qq || !qq.submitted) {
      toast(isLast ? '请先提交本题，再检查交卷' : '请先提交本题，或点「不会，直接看解析」');
      return;
    }
    goNext();
  };

  root.querySelector('[data-exit-session]').addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: '暂时退出练习？',
      message: '当前作答和草稿会自动保存，下次从训练中心点击「继续练习」即可接着做。',
      confirmText: '保存并退出', cancelText: '继续做题'
    });
    if (ok) {
      pauseSession(ctx.session);
      window.location.hash = '#/drill';
    }
  });
  root.querySelector('[data-prev]').addEventListener('click', goPrev);
  root.querySelector('.session-foot [data-next]').addEventListener('click', nextStep);
  root.querySelector('[data-check]').addEventListener('click', () => { window.location.hash = '#/drill/check'; });

  // mark
  root.querySelector('[data-mark]').addEventListener('click', () => {
    const on = toggleMark(ctx.session);
    const btn = root.querySelector('[data-mark]');
    btn.classList.toggle('on', on);
    btn.querySelector('[data-mark-label]').textContent = on ? '已标记' : '标记';
    refreshSaveChip();
    toast(on ? '已标记本题' : '已取消标记');
  });
  // font
  root.querySelector('[data-font]').addEventListener('click', () => {
    const curRaw = Number((ctx.settings && ctx.settings.fontScale) || ctx.session.settings.fontScale || 1);
    const cur = FONT_STEPS.indexOf(curRaw) >= 0 ? curRaw : 1;
    const ni = (FONT_STEPS.indexOf(cur) + 1) % FONT_STEPS.length;
    const ns = FONT_STEPS[ni];
    ctx.session.settings.fontScale = ns;
    if (typeof ctx.applySettings === 'function') ctx.applySettings({ fontScale: ns });
    touchSession(ctx.session);
    refreshSaveChip();
    root.querySelector('.session-view').style.setProperty('--q-scale', ns);
    toast('题目字号：' + ({ 0.9: '小', 1: '标准', 1.15: '大', 1.3: '特大' }[ns] || '标准'));
  });
  // tools
  root.querySelectorAll('[data-tool]').forEach((b) => b.addEventListener('click', () => {
    const which = b.getAttribute('data-tool');
    if (which === 'nav') openQuestionNav(ctx, rerender);
    else if (which === 'scratch') openScratch(ctx, card, q);
    else if (which === 'reference') openReferenceModal();
    else if (which === 'calc') openCalculator();
    else if (which === 'trail') openTrail(ctx, card, q);
  }));
  // zoom question images
  root.querySelectorAll('[data-zoom-q]').forEach((b) => b.addEventListener('click', () => {
    ctx.openLightbox(card.questionImages, Number(b.getAttribute('data-zoom-q')) || 0);
  }));

  // ---- answer widget bindings (pre-submit) ----
  if (!submitted) {
    const choiceBtns = root.querySelectorAll('[data-choice]');
    choiceBtns.forEach((b) => b.addEventListener('click', () => selectChoice(b.getAttribute('data-choice'))));
    const input = root.querySelector('[data-answer-input]');
    if (input) {
      input.addEventListener('input', () => {
        q.answer = input.value;
        clearTimeout(draftSaveTimer);
        draftSaveTimer = setTimeout(() => { if (ctx.session) { touchSession(ctx.session); refreshSaveChip(); } }, 260);
      });
      input.addEventListener('keydown', (e) => {
        if (e.isComposing || e.keyCode === 229) return;
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          e.stopPropagation();
          doSubmit();
        }
      });
    }
    const submitBtn = root.querySelector('[data-submit]');
    if (submitBtn) submitBtn.addEventListener('click', doSubmit);
    const revealBtn = root.querySelector('[data-reveal]');
    if (revealBtn) revealBtn.addEventListener('click', doReveal);
  } else {
    root.querySelectorAll('[data-grade]').forEach((b) => b.addEventListener('click', () => {
      setSelfGrade(ctx.session, b.getAttribute('data-grade'));
      rerender();
    }));
    root.querySelectorAll('[data-zoom-s]').forEach((b) => b.addEventListener('click', () => {
      ctx.openLightbox(card.solutionImages, Number(b.getAttribute('data-zoom-s')) || 0);
    }));
    const nextBtn = root.querySelector('.fb-actions [data-next]');
    if (nextBtn) nextBtn.addEventListener('click', goNext);
  }

  function selectChoice(letter) {
    if (!ctx.session) return;
    const qq = currentQuestion(ctx.session);
    if (!qq || qq.submitted) return;
    qq.answer = letter;
    touchSession(ctx.session);
    refreshSaveChip();
    // 选中后保留按钮焦点：键盘用户按 Space 选中再 Tab 能继续停在选项上；Enter 仍由页面快捷键提交
    const activeChoice = document.activeElement && document.activeElement.closest ? document.activeElement.closest('[data-choice]') : null;
    let nextChoiceBtn = null;
    root.querySelectorAll('[data-choice]').forEach((b) => {
      const on = b.getAttribute('data-choice') === letter;
      b.classList.toggle('sel', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (on) nextChoiceBtn = b;
    });
    // 焦点本来就在选项按钮上时，用字母/数字切到另一个选项要把焦点一起带过去，避免随后按 Space 又落回旧选项
    if (activeChoice && nextChoiceBtn && activeChoice !== nextChoiceBtn) {
      try { nextChoiceBtn.focus({ preventScroll: true }); } catch (e) { /* 旧环境忽略 preventScroll */ }
    }
  }

  function doSubmit() {
    if (!ctx.session) return;
    const qq = currentQuestion(ctx.session);
    if (!qq || qq.submitted) return;
    const input = root.querySelector('[data-answer-input]');
    const raw = mc ? qq.answer : (input ? input.value : qq.answer);
    if (!mc && !String(raw || '').trim()) { toast('请先输入答案，或选择「不会，直接看解析」'); if (input) input.focus(); return; }
    if (mc && !raw) { toast('请选择一个选项'); return; }
    const res = submitAnswer(ctx.session, card, raw, {});
    if (!res || res.error) { toast(res && res.error || '提交失败'); return; }
    const autoNext = ctx.settings ? ctx.settings.autoNext === true : session.settings.autoNext === true;
    const autoNextDelay = Math.max(150, Number(ctx.settings ? ctx.settings.autoNextDelay : session.settings.autoNextDelay) || 500);
    if (res.grade === 'correct' && autoNext && !isLast) {
      toast('回答正确');
      const mySession = ctx.session;
      if (autoNextTimer) clearTimeout(autoNextTimer);
      autoNextTimer = setTimeout(() => {
        autoNextTimer = null;
        // 只推进同一场、同一题、仍为自动判定正确的题；浮层打开或改判后不抢切题
        if (!ctx.session || ctx.session !== mySession || ctx.session.index !== idx) return;
        if (window.location.hash.indexOf('/drill/session') < 0) return;
        if (overlayOpen()) return;
        const cur = currentQuestion(ctx.session);
        if (!cur || !cur.submitted || cur.grade !== 'correct' || cur.autoGrade !== 'match') return;
        goNext();
      }, autoNextDelay);
    }
    rerender();
  }

  function doReveal() {
    if (!ctx.session) return;
    const qq = currentQuestion(ctx.session);
    if (!qq || qq.submitted) return;
    submitAnswer(ctx.session, card, qq.answer || '', { reveal: true });
    rerender();
  }

  // ---- keyboard ----
  const keyHandler = (e) => {
    if (e.defaultPrevented || e.isComposing || e.keyCode === 229) return;
    // 带 Ctrl / ⌘ / Alt 的组合键交还给浏览器和系统：Ctrl+C 复制、Ctrl+S 保存、Ctrl+← 后退不能被答题页单键快捷键吞掉
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (overlayOpen()) return;
    const tag = (document.activeElement && document.activeElement.tagName) || '';
    const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    if (e.key === 'Escape') return;
    if (typing) return;
    const keyboardOn = ctx.settings ? ctx.settings.keyboard !== false : session.settings.keyboard !== false;
    if (!keyboardOn) return;
    // 每次按键读取当前设置，设置窗刚改完快捷键也能立刻生效
    const curSettings = (ctx.settings && typeof ctx.settings === 'object') ? ctx.settings : (session.settings || {});
    const sc = sanitizeShortcuts(curSettings.shortcuts);
    const key = normalizeShortcutKey(e.key);
    if (!key) return;
    if (key === sc.prev) { e.preventDefault(); goPrev(); return; }
    if (key === sc.next) { e.preventDefault(); nextStep(); return; }
    const qq = currentQuestion(ctx.session);
    // 选择题未提交时，A–H / 1–8 首先代表选项：默认 C 是「计算器」键，不能抢走选项 C
    // （阅读、SAT 考场同一规则；自定义成非选项字母如 Y / X 后仍可直接开工具）
    const isOptionKey = !!(qq && !qq.submitted && mc) && (
      options.indexOf(key) >= 0 || (/^[1-8]$/.test(key) && Number(key) <= options.length)
    );
    if (!isOptionKey) {
      if (key === sc.mark) { e.preventDefault(); const markBtn = root.querySelector('[data-mark]'); if (markBtn) markBtn.click(); return; }
      if (key === sc.scratch) { e.preventDefault(); openScratch(ctx, card, q); return; }
      if (key === sc.calc) { e.preventDefault(); openCalculator(); return; }
    }
    if (!qq || !qq.submitted) {
      if (key === sc.submit) {
        if (!mc || qq.answer || (root.querySelector('[data-answer-input]') && root.querySelector('[data-answer-input]').value)) {
          e.preventDefault(); doSubmit(); return;
        }
        // 选择题还没选答案时不吞掉这个键：若它同时是选项键，先正常选上选项
      }
      if (mc) {
        // 字母：大小写都按大写比对（a/A 都能选 A）；数字 1–8 选第 n 个选项
        const up = e.key.toUpperCase();
        if (options.indexOf(up) >= 0) { e.preventDefault(); selectChoice(up); }
        else if (/^[1-8]$/.test(e.key) && Number(e.key) <= options.length) { e.preventDefault(); selectChoice(options[Number(e.key) - 1]); }
      }
    } else if (key === sc.submit) {
      e.preventDefault(); goNext();
    }
  };
  document.addEventListener('keydown', keyHandler);

  if (ctx.setLiveApply) ctx.setLiveApply((settings) => {
    const wrap = root.querySelector('.session-view');
    if (!wrap || !ctx.session) return;
    const fsRaw = Number(settings && settings.fontScale);
    const fs = FONT_STEPS.indexOf(fsRaw) >= 0 ? fsRaw : 1;
    if (wrap.style.getPropertyValue('--q-scale') !== String(fs)) wrap.style.setProperty('--q-scale', String(fs));
    const wantTimer = settings ? settings.showTimer !== false : true;
    const chip = wrap.querySelector('.sp-meta .timer-chip');
    if (wantTimer && !chip) {
      const meta = wrap.querySelector('.sp-meta');
      if (meta) {
        const save = meta.querySelector('[data-save-chip]');
        if (save) save.insertAdjacentHTML('beforebegin', timerChipHtml());
        else meta.insertAdjacentHTML('afterbegin', timerChipHtml());
      }
      startTimer();
    } else if (!wantTimer && chip) {
      chip.remove();
      stopTimer();
    }
  });

  if (ctx.setCleanup) ctx.setCleanup(() => {
    stopTimer();
    clearTimeout(draftSaveTimer);
    // autoNextTimer 不在这里清：提交后的重绘会先触发上一轮回调，清掉就等于取消自动下一题；
    // 定时器自身会校验场次/题号/路由/浮层状态后安全退出。
    document.removeEventListener('keydown', keyHandler);
  });
}

function renderAnswerWidget(card, q, mc, options, shortcuts) {
  const submitHint = '<span class="small muted answer-tip"><kbd class="sc-inline-key">' + escapeHtml(shortcutKeyLabel(shortcuts.submit)) + '</kbd><span>提交</span></span>';
  if (mc) {
    return '<div class="answer-box">' +
      '<div class="answer-head"><b>选择答案</b><span class="small muted">点击选项</span></div>' +
      '<div class="choice-list" role="group" aria-label="答案选项">' + options.map((l) => '<button type="button" class="choice-btn' + (q.answer === l ? ' sel' : '') + '" data-choice="' + l + '" aria-pressed="' + (q.answer === l ? 'true' : 'false') + '">' +
        '<span class="choice-letter">' + l + '</span><span class="choice-text">选项 ' + l + '</span></button>').join('') + '</div>' +
      '<div class="answer-actions">' +
        '<button class="btn primary lg" type="button" data-submit>' + icon('check', 'sm') + '<span>提交答案</span></button>' +
        '<button class="btn ghost" type="button" data-reveal>' + icon('eye', 'sm') + '<span>不会，直接看解析</span></button>' +
        submitHint +
      '</div></div>';
  }
  const long = (card.answer || '').length > 26;
  return '<div class="answer-box">' +
    '<div class="answer-head"><b>写出你的答案</b><span class="small muted">只写最终答案</span></div>' +
    (long
      ? '<textarea class="input answer-input" data-answer-input rows="3" placeholder="输入答案">' + escapeHtml(q.answer || '') + '</textarea>'
      : '<input class="input answer-input" data-answer-input type="text" autocomplete="off" placeholder="输入答案" value="' + escapeHtml(q.answer || '') + '">') +
    '<div class="answer-actions">' +
      '<button class="btn primary lg" type="button" data-submit>' + icon('check', 'sm') + '<span>提交答案</span></button>' +
      '<button class="btn ghost" type="button" data-reveal>' + icon('eye', 'sm') + '<span>不会，直接看解析</span></button>' +
      submitHint +
    '</div></div>';
}

function renderFeedback(card, q, oldHref, ctx) {
  const auto = q.autoGrade;
  const grade = q.grade;
  let tone = 'pending', title = '已提交，请自评', desc = '这道题的原错题没有可自动比对的参考答案，请对照解析判断自己是否做对。', ic = 'info';
  if (grade === 'correct') {
    tone = 'ok'; ic = 'checkCircle';
    title = auto === 'match' ? '回答正确' : '已判定为做对了';
    desc = auto === 'match' ? '与参考答案一致，本题按做对记录。' : '你已把本题改判为做对，复习间隔会正常延长。';
  } else if (grade === 'wrong') {
    tone = 'bad'; ic = 'xCircle';
    if (auto === 'reveal') { title = '已查看解析，先记为又错了'; desc = '本题会回到复习队列；如果看解析后确认自己其实会做，可以改判为做对。'; }
    else if (auto === 'mismatch') { title = '与参考答案不一致'; desc = '先按做错记录；对照解析后如果确认自己的写法等价，可以改判为做对。'; }
    else if (auto === 'self') { title = '已自评：又错了'; desc = '本题会回到复习队列，明天继续重做。'; }
    else { title = '已判定为又错了'; desc = '本题会回到复习队列，直到真正做对。'; }
  }
  const refAnswer = card.answer || '';
  const rightOpt = card.right && card.right !== card.answer ? card.right : '';
  const solText = card.solutionText || '';
  const hasSol = Boolean(solText || card.solutionImages.length);
  const hasReadOpts = card.mode === 'read' && Boolean(rightOpt || card.wrongopt);
  const textExtras = cardDetailFields(card, { skip: ['point', 'answer', 'solution', 'right', 'wrongopt'] });
  const hasTextExtras = textExtras.length > 0;
  const hasExtras = Boolean((card.reasons && card.reasons.length) || hasTextExtras);
  return '<div class="feedback ' + tone + '">' +
    '<div class="fb-banner"><span class="fb-ic">' + icon(ic) + '</span><div><b>' + title + '</b><p>' + desc + '</p></div></div>' +
    '<div class="fb-compare">' +
      '<div><small>你的答案</small><b>' + escapeHtml(q.answer || (q.revealed ? '未作答' : '—')) + '</b></div>' +
      '<div><small>参考答案</small><b>' + (refAnswer ? escapeHtml(refAnswer) : '<span class="muted">原错题未填写</span>') + '</b></div>' +
      '<div class="fb-spent"><small>本题用时</small><b>' + fmtClock(q.spentMs || 0) + '</b></div>' +
    '</div>' +
    '<div class="fb-grade">' +
      '<span class="fb-grade-label">本题判定</span>' +
      '<button type="button" class="grade-btn correct' + (grade === 'correct' ? ' on' : '') + '" data-grade="correct">' + icon('check', 'sm') + '做对了</button>' +
      '<button type="button" class="grade-btn wrong' + (grade === 'wrong' ? ' on' : '') + '" data-grade="wrong">' + icon('close', 'sm') + '又错了</button>' +
      '<span class="small muted">' + (grade ? '可改判' : '未选择将记为待自评') + '</span>' +
    '</div>' +
    (hasReadOpts
      ? '<div class="fb-section">' +
          '<h4>选项分析</h4>' +
          '<div class="ref-split">' +
            (rightOpt ? '<div class="ref-item ok"><small>正确选项</small><span>' + escapeHtml(rightOpt) + '</span></div>' : '') +
            (card.wrongopt ? '<div class="ref-item bad"><small>错误选项</small><span>' + escapeHtml(card.wrongopt) + '</span></div>' : '') +
          '</div>' +
        '</div>'
      : '') +
    (hasSol
      ? '<div class="fb-section">' +
          '<h4>解析与解法</h4>' +
          (solText ? '<div class="sol-text">' + escapeHtml(solText) + '</div>' : '') +
          (card.solutionImages.length
            ? '<div class="sol-img-grid">' + card.solutionImages.map((src, i) => '<button type="button" class="sol-img" data-zoom-s="' + i + '" title="点击放大">' +
                '<img src="' + escapeHtml(src) + '" alt="解析图片 ' + (i + 1) + '" loading="lazy"></button>').join('') + '</div>'
            : '') +
        '</div>'
      : '') +
    (hasExtras
      ? '<div class="fb-section">' +
          '<h4>错因与复盘</h4>' +
          ((card.reasons && card.reasons.length) ? '<div class="q-reasons">' + card.reasons.map((r) => '<span class="chip red">' + escapeHtml(r) + '</span>').join('') + '</div>' : '') +
          (hasTextExtras ? '<div class="fb-extra-grid">' +
            textExtras.map((f) => '<div class="fb-extra' + (f.wide || card.mode === 'read' ? ' wide' : '') + '" data-fb-field="' + f.key + '"><small>' + f.label + '</small><p>' + escapeHtml(f.value) + '</p></div>').join('') +
          '</div>' : '') +
        '</div>'
      : '') +
    '<div class="fb-actions">' +
      '<button type="button" class="btn primary" data-next>' + icon('arrowRight', 'sm') + '<span>' + (ctx.session.index >= ctx.session.questionIds.length - 1 ? '去检查并交卷' : '下一题') + '</span></button>' +
      '<button type="button" class="btn" data-tool="trail">' + icon('route', 'sm') + '<span>做题轨迹</span></button>' +
      '<a class="btn ghost" href="' + oldHref + '">' + icon('edit', 'sm') + '<span>错题本编辑</span></a>' +
    '</div>' +
  '</div>';
}

// 打开新浮层前先走旧浮层自己的关闭逻辑（草稿板需要落盘后再移除）
function closeToolLayers() {
  document.querySelectorAll('.tool-layer').forEach((layerEl) => {
    const closer = layerEl.querySelector('[data-close-scratch], [data-close-layer]');
    if (closer) closer.click();
    else layerEl.remove();
  });
}

// 浮层焦点收口（与通用弹窗 / 灯箱同一套规则）：打开时焦点移进浮层，Tab / Shift+Tab 在浮层内循环，
// 不让键盘焦点跑到遮罩后的答题页；浮层移除后焦点回到原触发按钮。
function modalizeLayer(layer, preferSel) {
  const prev = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
  const SEL = 'button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
  const items = () => Array.from(layer.querySelectorAll(SEL)).filter((el) => !el.disabled && el.getClientRects().length > 0);
  const onKey = (e) => {
    if (!document.body.contains(layer)) { document.removeEventListener('keydown', onKey, true); return; }
    if (e.key !== 'Tab') return;
    const list = items();
    if (!list.length) { e.preventDefault(); return; }
    const first = list[0], last = list[list.length - 1];
    const active = document.activeElement;
    if (!layer.contains(active)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
    else if (e.shiftKey && active === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
  };
  document.addEventListener('keydown', onKey, true);
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    document.removeEventListener('keydown', onKey, true);
    if (prev && document.contains(prev) && typeof prev.focus === 'function') {
      try { prev.focus({ preventScroll: true }); } catch (e) { /* 旧环境忽略焦点还原参数 */ }
    }
  };
  const target = (preferSel && layer.querySelector(preferSel)) || items()[0];
  if (target && typeof target.focus === 'function') {
    try { target.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }
  return release;
}

// ---------- Question nav overlay ----------
function openQuestionNav(ctx, rerender) {
  closeToolLayers();
  const session = ctx.session;
  const stats = sessionStats(session);
  const layer = document.createElement('div');
  layer.className = 'tool-layer nav-layer';
  layer.innerHTML =
    '<div class="tool-backdrop" data-close-layer></div>' +
    '<div class="nav-panel">' +
      '<div class="np-head"><div><b>答题卡</b><span class="small muted">共 ' + session.questionIds.length + ' 题 · 已答 ' + stats.answered + ' · 未答 ' + stats.unanswered + ' · 标记 ' + stats.marked + '</span></div>' +
        '<button class="icon-btn" type="button" data-close-layer aria-label="关闭">' + icon('close') + '</button></div>' +
      '<div class="np-legend"><span><i class="dot cur"></i>当前</span><span><i class="dot ok"></i>做对</span><span><i class="dot bad"></i>又错了</span>' +
        '<span><i class="dot pend"></i>待自评</span><span><i class="dot"></i>未答</span><span><i class="dot marked"></i>已标记</span></div>' +
      '<div class="np-grid">' + session.questionIds.map((id, i) => {
        const qq = session.questions[id] || {};
        const c = ctx.cardMap.get(id);
        let cls = i === session.index ? 'cur ' : '';
        if (qq.marked) cls += 'marked ';
        if (qq.submitted) cls += qq.grade === 'correct' ? 'ok ' : qq.grade === 'wrong' ? 'bad ' : 'pend ';
        return '<button type="button" class="np-btn ' + cls.trim() + '" data-nav-index="' + i + '" title="' + escapeHtml(c ? c.title : '题目 ' + (i + 1)) + '">' + (i + 1) +
          (qq.marked ? '<i class="np-flag"></i>' : '') + '</button>';
      }).join('') + '</div>' +
      '<div class="np-foot"><button class="btn" type="button" data-close-layer>继续做题</button>' +
        '<button class="btn primary" type="button" data-nav-check>' + icon('grid', 'sm') + '<span>检查作答并交卷</span></button></div>' +
    '</div>';
  document.body.appendChild(layer);
  const releaseNav = modalizeLayer(layer, '.np-btn.cur');
  const closeNav = () => { layer.remove(); releaseNav(); };
  layer.querySelectorAll('[data-close-layer]').forEach((b) => b.addEventListener('click', closeNav));
  layer.querySelectorAll('[data-nav-index]').forEach((b) => b.addEventListener('click', () => {
    goToQuestion(ctx.session, Number(b.getAttribute('data-nav-index')));
    closeNav();
    rerender(true);
  }));
  layer.querySelector('[data-nav-check]').addEventListener('click', () => { closeNav(); window.location.hash = '#/drill/check'; });
}

// ---------- Scratchpad ----------
function openScratch(ctx, card, q) {
  closeToolLayers();
  const sess = ctx.session;
  const layer = document.createElement('div');
  layer.className = 'tool-layer scratch-layer';
  layer.innerHTML =
    '<div class="tool-backdrop" data-close-scratch></div>' +
    '<aside class="tool-panel scratch-panel">' +
      '<div class="tp-head"><div><b>草稿板</b><span class="small muted">' + escapeHtml(card.title || '当前题目') + '</span></div>' +
        '<button class="icon-btn" type="button" data-close-scratch aria-label="关闭">' + icon('close') + '</button></div>' +
      '<div class="scratch-tools">' +
        '<div class="scratch-colors">' +
          ['#2b2722', '#9a5b3c', '#3d6ea5', '#b4513f', '#3f7a5a'].map((c, i) => '<button type="button" class="scr-color' + (i === 0 ? ' on' : '') + '" aria-pressed="' + (i === 0 ? 'true' : 'false') + '" data-scratch-color="' + c + '" style="background:' + c + '" aria-label="画笔颜色 ' + (i + 1) + '"></button>').join('') +
        '</div>' +
        '<div class="seg scratch-sizes" role="group" aria-label="画笔粗细">' +
          [[2.2, '细'], [4, '中'], [7, '粗']].map(([s, l], i) => '<button type="button" class="' + (i === 0 ? 'on' : '') + '" aria-pressed="' + (i === 0 ? 'true' : 'false') + '" data-scratch-size="' + s + '">' + l + '</button>').join('') +
        '</div>' +
        '<span class="spacer"></span>' +
        '<button type="button" class="btn sm" data-scratch-undo>' + icon('refresh', 'sm') + '<span>撤销</span></button>' +
        '<button type="button" class="btn sm danger" data-scratch-clear>' + icon('trash', 'sm') + '<span>清空</span></button>' +
      '</div>' +
      '<div class="scratch-wrap"><canvas id="scratchCanvas" width="900" height="620"></canvas></div>' +
      '<div class="tp-foot small muted">仅当前题目保存</div>' +
    '</aside>';
  document.body.appendChild(layer);
  const releaseScratch = modalizeLayer(layer);
  const canvas = layer.querySelector('#scratchCanvas');
  const c2d = canvas.getContext('2d');
  c2d.fillStyle = '#fffdf8';
  c2d.fillRect(0, 0, canvas.width, canvas.height);
  c2d.lineCap = 'round';
  c2d.lineJoin = 'round';
  let penColor = '#2b2722';
  let penSize = 2.2;
  let drawing = false;
  let lastX = 0, lastY = 0;
  let undoStack = [];
  let saveTimer = null;
  const persist = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        if (ctx.session !== sess) return;
        q.scratch = canvas.toDataURL('image/jpeg', 0.62);
        touchSession(sess);
      } catch (e) { /* ignore */ }
    }, 380);
  };
  const pushUndo = () => {
    try {
      undoStack.push(canvas.toDataURL('image/png'));
      if (undoStack.length > 12) undoStack.shift();
    } catch (e) { /* ignore */ }
  };

  const close = () => {
    clearTimeout(saveTimer);
    try {
      if (ctx.session === sess) {
        q.scratch = canvas.toDataURL('image/jpeg', 0.62);
        touchSession(sess);
      }
    } catch (e) { /* ignore */ }
    layer.remove();
    releaseScratch();
  };
  layer.querySelectorAll('[data-close-scratch]').forEach((b) => b.addEventListener('click', close));
  layer.querySelectorAll('[data-scratch-color]').forEach((b) => b.addEventListener('click', () => {
    penColor = b.getAttribute('data-scratch-color');
    layer.querySelectorAll('.scr-color').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
  }));
  layer.querySelectorAll('[data-scratch-size]').forEach((b) => b.addEventListener('click', () => {
    penSize = Number(b.getAttribute('data-scratch-size'));
    layer.querySelectorAll('[data-scratch-size]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
  }));
  layer.querySelector('[data-scratch-undo]').addEventListener('click', () => {
    const prev = undoStack.pop();
    if (!prev) { toast('没有可以撤销的笔迹'); return; }
    const img = new Image();
    img.onload = () => { c2d.drawImage(img, 0, 0, canvas.width, canvas.height); persist(); };
    img.src = prev;
  });
  layer.querySelector('[data-scratch-clear]').addEventListener('click', () => {
    pushUndo();
    c2d.fillStyle = '#fffdf8';
    c2d.fillRect(0, 0, canvas.width, canvas.height);
    persist();
  });

  const pos = (e) => {
    const rect = canvas.getBoundingClientRect();
    return { x: (e.clientX - rect.left) / rect.width * canvas.width, y: (e.clientY - rect.top) / rect.height * canvas.height };
  };
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    pushUndo();
    drawing = true;
    const p = pos(e);
    lastX = p.x; lastY = p.y;
    c2d.strokeStyle = penColor;
    c2d.lineWidth = penSize;
    c2d.beginPath();
    c2d.arc(p.x, p.y, penSize / 2, 0, Math.PI * 2);
    c2d.fillStyle = penColor;
    c2d.fill();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    e.preventDefault();
    const p = pos(e);
    c2d.strokeStyle = penColor;
    c2d.lineWidth = penSize;
    c2d.beginPath();
    c2d.moveTo(lastX, lastY);
    c2d.lineTo(p.x, p.y);
    c2d.stroke();
    lastX = p.x; lastY = p.y;
  });
  const endDraw = () => {
    if (!drawing) return;
    drawing = false;
    persist();
  };
  canvas.addEventListener('pointerup', endDraw);
  canvas.addEventListener('pointercancel', endDraw);
  canvas.addEventListener('pointerleave', (e) => { if (drawing && e.buttons === 0) endDraw(); });
  // 手指也能画（iOS Safari / 各安卓 WebView 兜底）：画布上的触摸不许被浏览器拿去滚动/缩放/长按
  canvas.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  canvas.addEventListener('touchmove', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });

  if (q.scratch) {
    const img = new Image();
    img.onload = () => { c2d.drawImage(img, 0, 0, canvas.width, canvas.height); };
    img.src = q.scratch;
  }
}

// ---------- Reference sheet ----------
const RF_OPEN = '<svg class="rf-svg" viewBox="0 0 200 120" aria-hidden="true">';
const RF_CLOSE = '</svg>';
const RF_FIG = {
  circle: RF_OPEN +
    '<circle class="rf-fill" cx="82" cy="60" r="42"/><circle class="rf-line" cx="82" cy="60" r="42"/>' +
    '<line class="rf-dim" x1="82" y1="60" x2="124" y2="60"/><circle class="rf-dot" cx="82" cy="60" r="3.2"/>' +
    '<text class="rf-lbl-a" x="100" y="53">r</text>' + RF_CLOSE,
  rect: RF_OPEN +
    '<rect class="rf-fill" x="40" y="28" width="112" height="66"/><rect class="rf-line" x="40" y="28" width="112" height="66"/>' +
    '<text class="rf-lbl" x="96" y="114" text-anchor="middle">l</text>' +
    '<text class="rf-lbl" x="164" y="66">w</text>' + RF_CLOSE,
  tri: RF_OPEN +
    '<polygon class="rf-fill" points="36,98 152,98 94,22"/><polygon class="rf-line" points="36,98 152,98 94,22"/>' +
    '<line class="rf-dim" x1="94" y1="22" x2="94" y2="98"/><path class="rf-angle" d="M94 86 H106 V98"/>' +
    '<text class="rf-lbl" x="94" y="115" text-anchor="middle">b</text>' +
    '<text class="rf-lbl" x="105" y="64">h</text>' + RF_CLOSE,
  trap: RF_OPEN +
    '<polygon class="rf-fill" points="62,26 130,26 160,94 32,94"/><polygon class="rf-line" points="62,26 130,26 160,94 32,94"/>' +
    '<line class="rf-dim" x1="96" y1="26" x2="96" y2="94"/><path class="rf-angle" d="M96 82 H108 V94"/>' +
    '<text class="rf-lbl" x="96" y="18" text-anchor="middle">a</text>' +
    '<text class="rf-lbl" x="96" y="115" text-anchor="middle">b</text>' +
    '<text class="rf-lbl" x="107" y="64">h</text>' + RF_CLOSE,
  right: RF_OPEN +
    '<polygon class="rf-fill" points="42,96 42,24 146,96"/><polygon class="rf-line" points="42,96 42,24 146,96"/>' +
    '<path class="rf-angle" d="M42 84 H54 V96"/>' +
    '<text class="rf-lbl" x="26" y="66">a</text>' +
    '<text class="rf-lbl" x="90" y="115" text-anchor="middle">b</text>' +
    '<text class="rf-lbl" x="102" y="54">c</text>' + RF_CLOSE,
  special: '<svg class="rf-svg rf-svg-wide" viewBox="0 0 280 120" aria-hidden="true">' +
    '<polygon class="rf-fill" points="24,96 24,30 118,96"/><polygon class="rf-line" points="24,96 24,30 118,96"/>' +
    '<path class="rf-angle" d="M24 82 H38 V96"/>' +
    '<text class="rf-lbl" x="12" y="66">x</text>' +
    '<text class="rf-lbl" x="70" y="114" text-anchor="middle">x√3</text>' +
    '<text class="rf-lbl-a" x="78" y="52">2x</text>' +
    '<text class="rf-word" x="26" y="18">30°</text><text class="rf-word" x="96" y="18">60°</text>' +
    '<polygon class="rf-fill" points="166,96 166,36 228,96"/><polygon class="rf-line" points="166,96 166,36 228,96"/>' +
    '<path class="rf-angle" d="M166 82 H180 V96"/>' +
    '<text class="rf-lbl" x="152" y="68">x</text>' +
    '<text class="rf-lbl" x="197" y="114" text-anchor="middle">x</text>' +
    '<text class="rf-lbl-a" x="206" y="58">x√2</text>' +
    '<text class="rf-word" x="168" y="22">45°</text><text class="rf-word" x="216" y="22">45°</text>' +
    '</svg>',
  trig: RF_OPEN +
    '<polygon class="rf-fill" points="34,98 142,98 142,24"/><polygon class="rf-line" points="34,98 142,98 142,24"/>' +
    '<path class="rf-angle" d="M142 84 H130 V98"/><path class="rf-arc" d="M55 98 A21 21 0 0 0 52 86"/>' +
    '<text class="rf-lbl-a" x="60" y="90">θ</text>' +
    '<text class="rf-word" x="88" y="115" text-anchor="middle">adjacent</text>' +
    '<text class="rf-word" x="198" y="66" text-anchor="end">opposite</text>' +
    '<text class="rf-word" x="72" y="50" text-anchor="middle">hypotenuse</text>' + RF_CLOSE,
  prism: RF_OPEN +
    '<polygon class="rf-fill" points="36,98 108,98 108,44 36,44"/><polygon class="rf-fill" points="36,44 64,24 136,24 108,44"/>' +
    '<polygon class="rf-fill" points="108,44 136,24 136,78 108,98"/>' +
    '<polygon class="rf-line" points="36,98 108,98 108,44 36,44"/><polygon class="rf-line" points="36,44 64,24 136,24 108,44"/>' +
    '<polyline class="rf-line" points="108,98 136,78 136,24"/>' +
    '<line class="rf-hidden" x1="64" y1="24" x2="64" y2="78"/><line class="rf-hidden" x1="64" y1="78" x2="136" y2="78"/><line class="rf-hidden" x1="36" y1="98" x2="64" y2="78"/>' +
    '<text class="rf-lbl" x="72" y="114" text-anchor="middle">l</text>' +
    '<text class="rf-lbl" x="148" y="72">h</text>' +
    '<text class="rf-lbl" x="120" y="30">w</text>' + RF_CLOSE,
  cylinder: RF_OPEN +
    '<path class="rf-fill" d="M42 30 H130 V94 A44 13 0 0 1 42 94 Z"/>' +
    '<ellipse class="rf-fill" cx="86" cy="30" rx="44" ry="13"/><ellipse class="rf-line" cx="86" cy="30" rx="44" ry="13"/>' +
    '<path class="rf-line" d="M42 30 V94 A44 13 0 0 0 130 94 V30"/>' +
    '<path class="rf-hidden" d="M130 94 A44 13 0 0 1 42 94"/>' +
    '<line class="rf-dim" x1="86" y1="30" x2="130" y2="30"/><circle class="rf-dot" cx="86" cy="30" r="3"/>' +
    '<text class="rf-lbl-a" x="104" y="23">r</text>' +
    '<line class="rf-dim" x1="150" y1="30" x2="150" y2="94"/><path class="rf-angle" d="M142 30 H158 M142 94 H158"/>' +
    '<text class="rf-lbl" x="158" y="66">h</text>' + RF_CLOSE,
  cone: RF_OPEN +
    '<path class="rf-fill" d="M92 14 L44 94 A48 14 0 0 0 140 94 Z"/>' +
    '<path class="rf-line" d="M92 14 L44 94 M92 14 L140 94"/><path class="rf-line" d="M44 94 A48 14 0 0 0 140 94"/>' +
    '<path class="rf-hidden" d="M140 94 A48 14 0 0 0 44 94"/>' +
    '<line class="rf-dim" x1="92" y1="14" x2="92" y2="94"/><line class="rf-dim" x1="92" y1="94" x2="140" y2="94"/><circle class="rf-dot" cx="92" cy="94" r="3"/>' +
    '<text class="rf-lbl" x="101" y="60">h</text><text class="rf-lbl-a" x="118" y="112">r</text>' + RF_CLOSE,
  sphere: RF_OPEN +
    '<circle class="rf-fill" cx="86" cy="60" r="42"/><circle class="rf-line" cx="86" cy="60" r="42"/>' +
    '<ellipse class="rf-hidden" cx="86" cy="60" rx="42" ry="13"/>' +
    '<line class="rf-dim" x1="86" y1="60" x2="86" y2="18"/><circle class="rf-dot" cx="86" cy="60" r="3"/>' +
    '<text class="rf-lbl-a" x="95" y="36">r</text>' + RF_CLOSE,
  parabola: RF_OPEN +
    '<line class="rf-ax" x1="20" y1="68" x2="178" y2="68"/><line class="rf-ax" x1="70" y1="12" x2="70" y2="108"/>' +
    '<path class="rf-curve" d="M38 20 Q102 136 166 20"/>' +
    '<circle class="rf-dot" cx="74.5" cy="68" r="3.2"/><circle class="rf-dot" cx="129.5" cy="68" r="3.2"/>' +
    '<text class="rf-lbl" x="67" y="84">x₁</text><text class="rf-lbl" x="132" y="84">x₂</text>' + RF_CLOSE,
  linear: RF_OPEN +
    '<line class="rf-ax" x1="22" y1="88" x2="178" y2="88"/><line class="rf-ax" x1="46" y1="14" x2="46" y2="104"/>' +
    '<line class="rf-curve" x1="56" y1="94" x2="164" y2="22"/>' +
    '<circle class="rf-dot" cx="86" cy="75" r="3"/><circle class="rf-dot" cx="136" cy="43" r="3"/>' +
    '<line class="rf-dim" x1="86" y1="75" x2="136" y2="75"/><line class="rf-dim" x1="136" y1="75" x2="136" y2="43"/>' +
    '<text class="rf-word" x="108" y="88" text-anchor="middle">run</text><text class="rf-word" x="144" y="62">rise</text>' + RF_CLOSE
};

export const REFERENCE_SECTIONS = [
  { id: 'geometry', title: '几何图形 Geometry', cards: [
    { title: '圆 Circle', fig: RF_FIG.circle, formula: 'A = πr²　　C = 2πr' },
    { title: '矩形 Rectangle', fig: RF_FIG.rect, formula: 'A = l · w' },
    { title: '三角形 Triangle', fig: RF_FIG.tri, formula: 'A = ½ b h' },
    { title: '梯形 Trapezoid', fig: RF_FIG.trap, formula: 'A = ½ (a + b) h' },
    { title: '勾股定理 Pythagorean Theorem', fig: RF_FIG.right, formula: 'a² + b² = c²　（c 为斜边）' },
    { title: '特殊直角三角形 Special Right Triangles', fig: RF_FIG.special, wide: true, formula: '30°-60°-90°：1 : √3 : 2　　45°-45°-90°：1 : 1 : √2' },
    { title: '直角三角形三角比 Trig Ratios', fig: RF_FIG.trig, formula: 'sin θ = opposite / hypotenuse\ncos θ = adjacent / hypotenuse\ntan θ = opposite / adjacent' },
    { title: '长方体 Rectangular Prism', fig: RF_FIG.prism, formula: 'V = l w h' },
    { title: '圆柱 Cylinder', fig: RF_FIG.cylinder, formula: 'V = πr²h' },
    { title: '圆锥 Cone', fig: RF_FIG.cone, formula: 'V = ⅓ πr²h' },
    { title: '球 Sphere', fig: RF_FIG.sphere, formula: 'V = 4/3 πr³' }
  ] },
  { id: 'algebra', title: '代数 Algebra', cards: [
    { title: '二次方程求根公式 Quadratic Formula', fig: RF_FIG.parabola, formula: 'x = (−b ± √(b² − 4ac)) / 2a\nΔ = b² − 4ac：Δ>0 两实根 · Δ=0 一实根 · Δ<0 无实根' },
    { title: '线性模型 Linear Model', fig: RF_FIG.linear, formula: 'y = mx + b　　m = (y₂−y₁) / (x₂−x₁)\n点斜式：y − y₁ = m(x − x₁)' },
    { title: '韦达定理 Vieta’s Formulas', formula: 'x₁ + x₂ = −b/a　　x₁x₂ = c/a' },
    { title: '完全平方与平方差', formula: '(a ± b)² = a² ± 2ab + b²　　a² − b² = (a+b)(a−b)' },
    { title: '指数与根式', formula: 'aᵐ·aⁿ = aᵐ⁺ⁿ　(aᵐ)ⁿ = aᵐⁿ　a⁻ⁿ = 1/aⁿ　a^(1/2) = √a' },
    { title: '百分比变化', formula: '新值 = 原值 × (1 ± r)　连续变化 = 原值 × (1+r₁)(1+r₂)' }
  ] },
  { id: 'stats', title: '统计与概率 Statistics', cards: [
    { title: '平均数 / 中位数 / 众数', formula: 'x̄ = Σx / n　中位数 = 排序后中间值　众数 = 出现最多' },
    { title: '概率', formula: 'P(A) = 有利结果数 / 总结果数　P(A∪B) = P(A)+P(B)−P(A∩B)' },
    { title: '独立事件与条件概率', formula: 'P(A∩B) = P(A)·P(B)　P(A|B) = P(A∩B)/P(B)' },
    { title: '指数增长 / 衰减', formula: 'y = a(1 + r)ᵗ　r>0 增长，r<0 衰减' },
    { title: '误差范围', formula: '置信区间约为 样本统计量 ± 误差范围' }
  ] },
  { id: 'reading', title: '阅读策略 Reading', cards: [
    { title: '证据题', formula: '先读结论 → 回原文定位 → 用「是否直接支持/削弱」逐一排除选项。' },
    { title: '词汇题', formula: '把选项逐一代回原句，优先看上下文转折、解释和同义复现。' },
    { title: '时间分配', formula: '30 秒没思路先标记跳过，第二轮再回来；不要在一道题上耗尽整场时间。' }
  ] }
];

export function refCardHtml(c, highlightTitle) {
  const hit = highlightTitle && c.title === highlightTitle ? ' data-ref-hit="1"' : '';
  const cls = 'formula-card' + (c.fig ? ' has-fig' : '') + (c.wide ? ' ref-wide' : '');
  const fig = c.fig ? '<div class="rf-card-fig">' + c.fig + '</div>' : '';
  const body = '<div class="rf-card-text"><b>' + c.title + '</b><code>' + c.formula + '</code></div>';
  return '<div class="' + cls + '" data-ref-card="' + escapeHtml(c.title) + '"' + hit + '>' + fig + body + '</div>';
}

export function refSheetHtml(sections) {
  return '<div class="ref-sheet">' + (sections || REFERENCE_SECTIONS).map((sec) =>
    '<section' + (sec.id ? ' data-ref-sec="' + sec.id + '"' : '') + '><h4>' + sec.title + '</h4>' +
    sec.cards.map((c) => refCardHtml(c)).join('') + '</section>').join('') + '</div>';
}

export function openReferenceModal(highlightTitle) {
  const body = '<div class="ref-sheet">' +
    REFERENCE_SECTIONS.map((sec) =>
      '<section><h4>' + sec.title + '</h4>' +
      sec.cards.map((c) => refCardHtml(c, highlightTitle)).join('') +
      '</section>').join('') +
    '</div>';
  openModal({
    title: '公式参考 · Reference',
    wide: true,
    body,
    foot: '<button class="btn primary" type="button" data-modal-close>关闭</button>',
    onMount(modal) {
      const hit = modal.querySelector('[data-ref-hit]');
      if (hit && hit.scrollIntoView) {
        requestAnimationFrame(() => { try { hit.scrollIntoView({ block: 'center' }); } catch (e) { /* ignore */ } });
      }
    }
  });
}

// ---------- Calculator ----------
export function calcTransform(raw) {
  let s = String(raw || '').trim();
  if (!s) throw new Error('empty');
  s = s.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-')
    .replace(/π/g, 'PI').replace(/√/g, 'sqrt').replace(/\^/g, '**');
  s = s.replace(/(\d+(?:\.\d+)?)%/g, '($1/100)');
  // functions -> Math.*
  s = s.replace(/\b(sin|cos|tan|sqrt|log10|log|ln)\b/g, (m) => {
    if (m === 'ln') return 'Math.log';
    if (m === 'log') return 'Math.log10';
    return 'Math.' + m;
  });
  s = s.replace(/\bPI\b/g, 'Math.PI').replace(/\bE\b/g, 'Math.E');
  // allow only safe tokens
  const stripped = s.replace(/Math\.(sin|cos|tan|sqrt|log|log10|PI|E|abs|pow)/g, '');
  if (/[a-zA-Z_]/.test(stripped) || /[^0-9+\-*/().%\s]/.test(stripped)) throw new Error('bad');
  if (stripped.length > 240) throw new Error('long');
  // eslint-disable-next-line no-new-func
  const val = Function('"use strict"; return (' + s + ');')();
  if (typeof val !== 'number' || !isFinite(val)) throw new Error('nan');
  return val;
}

export function fmtCalc(n) {
  if (Object.is(n, -0)) n = 0;
  if (Number.isInteger(n)) return String(n);
  const abs = Math.abs(n);
  if (abs >= 1e12 || abs < 1e-9) return n.toExponential(8).replace(/\.?0+e/, 'e');
  return String(Number(n.toPrecision(12)));
}

export const CALC_KEYS = [
  ['sin', 'fn'], ['cos', 'fn'], ['tan', 'fn'], ['ln', 'fn'], ['log', 'fn'],
  ['√', 'fn'], ['x²', 'fn'], ['^', 'fn'], ['(', 'fn'], [')', 'fn'],
  ['7', 'num'], ['8', 'num'], ['9', 'num'], ['÷', 'op'], ['C', 'clear'],
  ['4', 'num'], ['5', 'num'], ['6', 'num'], ['×', 'op'], ['⌫', 'back'],
  ['1', 'num'], ['2', 'num'], ['3', 'num'], ['−', 'op'], ['%', 'pct'],
  ['0', 'num'], ['.', 'num'], ['π', 'const'], ['+', 'op'], ['=', 'eq']
];
export const CALC_ARIA = { 'C': '清空', '⌫': '退格', '=': '等于', '√': '平方根', 'x²': '平方', 'π': '圆周率', '÷': '除以', '×': '乘以', '−': '减', '+': '加', '%': '百分号' };

function openCalculator() {
  const keys = CALC_KEYS;
  const calcAria = CALC_ARIA;
  const body =
    '<div class="calc-box" tabindex="-1" aria-label="计算器" style="outline:none">' +
      '<div class="calc-display"><div class="calc-expr" data-calc-expr>0</div><div class="calc-preview" data-calc-preview></div></div>' +
      '<div class="calc-grid">' + keys.map(([k, t]) => '<button type="button" class="calc-key ' + t + '" data-calc-key="' + escapeHtml(k) + '"' + (calcAria[k] ? ' aria-label="' + calcAria[k] + '"' : '') + '>' + k + '</button>').join('') + '</div>' +
      '<div class="small muted calc-hint">Enter 或 = 结算，C 清空</div>' +
    '</div>';
  let detachCalcKeys = null;
  openModal({
    title: '科学计算器',
    body,
    foot: '<button class="btn" type="button" data-modal-close>关闭</button>',
    // 计算器退出（点关闭 / 点遮罩 / Esc / 被别的弹窗顶掉）时立刻摘掉键盘监听；
    // 之前没有 onClose，监听器要等「下一次按键」才自清，期间一直挂在 document 上
    onClose() { if (detachCalcKeys) { detachCalcKeys(); detachCalcKeys = null; } },
    onMount(modal) {
      const exprEl = modal.querySelector('[data-calc-expr]');
      const prevEl = modal.querySelector('[data-calc-preview]');
      let expr = '';
      let justEval = false;
      const render = () => {
        exprEl.textContent = expr || '0';
        exprEl.scrollLeft = exprEl.scrollWidth;
        let preview = '';
        if (expr) {
          try { preview = '= ' + fmtCalc(calcTransform(expr)); } catch (e) { preview = ''; }
        }
        prevEl.textContent = preview;
      };
      const press = (k) => {
        if (k === 'C') { expr = ''; justEval = false; render(); return; }
        if (k === '⌫') { expr = expr.slice(0, -1); justEval = false; render(); return; }
        if (k === '=') {
          if (!expr) return;
          try {
            const v = calcTransform(expr);
            expr = fmtCalc(v);
            justEval = true;
            exprEl.textContent = expr;
            prevEl.textContent = '';
          } catch (e) {
            prevEl.textContent = '表达式无法计算';
          }
          return;
        }
        if (justEval) {
          if (['+', '−', '×', '÷', '^', '%'].indexOf(k) >= 0) { justEval = false; }
          else { expr = ''; justEval = false; }
        }
        if (k === 'x²') expr += '^2';
        else if (k === '√') expr += '√(';
        else if (['sin', 'cos', 'tan', 'ln', 'log'].indexOf(k) >= 0) expr += k + '(';
        else expr += k;
        render();
      };
      modal.querySelectorAll('[data-calc-key]').forEach((b) => b.addEventListener('click', () => {
        press(b.getAttribute('data-calc-key'));
        modal.querySelector('.calc-box').focus();
      }));
      // keyboard support while calc open
      const onKey = (e) => {
        // Ctrl/⌘/Alt 组合键不当作计算器输入：Ctrl+C 应该是复制，而不是把算式清空
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const k = e.key;
        if (/^[0-9.()+\-*/^%]$/.test(k)) { e.preventDefault(); press(k === '*' ? '×' : k === '/' ? '÷' : k === '-' ? '−' : k); }
        else if (k === 'Enter' || k === '=') { e.preventDefault(); press('='); }
        else if (k === 'Backspace') { e.preventDefault(); press('⌫'); }
        else if (k === 'Escape') { e.preventDefault(); closeModal(); }
        else if (k.toLowerCase() === 'c') { e.preventDefault(); press('C'); }
      };
      detachCalcKeys = () => document.removeEventListener('keydown', onKey);
      document.addEventListener('keydown', onKey);
      render();
    }
  });
}

// ---------- Trail ----------
function openTrail(ctx, card, q) {
  const session = ctx.session;
  const trail = q.trail || [];
  const labels = { submit: '提交答案', reveal: '查看解析', self: '手动改判' };
  const gradeLabel = (g) => g === 'correct' ? '<span class="chip green">做对了</span>' : g === 'wrong' ? '<span class="chip red">又错了</span>' : '<span class="chip amber">待自评</span>';
  const stats = sessionStats(session);
  const body =
    '<div class="trail-box">' +
      '<div class="trail-summary">' +
        '<div><span>当前题目</span><b>' + escapeHtml(card.title) + '</b></div>' +
        '<div class="trail-mini-stats"><span>已答 <b>' + stats.answered + '</b> / ' + stats.total + '</span><span>标记 <b>' + stats.marked + '</b></span><span>本场用时 <b class="mono">' + fmtClock(sessionElapsed(session)) + '</b></span></div>' +
      '</div>' +
      '<h4 class="trail-h">本题轨迹</h4>' +
      (trail.length
        ? '<div class="trail-list">' + trail.map((t, i) => '<div class="trail-item">' +
            '<span class="trail-dot ' + (t.grade === 'correct' || t.grade === 'wrong' ? t.grade : '') + '"></span>' +
            '<div class="trail-main"><div><b>' + escapeHtml(labels[t.type] || t.type || '记录') + '</b>' + (t.grade ? gradeLabel(t.grade) : '') + '</div>' +
              '<div class="small muted">' + fmtDateTime(t.at) + (t.answer ? ' · 答案：' + escapeHtml(t.answer) : '') + '</div></div>' +
            '<span class="trail-n">#' + (i + 1) + '</span></div>').join('') + '</div>'
        : '<div class="mini-empty">本题还没有提交、查看解析或改判记录。提交答案后会在这里留下轨迹。</div>') +
      '<h4 class="trail-h">本场作答概览</h4>' +
      '<div class="trail-overview">' + session.questionIds.map((id, i) => {
        const qq = session.questions[id] || {};
        const c = ctx.cardMap.get(id);
        return '<div class="to-row"><span class="to-n">' + (i + 1) + '</span><span class="to-title">' + escapeHtml(c ? c.title : '题目 ' + (i + 1)) + '</span>' +
          (qq.submitted ? (qq.grade === 'correct' ? '<span class="chip green">做对了</span>' : qq.grade === 'wrong' ? '<span class="chip red">又错了</span>' : '<span class="chip amber">待自评</span>') : '<span class="chip gray">未答</span>') +
          (qq.marked ? '<span class="chip amber">标记</span>' : '') + '</div>';
      }).join('') + '</div>' +
    '</div>';
  openModal({
    title: '做题轨迹 · ' + card.title,
    wide: true,
    body,
    foot: '<button class="btn primary" type="button" data-modal-close>关闭</button>'
  });
}