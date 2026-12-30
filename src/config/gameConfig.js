/**
 * 基準値（baseline）とクランプ範囲の一元管理。
 *
 * BASE の値は、フェーズ0のプロトタイプを Pixel 6a / iPhone XR の実機で
 * 調整して得たもの（合格ライン a〜e 全通過、2026-09-11）。
 *
 * 重要: 物理コードは BASE を直接読まない。必ず resolveParams() の
 * 戻り値（実効値）を使う。理由は docs/physics.md §1。
 */

export const BALL_LAB_COTTON = {count:6}; // 試遊の開始値。配置数の上限ではない。

export const BASE = {
  tiltSensitivity: 17,   // 最大傾き時の加速度（マス/s²）
  friction: 2.5,         // 指数減衰の係数。v *= Math.exp(-friction * dt)。クーロン摩擦ではない
  maxTiltAngleDeg: 25,   // この角度で入力が最大。ユーザー設定で変更可能（これは既定値）
  wallRestitution: 0.35, // 壁の反発係数
  inputSmoothing: 0.35,  // 入力の平滑化。0で平滑化なし
  mazeSize: 7,           // フェーズ1固定。generateMaze はサイズを引数で受ける
};

/** T-278: 初期の出現配分。サイズの計算上限や検証候補の制限ではない。 */
export const MAZE_VARIETY = {
 introSizeStages:8,
 sizes: [[7,3],[8,1.4],[9,1.6],[11,1],[13,.4]],
 shapes: [['classic',1.4],['intricate',1.5],['short',1.5],['roomy',1.3],['open',1.4]],
 themes: ['basic','rest','sand','iceRubber','iceSand','bounce','gravityAssist','repulsionAssist','iceAssist','sticky','careful','gravityHinder','repulsionHinder','trial'],
 history:4, repeatFactor:.22, recentFactor:.65, candidates:6,
 roomOpening:.28, openFieldClearance:.4, openMixedStickyChance:.35,
 // 広場の現行候補。複数の出口をずらして切り返しを作り、部屋の広さは残す。
 openBaffleCounts:[2,3], openRoomMinWidth:2, openGapWidths:[1,2], openIslandEvery:5, openFieldMarkerClearance:.36,
};

/** 床と動く壁の紹介後も、元の配合と一部危険な壁を交互に体験する。 */
export const PROGRESSIVE_WALLS = {
  startStage:33,
  weights:{easy:[.5,.4,.1],normal:[.45,.4,.15]},
  ratios:{mixed:{default:.20,stone:.08},accent:{default:.25,stone:.12,spike:.03}},
  endpointClearance:1,portalClearance:1,segmentSize:1,
};

/** T-247: おためし専用。正式な床の採用値ではない。 */
export const ICE_LAB = { minAccelK: 0.28, transitionSpeed: 1.2 };
/** T-288: 配分は初期値で、検証候補の上限ではない。 */
export const PUZZLE_MAIN = {
 introduction:[[17,'racket'],[19,'sequence'],[21,'timing'],[23,'openRacket']],
 mixStartStage:24, introSize:7, chance:.35, history:4, repeatFactor:.22, recentFactor:.65,
 sizes:[[7,3],[8,1.4],[9,1.6],[11,1],[13,.4]],
 easeWeights:[['relaxed',1.6],['flow',1.6],['focused',.8]],
 // 素材も直近との違いで選ぶ。序盤は無傷の壁を多めにし、後半も息抜きを残す。
 materials:{weights:[['iceRubber',2],['iceSandRubber',2],['normalRubber',1.6],['normalCork',1.2],['iceSandCork',1.2],['mixedStandard',.8]],
   earlyEndStage:32,earlySafeFactor:2.5,earlyChallengeFactor:.3,
   minimumSandCells:2,sandCellsPerAnchor:2,sandCellsPerSize:1,timingClearance:1.1,paddleIceRadius:1.7,mixedIceRatio:.5,
   standardRatio:.35,rubberRatio:.25,endpointClearance:.7,sandRankJitter:.25},
 physics:{racketSpeed:4,racketRestitution:1.08,aimAngleDeg:55,motionTransfer:0,ballTilt:1,speedLimit:30,cottonRestitution:0},
 // 経路時間へ、開閉・狙い直し・切り返しの余裕を追加。初紹介はさらに余裕を取る。
 time:{base:{easy:12,normal:8},gate:{easy:8,normal:5},aim:{easy:7,normal:5},timing:{easy:10,normal:7},intro:12,
   ease:{relaxed:1.35,flow:1.15,focused:1}},
};
export const FLOOR_LAB = { ice: 0.08, sand: 3.2, force: 6, radius: 1.6 };
/** ボールのおためし。連続音だけ控えめにし、壁の衝突音は維持する。 */
export const BALL_LAB_AUDIO = { rollingGain: 0.25, rollingMinSpeed: 0.12, rollingFullSpeed: 6 };
/** 反発は衝突速度で収束させる。回数を数えて恣意的に弱めない。 */
export const BALL_LAB_BOUNCE = {
  metal: { stopSpeed: 0.35, fullSpeed: 2 },
  superball: { stopSpeed: 0.55, fullSpeed: 3.5 },
  wood: { stopSpeed: 0.4, fullSpeed: 2.2 },
  sponge: { stopSpeed: 0.4, fullSpeed: 2 },
};

