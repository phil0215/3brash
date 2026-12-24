// 三把刷 · 数学错题本专属错因库
// 数据来源与旧版「数学错因库」一致（5 大类 15 项 + 卡片上的 6 个快捷错因），
// 只统计数学错题；阅读错题不使用这套错因库，阅读改看题型分布。

export const MATH_CAUSE_GROUPS = [
  { g: '读题', items: ['没有读懂题目', '读题时漏信息'] },
  { g: '转图文', items: ['看错数字/符号', '抄错数字/符号'] },
  { g: '算题', items: ['心算', '思路错误', '没思路', '知识点记错/不熟', '看错数字/符号', '写错数字/符号', '按错 Casio/Desmos'] },
  { g: '填答案', items: ['算对了但填错了'] },
  { g: '其他', items: ['检查时改错了', '时间不够', '死不肯跳题导致晕&其他题时间不够等'] }
];

export const MATH_QUICK_CAUSES = ['读题/漏信息', '计算错误', '没思路', '知识点不清', '粗心', '时间不够'];

// XMind 导入：旧版错因库面板把导入后的树写在这两个键里，首页 / 错因分析跟着读同一份数据
export const CTREE_KEY = 'cuoti:ctree:v2';
export const CTREE_SOURCE_KEY = 'cuoti:ctree:source:v1';

function readImportedTree() {
  if (typeof localStorage === 'undefined') return null;
  try {
    const srcRaw = localStorage.getItem(CTREE_SOURCE_KEY);
    if (!srcRaw) return null;
    const meta = JSON.parse(srcRaw);
    if (!meta || meta.type !== 'xmind') return null;
    const raw = JSON.parse(localStorage.getItem(CTREE_KEY) || 'null');
    if (!Array.isArray(raw)) return null;
    const tree = [];
    raw.forEach((rawCat) => {
      if (!rawCat) return;
      const k = clean(rawCat.k);
      if (!k) return;
      let cat = tree.find((c) => c.k === k);
      if (!cat) { cat = { k, subs: [] }; tree.push(cat); }
      (Array.isArray(rawCat.subs) ? rawCat.subs : []).forEach((rawSub) => {
        if (!rawSub) return;
        const g = clean(rawSub.g);
        if (!g) return;
        let sub = cat.subs.find((s) => s.g === g);
        if (!sub) { sub = { g, items: [] }; cat.subs.push(sub); }
        (Array.isArray(rawSub.items) ? rawSub.items : []).forEach((it) => {
          const name = clean(it);
          if (name && sub.items.indexOf(name) < 0) sub.items.push(name);
        });
      });
    });
    const usable = tree.map((cat) => ({ k: cat.k, subs: cat.subs.filter((s) => s.items.length > 0) })).filter((cat) => cat.subs.length > 0);
    if (!usable.length) return null;
    return { tree: usable, meta };
  } catch (e) {
    return null;
  }
}

