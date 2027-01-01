import test from 'node:test';
import assert from 'node:assert/strict';
import {createInput,fiveShotChord} from '../app/play/input.mjs';
import {dribbleFacing,dribbleBallPosition,dribbleCycle} from '../core/five/shot.mjs';
import {fiveTrackingPoint} from '../app/court/scene.mjs';
import {fiveScreenPose,actionPose} from '../app/play/action-pose.mjs';
import {newPose,movePose,buildRig} from '../app/court/people.mjs';
const T={court:{hoopY:1.6,length:28}},player={x:0,y:5,h:192,vx:0,vy:-3,id:0,key:9,dribbleT:0,dir:{x:0,y:-1},dribbleHand:1,r:{speed:80,defense:77,handle:80,rebound:81}};
test('dribble local hand rotates with forward direction, ballistic apex and floor stay bounded',()=>{
 const a={...player,dribbleT:.3}; const p=dribbleBallPosition(a,T.court),qr=dribbleBallPosition({...a,vx:3,vy:0},T.court);
 assert.equal(dribbleFacing(a,T.court),-Math.PI/2);
 assert.ok(p.x>a.x+.25&&p.y<a.y);assert.ok(qr.x>a.x&&qr.y>a.y+.25);
 const c=dribbleCycle(a),apex=dribbleCycle({...a,dribbleT:c.period*.5});
 assert.ok(Math.abs(apex.z-.51*1.92)<1e-8);
 assert.ok(Math.abs(dribbleCycle({...a,dribbleT:c.period}).z-.125)<1e-8);
 assert.equal(dribbleCycle({...a,dribbleT:c.period}).bounce,1);
 const dt=1/120;let prior=null;
 for(let k=0;k<240;k++){const q=dribbleBallPosition({...a,dribbleT:k*dt},T.court);assert(q.z>=.125&&q.z<=.98);if(prior)assert(Math.abs(q.z-prior.z)<.045);prior=q;}
});
test('cross and spin ball follow their local body paths without jump to opposite hand at the exit',()=>{
 for(const kind of ['cross','spin','stepback']){
 const a={...player,dribbleHand:1};let prev=null;
 for(let i=0;i<=60;i++){const f=i/60, q=dribbleBallPosition({...a,dribbleT:f*.48,action:{kind,side:1,fromHand:-1,t:f*.48,duration:.48}},T.court);
  if(prev)assert(Math.hypot(q.x-prev.x,q.y-prev.y,q.z-prev.z)<.10,kind);prev=q;
 }
 const final=dribbleBallPosition({...a,dribbleT:.48},T.court);
 assert.ok(Math.hypot(final.x-prev.x,final.y-prev.y,final.z-prev.z)<1e-7,kind);
 }
});
test('camera focus remains at grounded ball-handler through dribble and reflects court correctly; follows actual ball in flight',()=>{
 const s={phase:'live',holder:0,off:[player],T,fullCourt:true,attackTeam:1};
 const one=fiveTrackingPoint(s,{x:-3,y:1,z:.125}),two=fiveTrackingPoint(s,{x:3,y:7,z:1});
 assert.deepEqual(one,two);assert.equal(one.y,23);assert.equal(one.vy,3);
 s.phase='flight';assert.deepEqual(fiveTrackingPoint(s,{x:3,y:7,z:1}).y,21);
});
test('legal screen pose keeps both feet grounded, elbows in body cylinder; dribble transfer ends before exit stride',()=>{
 const a={...player,vx:0,vy:0},p=newPose(a,'five'),w={ang:0,...fiveScreenPose('set')};
 assert.equal(fiveScreenPose('approach'),null);
 for(let i=0;i<60;i++)movePose(p,a,w,1/60);
 const rig=buildRig(a,p,1,{sport:'five'});assert.ok(rig.legs.every(x=>x.planted&&x.foot[2]<.09));
 assert.ok(rig.arms.every(x=>Math.hypot(x.t[0]-a.x,x.t[1]-a.y)<.35),JSON.stringify(rig.arms));
 const early=actionPose({...a,action:{kind:'cross',side:1,t:.2,duration:.6}},'five',{ang:0});
 const late=actionPose({...a,action:{kind:'cross',side:1,t:.49,duration:.6}},'five',{ang:0});
 assert.equal(early.plantSide,-1);assert.equal(late.plantSide,0);assert(early.weightShift<0&&late.weightShift>0);
});
const noop=()=>{},listeners=new Map(),doc=new Map();
const makeControl=()=>{const ev=new Map(),cl=new Set();return {dataset:{},offsetWidth:30,addEventListener:(k,f)=>ev.set(k,f),classList:{add:(...a)=>a.forEach(x=>cl.add(x)),remove:(...a)=>a.forEach(x=>cl.delete(x)),contains:k=>cl.has(k)},setPointerCapture:noop,emit:(k,e={})=>ev.get(k)?.({button:0,clientX:0,clientY:0,pointerId:1,timeStamp:0,preventDefault:noop,...e})}};
const stage=makeControl(),buttons=Object.fromEntries(['a','b','c','d','e','f'].map(k=>[k,makeControl()]));
const pad={querySelector:x=>buttons[x.match(/data-pad=(.)/)?.[1]],querySelectorAll:()=>Object.values(buttons)};
globalThis.document={body:{dataset:{sport:'five',play:'def-live'}},addEventListener:(k,f)=>doc.set(k,f)};globalThis.addEventListener=(k,f)=>listeners.set(k,f);
const input=createInput(stage,pad,noop);input.live=true;
const down=(code,extra={})=>listeners.get('keydown')({code,preventDefault:noop,...extra});
const up=code=>listeners.get('keyup')({code});
const reset=(mode)=>{document.body.dataset.play=mode;input.clear();input.live=true;};
test('defense switch on S, numeric 1–5 and mobile d, no movement collision or repeated pulses',()=>{
 reset('def-live');down('KeyS');let i=input.take();assert(i.switch);assert.equal(i.my,0);assert.equal(input.take().switch,undefined);down('KeyS',{repeat:true});assert(!input.take().switch);up('KeyS');
 for(let n=1;n<=5;n++){down('Digit'+n);assert.equal(input.take().switchTo,n-1);assert.equal(input.take().switchTo,undefined);up('Digit'+n);}
 down('ArrowDown');assert.equal(input.take().my,1);up('ArrowDown');
 buttons.d.emit('pointerdown');assert(input.take().switch);assert.equal(input.take().switch,undefined);buttons.d.emit('pointerup');
 buttons.d.emit('pointerdown');buttons.d.emit('pointercancel');assert(!input.take().switch);
 reset('off-live');down('KeyS');assert.equal(input.take().my,1);up('KeyS');
});
test('touch swipe stepback chord selects fadeaway before move pointer release, and consumes only the move pointer',()=>{
 reset('off-live');buttons.b.emit('pointerdown',{pointerId:7});buttons.b.emit('pointermove',{pointerId:7,clientY:30});buttons.a.emit('pointerdown',{pointerId:8});
 let i=input.take();assert.equal(i.shotStyle,'fadeaway');assert(i.a);assert(!i.b);
 buttons.b.emit('pointerup',{pointerId:7,clientY:30});assert(!input.take().b);
 buttons.a.emit('pointerup',{pointerId:8});input.take();
 // New simultaneous chord with no stepback gesture does not reuse old choice.
 buttons.b.emit('pointerdown',{pointerId:7});buttons.a.emit('pointerdown',{pointerId:8});assert.equal(input.take().shotStyle,'pullup');
 buttons.b.emit('pointerup',{pointerId:7});buttons.a.emit('pointerup',{pointerId:8});
 assert.equal(fiveShotChord({recent:'stepback',elapsed:340}),null);
});
test('screen & drive commands cannot leak across possession changes or cancel, and preserve independent pointer channels',()=>{
 reset('off-live');buttons.e.emit('pointerdown',{pointerId:11});buttons.f.emit('pointerdown',{pointerId:12});let i=input.take();assert(i.screen&&i.drive);assert(!input.take().screen);
 buttons.e.emit('pointerup',{pointerId:11});buttons.f.emit('pointerup',{pointerId:12});
 reset('off-live');buttons.e.emit('pointerdown');document.body.dataset.play='def-live';assert(!input.take().screen);buttons.e.emit('pointerup');
 reset('off-live');buttons.f.emit('pointerdown');buttons.f.emit('pointercancel');assert(!input.take().drive);
});
