// Cuoti Studio · 练习会话引擎
import {
  KEYS, loadJSON, saveJSON, loadSettings, loadActiveSession, saveActiveSession, clearActiveSession,
  saveProgress, loadHistory, saveHistory, applyGrade, checkAnswer,
  uid, sanitizeSessionRecord, sanitizeShortcuts
} from './store.js';

const RESULT_KEY = 'cuoti:studio:result:v1';

function getCardMap(data) {
  const m = new Map();
  (data.cards || []).forEach((c) => m.set(c.id, c));
  return m;
}

function shuffleArr(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

export function createSession(board, data, progress, settings, opts) {
  const o = opts || {};
  const cardMap = getCardMap(data);
  let ids = (board.cardIds || []).filter((id) => cardMap.has(id));
  ids = ids.filter((id, i) => ids.indexOf(id) === i);
  if (!ids.length) throw new Error('empty-board');
  if (o.shuffle || (settings && settings.shuffle)) ids = shuffleArr(ids);
  const limit = o.limit != null ? o.limit : Number(settings && settings.sessionSize);
  if (limit && limit > 0 && ids.length > limit) ids = ids.slice(0, limit);
  const now = Date.now();
  const state = {
    version: 1,
    id: uid('sess'),
    boardId: board.id || 'custom',
    boardTitle: board.title || '练习',
    boardSub: board.sub || '',
    boardKind: board.kind || 'featured',
    createdAt: now,
    updatedAt: now,
    startedAt: now,
    elapsedMs: 0,
    runningSince: now,
    index: 0,
    questionIds: ids,
    questions: {},
    settings: {
      showTimer: !settings || settings.showTimer !== false,
      autoNext: !!(settings && settings.autoNext),
      autoNextDelay: (settings && [300, 500, 1000].indexOf(Number(settings.autoNextDelay)) >= 0) ? Number(settings.autoNextDelay) : 500,
      fontScale: (settings && settings.fontScale) || 1,
      keyboard: !settings || settings.keyboard !== false,
      shortcuts: sanitizeShortcuts(settings && settings.shortcuts)
    }
  };
  ids.forEach((id) => {
    state.questions[id] = {
      answer: '', submitted: false, revealed: false, grade: '',
      autoGrade: '', marked: false, spentMs: 0, activeSince: 0,
      trail: []
    };
  });
  saveActiveSession(state);
  return state;
}

export function createSingleSession(cardId, data, progress, settings, title) {
  const card = (data.cards || []).find((c) => c.id === cardId);
  if (!card) throw new Error('empty-board');
  return createSession({
    id: 'single:' + cardId, title: title || ('单题重练 · ' + card.title),
    sub: card.folderName, kind: 'single', cardIds: [cardId]
  }, data, progress, settings, { limit: 0, shuffle: false });
}

function hydrateSession(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !Array.isArray(raw.questionIds)) return null;
  const BAD_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
  raw.questionIds = raw.questionIds.filter((id, i, arr) =>
    typeof id === 'string' && id && !BAD_KEYS.has(id) && arr.indexOf(id) === i);
  if (!raw.questionIds.length) return null;
  const t = Date.now();
  const prevRunning = Number(raw.runningSince) || 0;
  let awayGap = 0;
  raw.elapsedMs = Math.max(0, Number(raw.elapsedMs) || 0);
  if (prevRunning > 0) {
    // 上次关闭/刷新时仍在计时：补齐离屏时间（最多 4 小时），随后继续计时
    awayGap = Math.max(0, Math.min(4 * 3600 * 1000, t - prevRunning));
    raw.elapsedMs += awayGap;
    raw.runningSince = t;
  } else {
    // 主动暂停的断点保持暂停，等用户点「继续练习」再恢复计时
    raw.runningSince = 0;
  }
  const maxIndex = raw.questionIds.length - 1;
  raw.index = Math.max(0, Math.min(maxIndex, Math.floor(Number(raw.index) || 0)));
  raw.id = typeof raw.id === 'string' ? raw.id : '';
  raw.boardId = typeof raw.boardId === 'string' ? raw.boardId : 'custom';
  raw.boardTitle = (typeof raw.boardTitle === 'string' && raw.boardTitle.trim()) ? raw.boardTitle : '练习';
  raw.boardSub = typeof raw.boardSub === 'string' ? raw.boardSub : '';
  raw.boardKind = typeof raw.boardKind === 'string' ? raw.boardKind : 'featured';
  const started = Number(raw.startedAt);
  raw.startedAt = Number.isFinite(started) && started > 0 ? Math.floor(started) : t;
  raw.updatedAt = Number.isFinite(Number(raw.updatedAt)) ? Math.floor(Number(raw.updatedAt)) : t;
  const st = raw.settings && typeof raw.settings === 'object' && !Array.isArray(raw.settings) ? raw.settings : {};
  const fs = Number(st.fontScale);
  raw.settings = {
    showTimer: st.showTimer !== false,
    autoNext: st.autoNext === true,
    autoNextDelay: [300, 500, 1000].indexOf(Number(st.autoNextDelay)) >= 0 ? Number(st.autoNextDelay) : 500,
    fontScale: [0.9, 1, 1.15, 1.3].indexOf(fs) >= 0 ? fs : 1,
    keyboard: st.keyboard !== false,
    shortcuts: sanitizeShortcuts(st.shortcuts)
  };
  raw.questions = raw.questions && typeof raw.questions === 'object' && !Array.isArray(raw.questions) ? raw.questions : {};
  // 丢掉已被过滤掉的非法/重复题号留下的孤儿作答记录，避免断点文件越滚越大
  const validIds = new Set(raw.questionIds);
  Object.keys(raw.questions).forEach((id) => { if (!validIds.has(id)) delete raw.questions[id]; });
  raw.questionIds.forEach((id) => {
    const rawQ = raw.questions[id];
    const q = rawQ && typeof rawQ === 'object' && !Array.isArray(rawQ) ? rawQ : {};
    q.answer = typeof q.answer === 'string' ? q.answer : '';
    q.submitted = q.submitted === true;
    q.revealed = q.revealed === true;
    q.grade = q.grade === 'correct' || q.grade === 'wrong' ? q.grade : '';
    q.autoGrade = typeof q.autoGrade === 'string' ? q.autoGrade : '';
    q.marked = q.marked === true;
    q.spentMs = Math.max(0, Number(q.spentMs) || 0);
    q.activeSince = Number(q.activeSince) || 0;
    // 崩溃/强关后恢复：本题计时只补与整场同一段限幅（≤4h）后的离屏时间，
    // 否则「整场用时」封顶 4 小时，「本题用时」却会把关机的几天全算进去。
    if (awayGap > 0 && q.activeSince > 0) q.activeSince = Math.min(t, Math.max(q.activeSince, t - awayGap));
    q.scratch = typeof q.scratch === 'string' && /^data:image\//.test(q.scratch) && q.scratch.length <= 2 * 1024 * 1024
      ? q.scratch : '';
    q.trail = (Array.isArray(q.trail) ? q.trail : []).map((item) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
      const type = item.type === 'submit' || item.type === 'reveal' || item.type === 'self' ? item.type : '';
      if (!type) return null;
      const at = Number(item.at);
      return {
        at: Number.isFinite(at) && at > 0 ? Math.floor(at) : t,
        type,
        answer: typeof item.answer === 'string' ? item.answer.slice(0, 2000) : '',
        grade: item.grade === 'correct' || item.grade === 'wrong' ? item.grade : ''
      };
    }).filter(Boolean).slice(-50);
    raw.questions[id] = q;
  });
  return raw;
}

