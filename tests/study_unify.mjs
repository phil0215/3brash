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
  settings: 'cuoti:studio:settings:v1',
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
    console.log('[7/10] markLocalDirty 触发云同步脏标记 OK');
  }

  // 8) 断点练习统计与清除：数学训练 / 阅读训练断点一并计入、一并清掉，且不动历史
  {
    const S = await loadStore();
    env.ls.clear();
    put(K.main, [{ id: 'keep', finishedAt: NOW, total: 1, correct: 1, wrong: 0, pending: 0, blank: 0, results: [] }]);
    put(K.vocabHistory, [{ id: 'vw-keep', finishedAt: NOW, total: 1, correct: 1, wrong: 0, blank: 0, durationMs: 1000 }]);
    put(K.session, { questionIds: ['q1', 'q2'], idx: 0, answers: {} });
    put('cuoti:sat:draft:v1', { kind: 'topic', qids: ['a', 'b', 'c'], idx: 0, answers: {} });
    put('cuoti:reading:draft:v1', { kind: 'set', qids: ['r1'], idx: 0, answers: {} });
    assert.deepEqual(S.countStudyDrafts(), { sat: 3, reading: 1 });
    const beforeDirty = env.dirtyCalls;
    assert.equal(S.clearStudyDrafts(), true);
    assert.equal(env.ls.has(K.session), false);
    assert.equal(env.ls.has('cuoti:sat:draft:v1'), false);
    assert.equal(env.ls.has('cuoti:reading:draft:v1'), false);
    assert.equal(get(K.main).length, 1);
    assert.equal(get(K.vocabHistory).length, 1);
    assert.deepEqual(S.countStudyDrafts(), { sat: 0, reading: 0 });
    assert.equal(env.dirtyCalls, beforeDirty + 1);
    console.log('[8/11] 断点练习统计与清除覆盖错题/数学/阅读，不动历史 OK');
  }

  // 9) 云端拉取合并：两端进度/历史/刷词都不丢，本机自定义设置、偏好与未完成断点不被云端旧数据顶掉
  {
    const S = await loadStore();
    env.ls.clear();
    put(K.progress, { version: 1, cards: { a: { lastAt: 100, attempts: 1, reps: 1, status: 'correct' }, b: { lastAt: 300, attempts: 2, reps: 2, status: 'correct' } } });
    put(K.main, [{ id: 'h-local', finishedAt: NOW, total: 1, correct: 1, wrong: 0, pending: 0, blank: 0, results: [] }]);
    put(K.settings, { dailyGoal: 30 });
    put(K.vocab, { xp: 200, totalAnswers: 10, totalCorrect: 6, bestStreak: 3, deck: 'sat800', group: 'all', mode: 'mixed', roundSize: 10, sound: true, timer: false,
      stats: { '1': { attempts: 3, correct: 2, wrong: 1, streak: 1, mastery: 2, review: false }, '9': { attempts: 1, correct: 1, wrong: 0, streak: 1, mastery: 1, review: false } },
      daily: { date: '2026-12-26', count: 2 } });
    put(K.session, { questionIds: ['q1'], idx: 0, answers: {} });
    put(K.result, { id: 'h-local', finishedAt: NOW, total: 1, correct: 1, wrong: 0, blank: 0, pending: 0, results: [] });
    put(K.sat, [{ id: 'sat-local', at: NOW, total: 3, correct: 2, wrong: 1, blank: 0, durationMs: 5000 }]);
    const cloud = {
      app: 'cuoti-studio', version: 1,
      progress: { version: 1, cards: { a: { lastAt: 500, attempts: 3, reps: 3, status: 'correct' }, c: { lastAt: 200, attempts: 1, reps: 1, status: 'wrong' } } },
      history: [
        { id: 'h-local', finishedAt: NOW, total: 1, correct: 1, wrong: 0, pending: 0, blank: 0, results: [] },
        { id: 'h-cloud', finishedAt: NOW + 1000, total: 2, correct: 2, wrong: 0, pending: 0, blank: 0, results: [] }
      ],
      settings: { dailyGoal: 40 },
      vocab: { xp: 350, totalAnswers: 15, totalCorrect: 9, bestStreak: 4, deck: 'pair', group: 'all', mode: 'mixed', roundSize: 20, sound: false, timer: true,
        stats: { '1': { attempts: 2, correct: 1, wrong: 1, streak: 0, mastery: 3, review: true }, '2': { attempts: 1, correct: 1, wrong: 0, streak: 1, mastery: 1, review: false } },
        daily: { date: '2026-12-26', count: 5 } },
      satHistory: [{ id: 'sat-cloud', at: NOW + 2000, total: 5, correct: 4, wrong: 1, blank: 0, durationMs: 8000 }]
    };
    await S.studioImportBackup(cloud, { merge: true });
    const p = get(K.progress);
    assert.equal(p.cards.a.reps, 3); assert.equal(p.cards.a.lastAt, 500);
    assert.equal(p.cards.b.reps, 2); assert.equal(p.cards.c.reps, 1);
    const main = get(K.main);
    assert.deepEqual(main.map((r) => r.id), ['h-cloud', 'h-local']);
    assert.equal(get(K.settings).dailyGoal, 30); // 本机自定义设置不被云端旧值覆盖
    const v = get(K.vocab);
    assert.equal(v.xp, 350); assert.equal(v.totalAnswers, 15); assert.equal(v.deck, 'sat800'); assert.equal(v.roundSize, 10);
    assert.equal(v.stats['1'].attempts, 3); assert.equal(v.stats['1'].mastery, 2); // 取作答次数更多的本机记录
    assert.equal(v.stats['9'].mastery, 1); assert.equal(v.stats['2'].mastery, 1); // 两端独有的词都保留
    assert.equal(v.daily.count, 5); // 同一天取较大计数
    assert.equal(get(K.session).questionIds[0], 'q1'); // 未完成断点不因同步被打断
    assert.equal(get(K.result).id, 'h-local'); // 上一场成绩保留
    assert.deepEqual(get(K.sat).map((r) => r.id), ['sat-cloud', 'sat-local']);
    // 全新默认设置设备：接受云端设置（新设备恢复）
    env.ls.delete(K.settings);
    await S.studioImportBackup({ app: 'cuoti-studio', settings: { dailyGoal: 40 } }, { merge: true });
    assert.equal(get(K.settings).dailyGoal, 40);
    console.log('[9/11] 云拉取合并保留两端进度/历史/刷词/断点，默认设置设备可恢复云端设置 OK');
  }

  // 10) 手动导入（不带 merge）仍按备份恢复，且写盘失败整体回滚；合并模式失败也整体回滚
  {
    const S = await loadStore();
    env.ls.clear();
    put(K.progress, { version: 1, cards: { keep: { reps: 1 } } });
    put(K.main, [{ id: 'h-local', finishedAt: NOW, total: 1, correct: 1, wrong: 0, pending: 0, blank: 0, results: [] }]);
    put(K.settings, { dailyGoal: 30 });
    put(K.session, { questionIds: ['q1'], idx: 0, answers: {} });
    S.studioImport({ app: 'cuoti-studio', history: [{ id: 'h-backup', finishedAt: NOW + 5, total: 2, correct: 2, wrong: 0, pending: 0, blank: 0, results: [] }], settings: { dailyGoal: 10 } });
    assert.equal(get(K.settings).dailyGoal, 10);
    assert.deepEqual(get(K.main).map((r) => r.id), ['h-backup']);
    assert.equal(env.ls.has(K.session), false);
    // 合并模式写盘失败 → 前面已写的进度 / 历史 / 设置 / 刷词全部回滚
    put(K.progress, { version: 1, cards: { keep: { lastAt: 1, reps: 1 } } });
    put(K.settings, { dailyGoal: 30 });
    put(K.main, [{ id: 'h-local', finishedAt: NOW, total: 1, correct: 1, wrong: 0, pending: 0, blank: 0, results: [] }]);
    put(K.vocab, { xp: 100, stats: {}, daily: { date: '', count: 0 } });
    const snapMain = env.ls.get(K.main);
    env.failKey = K.sat;
    assert.throws(() => S.studioImport({
      app: 'cuoti-studio', progress: { version: 1, cards: { x: { lastAt: 9, reps: 9 } } },
      settings: { dailyGoal: 60 }, vocab: { xp: 999, stats: {}, daily: { date: '', count: 0 } },
      satHistory: [{ id: 'sat-x', at: NOW, total: 1, correct: 1, wrong: 0, blank: 0, durationMs: 100 }]
    }, { merge: true }), /storage-full/);
    env.failKey = null;
    assert.equal(get(K.progress).cards.x, undefined);
    assert.equal(get(K.settings).dailyGoal, 30);
    assert.equal(env.ls.get(K.main), snapMain);
    assert.equal(get(K.vocab).xp, 100);
    console.log('[10/11] 手动导入仍为恢复语义，合并/覆盖写盘失败整体回滚 OK');
  }
  // 11) 阅读上一场成绩：随备份导出、坏数据拒绝、云合并取较新、手动导入恢复，写盘失败整体回滚
  {
    const S = await loadStore();
    env.ls.clear();
    const last = { v: 1, id: 'rd1', at: NOW, mode: 'drill', kind: 'drill', title: '略读训练', total: 2, correct: 1, wrong: 1, blank: 0, elapsedMs: 1000,
      items: [{ qid: 'q1', ok: true }, { qid: 'q2', ok: false }] };
    put(K.rdL, last);
    assert.deepEqual(S.studioExport().readingLast, last);
    put(K.rdL, { v: 1, at: NOW, items: [{ ok: true }] }); // 缺 qid 的坏本机数据不导出
    assert.equal(S.studioExport().readingLast, undefined);
    assert.equal(S.isStudioBackup({ app: 'cuoti-studio', readingLast: 'bad' }), false);
    await assert.rejects(() => S.studioImportBackup({ app: 'cuoti-studio', readingLast: { v: 1, at: NOW, items: [{}] } }), /bad-backup/);
    // 云合并：云端较新则采用；本机较新则保留；本机缺失则补齐
    put(K.rdL, Object.assign({}, last, { at: NOW - 1000, id: 'local' }));
    await S.studioImportBackup({ app: 'cuoti-studio', readingLast: Object.assign({}, last, { at: NOW + 2000, id: 'cloud-new' }) }, { merge: true });
    assert.equal(get(K.rdL).id, 'cloud-new');
    await S.studioImportBackup({ app: 'cuoti-studio', readingLast: Object.assign({}, last, { at: NOW - 5000, id: 'cloud-old' }) }, { merge: true });
    assert.equal(get(K.rdL).id, 'cloud-new');
    env.ls.delete(K.rdL);
    await S.studioImportBackup({ app: 'cuoti-studio', readingLast: Object.assign({}, last, { id: 'cloud-fill' }) }, { merge: true });
    assert.equal(get(K.rdL).id, 'cloud-fill');
    // 手动导入：按备份恢复阅读上一场（即使备份时间较早）
    await S.studioImport({ app: 'cuoti-studio', readingLast: Object.assign({}, last, { at: NOW - 9000, id: 'manual-backup' }) });
    assert.equal(get(K.rdL).id, 'manual-backup');
    // 手动导入写盘失败：历史与阅读上一场都回滚，不出现半套数据
    put(K.main, [{ id: 'h-keep', finishedAt: NOW, total: 1, correct: 1, wrong: 0, pending: 0, blank: 0, results: [] }]);
    const beforeMain = env.ls.get(K.main), beforeLast = env.ls.get(K.rdL);
    env.failKey = K.rdL;
    assert.throws(() => S.studioImport({ app: 'cuoti-studio',
      history: [{ id: 'h-new', finishedAt: NOW + 1, total: 1, correct: 1, wrong: 0, pending: 0, blank: 0, results: [] }],
      readingLast: Object.assign({}, last, { id: 'fail-new' }) }), /storage-full/);
    env.failKey = null;
    assert.equal(env.ls.get(K.main), beforeMain);
    assert.equal(env.ls.get(K.rdL), beforeLast);
    console.log('[11/11] 阅读上一场成绩随备份导出/合并/恢复并支持失败回滚 OK');
  }
  // 12) 连续打卡新口径：每天有效学习累计满 10 分钟才算打卡一天（跨来源累加；未满 10 分钟不断前一天的连续）
  {
    const S = await loadStore();
    const DAY = 86400000;
    const d0 = NOW - 2 * DAY, d1 = NOW - DAY, d2 = NOW;
    const rec = (at, durationMs, extra = {}) => Object.assign({ finishedAt: at, total: 10, correct: 8, wrong: 2, pending: 0, blank: 0, durationMs }, extra);
    assert.equal(S.STREAK_MIN_MS, 10 * 60 * 1000);
    // 单日 9 分 59 秒 → 不算打卡
    assert.equal(S.computeStreak([rec(d0 + 1000, 599000)], d0 + 5000), 0);
    // 刚好 10 分钟 → 算 1 天
    assert.equal(S.computeStreak([rec(d0 + 1000, 600000)], d0 + 5000), 1);
    // 同一天多场跨来源累加：4 分钟 + 6 分钟 = 10 分钟 → 算 1 天
    assert.equal(S.computeStreak([rec(d0 + 1000, 240000), rec(d0 + 5000, 360000)], d0 + 6000), 1);
    // 全未作答的 20 分钟场次不算打卡
    assert.equal(S.computeStreak([rec(d0 + 1000, 1200000, { correct: 0, wrong: 0, pending: 0, blank: 10 })], d0 + 5000), 0);
    // 前两天都满 10 分钟，今天只学了 5 分钟 → 连续仍算 2 天（今天未满不提前清零）
    const hist = [rec(d0 + 1000, 610000), rec(d1 + 1000, 300000), rec(d1 + 9000, 300000), rec(d2 + 1000, 300000)];
    assert.equal(S.computeStreak(hist, d2 + 2000), 2);
    // 今天补满第 10 分钟 → 连续变 3 天
    hist.push(rec(d2 + 5000, 300000));
    assert.equal(S.computeStreak(hist, d2 + 9000), 3);
    // 中间断了一天（只有 5 分钟）→ 连续重新从今天算 1 天
    const gap = [rec(d0 + 1000, 600000), rec(d1 + 1000, 299000), rec(d2 + 1000, 600000)];
    assert.equal(S.computeStreak(gap, d2 + 5000), 1);
    console.log('[12/12] 连续打卡：每天有效学习累计满 10 分钟算 1 天，跨来源累加/未满不断昨日/断档重算 OK');
  }
  console.log('全站学习数据统一回归：12/12 全绿');
}

run().catch((e) => { console.error(e); process.exit(1); });