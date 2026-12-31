import test from 'node:test';
import assert from 'node:assert/strict';
import {fiveData,flat} from './helpers.mjs';
import {createPlay,step,me,switchDefense} from '../core/five/play.mjs';
const T=fiveData().tuning;
const make=(team=true)=>createPlay({side:'def',scene:{off:[[0,7],[-5,7],[5,7],[-3,4],[3,4]],moves:[],clock:24},off:Array.from({length:5},(_,k)=>({...flat(80,185+k*5),key:k})),def:Array.from({length:5},(_,k)=>({...flat(75),key:k+10})),team,seed:6,eff:{}},T);
test('switch selects stable defender key, preserves lineup, and held key does not repeat',()=>{
 const s=make(),keys=s.def.map(d=>d.key), initial=s.def.map(d=>[d.x,d.y]);
 assert.equal(me(s),s.def[0]);assert(switchDefense(s,{switchTo:3}));assert.equal(me(s),s.def[3]);
 assert.deepEqual(s.def.map(d=>d.key),keys);assert.deepEqual(s.def.map(d=>[d.x,d.y]),initial);
 switchDefense(s,{switch:true});const chosen=me(s);assert.notEqual(chosen.key,13);assert(!switchDefense(s,{switch:true}));assert.equal(me(s),chosen);
 switchDefense(s,{});assert(switchDefense(s,{switch:true}));assert.notEqual(me(s),chosen);
 // The engine reorders matchup slots upon pass; selected key stays the same.
 const key=me(s).key;[s.def[0],s.def[4]]=[s.def[4],s.def[0]];assert.equal(me(s).key,key);
});
test('manual selected defender moves/jumps while primary defender keeps AI matchup',()=>{
 const s=make();const d=s.def[3],primary=s.def[0];switchDefense(s,{switchTo:3});const px=primary.x,py=primary.y,dx=d.x;
 for(let i=0;i<18;i++) step(s,{mx:1,my:0,jump:i===0,steal:false,guard:false});
 assert.equal(me(s),d);assert(d.x>dx);assert(d.jump>=0);assert(Math.hypot(primary.x-px,primary.y-py)>.01);
});
test('steal from a switched defender credits actual defender key, not default matchup',()=>{
 const s=make();switchDefense(s,{switchTo:2});const d=me(s);Object.assign(d,{x:s.off[0].x+.6,y:s.off[0].y});s.rng.chance=()=>true;
 step(s,{steal:true,mx:0,my:0});assert.equal(s.out.kind,'steal');assert.equal(s.out.stop,d.key);
});
test('career controlled player remains locked',()=>{
 const s=make(false);assert(!switchDefense(s,{switchTo:4}));assert(!switchDefense(s,{switch:true}));assert.equal(me(s),s.def[0]);
});
import {tacticalDefense} from '../core/five/tactics.mjs';
import {botInput,BOTS,newMind} from '../core/five/bot.mjs';
import {makeRng} from '../core/rng.mjs';
test('auto-play steers selected defender toward tactical zone, not toward ballhandler',()=>{
 const s=make();s.defTactic={defense:'zone-23'};switchDefense(s,{switchTo:4});const d=me(s);Object.assign(s.off[0],{x:-5,y:3});
 const target=tacticalDefense(s,d.id,d),v={x:target.x-d.x,y:target.y-d.y};
 const input=botInput(s,BOTS.normal,makeRng(8),newMind(),1/60);
 assert(v.x*input.mx+v.y*input.my>0);
 // With the ball far away, zone motion should not blindly follow the handler.
 const b={x:s.off[0].x-d.x,y:s.off[0].y-d.y};assert(v.x*b.x+v.y*b.y<0||Math.abs(v.x*b.y-v.y*b.x)>1);
});
