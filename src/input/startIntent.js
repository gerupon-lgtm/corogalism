import {START_INTENT} from '../config/gameConfig.js';

/** 開始を待つ間だけ使う。開始後の入力値は加工しない。 */
export function createStartIntent(cfg=START_INTENT){
 let waiting=true,heldMs=0,anchor=null;
 return {
  get waiting(){return waiting;},
  reset(){waiting=true;heldMs=0;anchor=null;},
  cancelProgress(){heldMs=0;anchor=null;},
  release(){waiting=false;heldMs=0;anchor=null;},
  update(vector,elapsedMs,fresh=true){
   if(!waiting)return false;
   if(!fresh||!Number.isFinite(vector?.x)||!Number.isFinite(vector?.y)||Math.hypot(vector.x,vector.y)<cfg.magnitude){heldMs=0;anchor=null;return false;}
   if(!anchor||anchor.x*vector.x+anchor.y*vector.y<=0){heldMs=0;anchor={...vector};}
   heldMs+=Math.min(cfg.maxStepMs,Math.max(0,Number.isFinite(elapsedMs)?elapsedMs:0));
   if(heldMs<cfg.holdMs)return false;
   waiting=false;return true;
  },
 };
}
