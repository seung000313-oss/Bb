'use strict';
const assert=require('node:assert/strict');
require(process.env.XI_CORE||'../sports/eleven/r17/core.js');
const E=SF11Core;
function sample(touch){
 const s=E.create({seed:29}),p=s.p[s.selected];s.restartGate=null;
 E.setStick(s,.08,0,false,false,false,false,touch);
 const low=s.held.x;
 E.setStick(s,1,0,false,false,false,false,touch);
 const start=p.x;let toTwo;
 for(let i=1;i<=30;i++){
  E.tick(s,E.dt);if(toTwo==null&&p.vx>=2)toTwo=i*E.dt*1000;
 }
 return {low,toTwo,travel:p.x-start};
}
const pc=sample(false),touch=sample(true);
console.log({pc,touch});
assert.equal(pc.low,0);
assert.equal(pc.toTwo,10*E.dt*1000);
if(!process.env.XI_CORE){assert(touch.low>0);assert(touch.toTwo<=75);assert(touch.travel>pc.travel)}
