// 三把刷 · 多语言界面切换（即时生效，无需刷新）
// 设计：源码保持中文；英文用内置词典 / 数字模式，其他语种在英文基础上加载语言包（locales/<code>.js）；
// 繁中由简繁字映射转换；切回任意语言都用 WeakMap 里的原文恢复；MutationObserver 负责后续局部重绘。
import { EN } from './i18n-dict.js';
import ZH_HANT_MAP from './locales/zh-hant-map.js';

const LANG_KEY = 'cuoti:studio:lang:v1';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = { '周一': 'Mon', '周二': 'Tue', '周三': 'Wed', '周四': 'Thu', '周五': 'Fri', '周六': 'Sat', '周日': 'Sun' };

// 语言清单：native 原生名，zh 中文说明，htmlLang 写入 <html lang>，dir 书写方向
export const LANGUAGES = [
  { code: 'zh', native: '简体中文', zh: '简体中文', short: 'ZH', htmlLang: 'zh-CN', dir: 'ltr' },
  { code: 'zh-Hant', native: '繁體中文', zh: '繁体中文', short: '繁', htmlLang: 'zh-Hant', dir: 'ltr' },
  { code: 'en', native: 'English', zh: '英语', short: 'EN', htmlLang: 'en', dir: 'ltr' },
  { code: 'es', native: 'Español', zh: '西班牙语', short: 'ES', htmlLang: 'es', dir: 'ltr' },
  { code: 'fr', native: 'Français', zh: '法语', short: 'FR', htmlLang: 'fr', dir: 'ltr' },
  { code: 'de', native: 'Deutsch', zh: '德语', short: 'DE', htmlLang: 'de', dir: 'ltr' },
  { code: 'it', native: 'Italiano', zh: '意大利语', short: 'IT', htmlLang: 'it', dir: 'ltr' },
  { code: 'ru', native: 'Русский', zh: '俄语', short: 'RU', htmlLang: 'ru', dir: 'ltr' },
  { code: 'id', native: 'Bahasa Indonesia', zh: '印度尼西亚语', short: 'ID', htmlLang: 'id', dir: 'ltr' }
];
const LANG_CODES = new Set(LANGUAGES.map((x) => x.code));
const LANG_BY_CODE = new Map(LANGUAGES.map((x) => [x.code, x]));
const LOCALE_LOADERS = {
  es: () => import('./locales/es.js'),
  fr: () => import('./locales/fr.js'),
  de: () => import('./locales/de.js'),
  it: () => import('./locales/it.js'),
  ru: () => import('./locales/ru.js'),
  id: () => import('./locales/id.js')
};
const localeCache = new Map();
let lang = 'zh';
let langSeq = 0;
let observer = null;
const origText = new WeakMap();
const lastText = new WeakMap();
const origAttr = new WeakMap();
const lastAttr = new WeakMap();
let titleOrig = '';
let titleLast = '';

export function getLanguages() { return LANGUAGES.slice(); }
export function getLangMeta(code) { return LANG_BY_CODE.get(code || lang) || LANG_BY_CODE.get('zh'); }
export function isSupportedLang(code) { return LANG_CODES.has(code); }
export function isChineseLang(code) { const c = code || lang; return c === 'zh' || c === 'zh-Hant'; }
export function isLegacyEnLang(code) { const c = code || lang; return c !== 'zh' && c !== 'zh-Hant'; }

function normalizeLang(v) {
  if (LANG_CODES.has(v)) return v;
  if (v === 'zh-CN' || v === 'zh_CN' || v === 'zh-Hans') return 'zh';
  if (v === 'zh-TW' || v === 'zh_HK' || v === 'zh-TW-u') return 'zh-Hant';
  if (typeof v === 'string' && v.slice(0, 2) === 'en') return 'en';
  return '';
}

