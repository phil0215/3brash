// 云同步回归（Node ESM，零外部依赖）：拉取合并、手动同步双向合并、同步期间新改动补推、拉取写盘不误标脏、备份模式/间隔真实生效。
// 用法：node tests/cloud_sync.mjs
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const BASE = path.resolve('assets/studio/js');
const ls = new Map();
globalThis.localStorage = {
  getItem: (k) => (ls.has(k) ? ls.get(k) : null),
  setItem: (k, v) => { ls.set(k, String(v)); },
  removeItem: (k) => { ls.delete(k); }
};
const docListeners = new Map();
const winListeners = new Map();
const listen = (map) => (type, fn) => { if (!map.has(type)) map.set(type, []); map.get(type).push(fn); };
const fireDoc = (type, ev) => { for (const fn of (docListeners.get(type) || [])) fn(ev || { type }); };
globalThis.window = Object.assign(Object.create(null), {
  addEventListener: listen(winListeners),
  dispatchEvent() { return true; },
  __CLOUD_CONFIG__: { endpoint: 'https://x', oauthRelayBaseUrl: '', publishableKey: 'k' }
});
globalThis.document = Object.assign(Object.create(null), {
  addEventListener: listen(docListeners),
  visibilityState: 'visible',
  dispatchEvent() { return true; }
});
globalThis.CustomEvent = class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } };

const NOW = 1798260000000;
const cloud = { payload: null, pushes: [], block: null };

const db = {
  from(table) {
    return {
      select() {
        return { maybeSingle: async () => ({ data: table === 'sync_state' && cloud.payload ? { payload: JSON.parse(JSON.stringify(cloud.payload)), updated_at: '2026-12-26T00:00:00Z' } : null, error: null }) };
      },
      upsert: async (row) => {
        if (table === 'sync_state') {
          const snap = JSON.parse(JSON.stringify(row.payload));
          cloud.pushes.push(snap);
          if (cloud.block) await cloud.block;
          cloud.payload = snap;
        }
        return { error: null };
      },
      insert: async () => ({ error: null })
    };
  }
};
const fakeClient = {
  auth: {
    signInWithPassword: async () => ({ data: { user: { id: 'u1', email: 'a@b.com' } }, error: null }),
    getUser: async () => ({ data: { id: 'u1', email: 'a@b.com' }, error: null })
  },
  database: db
};
globalThis.window.WorkBuddyCloud = { createWorkBuddyCloud: () => fakeClient };

const S = await import(pathToFileURL(path.join(BASE, 'store.js')).href);
const C = await import(pathToFileURL(path.join(BASE, 'cloud.js')).href);
globalThis.window.__STUDIO_LOCAL_CHANGE__ = C.markDirty;

