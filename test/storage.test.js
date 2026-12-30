import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  getBest,
  loadRunBests,
  loadLegacyRunBests,
  loadSettings,
  saveBest,
  saveRunBest,
  saveSettings,
} from '../src/record/storage.js';

function createStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    writes: [],
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { this.writes.push(key); values.set(key, value); },
  };
}

beforeEach(() => {
  globalThis.localStorage = createStorage();
});

afterEach(() => {
  delete globalThis.localStorage;
});

test('ラン記録は到達面数を優先し、同面数なら合計タイムが速い記録を残す', () => {
  const first = saveRunBest({ stages: 3, totalTimeMs: 10_000, usedContinue: false });
  assert.equal(first.updated, true);
  assert.equal(first.saved, true);
  assert.deepEqual(
    { stages: first.best.stages, totalTimeMs: first.best.totalTimeMs },
    { stages: 3, totalTimeMs: 10_000 },
  );

  const moreStages = saveRunBest({ stages: 4, totalTimeMs: 99_000, usedContinue: false });
  assert.equal(moreStages.updated, true);
  assert.equal(moreStages.best.stages, 4);

  const faster = saveRunBest({ stages: 4, totalTimeMs: 98_000, usedContinue: false });
  assert.equal(faster.updated, true);
  assert.equal(faster.best.totalTimeMs, 98_000);

  const exactTie = saveRunBest({ stages: 4, totalTimeMs: 98_000, usedContinue: false });
  assert.deepEqual(exactTie, { updated: false, saved: true, best: faster.best });

  const fewerStages = saveRunBest({ stages: 3, totalTimeMs: 1, usedContinue: false });
  assert.deepEqual(fewerStages, { updated: false, saved: true, best: faster.best });
});

test('ノーコンティニューとコンティニュー込みの記録を別々に保存する', () => {
  const noContinue = saveRunBest({
    stages: 5,
    totalTimeMs: 50_000,
    noDamageStages: 3,
    usedContinue: false,
    cause: 'dead',
  });
  const withContinue = saveRunBest({
    stages: 8,
    totalTimeMs: 80_000,
    noDamageStages: 4,
    usedContinue: true,
    cause: 'timeout',
  });

  assert.deepEqual(loadRunBests(), {
    noContinue: noContinue.best,
    withContinue: withContinue.best,
  });
});

test('不正なラン記録は未保存として読み飛ばす', () => {
  globalThis.localStorage = createStorage({ 'corogalism-run-bests-puzzle-v1': '{broken' });
  assert.deepEqual(loadRunBests(), { noContinue: null, withContinue: null });

  globalThis.localStorage = createStorage({
    'corogalism-run-bests-puzzle-v1': JSON.stringify({
      noContinue: { stages: '5', totalTimeMs: 100, at: 'today' },
      withContinue: { stages: 2, totalTimeMs: -1, at: 'today' },
    }),
  });
  assert.deepEqual(loadRunBests(), { noContinue: null, withContinue: null });
});

const runCategories = ['normal', 'easy'].flatMap((level) => [false, true].map((usedContinue) => ({
  level,
  usedContinue,
  category: usedContinue ? 'withContinue' : 'noContinue',
  key: `corogalism-run-bests-puzzle-v1${level === 'easy' ? '-easy' : ''}`,
})));

test('初回の0面終了は4区分とも記録を作らず、保存失敗にも新記録にもならない', () => {
  for (const { level, usedContinue, key } of runCategories) {
    assert.deepEqual(saveRunBest({ level, usedContinue, stages: 0, totalTimeMs: 0 }), {
      updated: false, saved: true, best: null,
    });
    assert.equal(localStorage.getItem(key), null);
  }
  assert.equal(localStorage.writes.length, 0);
});

test('0面終了でも4区分の正の自己ベストと保存本文をそのまま保つ', () => {
  const best = (stages) => ({ stages, totalTimeMs: stages * 1000, at: '2026-12-30T00:00:00Z' });
  const initial = {
    'corogalism-run-bests-puzzle-v1': JSON.stringify({ noContinue: best(2), withContinue: best(3) }),
    'corogalism-run-bests-puzzle-v1-easy': JSON.stringify({ noContinue: best(4), withContinue: best(5) }),
  };
  globalThis.localStorage = createStorage(initial);
  for (const { level, usedContinue, category, key } of runCategories) {
    const previous = JSON.parse(initial[key])[category];
    assert.deepEqual(saveRunBest({ level, usedContinue, stages: 0, totalTimeMs: 0 }), {
      updated: false, saved: true, best: previous,
    });
    assert.equal(localStorage.getItem(key), initial[key]);
  }
  assert.equal(localStorage.writes.length, 0);
});

