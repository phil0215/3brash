// 三把刷 · app bootstrap & router
import {
  loadCuotiData, loadProgress, saveProgress, loadSettings, saveSettings,
  loadHistory, loadStudyHistory, clearActiveSession, loadActiveSession, saveActiveSession,
  studioImport, studioImportBackup, resetStudioProgress, clearStudyRecords, clearStudyDrafts, sanitizeSettings, SHORTCUT_IDS, DEFAULT_SETTINGS,
  deleteCuotiCard as removeCuotiCard, deleteCuotiDoc as removeCuotiDoc, renameCuotiDoc as renameCuotiDocStore,
  dayKey, computeStreak, recordAnswered, STREAK_RULE_TEXT
} from './store.js';
import { buildBoards } from './boards.js';
import {
  createSession, createSingleSession, loadOrHydrateSession, pauseSession, resumeSession,
  finishSession, loadLastResult, sessionStats, pruneMissingQuestions
} from './session.js';
import { icon } from './icons.js';
import { toast, closeModal, confirmDialog, applyTheme } from './ui.js';
import { renderHome } from './views/home.js';
import { renderVocab, vocabTopTabs, resetVocabHome } from './views/vocab.js';
import { renderDrill } from './views/drill.js';
import { renderSpecial } from './views/special.js';
import { renderAnalytics } from './views/analytics.js';
import { renderPlan } from './views/plan.js';
import { renderLibrary } from './views/library.js';
import { openSettingsSheet, closeSettingsSheetImmediate, isSettingsOpen, refreshSettingsSheet } from './views/settings.js';
import { renderQuestion } from './views/question.js';
import { renderCheck, renderResult, showSessionModal } from './views/review.js';
import { openCardModal } from './views/cardmodal.js';
import { renderNotebook, renderWarehouse, notebookMetaText, isNotebookRecording } from './views/notebook.js';
import { renderSat, renderSatPractice } from './views/sat.js';
import { renderReading, renderReadingPractice, renderReadingResult } from './views/reading.js';
import { accountFootHtml, openAccountMenu, closeAccountMenuImmediate, isAccountMenuOpen, refreshAccountFooter, syncAccountPane } from './views/account.js';
import { openSearch, closeSearchImmediate, isSearchOpen, refreshSearchLang } from './views/search.js';
import { addHrefForBoard } from './boardcard.js';
import { startI18n, syncLangFromStorage, localizeNow, updateLangLabels, translateText } from './i18n.js';
import { initNotifications, refreshNotifications } from './notifications.js';

const BUILD = window.__STUDIO_BUILD || 'studio';
export const APP_BUILD = BUILD; // 入口页用它识别被旧 Service Worker 混进来的旧模块
const ROUTE_TITLES = {
  home: '首页', vocab: '刷词', reading: '阅读', sat: '数学训练', notebook: '错题本', warehouse: '总仓库', drill: '错题训练', special: '专项训练', analytics: '错题分析',
  plan: '复习计划', library: '错题资料库', settings: '学习设置',
  'reading/practice': '阅读训练', 'reading/result': '训练结果',
  'sat/practice': '数学训练练习', 'drill/session': '做题', 'drill/check': '检查作答', 'drill/result': '本场结果'
};

const state = {
  route: 'home', params: {},
  analyticsRange: null, unitMode: 'all', specialGroup: null, specialQuery: '', specialSort: 'default',
  libQuery: '', libMode: 'all', libStatus: 'all', libDoc: 'all', libSort: 'recent', libLimit: 30,
  warehouseMode: 'all',
  resultFilter: 'all'
};

let rootEl = null;
let cleanupFn = null;
let currentRouteKey = '';
let activeLightboxClose = null;

// ---- 跨标签页联动 ----
// 错题本（旧版应用）或另一个 Studio 标签页改了题目 / 进度 / 设置，本页不手动刷新也会即时跟上。
const SOFT_RENDER_ROUTES = ['home', 'drill', 'special', 'analytics', 'plan', 'library', 'warehouse'];
let tabDataSig = '';
let tabProgressSig = '';
let tabHistorySig = '';
let tabRefreshBusy = false;
let tabRefreshTimer = null;
let pendingTabRender = false;
let pendingSettingsRefresh = false;
let settingsPreviewed = false;
// 设置窗打开期间做过「清空 / 重置 / 清除断点」这类数据变更：关闭时数学训练 / 阅读 / 刷词等非软预览页面也要重绘，避免底层还挂着旧数据
let dataMutatedInSettings = false;
let ctreeRefreshTimer = null;

const ctx = {
  state, version: BUILD,
  data: null, progress: null, settings: null, history: [], cardMap: new Map(),
  boardDefs: { featured: [], units: [], specialGroups: [], all: [], byId: new Map() },
  session: null, lastResult: null,
  params: {},
  liveApply: null,
  resetCleanup() { if (cleanupFn) { try { cleanupFn(); } catch (e) { /* ignore */ } cleanupFn = null; } ctx.liveApply = null; },
  setCleanup(fn) { cleanupFn = fn; },
  setLiveApply(fn) { ctx.liveApply = typeof fn === 'function' ? fn : null; }
};

