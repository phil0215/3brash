// 三把刷 · 错题分布与曲线统计
import { dayKey, DAY, getCardProgress, cardStatus } from './store.js';
import { READ_DOMAINS, MATH_DOMAINS, matchDomain } from './boards.js';

export function readingTypeLabel(card) {
  const d = matchDomain(card || {}, READ_DOMAINS);
  return d.title.replace(/^阅读 · /, '');
}

export function mathTypeLabel(card) {
  return matchDomain(card || {}, MATH_DOMAINS).title;
}

// 按自然日统计阅读错题（判错）与作答数；没有作答的日子也会保留 0 点，曲线才连续
export function readingDailySeries(history, days, now) {
  const n = Math.max(1, Math.min(60, Number(days) || 14));
  const base = new Date(now || Date.now());
  base.setHours(0, 0, 0, 0);
  const recs = Array.isArray(history) ? history : [];
  const points = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(base.getTime() - i * DAY);
    const key = dayKey(d.getTime());
    const dayRecs = recs.filter((r) => r && r.finishedAt && dayKey(r.finishedAt) === key);
    let wrong = 0;
    let answered = 0;
    let sessions = 0;
    dayRecs.forEach((r) => {
      const readRes = (Array.isArray(r.results) ? r.results : []).filter((x) => x && x.mode === 'read');
      if (!readRes.length) return;
      sessions++;
      readRes.forEach((x) => {
        if (x.grade === 'wrong') wrong++;
        if (x.grade === 'correct' || x.grade === 'wrong' || x.grade === 'pending') answered++;
      });
    });
    points.push({
      key,
      date: d.getTime(),
      label: (d.getMonth() + 1) + '/' + d.getDate(),
      dayNum: d.getDate(),
      wrong,
      answered,
      sessions
    });
  }
  const total = points.reduce((a, p) => a + p.wrong, 0);
  const activeDays = points.filter((p) => p.sessions > 0).length;
  const avg = total / n;
  const max = Math.max(0, ...points.map((p) => p.wrong));
  return { days: n, points, total, activeDays, avg, max };
}

// 折线图按实际容器宽度生成 viewBox，手机上文字不会被等比缩小到看不清
export function readingCurveSvg(series, opts) {
  const o = opts || {};
  const pts = (series && series.points) || [];
  const n = pts.length || 1;
  const W = Math.max(280, Math.round(Number(o.width) || 640));
  const H = 200;
  const padL = 32;
  const padR = 14;
  const padT = 22;
  const padB = 28;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;
  const maxV = Math.max(1, ...pts.map((p) => p.wrong), Math.ceil(series.avg || 0));
  const niceMax = maxV <= 4 ? 4 : maxV <= 8 ? 8 : Math.ceil(maxV / 5) * 5;
  const xAt = (i) => padL + (n <= 1 ? innerW / 2 : (i * innerW) / (n - 1));
  const yAt = (v) => padT + innerH - (Math.max(0, Math.min(niceMax, v)) / niceMax) * innerH;
  const yBase = padT + innerH;

  let grid = '';
  [0, Math.round(niceMax / 2), niceMax].forEach((t) => {
    const y = yAt(t);
    grid += '<line x1="' + padL + '" y1="' + y + '" x2="' + (W - padR) + '" y2="' + y + '" stroke="var(--line)" stroke-width="1" stroke-dasharray="' + (t === 0 ? '0' : '3 4') + '"/>' +
      '<text x="' + (padL - 7) + '" y="' + (y + 3.5) + '" text-anchor="end" font-size="10.5" fill="var(--muted)">' + t + '</text>';
  });

  const coords = pts.map((p, i) => ({ x: xAt(i), y: yAt(p.wrong), p, i }));
  const linePoints = coords.map((c) => c.x.toFixed(1) + ',' + c.y.toFixed(1)).join(' ');
  const area = coords.length
    ? '<path d="M ' + coords[0].x.toFixed(1) + ' ' + yBase + ' ' + coords.map((c) => 'L ' + c.x.toFixed(1) + ' ' + c.y.toFixed(1)).join(' ') + ' L ' + coords[coords.length - 1].x.toFixed(1) + ' ' + yBase + ' Z" fill="var(--blue-soft)" opacity=".55"/>'
    : '';

  // x 轴标签按可用宽度抽稀；末尾日期固定显示，若与前一个刻度太近就丢掉前一个，避免手机端叠字
  const maxLabels = Math.max(3, Math.floor(innerW / 38));
  const step = Math.max(1, Math.ceil(n / maxLabels));
  const candidates = [];
  for (let i = 0; i < n - 1; i += step) candidates.push(i);
  candidates.push(n - 1);
  const labelBox = (i) => {
    const label = (pts[i] && pts[i].label) || '';
    const anchor = i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle';
    let x = xAt(i);
    if (anchor === 'start') x = Math.max(padL - 4, x - 2);
    if (anchor === 'end') x = Math.min(W - padR + 4, x + 2);
    const w = label.length * 6.2;
    const left = anchor === 'start' ? x : anchor === 'end' ? x - w : x - w / 2;
    return { i, label, anchor, x, left, right: left + w };
  };
  // 逐个按估算的文字包围盒测重叠：宁可直接跳过刻度，也不让手机端日期叠在一起
  const chosen = [];
  candidates.forEach((i) => {
    if (!pts[i]) return;
    const box = labelBox(i);
    while (chosen.length && box.left < chosen[chosen.length - 1].right + 4) {
      // 起始日期是横轴锚点，优先保留；被挤掉的是它后面那个刻度
      if (chosen[chosen.length - 1].i === 0 && i !== n - 1) return;
      chosen.pop();
    }
    chosen.push(box);
  });
  let xLabels = '';
  chosen.forEach((b) => {
    xLabels += '<text x="' + b.x.toFixed(1) + '" y="' + (H - 8) + '" text-anchor="' + b.anchor + '" font-size="10.5" fill="var(--muted)">' + b.label + '</text>';
  });

  const avgY = yAt(series.avg || 0);
  // 图例放在绘图区上方的留白里，不压在折线或数据点上
  const avgLine = '<line x1="' + padL + '" y1="' + avgY.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + avgY.toFixed(1) + '" stroke="var(--amber)" stroke-width="1.3" stroke-dasharray="4 4"/>' +
    '<text x="' + (W - padR) + '" y="13" text-anchor="end" font-size="10.5" fill="var(--amber)">日均 ' + (series.avg || 0).toFixed(1) + ' 道</text>';

  const dots = coords.filter((c) => c.p.wrong > 0 || c.i === n - 1).map((c) =>
    '<circle cx="' + c.x.toFixed(1) + '" cy="' + c.y.toFixed(1) + '" r="' + (c.p.wrong > 0 ? 3.4 : 2.2) + '" fill="var(--surface)" stroke="var(--blue)" stroke-width="2">' +
      '<title>' + c.p.label + '：阅读错题 ' + c.p.wrong + ' 道 · 作答 ' + c.p.answered + ' 题</title></circle>'
  ).join('');

  return '<svg class="curve-svg" viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="' + H + '" role="img" aria-label="' + (o.title || '阅读每日错题曲线') + '，日均 ' + (series.avg || 0).toFixed(1) + ' 道" style="display:block;width:100%;height:auto;max-height:220px">' +
    grid + area +
    '<polyline points="' + linePoints + '" fill="none" stroke="var(--blue)" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>' +
    avgLine + dots + xLabels +
  '</svg>';
}