async function ensureLocale(code) {
  if (code === 'zh' || code === 'zh-Hant' || code === 'en') return true;
  if (localeCache.has(code)) return true;
  const loader = LOCALE_LOADERS[code];
  if (!loader) return false;
  try {
    const mod = await loader();
    const data = (mod && mod.default) || mod || {};
    const d = data.d && typeof data.d === 'object' ? data.d : data;
    const p = data.p && typeof data.p === 'object' ? data.p : {};
    const pairs = Object.keys(p).filter((k) => k.length >= 2).sort((a, b) => b.length - a.length).map((k) => [k, p[k], new RegExp('(^|[^A-Za-z])' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=$|[^A-Za-z])', 'g')]);
    localeCache.set(code, { d: d || {}, p, pairs, dyn: new Map() });
    return true;
  } catch (e) {
    try { console.warn('[i18n] locale load failed: ' + code, e); } catch (err) { /* ignore */ }
    return false;
  }
}

function readPref() {
  try {
    const studio = normalizeLang(localStorage.getItem(LANG_KEY) || '');
    if (studio) return studio;
    // 首次打开且未设置过 Studio 语言时，沿用旧版错题本已选的语言（旧版仅中/英）
    const legacy = normalizeLang(localStorage.getItem('cuoti:lang') || '');
    return legacy || 'zh';
  } catch (e) { return 'zh'; }
}
function savePref(v) {
  const code = LANG_CODES.has(v) ? v : 'zh';
  try {
    if (code === 'zh') localStorage.removeItem(LANG_KEY);
    else localStorage.setItem(LANG_KEY, code);
  } catch (e) { /* ignore */ }
  // 旧版内嵌错题本只认 zh / en；其他语种以内嵌英文化为兜底，外层翻译器再接管为当前语言
  const legacy = code === 'zh' || code === 'zh-Hant' ? 'zh' : 'en';
  try { localStorage.setItem('cuoti:lang', legacy); } catch (e) { /* ignore */ }
}
export function getLang() { return lang; }

function plural(n, one, many) { return n + ' ' + (Number(n) === 1 ? one : (many || one + 's')); }
function ago(n, unit) {
  n = Number(n);
  if (unit === '秒') return n <= 5 ? 'just now' : plural(n, 'second') + ' ago';
  if (unit === '分钟') return plural(n, 'minute') + ' ago';
  if (unit === '小时') return plural(n, 'hour') + ' ago';
  if (unit === '天') return plural(n, 'day') + ' ago';
  return rawFallback(n + ' ' + unit);
}
function rawFallback(s) { return s; }

const PATTERNS = [
  // 错题资料库：多选操作条 / 错题卷导出 / 文件夹计数
  [/^已选 (\d+) 道$/, (m) => m[1] + ' selected'],
  [/^错题卷已导出：(\d+) 道 · 用浏览器打开即可打印或存 PDF$/, (m) => 'Worksheet exported: ' + plural(m[1], 'mistake') + ' · open in a browser to print or save as PDF'],
  [/^已导出所选错题卷：(\d+) 道 · 用浏览器打开即可打印或存 PDF$/, (m) => 'Selected worksheet exported: ' + plural(m[1], 'mistake') + ' · open in a browser to print or save as PDF'],
  [/^错题资料库 · 已选 (\d+) 道$/, (m) => 'Mistake library · ' + m[1] + ' selected'],
  [/^选择这道错题：(.+)$/, (m) => 'Select mistake: ' + translateCore(m[1])],
  [/^(\d+) 道 · 刚刚$/, (m) => plural(m[1], 'mistake') + ' · just now'],
  [/^(\d+) 个 · (\d+) 道$/, (m) => plural(m[1], 'folder') + ' · ' + plural(m[2], 'mistake')],
  // 阅读题库 / 阅读训练
  [/^你的答案：(.+?) · 正确答案：(.+)$/, (m) => 'Your answer: ' + translateCore(m[1]) + ' · Correct answer: ' + translateCore(m[2])],
  [/^划掉选项 ([A-H])$/, (m) => 'Cross out option ' + m[1]],
  [/^已答 (\d+) \/ (\d+) 题$/, (m) => m[1] + ' / ' + m[2] + ' answered'],
  [/^已练 (\d+) \/ (\d+)$/, (m) => 'Practiced ' + m[1] + ' / ' + m[2]],
  [/^共 (\d+) 题 · (\d+) 套$/, (m) => plural(m[1], 'question') + ' · ' + plural(m[2], 'set')],
  [/^(\d+) 道 · 按照错题本原模板$/, (m) => plural(m[1], 'mistake') + ' · same template as notebook'],
  [/^题库有 (\d+) 处数据问题：(.+)$/, (m) => 'Bank has ' + plural(m[1], 'data issue') + ': ' + m[2]],
  [/^上次阅读训练还没做完：(.+)$/, (m) => 'Unfinished reading session: ' + translateCore(m[1])],
  [/^还有一场没做完的「(.+?)」。开始新的训练会覆盖上次断点，已完成的记录不受影响。$/, (m) => 'You still have an unfinished session: “' + translateCore(m[1]) + '”. Starting a new session will overwrite that checkpoint; completed records stay intact.'],
  [/^还有 (\d+) 题未提交，直接查看结果会按未作答处理。$/, (m) => plural(m[1], 'question') + ' not submitted — finishing now counts them as unanswered.'],
  [/^(.+?) · 已答 (\d+) \/ (\d+) 题$/, (m) => translateCore(m[1]) + ' · ' + m[2] + ' / ' + m[3] + ' answered'],
  [/^只练错题（(\d+)）$/, (m) => 'Retry mistakes (' + m[1] + ')'],
  [/^(\d+) 篇$/, (m) => plural(m[1], 'passage')],
  [/^(\d+) 套$/, (m) => plural(m[1], 'set')],
  [/^开始今日训练 · (\d+) 题$/, (m) => 'Start today\'s session · ' + plural(m[1], 'question')],
  [/^开始今日训练 (\d+) 题$/, (m) => 'Start today\'s session · ' + plural(m[1], 'question')],
  [/^开始今日数学训练 · (\d+) 题$/, (m) => 'Start math session · ' + plural(m[1], 'question')],
  [/^开始今日阅读训练 · (\d+) 题$/, (m) => 'Start reading session · ' + plural(m[1], 'question')],
  [/^开始数学训练 · (\d+) 题$/, (m) => 'Start math session · ' + plural(m[1], 'question')],
  [/^开始阅读训练 · (\d+) 题$/, (m) => 'Start reading session · ' + plural(m[1], 'question')],
  // 必须放在宽泛的“训练/回顾 · …”拆分规则之前，避免 数学训练错题横幅只翻译前缀
  [/^错题回顾 · 已收集 (\d+) 道数学训练错题$/, (m) => 'Mistake review · ' + plural(m[1], 'Math Training mistake') + ' saved'],
  [/^(.+?(?:训练|回顾)) · (.+)$/, (m) => translateCore(m[1]) + ' · ' + translateCore(m[2])],
  [/^数学专属 · (\d+) 类 (\d+) 项 · 已标 (\d+) \/ (\d+) 道( · XMind 导入)?$/, (m) => 'Math only · ' + m[1] + ' groups, ' + m[2] + ' causes · ' + m[3] + ' / ' + m[4] + ' mistakes labeled' + (m[5] ? ' · Imported from XMind' : '')],
  [/^开始练这 (\d+) 道数学错题$/, (m) => 'Practice ' + plural(m[1], 'math mistake')],
  [/^(\d+) 类专项分组$/, (m) => plural(m[1], 'topic group')],
  [/^(\d+) 篇错题$/, (m) => plural(m[1], 'notebook')],
  [/^上次练习还没做完：(.+)$/, (m) => 'Unfinished session: ' + translateCore(m[1])],
  [/^已作答 (\d+) \/ (\d+) 题 · 自动保存$/, (m) => m[1] + ' / ' + m[2] + ' answered · Autosaved'],
  [/^(\d+) 分钟$/, (m) => m[1] + ' min'],
  [/^(\d+) 小时 (\d+) 分$/, (m) => m[1] + 'h ' + m[2] + 'm'],
  [/^(\d+) 分 (\d+) 秒$/, (m) => m[1] + 'm ' + m[2] + 's'],
  [/^(\d+) 秒$/, (m) => m[1] + ' sec'],
  [/^专项练习 · Topic (\d+) · 第 (\d+) 题$/, (m) => 'Topic practice · Topic ' + m[1] + ' · Question ' + m[2]],
  [/^来源：(.+)$/, (m) => 'Source: ' + translateCore(m[1])],
  [/^(\d{4} [A-Z][a-z]{2}) (\d{4})年(\d{1,2})月\s*(北美|亚洲)([A-D])卷$/, (m) => m[1] + ' · ' + MONTHS[+m[3] - 1] + ' ' + m[2] + ' · ' + (m[4] === '北美' ? 'North America' : 'Asia') + ' Form ' + m[5]],
  [/^(\d{4})年(\d{1,2})月\s*(北美|亚洲)([A-D])卷 · (阅读|数学)( · .+)?$/, (m) => MONTHS[+m[2] - 1] + ' ' + m[1] + ' · ' + (m[3] === '北美' ? 'North America' : 'Asia') + ' Form ' + m[4] + ' · ' + (m[5] === '阅读' ? 'Reading' : 'Math') + (m[6] && m[6].indexOf('文字题纸') >= 0 ? ' · Question sheet' : (m[6] || ''))],
  [/^(.+) · 文字题纸$/, (m) => translateCore(m[1]) + ' · Question sheet'],
  [/^(.+) · (阅读|数学)$/, (m) => { const b = translateCore(m[1]); return b === m[1] ? m[0] : b + ' · ' + (m[2] === '阅读' ? 'Reading' : 'Math'); }],
  [/^还有一场没有做完的「(.+?)」。开始新试卷会覆盖上次断点，已经完成的记录不受影响。$/, (m) => 'You still have an unfinished session: “' + translateCore(m[1]) + '”. Starting a new paper will overwrite that checkpoint; completed records are unaffected.'],
  [/^还有一场没有做完的「(.+?)」。开始新专项会覆盖上次断点，已经完成的记录不受影响。$/, (m) => 'You still have an unfinished session: “' + translateCore(m[1]) + '”. Starting a new topic set will overwrite that checkpoint; completed records are unaffected.'],
  [/^还有一场没有做完的「(.+?)」。开始单题练习会覆盖上次断点，已经完成的记录不受影响。$/, (m) => 'You still have an unfinished session: “' + translateCore(m[1]) + '”. Starting single-question practice will overwrite that checkpoint; completed records are unaffected.'],
  [/^还有一场没有做完的「(.+?)」，开始错题回顾会覆盖上次断点。$/, (m) => 'You still have an unfinished session: “' + translateCore(m[1]) + '”. Starting mistake review will overwrite that checkpoint.'],
  [/^完成(.+?)？$/, (m) => 'Finish ' + translateCore(m[1]) + '?'],
  [/^(.+?)已作答 (\d+) \/ (\d+) 题(，还有 (\d+) 题未作答)?。提交后本模块答案锁定，并立即开始(.+?)（(\d+) 分钟）。$/, (m) => translateCore(m[1]) + ': ' + m[2] + ' / ' + m[3] + ' answered' + (m[5] ? ', ' + m[5] + ' unanswered' : '') + '. After submitting, this module’s answers lock and ' + translateCore(m[6]) + ' starts immediately (' + m[7] + ' min).'],
  [/^提交并进入(.+)$/, (m) => 'Submit & start ' + translateCore(m[1])],
  [/^全卷 (\d+) 题，已作答 (\d+) 题(，还有 (\d+) 题未作答)?。交卷后立即判分，不能再修改答案。$/, (m) => 'Paper: ' + plural(m[1], 'question') + ', ' + m[2] + ' answered' + (m[4] ? ', ' + m[4] + ' unanswered' : '') + '. Submitting scores immediately; answers can’t be changed.'],
  [/^本组完成：答对 (\d+) \/ (\d+) 题$/, (m) => 'Set complete: ' + m[1] + ' / ' + m[2] + ' correct'],
  [/^只重练错题（(\d+)）$/, (m) => 'Retry mistakes (' + m[1] + ')'],
  [/^已作答 (\d+) \/ (\d+) 题 · 计时仍在继续$/, (m) => m[1] + ' / ' + m[2] + ' answered · Timer still running'],
  [/^(\d+) 题未作答$/, (m) => m[1] + ' unanswered'],
  [/^录题 · (.+)$/, (m) => 'Recording · ' + translateCore(m[1])],
  [/^单题重练 · (.+?) · (阅读错题本|数学错题本) · (.+)$/, (m) => 'Single-question drill · ' + translateCore(m[1]) + ' · ' + translateCore(m[2]) + ' · ' + m[3]],
  [/^错题重练 · (.+?) · (阅读错题本|数学错题本) · (.+)$/, (m) => 'Mistake drill · ' + translateCore(m[1]) + ' · ' + translateCore(m[2]) + ' · ' + m[3]],
  [/^单题重练 · (.+)$/, (m) => 'Single-question drill · ' + translateCore(m[1])],
  [/^错题重练 · (.+)$/, (m) => 'Mistake drill · ' + translateCore(m[1])],
  [/^做题轨迹 · (.+)$/, (m) => 'Question trail · ' + translateCore(m[1])],
  [/^(.+) · 答案：(.+)$/, (m) => m[1] + ' · Answer: ' + translateCore(m[2])],
  [/^(阅读错题本|数学错题本) · 第 (\d+) \/ (\d+) 题$/, (m) => (m[1] === '阅读错题本' ? 'Reading Notebook' : 'Math Notebook') + ' · Question ' + m[2] + ' / ' + m[3]],
  [/^(.+?) · 第 (\d+) \/ (\d+) 题$/, (m) => translateCore(m[1]) + ' · Question ' + m[2] + ' / ' + m[3]],
  [/^(.+) 专项练习$/, (m) => translateCore(m[1]) + ' Topic Practice'],
  [/^正确答案：(.+)$/, (m) => 'Correct answer: ' + translateCore(m[1])],
  [/^(.+?) · 已完成$/, (m) => translateCore(m[1]) + ' · Completed'],
  [/^(.+?) · 未完成$/, (m) => translateCore(m[1]) + ' · Unfinished'],
  [/^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}) · (.+)$/, (m) => m[1] + ' · ' + translateCore(m[2])],
  [/^(.+?)（(\d+)–(\d+)）$/, (m) => { const b = translateCore(m[1]); return b === m[1] ? m[0] : b + ' (' + m[2] + '–' + m[3] + ')'; }],
  [/^讲义 (.+)$/, (m) => 'Handout ' + translateCore(m[1])],
  [/^选项 ([A-H])$/, (m) => 'Option ' + m[1]],
  [/^题目图片 (\d+)$/, (m) => 'Question image ' + m[1]],
  [/^解析图片 (\d+)$/, (m) => 'Solution image ' + m[1]],
  [/^共 (\d+) 题 · 已答 (\d+) · 未答 (\d+) · 标记 (\d+)$/, (m) => plural(m[1], 'question') + ' total · ' + m[2] + ' answered · ' + m[3] + ' unanswered · ' + m[4] + ' marked'],
  [/^(.+) · 用时 (.+) · (\d+) 题 · 正确率 (.+)$/, (m) => m[1] + ' · Time ' + translateCore(m[2]) + ' · ' + plural(m[3], 'question') + ' · Accuracy ' + m[4]],
  [/^用时 (.+)$/, (m) => 'Time ' + translateCore(m[1])],
  [/^(\d+) 题已更新$/, (m) => plural(m[1], 'question') + ' updated'],
  [/^只练本场未做对 (\d+) 题$/, (m) => 'Practice missed (' + m[1] + ')'],
  [/^按已作答 (\d+) 题计算，未作答不计入$/, (m) => 'Based on ' + plural(m[1], 'answered question') + '; unanswered excluded'],
  [/^你的答案：(.+?) · 参考答案：(.+?)( · 用时 (.+))?$/, (m) => 'Your answer: ' + translateCore(m[1]) + ' · Reference: ' + translateCore(m[2]) + (m[4] ? ' · Time ' + translateCore(m[4]) : '')],
  [/^还有 (\d+) 题未作答(.*)$/, (m) => m[1] + ' unanswered' + translateCore(m[2] || '')],
  [/^(\d+) 题待自评$/, (m) => plural(m[1], 'question') + ' awaiting self-grade'],
  [/^阅读 (\d+) 道占 (\d+)%，数学 (\d+) 道占 (\d+)%$/, (m) => 'Reading ' + m[1] + ' (' + m[2] + '%), Math ' + m[3] + ' (' + m[4] + '%)'],
  [/^(\d+) 道 · 未完成$/, (m) => m[1] + ' mistakes · unfinished'],
  [/^Topic (\d+) · (.+)$/, (m) => 'Topic ' + m[1] + ' · ' + translateCore(m[2])],
  [/^今日计划 · (.+)$/, (m) => 'Today\'s plan · ' + m[1]],
  [/^未练习 → 又错了 → 到期复习，共 (\d+) 道$/, (m) => 'New → Wrong again → Due · ' + m[1] + ' total'],
  [/^(\d+) 篇错题 · 共 (\d+) 道$/, (m) => plural(m[1], 'notebook') + ' · ' + plural(m[2], 'mistake')],
  [/^共 (\d+) 本 · (\d+) 道$/, (m) => plural(m[1], 'notebook') + ' · ' + plural(m[2], 'mistake')],
  [/^打开并编辑错题本：(.+)$/, (m) => 'Open and edit notebook: ' + translateCore(m[1])],
  [/^共 (\d+) 道错题$/, (m) => plural(m[1], 'mistake')],
  [/^共 (\d+) 道 · 数学与阅读$/, (m) => m[1] + ' mistakes · Math & Reading'],
  [/^\/ (\d+) 道数学错题$/, (m) => '/ ' + m[1] + ' math mistakes'],
  [/^(\d+) 题 · 未重做$/, (m) => plural(m[1], 'question') + ' · not redone'],
  [/^答案 ([A-H])$/, (m) => 'Answer ' + m[1]],
  [/^答案 (.+)$/, (m) => 'Answer ' + translateCore(m[1])],
  [/^关键词：(.+)$/, (m) => 'Keyword: ' + translateCore(m[1])],
  [/^已作答 (\d+) \/ (\d+) 题$/, (m) => m[1] + ' / ' + m[2] + ' answered'],
  [/^第 (\d+) \/ (\d+) 题 · (回答正确|回答错误)$/, (m) => 'Question ' + m[1] + ' / ' + m[2] + ' · ' + (m[3] === '回答正确' ? 'Correct' : 'Incorrect')],
  [/^(.+?) · 第 (\d+) \/ (\d+) 题 · (回答正确|回答错误)$/, (m) => translateCore(m[1]) + ' · Question ' + m[2] + ' / ' + m[3] + ' · ' + (m[4] === '回答正确' ? 'Correct' : 'Incorrect')],
  [/^第 (\d+) \/ (\d+) 题$/, (m) => 'Question ' + m[1] + ' / ' + m[2]],
  [/^第 (\d+) 题 \/ 共 (\d+) 题$/, (m) => 'Question ' + m[1] + ' of ' + m[2]],
  [/^第 (\d+) 题$/, (m) => 'Question ' + m[1]],
  [/^你的答案：(.+?)\s+正确答案：(.+)$/, (m) => 'Your answer: ' + translateCore(m[1]) + '   Correct answer: ' + translateCore(m[2])],
  [/^已作答 (\d+) \/ (\d+) 题(.*)$/, (m) => m[1] + ' / ' + m[2] + ' answered' + translateCore(m[3])],
  [/^(\(\d+\) 道题)$/, (m) => '(' + m[1].match(/\d+/)[0] + ' questions)'],
  [/^」（(\d+) 道题），建议开一组错因专项。$/, (m) => '” (' + plural(m[1], 'question') + ') — try a focused drill.'],
  [/^」（(\d+) 道题），重做正确率 (\d+)%（含 (\d+) 题待自评）。$/, (m) => '” (' + plural(m[1], 'question') + '), ' + m[2] + '% retry accuracy (' + m[3] + ' awaiting self-grade).'],
  [/^」（(\d+) 道题），重做正确率 (\d+)%。$/, (m) => '” (' + plural(m[1], 'question') + '), ' + m[2] + '% retry accuracy.'],
  [/^」：掌握率 (\d+)%，共 (\d+) 道题。$/, (m) => '”: ' + m[1] + '% mastery, ' + plural(m[2], 'question') + '.'],
  [/^有 (\d+) 道题最近一次重做仍出错，明天会回到重做队列，先看解析再练一遍。$/, (m) => plural(m[1], 'question') + ' were still wrong on the last retry and will return to the queue tomorrow — review the explanation, then try again.'],
  [/^有 (\d+) 道题最近一次重做仍出错/, (m) => plural(m[1], 'question') + ' still wrong on last retry'],
  [/^已连续 (\d+) 天保持练习，今天目标 (\d+) 题。$/, (m) => 'Practiced ' + m[1] + ' days in a row; today\'s goal is ' + plural(m[2], 'question') + '.'],
  [/^当前已标注考点都已掌握，隔几天抽查一次保持手感即可。$/, () => 'All labeled topics are mastered — do a quick spot check every few days to keep them fresh.'],
  [/^完成第一场练习后，这里会根据正确率、错因和掌握度生成针对性的学习建议。$/, () => 'Finish your first practice and tailored study suggestions will appear here based on accuracy, causes and mastery.'],
  [/^(\d{2}:\d{2}) · (\d{1,2}) 月 (\d{1,2}) 日 · (周[一二三四五六日])$/, (m) => m[1] + ' · ' + MONTHS[+m[2] - 1] + ' ' + (+m[3]) + ' · ' + (WEEKDAYS[m[4]] || m[4])],
  [/^(\d{1,2}) 月 (\d{1,2}) 日 · (周[一二三四五六日])$/, (m) => MONTHS[+m[1] - 1] + ' ' + (+m[2]) + ' · ' + (WEEKDAYS[m[3]] || m[3])],
  [/^(\d+) 月 (\d+) 日(.*)$/, (m) => MONTHS[+m[1] - 1] + ' ' + (+m[2]) + (m[3] || '')],
  [/^(\d{4})年(\d{1,2})月\s*(北美|亚洲)([A-D])卷$/, (m) => MONTHS[+m[2] - 1] + ' ' + m[1] + ' · ' + (m[3] === '北美' ? 'North America' : 'Asia') + ' Form ' + m[4]],
  [/^· (\d{4})年(\d{1,2})月\s*(北美|亚洲)([A-D])卷$/, (m) => '· ' + MONTHS[+m[2] - 1] + ' ' + m[1] + ' · ' + (m[3] === '北美' ? 'North America' : 'Asia') + ' Form ' + m[4]],
  [/^(\d+) 题 · 建议 (\d+) 分钟$/, (m) => plural(m[1], 'question') + ' · Est. ' + m[2] + ' min'],
  [/^Unit (\d+) · (.+) · (\d+) 题$/, (m) => 'Unit ' + m[1] + ' · ' + translateCore(m[2]) + ' · ' + plural(m[3], 'question')],
  // 日期 / 时间
  [/^(\d{1,2}) 月 (\d{1,2}) 日$/, (m) => MONTHS[+m[1] - 1] + ' ' + (+m[2])],
  [/^今天 (\d{1,2}:\d{2})$/, (m) => 'Today ' + m[1]],
  [/^(\d{4}-\d{2}-\d{2})：(\d+) 道$/, (m) => m[1] + ': ' + plural(m[2], 'question')],
  [/^(\d{4}-\d{2}-\d{2})：(\d+) 题$/, (m) => m[1] + ': ' + plural(m[2], 'question')],
  [/^(\d{4}-\d{2}-\d{2})：还没到这一天，暂无记录$/, (m) => m[1] + ': Not reached yet — no records'],
  [/^(\d{1,2})\/(\d{1,2})：阅读错题 (\d+) 道 · 作答 (\d+) 题$/, (m) => MONTHS[+m[1] - 1] + ' ' + (+m[2]) + ': ' + plural(m[3], 'reading mistake') + ' · ' + m[4] + ' answered'],
  [/^近 (\d+) 天$/, (m) => 'Last ' + m[1] + ' days'],
  [/^近 (\d+) 天共 (\d+) 场$/, (m) => plural(m[2], 'session') + ' in the last ' + m[1] + ' days'],
  [/^从 (\d{4}-\d{2}-\d{2}) 到 今天$/, (m) => m[1] + ' – today'],
  [/^(\d+) 月$/, (m) => MONTHS[+m[1] - 1]],
  // 相对更新
  [/^· (\d+) (秒|分钟|小时|天)前更新$/, (m) => '· Updated ' + ago(m[1], m[2])],
  [/^· (\d+) (秒|分钟|小时|天)前$/, (m) => '· ' + ago(m[1], m[2])],
  [/^(\d+) (秒|分钟|小时|天)前$/, (m) => ago(m[1], m[2])],
  [/^· 刚刚更新$/, () => '· Updated just now'],
  [/^刚刚更新$/, () => 'Updated just now'],
  // 错题本文档卡片：数量 + 相对更新（如「3 道错题 · 刚刚更新」「2 道错题 · 1 小时前更新」）
  [/^(\d+) 道错题 · 刚刚更新$/, (m) => plural(m[1], 'mistake') + ' · updated just now'],
  [/^(\d+) 道错题 · (\d+) (秒|分钟|小时|天)前更新$/, (m) => plural(m[1], 'mistake') + ' · updated ' + ago(m[2], m[3])],
  [/^近 (\d+) 天正确率$/, (m) => m[1] + '-day accuracy'],
  [/^已练习 (\d+) 道$/, (m) => 'Practiced ' + m[1]],
  [/^已答 (\d+) 题$/, (m) => 'Answered ' + m[1]],
  [/^重做正确率 (—|\d+%)$/, (m) => 'Retry accuracy ' + m[1]],
  [/^(阅读|数学) · 间隔 (\d+) 天 · (.+)练过$/, (m) => (m[1] === '阅读' ? 'Reading' : 'Math') + ' · every ' + m[2] + ' days · practiced ' + translateCore(m[3])],
  [/^(刚刚|\d+ (?:秒|分钟|小时|天)前)练过$/, (m) => 'Practiced ' + translateCore(m[1])],
  // 题量 / 错题数 / 专项数
  [/^(\d+) 题$/, (m) => plural(m[1], 'question')],
  [/^(\d+) 道题$/, (m) => plural(m[1], 'question')],
  [/^(\d+) 道错题$/, (m) => plural(m[1], 'mistake')],
  [/^(\d+) 道$/, (m) => plural(m[1], 'mistake')],
  [/^(\d+) 题 \/ 天$/, (m) => plural(m[1], 'question') + ' / day'],
  [/^(\d+) 道 \/ 天$/, (m) => plural(m[1], 'mistake') + ' / day'],
  [/^(\d+) 题次$/, (m) => plural(m[1], 'attempt')],
  [/^(\d+) 个专项$/, (m) => plural(m[1], 'focus area')],
  [/^(\d+) 个专项 · (\d+) 题$/, (m) => plural(m[1], 'focus area') + ' · ' + plural(m[2], 'question')],
  [/^(\d+) 个专项 · (\d+) 题次$/, (m) => plural(m[1], 'focus area') + ' · ' + plural(m[2], 'attempt')],
  [/^([\d,]+) 道题 · ([\d,]+) 个专项 · ([\d,]+) 套单元卷 · ([\d,]+) 题全真模考（(\d+) 模块 × (\d+) 分钟）$/, (m) => m[1] + ' questions · ' + m[2] + ' topics · ' + m[3] + ' unit papers · ' + m[4] + '-question full mock (' + m[5] + ' modules × ' + m[6] + ' min)'],
  [/^([\d,]+) 道题按 ([\d,]+) 个专项练，也可以直接开一套单元卷或 ([\d,]+) 题全真模考，答完立即判分。$/, (m) => 'Practice ' + m[1] + ' questions by ' + m[2] + ' topics, or start a unit paper or the ' + m[3] + '-question full mock — instant scoring.'],
  [/^(\d+) 个专项 · (\d+) 题；提交本题立即判分并显示答案与解析提示$/, (m) => m[1] + ' topics · ' + m[2] + ' questions; submit to score instantly and see answers and hints'],
  [/^(\d+) 个专项 · (\d+) 题$/, (m) => m[1] + ' topics · ' + m[2] + ' questions'],
  [/^(\d+) 题 · 2 模块$/, (m) => m[1] + ' questions · 2 modules'],
  [/^(\d+) 个文档$/, (m) => plural(m[1], 'document')],
  [/^(\d+) 个文档 · 点击卡片可筛选该文档$/, (m) => plural(m[1], 'document') + ' · click a card to filter by document'],
  [/^(\d+) 张卡片$/, (m) => plural(m[1], 'card')],
  [/^(\d+) 条记录$/, (m) => plural(m[1], 'record')],
  [/^(\d+) 道待继续$/, (m) => m[1] + ' to resume'],
  [/^(\d+) 道 · 已掌握 (\d+) 道 · 今日待重做 (\d+) 道$/, (m) => plural(m[1], 'mistake') + ' · ' + m[2] + ' mastered · ' + m[3] + ' to redo today'],
  [/^共 (\d+) 道 · 已掌握 (\d+) 道$/, (m) => plural(m[1], 'mistake') + ' · ' + m[2] + ' mastered'],
  [/^(\d+) 道错题 · 已练 (\d+) 题次$/, (m) => plural(m[1], 'mistake') + ' · ' + plural(m[2], 'attempt')],
  [/^(\d+) 道 · (.+)$/, (m) => plural(m[1], 'mistake') + ' · ' + translateCore(m[2])],
  [/^(\d+) 个专项训练$/, (m) => plural(m[1], 'focus area')],
  [/^(\d+) 道可练题目$/, (m) => m[1] + ' questions available'],
  [/^(\d+) 道错题等你重做$/, (m) => plural(m[1], 'mistake') + ' waiting to be redone'],
  [/^(\d+) 道题，先清队列再开新题。$/, (m) => plural(m[1], 'question') + ' — clear the queue before starting new ones.'],
  [/^(\d+) 个文档 · 点击卡片可筛选该文档$/, (m) => plural(m[1], 'document') + ' · click a card to filter by document'],
  // 掌握 / 进度
  [/^已掌握 (\d+) \/ (\d+)$/, (m) => 'Mastered ' + m[1] + ' / ' + m[2]],
  [/^(\d+)\/(\d+) 已掌握$/, (m) => m[1] + '/' + m[2] + ' mastered'],
  [/^已掌握 (\d+(?:\.\d+)?)%$/, (m) => m[1] + '% mastered'],
  [/^掌握率 (\d+(?:\.\d+)?)%$/, (m) => 'Mastery ' + m[1] + '%'],
  [/^(\d+)% 正确率$/, (m) => m[1] + '% accuracy'],
  [/^正确率 (\d+(?:\.\d+)?)%$/, (m) => 'Accuracy ' + m[1] + '%'],
  [/^(\d+) 分$/, (m) => m[1] + ' pts'],
  [/^得分 (\d+)$/, (m) => 'Score ' + m[1]],
  // 连续打卡 / 今日
  [/^连续 (\d+) 天$/, (m) => m[1] + (m[1] === '1' ? ' day' : ' days') + ' in a row'],
  [/^连续打卡 (\d+) 天$/, (m) => m[1] + (m[1] === '1' ? ' day' : ' days') + ' in a row'],
  [/^再刷 (\d+) 题就达标$/, (m) => m[1] + ' more questions to reach today\'s goal'],
  [/^今日待重做 (\d+)$/, (m) => 'To redo today ' + m[1]],
  [/^从未练习 (\d+)$/, (m) => 'Never practiced ' + m[1]],
  [/^待重做 (\d+)$/, (m) => 'To redo ' + m[1]],
  [/^待复习 (\d+)$/, (m) => 'Due ' + m[1]],
  [/^已掌握 (\d+)$/, (m) => 'Mastered ' + m[1]],
  [/^数学 (\d+)$/, (m) => 'Math ' + m[1]],
  [/^阅读 (\d+)$/, (m) => 'Reading ' + m[1]],
  [/^全部 (\d+)$/, (m) => 'All ' + m[1]],
  [/^真题模考 (\d+)$/, (m) => 'Mock exams ' + m[1]],
  [/^今日目标 · (\d+)$/, (m) => 'Today\'s goal · ' + m[1]],
  [/^建议 (\d+) 分钟$/, (m) => 'Est. ' + m[1] + ' min'],
  [/^预计 约 (\d+) 分钟$/, (m) => 'Est. about ' + m[1] + ' min'],
  [/^建议 约 (\d+) 分钟$/, (m) => 'Est. about ' + m[1] + ' min'],
  [/^日均 (\d+(?:\.\d+)?) 道$/, (m) => 'Daily avg ' + m[1] + ' mistakes'],
  [/^(\d+) 天$/, (m) => m[1] + ' days'],
  [/^(\d+) 个专项$/, (m) => m[1] + ' focus areas'],
  [/^已掌握 等待复习$/, () => 'Mastered · waiting for review'],
  [/^活跃 (\d+) \/ (\d+) 天$/, (m) => 'Active ' + m[1] + ' / ' + m[2] + ' days'],
  [/^已连续打卡$/, () => 'Current streak'],
  // 错因 / 专项动态提示
  [/^「(.+)」：掌握率 (\d+)%，共 (\d+) 道题。$/, (m) => '“' + translateCore(m[1]) + '”: ' + m[2] + '% mastery, ' + plural(m[3], 'question') + '.'],
  [/^「(.+)」（(\d+) 道题），建议开一组错因专项。$/, (m) => '“' + translateCore(m[1]) + '” (' + plural(m[2], 'question') + ') — try a focused drill.'],
  [/^「(.+)」还有 (\d+) 道待重做$/, (m) => '“' + translateCore(m[1]) + '” has ' + m[2] + ' to redo'],
  [/^错因专项 · 集中练习被标记为「(.+)」的错题。$/, (m) => 'Cause drill · Practice mistakes marked “' + translateCore(m[1]) + '”.'],
  [/^出现最多的错因是「(.+)$/, (m) => 'Most common cause: “' + translateCore(m[1])],
  [/^当前最薄弱的考点是「(.+)$/, (m) => 'Weakest topic: “' + translateCore(m[1])],
  [/^今日目标 (\d+) \/ (\d+) 题$/, (m) => 'Today\'s goal ' + m[1] + ' / ' + m[2] + ' questions'],
  [/^(\d+) \/ (\d+) 题$/, (m) => m[1] + ' / ' + m[2] + ' questions'],
  [/^\/ (\d+) 题$/, (m) => '/ ' + m[1] + ' questions'],
  [/^已经完成 (\d+) \/ (\d+) 题$/, (m) => 'Completed ' + m[1] + ' / ' + m[2] + ' questions'],
  [/^完成 (\d+) \/ (\d+)$/, (m) => 'Done ' + m[1] + ' / ' + m[2]],
  [/^第 (\d+) 题 \/ 共 (\d+) 题$/, (m) => 'Question ' + m[1] + ' of ' + m[2]],
  [/^(\d+) \/ (\d+) 张$/, (m) => m[1] + ' / ' + m[2] + ' cards'],
  [/^(\d+) \/ (\d+)$/, (m) => m[1] + ' / ' + m[2]],
  [/^近 (\d+) 天暂无作答记录$/, (m) => 'No activity in the last ' + m[1] + ' days'],
  [/^近 (\d+) 天 · 蓝线每日 · 虚线日均$/, (m) => 'Last ' + m[1] + ' days · solid: daily · dashed: avg'],
  [/^当前 (\d+) 个$/, (m) => m[1] + ' shown'],
  // XMind 导入预览 / 结果提示
  [/^(.+) · (\d+) 个画布 · XMind$/, (m) => m[1] + ' · ' + plural(m[2], 'sheet') + ' · XMind'],
  [/^共 (\d+) 类 · (\d+) 条$/, (m) => plural(m[1], 'category', 'categories') + ' · ' + plural(m[2], 'item')],
  [/^(\d+) 组 · (\d+) 条$/, (m) => plural(m[1], 'group') + ' · ' + plural(m[2], 'item')],
  [/^(.+) 等 (\d+) 条$/, (m) => m[1] + ' · ' + m[2] + ' total'],
  [/^该大类还有 (\d+) 个分组，导入后会完整保存$/, (m) => 'This category has ' + m[1] + ' more ' + (Number(m[1]) === 1 ? 'group' : 'groups') + '; the full content will be saved'],
  [/^还有 (\d+) 个大类，导入后会完整保存$/, (m) => m[1] + ' more ' + (Number(m[1]) === 1 ? 'category' : 'categories') + '; the full content will be saved'],
  [/^保留现有错因库，追加新分组 \/ 新条目 · 合并后 (\d+) 类 · (\d+) 项$/, (m) => 'Keep the current cause library and add new groups / items · ' + plural(m[1], 'category', 'categories') + ' · ' + plural(m[2], 'item') + ' after merging'],
  [/^只保留这份 XMind 内容（替换前自动备份，(\d+) 类 · (\d+) 项）$/, (m) => 'Keep only this XMind content (auto-backup before replacing, ' + plural(m[1], 'category', 'categories') + ' · ' + plural(m[2], 'item') + ')'],
  [/^导入只修改错因分类树；错题本里的错题和已记录的错因次数不会被删除。 XMind 节点数量超过上限，已按上限截断导入。$/, () => 'Importing only updates the cause tree; notebook mistakes and recorded cause counts are kept. This XMind file exceeded the node limit, so the import was truncated.'],
  [/^已替换错因库：(\d+) 大类 · (\d+) 条错因$/, (m) => 'Cause library replaced: ' + plural(m[1], 'category', 'categories') + ' · ' + plural(m[2], 'cause')],
  [/^已合并 XMind：新增 (\d+) 条错因（共 (\d+) 类 (\d+) 项）$/, (m) => 'XMind merged: ' + plural(m[1], 'new cause') + ' (' + plural(m[2], 'category', 'categories') + ', ' + plural(m[3], 'item') + ' total)'],
  [/^这个文件有 (.+)，超过了 48MB 上限。请确认选择的是从 XMind 导出的 \.xmind 文件。$/, (m) => 'This file is ' + m[1] + ', over the 48MB limit. Make sure you selected an .xmind file exported from XMind.'],
  [/^XMind 文件使用了不支持的压缩方式（(.+)）$/, (m) => 'The XMind file uses unsupported compression (' + m[1] + ')'],
  [/^导入没有保存：(.+)$/, (m) => 'Import was not saved: ' + translateCore(m[1])],
  [/^共 (\d+) 道$/, (m) => plural(m[1], 'question')],
  [/^撤销排除选项 ([A-H])$/, (m) => 'Undo elimination for option ' + m[1]],
  [/^模块([一二三四五六]) · 共 (\d+) 题$/, (m) => 'Module ' + ({ '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6 }[m[1]] || m[1]) + ' · ' + plural(m[2], 'question')],
  // 刷词 / 词库
  [/^(\d+) 词$/, (m) => plural(m[1], 'word')],
  [/^(\d+) 题$/, (m) => plural(m[1], 'question')],
  [/^第 (\d+) 组$/, (m) => 'Group ' + m[1]],
  [/^(\d+) \/ (\d+) 已掌握$/, (m) => m[1] + ' / ' + m[2] + ' mastered'],
  [/^LV\.(\d+) (.+)$/, (m) => 'LV.' + m[1] + ' ' + translateCore(m[2])],
  [/^(.+) XP · 距下一级 (\d+) XP$/, (m) => m[1] + ' XP · ' + m[2] + ' XP to next level'],
  [/^今天，再完成 (\d+) 题$/, (m) => 'Do ' + plural(m[1], 'more question') + ' today'],
  [/^(\d+) \/ (\d+) 题 · 未练过的词与错词会被优先安排$/, (m) => m[1] + ' / ' + m[2] + ' questions · new and missed words come first'],
  [/^显示 (\d+) \/ (\d+) 个词条 · 已掌握 (\d+) 个$/, (m) => 'Showing ' + m[1] + ' / ' + m[2] + ' words · ' + m[3] + ' mastered'],
  [/^第 (\d+) \/ (\d+) 题 · 能量 (\d+)$/, (m) => 'Question ' + m[1] + ' / ' + m[2] + ' · Energy ' + m[3]],
  [/^连击 × (\d+)$/, (m) => 'Streak × ' + m[1]],
  [/^连接成功，(\d+) 连击$/, (m) => 'Connected — ' + m[1] + ' streak'],
  [/^(.+) #(\d+) · 掌握度 (\d+)\/5$/, (m) => translateCore(m[1]) + ' #' + m[2] + ' · Mastery ' + m[3] + '/5'],
  [/^词根助记：(.+)$/, (m) => 'Mnemonic: ' + m[1]],
  [/^来源：(.+)$/, (m) => 'Source: ' + m[1]],
  [/^本轮 (\d+) 个联结需要加固。先做一次错词专项，再继续闯关。$/, (m) => plural(m[1], 'link') + ' from this round need reinforcing. Do a Review Drill first, then keep going.'],
  [/^(蓝色近义词|机经核心|SAT800) 词$/, (m) => translateCore(m[1]) + ' word'],
  [/^朗读 (.+)$/, (m) => 'Speak ' + m[1]],
  // 账户安全 / 错题本列表
  [/^登录方式：(.+)$/, (m) => 'Sign-in method: ' + translateCore(m[1])],
  [/^上次同步：(.+)$/, (m) => 'Last sync: ' + translateCore(m[1])],
  [/^同步提示：(.+)$/, (m) => 'Sync note: ' + translateCore(m[1])],
  // 云端备份状态卡（时间 + 模式 + 待备份提示 + 自动备份倒计时）
  [/^上次备份：(.+?) · 手动备份模式( · 有本机改动待备份)?$/, (m) => 'Last backup: ' + translateCore(m[1]) + ' · Manual backup mode' + (m[2] ? ' · Local changes waiting to back up' : '')],
  [/^上次备份：(.+?) · 下次自动备份约 (\d+) 分钟后$/, (m) => 'Last backup: ' + translateCore(m[1]) + ' · Next auto backup in about ' + m[2] + ' min'],
  [/^上次备份：(.+?) · 下次自动备份约 (\d+) 小时后$/, (m) => 'Last backup: ' + translateCore(m[1]) + ' · Next auto backup in about ' + m[2] + 'h'],
  [/^上次备份：(.+?) · 下次自动备份约 (\d+) 天后$/, (m) => 'Last backup: ' + translateCore(m[1]) + ' · Next auto backup in about ' + m[2] + ' days'],
  [/^上次备份：(.+?) · 下次自动备份即将进行$/, (m) => 'Last backup: ' + translateCore(m[1]) + ' · Next auto backup coming up'],
  [/^上次备份：(.+?) · 首次自动备份即将进行$/, (m) => 'Last backup: ' + translateCore(m[1]) + ' · First auto backup coming soon'],
  [/^上次备份：(.+)$/, (m) => 'Last backup: ' + translateCore(m[1])],
  [/^(\d+) 本错题本 · 共 (\d+) 道$/, (m) => plural(m[1], 'notebook') + ' · ' + plural(m[2], 'question')],
  [/^(.+) (\d+)$/, (m) => { const base = translateCore(m[1]); return base === m[1] ? m[0] : base + ' ' + m[2]; }]
];

function translateCore(core) {
  if (Object.prototype.hasOwnProperty.call(EN, core)) return EN[core];
  for (let i = 0; i < PATTERNS.length; i++) {
    const m = core.match(PATTERNS[i][0]);
    if (m) {
      try { return PATTERNS[i][1](m); } catch (e) { return core; }
    }
  }
  return core;
}

// 繁体中文：常用词优先（避免单字「里→裡」误转固定词），其余按简繁字映射
const HANT_PHRASES = [
  ['公里', '公里'], ['里面', '裡面'], ['这里', '這裡'], ['那里', '那裡'], ['哪里', '哪裡'],
  ['心里', '心裡'], ['手里', '手裡'], ['家里', '家裡'], ['夜里', '夜裡'], ['里头', '裡頭'],
  ['软件', '軟體'], ['硬件', '硬體'], ['网络', '網路'], ['账户', '帳戶'], ['登录', '登入'],
  ['设置', '設定'], ['视频', '影片'], ['程序', '程式'], ['内存', '記憶體'], ['质量', '品質'],
  ['信息', '資訊'], ['数据', '資料'], ['默认', '預設'], ['鼠标', '滑鼠'], ['打印', '列印']
].sort((a, b) => b[0].length - a[0].length);
function toTraditional(raw) {
  let str = String(raw == null ? '' : raw);
  if (!/[\u4e00-\u9fff]/.test(str)) return str;
  const slots = [];
  for (let i = 0; i < HANT_PHRASES.length; i++) {
    const pair = HANT_PHRASES[i];
    if (str.indexOf(pair[0]) < 0) continue;
    str = str.split(pair[0]).join('\u0000' + slots.length + '\u0001');
    slots.push(pair[1]);
  }
  let out = '';
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === '\u0000') {
      const end = str.indexOf('\u0001', i + 1);
      if (end > i) {
        const idx = Number(str.slice(i + 1, end));
        if (idx >= 0 && idx < slots.length) { out += slots[idx]; i = end; continue; }
      }
    }
    const cp = str.charCodeAt(i);
    out += (cp >= 0x4e00 && cp <= 0x9fff && ZH_HANT_MAP[ch]) ? ZH_HANT_MAP[ch] : ch;
  }
  return out;
}

function localizeEnglish(text) {
  const loc = localeCache.get(lang);
  if (!loc) return text;
  if (Object.prototype.hasOwnProperty.call(loc.d, text)) return loc.d[text];
  if (Object.prototype.hasOwnProperty.call(loc.p, text)) return loc.p[text];
  const cached = loc.dyn.get(text);
  if (cached !== undefined) return cached;
  let out = text;
  for (let i = 0; i < loc.pairs.length; i++) {
    const pair = loc.pairs[i];
    if (out.indexOf(pair[0]) < 0) continue;
    out = out.replace(pair[2], (m, pre) => pre + pair[1]);
  }
  loc.dyn.set(text, out);
  return out;
}

// 纯英文基准翻译：不依赖运行时语言状态，供首屏门禁等早于 startI18n 运行的模块兜底翻译中文提示
export function translateToEnglish(raw) {
  const str = String(raw == null ? '' : raw);
  if (!/[\u4e00-\u9fff]/.test(str)) return str;
  const lead = (str.match(/^\s*/) || [''])[0];
  const trail = (str.match(/\s*$/) || [''])[0];
  const core = str.replace(/\s+/g, ' ').trim();
  if (!core) return str;
  return lead + translateCore(core) + trail;
}

export function translateText(raw) {
  if (raw == null || lang === 'zh') return raw;
  const str = String(raw);
  if (lang === 'zh-Hant') return toTraditional(str);
  const hasCjk = /[\u4e00-\u9fff]/.test(str);
  if (lang === 'en') {
    if (!hasCjk) return str;
    const lead = (str.match(/^\s*/) || [''])[0];
    const trail = (str.match(/\s*$/) || [''])[0];
    const core = str.replace(/\s+/g, ' ').trim();
    if (!core) return str;
    const out = translateCore(core);
    if (out === core) return str;
    return lead + out + trail;
  }
  if (!hasCjk) return localizeEnglish(str);
  const lead = (str.match(/^\s*/) || [''])[0];
  const trail = (str.match(/\s*$/) || [''])[0];
  const core = str.replace(/\s+/g, ' ').trim();
  if (!core) return str;
  const base = translateCore(core);
  if (base === core) return str;
  return lead + localizeEnglish(base) + trail;
}

const SKIP_TAGS = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEXTAREA: 1, OPTION: 0 };
const ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];
const htmlState = new WeakMap();
function localizeEnHtml(el) {
  if (!el.hasAttribute || !el.hasAttribute('data-en-html')) return;
  const cur = el.innerHTML;
  let st = htmlState.get(el);
  if (!st) { st = { orig: cur, mode: 'orig' }; htmlState.set(el, st); }
  if (lang === 'zh' || lang === 'zh-Hant') {
    // 中文（含繁体）用中文原文，繁体随后交给 translateTree 做简繁转换
    if (st.mode !== 'orig') { el.innerHTML = st.orig; st.mode = 'orig'; }
  } else if (st.mode !== 'en') {
    // 英文及其他语种用英文基准 HTML，再由 translateTree 精确命中语言包（缺词时兜底英文而不是露出中文）
    el.innerHTML = el.getAttribute('data-en-html');
    st.mode = 'en';
  }
}

