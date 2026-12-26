// 三把刷 · 刷词（源自 SAT 词汇星球：1658 词 / 三套词库 / 七种题型）
// 词库在 assets/vocab/data.js，只有进入本页才动态载入，不拖慢工作台首屏。
// 进度存 KEYS.vocab，随完整备份导出/导入与云同步一起走，导入失败会整体回滚。
import { icon } from '../icons.js';
import { escapeHtml, KEYS, loadJSON, saveJSON, saveVocabRound } from '../store.js';
import { toast, confirmDialog } from '../ui.js';

const TYPE_NAMES = { synonym: '近义词跃迁', meaning: '释义雷达', context: '语境补给', recall: '中文回忆', definition: '英文释义' };
const LEVELS = ['启航者', '探索者', '领航员', '词汇舰长', '星际学者'];
const PAIR_GROUPS = [1, 2, 3, 4];
const CORE_GROUPS = [5, 6, 7, 8, 9];
const SAT800_GROUPS = [10, 11, 12, 13, 14, 15, 16, 17];
const DEFAULT_DATA = {
  stats: {}, xp: 0, totalAnswers: 0, totalCorrect: 0, bestStreak: 0,
  sound: true, timer: false, roundSize: 10, deck: 'pair', group: 'all', mode: 'mixed',
  daily: { date: '', count: 0 }
};
const MODE_CONFIG = {
  core: [
    { mode: 'mixed', code: 'MISSION 01', title: '混合闯关', desc: '中文释义、单词回忆与 Webster 释义交替出现。', recommend: true },
    { mode: 'meaning', code: 'MISSION 02', title: '释义雷达', desc: '看到机经核心词，快速识别它的中文含义。' },
    { mode: 'recall', code: 'MISSION 03', title: '中文回忆', desc: '给中文意思，从四个英文单词中选出对应词。' },
    { mode: 'definition', code: 'MISSION 04', title: '英文释义', desc: '看核心词，从四个 Webster 释义中准确选择。' },
    { mode: 'review', code: 'REVIEW', title: '错词专项', desc: '优先重现错误联结，连续答对两次后移出错词舱。', review: true }
  ],
  pair: [
    { mode: 'mixed', code: 'MISSION 01', title: '混合闯关', desc: '机经近义词、中文释义与语境填空交替出现。', recommend: true },
    { mode: 'synonym', code: 'MISSION 02', title: '近义词跃迁', desc: '从托福词汇原词出发，找到对应的机经近义词。' },
    { mode: 'meaning', code: 'MISSION 03', title: '释义雷达', desc: '看到机经近义词，快速识别它的中文核心含义。' },
    { mode: 'context', code: 'MISSION 04', title: '语境补给', desc: '把词放回原表英文例句，在真实语境中完成回忆。' },
    { mode: 'review', code: 'REVIEW', title: '错词专项', desc: '优先重现错误联结，连续答对两次后移出错词舱。', review: true }
  ],
  sat800: [
    { mode: 'mixed', code: 'MISSION 01', title: '混合闯关', desc: '中文词义与看义选词交替出现，覆盖 SAT800 全部词条。', recommend: true },
    { mode: 'meaning', code: 'MISSION 02', title: '释义雷达', desc: '看到 SAT800 单词，快速选出中文词义。' },
    { mode: 'recall', code: 'MISSION 03', title: '中文回忆', desc: '给中文意思，从四个 SAT800 单词中选出对应词。' },
    { mode: 'review', code: 'REVIEW', title: '错词专项', desc: '优先重现错误联结，连续答对两次后移出错词舱。', review: true }
  ]
};

let vocabPromise = null;
let data = loadData();
let selectedMode = (data.mode && MODE_CONFIG[data.deck].some((c) => c.mode === data.mode)) ? data.mode : 'mixed';
let session = null;
let screen = 'home';
let timerId = null;
let audioCtx = null;
let libComposing = false; // 词库浏览搜索正在用输入法拼字：不重绘列表，等 compositionend 再刷新
let activeCtx = null;
let libQuery = '';
let libStatus = 'all';
let libGroup = 'all';
let libDeck = 'all'; // 词库浏览的筛选词库：all=全部词库；只影响浏览，不改当前练习词库 data.deck
let libDeepLink = false; // 刚从全局搜索 ?q= 跳进词库浏览：下次点侧栏「刷词」回到学习舱，不残留旧搜索词

function loadBank() {
  if (!vocabPromise) {
    vocabPromise = import('../../../vocab/data.js').then((m) => {
      if (!Array.isArray(m.VOCAB) || !m.VOCAB.length) throw new Error('词库数据不完整');
      return m.VOCAB;
    }).catch((err) => { vocabPromise = null; throw err; });
  }
  return vocabPromise;
}

// ---------- 本机存取（与主站完整备份同源） ----------
function localDate() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function loadData() {
  const stored = loadJSON(KEYS.vocab, null);
  const merged = Object.assign({}, DEFAULT_DATA, stored || {}, {
    stats: (stored && stored.stats) || {},
    daily: Object.assign({}, DEFAULT_DATA.daily, (stored && stored.daily) || {})
  });
  if (stored && !stored.deck) merged.deck = 'pair';
  if (!MODE_CONFIG[merged.deck]) merged.deck = 'pair';
  if (merged.group !== 'all' && activeGroups(merged.deck).indexOf(Number(merged.group)) < 0) merged.group = 'all';
  if (![10, 20, 30].includes(Number(merged.roundSize))) merged.roundSize = 10;
  if (!MODE_CONFIG[merged.deck].some((c) => c.mode === merged.mode)) merged.mode = 'mixed';
  return merged;
}
// 「题目字号」设置：与错题训练 / 阅读训练 / 数学训练共用同一组档位（0.9 / 1 / 1.15 / 1.3）
function fontScaleOf(settings) {
  const n = Number(settings && settings.fontScale);
  return Math.min(1.3, Math.max(0.9, isFinite(n) && n > 0 ? n : 1));
}
function activeScale() { return fontScaleOf(activeCtx && activeCtx.settings); }
// 刷词每日目标与设置里的「每日目标」共用同一档位（不再写死 20 题），与侧栏「今日目标 X/10 题」口径一致
const GOAL_OPTIONS = [5, 10, 15, 20, 30, 40, 60];
function dailyGoalOf(settings) {
  const n = Number(settings && settings.dailyGoal);
  return GOAL_OPTIONS.indexOf(n) >= 0 ? n : 10;
}
function dailyGoal() { return dailyGoalOf(activeCtx && activeCtx.settings); }
function saveData() { saveJSON(KEYS.vocab, data); }
function normalizeDate() {
  const today = localDate();
  if (data.daily.date !== today) data.daily = { date: today, count: 0 };
}

