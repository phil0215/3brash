// 三把刷 · 全局搜索：功能、设置、说明/公式、错题、题目、错题本、单词、错因库、专项训练与数学训练题库
import { icon } from '../icons.js';
import { escapeHtml } from '../store.js';
import { getLang, translateText, translateTree } from '../i18n.js';
import { openModal } from '../ui.js';
import { buildMathCauseStats } from '../mathcauses.js';
import { openReadingSpecialModal } from '../reading.js';
import { loadReadingBank, categoryInfo } from '../readingBank.js';
import { REFERENCE_SECTIONS, openReferenceModal } from './question.js';

const RECENT_KEY = 'cuoti:studio:search-recent:v1';
const CJK_RE = /[\u3400-\u9fff]/;
const MAX_RECENT = 6;
const GROUP_ORDER = ['features', 'settings', 'guides', 'cards', 'vocab', 'docs', 'causes', 'training', 'reading', 'sat', 'satq'];
const GROUP_LABEL = {
  features: ['功能', 'Features'],
  settings: ['学习设置', 'Study Settings'],
  guides: ['说明与公式', 'Guides & Formulas'],
  cards: ['错题与题目', 'Mistakes & Questions'],
  vocab: ['单词', 'Words'],
  docs: ['错题本', 'Notebooks'],
  causes: ['错因库', 'Cause Library'],
  training: ['专项训练', 'Focused Practice'],
  reading: ['阅读题库', 'Reading Bank'],
  sat: ['数学训练', 'Math Training'],
  satq: ['数学训练题目', 'Math Training Questions']
};
const GROUP_LIMIT = { features: 8, settings: 8, guides: 8, cards: 12, vocab: 10, docs: 6, causes: 8, training: 8, reading: 8, sat: 8, satq: 6 };

let layer = null;
let ctxRef = null;
let listEl = null;
let inputEl = null;
let clearBtn = null;
let closeBtn = null;
let flatRows = [];
let activeIndex = 0;
let closing = false;
let closeTimer = null;
let composing = false;
let savedFocus = null;
let scrollLock = null;
let keyHandler = null;

let baseEntries = [];
let satState = 'idle'; // idle | loading | ready | error
let satTopics = null;
let satPapers = null;
let satQuestions = null;
let readingState = 'idle'; // idle | loading | ready | error
let readingIndex = null;
let vocabState = 'idle'; // idle | loading | ready | error（刷词词库 1,658 词，按需载入）
let vocabIndex = null;
let vocabRetry = 0;

function isEn() { return getLang() === 'en'; }
function L(zh, en) { return isEn() ? en : zh; }
function norm(s) {
  return String(s == null ? '' : s).normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}