test('過去の0面記録は現行と旧全世代・4区分で記録なしと読み、本文は削除しない', () => {
  const zero = { stages: 0, totalTimeMs: 0, at: '2026-12-30T00:00:00Z' };
  const initial = {};
  for (const base of ['corogalism-run-bests-puzzle-v1', 'corogalism-run-bests-maze-v1', 'corogalism-run-bests-floor-v1', 'corogalism-run-bests']) {
    for (const suffix of ['', '-easy']) initial[base + suffix] = JSON.stringify({ noContinue: zero, withContinue: zero });
  }
  globalThis.localStorage = createStorage(initial);
  for (const level of ['normal', 'easy']) {
    assert.deepEqual(loadRunBests(level), { noContinue: null, withContinue: null });
    assert.deepEqual(loadLegacyRunBests(level), { noContinue: null, withContinue: null });
    for (const usedContinue of [false, true]) {
      assert.deepEqual(saveRunBest({ level, usedContinue, stages: 0, totalTimeMs: 0 }), {
        updated: false, saved: true, best: null,
      });
    }
  }
  for (const [key, body] of Object.entries(initial)) assert.equal(localStorage.getItem(key), body);
  assert.equal(localStorage.writes.length, 0);
});

test('過去の0面に続く最初の1面は4区分へ保存し、別枠の0面本文は書き換えない', () => {
  const zero = { stages: 0, totalTimeMs: 0, at: '2026-12-30T00:00:00Z' };
  for (const { level, usedContinue, category, key } of runCategories) {
    const initial = { noContinue: zero, withContinue: zero };
    globalThis.localStorage = createStorage({ [key]: JSON.stringify(initial) });
    const record = saveRunBest({ level, usedContinue, stages: 1, totalTimeMs: 1000 });
    assert.equal(record.updated, true);
    assert.equal(record.saved, true);
    assert.equal(record.best.stages, 1);
    assert.equal(record.best.rulesVersion, 'puzzle-v1');
    assert.deepEqual(loadRunBests(level)[category], record.best);
    const other = usedContinue ? 'noContinue' : 'withContinue';
    assert.deepEqual(JSON.parse(localStorage.getItem(key))[other], zero);
    assert.deepEqual(localStorage.writes, [key]);
    assert.deepEqual(loadRunBests(level === 'easy' ? 'normal' : 'easy'), { noContinue: null, withContinue: null });
  }
});

test('0面でも入力の破損は保存成功にせず、保存本文を変えない', () => {
  for (const change of [
    { stages: -1 }, { stages: '0' }, { stages: 0.5 },
    { totalTimeMs: -1 }, { totalTimeMs: Infinity }, { totalTimeMs: NaN },
    { usedContinue: undefined },
  ]) {
    assert.deepEqual(saveRunBest({ stages: 0, totalTimeMs: 0, usedContinue: false, ...change }), {
      updated: false, saved: false, best: null,
    });
  }
  assert.equal(localStorage.writes.length, 0);
});

test('保存領域が使えなくても、有効な0面結果には保存エラーを返さず書き込まない', () => {
  let writes = 0;
  globalThis.localStorage = {
    getItem() { throw new Error('blocked'); },
    setItem() { writes++; throw new Error('blocked'); },
  };
  assert.deepEqual(saveRunBest({ stages: 0, totalTimeMs: 0, usedContinue: true }), {
    updated: false, saved: true, best: null,
  });
  assert.equal(writes, 0);
});

test('ラン記録は既存の設定とプラクティス記録から独立している', () => {
  saveSettings({ mode: 'pointer', maxTiltAngleDeg: 20, calibration: null });
  saveBest(123, 4_000, 2);

  saveRunBest({ stages: 6, totalTimeMs: 60_000, usedContinue: false });

  assert.equal(loadSettings().mode, 'pointer');
  assert.equal(getBest(123).timeMs, 4_000);
  assert.equal(loadRunBests().noContinue.stages, 6);
});

