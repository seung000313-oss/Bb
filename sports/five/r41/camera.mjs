const W=960,H=540, cap=(x,a,b)=>Math.min(b,Math.max(a,x));
const ease=(d,dt,tau,rate)=>cap(d*(-Math.expm1(-dt/tau)),-rate*dt,rate*dt);
const smooth01=x=>{x=cap(x,0,1);return x*x*(3-2*x);};
const weight=(d,inner,outer)=>smooth01((outer-d)/(outer-inner));
export const weightForCamera=weight;
const windowCenter=(x,lo,hi)=>lo<=hi?cap(x,lo,hi):(hi+lo)*.5;
const gap=(a,b)=>a&&b?Math.hypot(a.x-b.x,a.y-b.y):Infinity;
const weighted=(q,p,t)=>({u:q.u+(p.u-q.u)*t,v:q.v+(p.v-q.v)*t});
function anchor(core,q,Q,p,w,z){
 if(w<=0)return;
 core.push(weighted(q,Q(p),w));
 if(z!=null)core.push(weighted(q,Q({...p,z}),w));
}
function frameBounds(core){
 let u0=Infinity,v0=Infinity,u1=-Infinity,v1=-Infinity;
 for(const p of core){u0=Math.min(p.u,u0);v0=Math.min(p.v,v0);u1=Math.max(p.u,u1);v1=Math.max(p.v,v1);}
 return {u0,v0,u1,v1};
}
function fitMotion(existing,goal,dt,reduced){
 if(!existing)return {...goal};
 const a=existing,t=reduced?1.48:1;
 if(dt<=0)return a;
 a.z+=ease(goal.z-a.z,dt,(a.z>goal.z?.16:.46)*t,reduced?1.24:a.z>goal.z?2.31:1.63);
 const dx=ease(goal.u-a.u,dt,.143*t,reduced?530:715);
 const dy=ease(goal.v-a.v,dt,.177*t,reduced?405:565);
 const pace=Math.min(1,(reduced?740:1000)*dt/(Math.hypot(dx,dy)*a.z||1));
 a.u+=dx*pace;a.v+=dy*pace;
 return a;
}
export const SIDE_SHEAR=-.184,SIDE_PITCH=.609;
export const sidelineMatrix=c=>[c.z,0,SIDE_SHEAR*c.z,SIDE_PITCH*c.z,c.x+SIDE_SHEAR*(c.y-H/2),SIDE_PITCH*c.y+(1-SIDE_PITCH)*H/2];
export const projectCamera=(p,c)=>({x:p.x*c.z+c.x,y:p.y*c.z+c.y});
export function projectSideline(p,c){
 const [a,b,d,e,x,y]=sidelineMatrix(c);
 return {x:p.x*a+p.y*d+x,y:p.x*b+p.y*e+y-(p.z||0)*c.z};
}
export function sidelineInput(v){
 const a=Math.min(1,Math.hypot(v.x,v.y));if(!a)return v;
 const y=v.y/SIDE_PITCH,x=v.x-SIDE_SHEAR*y,m=Math.hypot(x,y);
 return {x:x*a/m,y:y*a/m};
}
export function edgeMarker(p,margin=37){
 if(p.x>=margin&&p.x<=W-margin&&p.y>=margin&&p.y<=H-margin)return null;
 const dx=p.x-W/2,dy=p.y-H/2,k=Math.min((W/2-margin)/(Math.abs(dx)||.001),(H/2-margin)/(Math.abs(dy)||.001));
 return {x:W/2+k*dx,y:H/2+k*dy,angle:Math.atan2(dy,dx)};
}
// Continuous composition: other players and rims ease in/out; only the live
// ball may enforce an emergency edge, never an optional framing target.
export class BallCamera {
 constructor(){this.clear();}
 clear(){this.state=null;this.shot=0;}
 update(ball,focus,rim,dt,narrow=false,lead=null,options={}){
   dt=cap(dt,0,.055);
   const reduced=!!options.reduced,Q=p=>({u:p.x+SIDE_SHEAR*p.y,v:SIDE_PITCH*p.y-(p.z||0)});
   const q=Q(ball),g=Q({...ball,z:0}),core=[q,g];
   if(!this.state)this.shot=+!!options.shot;
   else this.shot+=ease(+!!options.shot-this.shot,dt,.13,5.8);
   const f=gap(ball,focus),r=gap(ball,rim),l=gap(ball,lead),t=gap(ball,options.receiver);
   anchor(core,q,Q,focus,weight(f,148,238),54);
   anchor(core,q,Q,rim,weight(r,217+83*this.shot,307+97*this.shot),74);
   anchor(core,q,Q,lead,weight(l,152,274));
   anchor(core,q,Q,options.receiver,weight(t,178,265),47);
   const {u0,u1,v0,v1}=frameBounds(core),aim=l<274?weighted(q,Q(lead),weight(l,136,274)):q;
   const left=narrow?150:102,right=narrow?795:858,top=63,bottom=narrow?426:474;
   const ox=(left+right)*.5,oy=(top+bottom)*.5;
   const aspect=cap((options.aspect||16/9)/(16/9),1,1.56);
   const nominal=(narrow?2.345:2.22)+(aspect-1)*(reduced?.54:.98);
   const z=cap(Math.min((right-left)/Math.max(1,u1-u0),(bottom-top)/Math.max(1,v1-v0)),.97,nominal);
   const rx=(right-left)*.5/z,ry=(bottom-top)*.5/z;
   const cx=(u0+u1)*.23+q.u*.40+aim.u*.14;
   const cy=(v0+v1)*.25+q.v*.20+Q({...ball,z:29}).v*.30;
   const side=338/z;
   const goal={u:cap(windowCenter(cx,u1-rx,u0+rx),side-82,951-side),
               v:cap(windowCenter(cy,v1-ry,v0+ry),52,257),z};
   const a=this.state=fitMotion(this.state,goal,dt,reduced);
   if(dt>0||!options.freeze){
     // Keep the ball on the screen. This wider guard leaves normal composition
     // entirely to the lens and pan easing above.
     a.u=windowCenter(a.u,q.u-(W-30-ox)/a.z,q.u+(ox-30)/a.z);
     a.v=windowCenter(a.v,q.v-(H-38-oy)/a.z,q.v+(oy-35)/a.z);
   }
   const offX=ox-a.u*a.z,offY=oy-a.v*a.z;
   const y=(offY-(1-SIDE_PITCH)*H*.5)/SIDE_PITCH;
   return {x:offX-SIDE_SHEAR*(y-H*.5),y,z:a.z};
 }
}