// 中文连写查询（如“公式速查”“数学公式”）不靠空格分词：精确子串不命中时，按汉字先后顺序宽松匹配。
// 只对 3 个字符以上的纯中文串生效，不改变英文/单词与已能精确命中查询的行为。
function tokenMatch(hay, token, relaxed) {
  const t = norm(token);
  if (!t) return true;
  const h = String(hay || '');
  if (h.indexOf(t) >= 0) return true;
  if (!relaxed) return false;
  if (t.length < 3 || /[a-z0-9]/i.test(t)) return false;
  const chars = t.match(/[\u3400-\u9fff]/g) || [];
  if (chars.length < 2) return false;
  const onlyCjk = h.replace(/[^\u3400-\u9fff]/g, '');
  let pos = 0;
  for (let i = 0; i < chars.length; i++) {
    const at = onlyCjk.indexOf(chars[i], pos);
    if (at < 0) return false;
    pos = at + 1;
  }
  return true;
}
function stripTags(html) {
  if (!html) return '';
  const raw = String(html);
  if (typeof document === 'undefined') return raw.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  const d = document.createElement('div');
  // 块级元素与换行之间补空格，避免题干里的公式与下一段英文粘成 bIn / bThe
  d.innerHTML = raw
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(p|div|li|tr|td|th|h[1-6]|section|article)>/gi, '$& ');
  return (d.textContent || '').replace(/\s+/g, ' ').trim();
}
function stripEntities(s) {
  return String(s || '').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ');
}
function clip(s, n) {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t;
}
function safeTitleEn(s, fallback) {
  const t = translateText(s);
  return t && (!CJK_RE.test(t) || !CJK_RE.test(s)) ? t : (fallback || t || s);
}
function normalizeReasons(reasons) {
  if (!Array.isArray(reasons)) return '';
  return reasons.map((r) => String(r == null ? '' : r).replace(/[|\u001f]/g, ' ')).join(' · ');
}
function readRecent() {
  try {
    const arr = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string' && x.trim()).slice(0, MAX_RECENT) : [];
  } catch (e) { return []; }
}
function rememberQuery(q) {
  const s = String(q || '').trim();
  if (!s) return;
  try {
    const next = [s].concat(readRecent().filter((x) => norm(x) !== norm(s))).slice(0, MAX_RECENT);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch (e) { /* ignore */ }
}

// ---------- 静态索引：功能 / 设置 / 说明与公式 ----------
function featureEntries() {
  const e = (title, titleEn, desc, descEn, ic, action, keywords, weight) => {
    const kw = (keywords || []).concat(['功能', 'feature', 'features']);
    return {
      group: 'features', icon: ic, title, titleEn, desc, descEn,
      keywords: kw, action, weight: weight || 10,
      hay: norm([title, titleEn, desc, descEn].concat(kw).join(' '))
    };
  };
  return [
    e('首页', 'Home', '学习总览、今日任务与快捷入口', 'Study overview, today’s plan and quick actions', 'home', { type: 'route', hash: '#/home' }, ['工作台', '主页', '概览', 'dashboard', 'home'], 12),
    e('刷词', 'Vocabulary', '三套词库 1,658 词：托福词汇、机经核心、SAT800', 'Three decks, 1,658 words: TOEFL Vocabulary, Exam Core and SAT800', 'book', { type: 'route', hash: '#/vocab' }, ['词汇', '单词', '背单词', '词库', '单词闯关', 'sat 词汇', 'vocab', 'vocabulary', 'word', 'words'], 12),
    e('词库浏览', 'Word Library', '浏览与查词：托福词汇、机经核心、SAT800 三套词库共 1,658 词', 'Browse and look up words in the TOEFL Vocabulary, Exam Core and SAT800 decks (1,658 words)', 'book', { type: 'route', hash: '#/vocab?view=library' }, ['词库浏览', '词库', '查词', '单词表', '单词列表', '托福词汇', '托福', 'toefl', '机经核心', 'sat800', 'library', 'word list', 'browse'], 11),
    e('阅读训练', 'Reading Practice', '略读、语法、专项与整篇阅读混合训练', 'Skim, grammar, focus and mixed full-passage reading practice', 'read', { type: 'route', hash: '#/reading' }, ['阅读训练', '阅读', 'reading', 'practice'], 12),
    e('数学训练', 'Math Training', '1,245 道题 · 27 个专项 · 4 套单元卷 · 全真模考', '1,245 questions · 27 topics · 4 unit papers · full mock', 'sigma', { type: 'route', hash: '#/sat' }, ['sat', 'math', '数学', '代数', '几何', 'algebra', 'geometry'], 12),
    e('全真模考', 'Full Mock', '44 题 · 2 模块 × 35 分钟，答完立即判分', '44 questions · 2 modules × 35 min · instant scoring', 'clock', { type: 'route', hash: '#/sat/practice?paper=mock' }, ['模考', '模考卷', '全真', 'mock', 'exam', 'paper'], 11),
    e('数学训练错题回顾', 'Math Training Mistake Review', '重做答错或未作答的数学训练题目', 'Redo Math Training questions you missed or left blank', 'xCircle', { type: 'route', hash: '#/sat/practice?wrong=1' }, ['sat 错题', '错题回顾', 'review', 'wrong'], 10),
    e('数学错题本', 'Math Notebook', '录入、编辑与整理数学错题', 'Add, edit and organize math mistakes', 'wrongBook', { type: 'route', hash: '#/notebook?mode=math' }, ['数学', '错题本', 'notebook', 'math'], 12),
    e('阅读错题本', 'Reading Notebook', '录入、编辑与整理阅读错题，查看题目里记录的单词', 'Add, edit and organize reading mistakes; review words saved in each question', 'wrongBook', { type: 'route', hash: '#/notebook?mode=read' }, ['阅读', '错题本', 'notebook', 'reading', '单词', '单词本', '词汇', 'vocab'], 12),
    e('总仓库', 'All Notebooks', '查看并编辑数学与阅读的全部错题本', 'View and edit all math and reading notebooks in one place', 'layers', { type: 'route', hash: '#/warehouse' }, ['总仓库', '仓库', '全部错题本', '所有错题本', '全部文件', 'all notebooks', 'vault', 'warehouse'], 11),
    e('录错题 · 录讲解', 'Record Mistake · Record Explanation', '边写边讲，录制可保存、可回看的讲解视频', 'Write and explain on screen, record a saved video walkthrough', 'video', { type: 'route', hash: '#/notebook?tab=record' }, ['录题', '录错题', '录视频', '视频', '讲解', 'record', 'video'], 11),
    e('数学错因库', 'Math Cause Library', '数学专属错因库，支持 XMind 文件导入', 'Math-only cause library with XMind import', 'tag', { type: 'route', hash: '#/notebook?mode=math&causes=1' }, ['错因', '错因库', 'xmind', '导入', 'cause', 'library'], 11),
    e('错题训练', 'Mistake Practice', '分数学与阅读两部分，按板块重做错题', 'Math and reading practice by board', 'drill', { type: 'route', hash: '#/drill' }, ['训练', '练习', '刷题', 'practice', 'drill'], 11),
    e('专项训练', 'Focused Practice', '按错因、考点、题型与掌握度集中练习', 'Practice by cause, topic, type and mastery', 'special', { type: 'route', hash: '#/special' }, ['专项', '专项训练', 'focus', 'special'], 10),
    e('阅读专项训练', 'Reading Focused Practice', '略读、语法、词汇、细节与综合阅读训练', 'Skim, grammar, vocabulary, evidence and mixed reading', 'focus', { type: 'readingSpecial' }, ['阅读', '略读', '语法', '词汇', '细节', 'reading', 'skim', 'grammar', 'vocab', 'evidence'], 10),
    e('错题分析', 'Mistake Analytics', '错题分布、每日平均曲线、题型与错因统计', 'Mistake breakdown, daily average trend, question types and causes', 'chart', { type: 'route', hash: '#/analytics' }, ['分析', '数据', '统计', '曲线', '比例', 'analytics', 'stats', 'chart'], 10),
    e('复习计划', 'Review Plan', '按间隔复习安排今天该做的题', 'Spaced review plan for what to do today', 'calendar', { type: 'route', hash: '#/plan' }, ['计划', '复习', '间隔', 'plan', 'schedule', 'review'], 10),
    e('错题资料库', 'Mistake Library', '搜索、筛选与查看全部错题', 'Search, filter and browse all mistakes', 'library', { type: 'route', hash: '#/library' }, ['资料库', '错题库', 'library', 'browse'], 10),
    e('公式参考', 'Formula Sheet', '代数、几何、统计概率与阅读答题策略速查', 'Algebra, geometry, stats, probability and reading strategy reference', 'formula', { type: 'formulaAll' }, ['公式', '速查', 'formula', 'reference'], 9),
    e('账户与头像', 'Account & Avatar', '修改头像、昵称与本机账号', 'Change avatar, display name and local accounts', 'user', { type: 'account' }, ['账户', '头像', '昵称', '个人资料', '本机账号', '切换账号', '退出登录', 'account', 'profile', 'avatar', 'nickname', 'logout'], 9),
    e('学习设置', 'Study Settings', '通用、外观、个性化、账户安全、云端备份、训练、数据、快捷键与关于', 'General, appearance, personalization, account security, cloud backup, practice, data, shortcuts and about', 'settings', { type: 'settings' }, ['设置', '选项', 'settings', 'preferences'], 10)
  ];
}

function settingsEntries(ctx) {
  const s = ctx.settings || {};
  const mode = typeof ctx.getSidebarMode === 'function' ? ctx.getSidebarMode() : 'expanded';
  const delay = Number(s.autoNextDelay) || 500;
  const range = Number(s.analyticsRange) || 30;
  const theme = s.theme || 'light';
  const lang = getLang();
  const ent = (title, titleEn, desc, descEn, cat, focusKey, keywords, weight) => ({
    group: 'settings', icon: 'settings', title, titleEn, desc, descEn, keywords,
    action: { type: 'settings', cat, focusKey: focusKey || null }, weight: weight || 8,
    hay: norm([title, titleEn, desc, descEn].concat(keywords || []).join(' '))
  });
  return [
    ent('主题', 'Theme', '浅色、深色或跟随系统，选择后立即切换', 'Light, dark or follow system, switches instantly', 'appearance', 'theme:' + theme, ['外观', '深色', '浅色', '即时', 'theme', 'dark', 'light'], 8),
    ent('语言', 'Language', '简体中文、繁體中文、English、Español 等多语言，选择后立即生效', '简体中文, 繁體中文, English, Español and more, switches instantly', 'general', 'lang-picker', ['中文', '英文', '繁体', '多语言', '翻译', '即时', 'language', 'english', 'espanol'], 8),
    ent('减少动态效果', 'Reduce Motion', '关闭侧栏、面板与页面动效，开关立即生效', 'Turn off sidebar, sheet and page animations, applies instantly', 'general', 'tog:reduceMotion', ['动画', '动效', '即时', 'motion', 'animation'], 7),
    ent('题目字号', 'Question Font Size', '做题页题目文字大小（错题训练 / 阅读 / 数学 / 刷词）', 'Question text size in Mistake Practice, Reading, Math and Vocab', 'appearance', 'font:' + Number(s.fontScale || 1), ['字体', '字号', 'font', 'size'], 7),
    ent('侧栏显示', 'Sidebar Display', '展开、仅图标或隐藏侧栏', 'Expanded, icons only or hidden', 'appearance', 'side:' + mode, ['侧边栏', '折叠', '最小化', 'sidebar', 'expand', 'mini'], 7),
    ent('侧栏待复习角标', 'Sidebar Due Badge', '显示或隐藏「错题训练」旁的待复习数量', 'Show or hide the due count beside Mistake Practice', 'appearance', 'tog:showNavBadge', ['角标', '徽标', 'badge', 'due', 'count'], 6),
    ent('账户管理', 'Account Management', '一个设备添加多个账户、切换本机账号', 'Add multiple accounts on one device and switch local profiles', 'account', null, ['账户', '账户管理', '添加账户', '本机账号', 'account', 'management'], 8),
    ent('个人资料', 'Personal Profile', '编辑名字、头像与个人 ID', 'Edit your name, avatar and personal ID', 'profile', null, ['资料', '个人资料', '头像', '昵称', '名字', '个人ID', 'ID', 'profile', 'name', 'avatar', 'personal id'], 8),
    ent('账户安全', 'Account Security', '查看绑定邮箱与手机、修改密码、开启账户安全加强、立即同步或退出云账户', 'View linked email and phone, change password, turn on security boost, sync now or sign out', 'security', null, ['安全', '账户安全', '密码', '修改密码', '二次验证', '安全加强', '绑定邮箱', '绑定手机', '验证码', '退出云账户', 'security', 'password', 'change password', '2fa', 'boost', 'linked email', 'linked phone', 'sign out'], 9),
    ent('每日目标', 'Daily Goal', '每天计划完成的刷题数量', 'Number of questions planned each day', 'practice', 'sel:dailyGoal', ['目标', '每天', 'goal', 'daily'], 8),
    ent('单次题量', 'Session Size', '错题训练每场抽多少道题', 'Questions per mistake practice session', 'practice', 'sel:sessionSize', ['题量', '数量', 'session', 'size'], 7),
    ent('打开错题本时直接进入上次那一本', 'Open Last Notebook Directly', '开启后点击学科错题本直接进入上次打开的那一本；关闭则先显示错题本列表', 'Open the last notebook you used directly; turn off to show the notebook list first', 'general', 'tog:openLastNotebook', ['错题本', '上次', '直达', '列表', 'notebook', 'last', 'open'], 6),
    ent('新建错题的解法默认排列', 'Default Solution Layout', '新建错题的解法默认上下栏或左右栏，只影响之后新建的错题', 'Default layout for new mistakes\u2019 solutions: stacked or side by side; only affects new mistakes', 'general', 'solDir:' + (s.notebookSolDir === 'row' ? 'row' : 'col'), ['错题本', '解法', '解析', '排列', '布局', '上下栏', '左右栏', 'layout', 'solution'], 6),
    ent('打乱题目顺序', 'Shuffle Questions', '阅读与数学训练专项/回顾随机打乱；试卷保持原序', 'Shuffle reading and Math Training focus/review sessions; papers keep their order', 'practice', 'tog:shuffle', ['随机', '顺序', 'shuffle', 'random'], 7),
    ent('显示计时器', 'Show Timer', '做题时显示本场用时（错题训练、数学训练与阅读训练）', 'Show elapsed time during practice (Mistake Practice, Math Training and Reading Practice)', 'practice', 'tog:showTimer', ['计时', '时间', 'timer', 'clock'], 7),
    ent('答对自动下一题', 'Auto-advance When Correct', '仅自动判对的题自动进入下一题', 'Advance automatically only when the answer is auto-graded correct', 'practice', 'tog:autoNext', ['自动', '下一题', 'auto', 'next'], 7),
    ent('自动切题等待', 'Auto-advance Delay', '开启自动下一题时的停留时间：0.3 / 0.5 / 1 秒', 'Delay before auto-advancing: 0.3, 0.5 or 1 second', 'practice', 'delay:' + delay, ['自动切题', '等待', 'delay', 'auto'], 6),
    ent('键盘快捷键', 'Keyboard Shortcuts', '做题时启用键盘快捷键', 'Enable keyboard shortcuts during practice', 'general', 'tog:keyboard', ['快捷键', '键盘', 'keyboard', 'shortcut'], 7),
    ent('首页显示连续打卡', 'Show Streak on Home', '在首页显示连续学习天数', 'Show your study streak on the dashboard', 'overview', 'tog:showHomeStreak', ['连续', '打卡', 'streak', 'home'], 6),
    ent('显示上一场成绩', 'Show Last Result', '在训练页顶部显示上一场成绩', 'Show last session result at the top of Mistake Practice', 'overview', 'tog:showLastResult', ['成绩', '结果', 'result', 'last'], 6),
    ent('错题分析时间范围', 'Analytics Range', '错题分析统计近 7 / 30 / 90 天', 'Analytics range: last 7, 30 or 90 days', 'overview', 'range:' + range, ['分析', '范围', '时间', 'analytics', 'range'], 6),
    ent('主题色', 'Accent Color', '个性化选择靛蓝、青绿、玫红、琥珀、紫罗或石墨主题色', 'Personalize with indigo, teal, rose, amber, violet or slate accent colors', 'personalize', 'accent:' + (s.accentColor || 'indigo'), ['颜色', '配色', '主题色', '个性化', 'accent', 'color'], 7),
    ent('圆角风格', 'Corner Style', '标准、圆润或利落的卡片与弹窗圆角', 'Standard, soft or sharp corners for cards and dialogs', 'personalize', 'corner:' + (s.cornerStyle || 'standard'), ['圆角', '风格', '个性化', 'corner', 'radius'], 6),
    ent('界面密度', 'Interface Density', '舒适或紧凑留白，一屏显示更多内容', 'Comfortable or compact spacing to fit more on screen', 'personalize', 'density:' + (s.uiDensity === 'compact' ? 'compact' : 'comfortable'), ['密度', '紧凑', '留白', '个性化', 'density', 'compact'], 6),
    ent('界面字体', 'Interface Font', '默认无衬线或衬线（宋体风格）字体', 'Default sans-serif or serif interface font', 'personalize', 'fontStyle:' + (s.fontStyle === 'serif' ? 'serif' : 'system'), ['字体', '衬线', '宋体', '个性化', 'font', 'serif'], 6),
    ent('备份方式', 'Backup Mode', '自动备份或手动备份；自动按设定间隔备份到云端，手动只在点击时上传', 'Automatic or manual backup; auto uploads on your interval, manual only on demand', 'backup', 'backupMode:' + (s.backupMode === 'manual' ? 'manual' : 'auto'), ['备份', '自动备份', '手动备份', '云端', 'backup', 'auto', 'manual'], 9),
    ent('自动备份间隔', 'Auto Backup Interval', '每隔几分钟、几小时或几天自动把完整数据备份到云端', 'Automatically back up full data every chosen minutes, hours or days', 'backup', 'sel:backupInterval', ['备份间隔', '频率', '几分钟', '几小时', '几天', 'backup', 'interval'], 9),
    ent('同步', 'Sync', '只上传本机有、云端没有的内容，不改动云端已有内容', 'Upload local items missing from the cloud without touching existing cloud data', 'backup', 'backup:now', ['立即备份', '备份', '上传', '云端备份', '同步', 'backup', 'sync', 'now', 'cloud'], 9),
    ent('恢复', 'Restore', '把云端有、本机没有的内容下载补进本机，不删除本机已有内容', 'Download cloud items missing locally without deleting existing local data', 'backup', 'backup:pull', ['恢复', '云端恢复', '下载', '合并', 'restore', 'pull', 'backup'], 9),
    ent('导出', 'Export', '导出错题本题目与图片、文件夹、错因库、练习进度、历史与设置', 'Export notebooks, images, folders, causes, practice progress, history and settings', 'data', 'act:export', ['备份', '导出', '导出完整备份', '完整备份', 'backup', 'export', 'studio'], 9),
    ent('导入', 'Import', '从完整备份或错题本备份合并导入，本机已有的错题不覆盖、不删除', 'Merge from a full or notebook backup; existing notebooks are never overwritten or deleted', 'data', null, ['备份', '导入', '导入备份', '合并', 'import', 'restore', 'backup', 'studio'], 9),
    ent('清除断点练习', 'Clear Saved Checkpoints', '丢弃错题训练、数学训练与阅读训练里未提交的断点练习', 'Discard unfinished checkpoints from Mistake Practice, Math Training and Reading Practice', 'data', 'act:session', ['断点', '清除', '练习', 'session', 'checkpoint', 'clear'], 6),
    ent('清空练习记录', 'Clear Practice History', '清空错题、数学、阅读与刷词的练习历史和上一场成绩，保留掌握进度', 'Clear mistake, math, reading and vocabulary history and last results; mastery progress is kept', 'data', 'act:history', ['历史', '记录', '清空', 'history', 'clear'], 6),
    ent('重置全部复习进度', 'Reset All Review Progress', '清空错题掌握状态、复习间隔、全部历史、错题回顾与断点练习', 'Clear mastery, review intervals, all history, wrong-question review and saved checkpoints', 'data', 'act:progress', ['重置', '进度', '复习', 'reset', 'progress'], 6),
    ent('恢复默认设置', 'Restore Default Settings', '把学习设置恢复为初始值', 'Restore study settings to their defaults', 'data', 'act:defaults', ['默认', '恢复', 'reset', 'defaults'], 6),
    ent('快捷键', 'Keyboard Shortcuts', '查看并修改上一题、下一题、提交、标记等快捷键', 'View and customize previous, next, submit, mark and other shortcut keys', 'shortcuts', 'sc:prev', ['快捷键', '按键', 'shortcut', 'keys'], 8),
    ent('关于三把刷', 'About Sanbashua', '版本信息与快捷入口', 'Version information and quick links', 'about', null, ['关于', '版本', 'about', 'version'], 5)
  ];
}

function guideEntries() {
  const out = [];
  out.push({
    group: 'guides', icon: 'calendar', title: '复习规则', titleEn: 'Review Rules',
    desc: '未练习优先 · 做对拉长间隔 · 又错了回到明日 · 断点自动保存',
    descEn: 'New first · correct answers extend intervals · wrong again returns tomorrow · drafts auto-saved',
    fields: isEn() ? [
      { label: 'New first', labelEn: 'New first', text: 'New mistakes enter today’s queue immediately.' },
      { label: 'Correct extends intervals', labelEn: 'Correct extends intervals', text: 'After consecutive correct answers, review after 1, 3, 7, 14, 30, 60 and 120 days.' },
      { label: 'Wrong again → tomorrow', labelEn: 'Wrong again → tomorrow', text: 'An incorrect answer or “Don’t know” marks it “Wrong again” and resets the streak.' },
      { label: 'Drafts auto-saved', labelEn: 'Drafts auto-saved', text: 'Unfinished sessions stay paused so you can resume later, or clear them in Settings.' }
    ] : [
      { label: '未练习优先', labelEn: 'New first', text: '新错题立即进入今日队列。' },
      { label: '做对拉长间隔', labelEn: 'Correct extends intervals', text: '连续答对：1、3、7、14、30、60、120 天后复习。' },
      { label: '又错了回到明日', labelEn: 'Wrong again → tomorrow', text: '答错或「不会」标记为「又错了」，连续答对次数归零。' },
      { label: '断点自动保存', labelEn: 'Drafts auto-saved', text: '未交卷的练习会留在断点，下次打开可接着做，也可在设置中清除。' }
    ],
    action: {
      type: 'info', title: isEn() ? 'Review Rules' : '复习规则',
      html: isEn()
        ? '<div class="st-search-guide"><h4>Review Rules</h4><ol><li><b>New first:</b> new mistakes enter today’s queue immediately.</li><li><b>Correct answers extend intervals:</b> after consecutive correct answers, review after 1, 3, 7, 14, 30, 60 and 120 days.</li><li><b>Wrong again → tomorrow:</b> an incorrect answer or “Don’t know” marks it “Wrong again” and resets the streak.</li><li><b>Drafts auto-saved:</b> unfinished sessions stay paused so you can resume later, or clear them in Settings.</li></ol></div>'
        : '<div class="st-search-guide"><h4>复习规则</h4><ol><li><b>未练习优先：</b>新错题立即进入今日队列。</li><li><b>做对拉长间隔：</b>连续答对后，按 1、3、7、14、30、60、120 天复习。</li><li><b>又错了回到明日：</b>答错或选「不会」会标记为「又错了」，连续答对次数归零。</li><li><b>断点自动保存：</b>未交卷的练习会留在断点，下次打开可接着做，也可在设置中清除。</li></ol></div>'
    },
    keywords: ['复习', '规则', '间隔', '遗忘', '打卡', 'review', 'rules', 'interval', 'spaced', 'schedule'], weight: 10,
    hay: norm('复习规则 review rules 未练习优先 做对拉长间隔 又错了回到明日 断点自动保存 间隔 遗忘 复习 规则 review rules interval spaced new first correct extends tomorrow drafts auto-saved resume paused')
  });
  out.push({
    group: 'guides', icon: 'info', title: '使用帮助与搜索说明', titleEn: 'Help & Search Guide',
    desc: '功能、设置、错题、题目、错题本、单词与刷词词库、解析与条款都能搜，数学训练题目可直达',
    descEn: 'Search features, settings, mistakes, questions, notebooks, words and the 1,658-word vocabulary bank, explanations and terms; jump straight to Math Training questions',
    fields: isEn() ? [
      { label: 'Search scope', labelEn: 'Search scope', text: 'Features, study settings, mistakes, reading and Math Training questions, notebooks, the vocabulary bank (1,658 words), causes, study boards, guides, terms and formulas.' },
      { label: 'How to search', labelEn: 'How to search', text: 'Type a stem, choice, formula, knowledge point, question ID or keyword. Use arrow keys to choose, Enter to open and Esc to close.' },
      { label: 'Math Training questions', labelEn: 'Math Training questions', text: 'Matching Math Training questions open directly in exam mode at the exact question.' }
    ] : [
      { label: '搜索范围', labelEn: 'Search scope', text: '功能页面、学习设置、错题、阅读与数学训练题目、错题本、刷词词库（1,658 词）、错因、训练板块、说明条款与公式。' },
      { label: '怎么搜', labelEn: 'How to search', text: '输入题干、选项、公式、知识点、题号或关键词；↑↓ 选择，Enter 打开，Esc 关闭。' },
      { label: '数学训练题目直达', labelEn: 'Math Training questions', text: '命中的数学训练题目会直接进入考场模式并定位到那一题。' }
    ],
    action: {
      type: 'info', title: isEn() ? 'Help & Search Guide' : '使用帮助与搜索说明',
      html: isEn()
        ? '<div class="st-search-guide"><h4>Help &amp; Search Guide</h4><ul><li><b>What you can search:</b> features, study settings, mistakes, reading and Math Training questions, notebooks, the vocabulary bank (1,658 words), causes, study boards, guides, terms and formulas.</li><li><b>How to search:</b> type a stem, choice, formula, knowledge point, question ID or keyword. Use ↑↓ to choose, Enter to open, Esc to close.</li><li><b>Words:</b> search an English word or its Chinese meaning (e.g. reveal / 揭示) to jump straight to it in the vocabulary bank; search “words” or “wordbook” to find vocabulary saved in reading mistakes.</li><li><b>Explanations:</b> search “explanation” or “solution” to find formula notes and explanations; SAT hints and reading explanations are indexed with their questions.</li><li><b>Math Training questions:</b> matching Math Training questions open directly in exam mode at that exact question.</li></ul></div>'
        : '<div class="st-search-guide"><h4>使用帮助与搜索说明</h4><ul><li><b>可以搜什么：</b>功能页面、学习设置、错题、阅读与数学训练题目、错题本、刷词词库（1,658 词）、错因、训练板块、说明条款与公式。</li><li><b>怎么搜：</b>输入题干、选项、公式、知识点、题号或关键词；↑↓ 选择，Enter 打开，Esc 关闭。</li><li><b>单词与刷词：</b>直接搜英文原词或中文词义（如 reveal、揭示）可直达刷词词库里对应的单词；搜「单词」或「单词本」可以找到阅读错题里记录的词汇。</li><li><b>解释与解析：</b>搜「解析」或「解释」可以找到公式说明与题目解析，SAT 解析提示与阅读解析随题目一起检索。</li><li><b>数学训练题目直达：</b>命中的数学训练题会直接打开考场模式并定位到该题。</li></ul></div>'
    },
    keywords: ['使用帮助', '帮助', '搜索说明', '功能总览', '功能', '怎么用', '解释', '解析', '答案', '单词本', '刷词', '词库', 'help', 'guide', 'search help', 'features', 'how to', 'explanation', 'solution', 'wordbook', 'vocab', 'vocabulary'],
    weight: 12,
    hay: norm('使用帮助与搜索说明 help search guide 功能总览 功能 帮助 怎么用 搜索范围 解释 解析 答案 单词 单词本 刷词 词库 刷词词库 错题 题目 错题本 学习设置 公式 条款 说明 search scope features settings mistakes questions notebooks words vocabulary explanations terms formulas')
  });
  out.push({
    group: 'guides', icon: 'download', title: '备份与恢复', titleEn: 'Backup & Restore',
    desc: '导出练习进度、记录与设置；导入备份可恢复，不含错题本题目与图片',
    descEn: 'Export progress, history and settings; import to restore — notebook questions and images are not included',
    fields: [{ label: '内容', labelEn: 'Contents', text: isEn() ? 'Settings → Data exports progress, history and settings as a JSON file, and imports it back. Notebook questions and images are not included.' : '在「设置 → 数据」中可导出练习进度、记录与设置，导入备份即可恢复；备份不含错题本题目与图片。' }],
    action: {
      type: 'info', title: isEn() ? 'Backup & Restore' : '备份与恢复',
      html: isEn()
        ? '<div class="st-search-guide"><h4>Backup &amp; Restore</h4><p>Open Settings → Data to export progress, history and settings as a JSON file, or import a backup to restore them.</p><p>Notebook questions and images are not included; importing replaces current progress and clears any paused session.</p></div>'
        : '<div class="st-search-guide"><h4>备份与恢复</h4><p>在「设置 → 数据」中导出练习进度、记录与设置，或导入备份恢复。备份不含错题本题目与图片；导入会覆盖当前进度并清除未完成的断点练习。</p></div>'
    },
    keywords: ['备份', '恢复', '导出', '导入', '数据', 'backup', 'restore', 'export', 'import', 'data', 'settings'], weight: 8,
    hay: norm('备份与恢复 backup restore 导出 导入 进度 记录 设置 不含 错题本题目 图片 export import progress history settings data')
  });
  out.push({
    group: 'guides', icon: 'info', title: '数学训练题库来源与使用说明', titleEn: 'Math Training Question Bank Source & Terms',
    desc: '题目、选项与图形数据整理自公开的 SAT-Math 备考资料，仅供个人备考使用；与 College Board 无隶属或授权关系。',
    descEn: 'Questions, options and figures are compiled from publicly available SAT-Math prep materials, for personal study only; not affiliated with or endorsed by College Board.',
    fields: [{ label: '条款', labelEn: 'Terms', text: isEn() ? 'For personal study only; not affiliated with or endorsed by College Board.' : '仅供个人备考使用；与 College Board 无隶属或授权关系。' }],
    action: {
      type: 'info', title: isEn() ? 'Math Training Question Bank Source & Terms' : '数学训练题库来源与使用说明',
      html: isEn()
        ? '<div class="st-search-guide"><h4>Math Training Question Bank Source &amp; Terms</h4><p>Questions, options and figures are compiled from publicly available SAT-Math prep materials, for personal study only; not affiliated with or endorsed by College Board.</p></div>'
        : '<div class="st-search-guide"><h4>数学训练题库来源与使用说明</h4><p>题目、选项与图形数据整理自公开的 SAT-Math 备考资料，仅供个人备考使用；与 College Board 无隶属或授权关系。</p></div>'
    },
    keywords: ['sat', '题库', '来源', '声明', '条款', '说明', 'source', 'terms', 'disclaimer', 'college board'], weight: 9,
    hay: norm('数学训练题库来源与使用说明 source terms disclaimer 题目 选项 图形 公开 备考 资料 SAT-Math 个人 备考 College Board 条款 声明 说明')
  });
  out.push({
    group: 'guides', icon: 'calculator', title: '考试工具与考场规则', titleEn: 'Test Tools & Exam Rules',
    desc: '计算器 · 计时器 · Reference · 草稿 · 标注 · 答题卡 · 标记与排除',
    descEn: 'Calculator · timer · Reference · scratch · annotations · answer sheet · flags & elimination',
    fields: isEn() ? [
      { label: 'Calculator', labelEn: 'Calculator', text: 'Built-in calculator with arithmetic, parentheses, powers, roots, trig, logs and percent; keyboard input works.' },
      { label: 'Timer', labelEn: 'Timer', text: 'Shows the remaining time for the current module; toggle it live in Settings → Practice.' },
      { label: 'Reference', labelEn: 'Reference', text: 'Opens the formula sheet for algebra, geometry, statistics and probability.' },
      { label: 'Scratch', labelEn: 'Scratch', text: 'Handwriting canvas saved per question, kept when switching questions.' },
      { label: 'Annotations', labelEn: 'Annotations', text: 'Select question or choice text to highlight it or add notes; open Annotations to review or remove them.' },
      { label: 'Answer sheet', labelEn: 'Answer sheet', text: 'Shows answered, current and flagged questions; paper mode only jumps within the current module.' },
      { label: 'Flags & elimination', labelEn: 'Flags & elimination', text: 'Flag questions to revisit, and cross out choices with the slash button.' }
    ] : [
      { label: '计算器', labelEn: 'Calculator', text: '四则、括号、乘方、根号、三角函数、对数与百分号，支持键盘输入。' },
      { label: '计时器', labelEn: 'Timer', text: '显示当前模块剩余时间；可在 设置 → 训练 → 显示计时器 中即时开关。' },
      { label: 'Reference', labelEn: 'Reference', text: '查看代数、几何、统计与概率公式表。' },
      { label: '草稿', labelEn: 'Scratch', text: '可手写演算的画布，按题保存，切换题目不会丢失。' },
      { label: '标注', labelEn: 'Annotations', text: '划选题干或选项文字可高亮或写批注；在「标注」里集中查看、删除。' },
      { label: '答题卡', labelEn: 'Answer sheet', text: '显示已答、当前与标记题目；试卷模式仅可在当前模块内跳题。' },
      { label: '标记与排除', labelEn: 'Flags & elimination', text: '「标记」用来回头检查；选择题可用选项右侧的斜线划掉排除。' }
    ],
    action: {
      type: 'info', title: isEn() ? 'Test Tools & Exam Rules' : '考试工具与考场规则',
      html: isEn()
        ? '<div class="st-search-guide"><h4>Test Tools &amp; Exam Rules</h4><ul><li><b>Calculator:</b> arithmetic, parentheses, powers, roots, trig, logs and percent, with keyboard input.</li><li><b>Timer:</b> remaining time for the current module; turn it on or off instantly in Settings → Practice.</li><li><b>Reference:</b> formula sheet for algebra, geometry, statistics and probability.</li><li><b>Scratch:</b> handwriting canvas saved per question.</li><li><b>Annotations:</b> select question or choice text to highlight it or attach a note; review and remove annotations from the Annotations tool.</li><li><b>Answer sheet, flags &amp; elimination:</b> jump within the current module in paper mode, flag questions to revisit, and cross out choices with the slash button.</li><li><b>Exam mode:</b> the sidebar hides automatically during SAT practice and the paper timer follows your timer setting.</li></ul></div>'
        : '<div class="st-search-guide"><h4>考试工具与考场规则</h4><ul><li><b>计算器：</b>支持四则、括号、乘方、根号、三角函数、对数与百分号，支持键盘输入。</li><li><b>计时器：</b>显示当前模块剩余时间；可在 设置 → 训练 → 显示计时器 中即时开关。</li><li><b>Reference：</b>查看代数、几何、统计与概率公式表。</li><li><b>草稿：</b>按题保存的手写演算画布。</li><li><b>标注：</b>划选题干或选项文字可高亮或写批注，并在「标注」工具中集中查看、删除。</li><li><b>答题卡、标记与排除：</b>试卷模式仅可在当前模块内跳题；可标记题目，也可用选项右侧斜线排除选项。</li><li><b>考场模式：</b>进入 SAT 训练或考试后自动隐藏侧栏；试卷计时器跟随你的计时器设置。</li></ul></div>'
    },
    keywords: ['计算器', 'calculator', 'calc', '计时器', 'timer', '倒计时', 'countdown', 'reference', '公式表', '草稿', 'scratch', '标注', '高亮', '批注', 'annotation', 'annotations', 'highlight', 'note', 'notes', 'note taking', '答题卡', 'answer sheet', '标记', 'flag', '排除', 'eliminate', 'cross out', '考试工具', '考场规则', 'terms', 'rules', 'help'],
    weight: 9,
    hay: norm('考试工具与考场规则 test tools exam rules 计算器 calculator calc 计时器 timer 倒计时 countdown reference 公式表 草稿 scratch 标注 高亮 批注 annotation annotations highlight note 答题卡 answer sheet 标记 flag 排除 eliminate cross out 考试工具 考场规则 terms rules help')
  });
  out.push({
    group: 'guides', icon: 'formula', title: '公式参考', titleEn: 'Formula Sheet',
    desc: '代数、几何、统计概率与阅读答题策略速查',
    descEn: 'Algebra, geometry, stats, probability and reading strategy quick reference',
    action: { type: 'formulaAll' }, keywords: ['公式', '速查', '参考', 'formula', 'reference'], weight: 9,
    hay: norm('公式参考 formula sheet reference 代数 几何 统计 概率 阅读 答题 策略')
  });
  REFERENCE_SECTIONS.forEach((sec) => {
    const secEn = translateText(sec.title);
    sec.cards.forEach((card) => {
      const nameEn = safeTitleEn(card.title);
      const formula = stripEntities(card.formula);
      const formulaEn = translateText(formula);
      const useFormulaEn = isEn() && formulaEn && !CJK_RE.test(formulaEn);
      out.push({
        group: 'guides', icon: 'formula', title: card.title, titleEn: nameEn,
        desc: L('公式参考 · ', 'Formula sheet · ') + sec.title,
        descEn: 'Formula sheet · ' + secEn,
        fields: [{ label: L('公式', 'Formula'), labelEn: 'Formula', text: isEn() ? (useFormulaEn ? formulaEn : nameEn) : formula }],
        action: { type: 'formula', title: card.title },
        keywords: [sec.title, secEn, '公式', 'formula', 'reference', '速查'],
        weight: 6,
        hay: norm([card.title, nameEn, sec.title, secEn, formula, formulaEn].join(' '))
      });
    });
  });
  return out;
}

function bodyZhHtml(s) { return '<div class="st-search-guide"><p>' + escapeHtml(s) + '</p></div>'; }
function bodyEnHtml(s) { return '<div class="st-search-guide"><p>' + escapeHtml(s) + '</p></div>'; }

// ---------- 动态索引：错题 / 单词 / 错题本 / 错因库 / 训练板块 ----------
function causeLabelEn(label, name) {
  const raw = String(label || name || '');
  const parts = raw.split('·').map((x) => x.trim()).filter(Boolean);
  if (parts.length === 2) {
    const a = translateText(parts[0]);
    const b = translateText(parts[1]);
    if (a && b && !CJK_RE.test(a) && !CJK_RE.test(b)) return a + ' · ' + b;
    return raw;
  }
  const t = translateText(raw);
  return t && !CJK_RE.test(t) ? t : raw;
}
function splitVocab(text) {
  return String(text || '').split(/\r?\n|[；;]/).map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 60);
}
function buildDynamicEntries(ctx) {
  const entries = [];
  const cards = (ctx && ctx.data && ctx.data.cards) || [];
  const docs = (ctx && ctx.data && ctx.data.docs) || [];

  cards.forEach((c) => {
    if (!c || !c.id) return;
    const isRead = c.mode === 'read';
    const modeZh = isRead ? '阅读' : '数学';
    const modeEn = isRead ? 'Reading' : 'Math';
    const docTitle = c.docTitle || c.folderName || (isRead ? '阅读错题本' : '数学错题本');
    const rawFields = [
      ['标题', 'Title', c.title], ['考点', 'Topic', c.point], ['错题本', 'Notebook', c.docTitle || c.folderName],
      ['试卷', 'Paper', c.paper], ['板块', 'Section', c.topic], ['题型', 'Type', c.skill],
      ['正确答案', 'Answer', c.answer], ['正确选项', 'Correct option', c.right], ['错误选项', 'Wrong option', c.wrongopt],
      ['解析', 'Solution', c.solutionText || c.solution || c.solution2], ['错因', 'Cause', normalizeReasons(c.reasons)],
      ['怎么做错的', 'What went wrong', c.wrong], ['如何改进', 'How to improve', c.improve],
      ['COD', 'COD', c.cod], ['考点翻译', 'Point translation', c.trans], ['来源', 'Source', c.srcLabel]
    ].filter((f) => String(f[2] == null ? '' : f[2]).trim());
    const title = clip(c.title || c.point || c.trans || docTitle || modeZh + '错题', 90);
    const meta = modeZh + (c.docTitle ? ' · ' + c.docTitle : '');
    const metaEn = modeEn + (c.docTitle ? ' · ' + c.docTitle : '');
    const hayFields = rawFields.filter((f) => f[0] !== '考点翻译');
    const reasonEn = Array.isArray(c.reasons) ? c.reasons.map((r) => translateText(String(r))).join(' ') : '';
    entries.push({
      group: 'cards', icon: isRead ? 'read' : 'wrongBook', title, titleEn: title,
      desc: meta, descEn: metaEn,
      fields: rawFields.map((f) => ({ label: f[0], labelEn: f[1], text: String(f[2] == null ? '' : f[2]) })),
      metaText: modeZh, metaTextEn: modeEn,
      action: { type: 'card', id: c.id },
      keywords: [modeZh + '错题', isRead ? '阅读错题' : '数学错题', 'mistake', 'question', '题目', isRead ? 'reading' : 'math'],
      weight: 5,
      hay: norm([title, modeZh, modeEn, reasonEn, '错题 题目 mistake question', hayFields.map((f) => f[0] + ' ' + f[1] + ' ' + f[2]).join(' ')].join(' '))
    });

    if (isRead && c.vocab && String(c.vocab).trim()) {
      const lines = splitVocab(c.vocab);
      lines.forEach((line) => {
        const titleV = clip(line, 110);
        entries.push({
          group: 'vocab', icon: 'book', title: titleV, titleEn: titleV,
          desc: (c.docTitle || '阅读错题本') + (c.title ? ' · ' + clip(c.title, 48) : ''),
          descEn: (c.docTitle || 'Reading Notebook') + (c.title ? ' · ' + clip(c.title, 48) : ''),
          fields: [
            { label: '单词', labelEn: 'Word', text: line },
            { label: '出处', labelEn: 'From', text: [c.title, c.cod, c.point].filter(Boolean).join(' · ') }
          ],
          metaText: '单词', metaTextEn: 'Word',
          action: { type: 'card', id: c.id },
          keywords: ['单词', '单词本', '生词', '词汇', 'vocabulary', 'vocab', 'word', 'wordbook'],
          weight: 8,
          hay: norm([line, c.title, c.cod, c.point, c.docTitle, '单词 单词本 生词 词汇 vocabulary vocab word wordbook'].join(' '))
        });
      });
    }
  });

  docs.forEach((d) => {
    if (!d) return;
    const isRead = d.mode === 'read';
    const cnt = Number(d.cardCount || d.count || 0);
    const baseZh = isRead ? '阅读错题本' : '数学错题本';
    const baseEn = isRead ? 'Reading Notebook' : 'Math Notebook';
    const title = d.title || baseZh;
    const titleEn = title === baseZh ? baseEn : title;
    entries.push({
      group: 'docs', icon: isRead ? 'read' : 'wrongBook', title, titleEn,
      desc: (isRead ? '阅读' : '数学') + '错题本 · ' + cnt + ' 道错题',
      descEn: baseEn + ' · ' + cnt + (cnt === 1 ? ' mistake' : ' mistakes'),
      metaText: cnt + ' 道', metaTextEn: cnt + (cnt === 1 ? ' card' : ' cards'),
      action: { type: 'route', hash: '#/notebook?id=' + encodeURIComponent(d.id || '') + '&mode=' + (isRead ? 'read' : 'math') },
      keywords: ['错题本', 'notebook', isRead ? '阅读' : '数学', isRead ? 'reading' : 'math', '文档'],
      weight: 6,
      hay: norm([title, titleEn, baseZh, baseEn, '错题本 notebook 文档', String(d.id || '')].join(' '))
    });
  });

  // 错因库（数学专属；含 XMind 导入后的动态树）
  let stats = null;
  try { stats = buildMathCauseStats(cards); } catch (e) { stats = null; }
  if (stats) {
    const boardDefs = (ctx && ctx.boardDefs) || { byId: new Map(), specialGroups: [] };
    const causeBoards = [];
    ((boardDefs.specialGroups || [])[0] && boardDefs.specialGroups[0].id === 'cause' ? boardDefs.specialGroups[0].boards : []).forEach((b) => causeBoards.push(b));
    if (!causeBoards.length && boardDefs.byId) boardDefs.byId.forEach((b) => { if (String(b.id).indexOf('cause:') === 0) causeBoards.push(b); });
    const findCauseBoard = (name) => {
      const n = norm(name);
      return causeBoards.find((b) => {
        const bt = norm(String(b.title || '').replace(/\s+/g, ''));
        const nn = n.replace(/\s+/g, '');
        return bt && (bt === nn || bt.indexOf(nn) >= 0 || nn.indexOf(bt) >= 0);
      });
    };
    const seen = new Set();
    const pushCause = (rawName, label, group, count) => {
      const name = String(rawName || '').trim();
      if (!name) return;
      const key = norm(label || name);
      if (seen.has(key)) return;
      seen.add(key);
      const board = count > 0 ? findCauseBoard(name) : null;
      const isCustomGroup = group === '自定义';
      const rawLabel = label || name;
      const labelEn = causeLabelEn(rawLabel, name);
      entries.push({
        group: 'causes', icon: 'tag', title: rawLabel, titleEn: labelEn,
        desc: '数学错因 · ' + (count > 0 ? count + ' 道错题' : (stats.source === 'xmind' ? 'XMind 错因库' : '数学错因库')),
        descEn: 'Math cause · ' + (count > 0 ? count + (count === 1 ? ' mistake' : ' mistakes') : (stats.source === 'xmind' ? 'Imported XMind cause library' : 'Math cause library')),
        metaText: count + ' 道', metaTextEn: count + (count === 1 ? ' card' : ' cards'),
        action: board ? { type: 'board', id: board.id } : { type: 'route', hash: '#/notebook?mode=math&causes=1' },
        keywords: ['错因', '错因库', '数学', 'cause', 'math', String(group || ''), name, label || ''],
        weight: count > 0 ? 7 : 4,
        hay: norm([label, labelEn, name, group, isCustomGroup ? '自定义 custom' : '', '错因 错因库 数学 cause math'].join(' '))
      });
    };
    (stats.groups || []).forEach((g) => {
      (g.items || []).forEach((it) => pushCause(it.name, it.label || (g.g + '·' + it.name), g.g, it.count));
    });
    (stats.quick || []).forEach((q) => pushCause(q.name, q.name, q.group || '快捷错因', q.count));
    (stats.custom || []).forEach((c) => pushCause(c.name, c.name, c.group || '自定义', c.count));
  }

  // 训练板块（全部题目、今日待重做、学科训练、阅读专项等）
  const bd = (ctx && ctx.boardDefs) || {};
  const boards = [];
  const addBoard = (b, subZh) => {
    if (!b || !b.id) return;
    if (boards.some((x) => x.id === b.id)) return;
    boards.push({ b, subZh: subZh || b.sub || '' });
  };
  (bd.featured || []).forEach((b) => addBoard(b, b.sub));
  if (bd.subject && bd.subject.math) (bd.subject.math.boards || []).forEach((b) => addBoard(b, '数学错题训练'));
  if (bd.subject && bd.subject.read) (bd.subject.read.boards || []).forEach((b) => addBoard(b, '阅读错题训练'));
  boards.forEach(({ b, subZh }) => {
    const titleEn = safeTitleEn(b.title);
    const subEn = safeTitleEn(subZh, isEn() ? 'Practice' : subZh);
    const descEn = safeDescEn(b.desc, b.id, titleEn);
    const count = Number(b.count) || 0;
    entries.push({
      group: 'training', icon: b.icon || 'special', title: b.title, titleEn,
      desc: subZh + ' · ' + count + ' 道', descEn: subEn + ' · ' + count + (count === 1 ? ' question' : ' questions'),
      metaText: count + ' 道', metaTextEn: count + (count === 1 ? ' card' : ' cards'),
      action: { type: 'board', id: b.id },
      keywords: ['训练', '专项', '练习', '板块', 'practice', 'board', subZh, subEn],
      weight: 7,
      hay: norm([b.title, titleEn, subZh, subEn, b.desc, descEn, '训练 专项 练习 practice board'].join(' '))
    });
  });

  return entries;
}
function safeDescEn(descZh, id, fallback) {
  if (!isEn()) return descZh;
  const t = translateText(descZh);
  if (t && !CJK_RE.test(t)) return t;
  return fallback || 'Practice board';
}

