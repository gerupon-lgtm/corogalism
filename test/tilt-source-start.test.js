import test from 'node:test';
import assert from 'node:assert/strict';
import {createTiltSource} from '../src/input/tiltSource.js';

function sensor(t){
 const previous=globalThis.window;const win=new EventTarget();win.DeviceOrientationEvent=class{};globalThis.window=win;
 let now=0;t.mock.method(performance,'now',()=>now);
 t.after(()=>{globalThis.window=previous;});
 return (beta,gamma,at)=>{now=at;const e=new Event('deviceorientation');Object.assign(e,{beta,gamma});win.dispatchEvent(e);};
}
test('安定した基準の後の角度差と感度は従来のまま',t=>{
 const send=sensor(t),values=[],calibrations=[];
 const source=createTiltSource({onCalibrated:c=>calibrations.push(c)});source.start((x,y)=>values.push({x,y}),()=>25);
 for(let i=0;i<=5;i++)send(30,5,i*100);
 assert.equal(source.needsCalibration,false);assert.deepEqual(calibrations,[{beta:30,gamma:5}]);
 send(35,15,600);assert.deepEqual(values.at(-1),{x:.4,y:.2});source.stop();
});
test('小さい揺れは勝手に基準へ採用せず、本人の採用操作で傾きのまま進める',t=>{
 const send=sensor(t),values=[],calibrations=[];
 const source=createTiltSource({onCalibrated:c=>calibrations.push(c)});source.start((x,y)=>values.push({x,y}),()=>25);
 for(let i=0;i<8;i++)send(30,i%2?1.5:-1.5,i*100);
 assert.equal(source.needsCalibration,true);assert.equal(values.length,0);assert.equal(source.canAcceptCalibration,true);
 assert.equal(source.acceptRecentCalibration(),true);assert.deepEqual(calibrations,[{beta:30,gamma:0}]);
 send(30,5,800);assert.deepEqual(values.at(-1),{x:.2,y:0});assert.equal(source.acceptRecentCalibration(),false);source.stop();
});
test('大きい持ち替えや採用不可の画面では手動確定しない',t=>{
 const send=sensor(t);let allowed=true;
 const source=createTiltSource({canCalibrate:()=>allowed});source.start(()=>{});
 for(let i=0;i<8;i++)send(30,i%2?10:-10,i*100);
 assert.equal(source.canAcceptCalibration,false);assert.equal(source.acceptRecentCalibration(),false);
 for(let i=8;i<16;i++)send(30,i%2?1.5:-1.5,i*100);
 allowed=false;assert.equal(source.acceptRecentCalibration(),false);assert.equal(source.needsCalibration,true);source.stop();
});