export function loadOrHydrateSession() {
  const raw = loadActiveSession();
  if (!raw) return null;
  const sess = hydrateSession(raw);
  if (!sess) { clearActiveSession(); return null; }
  // 断点快照必须以当前设置为准：重开页面后从设置页改开关，恢复练习时不能读到旧快照
  const cur = loadSettings();
  sess.settings = {
    showTimer: cur.showTimer !== false,
    autoNext: cur.autoNext === true,
    autoNextDelay: [300, 500, 1000].indexOf(Number(cur.autoNextDelay)) >= 0 ? Number(cur.autoNextDelay) : 500,
    fontScale: cur.fontScale,
    keyboard: cur.keyboard !== false,
    shortcuts: sanitizeShortcuts(cur.shortcuts)
  };
  return sess;
}

// 错题本与 Studio 统一后，断点里可能包含已被删除的错题：
// 进入做题/检查前按当前错题本收口 questionIds，保留当前题（若还在）并回写断点；
// 全部被删则清掉断点，避免 total / blank / results 口径对不上或出现幽灵题。
export function pruneMissingQuestions(session, cardMap) {
  if (!session || !Array.isArray(session.questionIds)) return { removed: 0, total: 0 };
  const map = cardMap instanceof Map ? cardMap : getCardMap(cardMap || {});
  const oldIds = session.questionIds.slice();
  const kept = [];
  oldIds.forEach((id) => {
    if (map.has(id) && kept.indexOf(id) < 0) kept.push(id);
  });
  const removed = oldIds.length - kept.length;
  if (!removed) return { removed: 0, total: kept.length };
  const curId = oldIds[session.index] || '';
  const oldQuestions = session.questions && typeof session.questions === 'object' && !Array.isArray(session.questions)
    ? session.questions : {};
  if (!kept.length) {
    session.questionIds = [];
    session.questions = {};
    session.index = 0;
    clearActiveSession();
    return { removed, total: 0 };
  }
  const nextQuestions = {};
  kept.forEach((id) => {
    const src = oldQuestions[id];
    nextQuestions[id] = src && typeof src === 'object' && !Array.isArray(src) ? src : {
      answer: '', submitted: false, revealed: false, grade: '', autoGrade: '',
      marked: false, spentMs: 0, activeSince: 0, trail: []
    };
  });
  session.questionIds = kept;
  session.questions = nextQuestions;
  const curIdx = curId ? kept.indexOf(curId) : -1;
  if (curIdx >= 0) {
    session.index = curIdx;
  } else {
    const before = oldIds.slice(0, Math.min(session.index, oldIds.length)).filter((id) => kept.indexOf(id) >= 0).length;
    session.index = Math.max(0, Math.min(kept.length - 1, before));
  }
  touchSession(session);
  return { removed, total: kept.length };
}