function domainStats(list, domains) {
  const map = new Map(domains.map((d) => {
    const short = d.title.replace(/^阅读 · |^数学 · /, '');
    return [d.id, { id: d.id, title: d.title, short, count: 0, cardIds: [] }];
  }));
  (list || []).forEach((c) => {
    const d = matchDomain(c || {}, domains);
    const row = map.get(d.id);
    if (row) { row.count++; row.cardIds.push(c.id); }
  });
  return Array.from(map.values()).map((r) => ({
    id: r.id, title: r.title, short: r.short, count: r.count, cardIds: r.cardIds,
    pct: list && list.length ? Math.round((r.count / list.length) * 100) : 0
  }));
}

export function questionTypeStats(cards) {
  const all = Array.isArray(cards) ? cards : [];
  const read = all.filter((c) => c.mode === 'read');
  const math = all.filter((c) => c.mode !== 'read');
  return {
    read: { total: read.length, rows: domainStats(read, READ_DOMAINS) },
    math: { total: math.length, rows: domainStats(math, MATH_DOMAINS) }
  };
}

export function subjectSplit(cards) {
  const all = Array.isArray(cards) ? cards : [];
  const read = all.filter((c) => c.mode === 'read').length;
  const math = all.length - read;
  const pct = (n) => (all.length ? Math.round((n / all.length) * 100) : 0);
  return { total: all.length, read, math, readPct: pct(read), mathPct: pct(math) };
}

export function statusSplit(cards, progress, now) {
  const all = Array.isArray(cards) ? cards : [];
  const counts = { new: 0, wrong: 0, due: 0, mastered: 0 };
  all.forEach((c) => {
    const st = cardStatus(getCardProgress(progress, c.id), now || Date.now());
    if (counts[st] == null) counts[st] = 0;
    counts[st]++;
  });
  const pct = (n) => (all.length ? Math.round((n / all.length) * 100) : 0);
  return {
    total: all.length,
    new: counts.new, wrong: counts.wrong, due: counts.due, mastered: counts.mastered,
    newPct: pct(counts.new), wrongPct: pct(counts.wrong), duePct: pct(counts.due), masteredPct: pct(counts.mastered)
  };
}