export const END_PITCH=.694;
export function endlineInput(v){
 const a=Math.min(1,Math.hypot(v.x,v.y));if(!a)return v;
 const x=-v.y/END_PITCH,y=v.x,n=Math.hypot(x,y);
 return {x:x/n*a,y:y/n*a};
}
export const endlineMatrix=c=>[0,-END_PITCH*c.z,c.z,0,c.ox,c.oy];
export function projectEndline(p,c){
 const [a,b,d,e,x,y]=endlineMatrix(c);
 return {x:p.x*a+p.y*d+x,y:p.x*b+p.y*e+y-(p.z||0)*c.z};
}
// Fixed home-basket heading avoids rotating on a turnover. Shot framing is
// eased, just like the portrait lens, preserving the upright display basis.
export class EndlineCamera {
 constructor(){this.clear();}
 clear(){this.state=null;this.shot=0;}
 update(ball,focus,rim,dt,{aspect=.67,receiver=null,shot=false,lead=null,reduced=false,freeze=false}={}){
   dt=cap(dt,0,.055);
   const Q=p=>({u:p.y,v:-END_PITCH*p.x-(p.z||0)});
   if(!this.state)this.shot=+!!shot;
   else this.shot+=ease(+!!shot-this.shot,dt,.13,5.8);
   const q=Q(ball),g=Q({...ball,z:0}),core=[q,g];
   const w=cap(H*aspect,242,750),left=w*.145,right=left,up=62,down=50;
   anchor(core,q,Q,focus,weight(gap(ball,focus),103,175),45);
   anchor(core,q,Q,rim,weight(gap(ball,rim),232+79*this.shot,332+92*this.shot),90);
   anchor(core,q,Q,lead,weight(gap(ball,lead),116,181));
   anchor(core,q,Q,receiver,weight(gap(ball,receiver),191,275),53);
   const {u0,u1,v0,v1}=frameBounds(core);
   const z=cap(Math.min((w-left-right)/Math.max(u1-u0,1),(H-up-down)/Math.max(v1-v0,1)),.53,reduced?1.57:1.77);
   const xl=(w*.5-left)/z,xr=(w*.5-right)/z,yt=(268-up)/z,yb=(H-268-down)/z;
   const goal={u:windowCenter((u0+u1)*.32+q.u*.36,u1-xr,u0+xl),
               v:windowCenter((v0+v1)*.37+q.v*.26,v1-yb,v0+yt),z};
   const c=this.state=fitMotion(this.state,goal,dt,reduced);
   if(dt>0||!freeze){
     c.u=windowCenter(c.u,q.u-(w*.5-22)/c.z,q.u+(w*.5-22)/c.z);
     c.v=windowCenter(c.v,q.v-(H-268-42)/c.z,q.v+(268-35)/c.z);
   }
   return {ox:480-c.u*c.z,oy:268-c.v*c.z,z:c.z};
 }
}