export function touchSession(session) {
  if (session) {
    session.updatedAt = Date.now();
    saveActiveSession(session);
  }
}

export function pauseSession(session) {
  if (!session) return;
  const now = Date.now();
  if (session.runningSince) {
    session.elapsedMs = (session.elapsedMs || 0) + Math.max(0, now - session.runningSince);
  }
  session.runningSince = 0;
  const q = currentQuestion(session);
  if (q && q.activeSince) {
    q.spentMs = (q.spentMs || 0) + Math.max(0, now - q.activeSince);
    q.activeSince = 0;
  }
  touchSession(session);
}

export function resumeSession(session) {
  if (!session) return;
  const now = Date.now();
  if (!session.runningSince) session.runningSince = now;
  const q = currentQuestion(session);
  if (q && !q.submitted && !q.activeSince) q.activeSince = now;
  touchSession(session);
}

export function currentCardId(session) {
  return session && session.questionIds ? session.questionIds[session.index] : null;
}

export function currentQuestion(session) {
  const id = currentCardId(session);
  return id ? session.questions[id] : null;
}

export function goToQuestion(session, index) {
  const max = session.questionIds.length - 1;
  const next = Math.max(0, Math.min(max, index));
  if (next === session.index) return;
  const now = Date.now();
  const old = currentQuestion(session);
  if (old && old.activeSince) {
    old.spentMs = (old.spentMs || 0) + Math.max(0, now - old.activeSince);
    old.activeSince = 0;
  }
  session.index = next;
  const q = currentQuestion(session);
  if (q && !q.submitted) q.activeSince = now;
  touchSession(session);
}