// ---------- 数学训练题库懒加载与索引 ----------
function buildSatIndex(bank) {
  const units = new Map((bank.units || []).map((u) => [u.id, u]));
  const qMap = new Map((bank.questions || []).map((q) => [q.id, q]));
  const topics = (bank.topics || []).map((t) => {
    const name = String(t.title || '').replace(/^Topic\s*\d+\s*·\s*/i, '').trim() || String(t.title || '');
    const nameEn = safeTitleEn(name);
    const unit = units.get(t.unit);
    const qs = (t.ids || []).map((id) => qMap.get(id)).filter(Boolean);
    const qText = qs.map((q) => {
      const stem = stripTags(q.stem);
      const rawHint = stripTags(q.hint || '');
      const hint = isEn() && CJK_RE.test(rawHint) ? '' : rawHint;
      return stem + (hint ? ' ' + hint : '');
    }).join('\n');
    return {
      id: t.id, unitId: t.unit, unit, name, nameEn, count: Number(t.count) || qs.length, qText,
      hay: norm([name, nameEn, unit ? unit.cn : '', unit ? unit.en : '', t.title || '', 'sat math topic 专项', qText].join(' '))
    };
  });
  const papers = Object.keys(bank.unitPapers || {}).map((k) => {
    const p = bank.unitPapers[k];
    const unit = units.get(p.unit);
    const fallbackName = 'Unit ' + p.unit + ' 单元卷';
    const fallbackEn = 'Unit ' + p.unit + ' Paper' + (unit ? ' · ' + unit.en : '');
    const name = p.title || fallbackName;
    const nameEn = safeTitleEn(name, fallbackEn);
    return {
      id: p.id, unitId: p.unit, unit, name, nameEn, descZh: p.desc || '', count: (p.ids || []).length,
      descEn: 'Unit ' + p.unit + ' paper' + (unit ? ' · ' + unit.en : '') + ' · ' + ((p.ids || []).length) + ' questions',
      hay: norm([name, nameEn, p.desc || '', unit ? unit.cn + ' ' + unit.en : '', '单元卷 unit paper 试卷 exam'].join(' '))
    };
  });
  // 全题库逐题索引：题干 / 选项 / 解析提示 / 知识点 / 题号都参与检索；命中后可直接定位到该题。
  const topicByQid = new Map();
  (bank.topics || []).forEach((t) => (t.ids || []).forEach((id) => {
    if (!topicByQid.has(id)) topicByQid.set(id, t.id);
  }));
  const topicMap = new Map(topics.map((t) => [t.id, t]));
  const questions = (bank.questions || []).map((q) => {
    const qid = String(q.id || '').trim();
    if (!qid) return null;
    const stem = stripTags(q.stem || '');
    const rawHint = stripTags(q.hint || '');
    const hint = isEn() && CJK_RE.test(rawHint) ? '' : rawHint;
    const choices = (q.choices || []).map((c) => String(c.txt || '').replace(/\s+/g, ' ').trim()).filter(Boolean).join(' ');
    const tid = topicByQid.get(qid) || '';
    const top = tid ? topicMap.get(tid) : null;
    const rawTopic = String((top ? top.name : q.topic) || '').trim();
    const topicLabel = rawTopic.replace(/^Topic\s*\d+\s*·\s*/i, '').trim() || rawTopic || '题目';
    const topicLabelEn = top ? top.nameEn : safeTitleEn(topicLabel, 'Question');
    const title = clip(stem, 64) || ('数学训练 · ' + qid);
    const parts = [stem, choices, topicLabel, topicLabelEn, qid, top ? top.name : '', top ? top.nameEn : '', 'sat math question 题目'];
    if (hint) parts.push(hint, '解析 解释 explanation solution');
    const fields = [];
    if (stem) fields.push({ label: '题目', labelEn: 'Question', text: clip(stem, 260) });
    if (hint) fields.push({ label: '解析', labelEn: 'Explanation', text: clip(hint, 260) });
    return {
      id: qid, topicId: tid, title, titleEn: title,
      desc: '数学训练 · ' + topicLabel + ' · ' + qid,
      descEn: 'Math Training · ' + topicLabelEn + ' · ' + qid,
      fields, metaText: qid,
      hay: norm(parts.join(' '))
    };
  }).filter(Boolean);
  return { topics, papers, questions };
}
let satRetry = 0;
function loadSatIndex() {
  if (satState === 'ready' || satState === 'loading') return;
  satState = 'loading';
  // 失败后浏览器会缓存同一模块 URL 的拒绝结果，重试时换查询串强制重新拉取题库。
  const url = satRetry ? '../../../sat/data.js?retry=' + satRetry : '../../../sat/data.js';
  import(url).then((mod) => {
    const bank = mod && (mod.SAT_BANK || mod.default);
    if (!bank) throw new Error('empty bank');
    const idx = buildSatIndex(bank);
    satTopics = idx.topics;
    satPapers = idx.papers;
    satQuestions = idx.questions;
    satState = 'ready';
    if (isSearchOpen() && inputEl && inputEl.value.trim()) renderResults();
  }).catch(() => {
    satState = 'error';
    if (isSearchOpen() && inputEl && inputEl.value.trim()) renderResults();
  });
}
function loadReadingIndex() {
  if (readingState === 'ready' || readingState === 'loading') return;
  readingState = 'loading';
  loadReadingBank().then((bank) => {
    readingIndex = bank;
    readingState = 'ready';
    if (isSearchOpen() && inputEl && inputEl.value.trim()) renderResults();
  }).catch(() => {
    readingState = 'error';
    if (isSearchOpen() && inputEl && inputEl.value.trim()) renderResults();
  });
}
// ---------- 刷词词库（1,658 词）：按需惰性载入，可搜英文原词、中文词义、释义与例句 ----------
const VOCAB_DECK_META = {
  pair: ['近义词', 'Synonyms'],
  core: ['核心词', 'Core'],
  sat800: ['SAT800', 'SAT800']
};
function buildVocabIndex(bank) {
  return bank.map((it) => {
    const pair = it.deck === 'pair';
    const word = String(it.base || '').trim();
    const adv = pair ? String(it.advanced || '').trim() : '';
    const cn = String(it.advancedCn || it.gloss || it.fullCn || it.baseCn || '').trim();
    const cn2 = pair ? String(it.baseCn || '').trim() : (it.fullCn && it.fullCn !== cn ? String(it.fullCn).trim() : '');
    const def = String(it.definition || '').trim();
    const exEn = String(it.exampleEn || '').trim();
    const exZh = String(it.exampleZh || '').trim();
    const cloze = String(it.cloze || '').trim();
    const mnemonic = String(it.mnemonic || '').trim();
    const dm = VOCAB_DECK_META[it.deck] || [it.deck, it.deck];
    const fields = [];
    if (def) fields.push({ label: '英文释义', labelEn: 'Definition', text: def });
    if (exEn) fields.push({ label: '例句', labelEn: 'Example', text: exEn + (exZh ? ' · ' + exZh : '') });
    if (mnemonic) fields.push({ label: '助记', labelEn: 'Mnemonic', text: mnemonic });
    if (cloze && cloze !== exEn) fields.push({ label: '语境填空', labelEn: 'Cloze', text: cloze });
    return {
      deck: dm[0], deckEn: dm[1], word, adv,
      titleZh: pair && adv ? word + ' → ' + adv : word,
      descZh: [String(it.pos || '').trim(), cn].filter(Boolean).join(' ').trim(),
      hay: norm([word, adv, cn, cn2, def, exEn, exZh, cloze, mnemonic, it.pos, (it.cnVariants || []).join(' '), dm[0], dm[1]].join(' ')),
      fields
    };
  });
}
function loadVocabIndex() {
  if (vocabState === 'ready' || vocabState === 'loading') return;
  vocabState = 'loading';
  // 失败后浏览器会缓存同一模块 URL 的拒绝结果，重试时换查询串强制重新拉取词库。
  const url = vocabRetry ? '../../../vocab/data.js?retry=' + vocabRetry : '../../../vocab/data.js';
  import(url).then((mod) => {
    const bank = mod && (mod.VOCAB || mod.default);
    if (!Array.isArray(bank) || !bank.length) throw new Error('empty vocab');
    vocabIndex = buildVocabIndex(bank);
    vocabState = 'ready';
    if (isSearchOpen() && inputEl && inputEl.value.trim()) renderResults();
  }).catch(() => {
    vocabState = 'error';
    if (isSearchOpen() && inputEl && inputEl.value.trim()) renderResults();
  });
}
function vocabEntries(tokens, fullNorm, relaxed) {
  const out = [];
  if (vocabState !== 'ready' || !vocabIndex) return out;
  // 单字查询噪音太大，只保留功能与说明结果
  if (tokens.some((t) => norm(t).length < 2)) return out;
  vocabIndex.forEach((item) => {
    if (!tokens.every((t) => tokenMatch(item.hay, t, relaxed))) return;
    const title = String(item.titleZh || '');
    const tn = norm(title);
    const wn = norm(item.word);
    const an = item.adv ? norm(item.adv) : '';
    const dn = norm(item.descZh);
    let score = 0;
    if (tn === fullNorm) score += 90;
    tokens.forEach((t) => {
      const x = norm(t);
      if (x === wn || (an && x === an)) score += 80;
      else if (wn.indexOf(x) === 0) score += 42;
      else if (an && an.indexOf(x) === 0) score += 38;
      else if (tn.indexOf(x) >= 0) score += 22;
      if (dn.indexOf(x) >= 0) score += 10;
    });
    out.push({
      group: 'vocab', icon: 'book', title, titleEn: title,
      desc: item.descZh || item.word, descEn: item.descZh || item.word,
      fields: item.fields,
      metaText: '刷词 · ' + item.deck, metaTextEn: 'Vocabulary · ' + item.deckEn,
      action: { type: 'route', hash: '#/vocab?q=' + encodeURIComponent(item.word) },
      keywords: [item.word, item.adv].filter(Boolean),
      weight: 6, _score: score, hay: item.hay
    });
  });
  return out;
}
function readingEntries(tokens, fullNorm, relaxed) {
  const out = [];
  const bank = readingIndex;
  if (readingState !== 'ready' || !bank || !bank.total) return out;
  bank.sets.forEach((set) => {
    const cat = categoryInfo(set.category);
    const passageText = set.passages.map((p) => (p.title || '') + ' ' + stripTags(p.html || '')).join(' ');
    const hay = norm([set.title, set.subtitle, set.source, (set.tags || []).join(' '), cat.full, cat.fullEn, cat.label, cat.labelEn, passageText, '阅读 reading passage set 套卷 练习 题库'].join(' '));
    if (!tokens.every((t) => tokenMatch(hay, t, relaxed))) return;
    let score = 0;
    const tn = norm(set.title);
    if (tn === fullNorm) score += 80; else if (tn.indexOf(fullNorm) >= 0) score += 40;
    tokens.forEach((t) => { if (tn.indexOf(norm(t)) >= 0) score += 20; });
    const total = set.questions.length;
    out.push({
      group: 'reading', icon: 'read', title: set.title, titleEn: set.title,
      desc: set.subtitle || set.source || (total + ' 题'),
      descEn: set.subtitle || set.source || (total + (total === 1 ? ' question' : ' questions')),
      fields: [{ label: '原文', labelEn: 'Passage', text: clip(passageText, 260) }],
      metaText: total + ' 题', metaTextEn: total + (total === 1 ? ' question' : ' questions'),
      action: { type: 'route', hash: '#/reading/practice?set=' + encodeURIComponent(set.id) },
      keywords: ['reading', 'passage', 'set', '阅读', '套卷', '题库'], weight: 5, _score: score, hay
    });
  });
  bank.questions.forEach((q) => {
    const set = bank.setsById.get(q.setId);
    const cat = categoryInfo(q.category);
    const optionsText = (q.options || []).map((o) => o.text).join(' ');
    const vocabText = (q.vocab || []).map((v) => [v.w, v.pos, v.zh].filter(Boolean).join(' ')).join(' ');
    const hay = norm([q.stem, optionsText, q.explanation, q.skill, vocabText, q.setTitle, cat.full, cat.fullEn, cat.label, cat.labelEn, '阅读 reading question 题目 错题'].join(' '));
    if (!tokens.every((t) => tokenMatch(hay, t, relaxed))) return;
    let score = 0;
    const tn = norm(q.stem);
    const sn = norm(q.setTitle);
    if (tn === fullNorm) score += 70; else if (tn.indexOf(fullNorm) >= 0) score += 36;
    if (sn.indexOf(fullNorm) >= 0) score += 10;
    tokens.forEach((t) => {
      const x = norm(t);
      if (tn.indexOf(x) >= 0) score += 18;
      if (sn.indexOf(x) >= 0) score += 6;
    });
    const qNo = q.no || (set ? set.questions.findIndex((x) => x.id === q.id) + 1 : 1);
    const descZh = (q.setTitle || '阅读题库') + ' · ' + cat.full;
    const descEn = (q.setTitle || 'Reading Bank') + ' · ' + (cat.fullEn || cat.full);
    const fields = [{ label: '题目', labelEn: 'Question', text: q.stem }];
    if (q.explanation) fields.push({ label: '解析', labelEn: 'Explanation', text: q.explanation });
    if (vocabText) fields.push({ label: '词汇', labelEn: 'Vocabulary', text: vocabText });
    out.push({
      group: 'reading', icon: 'read', title: clip(q.stem, 110), titleEn: clip(q.stem, 110), desc: descZh, descEn,
      fields, metaText: '第 ' + qNo + ' 题', metaTextEn: 'Question ' + qNo,
      action: { type: 'route', hash: '#/reading/practice?set=' + encodeURIComponent(q.setId) + '&q=' + encodeURIComponent(q.id) },
      keywords: ['reading', 'question', '阅读', '题目', '题库'], weight: 4, _score: score, hay
    });
  });
  return out;
}