/** 検証専用。動きの上限ではなく、1回の計算が終わらない場合の停止・記録用。 */
export const LAB_EXPLORATION = { maxSubsteps: 4096 };

/**
 * 実効値のクランプ範囲。
 * 根拠: フェーズ0プロトタイプのスライダー範囲＝人が実機で触って操作が成立した範囲。
 * 係数の掛け合わせで到達してしまう操作不能な組み合わせを、実効値の側で止める。
 */
export const CLAMP = {
  friction:    { min: 0.2, max: 8.0 },
  restitution: { min: 0.0, max: 0.7 },
  rubberRestitution: { min: 0.0, max: 0.9 }, // ゴムだけ強い反発を許可
  characterRestitution: { min: 0, max: 0.96 }, // 本編・以前の調整で使用。制限を外す検証では使用しない
  fieldResponse: { min: 0, max: 3 },
  bounceSpeed: { min: 0.05, max: 10 },
  accel:       { min: 4,   max: 60  }, // マス/s²
};

/** 物理・描画の固定値（層構造の対象外） */
export const TUNING = {
  wallThickness: 0.24,   // セルに対する壁の厚み比
  maxSpeed: 30,          // マス/s。トンネリング防止の速度上限
  characterMinSpeed: 0.5, // 素材別速度上限の下限
  maxDt: 1 / 20,         // s。タブ復帰時などの巨大なdtを切る
  wallHitSpeed: 2.0,     // マス/s。これを超える法線速度の衝突を「壁ヒット」と数える
  goalRadius: 0.30,      // セル比。ゴール判定の半径
  startMoveSpeed: 0.5,   // マス/s。これを超えたらタイム計測を開始する
  challengeStartDistance: 0.02, // マス。微速移動でチャレンジの時間制限を回避させない
};

/**
 * HPとダメージ（フェーズ2）。根拠と検証データは docs/hp-and-materials.md。
 * threshold と capRatio は仕組みごと外さないこと（CLAUDE.md §9-6）。
 */
export const HP = {
  base: 40,          // HP初期値の下駄
  damageScale: 10,   // ダメージ = damageScale × 倍率 × 素材係数 × (v - threshold)^2
  threshold: 1.2,    // マス/s。これ以下の接触は無傷（壁への押し付けによる微小接触を無効化）
  capRatio: 0.35,    // 1発で失えるHPの上限（初期HPに対する比）。全力衝突の即死を防ぐ
  cooldownSec: 0.25, // 無敵時間
};

/**
 * 難易度カーブ（フェーズ2）。tools/run2.mjs の検証で「緩」を採用。
 * 根拠は docs/run-and-score.md §5。
 */