export function submitAnswer(session, card, rawAnswer, opts) {
  const q = currentQuestion(session);
  if (!q) return null;
  const o = opts || {};
  const answer = String(rawAnswer == null ? q.answer : rawAnswer).trim();
  if (!o.reveal && !answer) return { error: '请先写答案，或选择「不会，直接看解析」' };
  if (q.submitted) return { already: true };
  const reference = card.answer || '';
  let grade = 'wrong';
  let autoGrade = 'manual';
  if (o.reveal) {
    grade = 'wrong';
    autoGrade = 'reveal';
    q.revealed = true;
  } else if (reference) {
    const res = checkAnswer(answer, reference);
    if (res === true) { grade = 'correct'; autoGrade = 'match'; }
    else if (res === false) { grade = 'wrong'; autoGrade = 'mismatch'; }
    else { grade = ''; autoGrade = 'self'; }
  } else {
    grade = '';
    autoGrade = 'self';
  }
  q.answer = answer;
  q.submitted = true;
  q.grade = grade;
  q.autoGrade = autoGrade;
  if (q.activeSince) {
    q.spentMs = (q.spentMs || 0) + Math.max(0, Date.now() - q.activeSince);
    q.activeSince = 0;
  }
  q.trail.push({ at: Date.now(), type: o.reveal ? 'reveal' : 'submit', answer, grade });
  touchSession(session);
  return { grade, autoGrade, revealed: o.reveal };
}

export function setSelfGrade(session, grade) {
  const q = currentQuestion(session);
  if (!q || !q.submitted) return;
  const g = grade === 'correct' ? 'correct' : 'wrong';
  if (q.grade === g) return;
  q.grade = g;
  q.autoGrade = q.autoGrade || 'self';
  q.trail.push({ at: Date.now(), type: 'self', grade: g });
  touchSession(session);
}

export function toggleMark(session) {
  const q = currentQuestion(session);
  if (!q) return false;
  q.marked = !q.marked;
  touchSession(session);
  return q.marked;
}

export function sessionStats(session) {
  const ids = session && Array.isArray(session.questionIds) ? session.questionIds : [];
  const questions = session && session.questions && typeof session.questions === 'object' ? session.questions : {};
  const out = { total: ids.length, answered: 0, unanswered: 0, correct: 0, wrong: 0, pending: 0, marked: 0, revealed: 0 };
  ids.forEach((id) => {
    const q = questions[id] && typeof questions[id] === 'object' ? questions[id] : {};
    if (q.marked) out.marked++;
    if (!q.submitted) out.unanswered++;
    else {
      out.answered++;
      if (q.grade === 'correct') out.correct++;
      else if (q.grade === 'wrong') out.wrong++;
      else out.pending++;
      if (q.revealed) out.revealed++;
    }
  });
  return out;
}

export function sessionElapsed(session) {
  if (!session) return 0;
  return (session.elapsedMs || 0) + (session.runningSince ? Math.max(0, Date.now() - session.runningSince) : 0);
}

export function loadLastResult() {
  const raw = loadJSON(RESULT_KEY, null);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (!Array.isArray(raw.results)) raw.results = [];
  if (!raw.id && !raw.finishedAt && !raw.total && raw.results.length === 0) return null;
  return sanitizeSessionRecord(raw);
}

function saveLastResult(rec) {
  return saveJSON(RESULT_KEY, sanitizeSessionRecord(rec));
}