// ---------- 匹配与高亮 ----------
function displayTitle(e) {
  if (isEn()) return e.titleEn || translateText(e.title) || e.title;
  return e.title;
}
function displayDesc(e) {
  if (isEn()) return e.descEn || translateText(e.desc) || e.desc || '';
  return e.desc || '';
}
function displayMeta(e) {
  if (!e.metaText) return '';
  return isEn() ? (e.metaTextEn || e.metaText) : e.metaText;
}
function tokenize(q) {
  return String(q || '').trim().split(/\s+/).filter(Boolean);
}
function scoreEntry(e, tokens, fullNorm) {
  const title = displayTitle(e);
  const desc = displayDesc(e);
  const tn = norm(title);
  const dn = norm(desc);
  let score = e.weight || 0;
  if (tn === fullNorm) score += 120;
  else if (tn.indexOf(fullNorm) === 0) score += 55;
  else if (tn.indexOf(fullNorm) >= 0) score += 35;
  tokens.forEach((tk) => {
    const t = norm(tk);
    if (!t) return;
    if (tn === t) score += 45;
    else if (tn.indexOf(t) === 0) score += 26;
    else if (tn.indexOf(t) >= 0) score += 20;
    if (dn.indexOf(t) >= 0) score += 8;
  });
  return score;
}
function highlight(text, tokens) {
  const raw = String(text == null ? '' : text);
  const list = Array.from(new Set((tokens || []).map((t) => String(t).trim()).filter(Boolean))).sort((a, b) => b.length - a.length);
  if (!list.length) return escapeHtml(raw);
  const re = new RegExp('(' + list.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'gi');
  let out = '';
  let last = 0;
  let m;
  let guard = 0;
  while ((m = re.exec(raw)) && guard++ < 80) {
    if (!m[0]) { re.lastIndex++; continue; }
    out += escapeHtml(raw.slice(last, m.index)) + '<mark class="st-search-mark">' + escapeHtml(m[0]) + '</mark>';
    last = m.index + m[0].length;
  }
  return out + escapeHtml(raw.slice(last));
}
function excerpt(text, tokens) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const lower = clean.toLowerCase();
  let pos = -1;
  tokens.forEach((t) => {
    const p = lower.indexOf(String(t).toLowerCase());
    if (p >= 0 && (pos < 0 || p < pos)) pos = p;
  });
  if (pos < 0) return clip(clean, 86);
  const start = Math.max(0, pos - 24);
  const end = Math.min(clean.length, pos + 66);
  return (start > 0 ? '…' : '') + clean.slice(start, end).trim() + (end < clean.length ? '…' : '');
}
function fieldText(f) {
  const raw = String(f.text == null ? '' : f.text);
  if (!isEn() || f.labelEn !== 'Cause') return raw;
  return raw.split(' · ').map((x) => translateText(x) || x).join(' · ');
}
function snippetFor(e, tokens) {
  const fields = e.fields || [];
  const fullNorm = norm((tokens || []).join(' '));
  let best = null;
  let bestScore = -1;
  for (let i = 0; i < fields.length; i++) {
    const f = fields[i];
    const raw = String(f.text == null ? '' : f.text);
    if (!raw.trim()) continue;
    if (f.label === '标题') continue;
    const shown = fieldText(f);
    const n = norm(raw + ' ' + shown + ' ' + (f.label || '') + ' ' + (f.labelEn || ''));
    let score = 0;
    (tokens || []).forEach((t) => { if (n.indexOf(norm(t)) >= 0) score += 1; });
    if (!score) continue;
    if (fullNorm && n.indexOf(fullNorm) >= 0) score += 3;
    if (score > bestScore) { best = f; bestScore = score; }
  }
  if (best) {
    const label = isEn() ? (best.labelEn || best.label) : best.label;
    const sep = isEn() ? ': ' : '：';
    return label + sep + excerpt(fieldText(best), tokens);
  }
  return displayDesc(e);
}
function satEntries(tokens, fullNorm, relaxed) {
  const out = [];
  if (satState === 'ready' && satTopics) {
    satTopics.forEach((tp) => {
      if (!tokens.every((t) => tokenMatch(tp.hay, t, relaxed))) return;
      const titleZh = tp.name;
      let score = 0;
      const tn = norm(tp.name) + ' ' + norm(tp.nameEn);
      if (tn.indexOf(fullNorm) >= 0) score += 40;
      tokens.forEach((t) => { if (tn.indexOf(norm(t)) >= 0) score += 18; });
      let snip = '';
      const qLower = tp.qText.toLowerCase();
      let firstPos = -1;
      tokens.forEach((t) => {
        const p = qLower.indexOf(String(t).toLowerCase());
        if (p >= 0 && (firstPos < 0 || p < firstPos)) firstPos = p;
      });
      if (firstPos >= 0) {
        const start = Math.max(0, firstPos - 26);
        const end = Math.min(tp.qText.length, firstPos + 80);
        snip = (start > 0 ? '…' : '') + tp.qText.slice(start, end).replace(/\s+/g, ' ').trim() + (end < tp.qText.length ? '…' : '');
      }
      const unitZh = tp.unit ? tp.unit.cn : '';
      const unitEn = tp.unit ? tp.unit.en : '';
      const descZh = '专项 · ' + (unitZh ? unitZh + ' · ' : '') + tp.count + ' 题';
      const descEn = 'Topic · ' + (unitEn ? unitEn + ' · ' : '') + tp.count + (tp.count === 1 ? ' question' : ' questions');
      out.push({
        group: 'sat', icon: 'sigma', title: titleZh, titleEn: tp.nameEn, desc: descZh, descEn,
        fields: snip ? [{ label: L('题目', 'Question'), labelEn: 'Question', text: snip }] : [],
        metaText: tp.count + ' 题', metaTextEn: tp.count + (tp.count === 1 ? ' question' : ' questions'),
        action: { type: 'route', hash: '#/sat/practice?topic=' + encodeURIComponent(tp.id) },
        keywords: ['sat', 'topic', '专项', '数学'], weight: 5, _score: score,
        hay: tp.hay
      });
    });
    satPapers.forEach((p) => {
      if (!tokens.every((t) => tokenMatch(p.hay, t, relaxed))) return;
      const descZh = '单元卷 · ' + (p.descZh ? p.descZh + ' · ' : '') + p.count + ' 题';
      out.push({
        group: 'sat', icon: 'library', title: p.name, titleEn: p.nameEn, desc: descZh, descEn: p.descEn,
        fields: p.descZh ? [{ label: '单元卷', labelEn: 'Unit paper', text: isEn() ? safeDescEn(p.descZh, p.id, p.descEn) : p.descZh }] : [],
        metaText: p.count + ' 题', metaTextEn: p.count + ' questions',
        action: { type: 'route', hash: '#/sat/practice?paper=' + encodeURIComponent(p.id) },
        keywords: ['sat', 'unit', 'paper', '单元卷', '试卷'], weight: 6,
        hay: p.hay
      });
    });
    if (satQuestions && satQuestions.length) {
      const fn = norm(fullNorm);
      satQuestions.forEach((sq) => {
        if (!tokens.every((t) => tokenMatch(sq.hay, t, relaxed))) return;
        const qn = norm(sq.id);
        let score = 4;
        if (fn && sq.hay.indexOf(fn) >= 0) score += 24;
        if (fn && qn === fn) score += 70;
        tokens.forEach((t) => {
          const tn = norm(t);
          if (!tn) return;
          if (sq.hay.indexOf(tn) >= 0) score += 8;
          if (qn.indexOf(tn) >= 0) score += 14;
        });
        const hash = sq.topicId
          ? '#/sat/practice?topic=' + encodeURIComponent(sq.topicId) + '&q=' + encodeURIComponent(sq.id)
          : '#/sat/practice?q=' + encodeURIComponent(sq.id);
        out.push({
          group: 'satq', icon: 'sigma', title: sq.title, titleEn: sq.titleEn, desc: sq.desc, descEn: sq.descEn,
          fields: sq.fields, metaText: sq.metaText, metaTextEn: sq.metaText,
          action: { type: 'route', hash }, weight: 4, _score: score, hay: sq.hay
        });
      });
    }
  }
  return out;
}

