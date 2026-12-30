import test from 'node:test';import assert from 'node:assert/strict';
import {createInput,elevenKeyboardLayout,ELEVEN_KEYBOARD_KEY} from '../app/play/input.mjs';
import {createMatch,step} from '../core/eleven/match.mjs';
import {elevenData,side11} from './helpers.mjs';
const listeners=new Map(); const doc=new Map();
const noop=()=>{};const control={classList:{add:noop,remove:noop,contains:()=>false},dataset:{},addEventListener:noop};
const pad={querySelector:()=>control,querySelectorAll:()=>[control]};
globalThis.document={body:{dataset:{sport:'eleven',play:'off-live'}},addEventListener:(k,f)=>doc.set(k,f)};
globalThis.addEventListener=(k,f)=>listeners.set(k,f);
let config=null;globalThis.localStorage={getItem:k=>k===ELEVEN_KEYBOARD_KEY?config:null};
const input=createInput(control,pad,()=>{});input.live=true;
const down=(code,extra={})=>listeners.get('keydown')({code,preventDefault:noop,...extra});
const up=code=>listeners.get('keyup')({code});
function reset(phase='off-live',layout=null,sport='eleven'){input.clear();config=layout;document.body.dataset.play=phase;document.body.dataset.sport=sport;input.live=true;}
test('fresh FIFA basic attack uses arrows, S, W, A, D, E and distinct styles',()=>{
 reset();assert.equal(elevenKeyboardLayout(),'fifa-basic');down('ArrowRight');assert.equal(input.take().mx,1);up('ArrowRight');
 for(const [k,s] of [['KeyS','ground'],['KeyW','through'],['KeyA','cross']]){down(k);assert.equal(input.take().passStyle,s);assert.equal(input.take().b,false);up(k);}
 down('KeyQ');down('KeyW');assert.equal(input.take().passStyle,'lobThrough');up('KeyW');up('KeyQ');
 down('KeyZ');down('KeyD');assert.equal(input.take().shotStyle,'finesse');assert.equal(input.take().a,true);up('KeyD');up('KeyZ');assert.equal(input.take().a,false);
 down('KeyE');assert(input.take().sprint);up('KeyE');assert(!input.take().sprint);
 down('ShiftLeft');down('ArrowUp');assert(input.take().c);up('ArrowUp');up('ShiftLeft');
 down('ControlLeft');down('ArrowRight',{ctrlKey:true});assert.equal(input.take().skill,'knockon');up('ArrowRight');up('ControlLeft');
});
test('FIFA basic and strategic defense are separated; one-shot keys and hold release',()=>{
 for(const [layout,sw,press,help] of [['fifa-basic','KeyS','KeyD','KeyQ'],['fifa-strategic','KeyQ','KeyS','KeyZ']]){
 reset('def-live',layout);down(sw);assert(input.take().switch);down(sw,{repeat:true});assert(!input.take().switch);up(sw);
 down(press);assert(input.take().cHeld);up(press);assert(!input.take().cHeld);
 down(help);assert(input.take().helpPress);up(help);assert(!input.take().helpPress);
 down('KeyA');assert(input.take().a);assert(!input.take().a);up('KeyA');
 down('KeyW');assert(input.take().keeperRush);up('KeyW');assert(!input.take().keeperRush);
 down('KeyC');assert(input.take().jockey);up('KeyC');
 down('ShiftLeft');down('ArrowLeft');assert(input.take().switchDir);up('ShiftLeft');up('ArrowLeft');
 }
});
test('existing Eleven classic and Five mappings, paused and editable input remain functional',()=>{
 reset('off-live','classic');down('Space');assert(input.take().a);up('Space');assert(!input.take().a);down('KeyX');assert(input.take().b);up('KeyX');
 reset('off-live','fifa-basic','five');down('KeyW');assert.equal(input.take().my,-1);up('KeyW');down('ShiftLeft');assert(input.take().sprint);up('ShiftLeft');
 reset();down('KeyD',{target:{matches:()=>true}});assert(!input.take().a);input.live=false;down('KeyD');assert(!input.take().a);input.live=true;
 reset();down('KeyD');doc.get('focusin')({target:{matches:()=>true}});assert(!input.take().a);
});
const data=elevenData(),T=data.tuning,lv=T.levels.normal;
function game(){const s=createMatch({squads:[side11(78),side11(78)],levels:[lv,lv],clock:60,seed:85},T);s.set=null;s.me=9;s.tick=10000;for(const p of s.p){p.x=p.team?20:-20;p.y=70+p.slot; p.go={x:p.x,y:p.y,v:0};}
 const p=s.p[s.me];Object.assign(p,{x:0,y:60,dir:{x:0,y:-1}});Object.assign(s.p[8],{x:0,y:49});Object.assign(s.ball,{owner:9,last:9,x:0,y:60,kind:'held'});return s;}
function feed(){const i=input.take();return {...i,to:-1,sw:i.switch};}
test('real match engine accepts keyboard ground pass and modifier finesse shot',()=>{
 reset();let s=game();down('ArrowUp');down('KeyS');step(s,feed());assert.equal(s.stat[0].pass,1);assert.equal(s.ball.air,false);up('ArrowUp');up('KeyS');
 reset();s=game();down('KeyZ');down('KeyD');step(s,feed());assert.equal(s.charge?.style,'finesse');up('KeyD');up('KeyZ');step(s,feed());assert.equal(s.stat[0].shots,1);
});
test('real match engine receives manual switch, keeper rush and teammate help; no forced motion on release',()=>{
 reset('def-live');const s=game();Object.assign(s.p[20],{x:0,y:65});Object.assign(s.ball,{owner:20,last:20,x:0,y:65});s.mind.t=999;
 down('KeyS');step(s,feed());assert(s.events.some(e=>e.type==='switch'));up('KeyS');
 down('KeyW');down('KeyQ');step(s,feed());assert.equal(s.p[0].go.role,'manual-rush');assert(s.p.some(p=>p.go.role==='manual-help'));up('KeyW');up('KeyQ');step(s,feed());assert(!s.p.some(p=>['manual-rush','manual-help'].includes(p.go.role)));
});
