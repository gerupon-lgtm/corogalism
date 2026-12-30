import { CALIBRATION } from '../config/gameConfig.js';

const wrapAngle = value => ((value + 180) % 360 + 360) % 360 - 180;

/** 短時間の安定を検出し、1回のセンサー値ではなく平均姿勢を返す。 */
export function createStableCalibration(cfg = CALIBRATION) {
  let window = null;
  let samples=[];
  return {
    reset() { window = null; samples=[]; },
    /** 安定判定を緩めず、本人が採用を選ぶための最近の姿勢を別に求める。 */
    recent(nowMs){
      const first=samples[0],last=samples.at(-1);
      if(!last||!Number.isFinite(nowMs)||nowMs<last.at||nowMs-last.at>cfg.maxSampleGapMs||samples.length<cfg.minSamples||last.at-first.at<cfg.stableMs)return null;
      const bs=samples.map(s=>wrapAngle(s.beta-first.beta)),gs=samples.map(s=>wrapAngle(s.gamma-first.gamma));
      if(Math.max(...bs)-Math.min(...bs)>cfg.manualToleranceDeg||Math.max(...gs)-Math.min(...gs)>cfg.manualToleranceDeg)return null;
      return {beta:wrapAngle(first.beta+bs.reduce((a,b)=>a+b,0)/bs.length),gamma:wrapAngle(first.gamma+gs.reduce((a,b)=>a+b,0)/gs.length)};
    },
    sample(beta, gamma, nowMs) {
      if (![beta, gamma, nowMs].every(Number.isFinite)) { window = null; samples=[]; return null; }
      const last=samples.at(-1);
      if(last&&(nowMs<last.at||nowMs-last.at>cfg.maxSampleGapMs))samples=[];
      samples.push({beta,gamma,at:nowMs});
      samples=samples.filter(s=>nowMs-s.at<=cfg.stableMs+cfg.maxSampleGapMs);
      if (window && (nowMs < window.last || nowMs - window.last > cfg.maxSampleGapMs)) window = null;
      let b = window ? wrapAngle(beta - window.beta) : 0;
      let g = window ? wrapAngle(gamma - window.gamma) : 0;
      if (window && (Math.max(window.maxB, b) - Math.min(window.minB, b) > cfg.toleranceDeg
        || Math.max(window.maxG, g) - Math.min(window.minG, g) > cfg.toleranceDeg)) window = null;
      if (!window) {
        window = { beta, gamma, at: nowMs, last: nowMs, minB: 0, maxB: 0, minG: 0, maxG: 0, sumB: 0, sumG: 0, count: 0 };
        b = g = 0;
      }
      window.minB = Math.min(window.minB, b); window.maxB = Math.max(window.maxB, b);
      window.minG = Math.min(window.minG, g); window.maxG = Math.max(window.maxG, g);
      window.sumB += b; window.sumG += g; window.count++; window.last = nowMs;
      if (nowMs - window.at < cfg.stableMs || window.count < cfg.minSamples) return null;
      return { beta: wrapAngle(window.beta + window.sumB / window.count), gamma: wrapAngle(window.gamma + window.sumG / window.count) };
    },
  };
}
