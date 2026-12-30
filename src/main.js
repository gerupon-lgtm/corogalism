import {FLOOR_LESSONS,floorContact,createFloorContactGuide} from './world/floorLearning.js';
import { initPortraitLock } from './input/portraitLock.js';
import { createScreenWakeLock } from './input/screenWakeLock.js';
/** 初期化・画面遷移・ゲームループ。物理とHPの接続はstagePlayに委譲する。 */
import { BASE, TUNING, UI, CHALLENGE_LEVELS, CALIBRATION } from './config/gameConfig.js';
import { createEscapeInput } from './input/escapeInput.js';
import { createFloorPresentation } from './ui/floorPresentation.js';
import { initGuide } from './ui/guide.js';
import { initPwa } from './pwa.js';
import { createSoundManager } from './audio/soundManager.js';
import { musicTrackForStage } from './audio/musicTracks.js';
import { createMusicRotation } from './audio/musicRotation.js';
import { initHomeDecoration } from './ui/homeDecoration.js';
import { createTutorialUi } from './ui/tutorial.js';
import { createPuzzleTutorialCourse } from './game/puzzleTutorial.js';
import { createStagePlay } from './game/stagePlay.js';
import { createPracticeCourse, createPracticeComment } from './game/practiceCourse.js';
import { createPlayLayout } from './ui/playLayout.js';
import { createRun } from './game/run.js';
import { challengeDifficulty, normalizeLevel } from './game/challenge.js';
import { goalCenter } from './world/stage.js';
import { restFloors } from './world/stageFeatures.js';
import { createTiltVector } from './input/tiltVector.js';
import { createStartIntent } from './input/startIntent.js';
import { createTiltSource } from './input/tiltSource.js';
import { createPointerSource } from './input/pointerSource.js';
import { createFixedCamera } from './render/camera.js';
import { createRenderer } from './render/canvasRenderer.js';
import { loadSettings, saveSettings, saveBest, getBest, loadRunBests, saveRunBest } from './record/storage.js';
import { createGameScreen } from './ui/gameScreen.js';
import { createClearScreen } from './ui/clearScreen.js';
import { createSettingsScreen } from './ui/settingsScreen.js';
import { createRunScreens } from './ui/runScreens.js';
import { createRunEndConfirm } from './ui/runEndConfirm.js';

const root = document;
const find = (id) => root.querySelector(`#${id}`);
const boardEl = find('board');
const game = createGameScreen(root);
const playLayout = createPlayLayout(root);
const clear = createClearScreen(root);
const settingsUi = createSettingsScreen(root);
const runUi = createRunScreens(root);
const renderer = createRenderer(find('canvas'));
const tilt = createTiltVector();
const startIntent = createStartIntent();
const tiltSource = createTiltSource({
  canCalibrate: () => !document.hidden && settings.mode === 'tilt'
    && (manualCalibration || (screen === 'game' && !paused && prepareMs > 0)),
  onCalibrated: (value) => {
    settings.calibration = value;
    saveSettings(settings);
    manualCalibration = false;
    calibrationWaitMs = 0;
    tilt.reset();
    find('calibration-note').textContent = '基準を設定しました。このページで遊ぶ間は維持します。';
    find('board-status').textContent = '基準を設定しました';
    updateCountdown();
  },
});
const pointerSource = createPointerSource(boardEl);
const settings = loadSettings();
settings.challengeLevel = normalizeLevel(settings.challengeLevel);
const escapeInput = createEscapeInput(boardEl, () => Boolean(isPlaying() && play?.status === 'playing' && play.trap), () => { if (play.assistEscape()) game.showEscape(play, performance.now()); });
let activeLevel = settings.challengeLevel;
let manualCalibration = false;
const sound = createSoundManager(settings, (note) => { find('sound-note').textContent = note; });
initHomeDecoration(root);
let tiltAllowed = false;
let tiltDeniedReason = '';
let sensorCheck = null;
let play = null;
let camera = null;
let seed = initialSeed();
let gameMode = 'practice';
let run = null;
let musicRotation = createMusicRotation();
let stageMusic = 'default';
let recordStatus = null;
let stageIndex = 1;
let screen = 'mode';
let paused = false;
let handled = false;
let starting = false;
let inputReady = false;
let countdownMs = 0;
let prepareMs = 0;
let calibrationWaitMs = 0;
let lastTiltInputAt = -Infinity;
let audibleCountdown = null;
let lastFrame = performance.now();
let endActionTimer = null;
let restoreEndAction = null;
let resizeFrame = null;
let shield = { value: 0 };
const tutorial = createTutorialUi();
const floorPresentation=createFloorPresentation(root);
const floorContactGuide=createFloorContactGuide();
let floorPracticeKind='normal';
let puzzleCourse=null;
let practiceCourse=null;
const practiceComment=createPracticeComment();
const pwa = initPwa(() => screen === 'mode');
initGuide(id => id === 'btn-guide' ? screen === 'mode' : screen === 'game' && paused);
const endConfirm = createRunEndConfirm(root, finishRun);
const screenWakeLock = createScreenWakeLock();

