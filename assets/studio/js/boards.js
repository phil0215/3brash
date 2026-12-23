// Cuoti Studio · 板块与专项训练定义
import { cardStatus, isDue, getCardProgress, statusLabel } from './store.js';

const MATH_DOMAINS = [
  { id: 'geo', title: '几何与三角', re: /几何|三角|圆|面积|体积|角度|三角形|相似|全等|坐标|斜率|平行|垂直|勾股|多边形|扇形|弧长|立体|棱|锥|球|圆柱|象限|距离|中点|对称轴/ },
  { id: 'stat', title: '统计与概率', re: /统计|概率|平均|中位|众数|方差|标准差|抽样|样本|散点|回归|分布|百分|比例|比率|图表|数据|频率|误差|置信|随机/ },
  { id: 'func', title: '函数与方程', re: /函数|方程|二次|一次|根|判别式|因式|不等式|绝对值|指数|对数|数列|幂|解析式|最值|区间|顶点|交点|零点|对称|线性|方程组/ },
  { id: 'alg', title: '代数与运算', re: /代数|多项式|分式|根式|有理|化简|运算|表达|系数|展开|配方|整式|不等式组/ },
  { id: 'app', title: '应用题与建模', re: /应用|建模|行程|工程|利润|浓度|混合|年龄|速度|时间|路程|买卖|折扣|利息|税率|成本|单价/ }
];

const READ_DOMAINS = [
  { id: 'vocab', title: '阅读 · 词汇', re: /词汇|单词|生词|词组|词义|语境/ },
  { id: 'grammar', title: '阅读 · 语法', re: /语法|从句|时态|虚拟|标点|句子|主谓|修饰|倒装|非谓语|连词|代词/ },
  { id: 'strategy', title: '阅读 · 结构与主旨', re: /主旨|结构|段落|逻辑|目的|态度|推理|过渡|标题|总结/ },
  { id: 'evidence', title: '阅读 · 细节与证据', re: /细节|证据|定位|选项|排除|原题|推断|数据|引用|图表/ },
  { id: 'other', title: '阅读 · 综合', re: /./ }
];

function encodeId(s) {
  return String(s || '').replace(/[^\w\u4e00-\u9fa5]+/g, '_').slice(0, 40);
}

function matchDomain(card, domains) {
  const hay = [card.point, card.topic, card.skill, card.title, card.docTitle, card.cod, card.trans, card.plain].filter(Boolean).join(' ');
  for (const d of domains) if (d.re.test(hay)) return d;
  return domains[domains.length - 1];
}

