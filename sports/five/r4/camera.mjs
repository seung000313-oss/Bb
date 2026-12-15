const W=960,H=540, cap=(x,a,b)=>Math.min(b,Math.max(a,x));
const ease=(d,dt,tau,rate)=>cap(d*(1-Math.exp(-dt/tau)),-rate*dt,rate*dt);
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
// Track projected anchors rather than an axis-aligned world rectangle. A high toss
// or a cut towards the baseline must never carry the ball behind a touch button.
export class BallCamera {
 constructor(){this.clear();}
 clear(){this.state=null;}
 update(ball,focus,rim,dt,narrow=false,lead=null,options={}){
   const Q=p=>({u:p.x+SIDE_SHEAR*p.y,v:SIDE_PITCH*p.y-(p.z||0)});
   const core=[Q(ball),Q({...ball,z:0})];
   const dist=p=>p?Math.hypot(ball.x-p.x,ball.y-p.y):Infinity;
   const aim=Q(lead&&dist(lead)<230?lead:ball),q=Q(ball);
   const close=dist(rim)<(options.shot?333:232);
   const lock=dist(focus)<208;
   if(lock)core.push(Q(focus),Q({...focus,z:57}));
   if(close)core.push(Q({...rim,z:74}),Q(rim));
   if(lead&&dist(lead)<255)core.push(Q(lead));
   const target=options.receiver;
   if(target&&dist(target)<217){
     const next=[Q(target),Q({...target,z:45})],xs=[q.u,...next.map(p=>p.u),...core.map(p=>p.u)],ys=[q.v,...next.map(p=>p.v),...core.map(p=>p.v)];
     if(Math.max(...xs)-Math.min(...xs)<270&&Math.max(...ys)-Math.min(...ys)<170)core.push(...next);
   }
   const u=core.map(p=>p.u),v=core.map(p=>p.v);
   const u0=Math.min(...u),u1=Math.max(...u),v0=Math.min(...v),v1=Math.max(...v);
   const left=narrow?150:102,right=narrow?795:858,top=63,bottom=narrow?426:474;
   const fit=Math.min((right-left)/Math.max(1,u1-u0),(bottom-top)/Math.max(1,v1-v0));
   const aspect=cap((options.aspect||16/9)/(16/9),1,1.56);
   const nominal=(narrow?2.37:2.22)+(aspect-1)*.98;
   const zoom=cap(fit,.97,nominal);
   const cx=(u0+u1)*.24+q.u*.31+aim.u*.21;
   const cy=(v0+v1)*.28+q.v*.17+Q({...ball,z:29}).v*.27;
   dt=cap(dt,0,.06);
   const centerWindow=(x,lo,hi)=>lo<=hi?cap(x,lo,hi):(hi+lo)/2;
   if(!this.state)this.state={cx,cy,z:zoom};
   const a=this.state;
   a.z+=ease(zoom-a.z,dt,a.z>zoom?.115:.43,4.1);
   a.z=Math.min(a.z,Math.max(.97,fit*1.056));
   const U=(right-left)*.5/a.z,V=(bottom-top)*.5/a.z;
   let wantX=centerWindow(cx,u1-U,u0+U),wantY=centerWindow(cy,v1-V,v0+V);
   // Keep arena edges in view without putting action under the HUD.
   const side=350/a.z;
   wantX=cap(wantX,side-80,945-side);
   wantY=cap(wantY,59,254);
   a.cx+=ease(wantX-a.cx,dt,.156,1240);a.cy+=ease(wantY-a.cy,dt,.183,834);
   a.cx=centerWindow(a.cx,u1-U-25/a.z,u0+U+25/a.z);
   a.cy=centerWindow(a.cy,v1-V-22/a.z,v0+V+22/a.z);
   const offX=(left+right)*.5-a.cx*a.z,offY=(top+bottom)*.5-a.cy*a.z;
   const y=(offY-(1-SIDE_PITCH)*H/2)/SIDE_PITCH;
   return {x:offX-SIDE_SHEAR*(y-H/2),y,z:a.z};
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
// Fixed home-basket heading avoids flipping move directions on a turnover.
// Fit ball first; nearby rim, current player and one pass get second priority.
export class EndlineCamera {
 constructor(){this.clear();}
 clear(){this.state=null;}
 update(ball,focus,rim,dt,{aspect=.67,receiver=null,shot=false,lead=null}={}){
   const Q=p=>({u:p.y,v:-END_PITCH*p.x-(p.z||0)});
   const gap=p=>p?Math.hypot(ball.x-p.x,ball.y-p.y):Infinity;
   const q=Q(ball),core=[q,Q({...ball,z:0})];
   const w=cap(540*aspect,242,750);
   const l=w*.14,r=w*.14,up=62,down=50;
   if(gap(focus)<125)core.push(Q(focus),Q({...focus,z:49}));
   if(gap(rim)<(shot?350:242))core.push(Q(rim),Q({...rim,z:90}));
   if(gap(lead)<162)core.push(Q(lead));
   if(gap(receiver)<195)core.push(Q(receiver),Q({...receiver,z:55}));
   const us=core.map(p=>p.u),vs=core.map(p=>p.v);
   const u0=Math.min(...us),u1=Math.max(...us),v0=Math.min(...vs),v1=Math.max(...vs);
   const fit=Math.min((w-l-r)/Math.max(u1-u0,1),(540-up-down)/Math.max(v1-v0,1));
   const zoom=cap(fit,.53,1.82);
   const center=(x,lo,hi)=>lo<=hi?cap(x,lo,hi):(hi+lo)/2;
   const m0=(u0+u1)*.35+q.u*.30,m1=(v0+v1)*.40+q.v*.20;
   dt=cap(dt,0,.06);
   if(!this.state)this.state={u:m0,v:m1,z:zoom};
   const c=this.state;
   c.z+=ease(zoom-c.z,dt,c.z>zoom?.12:.48,4.1);
   c.z=Math.min(c.z,Math.max(.53,fit*1.09));
   const xl=(w*.5-l)/c.z,xr=(w*.5-r)/c.z,yt=(268-up)/c.z,yb=(540-268-down)/c.z;
   const u=center(m0,u1-xr,u0+xl),v=center(m1,v1-yb,v0+yt);
   c.u+=ease(u-c.u,dt,.137,1080);c.v+=ease(v-c.v,dt,.16,780);
   c.u=center(c.u,u1-xr-10/c.z,u0+xl+10/c.z);c.v=center(c.v,v1-yb-13/c.z,v0+yt+13/c.z);
   // Ball and both tips of its shadow get a final screen-space safeguard.
   c.u=center(c.u,q.u-(w/2-24)/c.z,q.u+(w/2-24)/c.z);
   c.v=center(c.v,q.v-(540-268-49)/c.z,q.v+(268-40)/c.z);
   return {ox:480-c.u*c.z,oy:268-c.v*c.z,z:c.z};
 }
}