function readRawStorage(key) {
  try { return localStorage.getItem(key); } catch (e) { return undefined; }
}
function restoreRawStorage(key, raw) {
  if (raw === undefined) return;
  try {
    if (raw === null) localStorage.removeItem(key);
    else localStorage.setItem(key, raw);
  } catch (e) { /* 回滚尽力而为，原值通常不比新值更长 */ }
}

// 交卷是一个原子事务：进度、历史、上一场结果三份要一起成功，任何一份写失败就全部回滚并保留断点，
// 不能让界面显示「已完成」而实际只写进去一半（配额满时旧实现会清掉断点并丢历史）。
export function finishSession(session, data, progress, extra) {
  const now = Date.now();
  // 先在副本上算时间与进度，写盘成功前不改 session / progress，失败后可以原地继续答题。
  const elapsedMs = sessionElapsed(session);
  const qCur = currentQuestion(session);
  const qCurSpent = qCur ? (qCur.spentMs || 0) + (qCur.activeSince ? Math.max(0, now - qCur.activeSince) : 0) : 0;
  const cardMap = getCardMap(data);
  const stats = sessionStats(session);
  const nextProgress = Object.assign({}, progress || { version: 1 }, {
    cards: Object.assign({}, (progress && progress.cards) || {})
  });
  const results = [];
  let updatedCards = 0;
  session.questionIds.forEach((id) => {
    const card = cardMap.get(id);
    if (!card) return;
    const q = session.questions[id] || {};
    const grade = q.grade || '';
    const spentMs = q === qCur ? qCurSpent : (q.spentMs || 0);
    if (q.submitted && (grade === 'correct' || grade === 'wrong')) {
      const prev = nextProgress.cards[id] || null;
      nextProgress.cards[id] = applyGrade(prev, grade, now, spentMs);
      updatedCards++;
    }
    results.push({
      cardId: id,
      title: card.title,
      mode: card.mode,
      folderName: card.folderName,
      answer: q.answer || '',
      reference: card.answer || '',
      grade: q.submitted ? (grade || 'pending') : 'blank',
      revealed: !!q.revealed,
      marked: !!q.marked,
      spentMs,
      reasons: card.reasons || [],
      point: card.point || ''
    });
  });
  const durationMs = elapsedMs;
  const total = session.questionIds.length;
  const answered = stats.correct + stats.wrong + stats.pending;
  const accuracy = answered ? Math.round((stats.correct / answered) * 100) : 0;
  const rec = {
    id: session.id,
    boardId: session.boardId,
    boardTitle: session.boardTitle,
    boardSub: session.boardSub,
    boardKind: session.boardKind,
    startedAt: session.startedAt,
    finishedAt: now,
    durationMs,
    total,
    correct: stats.correct,
    wrong: stats.wrong,
    blank: stats.unanswered,
    pending: stats.pending,
    marked: stats.marked,
    accuracy,
    updatedCards,
    results
  };
  if (extra && extra.partial) rec.partial = true;

  const touchedKeys = [KEYS.progress, KEYS.history, RESULT_KEY];
  const snapshot = {};
  touchedKeys.forEach((k) => { snapshot[k] = readRawStorage(k); });
  const rollback = () => { touchedKeys.forEach((k) => restoreRawStorage(k, snapshot[k])); };
  const nextHistory = loadHistory();
  nextHistory.unshift(rec);
  if (!saveProgress(nextProgress) || !saveHistory(nextHistory) || !saveLastResult(rec)) {
    rollback();
    throw new Error('finish-storage');
  }

  // 三份都落盘成功后才停表、清断点，和结果页显示的已完成状态保持一致。
  session.elapsedMs = elapsedMs;
  session.runningSince = 0;
  if (qCur) { qCur.spentMs = qCurSpent; qCur.activeSince = 0; }
  clearActiveSession();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('cuoti:studio:data', { detail: { type: 'finish', session: rec } }));
  }
  return { result: rec, updatedCards };
}