const put = (k, v) => ls.set(k, JSON.stringify(v));
const get = (k) => JSON.parse(ls.get(k) || 'null');
const historyRec = (id, at) => ({ id, finishedAt: at, total: 1, correct: 1, wrong: 0, pending: 0, blank: 0, results: [] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 建立登录态（真实走 signInWithPassword，不触发同步）
await C.signInWithPassword('a@b.com', 'Pass1234');

// 1) sign-in 拉取合并：云端独有历史与本机独有历史并集，本机自定义设置保留；拉取写盘不触发额外补推
{
  ls.clear();
  put('cuoti:studio:history:v1', [historyRec('h-local', NOW)]);
  put('cuoti:studio:settings:v1', { dailyGoal: 30 });
  cloud.payload = { app: 'cuoti-studio', version: 1, history: [historyRec('h-cloud', NOW + 1000)], settings: { dailyGoal: 40 } };
  cloud.pushes = [];
  await C.syncNow('sign-in');
  assert.equal(cloud.pushes.length, 1);
  const st = cloud.pushes[0].studio;
  assert.deepEqual(st.history.map((r) => r.id).sort(), ['h-cloud', 'h-local']);
  assert.equal(st.settings.dailyGoal, 30);
  await sleep(700);
  assert.equal(cloud.pushes.length, 1, '拉取合并写盘不应再触发补推');
  console.log('[1/9] sign-in 拉取合并且拉取写盘不误标脏 OK');
}

// 2) 手动同步只上传、不把云端旧数据拉回本机；pushNow 先做非破坏性合并，双端独有记录都留在上云快照里
{
  ls.clear();
  put('cuoti:studio:history:v1', [historyRec('m-local', NOW)]);
  cloud.payload = { app: 'cuoti-studio', version: 1, history: [historyRec('m-cloud', NOW - 500)] };
  cloud.pushes = [];
  globalThis.window.__STUDIO_LOCAL_CHANGE__(); // dirty = true
  const res = await C.syncNow('manual');
  assert.equal(res.pulled.pulled, false, '手动同步不拉取云端覆盖本机');
  assert.equal(cloud.pushes.length, 1);
  assert.deepEqual(cloud.pushes[0].studio.history.map((r) => r.id).sort(), ['m-cloud', 'm-local'], '云端独有记录通过非破坏性合并保留在上云快照中');
  assert.deepEqual(get('cuoti:studio:history:v1').map((r) => r.id), ['m-local'], '本机记录不被云端旧数据改写');
  console.log('[2/9] 手动同步上云合并保留双端记录、不覆盖本机 OK');
}

// 3) 同步进行中用户又写了新记录：首推快照之后写入也不丢，本轮结束自动补推一次
{
  ls.clear();
  cloud.payload = null; // 隔离上一用例留下的云端快照
  put('cuoti:studio:history:v1', [historyRec('before-sync', NOW)]);
  cloud.pushes = [];
  let release;
  cloud.block = new Promise((r) => { release = r; });
  const first = C.syncNow('local-change'); // 只推：pushNow 先导出快照，然后卡在 upsert
  await sleep(30);
  put('cuoti:studio:history:v1', [historyRec('during-sync', NOW + 1), historyRec('before-sync', NOW)]);
  globalThis.window.__STUDIO_LOCAL_CHANGE__(); // 同步中写入 → 必须记下待补推
  release();
  cloud.block = null;
  await first;
  assert.deepEqual(cloud.pushes[0].studio.history.map((r) => r.id).sort(), ['before-sync']);
  await sleep(700); // finally 里 400ms 后自动补推
  assert.equal(cloud.pushes.length >= 2, true, '应自动补推一次');
  const last = cloud.pushes[cloud.pushes.length - 1].studio;
  assert.deepEqual(last.history.map((r) => r.id).sort(), ['before-sync', 'during-sync']);
  console.log('[3/9] 同步期间新写入的本地记录自动补推不丢失 OK');
}

// 4) 合并拉取不打断本机未完成断点，且本机阅读上一场（较新）不会被云端旧结果顶掉
{
  ls.clear();
  put('cuoti:studio:session:v1', { questionIds: ['q1', 'q2'], idx: 1, answers: { q1: 'A' } });
  const localLast = { v: 1, id: 'last-local', at: NOW + 5000, total: 2, correct: 2, wrong: 0, blank: 0, elapsedMs: 1000, items: [{ qid: 'q1', ok: true }, { qid: 'q2', ok: true }] };
  const cloudLast = { v: 1, id: 'last-cloud', at: NOW, total: 2, correct: 1, wrong: 1, blank: 0, elapsedMs: 1000, items: [{ qid: 'q1', ok: true }, { qid: 'q2', ok: false }] };
  put('cuoti:reading:last:v1', localLast);
  cloud.payload = { app: 'cuoti-studio', version: 1, progress: { version: 1, cards: { c1: { lastAt: NOW, attempts: 2, reps: 1 } } }, readingLast: cloudLast };
  cloud.pushes = [];
  await C.syncNow('manual');
  assert.equal(get('cuoti:studio:session:v1').idx, 1);
  assert.equal(get('cuoti:reading:last:v1').id, 'last-local');
  console.log('[4/9] 合并拉取保留断点与较新阅读上一场 OK');
}

// 5) 手动备份模式：本机改动只落本机并持久化 dirty 标记，800ms 与间隔检查都不自动上传
{
  ls.clear();
  cloud.pushes = [];
  cloud.block = null;
  cloud.payload = null;
  put('cuoti:studio:history:v1', [historyRec('manual-local', NOW)]);
  put('cuoti:studio:settings:v1', { backupMode: 'manual', backupInterval: 15 });
  C.installDirtyHook(); // lastBackupMode = manual
  C.markDirty();
  await sleep(950);
  assert.equal(cloud.pushes.length, 0, '手动模式 markDirty 不应 800ms 后自动上传');
  await C.maybeAutoBackup();
  await sleep(30);
  assert.equal(cloud.pushes.length, 0, '手动模式定时检查不应上传');
  assert.equal(C.isDirty(), true, '本机改动应保持待备份状态');
  assert.equal(ls.get('cuoti:cloud:dirty:v1'), '1', '待备份标记应写入本机存储，刷新后仍能提示');
  console.log('[5/9] 手动模式不自动上传且待备份标记持久化 OK');
}

// 6) 从手动切回自动且有未备份改动：即使未到间隔也立刻补传一次，并清除待备份标记
{
  cloud.pushes = [];
  put('cuoti:studio:history:v1', [historyRec('manual-local', NOW), historyRec('after-switch', NOW + 1)]);
  put('cuoti:studio:settings:v1', { backupMode: 'auto', backupInterval: 15 });
  put('cuoti:cloud:sync:v1', { lastPushAt: Date.now() - 1000 }); // 距上次备份仅 1 秒
  fireDoc('cuoti:backup-settings-changed');
  await sleep(250);
  assert.equal(cloud.pushes.length, 1, '切回自动且有未备份改动时应立即补传一次');
  assert.equal(C.isDirty(), false, '补传成功后应清除待备份状态');
  assert.equal(ls.has('cuoti:cloud:dirty:v1'), false, '补传成功后应移除本机待备份标记');
  assert.equal(cloud.pushes[0].studio.history.some((r) => r.id === 'after-switch'), true);
  console.log('[6/9] 手动切回自动且有未备份改动立刻补传 OK');
}

// 7) 自动备份模式严格按间隔：改动不提前上传，未到间隔不传，到期才上传完整快照
{
  cloud.pushes = [];
  put('cuoti:studio:history:v1', [historyRec('auto-new', NOW + 2), historyRec('after-switch', NOW + 1)]);
  C.markDirty();
  await sleep(950);
  assert.equal(cloud.pushes.length, 0, '自动模式写入后不应 800ms 立即上传');
  await C.maybeAutoBackup();
  await sleep(50);
  assert.equal(cloud.pushes.length, 0, '未到自动备份间隔不应提前上传');
  assert.equal(C.isDirty(), true, '仍有待备份改动');
  ls.set('cuoti:cloud:sync:v1', JSON.stringify({ lastPushAt: Date.now() - 16 * 60000 }));
  await C.maybeAutoBackup();
  await sleep(120);
  assert.equal(cloud.pushes.length, 1, '超过 15 分钟间隔应自动上传');
  assert.equal(C.isDirty(), false);
  assert.equal(cloud.pushes[0].studio.history.some((r) => r.id === 'auto-new'), true);
  console.log('[7/9] 自动模式按设定间隔上传、未到间隔不提前推 OK');
}

// 8) 手动备份模式下用户点「立即备份到云端」仍立即上传并清除待备份状态
{
  cloud.pushes = [];
  cloud.payload = null; // 显式立即备份会先拉取合并；清空云端旧快照，避免 Node 环境触发图片库 IndexedDB 合并
  put('cuoti:studio:settings:v1', { backupMode: 'manual', backupInterval: 15 });
  fireDoc('cuoti:backup-settings-changed');
  put('cuoti:studio:history:v1', [historyRec('manual-explicit', NOW + 3), historyRec('auto-new', NOW + 2)]);
  C.markDirty();
  await sleep(100);
  assert.equal(cloud.pushes.length, 0, '手动模式等待期间不上传');
  await C.syncNow('manual');
  assert.equal(cloud.pushes.length, 1, '显式立即备份应上传');
  assert.equal(cloud.pushes[0].studio.history.some((r) => r.id === 'manual-explicit'), true);
  assert.equal(C.isDirty(), false);
  assert.equal(ls.has('cuoti:cloud:dirty:v1'), false);
  console.log('[8/9] 手动模式显式立即备份上传并清除待备份状态 OK');
}

// 9) 手动备份模式刷新页面恢复会话时只拉取合并不自动上传（由 initCloud 手动分支调用 pullAndMerge）
{
  cloud.pushes = [];
  cloud.payload = { app: 'cuoti-studio', version: 1, history: [historyRec('cloud-restore', NOW + 9)] };
  put('cuoti:studio:settings:v1', { backupMode: 'manual', backupInterval: 15 });
  const r = await C.pullAndMerge();
  assert.equal(r.pulled, true);
  assert.equal(cloud.pushes.length, 0, '手动模式恢复会话的拉取合并不应自动上传');
  const hist = get('cuoti:studio:history:v1') || [];
  assert.equal(hist.some((x) => x.id === 'cloud-restore'), true, '云端独有记录应合并进本机');
  assert.equal(hist.some((x) => x.id === 'manual-explicit'), true, '本机已有记录不应被覆盖');
  console.log('[9/9] 手动模式拉取合并只合并不上传 OK');
}

console.log('云同步回归：9/9 全绿');
process.exit(0);
