// 备份导入/导出事务原子性回归测试（Node ESM，零外部依赖）
// 覆盖：正常合并导入、IndexedDB 写盘失败、localStorage 写盘失败、坏备份、IndexedDB 读取失败。
// 用法：node tests/backup_tx.mjs
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const STORE = pathToFileURL(path.resolve('assets/studio/js/store.js')).href;

function makeEnv() {
  const ls = new Map();
  const kv = new Map();
  const env = {
    ls, kv,
    failLS: false,
    failIDB: false,
    failIDBKey: null,
    failIDBOpen: false
  };
  env.install = () => {
    globalThis.localStorage = {
      getItem: (k) => (ls.has(k) ? ls.get(k) : null),
      setItem: (k, v) => {
        if (env.failLS) throw new Error('QuotaExceededError');
        ls.set(k, String(v));
      },
      removeItem: (k) => { ls.delete(k); }
    };
    globalThis.window = { indexedDB: true };
    globalThis.indexedDB = {
      open: () => {
        const req = {};
        setTimeout(() => {
          if (env.failIDBOpen) { req.error = new Error('idb-open-denied'); req.onerror?.(); return; }
          req.result = {
            transaction: () => ({
              objectStore: () => ({
                get: (key) => {
                  const r = {};
                  setTimeout(() => { r.result = kv.has(key) ? kv.get(key) : undefined; r.onsuccess?.(); }, 0);
                  return r;
                },
                getAllKeys: () => {
                  const r = {};
                  setTimeout(() => { r.result = [...kv.keys()]; r.onsuccess?.(); }, 0);
                  return r;
                },
                put: (value, key) => {
                  const r = {};
                  setTimeout(() => {
                    if (env.failIDB || env.failIDBKey === key) { r.error = new Error('QuotaExceededError'); r.onerror?.(); return; }
                    kv.set(key, value);
                    r.onsuccess?.();
                  }, 0);
                  return r;
                },
                delete: (key) => {
                  const r = {};
                  setTimeout(() => { kv.delete(key); r.onsuccess?.(); }, 0);
                  return r;
                }
              })
            })
          };
          req.onsuccess?.();
        }, 0);
        return req;
      }
    };
  };
  return env;
}

function makeBackup() {
  return {
    app: 'cuoti', kind: 'backup', v: 2, at: Date.now(),
    lib: {
      items: [{
        id: 'doc_test_1', mode: 'math', title: '导入的错题本', created: 1, updated: 1,
        data: { mode: 'math', paper: '导入的错题本', cards: [{ id: 'c1', title: '题1', answer: '1' }] }
      }],
      folders: [{ id: 'f_new', name: '新文件夹' }],
      causeBook: { root: [] },
      causeTree: [{ id: 't1' }]
    },
    studio: {
      app: 'cuoti-studio', version: 1,
      progress: { version: 1, cards: { c1: { reps: 2 } } },
      history: [{ id: 'h1', finishedAt: 1700000000000, total: 1, results: [] }],
      settings: { dailyGoal: 40, theme: 'dark', showTimer: false }
    }
  };
}

