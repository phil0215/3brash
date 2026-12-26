// 全站学习数据统一（1.0.5.39.3）回归测试（Node ESM，零外部依赖）
// 覆盖：刷词/数学/阅读全站学习记录、完整备份与云合并、清空记录、重置进度、失败回滚、本地变更通知。
// 用法：node tests/study_unify.mjs
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const STORE = pathToFileURL(path.resolve('assets/studio/js/store.js')).href;
const K = {
  main: 'cuoti:studio:history:v1',
  result: 'cuoti:studio:result:v1',
  progress: 'cuoti:studio:progress:v1',
  session: 'cuoti:studio:session:v1',
  vocab: 'cuoti:vocab:v1',
  vh: 'cuoti:vocab:history:v1',
  sat: 'cuoti:sat:history:v1',
  satW: 'cuoti:sat:wrong:v1',
  satD: 'cuoti:sat:draft:v1',
  rd: 'cuoti:reading:history:v1',
  rdW: 'cuoti:reading:wrong:v1',
  rdL: 'cuoti:reading:last:v1',
  rdD: 'cuoti:reading:draft:v1'
};

function makeEnv() {
  const ls = new Map();
  const env = { ls, failKey: null, dirtyCalls: 0 };
  env.install = () => {
    globalThis.localStorage = {
      getItem: (k) => (ls.has(k) ? ls.get(k) : null),
      setItem: (k, v) => {
        if (env.failKey && env.failKey === k) throw new Error('QuotaExceededError');
        ls.set(k, String(v));
      },
      removeItem: (k) => { ls.delete(k); }
    };
    globalThis.window = { __STUDIO_LOCAL_CHANGE__: () => { env.dirtyCalls++; } };
  };
  const put = (k, v) => ls.set(k, JSON.stringify(v));
  const get = (k) => { try { return JSON.parse(ls.get(k) || 'null'); } catch (e) { return null; } };
  return { env, put, get };
}

const NOW = 1798260000000;
const HOUR = 3600000;

