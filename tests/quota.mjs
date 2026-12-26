// 三把刷 · 500 MB 配额分档、分级通知、550 MB 超限宽限与裁剪单元测试
import assert from 'node:assert/strict';
import {
  QUOTA_MB, OVER_MB, GRACE_MS, utf8Bytes, mbOf, bandOf, alertLevelOf,
  evaluateQuota, messageFor, readNotices, readAlertState,
  evaluateOverLimit, cancelOverLimit, markOverLimitTrim, readOverState, trimBackupToLimit,
} from '../assets/studio/js/quota.js';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
const events = [];
globalThis.document = { dispatchEvent: (e) => events.push(e.detail) };
const queued = [];

assert.equal(QUOTA_MB, 500);
assert.equal(OVER_MB, 550);
assert.equal(GRACE_MS, 7 * 24 * 60 * 60 * 1000);
assert.equal(utf8Bytes('abc'), 3);
assert.equal(utf8Bytes('中文'), 6);
assert.equal(utf8Bytes({ a: '中' }), Buffer.byteLength(JSON.stringify({ a: '中' })));
assert.equal(mbOf(1024 * 1024 * 250), 250);

// 颜色分档：100–200 蓝、200–300 绿、300–400 黄、400–500（含超限）红
const bands = [
  [0, 'safe'], [99.9, 'safe'], [100, 'blue'], [199.9, 'blue'],
  [200, 'green'], [299.9, 'green'], [300, 'yellow'], [399.9, 'yellow'],
  [400, 'red'], [500, 'red'], [550, 'red'], [600, 'red'],
];
for (const [mb, key] of bands) assert.equal(bandOf(mb).key, key, 'band ' + mb);
console.log('[1/5] 字节口径与四色分档边界 OK');

// 通知档位：450 提醒（内存不多+推荐升级）、500 警告、550 超限警告
const levels = [[0, 'none'], [449.9, 'none'], [450, 'warn'], [499.9, 'warn'], [500, 'danger'], [549.9, 'danger'], [550, 'over'], [600, 'over']];
for (const [mb, key] of levels) assert.equal(alertLevelOf(mb), key, 'level ' + mb);
assert.ok(messageFor('warn', 450).includes('内存不太多了'));
assert.ok(messageFor('warn', 450).includes('扩容'));
assert.ok(messageFor('danger', 500).includes('警告'));
assert.ok(messageFor('over', 550).includes('7 天'));
console.log('[2/5] 通知档位与文案 OK');

// 450 → 500 → 550 逐档触发、同档不重复；跌回 450 以下重新武装
const opts = { phone: '13800138000', queueSms: (info) => queued.push(info) };
assert.equal(evaluateQuota(449.9, opts).triggered, false);
assert.equal(evaluateQuota(450, opts).triggered, true);
assert.equal(evaluateQuota(480, opts).triggered, false);
assert.equal(evaluateQuota(500, opts).triggered, true);
assert.equal(evaluateQuota(520, opts).triggered, false);
assert.equal(evaluateQuota(550, opts).triggered, true);
assert.equal(evaluateQuota(560, opts).triggered, false);
assert.equal(readAlertState().highest, 'over');
assert.equal(events.length, 3);
assert.equal(queued.length, 3);
assert.deepEqual(queued.map((q) => q.level), ['warn', 'danger', 'over']);
assert.equal(queued[2].phone, '13800138000');
assert.equal(readNotices().length, 3);
console.log('[3/5] 分级触发、去重、短信队列与本地留档 OK');

// 550 MB 超限 7 天宽限与取消
const T0 = 1700000000000;
let s = evaluateOverLimit(549.9, T0);
assert.equal(s.over, false);
s = evaluateOverLimit(550, T0);
assert.equal(s.over, true);
assert.equal(s.started, true);
assert.equal(s.due, false);
assert.equal(s.daysLeft, 7);
assert.equal(evaluateOverLimit(552, T0 + GRACE_MS - 1).due, false);
assert.equal(evaluateOverLimit(552, T0 + GRACE_MS).due, true);
assert.equal(evaluateOverLimit(552, T0 + GRACE_MS * 2).started, false);
// 降回 550 以下即重置倒计时
assert.equal(evaluateOverLimit(500, T0 + GRACE_MS * 2).over, false);
assert.equal(readOverState().since, 0);
assert.equal(evaluateOverLimit(550, T0 + GRACE_MS * 3).started, true);
// 导出/扩容取消倒计时
cancelOverLimit('export');
assert.equal(readOverState().since, 0);
assert.equal(readOverState().cancelReason, 'export');

// 跌回 450 以下后重新武装
assert.equal(evaluateQuota(300, opts).triggered, false);
assert.equal(readAlertState().highest, 'none');
assert.equal(evaluateQuota(450, opts).triggered, true);
console.log('[4/5] 7 天宽限、取消倒计时与重新武装 OK');

// 裁剪纯函数：只裁历史/回收站/图片，保留错题卡本体、题目文字、错因、进度与设置
const bigImg = 'data:image/png;base64,' + 'A'.repeat(400000);
const backup = {
  app: 'cuoti', kind: 'backup', v: 2, at: T0, libOk: true,
  lib: {
    items: [{ id: 'doc1', title: '数学错题', data: { cards: [{ id: 'c1', q: '题目文字', a: '答案', cause: '错因', images: { blank: [bigImg], solution: [bigImg] } }] } }],
    folders: [{ id: 'math', name: '数学错题本' }],
    trash: [{ id: 't1', data: 'x'.repeat(200000) }],
  },
  studio: {
    history: Array.from({ length: 60 }, (_, i) => ({ at: T0 + i * 1000, score: i })),
    settings: { dailyGoal: 20 },
    progress: { c1: { due: 123 } },
  },
};
const beforeBytes = utf8Bytes(backup);
const target = 300000;
const res = trimBackupToLimit(backup, target);
assert.ok(res.finalBytes <= target, 'trimmed <= target');
assert.ok(res.removedBytes > 0, 'removed something');
assert.equal(res.payload.lib.items[0].data.cards[0].q, '题目文字');
assert.equal(res.payload.lib.items[0].data.cards[0].cause, '错因');
assert.equal(res.payload.lib.folders[0].name, '数学错题本');
assert.equal(res.payload.studio.settings.dailyGoal, 20);
assert.equal(res.payload.studio.progress.c1.due, 123);
assert.ok(res.detail.history > 0 || res.detail.trash > 0 || res.detail.images > 0);
assert.equal(utf8Bytes(backup), beforeBytes, '原对象未被就地修改');
markOverLimitTrim({ mb: 550, detail: res.detail });
assert.ok(readOverState().lastTrimAt > 0);
console.log('[5/5] 超限裁剪纯函数与错题保护 OK');

console.log('配额与通知回归：5/5 全绿');
