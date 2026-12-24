// Cuoti Studio · 统一的「考点」口径
// 单独成模块（不改 store.js 的对外导出），避免发版后浏览器仍缓存旧 store.js 时新视图导入失败。
import { cleanText } from './store.js';

// 数学取 point；阅读没有 point 时退回「考点翻译」trans，
// 否则所有阅读题都会被归进「未标注考点」，考点专项和学习报告都看不到阅读。
export function cardPoint(c) {
  if (!c) return '';
  const p = cleanText(c.point);
  if (p) return p;
  return c.mode === 'read' ? cleanText(c.trans) : '';
}

// 考点分组键：与错题本旧版最长 28 字的展示口径一致，避免同一考点出现两个名字。
export function cardPointKey(c) {
  const p = cardPoint(c);
  return p.length > 28 ? p.slice(0, 28) : p;
}