// Rating-dependent response for actual gameplay; max velocity targets remain owned by each sport.
// The piecewise-log response has explicit talent-band jumps, not a linear interpolation over tiers.
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const finite=(v,f)=>Number.isFinite(v)?v:f;
export const MOTION_TIERS=Object.freeze([[70,.040],[80,.040],[85,.045],[90,.050],[95,.055]].map(Object.freeze));
const tier=(s)=>MOTION_TIERS.reduce((n,[at,bump])=>s>=at?n+bump:n,0);
export function statResponse(value){
 const s=clamp(finite(value,80),20,99);
 return clamp(1+.36*Math.log((42+s)/122)+tier(s)-tier(80),.65,1.28);
}
// Existing roster fields first; legacy files do not contain three separate movement columns.
// Mass is a dimensionless inertia proxy, NOT verified player weight (kg).
export function movementRatings(player,sport){
 const r=player.r||{},speed=finite(r.speed,80),isFive=sport==='five';
 const a=isFive?finite(r.acceleration,finite(r.accel,speed)):finite(r.acceleration,finite(r.accel,speed*.8+finite(r.dribble,80)*.2));
 const bal=isFive?finite(r.balance,finite(r.handle,80)*.55+finite(r.defense,80)*.25+finite(r.rebound,80)*.20):finite(r.balance,finite(r.dribble,80)*.65+finite(r.power,80)*.35);
 const phys=isFive?finite(r.physical,finite(r.rebound,80)*.6+finite(r.finish,80)*.4):finite(r.physical,finite(r.power,80));
 const h=clamp(finite(player.h,isFive?198:180),155,230),physical=clamp(phys,20,99);
 return {acceleration:clamp(a,20,99),balance:clamp(bal,20,99),physical,mass:clamp(1+((h-(isFive?198:180))/30)*.045+((physical-80)/30)*.025,.90,1.12)};
}
// Cache only derived response scalars in an external WeakMap; no save state or actor schema mutation.
const cache=new WeakMap();
function profile(p,sport){
 const r=p.r||{},old=cache.get(p);
 // These fields almost always stay unchanged throughout a match. Check the actual
 // scalars, not just object identity: a training/debug caller may mutate one in place.
 if(old&&old.sport===sport&&Object.is(old.height,p.h)&&Object.is(old.speed,r.speed)&&Object.is(old.acceleration,r.acceleration)&&Object.is(old.alt,r.accel)&&Object.is(old.balance,r.balance)&&Object.is(old.physical,r.physical)&&Object.is(old.handle,r.handle)&&Object.is(old.defense,r.defense)&&Object.is(old.rebound,r.rebound)&&Object.is(old.finish,r.finish)&&Object.is(old.dribble,r.dribble)&&Object.is(old.power,r.power))return old;
 const q=movementRatings(p,sport),acc=statResponse(q.acceleration)/q.mass,bal=statResponse(q.balance),next={sport,height:p.h,speed:r.speed,acceleration:r.acceleration,alt:r.accel,balance:r.balance,physical:r.physical,handle:r.handle,defense:r.defense,rebound:r.rebound,finish:r.finish,dribble:r.dribble,power:r.power,acc,brake:acc*(.94+.06*bal),turn:clamp(.043*(1.9-bal),.028,.062)};
 cache.set(p,next);return next;
}
export function motionResponse(player,tx,ty,base,sport){
 const q=profile(player,sport),vx=finite(player.vx,0),vy=finite(player.vy,0),speed=Math.hypot(vx,vy),target=Math.hypot(tx,ty);
 const dot=speed>.3&&target>.3?clamp((vx*tx+vy*ty)/(speed*target),-1,1):1;
 const braking=target<speed-.05||dot<0.1;
 // Curvature and inertia lower the attainable vector change smoothly (no direction snap).
 return base*(braking?q.brake:q.acc)*(1-(1-dot)*q.turn);
}
// Analytic constant-vector target integration. If target is reached within frame dt,
// integrate the remaining interval at target speed; no frame-dependent overshoot.
export function integrateMotion(player,tx,ty,base,dt,sport){
 const vx=finite(player.vx,0),vy=finite(player.vy,0),dx=tx-vx,dy=ty-vy,d=Math.hypot(dx,dy);
 if(!Number.isFinite(dt)||dt<=0)return {x:0,y:0};
 const rate=Math.max(.01,motionResponse(player,tx,ty,base,sport)),t=Math.min(dt,d/rate),f=d>1e-10?Math.min(1,rate*t/d):1;
 const nx=vx+dx*f,ny=vy+dy*f;player.vx=nx;player.vy=ny;
 return {x:(vx+nx)*.5*t+nx*(dt-t),y:(vy+ny)*.5*t+ny*(dt-t)};
}
