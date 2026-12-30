/** 開始を待つ処理と、動き始めた後の転がりを分けて比較する。 */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import * as current from '../src/config/gameConfig.js';
import {challengeDifficulty} from '../src/game/challenge.js';
import {generateMaze} from '../src/maze/generator.js';
import {createStage,createActor} from '../src/world/stage.js';
import {getCharacter} from '../src/world/characters.js';
import {stepPhysics} from '../src/physics/integrator.js';

const baseline='75ae587cb98522f88a68277dd0d6b0dadf13becb',root=fileURLToPath(new URL('..',import.meta.url));
const oldSource=path=>execFileSync('git',['-c',`safe.directory=${root.replaceAll('\\','/').replace(/\/$/,'')}`,'show',`${baseline}:${path}`],{cwd:root,encoding:'utf8',windowsHide:true});
const canonical=text=>text.replaceAll('\r\n','\n');
const digest=text=>createHash('sha256').update(canonical(text)).digest('hex');
const oldConfig=await import(`data:text/javascript;base64,${Buffer.from(oldSource('src/config/gameConfig.js')).toString('base64')}`);
const configs=Object.keys(oldConfig).filter(key=>key!=='CALIBRATION');
for(const key of configs)assert.deepEqual(current[key],oldConfig[key],`${key} changed`);
for(const [key,value]of Object.entries(oldConfig.CALIBRATION))assert.equal(current.CALIBRATION[key],value);
const paths=['src/physics/integrator.js','src/physics/collision.js','src/physics/resolveParams.js','src/physics/movingWalls.js',
 'src/input/tiltVector.js','src/game/stagePlay.js','src/game/hp.js','src/game/challenge.js','src/game/progression.js',
 'src/world/stage.js','src/world/characters.js','src/world/materials.js','src/world/floorThemes.js','src/world/puzzleStage.js',
 'src/world/progressiveWalls.js','src/maze/generator.js','src/maze/variation.js'];
const sources={};
for(const path of paths){
 const old=digest(oldSource(path)),now=digest(await readFile(new URL(`../${path}`,import.meta.url),'utf8'));
 assert.equal(now,old,`${path} changed`);sources[path]=now;
}
const transform=text=>text.slice(text.indexOf('    let dBeta ='),text.indexOf('    if (onVector) onVector(x, y);')+'    if (onVector) onVector(x, y);'.length);
assert.equal(transform(canonical(await readFile(new URL('../src/input/tiltSource.js',import.meta.url),'utf8'))),transform(canonical(oldSource('src/input/tiltSource.js'))));
const previous=JSON.parse(await readFile(new URL('../docs/verification/v0.8.19/comparison.json',import.meta.url),'utf8'));
const trajectories=[];
const directions=[{x:1,y:0},{x:0,y:1},{x:-1,y:0},{x:0,y:-1},{x:.7,y:.7},{x:-.7,y:.7},{x:-.7,y:-.7},{x:.7,y:-.7}];
for(const row of previous.trajectoryCases){
 const stage=createStage(generateMaze(row.size,row.seed),challengeDifficulty(row.stage,'easy'));
 const actor=createActor(stage.maze,getCharacter('default'));let wallHits=0,impacts=0;
 for(let frame=0;frame<row.frames;frame++)wallHits+=stepPhysics({actor,stage,tilt:directions[Math.floor(frame/90)%8],base:current.BASE,dt:1/60,onImpact(){impacts++;}}).wallHits;
 const final=Object.fromEntries(['x','y','vx','vy'].map(key=>[key,actor[key]]));
 assert.deepEqual(final,row.finalActor);assert.equal(wallHits,row.wallHits[0]);assert.equal(impacts,row.impactCallbacks[0]);
 trajectories.push({size:row.size,seed:row.seed,stage:row.stage,frames:row.frames,finalActor:final,wallHits,impacts,exactMatch:true});
}
const output=new URL('../docs/verification/v0.8.20/physics-preserved.json',import.meta.url);
await mkdir(new URL('.',output),{recursive:true});
await writeFile(output,JSON.stringify({version:'0.8.20',baseline,configs,sourceHashes:sources,sensorAngleTransformUnchanged:true,trajectories,
 boundary:'Compares unchanged gameplay sources/configuration and 24 deterministic 1800-frame endpoints with saved v0.8.19 results. The deliberate startup wait changes when play begins; no claim of physical-device feel or human acceptance.'},null,2)+'\n');
console.log(`PASS: ${paths.length} gameplay sources, ${configs.length} configuration groups, sensor transform, ${trajectories.length} saved rolling traces unchanged.`);