function parseHash() {
  const raw = (window.location.hash || '').replace(/^#\/?/, '');
  if (!raw) return { route: 'home', params: {} };
  const qi = raw.indexOf('?');
  const path = (qi >= 0 ? raw.slice(0, qi) : raw).replace(/\/+$/, '') || 'home';
  const params = {};
  if (qi >= 0) {
    try {
      new URLSearchParams(raw.slice(qi + 1)).forEach((v, k) => { params[k] = v; });
    } catch (e) { /* ignore */ }
  }
  return { route: path, params };
}

const TAB_SESSION_KEY = 'cuoti:studio:tab-session:v1';
function ensureLaunchHome() {
  let fresh = false;
  try {
    fresh = !sessionStorage.getItem(TAB_SESSION_KEY);
    sessionStorage.setItem(TAB_SESSION_KEY, '1');
  } catch (e) { /* 隐私模式下忽略 */ }
  const keep = window.location.pathname + window.location.search;
  const h = window.location.hash || '';
  // 可以直接落地（不需要内存里的作答状态）的页面：带这些 hash 打开新标签页时尊重深链，
  // 不再一律拉回首页，否则从别处复制来的 #/library?mode=read 这类链接会失效。
  const LANDING_OK = ['home', 'vocab', 'reading', 'sat', 'notebook', 'warehouse', 'drill', 'special', 'analytics', 'plan', 'library', 'settings'];
  if (h && LANDING_OK.indexOf(parseHash().route) >= 0) return;
  if (!fresh) {
    if (!h) { try { history.replaceState(null, '', keep + '#/home'); } catch (e) {} }
    return;
  }
  if (h && h !== '#/home' && h !== '#/') {
    try { history.replaceState(null, '', keep + '#/home'); } catch (e) { window.location.hash = '#/home'; }
  } else if (!h) {
    try { history.replaceState(null, '', keep + '#/home'); } catch (e) {}
  }
}

const SIDE_PREF_KEY = 'cuoti:studio:side-hidden:v1';
const SIDE_MINI_KEY = 'cuoti:studio:side-mini:v1';
function sideHiddenPref() {
  try { return localStorage.getItem(SIDE_PREF_KEY) === '1'; } catch (e) { return false; }
}
function saveSideHidden(hidden) {
  try {
    if (hidden) localStorage.setItem(SIDE_PREF_KEY, '1');
    else localStorage.removeItem(SIDE_PREF_KEY);
  } catch (e) { /* 隐私模式下仅本次生效 */ }
}
function sideMiniPref() {
  try { return localStorage.getItem(SIDE_MINI_KEY) === '1'; } catch (e) { return false; }
}
function saveSideMini(mini) {
  try {
    if (mini) localStorage.setItem(SIDE_MINI_KEY, '1');
    else localStorage.removeItem(SIDE_MINI_KEY);
  } catch (e) { /* 隐私模式下仅本次生效 */ }
}

function closeMobileMore() {
  const sheet = document.getElementById('mobileMoreSheet');
  if (!sheet || sheet.hidden) return;
  sheet.hidden = true;
  document.body.classList.remove('st-sheet-open');
  const btn = document.querySelector('[data-mobile-more]');
  if (btn) btn.setAttribute('aria-expanded', 'false');
}

// ---------- 统一模板：主区顶部页签 + 侧栏做题进度/连续打卡 ----------
const TAB_SETS = {
  home: [['home', '首页']],
  vocab: [['vocab', '刷词']],
  read: [['reading', '阅读训练'], ['notebook?mode=read', '阅读错题本']],
  math: [['sat', '数学训练'], ['notebook?mode=math', '数学错题本']],
  train: [['drill', '错题训练'], ['special', '专项训练'], ['analytics', '错题分析'], ['plan', '复习计划'], ['library', '错题资料库'], ['warehouse', '总仓库']]
};

function tabsForRoute(route, params) {
  if (route === 'home') return { set: TAB_SETS.home, active: 'home' };
  if (route === 'vocab') return { set: TAB_SETS.vocab, active: 'vocab' };
  if (route === 'reading' || route === 'reading/practice' || route === 'reading/result') return { set: TAB_SETS.read, active: 'reading' };
  if (route === 'notebook') {
    const mode = notebookModeOf(params || {});
    if (mode === 'read') return { set: TAB_SETS.read, active: 'notebook?mode=read' };
    return { set: TAB_SETS.math, active: 'notebook?mode=math' };
  }
  if (route === 'sat' || route === 'sat/practice') return { set: TAB_SETS.math, active: 'sat' };
  if (route === 'warehouse') return { set: TAB_SETS.train, active: 'warehouse' };
  if (route === 'drill' || route === 'drill/session' || route === 'drill/check' || route === 'drill/result') return { set: TAB_SETS.train, active: 'drill' };
  if (route === 'special' || route === 'analytics' || route === 'plan' || route === 'library') return { set: TAB_SETS.train, active: route };
  return { set: TAB_SETS.home, active: 'home' };
}

function paintTopTabs(route, params) {
  const box = document.querySelector('[data-top-tabs]');
  if (!box) return;
  if (route === 'vocab') {
    const info = vocabTopTabs();
    box.innerHTML = info.tabs.map((t) => '<button type="button" class="st-top-tab' + (t.deck === info.active ? ' is-active' : '') + '" data-vocab-deck="' + t.deck + '"' + (t.deck === info.active ? ' aria-current="page"' : '') + '>' + translateText(t.label) + '</button>').join('');
    return;
  }
  const { set, active } = tabsForRoute(route, params || {});
  box.innerHTML = set.map(([r, label]) => '<a class="st-top-tab' + (r === active ? ' is-active' : '') + '" href="#/' + r + '"' + (r === active ? ' aria-current="page"' : '') + '>' + label + '</a>').join('');
}

function sideProgressInner() {
  // 今日目标、进度环与连续打卡统计全部做题记录（错题训练 + 数学训练/全真模考 + 阅读训练）
  let history = [];
  try { history = loadStudyHistory(); } catch (e) { history = ctx.history || []; }
  const settings = ctx.settings || {};
  const now = Date.now();
  const todayKey = dayKey(now);
  const done = Math.max(0, history.filter((r) => r && dayKey(r.finishedAt) === todayKey).reduce((a, r) => a + recordAnswered(r), 0));
  const goal = Math.max(1, Number(settings.dailyGoal) || 10);
  const clamped = Math.min(done, goal);
  const pct = Math.max(0, Math.min(100, Math.round(clamped / goal * 100)));
  const streak = computeStreak(history, now);
  const C = 138.2; // 2πr, r = 22 (viewBox 56)
  const off = (C * (1 - pct / 100)).toFixed(1);
  return '<div class="sp-ring" role="img" aria-label="今日做题进度" title="今日做题进度">' +
      '<svg viewBox="0 0 56 56" aria-hidden="true">' +
        '<circle class="sp-ring-bg" cx="28" cy="28" r="22"/>' +
        '<circle class="sp-ring-fg" cx="28" cy="28" r="22" stroke-dasharray="' + C.toFixed(1) + '" stroke-dashoffset="' + off + '"/>' +
      '</svg>' +
      '<div class="sp-ring-val"><b>' + pct + '<i>%</i></b></div>' +
    '</div>' +
    '<div class="sp-info">' +
      '<div class="sp-streak" title="' + STREAK_RULE_TEXT + '"><span class="sp-fire">' + icon('fire') + '</span><span class="sp-streak-t">连续打卡</span><b>' + streak + '</b><span class="sp-streak-u">天</span></div>' +
      '<div class="sp-bar" role="progressbar" aria-valuemin="0" aria-valuemax="' + goal + '" aria-valuenow="' + clamped + '"><i style="width:' + pct + '%"></i></div>' +
      '<div class="sp-goal">今日目标 <b>' + done + '<span>/' + goal + '</span></b> 题</div>' +
    '</div>';
}

function paintSideProgress() {
  const el = document.querySelector('[data-side-prog]');
  if (!el) return;
  el.innerHTML = sideProgressInner();
}

function shellHtml() {
  const navDeskGroups = [
    { label: '学习', items: [
      ['home', '首页', 'home', 'home']
    ] },
    { label: '词汇', items: [
      ['vocab', '刷词', 'book', 'vocab']
    ] },
    { label: '阅读', items: [
      ['reading', '阅读训练', 'navRead', 'reading'],
      ['notebook?mode=read', '阅读错题本', 'navWrongBook', 'notebook', 'read']
    ] },
    { label: '数学', items: [
      ['sat', '数学训练', 'sigma', 'sat'],
      ['notebook?mode=math', '数学错题本', 'navWrongBook', 'notebook', 'math']
    ] },
    { label: '训练', items: [
      ['drill', '错题训练', 'navDrill', 'drill'],
      ['special', '专项训练', 'navSpecial', 'special']
    ] },
    { label: '复盘', items: [
      ['analytics', '错题分析', 'chart', 'analytics'],
      ['plan', '复习计划', 'navPlan', 'plan'],
      ['library', '错题资料库', 'navLibrary', 'library']
    ] }
  ];
  const navMob = [
    ['home', '首页', 'home', '1'],
    ['drill', '训练', 'navDrill', '2'],
    ['notebook', '错题本', 'navWrongBook', '3'],
    ['sat', '数学', 'sigma', '4']
  ];
  const moreGroups = [
    { label: '词汇', links: [
      ['vocab', '刷词', 'book', '三套词库 1658 词 · 近义词与释义闯关', 'vocab', '']
    ] },
    { label: '阅读', links: [
      ['reading', '阅读训练', 'navRead', '略读、语法、专项与阅读训练', 'reading', ''],
      ['notebook?mode=read', '阅读错题本', 'navWrongBook', '录入、编辑与整理阅读错题', 'notebook', 'read']
    ] },
    { label: '数学', links: [
      ['notebook?mode=math', '数学错题本', 'navWrongBook', '录入、编辑与整理数学错题', 'notebook', 'math']
    ] },
    { label: '训练', links: [
      ['special', '专项训练', 'navSpecial', '按错因、考点集中练一类题', 'special', '']
    ] },
    { label: '复盘', links: [
      ['analytics', '错题分析', 'chart', '掌握度、正确率与错题分布', 'analytics', ''],
      ['plan', '复习计划', 'navPlan', '按间隔复习安排今天该做的题', 'plan', ''],
      ['library', '错题资料库', 'navLibrary', '搜索、筛选与查看全部错题', 'library', '']
    ] }
  ];
  const sideHidden = sideHiddenPref();
  const sideMini = sideMiniPref();
  const miniLabel = sideMini ? '展开侧栏' : '最小化侧栏';
  return '<div class="st-app' + (sideHidden ? ' side-hidden' : '') + (sideMini ? ' side-mini' : '') + '">' +
    '<button class="st-side-open" type="button" data-side-open aria-controls="stSide" aria-expanded="' + (sideHidden ? 'false' : 'true') + '" aria-label="显示侧栏" title="显示侧栏">' + icon('panelLeftOpen') + '</button>' +
    '<aside class="st-side" id="stSide">' +
      '<div class="st-side-head">' +
        '<a class="st-brand" href="#/home" aria-label="三把刷 · 回到首页" title="三把刷 · 回到首页">' +
          '<span class="st-brand-text"><b>三把刷</b></span>' +
        '</a>' +
        '<div class="st-side-actions">' +
          '<button class="st-side-bell" type="button" data-notif-toggle aria-controls="stNotifPop" aria-expanded="false" aria-label="通知" title="通知">' + icon('bell') + '<span class="st-notif-badge" data-notif-badge hidden>0</span></button>' +
          '<button class="st-side-toggle st-side-search" type="button" data-global-search aria-label="搜索" title="搜索" aria-keyshortcuts="Control+K Meta+K">' + icon('search') + '</button>' +
          '<button class="st-side-toggle st-side-min" type="button" data-side-toggle aria-controls="stSide" aria-expanded="' + (!sideMini && !sideHidden ? 'true' : 'false') + '" aria-label="' + miniLabel + '" title="' + miniLabel + '">' + icon(sideMini ? 'panelLeftOpen' : 'panelLeftClose') + '</button>' +
          '<button class="st-side-toggle st-side-close" type="button" data-side-close aria-controls="stSide" aria-label="关闭侧栏" title="关闭侧栏">' + icon('close') + '</button>' +
        '</div>' +
      '</div>' +
      '<div class="st-side-prog" data-side-prog></div>' +
      '<div class="st-side-sep" aria-hidden="true"></div>' +
      '<div class="st-nav-wrap">' +
      '<nav class="st-nav" aria-label="主导航">' +
        navDeskGroups.map((g, gi) => (gi ? '<div class="st-nav-sep" aria-hidden="true"></div>' : '') +
          g.items.map(([r, label, ic, route, mode]) => '<a class="st-nav-item is-desktop-nav" href="#/' + r + '" data-route="' + route + '"' + (mode ? ' data-nav-mode="' + mode + '"' : '') + ' title="' + label + '" aria-label="' + label + '">' + icon(ic) + '<span>' + label + '</span>' +
            (route === 'drill' ? '<span class="st-nav-badge" data-nav-count="due" hidden>0</span>' : '') + '</a>').join('') +
          (g.label === '词汇' ? '<a class="st-nav-item is-desktop-nav" href="/3brash/word/" target="_blank" rel="noopener" title="SAT 词汇星球 · 闯关与测评" aria-label="词汇星球">' + icon('globe') + '<span>词汇星球</span></a>' : '')).join('') +
        '<div class="st-nav-standalone"><a class="st-nav-item is-desktop-nav" href="#/warehouse" data-route="warehouse" title="总仓库" aria-label="总仓库">' + icon('layers') + '<span>总仓库</span></a></div>' +
        navMob.map(([r, label, ic, order]) => '<a class="st-nav-item is-mobile-only" href="#/' + r + '" data-route="' + r + '" data-mobile-order="' + order + '" title="' + label + '" aria-label="' + label + '">' + icon(ic) + '<span>' + label + '</span></a>').join('') +
        '<button class="st-nav-item st-more-btn" type="button" data-mobile-more aria-expanded="false" aria-controls="mobileMoreSheet" aria-label="更多功能">' + icon('menu') + '<span>更多</span></button>' +
      '</nav>' +
      '</div>' +
      accountFootHtml() +
      '<div class="st-sheet" id="mobileMoreSheet" hidden>' +
        '<div class="st-sheet-backdrop" data-mobile-more-close></div>' +
        '<div class="st-sheet-panel" role="dialog" aria-modal="true" aria-label="更多功能">' +
          '<div class="st-sheet-head"><div><b>更多功能</b><span>学习工具都在这里</span></div>' +
            '<button class="icon-btn" type="button" data-mobile-more-close aria-label="关闭">' + icon('close') + '</button></div>' +
          '<div class="st-sheet-links">' + moreGroups.map((g) => '<div class="st-sheet-group-label">' + g.label + '</div>' + g.links.map(([r, label, ic, desc, route, mode]) =>
            '<a class="st-sheet-link" href="#/' + r + '" data-sheet-route="' + route + '"' + (mode ? ' data-sheet-mode="' + mode + '"' : '') + '><span class="sl-ic">' + icon(ic) + '</span>' +
              '<span class="sl-main"><b>' + label + '</b><small>' + desc + '</small></span>' + icon('chevronRight', 'sm') + '</a>').join('') +
            (g.label === '词汇' ? '<a class="st-sheet-link" href="/3brash/word/" target="_blank" rel="noopener"><span class="sl-ic">' + icon('globe') + '</span>' +
              '<span class="sl-main"><b>词汇星球</b><small>SAT 词汇星球 · 闯关与测评</small></span>' + icon('chevronRight', 'sm') + '</a>' : '')).join('') +
            '<div class="st-sheet-standalone"><a class="st-sheet-link" href="#/warehouse" data-sheet-route="warehouse">' +
              '<span class="sl-ic">' + icon('layers') + '</span>' +
              '<span class="sl-main"><b>总仓库</b><small>查看并编辑数学与阅读的全部错题本</small></span>' + icon('chevronRight', 'sm') + '</a></div>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</aside>' +
    '<main class="st-main">' +
      '<div class="st-topbar" role="navigation" aria-label="功能切换"><div class="st-topbar-inner" data-top-tabs></div>' +
        '<button class="st-topbar-bell" type="button" data-notif-toggle aria-controls="stNotifPop" aria-expanded="false" aria-label="通知" title="通知">' + icon('bell') + '<span class="st-notif-badge" data-notif-badge hidden>0</span></button></div>' +
      '<div class="st-view" id="view"></div>' +
    '</main>' +
  '</div>';
}

function mountShell() {
  const app = document.getElementById('app');
  app.innerHTML = shellHtml();
  rootEl = document.getElementById('view');
  const shellEl = app.querySelector('.st-app') || app;
  const sideToggle = app.querySelector('[data-side-toggle]');
  const sideClose = app.querySelector('[data-side-close]');
  const sideOpen = app.querySelector('[data-side-open]');
  const refreshSideUi = () => {
    const hidden = shellEl.classList.contains('side-hidden');
    const mini = shellEl.classList.contains('side-mini');
    if (sideToggle) {
      const label = mini ? '展开侧栏' : '最小化侧栏';
      sideToggle.setAttribute('aria-expanded', String(!hidden && !mini));
      sideToggle.setAttribute('aria-label', label);
      sideToggle.setAttribute('title', label);
      sideToggle.innerHTML = icon(mini ? 'panelLeftOpen' : 'panelLeftClose');
    }
    if (sideOpen) sideOpen.setAttribute('aria-expanded', String(!hidden));
  };
  const setSideHidden = (hidden, opts) => {
    shellEl.classList.toggle('side-hidden', hidden);
    saveSideHidden(hidden);
    refreshSideUi();
    if (opts && opts.focus) {
      const target = hidden ? sideOpen : sideToggle;
      if (target) { try { target.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    }
  };
  const setSideMini = (mini) => {
    if (shellEl.classList.contains('side-hidden')) return;
    shellEl.classList.toggle('side-mini', mini);
    saveSideMini(mini);
    refreshSideUi();
  };
  const getSidebarMode = () => shellEl.classList.contains('side-hidden') ? 'hidden' : (shellEl.classList.contains('side-mini') ? 'mini' : 'expanded');
  const setSidebarMode = (mode, opts) => {
    const m = mode === 'hidden' || mode === 'mini' ? mode : 'expanded';
    shellEl.classList.remove('side-hidden', 'side-mini');
    if (!opts || !opts.silent) {
      saveSideHidden(m === 'hidden');
      saveSideMini(m === 'mini');
    }
    if (m === 'hidden') shellEl.classList.add('side-hidden');
    else if (m === 'mini') shellEl.classList.add('side-mini');
    refreshSideUi();
  };
  ctx.getSidebarMode = getSidebarMode;
  ctx.setSidebarMode = setSidebarMode;
  if (sideToggle) sideToggle.addEventListener('click', () => setSideMini(!shellEl.classList.contains('side-mini')));
  if (sideClose) sideClose.addEventListener('click', () => setSideHidden(true, { focus: true }));
  if (sideOpen) sideOpen.addEventListener('click', () => setSideHidden(false, { focus: true }));
  const sheet = app.querySelector('#mobileMoreSheet');
  if (sheet) {
    app.querySelector('[data-mobile-more]').addEventListener('click', () => {
      sheet.hidden = false;
      document.body.classList.add('st-sheet-open');
      app.querySelector('[data-mobile-more]').setAttribute('aria-expanded', 'true');
      const first = sheet.querySelector('.st-sheet-link');
      if (first) { try { first.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    });
    sheet.addEventListener('click', (e) => {
      if (e.target.closest('[data-mobile-more-close]') || e.target.closest('.st-sheet-link')) closeMobileMore();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !sheet.hidden) closeMobileMore();
    });
  }
}

function dataSignature(data) {
  const cards = (data && data.cards) || [];
  return cards.length + '|' + cards.map((c) => c.id + '~' + (c.updatedAt || 0) + '~' + (c.title || '')).join('|');
}

function rebuild() {
  ctx.cardMap = new Map((ctx.data.cards || []).map((c) => [c.id, c]));
  ctx.boardDefs = buildBoards(ctx.data, ctx.progress, Date.now());
  tabDataSig = dataSignature(ctx.data);
  tabProgressSig = JSON.stringify(ctx.progress || {});
  tabHistorySig = JSON.stringify(ctx.history || []);
  updateNav();
}

function canSoftRender() {
  if (document.hidden) return false;
  if (document.querySelector('.st-modal-layer, .tool-layer, .st-lightbox')) return false;
  const ae = document.activeElement;
  if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName || '')) return false;
  return true;
}

// 设置浮层打开时，凡是会改变底层静态页内容的设置/数据变更，都立刻在底层重绘出真实结果，
// 这样用户不用先关设置才看到效果；只在首页/训练/分析/计划/资料库这类可安全重绘的静态页生效。
const PREVIEW_KEYS = { showHomeStreak: 1, showLastResult: 1, analyticsRange: 1, dailyGoal: 1, sessionSize: 1 };
function previewSettingsView(patch) {
  if (!isSettingsOpen() || document.hidden) return false;
  if (!currentRouteKey || SOFT_RENDER_ROUTES.indexOf(currentRouteKey) < 0) return false;
  if (patch && !Object.keys(patch).some((k) => PREVIEW_KEYS[k])) return false;
  settingsPreviewed = true;
  renderRoute({ keepScroll: true, preview: true });
  return true;
}

function scheduleTabRefresh(delay) {
  if (tabRefreshTimer) clearTimeout(tabRefreshTimer);
  tabRefreshTimer = setTimeout(() => { tabRefreshTimer = null; liveRefreshFromDisk(); }, delay == null ? 260 : delay);
}

async function liveRefreshFromDisk() {
  if (tabRefreshBusy) {
    if (pendingTabRender || pendingSettingsRefresh) scheduleTabRefresh(300);
    return;
  }
  // 答题/检查作答期间、页面上有弹窗浮层、搜索打开或正在输入时先不打扰：记下待刷新，等安全时再补
  if (isSessionRoute(currentRouteKey) || !canSoftRender() || isSearchOpen()) {
    if (!document.hidden && (pendingTabRender || pendingSettingsRefresh)) scheduleTabRefresh(900);
    return;
  }
  tabRefreshBusy = true;
  try {
    let data;
    try { data = await loadCuotiData(); } catch (e) {
      pendingTabRender = false;
      if (pendingSettingsRefresh && !document.hidden) scheduleTabRefresh(1200);
      return;
    }
    const progress = loadProgress();
    const history = loadHistory();
    const lastResult = loadLastResult();
    const changed = dataSignature(data) !== tabDataSig ||
      JSON.stringify(progress || {}) !== tabProgressSig ||
      JSON.stringify(history || []) !== tabHistorySig;
    const settingsDirty = pendingSettingsRefresh;
    ctx.data = data;
    ctx.progress = progress;
    ctx.history = history;
    ctx.lastResult = lastResult;
    pendingTabRender = false;
    if (changed) rebuild();
    syncAccountPane();
    if (currentRouteKey === 'notebook') {
      pendingSettingsRefresh = false;
      // 错题本 iframe 自己通过 BroadcastChannel 刷新，这里只同步外面的计数
      const meta = document.querySelector('[data-nb-meta]');
      if (meta) meta.textContent = notebookMetaText(data, currentNotebookMode());
      return;
    }
    if ((changed || settingsDirty) && SOFT_RENDER_ROUTES.indexOf(currentRouteKey) >= 0 && canSoftRender() && !isSearchOpen()) {
      pendingSettingsRefresh = false;
      renderRoute({ keepScroll: true });
      if (changed) toast('错题本有更新，已自动刷新');
    } else if (SOFT_RENDER_ROUTES.indexOf(currentRouteKey) < 0) {
      pendingSettingsRefresh = false;
    }
  } finally { tabRefreshBusy = false; }
}

// 外部标签页改了设置：不打断正在做题或打开中的弹层，等当前界面回到可安全重绘状态后立即刷新
function refreshAfterExternalSettings() {
  if (isSettingsOpen()) return;
  if (isSessionRoute(currentRouteKey) || currentRouteKey === 'notebook') return;
  if (SOFT_RENDER_ROUTES.indexOf(currentRouteKey) < 0) return;
  if (isSearchOpen() || !canSoftRender()) {
    pendingSettingsRefresh = true;
    if (!document.hidden) scheduleTabRefresh(180);
    return;
  }
  ctx.refreshAfterSettings();
}

function updateNav() {
  const due = ctx.boardDefs.byId.get('due');
  const dueCount = due ? due.count : 0;
  const badge = document.querySelector('[data-nav-count="due"]');
  if (badge) {
    badge.textContent = dueCount > 99 ? '99+' : String(dueCount);
    badge.hidden = !dueCount || (ctx.settings && ctx.settings.showNavBadge === false);
  }
  paintSideProgress();
  try { refreshNotifications(ctx); } catch (e) { /* 通知模块异常不影响页面 */ }
}

function activeNavFor(route) {
  if (route.indexOf('vocab') === 0) return 'vocab';
  if (route.indexOf('sat') === 0) return 'sat';
  if (route.indexOf('reading') === 0) return 'reading';
  if (route.indexOf('drill') === 0) return 'drill';
  if (route === 'special') return 'special';
  return route;
}

// 当前错题本上下文：URL 明确带 mode 时以 URL 为准；旧链接只带 id 时按文档学科判定
// 接受可选 params，供 paintNav 与 currentNotebookMode 共用同一套判定，避免侧栏高亮与正文学科不一致
function notebookModeOf(p) {
  const q = p || {};
  if (q.causes === '1') return 'math';
  const m = String(q.mode || '');
  if (m === 'read' || m === 'reading') return 'read';
  if (m === 'math') return 'math';
  const id = q.id || '';
  if (id) {
    const doc = ((ctx.data && ctx.data.docs) || []).find((d) => d.id === id);
    if (doc) return doc.mode === 'read' ? 'read' : 'math';
  }
  return 'math';
}
function currentNotebookMode() {
  return notebookModeOf(parseHash().params);
}

function isSessionRoute(route) {
  return route === 'drill/session' || route === 'drill/check';
}

function closeToolLayer(layer) {
  if (!layer) return;
  const closer = layer.querySelector('[data-close-scratch], [data-close-layer]');
  if (closer) closer.click(); // 走浮层自己的关闭逻辑（草稿板会先保存画布）
  if (document.body.contains(layer)) layer.remove();
}

function dismissToolLayers() {
  document.querySelectorAll('.tool-layer').forEach((layer) => closeToolLayer(layer));
}

function paintNav(route, params) {
  const p = params || {};
  const navKey = activeNavFor(route);
  const nbMode = notebookModeOf(p);
  const navActive = (a, routeAttr, modeAttr) => {
    if (a.getAttribute(routeAttr) !== navKey) return false;
    const m = a.getAttribute(modeAttr);
    if (m) return route === 'notebook' && nbMode === m;
    return true;
  };
  document.querySelectorAll('.st-nav-item').forEach((a) => a.classList.toggle('active', navActive(a, 'data-route', 'data-nav-mode')));
  document.querySelectorAll('.st-sheet-link').forEach((a) => a.classList.toggle('active', navActive(a, 'data-sheet-route', 'data-sheet-mode')));
}

function openSettingsOverlay(opts) {
  if (isAccountMenuOpen()) closeAccountMenuImmediate(false);
  if (isSearchOpen()) closeSearchImmediate();
  const o = Object.assign({}, opts || {});
  if (parseHash().route === 'settings') o.deepLink = true;
  settingsPreviewed = false;
  openSettingsSheet(ctx, o);
  // 设置是浮在当前页面上的窗口：保留当前路由的导航高亮与流式底板位置，不再把高亮清空
  // 标题始终写入中文原文，再由 localizeNow 按当前语言翻译，避免翻译结果被误记为“原文”
  document.title = '三把刷 · 学习设置';
  localizeNow();
}

function renderRoute(opts) {
  if (!rootEl) return;
  const o = opts || {};
  const previewOnly = !!o.preview;
  // preview：设置浮层打开时只重绘底层当前页面的真实数据/外观，不切路由、不关浮层、不改滚动与导航
  if (!previewOnly) {
    // 切路由前收掉上一页的浮层，避免遮罩/弹窗/灯箱残留盖住新页面
    if (isSearchOpen()) closeSearchImmediate();
    if (activeLightboxClose) activeLightboxClose();
    dismissToolLayers();
    closeModal();
  }
  const prevKey = currentRouteKey;
  let safeRoute;
  let params;
  let wantsSettings = false;
  if (previewOnly) {
    safeRoute = currentRouteKey;
    if (!safeRoute) return;
    params = state.params || {};
  } else {
    const parsed = parseHash();
    const known = ['home', 'vocab', 'reading', 'reading/practice', 'reading/result', 'sat', 'sat/practice', 'notebook', 'warehouse', 'drill', 'special', 'analytics', 'plan', 'library', 'settings', 'drill/session', 'drill/check', 'drill/result'];
    safeRoute = known.indexOf(parsed.route) >= 0 ? parsed.route : 'home';
    params = parsed.params;
    wantsSettings = safeRoute === 'settings';
    if (wantsSettings) {
      // 设置是覆盖在当前页面上的滑入窗口：已有页面时保持原页在下层，不整页跳走
      if (currentRouteKey && rootEl.childElementCount) {
        openSettingsOverlay({ deepLink: true });
        return;
      }
      safeRoute = 'home';
      params = {};
    }
    // 设置浮层打开时，只要哈希切到了别的路由（含从 #/settings 深链按浏览器后退）就收起设置窗，避免弹层悬在新页面上
    if (isSettingsOpen()) closeSettingsSheetImmediate(ctx, { silent: true });
    state.route = safeRoute;
    state.params = params;
    ctx.params = params;
    currentRouteKey = safeRoute;
    pendingSettingsRefresh = false;

    // 离开答题页（包括进入检查作答）就暂停计时，检查页停留时间不计入题目用时
    if (prevKey === 'drill/session' && safeRoute !== 'drill/session' && ctx.session) {
      pauseSession(ctx.session);
    }
    // 进入练习家族 -> hydrate（暂停的断点保持暂停）
    if (isSessionRoute(safeRoute)) {
      if (!ctx.session) ctx.session = loadOrHydrateSession();
      if (!ctx.session) {
        toast('没有进行中的练习');
        window.location.hash = '#/drill';
        return;
      }
      // 只有真正进入答题页才恢复计时；检查作答页保持暂停
      if (safeRoute === 'drill/session' && !ctx.session.runningSince) resumeSession(ctx.session);
    }

    closeMobileMore();
    paintNav(safeRoute, params);
    const appShell = document.querySelector('.st-app');
    if (appShell) appShell.classList.toggle('notebook-mode', safeRoute === 'notebook');
    document.body.classList.toggle('notebook-open', safeRoute === 'notebook');
    document.title = '三把刷 · ' + (ROUTE_TITLES[safeRoute] || '首页');
    // 数学/阅读测试交卷后直接写本机历史，不走主框架的 rebuild：切页时重读一次，侧栏进度环与首页当天进度立即生效
    try { ctx.history = loadHistory(); } catch (e) { /* 读取失败沿用内存里的历史 */ }
    // 从别的页面重新进入 #/vocab：回到刷词学习舱，不残留上次的词库浏览或上一场结果；搜索/浏览深链参数不重置
    if (safeRoute === 'vocab' && prevKey !== 'vocab' && !(params && (params.q || params.view))) resetVocabHome(true);
    paintTopTabs(safeRoute, params);
    updateNav();
  }

  ctx.resetCleanup();
  const renderers = {
    home: renderHome, vocab: renderVocab, reading: renderReading, 'reading/practice': renderReadingPractice, 'reading/result': renderReadingResult,
    sat: renderSat, 'sat/practice': renderSatPractice, notebook: renderNotebook, warehouse: renderWarehouse, drill: renderDrill, special: renderSpecial, analytics: renderAnalytics,
    plan: renderPlan, library: renderLibrary,
    'drill/session': renderQuestion, 'drill/check': renderCheck, 'drill/result': renderResult
  };
  const fn = renderers[safeRoute] || renderHome;
  try {
    fn(rootEl, ctx);
  } catch (err) {
    console.error('[studio] render error', err);
    if (previewOnly) {
      settingsPreviewed = false;
      toast('设置预览失败，关闭设置后会刷新页面');
      return;
    }
    rootEl.innerHTML = '<section style="padding:40px 0"><div class="panel" style="padding:24px"><h2>页面出了点问题</h2>' +
      '<p class="muted" style="margin:8px 0 16px">' + String(err && err.message || err) + '</p>' +
      '<div class="row"><button class="btn primary" onclick="location.reload()">重新加载</button>' +
      '<a class="btn" href="#/home">回到首页</a></div></div></section>';
  }
  localizeNow();
  if (!previewOnly) {
    if (!o.keepScroll) window.scrollTo(0, 0);
    if (wantsSettings) openSettingsOverlay({ deepLink: true });
    // 后台有待刷新的跨标签页更新：切到可安全重绘的页面后立刻补上
    if (pendingTabRender && !isSessionRoute(safeRoute) && safeRoute !== 'notebook' && !tabRefreshTimer) {
      scheduleTabRefresh(80);
    }
  }
}

// ---------- ctx actions ----------
function syncSessionSettings(sess, settings) {
  if (!sess) return false;
  if (!sess.settings || typeof sess.settings !== 'object' || Array.isArray(sess.settings)) sess.settings = {};
  sess.settings.showTimer = settings.showTimer !== false;
  sess.settings.autoNext = settings.autoNext === true;
  sess.settings.autoNextDelay = settings.autoNextDelay;
  sess.settings.fontScale = settings.fontScale;
  sess.settings.keyboard = settings.keyboard !== false;
  sess.settings.shortcuts = settings.shortcuts;
  return true;
}

ctx.applySettings = function (patch) {
  if (patch && Object.prototype.hasOwnProperty.call(patch, 'analyticsRange')) state.analyticsRange = null;
  ctx.settings = sanitizeSettings(Object.assign({}, ctx.settings, patch || {}));
  if (!saveSettings(ctx.settings)) toast('设置已生效，但本机存储空间不足，刷新后可能无法保留');
  // 进行中的练习、以及尚未载入内存的本机断点，都同步一份最新设置，避免恢复时读到过期开关
  if (ctx.session && syncSessionSettings(ctx.session, ctx.settings)) {
    saveActiveSession(ctx.session);
  } else {
    try {
      const saved = loadActiveSession();
      if (saved && syncSessionSettings(saved, ctx.settings)) saveActiveSession(saved);
    } catch (e) { /* 断点损坏交给 peekSession 清理，不影响设置保存 */ }
  }
  applyTheme(ctx.settings.theme, ctx.settings.reduceMotion, ctx.settings);
  rebuild();
  if (typeof ctx.liveApply === 'function') {
    try { ctx.liveApply(ctx.settings); } catch (e) { console.error('[studio] live settings apply failed', e); }
  }
  previewSettingsView(patch);
};

ctx.reloadProgress = function () {
  ctx.progress = loadProgress();
  rebuild();
};

// 错因库导入 / 恢复后，让当前页面立即重新读取 localStorage 里的错因树
ctx.rerender = function () {
  renderRoute({ keepScroll: true });
};

ctx.peekSession = function () {
  let sess = ctx.session;
  if (!sess) {
    try { sess = loadOrHydrateSession(); } catch (e) { return null; }
  }
  if (!sess) return null;
  const pruned = pruneMissingQuestions(sess, ctx.cardMap);
  if (!pruned.total) {
    if (ctx.session === sess) ctx.session = null;
    return null;
  }
  return sess;
};

ctx.loadSessionIntoMemory = function () {
  if (ctx.session) return ctx.session;
  ctx.session = loadOrHydrateSession();
  return ctx.session;
};

ctx.sessionSummary = function (s) {
  return { stats: sessionStats(s) };
};

async function startWithBoard(board, opts) {
  const existing = ctx.peekSession();
  const curKey = currentRouteKey;
  if (existing && (!isSessionRoute(curKey) || existing.questionIds.length)) {
    if (!isSessionRoute(curKey)) {
      // paused/disconnected session still has resume value
      const ok = await confirmDialog({
        title: '开始新的练习？',
        message: '还有一场没有做完的练习（' + (existing.boardTitle || '练习') + '，' + (existing.questionIds || []).length + ' 题）。开始新练习会替换上次断点，已经交卷的记录不受影响。',
        confirmText: '开始新练习', cancelText: '再想想'
      });
      if (!ok) return;
    } else {
      const ok = await confirmDialog({
        title: '重新开始这一场？',
        message: '当前正在做的这场练习会被新练习替换，当前未交卷的作答会丢失。',
        confirmText: '替换并开始', cancelText: '取消'
      });
      if (!ok) return;
    }
  }
  let sess;
  try {
    sess = createSession(board, ctx.data, ctx.progress, ctx.settings, opts || {});
  } catch (e) {
    toast('这个板块还没有可练的题目');
    return;
  }
  ctx.session = sess;
  state.resultFilter = 'all';
  if (sess.questions[sess.questionIds[0]]) sess.questions[sess.questionIds[0]].activeSince = Date.now();
  if (window.location.hash === '#/drill/session') {
    currentRouteKey = '';
    renderRoute();
  } else {
    window.location.hash = '#/drill/session';
  }
}

ctx.startBoard = function (id, opts) {
  if (isNotebookRecording()) { toast('正在录制，请先点「结束并保存」或取消录制'); return; }
  const b = ctx.boardDefs.byId.get(id);
  if (!b || !b.count) {
    // 空板块不再只弹 toast：直接带到对应的新增错题入口
    const href = addHrefForBoard(id);
    if (window.location.hash === href) renderRoute();
    else window.location.hash = href;
    return;
  }
  startWithBoard(b, opts);
};

ctx.startCard = function (cardId) {
  if (isNotebookRecording()) { toast('正在录制，请先点「结束并保存」或取消录制'); return; }
  const card = ctx.cardMap.get(cardId);
  if (!card) { toast('找不到这道错题'); return; }
  const existing = ctx.peekSession();
  const curKey = currentRouteKey;
  if (existing && !isSessionRoute(curKey)) {
    confirmDialog({
      title: '开始单题重练？',
      message: '还有一场没有做完的练习（' + (existing.boardTitle || '练习') + '）。开始单题重练会替换上次断点。',
      confirmText: '单题重练', cancelText: '再想想'
    }).then((ok) => {
      if (!ok) return;
      try {
        const sess = createSingleSession(cardId, ctx.data, ctx.progress, ctx.settings, '单题重练 · ' + card.title);
        ctx.session = sess;
        ctx.session.questions[cardId].activeSince = Date.now();
        state.resultFilter = 'all';
        window.location.hash = '#/drill/session';
      } catch (e) { toast('无法开始单题重练'); }
    });
    return;
  }
  try {
    const sess = createSingleSession(cardId, ctx.data, ctx.progress, ctx.settings, '单题重练 · ' + card.title);
    ctx.session = sess;
    if (sess.questions[cardId]) sess.questions[cardId].activeSince = Date.now();
    state.resultFilter = 'all';
    if (window.location.hash === '#/drill/session') { currentRouteKey = ''; renderRoute(); }
    else window.location.hash = '#/drill/session';
  } catch (e) { toast('无法开始单题重练'); }
};

ctx.startCustom = function (cardIds, title, sub) {
  if (isNotebookRecording()) { toast('正在录制，请先点「结束并保存」或取消录制'); return; }
  const ids = (cardIds || []).filter((id) => ctx.cardMap.has(id));
  if (!ids.length) { toast('没有可练的题目'); return; }
  const board = { id: 'custom:' + Date.now(), title: title || '自定义练习', sub: sub || '', kind: 'custom', cardIds: ids };
  startWithBoard(board, { limit: 0 });
};

ctx.resumeActiveSession = function () {
  if (isNotebookRecording()) { toast('正在录制，请先点「结束并保存」或取消录制'); return; }
  const sess = ctx.peekSession();
  if (!sess) { toast('没有可以继续的练习'); return; }
  ctx.session = sess;
  resumeSession(sess);
  if (window.location.hash === '#/drill/session') { currentRouteKey = ''; renderRoute(); }
  else window.location.hash = '#/drill/session';
};

ctx.dropActiveSession = function () {
  ctx.session = null;
  clearActiveSession();
  updateNav();
  previewSettingsView();
};

// 设置 → 数据与备份「清除断点练习」：一次性清掉错题训练、数学训练、阅读训练三处未提交断点并标记底层页面需要重绘
ctx.dropStudyDrafts = function () {
  if (!clearStudyDrafts()) return false;
  ctx.session = null;
  dataMutatedInSettings = true;
  updateNav();
  previewSettingsView();
  return true;
};

ctx.finishSession = function () {
  if (!ctx.session) { toast('当前没有进行中的练习'); return; }
  let res;
  try {
    res = finishSession(ctx.session, ctx.data, ctx.progress);
  } catch (e) {
    console.error('[studio] finish error', e);
    toast(e && e.message === 'finish-storage'
      ? '交卷失败：本机存储空间不足，本次作答和断点已保留，清理空间后再交卷'
      : '交卷失败，请重试');
    return;
  }
  ctx.progress = loadProgress();
  ctx.history = loadHistory();
  ctx.lastResult = res.result;
  ctx.session = null;
  state.resultFilter = 'all';
  rebuild();
  window.location.hash = '#/drill/result';
  if (window.location.hash === '#/drill/result' && currentRouteKey === 'drill/result') {
    currentRouteKey = '';
    renderRoute();
  }
};

ctx.showSessionModal = function (id) { showSessionModal(ctx, id); };
ctx.openCardModal = function (id) { openCardModal(ctx, id); };
ctx.openSettingsOverlay = openSettingsOverlay;
ctx.openAccountPanel = function () { closeMobileMore(); openSettingsOverlay({ cat: 'account' }); };
ctx.prepareForSearch = function () {
  closeMobileMore();
  if (isAccountMenuOpen()) closeAccountMenuImmediate(false);
  if (isSettingsOpen()) closeSettingsSheetImmediate(ctx);
  closeModal();
  dismissToolLayers();
  if (activeLightboxClose) activeLightboxClose();
};

ctx.openLightbox = function (images, start) {
  if (activeLightboxClose) activeLightboxClose();
  const list = (images || []).filter(Boolean);
  if (!list.length) return;
  const prevFocus = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
  let idx = Math.max(0, Math.min(list.length - 1, Number(start) || 0));
  const layer = document.createElement('div');
  layer.className = 'st-lightbox';
  // 灯箱是模态预览：补上 dialog 语义，打开后焦点进灯箱、Tab 锁在灯箱按钮内、关闭后回到原触发元素
  layer.setAttribute('role', 'dialog');
  layer.setAttribute('aria-modal', 'true');
  layer.setAttribute('aria-label', '图片预览，共 ' + list.length + ' 张');
  layer.innerHTML = '<button type="button" class="btn ghost lb-close" aria-label="关闭">' + icon('close') + '</button>' +
    (list.length > 1 ? '<button type="button" class="lb-nav prev" aria-label="上一张">' + icon('chevronLeft') + '</button><button type="button" class="lb-nav next" aria-label="下一张">' + icon('chevronRight') + '</button><div class="lb-count" aria-live="polite"></div>' : '') +
    '<img alt="图片预览">';
  // 灯箱也是模态预览：锁住背景页面滚动，平板/触屏左右滑图时不会把下面的页面带着滚走
  const prevOverflow = document.body.style.overflow;
  const prevPadRight = document.body.style.paddingRight;
  const scrollGap = Math.max(0, window.innerWidth - document.documentElement.clientWidth);
  document.body.style.overflow = 'hidden';
  if (scrollGap > 0) {
    const curPad = parseFloat(window.getComputedStyle(document.body).paddingRight) || 0;
    document.body.style.paddingRight = (curPad + scrollGap) + 'px';
  }
  document.body.appendChild(layer);
  const img = layer.querySelector('img');
  const count = layer.querySelector('.lb-count');
  const render = () => { img.src = list[idx]; if (count) count.textContent = (idx + 1) + ' / ' + list.length; };
  let keyHandler = null;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    layer.remove();
    if (keyHandler) document.removeEventListener('keydown', keyHandler);
    if (activeLightboxClose === close) activeLightboxClose = null;
    document.body.style.overflow = prevOverflow;
    document.body.style.paddingRight = prevPadRight;
    if (prevFocus && document.contains(prevFocus) && typeof prevFocus.focus === 'function') {
      try { prevFocus.focus({ preventScroll: true }); } catch (e) { /* 旧环境忽略焦点还原参数 */ }
    }
  };
  activeLightboxClose = close;
  const closeBtn = layer.querySelector('.lb-close');
  closeBtn.addEventListener('click', close);
  layer.addEventListener('click', (e) => { if (e.target === layer) close(); });
  const prev = layer.querySelector('.lb-nav.prev');
  const next = layer.querySelector('.lb-nav.next');
  if (prev) prev.addEventListener('click', () => { idx = (idx - 1 + list.length) % list.length; render(); });
  if (next) next.addEventListener('click', () => { idx = (idx + 1) % list.length; render(); });
  keyHandler = (e) => {
    if (!document.body.contains(layer)) { document.removeEventListener('keydown', keyHandler); return; }
    if (e.key === 'Escape') { close(); return; }
    if (e.key === 'Tab') {
      const btns = Array.from(layer.querySelectorAll('button')).filter((b) => !b.disabled);
      if (!btns.length) { e.preventDefault(); return; }
      const first = btns[0], last = btns[btns.length - 1];
      const active = document.activeElement;
      if (!layer.contains(active)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
      else if (e.shiftKey && active === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
      return;
    }
    if (e.key === 'ArrowLeft' && list.length > 1) { idx = (idx - 1 + list.length) % list.length; render(); }
    else if (e.key === 'ArrowRight' && list.length > 1) { idx = (idx + 1) % list.length; render(); }
  };
  document.addEventListener('keydown', keyHandler);
  render();
  // 打开即聚焦关闭按钮：键盘用户下一步就能 Tab 到上一张/下一张，或 Esc 直接退出
  try { closeBtn.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
};

ctx.reloadData = async function () {
  try {
    const data = await loadCuotiData();
    ctx.data = data;
    ctx.progress = loadProgress();
    ctx.history = loadHistory();
    ctx.settings = loadSettings();
    ctx.lastResult = loadLastResult();
    applyTheme(ctx.settings.theme, ctx.settings.reduceMotion, ctx.settings);
    rebuild();
    renderRoute();
    toast('已重新读取错题本数据');
  } catch (e) {
    toast('读取数据失败：' + (e && e.message || e));
  }
};

// 删除后刷新：重新读错题本/进度，保持当前页滚动位置原地重绘，不整页跳走
async function refreshCuotiAfterDelete() {
  ctx.data = await loadCuotiData();
  ctx.progress = loadProgress();
  ctx.history = loadHistory();
  rebuild();
  if (currentRouteKey && !isSessionRoute(currentRouteKey)) renderRoute({ keepScroll: true });
}

ctx.deleteCuotiCard = async function (cardId) {
  const card = ctx.cardMap && ctx.cardMap.get(cardId);
  if (!card) return { ok: false, reason: 'missing-card' };
  const res = await removeCuotiCard(card.docId, card.id, card.order);
  if (res && res.ok) await refreshCuotiAfterDelete();
  return res;
};

ctx.deleteCuotiDoc = async function (docId) {
  const id = String(docId || '');
  if (!id) return { ok: false, reason: 'missing-doc' };
  // 先把本错题本里各题的练习进度清掉，避免删本后残留「幽灵进度」
  const cardIds = ((ctx.data && ctx.data.cards) || []).filter((c) => c.docId === id).map((c) => c.id);
  const res = await removeCuotiDoc(id);
  if (!res || !res.ok) return res;
  if (cardIds.length) {
    try {
      const p = loadProgress();
      let touched = false;
      cardIds.forEach((cid) => { if (p && p.cards && Object.prototype.hasOwnProperty.call(p.cards, cid)) { delete p.cards[cid]; touched = true; } });
      if (touched) saveProgress(p);
    } catch (e) { /* ignore */ }
  }
  if (state.libDoc === id) state.libDoc = 'all';
  await refreshCuotiAfterDelete();
  return res;
};

ctx.renameCuotiDoc = async function (docId, title) {
  const res = await renameCuotiDocStore(docId, title);
  if (res && res.ok) await refreshCuotiAfterDelete();
  return res;
};

ctx.reloadAll = function (opts) {
  ctx.progress = loadProgress();
  ctx.history = loadHistory();
  ctx.settings = loadSettings();
  ctx.lastResult = loadLastResult();
  applyTheme(ctx.settings.theme, ctx.settings.reduceMotion, ctx.settings);
  rebuild();
  // 从设置浮层里导入备份时只重绘底层页面，不关闭浮层也不整页跳走
  if (opts && opts.preview && previewSettingsView()) return;
  renderRoute({ keepScroll: true });
};

// 导入完整备份（错题本 + 图片 + 文件夹 + 进度）：错题只合并不覆盖，导入后重新从 IndexedDB 读一遍数据
ctx.importBackup = async function (obj) {
  const res = await studioImportBackup(obj);
  clearStudyDrafts();
  ctx.session = null;
  try {
    ctx.data = await loadCuotiData();
  } catch (e) { /* 读失败时保留旧内存数据，页面仍可用 */ }
  ctx.reloadAll({ preview: true });
  return res;
};

ctx.importStudio = function (obj) {
  studioImport(obj);
  // 导入成功后再清掉全部未提交断点（错题训练 + 数学训练 + 阅读训练）：即使备份只含设置/历史，也不能留下旧断点继续弹出
  clearStudyDrafts();
  ctx.session = null;
  ctx.reloadAll({ preview: true });
};

ctx.clearHistory = function () {
  // 一次清掉全部历史记录（错题训练 + 数学训练 + 阅读训练 + 刷词）及上一场结果，保留掌握进度；失败整体回滚
  if (!clearStudyRecords()) {
    toast('清空练习记录失败：本机存储空间不足');
    return false;
  }
  ctx.history = [];
  ctx.lastResult = null;
  dataMutatedInSettings = true;
  rebuild();
  previewSettingsView();
  return true;
};

ctx.resetProgress = function () {
  if (!resetStudioProgress()) {
    toast('重置复习进度失败：本机存储空间不足');
    return false;
  }
  ctx.progress = loadProgress();
  ctx.history = [];
  ctx.session = null;
  ctx.lastResult = null;
  state.resultFilter = 'all';
  dataMutatedInSettings = true;
  rebuild();
  previewSettingsView();
  return true;
};

ctx.refreshAfterSettings = function () {
  const cur = currentRouteKey || 'home';
  if (cur === 'notebook') return;
  if ((cur === 'drill/session' || cur === 'drill/check') && !ctx.peekSession()) {
    window.location.hash = '#/home';
    return;
  }
  if (cur === 'drill/result' && !ctx.lastResult) {
    window.location.hash = '#/drill';
    return;
  }
  // 数学训练 / 阅读（含结果页）/ 刷词不走软预览：清空、重置或清除断点后关闭设置窗时必须重绘，页面统计与侧栏口径保持一致
  if (cur === 'sat' || cur === 'reading' || cur === 'reading/result' || cur === 'vocab') {
    if (dataMutatedInSettings) renderRoute({ keepScroll: true });
    return;
  }
  if (SOFT_RENDER_ROUTES.indexOf(cur) >= 0 || isSessionRoute(cur) || cur === 'drill/result') {
    renderRoute({ keepScroll: true });
  }
};

ctx.onSettingsClosed = function (info) {
  const cur = currentRouteKey || 'home';
  if (info && info.deepLink && parseHash().route === 'settings') {
    const keep = window.location.pathname + window.location.search;
    try { history.replaceState(null, '', keep + '#/' + cur); } catch (e) { /* ignore */ }
  }
  paintNav(cur, state.params || {});
  document.title = '三把刷 · ' + (ROUTE_TITLES[cur] || '首页');
  localizeNow();
  // 设置在打开期间若已经把真实改动预览到底层页面，关闭时不再重绘一遍，避免重复入场动画
  if (info && info.dirty && !info.navigate && !settingsPreviewed) ctx.refreshAfterSettings();
  settingsPreviewed = false;
  dataMutatedInSettings = false;
};

// ---------- global listeners ----------
function globalHandlers() {
  // 云端登录拉回个人资料后即时刷新侧栏与设置面板的昵称/头像
  document.addEventListener('cuoti:profile-changed', () => {
    refreshAccountFooter();
    if (isSettingsOpen()) refreshSettingsSheet();
    else syncAccountPane();
  });
  // 空间配额分级提醒（400 提醒 / 450 预警 / 470 警告）：软件内即时弹出，不阻断任何学习操作
  document.addEventListener('cuoti:quota-alert', (e) => {
    const d = e && e.detail;
    if (!d || !d.message) return;
    toast((d.title ? d.title + '：' : '') + d.message, 9000);
    if (isSettingsOpen()) refreshSettingsSheet();
  });
  // 全局搜索：侧栏顶部搜索键、手机顶栏搜索键、Ctrl/⌘+K
  document.addEventListener('click', (e) => {
    const trigger = e.target && e.target.closest && e.target.closest('[data-global-search]');
    if (!trigger) return;
    e.preventDefault();
    e.stopPropagation();
    openSearch(ctx);
  }, true);
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === 'k' || e.key === 'K')) {
      e.preventDefault();
      if (isSearchOpen()) return;
      openSearch(ctx);
    }
  });
  // 账户入口：侧栏底部头像 / 昵称、手机顶栏头像；打开锚定在头像旁的账户菜单
  document.addEventListener('click', (e) => {
    const trigger = e.target && e.target.closest && e.target.closest('[data-account-open]');
    if (!trigger) return;
    e.preventDefault();
    e.stopPropagation();
    closeMobileMore();
    if (isAccountMenuOpen()) { closeAccountMenuImmediate(true); return; }
    openAccountMenu(ctx, trigger);
  }, true);

  // 已在 #/vocab 时再点侧栏/手机底栏「刷词」：从词库浏览或上一场结果回到学习舱（hash 不变不会触发 hashchange）
  document.addEventListener('click', (e) => {
    const a = e.target && e.target.closest && e.target.closest('a.st-nav-item[href="#/vocab"]');
    if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (currentRouteKey !== 'vocab' || window.location.hash !== '#/vocab') return;
    if (!resetVocabHome()) return;
    e.preventDefault();
    renderRoute({ keepScroll: true });
  });

  // 设置入口统一打开滑入窗口，不切整页路由；侧栏底部齿轮、训练页按钮共用
  document.addEventListener('click', (e) => {
    const trigger = e.target && e.target.closest && e.target.closest('a[href="#/settings"], [data-route="settings"], [data-sheet-route="settings"], [data-go="settings"]');
    if (!trigger) return;
    e.preventDefault();
    e.stopPropagation();
    closeMobileMore();
    openSettingsOverlay({ deepLink: false, trigger: trigger });
  }, true);

  document.addEventListener('click', (e) => {
    const go = e.target.closest && e.target.closest('[data-go]');
    if (go) {
      e.preventDefault();
      const to = go.getAttribute('data-go');
      if (to) window.location.hash = '#/' + to;
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const lb = document.querySelector('.st-lightbox');
    if (lb) { const b = lb.querySelector('.lb-close'); if (b) b.click(); return; }
    if (document.querySelector('.st-modal-layer')) { closeModal(); return; }
    const tool = document.querySelector('.tool-layer');
    if (tool) closeToolLayer(tool);
  });
  let routeRefreshToken = 0;
  let changedToken = 0;
  let recHashRestorePending = false;
  // 录制中按浏览器后退：错题本压入的同 URL 哨兵留在原地，把当前条目重新顶回哨兵位即可留在录制页。
  // 注意：改 hash 的普通跳转也会伴随一次 popstate，此时地址已经不是录制地址，应交给下面的 hashchange 守卫回退，不能在这里改回地址。
  window.addEventListener('popstate', () => {
    if (recHashRestorePending) return;
    if (!isNotebookRecording()) return;
    const p = parseHash();
    if (!(p.route === 'notebook' && String(p.params.tab || '') === 'record')) return;
    try {
      const base = history.state && typeof history.state === 'object' ? history.state : {};
      const nbMode = notebookModeOf(p.params);
      history.pushState(Object.assign({}, base, { __sbRecGuard: 1 }), '', location.pathname + location.search + '#/notebook?mode=' + nbMode + '&tab=record');
    } catch (e) { /* ignore */ }
    toast('正在录制，请先点「结束并保存」或取消录制');
  });
  async function handleHashChange() {
    const parsed = parseHash();
    if (recHashRestorePending) {
      recHashRestorePending = false;
      // 被拦下的跳转退回录制地址时不再重绘，保住正在录制的视图与画布
      if (isNotebookRecording()) return;
    }
    if (isNotebookRecording() && !(parsed.route === 'notebook' && String(parsed.params.tab || '') === 'record')) {
      toast('正在录制，请先点「结束并保存」或取消录制');
      recHashRestorePending = true;
      try { history.back(); } catch (e) { recHashRestorePending = false; }
      return;
    }
    const nextRoute = parsed.route;
    const leavingNotebook = currentRouteKey === 'notebook' && nextRoute !== 'notebook';
    changedToken++;
    closeModal();
    if (leavingNotebook) {
      const token = ++routeRefreshToken;
      try {
        const data = await loadCuotiData();
        const progress = loadProgress();
        const history = loadHistory();
        const lastResult = loadLastResult();
        const settings = loadSettings();
        if (token !== routeRefreshToken) return;
        if (parseHash().route === 'notebook') return;
        ctx.data = data;
        ctx.progress = progress;
        ctx.history = history;
        ctx.lastResult = lastResult;
        ctx.settings = settings;
        applyTheme(ctx.settings.theme, ctx.settings.reduceMotion, ctx.settings);
        rebuild();
      } catch (e) { /* 读取失败也照常回到 Studio，数据仍在 IndexedDB 里 */ }
    }
    renderRoute();
  }
  window.addEventListener('hashchange', handleHashChange);
  // 跨标签页：错题本（旧版应用）改题后经 BroadcastChannel 通知；Studio 自己的写入走 storage 事件
  let tabChannel = null;
  try { if (typeof BroadcastChannel === 'function') tabChannel = new BroadcastChannel('cuoti:tab301'); } catch (e) { tabChannel = null; }
  if (tabChannel) {
    tabChannel.onmessage = (ev) => {
      const d = ev.data || {};
      if (d.t === 'changed') { pendingTabRender = true; scheduleTabRefresh(260); }
    };
  }
  window.addEventListener('storage', (e) => {
    const key = e && e.key;
    if (!key) return;
    // 旧版错因库面板导入 XMind / 恢复备份后，工作台与错因分析跟着换库
    if (key === 'cuoti:ctree:v2' || key === 'cuoti:ctree:source:v1') {
      if (SOFT_RENDER_ROUTES.indexOf(currentRouteKey) >= 0 && !isSessionRoute(currentRouteKey) && canSoftRender() && !isSearchOpen()) {
        if (ctreeRefreshTimer) clearTimeout(ctreeRefreshTimer);
        ctreeRefreshTimer = setTimeout(() => {
          ctreeRefreshTimer = null;
          if (SOFT_RENDER_ROUTES.indexOf(currentRouteKey) >= 0 && !isSessionRoute(currentRouteKey) && canSoftRender() && !isSearchOpen()) {
            renderRoute({ keepScroll: true });
          }
        }, 140);
      }
      return;
    }
    if (key === 'cuoti:studio:profile:v1') {
      refreshAccountFooter();
      if (isSettingsOpen()) refreshSettingsSheet();
      else syncAccountPane();
      return;
    }
    if (key === 'cuoti:studio:accounts:v1' || key === 'cuoti:studio:account-active:v1') {
      refreshAccountFooter();
      if (isSettingsOpen()) refreshSettingsSheet();
      return;
    }
    if (key === SIDE_PREF_KEY || key === SIDE_MINI_KEY) {
      const mode = sideHiddenPref() ? 'hidden' : (sideMiniPref() ? 'mini' : 'expanded');
      if (typeof ctx.getSidebarMode === 'function' && ctx.getSidebarMode() !== mode) {
        ctx.setSidebarMode(mode, { silent: true });
        if (isSettingsOpen()) refreshSettingsSheet();
      }
      return;
    }
    if (key === 'cuoti:studio:settings:v1') {
      // 另一个标签页改了设置：所有设置（含主题、减少动态效果）即时同步，无需刷新
      const next = loadSettings();
      const cur = ctx.settings || loadSettings();
      const merged = Object.assign({}, cur);
      let changed = false;
      let backupChanged = false;
      // 以默认设置为唯一键清单：以后新增任何设置项都会自动纳入跨标签同步，不再漏掉通知/提醒等后加字段
      Object.keys(DEFAULT_SETTINGS).forEach((k) => {
        const same = k === 'shortcuts'
          ? !!next.shortcuts && !!cur.shortcuts && SHORTCUT_IDS.every((id) => next.shortcuts[id] === cur.shortcuts[id])
          : next[k] === cur[k];
        if (!same) {
          merged[k] = next[k];
          changed = true;
          if (k === 'backupMode' || k === 'backupInterval') backupChanged = true;
        }
      });
      if (changed) {
        ctx.applySettings(merged);
        // 另一个标签页切回自动备份/改了间隔：通知云同步调度立即重估，和本页里改设置一样即时生效
        if (backupChanged) {
          try { document.dispatchEvent(new CustomEvent('cuoti:backup-settings-changed')); } catch (e) { /* ignore */ }
        }
        if (currentRouteKey === 'settings') renderRoute({ keepScroll: true });
        if (isSettingsOpen()) refreshSettingsSheet();
        else refreshAfterExternalSettings();
      }
      return;
    }
    // 另一个标签页或旧版错题本切了界面语言：本页即时跟随，不要求刷新，也不回写存储
    if (key === 'cuoti:studio:lang:v1' || key === 'cuoti:lang') {
      if (syncLangFromStorage()) {
        if (isSettingsOpen()) refreshSettingsSheet();
        refreshSearchLang();
      }
      return;
    }
    // 进度 / 历史 / 交卷结果有变：数据联动刷新（进行中的断点由各标签页自己持有，不跟随）
    if (key.indexOf('cuoti:studio:') !== 0 || key === 'cuoti:studio:session:v1') return;
    pendingTabRender = true;
    scheduleTabRefresh(320);
  });
  // 搜索关闭后立即补上被搜索浮层挡住的跨标签设置/数据刷新
  // 数学训练 / 阅读训练交卷后广播：侧栏做题进度环与连续打卡立即刷新，无需等切页或刷新
  window.addEventListener('cuoti:study-record', () => {
    try { ctx.history = loadHistory(); } catch (e) { /* ignore */ }
    paintSideProgress();
  });
  window.addEventListener('cuoti:search-closed', () => {
    if (isSettingsOpen() || isSessionRoute(currentRouteKey)) return;
    if (pendingSettingsRefresh && currentRouteKey !== 'notebook' && canSoftRender()) {
      pendingSettingsRefresh = false;
      ctx.refreshAfterSettings();
    } else if (pendingTabRender) {
      scheduleTabRefresh(40);
    }
  });
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin) return;
    const d = e.data || {};
    if (d.type === 'cuoti:go') {
      const hash = typeof d.hash === 'string' && d.hash.indexOf('#/') === 0 ? d.hash : '#/home';
      if (location.hash === hash) renderRoute();
      else location.hash = hash;
    } else if (d.type === 'cuoti:theme' && currentRouteKey === 'notebook' &&
      (d.theme === 'light' || d.theme === 'dark' || d.theme === 'system')) {
      if (!ctx.settings || ctx.settings.theme !== d.theme) ctx.applySettings({ theme: d.theme });
    } else if (d.type === 'cuoti:changed' && currentRouteKey === 'notebook') {
      const token = ++changedToken;
      loadCuotiData().then((data) => {
        if (token !== changedToken || currentRouteKey !== 'notebook' || parseHash().route !== 'notebook') return;
        ctx.data = data;
        ctx.progress = loadProgress();
        ctx.history = loadHistory();
        rebuild();
        const meta = document.querySelector('[data-nb-meta]');
        if (meta) meta.textContent = notebookMetaText(data, currentNotebookMode());
      }).catch(() => {});
    }
  });
  if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onSystemTheme = () => {
      if (!ctx.settings || ctx.settings.theme !== 'system') return;
      applyTheme('system', ctx.settings.reduceMotion, ctx.settings);
    };
    if (mq.addEventListener) mq.addEventListener('change', onSystemTheme);
    else if (mq.addListener) mq.addListener(onSystemTheme);
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && pendingTabRender && !tabRefreshTimer) scheduleTabRefresh(150);
    if (!ctx.session) return;
    if (document.hidden) {
      if (currentRouteKey === 'drill/session') pauseSession(ctx.session);
    } else if (currentRouteKey === 'drill/session' && !ctx.session.runningSince) {
      resumeSession(ctx.session);
    }
  });
  window.addEventListener('pagehide', () => {
    if (ctx.session && isSessionRoute(currentRouteKey)) pauseSession(ctx.session);
  });
}

