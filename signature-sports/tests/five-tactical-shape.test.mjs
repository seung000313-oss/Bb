import test from 'node:test';
import assert from 'node:assert/strict';
import {fiveData,flat} from './helpers.mjs';
import {createPlay} from '../core/five/play.mjs';
import {tacticalState,tacticalOffense,tacticalDefense,tacticalCommand,tacticalDrive,tacticalHelp,defenseScheme} from '../core/five/tactics.mjs';
const T=fiveData().tuning;
const make=(n=5)=>createPlay({side:'off',scene:{off:[[0,7],[-5,7],[5,7],[-3,4],[3,4]].slice(0,n),moves:[],clock:24},off:Array.from({length:n},(_,k)=>({...flat(80,185+k*5),key:k})),def:Array.from({length:n},(_,k)=>({...flat(75),key:k})),team:true,seed:6,eff:{}},T);
const d=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
test('zone scheme occupies distinct court regions, with bounded shifts and no double help',()=>{
 for(const scheme of ['zone-23','zone-32'])for(const n of [3,5]){
  const s=make(n);s.defTactic={defense:scheme};assert.equal(defenseScheme(s),scheme);assert.equal(tacticalHelp(s),-1);
  for(const ball of [[0,7],[5,5],[-5,2],[1,2]]){
   Object.assign(s.off[0],{x:ball[0],y:ball[1]});s.t+=.5;
   const z=s.def.map((p,i)=>tacticalDefense(s,i,{x:p.x,y:p.y}));
   assert(z.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)));
   assert(z.some(p=>p.x<-1)&&z.some(p=>p.x>1));
   assert(z.filter(p=>d(p,s.off[0])<2).length<=2);
   for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)assert(d(z[i],z[j])>1,'duplicate defensive target');
  }
 }
});
test('formations support 5-out and 4-out without offball clustering',()=>{
 for(const offense of ['five-out','four-out','four-out-one-in']){
  const s=make();s.tactic={offense};const q=tacticalState(s);q.kind='isolation';q.phase='space';q.cut=-1;
  const targets=s.off.slice(1).map((p,i)=>tacticalOffense(s,i+1,p));
  assert(targets.some(p=>p.x<-3)&&targets.some(p=>p.x>3));
  q.kind='cut';const normal=s.off.slice(1).map((p,i)=>tacticalOffense(s,i+1,p));
  if(offense!=='five-out')assert(normal.some(p=>Math.abs(p.x)<2&&p.y<4));
  for(let i=0;i<4;i++)for(let j=i+1;j<4;j++)assert(d(targets[i],targets[j])>=1.5);
  if(offense==='five-out')assert(targets.every(p=>Math.abs(p.x)>3));
 }
});
test('explicit screen and drive commands have bounded duration and no repeated reset while held',()=>{
 const s=make();s.off[0].r.handle=99;s.off[0].r.finish=90;assert.equal(tacticalState(s).kind,'isolation');
 tacticalCommand(s,{screen:true});const q=tacticalState(s);assert.equal(q.kind,'pick');assert.equal(q.requested,true);
 s.t+=.4;tacticalCommand(s,{screen:true});assert.equal(tacticalState(s),q);
 tacticalCommand(s,{drive:true});const a=tacticalDrive(s);assert(a&&a.my<0&&Math.abs(Math.hypot(a.mx,a.my)-1)<1e-6);
 s.t+=1.25;assert.equal(tacticalDrive(s),null);
});

test('career scripted positioning remains unchanged until explicit screen or drive',()=>{
 const s=make();s.team=false;const fallback={x:2,y:3};assert.equal(tacticalState(s),null);assert.deepEqual(tacticalOffense(s,1,fallback),fallback);
 tacticalCommand(s,{screen:true});const q=tacticalState(s);assert(q&&q.requested&&q.kind==='pick');
 s.t+=5;assert.equal(tacticalState(s),null);assert.deepEqual(tacticalOffense(s,1,fallback),fallback);
 tacticalCommand(s,{drive:true});assert(tacticalDrive(s));s.t+=1.2;assert.equal(tacticalDrive(s),null);assert.equal(tacticalState(s),null);
});
