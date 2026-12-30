import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRunScreens } from '../src/ui/runScreens.js';
import { saveRunBest } from '../src/record/storage.js';

beforeEach(() => {
  const values = new Map();
  globalThis.localStorage = {
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, value); },
  };
});
afterEach(() => { delete globalThis.localStorage; });

function resultScreen() {
  const nodes = new Map([
    'run-category', 'run-stages', 'run-time', 'run-no-damage', 'run-badge', 'run-best', 'run-save-note',
  ].map((id) => [id, { textContent: '', hidden: false }]));
  return {
    screen: createRunScreens({ querySelector(selector) { return nodes.get(selector.slice(1)); } }),
    node(id) { return nodes.get(id); },
  };
}

const runResult = (changes = {}) => ({
  stages: 0, totalTimeMs: 0, noDamageStages: 0, usedContinue: false, level: 'normal', ...changes,
});

test('0面結果は記録保存の戻り値を受けてバッジを隠し、既存の注記欄で再挑戦を案内する', () => {
  const { screen, node } = resultScreen();
  const positive = runResult({ stages: 1, totalTimeMs: 1000, noDamageStages: 1 });
  screen.setResult(positive, saveRunBest(positive));
  assert.equal(node('run-badge').hidden, false);
  const zero = runResult();
  screen.setResult(zero, saveRunBest(zero));
  assert.equal(node('run-badge').hidden, true);
  assert.equal(node('run-stages').textContent, '0 面');
  assert.equal(node('run-time').textContent, '0.00 秒');
  assert.equal(node('run-no-damage').textContent, '0 面');
  assert.equal(node('run-category').textContent, '通常 · ノーコンティニューの記録');
  assert.equal(node('run-best').textContent, 'この枠の自己ベスト: 1面 / 1.00 秒');
  assert.match(node('run-save-note').textContent, /1面|もう一度/);
  assert.doesNotMatch(node('run-save-note').textContent, /保存できません/);
  assert.ok(node('run-save-note').textContent.length <= 50);
});

test('初回0面は記録なしを示し、古い更新フラグがあっても新記録バッジを出さない', () => {
  const { screen, node } = resultScreen();
  screen.setResult(runResult({ level: 'easy', usedContinue: true }), {
    updated: true, saved: true, best: null,
  });
  assert.equal(node('run-badge').hidden, true);
  assert.equal(node('run-best').textContent, 'この枠の自己ベスト: 記録なし');
  assert.equal(node('run-category').textContent, 'やさしい · コンティニュー使用の記録');
});

test('1面以上の保存成功時はバッジと従来の説明を表示し、失敗時は保存エラーを表示する', () => {
  const { screen, node } = resultScreen();
  const result = runResult({ stages: 1, totalTimeMs: 1234, noDamageStages: 1 });
  const record = saveRunBest(result);
  screen.setResult(result, record);
  assert.equal(node('run-badge').hidden, false);
  assert.match(node('run-save-note').textContent, /面数優先/);
  screen.setResult(result, { ...record, saved: false });
  assert.equal(node('run-badge').hidden, true);
  assert.match(node('run-save-note').textContent, /記録を保存できませんでした/);
});
