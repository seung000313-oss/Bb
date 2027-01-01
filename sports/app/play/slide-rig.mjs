// Football-only, rendering-only leg-first slide, adapted from Signature Nine's
// SLIDE (figure-four) pose. Keep game root, collision, tackle verdict unchanged.
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const mix=(a,b,t)=>a+(b-a)*t;
const mixV=(a,b,t)=>a.map((n,i)=>mix(n,b[i],t));
function capReach(from,to,len){
 const d=Math.hypot(...to.map((v,i)=>v-from[i]));
 return d>len?mixV(from,to,len/d):to;
}
function floor(p,height){return[p[0],p[1],Math.max(height,p[2])];}
/** Same joints feed Canvas and GPU meshes. The slide retains bone lengths via the
 * renderer's existing two-bone solver; the back leg folds laterally, not beneath the turf.
 */
export function applySlideRig(actor,pose,rig,bend){
 const k=clamp(pose.slideBlend||0,0,1);if(k<1e-5)return rig;
 const {H,F,R,at:baseAt,hipZ,lean,sh}=rig,lead=pose.slideLead<0?-1:1;
 const world=(r,f,z)=>[actor.x+R[0]*r+F[0]*f,actor.y+R[1]*r+F[1]*f,z];
 // Nine hips at .12H, torso reclines 45 degrees around the hips instead of heels.
 const c=Math.SQRT1_2,si=Math.SQRT1_2;
 const recline=(r,f,z)=>{
  const dz=z-hipZ;
  return world(r,f*c-dz*si,.12*H+f*si+dz*c);
 };
 const at=(r,f,z)=>mixV(baseAt(r,f,z),recline(r,f,z),k);
 const legs=rig.legs.map((leg,i)=>{
  const side=i?1:-1,isLead=side===lead;
  const hip=at(side*.05*H,0,hipZ);
  // Leading heel almost straight; trailing heel drawn toward hips with knee to the side.
  const end=world((isLead?side*.07:side*.095)*H,(isLead?.478:-.052)*H,.037*H);
  let foot=capReach(hip,mixV(leg.foot,end,k),.485*H);
  foot=floor(foot,.029*H);
  // Bend the folded thigh outward/forward horizontally; lead knee stays slightly raised.
  const pole0=[F[0],F[1],.1], desiredKnee=world(side*(isLead?.060:.230)*H,(isLead?.238:.153)*H,(isLead?.105:.055)*H);
  // The perpendicular is derived from the desired knee, not a generic vertical bend,
  // so the folded knee hugs the turf at full extension.
  const slideHip=world(side*.05*H,0,.12*H),mid=slideHip.map((v,j)=>(v+end[j])/2),
   raw=desiredKnee.map((v,j)=>v-mid[j]),m=Math.hypot(...raw)||1,pole1=raw.map(v=>v/m);
  let knee=bend(hip,foot,.245*H,mixV(pole0,pole1,k));knee=floor(knee,.050*H);
  const toe=[foot[0]+F[0]*.085*H,foot[1]+F[1]*.085*H,Math.max(.018*H,foot[2]+mix(-.012,isLead?.010:-.012,k)*H)];
  return{...leg,hip,knee,foot,toe,planted:k<.1&&leg.planted};
 });
 const arms=rig.arms.map((arm,i)=>{
  const side=i?1:-1,isLead=side===lead;
  const S=at(side*.105*H,lean,sh);
  // Back hand braces near the turf; free arm balances in front, elbows flexed.
  const end=world(side*(isLead?.15:.20)*H,(isLead?.03:-.34)*H,(isLead?.45:.072)*H);
  const t=capReach(S,mixV(arm.t,end,k),.345*H);
  const pole=[R[0]*side*.70-F[0]*.5,R[1]*side*.70-F[1]*.5,-.35];
  return{...arm,S,t,elbow:floor(bend(S,t,.175*H,pole),.048*H)};
 });
 const headAt=mixV(rig.headAt,recline(0,lean+.02*H,rig.headAt[2]-(pose.lift||0)),k);
 return {...rig,at,legs,arms,headAt};
}