function initialSeed() {
  const q = new URLSearchParams(location.search).get('seed');
  if (q !== null && q !== '' && Number.isFinite(Number(q))) return Number(q) >>> 0;
  return (Date.now() % 1000003) >>> 0;
}
function nextSeed() { return ((seed * 7919 + 13) % 1000003) >>> 0; }
function canReceiveInput() { return screen === 'game' && !paused && !document.hidden && prepareMs === 0 && countdownMs === 0; }
function isPlaying() { return canReceiveInput() && !startIntent.waiting; }
function receiveTilt(x, y) { if (canReceiveInput()) { tilt.setRaw(x, y); lastTiltInputAt=performance.now(); } }
function beginPlay(){
  startIntent.release();
  sound.tick(0,floorPresentation.cue);floorPresentation.dismiss();updateCountdown();
}
function isCalibrating(){
  return !document.hidden&&settings.mode==='tilt'&&tiltSource.needsCalibration
    &&(screen==='game'&&(!paused||manualCalibration)||screen==='settings'&&manualCalibration);
}

function updateAudio() {
  // READY・カウントダウンも対象。音のON/OFFや入力方式には依存しない。
  void screenWakeLock.setActive(screen === 'game' && !paused);
  const active = play && isPlaying() && play.status === 'playing';
  sound.setScene({
    music: Boolean(active),
    speed: active ? Math.hypot(play.actor.vx, play.actor.vy) : 0,
    hidden: document.hidden,
    track: run ? stageMusic : musicTrackForStage(play?.stage),
  });
}

function renderSound() {
  for (const id of ['btn-sound', 'btn-settings-sound']) {
    const button = find(id);
    button.setAttribute('aria-pressed', String(settings.soundEnabled));
    button.setAttribute('aria-label', settings.soundEnabled ? '音をミュートする' : '音を有効にする');
    button.querySelector('span').textContent = settings.soundEnabled ? '音 ON' : '音 OFF';
  }
}

function saveSound() {
  sound.setPreferences(settings);
  find('sound-save-note').textContent = saveSettings(settings)
    ? '音量の設定は次回も引き継ぎます。' : 'このブラウザでは設定を保存できません。今回はこの音量で遊べます。';
  renderSound();
}

function toggleSound() {
  settings.soundEnabled = !settings.soundEnabled;
  saveSound();
  if (settings.soundEnabled) { sound.unlock(true); sound.effect('select'); }
}

function resetInput() {
  find('feature-hint').hidden = true;
  escapeInput.reset();
  play?.resetRest();
  pointerSource.stop();
  tilt.reset();
  lastTiltInputAt=-Infinity;startIntent.cancelProgress();
  if (settings.mode === 'pointer' && canReceiveInput()) pointerSource.start(receiveTilt);
}

function applyMode(mode) {
  clearTimeout(sensorCheck);
  tiltSource.stop();
  manualCalibration = false;
  tiltSource.cancelCalibration();
  settings.mode = mode === 'tilt' && tiltAllowed ? 'tilt' : 'pointer';
  resetInput();
  if (settings.mode === 'tilt') {
    tiltSource.start(receiveTilt, () => settings.maxTiltAngleDeg);
    sensorCheck = setTimeout(() => {
      if (settings.mode === 'tilt' && !tiltSource.receiving) {
        tiltAllowed = false;
        tiltDeniedReason = 'センサーから値が届かないため、タッチ／クリック操作に切り替えました。';
        applyMode('pointer');
      }
    }, 1500);
  }
  saveSettings(settings);
  settingsUi.setTiltAvailable(tiltAllowed, tiltDeniedReason);
  settingsUi.render(settings);
  renderDifficulty();
  updateHint();
}

async function enableTilt() {
  if (!tiltSource.supported) {
    tiltDeniedReason = 'この端末では盤面のタッチ／クリックで操作します。';
    return false;
  }
  // await前に呼び出すことでiOSのユーザー操作起点を保持する。
  const res = await tiltSource.requestPermission();
  if (res === 'denied' || res === 'unsupported') {
    tiltDeniedReason = '傾きセンサーを利用できないため、盤面のタッチ／クリックで操作します。';
    return false;
  }
  tiltDeniedReason = '';
  return true;
}

function calibrate() {
  if (settings.mode !== 'tilt') return;
  if (screen === 'game') setPaused(true);
  manualCalibration = true;
  calibrationWaitMs = 0;
  tiltSource.calibrate();
  tilt.reset();
  find('calibration-note').textContent = '楽に持てる角度で、少し静止してください。';
  find('board-status').textContent = '楽な角度で少し静止してください';
}

function renderDifficulty() {
  for (const button of root.querySelectorAll('[data-level]')) button.setAttribute('aria-pressed', String(button.dataset.level === settings.challengeLevel));
  find('difficulty-note').textContent = settings.challengeLevel === 'easy' ? 'げんきと時間に、もっとゆとり。' : '傾きと仕掛けを使いこなそう。';
  find('challenge-level-label').textContent = CHALLENGE_LEVELS[settings.challengeLevel].label;
  runUi.setModeBests(loadRunBests(settings.challengeLevel), tiltDeniedReason);
}
function runResult() { return { ...run.result(), level: activeLevel }; }