export const DIFFICULTY = {
  introEndStage: 10,      // この面で序盤の緩和を終え、従来の難易度につなげる
  introTimeMult: 2.5,     // 1面目の制限時間を延長する倍率
  introDamageMult: 0.5,   // 1面目の通常ダメージを半分にする
  introCapRatio: 0.20,    // 1面目の単発上限。10面目でHP.capRatioへ戻す
  secPerCellStart: 0.55,   // 序盤の時間延長を掛ける前の基準秒数
  secPerCellEnd: 0.28,     // 底
  secPerCellStages: 20,    // 何面かけて底まで削るか
  hpPerTurnStart: 4.0,     // HP係数（折れ回数に掛ける）
  hpPerTurnMin: 3.0,
  hpPerTurnPerStage: 0.06,
  damageMultMax: 2.0,      // 素材の危険度上昇の代理値
  damageMultPerStage: 0.04,
  dangerRatioPerStage: 0.035, // stone/spike が占める壁の割合
  dangerRatioMax: 0.5,
  spikeShareStart: 0.0,    // 危険な壁のうち spike の割合
  spikeShareMax: 0.45,
  spikeSharePerStage: 0.03,
  mossRatioStart: 0.12,    // 安全地帯（moss）の割合
  mossRatioMin: 0.02,
  mossRatioPerStage: 0.01,
};

/** ラン（チャレンジモード） */
export const RUN = {
  continues: 2,  // 1ランに使えるコンティニュー回数
};

/** やさしいは被弾を軽減し、9面以降の制限時間に秒数を加算する。 */
export const CHALLENGE_LEVELS = {
  easy: { label: 'やさしい', damageFactor: 0.4, recoveryChance: 0.5 },
  normal: { label: '通常', damageFactor: 0.65, recoveryChance: 0.4 },
};
export const EASY_TIME = { firstStage: 9, stepSec: 3, maxBonusSec: 12 };
export const HOURGLASS = { firstStage: 9, bonusSec: 5, chance: { easy: 0.5, normal: 0.2 }, pathMin: 0.55, pathMax: 0.85, radius: 0.22 };
export const RECOVERY = { healRatio: 0.2, pathMin: 0.55, pathMax: 0.85, radius: 0.22, feedbackMs: 1000 };
/** 1・2面は基本。その後は素材を順に紹介し、同じ順で周回する。 */
export const STAGE_THEMES = {
  introStages: 2,
  cycle: ['rest', 'bounce', 'careful', 'basic', 'rest', 'bounce', 'careful', 'trial'],
  definitions: {
    sticky: { label: 'とりもちの迷路', material: 'default', ratio: 0 },
    basic: { label: '基本の迷路', material: 'default', ratio: 0 },
    rest: { label: 'やすらぎの迷路', material: 'moss', ratio: 0.45 },
    bounce: { label: 'はずむ迷路', material: 'rubber', ratio: 0.3 },
    careful: { label: '慎重に進む迷路', material: 'stone', ratio: 0.22 },
    trial: { label: '腕試しの迷路', material: 'spike', ratio: 0.12 },
  },
};

/** 表示専用。物理や難易度の数値とは分離する。 */
export const UI = {
  updateCheckTimeoutMs: 15000,
  startCountdownMs: 3000,
  beforeCountdownMs: 600,
  continueBeforeCountdownMs: 1500,
  clearButtonWaitMs: 1000,
  specialClearButtonWaitMs: 1000,
  continueButtonWaitMs: 1000,
  countdownMaxStepMs: 250,
  goalSettleMs: 520,
  clearCelebrationMs: 1500,
  damageFeedbackMs: 450,
  featureFeedbackMs: 1400,
  urgentTimeRatio: 0.25,
  lowHpRatio: 0.35,
};

/** 初回・明示操作時だけ、安定した姿勢を基準として採用する。 */
export const CALIBRATION = {
  stableMs: 500,
  toleranceDeg: 2,
  minSamples: 5,
  maxSampleGapMs: 250,
  helpAfterMs: 3000,
  manualToleranceDeg: 6,
};

/** 開始前だけの意図確認。プレイ中の入力や物理には適用しない。 */
export const START_INTENT = { magnitude: .12, holdMs: 120, maxStepMs: 50 };