function searchAll(tokens, rawQuery) {
  const fullNorm = norm(rawQuery);
  const base = baseEntries || [];
  const pass = (relaxed) => {
    const byGroup = new Map();
    const push = (e, score) => {
      if (!e || !e.group) return;
      if (!byGroup.has(e.group)) byGroup.set(e.group, []);
      byGroup.get(e.group).push({ e, score: score == null ? scoreEntry(e, tokens, fullNorm) : score, idx: byGroup.get(e.group).length });
    };
    base.forEach((e) => {
      // 索引和关键词一起参与匹配，避免维护了 keywords 却因旧 hay 漏检
      const hay = norm([e.hay || '', displayTitle(e), displayDesc(e), (e.keywords || []).join(' ')].join(' '));
      if (!tokens.every((t) => tokenMatch(hay, t, relaxed))) return;
      push(e);
    });
    satEntries(tokens, fullNorm, relaxed).forEach((e) => push(e, e._score + (e.weight || 0)));
    readingEntries(tokens, fullNorm, relaxed).forEach((e) => push(e, e._score + (e.weight || 0)));
    vocabEntries(tokens, fullNorm, relaxed).forEach((e) => push(e, e._score + (e.weight || 0)));
    const groups = [];
    flatRows = [];
    GROUP_ORDER.forEach((g) => {
      const arr = byGroup.get(g);
      if (!arr || !arr.length) return;
      arr.sort((a, b) => b.score - a.score || a.idx - b.idx);
      const cap = GROUP_LIMIT[g] || 8;
      const items = arr.slice(0, cap).map((x) => x.e);
      items.forEach((it) => { it._rowIndex = flatRows.length; flatRows.push(it); });
      groups.push({ group: g, items });
    });
    return groups;
  };
  // 先精确匹配；只有全部无结果时，才对中文连写查询启用宽松匹配，避免噪音。
  const strict = pass(false);
  if (strict.length) return strict;
  const canRelax = tokens.some((t) => {
    const x = norm(t);
    return x.length >= 3 && !/[a-z0-9]/i.test(x) && (x.match(/[\u3400-\u9fff]/g) || []).length >= 2;
  });
  return canRelax ? pass(true) : strict;
}

