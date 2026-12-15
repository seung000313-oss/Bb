/* Nine ground path: distance in m, time in s. Arcade surface coefficients, not a park sensor calibration. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.NineGround=api;})(globalThis,function(){
'use strict';
const clamp=(x,l,h)=>Math.max(l,Math.min(h,x)), dt=1/60, deg=Math.PI/180, g=9.80665;
const modes={normal:{e:.47,u:.86,mu:.143,spin:.0},weak:{e:.29,u:.64,mu:.268,spin:.68},bunt:{e:.24,u:.72,mu:.20,spin:1.24},bad:{e:.63,u:.72,mu:.214,spin:2.8}};
function track({angle=0,speed=22,vertical=-1,height=.82,mode='normal',fenceAt,wallBounce=.46}={}){
 const p=modes[mode]||modes.normal,S=[];
 const a=angle*deg,s=Math.sin(a),c=Math.cos(a),sign=angle>=0?1:-1;
 let d=0,y=height,l=0,vx=speed,vy=vertical,side=0,t=0,hops=0,wall=false,grounded=false,wallContact=null;
 const xy=()=>[s*d+c*l,c*d-s*l];
 for(let i=0;i<=540;i++){
  const [x,z]=xy();S.push([t,x,y,z]);if(i===540)break;
  if(!grounded){
   vx*=Math.exp(-(.09+Math.abs(vx)*.007)*dt);side*=Math.exp(-.50*dt);
   y+=vy*dt-.5*g*dt*dt;vy-=g*dt;
   if(y<=0){y=0;vy=-vy*p.e*(mode==='bad'?(hops%2?.76:1.08):1);vx*=p.u;
    side+=sign*p.spin*(hops%2?-.48:1)*Math.pow(.53,hops++);if(vy<.63){vy=0;grounded=true;}}
  }else{
   const sign=Math.sign(vx),v=Math.max(0,Math.abs(vx)-(p.mu*g+Math.abs(vx)*.14)*dt);vx=sign*v;side*=Math.exp(-1.8*dt);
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
  const move=(x,z)=>Math.hypot(f.x-x,f.z-z);
  let q=null;
  for(const a of S){
   if(best&&a[0]>=best.t)break;
   if(a[0]>=f.reaction&&a[2]<=1.25&&move(a[1],a[3])<=f.speed*(a[0]-f.reaction)+.45){q=a;break;}
  }
  if(!q){const t=Math.max(end[0],f.reaction+Math.max(0,move(end[1],end[3])-.45)/f.speed);
   q=[t,end[1],0,end[3]];}
  if(!best||q[0]<best.t)best={k:f.k,t:q[0],land:[q[1],0,q[3]],pocketY:clamp(q[2]+.08,.15,1.18),speed:f.speed,reaction:f.reaction};
 }
 return best;
}
return{track,at,pickup};
});