/** 承認済み試聴版v2の音量と発音制御。 */
export const AUDIO = {
  uiSoundMaxWaitMs: 250,
  defaultBgmVolume: 0.6,
  defaultSeVolume: 0.8,
  fadeSec: 0.06,
  musicAttackSec: 0.005,
  musicFadeSec: 0.14,
  startCueSec: 0.8,
  bgmAfterStartGapSec: 0.2,
  impactMinSpeed: 0.55,
  impactFullSpeed: 4.5,
  impactIntervalSec: 0.09,
  maxVoices: 8,
  rollingMinSpeed: 0.15,
  rollingFullSpeed: 4,
  loadTimeoutMs: 15000,
  limiterThresholdDb: -3,
  limiterRatio: 12,
};

/** 葉っぱ・休憩・とりもち。出現率は各難易度で独立に調整する。 */
export const LEAF = { amountRatio: 0.2, capRatio: 0.5, chance: { easy: 0.5, normal: 0.2 }, pathMin: 0.2, pathMax: 0.5, radius: 0.22 };
export const REST = { durationSec: 2, healRatio: 0.2, speed: 0.12, drift: 0.08, radius: 0.3,
  chance: { easy: 0.3, normal: 0.2 }, dangerChance: { easy: 0.6, normal: 0.4 }, pathMin: 0.45, pathMax: 0.8 };
export const STICKY = { firstStage: 3, interval: 8, durationSec: 3, shortenSec: 0.5, minSec: 0.5, radius: 0.37, pathMin: 0.25, pathMax: 0.7, endpointClearance: 1.5,
  tapMinMs: 60, tapMaxMs: 350, tapTravelPx: 48, tapHoldMs: 220, motionAssistCooldownMs: 400,
  motionThreshold: 6, motionReset: 2, motionGapMs: 250, touchSuppressMs: 450 };

/** チュートリアル。表示前の間と更新時のハイライト時間を調整できる。 */
export const TUTORIAL = { contactDelayMs: 700, flashMs: 1800, hp: 100, minHp: 0, size: 7 };

/** 紹介コースの案内だけに使う値。球・壁の物理は変更しない。 */
export const PUZZLE_HINTS = {
  candidateMs: 250, minimumDisplayMs: 900, maxFrameMs: 100,
  waypointRadius: 0.22, waypointSpeed: 0.8, crossingMargin: 0.06,
  retryDistance: 2.2, gateOpenTolerance: 0.08,
  preparationTilt: 0.3, preparationSpeed: 2.8, approachTilt: 0.2, crossingTilt: 0.7, reverseTilt: 0.3,
  cutOffset: 0.2, predictionSec: 0.04, momentumMinSpeed: 0.3,
  routeSpeed: 1.3, routeGain: 2, routeDamping: 0.45, routeMaxTilt: 0.7,
  coastSpeed: 1.5, coastDistance: 0.8, coastAlignment: 0.94,
  directionDeadZone: 0.08, diagonalRatio: 0.35,
  paddleDistance: 0.6, paddlePredictionSec: 0.25,
  navigationStep: 0.25, navigationClearance: 0.03,
};

/** T-258: 本編採用値。labの調整値とは分離する。 */
export const FLOOR_CHALLENGE = {
 ice:0.08, sand:3.2, iceMotion:{minAccelK:0.28,transitionSpeed:1.2}, radius:1.6,
 assistForce:3.3, hinderForce:3.3, mazeCandidates:6,learningSeconds:45,
 secPerCellStart:0.8,secPerCellEnd:0.55,timeStages:40,minSec:{normal:25,easy:35},
 easySecPerCell:1.6,easyTurnSec:1,easyThinkingSec:8,easyFieldSec:1.5,
 turnSec:0.55,sandSec:0.8,hinderSec:2,introSec:6,
 damageFactor:{normal:0.65,easy:0.28},damageIntroEndStage:{normal:10,easy:24},damageStep:0.015,damageMax:1.4,hpPerTurn:4,
 recoveryChance:{normal:0.4,easy:0.5},
};
