/* Signature Live 3D — local procedural meshes, no network dependencies. */
(() => {
'use strict';
const pi=Math.PI,TAU=2*pi,sub=(a,b)=>a.map((v,i)=>v-b[i]), add=(a,b)=>a.map((v,i)=>v+b[i]), mul=(a,k)=>a.map(v=>v*k),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),cross=([a,b,c],[d,e,f])=>[b*f-c*e,c*d-a*f,a*e-b*d],norm=a=>mul(a,1/(Math.hypot(...a)||1));
const colorCache=new Map(),mix=(a,b,f)=>a.map((v,i)=>v+(b[i]-v)*f),rgb=c=>{if(Array.isArray(c))return c;if(colorCache.has(c))return colorCache.get(c);const h=String(c).replace('#',''),result=(h.length===3?h.split('').map(a=>a+a).join(''):h).match(/.{2}/g)?.slice(0,3).map(a=>parseInt(a,16)/255)||[.75,.78,.8];colorCache.set(c,result);return result;};
const circles=new Map();
function ring(n){
 if(!circles.has(n))circles.set(n,Array.from({length:n+1},(_,i)=>[Math.cos(TAU*i/n),Math.sin(TAU*i/n)]));
 return circles.get(n);
}
class Mesh {
 constructor(reduced=false){this.v=[];this.reduced=reduced;}
 tri(a,b,c,t){const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2],x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx;const d=.65+.35*Math.max(0,(x*light[0]+y*light[1]+z*light[2])/(Math.hypot(x,y,z)||1));const s=rgb(t),r=s[0]*d,g=s[1]*d,k=s[2]*d;this.v.push(a[0],a[1],a[2],r,g,k,b[0],b[1],b[2],r,g,k,c[0],c[1],c[2],r,g,k);}
 quad(a,b,c,d,t){this.tri(a,b,c,t);this.tri(a,c,d,t);}
 plane(x,z,w,l,y,c){this.quad([x,y,z],[x,y,z+l],[x+w,y,z+l],[x+w,y,z],c);}
 tube(a,b,r,s,c,n=6){
  const ax=norm(sub(b,a));const u=norm(cross(ax,Math.abs(ax[1])>.85?[0,0,1]:[0,1,0])),v=cross(ax,u);
  if(this.reduced)n=Math.min(n,r>.49?7:5);
  const trig=ring(n);
  let A,D;
  for(let i=0;i<=n;i++){
    const [x,y]=trig[i],j=u[0]*x+v[0]*y,k=u[1]*x+v[1]*y,l=u[2]*x+v[2]*y;
    const B=[a[0]+r*j,a[1]+r*k,a[2]+r*l],C=[b[0]+s*j,b[1]+s*k,b[2]+s*l];
    if(i){this.quad(A,B,C,D,c);if(r>.23)this.tri(a,B,A,c);if(s>.23)this.tri(b,D,C,c);}
    A=B;D=C;
  }
 }
 rim(x,z,r,w,y,c,az=1,a=0,b=TAU,n=48){
  for(let i=0;i<n;i++){const k=a+(b-a)*i/n,l=a+(b-a)*(i+1)/n,p=(j,d)=>[x+Math.cos(j)*(r+d),y,z+az*Math.sin(j)*(r+d)];this.quad(p(k,-w/2),p(l,-w/2),p(l,w/2),p(k,w/2),c);}
 }
 disk(x,z,r,y,c){
  for(let i=0;i<16;i++){const p=a=>[x+Math.cos(a)*r,y,z+Math.sin(a)*r];this.tri([x,y,z],p(TAU*(i+1)/16),p(TAU*i/16),c);}
 }
 ell(q,s,c,n=8,m=5,spin=0){
  if(this.reduced&&typeof c!=='function'){n=Math.min(n,6);m=Math.min(m,4);}
  const ax=ring(n),ay=ring(2*m),ca=Math.cos(spin),sa=Math.sin(spin);
  let prev;
  for(let j=0;j<=m;j++){
    const [cy,sy]=ay[j],row=[];
    for(let i=0;i<=n;i++){
      const [cu,su]=ax[i],X=s[0]*cu*sy,Z=s[2]*su*sy;
      row.push([q[0]+X*ca+Z*sa,q[1]+s[1]*cy,q[2]-X*sa+Z*ca]);
      if(j&&i){
        const tint=typeof c==='function'?c(i-1,j-1):c;
        if(j>1)this.tri(prev[i-1],prev[i],row[i],tint);
        if(j<m)this.tri(prev[i-1],row[i],row[i-1],tint);
      }
    }
    prev=row;
  }
 }
}
const light=norm([-.5,1,.6]);
const fieldLine=(m,x,z,w,l,c,y=.065,t=.24)=>{
 m.plane(x,z,w,t,y,c);m.plane(x,z+l-t,w,t,y,c);m.plane(x,z,t,l,y,c);m.plane(x+w-t,z,t,l,y,c);
};
const geometryKey=frame=>(frame.street?'asphalt':'maple')+String(frame.theme||'');
function environment(five,W,H,theme,street=false){
 const [home='#24488a',accent='#ffbf38']=theme||[];
 const paint=street?'#0e4f53':mix(rgb(home),[.1,.17,.29],.12);
 const base=street?'#223240':mix(rgb(home),[.09,.10,.17],.33);
 const trim=street?'#7cf3d3':accent;
 const m=new Mesh(),w=W*.1,h=H*.1,x=-w/2,z=-h/2;
 const cream=five?'#fff0c7':'#e1efcf',dark=five?'#28354c':'#213645';
 m.plane(x-44,z-36,w+88,h+72,-.36,five?'#0c1629':'#10222a');
 const xy=(X,Y)=>[(X-W/2)/10,(Y-H/2)/10];
 let seed=771; const rand=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
 for(const sign of [-1,1]){
  for(let k=0;k<7;k++){
   const near=(h/2+2+k*2.25)*sign, lev=.32+k*1.04;
   m.plane(x-13,near+(sign<0?-2.22:0),w+26,2.22,lev,k%2?dark:'#1b2941');
   m.quad([x-13,lev-1,near],[x+w+13,lev-1,near],[x+w+13,lev,near],[x-13,lev,near],'#45505f');
   for(let i=0;i<116;i++){
    const xx=x-11+i*(w+22)/116+rand()*.3,zz=near+sign*(.35+rand()*1.23);
    if(rand()<.30||i%27>24)continue;
    const color=['#50657f','#284a71','#885057','#b7a181','#6c7886','#a1b6ac','#274241'][Math.floor(rand()*7)];
    m.plane(xx,zz,.54+rand()*.26,.61,lev+.16,color);
    if(five&&i%2===0&&k<4){
     const tone=['#6f4436','#d58e63','#d19d83','#906344'][i%3], cloth=(i%5===0)?home:color;
     m.quad([xx,lev+.23,zz],[xx+.61,lev+.23,zz],[xx+.49,lev+.91,zz],[xx+.07,lev+.91,zz],cloth);
     m.quad([xx+.1,lev+.88,zz],[xx+.5,lev+.88,zz],[xx+.43,lev+1.22,zz],[xx+.13,lev+1.22,zz],tone);
    }
    if((i+k)%3===0)m.plane(xx+.18,zz+.18,.26,.27,lev+.35,'#a09186');
   }
  }
  for(let i=0;i<16;i++){const a=x+1+i*(w-2)/16;m.plane(a,sign*(h*.5+.75),w/16-.6,.7,.38,five?i%2?trim:base:i%2?'#add973':'#517687');}
 }
 if(!five){
  const [l,t]=xy(45,42),[r,b]=xy(955,548);
  m.plane(l-3,t-2,r-l+6,b-t+4,0,'#245944');
  for(let i=0;i<18;i++)m.plane(l+(r-l)*i/18,t,(r-l)/18,b-t,.02,i%2?'#2f7656':'#337e5a');
  for(let i=0;i<450;i++)m.plane(l+rand()*(r-l-.5),t+rand()*(b-t-.4),.18+rand()*.4,.08,.032,i%2?'#347d59':'#2c7351');
  fieldLine(m,l,t,r-l,b-t,cream);m.plane(-.12,t,.24,b-t,.065,cream);m.rim(0,0,7.4,.23,.065,cream);m.disk(0,0,.28,.081,cream);
  for(const sign of [-1,1]){
   const e=sign<0?l:r;
   fieldLine(m,sign<0?e:e-14.3,-15.05,14.3,30.1,cream);fieldLine(m,sign<0?e:e-4.8,-6.85,4.8,13.7,cream);
   m.disk(e-sign*10,0,.24,.082,cream);m.rim(e-sign*10,0,7.3,.18,.07,cream,1,sign<0?-.90:pi-.9,sign<0?.90:pi+.9,22);
   const back=e+sign*1.72,G=2.72,Y=2.10,c='#e7efef';
   for(const zz of [-G,G]){m.tube([e,0,zz],[e,Y,zz],.15,.15,c);m.tube([e,Y,zz],[back,Y-.32,zz],.115,.11,c);m.tube([back,0,zz],[back,Y-.32,zz],.11,.11,c);}
   m.tube([e,Y,-G],[e,Y,G],.16,.16,c);
   for(let i=0;i<=20;i++){const zz=-G+i*2*G/20;m.tube([e,Y,zz],[back,Y-.32,zz],.028,.028,'#9bbda6',4);m.tube([back,0,zz],[back,Y-.32,zz],.027,.027,'#9bbda6',4);}
   for(let i=1;i<=6;i++){const yy=i*(Y-.32)/6;m.tube([back,yy,-G],[back,yy,G],.028,.028,'#a7c3ba',4);}
   for(const zz of [t,b]){m.tube([e,0,zz],[e,2.6,zz],.07,.07,cream);m.tri([e,2.56,zz],[e-sign*1.05,2.15,zz],[e,1.87,zz],'#f4b433');}
  }
 }else{
  const [l,t]=xy(36,37),[r,b]=xy(924,503);
  m.plane(l-5,t-3.25,r-l+10,b-t+6.5,-.01,base);
  m.plane(l-1,t-1,r-l+2,b-t+2,0,street?'#223846':'#83542d');
  fieldLine(m,l-5,t-3.25,r-l+10,b-t+6.5,trim,.039,.16);
  // A second tier behind both baselines. Keep the centre open for the camera well.
  for(const sign of [-1,1]){
    for(let row=0;row<7;row++){
      const x=sign*(50.5+row*2.04),elevation=.34+row*1.13;
      m.plane(x+(sign<0?-2:0),t-5,2,b-t+10,elevation,row%2?'#263653':'#1b2639');
      m.quad([x,elevation-1.1,t-5],[x,elevation,t-5],[x,elevation,b+5],[x,elevation-1.1,b+5],'#38465c');
      for(let i=0;i<46;i++){
        const z=t-4+i*1.18;
        if(Math.abs(z)<3.32||i%15===0)continue;
        const xx=x+sign*(.42+rand()*.91),cloth=i%4===0?paint:[trim,'#adbacb','#385262','#a24743','#666777'][Math.floor(rand()*5)];
        m.quad([xx-.31,elevation+.04,z],[xx+.31,elevation+.04,z],[xx+.25,elevation+.8,z],[xx-.25,elevation+.8,z],cloth);
        m.quad([xx-.22,elevation+.8,z],[xx+.22,elevation+.8,z],[xx+.18,elevation+1.18,z],[xx-.18,elevation+1.18,z],i%3?'#ac7457':'#f2bd82');
      }
    }
  }
  // LED boards and sponsor stripes use the home colours, not third-party art.
  for(const end of [-1,1])for(let i=-4;i<4;i++){
   const x=i*10.92,z=end*25.4;
   m.quad([x,.06,z],[x+10.82,.06,z],[x+10.82,1.26,z],[x,1.26,z],i%2?base:'#0b1828');
   for(let j=0;j<4;j++){
     const k=x+1+j*2.24;
     m.quad([k,.4,z-end*.02],[k+1.37,.4,z-end*.02],[k+1.7,.91,z-end*.02],[k+.33,.91,z-end*.02],j%2?trim:'#fff3df');
   }
  }
  // Individually cut maple staves. Two broad light pools fall across the lacquer.
  if(!street){
   const maple=rgb('#edbc82'),gilt=rgb('#ffe6b8');
   for(let row=0;row<58;row++){
    const depth=(b-t)/58,zz=t+row*depth;
    for(let xx=l;xx<r;){
     const length=Math.min(r-xx,(xx===l?1.3:4.8)+rand()*6.6);
     const lx=xx+length*.5, pool=Math.exp(-(((Math.abs(lx)-21)/13)**2+(zz/17)**2));
     const tint=mix(maple,gilt,.09+.31*pool+.1*rand()).map(v=>v*(.93+rand()*.055));
     m.plane(xx,zz,length,depth,.021,tint);
     if(length>.7)m.plane(xx+.12,zz+depth*(.24+rand()*.52),length*.71,.031,.027,mix(tint,gilt,.31));
     xx+=length;
    }
   }
   for(const side of [-1,1]){
    m.plane(l,side*22.79,r-l,.08,.053,trim);
    for(let row=0;row<7;row++){
     const z=side*(27.67+2.24*row),y=.45+row*1.04;
     for(let n=0;n<97;n++){
      if(n%22>19)continue;
      const x=-54+n*1.12, height=.6+.35*rand(), c=[home,'#3d536b','#425e80',trim,'#f7e4d1','#7290b5','#a24942','#526882'][Math.floor(rand()*8)];
      m.quad([x,y,z],[x+.75,y,z],[x+.66,y+height,z],[x+.08,y+height,z],c);
      m.quad([x+.2,y+height,z],[x+.55,y+height,z],[x+.58,y+height+.41,z],[x+.23,y+height+.41,z],n%3===1?'#e6ac80':'#99684c');
     }
    }
    for(let j=-4;j<4;j++){
     const x=j*11,z=side*25.31;
     m.quad([x,1.27,z],[x+10.9,1.27,z],[x+10.9,1.41,z],[x,1.41,z],j%2?'#97edff':trim);
    }
   }
  }else for(let i=0;i<76;i++)m.plane(l+(r-l)*i/76,t,(r-l)/76,b-t,.021,i%11<5?'#334250':'#303e4b');
  fieldLine(m,l,t,r-l,b-t,cream);
  if(!street){
   m.plane(-.105,t,.21,b-t,.066,cream);
   m.disk(0,0,6.42,.067,paint);m.rim(0,0,6.39,.22,.068,trim);m.rim(0,0,5.98,.15,.069,cream);
   // Angular Five mark, painted in the floor plane.
   const slash=(left,top,w,h,c)=>m.quad([left-.38,.072,top+h],[left+w-.38,.072,top+h],[left+w,.072,top],[left,.072,top],c);
   slash(-2.15,-3.37,5.12,1.08,cream);slash(-2.15,-2.28,1.41,2,cream);
   slash(-2.57,-.32,4.77,1.11,trim);slash(.43,.75,1.42,1.89,cream);slash(-3.02,2.58,4.49,1.1,cream);
  }else{
   m.plane(l,t,-l+2.1,b-t,.042,'#152432');m.plane(2.1,t,.23,b-t,.068,trim);
   for(let i=0;i<15;i++)m.plane(2.96,-21.5+i*3.1,.7,1.4,.068,trim);
  }
  for(const [sign,hx] of (street?[[1,39.5]]:[[-1,-39.5],[1,39.5]])){
   const edge=sign<0?l:r,key=sign<0?l:r-17.9;
   m.plane(key,-7.4,17.9,14.8,.048,paint);fieldLine(m,key,-7.4,17.9,14.8,cream,.07);
   if(!street){
    fieldLine(m,key+.42,-6.98,17.06,13.96,trim,.071,.092);
    for(let i=0;i<15;i++)m.plane(key+.55+i*1.12,-6.84,1.11,13.68,.051,mix(rgb(paint),rgb('#619fcc'),.04+.08*Math.sin(i*.22)));
    for(let i=0;i<8;i++)m.rim(edge-sign*17.9,0,6.3,.145,.077,cream,1,(sign<0?pi/2:-pi/2)+i*pi/8,(sign<0?pi/2:-pi/2)+(i+.56)*pi/8,4);
   }
   const fx=edge-sign*17.9;
   m.rim(fx,0,6.3,.22,.068,cream,1,sign<0?-pi/2:pi/2,sign<0?pi/2:pi*1.5,30);
   m.rim(hx,0,3.8,.16,.075,cream,1,sign<0?-pi/2:pi/2,sign<0?pi/2:pi*1.5,24);
   for(const k of [-1,1]){
     for(const a of [5.97,8.72,11.5,14.25])m.plane(edge-sign*a,7.64*k-.25,.18,.53,.073,cream);
     m.plane(edge-sign*5.14,k*20.01,.18,1.92,.072,cream);
   }
   const ca=Math.asin(20.6/22.3), a=sign<0?-ca:pi-ca,bb=sign<0?ca:pi+ca;
   m.rim(hx,0,22.3,.22,.069,cream,1,a,bb,38);
   const arcX=hx-sign*22.3*Math.cos(ca),az=22.3*Math.sin(ca);
   for(const t of [-1,1])m.plane(Math.min(edge,arcX),az*t,Math.abs(edge-arcX),.22,.069,cream);
   const bx=hx+sign*1.4, pole=edge+sign*2.05;
   m.tube([pole,0,0],[pole,8.35,0],.34,.29,'#506474');
   m.tube([pole,8.35,0],[bx,7.98,0],.21,.23,'#849ca8');
   m.quad([bx,5.4,-2.75],[bx,8.7,-2.75],[bx,8.7,2.75],[bx,5.4,2.75],'#abc1ca');
   m.quad([bx-.024*sign,5.55,2.52],[bx-.024*sign,8.5,2.52],[bx-.024*sign,8.5,-2.52],[bx-.024*sign,5.55,-2.52],'#d7e8ea');
   m.tube([pole,0,0],[pole,4.1,0],.9,.9,base,6);
   m.tube([pole,3.68,0],[pole,3.95,0],.925,.925,trim,6);
   const iy=bx-sign*.074,sz=1.09,red='#ff6328';
   for(const a of [-sz,sz])m.tube([iy,6.23,a],[iy,7.84,a],.069,.069,red,4);
   for(const y of [6.23,7.84])m.tube([iy,y,-sz],[iy,y,sz],.069,.069,red,4);
   m.quad([bx-1.6,8.83,.04],[bx+1.6,8.83,.04],[bx+1.6,10.84,.04],[bx-1.6,10.84,.04],'#0a1723');
   const ry=6.3;
   for(let i=0;i<22;i++){const p=j=>[hx+.94*Math.cos(TAU*j/22),ry,.94*Math.sin(TAU*j/22)];m.tube(p(i),p(i+1),.09,.09,'#f45c37',5);if(i%2===0){const a=TAU*(i+1)/22;m.tube(p(i),[hx+.52*Math.cos(a),5.02,.52*Math.sin(a)],.035,.031,'#fbf6e3',4);}}
  }
 }
 return new Float32Array(m.v);
}
// Seven-segment strokes in a supplied local plane (shirt or clock).
const digits=[63,6,91,79,102,109,125,7,127,111];
function markNumber(m,chars,at,ink){
 const value=String(chars??'').slice(-2);
 const lines=[[0,2,1,2],[1,2,1,1],[1,1,1,0],[0,0,1,0],[0,0,0,1],[0,1,0,2],[0,1,1,1]];
 for(let j=0;j<value.length;j++){
   const mask=digits[+value[j]]||0,a=(j-(value.length-1)*.5)*1.50-.5;
   for(let i=0;i<7;i++){
     if(!(mask&(1<<i)))continue;
     const [l,t,r,b]=lines[i],x=a+Math.min(l,r)-.116,y=Math.min(t,b)-1-.116,w=Math.abs(r-l)+.232,h=Math.abs(t-b)+.232;
     m.quad(at(x,y),at(x+w,y),at(x+w,y+h),at(x,y+h),ink);
   }
 }
}
function avatar(m,p,elapsed,five,ball,defense){
 const k=five?1.14:.98,h=(p.scale||1)*k,zz=p.x,xp=p.z,y=p.jump||0,ang=p.face||0;
 const s=Math.sin(ang),c=Math.cos(ang),app=five?p.appearance:null,bw=app?.modelWidth||1;
 const at=([x,Y,z])=>[zz+(x*c*bw+z*s)*h,Y*h+y,xp+(-x*s*bw+z*c)*h];
 const skin=rgb(app?.skin||'#ae8874'),kit=rgb(p.color||'#369bb1'),shorts=mix(kit,[.04,.07,.1],.46),dark=[.09,.085,.095],socks=five?[.87,.9,.94]:mix(kit,[1,1,1],.22),trim=five&&p.trim?rgb(p.trim):mix(kit,[1,1,1],.52);
 const pose=p.pose||'idle',carry=p.owner,up=pose==='reach'||pose==='shoot',jump=y>.12;
 const sp=Math.min(1,(p.speed||0)/118),phase=(p.cycle??0)*TAU;
 const action=five?p.poseWeight||0:0,boxing=pose==='boxout'?action:0;
 const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
 const receiving=pose==='secure'||pose==='receive'||pose==='boardReach';
 const stride=Math.sin(phase)*sp,lo=(defense?.31:carry?.22:.075)+boxing*.36;
 const bob=-lo-.12*sp+.12*sp*Math.abs(Math.cos(phase))-(pose==='protect'?.18:0);
 const lean=up?.07:.09+.21*sp+(carry?.16:defense?.13:0)+.15*boxing;
 const motion=(a,b,r,q,t,n=7)=>m.tube(at(a),at(b),r*h,q*h,t,n);
 const orb=(a,w,v,d,t,n=7,k=4)=>m.ell(at(a),[w*h,v*h,d*h],t,n,k,ang);
 if(p.target&&!p.active)m.rim(zz,xp,1.29,.11,.114,'#ffdd70',.87,0,TAU,25);
 if(p.active){
  m.rim(zz,xp,1.47,.16,.119,'#41ffcf',.88,0,TAU,36);
  m.rim(zz,xp,1.31,.045,.12,'#f1fff7',.88,0,TAU,30);
 }
 for(const sign of [-1,1]){
   // Contact and recovery legs move independently; the back foot folds under the shorts.
   const swing=sign*stride, recovery=Math.max(0,-sign*Math.cos(phase))*sp;
   const a=[sign*.318,2.39+bob,-.11],knee=[sign*(.42+lo*.49+boxing*.13),1.28+bob*.5+recovery*.35,.16+lo+.49*swing];
   const ankle=[sign*(.43+lo*.85+boxing*.16),.215+recovery*.56+(jump?.13:0),.93*swing-.05-recovery*.36];
   const foot=at(ankle);
   m.disk(foot[0]+.14,foot[2]-.06,.39-.1*recovery,.092,'#493731');
   motion(a,knee,.306,.177,skin);motion(a,mix(a,knee,.66),.385,.307,shorts);
   motion(mix(a,knee,.59),mix(a,knee,.68),.323,.315,trim);
   orb(knee,.181,.193,.18,skin,5,3);
   motion(knee,mix(knee,ankle,.36),.171,.185,skin);
   motion(mix(knee,ankle,.35),ankle,.185,.114,skin);
   motion(mix(knee,ankle,.48),ankle,.187,.136,socks);
   motion(mix(knee,ankle,.58),mix(knee,ankle,.65),.191,.18,kit);
   orb(add(ankle,[0,-.021,.129]),.207,.164,.409,p.active?'#ffb62c':mix(kit,dark,.52),7,4);
   orb(add(ankle,[0,-.116,.142]),.219,.075,.427,'#f8fafb',7,3);
 }
 // Tailored uniform with a tapered, non-circular chest.
 const torso=[[2.15,.612,.39,-.11],[2.52,.535,.336,0],[2.67,.56,.35,.012],[3.25,.646,.395,lean*.65],[3.72,.765,.415,lean],[3.9,.48,.315,lean+.052],[3.965,.32,.245,lean+.062]];
 let prev;
 for(let j=0;j<torso.length;j++){
   const [e,w,v,o]=torso[j],ringPts=ring(10).map(([u,z])=>at([w*u,e+bob,o+v*z]));
   if(j)for(let i=0;i<10;i++){
     const stripe=(i===0||i===9||i===4||i===5);
     const col=j===1?shorts:j===2||j===6?trim:stripe?mix(kit,trim,.41):kit;
     m.quad(prev[i],ringPts[i],ringPts[i+1],prev[i+1],col);
   }
   prev=ringPts;
 }
 motion([0,3.89+bob,lean+.04],[0,4.27+bob,lean+.094],.211,.188,skin);
 for(const side of [1,-1]){
  if(side*c<-.2)continue;
  markNumber(m,p.number,(x,Y)=>at([x*.24*side,3.22+bob+Y*.252,lean*(.62+Y*.19)+side*.42]),p.letter||'#ffffff');
 }
 for(const sign of [-1,1]){
  const armSwing=sign*stride,holding=carry&&sign===(p.hand||1);
  const shoulder=[sign*.677,3.65+bob,lean*.91-.1*armSwing];
  let elbow=[sign*(defense?1.29:.868),3.035+bob+.21*Math.abs(armSwing),lean-.46*armSwing-.11];
  let wrist=[sign*(defense?1.69:.768),2.69+bob+.47*sp,lean+.56-.71*armSwing];
  if(holding&&ball){
   const dx=(ball.x-zz)/h,dz=(ball.z-xp)/h;
   const reach=Math.min(3.53,2.3+.78*Math.max(0,ball.y/h-1.51));
   wrist=[(dx*c-dz*s)/bw,reach,dx*s+dz*c];
   elbow=[sign*.936,3.01+bob+(reach-2.32)*.3,lean+.04];
  }else if(carry){elbow=[sign*1.02,3.12+bob,lean+.04];wrist=[sign*1.29,3.05+bob,lean+.72];}
  if(pose==='steal'&&sign===(p.hand||1)){elbow=[sign*.71,3.08+bob,.99];wrist=[sign*.57,2.8+bob,1.67];}
  if(pose==='gather'&&ball){elbow=[sign*.78,3.1+bob,lean+.54];wrist=[sign*.414,ball.y/h,lean+.574];}
  if(boxing){
   elbow=mix(elbow,[sign*1.14,3.10+bob,lean+.49],boxing);
   wrist=mix(wrist,[sign*1.51,2.79+bob,lean+.91],boxing);
  }else if(action&&(receiving||pose==='outlet')){
   const pass=pose==='outlet',dx=ball?(ball.x-zz)/h:0,dz=ball?(ball.z-xp)/h:0;
   const side=pass?0:clamp((dx*c-dz*s)/bw,-1.45,1.45);
   const depth=pass?1.58:clamp(dx*s+dz*c,-.20,1.66);
   const level=pass?3.37+bob:clamp((ball?.y||3*h)/h-y/h,2.15+bob,4.59+bob);
   elbow=mix(elbow,[side*.46+sign*.66,3.47+bob+(level-3.57-bob)*.58,lean+depth*.38],action);
   wrist=mix(wrist,[side+sign*.30,level,depth],action);
  }
  if(up){elbow=[sign*.89,4.24+bob,.48];wrist=[sign*(pose==='shoot'?.42:1.09),4.98+bob,.746];}
  orb(shoulder,.228,.242,.235,skin,6,4);
  motion(shoulder,elbow,.219,.141,skin);
  orb(elbow,.148,.156,.15,skin,5,3);motion(elbow,wrist,.157,.103,skin);
  if(sign===(p.hand||1))motion(mix(elbow,wrist,.68),mix(elbow,wrist,.85),.14,.13,trim,5);
  orb(wrist,.152,.17,.145,skin,5,4);
 }
 const faceAt=([x,v,z])=>at([x*.84,4.49+bob+(v-4.56-bob)*.87,z*.87+lean+.12]);
 m.ell(faceAt([0,4.56+bob,.035]),[.346*h,.45*h,.36*h],skin,9,6,ang);
 for(const side of [-1,1]){
   orb([side*.344,4.462+bob,lean+.13],.061,.108,.063,skin,5,3);
   motion([side*.087,4.578+bob,lean+.474],[side*.225,4.6+bob,lean+.40],.031,.032,dark,4);
 }
 orb([0,4.434+bob,lean+.481],.061,.07,.077,skin,5,3);
 const headTube=(a,b,r,q,col,n)=>m.tube(faceAt(a),faceAt(b),r*.84*h,q*.84*h,col,n);
 const kind=app?.kind,hair=rgb(app?.hair||'#342b2d'),hairTall=kind==='afro'?.31:kind==='loc'?.27:kind==='curl'||kind==='sweep'?.233:kind==='buzz'?.075:kind==='waves'?.11:.157;
 if(kind!=='shaved')m.ell(faceAt([0,4.90+bob,-.09]),[.36*h,hairTall*h,.351*h],hair,7,3,ang);
 if(kind==='afro'||kind==='curl'||kind==='loc'){
   for(let a=-1;a<=1;a++)m.ell(faceAt([a*.227,5.065+bob+hairTall*.55-Math.abs(a)*.07,-.10]),[.174*h,.142*h,.15*h],(a===1&&app?.hairColor==='mixed')?'#b18c56':hair,5,3,ang);
 }
 if(kind==='braid'||kind==='loc'||kind==='long'){
   for(const side of [-1,1]){
    const start=[side*.32,4.76+bob,-.205],end=[side*(kind==='long'?.51:.43),4.03+bob,-.315];
    headTube(start,end,.113,.064,hair,4);
    if(app?.hairColor==='mixed')headTube(mix(start,end,.66),end,.083,.064,'#b18c56',4);
   }
 }
 if(kind==='tie')m.ell(faceAt([0,4.96+bob,-.412]),[.23*h,.214*h,.157*h],hair,5,3,ang);
 if(app?.headband)headTube([0,4.72+bob,.003],[0,4.82+bob,.003],.434,.418,app.headband==='light'?'#f3f0eb':'#283345',7);
 const beard=app?.beard;
 if(beard&&beard!=='none'){
   const full=beard==='full',jaw=beard==='short'||full||beard==='shadow',t=beard==="shadow"?mix(skin,hair,.38):app?.beardInk||hair;
   if(beard==='goatee'||jaw)m.ell(faceAt([0,4.25+bob,.284]),[(jaw?.229:.127)*h,(full?.191:.107)*h,.14*h],t,6,3,ang);
   if(beard!=='shadow')headTube([-.133,4.477+bob,.385],[.135,4.477+bob,.385],.046,.035,t,4);
 }

}
function perspective(eye,target,aspect,fov){
 const f=norm(sub(target,eye)),r=norm(cross(f,[0,1,0])),u=cross(r,f),g=1/Math.tan(fov/2),A=(390+.5)/(390-.5),B=-2*390*.5/(390-.5);
 const rd=-dot(r,eye),ud=-dot(u,eye),fd=-dot(f,eye),X=g/aspect;
 return {matrix:new Float32Array([r[0]*X,u[0]*g,f[0]*A,f[0],r[1]*X,u[1]*g,f[1]*A,f[1],r[2]*X,u[2]*g,f[2]*A,f[2],rd*X,ud*g,fd*A+B,fd]),
  project(p){const q=sub(p,eye),d=dot(q,f);return d>.5?{x:dot(q,r)*X/d,y:dot(q,u)*g/d,d}:null;}};
}
function cameraFor(frame,aspect,five){
 const side=five&&frame.camera==='side', close=side||frame.camera==='follow', focus=frame.focus||{x:0,z:0}, t=close?[focus.x*.7,0,focus.z*.55]:[0,0,0];
 if(side){
   const cx=frame.street?focus.x*.74+8.9:focus.x*.927;
   const a=[Math.max(-37,Math.min(37,cx)),1.2,Math.max(-18,Math.min(15,focus.z*.69))];
   const coverage=Math.min(1,(frame.framing?.near||0)/230);
   const room=Number.isFinite(frame.framing?.room)?frame.framing.room:1.72+coverage*5.3+(frame.framing?.shot?2.5:0);
   const reach=1+room/23.3;
   // Zoom moves along one optical axis instead of changing the tilt.
   return perspective([a[0]-3.9*reach,a[1]+16.15*reach,a[2]+23.3*reach],a,aspect,.785);
 }
 return perspective(close?[t[0],five?46:43,t[2]+(five?30:27)]:[0,five?88:91,five?52:55],t,aspect,close?.93:.77);
}
function moving(frame,five,cam=null){
 const m=new Mesh(Boolean(cam)),team=frame.players.find(p=>p.owner)?.t;
 for(const p of frame.players){
   if(cam){
     const pt=cam.project([p.x,2.8,p.z]);
     if(!pt||Math.abs(pt.x)>1.26||Math.abs(pt.y)>1.42)continue;
   }
   avatar(m,p,frame.time||0,five,frame.ball,team!==undefined&&p.t!==team);
 }
 if(five&&Number.isFinite(frame.clock)){
   for(const bx of (frame.street?[40.9]:[-40.9,40.9])){
     markNumber(m,String(frame.clock).padStart(2,'0'),(x,y)=>[bx+x*.83,9.83+y*.685,.105],frame.clock<6?'#ff402a':'#ffab3d');
   }
 }
 if(frame.ball){
  const b=frame.ball;
  m.disk(b.x+.17,b.z-.17,five?.57:.69,.097,'#182523');
  const col=five?((i,j)=>(i%7===0||j===4)?'#703019':'#ff8229'):((i,j)=>((i+2*j)%7<2)?'#2e3a44':'#fff3d9');
  const rad=five?.54:.61;m.ell([b.x,Math.max(rad,b.y),b.z],[rad,rad,rad],col,14,9);
 }
 return m.v;
}
const IDENT=[1,0,0,1,0,0];
// Software fallback can reuse a nearby cached static frame without snapping
// actor/court projections to that cache's quantized point.
function courtWarp(from,to,w,h,x,z){
 const pt=(cam,wx,wz)=>{
  const q=cam.project([wx,0,wz]);return q?[(1+q.x)*w*.5,(1-q.y)*h*.5]:null;
 };
 const loc=[[x,z],[x+13,z],[x,z+12]],a=loc.map(p=>pt(from,...p)),b=loc.map(p=>pt(to,...p));
 if([...a,...b].some(v=>!v))return IDENT;
 const s=[a[1][0]-a[0][0],a[1][1]-a[0][1],a[2][0]-a[0][0],a[2][1]-a[0][1]];
 const t=[b[1][0]-b[0][0],b[1][1]-b[0][1],b[2][0]-b[0][0],b[2][1]-b[0][1]];
 const k=s[0]*s[3]-s[2]*s[1];if(Math.abs(k)<1)return IDENT;
 const xx=(t[0]*s[3]-t[2]*s[1])/k,xy=(s[0]*t[2]-s[2]*t[0])/k,
  yx=(t[1]*s[3]-t[3]*s[1])/k,yy=(s[0]*t[3]-s[2]*t[1])/k;
 const dx=b[0][0]-xx*a[0][0]-xy*a[0][1],dy=b[0][1]-yx*a[0][0]-yy*a[0][1];
 return [xx,yx,xy,yy,dx,dy];
}
/* Devices without WebGL draw the same depth-sorted polygon meshes via Canvas. */
function soft(canvas,{sport,W,H}){
 canvas=document.createElement('canvas');
 const out=canvas.getContext('2d',{alpha:false}), floor=document.createElement('canvas'), fctx=floor.getContext('2d',{alpha:false});
 if(!out||!fctx)return null;
 const five=sport==='five',lookup=new Map();
 let staticMesh=null,gk=null;
 let lastCam=null,bg=null;
 function paint(ctx,buf,cam,w,h,ground=false,overscan=0){
  const rows=[], m=cam.matrix, t=[];
  for(let i=0;i<buf.length;i+=18){
   let d=0,k=0;
   for(let j=i;j<i+18;j+=6){
    const x=buf[j],y=buf[j+1],z=buf[j+2],ww=m[3]*x+m[7]*y+m[11]*z+m[15];
    if(ww<.5){k=-1;break;}d+=ww;
    t[k++]=(1+(m[0]*x+m[4]*y+m[8]*z+m[12])/ww)*w*.5;
    t[k++]=(1-(m[1]*x+m[5]*y+m[9]*z+m[13])/ww)*h*.5;
   }
   if(k<0||Math.max(t[0],t[2],t[4])< -overscan||Math.min(t[0],t[2],t[4])>w+overscan||Math.max(t[1],t[3],t[5])< -overscan||Math.min(t[1],t[3],t[5])>h+overscan)continue;
   const area=(t[2]-t[0])*(t[5]-t[1])-(t[3]-t[1])*(t[4]-t[0]);
   if(Math.abs(area)<.13)continue;
   const r=(buf[i+3]*255+.5)|0,g=(buf[i+4]*255+.5)|0,b=(buf[i+5]*255+.5)|0, index=(r<<16)|(g<<8)|b;
   if(!lookup.has(index)){if(lookup.size>12000)lookup.clear();lookup.set(index,'rgb('+r+','+g+','+b+')');}
   const level=ground&&buf[i+1]===buf[i+7]&&buf[i+1]===buf[i+13]&&buf[i+1]<.10?1:0;
   rows.push([d,i,lookup.get(index),t[0],t[1],t[2],t[3],t[4],t[5],level]);
  }
  // Depth first; ties keep the mesh author's layer order.
  rows.sort((a,b)=>b[9]-a[9]||(a[9]&&b[9]?a[1]-b[1]:b[0]-a[0]||a[1]-b[1]));
  for(const [d,i,color,a,b,c,e,f,g] of rows){ctx.beginPath();ctx.moveTo(a,b);ctx.lineTo(c,e);ctx.lineTo(f,g);ctx.closePath();ctx.fillStyle=color;ctx.fill();}
 }
 return {
  backend:'software',
  render(frame,output){
   const skin=geometryKey(frame);
   if(gk!==skin){gk=skin;staticMesh=environment(five,W,H,frame.theme,frame.street);bg=null;}
   const w=Math.min(844,output.width),h=Math.round(w*output.height/output.width);
   if(!five){
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;floor.width=w;floor.height=h;bg=null;}
    const x=Math.round((frame.focus?.x||0)/2)*2,z=Math.round((frame.focus?.z||0)/2)*2;
    const key=frame.camera==='follow'?frame.camera+':'+x+':'+z:'wide';
    if(key!==bg){lastCam=cameraFor({...frame,focus:{x,z}},w/h,false);fctx.fillStyle='#101c29';fctx.fillRect(0,0,w,h);paint(fctx,staticMesh,lastCam,w,h,true);bg=key;}
    out.drawImage(floor,0,0);paint(out,moving(frame,false,lastCam),lastCam,w,h);
    return canvas;
   }
   const pad=38;
   if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;floor.width=w+2*pad;floor.height=h+2*pad;bg=null;}
   const follow=frame.camera==='follow'||frame.camera==='side';
   const x=follow?(frame.focus?.x||0):0,z=follow?(frame.focus?.z||0):0;
   const room=frame.camera==='side'?(frame.framing?.room??1.72):0;
   lastCam=cameraFor(frame,w/h,true);
   if(!bg||bg.mode!==frame.camera||Math.abs(x-bg.x)>2.1||Math.abs(z-bg.z)>1.85||Math.abs(room-bg.room)>.95){
    bg={mode:frame.camera,cam:lastCam,x,z,room};
    fctx.setTransform(1,0,0,1,pad,pad);fctx.fillStyle='#101c29';fctx.fillRect(-pad,-pad,w+2*pad,h+2*pad);
    paint(fctx,staticMesh,lastCam,w,h,true,pad);
   }
   out.setTransform(...(lastCam===bg.cam?IDENT:courtWarp(bg.cam,lastCam,w,h,x*.79,z*.62)));
   out.drawImage(floor,-pad,-pad);
   out.setTransform(...IDENT);paint(out,moving(frame,true,lastCam),lastCam,w,h);
   return canvas;
  },
  project(p){const a=lastCam?.project(p);return a?{x:(a.x+1)*W/2,y:(1-a.y)*H/2}:null;}
 };
}
function webgl(canvas,{sport,W,H}){
 const five=sport==='five', gl=canvas.getContext('webgl',{alpha:false,antialias:true,depth:true,powerPreference:'low-power',preserveDrawingBuffer:true});
 if(!gl)return null;
 const shaders=['attribute vec3 aPosition;attribute vec3 aColor;uniform mat4 uView;varying mediump vec3 vColor;void main(){vColor=aColor;gl_Position=uView*vec4(aPosition,1.);}','precision mediump float;varying mediump vec3 vColor;void main(){gl_FragColor=vec4(vColor,1.);}'];
 const prog=gl.createProgram();
 shaders.forEach((src,i)=>{const sh=gl.createShader(i?gl.FRAGMENT_SHADER:gl.VERTEX_SHADER);gl.shaderSource(sh,src);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));gl.attachShader(prog,sh);});
 gl.linkProgram(prog);if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog));gl.useProgram(prog);
 const loc=['aPosition','aColor'].map(x=>gl.getAttribLocation(prog,x)),view=gl.getUniformLocation(prog,'uView'),fixed=gl.createBuffer(),live=gl.createBuffer();
 let stat=null,gk=null;
 gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);gl.clearColor(.045,.078,.105,1);let lost=false,lastCam=null;
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true;}); // 2D fallback remains available after a GPU reset.
 const bind=buf=>{gl.bindBuffer(gl.ARRAY_BUFFER,buf);loc.forEach((v,i)=>{gl.enableVertexAttribArray(v);gl.vertexAttribPointer(v,3,gl.FLOAT,false,24,i*12);});};
 return {
  backend:'webgl',
  render(frame){
   if(lost||gl.isContextLost())return false;
   const skin=geometryKey(frame);
   if(gk!==skin){
     gk=skin;stat=environment(five,W,H,frame.theme,frame.street);
     gl.bindBuffer(gl.ARRAY_BUFFER,fixed);gl.bufferData(gl.ARRAY_BUFFER,stat,gl.STATIC_DRAW);
   }
   gl.viewport(0,0,canvas.width,canvas.height);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
   lastCam=cameraFor(frame,canvas.width/canvas.height,five);
   gl.uniformMatrix4fv(view,false,lastCam.matrix);bind(fixed);gl.drawArrays(gl.TRIANGLES,0,stat.length/6);
   const verts=moving(frame,five);
   bind(live);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(verts),gl.DYNAMIC_DRAW);gl.drawArrays(gl.TRIANGLES,0,verts.length/6);
   return true;
  },
  project(p){const a=lastCam?.project(p);return a?{x:(a.x+1)*W/2,y:(1-a.y)*H/2}:null;}
 };
}
function create(canvas,opts){
 try {const gpu=webgl(canvas,opts);if(gpu)return gpu;}catch(e){console.info('Signature 3D GPU backend:',e.message);}
 return soft(canvas,opts);
}
globalThis.Signature3D={create};
if(typeof module!=='undefined')module.exports={Mesh,environment,avatar,perspective,cameraFor,courtWarp};
})();
