// 三把刷 · 阅读题库：分类、规范化、懒加载与统计
// 题库正文放在 assets/reading/bank.json；这里只负责把不同写法整理成统一结构。

export const READING_CATEGORIES = [
  {
    id: 'skim', label: '略读', full: '略读 · 结构与主旨',
    labelEn: 'Skim', fullEn: 'Skim · Structure & Main Idea',
    desc: '抓段落功能、主旨与作者态度', descEn: 'Paragraph function, main idea and attitude',
    icon: 'read', tone: 'blue'
  },
  {
    id: 'grammar', label: '语法', full: '语法 · 句子结构',
    labelEn: 'Grammar', fullEn: 'Grammar · Sentence Structure',
    desc: '从句、时态、修饰与句子逻辑', descEn: 'Clauses, tense, modifiers and sentence logic',
    icon: 'function', tone: 'violet'
  },
  {
    id: 'vocab', label: '词汇', full: '词汇 · 语境词义',
    labelEn: 'Vocabulary', fullEn: 'Vocabulary · Meaning in Context',
    desc: '语境词义、指代与搭配', descEn: 'Words, reference and collocation in context',
    icon: 'book', tone: 'amber'
  },
  {
    id: 'evidence', label: '细节', full: '细节 · 证据定位',
    labelEn: 'Evidence', fullEn: 'Evidence · Find Support',
    desc: '定位原文证据、排除干扰选项', descEn: 'Locate textual or data evidence and eliminate distractors',
    icon: 'target', tone: 'green'
  },
  {
    id: 'other', label: '综合', full: '综合 · 其他阅读题',
    labelEn: 'Mixed', fullEn: 'Integrated · Other Reading Questions',
    desc: '篇章逻辑、图表、交叉文本等', descEn: 'Text logic, graphics, paired passages and more',
    icon: 'layers', tone: 'ink'
  }
];

export const READING_CATEGORY_MAP = new Map(READING_CATEGORIES.map((c) => [c.id, c]));
export const READING_SPECIAL_IDS = ['vocab', 'evidence', 'other'];

const CAT_ALIASES = {
  reading: 'skim', main: 'skim', 'main-idea': 'skim', 'main_idea': 'skim', structure: 'skim', purpose: 'skim', attitude: 'skim',
  writing: 'grammar', syntax: 'grammar', sentence: 'grammar',
  words: 'vocab', word: 'vocab', 'word-in-context': 'vocab', vocabulary: 'vocab', context: 'vocab',
  details: 'evidence', detail: 'evidence', inference: 'evidence', inferences: 'evidence', support: 'evidence', textual: 'evidence', quantitative: 'evidence',
  mixed: 'other', integrated: 'other', synthesis: 'other', logic: 'other', paired: 'other'
};

export function normalizeCategory(raw, fallback) {
  const key = String(raw == null ? '' : raw).trim().toLowerCase();
  const mapped = CAT_ALIASES[key] || key;
  return READING_CATEGORY_MAP.has(mapped) ? mapped : (fallback || 'other');
}

export function categoryInfo(id) {
  return READING_CATEGORY_MAP.get(id) || READING_CATEGORY_MAP.get('other');
}

function asText(v) {
  return String(v == null ? '' : v).trim();
}

function normalizeOptions(raw) {
  const out = [];
  const seen = new Set();
  const add = (key, text) => {
    const k = asText(key).toUpperCase();
    const t = asText(text);
    if (!k || !t || seen.has(k)) return;
    seen.add(k);
    out.push({ key: k, text: t });
  };
  if (Array.isArray(raw)) {
    raw.forEach((o, i) => {
      if (o && typeof o === 'object') add(o.key || o.l || String.fromCharCode(65 + i), o.text != null ? o.text : (o.label != null ? o.label : o.value));
      else add(String.fromCharCode(65 + i), o);
    });
  } else if (raw && typeof raw === 'object') {
    Object.keys(raw).forEach((k) => {
      const v = raw[k];
      if (v && typeof v === 'object') add(v.key || k, v.text != null ? v.text : v.label);
      else add(k, v);
    });
  }
  return out;
}

function normalizeAnswer(raw, options) {
  let a = asText(raw).toUpperCase();
  if (/^\d+$/.test(a)) {
    const idx = parseInt(a, 10) - 1;
    if (idx >= 0 && idx < options.length) a = options[idx].key;
  }
  return a;
}