// クリア済みの成績を随時保存。再保存でも今回の自己ベスト更新表示を維持する。
function saveRunProgress() {
  const next = saveRunBest(runResult());
  if (next.saved && recordStatus?.saved && recordStatus.updated
      && next.best?.stages === recordStatus.best?.stages
      && next.best?.totalTimeMs === recordStatus.best?.totalTimeMs) next.updated = true;
  recordStatus = next;
}

function resize() {
  if (!play || boardEl.hidden) return;
  playLayout.fit();
  const width = boardEl.clientWidth;
  // 回転や非表示からの復帰途中の0幅で、保存画像・カメラを縮めない。
  if (width > 0) camera = createFixedCamera(play.stage, renderer.resize(width));
}

function scheduleResize() {
  if (resizeFrame !== null) return;
  resizeFrame = requestAnimationFrame(() => {
    resizeFrame = null;
    resize();
    updateHint();
  });
}

function updateHint() {
  find('play-hint').textContent = screen === 'game'
    ? settings.mode === 'pointer' ? '盤面の中心から、進みたい方向を押し続けます。' : '端末を傾けて、カップへ。'
    : 'オレンジのビー玉を、カップへ。';
  if(play?.stage.puzzle&&screen==='game')find('play-hint').textContent='同じ傾きで球と壁を動かして、カップへ。';
  game.setOrientationWarning(window.innerWidth > window.innerHeight && settings.mode === 'tilt');
}

function showScreen(name) {
  endConfirm.close();
  clearTimeout(endActionTimer);
  endActionTimer = null;
  restoreEndAction?.();
  restoreEndAction = null;
  const previousScreen = screen;
  if (previousScreen !== name && manualCalibration) {
    manualCalibration = false;
    tiltSource.cancelCalibration();
  }
  tiltSource.resetCalibrationSamples();
  if (previousScreen !== name) sound.stopEffects();
  screen = name;
  pwa.render();
  const ended = name === 'clear' || name === 'over';
  const boardSession = name === 'game' || ended;
  root.querySelectorAll('section.panel, section.game-toast').forEach((el) => {
    el.hidden = el.id !== `screen-${name}` && !(ended && el.id === 'screen-game');
  });
  root.body.dataset.screen = name;
  root.body.dataset.gameMode = gameMode;
  root.body.classList.toggle('board-session', boardSession);
  boardEl.hidden = !boardSession;
  find('play-toolbar').hidden = !boardSession;
  playLayout.setMode({visible:boardSession,mode:gameMode,stageIndex:gameMode==='tutorial'?(puzzleCourse?puzzleCourse.index+2:1):practiceCourse?.stageIndex,stageCount:gameMode==='tutorial'?3:practiceCourse?.stageCount});
  find('floor-practice-tools').hidden = !boardSession || gameMode!=='floor-practice';
  find('play-hint').hidden = !boardSession;
  game.renderNotices({ visible: false });
  find('btn-pause').disabled = name !== 'game';
  find('toast-layer').hidden = !ended;
  const challengeHud = find('challenge-hud');
  challengeHud.hidden = !boardSession || !['challenge','tutorial'].includes(gameMode);
  // タイトルには空の面数行を置かず、プレイ時だけ共通の上部領域を使う。
  challengeHud.classList.remove('home-header-space');
  challengeHud.inert = false;
  challengeHud.removeAttribute('aria-hidden');
  find('board-overlay').hidden = name !== 'game' || !paused;
  find('board-status').textContent = '一時停止';
  updateCountdown();
  resetInput();
  lastFrame = performance.now();
  updateHint();
  resize();
  updateAudio();
  // 設定は先頭から読める独立画面にし、戻るときは元の操作位置を復元する。
  if (name === 'settings') window.scrollTo(0, 0);
  else if (name === 'run-result') {
    window.scrollTo(0, 0);
    find('run-heading').focus({ preventScroll: true });
  }
  else if (previousScreen === 'settings') window.scrollTo(0, settingsUi.returnScroll || 0);
  else if (name === 'mode' || (previousScreen === 'mode' && name === 'game')) window.scrollTo(0, 0);
  // focus()の既定スクロールを抑え、トースト内から操作を続けられるようにする。
  if (ended) {
    const canAdvance = name === 'clear' || run?.canContinue;
    if (canAdvance) {
      const button = name === 'clear' ? find('btn-next') : find('btn-continue');
      const heading = find(`screen-${name}`).querySelector('h2');
      const waitMs = name === 'over' ? UI.continueButtonWaitMs
        : play.stage.theme?.special ? UI.specialClearButtonWaitMs : UI.clearButtonWaitMs;
      button.disabled = true;
      button.classList.add('is-waiting');
      restoreEndAction = () => {
        button.classList.remove('is-waiting');
      };
      heading.focus({ preventScroll: true });
      // 音OFF・読込失敗でも待機は終わる。別画面へ移るとshowScreenで取り消す。
      endActionTimer = setTimeout(() => {
        endActionTimer = null;
        restoreEndAction?.();
        restoreEndAction = null;
        if (screen !== name || (name === 'over' && !run?.canContinue)) return;
        button.disabled = false;
        // 待機中にほかの操作へ移った人からフォーカスを奪わない。
        if (document.activeElement === heading || document.activeElement === document.body) button.focus({ preventScroll: true });
      }, waitMs);
    } else find('btn-run-end').focus({ preventScroll: true });
  } else if (boardSession && ['clear', 'over'].includes(previousScreen)) {
    find('btn-pause').focus({ preventScroll: true });
  }
}