// ---------- 渲染 ----------
function updateActive(next, scroll) {
  if (!flatRows.length) { activeIndex = -1; return; }
  activeIndex = Math.max(0, Math.min(flatRows.length - 1, next));
  if (!listEl) return;
  listEl.querySelectorAll('[data-search-result]').forEach((el) => {
    const on = Number(el.getAttribute('data-search-result')) === activeIndex;
    el.classList.toggle('is-active', on);
    el.setAttribute('aria-selected', on ? 'true' : 'false');
    if (on && scroll) {
      try { el.scrollIntoView({ block: 'nearest' }); } catch (e) { /* ignore */ }
    }
  });
  if (inputEl) inputEl.setAttribute('aria-activedescendant', 'stSearchOpt' + activeIndex);
}
function renderIdle() {
  flatRows = [];
  activeIndex = -1;
  if (inputEl) inputEl.removeAttribute('aria-activedescendant');
  const recent = readRecent();
  const sugZh = ['错题', '阅读', '数学', '单词', '刷词', '复习规则', '勾股定理', '每日目标'];
  const sugEn = ['mistake', 'reading', 'math', 'word', 'vocab', 'review rules', 'Pythagorean', 'daily goal'];
  const suggestions = isEn() ? sugEn : sugZh;
  let html = '';
  if (recent.length) {
    html += '<section class="st-search-sec">' +
      '<div class="st-search-sec-head"><span>' + L('最近搜索', 'Recent') + '</span><button type="button" class="st-search-clear-recent" data-search-clear-recent>' + L('清除', 'Clear') + '</button></div>' +
      '<div class="st-search-chips">' + recent.map((q) => '<button type="button" class="st-search-chip" data-search-suggest="' + escapeHtml(q) + '">' + escapeHtml(q) + '</button>').join('') + '</div>' +
      '</section>';
  }
  html += '<section class="st-search-sec">' +
    '<div class="st-search-sec-head"><span>' + L('试试搜索', 'Try searching') + '</span></div>' +
    '<div class="st-search-chips">' + suggestions.map((q) => '<button type="button" class="st-search-chip" data-search-suggest="' + escapeHtml(q) + '">' + escapeHtml(q) + '</button>').join('') + '</div>' +
    '</section>';
  listEl.innerHTML = html;
  listEl.setAttribute('role', 'region');
}
function renderResults() {
  const raw = inputEl ? inputEl.value.trim() : '';
  // 搜索栏只保留一颗 ×：有内容时清除，空内容时关闭，避免两颗 × 并排
  if (clearBtn) clearBtn.hidden = !raw;
  if (closeBtn) closeBtn.hidden = !!raw;
  if (!raw) { renderIdle(); return; }
  const tokens = tokenize(raw);
  loadVocabIndex(); // 按需载入刷词词库（1,658 词），载入完成后自动重绘结果
  const groups = searchAll(tokens, raw);
  listEl.setAttribute('role', 'listbox');
  if (!groups.length) {
    if (satState === 'loading' || satState === 'idle' || readingState === 'loading' || readingState === 'idle' || vocabState === 'loading') {
      listEl.innerHTML = '<div class="st-search-state"><span class="st-search-spinner" aria-hidden="true"></span><span>' + L('正在检索题库…', 'Searching question bank…') + '</span></div>';
    } else if (satState === 'error') {
      listEl.innerHTML = '<div class="st-search-state" role="status"><span class="st-search-state-ic">' + icon('search') + '</span><b>' + L('数学训练题库暂时无法载入', 'Math Training questions could not be loaded') + '</b><span>' + L('检查网络后再试一次，其他功能仍可正常搜索。', 'Check your connection and try again. Other features are still searchable.') + '</span><button type="button" class="btn sm ghost" data-search-retry-sat>' + L('重试', 'Retry') + '</button></div>';
    } else if (vocabState === 'error') {
      listEl.innerHTML = '<div class="st-search-state" role="status"><span class="st-search-state-ic">' + icon('search') + '</span><b>' + L('没有找到相关内容', 'No results found') + '</b><span>' + L('刷词词库暂时无法载入，单词暂时搜不到；检查网络后可重试。', 'Vocabulary could not load, so words are temporarily not searchable. Check your connection and retry.') + '</span><button type="button" class="btn sm ghost" data-search-retry-vocab>' + L('重试', 'Retry') + '</button></div>';
    } else {
      listEl.innerHTML = '<div class="st-search-state"><span class="st-search-state-ic">' + icon('search') + '</span><b>' + L('没有找到相关内容', 'No results found') + '</b><span>' + L('换个关键词试试，功能、错题、题目、单词都能搜。', 'Try another keyword — search features, mistakes, questions and words.') + '</span></div>';
    }
    activeIndex = -1;
    if (inputEl) inputEl.removeAttribute('aria-activedescendant');
    return;
  }
  let html = '';
  groups.forEach((g) => {
    const lab = isEn() ? GROUP_LABEL[g.group][1] : GROUP_LABEL[g.group][0];
    html += '<section class="st-search-group" aria-label="' + escapeHtml(lab) + '">' +
      '<div class="st-search-group-head"><span>' + escapeHtml(lab) + '</span><i>' + g.items.length + '</i></div>';
    g.items.forEach((e) => {
      const idx = e._rowIndex;
      const title = highlight(displayTitle(e), tokens);
      const desc = highlight(snippetFor(e, tokens), tokens);
      const meta = displayMeta(e);
      html += '<button type="button" class="st-search-row" role="option" id="stSearchOpt' + idx + '" data-search-result="' + idx + '" aria-selected="false">' +
        '<span class="st-search-ic">' + icon(e.icon || 'search', 'sm') + '</span>' +
        '<span class="st-search-main"><b>' + title + '</b>' + (desc ? '<small>' + desc + '</small>' : '') + '</span>' +
        (meta ? '<span class="st-search-meta">' + escapeHtml(meta) + '</span>' : '') +
        '</button>';
    });
    html += '</section>';
  });
  if (satState === 'loading' || satState === 'idle') {
    html += '<div class="st-search-state st-search-inline-state" role="status"><span class="st-search-spinner" aria-hidden="true"></span><span>' + L('正在载入数学训练题库，题目结果稍后自动出现…', 'Loading Math Training questions — matches will appear automatically…') + '</span></div>';
  } else if (satState === 'error') {
    html += '<div class="st-search-state st-search-inline-state" role="status"><span>' + L('数学训练题库暂时无法载入。', 'Math Training questions could not be loaded.') + '</span><button type="button" class="btn sm ghost" data-search-retry-sat>' + L('重试', 'Retry') + '</button></div>';
  }
  if (vocabState === 'loading' || vocabState === 'idle') {
    html += '<div class="st-search-state st-search-inline-state" role="status"><span class="st-search-spinner" aria-hidden="true"></span><span>' + L('正在载入刷词词库，单词结果稍后自动出现…', 'Loading vocabulary — word matches will appear automatically…') + '</span></div>';
  } else if (vocabState === 'error') {
    html += '<div class="st-search-state st-search-inline-state" role="status"><span>' + L('刷词词库暂时无法载入。', 'Vocabulary could not be loaded.') + '</span><button type="button" class="btn sm ghost" data-search-retry-vocab>' + L('重试', 'Retry') + '</button></div>';
  }
  html += '<div class="st-search-foot-hint"><span><kbd>↑</kbd><kbd>↓</kbd>' + L('选择', 'Navigate') + '</span><span><kbd>Enter</kbd>' + L('打开', 'Open') + '</span><span><kbd>Esc</kbd>' + L('关闭', 'Close') + '</span></div>';
  listEl.innerHTML = html;
  updateActive(0, false);
}

