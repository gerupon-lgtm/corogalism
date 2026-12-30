import test from 'node:test';
import assert from 'node:assert/strict';
import {createStartIntent} from '../src/input/startIntent.js';

test('小さな手ぶれや短い傾きでは開始せず、意図した入力が続くと一度だけ開始する',()=>{
 const gate=createStartIntent();
 for(let i=0;i<300;i++)assert.equal(gate.update({x:(i%2?.06:-.06),y:.03},20),false);
 assert.equal(gate.waiting,true);
 for(let i=0;i<5;i++)assert.equal(gate.update({x:.3,y:0},20),false);
 assert.equal(gate.update({x:.3,y:0},20),true);assert.equal(gate.waiting,false);
 assert.equal(gate.update({x:1,y:0},20),false);
});
test('入力が途切れたり古くなれば、開始を判断する時間を持ち越さない',()=>{
 const gate=createStartIntent();
 gate.update({x:.3,y:0},50);gate.update({x:.3,y:0},50);
 gate.update({x:0,y:0},20);assert.equal(gate.update({x:.3,y:0},50),false);
 gate.update({x:.3,y:0},50,false);assert.equal(gate.update({x:.3,y:0},50),false);
 gate.reset();assert.equal(gate.waiting,true);assert.equal(gate.update({x:.3,y:0},50),false);
});
test('長いフレームや無効な入力だけで開始せず、再開時にも新しい意図を待つ',()=>{
 const gate=createStartIntent();assert.equal(gate.update({x:1,y:0},5000),false);
 gate.update({x:NaN,y:0},20);assert.equal(gate.update({x:1,y:0},5000),false);
 gate.release();assert.equal(gate.waiting,false);gate.reset();assert.equal(gate.waiting,true);
 assert.equal(gate.update({x:0,y:0},5000),false);
});
test('しきい値を超えても左右へ往復する揺れは持続した入力として扱わない',()=>{
 const gate=createStartIntent();
 for(let i=0;i<100;i++)assert.equal(gate.update({x:i%2?.3:-.3,y:0},20),false);
 assert.equal(gate.waiting,true);
});