async function run() {
  const { env, put, get } = makeEnv();
  env.install();
  let n = 0;
  const loadStore = async () => import(STORE + '?study=' + (++n));

  // 1) 全站学习记录：数学 / 阅读 / 刷词 都进入 loadStudyHistory，并补齐标题与时长；坏记录跳过
  {
    const S = await loadStore();
    put(K.sat, [
      { id: 'sat1', at: NOW, kind: 'topic', title: '全真模考卷', total: 44, correct: 30, wrong: 10, blank: 4, durationMs: 600000 },
      { id: 'bad', at: 0, total: 1 }
    ]);
    put(K.rd, [{ id: 'rd1', at: NOW - HOUR, mode: 'skim', title: '', total: 5, correct: 3, wrong: 2, blank: 0, elapsedMs: 120000 }]);
    put(K.vh, [{ id: 'vw1', startedAt: NOW - 5000, finishedAt: NOW - 1000, total: 10, correct: 7, wrong: 3, blank: 0, durationMs: 20000 }]);
    const all = S.loadStudyHistory();
    assert.equal(all.length, 3);
    const bySrc = Object.fromEntries(all.map((r) => [r.src, r]));
    assert.equal(bySrc.sat.total, 44); assert.equal(bySrc.sat.durationMs, 600000); assert.equal(bySrc.sat.title, '全真模考卷');
    assert.equal(bySrc.reading.title, '阅读训练'); assert.equal(bySrc.reading.durationMs, 120000);
    assert.equal(bySrc.vocab.title, '刷词'); assert.equal(bySrc.vocab.durationMs, 20000); assert.equal(bySrc.vocab.pending, 0);
    assert.equal(S.recordAnswered(bySrc.sat), 40); // 未答不计入已答
    assert.equal(S.computeStreak(all, NOW + 60000), 1);
    console.log('[1/7] 数学/阅读/刷词并入全站学习记录，标题/时长/口径正确 OK');
  }

  // 2) 完整备份导出：带上三类历史与掌握状态；没有数据时不出现多余字段（老格式不变）
  {
    const S = await loadStore();
    const exp = S.studioExport();
    assert.equal(exp.satHistory.length, 1);
    assert.equal(exp.readingHistory.length, 1);
    assert.equal(exp.vocabHistory.length, 1);
    assert.equal(exp.satWrong, undefined); // 未产生错题回顾时不额外写字段
    put(K.satW, { q1: { count: 2, lastAt: NOW } });
    const exp2 = S.studioExport();
    assert.deepEqual(exp2.satWrong, { q1: { count: 2, lastAt: NOW } });
    console.log('[2/7] 完整备份导出包含数学/阅读/刷词记录与掌握状态 OK');
  }

  // 3) 导入/云合并：按 id 合并（不丢本机已有）；本机掌握状态优先；坏数据整份拒绝且不改动本机
  {
    const S = await loadStore();
    put(K.sat, [{ id: 'sat-local', at: NOW + 5000, title: '本机新场', total: 3, correct: 3, wrong: 0, blank: 0, durationMs: 1000 }]);
    put(K.rdW, { rLocal: { count: 1, lastAt: NOW } });
    const backup = {
      app: 'cuoti-studio', version: 1,
      satHistory: [{ id: 'sat-cloud', at: NOW, title: '云端场', total: 10, correct: 5, wrong: 5, blank: 0, durationMs: 1000 }],
      readingWrong: { rLocal: { count: 9, lastAt: 1 }, rCloud: { count: 1, lastAt: NOW } },
      vocabHistory: [{ id: 'vw-cloud', finishedAt: NOW, total: 4, correct: 4, wrong: 0, blank: 0, durationMs: 2000 }]
    };
    await S.studioImportBackup(backup);
    const sat = get(K.sat);
    assert.equal(sat.length, 2);
    assert.equal(sat[0].id, 'sat-local'); // 时间新的在前
    assert.equal(get(K.rdW).rLocal.count, 1); // 本机掌握状态不被覆盖
    assert.equal(get(K.rdW).rCloud.count, 1); // 云端缺的补进本机
    assert.equal(get(K.vh).some((r) => r.id === 'vw-cloud'), true);
    const before = env.ls.get(K.sat);
    await assert.rejects(() => S.studioImportBackup({ app: 'cuoti-studio', satHistory: 'bad' }), /bad-backup/);
    await assert.rejects(() => S.studioImportBackup({ app: 'cuoti-studio', satHistory: [{ id: 'x', at: 0 }] }), /bad-backup/);
    assert.equal(env.ls.get(K.sat), before); // 被拒的备份不能改动任何数据
    console.log('[3/7] 备份/云合并按 id 合并保留双方，坏备份整份拒绝且原数据不动 OK');
  }

  // 4) 导入不含新字段的老备份：原有数学/阅读记录不得被清掉
  {
    const S = await loadStore();
    const satBefore = env.ls.get(K.sat);
    await S.studioImportBackup({ app: 'cuoti-studio', version: 1, history: [], settings: { dailyGoal: 20 } });
    assert.equal(env.ls.get(K.sat), satBefore);
    console.log('[4/7] 老格式备份兼容，不误删本机数学/阅读记录 OK');
  }

  // 5) 清空练习记录：错题/数学/阅读/刷词历史与上一场结果全清，掌握进度、错题回顾、刷词掌握保留
  {
    const S = await loadStore();
    put(K.main, [{ id: 'h1', finishedAt: NOW, boardTitle: '练习', total: 1, correct: 1, wrong: 0, pending: 0, blank: 0, results: [] }]);
    put(K.progress, { version: 1, cards: { c1: { reps: 2 } } });
    put(K.result, { id: 'h1', finishedAt: NOW, boardTitle: '练习', total: 1, correct: 1, wrong: 0, blank: 0, pending: 0, results: [] });
    put(K.rdL, { v: 1, id: 'rd1' });
    put(K.vocab, { stats: { '1': { attempts: 2, mastery: 2 } }, xp: 300, daily: { date: '2026-12-26', count: 5 } });
    put(K.vh, [{ id: 'vw2', finishedAt: NOW, total: 5, correct: 5, wrong: 0, blank: 0, durationMs: 1000 }]);
    assert.equal(S.clearStudyRecords(), true);
    assert.deepEqual(get(K.main), []);
    assert.equal(get(K.result), null);
    assert.equal(get(K.sat), null);
    assert.equal(get(K.rd), null);
    assert.equal(get(K.rdL), null);
    assert.equal(get(K.vh), null);
    assert.deepEqual(get(K.progress), { version: 1, cards: { c1: { reps: 2 } } });
    assert.equal(Object.keys(get(K.satW)).length, 1);
    assert.equal(get(K.vocab).xp, 300);
    assert.equal(get(K.vocab).daily.count, 0);
    assert.equal(S.loadStudyHistory().length, 0);
    console.log('[5/7] 清空练习记录覆盖全部来源，掌握进度/错题回顾/刷词等级保留 OK');
  }

  // 6) 重置全部复习进度：历史、错题掌握、数学/阅读错题回顾与断点全清，刷词等级保留；写盘失败整体回滚
  {
    const S = await loadStore();
    put(K.progress, { version: 1, cards: { c1: { reps: 2 } } });
    put(K.main, [{ id: 'h2', finishedAt: NOW, boardTitle: '练习', total: 2, correct: 2, wrong: 0, pending: 0, blank: 0, results: [] }]);
    put(K.satW, { q1: { count: 1, lastAt: NOW } });
    put(K.rdW, { r1: { count: 1, lastAt: NOW } });
    put(K.satD, { v: 1, id: 'd1', qids: ['q1'], finished: false });
    put(K.rdD, { v: 1, id: 'd2', qids: ['r1'], finished: false });
    put(K.vh, [{ id: 'vw3', finishedAt: NOW, total: 2, correct: 2, wrong: 0, blank: 0, durationMs: 1000 }]);
    assert.equal(S.resetStudioProgress(), true);
    assert.deepEqual(get(K.progress), { version: 1, cards: {} });
    assert.equal(get(K.main).length, 0);
    assert.equal(get(K.satW), null);
    assert.equal(get(K.rdW), null);
    assert.equal(get(K.satD), null);
    assert.equal(get(K.rdD), null);
    assert.equal(get(K.vh), null);
    assert.equal(get(K.vocab).xp, 300);
    assert.equal(get(K.vocab).daily.count, 0);
    // 写盘失败（history 写不进去）→ 进度等全部回滚
    put(K.progress, { version: 1, cards: { keep: { reps: 1 } } });
    put(K.main, [{ id: 'h3', finishedAt: NOW, total: 1, correct: 1, wrong: 0, pending: 0, blank: 0, results: [] }]);
    env.failKey = K.main;
    assert.equal(S.resetStudioProgress(), false);
    env.failKey = null;
    assert.deepEqual(get(K.progress), { version: 1, cards: { keep: { reps: 1 } } });
    assert.equal(get(K.main)[0].id, 'h3');
    // clearStudyRecords 写盘失败也不得半清
    env.failKey = K.main;
    assert.equal(S.clearStudyRecords(), false);
    env.failKey = null;
    assert.equal(get(K.main)[0].id, 'h3');
    console.log('[6/7] 重置全部复习进度覆盖数学/阅读/刷词，失败整体回滚 OK');
  }

  // 7) 独立存储模块写盘后可通知云同步打脏标记
  {
    const S = await loadStore();
    const before = env.dirtyCalls;
    S.markLocalDirty();
    assert.equal(env.dirtyCalls, before + 1);
    console.log('[7/7] markLocalDirty 触发云同步脏标记 OK');
  }
  console.log('全站学习数据统一回归：7/7 全绿');
}

run().catch((e) => { console.error(e); process.exit(1); });