function parentSkipped(node) {
  let p = node.parentElement;
  while (p) {
    if (p.hasAttribute && (p.hasAttribute('data-no-i18n') || p.classList.contains('st-brand-mark') || p.classList.contains('boot-mark'))) return true;
    p = p.parentElement;
  }
  return false;
}

function localizeTextNode(node) {
  const cur = node.nodeValue;
  let orig = origText.get(node);
  const last = lastText.get(node);
  if (orig === undefined || (last !== undefined && cur !== last)) orig = cur;
  origText.set(node, orig);
  const out = translateText(orig);
  if (out !== cur) node.nodeValue = out;
  lastText.set(node, out);
}

function localizeAttr(el, name) {
  const cur = el.getAttribute(name);
  if (cur == null) return;
  let map = origAttr.get(el);
  if (!map) { map = {}; origAttr.set(el, map); }
  let lastMap = lastAttr.get(el);
  if (!lastMap) { lastMap = {}; lastAttr.set(el, lastMap); }
  if (map[name] === undefined || (lastMap[name] !== undefined && cur !== lastMap[name])) map[name] = cur;
  const out = translateText(map[name]);
  if (out !== cur) el.setAttribute(name, out);
  lastMap[name] = out;
}

function localizeElementAttrs(el) {
  for (let i = 0; i < ATTRS.length; i++) {
    const a = ATTRS[i];
    if (el.hasAttribute && el.hasAttribute(a)) localizeAttr(el, a);
  }
}