export function normalizeVocab(raw) {
  const out = [];
  const push = (v) => {
    if (!v) return;
    if (typeof v === 'string') {
      v.split(/\r?\n|；|;/).map((s) => s.trim()).filter(Boolean).forEach((line) => out.push({ w: '', pos: '', zh: line }));
      return;
    }
    if (typeof v === 'object') {
      const w = asText(v.w != null ? v.w : (v.word != null ? v.word : ''));
      const pos = asText(v.pos != null ? v.pos : (v.part != null ? v.part : ''));
      const zh = asText(v.zh != null ? v.zh : (v.meaning != null ? v.meaning : (v.def != null ? v.def : '')));
      if (w || zh) out.push({ w, pos, zh });
    }
  };
  if (Array.isArray(raw)) raw.forEach(push);
  else push(raw);
  return out;
}

export function normalizeReadingBank(raw) {
  const issues = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('阅读题库格式不正确');
  }
  if (!Array.isArray(raw.sets)) throw new Error('阅读题库缺少 sets 列表');

  const sets = [];
  const setsById = new Map();
  const questions = [];
  const questionsById = new Map();
  const usedQids = new Set();

  raw.sets.forEach((st, si) => {
    if (!st || typeof st !== 'object') return;
    const setId = asText(st.id) || ('set-' + (si + 1));
    if (setsById.has(setId)) { issues.push('套题 id 重复：' + setId); return; }
    const passages = [];
    const passageMap = new Map();
    (Array.isArray(st.passages) ? st.passages : []).forEach((ps, pi) => {
      if (!ps || typeof ps !== 'object') return;
      const pid = asText(ps.id) || ('p' + (pi + 1));
      if (passageMap.has(pid)) { issues.push(setId + ' 篇章 id 重复：' + pid); return; }
      const p = {
        id: pid,
        label: asText(ps.label) || ('Passage ' + (pi + 1)),
        title: asText(ps.title),
        html: String(ps.html == null ? '' : ps.html),
        image: asText(ps.image),
        imageAlt: asText(ps.imageAlt)
      };
      passages.push(p);
      passageMap.set(pid, p);
    });
    const setCategoryRaw = asText(st.category).toLowerCase();
    const setQuestions = [];
    (Array.isArray(st.questions) ? st.questions : []).forEach((q, qi) => {
      if (!q || typeof q !== 'object') return;
      const stem = asText(q.stem);
      const options = normalizeOptions(q.options);
      let answer = normalizeAnswer(q.answer, options);
      if (!stem || options.length < 2 || !answer || !options.some((o) => o.key === answer)) {
        issues.push(setId + ' 第 ' + (qi + 1) + ' 题数据不完整，已跳过');
        return;
      }
      let qid = asText(q.id) || (setId + '-q' + (qi + 1));
      if (usedQids.has(qid)) {
        issues.push('题目 id 重复：' + qid);
        let n = 1;
        while (usedQids.has(qid + '-' + n)) n++;
        qid = qid + '-' + n;
      }
      usedQids.add(qid);
      let pids = Array.isArray(q.passageIds) ? q.passageIds.map(asText).filter((id) => passageMap.has(id)) : [];
      if (!pids.length && q.passageId != null && passageMap.has(asText(q.passageId))) pids = [asText(q.passageId)];
      if (!pids.length && passages.length) pids = [passages[0].id];
      const noRaw = parseInt(q.no, 10);
      const cat = normalizeCategory(q.category || setCategoryRaw, 'other');
      const item = {
        id: qid,
        no: noRaw > 0 ? noRaw : (qi + 1),
        setId,
        setTitle: asText(st.title) || '未命名套题',
        setKind: asText(st.kind).toLowerCase() === 'paper' ? 'paper' : 'drill',
        setSource: asText(st.source),
        passageIds: pids,
        category: cat,
        skill: asText(q.skill),
        stem,
        options,
        answer,
        explanation: asText(q.explanation),
        vocab: normalizeVocab(q.vocab),
        image: asText(q.image),
        imageAlt: asText(q.imageAlt),
        difficulty: q.difficulty == null ? null : q.difficulty
      };
      setQuestions.push(item);
      questions.push(item);
      questionsById.set(qid, item);
    });
    if (!setQuestions.length) {
      if (Array.isArray(st.questions) && st.questions.length) issues.push(setId + ' 没有有效题目，已跳过');
      return;
    }
    let category = 'mixed';
    if (setCategoryRaw === 'mixed' || setCategoryRaw === 'all' || !setCategoryRaw) {
      const firstCat = setQuestions[0].category;
      category = setQuestions.every((q) => q.category === firstCat) ? firstCat : 'mixed';
    } else {
      const mapped = normalizeCategory(setCategoryRaw, 'mixed');
      category = mapped;
    }
    const minutesRaw = parseInt(st.minutes, 10);
    const kind = asText(st.kind).toLowerCase() === 'paper' ? 'paper' : 'drill';
    const set = {
      id: setId,
      title: asText(st.title) || '未命名套题',
      subtitle: asText(st.subtitle) || asText(st.desc),
      source: asText(st.source),
      kind,
      category,
      tags: Array.isArray(st.tags) ? st.tags.map(asText).filter(Boolean) : [],
      minutes: kind === 'paper' && minutesRaw > 0 ? minutesRaw : 0,
      images: Array.isArray(st.images) ? st.images.map(asText).filter(Boolean) : [],
      passages,
      passageMap,
      questions: setQuestions
    };
    sets.push(set);
    setsById.set(setId, set);
  });

  return {
    version: raw.version || 1,
    updatedAt: asText(raw.updatedAt),
    sets,
    setsById,
    questions,
    questionsById,
    issues,
    total: questions.length
  };
}