function buildImportedCauseStats(cards, tree, meta) {
  const mathCards = (cards || []).filter((c) => c && c.mode !== 'read');
  const entries = [];
  const exact = new Map();
  const groupMap = new Map();
  tree.forEach((cat) => {
    const multiSub = cat.subs.length > 1;
    const g = { g: cat.k, cardIds: new Set(), items: new Map() };
    groupMap.set(cat.k, g);
    cat.subs.forEach((sub) => {
      sub.items.forEach((item) => {
        const display = multiSub ? sub.g + '·' + item : item;
        if (g.items.has(display)) return;
        const itemObj = { name: display, group: cat.k, label: cat.k + '·' + display, cardIds: new Set() };
        g.items.set(display, itemObj);
        const entry = { cat: cat.k, sub: sub.g, item, display, g, itemObj };
        entries.push(entry);
        const key = (cat.k + '|' + sub.g + '|' + item).toLowerCase();
        if (!exact.has(key)) exact.set(key, entry);
      });
    });
  });
  const customMap = new Map();
  const same = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();
  function findEntry(raw) {
    let s = clean(raw).replace(/\s*·\s*/g, '·');
    if (!s) return null;
    if (s.indexOf('|') >= 0) {
      const pipeParts = s.split('|').map(clean);
      if (pipeParts.length === 3) {
        const hit = exact.get((pipeParts[0] + '|' + pipeParts[1] + '|' + pipeParts[2]).toLowerCase());
        if (hit) return hit;
      }
      s = pipeParts.filter(Boolean).join('·');
    }
    const parts = s.split('·').map(clean).filter(Boolean);
    if (parts.length >= 2) {
      if (parts.length === 3) {
        const hit3 = exact.get((parts[0] + '|' + parts[1] + '|' + parts[2]).toLowerCase());
        if (hit3) return hit3;
      }
      const head = parts[0];
      const rest = parts.slice(1).join('·');
      // 旧完整库格式「大类·条目」；导入后同名条目可能带「子分组·」前缀
      const hitCat = entries.find((e) => same(e.cat, head) && (same(e.display, rest) || same(e.item, rest)));
      if (hitCat) return hitCat;
      // 「大类·分组·条目」
      const hitFull = entries.find((e) => same(e.cat, parts[0]) && same(e.sub, parts[1]) && same(e.item, parts.slice(2).join('·')));
      if (hitFull) return hitFull;
      // 旧快捷 / 子分组格式「分组·条目」
      const hitSub = entries.find((e) => same(e.sub, head) && (same(e.item, rest) || same(e.display, rest)));
      return hitSub || null;
    }
    const hitItem = entries.find((e) => same(e.item, s));
    if (hitItem) return hitItem;
    return entries.find((e) => same(e.display, s)) || null;
  }

  let labeledCards = 0;
  mathCards.forEach((card) => {
    let hasCause = false;
    (Array.isArray(card.reasons) ? card.reasons : []).forEach((raw) => {
      const text = clean(raw);
      if (!text) return;
      hasCause = true;
      const hit = findEntry(text);
      if (hit) {
        hit.itemObj.cardIds.add(card.id);
        hit.g.cardIds.add(card.id);
      } else {
        if (!customMap.has(text)) customMap.set(text, { name: text, cardIds: new Set() });
        customMap.get(text).cardIds.add(card.id);
      }
    });
    if (hasCause) labeledCards++;
  });

  const groups = Array.from(groupMap.values()).map((g) => ({
    g: g.g,
    count: g.cardIds.size,
    cardIds: Array.from(g.cardIds),
    items: Array.from(g.items.values()).map((it) => ({
      name: it.name,
      group: g.g,
      label: it.label,
      count: it.cardIds.size,
      cardIds: Array.from(it.cardIds)
    }))
  }));
  const custom = Array.from(customMap.values()).map((c) => ({
    name: c.name,
    group: '自定义',
    count: c.cardIds.size,
    cardIds: Array.from(c.cardIds)
  }));
  return {
    totalMath: mathCards.length,
    labeledCards,
    unlabeledCards: Math.max(0, mathCards.length - labeledCards),
    groups,
    quick: [],
    custom,
    source: 'xmind',
    sourceName: clean(meta && meta.name)
  };
}

const QUICK_GROUP = {
  '读题/漏信息': '读题',
  '计算错误': '算题',
  '没思路': '算题',
  '知识点不清': '算题',
  '粗心': '算题',
  '时间不够': '其他'
};

function clean(v) {
  return String(v == null ? '' : v).replace(/\u200b/g, '').trim();
}

// 把一条错因解析成：错因库条目（大类·错因）/ 快捷错因 / 自定义错因
export function parseMathReason(raw) {
  const s = clean(raw);
  if (!s) return null;
  // 旧版完整库存的值是「大类·错因」（例如「算题·没思路」）
  const dot = s.indexOf('·');
  if (dot > 0) {
    const group = s.slice(0, dot).trim();
    const item = s.slice(dot + 1).trim();
    if (MATH_CAUSE_GROUPS.some((g) => g.g === group)) {
      return { kind: 'item', group, name: item || s, label: group + '·' + (item || s), key: 'item:' + group + '·' + (item || s) };
    }
    return { kind: 'custom', group: '自定义', name: item || s, label: s, key: 'custom:' + s };
  }
  if (MATH_QUICK_CAUSES.indexOf(s) >= 0) {
    return { kind: 'quick', group: QUICK_GROUP[s] || '其他', name: s, label: s, key: 'quick:' + s };
  }
  for (const g of MATH_CAUSE_GROUPS) {
    if (g.items.indexOf(s) >= 0) {
      return { kind: 'item', group: g.g, name: s, label: g.g + '·' + s, key: 'item:' + g.g + '·' + s };
    }
  }
  return { kind: 'custom', group: '自定义', name: s, label: s, key: 'custom:' + s };
}

