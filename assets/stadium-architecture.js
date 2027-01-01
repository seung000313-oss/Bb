/* Signature Nine : park-specific, render-only scene architecture. */
(function(root){
'use strict';
const deg=Math.PI/180, lerp=(x,y,t)=>x+(y-x)*t, seq=(n,fn)=>Array.from({length:n},(_,i)=>fn(i));
const smooth=t=>t*t*(3-2*t);
const P=(r,a,y=0)=>[r*Math.sin(a*deg),y,r*Math.cos(a*deg)];
const mix=(a,b,t)=>{
 const x=a.slice(1).match(/../g), y=b.slice(1).match(/../g);
 return '#'+x.map((z,i)=>Math.round(lerp(parseInt(z,16),parseInt(y[i],16),t)).toString(16).padStart(2,'0')).join('');
};
const defaultBowl=[[-84,-52,3,20,5],[-52,-31,2,15,5],[-31,-8,1,15,5],[8,32,1,14,5],[32,54,2,16,5],[54,84,3,19,5]];
const PALETTES={
 steel:['#273643','#455361','#617681','#d0dcd9','#627b82'],
 ivory:['#433d39','#625d54','#81766a','#e0d7c0','#738b98'],
 glass:['#21323b','#324650','#597985','#c0e9eb','#617e89'],
 brick:['#453638','#784939','#a3674c','#d9baa1','#466367'],
 blue:['#253345','#385468','#597b8f','#badde1','#4b7490'],
 green:['#20363a','#405548','#728263','#d2ceaf','#516e68'],
 earth:['#3a3432','#5f5344','#887364','#d2b891','#527581'],
 zinc:['#303b45','#45515d','#71828a','#c9ced1','#536e79'],
 timber:['#2c1a11','#4a2c1b','#6d452a','#e6bf82','#7a4a26'],
 cyber:['#04121f','#0a2c3c','#1f8f9b','#c9ffff','#0d4a58'],
 red:['#493738','#6f4447','#98595c','#edd5c4','#6b8190']
};
const packs=new Map(),cache=new Map();
function add(recipes){for(const [id,data] of Object.entries(recipes)){if(packs.has(id))throw Error('Duplicate stadium architecture: '+id);packs.set(id,data)}cache.clear()}
const axis=(a0,a1,n)=>seq(n+1,i=>lerp(a0,a1,i/n));
// v10.6: wall line behind home plate. Up to 84 deg it is the park's own foul
// wall; from there it bends (matching the wall's slope) onto the 18.5 m
// backstop arc that the pitcher screen has always drawn.
function rearRoute(route){
 const R0=s=>route(84*s),m0=s=>route(84*s)-route(83*s),BACK=18.5;
 return t=>{const n=((t+180)%360+360)%360-180,A=Math.abs(n),s=n<0?-1:1;
  if(A<=84)return route(n);if(A>=118)return BACK;
  const u=(A-84)/34,u2=u*u,u3=u2*u;
  return (2*u3-3*u2+1)*R0(s)+(u3-2*u2+u)*34*m0(s)+(-2*u3+3*u2)*BACK};
}
function build(id,route){
 const a=packs.get(id);if(!a)return null;
 const q=PALETTES[a.material||'steel'];if(!q)throw Error('Unknown palette '+a.material);
 const [base,side,edge,lit,glass]=q, C={rear:[],roof:[],bowl:[],front:[],wall:[]}, labels=[];
 const objects={}; const stamp=(type,props)=>{(objects[type]??=[]).push(props)};
 const emit=(l,p,c,level=0)=>C[l].push({p,c,level,t:'p'});
 const line=(l,p,c,w=1,level=0)=>C[l].push({p,c,w,level,t:'l'});
 const txt=(l,p,str,width,col='#f7f0de',style='label')=>C[l].push({p:[p],str,c:col,w:width,t:'t',style});
 const rr=(a,offset=0)=>route(a)+offset;
 const B=(a,o=0,y=0)=>P(rr(a,o),a,y);
 const span=(l,a0,a1,f0,f1,c,n=6,level=0)=>{
  const s=axis(a0,a1,n);emit(l,[...s.map(f0),...s.slice().reverse().map(f1)],c,level);
 };
 function box(l,x,z,w,d,h,col,y=0){
  const A=[x-w/2,y,z-d/2],B=[x+w/2,y,z-d/2],D=[x-w/2,y,z+d/2],E=[x+w/2,y,z+d/2],
   u=p=>[p[0],y+h,p[2]];
  emit(l,[D,A,u(A),u(D)],mix(col,'#111d24',.21));emit(l,[B,E,u(E),u(B)],mix(col,'#111d24',.34));
  emit(l,[u(A),u(B),u(E),u(D)],mix(col,'#dce4de',.22));emit(l,[A,B,u(B),u(A)],col);
 }
 function quad(l,x0,x1,z,y0,y1,col,level=0){
  const Z=typeof z==='function'?z:()=>z;
  emit(l,[[x0,y0,Z(x0)],[x1,y0,Z(x1)],[x1,y1,Z(x1)],[x0,y1,Z(x0)]],col,level);
 }
 function rectAt(a0,o,w,h,y,col,l='front',d=5){
  const p=B(a0,o);box(l,p[0],p[2],w,d,h,col,y);return p;
 }
 function ribbon(l,a0,a1,o,h,c,n=9,thick=.5){
  span(l,a0,a1,a=>B(a,o,h),a=>B(a,o,h+thick),c,n);
 }
 // Offset and height in this layer are intentionally graphic. The original
 // world uses the existing fence + rim point arrays for ball and wall rules.
 for(const [a0,a1,tiers,w,h,pal] of a.bowl||defaultBowl){
  const seat=pal||a.seat||'#516977', n=Math.max(3,Math.ceil((a1-a0)/3.2));
  let o=1.2,y=Math.abs((a0+a1)/2)<45?2.4:2.2;
  for(let k=0;k<tiers;k++){
   const aStart=a0+k*.30,aEnd=a1-k*.33,wk=w*(1-.08*k),y0=y+k*.08;
   span('bowl',aStart,aEnd,aa=>B(aa,o,y0-.8),aa=>B(aa,o,y0+.17),mix(base,'#131f27',.28),n);
   span('bowl',aStart,aEnd,aa=>B(aa,o,y0),aa=>B(aa,o+wk,y0+h),mix(seat,'#111921',.08+.14*k),n);
   for(let j=1;j<=5;j++){
    const u=j/6;
    line('bowl',axis(aStart,aEnd,n).map(aa=>B(aa,o+wk*u,y0+h*u+.05)),mix(seat,lit,j%2?.14:.24),.7,j%2?1:0);
   }
   const bFirst=Math.ceil((aEnd-aStart)/6);
   for(let j=0;j<=bFirst;j++){
    const aa=lerp(aStart,aEnd,j/bFirst),s=0.23;
    emit('bowl',[B(aa-s,o+.25,y0+.09),B(aa+s,o+.25,y0+.09),B(aa+s,o+wk,y0+h+.10),B(aa-s,o+wk,y0+h+.10)],mix(lit,seat,.60),j%2?1:0);
    if(j>0&&j<bFirst){
     const aw=aa-s;
     const vy0=y0+.14;
     emit('bowl',[B(aw-.46,o+.1,vy0),B(aw+.55,o+.1,vy0),B(aw+.55,o+1.1,vy0+1.28),B(aw-.46,o+1.1,vy0+1.28)],mix(base,'#0e141b',.55),1);
    }
   }
   if(k<2){const N=Math.floor((aEnd-aStart)*.55),colors=[lit,edge,'#e4d7c0','#b35f62','#dce2d9'];
    for(let j=0;j<N;j++)for(let m=1;m<=3;m++){
     const d=(Math.sin((j+1)*28.21+m*35.7+k*9.2)+1)/2, h0=(m+.12+d*.68)/4.9;
     const aa=lerp(aStart,aEnd,(j+.22+.47*d)/Math.max(N,1));
     C.bowl.push({t:'dot',p:[B(aa,o+wk*h0,y0+h*h0+.34)],c:colors[(j*7+m*3+k)%colors.length],level:m>1?1:0});
    }
   }
   const rim=y0+h+.38;
   span('bowl',aStart,aEnd,aa=>B(aa,o+wk,rim-.8),aa=>B(aa,o+wk,rim),edge,n);
   if(k+1<tiers){
    span('bowl',aStart,aEnd,aa=>B(aa,o+wk+1,rim-.15),aa=>B(aa,o+wk+1,rim+2.2),base,n);
    for(const aa of axis(aStart,aEnd,Math.max(3,n))){if(aa>=aEnd-.4)continue;
     const bb=Math.min(aEnd,aa+(aEnd-aStart)/n*.76);
     span('bowl',aa,bb,at=>B(at,o+wk+.9,rim+.12),at=>B(at,o+wk+.9,rim+1.75),mix(glass,base,.3),1,1);
    }
    ribbon('bowl',aStart,aEnd,o+wk+.75,rim-.16,a.ribbon||glass,n,.68);
   }
   if(k+1===tiers)line('bowl',axis(aStart,aEnd,n).map(aa=>B(aa,o+wk,rim+.7)),lit,1.0,1);
   o+=wk+2.9;y=y0+h+2.55;
  }
 }
 // v10.6: the bowl wraps behind home plate. Each foul-pole end segment keeps
 // its tiers, seat colour and rails, follows the backstop wall (rearRoute) and
 // narrows to a steep home-plate stand, so every camera sees one continuous
 // stadium instead of stands that stop at the foul corners.
 {
  const list=(a.bowl||defaultBowl).slice().sort((x,y)=>x[0]-y[0]);
  const L=list[0],R=list[list.length-1],wall=rearRoute(route);
  const minT=Math.min(L[2],R[2]),avg=(i)=>(L[i]+R[i])/2;
  for(const [end,side] of [[R,1],[L,-1]]){
   const [s0,s1,tiers,w,h,pal]=end,seat=pal||a.seat||'#516977';
   const aIn=side>0?s1:s0;                       // where the segment's own seats stop
   for(let k=0;k<tiers;k++){
    const a0=Math.abs(aIn)-(side>0?.33:.30)*k;   // meet the end segment exactly
    const N=Math.max(8,Math.ceil((180-a0)/2.4));
    const A=axis(a0,180,N).map(t=>t*side);
    const blend=t=>smooth(Math.min(1,Math.max(0,(Math.abs(t)-120)/58)));
    const depth=t=>lerp(1,.62,smooth(Math.min(1,Math.max(0,(Math.abs(t)-a0)/(132-a0)))));
    const geo=t=>{const b=blend(t),ww=lerp(w,avg(3),b),hh=lerp(h,avg(4),b),sd=depth(t);
     let o=1.2,y=2.2,out=null;
     for(let j=0;j<=k;j++){const fade=j>=minT?1-b:1,wj=ww*(1-.08*j)*sd*fade,y0=y+j*.08;
      if(j===k){out={o,wk:wj,y0,h:hh};break}
      o+=wj+2.9*sd;y=y0+hh+2.55}
     return out};
    const Bk=(t,u,v,dy=0)=>{const g=geo(t);return P(wall(t)+g.o+g.wk*u,t,g.y0+g.h*v+dy)};
    const strip=(l,f0,f1,c,level=0,step=3)=>{for(let i=0;i<N;i+=step){const s=A.slice(i,Math.min(N,i+step)+1);emit(l,[...s.map(f0),...s.slice().reverse().map(f1)],c,level)}};
    strip('bowl',t=>Bk(t,0,0,-.8),t=>Bk(t,0,0,.17),mix(base,'#131f27',.28));
    strip('bowl',t=>Bk(t,0,0),t=>Bk(t,1,1),mix(seat,'#111921',.08+.14*k));
    for(let j=1;j<=5;j++){const u=j/6;line('bowl',A.map(t=>Bk(t,u,u,.05)),mix(seat,lit,j%2?.14:.24),.7,j%2?1:0)}
    // stairs every ~7 m of arc, as in the main bowl
    let run=0;for(let i=1;i<N;i++){const p=Bk(A[i-1],0,0),q=Bk(A[i],0,0);run+=Math.hypot(q[0]-p[0],q[2]-p[2]);
     if(run<7)continue;run=0;const t=A[i],s=.18*side;
     emit('bowl',[Bk(t-s,.02,0,.09),Bk(t+s,.02,0,.09),Bk(t+s,1,1,.10),Bk(t-s,1,1,.10)],mix(lit,seat,.60),i%2)}
    if(k<2){const colors=[lit,edge,'#e4d7c0','#b35f62','#dce2d9'];
     for(let i=0;i<N;i++)for(let m=1;m<=3;m++){
      const d=(Math.sin((i+1)*28.21+m*35.7+k*9.2)+1)/2,h0=(m+.12+d*.68)/4.9,t=lerp(A[i],A[i+1]||A[i],.22+.47*d);
      C.bowl.push({t:'dot',p:[Bk(t,h0,h0,.34)],c:colors[(i*7+m*3+k)%colors.length],level:m>1?1:0});
     }}
    strip('bowl',t=>Bk(t,1,1,.38-.8),t=>Bk(t,1,1,.38),edge);
    if(k+1<tiers){
     strip('bowl',t=>{const g=geo(t);return P(wall(t)+g.o+g.wk+depth(t),t,g.y0+g.h+.23)},t=>{const g=geo(t);return P(wall(t)+g.o+g.wk+depth(t),t,g.y0+g.h+2.58)},base);
     line('bowl',A.map(t=>{const g=geo(t);return P(wall(t)+g.o+g.wk+.75*depth(t),t,g.y0+g.h+.4)}),a.ribbon||glass,1.3);
    }else line('bowl',A.map(t=>Bk(t,1,1,1.08)),lit,1.0,1);
   }
  }
 }
 // Some stadiums carry a roof only on occupied stands. This ends at the
 // stated angle and deliberately leaves the documented exterior daylight.
 for(const [a0,a1,o,y,d=10,c=base] of a.canopies||[]){
  const n=Math.max(5,Math.ceil((a1-a0)/4));
  span('front',a0,a1,aa=>B(aa,o,y),aa=>B(aa,o+d,y+1),c,n);
  line('front',axis(a0,a1,n).map(aa=>B(aa,o,y+.01)),lit,1.9);
  for(const aa of axis(a0,a1,Math.ceil(n*.65)))line('front',[B(aa,o+d-1,y+.7),B(aa,o+d-1,y-7.6)],edge,.95,1);
 }
 const lroof='roof';
 if(a.roof){
  const conf=a.roof, style=conf.style;
  if(style==='rings'||style==='oval'||style==='gap'){
   // Relative truss/catwalk positions only; dimensions are unmeasured.
   const [cx,cz]=conf.center||[0,36], radius=conf.radius||143, zR=conf.zRadius||119, wall=conf.wall||32, peak=conf.peak||67;
   const V=(r,t)=>[cx+radius*r*Math.sin(t*deg),wall+(peak-wall)*Math.sqrt(Math.max(0,1-r*r))+(conf.tilt||0)*r*Math.cos(t*deg),cz+zR*r*Math.cos(t*deg)];
   const N=style==='rings'?28:24;
   const turns=axis(-180,180,N);
   const steps=[0,.32,.55,.76,.91,1];
   for(let k=1;k<steps.length;k++)for(let i=0;i<N;i++){
    const A=turns[i],D=turns[i+1],p=[V(steps[k-1],A),V(steps[k-1],D),V(steps[k],D),V(steps[k],A)];
    if(style==='gap'&&Math.abs((A+D)/2)>152&&k===5)continue;
    emit(lroof,p,mix(conf.col||'#b7c7cc',conf.underside||'#3b5260',.16+.23*steps[k]+(i%2)*.026));
   }
   for(const f of (conf.cats||[.72,.93]))line(lroof,turns.map(t=>{const p=V(f,t);p[1]-=f<.5?4.6:3.7;return p}),conf.truss||lit,style==='rings'?2.15:1.45);
   for(let i=0;i<N;i+=2){
    const A=turns[i];line(lroof,steps.map(r=>V(r,A)),conf.truss||lit,1.1,1);
    if(i%4===0){const p=V(.99,A),b=[p[0],style==='gap'?24:8,p[2]];line(lroof,[p,b],edge,2,1)}
   }
   stamp('roof',{style,layers:steps.length-1,catwalks:(conf.cats||[]).length});
  }else if(style==='fan'){
   const wall=conf.wall||38,peak=conf.peak||70,fan=axis(-103,103,16);
   const f=(r,t)=>[r*Math.sin(t*deg),wall+(peak-wall)*(1-r/175),-28+r*Math.cos(t*deg)];
   for(let i=0;i<fan.length-1;i++){
    const x=fan[i],z=fan[i+1],r=[0,52,104,156,178];
    for(let j=1;j<r.length;j++)emit(lroof,[f(r[j-1],x),f(r[j-1],z),f(r[j],z),f(r[j],x)],mix(conf.col||'#77878c',conf.underside||'#31444c',(i%4)*.071+.14));
    line(lroof,r.map(y=>f(y,x)),conf.truss||lit,1.8,i%2?1:0);
   }
   for(const r of [88,149,173])line(lroof,fan.map(t=>f(r,t)),edge,2.1);
   stamp('roof',{style,ribs:fan.length-1});
  }else{
   // Fixed/slide/gable canopies share primitives but not silhouettes,
   // pitch, glazing, span or open segments.
   const span=conf.span||124, zS=conf.z0||-30, z0=Math.min(zS,-60),z1=conf.z1||169,wall=conf.wall||34,peak=conf.peak||72;
   const r=(x,z)=>{
    const u=x/span, roof=style==='single-span'?1-(u+1)*.38:style==='glass-gable'?1-Math.abs(u):style==='two-panel'?Math.pow(1-Math.abs(u),.45):Math.sqrt(1-Math.min(1,u*u));
    return [x,wall+(peak-wall)*roof+(conf.slope||0)*(Math.max(z,zS)-zS)/(z1-zS),z]   // v10.6: 홈 뒤 관중석까지 지붕 연장
   };
   const x=axis(-span,span,style==='glass-gable'?10:12), z=axis(z0,z1,12);
   for(let i=0;i<x.length-1;i++)for(let j=0;j<z.length-1;j++){
    if(conf.open&&z[j]>=zS&&z[j]/z1>conf.open[0]&&z[j]/z1<conf.open[1]&&Math.abs(x[i]/span)<.64)continue;
    const glassPanel=(conf.lightSlots||[]).some(k=>k===i||k===i-1);
    emit(lroof,[r(x[i],z[j]),r(x[i+1],z[j]),r(x[i+1],z[j+1]),r(x[i],z[j+1])],glassPanel?mix('#c8e7e8',glass,.45):mix(conf.col||'#8e9ea5',conf.underside||'#35505e',.19+(i%3)*.035+(j%2)*.025));
   }
   for(let j=0;j<z.length;j+=2){
    const rr=x.map(t=>r(t,z[j]));line(lroof,rr,conf.truss||lit,1.45);
    if(j%4===0){const lower=rr.map(p=>[p[0],p[1]-4.4,p[2]]);line(lroof,lower,edge,1.6);
     for(let i=0;i<rr.length-1;i+=2)line(lroof,[lower[i],rr[i+1],lower[i+2]],edge,.85,1)}
   }
   for(let i=0;i<x.length;i+=3)line(lroof,z.map(t=>r(x[i],t)),conf.truss||lit,1.4,1);
   for(const s of [-1,1])for(let j=0;j<z.length;j+=3){const a=r(s*(span-6),z[j]);line(lroof,[a,[a[0],conf.openSides?22:4,a[2]]],edge,2)}
   stamp('roof',{style,open:conf.open||null,glazing:conf.lightSlots||[]})
  }
 }
 function board(A,op=0){
  const {a0,w=33,h=10,y=22,o=23,title='BALLPARK',kind='video',shape='rectangle',post=2,col=base,screen='#182d42',strip='#29465d'}=A;
  const p=B(a0,o),x=p[0],z=p[2],d=2;
  for(let i=0;i<post;i++){
   const xx=post===1?x:x+lerp(-w*.31,w*.31,i/(post-1));
   box('front',xx,z+1.45,1.45,3.8,y,col);
  }
  if(shape==='hex'){
   const V=(k,n,zz)=>[x+k*w,y+n*h,zz], hex=(zz)=>[V(-.34,0,zz),V(.34,0,zz),V(.50,.51,zz),V(.34,1,zz),V(-.34,1,zz),V(-.50,.51,zz)];
   emit('front',hex(z+.46),mix(col,lit,.2));emit('front',hex(z-.40),col);
   line('front',[...hex(z-.45),hex(z-.45)[0]],lit,1.6);
  }else box('front',x,z,w,d,h,col,y);
  const low=y+h*.16, high=y+h*.87,gap=kind==='manual'?0.16:0.06;
  quad('front',x-w*(shape==='hex'?.31:(.5-gap)),x+w*(shape==='hex'?.31:(.5-gap)),z-d*.54,low,high,kind==='manual'?'#203b35':kind==='clock'?'#102a34':screen);
  if(kind!=='manual')quad('front',x-w*(shape==='hex'?.31:.46),x+w*(shape==='hex'?.31:.46),z-d*.57,low+h*.1,low+h*.22,strip);
  if(kind==='manual')for(let r=0;r<3;r++){
   line('front',[[x-w*.31,low+1.3*r,z-1.17],[x+w*.31,low+1.3*r,z-1.17]],edge,.8,1);
   for(let i=0;i<9;i++){const L=x-w*.29+w*.06*i;quad('front',L,L+w*.047,z-1.20,low+.22+1.3*r,low+1+1.3*r,'#465549',1)}
  }
  if(kind==='clock'){
   const rad=h*.24,cz=z-1.30,cy=y+h+rad*.45;
   emit('front',seq(20,i=>[x+Math.cos(i*Math.PI/10)*rad,cy+Math.sin(i*Math.PI/10)*rad,cz]),lit);
   line('front',[[x,cy+rad*.7,cz-.1],[x,cy,cz-.1],[x+rad*.58,cy-rad*.27,cz-.1]],'#2e3c41',1.45);
  }
  const span=w*(shape==='hex'?.31:(.5-gap)),zz=z-1.19;
  C.front.push({t:'boardContent',p:[[x-span,low,zz],[x+span,low,zz],[x+span,high,zz],[x-span,high,zz]],title,c:lit,op});
  stamp('board',{a:a0,w,h,y,kind,shape,title});
 }
 for(const [i,x] of (a.boards||[]).entries())board(x,i);
 for(const Tower of a.towers||[]){
  const [aa,o,y,head=8,c=edge]=Tower,p=B(aa,o),x=p[0],z=p[2];
  line('front',[[x-1.12,0,z],[x-.62,y,z]],c,1.5);line('front',[[x+1.12,0,z],[x+.62,y,z]],c,1.5);
  for(let f=4;f<y-4;f+=6)line('front',[[x-.9,f,z],[x+.9,f+5.7,z]],c,.8,1);
  box('front',x,z,head,2.1,2.55,c,y);
  for(let j=0;j<2;j++)for(let i=0;i<6;i++){const px=x-head*.41+i*head*.16;quad('front',px,px+head*.115,z-1.1,y+.42+j*1.05,y+1.10+j*1.05,'#f6eec9',1)}
  stamp('tower',{a:aa,y});
 }
 function landmark(A){
  const {type,a:a0=0,o=20,w=24,h=10,y=0,col=side,n=8,title='',zshift=0}=A,p=B(a0,o),x=p[0],z=p[2]+zshift;
  stamp(type,{a:a0,o,w,h,y,title});
  if(type==='warehouse'||type==='brickline'||type==='town'||type==='hotel'){
   const N=type==='town'?Math.max(4,n):1;
   for(let k=0;k<N;k++){
    const xx=x-w/2+w*(k+.5)/N,ww=w/N*(N===1?1:.89),hh=h*(type==='town'?.79+.14*(k%3):1);
    box('rear',xx,z,ww,A.d||8,hh,col,y);
    const rows=Math.max(2,Math.round(hh/3.1)),cols=Math.min(26,Math.max(2,Math.round(ww/3.3))),pz=z-(A.d||8)/2-.022;
    for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){
     const xx0=xx-ww*.44+(i+.2)*ww*.88/cols, yy=y+1.15+j*hh*.86/rows;
     quad('rear',xx0,xx0+ww*.48/cols,pz,yy,yy+hh*.53/rows,j%3===0?mix(glass,'#e5cd95',.12):mix(base,glass,.36),i%2?1:0);
    }
    if(type==='town'){emit('rear',[[xx-ww/2,y+hh,z-4],[xx+ww/2,y+hh,z-4],[xx+ww*.25,y+hh+2.5,z],[xx-ww*.28,y+hh+2.5,z]],base)}
    if(N===1){for(let j=1;j<rows;j++)line('rear',[[xx-ww/2,y+j*hh/rows,pz],[xx+ww/2,y+j*hh/rows,pz]],mix(col,lit,.25),.75,1)}
   }
   if(title)txt('front',[x,y+h+.85,z-4.3],title,w*.78,lit);
  }else if(type==='windows'||type==='frame'){
   const N=Math.max(5,n);
   for(let i=0;i<N;i++){
    const xx=x-w/2+i*w/N,step=w/N;
    quad('rear',xx,xx+step*.975,z,y,y+h,A.transparent?'rgba(119,171,184,.24)':type==='windows'?mix(glass,'#b4d6d7',(i%4)*.04+.07):mix(glass,base,.23),0);
    line('rear',[[xx,y,z-.06],[xx,y+h,z-.06]],lit,i%3===0?1.65:.85);
    if(i%2===0)line('rear',[[xx,y,z-.07],[xx+step,y+h,z-.07]],edge,.85,1);
   }
   for(let i=0;i<5;i++)line('rear',[[x-w/2,y+i*h/4,z-.1],[x+w/2,y+i*h/4,z-.1]],i%2?edge:lit,1.05,1);
   if(title)txt('front',[x,y+h+1,z-.7],title,w*.8,lit);
  }else if(type==='fountain'||type==='pool'||type==='garden'||type==='plaza'){
   const floor=type==='fountain'||type==='pool'?'#3c99b3':type==='garden'?'#305c42':col;
   box('front',x,z,w,A.d||9,Math.max(.65,type==='pool'?1.3:1.4),floor,y);
   const zf=z-(A.d||9)/2,yTop=y+1.6;
   line('front',[[x-w*.48,yTop,zf],[x+w*.48,yTop,zf]],type==='garden'?'#9aa679':'#b2d9d4',1.7);
   const N=type==='fountain'?Math.max(6,n):type==='garden'?n:Math.min(7,n);
   for(let i=0;i<N;i++){
    const at=x-w*.43+w*.86*i/Math.max(N-1,1);
    if(type==='fountain'){
     const ht=h*(.56+.35*Math.sin((i+.6)/N*Math.PI));
     line('front',seq(9,k=>[at+.59*Math.sin(k*Math.PI/8),y+1.5+ht*Math.sin(k*Math.PI/8),z-1.5*k/8]),i%2?'#8bd6e6':'#eff7ef',1.05,i%3?1:0);
    }else if(type==='garden'){
     const ht=h*(.75+.2*Math.sin(i*5.1));
     emit('front',[[at-1.25,yTop,zf],[at+.75,yTop,zf],[at+1.2,yTop+ht*.46,zf],[at-.18,yTop+ht,zf],[at-1.45,yTop+ht*.47,zf]],i%2?'#477b50':'#366543',i%2);
    }else{const z1=zf+(A.d||9)*.29;line('front',[[at-1,yTop,z1],[at+1.7,yTop,z1+.9]],type==='pool'?'#92e1eb':'#9caaa4',1.1,1)}
   }
   if(type==='pool'){
    for(const s of [-1,1]){box('front',x+s*(w*.45),z+1,3.3,3.2,.7,lit,yTop);line('front',[[x+s*w*.48,yTop,zf],[x+s*w*.48,yTop+1.8,zf],[x+s*w*.34,yTop+1.8,zf]],'#d8eee9',1.25)}
   }
   if(title)txt('front',[x,yTop+1.1,z-4.9],title,w*.9,lit);
  }else if(type==='walkbridge'){
   const cy=y+h*.79, deck=z-1.85, count=Math.max(4,n);
   box('front',x,z,w,5,1.15,col,y);
   for(const s of [-1,1])box('front',x+s*w*.43,z,2.3,4,Math.max(.6,y),mix(col,base,.28));
   line('front',[[x-w*.48,cy,deck],[x+w*.48,cy,deck]],lit,1.65);
   for(let i=0;i<count;i++){
    const a0=x-w*.48+w*.96*i/count,a1=x-w*.48+w*.96*(i+1)/count;
    line('front',[[a0,y+.78,deck],[a0,cy,deck],[a1,y+.78,deck]],edge,.93,i%2);
   }
   if(title)txt('front',[x,cy+.64,deck],title,w*.92,lit);
  }else if(type==='skyarch'){
   const depth=z-2;
   const V=(r,ht)=>axis(-90,90,20).map(t=>[x+r*Math.sin(t*deg),y+ht*Math.cos(t*deg),depth]);
   emit('rear',[...V(w*.50,h),...V(w*.432,h*.87).reverse()],col);
   line('rear',V(w*.50,h),lit,1.35);
  }else if(type==='pinwheels'){
   for(let j=0;j<5;j++){
    const x0=x+w*(j-2)*.23,y0=y+h*(.65+(j%2)*.27);
    const c=['#f08067','#e6d99a','#99c5db','#ecd4a0','#8dbab0'][j];
    line('front',[[x0,y-.8,z],[x0,y0,z]],edge,.9);
    for(let i=0;i<5;i++){
     const t=(i*72+j*12)*deg,r=h*.43;
     emit('front',[[x0,y0,z-1.35],[x0+r*Math.cos(t),y0+r*Math.sin(t),z-1.35],[x0+r*.59*Math.cos(t+.55),y0+r*.59*Math.sin(t+.55),z-1.35]],c,0);
    }
   }
  }else if(type==='berm'||type==='ivyfront'){
   const D=A.d||12;
   const spine=seq(19,j=>{const t=j/18;return [x+(t-.5)*w,y+h*.95*Math.sin(t*Math.PI),z+4.2]});
   const foot=spine.map(q=>[q[0],y,q[2]-D]);
   emit('front',[...foot,...spine.slice().reverse()],col);
   for(let j=1;j<5;j++){
    const t=j/5;line('front',foot.map((q,i)=>q.map((k,o)=>lerp(k,spine[i][o],t))),mix(col,'#a5b29b',.21),.75,1);
   }
   if(title)txt('front',[x,y+h+1,z],title,w*.76,lit);
  }else if(type==='tank'){
   box('front',x,z,w,5,Math.max(1.7,h),mix(glass,'#528ca2',.45),y);
   box('front',x,z+1,w*.93,4,.58,'#74abbb',y+1.65);
   for(let j=0;j<6;j++)line('front',[[x+w*(j/5-.5),y,z-2.52],[x+w*(j/5-.5),y+1.8,z-2.52]],lit,.78,1);
   if(title)txt('front',[x,y+2.38,z-2.6],title,w*.92,lit);
  }else if(type==='river'){
   emit('rear',[[x-w/2,y,z-14],[x+w/2,y,z-14],[x+w*.63,y,z+11],[x-w*.63,y,z+11]],'#3e788e');
   for(let j=0;j<9;j++)line('rear',[[x-w*.46+1.2*j,y+.02,z-12+j*2.3],[x+w*.44-1.2*j,y+.02,z-11+j*2.3]],j%2?'#4d8291':'#7297a0',.75,1);
  }else if(type==='bridge'||type==='tracks'){
   const zf=z-1.2,cy=y+h*.85;
   if(type==='tracks'){
    for(const yy of [y+.3,y+h*.7])line('rear',[[x-w/2,yy,zf],[x+w/2,yy,zf]],edge,2.6);
    for(let j=0;j<n;j++){const xx=x-w/2+w*(j+.5)/n;
     line('rear',[[xx,y,zf],[xx,y+h*1.05,zf]],edge,1.55,1);
     line('rear',[[xx-2.9,y,zf],[xx,y+.55*h,zf],[xx+2.9,y,zf]],edge,.9,1);
    }
   }else{
    const cy=t=>y+1.9+(h-1.9)*(4*Math.pow(t-.5,2)), cL=x-w*.33,cR=x+w*.33;
    box('rear',x,z,w,4,.85,col,y);
    for(const s of [-1,1]){const xx=x+s*w*.33;
     for(const q of [-1,1])box('rear',xx+q*1.9,z,1.18,4,h,col,y);
     for(const f of [.1,.35,.69,.93])box('rear',xx,z,5.15,3.7,.67,col,y+h*f);
     line('rear',[[xx-1.9,y+h*.19,zf],[xx+1.9,y+h*.42,zf],[xx-1.9,y+h*.70,zf],[xx+1.9,y+h*.91,zf]],mix(col,lit,.48),1.05,1);
     line('rear',[[xx+s*w*.17,y+1.6,zf],[xx,y+h,zf]],col,1.8);
    }
    for(const f of [-1,1])line('rear',seq(21,i=>[lerp(cL,cR,i/20),cy(i/20)+f*.35,zf+f*.55]),mix(col,lit,.24),1.95);
    for(let i=0;i<n;i++){const t=(i+.5)/n,xx=lerp(cL,cR,t);
     line('rear',[[xx,y+.75,zf], [xx,cy(t),zf]],mix(col,lit,.40),.92,1)
    }
   }
  }else if(type==='arch'||type==='gate'){
   const zf=z-1.8, C=col, a=w*.5,b=w*.38;
   const curve=(rr,H)=>axis(-90,90,18).map(t=>[x+rr*Math.sin(t*deg),y+H*Math.cos(t*deg),zf]);
   emit('front',[...curve(a,h),...curve(b,h*.81).reverse()],C);
   line('front',curve(a,h),'#dcc9ad',1.45);
   for(const s of [-1,1])box('front',x+s*(a-b*.15),z,Math.max(2,w*.12),4,4,C,y-3.9);
   if(title)txt('front',[x,y+h+1.4,z-2],title,w*.77,lit);
  }else if(type==='rocks'){
   for(let i=0;i<n;i++){
    const ci=x-w*.46+w*.92*(i+.5)/n,ww=w/n*1.10,hh=h*(.39+.56*Math.sin((i+.5)/n*Math.PI)),zz=z+1.1*Math.sin(i*.62);
    emit('front',[[ci-ww,y,zz],[ci-ww*.54,y+hh*.72,zz+.1],[ci+ww*.19,y+hh,zz],[ci+ww*.83,y+hh*.63,zz-1.1],[ci+ww,y,zz]],mix(col,'#ca9f72',(i%5)*.072));
    line('front',[[ci+ww*.19,y+hh,zz-.08],[ci+ww*.33,y+hh*.45,zz-.22],[ci-ww*.15,y,zz-.4]],mix(col,'#25292a',.30),1.9,1);
   }
   for(let j=0;j<4;j++)line('front',[[x-2.4+j*1.45,y+h*.61,z-2],[x+(-2.4+j*1.45)*.9,y+.56,z-2.7]],'#8ccbdb',1.25);
  }else if(type==='wheel'){
   const r=h*.49,cy=y+r,w0=x,z0=z-1.2;
   line('front',seq(29,i=>[w0+r*Math.cos(i*Math.PI/14),cy+r*Math.sin(i*Math.PI/14),z0]),lit,2.3);
   for(let i=0;i<14;i++){const b=i*Math.PI/7,pt=[w0+r*Math.cos(b),cy+r*Math.sin(b),z0];line('front',[[w0,cy,z0],pt],edge,1.05,1);box('front',pt[0],z,1.2,1,1.2,i%2?lit:col,pt[1]-.9)}
   line('front',[[w0-r*.65,y,z0],[w0,cy,z0],[w0+r*.62,y,z0]],lit,1.65);
  }else if(type==='stacks'){
   for(let j=0;j<2;j++){const xx=x+((j-.5)*w);box('front',xx,z,3.4,5,h,col,y);for(let i=0;i<4;i++)box('front',xx,z-.2,3.54,5.12,.28,lit,y+h*.27+i*h*.18)}
  }else if(type==='crown'||type==='bell'||type==='apple'||type==='slide'||type==='gate-icon'||type==='sign'){
   if(type==='crown'){
    const t=axis(-1,1,10).map((u,i)=>[x+u*w/2,y+h*(i%2?.39:.89),z]);
    emit('front',[[x-w/2,y,z],...t,[x+w/2,y,z]],'#ddb755');line('front',t,'#f6de8e',1.5);
   }else if(type==='bell'){
    emit('front',[[x-w*.47,y+.6,z],[x-w*.32,y+h*.55,z],[x-w*.20,y+h*.87,z],[x,y+h,z],[x+w*.20,y+h*.88,z],[x+w*.32,y+h*.56,z],[x+w*.47,y+.6,z]],'#c4e3df');
    line('front',[[x+.3,y+h*.61,z-.07],[x-.7,y+h*.33,z-.07],[x+.1,y+h*.21,z-.07],[x-.4,y+.62,z-.08]],'#344d58',1.6);
   }else if(type==='apple'){
    emit('front',seq(26,i=>{const t=i*Math.PI/13;return[x+w*.46*Math.cos(t)*(1-.11*Math.sin(t)),y+h*.53+h*.38*Math.sin(t),z]}),'#b63939');
    emit('front',[[x+.12,y+h*.87,z-.1],[x+w*.30,y+h*1.13,z-.1],[x+w*.36,y+h*.91,z-.1]],'#4d8753');
   }else if(type==='slide'){
    const cs=seq(25,i=>{const r=i/24,t=r*Math.PI*2;return[x+Math.cos(t)*w*.42,y+h*(1-r),z+Math.sin(t)*2]});
    line('front',cs,'#c59f5d',5);line('front',cs,'#e6c17a',2.2);
    line('front',[[x-w*.35,y,z],[x-w*.35,y+h,z],[x+w*.24,y+h,z],[x+w*.24,y,z]],lit,1.65);
   }else{box('front',x,z,w,3,h,col,y)}
   if(title)txt('front',[x,y+h+.65,z-1.9],title,w*.97,lit);
  }else if(type==='skyline'||type==='mounts'){
   const N=n||11,zf=z+w*.08;
   if(type==='mounts'){
    for(let i=0;i<2;i++){
     const Z=zf+i*9, xx=x-0.5*w, HH=h*(1-.19*i),points=seq(18,j=>[xx+j*w/17,y+5+HH*(.39+.26*Math.sin(j*.94+i)+.17*Math.sin(j*2.16)),Z]);
     emit('rear',[[xx,y,Z],...points,[xx+w,y,Z]],mix(col,glass,.10+i*.16));
    }
   }else for(let i=0;i<N;i++){
    const xx=x-w/2+w*(i+.5)/N, ht=h*(.32+.64*(.5+.5*Math.sin(i*4.13))),ww=w/N*.70;
    box('rear',xx,zf+(i%3)*3,ww,ww*.75,ht,mix(col,base,.08*(i%3)),y);
    if(i%3===0){line('rear',[[xx,y+ht,zf-ww*.4],[xx,y+ht+Math.min(8,ht*.15),zf-ww*.4]],edge,.8,1)}
   }
  }else throw Error('Unsupported architecture landmark: '+type);
 }
 for(const m of a.landmarks||[])landmark(m);
 for(const d of a.wall||[]){
  const [style,a0,a1,c='#315742']=d;
  if(style==='ivy'){
   for(let j=0;j<34;j++){
    const b0=lerp(a0,a1,j/34),b1=lerp(a0,a1,(j+1)/34);
    const h=route.wall(Math.min(44.99,(b1+b0)*.5)),top=h*(.76+.16*Math.abs(Math.sin(j*1.7)));
    span('wall',b0,b1,aa=>B(aa,-.05,h*.13),aa=>B(aa,-.05,top),mix(c,'#6d8b4e',(j%5)*.07),1,j%2?1:0)
   }
  }
  if(style==='seams'){
   const n=Math.ceil((a1-a0)/3.2);for(const a2 of axis(a0,a1,n)){const h=route.wall(Math.min(44.99,a2));line('wall',[B(a2,-.018,.15),B(a2,-.018,h-.12)],c,.84,1)}
  }
  stamp(style,{a0,a1});
 }
 const faces=Object.fromEntries(Object.entries(C).map(([k,x])=>[k,x.length]));
 return {id,layers:C,objects,faces,horizon:a.horizon,dirt:a.dirt,notes:a.notes||[]};
}
function forPark(id,get,wall){
 if(!packs.has(id))return null;
 if(!cache.has(id)){const f=a=>get(a);f.wall=wall;cache.set(id,build(id,f))}
 return cache.get(id);
}
function draw(scene,layer,io){
 if(!scene)return 0;let count=0;
 for(const x of scene.layers[layer]||[]){
  if(x.level&&io.w<610)continue;
  if(x.t==='p'){io.poly(x.p,x.c);count++}
  else if(x.t==='l'){io.line(x.p,x.c,Math.min(4,Math.max(.6,x.w*io.w/1050)));count++}
  else if(x.t==='boardContent'){
   if(io.board?.(x.p.map(io.pt),x.c,x.op,x.title))count++;
  }
  else{
   const q=io.pt(x.p[0]);if(!q||q.x<0||q.x>io.w||q.y<0||q.y>io.h)continue;
   if(x.t==='dot'){const n=Math.min(2.2,Math.max(.65,q.k*.32));io.ctx.fillStyle=x.c;io.ctx.fillRect(q.x,q.y,n,n*.82);count++;continue}
   const label=x.style==='score'||x.style==='smallScore'?io.score():x.str;
   if(!label)continue;const ctx=io.ctx,w=q.k*x.w;
   ctx.save();ctx.fillStyle=x.c;ctx.textAlign='center';ctx.textBaseline='middle';
   ctx.font='700 '+Math.max(5,Math.min(x.style==='score'?26:15,w/Math.max(6,label.length*.7)))+'px system-ui,sans-serif';
   ctx.fillText(label,q.x,q.y,w);ctx.restore();count++;
  }
 }
 return count;
}
root.NineParkArchitecture={add,forPark,draw,rearRoute,get ids(){return [...packs.keys()]},get recipe(){return Object.fromEntries(packs)}};
if(typeof module!=='undefined')module.exports=root.NineParkArchitecture;
})(globalThis);