// 错题与图片都在本机（IndexedDB / localStorage）。申请持久存储后，浏览器在磁盘紧张时不会自动清掉三把刷的数据。
// 只是向浏览器「申请」，被拒绝也不影响任何功能，所以启动时静默发一次即可。
function requestPersistentStorage() {
  try {
    const S = navigator.storage;
    if (!S || typeof S.persist !== 'function') return;
    Promise.resolve(typeof S.persisted === 'function' ? S.persisted() : false).then((ok) => {
      if (!ok) return S.persist();
      return true;
    }).catch(() => { /* 被拒绝或不支持：不影响使用 */ });
  } catch (e) { /* ignore */ }
}

// ---------- boot ----------
// 旧版把主题 / 语言 / 减少动态效果存成「待生效队列」；升级后首次打开时把队列里的选择直接落成当前设置，
// 既不让用户之前选好的外观丢失，也不再把任何设置留到下次刷新。
function migrateLegacyUIQueue() {
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem('cuoti:studio:pending-ui:v1') || 'null'); } catch (e) { raw = null; }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    try {
      const cur = loadSettings();
      const patch = {};
      if (raw.theme === 'light' || raw.theme === 'dark' || raw.theme === 'system') patch.theme = raw.theme;
      if (typeof raw.reduceMotion === 'boolean') patch.reduceMotion = raw.reduceMotion;
      if (Object.keys(patch).length) saveSettings(Object.assign({}, cur, patch));
      if (raw.lang === 'zh' || raw.lang === 'en') {
        try {
          if (raw.lang === 'en') localStorage.setItem('cuoti:studio:lang:v1', 'en');
          else localStorage.removeItem('cuoti:studio:lang:v1');
          localStorage.setItem('cuoti:lang', raw.lang);
        } catch (e) { /* 隐私模式下忽略 */ }
      }
    } catch (e) { /* 队列损坏或存储不可用：直接丢弃，不影响启动 */ }
  }
  try { localStorage.removeItem('cuoti:studio:pending-ui:v1'); } catch (e) { /* ignore */ }
}