let bankPromise = null;
let bankCache = null;

export function resetReadingBankCache() {
  bankPromise = null;
  bankCache = null;
}

export function loadReadingBank(force) {
  if (force) resetReadingBankCache();
  if (bankCache) return Promise.resolve(bankCache);
  if (!bankPromise) {
    let url = new URL('../../reading/bank.json', import.meta.url);
    const build = (typeof window !== 'undefined' && window.__STUDIO_BUILD) ? String(window.__STUDIO_BUILD) : 'dev';
    url.searchParams.set('v', build);
    bankPromise = fetch(url.href, { cache: 'no-cache' })
      .then((res) => {
        if (!res.ok) throw new Error('题库加载失败（' + res.status + '）');
        return res.json();
      })
      .then((raw) => {
        const bank = normalizeReadingBank(raw);
        bankCache = bank;
        return bank;
      })
      .catch((err) => {
        bankPromise = null;
        throw err;
      });
  }
  return bankPromise;
}

export function questionsForFilter(bank, filter) {
  if (!bank) return [];
  if (filter === 'all' || !filter) return bank.questions;
  if (filter === 'special') return bank.questions.filter((q) => READING_SPECIAL_IDS.indexOf(q.category) >= 0);
  return bank.questions.filter((q) => q.category === filter);
}

export function setsForTab(bank, tab) {
  if (!bank) return [];
  const out = [];
  bank.sets.forEach((set) => {
    if (tab === 'paper') {
      if (set.kind === 'paper') out.push({ set, count: set.questions.length });
      return;
    }
    let qs = set.questions;
    if (tab === 'special') qs = qs.filter((q) => READING_SPECIAL_IDS.indexOf(q.category) >= 0);
    else if (tab && tab !== 'all') qs = qs.filter((q) => q.category === tab);
    if (qs.length || tab === 'all') out.push({ set, count: qs.length });
  });
  return out;
}

export function categoryCounts(bank) {
  const map = { all: 0, special: 0 };
  READING_CATEGORIES.forEach((c) => { map[c.id] = 0; });
  if (!bank) return map;
  bank.questions.forEach((q) => {
    map.all++;
    map[q.category] = (map[q.category] || 0) + 1;
    if (READING_SPECIAL_IDS.indexOf(q.category) >= 0) map.special++;
  });
  return map;
}

export function readingStats(bank, history, wrongMap) {
  const total = bank ? bank.total : 0;
  const done = new Set();
  let attempts = 0, correct = 0;
  (Array.isArray(history) ? history : []).forEach((rec) => {
    const items = rec && Array.isArray(rec.items) ? rec.items : [];
    items.forEach((it) => {
      if (!it || !it.qid) return;
      if (bank && !bank.questionsById.has(it.qid)) return;
      if (it.blank) return;
      attempts++;
      if (it.ok) correct++;
      done.add(it.qid);
    });
  });
  const wrongIds = Object.keys(wrongMap || {}).filter((id) => bank && bank.questionsById.has(id));
  return {
    total,
    done: done.size,
    attempts,
    correct,
    accuracy: attempts ? Math.round(correct / attempts * 100) : null,
    wrong: wrongIds.length,
    pct: total ? Math.round(done.size / total * 100) : 0
  };
}

export function wrongReadingQuestions(bank, wrongMap) {
  if (!bank) return [];
  return Object.keys(wrongMap || {})
    .map((qid) => ({ q: bank.questionsById.get(qid), rec: wrongMap[qid] }))
    .filter((x) => !!x.q)
    .sort((a, b) => ((b.rec && b.rec.lastAt) || 0) - ((a.rec && a.rec.lastAt) || 0));
}