function updateCountdown() {
  const visible = screen === 'game' && !paused && play?.status === 'playing' && (countdownMs > 0 || startIntent.waiting);
  find('countdown-layer').hidden = !visible;
  const preparing = prepareMs > 0;
  const calibrating = isCalibrating();
  const help=calibrating&&calibrationWaitMs>=CALIBRATION.helpAfterMs;
  const caption=calibrating ? (help?'基準を確認中。楽な持ち方で少し静止してください。':'楽な角度で少し静止してください')
    : countdownMs>0 ? '道を見ながら、持ち方を整えよう。' : settings.mode==='tilt'?'道を見てから、少し傾けてスタート。':'道を見てから、盤面を押してスタート。';
  if(find('countdown-caption').textContent!==caption)find('countdown-caption').textContent=caption;
  find('btn-calibration-pointer').hidden = !help;
  for(const id of ['btn-calibration-accept','btn-pause-calibration-accept']){
    const button=find(id);button.hidden=!help;button.disabled=!tiltSource.canAcceptCalibration;
  }
  settingsUi.setCalibrationHelp(screen==='settings'&&help,tiltSource.canAcceptCalibration);
  if(screen==='settings'&&help)find('calibration-note').textContent=tiltSource.canAcceptCalibration
    ?'少し揺れていても、この持ち方を基準にできます。':'基準を確認中。楽な持ち方で少し静止してください。';
  const counting = visible && !preparing && countdownMs>0 && !calibrating;
  const label = preparing ? 'READY' : String(Math.ceil(countdownMs / 1000));
  find('countdown-layer').classList.toggle('is-preparing', preparing);
  find('countdown-layer').classList.toggle('is-awaiting', countdownMs===0);
  root.body.classList.toggle('awaiting-start',visible&&countdownMs===0);
  if (counting && audibleCountdown !== label) sound.tick(Number(label));
  audibleCountdown = counting ? label : null;
  if (visible && find('countdown-number').textContent !== label) {
    find('countdown-number').textContent = label;
    find('countdown-layer').setAttribute('aria-label', countdownMs===0 ? caption : preparing ? '姿勢を整えてください' : `開始まで${label}秒`);
  }
}

function stageThemeLabel(stage) {
  if (stage.puzzle) return `${stage.maze.size}×${stage.maze.size} ${stage.puzzle.label}`;
  const variety = stage.maze.variation;
  return `${variety ? `${variety.size}×${variety.size} ${variety.label}｜` : ''}${stage.theme?.label || ''}`;
}

function loadStage(useSeed, delayMs = UI.beforeCountdownMs, carry = {}) {
  seed = useSeed >>> 0;
  stageIndex = run ? run.stageIndex : practiceCourse?.stageIndex ?? 1;
  play = createStagePlay(seed, run ? challengeDifficulty(stageIndex, activeLevel) : null, { ...carry, variation:run?.currentVariation(activeLevel), shield, tutorial: gameMode === 'tutorial',tutorialPuzzle:puzzleCourse?.profile,floorPractice:gameMode==='floor-practice'?floorPracticeKind:null });
  if (run) stageMusic = musicRotation.select(play.stage, `${stageIndex}:${seed}`);
  if(gameMode==='tutorial'){
    tutorial.reset(puzzleCourse?.lesson,play.stage);
    tutorial.inspect(play,{x:0,y:0},0);
  }
  floorPresentation.setStage(run?play.stage.theme:null);
  floorContactGuide.reset();game.resetNotices();
  renderFloorPractice();
  if(gameMode==='practice'){
    practiceComment.reset();
    playLayout.setComment(practiceComment.update());
  }
  paused = false;
  startIntent.reset();calibrationWaitMs=0;
  handled = false;
  countdownMs = UI.startCountdownMs;
  prepareMs = delayMs;
  game.setPaused(false);
  game.setStage({ challenge: Boolean(run), stageIndex, continuesLeft: run?.continuesLeft ?? 0 });
  find('play-mode-label').textContent = gameMode === 'tutorial' ? 'はじめて' : gameMode==='floor-practice'?'床の練習':run ? CHALLENGE_LEVELS[activeLevel].label : 'PRACTICE';
  find('stage-theme').textContent = stageThemeLabel(play.stage);
  // 詳しい面の目的は下の説明欄に残し、操作行は狭い画面でも二段に保つ。
  if(puzzleCourse)find('stage-theme').textContent=`動く壁 ${puzzleCourse.index+1} / ${puzzleCourse.stageCount}`;
  find('canvas').setAttribute('aria-label',`${play.stage.maze.size}×${play.stage.maze.size}の迷路。オレンジのビー玉をカップへ導きます`);
  resize();
}

