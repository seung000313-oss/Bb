/* Signature Live 3D — local procedural meshes, no network dependencies. */
(() => {
'use strict';
const pi=Math.PI,TAU=2*pi,sub=(a,b)=>a.map((v,i)=>v-b[i]), add=(a,b)=>a.map((v,i)=>v+b[i]), mul=(a,k)=>a.map(v=>v*k),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),cross=([a,b,c],[d,e,f])=>[b*f-c*e,c*d-a*f,a*e-b*d],norm=a=>mul(a,1/(Math.hypot(...a)||1));
const colorCache=new Map(),mix=(a,b,f)=>a.map((v,i)=>v+(b[i]-v)*f),rgb=c=>{if(Array.isArray(c))return c;if(colorCache.has(c))return colorCache.get(c);const h=String(c).replace('#',''),result=(h.length===3?h.split('').map(a=>a+a).join(''):h).match(/.{2}/g)?.slice(0,3).map(a=>parseInt(a,16)/255)||[.75,.78,.8];colorCache.set(c,result);return result;};
class Mesh {
 constructor(){this.v=[];}
 tri(a,b,c,t){const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2],x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx;const d=.675+.345*Math.max(0,(x*light[0]+y*light[1]+z*light[2])/(Math.hypot(x,y,z)||1));const s=rgb(t),r=s[0]*d,g=s[1]*d,k=s[2]*d;this.v.push(a[0],a[1],a[2],r,g,k,b[0],b[1],b[2],r,g,k,c[0],c[1],c[2],r,g,k);}
 quad(a,b,c,d,t){this.tri(a,b,c,t);this.tri(a,c,d,t);}
 plane(x,z,w,l,y,c){
  // A rolling camera may straddle the near plane. Keep each turf/line span local so
  // a hidden end of the pitch cannot discard the whole visible lawn in CPU mode.
  const steps=Math.max(1,Math.ceil(Math.abs(l)/4)),dz=l/steps;
  for(let i=0;i<steps;i++){const a=z+dz*i,b=z+dz*(i+1);
    this.quad([x,y,a],[x,y,b],[x+w,y,b],[x+w,y,a],c);}
 }
 tube(a,b,r,s,c,n=6){
  const ax=norm(sub(b,a));const u=norm(cross(ax,Math.abs(ax[1])>.85?[0,0,1]:[0,1,0])),v=cross(ax,u);
  const points=Array.from({length:n},(_,i)=>add(mul(u,Math.cos(TAU*i/n)),mul(v,Math.sin(TAU*i/n))));
  for(let i=0;i<n;i++){const p=points[i],q=points[(i+1)%n],A=add(a,mul(p,r)),B=add(a,mul(q,r)),C=add(b,mul(q,s)),D=add(b,mul(p,s));this.quad(A,B,C,D,c);if(r>.23)this.tri(a,B,A,c);if(s>.23)this.tri(b,D,C,c);}
 }
 rim(x,z,r,w,y,c,az=1,a=0,b=TAU,n=48){
  for(let i=0;i<n;i++){const k=a+(b-a)*i/n,l=a+(b-a)*(i+1)/n,p=(j,d)=>[x+Math.cos(j)*(r+d),y,z+az*Math.sin(j)*(r+d)];this.quad(p(k,-w/2),p(l,-w/2),p(l,w/2),p(k,w/2),c);}
 }
 disk(x,z,r,y,c){
  for(let i=0;i<16;i++){const p=a=>[x+Math.cos(a)*r,y,z+Math.sin(a)*r];this.tri([x,y,z],p(TAU*(i+1)/16),p(TAU*i/16),c);}
 }
 ell(q,s,c,n=8,m=5,spin=0){
  const rot=p=>[q[0]+p[0]*Math.cos(spin)+p[2]*Math.sin(spin),q[1]+p[1],q[2]-p[0]*Math.sin(spin)+p[2]*Math.cos(spin)];
  const pt=(u,v)=>rot([s[0]*Math.cos(u)*Math.sin(v),s[1]*Math.cos(v),s[2]*Math.sin(u)*Math.sin(v)]);
  for(let j=0;j<m;j++)for(let i=0;i<n;i++){const u=TAU*i/n,v=pi*j/m,U=TAU*(i+1)/n,V=pi*(j+1)/m; this.quad(pt(u,v),pt(U,v),pt(U,V),pt(u,V),typeof c==='function'?c(i,j):c);}
 }
}
const light=norm([-.5,1,.6]);
const fieldLine=(m,x,z,w,l,c,y=.065,t=.24)=>{
 m.plane(x,z,w,t,y,c);m.plane(x,z+l-t,w,t,y,c);m.plane(x,z,t,l,y,c);m.plane(x+w-t,z,t,l,y,c);
};
function environment(five,W,H){
 const m=new Mesh(),w=W*.1,h=H*.1,x=-w/2,z=-h/2;
 const cream=five?'#fff0c7':'#f6ffed',dark=five?'#28354c':'#213645';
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
    if((i+k)%3===0)m.plane(xx+.18,zz+.18,.26,.27,lev+.35,'#a09186');
   }
  }
  for(let i=0;i<16;i++){const a=x+1+i*(w-2)/16;m.plane(a,sign*(h*.5+.75),w/16-.6,.7,.38,i%2?'#add973':'#517687');}
 }
 if(!five){
  const [l,t]=xy(45,42),[r,b]=xy(955,548);
  m.plane(l-7,t-5,r-l+14,b-t+10,0,'#276343');
  // The end stands, cut-through aisles, tunnel and track share the pitch camera.
  for(let side of [-1,1]){
   for(let j=0;j<5;j++){
    const a=side*(r+5.4+j*2.25),lev=.75+j*1.16;
    m.plane(a+(side<0?-2.25:0),t-5,2.25,b-t+10,lev,j%2?'#1c3445':'#263a4b');
    m.quad([a,lev-1.16,t-5],[a,lev-1.16,b+5],[a,lev,b+5],[a,lev,t-5],'#324459');
    for(let i=0;i<56;i++){
      if(i%13===1||i===27||Math.abs(i-28)<3&&j<2)continue;
      const z=t-4+i*(b-t+8)/56+rand()*.2,clr=['#e0d6bd','#d57849','#bfc4b9','#273f63','#7da5a4','#87a2b5'][Math.floor(rand()*6)];
      m.plane(a+side*(.44+rand()*.8),z,.8,.58+rand()*.4,lev+.07,clr)
    }
   }
   for(let j=0;j<10;j++){
    const x=side*(r+4.6),z=t+j*(b-t)/10,y=z+(b-t)/10-.15;
    m.quad([x,0,z],[x,0,y],[x,1.3,y],[x,1.3,z],j%2?'#d8f66b':'#132c42');
    m.quad([x-side*.04,.8,z+.8],[x-side*.04,.8,y-.8],[x-side*.04,1,y-.8],[x-side*.04,1,z+.8],j%2?'#172939':'#89bdd9');
   }
  }
  for(let i=0;i<18;i++)for(let j=0;j<16;j++){
   const green=i%2?'#348050':'#3d8953';
   const edge=.96+.06*Math.sin(Math.PI*(j+.5)/16);
   m.plane(l+(r-l)*i/18,t+(b-t)*j/16,(r-l)/18+.012,(b-t)/16+.012,.02,mul(rgb(green),edge));
  }
  for(let i=0;i<450;i++)m.plane(l+rand()*(r-l-.5),t+rand()*(b-t-.4),.18+rand()*.4,.08,.032,i%2?'#3f8858':'#377a49');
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
  const [l,t]=xy(60,48),[r,b]=xy(900,512);
  m.plane(l-1,t-1,r-l+2,b-t+2,0,'#82542f');
  for(let i=0;i<76;i++){
   const c=['#c99b62','#bd884f','#d4a56a','#d6a971','#c7945e'][Math.floor(rand()*5)];
   const xx=l+(r-l)*i/76;
   m.plane(xx,t,(r-l)/76,b-t,.021,c);
   m.plane(xx,t,.06,b-t,.028,'#956841');
   for(let j=1;j<7;j++)m.plane(xx,t+j*(b-t)/7+(rand()-.5)*5,(r-l)/76,.06,.031,'#aa7944');
  }
  fieldLine(m,l,t,r-l,b-t,cream);m.plane(-.105,t,.21,b-t,.066,cream);m.rim(0,0,6.4,.21,.066,cream);
  for(const [sign,hx] of [[-1,-38.1],[1,38.1]]){
   const edge=sign<0?l:r,key=sign<0?l:r-14;
   m.plane(key,-7.3,14,14.6,.048,sign<0?'#346880':'#8e4850');fieldLine(m,key,-7.3,14,14.6,cream,.07);
   const fx=edge-sign*14;
   m.rim(fx,0,6.3,.22,.068,cream,1,sign<0?-pi/2:pi/2,sign<0?pi/2:pi*1.5,30);
   const ca=1.16, a=sign<0?-ca:pi-ca,bb=sign<0?ca:pi+ca;
   m.rim(hx,0,21.4,.22,.069,cream,1,a,bb,38);
   const arcX=hx-sign*21.4*Math.cos(ca),az=21.4*Math.sin(ca);
   for(const t of [-1,1])m.plane(Math.min(edge,arcX),az*t,Math.abs(edge-arcX),.22,.069,cream);
   const bx=hx+sign*1.4, pole=edge+sign*2.05;
   m.tube([pole,0,0],[pole,11.5,0],.34,.29,'#506474');
   m.tube([pole,11.5,0],[bx,11.15,0],.21,.23,'#849ca8');
   m.quad([bx,9,-2.75],[bx,12.3,-2.75],[bx,12.3,2.75],[bx,9,2.75],'#abc1ca');
   m.quad([bx-.024*sign,9.15,2.52],[bx-.024*sign,12.1,2.52],[bx-.024*sign,12.1,-2.52],[bx-.024*sign,9.15,-2.52],'#d7e8ea');
   const ry=9.8;
   for(let i=0;i<22;i++){const p=j=>[hx+.94*Math.cos(TAU*j/22),ry,.94*Math.sin(TAU*j/22)];m.tube(p(i),p(i+1),.09,.09,'#f45c37',5);if(i%2===0){const a=TAU*(i+1)/22;m.tube(p(i),[hx+.52*Math.cos(a),8.48,.52*Math.sin(a)],.035,.031,'#fbf6e3',4);}}
  }
 }
 return new Float32Array(m.v);
}
// XI-R18 / two-link lower-body rig. Local axes: +z forward, +y up.
function footballer(m,p,elapsed){
 const a=p.appearance||{},h=.565*Math.min(1.08,Math.max(.932,.48+.52*(a.height||181)/181)),w=a.build==='strong'?1.08:a.build==='slim'?.93:1,
 trick=p.trick,ang=trick?Math.PI/2-trick.angle:p.face||0,s=Math.sin(ang),c=Math.cos(ang),spd=Math.min(1,(p.speed||0)/115),
 phase=TAU*(p.cycle??elapsed*.0018),swing=Math.sin(phase)*spd,bob=.105*Math.abs(Math.cos(phase))*spd,
 kit=rgb(p.color||'#ae2232'),trim=rgb(p.trim||'#ffffff'),shorts=rgb(p.shorts||'#273344'),skin=rgb(a.skin||'#cf946a'),hair=rgb(a.hair||'#39291c'),
 sock=mix(kit,[1,1,1],.30),black=[.075,.09,.123],light=[.98,.97,.91],
 slide=p.slide>0,dive=p.pose==='reach',jump=(p.jump||0),rise=p.head>0,throwT=p.throwAnim||0,
 tilt=dive?-1.03:slide?.88:0,st=Math.sin(tilt),ct=Math.cos(tilt),
 lean=!dive&&!slide&&!rise?(p.contactSide||1)*(p.fall>0?1.08*Math.min(1,p.fall/.16):.24*Math.min(1,(p.stumble||0)/.20)):0,
 sl=Math.sin(lean),cl=Math.cos(lean),
 pt=([x,y,z])=>{x*=w;const Z=z*ct-y*st,Y=z*st+y*ct,X=x*cl-Y*sl;
 return [p.x+h*(X*c+Z*s),Math.max(.087,h*(x*sl+Y*cl)+jump),p.z+h*(Z*c-X*s)]},
 limb=(u,v,r,b,col,n=6)=>m.tube(pt(u),pt(v),r*h,b*h,col,n),
 oval=(q,X,Y,Z,col,n=6,M=3)=>m.ell(pt(q),[X*h,Y*h,Z*h],col,n,M,ang);
 const x=p.x,z=p.z,ground=(dx,dz,rx,rz,y,col)=>{for(let j=0;j<12;j++){let q=i=>[x+dx+rx*Math.cos(i*TAU/12),y,z+dz+rz*Math.sin(i*TAU/12)];m.tri([x+dx,y,z+dz],q(j+1),q(j),col)}};
 ground(.42,-.30,1.06,.47,.082,'#22603f');ground(.14,-.10,.64,.335,.085,'#194b34');
 if(p.active||p.owner||p.target)m.rim(x,z,.93,.105,.11,p.active?'#dfff59':p.target?'#85e7fc':'#f4ffff',.94,0,TAU,28);
 const plant=!dive&&!slide&&!rise?p.plant:null,brace=plant?.weight||0,trap=!dive&&!slide?p.trap||0:0,
 H=2.48+bob-.125*spd-.32*brace-.15*trap-.43*(trick?.crouch||0),
 pitch=(dive||slide?0:.11+.23*spd+(p.shield?.12:0)-.32*brace),rot=.235*swing+(trick?.side||0)*.22*(trick?.spread||0);
 // Feet follow a grounded sweep and a raised recovery arc. Knees solved in sagittal plane.
 for(const sign of [-1,1]){
  const u=sign*Math.sin(phase),recovery=Math.max(0,sign*Math.cos(phase)),kick=sign===1&&p.boot>0?Math.sin(pi*Math.min(1,p.boot/.24)):0,
   hip=[sign*.295,H,-.035],reach=trick?.foot===sign?trick.reach:0,pull=trick?.pull||0,
   standard=[sign*(.39-.125*spd)-reach*.40*sign,.19+reach*.42+spd*recovery*(.93-.39*u)+kick*.94+(rise?.5:0),.02+reach*pull*1.38+spd*(1.05*u-.22*recovery)+kick*1.37+(slide?.8:0)+(sign===1?.46*trap:0)],
   ankle=plant?.k===sign?mix(standard,[(plant.x*c-plant.z*s)/(h*w),.19,(plant.x*s+plant.z*c)/h],brace):standard,
   dy=H-ankle[1],dz=ankle[2]-hip[2],L=Math.hypot(dy,dz)||1,d=Math.sqrt(Math.max(.008,1.16**2-L*L*.25)),
   knee=[sign*.33,(H+ankle[1])/2+d*dz/L,(ankle[2]+hip[2])/2+d*dy/L];
  limb(hip,knee,.254,.155,skin);limb(hip,mix(hip,knee,.56),.327,.273,shorts,7);
  limb(mix(hip,knee,.49),mix(hip,knee,.56),.279,.277,trim);
  oval(knee,.165,.175,.172,skin);
  limb(knee,mix(knee,ankle,.40),.149,.165,sock);limb(mix(knee,ankle,.40),ankle,.165,.096,sock);
  limb(mix(knee,ankle,.085),mix(knee,ankle,.20),.172,.173,light);
  let shoe=p.active?'#f8ee51':p.keeper?'#f98148':black;
  oval(add(ankle,[0,-.012,.125]),.167,.135,.327,shoe);
  limb(add(ankle,[0,-.085,-.04]),add(ankle,[0,-.074,.35]),.099,.108,black,5);
 }
 const torso=(X,Y,Z)=>[X*Math.cos(rot)+Z*Math.sin(rot),H+Y,Z*Math.cos(rot)-X*Math.sin(rot)+pitch*Y];
 // Tailored shirt: elliptical shoulder yoke, chest, waist and colour panels.
 const panel=(y0,x0,d0,y1,x1,d1,t,n=12)=>{
  const at=(j,y,X,D)=>torso(X*Math.cos(TAU*j/n),y,D*Math.sin(TAU*j/n));
  for(let i=0;i<n;i++)m.quad(pt(at(i,y0,x0,d0)),pt(at(i,y1,x1,d1)),pt(at(i+1,y1,x1,d1)),pt(at(i+1,y0,x0,d0)),typeof t==='function'?t(i):t)
 };
 panel(-.11,.51,.265,.24,.49,.29,shorts);
 panel(.23,.5,.308,.31,.475,.296,trim);
 panel(.31,.475,.296,1.31,.622,.352,i=>p.pattern==='stripe'&&[1,4,7,10].includes(i)||p.pattern==='center'&&[2,3].includes(i)?trim:kit);
 panel(1.31,.622,.352,1.47,.597,.295,kit);
 panel(1.47,.597,.295,1.59,.245,.235,kit);
 panel(1.59,.245,.235,1.65,.22,.203,trim);
 limb(torso(0,1.61,0),torso(0,1.84,.035),.161,.16,skin);
 for(const sign of [-1,1]){
  const arm=-sign*swing,up=dive||rise||throwT>0,wide=p.shield||p.boot>0||slide||(trick?.spread||0)>.28,
   armA=torso(sign*.575,1.33,.01),armB=torso(sign*(up?.94:wide?1.17:.744),up?1.91:.655+.28*spd+.30*(wide?1:0),up?.035:arm*.52-.14*spd),
   armC=torso(sign*(throwT?.305:up?1.0:wide?1.58:.704),up?2.49:.083+.645*spd+.46*arm+.30*(wide?1:0),up?(throwT?.83-throwT*2.24:.41):.255+.23*spd+arm*.67);
  const sleeve=p.pattern==='sleeve'?trim:kit;
  oval(armA,.21,.215,.216,sleeve);limb(armA,armB,.17,.134,skin);
  limb(armA,mix(armA,armB,.63),.219,.19,sleeve);limb(mix(armA,armB,.57),mix(armA,armB,.68),.195,.198,trim);
  limb(armB,armC,.14,.085,skin);oval(armC,p.keeper?.162:.105,.154,.11,p.keeper?light:skin);
 }
 let head=torso(0,2.04,.063);
 oval(head,.317,.394,.337,skin,9,5);
 oval(add(head,[0,-.036,.322]),.061,.075,.06,skin,4,3);
 for(let i of [-1,1])oval(add(head,[i*.306,-.025,.008]),.052,.079,.044,skin,4,2);
 if(a.style!=='bald'){
  const vol=['waves','curls'].includes(a.style)?.262:['fade','crop'].includes(a.style)?.155:.201;
  oval(add(head,[0,.248,-.046]),a.style==='mohawk'?.151:.345,vol,.359,hair,8,4);
  oval(add(head,[0,.069,-.202]),.305,.268,.174,hair,7,3);
  if(a.style==='bun')oval(add(head,[0,.205,-.394]),.158,.15,.177,hair);
  if(['long','locs'].includes(a.style))for(let j=-1;j<=1;j++)limb(add(head,[.19*j,.16,-.21]),add(head,[.21*j,-.39,-.28-.14*spd]),.134,.062,hair,5)
 }
 if(a.beard&&a.beard!=='none')oval(add(head,[0,-.24,.149]),a.beard==='goatee'?.118:.244,a.beard==='full'?.192:.106,.172,a.beard==='stubble'?mix(skin,hair,.49):hair);
 if(p.active){const yy=jump+h*(H+2.89);m.tri([x-.19,yy+.08,z],[x+.19,yy+.08,z],[x,yy-.18,z],'#f2ff5e')}
}


