/* Nine ground path: distance in m, time in s. Arcade surface coefficients, not a park sensor calibration. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.NineGround=api;})(globalThis,function(){
'use strict';
const clamp=(x,l,h)=>Math.max(l,Math.min(h,x)), dt=1/60, deg=Math.PI/180, g=9.80665;
// Stat mechanics: role-neutral 70, bounded influence; no trait predicates here.
const statDelta=x=>clamp((Number.isFinite(x)?x:70)-70,-70,29);
const accelRamp=x=>clamp(.45-statDelta(x)*.005,.28,.78);
function travel(t,v,r=.45){t=Math.max(0,t);return t<r?v*t*t/(2*r):v*(t-r/2)}
function travelTime(d,v,r=.45){d=Math.max(0,d);v=Math.max(.1,v);return d<=v*r/2?Math.sqrt(2*d*r/v):d/v+r/2}
const reaction=(base,stat)=>clamp(base-statDelta(stat)*.003,.08,.85);
const coverage=stat=>clamp(1+statDelta(stat)*.0035,.77,1.119);
const catchFactor=stat=>clamp(1-statDelta(stat)*.012,.59,1.78);
const armVelocity=(base,stat)=>clamp(base*(1+statDelta(stat)*.006),Math.max(10,base*.70),Math.max(10,base*1.204));
// Horizontal range-dependent travel: increasing flight time with distance; direct and relay are timed identically by adjudication and animation.
function throwFlight(d,base=30,stat=70){d=Math.max(0,d);const v=armVelocity(base,stat);return d/v*(1+Math.max(0,d-25)*.0045)+Math.min(d,1)*.064*Math.max(0,1-d/6)**2}
const directRange=stat=>clamp(55+statDelta(stat)*.40,32,69);
const tempoFatigue=stat=>clamp(1-statDelta(stat)*.0035,.88,1.23);
const mentalFactor=(stat,pressure)=>pressure?clamp(1-statDelta(stat)*.004,.86,1.26):1;
const pickoffFactor=stat=>clamp(1+statDelta(stat)*.008,.48,1.27);
const modes={normal:{e:.47,u:.92,mu:.095,spin:.0},weak:{e:.29,u:.64,mu:.268,spin:.68},bunt:{e:.24,u:.72,mu:.20,spin:1.24},bad:{e:.63,u:.72,mu:.214,spin:2.8}};
function track({angle=0,speed=22,vertical=-1,height=.82,mode='normal',fenceAt,wallBounce=.46}={}){
 const p=modes[mode]||modes.normal,S=[];
 const a=angle*deg,s=Math.sin(a),c=Math.cos(a),sign=angle>=0?1:-1;
 let d=0,y=height,l=0,vx=speed,vy=vertical,side=0,t=0,hops=0,wall=false,grounded=false,wallContact=null;
 const xy=()=>[s*d+c*l,c*d-s*l];
 const limit=mode==='normal'?1200:540;
 for(let i=0;i<=limit;i++){
  const [x,z]=xy();S.push([t,x,y,z]);if(i===limit)break;
  if(!grounded){
   vx*=Math.exp(-(.09+Math.abs(vx)*.007)*dt);side*=Math.exp(-.50*dt);
   y+=vy*dt-.5*g*dt*dt;vy-=g*dt;
   if(y<=0){y=0;vy=-vy*p.e*(mode==='bad'?(hops%2?.76:1.08):1);// Ease the last shallow skip into rolling friction instead of another full impact.
    const grazing=clamp((.86-vy)/.86,0,1);
    vx*=p.u+(1-p.u)*grazing*.65;
    side+=sign*p.spin*(hops%2?-.48:1)*Math.pow(.53,hops++);if(vy<.63){vy=0;grounded=true;}}
  }else{
   const sign=Math.sign(vx),mix=clamp((d-27)/15,0,1),surface=mode==='normal'?1+.10*mix*mix*(3-2*mix):1,
     v=Math.max(0,Math.abs(vx)-(p.mu*g*surface+Math.abs(vx)*(mode==='normal'?.10:.14))*dt);vx=sign*v;side*=Math.exp(-1.8*dt);
  }
  d=Math.max(0,d+vx*dt);l+=side*dt;
  const lim=Math.tan(Math.max(.65,44.8-Math.abs(angle))*deg)*d;l=clamp(l,-lim,lim);
  if(fenceAt){
   const [xx,zz]=xy(),az=Math.atan2(xx,zz)/deg,r=Math.hypot(xx,zz),fr=fenceAt(az);
   if(!wall&&r>=fr-.35&&vx>0){const cap=Math.max(1,fr-.37)/r;d*=cap;l*=cap;vx=-vx*wallBounce;side*=.47;vy*=.64;wall=true;wallContact=[t,az,Math.max(0,y)];}
  }
  t+=dt;
  if(grounded&&Math.abs(vx)<.10&&Math.abs(side)<.10){const [x,z]=xy();S.push([t,x,0,z]);break;}
 }
 return {frames:S,wall,wallContact};
}
function at(S,t){
 if(!S.length)return[0,0,0];
 const end=S.length-1;
 if(t<=0)return S[0].slice(1);
 if(t>=S[end][0])return S[end].slice(1);
 const j=Math.min(end-1,Math.max(0,Math.floor(t/dt+1e-7))),a=S[j],b=S[j+1];
 const u=clamp((t-a[0])/(b[0]-a[0]),0,1);
 return [a[1]+(b[1]-a[1])*u,a[2]+(b[2]-a[2])*u,a[3]+(b[3]-a[3])*u];
}
function pickup(S,defs){
 if(!S.length)return null;
 const end=S[S.length-1];let best=null;
 for(const f of defs){
  const move=(x,z)=>Math.hypot(f.x-x,f.z-z)*(f.pathScale??1),r=f.ramp??.45,reach=f.reach??.45;
  let q=null;
  for(const a of S){
   if(best&&a[0]>=best.t)break;
   if(a[0]>=f.reaction&&a[2]<=1.25&&move(a[1],a[3])<=travel(a[0]-f.reaction,f.speed,r)+reach){q=a;break;}
  }
  if(!q){const t=Math.max(end[0],f.reaction+travelTime(Math.max(0,move(end[1],end[3])-reach),f.speed,r));
   q=[t,end[1],0,end[3]];}
  if(!best||q[0]<best.t)best={k:f.k,t:q[0],land:[q[1],0,q[3]],pocketY:clamp(q[2]+.08,.15,1.18),speed:f.speed,reaction:f.reaction,ramp:r,reach};
 }
 return best;
}
// Only call an error when a routine infield interception would beat the runner
// comfortably, but the observed pickup lost meaningful time. Fast runners and
// balls outside the normal infield range remain legitimate hits.
function routineMiss(S,defs,actual,runnerTime,throwTime){
 if(!actual||!Number.isFinite(runnerTime))return null;
 let miss=null;
 for(const f of defs){
  // A small ordinary-effort envelope, not a fictional sprint across the field.
  const speed=Math.min(6.0,f.speed*1.12+.35),reaction=Math.max(.12,f.reaction-.06);
  for(let j=1;j<S.length;j++){
   const a=S[j],last=S[j-1],ballSpeed=Math.hypot(a[1]-last[1],a[3]-last[3])/Math.max(.001,a[0]-last[0]);
   if(ballSpeed>25)continue; // hard-hit balls and sharp hops need more than ordinary effort
   if(a[0]+.70>=actual.t||a[0]>=runnerTime||a[0]<reaction||a[2]>.9)continue;
   if(Math.hypot(a[1],a[3])>42)continue;
   const d=Math.hypot(a[1]-f.x,a[3]-f.z);
   if(d>3.0||d>speed*(a[0]-reaction)+.45)continue;
   const land=[a[1],0,a[3]],outAt=a[0]+throwTime(f.k,land);
   if(outAt+.42>=runnerTime)continue;
   const q={k:f.k,t:a[0],land,pocketY:clamp(a[2]+.08,.15,1.18),speed,reaction};
   if(!miss||q.t<miss.t)miss=q;
   break;
  }
 }
 return miss;
}
// 벽·폴대·지붕에 맞은 공. solid(x,y,z)가 참인 곳에는 들어가지 않는다. 축마다 따로 움직여 막힌 축만 되튄다.
// skew: 벽이 1루선·3루선과 나란한(45도 돌아간) 구장. 돌려주는 값은 at()과 같은 [시간,x,y,z] 목록과 땅에 처음 닿는 시각
function rebound({p,v,solid=()=>false,skew=false,wallE=.44,time=5}){
 const R=Math.SQRT1_2,to=(x,z)=>skew?[(x+z)*R,(z-x)*R]:[x,z],back=(a,b)=>skew?[(a-b)*R,(a+b)*R]:[a,b],hit=(a,y,b)=>{const[x,z]=back(a,b);return solid(x,y,z)};
 let [a,b]=to(p[0],p[2]),[va,vb]=to(v[0],v[2]),y=Math.max(0,p[1]),vy=v[1],t=0,land=null,contact=null,roll=false;const S=[[0,p[0],y,p[2]]],n=4,h=dt/n;
 const bounce=(e,s)=>{contact??=t;return[-e,s]};
 for(let i=1;i<=Math.round(time/dt);i++){
  for(let j=0;j<n;j++){
   const drag=Math.exp(-.12*h);va*=drag;vb*=drag;
   if(roll){const s=Math.hypot(va,vb),k=s>0?Math.max(0,s-(.16*g+s*.3)*h)/s:0;va*=k;vb*=k}
   else vy-=g*h;
   if(hit(a+va*h,y,b)){const[e,s]=bounce(wallE,.86);va*=e;vb*=s;vy*=s}else a+=va*h;
   if(hit(a,y,b+vb*h)){const[e,s]=bounce(wallE,.86);vb*=e;va*=s;vy*=s}else b+=vb*h;
   if(!roll){const ny=y+vy*h;
    if(ny<=0||hit(a,ny,b)){if(ny<=0){land??=t;y=0}contact??=t;const up=vy>0;vy*=-.46;va*=.74;vb*=.74;if(!up&&Math.abs(vy)<.7){vy=0;if(ny<=0)roll=true}}
    else y=ny}
   t+=h;
  }
  const[x,z]=back(a,b);S.push([i*dt,x,y,z]);
  if(roll&&Math.hypot(va,vb)<.08)break;
 }
 return{S,land,contact};
}
return{track,at,pickup,rebound,routineMiss,accelRamp,travel,travelTime,reaction,coverage,catchFactor,armVelocity,throwFlight,directRange,tempoFatigue,mentalFactor,pickoffFactor};
});