function renderFloorPractice(){
 for(const b of root.querySelectorAll('[data-floor]'))b.setAttribute('aria-pressed',String(b.dataset.floor===floorPracticeKind));
}
function changePracticeFloor(kind){
 if(gameMode!=='floor-practice'||!isPlaying()||play.status!=='playing'||!Object.hasOwn(FLOOR_LESSONS,kind))return;
 const {x,y,vx,vy}=play.actor;
 floorPracticeKind=kind;play=createStagePlay(seed,null,{floorPractice:kind});
 Object.assign(play.actor,{x,y,vx,vy});floorContactGuide.reset();find('floor-contact-hint').hidden=true;
 find('stage-theme').textContent=play.stage.theme.label;renderFloorPractice();resize();
}
function startGame(mode, useSeed = seed, withPuzzles=false) {
  tutorial.reset();
  floorPresentation.resetRun();
  gameMode = mode;
  practiceCourse=mode==='practice'?createPracticeCourse(useSeed):null;
  puzzleCourse=mode==='tutorial'&&withPuzzles?createPuzzleTutorialCourse(useSeed):null;
  activeLevel = settings.challengeLevel;
  run = mode === 'challenge' ? createRun(useSeed) : null;
  musicRotation = createMusicRotation();
  recordStatus = null;
  shield = { value: 0 };
  loadStage(run ? run.currentSeed() : puzzleCourse?.stageSeed??useSeed);
  showScreen('game');
}

function showModes() {
  puzzleCourse=null;
  practiceCourse=null;
  tutorial.reset();
  countdownMs = 0;
  prepareMs = 0;
  renderDifficulty();
  showScreen('mode');
}

function setPaused(value) {
  sound.stopEffects();
  find('board-status').textContent = '一時停止';
  paused = value;
  startIntent.reset();calibrationWaitMs=0;
  tiltSource.resetCalibrationSamples();
  if (manualCalibration) { manualCalibration = false; tiltSource.cancelCalibration(); }
  if (!value) { countdownMs = UI.startCountdownMs; prepareMs = UI.beforeCountdownMs; }
  game.setPaused(value);
  resetInput();
  lastFrame = performance.now();
  find('board-overlay').hidden = !value || screen !== 'game';
  updateCountdown();
  updateAudio();
}

function finishStage() {
  handled = true;
  if (run) {
    run.clearStage({ timeMs: play.timeMs, noDamage: !play.hp.tookDamage });
    saveRunProgress();
    clear.setResult({ gameMode, stageIndex, hp: play.hp, noDamage: !play.hp.tookDamage, timeMs: play.timeMs, seed });
  } else if (gameMode === 'floor-practice') {
    clear.setResult({gameMode,timeMs:play.timeMs,seed});
  } else if (gameMode === 'tutorial') {
    tutorial.reset();
    clear.setResult({ gameMode, timeMs: play.timeMs, seed, tutorialLesson:puzzleCourse?.lesson,tutorialHasNext:puzzleCourse?!puzzleCourse.isLast:true });
  } else {
    const updated = saveBest(seed, play.timeMs, play.wallHits);
    const best = getBest(seed);
    clear.setResult({ gameMode, timeMs: play.timeMs, bestMs: best?.timeMs, isNewBest: Boolean(updated && best), seed, practiceStage:practiceCourse?.stageIndex,practiceCount:practiceCourse?.stageCount,practiceLast:practiceCourse?.isLast });
  }
  showScreen('clear');
  sound.clear(Boolean(play.stage.theme?.special));
}

function failStage() {
  handled = true;
  run.failStage(play.status);
  // 最初の失敗でノーコン記録を確定。続けてもその記録を失わない。
  saveRunProgress();
  runUi.setOver(run);
  showScreen('over');
  sound.effect('fail');
}

function finishRun() {
  if (!run) { showModes(); return; }
  saveRunProgress();
  runUi.setResult(runResult(), recordStatus);
  floorPresentation.setResult(runResult());
  showScreen('run-result');
}

function requestFinishRun(event) {
  if (!['game', 'clear', 'over'].includes(screen)) return;
  // すでに続けられない場合と練習は、従来どおりそのまま結果・モード選択へ。
  if (!run || (screen === 'over' && !run.canContinue)) { finishRun(); return; }
  if (screen === 'game' && !paused) setPaused(true);
  // クリア・失敗の画面は切り替えない。元の待機とジングルを継続する。
  endConfirm.open(event.currentTarget);
}