function avatar(m,p,elapsed,five){
 if(!five)return footballer(m,p,elapsed);
 const appearance=p.appearance||{},height=appearance.height?Math.min(1.085,Math.max(.917,.42+.58*appearance.height/181)):1,
  girth=appearance.build==='strong'?1.12:appearance.build==='slim'?.91:1;
 const k=five?1.14:.585,h=(p.scale||1)*k*height,zz=p.x,xp=p.z,y=p.jump||0,ang=p.face||0;
 const s=Math.sin(ang),c=Math.cos(ang),lean=p.pose==='reach'?-1.02:p.slide>0?.89:p.head>0?-.18:Math.min(.085,(p.speed||0)*.00075)*-1,
  cs=Math.cos(lean),sn=Math.sin(lean),at=([x,Y,z])=>{
   x*=girth;const bodyZ=cs*z-Y*sn,bodyY=sn*z+Y*cs;
   return[zz+(x*c+bodyZ*s)*h,Math.max(.085,bodyY*h+y),xp+(-x*s+bodyZ*c)*h]
  };
 const skin=rgb(appearance.skin||'#c99368'),kit=rgb(p.color||'#369bb1'),shorts=p.shorts?rgb(p.shorts):mix(kit,[.04,.07,.1],.46),dark=[.09,.085,.095],socks=five?[.87,.9,.94]:mix(kit,[1,1,1],.22),trim=p.trim?rgb(p.trim):mix(kit,[1,1,1],.52);
 const sp=Math.min(1,(p.speed||0)/(five?115:115)),phase=(p.cycle??elapsed*(1.25+sp*1.5))*TAU,swing=Math.sin(phase)*sp,bob=.12*sp*Math.abs(Math.cos(phase)),jump=p.jump>.12;
 const motion=(a,b,r,q,t,n)=>m.tube(at(a),at(b),r*h,q*h,t,n);
 if(!five){
   const shade=[.053,.196,.125],tip=at([0,4.7,0]);
   m.tri([zz-.48,.08,xp-.05],[tip[0]+.99,.08,tip[2]+.55],[zz+.48,.08,xp+.02],shade);
 }
 if(p.active||p.owner||p.target)m.rim(zz,xp,1.09,.16,.113,p.active?'#f1ff74':p.target?'#b8fff3':'#f3f8ff',.87,0,TAU,24);
 m.disk(zz+.19,xp-.14,.73,.091,'#183c34');
 for(const sign of [-1,1]){
  const boot=sign===1&&p.boot>0?Math.sin(Math.PI*Math.min(1,p.boot/.24)):0;
  const a=[sign*.37,2.16+bob,-.03],bend=sign*swing;
  const b=[sign*.47,1.17+Math.max(0,-bend)*.30,jump?.33:bend*.62+.18+boot*.44];
  const d=[sign*.52,.22+Math.max(0,-bend)*.63+boot*.97,jump?-.25:bend*.9-.03+boot*1.17];
  motion(a,b,.34,.235,shorts);
  motion(b,d,.217,.145,five?skin:socks);
  if(!five)motion(b,mix(b,d,.23),.223,.223,trim,5);
  const f=at(add(d,[0,-.02,.24]));m.ell(f,[.232*h,.15*h,.43*h],p.active?'#f8fb55':((p.look||0)%2?'#edfffa':dark),6,3,ang);
 }
 const cut=five?.8:.92;
 motion([0,2.03+bob,-.01],[0,2.86+bob,-.01],.57,.68,shorts,8);
 motion([0,2.66+bob,0],[0,3.94+bob,-.02],.64,.9,kit,9);
 if(!five){
  const z=p.pattern==='sash'?.47:.35;
  for(let sign of [-1,1]){
    const vertical=p.pattern==='stripe'||p.pattern==='center'||p.pattern==='lines';
    if(vertical||p.pattern==='sash'){
     const w=p.pattern==='lines'?.082:.14;
     for(let k of (p.pattern==='stripe'||p.pattern==='lines'?[-1,1]:[0])){
      const ox=(p.pattern==='sash'?-.52:k*.37),ex=(p.pattern==='sash'?.56:k*.51);
      motion([ox,2.79+bob,sign*(k?.55:.655)],[ex,3.89+bob,sign*(k?.71:.898)],w,w*1.25,trim,4);
     }
    }
  }
  motion([0,2.66+bob,0],[0,2.74+bob,0],.68,.68,trim,7);
 }
 motion([0,3.8+bob,0],[0,4.08+bob,.01],.52,.35,trim,8);
 motion([0,4+bob,0],[0,4.25+bob,.02],.26,.26,skin);
 for(const sign of [-1,1]){
  const bend=sign*swing,up=p.pose==='reach'||jump,carry=five&&p.owner&&sign===1;
  const spread=p.shield?.36:p.boot>0?.32:0;
  const a=[sign*cut,3.79+bob,0],b=[sign*(up?1.24:1.03+spread),up?4.42:3.01+sp*.15+spread*.62,up?.26:-bend*.46],
        d=[sign*(up?.88:carry?1.16:1.03+spread*1.85),up?5.03:carry?2.98:2.48+sp*.66+spread*1.03-.36*bend,up?.55:carry?.64:.18+.36*sp-bend*.68];
  motion(a,b,.26,.18,five?skin:p.pattern==='sleeve'?trim:kit);
  if(!five)motion(mix(a,b,.84),b,.21,.203,trim,5);
  motion(b,d,.173,.126,skin);
  m.ell(at(d),[.18*h,.21*h,.17*h],p.keeper?'#fffcf1':skin,5,3,ang);
 }
 m.ell(at([0,4.56+bob,.035]),[.42*h,.52*h,.42*h],skin,8,5,ang);
 const style=appearance.style||'short',hair=appearance.hair||'#272523';
 if(style!=='bald'){
  const cropped=style==='crop'||style==='fade',full=style==='waves'||style==='curls',cut=cropped?.22:full?.392:.312;
  m.ell(at([0,4.83+bob,-.09]),[(style==='mohawk'?.24:.439)*h,cut*h,.417*h],hair,7,3,ang);
  if(style==='bun')m.ell(at([0,4.94+bob,-.45]),[.24*h,.23*h,.25*h],hair,6,3,ang);
  if(style==='long'||style==='locs')for(let j=-1;j<=1;j++)motion([.225*j,4.92+bob,-.29],[.285*j,4.03+bob,-.39-.15*sp],.18,.105,hair,5)
 }
 if(appearance.beard&&appearance.beard!=='none'){
   const light=appearance.beard==='stubble',tip=appearance.beard==='goatee',thick=appearance.beard==='full',thin=appearance.beard==='mustache';
   m.ell(at([0,(thin?4.4:4.25)+bob,thin?.405:.22]),[(tip?.16:.32)*h,(thick?.298:thin?.052:.157)*h,(thin?.052:.227)*h],light?mix(skin,rgb(hair),.4):hair,6,3,ang)
 }
 if(!five&&p.active){
  for(const sign of [-1,1])m.ell(at([sign*.169,4.57+bob,.407]),[.046*h,.051*h,.047*h],dark,4,3,ang)
 }
 if(p.active){ const Y=5.62+bob; m.tri(at([-.38,Y+.27,0]),at([.38,Y+.27,0]),at([0,Y-.18,0]),'#ffeb78'); }
}
function perspective(eye,target,aspect,fov){
 const f=norm(sub(target,eye)),r=norm(cross(f,[0,1,0])),u=cross(r,f),g=1/Math.tan(fov/2),A=(390+.5)/(390-.5),B=-2*390*.5/(390-.5);
 const rd=-dot(r,eye),ud=-dot(u,eye),fd=-dot(f,eye),X=g/aspect;
 return {matrix:new Float32Array([r[0]*X,u[0]*g,f[0]*A,f[0],r[1]*X,u[1]*g,f[1]*A,f[1],r[2]*X,u[2]*g,f[2]*A,f[2],rd*X,ud*g,fd*A+B,fd]),
  project(p){const q=sub(p,eye),d=dot(q,f);return d>.5?{x:dot(q,r)*X/d,y:dot(q,u)*g/d,d}:null;}};
}
function cameraFor(frame,aspect,five){
 const close=frame.camera==='follow', focus=frame.focus||{x:0,z:0}, t=close?[focus.x*.7,0,focus.z*.55]:[0,0,0];
 if(!five){
   // A rolling rail: stay parallel to the touchline, and keep the same travel direction throughout.
   const cap=(v,m)=>Math.max(-m,Math.min(m,v)),u=cap(focus.x,45.5-Math.min(close?5.4:10.1,aspect*(close?2.56:4.45))),z=cap(focus.z,close?22:18.5);
   const lift=close?12.1:21.5, boom=close?17.1:25.3, angle=close?.794:.922;
   return perspective([u,lift,z+boom],[u,.5,z],aspect,angle)
 }
 return perspective(close?[t[0],five?46:43,t[2]+(five?30:27)]:[0,five?88:91,five?52:55],t,aspect,close?.93:.77);
}
function moving(frame,five){
 const m=new Mesh();
 for(const p of frame.players){
  if(!five&&frame.focus){
   let radius=frame.camera==='follow'?37:52;
   if(Math.abs(frame.focus.x-p.x)>radius||Math.abs(frame.focus.z-p.z)>radius)continue;
  }
  avatar(m,p,frame.time||0,five);
 }
 if(frame.ball){
  const b=frame.ball;
  m.disk(b.x+.17,b.z-.17,five?.57:.276,.097,'#182523');
  const col=five?((i,j)=>(i%5===0||j===2)?'#a04c2b':'#f4803f'):((i,j)=>((i+2*j)%7<2)?'#2e3a44':'#fff3d9');
  const rad=five?.54:.247;m.ell([b.x,Math.max(rad,b.y),b.z],[rad,rad,rad],col,9,5);
 }
 return m.v;
}
/* Devices without WebGL draw the same depth-sorted polygon meshes via Canvas. */
function soft(canvas,{sport,W,H}){
 canvas=document.createElement('canvas');
 const out=canvas.getContext('2d',{alpha:false}), floor=document.createElement('canvas'), fctx=floor.getContext('2d',{alpha:false});
 if(!out||!fctx)return null;
 const five=sport==='five', staticMesh=environment(five,W,H), lookup=new Map();
 let lastCam=null,bg=null;
 function paint(ctx,buf,cam,w,h,ground=false){
  const rows=[], m=cam.matrix, t=[];
  for(let i=0;i<buf.length;i+=18){
   let d=0,k=0;
   for(let j=i;j<i+18;j+=6){
    const x=buf[j],y=buf[j+1],z=buf[j+2],ww=m[3]*x+m[7]*y+m[11]*z+m[15];
    if(ww<.5){k=-1;break;}d+=ww;
    t[k++]=(1+(m[0]*x+m[4]*y+m[8]*z+m[12])/ww)*w*.5;
    t[k++]=(1-(m[1]*x+m[5]*y+m[9]*z+m[13])/ww)*h*.5;
   }
   if(k<0||Math.max(t[0],t[2],t[4])<0||Math.min(t[0],t[2],t[4])>w||Math.max(t[1],t[3],t[5])<0||Math.min(t[1],t[3],t[5])>h)continue;
   const area=(t[2]-t[0])*(t[5]-t[1])-(t[3]-t[1])*(t[4]-t[0]);
   if(Math.abs(area)<.13)continue;
   const r=(buf[i+3]*255+.5)|0,g=(buf[i+4]*255+.5)|0,b=(buf[i+5]*255+.5)|0, index=(r<<16)|(g<<8)|b;
   if(!lookup.has(index)){if(lookup.size>12000)lookup.clear();lookup.set(index,'rgb('+r+','+g+','+b+')');}
   const level=ground&&buf[i+1]===buf[i+7]&&buf[i+1]===buf[i+13]&&buf[i+1]<.10?1:0;
   rows.push([d,i,lookup.get(index),...t,level]);
  }
  // Depth first; ties keep the mesh author's layer order.
  rows.sort((a,b)=>b[9]-a[9]||(a[9]&&b[9]?a[1]-b[1]:b[0]-a[0]||a[1]-b[1]));
  // A subpixel overlap seals AA cracks between adjacent turf triangles.
  for(const [d,i,color,a,b,c,e,f,g,floorLayer] of rows){
   ctx.beginPath();ctx.moveTo(a,b);ctx.lineTo(c,e);ctx.lineTo(f,g);ctx.closePath();ctx.fillStyle=color;
   if(floorLayer&&buf[i+1]>=.015&&buf[i+1]<.025){
    ctx.lineJoin='round';ctx.lineWidth=1.25;ctx.strokeStyle=color;ctx.stroke();
   }
   ctx.fill();
  }
 }
 return {
  backend:'software',
  render(frame,output){
   const w=Math.min(928,output.width),h=Math.round(w*output.height/output.width);
   if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;floor.width=w;floor.height=h;bg=null;}
   // Quantized follow camera only affects the CPU background cache. All geometry shares the same camera.
   const step=five?2:.38;
   const x=Math.round((frame.focus?.x||0)/step)*step,z=Math.round((frame.focus?.z||0)/step)*step;
   const key=frame.camera==='follow'||!five?frame.camera+':'+x+':'+z:'wide';
   if(key!==bg){
    lastCam=cameraFor({...frame,focus:{x,z}},w/h,five);
    fctx.fillStyle='#101c29';fctx.fillRect(0,0,w,h);paint(fctx,staticMesh,lastCam,w,h,true);bg=key;
   }
   out.drawImage(floor,0,0);paint(out,moving(frame,five),lastCam,w,h);
   return canvas;
  },
  project(p){const a=lastCam?.project(p);return a?{x:(a.x+1)*W/2,y:(1-a.y)*H/2}:null;}
 };
}
function webgl(canvas,{sport,W,H}){
 const five=sport==='five', gl=canvas.getContext('webgl',{alpha:false,antialias:true,depth:true,powerPreference:'low-power',preserveDrawingBuffer:true});
 if(!gl)return null;
 const shaders=['attribute vec3 aPosition;attribute vec3 aColor;uniform mat4 uView;varying mediump vec3 vColor;varying mediump vec3 pitchPos;void main(){pitchPos=aPosition;vColor=aColor;gl_Position=uView*vec4(aPosition,1.);}','precision mediump float;varying mediump vec3 vColor;varying mediump vec3 pitchPos;void main(){vec3 col=vColor; if(pitchPos.y>0.008 && pitchPos.y<0.04){vec2 q=pitchPos.xz; float tone=1.03-0.17*smoothstep(0.35,1.27,length(q*vec2(.022,.041)));float grade=.026*sin(q.y*1.37)+.011*cos(4.*q.x+.23*q.y);vec3 h=fract(vec3(q.xyx)*vec3(5.42,6.73,4.79));h+=dot(h,h.zyx+3.44);float grain=fract((h.x+h.y)*h.z)-.5; col*=tone+grade+.081*grain;col+=vec3(.019,.013,-.02)*exp(-dot(q,q)*.05);}gl_FragColor=vec4(col,1.);}'];
 const prog=gl.createProgram();
 shaders.forEach((src,i)=>{const sh=gl.createShader(i?gl.FRAGMENT_SHADER:gl.VERTEX_SHADER);gl.shaderSource(sh,src);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));gl.attachShader(prog,sh);});
 gl.linkProgram(prog);if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog));gl.useProgram(prog);
 const loc=['aPosition','aColor'].map(x=>gl.getAttribLocation(prog,x)),view=gl.getUniformLocation(prog,'uView'),fixed=gl.createBuffer(),live=gl.createBuffer();
 const stat=environment(five,W,H);gl.bindBuffer(gl.ARRAY_BUFFER,fixed);gl.bufferData(gl.ARRAY_BUFFER,stat,gl.STATIC_DRAW);
 gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);gl.clearColor(.045,.078,.105,1);let lost=false,lastCam=null;
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true;}); // 2D fallback remains available after a GPU reset.
 const bind=buf=>{gl.bindBuffer(gl.ARRAY_BUFFER,buf);loc.forEach((v,i)=>{gl.enableVertexAttribArray(v);gl.vertexAttribPointer(v,3,gl.FLOAT,false,24,i*12);});};
 return {
  backend:'webgl',
  render(frame){
   if(lost||gl.isContextLost())return false;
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
if(typeof module!=='undefined')module.exports={Mesh,environment,avatar,perspective,cameraFor};
})();


