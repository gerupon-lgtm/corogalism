/**
 * localStorage の読み書き（F-135）。
 *
 * 読めない・書けない環境（プライベートウィンドウ、site data をブロックした
 * ブラウザ等）でもゲームが動くこと。すべて try/catch で囲み、失敗しても黙って
 * 既定値で続ける。
 */
import { normalizeAudioSettings } from '../audio/audioSettings.js';

const SETTINGS_KEY = 'corogalism-settings';
const BESTS_KEY = 'corogalism-bests';
const LEGACY_RUN_KEY='corogalism-run-bests';
const FLOOR_RUN_KEY='corogalism-run-bests-floor-v1';
const MAZE_RUN_KEY = 'corogalism-run-bests-maze-v1';
const RUN_BESTS_KEY = 'corogalism-run-bests-puzzle-v1';

const DEFAULT_SETTINGS = {
  mode: 'tilt',
  maxTiltAngleDeg: 25,
  calibration: null,
  challengeLevel: 'normal',
};

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadSettings() {
  const stored = read(SETTINGS_KEY, {});
  return { ...DEFAULT_SETTINGS, ...stored, ...normalizeAudioSettings(stored) };
}

export function saveSettings(settings) {
  return write(SETTINGS_KEY, settings);
}

export function loadBests() {
  return read(BESTS_KEY, {});
}

/** 更新したら記録を返す。更新しなければ null */
export function saveBest(seed, timeMs, wallHits) {
  const bests = loadBests();
  const key = String(seed);
  const prev = bests[key];
  if (prev && prev.timeMs <= timeMs) return null;
  bests[key] = { timeMs, wallHits, at: new Date().toISOString() };
  write(BESTS_KEY, bests);
  return bests[key];
}

export function getBest(seed) {
  return loadBests()[String(seed)] || null;
}

function isRunBest(value) {
  return value
    && typeof value === 'object'
    && Number.isInteger(value.stages)
    && value.stages > 0
    && Number.isFinite(value.totalTimeMs)
    && value.totalTimeMs >= 0
    && typeof value.at === 'string'
    && !Number.isNaN(Date.parse(value.at));
}

/** チャレンジの自己ベストを、ノーコン／コンティニュー込みの2本で読む。 */
export function loadRunBests(level = 'normal') {
  const stored = read(runBestsKey(level), {});
  return {
    noContinue: isRunBest(stored.noContinue) ? stored.noContinue : null,
    withContinue: isRunBest(stored.withContinue) ? stored.withContinue : null,
  };
}

// 面構成が変わった記録。以前の床ルールのキーは削除せず参考表示する。
function runBestsKey(level) { return level === 'easy' ? `${RUN_BESTS_KEY}-easy` : RUN_BESTS_KEY; }

function isBetterRun(candidate, previous) {
  if (!previous) return true;
  if (candidate.stages !== previous.stages) return candidate.stages > previous.stages;
  return candidate.totalTimeMs < previous.totalTimeMs;
}

/**
 * ラン結果をコンティニュー使用有無に応じた記録へ保存する。
 * 到達面数が多い方、同面数なら合計タイムが短い方を自己ベストとする。
 */
export function saveRunBest(result) {
  const validResult = result
    && Number.isInteger(result.stages)
    && result.stages >= 0
    && Number.isFinite(result.totalTimeMs)
    && result.totalTimeMs >= 0
    && typeof result.usedContinue === 'boolean';

  if (!validResult) return { updated: false, saved: false, best: null };

  const key = runBestsKey(result.level);
  const stored = read(key, {});
  const category = result.usedContinue ? 'withContinue' : 'noContinue';
  const previous = isRunBest(stored[category]) ? stored[category] : null;
  // 0面は保存不要の正常な終了。以前の0面本文もこの読み取りでは変えない。
  if (result.stages === 0 || !isBetterRun(result, previous)) {
    return { updated: false, saved: true, best: previous };
  }

  const best = {
    rulesVersion: 'puzzle-v1',
    stages: result.stages,
    totalTimeMs: result.totalTimeMs,
    at: new Date().toISOString(),
  };
  // 別枠に残る過去の0面も、対象枠の更新に巻き込んで削除しない。
  const bests = {
    noContinue: stored.noContinue ?? null,
    withContinue: stored.withContinue ?? null,
    [category]: best,
  };
  const saved = write(key, bests);
  return { updated: true, saved, best };
}

/** 旧記録は読み取り専用。全世代から、各枠の参考用自己ベストを選ぶ。 */
export function loadLegacyRunBests(level='normal'){
 const bests={noContinue:null,withContinue:null};
 for(const key of [MAZE_RUN_KEY,FLOOR_RUN_KEY,LEGACY_RUN_KEY]){
  const stored=read(level==='easy'?`${key}-easy`:key,{});
  for(const category of ['noContinue','withContinue']){
   const candidate=stored[category];
   if(isRunBest(candidate)&&isBetterRun(candidate,bests[category]))bests[category]=candidate;
  }
 }
 return bests;
}