async function run() {
  const env = makeEnv();
  env.install();
  // 避开 dbPromise 缓存：每个用例都重新导入 store.js（带唯一查询串）
  let n = 0;
  const loadStore = async () => import(STORE + '?case=' + (++n));

  // 1) 正常导入
  {
    env.ls.set('cuoti:studio:progress:v1', JSON.stringify({ version: 1, cards: { old: { reps: 1 } } }));
    env.ls.set('cuoti:studio:settings:v1', JSON.stringify({ dailyGoal: 10 }));
    env.kv.set('idx:本机', { items: [] });
    const S = await loadStore();
    const res = await S.studioImportBackup(makeBackup());
    assert.equal(res.kind, 'full');
    assert.equal(res.studio, true);
    assert.equal(res.added, 1);
    assert.equal(res.folders, 1);
    assert.equal(env.kv.has('item:doc_test_1'), true);
    assert.equal(env.ls.get('cuoti:studio:settings:v1').includes('"dailyGoal":40'), true);
    console.log('[1/6] 正常合并导入：新增错题本 + 恢复进度/历史/设置 OK');
  }

  // 2) IndexedDB 正文写入失败：必须回滚全部 localStorage 与已写入的 IDB
  {
    env.ls.clear(); env.kv.clear(); env.failLS = false; env.failIDB = false;
    env.ls.set('cuoti:studio:progress:v1', '{"version":1,"cards":{"keep":1}}');
    env.ls.set('cuoti:studio:settings:v1', '{"dailyGoal":10}');
    env.kv.set('idx:本机', { items: [] });
    env.failIDBKey = 'item:doc_test_1';
    const S = await loadStore();
    await assert.rejects(() => S.studioImportBackup(makeBackup()), /storage-full/);
    assert.equal(env.ls.get('cuoti:studio:progress:v1'), '{"version":1,"cards":{"keep":1}}');
    assert.equal(env.ls.get('cuoti:studio:settings:v1'), '{"dailyGoal":10}');
    assert.equal(env.ls.has('cuoti:folders:v1'), false);
    assert.equal(env.ls.has('cuoti:causes:v1'), false);
    assert.equal(env.kv.has('item:doc_test_1'), false);
    assert.deepEqual(env.kv.get('idx:本机'), { items: [] });
    env.failIDBKey = null;
    console.log('[2/6] IndexedDB 写满：全部回滚，原有数据未改动 OK');
  }

  // 3) localStorage 写盘失败发生在 studio 段：IDB 新增正文与索引必须一并回滚
  {
    env.ls.clear(); env.kv.clear(); env.failLS = false; env.failIDB = false;
    env.ls.set('cuoti:studio:progress:v1', '{"version":1,"cards":{"keep":2}}');
    env.ls.set('cuoti:studio:settings:v1', '{"dailyGoal":15}');
    const origIdx = { items: [] };
    env.kv.set('idx:本机', origIdx);
    const backup = makeBackup();
    // 先让正常写入完成，再在写 settings 时触发配额满
    const origSet = globalThis.localStorage.setItem;
    globalThis.localStorage.setItem = (k, v) => {
      if (k === 'cuoti:studio:settings:v1' && env.kv.has('item:doc_test_1')) throw new Error('QuotaExceededError');
      return origSet(k, v);
    };
    const S = await loadStore();
    await assert.rejects(() => S.studioImportBackup(backup), /storage-full/);
    assert.equal(env.ls.get('cuoti:studio:progress:v1'), '{"version":1,"cards":{"keep":2}}');
    assert.equal(env.ls.get('cuoti:studio:settings:v1'), '{"dailyGoal":15}');
    assert.equal(env.kv.has('item:doc_test_1'), false);
    assert.deepEqual(env.kv.get('idx:本机'), origIdx);
    globalThis.localStorage.setItem = origSet;
    console.log('[3/6] localStorage 写满：IDB 新增正文与索引一并回滚 OK');
  }

  // 4) 坏备份：在写任何数据之前就拒绝
  {
    env.ls.clear(); env.kv.clear(); env.failLS = false; env.failIDB = false;
    env.ls.set('cuoti:studio:settings:v1', '{"dailyGoal":20}');
    const S = await loadStore();
    await assert.rejects(() => S.studioImportBackup({ app: 'cuoti', kind: 'backup', lib: { items: [{ id: 'x' }] }, studio: { app: 'cuoti-studio', history: 'bad' } }), /bad-backup/);
    assert.equal(env.ls.get('cuoti:studio:settings:v1'), '{"dailyGoal":20}');
    assert.equal(env.kv.size, 0);
    console.log('[4/6] 损坏备份：零写入拒绝 OK');
  }

  // 5) IndexedDB 读取失败：导出必须标记 libOk:false，不谎称完整备份
  {
    env.ls.clear(); env.kv.clear(); env.failIDBOpen = true;
    const S = await loadStore();
    const rec = await S.studioExportFull();
    assert.equal(rec.libOk, false);
    assert.equal(rec.lib.items.length, 0);
    assert.ok(rec.studio && rec.studio.settings);
    env.failIDBOpen = false;
    console.log('[5/6] 错题本读取失败：libOk:false 如实标记 OK');
  }

  // 6) 索引里有文档但正文读不到：导出标记 libOk:false，不谎称完整
  {
    env.ls.clear(); env.kv.clear(); env.failIDBOpen = false; env.failIDB = false;
    env.kv.set('idx:本机', { items: [{ id: 'doc_missing', mode: 'math', title: '缺正文' }] });
    const S = await loadStore();
    const rec = await S.studioExportFull();
    assert.equal(rec.libOk, false);
    assert.equal(rec.lib.items.length, 1);
    assert.equal(rec.lib.items[0].data, null);
    console.log('[6/6] 单本正文缺失：libOk:false 如实标记 OK');
  }

  console.log('备份事务回归：6/6 全绿');
}

run().catch((e) => { console.error('FAIL', e); process.exit(1); });
