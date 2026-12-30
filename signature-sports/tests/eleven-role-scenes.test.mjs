import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs';import {elevenData,side11} from './helpers.mjs';
import {roleScenes,backgroundDiff,createClutch,sideAt,makePlay,stepPlay,cleanClutch,commit,verdict,boxOf} from '../core/eleven/clutch.mjs';
import {far} from '../core/eleven/pitch.mjs';
const data={...elevenData(),moments:JSON.parse(fs.readFileSync(new URL('../data/eleven/moments.json',import.meta.url)))},P=data.tuning.play;
const all=side11(78),squad=slot=>({me:all[slot],slot,mates:all.filter((_,i)=>i!==slot),foes:all,eff:{}});
const blank={mx:0,my:0,to:-1};
const scene=(id,seed=1,slot=5)=>{const off=data.moments.scenes.find(x=>x.id===id).side==='off';let c=createClutch({seed,diff:0,scenes:[id]});if(!off)c=commit(c,{pts:0,kind:'clock'});return [c,makePlay(c,squad(slot),data)];};
test('role plans have explicit six-event proportions, distinct situations and paired overtime; legacy stays alternating',()=>{
 for(const [pos,n] of Object.entries({GK:1,CB:2,FB:3,CM:3,WG:4,ST:5}))for(let seed=1;seed<=100;seed++){
  const plan=roleScenes(pos,seed,data);assert.equal(plan.sides.length,10);assert.equal(plan.sides.slice(0,6).filter(x=>x==='off').length,n);assert.deepEqual(plan.sides.slice(6),['off','def','off','def']);assert.equal(new Set(plan.scenes.slice(0,6)).size,6);
  const c=createClutch({seed,diff:backgroundDiff(plan.sides,seed,P),...plan});assert.deepEqual(cleanClutch(c,data),c);
  for(let i=0;i<6;i++)assert.equal(data.moments.scenes.find(x=>x.id===plan.scenes[i]).side,sideAt(c,i));
 }
 const gkScenes=new Set(Array.from({length:100},(_,seed)=>roleScenes('GK',seed,data).scenes).flat());assert(gkScenes.has('keeper-build')&&gkScenes.has('keeper-one'));
 const old=createClutch({seed:1,diff:0,scenes:['edge','guard']});assert.equal(sideAt(old,1),'def');assert.deepEqual(cleanClutch(old,data),old);
});
test('scenario starts differ in distance, width, receiver and defensive context',()=>{
 const attacks=['counter','wing','left','build','through','cutback','long','edge','alone','combination','rebound'];
 const starts=new Set();for(const id of attacks){const [,s]=scene(id);const p=s.p[s.me];starts.add([p.x,p.y].join(','));if(s.task==='pass')assert(far(p,s.p[s.taskTarget])<=46);}
 assert.equal(starts.size,attacks.length);
 const [,wide]=scene('wing'),[,long]=scene('long'),[,alone]=scene('alone');assert(Math.abs(wide.p[5].x)>20);assert(long.p[5].y>25&&alone.p[5].y<15);
});
test('a real completed pass keeps the attack open; teammate goal earns success, missed chance and timeout do not',()=>{
 for(const [seed,kind,success] of [[1,'wide',false],[2,'goal',true],[3,'clock',false]]){
  let [c,s]=scene('counter',seed);stepPlay(s,{...blank,to:s.taskTarget,passStyle:'ground'});
  let received=false,steps=0,atReceive=0;while(!s.out&&steps++<1600){stepPlay(s,blank);if(s.stat[0].passOk&&!received){received=true;assert(!s.out);atReceive=steps;}}
  assert(received&&steps>atReceive,seed);assert.equal(s.out.kind,kind);assert.equal(s.out.taskSuccess,success);assert.equal(s.out.pts,kind==='goal'?1:0);
  c=commit(c,s.out);assert.deepEqual(cleanClutch(c,data),c);
 }
});
test('through run is a genuine lead pass; useful corner without isolated pass earns team success',()=>{
 let [,s]=scene('through',6);stepPlay(s,{...blank,to:s.taskTarget,passStyle:'through'});
 assert(s.ball.aim.y<s.p[s.taskTarget].y-8);
 let n=0;while(!s.out&&n++<1600)stepPlay(s,blank);assert(s.stat[0].passOk>0&&s.out.kind==='goal'&&s.out.taskSuccess);
 [,s]=scene('through',3);stepPlay(s,{...blank,to:s.taskTarget,passStyle:'through'});
 n=0;while(!s.out&&n++<1600)stepPlay(s,blank);assert.equal(s.out.kind,'corner');assert.equal(s.out.taskSuccess,true);
});
test('early result uses actual remaining weighted opportunities; own shots preserved even if teammate resolves',()=>{
 const plan=roleScenes('ST',4,data);let c=createClutch({seed:4,diff:2,...plan});assert.equal(verdict(c,P),'win');
 c=createClutch({seed:4,diff:0,...roleScenes('GK',4,data)});const side=sideAt(c,0);c=commit(c,{kind:'goal',pts:1,mine:false,assist:false,stop:false,taskSuccess:side==='off',shotsTaken:2});
 assert.equal(boxOf(c).shots,side==='off'?2:0);
 assert.deepEqual(cleanClutch(c,data),c);
});