// ---------- 数据与状态工具 ----------
function shuffle(list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
function activeGroups(deck) { return deck === 'core' ? CORE_GROUPS : deck === 'sat800' ? SAT800_GROUPS : PAIR_GROUPS; }
function deckVocab(vocab, deck) { return vocab.filter((item) => item.deck === deck); }
function groupVocab(vocab, deck, group) { return vocab.filter((item) => item.deck === deck && item.group === Number(group)); }
function groupLabel(deck, group) { return deck === 'core' ? '第 ' + (group - 4) + ' 组' : deck === 'sat800' ? '第 ' + (group - 9) + ' 组' : '第 ' + group + ' 组'; }
function deckName(deck) { return deck === 'core' ? '机经核心' : deck === 'sat800' ? 'SAT800' : '托福词汇'; }

// 主区顶部页签栏在刷词页显示三套词库选项（与页面词库切换共用同一份 data.deck）
export function vocabTopTabs() {
  const active = screen === 'library' ? (libDeck === 'all' ? '' : libDeck) : data.deck;
  return { active, tabs: ['pair', 'core', 'sat800'].map((deck) => ({ deck, label: deckName(deck) })) };
}
function syncTopDeckButtons() {
  const info = vocabTopTabs();
  document.querySelectorAll('.st-top-tab[data-vocab-deck]').forEach((btn) => {
    const on = btn.getAttribute('data-vocab-deck') === info.active;
    btn.classList.toggle('is-active', on);
    if (on) btn.setAttribute('aria-current', 'page'); else btn.removeAttribute('aria-current');
  });
}
// 从别的页面/侧栏重新进入刷词时回到学习舱（词库浏览、上一场结果不残留）。
// includeGame=true 仅用于已离开刷词页后的重新进入：未完成的本轮没有持久化，时钟也已暂停，直接回学习舱重开；
// 同页再点侧栏（includeGame=false）不打断正在进行的本轮。
export function resetVocabHome(includeGame) {
  if (screen === 'home') return false;
  if (screen === 'game') {
    if (includeGame !== true) return false;
    clearTimer();
    session = null;
  }
  screen = 'home';
  libQuery = '';
  libDeck = 'all';
  libGroup = 'all';
  libStatus = 'all';
  libDeepLink = false;
  return true;
}
function getStat(id) { return data.stats[id] || { attempts: 0, correct: 0, wrong: 0, streak: 0, mastery: 0, review: false }; }
function isMastered(id) { return getStat(id).mastery >= 3; }
function statusFor(id) { const s = getStat(id); return s.mastery >= 3 ? 'mastered' : s.attempts > 0 ? 'learning' : 'new'; }
function reviewPool(vocab, deck = data.deck) { return vocab.filter((item) => item.deck === deck && getStat(item.id).review); }
function levelInfo() {
  const level = Math.floor(data.xp / 500);
  return { level, name: LEVELS[Math.min(level, LEVELS.length - 1)], current: data.xp % 500, next: 500 - (data.xp % 500) };
}
function sourcePool(vocab, review = false) {
  let pool = review ? reviewPool(vocab) : vocab.filter((item) => item.deck === data.deck);
  if (data.group !== 'all') pool = pool.filter((item) => item.group === Number(data.group));
  return pool;
}
function weightedSample(pool, count) {
  const candidates = [...pool], result = [];
  while (candidates.length && result.length < count) {
    const weights = candidates.map((item) => {
      const s = getStat(item.id);
      const days = s.lastSeen ? (Date.now() - s.lastSeen) / 86400000 : 99;
      return Math.max(1, 1 + (s.attempts === 0 ? 5 : 0) + (s.review ? 5 : 0) + s.wrong * 1.4 + Math.min(days, 7) * 0.2 - s.mastery * 0.65);
    });
    let roll = Math.random() * weights.reduce((a, b) => a + b, 0);
    let index = 0;
    while (index < weights.length - 1 && roll > weights[index]) { roll -= weights[index]; index++; }
    result.push(candidates.splice(index, 1)[0]);
  }
  return result;
}
function questionType(entry, index, mode) {
  const types = entry.deck === 'core'
    ? (entry.definition ? ['meaning', 'recall', 'definition'] : ['meaning', 'recall'])
    : entry.deck === 'sat800'
      ? ['meaning', 'recall']
      : (entry.cloze ? ['synonym', 'meaning', 'context'] : ['synonym', 'meaning']);
  let type = mode;
  if (mode === 'mixed' || mode === 'review') type = types[(entry.id + getStat(entry.id).attempts + index) % types.length];
  if (type === 'definition' && !entry.definition) type = 'meaning';
  if (type === 'context' && !entry.cloze) type = 'synonym';
  return type;
}
function optionValue(entry, type) {
  if (type === 'synonym') return entry.advanced;
  if (type === 'meaning') return entry.advancedCn;
  if (type === 'definition') return entry.definition;
  return entry.base;
}
function buildOptions(vocab, question) {
  const { entry, type } = question;
  const answer = optionValue(entry, type);
  let candidates = vocab.filter((item) => item.deck === entry.deck && (data.group === 'all' || item.group === Number(data.group)));
  if (type === 'definition') candidates = candidates.filter((item) => item.definition);
  candidates = shuffle(candidates.length >= 4 ? candidates : vocab.filter((item) => item.deck === entry.deck));
  const seen = new Set([String(answer).toLowerCase()]);
  const distractors = [];
  for (const item of candidates) {
    const value = optionValue(item, type);
    const key = String(value).toLowerCase();
    if (!seen.has(key)) { seen.add(key); distractors.push(value); }
    if (distractors.length === 3) break;
  }
  return shuffle([answer, ...distractors].map((label) => ({ label, correct: label === answer })));
}

// ---------- 发音与提示音 ----------
function speak(root, text) {
  if (!('speechSynthesis' in window)) { toast('当前设备暂不支持发音'); return; }
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(String(text || '').replace(/\s+(to|in|with|by|on|over|toward)$/i, ''));
  u.lang = 'en-US'; u.rate = 0.84;
  window.speechSynthesis.speak(u);
}
function tone(ok) {
  if (!data.sound) return;
  try {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    if (!audioCtx) audioCtx = new C();
    const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
    osc.connect(gain); gain.connect(audioCtx.destination);
    osc.frequency.value = ok ? 660 : 220;
    gain.gain.setValueAtTime(0.06, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.18);
    osc.start(); osc.stop(audioCtx.currentTime + 0.18);
  } catch (e) { /* ignore */ }
}

// ---------- 渲染 ----------
function loadingHtml() {
  return '<section class="page vocab-page"><div class="panel vocab-loading">' + icon('book') + '<b>正在载入词库…</b></div></section>';
}
function errorHtml(msg) {
  return '<section class="page vocab-page"><div class="panel vocab-loading">' + icon('alert') + '<b>词库载入失败</b><span class="muted">' + escapeHtml(msg || '请刷新重试') + '</span></div></section>';
}
function deckSwitchHtml() {
  return '<div class="vw-deck-switch">' + ['pair', 'core', 'sat800'].map((deck) =>
    '<button class="vw-deck-btn' + (data.deck === deck ? ' selected' : '') + '" type="button" data-vw-deck="' + deck + '">' +
      '<b>' + deckName(deck) + '</b><small>' + deckVocab(VOCAB_REF, deck).length + ' 词</small></button>').join('') + '</div>';
}
let VOCAB_REF = [];

function homeHtml(bank) {
  VOCAB_REF = bank;
  normalizeDate();
  const deckItems = deckVocab(bank, data.deck);
  const groups = activeGroups(data.deck);
  const allMastered = deckItems.filter((item) => isMastered(item.id)).length;
  const seen = deckItems.filter((item) => getStat(item.id).attempts > 0).length;
  const review = reviewPool(bank).length;
  const level = levelInfo();
  const goal = dailyGoal();
  const groupHtml = '<button class="vw-group-btn' + (data.group === 'all' ? ' selected' : '') + '" type="button" data-vw-group="all">' +
      '<div class="vw-group-top"><span>全部星区</span><span class="muted">' + deckItems.length + ' 词</span></div>' +
      '<div class="muted">' + allMastered + ' / ' + deckItems.length + ' 已掌握</div>' +
      '<div class="vw-mini-track"><span style="width:' + (allMastered / deckItems.length * 100).toFixed(1) + '%"></span></div></button>' +
    groups.map((group) => {
      const items = groupVocab(bank, data.deck, group);
      const mastered = items.filter((item) => isMastered(item.id)).length;
      return '<button class="vw-group-btn' + (String(data.group) === String(group) ? ' selected' : '') + '" type="button" data-vw-group="' + group + '">' +
        '<div class="vw-group-top"><span>' + groupLabel(data.deck, group) + '</span><span class="muted">' + items.length + ' 词</span></div>' +
        '<div class="muted">' + mastered + ' / ' + items.length + ' 已掌握</div>' +
        '<div class="vw-mini-track"><span style="width:' + (mastered / items.length * 100).toFixed(1) + '%"></span></div></button>';
    }).join('');
  const modeHtml = MODE_CONFIG[data.deck].map((config) =>
    '<button class="vw-mode-card' + (selectedMode === config.mode ? ' selected' : '') + '" type="button" data-vw-mode="' + config.mode + '">' +
      (config.recommend ? '<span class="vw-recommend">推荐</span>' : '') +
      '<div class="vw-mode-code">' + config.code + '</div><div class="vw-mode-title">' + config.title + '</div>' +
      '<div class="vw-mode-desc">' + config.desc + '</div></button>').join('');
  const modeNames = { mixed: '混合闯关', synonym: '近义词跃迁', meaning: '释义雷达', context: '语境补给', recall: '中文回忆', definition: '英文释义', review: '错词专项' };
  return '<section class="page vocab-page">' +
    '<div class="page-head"><div><div class="eyebrow">SAT VOCAB · 三套词库 1658 词</div><h1>刷词</h1></div>' +
      '<div class="row"><button class="btn ghost" type="button" data-vw-screen="library">' + icon('library') + '词库浏览</button>' +
      '<button class="btn primary" type="button" data-vw-launch>' + icon('play') + (selectedMode === 'review' ? '开始错词专项' : '开始' + modeNames[selectedMode]) + '</button></div></div>' +
    '<div class="vw-stats">' +
      '<div class="vw-stat"><b>' + deckItems.length + '</b><span>当前词库词条</span></div>' +
      '<div class="vw-stat"><b>' + allMastered + '</b><span>已掌握</span></div>' +
      '<div class="vw-stat"><b>' + seen + '</b><span>已练习</span></div>' +
      '<div class="vw-stat"><b>' + review + '</b><span>错词舱</span></div>' +
      '<div class="vw-stat"><b>' + data.totalAnswers + '</b><span>累计作答</span></div>' +
    '</div>' +
    '<div class="panel vw-daily-panel">' +
      '<div class="vw-daily-left"><b>' + (data.daily.count >= goal ? '今日目标已完成' : '今天，再完成 ' + (goal - data.daily.count) + ' 题') + '</b>' +
      '<span class="muted">' + data.daily.count + ' / ' + goal + ' 题 · 未练过的词与错词会被优先安排</span></div>' +
      '<div class="vw-daily-right"><span class="chip accent">LV.' + (level.level + 1) + ' ' + level.name + '</span><span class="muted">' + data.xp + ' XP · 距下一级 ' + level.next + ' XP</span></div>' +
    '</div>' +
    '<div class="panel vw-setup">' +
      '<div class="vw-deck-fallback"><div class="vw-section-title">选择词库</div>' + deckSwitchHtml() + '</div>' +
      '<div class="vw-section-title">选择分组</div><div class="vw-group-grid">' + groupHtml + '</div>' +
      '<div class="vw-section-title">选择模式</div><div class="vw-mode-grid">' + modeHtml + '</div>' +
      '<div class="vw-options">' +
        '<span class="muted">每轮题量</span><div class="vw-seg">' + [10, 20, 30].map((n) =>
          '<button class="vw-seg-btn' + (Number(data.roundSize) === n ? ' selected' : '') + '" type="button" data-vw-length="' + n + '">' + n + ' 题</button>').join('') + '</div>' +
        '<label class="vw-toggle"><input type="checkbox" data-vw-timer' + (data.timer ? ' checked' : '') + '><span>每题 20 秒倒计时</span></label>' +
        '<label class="vw-toggle"><input type="checkbox" data-vw-sound' + (data.sound ? ' checked' : '') + '><span>答对 / 答错音效提示</span></label>' +
      '</div>' +
    '</div></section>';
}

function feedbackHtml(bank, entry, isCorrect, timedOut) {
  const title = isCorrect ? (session.streak >= 3 ? '连接成功，' + session.streak + ' 连击' : '连接成功') : timedOut ? '时间到，已收入错词舱' : '已收入错词舱，稍后再见';
  const caption = isCorrect ? '正确提取会强化记忆；继续保留这个节奏。' : '先看清这组联结；错词连续答对两次后才会移出复习队列。';
  let wordLink = '', detail = '';
  if (entry.deck === 'pair') {
    wordLink = '<div class="vw-word-link"><div><strong>' + escapeHtml(entry.base) + '</strong><span>' + escapeHtml(entry.baseCn) + '</span></div><span class="vw-arrow">↔</span>' +
      '<div><strong>' + escapeHtml(entry.advanced) + '</strong><span>' + escapeHtml(entry.pos) + ' ' + escapeHtml(entry.advancedCn) + '</span></div></div>';
    detail = '<div class="vw-example"><div>' + escapeHtml(entry.exampleEn) + '</div><div class="muted">' + escapeHtml(entry.exampleZh) + '</div></div>' +
      (entry.definition ? '<details><summary>查看原表 Webster 英文释义</summary>' + escapeHtml(entry.definition) + '</details>' : '');
  } else if (entry.deck === 'sat800') {
    wordLink = '<div class="vw-word-link"><div><strong>' + escapeHtml(entry.base) + '</strong><span>SAT800 词库</span></div><span class="vw-arrow">→</span>' +
      '<div><strong>' + escapeHtml(entry.gloss) + '</strong><span>原表中文词义</span></div></div>';
    detail = '<div class="vw-example"><div>' + escapeHtml(entry.fullCn || entry.gloss) + '</div><div class="muted">' +
      (entry.mnemonic && entry.mnemonic !== '—' ? '词根助记：' + escapeHtml(entry.mnemonic) : '原表未写词根助记') + ' · ' +
      escapeHtml((entry.sources || []).join(' / ')) + ' List ' + (entry.sourceList || '') + '</div></div>';
  } else {
    const links = (entry.pairLinks || []).slice(0, 3).map((id) => bank[id - 1]).filter(Boolean);
    wordLink = '<div class="vw-word-link"><div><strong>' + escapeHtml(entry.base) + '</strong><span>' + escapeHtml(entry.pos) + ' ' + escapeHtml(entry.advancedCn) + '</span></div>' +
      (links.length ? '<span class="vw-arrow">↔</span><div><strong>' + links.map((it) => escapeHtml(it.base)).join(' / ') + '</strong><span>机经近义联结中的托福原词</span></div>' : '') + '</div>';
    detail = '<div class="vw-example"><div>' + escapeHtml(entry.definition || '原表与另一词合并显示，此项无独立英文释义') + '</div><div class="muted">' +
      (entry.exampleEn ? escapeHtml(entry.exampleEn) + ' ' + escapeHtml(entry.exampleZh) : '来源：' + (entry.years || []).join(' / ')) + '</div></div>';
  }
  return '<div class="vw-feedback' + (isCorrect ? '' : ' is-wrong') + '">' +
    '<div class="vw-feedback-top"><div class="vw-feedback-status"><span class="vw-status-mark">' + (isCorrect ? '✓' : '×') + '</span>' +
      '<div><b>' + title + '</b><span class="muted">' + caption + '</span></div></div>' +
      '<button class="btn ghost sm" type="button" data-vw-speak="' + escapeHtml(entry.advanced) + '">朗读</button></div>' +
    wordLink + detail +
    '<div class="vw-feedback-bottom"><span class="muted">' + deckName(entry.deck) + ' #' + String(entry.id).padStart(3, '0') + ' · 掌握度 ' + getStat(entry.id).mastery + '/5</span>' +
      '<button class="btn primary" type="button" data-vw-next>' + (session.index === session.questions.length - 1 ? '查看本轮报告' : '下一题') + icon('arrowRight') + '</button></div></div>';
}

function questionHtml(bank) {
  if (!session) return '';
  const { entry, type } = session.questions[session.index];
  let prompt = '';
  if (type === 'synonym') {
    prompt = '<div class="vw-prompt-label">哪个机经近义词与这个托福原词构成近义联结？</div><div class="vw-prompt-word">' + escapeHtml(entry.base) + '</div>' +
      '<p class="muted">' + escapeHtml(entry.baseCn) + '</p><button class="btn ghost sm" type="button" data-vw-speak="' + escapeHtml(entry.base) + '">朗读原词</button>';
  } else if (type === 'meaning') {
    prompt = '<div class="vw-prompt-label">选出这个英文词的中文核心含义</div><div class="vw-prompt-word">' + escapeHtml(entry.advanced) + '</div>' +
      '<p class="muted">' + escapeHtml(entry.pos || deckName(entry.deck) + ' 词') + '</p><button class="btn ghost sm" type="button" data-vw-speak="' + escapeHtml(entry.advanced) + '">朗读单词</button>';
  } else if (type === 'recall') {
    prompt = '<div class="vw-prompt-label">根据中文意思，选出对应的英文单词</div><div class="vw-prompt-word vw-cn-word">' + escapeHtml(entry.baseCn) + '</div>' +
      '<p class="muted">' + deckName(entry.deck) + ' 词' + (entry.pos ? ' · ' + escapeHtml(entry.pos) : '') + '</p>';
  } else if (type === 'definition') {
    prompt = '<div class="vw-prompt-label">选出与这个单词对应的 Webster 英文释义</div><div class="vw-prompt-word">' + escapeHtml(entry.base) + '</div>' +
      '<p class="muted">' + escapeHtml(entry.pos) + ' ' + escapeHtml(entry.advancedCn) + '</p><button class="btn ghost sm" type="button" data-vw-speak="' + escapeHtml(entry.base) + '">朗读单词</button>';
  } else {
    const cloze = escapeHtml(entry.cloze).replace('_____', '<mark>_____</mark>');
    prompt = '<div class="vw-prompt-label">回忆原词，选择最适合填入空格的一项</div><div class="vw-context">' + cloze + '</div>' +
      '<p class="muted">先根据语境作答，答后查看中文翻译</p>';
  }
  return '<section class="page vocab-page vw-game-page" style="--vw-scale:' + activeScale() + '">' +
    '<div class="vw-game-head"><button class="btn ghost sm" type="button" data-vw-quit>' + icon('arrowLeft') + '结束本轮</button>' +
      '<span class="muted">第 ' + (session.index + 1) + ' / ' + session.questions.length + ' 题 · 能量 ' + session.score + '</span>' +
      (session.streak >= 2 ? '<span class="chip accent">连击 × ' + session.streak + '</span>' : '<span></span>') + '</div>' +
    '<div class="vw-progress"><span style="width:' + (session.index / session.questions.length * 100).toFixed(1) + '%"></span></div>' +
    '<div class="panel vw-question-card">' +
      '<div class="vw-q-meta"><span class="chip">' + (TYPE_NAMES[type] || '练习') + '</span>' +
        (data.timer ? '<span class="chip amber" data-vw-timer-text>' + Math.max(0, session.timeLeft) + 's</span>' : '') + '</div>' +
      '<div class="vw-prompt-zone">' + prompt + '</div>' +
      '<div class="vw-answers">' + session.options.map((opt, i) => {
        let cls = 'vw-answer';
        if (session.answered) {
          if (opt.correct) cls += ' correct';
          else if (i === session.picked) cls += ' wrong';
        }
        return '<button class="' + cls + '" type="button" data-vw-answer="' + i + '"' + (session.answered ? ' disabled' : '') + '>' +
          '<span class="vw-answer-key">' + (i + 1) + '</span><span>' + escapeHtml(opt.label) + '</span></button>';
      }).join('') + '</div>' +
      (session.answered ? feedbackHtml(bank, entry, session.results[session.results.length - 1].correct, session.results[session.results.length - 1].timedOut) : '') +
    '</div></section>';
}

function resultHtml(bank) {
  const total = session.questions.length;
  const accuracy = Math.round(session.correct / total * 100);
  const seconds = Math.max(1, Math.round((Date.now() - session.startedAt) / 1000));
  const wrong = session.results.filter((r) => !r.correct);
  const title = accuracy === 100 ? '星图全亮，完美通关' : accuracy >= 80 ? '轨道稳定，表现出色' : accuracy >= 60 ? '完成跃迁，继续加固' : '第一轮连接已建立';
  return '<section class="page vocab-page">' +
    '<div class="page-head"><div><div class="eyebrow">MISSION COMPLETE</div><h1>' + title + '</h1></div>' +
      '<div class="row"><button class="btn ghost" type="button" data-vw-screen="home">返回学习舱</button></div></div>' +
    '<div class="panel">' +
      '<div class="vw-stats"><div class="vw-stat"><b>' + session.score + '</b><span>本轮能量</span></div>' +
        '<div class="vw-stat"><b>' + accuracy + '%</b><span>正确率</span></div>' +
        '<div class="vw-stat"><b>' + session.bestStreak + '</b><span>最高连击</span></div>' +
        '<div class="vw-stat"><b>' + Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') + '</b><span>训练用时</span></div></div>' +
      '<p class="muted">' + (wrong.length ? '本轮 ' + wrong.length + ' 个联结需要加固。先做一次错词专项，再继续闯关。' : '本轮没有错题。隔天再来一轮，会比立刻重复更有价值。') + '</p>' +
      (wrong.length ? '<div class="vw-section-title">本轮需要再看一眼</div><div class="vw-chips">' + wrong.map((r) => {
        const item = bank[r.id - 1];
        return '<span class="chip red">' + escapeHtml(item.base) + ' ' + escapeHtml(item.deck === 'pair' ? item.advanced : item.advancedCn) + '</span>';
      }).join('') + '</div>' : '') +
      '<div class="row" style="margin-top:18px"><button class="btn primary" type="button" data-vw-again>再来一轮</button>' +
        (wrong.length ? '<button class="btn accent" type="button" data-vw-round-review>专练本轮错词</button>' : '') +
        '<button class="btn ghost" type="button" data-vw-export>导出本轮记录</button></div>' +
    '</div></section>';
}

function filteredVocab(bank) {
  const q = libQuery.trim().toLowerCase();
  return bank.filter((item) => {
    if (libDeck !== 'all' && item.deck !== libDeck) return false;
    if (libDeck !== 'all' && libGroup !== 'all' && item.group !== Number(libGroup)) return false;
    const st = statusFor(item.id);
    if (libStatus !== 'all' && (libStatus === 'review' ? !getStat(item.id).review : st !== libStatus)) return false;
    if (!q) return true;
    return [item.base, item.advanced, item.baseCn, item.advancedCn, item.definition, item.exampleEn, item.exampleZh, item.cloze, item.gloss, item.fullCn, item.mnemonic].join(' ').toLowerCase().includes(q);
  });
}
function libCountText(bank) {
  const deckItems = libDeck === 'all' ? bank : deckVocab(bank, libDeck);
  const items = filteredVocab(bank);
  return '显示 ' + items.length + ' / ' + deckItems.length + ' 个词条 · 已掌握 ' + deckItems.filter((it) => isMastered(it.id)).length + ' 个';
}
function libListHtml(bank) {
  const items = filteredVocab(bank);
  const rows = items.map((item) => {
    const st = statusFor(item.id);
    const stText = st === 'mastered' ? '已掌握' : st === 'learning' ? '学习中' : '未练习';
    const left = item.deck === 'pair'
      ? '<b>' + escapeHtml(item.base) + '</b><span class="muted">' + escapeHtml(item.baseCn) + '</span>'
      : '<b>' + escapeHtml(item.base) + '</b><span class="muted">' + escapeHtml(item.pos || deckName(item.deck)) + '</span>';
    const mainCn = item.gloss || item.advancedCn || item.fullCn || '';
    const subCn = item.fullCn && item.fullCn !== mainCn ? item.fullCn : (item.definition || '中文词义');
    const right = item.deck === 'pair'
      ? '<b>' + escapeHtml(item.advanced) + '</b><span class="muted">' + escapeHtml(item.pos) + ' ' + escapeHtml(item.advancedCn) + '</span>'
      : '<b>' + escapeHtml(mainCn) + '</b><span class="muted">' + escapeHtml(subCn) + '</span>';
    return '<div class="vw-word-row"><div class="vw-word-pair">' +
      '<div class="vw-word-cell">' + left + '</div><span class="vw-arrow">→</span><div class="vw-word-cell">' + right + '</div></div>' +
      '<span class="chip ' + (st === 'mastered' ? 'green' : st === 'learning' ? 'blue' : '') + '">' + stText + '</span>' +
      '<button class="btn ghost sm" type="button" data-vw-speak="' + escapeHtml(item.advanced) + '" aria-label="朗读 ' + escapeHtml(item.advanced) + '">朗读</button></div>';
  }).join('');
  return rows || '<p class="muted">没有符合当前筛选的词条。试试清空搜索或切换状态。</p>';
}
// 搜索输入时只换列表与计数，不重建输入框：输入法拼字不被打断、光标不会跳
function refreshLibraryList(root, bank) {
  const listEl = root.querySelector('[data-vw-lib-list]');
  const countEl = root.querySelector('[data-vw-lib-count]');
  if (!listEl || !countEl) { root.innerHTML = libraryHtml(bank); return; }
  countEl.textContent = libCountText(bank);
  listEl.innerHTML = libListHtml(bank);
}
function libraryHtml(bank) {
  const groups = libDeck === 'all' ? [] : activeGroups(libDeck);
  if (groups.length && libGroup !== 'all' && groups.indexOf(Number(libGroup)) < 0) libGroup = 'all';
  return '<section class="page vocab-page">' +
    '<div class="page-head"><div><div class="eyebrow">COMPLETE WORD ARCHIVE</div><h1>词库浏览</h1></div>' +
      '<div class="row"><button class="btn ghost" type="button" data-vw-screen="home">' + icon('arrowLeft') + '返回学习舱</button>' +
      '<button class="btn primary" type="button" data-vw-practice-list>' + icon('play') + '练当前筛选</button></div></div>' +
    '<div class="panel">' +
      '<div class="vw-lib-filter">' +
        '<input type="search" class="input" data-vw-search aria-label="搜索词条" placeholder="搜索英文、中文、释义或例句" value="' + escapeHtml(libQuery) + '">' +
        '<select class="input" data-vw-lib-deck aria-label="选择词库"><option value="all"' + (libDeck === 'all' ? ' selected' : '') + '>全部词库</option>' + ['pair', 'core', 'sat800'].map((d) => '<option value="' + d + '"' + (libDeck === d ? ' selected' : '') + '>' + deckName(d) + '</option>').join('') + '</select>' +
        (groups.length
          ? '<select class="input" data-vw-lib-group aria-label="选择分组"><option value="all">全部分组</option>' + groups.map((g) => '<option value="' + g + '"' + (String(libGroup) === String(g) ? ' selected' : '') + '>' + groupLabel(libDeck, g) + '</option>').join('') + '</select>'
          : '<select class="input" data-vw-lib-group aria-label="选择分组" disabled><option value="all">全部分组</option></select>') +
        '<select class="input" data-vw-lib-status aria-label="选择状态"><option value="all">全部状态</option><option value="new"' + (libStatus === 'new' ? ' selected' : '') + '>未练习</option>' +
          '<option value="learning"' + (libStatus === 'learning' ? ' selected' : '') + '>学习中</option><option value="mastered"' + (libStatus === 'mastered' ? ' selected' : '') + '>已掌握</option>' +
          '<option value="review"' + (libStatus === 'review' ? ' selected' : '') + '>错词舱</option></select>' +
      '</div>' +
      '<div class="muted" style="margin:10px 0" data-vw-lib-count>' + libCountText(bank) + '</div>' +
      '<div class="vw-word-list" data-vw-lib-list>' + libListHtml(bank) + '</div>' +
    '</div></section>';
}

function exportRound() {
  if (!session) return;
  const rows = [['词库', '序号', '词条', '关联词或释义', '题型', '结果', '我的答案'], ...session.results.map((r) => {
    const item = VOCAB_REF[r.id - 1];
    return [deckName(item.deck), r.id, item.base, item.deck === 'pair' ? item.advanced : item.advancedCn, TYPE_NAMES[r.type], r.correct ? '正确' : '错误', r.answer];
  })];
  const csv = '\ufeff' + rows.map((row) => row.map((cell) => '"' + String(cell).replace(/"/g, '""') + '"').join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url; link.download = 'SAT词汇练习_' + localDate() + '.csv'; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('本轮记录已导出');
}

// ---------- 练习控制 ----------
function clearTimer() { if (timerId) { clearInterval(timerId); timerId = null; } }
function updateTimer(root) {
  if (!session) return;
  const el = root.querySelector('[data-vw-timer-text]');
  if (el) el.textContent = Math.max(0, session.timeLeft) + 's';
}
function startTimer(root) {
  clearTimer();
  if (!data.timer) return;
  session.timeLeft = 20;
  timerId = setInterval(() => {
    if (!session || session.answered || screen !== 'game') { clearTimer(); return; }
    session.timeLeft--;
    updateTimer(root);
    if (session.timeLeft <= 0) handleAnswer(root, VOCAB_REF, null);
  }, 1000);
}
function startGame(root, bank, mode = selectedMode, customPool = null) {
  const review = mode === 'review';
  const pool = customPool || sourcePool(bank, review);
  if (!pool.length) { toast(review ? '当前分组没有待复习错词' : '当前筛选下没有可练习词条'); return; }
  const questions = weightedSample(pool, Math.min(Number(data.roundSize), pool.length)).map((entry, index) => ({ entry, type: questionType(entry, index, mode) }));
  const startedAt = Date.now();
  session = { mode, review, questions, index: 0, score: 0, correct: 0, streak: 0, bestStreak: 0, answered: false, picked: null, results: [], startedAt, timeLeft: 20, options: [], customIds: customPool ? customPool.map((it) => it.id) : null,
    // 本轮记录：每答一题就原地更新，写入全站学习记录（今日目标 / 连续打卡 / 学习报告 / 备份都认）
    rec: { id: 'vw-' + startedAt + '-' + Math.floor(Math.random() * 9000 + 1000), startedAt, finishedAt: 0, total: 0, correct: 0, wrong: 0, blank: 0, durationMs: 0 } };
  screen = 'game';
  renderQuestion(root, bank);
}
function renderQuestion(root, bank) {
  clearTimer();
  if (!session) return;
  session.answered = false;
  session.picked = null;
  const { entry, type } = session.questions[session.index];
  session.options = buildOptions(bank, { entry, type });
  root.innerHTML = questionHtml(bank);
  startTimer(root);
}
function handleAnswer(root, bank, answerIndex) {
  if (!session || session.answered) return;
  clearTimer();
  session.answered = true;
  session.picked = answerIndex;
  const { entry, type } = session.questions[session.index];
  const isCorrect = answerIndex !== null && session.options[answerIndex] && session.options[answerIndex].correct;
  const timedOut = answerIndex === null;
  const st = Object.assign({}, getStat(entry.id));
  st.attempts++; st.lastSeen = Date.now(); st.lastType = type;
  if (isCorrect) {
    st.correct++; st.streak++; st.mastery = Math.min(5, st.streak);
    if (st.streak >= 2) st.review = false;
    session.correct++; session.streak++; session.bestStreak = Math.max(session.bestStreak, session.streak);
    const gained = 100 + Math.min(100, (session.streak - 1) * 15) + (data.timer ? session.timeLeft * 2 : 0);
    session.score += gained; data.xp += gained;
  } else {
    st.wrong++; st.streak = 0; st.mastery = 0; st.review = true; session.streak = 0; data.xp += 10;
  }
  data.stats[entry.id] = st;
  data.totalAnswers++; data.totalCorrect += isCorrect ? 1 : 0;
  data.bestStreak = Math.max(data.bestStreak, session.streak);
  normalizeDate(); data.daily.count++; saveData();
  if (session.rec) {
    const now = Date.now();
    session.rec.total++;
    if (isCorrect) session.rec.correct++; else session.rec.wrong++;
    session.rec.finishedAt = now;
    session.rec.durationMs = Math.max(0, now - session.rec.startedAt);
    saveVocabRound(session.rec);
    try { window.dispatchEvent(new CustomEvent('cuoti:study-record')); } catch (e) { /* ignore */ }
  }
  session.results.push({ id: entry.id, type, correct: !!isCorrect, timedOut, answer: timedOut ? '超时' : session.options[answerIndex].label });
  tone(isCorrect);
  root.innerHTML = questionHtml(bank);
  const card = root.querySelector('.vw-question-card');
  if (card && card.scrollIntoView) { try { card.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { /* ignore */ } }
}
function nextQuestion(root, bank) {
  if (!session || !session.answered) return;
  if (session.index >= session.questions.length - 1) { showResult(root, bank); return; }
  session.index++;
  renderQuestion(root, bank);
}
function showResult(root, bank) {
  clearTimer();
  screen = 'result';
  root.innerHTML = resultHtml(bank);
}
function paint(root, bank) {
  if (screen === 'game') root.innerHTML = questionHtml(bank);
  else if (screen === 'result') root.innerHTML = resultHtml(bank);
  else if (screen === 'library') root.innerHTML = libraryHtml(bank);
  else root.innerHTML = homeHtml(bank);
}

// ---------- 入口 ----------
export function renderVocab(root, ctx) {
  const token = { dead: false };
  activeCtx = ctx;
  clearTimer();
  // 每次进入都从本机存储重读刷词进度：设置里清空记录 / 重置进度 / 导入备份后回到本页，今日计数与等级不再用旧的内存数据
  data = loadData();
  if (data.mode && MODE_CONFIG[data.deck].some((c) => c.mode === data.mode)) selectedMode = data.mode;
  // 字号设置即时生效：在设置窗里切档位时不用离开本轮，题面/选项/解析立即跟着变
  let lastGoal = dailyGoalOf(ctx.settings);
  ctx.setLiveApply((settings) => {
    if (token.dead) return;
    const page = root.querySelector('.vw-game-page');
    if (page) {
      const sc = String(fontScaleOf(settings));
      if (page.style.getPropertyValue('--vw-scale') !== sc) page.style.setProperty('--vw-scale', sc);
    }
    // 设置里改了「每日目标」：刷词学习舱的今日目标文案即时跟着变，不要求离开页面或刷新
    const g = dailyGoalOf(settings);
    if (g !== lastGoal) {
      lastGoal = g;
      if (screen === 'home' && VOCAB_REF.length) root.innerHTML = homeHtml(VOCAB_REF);
    }
  });
  // 全局搜索「单词/刷词」命中后带着 ?q=原词 跳进来：直接进词库浏览，在全部词库里定位该词；
  // 搜索「词库浏览」入口带 ?view=library：直接打开词库浏览（点侧栏「刷词」回到学习舱）
  const params = (ctx && ctx.params) || {};
  const q = params.q == null ? '' : String(params.q).trim();
  const wantLibrary = params.view == null ? '' : String(params.view).trim();
  if (q) {
    screen = 'library';
    libQuery = q.slice(0, 80);
    libDeck = 'all';
    libGroup = 'all';
    libStatus = 'all';
    libDeepLink = true;
  } else if (wantLibrary === 'library') {
    screen = 'library';
    libQuery = '';
    libDeck = 'all';
    libGroup = 'all';
    libStatus = 'all';
    libDeepLink = true;
  } else if (libDeepLink) {
    libDeepLink = false;
    screen = 'home';
    libQuery = '';
    libDeck = 'all';
    libGroup = 'all';
    libStatus = 'all';
  }
  root.innerHTML = loadingHtml();
  loadBank().then((bank) => {
    if (token.dead) return;
    VOCAB_REF = bank;
    paint(root, bank);
    syncTopDeckButtons();
  }).catch((err) => {
    if (token.dead) return;
    console.error('[vocab] load failed', err);
    root.innerHTML = errorHtml(err && err.message);
  });

  const onClick = (e) => {
    const b = e.target && e.target.closest && e.target.closest('[data-vw-deck],[data-vw-group],[data-vw-mode],[data-vw-length],[data-vw-screen],[data-vw-launch],[data-vw-answer],[data-vw-next],[data-vw-quit],[data-vw-again],[data-vw-round-review],[data-vw-export],[data-vw-practice-list],[data-vw-speak]');
    if (!b) return;
    const bank = VOCAB_REF;
    if (!bank.length) return;
    if (b.hasAttribute('data-vw-speak')) { speak(root, b.getAttribute('data-vw-speak')); return; }
    if (b.hasAttribute('data-vw-deck')) {
      data.deck = b.getAttribute('data-vw-deck'); data.group = 'all'; data.roundSize = Number(data.roundSize);
      selectedMode = 'mixed'; data.mode = 'mixed'; libGroup = 'all'; saveData(); paint(root, bank); syncTopDeckButtons(); return;
    }
    if (b.hasAttribute('data-vw-group')) {
      data.group = b.getAttribute('data-vw-group');
      if (selectedMode === 'review') { selectedMode = 'mixed'; data.mode = 'mixed'; }
      saveData(); paint(root, bank); return;
    }
    if (b.hasAttribute('data-vw-mode')) {
      const mode = b.getAttribute('data-vw-mode');
      if (mode === 'review' && !reviewPool(bank).length) { toast('当前词库的错词舱是空的，先完成一轮训练吧'); return; }
      selectedMode = mode; data.mode = mode; saveData(); paint(root, bank); return;
    }
    if (b.hasAttribute('data-vw-length')) { data.roundSize = Number(b.getAttribute('data-vw-length')); saveData(); paint(root, bank); return; }
    if (b.hasAttribute('data-vw-screen')) {
      clearTimer();
      libComposing = false;
      screen = b.getAttribute('data-vw-screen');
      if (screen === 'library') { libDeck = 'all'; libGroup = 'all'; libStatus = 'all'; libQuery = ''; libDeepLink = false; }
      paint(root, bank); syncTopDeckButtons();
      return;
    }
    if (b.hasAttribute('data-vw-launch')) { startGame(root, bank, selectedMode); return; }
    if (b.hasAttribute('data-vw-answer')) { handleAnswer(root, bank, Number(b.getAttribute('data-vw-answer'))); return; }
    if (b.hasAttribute('data-vw-next')) { nextQuestion(root, bank); return; }
    if (b.hasAttribute('data-vw-quit')) {
      confirmDialog({ title: '结束本轮？', message: '确定结束本轮吗？已经作答的记录会保留。', confirmText: '结束本轮', cancelText: '继续答题' }).then((ok) => {
        if (!ok || token.dead || screen !== 'game') return;
        clearTimer(); screen = 'home'; paint(root, bank); syncTopDeckButtons();
      });
      return;
    }
    if (b.hasAttribute('data-vw-again')) {
      // 上一轮如果是「练当前筛选 / 专练本轮错词」这类限定题池，再来一轮沿用同一批词，不再偷偷换回整库
      const ids = session && session.customIds;
      const custom = ids && ids.length ? bank.filter((it) => ids.indexOf(it.id) >= 0) : null;
      startGame(root, bank, session.mode, custom);
      return;
    }
    if (b.hasAttribute('data-vw-round-review')) {
      const ids = new Set(session.results.filter((r) => !r.correct).map((r) => r.id));
      startGame(root, bank, 'review', bank.filter((it) => ids.has(it.id)));
      return;
    }
    if (b.hasAttribute('data-vw-export')) { exportRound(); return; }
    if (b.hasAttribute('data-vw-practice-list')) {
      const items = filteredVocab(bank);
      if (!items.length) { toast('当前筛选没有可练习的词条'); return; }
      startGame(root, bank, 'mixed', items);
    }
  };

  const onChange = (e) => {
    const t = e.target;
    if (!t || !VOCAB_REF.length) return;
    if (t.hasAttribute('data-vw-timer')) { data.timer = !!t.checked; saveData(); }
    else if (t.hasAttribute('data-vw-sound')) { data.sound = !!t.checked; saveData(); }
    else if (t.hasAttribute('data-vw-lib-deck')) { libDeck = t.value; libGroup = 'all'; paint(root, VOCAB_REF); syncTopDeckButtons(); }
    else if (t.hasAttribute('data-vw-lib-group')) { libGroup = t.value; paint(root, VOCAB_REF); }
    else if (t.hasAttribute('data-vw-lib-status')) { libStatus = t.value; paint(root, VOCAB_REF); }
  };

  const onInput = (e) => {
    const t = e.target;
    if (!t || !t.hasAttribute('data-vw-search') || !VOCAB_REF.length) return;
    libQuery = t.value;
    // 输入法拼字中（拼音/五笔还没落字）不重绘列表，等 compositionend 再刷新
    if (libComposing || e.isComposing) return;
    refreshLibraryList(root, VOCAB_REF);
  };
  const onCompStart = (e) => {
    if (e.target && e.target.hasAttribute && e.target.hasAttribute('data-vw-search')) libComposing = true;
  };
  const onCompEnd = (e) => {
    if (!e.target || !e.target.hasAttribute || !e.target.hasAttribute('data-vw-search')) return;
    libComposing = false;
    libQuery = e.target.value;
    if (VOCAB_REF.length && screen === 'library') refreshLibraryList(root, VOCAB_REF);
  };

  const onKey = (e) => {
    if (token.dead || screen !== 'game' || !session || root.offsetParent === null) return;
    if (e.defaultPrevented || e.isComposing || e.keyCode === 229) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // 设置里关掉「键盘快捷键」后，刷词答题同样不再响应 1–4 / Enter（与错题训练、阅读训练、数学训练一致）
    const keyboardOn = ctx.settings ? ctx.settings.keyboard !== false : true;
    if (!keyboardOn) return;
    // 设置窗 / 弹窗 / 搜索浮层打开时，键盘事件不能穿透到底下的刷词答题
    if (document.querySelector('.tool-layer, .st-modal-layer, .st-lightbox, .st-search-layer, .st-set-layer, .st-account-layer, #mobileMoreSheet:not([hidden]), #identityGate.is-modal:not([hidden])')) return;
    const tgt = e.target;
    const tag = (tgt && tgt.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (tgt && tgt.isContentEditable)) return;
    if (!session.answered && ['1', '2', '3', '4'].includes(e.key)) {
      if (Number(e.key) > session.options.length) return;
      e.preventDefault(); handleAnswer(root, VOCAB_REF, Number(e.key) - 1);
    } else if (session.answered && e.key === 'Enter') {
      e.preventDefault(); nextQuestion(root, VOCAB_REF);
    }
  };
  const onTopDeck = (e) => {
    const btn = e.target && e.target.closest && e.target.closest('.st-top-tab[data-vocab-deck]');
    if (!btn) return;
    const deck = btn.getAttribute('data-vocab-deck');
    if (!MODE_CONFIG[deck] || !VOCAB_REF.length) return;
    if (screen === 'game') { toast('本轮结束后再切换词库'); syncTopDeckButtons(); return; }
    // 词库浏览里的顶栏只筛选当前浏览列表，不改当前练习词库 / 分组 / 模式（避免翻词库把备好的练习配置冲掉）
    if (screen === 'library') {
      if (libDeck === deck) { syncTopDeckButtons(); return; }
      libDeck = deck; libGroup = 'all';
      paint(root, VOCAB_REF); syncTopDeckButtons();
      return;
    }
    if (data.deck === deck) { syncTopDeckButtons(); return; }
    data.deck = deck; data.group = 'all'; selectedMode = 'mixed'; data.mode = 'mixed';
    if (screen !== 'home') screen = 'home';
    saveData(); paint(root, VOCAB_REF); syncTopDeckButtons();
  };
  root.addEventListener('click', onClick);
  root.addEventListener('change', onChange);
  root.addEventListener('input', onInput);
  root.addEventListener('compositionstart', onCompStart);
  root.addEventListener('compositionend', onCompEnd);
  document.addEventListener('keydown', onKey);
  document.addEventListener('click', onTopDeck);
  ctx.setCleanup(() => {
    token.dead = true; clearTimer();
    libComposing = false;
    if (activeCtx === ctx) activeCtx = null;
    root.removeEventListener('click', onClick);
    root.removeEventListener('change', onChange);
    root.removeEventListener('input', onInput);
    root.removeEventListener('compositionstart', onCompStart);
    root.removeEventListener('compositionend', onCompEnd);
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('click', onTopDeck);
  });
}
