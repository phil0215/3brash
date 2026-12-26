// 云同步回归（Node ESM，零外部依赖）：拉取合并、手动同步双向合并、同步期间新改动补推、拉取写盘不误标脏。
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
const ev = { addEventListener() {}, dispatchEvent() { return true; } };
globalThis.window = Object.assign(Object.create(null), { addEventListener() {}, __CLOUD_CONFIG__: { endpoint: 'https://x', oauthRelayBaseUrl: '', publishableKey: 'k' } });
globalThis.document = Object.assign(Object.create(null), { addEventListener() {}, visibilityState: 'visible', dispatchEvent() { return true; } });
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
  console.log('[1/4] sign-in 拉取合并且拉取写盘不误标脏 OK');
}

// 2) 手动同步即使本机 dirty 也先拉云端合并再推：两端独有记录一起上云，不丢任何一端
{
  ls.clear();
  put('cuoti:studio:history:v1', [historyRec('m-local', NOW)]);
  cloud.payload = { app: 'cuoti-studio', version: 1, history: [historyRec('m-cloud', NOW - 500)] };
  cloud.pushes = [];
  globalThis.window.__STUDIO_LOCAL_CHANGE__(); // dirty = true（旧实现会让 manual 跳过拉取）
  const res = await C.syncNow('manual');
  assert.equal(res.pulled.pulled, true);
  assert.equal(cloud.pushes.length, 1);
  assert.deepEqual(cloud.pushes[0].studio.history.map((r) => r.id).sort(), ['m-cloud', 'm-local']);
  console.log('[2/4] 手动同步带本机改动时先拉取合并再推，双端记录都在 OK');
}

// 3) 同步进行中用户又写了新记录：首推快照之后写入也不丢，本轮结束自动补推一次
{
  ls.clear();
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
  console.log('[3/4] 同步期间新写入的本地记录自动补推不丢失 OK');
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
  console.log('[4/4] 合并拉取保留断点与较新阅读上一场 OK');
}

console.log('云同步回归：4/4 全绿');
process.exit(0);