async function init() {
  const app = document.getElementById('app');
  // 自愈刷新带的 ?fresh= 只用于绕过旧缓存，启动后立刻从地址栏收干净
  try {
    const u = new URL(location.href);
    if (u.searchParams.has('fresh')) {
      u.searchParams.delete('fresh');
      history.replaceState(history.state, '', u.pathname + u.search + u.hash);
    }
  } catch (e) { /* ignore */ }
  try { sessionStorage.removeItem('cuoti:studio:heal-at:v1'); } catch (e) { /* ignore */ }
  app.innerHTML = '<div class="studio-boot"><div class="boot-mark">刷</div><b>正在打开三把刷…</b><span>读取本机错题、数学训练题库与学习记录</span></div>';
  try {
    // 旧版遗留的 cuoti:studio:ui:v1（侧栏折叠/旧主题镜像）已无读取方，启动时顺手清掉，别占本机存储
    try { localStorage.removeItem('cuoti:studio:ui:v1'); } catch (e) { /* 隐私模式下忽略 */ }
    // 旧版待生效的外观选择直接落成当前设置并清空队列
    migrateLegacyUIQueue();
    // 刚打开页面（新标签页 / 新会话）一律落到首页；仅刷新或站内返回时保留当前路由
    ensureLaunchHome();
    ctx.data = await loadCuotiData();
    ctx.progress = loadProgress();
    ctx.settings = loadSettings();
    ctx.history = loadHistory();
    ctx.lastResult = loadLastResult();
    applyTheme(ctx.settings.theme, ctx.settings.reduceMotion, ctx.settings);
    rebuild();
    startI18n();
    mountShell();
    updateLangLabels();
    localizeNow();
    globalHandlers();
    initNotifications(ctx);
    window.__STUDIO_OK = true;
    requestPersistentStorage();
    renderRoute();
  } catch (err) {
    console.error('[studio] boot failed', err);
    app.innerHTML = '<div class="studio-boot" data-boot-failed="1"><div class="boot-mark">!</div><b>三把刷启动失败</b><span>' + String(err && err.message || err) + '</span>' +
      '<div class="row" style="margin-top:12px"><button class="btn primary" onclick="location.reload()">重新加载</button>' +
      '<a class="btn" href="/3brash/">回到三把刷首页</a></div></div>';
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();