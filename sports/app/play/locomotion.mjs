// Procedural motion-library matching. This is a read-only visual gait controller,
// not imported mocap and never a source of simulation movement.
import {movementRatings,statResponse} from '../../core/locomotion.mjs';
const TAU=Math.PI*2,clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),lerp=(a,b,k)=>a+(b-a)*k;
const normAngle=x=>Math.atan2(Math.sin(x),Math.cos(x));
// Features: expected speed (m/s), forward/backward/lateral bias, decel and turn.
// Pose parameters are normalized to actor height; blending keeps transitions continuous.
export const MOTIONS=Object.freeze([
 {id:'idle',speed:0,forward:0,side:0,brake:0,turn:0,stride:.10,duty:1,lift:.002,bob:.003,lean:0,crouch:0,arm:.015,wide:.04},
 {id:'walk',speed:1.55,forward:1,side:0,brake:0,turn:0,stride:.60,duty:.66,lift:.045,bob:.013,lean:.01,crouch:.025,arm:.095,wide:.07},
 {id:'jog',speed:3.75,forward:1,side:0,brake:0,turn:0,stride:.89,duty:.55,lift:.085,bob:.019,lean:.035,crouch:.045,arm:.14,wide:.075},
 {id:'sprint',speed:7.2,forward:1,side:0,brake:0,turn:0,stride:1.22,duty:.43,lift:.14,bob:.031,lean:.105,crouch:.075,arm:.20,wide:.075},
 {id:'stop',speed:1.9,forward:.8,side:.2,brake:1,turn:.2,stride:.47,duty:.80,lift:.03,bob:.009,lean:-.09,crouch:.12,arm:.04,wide:.115},
 {id:'plant',speed:.65,forward:.15,side:.4,brake:.7,turn:.85,stride:.30,duty:.87,lift:.02,bob:.005,lean:-.025,crouch:.14,arm:.06,wide:.15},
 {id:'pivot',speed:1.25,forward:.1,side:.6,brake:.2,turn:1,stride:.40,duty:.80,lift:.042,bob:.008,lean:.01,crouch:.095,arm:.08,wide:.125},
 {id:'cut',speed:3.6,forward:.55,side:.7,brake:.45,turn:.85,stride:.72,duty:.63,lift:.07,bob:.017,lean:.055,crouch:.115,arm:.13,wide:.13},
 {id:'backpedal',speed:2.8,forward:-1,side:.1,brake:.05,turn:.2,stride:.59,duty:.69,lift:.047,bob:.012,lean:-.035,crouch:.095,arm:.085,wide:.09},
 {id:'shuffle',speed:2.8,forward:.05,side:1,brake:.10,turn:.25,stride:.58,duty:.72,lift:.035,bob:.008,lean:.01,crouch:.125,arm:.065,wide:.15},
]);
const fields=['stride','duty','lift','bob','lean','crouch','arm','wide'];
export function physicalVisual(a,sport='five'){
 const r=movementRatings(a,sport),height=clamp((a.h||188)/190,.78,1.24);
 return {mass:r.mass,balance:r.balance/100,height,accel:statResponse(r.acceleration),power:r.physical/100,sport};
}
export function newLocomotion(a,sport='five'){
 return {sport,mode:'idle',weights:[1,...MOTIONS.slice(1).map(()=>0)],phase:0,speed:0,forward:0,lateral:0,turn:0,brake:0,load:0,shift:0,anticipation:0,follow:0,tick:0,lastVx:a.vx||0,lastVy:a.vy||0,lastHeading:Math.atan2(a.dir?.y??0,a.dir?.x??1),...Object.fromEntries(fields.map(k=>[k,MOTIONS[0][k]])),phys:physicalVisual(a,sport)};
}
export function updateLocomotion(L,a,want,dt,travel,heading){
 if(!(dt>0))return L;
 const d=clamp(dt,1/240,.075),k=r=>1-Math.exp(-d*r),v=Math.hypot(a.vx||0,a.vy||0),prev=Math.hypot(L.lastVx,L.lastVy),dir=v>.12?Math.atan2(a.vy||0,a.vx||0):L.lastHeading;
 const vx=a.vx||0,vy=a.vy||0,rel=normAngle(dir-heading),forward=v>.16?Math.cos(rel):0,side=v>.16?Math.sin(rel):0,
  rawTurn=clamp((v>.16?normAngle(dir-L.lastHeading)/Math.max(.016,d)/5:normAngle(want.ang-heading)/.85),-1,1),rawBrake=clamp((prev-v)/Math.max(.016,d)/7,0,1),rawAccel=clamp((v-prev)/Math.max(.016,d)/8,-1,1);
 L.turn=lerp(L.turn,rawTurn,k(11));L.brake=lerp(L.brake,rawBrake,k(12));L.forward=lerp(L.forward,forward,k(13));L.lateral=lerp(L.lateral,side,k(13));L.speed=lerp(L.speed,v,k(12));L.phys=physicalVisual(a,L.sport);
 const f=L.forward,s=Math.abs(L.lateral),turn=Math.abs(L.turn),brake=L.brake;
 const sportSpeed=L.sport==='eleven'?1.10:1.0,action=!!a.action&&['kick','jumper','layup','dunk','freeThrow','ftAim','tipJump','tipTap','block','rebound','gkCatch','gkPunch','gkThrow','gkRoll','wallGuard','wallJump'].includes(a.action.kind);
 let best=Infinity,winner=0;
 for(let i=0;i<MOTIONS.length;i++){
   const m=MOTIONS[i],speed=m.speed*sportSpeed;
   // Velocity, angular/contact features and transition continuity all influence selection.
   let score=((v-speed)/Math.max(1.6,speed*.55))**2+(.75*Math.abs(f-m.forward)+.95*Math.abs(s-m.side))*Math.min(1,v/.9)+1.9*(brake-m.brake)**2+1.15*(turn-m.turn)**2;
   if(m.id===L.mode)score-=.19;
   if(v<.16&&m.id==='idle'&&turn<.35)score-=1.3;
   if(v>.35&&m.id==='idle')score+=1.1;
   if(m.id==='stop'&&brake>.35)score-=.45;
   if(m.id==='plant'&&turn>.55&&v<2)score-=.35;
   if(m.id==='cut'&&turn>.4&&v>2)score-=.5;
   if(action&&v<1.3&&['idle','plant'].includes(m.id))score-=.22;
   if(score<best){best=score;winner=i;}
 }
 L.mode=MOTIONS[winner].id;
 const blend=clamp(k(10.5/L.phys.mass),.015,1);
 for(let i=0;i<L.weights.length;i++)L.weights[i]=lerp(L.weights[i],i===winner?1:0,blend);
 for(const key of fields)L[key]=MOTIONS.reduce((n,m,i)=>n+m[key]*L.weights[i],0);
 // Phase progresses by actual root displacement, never wall-clock motion at rest.
 // The pose library's stride scales with athlete height and physical capacity.
 const stride=Math.max(.35,L.stride*(a.h||188)/100*(.94+.13*L.phys.accel));
 if(v>.08&&travel>0)L.phase+=Math.min(travel,v*d*1.6)/stride*TAU;
 const shift=clamp(L.turn*(.52+.40*L.phys.mass)*(1.18-.35*L.phys.balance)+L.lateral*.18,-1,1);
 L.shift=lerp(L.shift,shift,k(9/L.phys.mass));
 L.load=lerp(L.load,rawAccel*L.phys.mass,k(10));L.anticipation=lerp(L.anticipation,clamp((want.anticipation||0)+Math.max(0,-rawAccel)*.35,0,1),k(14));L.follow=lerp(L.follow,want.followThrough||0,k(8/L.phys.mass));
 L.dt=d;L.lastVx=vx;L.lastVy=vy;if(v>.18)L.lastHeading=dir;L.tick++;
 return L;
}
export function gaitFoot(L,side){
 const cycle=((L.phase/TAU+(side===1?.5:0))%1+1)%1,duty=clamp(L.duty,.38,1);
 const stance=cycle<duty,sw=stance?0:clamp((cycle-duty)/Math.max(.05,1-duty),0,1),st=clamp(cycle/Math.max(.05,duty),0,1);
 const smooth=sw*sw*(3-2*sw),path=stance?1-2*st:-1+2*smooth;
 return {stance,path,lift:stance?0:Math.sin(Math.PI*sw)*L.lift};
}
export function motionDebug(g,o){
 if(typeof location==='undefined'||!location.search.includes('debug')||!g.canvas?.dataset||!o?.loc)return;
 const d=g.canvas.dataset,L=o.loc;d.motionMode=L.mode;d.motionForward=L.forward.toFixed(3);d.motionLateral=L.lateral.toFixed(3);d.motionShift=L.shift.toFixed(3);d.motionPhase=L.phase.toFixed(3);d.motionPlant=o.plant.map(p=>p.on?'1':'0').join('');d.motionWeight=L.weights.map(v=>v.toFixed(3)).join(',');d.motionActionBlend=o.supportBlend.toFixed(3);
}