// ---------- 滚动锁 / 打开关闭 / 执行 ----------
function lockPageScroll() {
  if (scrollLock) return;
  const gap = Math.max(0, window.innerWidth - document.documentElement.clientWidth);
  scrollLock = { overflow: document.body.style.overflow, paddingRight: document.body.style.paddingRight };
  document.body.style.overflow = 'hidden';
  if (gap > 0) {
    const cur = parseFloat(window.getComputedStyle(document.body).paddingRight) || 0;
    document.body.style.paddingRight = (cur + gap) + 'px';
  }
}
function unlockPageScroll() {
  if (!scrollLock) return;
  document.body.style.overflow = scrollLock.overflow;
  document.body.style.paddingRight = scrollLock.paddingRight;
  scrollLock = null;
}
function reducedMotion() { return !!(document.body && document.body.classList.contains('reduce-motion')); }

function runAction(act) {
  const ctx = ctxRef;
  if (!act || !ctx) return;
  if (act.type === 'route') {
    const hash = act.hash || '#/home';
    if ((location.hash || '#/home') === hash) {
      if (typeof ctx.rerender === 'function') ctx.rerender();
      window.scrollTo(0, 0);
    } else {
      window.location.hash = hash;
    }
  } else if (act.type === 'settings') {
    if (typeof ctx.openSettingsOverlay === 'function') ctx.openSettingsOverlay({ cat: act.cat, focusKey: act.focusKey });
    else window.location.hash = '#/settings';
  } else if (act.type === 'account') {
    if (typeof ctx.openAccountPanel === 'function') ctx.openAccountPanel();
  } else if (act.type === 'board') {
    if (typeof ctx.startBoard === 'function') ctx.startBoard(act.id);
  } else if (act.type === 'card') {
    if (typeof ctx.openCardModal === 'function') ctx.openCardModal(act.id);
  } else if (act.type === 'readingSpecial') {
    openReadingSpecialModal(ctx);
  } else if (act.type === 'formula') {
    openReferenceModal(act.title || '');
  } else if (act.type === 'formulaAll') {
    openReferenceModal();
  } else if (act.type === 'info') {
    openModal({
      title: act.title || L('说明', 'Details'),
      body: act.html || '',
      foot: '<button class="btn primary" type="button" data-modal-close>' + L('关闭', 'Close') + '</button>'
    });
  }
}
function executeEntry(e) {
  if (!e) return;
  if (inputEl) rememberQuery(inputEl.value.trim());
  const act = e.action;
  // 先同步移除搜索层并把焦点还给搜索前的触发器，再执行动作：
  // 这样「设置 / 账户 / 错题卡片 / 整卷」等浮层捕获到的 returnFocus 才是真实触发器，关闭后不会掉到 body
  teardown(true, true);
  runAction(act);
}
function onLayerClick(ev) {
  const t = ev.target;
  if (!t || !t.closest) return;
  if (t.closest('[data-search-close]')) { ev.preventDefault(); closeSearch({ restoreFocus: true }); return; }
  if (t.closest('[data-search-clear]')) { ev.preventDefault(); if (inputEl) { inputEl.value = ''; inputEl.focus(); } renderResults(); return; }
  if (t.closest('[data-search-clear-recent]')) {
    ev.preventDefault();
    try { localStorage.removeItem(RECENT_KEY); } catch (e) { /* ignore */ }
    renderIdle();
    if (inputEl) inputEl.focus();
    return;
  }
  const sug = t.closest('[data-search-suggest]');
  if (sug) {
    ev.preventDefault();
    const q = sug.getAttribute('data-search-suggest') || '';
    if (inputEl) { inputEl.value = q; inputEl.focus(); try { inputEl.setSelectionRange(q.length, q.length); } catch (e) { /* ignore */ } }
    renderResults();
    return;
  }
  if (t.closest('[data-search-retry-sat]')) {
    ev.preventDefault();
    if (satState === 'error') {
      satRetry += 1;
      loadSatIndex();
      renderResults();
      if (inputEl) inputEl.focus();
    }
    return;
  }
  if (t.closest('[data-search-retry-vocab]')) {
    ev.preventDefault();
    if (vocabState === 'error') {
      vocabRetry += 1;
      loadVocabIndex();
      renderResults();
      if (inputEl) inputEl.focus();
    }
    return;
  }
  const row = t.closest('[data-search-result]');
  if (row) {
    ev.preventDefault();
    const idx = Number(row.getAttribute('data-search-result'));
    const e = flatRows[idx];
    if (e) executeEntry(e);
  }
}
function onPointerMove(ev) {
  const row = ev.target && ev.target.closest && ev.target.closest('[data-search-result]');
  if (!row) return;
  const idx = Number(row.getAttribute('data-search-result'));
  if (idx !== activeIndex) updateActive(idx, false);
}
function onKeyDown(ev) {
  if (!isSearchOpen()) return;
  const key = ev.key;
  if (key === 'Escape') {
    ev.preventDefault();
    ev.stopPropagation();
    closeSearch({ restoreFocus: true });
    return;
  }
  if (key === 'Tab') {
    const focusables = Array.from(layer.querySelectorAll('button:not([disabled]):not([hidden]), input:not([disabled])')).filter((el) => el.offsetParent !== null);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;
    if (ev.shiftKey && (active === first || !layer.contains(active))) { ev.preventDefault(); last.focus(); }
    else if (!ev.shiftKey && active === last) { ev.preventDefault(); first.focus(); }
    return;
  }
  if (composing || ev.isComposing) return;
  if (key === 'ArrowDown') {
    ev.preventDefault();
    if (flatRows.length) updateActive(activeIndex + 1, true);
  } else if (key === 'ArrowUp') {
    ev.preventDefault();
    if (flatRows.length) updateActive(activeIndex - 1, true);
  } else if (key === 'Enter') {
    if (ev.target !== inputEl && !(ev.target && ev.target.closest && ev.target.closest('[data-search-result]'))) return;
    ev.preventDefault();
    if (flatRows.length && activeIndex >= 0) executeEntry(flatRows[activeIndex]);
  }
}