function frame(now) {
  const elapsedMs = Math.max(0, now - lastFrame);
  // 開始を待つ間も、説明の見本は読んだり再生したりできる。
  tutorial.tick(elapsedMs, canReceiveInput() && gameMode === 'tutorial',screen==='tutorial-intro');
  const dt = Math.min(elapsedMs / 1000, TUNING.maxDt);
  lastFrame = now;
  const measuring=isCalibrating();
  calibrationWaitMs=measuring?calibrationWaitMs+elapsedMs:0;
  if (screen === 'game' && !paused && !document.hidden && countdownMs > 0) {
    // 長いフレームや復帰で準備時間を飛ばさず、完了フレームでは物理を進めない。
    const calibrating = settings.mode === 'tilt' && tiltSource.needsCalibration;
    const step = calibrating ? 0 : Math.min(elapsedMs, UI.countdownMaxStepMs);
    const preparingStep = Math.min(prepareMs, step);
    prepareMs -= preparingStep;
    countdownMs = Math.max(0, countdownMs - (step - preparingStep));
    if (countdownMs === 0) resetInput();
  } else if (canReceiveInput() && startIntent.waiting) {
    const fresh=settings.mode==='pointer'?pointerSource.active:now-lastTiltInputAt<=CALIBRATION.maxSampleGapMs;
    if(startIntent.update(tilt.rawValue,elapsedMs,fresh))beginPlay();
  } else if (isPlaying() && play.status === 'playing') {
    tilt.update(dt, BASE.inputSmoothing);
    const hpBefore = play.hp?.value;
    const guardBefore = shield.value;
    let recovery = null;
    const damage = play.advance({ dt, elapsedMs, tilt: tilt.value, base: { ...BASE, maxTiltAngleDeg: settings.maxTiltAngleDeg }, onImpact: (speed,wall) => { sound.impact(speed,wall); if(gameMode==='tutorial')tutorial.contact(wall.materialId==='racket'&&wall.bounce==='reflect'?'gate':wall.materialId); },
      onFeature: kind => { if (gameMode === 'tutorial' && ['leaf', 'hourglass'].includes(kind)) tutorial.contact(kind); game.showFeature(kind, now); if (!['full','leaf-full'].includes(kind)) sound.effect(kind === 'hourglass' ? 'hourglass' : 'select'); },
      onRecovery: (_amount, change) => { if (gameMode === 'tutorial') tutorial.contact('candy'); recovery = change; game.showRecovery(change.before, change.after, now); sound.effect('select'); } });
    if (gameMode === 'tutorial') tutorial.inspect(play,tilt.value,dt*1000);
    if(gameMode==='practice')playLayout.setComment(practiceComment.update({actor:play.actor,goal:goalCenter(play.stage.maze),wallHits:play.wallHits,started:play.started,elapsedMs}));
    if(play.lastPhysicsResult?.halt){setPaused(true);find('board-status').textContent='計算を続けられないため一時停止しました。';}
    if (guardBefore > shield.value && damage === 0) game.showFeature('guard', now);
    if (damage > 0) game.showDamage(hpBefore, recovery?.before ?? play.hp.value, now);
    if (!handled && play.status === 'clear') finishStage();
    else if (!handled && run && ['dead', 'timeout'].includes(play.status)) failStage();
  }
  if(screen==='game'||screen==='settings')updateCountdown();
  if (play && camera && ['game', 'clear', 'over'].includes(screen) && !boardEl.hidden) renderer.draw({ stage: play.stage, actor: play.actor, camera, status: play.status, shield: shield.value, trap: play.trap, now,
    animationActive:isPlaying()&&play.status==='playing',
    pointerTilt: isPlaying() && settings.mode === 'pointer' && pointerSource.active ? tilt.value : null });
  if (['game', 'clear', 'over'].includes(screen)) game.setHud({ timeMs: play.timeMs, wallHits: play.wallHits, tiltMagnitude: tilt.magnitude,
    mode: settings.mode, tutorial: gameMode === 'tutorial', started: play.started, paused, preparing: countdownMs > 0, awaitingStart:startIntent.waiting, hp: play.hp, remainingSec: play.remainingSec, limitSec: play.limitSec, shield: shield.value, now });
  if (play && camera) game.setFeatureHint(play, camera, isPlaying() && play.status === 'playing', escapeInput.motionAvailable);
  const floorActive=isPlaying()&&play?.status==='playing'&&Boolean(play.stage.theme?.learning||gameMode==='floor-practice');
  const kind=floorActive?floorContact(play.stage,play.actor):null;
  const text=floorContactGuide.tick(kind==='normal'&&gameMode!=='floor-practice'?null:kind,elapsedMs,floorActive);
  game.renderNotices({ visible: isPlaying() && play?.status === 'playing', floorText: play?.stage.puzzle?.hint??(floorActive ? text : '') });
  if(gameMode==='floor-practice')for(const b of root.querySelectorAll('#floor-practice-tools button'))b.disabled=!isPlaying()||play.status!=='playing';
  updateAudio();
  requestAnimationFrame(frame);
}