function uniqBy(arr, keyFn) {
  const seen = new Set();
  return arr.filter((x) => {
    const k = keyFn(x);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function board(def) {
  const ids = uniqBy(def.cards || [], (c) => c.id).map((c) => c.id);
  return Object.assign({}, def, {
    id: def.id,
    cardIds: ids,
    count: ids.length
  });
}

function orderedCards(cards) {
  return cards.slice().sort((a, b) => {
    const ta = a.updatedAt || a.createdAt || 0;
    const tb = b.updatedAt || b.createdAt || 0;
    if (tb !== ta) return tb - ta;
    return (a.docId || '').localeCompare(b.docId || '') || (a.order || 0) - (b.order || 0);
  });
}

export function buildBoards(data, progress, now) {
  const cards = orderedCards(data.cards || []);
  const t = now || Date.now();
  const byStatus = (st) => cards.filter((c) => cardStatus(getCardProgress(progress, c.id), t) === st);
  const dueRank = { new: 0, wrong: 1, due: 2 };
  const dueCards = cards.filter((c) => isDue(getCardProgress(progress, c.id), t)).sort((a, b) => {
    const ra = dueRank[cardStatus(getCardProgress(progress, a.id), t)];
    const rb = dueRank[cardStatus(getCardProgress(progress, b.id), t)];
    if (ra !== rb) return (ra == null ? 3 : ra) - (rb == null ? 3 : rb);
    return (a.updatedAt || 0) - (b.updatedAt || 0);
  });

  const featured = [
    board({ id: 'all', title: '全部题目', sub: '所有已收录错题', desc: '从全部错题中抽题练习，覆盖数学与阅读。', icon: 'layers', tone: 'ink', kind: 'featured', cards }),
    board({ id: 'due', title: '今日待重做', sub: '新题 + 又错了 + 到期复习', desc: '按复习计划今天应该完成的题目。', icon: 'clock', tone: 'amber', kind: 'featured', cards: dueCards }),
    board({ id: 'wrong', title: '又错了', sub: '最近一次重做仍出错', desc: '专攻反复出错的题目，直到真正做对。', icon: 'alert', tone: 'red', kind: 'featured', cards: byStatus('wrong') }),
    board({ id: 'new', title: '从未练习', sub: '尚未开始重做的错题', desc: '先把手头没练过的错题过一遍。', icon: 'spark', tone: 'blue', kind: 'featured', cards: byStatus('new') }),
    board({ id: 'mastered', title: '已掌握', sub: '复习间隔内的题目', desc: '保持手感，抽查已经掌握的题。', icon: 'check', tone: 'green', kind: 'featured', cards: byStatus('mastered') }),
    board({ id: 'recent', title: '最近添加', sub: '按收录时间排序的最新错题', desc: '回看最近新增的错题。', icon: 'star', tone: 'violet', kind: 'featured', cards: cards.slice(0, 30) })
  ].filter((b) => b.kind !== 'featured' || true);

  // 学习本 / 自定义文件夹
  const unitMap = new Map();
  cards.forEach((c) => {
    const id = 'unit:' + (c.folderId || c.mode);
    if (!unitMap.has(id)) {
      const modeName = c.mode === 'read' ? '阅读错题本' : '数学错题本';
      const unitTitle = c.folderName || modeName;
      unitMap.set(id, {
        id, title: unitTitle,
        sub: unitTitle === modeName ? '默认错题本' : modeName,
        desc: '按错题本分组练习', icon: 'book', tone: c.mode === 'read' ? 'blue' : 'ink',
        kind: 'unit', cards: []
      });
    }
    unitMap.get(id).cards.push(c);
  });
  const units = Array.from(unitMap.values()).map(board);
  ['math', 'read'].forEach((mode) => {
    if (!units.some((u) => u.id === 'unit:' + mode)) {
      // keep empty built-in notebook entries visible but marked as 0
      units.push(board({
        id: 'unit:' + mode,
        title: mode === 'read' ? '阅读错题本' : '数学错题本',
        sub: '暂未收录错题', desc: '打开错题本添加题目后会出现在这里。',
        icon: 'book', tone: mode === 'read' ? 'blue' : 'ink', kind: 'unit', cards: []
      }));
    }
  });

  // 错因专项
  const causeDefs = uniqBy(
    CAUSE_ALL.filter((x) => (data.causes && data.causes.length ? data.causes.indexOf(x) >= 0 : true)).concat(data.causes || [], cards.flatMap((c) => c.reasons || [])),
    (x) => x
  ).filter(Boolean);
  const causeBoards = causeDefs.map((cause) => board({
    id: 'cause:' + encodeId(cause), title: cause,
    sub: '错因专项', desc: '集中练习被标记为「' + cause + '」的错题。',
    icon: 'tag', tone: 'tone-' + (Math.abs(hashStr(cause)) % 5), kind: 'special',
    cards: cards.filter((c) => (c.reasons || []).indexOf(cause) >= 0)
  })).filter((b) => b.count > 0);
  const noCause = cards.filter((c) => !c.reasons || !c.reasons.length);
  if (noCause.length) {
    causeBoards.push(board({
      id: 'cause:none', title: '未标错因', sub: '错因专项', desc: '还没有标记错因的错题。',
      icon: 'tag', tone: 'gray', kind: 'special', cards: noCause
    }));
  }

  // 学科领域专项
  const mathCards = cards.filter((c) => c.mode !== 'read');
  const readCards = cards.filter((c) => c.mode === 'read');
  const mathBoards = MATH_DOMAINS.map((d) => board({
    id: 'domain:math:' + d.id, title: d.title, sub: '数学专项',
    desc: '按考点把数学错题聚合成专项。', icon: 'function', tone: 'ink', kind: 'special',
    cards: mathCards.filter((c) => matchDomain(c, MATH_DOMAINS).id === d.id)
  })).filter((b) => b.count > 0);
  const readBoards = READ_DOMAINS.map((d) => board({
    id: 'domain:read:' + d.id, title: d.title, sub: '阅读专项',
    desc: '按阅读题型与考点聚合成专项。', icon: 'read', tone: 'blue', kind: 'special',
    cards: readCards.filter((c) => matchDomain(c, READ_DOMAINS).id === d.id)
  })).filter((b) => b.count > 0);

  // 高频考点专项（取 point 的稳定字段）
  const pointGroups = new Map();
  cards.forEach((c) => {
    const p = (c.point || '').trim();
    if (!p) return;
    const key = p.length > 28 ? p.slice(0, 28) : p;
    if (!pointGroups.has(key)) pointGroups.set(key, []);
    pointGroups.get(key).push(c);
  });
  const pointBoards = Array.from(pointGroups.entries())
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 12)
    .map(([p, list]) => board({
      id: 'point:' + encodeId(p), title: p, sub: '考点专项',
      desc: '只练同一考点的错题。', icon: 'target', tone: 'violet', kind: 'special', cards: list
    }));

  // 题源专项
  const srcMap = new Map();
  cards.forEach((c) => {
    const k = c.srcLabel || '其他';
    if (!srcMap.has(k)) srcMap.set(k, []);
    srcMap.get(k).push(c);
  });
  const srcBoards = Array.from(srcMap.entries()).map(([label, list]) => board({
    id: 'src:' + encodeId(label), title: label, sub: '题源专项',
    desc: '按题目来源集中训练。', icon: 'source', tone: 'amber', kind: 'special', cards: list
  }));

  // 掌握度专项
  const masteryBoards = [
    board({ id: 'mastery:due', title: '今日待复习', sub: '掌握度专项', desc: '新题、又错了、到期复习的合集。', icon: 'clock', tone: 'amber', kind: 'special', cards: dueCards }),
    board({ id: 'mastery:wrong', title: '反复出错', sub: '掌握度专项', desc: '至少错两次的题。', icon: 'alert', tone: 'red', kind: 'special', cards: cards.filter((c) => { const p = progress.cards[c.id]; return p && (p.wrong || 0) >= 2; }) }),
    board({ id: 'mastery:new', title: '从未练习', sub: '掌握度专项', desc: '还没有开始重做的错题。', icon: 'spark', tone: 'blue', kind: 'special', cards: byStatus('new') }),
    board({ id: 'mastery:mastered', title: '已掌握', sub: '掌握度专项', desc: '复习间隔内在手的题目。', icon: 'check', tone: 'green', kind: 'special', cards: byStatus('mastered') })
  ].filter((b) => b.count > 0);

  const specialGroups = [
    { id: 'cause', title: '错因专项', desc: '把同一种死因的错题放在一起练，逐个击破。', boards: causeBoards },
    { id: 'domain', title: '学科专项', desc: '数学按知识模块、阅读按题型拆分。', boards: mathBoards.concat(readBoards) },
    { id: 'point', title: '考点专项', desc: '高频考点聚合，适合考前定点突破。', boards: pointBoards },
    { id: 'source', title: '题源专项', desc: '真题、专训、TD、卷子分开刷。', boards: srcBoards },
    { id: 'mastery', title: '掌握度专项', desc: '按当前掌握状态安排练习。', boards: masteryBoards }
  ].filter((g) => g.boards.length);

  const all = [...featured, ...units, ...specialGroups.flatMap((g) => g.boards)];
  return { featured, units, specialGroups, all, byId: new Map(all.map((b) => [b.id, b])) };
}

export const CAUSE_ALL = [
  '读题/漏信息', '计算错误', '没思路', '知识点不清', '粗心', '时间不够'
];

function hashStr(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

export function pointBoardId(point) {
  const p = String(point || '').trim();
  const key = p.length > 28 ? p.slice(0, 28) : p;
  return 'point:' + encodeId(key);
}

export function findBoard(defs, id) {
  if (!defs || !id) return null;
  if (defs.byId && defs.byId.has(id)) return defs.byId.get(id);
  return (defs.all || []).find((b) => b.id === id) || null;
}

export function boardStatusMeta(board, cards) {
  return {
    count: board ? board.count : 0,
    empty: !board || !board.count
  };
}

export function describeCardStatus(card, progress, now) {
  const st = cardStatus(getCardProgress(progress, card.id), now);
  return statusLabel(st);
}