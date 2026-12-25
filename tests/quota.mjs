// 三把刷 · 500 MB 配额分档与分级通知单元测试
import assert from 'node:assert/strict';
import { QUOTA_MB, utf8Bytes, mbOf, bandOf, alertLevelOf, evaluateQuota, messageFor, readNotices, readAlertState } from '../assets/studio/js/quota.js';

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
assert.equal(utf8Bytes('abc'), 3);
assert.equal(utf8Bytes('中文'), 6);
assert.equal(utf8Bytes({ a: '中' }), Buffer.byteLength(JSON.stringify({ a: '中' })));
assert.equal(mbOf(1024 * 1024 * 250), 250);

// 颜色分档：100–250 蓝、251–350 黄、351–500 红
const bands = [[0, 'safe'], [99.9, 'safe'], [100, 'blue'], [250, 'blue'], [250.9, 'blue'], [251, 'yellow'], [350, 'yellow'], [350.9, 'yellow'], [351, 'red'], [500, 'red'], [600, 'red']];
for (const [mb, key] of bands) assert.equal(bandOf(mb).key, key, 'band ' + mb);

// 通知档位：400 提醒、450 预警、470–500 警告
const levels = [[0, 'none'], [399.9, 'none'], [400, 'remind'], [449.9, 'remind'], [450, 'warn'], [469.9, 'warn'], [470, 'danger'], [500, 'danger']];
for (const [mb, key] of levels) assert.equal(alertLevelOf(mb), key, 'level ' + mb);
assert.ok(messageFor('remind', 400).includes('建议适时清理'));
assert.ok(messageFor('warn', 450).includes('即将接近'));
assert.ok(messageFor('danger', 470).includes('警告区间'));
console.log('[1/3] 字节口径、颜色分档、通知档位边界 OK');

// 400 → 450 → 470 逐档触发，同档不重复；跌回 400 以下重新武装
const opts = { phone: '13800138000', queueSms: (info) => queued.push(info) };
assert.equal(evaluateQuota(399.9, opts).triggered, false);
assert.equal(evaluateQuota(400, opts).triggered, true);
assert.equal(evaluateQuota(420, opts).triggered, false);
assert.equal(evaluateQuota(450, opts).triggered, true);
assert.equal(evaluateQuota(460, opts).triggered, false);
assert.equal(evaluateQuota(470, opts).triggered, true);
assert.equal(evaluateQuota(499, opts).triggered, false);
assert.equal(readAlertState().highest, 'danger');
assert.equal(events.length, 3);
assert.equal(queued.length, 3);
assert.equal(queued[0].level, 'remind');
assert.equal(queued[1].level, 'warn');
assert.equal(queued[2].level, 'danger');
assert.equal(queued[2].phone, '13800138000');
assert.equal(readNotices().length, 3);
console.log('[2/3] 分级触发、去重、短信队列与本地留档 OK');

// 跌回安全区后再次升档应重新提醒
assert.equal(evaluateQuota(300, opts).triggered, false);
assert.equal(readAlertState().highest, 'none');
assert.equal(evaluateQuota(400, opts).triggered, true);
assert.equal(events.length, 4);
assert.equal(queued.length, 4);
console.log('[3/3] 跌回阈值后重新武装 OK');

console.log('配额与通知回归：3/3 全绿');