export function translateTree(root) {
  if (!root) return;
  if (root.nodeType === 3) { localizeTextNode(root); return; }
  const el = root.nodeType === 1 ? root : null;
  if (el && el.matches && el.matches('input, textarea')) {
    localizeElementAttrs(el);
    return;
  }
  if (el) localizeElementAttrs(el);
  // 动态插入的输入控件在遍历时会被跳过，这里单独翻译它们的 placeholder / aria-label
  if (root.querySelectorAll) root.querySelectorAll('input, textarea').forEach((x) => localizeElementAttrs(x));
  const doc = root.ownerDocument || document;
  const htmlHosts = [];
  if (el && el.hasAttribute && el.hasAttribute('data-en-html')) htmlHosts.push(el);
  if (root.querySelectorAll) root.querySelectorAll('[data-en-html]').forEach((x) => htmlHosts.push(x));
  htmlHosts.forEach(localizeEnHtml);
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode(n) {
      if (n.nodeType === 1) {
        const tag = n.tagName;
        if (SKIP_TAGS[tag]) return NodeFilter.FILTER_REJECT;
        if (n.hasAttribute('data-no-i18n') || n.classList.contains('st-brand-mark') || n.classList.contains('boot-mark')) return NodeFilter.FILTER_REJECT;
        // 用户输入控件自身不翻译内容，仅其 placeholder/aria 通过元素处理
        return NodeFilter.FILTER_ACCEPT;
      }
      if (!n.nodeValue || !n.nodeValue.trim()) return NodeFilter.FILTER_SKIP;
      if (n.parentElement && n.parentElement.closest && n.parentElement.closest('[data-no-i18n], .st-brand-mark, .boot-mark')) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  let n;
  while ((n = walker.nextNode())) {
    if (n.nodeType === 3) localizeTextNode(n);
    else localizeElementAttrs(n);
  }
}

const boundFrames = new WeakSet();
const observedFrameDocs = new WeakSet();
function frameDoc(frame) {
  try {
    const d = frame && frame.contentDocument;
    return d && d.body ? d : null;
  } catch (e) { return null; }
}
function observeFrame(frame) {
  if (!observer) return;
  const d = frameDoc(frame);
  if (!d || observedFrameDocs.has(d)) return;
  observedFrameDocs.add(d);
  observer.observe(d.body, {
    childList: true, subtree: true, characterData: true,
    attributes: true, attributeFilter: ATTRS
  });
}
function localizeFrame(frame) {
  const d = frameDoc(frame);
  if (!d) return;
  if (lang !== 'zh') translateTree(d.body);
  observeFrame(frame);
}
function attachFrame(frame) {
  if (!frame || frame.tagName !== 'IFRAME') return;
  if (!boundFrames.has(frame)) {
    boundFrames.add(frame);
    frame.addEventListener('load', () => {
      if (lang === 'zh') return;
      localizeFrame(frame);
      // 旧版编辑器自带英文词典会在 DOMContentLoaded 后稍晚补译，迟一点再兜底一次未覆盖的少量界面文案
      setTimeout(() => { if (lang !== 'zh' && frame.isConnected) localizeFrame(frame); }, 500);
    });
  }
  if (frameDoc(frame)) localizeFrame(frame);
}
function localizeFrames() {
  document.querySelectorAll('iframe').forEach(attachFrame);
}
function refreshLegacyFrames(next) {
  const legacyNext = next === 'zh' || next === 'zh-Hant' ? 'zh' : 'en';
  document.querySelectorAll('iframe').forEach((frame) => {
    try {
      const w = frame.contentWindow;
      const d = frame.contentDocument;
      if (!w || !d || !frame.src || !/\/(math|reading)\//.test(frame.src)) return;
      if (typeof w.CUOTI_LANG === 'function' && w.CUOTI_LANG() === legacyNext) { localizeFrame(frame); return; }
      if (typeof w.CUOTI_SAVE === 'function') { try { w.CUOTI_SAVE(); } catch (e) { /* ignore */ } }
      setTimeout(() => {
        try { if (frame.isConnected) w.location.reload(); } catch (e) { /* ignore */ }
      }, 180);
    } catch (e) { /* 跨域或未就绪 */ }
  });
}

function onMutations(records) {
  if (lang === 'zh') return;
  for (const r of records) {
    if (r.type === 'characterData') localizeTextNode(r.target);
    else if (r.type === 'attributes') localizeAttr(r.target, r.attributeName);
    else if (r.type === 'childList') {
      r.addedNodes.forEach((nd) => {
        if (nd.nodeType === 3) localizeTextNode(nd);
        else if (nd.nodeType === 1) {
          translateTree(nd);
          if (nd.tagName === 'IFRAME') attachFrame(nd);
          else if (nd.querySelectorAll) nd.querySelectorAll('iframe').forEach(attachFrame);
        }
      });
    }
  }
}

export function localizeNow() {
  if (!document || !document.body) return;
  const meta = getLangMeta(lang);
  document.documentElement.lang = meta.htmlLang;
  document.documentElement.dir = meta.dir;
  document.documentElement.setAttribute('data-lang', lang);
  translateTree(document.body);
  if (document.title) {
    if (!titleOrig || (titleLast && document.title !== titleLast)) titleOrig = document.title;
    const out = translateText(titleOrig);
    if (out !== document.title) document.title = out;
    titleLast = out;
  }
  document.querySelectorAll('[data-lang-toggle]').forEach((b) => {
    const label = lang === 'zh' ? 'Switch to English' : (lang === 'en' ? 'Switch to Chinese' : 'Language');
    b.setAttribute('aria-label', label);
    b.setAttribute('title', label);
  });
  localizeFrames();
}

export function updateLangLabels() {
  const meta = getLangMeta(lang);
  document.querySelectorAll('[data-lang-full]').forEach((el) => { el.textContent = meta.native; });
  document.querySelectorAll('[data-lang-short]').forEach((el) => { el.textContent = meta.short; });
}

function notifyLangChanged() {
  try { document.dispatchEvent(new CustomEvent('cuoti:lang-changed', { detail: { lang } })); } catch (e) { /* ignore */ }
}

export async function startI18n() {
  lang = readPref();
  await ensureLocale(lang);
  savePref(lang);
  localizeNow();
  updateLangLabels();
  notifyLangChanged();
  if (observer) observer.disconnect();
  observer = new MutationObserver(onMutations);
  observer.observe(document.body, {
    childList: true, subtree: true, characterData: true,
    attributes: true, attributeFilter: ATTRS
  });
}

// 切换界面语言：先把目标语言包加载到位，再一次性刷新 DOM，避免先出现半截英文再跳成目标语言。
export function setLang(next) {
  const code = LANG_CODES.has(next) ? next : 'zh';
  const seq = ++langSeq;
  const apply = () => {
    if (seq !== langSeq) return false;
    lang = code;
    savePref(lang);
    localizeNow();
    updateLangLabels();
    refreshLegacyFrames(lang);
    notifyLangChanged();
    return true;
  };
  if (code === 'zh' || code === 'zh-Hant' || code === 'en' || localeCache.has(code)) {
    const ok = apply();
    return Promise.resolve(ok);
  }
  return ensureLocale(code).then(apply);
}

// 另一个标签页（或旧版错题本）改了语言：只同步当前页的运行时语言，绝不回写存储，
// 避免两个标签页在 storage 事件里互相覆盖、把刚切换的语言又写回旧值。
export async function syncLangFromStorage() {
  const next = readPref();
  if (next === lang) return false;
  const seq = ++langSeq;
  if (next !== 'zh' && next !== 'zh-Hant' && next !== 'en') await ensureLocale(next);
  if (seq !== langSeq || readPref() !== next) return false;
  lang = next;
  localizeNow();
  updateLangLabels();
  refreshLegacyFrames(lang);
  notifyLangChanged();
  return true;
}

// 供其他模块查询/预加载（不改变当前语言）
export async function preloadLang(code) {
  if (!LANG_CODES.has(code)) return false;
  return ensureLocale(code);
}