export function isSearchOpen() { return !!layer && !closing; }

export function openSearch(ctx) {
  if (isSearchOpen()) {
    if (inputEl) { try { inputEl.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    return;
  }
  const leftovers = document.querySelectorAll('.st-search-layer');
  leftovers.forEach((x) => x.remove());
  closing = false;
  clearTimeout(closeTimer);
  closeTimer = null;
  ctxRef = ctx;
  if (ctx && typeof ctx.prepareForSearch === 'function') {
    try { ctx.prepareForSearch(); } catch (e) { /* ignore */ }
  }
  savedFocus = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
  // 每次打开都读取最新数据，搜索错题、错因库与板块时不会用到过期索引
  try {
    baseEntries = featureEntries().concat(settingsEntries(ctx), guideEntries(), buildDynamicEntries(ctx));
  } catch (e) {
    console.error('[studio] search index build failed', e);
    baseEntries = featureEntries();
  }
  loadSatIndex();
  loadReadingIndex();

  lockPageScroll();
  const el = document.createElement('div');
  el.className = 'st-search-layer';
  el.setAttribute('data-st-search-layer', '1');
  el.innerHTML =
    '<div class="st-search-backdrop" data-search-close></div>' +
    '<div class="st-search-panel" role="dialog" aria-modal="true" aria-label="' + escapeHtml(L('全局搜索', 'Global Search')) + '">' +
      '<div class="st-search-bar">' +
        '<span class="st-search-bar-ic" aria-hidden="true">' + icon('search') + '</span>' +
        '<input class="st-search-input" type="search" autocomplete="off" autocapitalize="off" spellcheck="false" data-search-input ' +
          'placeholder="' + escapeHtml(L('搜索功能、错题、题目、错题本、单词…', 'Search features, mistakes, questions, notebooks, words…')) + '" ' +
          'aria-label="' + escapeHtml(L('全局搜索', 'Global Search')) + '" aria-controls="stSearchList" aria-expanded="true" aria-autocomplete="list" enterkeyhint="search">' +
        '<button class="st-search-clear" type="button" data-search-clear aria-label="' + escapeHtml(L('清除搜索', 'Clear search')) + '" title="' + escapeHtml(L('清除搜索', 'Clear search')) + '" hidden>' + icon('close', 'sm') + '</button>' +
        '<button class="st-search-close" type="button" data-search-close aria-label="' + escapeHtml(L('关闭搜索', 'Close search')) + '" title="' + escapeHtml(L('关闭搜索', 'Close search')) + '">' + icon('close') + '</button>' +
      '</div>' +
      '<div class="st-search-results" id="stSearchList" data-search-results></div>' +
    '</div>';
  document.body.appendChild(el);
  layer = el;
  listEl = el.querySelector('[data-search-results]');
  inputEl = el.querySelector('[data-search-input]');
  clearBtn = el.querySelector('[data-search-clear]');
  closeBtn = el.querySelector('.st-search-close');
  activeIndex = -1;
  flatRows = [];
  renderIdle();
  el.addEventListener('click', onLayerClick);
  listEl.addEventListener('pointermove', onPointerMove);
  inputEl.addEventListener('input', () => { if (!composing) { activeIndex = 0; renderResults(); } });
  inputEl.addEventListener('compositionstart', () => { composing = true; });
  inputEl.addEventListener('compositionend', () => { composing = false; if (inputEl) renderResults(); });
  inputEl.addEventListener('keydown', onKeyDown);
  keyHandler = (ev) => {
    if (!isSearchOpen()) return;
    if (ev.key === 'Escape' || ev.key === 'Tab') onKeyDown(ev);
  };
  document.addEventListener('keydown', keyHandler, true);
  requestAnimationFrame(() => { if (layer === el) el.classList.add('is-open'); });
  try { inputEl.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
}

function teardown(restoreFocus, immediate) {
  if (!layer) return;
  const old = layer;
  layer = null;
  closing = false;
  listEl = null;
  inputEl = null;
  clearBtn = null;
  closeBtn = null;
  flatRows = [];
  activeIndex = -1;
  if (keyHandler) { document.removeEventListener('keydown', keyHandler, true); keyHandler = null; }
  unlockPageScroll();
  const prev = savedFocus;
  savedFocus = null;
  if (immediate || reducedMotion()) {
    old.remove();
  } else {
    old.classList.remove('is-open');
    old.classList.add('is-closing');
    old.style.pointerEvents = 'none';
    clearTimeout(closeTimer);
    closeTimer = setTimeout(() => { try { old.remove(); } catch (e) { /* ignore */ } }, 110);
  }
  if (restoreFocus && prev && document.contains(prev) && typeof prev.focus === 'function') {
    try { prev.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }
  if (!immediate) {
    try { window.dispatchEvent(new CustomEvent('cuoti:search-closed')); } catch (e) { /* ignore */ }
  }
}

// 运行中跨标签切语言：保留查询词、光标与滚动位置，按新语言重建条目并原位重绘。
// 搜索条目在打开时固化过语言相关字段，单靠 i18n 的文本词典回译会残留中英混排。
export function refreshSearchLang() {
  if (!isSearchOpen() || !layer) return false;
  const q = inputEl ? inputEl.value : '';
  let s0 = q.length;
  let s1 = q.length;
  try { s0 = inputEl.selectionStart; s1 = inputEl.selectionEnd; } catch (e) { /* ignore */ }
  const hadFocus = !!inputEl && document.activeElement === inputEl;
  const top = listEl ? listEl.scrollTop : 0;
  const active = activeIndex;
  try {
    baseEntries = featureEntries().concat(settingsEntries(ctxRef), guideEntries(), buildDynamicEntries(ctxRef));
  } catch (e) {
    console.error('[studio] search index build failed', e);
    baseEntries = featureEntries();
  }
  // 先写回中文原文，再交给 translateTree 按当前语言翻译，避免把英文写进原文缓存导致切不回中文
  const panel = layer.querySelector('.st-search-panel');
  if (panel) panel.setAttribute('aria-label', '全局搜索');
  if (inputEl) {
    inputEl.setAttribute('placeholder', '搜索功能、错题、题目、错题本、单词…');
    inputEl.setAttribute('aria-label', '全局搜索');
  }
  if (clearBtn) { clearBtn.setAttribute('aria-label', '清除搜索'); clearBtn.setAttribute('title', '清除搜索'); }
  if (closeBtn) { closeBtn.setAttribute('aria-label', '关闭搜索'); closeBtn.setAttribute('title', '关闭搜索'); }
  renderResults();
  translateTree(layer);
  if (listEl) listEl.scrollTop = top;
  if (flatRows.length && active >= 0) updateActive(Math.min(active, flatRows.length - 1), false);
  if (hadFocus && inputEl) {
    try {
      inputEl.focus({ preventScroll: true });
      inputEl.setSelectionRange(Math.min(s0, q.length), Math.min(s1, q.length));
    } catch (e) { /* ignore */ }
  }
  return true;
}

export function closeSearch(opts) {
  if (!isSearchOpen()) return;
  closing = true;
  teardown(!!(opts && opts.restoreFocus), false);
}
export function closeSearchImmediate() {
  if (!layer) return;
  teardown(false, true);
}