// 统计数学错题本里的错因使用情况；每道题在同一错因下只计一次
export function buildMathCauseStats(cards) {
  const imported = readImportedTree();
  if (imported) return buildImportedCauseStats(cards, imported.tree, imported.meta);
  const mathCards = (cards || []).filter((c) => c && c.mode !== 'read');
  const groupMap = new Map();
  MATH_CAUSE_GROUPS.forEach((g) => {
    const items = new Map();
    g.items.forEach((name) => items.set(name, { name, cardIds: new Set() }));
    groupMap.set(g.g, { g: g.g, cardIds: new Set(), items });
  });
  const quickMap = new Map();
  MATH_QUICK_CAUSES.forEach((name) => {
    quickMap.set(name, { name, group: QUICK_GROUP[name] || '其他', cardIds: new Set() });
  });
  const customMap = new Map();
  let labeledCards = 0;

  mathCards.forEach((card) => {
    let hasCause = false;
    (Array.isArray(card.reasons) ? card.reasons : []).forEach((raw) => {
      const p = parseMathReason(raw);
      if (!p) return;
      hasCause = true;
      if (p.kind === 'item') {
        const g = groupMap.get(p.group);
        if (!g) return;
        if (!g.items.has(p.name)) g.items.set(p.name, { name: p.name, cardIds: new Set() });
        g.items.get(p.name).cardIds.add(card.id);
        g.cardIds.add(card.id);
      } else if (p.kind === 'quick') {
        const q = quickMap.get(p.name);
        if (!q) return;
        q.cardIds.add(card.id);
        const g = groupMap.get(q.group);
        if (g) g.cardIds.add(card.id);
      } else {
        if (!customMap.has(p.name)) customMap.set(p.name, { name: p.name, cardIds: new Set() });
        customMap.get(p.name).cardIds.add(card.id);
      }
    });
    if (hasCause) labeledCards++;
  });

  const groups = Array.from(groupMap.values()).map((g) => ({
    g: g.g,
    count: g.cardIds.size,
    cardIds: Array.from(g.cardIds),
    items: Array.from(g.items.values()).map((it) => ({
      name: it.name,
      group: g.g,
      label: g.g + '·' + it.name,
      count: it.cardIds.size,
      cardIds: Array.from(it.cardIds)
    }))
  }));
  const quick = Array.from(quickMap.values()).map((q) => ({
    name: q.name,
    group: q.group,
    count: q.cardIds.size,
    cardIds: Array.from(q.cardIds)
  }));
  const custom = Array.from(customMap.values()).map((c) => ({
    name: c.name,
    group: '自定义',
    count: c.cardIds.size,
    cardIds: Array.from(c.cardIds)
  }));
  return {
    totalMath: mathCards.length,
    labeledCards,
    unlabeledCards: Math.max(0, mathCards.length - labeledCards),
    groups,
    quick,
    custom,
    source: 'default',
    sourceName: ''
  };
}

// 所有有标记的错因（按题数从多到少），带可回溯的 title，用于分布榜
export function flatCauseStats(stats) {
  const out = [];
  (stats.groups || []).forEach((g) => (g.items || []).forEach((it) => {
    if (it.count > 0) out.push({ name: g.g + ' · ' + it.name, count: it.count, cardIds: it.cardIds, kind: 'item' });
  }));
  (stats.quick || []).forEach((q) => {
    if (q.count > 0) out.push({ name: q.name, count: q.count, cardIds: q.cardIds, kind: 'quick' });
  });
  (stats.custom || []).forEach((c) => {
    if (c.count > 0) out.push({ name: c.name, count: c.count, cardIds: c.cardIds, kind: 'custom' });
  });
  return out.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-CN'));
}