async function selectMode(mode) {
  if (starting) return;
  starting = true;
  const controls = ['btn-floor-practice','btn-practice', 'btn-challenge', 'btn-mode-settings', 'btn-tutorial-start','btn-puzzle-tutorial'].map(find);
  controls.forEach(el => { el.disabled = true; });
  try {
    if (!inputReady) {
      // モードボタンのクリックから直接iOS許可を求める。
      const motionPermission = escapeInput.requestPermission();
      const tiltPermission = enableTilt();
      // センサー許可をユーザー操作中に要求した後、await前に全画面を要求する。
      portrait.requestOnStart();
      tiltAllowed = await tiltPermission;
      await motionPermission;
      applyMode(settings.mode);
      inputReady = true;
    }
    portrait.requestOnStart();
    if (['tutorial','puzzle-tutorial'].includes(mode) && settings.mode === 'tilt') tiltSource.calibrate();
    startGame(mode==='puzzle-tutorial'?'tutorial':mode, mode === 'practice' ? initialSeed() : seed,mode==='puzzle-tutorial');
    // 初回センサー確認でボタンを無効化していても、遷移完了後に操作音を1回鳴らす。
    sound.effect('select');
  } finally {
    starting = false;
    controls.forEach(el => { el.disabled = false; });
  }
}

function toSettings(from) {
  if (from === 'game') setPaused(true);
  settingsUi.returnTo = from;
  settingsUi.returnScroll = window.scrollY;
  settingsUi.setTiltAvailable(tiltAllowed, tiltDeniedReason);
  settingsUi.render(settings);
  showScreen('settings');
}
find('btn-tutorial').addEventListener('click', () => showScreen('tutorial-intro'));
find('btn-tutorial-back').addEventListener('click', showModes);
find('btn-tutorial-start').addEventListener('click', () => selectMode('tutorial'));
find('btn-puzzle-tutorial').addEventListener('click', () => selectMode('puzzle-tutorial'));
find('btn-challenge').addEventListener('click', () => selectMode('challenge'));
for (const button of root.querySelectorAll('[data-level]')) button.addEventListener('click', () => {
  if (screen !== 'mode' || starting) return;
  settings.challengeLevel = normalizeLevel(button.dataset.level);
  saveSettings(settings);
  renderDifficulty();
});
find('btn-calibration-pointer').addEventListener('click', () => applyMode('pointer'));
for(const id of ['btn-calibration-accept','btn-pause-calibration-accept'])find(id).addEventListener('click',()=>{
  if(tiltSource.acceptRecentCalibration())updateCountdown();
});
find('btn-pause-calibrate').addEventListener('click', calibrate);
find('btn-floor-practice').addEventListener('click',()=>selectMode('floor-practice'));
for(const button of root.querySelectorAll('[data-floor]'))button.addEventListener('click',()=>changePracticeFloor(button.dataset.floor));
find('btn-floor-reset').addEventListener('click',()=>{if(gameMode==='floor-practice'&&isPlaying()){loadStage(seed);showScreen('game');}});
find('btn-practice').addEventListener('click', () => selectMode('practice'));
find('btn-mode-settings').addEventListener('click', () => toSettings('mode'));
game.onPause(() => { if (screen === 'game') { setPaused(!paused); if (paused) sound.effect('pause'); } });
find('btn-resume').addEventListener('click', () => { if (screen === 'game' && paused) setPaused(false); });
game.onCalibrate(calibrate);
game.onSettings(() => toSettings(screen));
find('btn-game-exit').addEventListener('click', requestFinishRun);
find('btn-clear-exit').addEventListener('click', requestFinishRun);
clear.onRetry(() => { if (screen === 'clear' && !run) { if (gameMode === 'tutorial'&&!puzzleCourse) startGame('tutorial', seed); else { loadStage(puzzleCourse?.stageSeed??seed); showScreen('game'); } } });
clear.onNext(() => {
  if (screen !== 'clear' || find('btn-next').disabled) return;
  if (gameMode === 'tutorial') {
    if(!puzzleCourse)puzzleCourse=createPuzzleTutorialCourse(seed);
    else if(!puzzleCourse.next()){showModes();return;}
    loadStage(puzzleCourse.stageSeed);showScreen('game');return;
  }
  if(gameMode==='practice'){
    if(!practiceCourse.next()){showModes();return;}
    loadStage(practiceCourse.currentSeed);showScreen('game');return;
  }
  loadStage(run ? run.currentSeed() : gameMode==='floor-practice'?seed:nextSeed());
  showScreen('game');
});
find('btn-continue').addEventListener('click', () => {
  const alreadyContinued = run?.usedContinue;
  if (screen === 'over' && !find('btn-continue').disabled && run?.useContinue()) {
    if (!alreadyContinued) recordStatus = null;
    saveRunProgress();
    loadStage(run.currentSeed(), UI.continueBeforeCountdownMs, { leafCollected: play.stage.leaf?.collected,
      restUsedCells:restFloors(play.stage).filter(rest=>rest.used).map(({x,y})=>({x,y})) });
    showScreen('game');
    sound.effect('continue');
  }
});
find('btn-run-end').addEventListener('click', requestFinishRun);
find('btn-run-again').addEventListener('click', () => startGame('challenge', nextSeed()));
find('btn-run-modes').addEventListener('click', showModes);
settingsUi.onModeChange(applyMode);
settingsUi.onAngleChange((v) => { settings.maxTiltAngleDeg = v; saveSettings(settings); });
settingsUi.onVolumeChange((key, value) => { settings[key] = value; saveSound(); sound.unlock(); });
find('btn-sound').addEventListener('click', toggleSound);
find('btn-settings-sound').addEventListener('click', toggleSound);
// センサー許可のawaitへ進む前に、クリック内で音声を有効化する。
root.addEventListener('click', (event) => {
  if (event.target.closest('button')) sound.unlock();
}, true);
root.addEventListener('click', (event) => {
  const button = event.target.closest('button');
    if (button && !button.disabled && !['btn-sound', 'btn-settings-sound', 'btn-pause', 'btn-resume', 'btn-continue', 'btn-practice', 'btn-challenge', 'btn-tutorial-start','btn-puzzle-tutorial'].includes(button.id)) sound.effect('select');
});
settingsUi.onCalibrate(()=>{
  if(manualCalibration&&calibrationWaitMs>=CALIBRATION.helpAfterMs&&tiltSource.canAcceptCalibration){
    tiltSource.acceptRecentCalibration();updateCountdown();
  }else calibrate();
});
settingsUi.onClose(() => showScreen(['game', 'clear', 'over'].includes(settingsUi.returnTo) ? settingsUi.returnTo : 'mode'));
// 回転のresize通知より後にsvh等の配置が確定する場合も、実際の盤面幅へ追従する。
// canvasの寸法とカメラを同じ処理で更新し、球や進行状態は作り直さない。
if (typeof ResizeObserver === 'function') new ResizeObserver(resize).observe(boardEl);
window.addEventListener('resize', scheduleResize);
window.addEventListener('orientationchange', scheduleResize);
window.addEventListener('pageshow', scheduleResize);
window.visualViewport?.addEventListener('resize', scheduleResize);
document.fonts.ready.then(scheduleResize);
document.addEventListener('fullscreenchange', scheduleResize);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) scheduleResize();
  if (document.hidden && screen === 'game') setPaused(true);
  if (document.hidden) sound.stopEffects();
  updateAudio();
  lastFrame = performance.now();
});

