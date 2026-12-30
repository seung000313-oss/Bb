import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {elevenData,side11} from './helpers.mjs';
import {createClutch,makePlay,stepPlay,commit} from '../core/eleven/clutch.mjs';
import {keeperTarget} from '../core/eleven/tactics.mjs';
import {careerKeeper,keeperPreparation} from '../core/eleven/keeper.mjs';
import {chance,shoot} from '../core/eleven/ball.mjs';
const data={...elevenData(),moments:JSON.parse(fs.readFileSync(new URL('../data/eleven/moments.json',import.meta.url)))};
const all=side11(78),squad={me:all[0],slot:0,mates:all.slice(1),foes:all,eff:{}};
const blank={mx:0,my:0,to:-1};
function setup(seed=1){let c=createClutch({seed,diff:0,scenes:['keeper-one']});c=commit(c,{pts:0,kind:'clock'});const s=makePlay(c,squad,data),g=s.p[0],h=s.p[s.ball.owner];s.tick=10000;s.mind.t=999;
 for(const p of s.p){if(p===g||p===h)continue;p.x=p.team?30:-30;p.y=40+p.id;p.vx=p.vy=0;p.go={x:p.x,y:p.y,v:0};}
 const q=keeperTarget(s,g,h);g.x=q.x;g.y=q.y;return{s,g,h};}
test('actual GK input builds planted stance, explicit movement overrides centering, rush moves without teleport and loses readiness',()=>{
 const {s,g}=setup();assert(careerKeeper(s,g));for(let i=0;i<36;i++)stepPlay(s,{...blank,cHeld:true});
 assert(keeperPreparation(s,g)>.80);const ox=g.x,oy=g.y;
 for(let i=0;i<20;i++)stepPlay(s,{...blank,mx:1,cHeld:true});assert(g.x>ox+.25);assert(Math.hypot(g.x-ox,g.y-oy)<3);
 const y=g.y;for(let i=0;i<25;i++)stepPlay(s,{...blank,keeperRush:true});assert(g.y<y-.3);assert(keeperPreparation(s,g)<.4);assert(g.y>=90-1);
});
test('same shot seeds: set stance shortens reaction and improves saves without guaranteeing them; regular matches unchanged',()=>{
 let baseline=0,prepared=0;
 for(let seed=1;seed<=150;seed++){
  const a=setup(seed),b=setup(seed);for(const v of [a,b]){Object.assign(v.g,{x:0,y:102,vx:0,vy:0});Object.assign(v.h,{x:0,y:91,vx:0,vy:0});}
  b.g.keeperPrepared=1;assert(chance(b.s,b.h,'good')<=chance(a.s,a.h,'good'));
  shoot(a.s,a.h,'good',1);shoot(b.s,b.h,'good',1);
  baseline+=Number(a.s.shot.save);prepared+=Number(b.s.shot.save);assert(b.g.dive.wait<a.g.dive.wait);
  const c=setup(seed),d=setup(seed);c.s.mode=d.s.mode='match';d.g.keeperPrepared=1;
  shoot(c.s,c.h,'good',1);shoot(d.s,d.h,'good',1);assert.equal(c.s.shot.save,d.s.shot.save);assert.equal(c.g.dive.wait,d.g.dive.wait);
 }
 console.log('150 matched on-target/save draws',{baseline,prepared});assert(prepared>baseline+10);assert(prepared<150&&baseline>0);
});
import {loadEleven,FORM11} from './helpers.mjs';
import {newCareer,act} from '../core/career/flow.mjs';
import {parseSave,emptySave} from '../core/save.mjs';
import {autoAction} from '../core/career/auto.mjs';
import {makeRng} from '../core/rng.mjs';
test('GK is selectable in normal creation, career growth and save/restore retain four separate ratings',()=>{
 const p=loadEleven(),gk=p.sport.positions.find(x=>x.id==='GK');assert(!gk.hidden);assert(p.sport.typesByPos.GK.includes('stopper'));
 let c=newCareer(79,{...FORM11,pos:'GK',type:'stopper',h:190},p),rng=makeRng(6);const checks=()=>{assert.deepEqual(Object.keys(c.p.gk).sort(),['buildUp','catch','clear','reflex']);assert(Object.values(c.p.gk).every(v=>v>=20&&v<=99));
 const r=parseSave(JSON.stringify({...emptySave(),careers:{eleven:c}}),{eleven:p});assert(!r.broken);assert.deepEqual(r.save.careers.eleven,c);};
 checks();for(let i=0;i<80&&c.hist.length<2;i++){const n=act(c,autoAction(c,p,rng),p);assert.notEqual(n,c);c=n;if(c.phase==='clutch')assert.equal(c.card.game.sides.slice(0,6).filter(x=>x==='off').length,1);}checks();assert(c.hist.length>=1);
});
