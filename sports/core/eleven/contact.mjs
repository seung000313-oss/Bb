// Physics-owned approximate arm and torso capsules. No random referee decision.
// World units are metres. Art can read armPose to match its rig to the collision geometry.
import {clamp,far,hyp} from './pitch.mjs';
import {isKeeper} from './keeper.mjs';
import {slidePhase} from './slide.mjs';
const add=(a,b)=>({x:a.x+b.x,y:a.y+b.y,z:a.z+b.z});
const sub=(a,b)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const mul=(v,k)=>({x:v.x*k,y:v.y*k,z:v.z*k});
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
const length=v=>Math.sqrt(dot(v,v));
const radius=.11; // ball radius, metres
const pulse=p=>Math.sin(Math.PI*clamp((p.action?.t??0)/Math.max(.001,p.action?.duration??1),0,1));
export function armPose(p,side){
 const H=(p.h||180)/100,F=p.dir||{x:0,y:-1},R={x:-F.y,y:F.x},kind=p.action?.kind;
 // Hands tucked in front of the groin or chest in a wall; running arms stay close to body.
 const tuck=kind==='wallGuard'||kind==='wallJump';
 const spread=kind==='armSpread',reach=kind==='armBlock'&&side===(p.action?.side||1);
 const support=kind==='tackle'&&p.slide>0;
 const extend=reach||spread?pulse(p):0;
 const lift=kind==='wallJump'?.24*pulse(p):0;
 let shoulder={x:p.x+R.x*side*.115*H,y:p.y+R.y*side*.115*H,z:.81*H+lift};
 let elbow=add(shoulder,{x:R.x*side*H*(tuck?-.045:.065+extend*.13)+F.x*H*(tuck?.09:.02+extend*.045),y:R.y*side*H*(tuck?-.045:.065+extend*.13)+F.y*H*(tuck?.09:.02+extend*.045),z:-H*(tuck?.13:.145-extend*.12)});
 let wrist=add(elbow,{x:R.x*side*H*(tuck?-.075:.025+extend*.14)+F.x*H*(tuck?.015:.04+extend*.09),y:R.y*side*H*(tuck?-.075:.025+extend*.14)+F.y*H*(tuck?.015:.04+extend*.09),z:-H*(tuck?.09:.10-extend*.1)});
 // An active deliberate extension is illegal; a balancing/support arm or tucked arm is natural.
 const slide=slidePhase(p);
 if(slide){
   // Natural bracing arm follows the low slide body; no invisible upright capsule
   // remains in the air. Heading is locked at slide initiation, matching the rig.
   const angle=p.action.heading??Math.atan2(F.y,F.x),fx=Math.cos(angle),fy=Math.sin(angle),rx=-fy,ry=fx,
    lead=side===(p.action.side||1),pt=(r,f,z)=>({x:p.x+H*(rx*r+fx*f),y:p.y+H*(ry*r+fy*f),z:H*z}),
    blend=(a,b)=>({x:a.x+(b.x-a.x)*slide,y:a.y+(b.y-a.y)*slide,z:a.z+(b.z-a.z)*slide});
   shoulder=blend(shoulder,pt(side*.105,-.18,.37));
   elbow=blend(elbow,pt(side*.19,lead?-.06:-.28,lead?.38:.21));
   wrist=blend(wrist,pt(side*(lead?.15:.20),lead?.03:-.34,lead?.45:.072));
 }
 return {shoulder,elbow,wrist,illegal:(reach||spread)&&extend>.28&&!support,deliberate:reach,radius:.055*H};
}
// Return closest distance of two finite segments, including time fraction along swept ball.
export function segmentContact(a,b,c,d){
 const u=sub(b,a),v=sub(d,c),w=sub(a,c),A=dot(u,u),B=dot(u,v),C=dot(v,v),D=dot(u,w),E=dot(v,w),den=A*C-B*B;
 let t=den>1e-10?clamp((B*E-C*D)/den,0,1):0;
 let k=C>1e-10?clamp((B*t+E)/C,0,1):0;
 t=A>1e-10?clamp((B*k-D)/A,0,1):0;
 const x=add(a,mul(u,t)),y=add(c,mul(v,k));return {d:length(sub(x,y)),t,point:x,axis:y};
}
function bodyHit(p,a,b){
 const H=(p.h||180)/100,lift=p.action?.kind==='wallJump'?.24*pulse(p):0;
 let u={x:p.x,y:p.y,z:(p.action?.kind==='wallJump'||p.action?.kind==='wallGuard'?.15:.38)*H+lift},v={x:p.x,y:p.y,z:.94*H+lift};const slide=slidePhase(p);if(slide){const angle=p.action.heading??Math.atan2(p.dir?.y??0,p.dir?.x??1);u={x:p.x,y:p.y,z:u.z+(H*.12-u.z)*slide};v.x-=Math.cos(angle)*H*.28*slide;v.y-=Math.sin(angle)*H*.28*slide;v.z+=(H*.48-v.z)*slide;}const hit=segmentContact(a,b,u,v);
 return hit.d<.135*H+radius?hit:null;
}
export function armContact(s,a,b){
 if(s.mode!=='match'||s.ball.owner>=0||Math.max(a.z,b.z)<.65||Math.min(a.z,b.z)>2.5)return null;
 let best=null;
 for(const p of s.p){
  if(p.dismissed||isKeeper(p)||p.id===s.ball.last&&s.ball.t<.25||p.armFlight===s.ball.flight)continue;
  if(Math.abs(b.x-p.x)>1.45||Math.abs(b.y-p.y)>1.45)continue;
  const body=bodyHit(p,a,b);for(const side of [-1,1]){
   const q=armPose(p,side);
   for(const [u,v] of [[q.shoulder,q.elbow],[q.elbow,q.wrist]]){
    const hit=segmentContact(a,b,u,v);
    if(hit.d>q.radius+radius)continue;
    // If torso is contacted at the same or earlier time, this is body contact, not handball.
    if(body&&body.t<=hit.t+.04)continue;
    if(!best||hit.t<best.t)best={...hit,by:p.id,side,illegal:q.illegal,deliberate:q.deliberate,kind:q.illegal?'handball':'naturalArm'};
   }
  }
 }
 return best;
}
export function wallContact(s,a,b){
 const wall=s.wall;if(!wall||wall.flight!==s.ball.flight||s.ball.kind!=='shot')return null;
 let best=null;for(const id of wall.ids){const p=s.p[id];if(!p||p.dismissed)continue;const hit=bodyHit(p,a,b);if(hit&&(!best||hit.t<best.t))best={...hit,by:id,kind:'wall'};}
 return best;
}