// クエリがない場合はwindowにフックを公開しない。
if (new URLSearchParams(location.search).get('debug') === '1') {
  window.__corogalism = {
    get state() {
      return { seed, timeMs: play.timeMs, wallHits: play.wallHits, started: play.started,
        audio: sound.state, hourglass: play.stage.hourglass, leaf: play.stage.leaf, rest: play.stage.rest, rests: restFloors(play.stage), sticky: play.stage.sticky, trap: play.trap, shield: shield.value, extendedSec: play.extendedSec, level: activeLevel, theme: play.stage.theme, recovery: play.stage.recovery,
        calibration: tiltSource.getCalibration(), needsCalibration: tiltSource.needsCalibration,
        tutorialOpen: tutorial.open,
        tutorialHint: tutorial.hint, tilt: { ...tilt.value },
        cleared: play.status === 'clear', paused, prepareMs, countdownMs, awaitingStart:startIntent.waiting, canAcceptCalibration:tiltSource.canAcceptCalibration, mode: settings.mode, gameMode, screen, stageIndex,
        wakeLock: screenWakeLock.state,
        status: play.status, remainingSec: play.remainingSec, limitSec: play.limitSec,
        hp: play.hp ? { value: play.hp.value, max: play.hp.max } : null,
        run: run ? { ...run.result(), stageIndex: run.stageIndex, continuesLeft: run.continuesLeft, runSeed: run.runSeed } : null,
        actor: { x: play.actor.x, y: play.actor.y, vx: play.actor.vx, vy: play.actor.vy, r: play.actor.r },
        maze:{size:play.stage.maze.size,path:play.stage.maze.path,cells:play.stage.maze.cells,variation:play.stage.maze.variation,baffle:play.stage.maze.baffle,baffles:play.stage.maze.baffles},zones:play.stage.zones,
        goal: goalCenter(play.stage.maze), walls: play.stage.walls.map((wall) => ({ ...wall })),
        puzzle:play.stage.puzzle,rackets:play.stage.rackets??[],lastResult:play.lastPhysicsResult,
        puzzleCourse:puzzleCourse?{index:puzzleCourse.index,stageCount:puzzleCourse.stageCount,isLast:puzzleCourse.isLast,lesson:puzzleCourse.lesson}:null };
    },
    teleport(x, y) { startIntent.release();play.teleport(x, y);updateCountdown(); },
    setTilt(x, y) { receiveTilt(x,y); },
  };
}
loadStage(seed);
showModes();
settingsUi.setTiltAvailable(false, 'モードを選んだときに、傾きセンサーの利用を確認します。');
settingsUi.render(settings);
renderSound();
requestAnimationFrame(frame);

const portrait = initPortraitLock();