test('localStorageへ書き込めない場合は保存成功を返さない', () => {
  globalThis.localStorage = {
    getItem() { return null; },
    setItem() { throw new Error('blocked'); },
  };

  const result = saveRunBest({ stages: 2, totalTimeMs: 20_000, usedContinue: false });
  assert.equal(result.updated, true);
  assert.equal(result.saved, false);
  assert.equal(result.best.stages, 2);
});

test('localStorageを読めない場合も未保存として扱う', () => {
  globalThis.localStorage = {
    getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('blocked'); },
  };

  assert.deepEqual(loadRunBests(), { noContinue: null, withContinue: null });
  assert.doesNotThrow(() => saveRunBest({ stages: 1, totalTimeMs: 1_000, usedContinue: true }));
});
test('難易度ごとに2枠ずつ保存し、旧記録は通常に残す', () => {
  const old = saveRunBest({ stages: 8, totalTimeMs: 8000, usedContinue: false });
  const easy = saveRunBest({ stages: 2, totalTimeMs: 3000, usedContinue: false, level: 'easy' });
  const continued = saveRunBest({ stages: 4, totalTimeMs: 9000, usedContinue: true, level: 'easy' });
  assert.deepEqual(loadRunBests('normal').noContinue, old.best);
  assert.deepEqual(loadRunBests('easy'), { noContinue: easy.best, withContinue: continued.best });
  assert.equal(loadRunBests('normal').withContinue, null);
});


test('複数世代の旧記録があっても107面を隠さず、現ルールと保存本文を維持する', () => {
  const best = (stages, totalTimeMs) => ({stages, totalTimeMs, at: '2026-10-07T00:00:00Z'});
  const initial = {
    'corogalism-run-bests-floor-v1-easy': JSON.stringify({noContinue: best(32, 500000), withContinue: best(107, 1600000)}),
    'corogalism-run-bests-maze-v1-easy': JSON.stringify({noContinue: best(10, 140810), withContinue: best(16, 240240)}),
    'corogalism-run-bests-puzzle-v1-easy': JSON.stringify({noContinue: best(25, 454660), withContinue: best(73, 1497960)}),
  };
  globalThis.localStorage = createStorage(initial);
  assert.deepEqual(loadLegacyRunBests('easy'), {noContinue: best(32, 500000), withContinue: best(107, 1600000)});
  assert.deepEqual(loadRunBests('easy'), {noContinue: best(25, 454660), withContinue: best(73, 1497960)});
  saveRunBest({level: 'easy', stages: 2, totalTimeMs: 1000, usedContinue: true});
  for (const [key, body] of Object.entries(initial)) assert.equal(localStorage.getItem(key), body);
});

test('旧記録は各枠を全世代から選び、同面数は速い方、難易度は分ける', () => {
  const best = (stages, totalTimeMs) => ({stages, totalTimeMs, at: '2026-10-07T00:00:00Z'});
  globalThis.localStorage = createStorage({
    'corogalism-run-bests': JSON.stringify({noContinue: best(30, 7000), withContinue: best(40, 9000)}),
    'corogalism-run-bests-floor-v1': JSON.stringify({noContinue: best(30, 5000), withContinue: best(20, 3000)}),
    'corogalism-run-bests-maze-v1': JSON.stringify({noContinue: best(10, 1000), withContinue: best(35, 4000)}),
    'corogalism-run-bests-floor-v1-easy': JSON.stringify({withContinue: best(107, 1600000)}),
  });
  assert.deepEqual(loadLegacyRunBests(), {noContinue: best(30, 5000), withContinue: best(40, 9000)});
  assert.deepEqual(loadLegacyRunBests('easy'), {noContinue: null, withContinue: best(107, 1600000)});
});

test('旧記録の一世代が壊れていても残る有効記録を読み、無い記録を作らない', () => {
  const best = {stages: 107, totalTimeMs: 1600000, at: '2026-10-07T00:00:00Z'};
  globalThis.localStorage = createStorage({
    'corogalism-run-bests-maze-v1-easy': '{broken',
    'corogalism-run-bests-floor-v1-easy': JSON.stringify({withContinue: best, noContinue: {stages: 30, totalTimeMs: -1, at: best.at}}),
  });
  assert.deepEqual(loadLegacyRunBests('easy'), {noContinue: null, withContinue: best});
  assert.deepEqual(loadLegacyRunBests(), {noContinue: null, withContinue: null});
  globalThis.localStorage = {getItem() {throw new Error('blocked');}};
  assert.deepEqual(loadLegacyRunBests('easy'), {noContinue: null, withContinue: null});
});
