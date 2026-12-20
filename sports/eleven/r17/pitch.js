/* Field optics: fixed sideline azimuth + soft boom. Camera follows the ball, never rotates the controls. */
globalThis.SF11Camera=(()=>{
 const clip=(n,a,b)=>Math.max(a,Math.min(b,n));
 function create({fieldW=105,fieldH=68}={}){return {x:fieldW*.5,y:fieldH*.5,scale:0,mode:'near',raw:null,fieldW,fieldH,initialized:false}}

 function verticalStep(c,b,p,w,h,dt,opts){
  const F=c.fieldW,H=c.fieldH,street=F<60,ov=opts.mode==='overview',sy=.83;
  const fit=Math.min(w/(H+7),h/(F*sy+11));
  const vx=clip(b.vx||0,-23,23),vy=clip(b.vy||0,-18,18);
  const q=!ov&&opts.target?.t===p?.t?opts.target:null;
  const qx=q?clip(q.x-b.x,-28,28):0,qy=q?clip(q.y-b.y,-18,18):0;
  const span=street?16.7:29.4;
  let scale=ov?fit:Math.min(w/(span+Math.min(7,Math.abs(vy)*.22)),h/(street?26.6:46.2));
  if(q)scale=Math.min(scale,w/(Math.abs(qy)*1.62+8),h/(Math.abs(qx)*1.12+10));
  const offY=p?Math.abs(p.y-b.y):0,offX=p?Math.abs(p.x-b.x):0;
  if(!ov&&(offX>26||offY>18))scale=Math.min(scale,Math.max(fit*1.05,Math.min(w/(offY+11),h/(offX*.97+15))));
  const ease=k=>-Math.expm1(-dt/k),smooth=c.initialized&&c.raw?.vertical;
  c.scale=smooth?c.scale+(scale-c.scale)*ease(.217):scale;
  const halfX=h*.5/(c.scale*sy),halfY=w*.5/c.scale;
  const lead=opts.attacking?2.7:-2.3,sign=opts.shot?1.6:lead;
  const px=p?clip((p.x-b.x)*.13,-4.2,4.2):0,py=p?clip((p.y-b.y)*.14,-3.9,3.9):0;
  const tx=ov?F/2:clip(b.x+vx*.17+sign+qx*.27+px,-halfX*.12,F+halfX*.06);
  const ty=ov?H/2:clip(b.y+vy*.16+qy*.27+py,Math.min(H/2,halfY*.55),Math.max(H/2,H-halfY*.55));
  const cut=opts.cut||!smooth||Math.abs(c.x-b.x)>halfX*1.21||Math.abs(c.y-b.y)>halfY*1.21;
  c.x=cut?tx:c.x+(tx-c.x)*ease(opts.slow?.205:.149);c.y=cut?ty:c.y+(ty-c.y)*ease(.166);
  if(!ov){c.x=clip(c.x,b.x-halfX*.70,b.x+halfX*.70);c.y=clip(c.y,b.y-halfY*.73,b.y+halfY*.73)}
  c.mode=opts.mode;c.initialized=true;
  c.raw={w,h,sy,overview:ov,zoom:c.scale/fit,lookX:tx,lookY:ty,centerOffset:ov?.50:.56,depth:ov?0:street?.0073:.00415,mobile:true,vertical:true};
  return c
 }
 function step(c,b,p,w,h,dt,opts={}){
  dt=clip(dt||0,0,.1);
  if(opts.vertical)return verticalStep(c,b,p,w,h,dt,opts);
  const F=c.fieldW,H=c.fieldH,street=F<60,mode=opts.mode||c.mode,ov=mode==='overview',mobile=!!opts.mobile,portrait=w<h;
  const fit=Math.min(w/(F+10),h/(.70*H+13)),vx=clip(b.vx||0,-24,24),vy=clip(b.vy||0,-17,17);
  const dx=p?Math.abs(p.x-b.x):0,dy=p?Math.abs(p.y-b.y):0;
  const spacing=street?.64:1, span=(portrait?25.2:mobile?36:40.7)*spacing;
  let scale=ov?fit:Math.min(w/(span+Math.min(9,Math.abs(vx)*.28)),h/((street?20:30.4)*.72));
  const recipient=!ov&&opts.target&&opts.target.t===p?.t?opts.target:null;
  const lineX=recipient?clip(recipient.x-b.x,-20,20):0,lineY=recipient?clip(recipient.y-b.y,-14,14):0;
  if(recipient)scale=Math.min(scale,w/(2*Math.abs(lineX)+6),h/(Math.abs(lineY)*1.54+7));
  if(!ov&&dx+dy>(street?15:22))scale=Math.min(scale,Math.max(fit*1.17,Math.min(w/(dx+17),h/(dy*.73+14))));
  const a=t=>-Math.expm1(-dt/t),smooth=c.initialized;
  const centerOffset=ov?.50:mobile?.44:.50, sy=ov?.695:.69;
  const damping=opts.slow?.21:.151; c.scale=smooth?c.scale+(scale-c.scale)*a(.255):scale;
  const half=w*.5/c.scale,lo=ov?F/2:Math.max(0,half*(portrait?.51:.70));
  const vhalf=h*.5/(c.scale*sy), ylo=ov?H/2:vhalf*(mobile?.45:.61),yhi=ov?H/2:H-vhalf*(mobile?.22:.53);
  const follow=ov?0:(mobile?.19:.21),nudge=p?clip((p.x-b.x)*.17,-5.5,5.5):0;
  const lead=opts.attacking==null?0:opts.attacking?2.35:-2.35;
  const hint=opts.shot?clip((b.x-F/2)/F*2,-1,1)*2.4:lead;
  const tx=ov||lo>=F*.5?F*.5:clip(b.x+vx*follow+nudge+hint+lineX*.18,lo,F-lo);
  const ty=ov?H*.5:clip(b.y+vy*.18+lineY*.21+(p?clip((p.y-b.y)*.16,-3.5,3.5):0),ylo,yhi);
  const cut=opts.cut||!smooth||Math.abs(c.x-b.x)>half*1.3||Math.abs(c.y-b.y)>vhalf*1.3;
  c.x=cut?tx:c.x+(tx-c.x)*a(damping);c.y=cut?ty:c.y+(ty-c.y)*a(.186);
  if(!ov){
   const safeX=half*.74,safeY=vhalf*.62;
   c.x=clip(c.x,b.x-safeX,b.x+safeX);c.y=clip(c.y,b.y-safeY,b.y+safeY)
  }
  c.mode=mode;c.initialized=true;
  c.raw={w,h,sy,overview:ov,zoom:c.scale/fit,lookX:tx,lookY:ty,centerOffset,depth:ov?.00165:street?.0105:.0072,mobile};return c
 }
 function factor(c,y,x=c.x){return c.raw.vertical?1/clip(1+(x-c.x)*c.raw.depth,.67,1.53):1/clip(1-(y-c.y)*c.raw.depth,.57,1.7)}
 function map(c,x,y,z=0){
  const {w,h,sy,centerOffset,vertical}=c.raw,f=c.scale*factor(c,y,x);
  if(vertical)return [w*.5+(y-c.y)*f,h*centerOffset-((x-c.x)*sy+z)*f];
  return [w*.5+(x-c.x)*f,h*centerOffset+((y-c.y)*sy-z*1.01)*f]
 }
 function edge(c,x,y,margin=28){
  const {w,h}=c.raw,[sx,sy]=map(c,x,y),dx=sx-w/2,dy=sy-h/2,r=Math.max(Math.abs(dx)/(w/2-margin),Math.abs(dy)/(h/2-margin));
  return r<=1?null:{x:w/2+dx/r,y:h/2+dy/r,angle:Math.atan2(dy,dx)}
 }
 return {create,step,map,edge,factor};
})();
globalThis.SF11Pitch=(()=>{
'use strict';
const TAU=2*Math.PI,clip=(x,a,b)=>Math.max(a,Math.min(b,x)),C=SF11Camera;
function make(canvas){
 const g=canvas.getContext('2d',{alpha:false});
 let cam,S,W=1000,H=590,kit,bgPat,crowd,fade,fadeW,styles,key=[],guide;
 let seed=3431;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 const mix=(a,b,t)=>a+(b-a)*t;
 const point=(x,y,z=0)=>C.map(cam,x,y,z);
 function poly(pts,fill,stroke,lw=1){
  g.beginPath();for(let i=0;i<pts.length;i++)i?g.lineTo(...pts[i]):g.moveTo(...pts[i]);
  if(fill){g.closePath();g.fillStyle=fill;g.fill()}if(stroke){g.strokeStyle=stroke;g.lineWidth=lw;g.stroke()}
 }
 function path(pts,fill,stroke,lw=1){poly(pts.map(q=>point(...q)),fill,stroke,lw)}
 function line(x,y,X,Y,color,width){
  g.beginPath();g.moveTo(x,y);g.lineTo(X,Y);g.strokeStyle=color;g.lineWidth=width;g.lineCap='round';g.stroke()
 }
 function rect(x,y,w,h,fill,stroke,lw=1){path([[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]],fill,stroke,lw)}
 function arc(x,y,r,a=0,end=TAU,color='#ffffefdc',sw=2){
  const steps=Math.max(8,Math.ceil((end-a)*12)),pts=[];
  for(let i=0;i<=steps;i++){const u=a+(end-a)*i/steps;pts.push([x+r*Math.cos(u),y+r*Math.sin(u)])}
  path(pts,null,color,sw)
 }
 function ellipse(x,y,w,h,fill,stroke,lw=1,rot=0){
  g.beginPath();g.ellipse(x,y,w,h,rot,0,TAU);
  if(fill){g.fillStyle=fill;g.fill()}if(stroke){g.strokeStyle=stroke;g.lineWidth=lw;g.stroke()}
 }
 function text(x,y,str,sz,color='#fff',align='center',width=3){
  g.font='800 '+sz+'px system-ui,-apple-system,"Segoe UI","Apple SD Gothic Neo","Malgun Gothic","Noto Sans CJK KR",Roboto,Arial,sans-serif';g.textAlign=align;g.textBaseline='middle';
  if(width){g.lineWidth=width;g.strokeStyle='#061a25df';g.strokeText(str,x,y)}
  g.fillStyle=color;g.fillText(str,x,y)
 }
 function texture(){
  const t=document.createElement('canvas');t.width=t.height=256;const p=t.getContext('2d');
  for(let i=0;i<12700;i++){
   p.fillStyle=rand()>.52?'#071a1c10':'#f6ffce10';p.fillRect(rand()*256,rand()*256,1+rand()*2,.6+rand())
  }
  bgPat=g.createPattern(t,'repeat');
 }
 function stands(){
  const t=document.createElement('canvas');t.width=900;t.height=260;const p=t.getContext('2d');
  const colors=['#5b6c7d','#324365','#293944','#192838','#949a9b','#75a7ad','#f0d1a1',kit[0].main,kit[0].main,kit[1].main];
  const heads=['#e7b48d','#73462c','#b88263','#ce9672','#4c3a32'];
  p.fillStyle='#172431';p.fillRect(0,0,900,260);
  for(let j=0;j<20;j++){
   p.fillStyle='#34454d';p.fillRect(0,j*13,900,2);
   for(let i=0;i<90;i++){
    const x=i*10+rand()*2,y=13*j+rand()*3;
    if(i%30===0||i%30===1){p.fillStyle='#66747d';p.fillRect(x,y,10,11);continue}
    if(rand()<.10)continue;
    p.fillStyle=colors[(rand()*colors.length)|0];p.fillRect(x,y+4,7,8);p.fillStyle=heads[(rand()*heads.length)|0];p.fillRect(x+1.5,y,4,5);
    if(rand()<.28){p.fillStyle='#1b1d23';p.fillRect(x+1,y,5,1.5)}
    if(rand()<.06){p.fillStyle=kit[i%2].main;p.fillRect(x-2,y-2,13,2.5)}
   }
  }
  const sh=p.createLinearGradient(0,0,0,260);sh.addColorStop(0,'#030f20bf');sh.addColorStop(1,'#0a192746');p.fillStyle=sh;p.fillRect(0,0,900,260);
  crowd=g.createPattern(t,'repeat');
 }
 function banners(){
  const {F,H:h,small}=S.field;
  const band=small?8:13;
  if(cam.raw.vertical){
   // A side board is edge-on in the end-line camera. Lay sponsor ribbons
   // along the sideline, rather than floating horizontal text over the pitch.
   for(const side of [-1,1]){
    const y=side<0?-2.34:h+1.14;
    for(let i=0;i<Math.ceil(F/band);i++){
     const x=i*band,d=Math.min(band,F-x);
     rect(x,y,d,1.18,i%2?'#091b30':'#d4f86c');
     if(d<band*.8)continue;
     const [u,v]=point(x+d*.5,y+.59);
     if(u<0||u>W||v<-40||v>H+40)continue;
     g.save();g.translate(u,v);g.rotate(side*Math.PI/2);
     text(0,0,i%2?'SIGNATURE  XI':'MATCH DAY',clip(cam.scale*.53,5,13),i%2?'#f4f8ef':'#122222','center',0);g.restore()
    }
   }
   return
  }
  for(const side of [-1,1]){
   const y=side<0?-2.6:h+2.8;
   if(point(F/2,y)[1]<(side<0?-15:0)||point(F/2,y)[1]>(side>0?H+40:H))continue;
   for(let i=-1;i<=Math.ceil(F/band);i++){
    const x=i*band;
    path([[x,y],[x+band,y],[x+band,y,1.05],[x,y,1.05]],i%2?'#091b30':'#d4f86c','#1b2c3a',.8);
    const [u,v]=point(x+band*.5,y,.53);
    text(u,v,i%2?'SIGNATURE  XI':small?'STREET  /  V':'✦   MATCH DAY   ✦',clip(cam.scale*.47,6,14),i%2?'#f4f8ef':'#122222','center',0)
   }
  }
  for(const x of [-3.4,F+3.4]){
   for(let i=-2;i<h+2;i+=4.8){rect(x-.45,i,.92,4.72,Math.round((i+2)/4.8)%2?'#c8ef57':'#1f4856')}
  }
 }
 function grass(){
  const {F,H:h,Y,G,small}=S.field;
  const y0=point(0,0)[1],y1=point(0,h)[1];
  g.fillStyle='#102333';g.fillRect(0,0,W,H);
  if(!crowd)stands();
  g.save();g.translate(-cam.x*cam.scale*.75,-cam.y*cam.scale*.52);g.fillStyle=crowd;g.fillRect(cam.x*cam.scale*.75,cam.y*cam.scale*.52,W,H);g.restore();
  rect(-3.9,-3.1,F+7.8,h+6.2,'#102f35');
  rect(-3.1,-2.5,F+6.2,h+5,small?'#142635':'#28603b');
  // Mowing bands align with the goal area, penalty line and halfway line.
  // Inner six bands on either side of midfield are 6 m; outer three 5.5 m.
  const count=small?12:18;
  for(let j=0,x=0;j<count;j++){
   const band=small?F/count:j<3||j>=15?5.5:6;
   rect(x,0,band+.028,h,small?(j%2?'#2e5468':'#2c5166'):(j%2?'#26734c':'#398852'));x+=band
  }
  if(!small)for(let j=0;j<10;j+=2)rect(0,j*h/10,F,h/10,'#dfff9b09');
  const shine=cam.raw.vertical?g.createLinearGradient(0,0,0,H):g.createLinearGradient(0,y0,0,y1);
  shine.addColorStop(0,small?'#0c113465':'#031f2c55');shine.addColorStop(.46,small?'#6eb7b111':'#e6ff9d18');shine.addColorStop(1,'#00153041');
  rect(0,0,F,h,shine);if(!bgPat)texture();
  g.save();g.beginPath();for(const [i,q] of [[0,0],[F,0],[F,h],[0,h]].entries()){const a=point(...q);if(!i)g.moveTo(...a);else g.lineTo(...a)}
  g.closePath();g.clip();
  const ox=(cam.raw.vertical?cam.y:cam.x)*cam.scale,oy=(cam.raw.vertical?-cam.x:cam.y)*cam.raw.sy*cam.scale;
  g.translate(-ox,-oy);g.fillStyle=bgPat;g.fillRect(ox-2,oy-2,W+4,H+4);g.restore();
  if(!small){
   // Stadium roof and truss shadows sit in field space, never over the HUD.
   path([[0,0],[0,h],[4,h],[F*.22,0]],'#05213734');
   path([[0,0],[0,h],[1,h],[F*.22-3,0]],'#001c2b15');
   path([[F*.82,0],[F,0],[F,h*.42],[F*.938,h*.375]],'#0c344d2e');
   path([[0,0],[F,0],[F,4.6],[0,2.1]],'#0b234638');
   for(const d of [0,.63])path([[4.8+d,h],[F*.22+.8+d,0]],null,'#03152a1a',Math.max(.3,cam.scale*.12));
  }
  const white=small?'#ccfcf3db':'#f7ffedda',sw=clip(cam.scale*.105,1.2,2.85);
  rect(0,0,F,h,null,white,sw);path([[F/2,0],[F/2,h]],null,white,sw);arc(F/2,Y,small?4:9.15,0,TAU,white,sw);
  ellipse(...point(F/2,Y),sw*1.6,sw*.96,white);
  for(const x of [0,F]){
   const sign=x? -1:1,box=small?7:16.5,r=small?5:20.16;
   rect(x,Y-r,box*sign,r*2,null,white,sw);
   if(!small){
    rect(x,Y-9.16,5.5*sign,18.32,null,white,sw);
    ellipse(...point(x+sign*11,Y),sw*1.5,sw*.87,white);
    arc(x+11*sign,Y,9.15,sign>0?-.925:Math.PI-.925,sign>0?.925:Math.PI+.925,white,sw);
    for(const y of [0,h]){
     const a=y?(x?Math.PI:Math.PI*1.5):(x?Math.PI*.5:0);arc(x,y,1,a,a+Math.PI*.5,white,sw);
     path([[x,y],[x,y,1.7]],null,'#f6f8e4',2);
     path([[x,y,1.7],[x+sign*.75,y,1.42],[x,y,1.16]],'#f7a73f')
    }
   }else{
    const n=x? -1:1;
    for(const y of [0,h])path([[0,y,.1],[F,y,.1]],null,'#00f4e8bf',3);
    for(const y of [0,Y+G/2])path([[x,y],[x,y? h:Y-G/2]],null,'#3cf4ff',3);
   }
  }
  banners();
  if(small)text(...point(F*.50,Y+6.2),'FIVE   /   A   SIDE',clip(cam.scale*.35,7,13),'#e2f9ff82','center',0);
 }
 function goal(x){
  const {F,Y,G,small}=S.field,sign=x?1:-1,height=small?1.92:2.44,y1=Y-G/2,y2=Y+G/2;
  if(point(x,Y)[0]<-125||point(x,Y)[0]>W+125)return;
  const flare=S.phase==='골'&&S.scores.at(-1)?.line===x?Math.exp(-Math.max(0,SF11Core.goalDwell-S.pause)*6)*.8:0;
  const d=small?1.1:2.03,back=x+sign*d;
  path([[x,y1],[back,y1],[back,y2],[x,y2]],'#0b1c303b');
  path([[x,y1,height],[back,y1,height*.84],[back,y2,height*.84],[x,y2,height]],'#eefaff3a');
  const mesh='#f4ffff8c',n=small?11:17;
  for(let j=0;j<=n;j++){
   const y=y1+j*G/n,x1=back+sign*flare*Math.sin(Math.PI*j/n);
   path([[x,y,height],[back,y,.84*height],[x1,y,.44*height],[back,y]],null,mesh,.75)
  }
  for(let j=0;j<=6;j++){
   const z=j*.84*height/6;
   path([[back,y1,z],[back+sign*flare*Math.sin(Math.PI*j/6),Y,z],[back,y2,z]],null,mesh,.7);
   for(const y of [y1,y2])path([[x,y,j*height/6],[back,y,z]],null,mesh,.7)
  }
  const edge=[[x,y1],[x,y1,height],[x,y2,height],[x,y2]];
  path(edge,null,'#0e293657',clip(cam.scale*.24,2,5));path(edge,null,'#ffffff',clip(cam.scale*.16,1.45,3.6));
 }

 // Distances below are in the existing sprite's local coordinates (about 20 units/m).
 // No frame clock or pose state is written back to the simulation.
 const smooth=t=>{t=clip(t,0,1);return t*t*(3-2*t)};
 function throwReady(p){return S.phase==='live'&&S.ball.owner===p.i&&S.exempt?.id===p.i&&S.exempt.name==='스로인'}
 function segment(a,b,r,t,color,shade,detail){
  const x=b[0]-a[0],y=b[1]-a[1],inv=1/Math.max(.001,Math.hypot(x,y)),u=y*inv,v=-x*inv;
  if(Math.abs(x)+Math.abs(y)<.4){ellipse(a[0],a[1],r,r,color);return}
  // Rounded joint ends and a tapered shaft: no hollow elbows when seen end-on.
  const ax=a[0],ay=a[1],bx=b[0],by=b[1];
  g.beginPath();g.moveTo(ax+u*r,ay+v*r);g.lineTo(bx+u*t,by+v*t);
  g.quadraticCurveTo(bx-v*t*1.4,by+u*t*1.4,bx-u*t,by-v*t);
  g.lineTo(ax-u*r,ay-v*r);g.quadraticCurveTo(ax+v*r*1.4,ay-u*r*1.4,ax+u*r,ay+v*r);
  g.closePath();g.strokeStyle='#0819289c';g.lineWidth=.97;g.stroke();g.fillStyle=color;g.fill();
  if(shade){g.fillStyle='#07162642';g.fill()}
  else if(detail){
   const sign=u+.5*v>0?1:-1;
   line(ax-u*r*.46*sign,ay-v*r*.46*sign,bx-u*t*.46*sign,by-v*t*.46*sign,'#fff9e942',.79)
  }
 }
 function body(p){
  const [x,y]=point(p.x,p.y),small=S.field.small;
  if(x< -95||x>W+95||y< -34||y>H+115)return;
  const w=clip(cam.scale*C.factor(cam,p.y,p.x)*.051*(small?.78:1),.54,1.74);
  const trick=globalThis.SF11Core?.turnPose(p,S.play),
        facingX=trick?Math.cos(trick.angle):p.fx,facingY=trick?Math.sin(trick.angle):p.fy;
  const speed=Math.hypot(p.vx,p.vy),sp=clip(speed/7.1,0,1),stride=smooth(speed/4.65),cycle=p.cycle*TAU,
        vertical=cam.raw.vertical,dx=vertical?facingY:facingX,dy=vertical?-facingX:facingY,
        rx=speed>.05?(vertical?p.vy:p.vx)/speed:dx,ry=speed>.05?(vertical?-p.vx:p.vy)/speed:dy,
        keeper=p.role==='GK',selected=p.i===S.selected,owner=S.ball.owner===p.i,diving=p.dive>0,
        slide=p.sliding>0,
        plant=p.plantUntil>S.play&&!slide&&!diving?p.plantFoot:null,
        brace=plant?smooth((p.plantUntil-S.play)/.07):0,
        trap=p.settleUntil>S.play&&!slide?smooth((p.settleUntil-S.play)/.08):0,
        footPin=plant?point(plant.x,plant.y):null,celebrate=S.phase==='골'&&S.scores.at(-1)?.t===p.t;
  const visual=globalThis.SF11Looks?.[p.uid]||p.appearance||{},build=visual.build==='strong'?1.11:visual.build==='slim'?.91:1;
  const height=visual.height?clip(.42+.58*visual.height/181,.917,1.085):1;
  const kit1=kit[p.t],main=keeper?(p.t?'#ffb83f':'#d8ff45'):kit1.main,accent=keeper?'#152744':kit1.accent,
        shorts=keeper?'#14253b':kit1.shorts,sleeve=kit1.pattern==='sleeve'&&!keeper?accent:main,
        hair=visual.hair||'#272523',skin=visual.skin||'#c99368',boot=['#14202c','#f78d4a','#f6f9dc','#b2f14b'][(p.i+(+p.no||1))%4];
  const left=dx<0?-1:1,side=Math.abs(dx),detail=w>.69||selected||owner,
        ready=throwReady(p),release=clip((p.throwAnim||0)/.46,0,1),toss=ready?1:smooth(release/.8),
        kick=slide?0:Math.sin(clip(p.boot/.24,0,1)*Math.PI),
        jump=Math.sin(Math.PI*clip((p.head||0)/.41,0,1)),
        block=p.shield?.98:selected&&S.held.jockey?.73:keeper?.43:0,
        swing=Math.cos(cycle+.46)*stride,turn=(ry*dx-rx*dy)*sp,
        crouch=(trick?.crouch??0)*3.9+block*1.85+sp*.85+kick*.72+brace*2.8+trap*1.25,
        bob=stride*(.46-.83*Math.cos(cycle*2-1.8)),hx=-dx*(block*1.1+kick*1.75),
        hip=-21.8-bob+crouch,tx=hx+rx*(sp*3.75-4.1*brace)+dx*(.6+block*2.15+jump*2.6-kick*2.12)+turn*1.4,
        top=hip-15.22+.82*sp+Math.abs(dy)*.6+.6*block+dy*sp*1.15,
        halfChest=6.05-1.29*side+.45*Math.abs(swing),depthX=1-.55*side,
        near=dx>=0?1:-1;
  g.save();g.translate(x,y);g.scale(w*build,w*height);
  // Directional turf shadow and foot occlusion stay on the ground during headers.
  const cast=13+jump*4;
  if(detail){
   const trail=cast+tx*.44;
   poly([[-4,0],[4+rx*stride*5,-1],[trail+5,.75+turn],[trail+9,2.2],[trail+9,4],
     [trail+2,5.05],[trail-4,4.55],[7,2.28],[0,2.11]],'#01182d4b');
   ellipse(trail+7,3.1,3.6,1.86,'#0c1a2b2b');
  }else ellipse(5,.9,13.4,3.45,'#081c2942',null,0,.13);
  ellipse(1,0,8.6,2.5,jump>.28?'#07142730':'#07142760');
  if(selected||owner){
   ellipse(0,1,15,6,null,'#062f3685',3.1);
   ellipse(0,1,15,6,null,selected?'#eafd6e':'#fffcf2',1.6);
   if(selected&&S.phase==='live'&&owner&&Math.hypot(S.held.x,S.held.y)>.2){
    const u=S.held;
    g.save();g.rotate(vertical?Math.atan2(-u.x*cam.raw.sy,u.y):Math.atan2(u.y*.69,u.x));poly([[19,-3.8],[28,0],[19,3.8]],'#edff7b','#142e30aa',1);g.restore()
   }
  }
  const move=p.dMove&&p.dMove.until>S.play?p.dMove:null;
  if(move){
   const u=clip((S.play-move.at)/(move.until-move.at),0,1);
   const f=Math.sin(u*Math.PI),trail=move.kind==='knock'?'#b9f4ff':'#fff0a3';
   ellipse(0,2,17+u*15,7+u*5,null,trail+Math.round(160*f).toString(16).padStart(2,'0'),1.7);
   if(move.kind==='phantom'||move.kind==='scissors')g.rotate(Math.sin(u*(move.kind==='phantom'?2:3)*Math.PI)*.19*(1-u*.45));
   if(move.kind==='flickLob')g.translate(0,-4*f);
   if(trick)g.rotate(trick.side*.10*trick.spread);
  }
  if(jump)g.translate(dx*1.25*jump,-8.3*jump);
  if(diving){const f=smooth(p.dive/.14);g.translate(0,-5*f);g.rotate((p.diveDir||1)*1.11*f)}
  if(!slide&&!diving&&jump<.05){
   const tip=p.contactSide??1;
   if(p.fall>0){const settle=smooth(p.fall/.16);g.translate(-tip*2*settle,0);g.rotate(tip*.97*settle)}
   else if(p.stumble>0){const wobble=smooth(p.stumble/.21);g.rotate(tip*wobble*(.20+.052*Math.sin(p.stumble*37)))}
  }
  if(slide){const f=smooth(p.sliding/.13);g.translate(-left*3*f,0);g.rotate(-left*1.08*f)}
  // One gait cycle covers 3 m in core.js. During stance, the supporting sole
  // travels backwards by the same ground distance as the player's centre.
  function leg(k){
   const t=(p.cycle+(k<0?.5:0))%1,u=clip((t-.33)/.67,0,1),
         support=.155-t+smooth(u),lift=Math.sin(u*Math.PI)**2,
         drive=k<0?kick:0,reach=trick?.foot===k?trick.reach:0,
         pull=trick?.pull??0,run=stride*(1-kick)*(1-jump*.52)*(1-(trick?.crouch??0)*.76),
         ground=support*(1-.66*brace)*Math.min(66,cam.scale*C.factor(cam,p.y,p.x)/(.333*w))*run,
         off=k*(3.85+block*1.4-stride*.78),
         freeX=off*depthX+reach*(dx*pull*8.5-dy*k*2.85)+rx*ground/build+dx*(drive*15.7-jump*2.7+1.5*k*(1-stride)+trap*(k<0?4.8:0)),
         freeY=-1.62+k*dx*1.28+reach*(dy*pull*4+dx*k*1.55-3.2)+ry*ground*cam.raw.sy/height+dy*(drive*6.6+1.1*k*(1-stride)+trap*(k<0?3.1:0))
            -lift*(5.65+sp*4.62)*run-9.3*drive-jump*(k<0?4:1),
         pin=plant?.k===k?brace:0,
         ankleX=pin?mix(freeX,clip((footPin[0]-x)/(w*build),-22,22),pin):freeX,
         ankleY=pin?mix(freeY,clip((footPin[1]-y)/(w*height)-1.62,-12,12),pin):freeY,
         pelvis=[hx+k*2.55*depthX,hip+.21+k*dx*.86],
         // Flex the swing knee before the boot comes through; preserve a
         // slight natural bend on the support leg instead of locking straight.
         kneeLift=lift*run*(1-pin),thrust=1.46+block*1.4+drive*2.35+kneeLift*(5.8+1.5*Math.sin((u-.5)*Math.PI)),
         knee=[mix(pelvis[0],ankleX,.52)+dx*thrust+k*(block*.85+.38),
               mix(pelvis[1],ankleY,.52)+dy*thrust*.48-kneeLift*1.5-drive*1.45],
         cuff=[mix(pelvis[0],knee[0],.56),mix(pelvis[1],knee[1],.56)],ankle=[ankleX,ankleY],
         far=k!==near&&side>.22;
   if(!slide&&!diving&&jump<.05&&kneeLift<.1&&drive<.1)ellipse(ankleX+dx,ankleY+1.54,3.75,1.12,'#07191b69');
   segment(cuff,knee,2.26,1.79,skin,far,detail);
   segment(pelvis,cuff,3.04,2.72,shorts,far,detail);
   if(detail)line(pelvis[0]+k*2.16,pelvis[1]+.52,cuff[0]+k*2.15,cuff[1],accent,.84);
   segment(knee,ankle,1.92,1.08,keeper?accent:main,far,detail);
   const topSock=[mix(knee[0],ankleX,.18),mix(knee[1],ankleY,.18)];
   line(knee[0],knee[1]+.45,topSock[0],topSock[1],keeper?main:shorts,3.54);
   const toe=[ankleX+dx*3.5+k*(.83-.56*side),ankleY+dy*1.75+.48+lift*run*2.3-drive*.95];
   segment(ankle,toe,1.54,1.14,boot,far,detail)
  }
  leg(-near);leg(near);
  function arm(k){
   const far=k!==near&&side>.22,pump=-swing*k*(1-kick),
    balance=(trick?.spread??0)*.62+kick*(k<0?-.4:1)+jump*.68+block*.82,spread=balance*4,
    shoulder=[tx+k*(halfChest-.65)-dx*k*swing*.78,top+2.42+k*dx*1.09-k*turn*.8],
    upper=pump*5.98-sp*1.62,reach=Math.max(0,pump),
    elbow=[shoulder[0]+k*(1.51+spread)+dx*upper,shoulder[1]+6.9+dy*upper*.55-1.86*Math.abs(pump)-balance*2.85],
    hand=[elbow[0]+dx*(1.48+sp*4+pump*.85)+k*(.71+spread*.58),
          elbow[1]+6.08-sp*(4.2+reach*4.9)+dy*2.1*sp-balance*3.7];
   if(celebrate||diving){
    elbow[0]=tx+k*10;elbow[1]=top-2.8;hand[0]=tx+k*(diving?7.7:13);hand[1]=top-9.5;
   }
   if(toss){
    const forward=ready?0:1-smooth((release-.52)/.48);
    elbow[0]=mix(elbow[0],tx+k*8.6+dx*forward*3,toss);elbow[1]=mix(elbow[1],top-4.1+forward*3,toss);
    hand[0]=mix(hand[0],tx+k*4.25+dx*forward*11,toss);hand[1]=mix(hand[1],top-12.65+forward*(7+dy*4),toss)
   }
   const cuff=[mix(shoulder[0],elbow[0],.56),mix(shoulder[1],elbow[1],.56)];
   segment(cuff,elbow,1.68,1.4,skin,far,detail);
   segment(shoulder,cuff,2.29,1.95,sleeve,far,detail);
   if(detail)line(mix(shoulder[0],cuff[0],.84),mix(shoulder[1],cuff[1],.84),cuff[0],cuff[1],sleeve===main?accent:main,3.46);
   segment(elbow,hand,1.45,.91,skin,far,detail);
   ellipse(hand[0],hand[1],keeper?2.36:1.21,keeper?2.71:1.45,keeper?'#ffffee':skin,'#10223374',.59)
  }
  arm(-near);
  line(tx,top-1,tx,top+1.43,skin,4.1);
  const hipW=4.14-.6*side;
  const shirt=[[tx-halfChest,top+1.85],[tx-2.15,top],[tx+2.15,top],[tx+halfChest,top+1.85],
    [tx+halfChest-.42,top+6],[hx+hipW-.36,hip-2.22],[hx+hipW+.4,hip+.46],
    [hx-hipW-.4,hip+.46],[hx-hipW+.36,hip-2.22],[tx-halfChest+.42,top+6]];
  poly(shirt,main,'#081d23c6',1.12);
  g.save();g.clip();
  if(!keeper){
   if(kit1.pattern==='stripe')for(let k=-1;k<=1;k++)line(tx+4.1*k,top,hx+3.15*k,hip,accent,1.97);
   if(kit1.pattern==='center')line(tx,top,hx,hip,accent,3.1);
   if(kit1.pattern==='sash')line(tx-5.2,top+1.8,hx+4,hip-2,accent,2.8);
   if(kit1.pattern==='lines')for(let k=-1;k<=1;k+=2)line(tx+k*4.6,top,hx+k*3.5,hip,accent,1.04)
  }
  const gl=g.createLinearGradient(tx-halfChest,top+4,tx+halfChest,top+5);gl.addColorStop(0,'#e6fcff59');gl.addColorStop(.33,'#fffcf40e');gl.addColorStop(.8,'#08122a52');gl.addColorStop(1,'#0b193660');
  g.fillStyle=gl;g.fillRect(-23,-45,46,32);
  if(detail){
   poly([[hx-5,hip],[hx+4,hip-3.2],[hx-.2,hip-1.15],[hx+4.2,hip-1],[hx+5,hip+1],[hx-5,hip+1]],'#06152a43');
   line(tx-halfChest,top+2,tx-2.1,top+.6,'#ffffff85',1.19);
  }
  g.restore();
  line(tx-2.09,top+.78,tx,top+1.45,accent,1.03);line(tx,top+1.45,tx+2.09,top+.78,accent,1.03);
  if(!slide&&!diving){
   const number=String(p.no),nx=(tx+hx)*.5,ny=top+7.28;
   g.save();g.translate(nx,ny);g.rotate(Math.atan2(tx-hx,hip-top));g.scale(number.length>1?.79:.92,1);
   text(0,0,number,7.7,'#fff','center',1.64);g.restore()
  }
  arm(near);
  // Head ~1/6.3 of stature, keeping the existing roster's hair and face map.
  const cx=tx+dx*(1.13+sp*.95),cy=top-4.34+dy*.71;
  g.translate(cx,cy);g.scale(.692,.685);g.translate(-cx,-cy);
  ellipse(cx,cy,5.2,5.99,skin,'#102233a8',1.3);
  const style=visual.style||'short',back=dy<-.36,headX=cx-dx*.75,headY=cy-2.13;
  if(style!=='bald'){
    const cropped=style==='fade'||style==='crop',curl=style==='curls'||style==='waves',tall=style==='mohawk';
    if(back)ellipse(cx-dx*.61,cy+.05,4.96,cropped?3.68:4.72,hair);
    ellipse(headX,headY-(tall?.55:0),tall?3.95:cropped?4.98:5.36,cropped?2.96:curl?4.22:3.73,hair);
    if(curl)for(let i=0;i<5;i++){const a=i*.73+.1;ellipse(headX+Math.cos(a)*4.2,headY-Math.sin(a)*3.27,1.7,1.89,hair)}
    if(style==='bun')ellipse(headX-3.8*left,headY-2.65,2.7,2.4,hair);
    if(tall)ellipse(headX+1.7*left,headY-2.8,2.1,2.9,hair);
    if(style==='long'||style==='locs'||style==='bun'){
      for(let i=0;i<(style==='bun'?1:4);i++){
       const xx=headX-left*(4.05-.92*i),yy=headY-1.45+i*.6;
       const len=style==='bun'?5.45:6.8+i*1.6+swing*.7;
       line(xx,yy,xx-left*(1.05+sp*.34*i),yy+len,hair,style==='long'?2.97:1.57);
      }
    }
    if(!cropped&&!tall&&style!=='long'&&style!=='locs')ellipse(headX-left*3.62,headY+1.3,1.39,2.58,hair);
  }
  if(!back){
    const beard=visual.beard,facial=visual.beardColor||hair;
    if(beard&&beard!=='none'){
      g.save();if(beard==='stubble')g.globalAlpha=.34;
      if(beard!=='mustache'){
        const goatee=beard==='goatee',bot=cy+(beard==='full'?5.28:4.43);
        ellipse(cx+dx*1.2,bot,goatee?1.86:3.48,beard==='full'?2.15:1.35,facial);
        if(!goatee)line(cx-left*3.4,cy+.5,cx-dx*.39,bot,facial,beard==='full'?2.7:1.9);
      }
      line(cx+dx*1.93-1.19,cy+2.69,cx+dx*1.93+1.52,cy+2.72,facial,1.08);g.restore()
    }
    ellipse(cx+dx*4.3,cy+.6,1.45,1.43,skin);
    if(dy>.66){ellipse(cx-1.69,cy+.3,.68,.6,'#14202e');ellipse(cx+1.69,cy+.3,.68,.6,'#14202e')}
    else ellipse(cx+dx*2.9,cy+.25,.75,.64,'#16212c')
  }
  g.restore();
 }
 function label(p){
  const selected=p.i===S.selected,owner=S.ball.owner===p.i,burst=S.burst?.i===p.i&&S.burst.t===0&&S.burst.until>S.play,run=burst||S.link.run?.i===p.i&&S.link.run.until>S.play,target=S.ball.target===p.i;
  if(!selected&&!owner&&!run&&!target)return;
  const [x,y]=point(p.x,p.y),u=clip(cam.scale*C.factor(cam,p.y,p.x)*.051*(S.field.small?.78:1),.54,1.74),
        height=(p.sliding>0?32:51)*u,shade=selected?'#ffe596':burst?'#77ffec':run?'#ffdb65':target?'#bdfffa':'#fff';
  if(x<0||x>W||y<-2||y>H)return;
  const top=y-height-(throwReady(p)||p.throwAnim>0?11:p.head>0?8:0)*u;
  if(top<25&&y>14){
   // Keep the player visible when the play runs into the upper safe area.
   const X=clip(x+((x>W*.55)?-73:73),62,W-62),Y=Math.max(14,y-15*u);
   text(X,Y,p.name.split(' ').at(-1),cam.raw.mobile?13:12,shade,'center',3);return
  }
  poly([[x-6.5,top-8],[x+6.5,top-8],[x,top-.7]],shade,'#112e36bd',1.5);
  const name=p.name.length>18?p.name.split(' ').slice(-1)[0]:p.name;
  text(clip(x,65,W-65),Math.max(19,top-19),name,14,shade,'center',3.2)
 }
 function ball(){
  const b=S.ball,thrower=b.owner!=null&&throwReady(S.p[b.owner])?S.p[b.owner]:null,
    base=point(b.x,b.y),r=clip(cam.scale*C.factor(cam,b.y,b.x)*(S.field.small?.226:.24),3.6,7.25);
  let [x,y]=point(b.x,b.y,b.z);
  if(thrower){
    const v=globalThis.SF11Looks?.[thrower.uid]||thrower.appearance||{},h=v.height?clip(.42+.58*v.height/181,.917,1.085):1;
    const u=clip(cam.scale*C.factor(cam,thrower.y,thrower.x)*.051,.54,1.74);
    [x,y]=point(thrower.x,thrower.y);y-=50.1*u*h;
  }
  if(b.owner==null&&Math.hypot(b.vx,b.vy)>13&&S.phase==='live'){
   const prev=point(b.x-b.vx*.06,b.y-b.vy*.06,b.z-b.vz*.06),dx=x-prev[0],dy=y-prev[1];
   const trail=g.createLinearGradient(x,y,x-dx,y-dy);trail.addColorStop(0,'#f1fcdc7b');trail.addColorStop(1,'#fffff000');
   line(x,y,x-dx,y-dy,trail,r*.96)
  }
  if(!thrower)ellipse(base[0]+2,base[1]+1.5,r*1.34,r*.63,'#0616209b');
  if(b.z>.5)ellipse(base[0],base[1],r*1.55,r*.69,null,'#ffffefaf',1.4);
  const cover=g.createRadialGradient(x-r*.31,y-r*.44,r*.13,x,y,r*1.15);
  cover.addColorStop(0,'#fff');cover.addColorStop(.57,'#f8f9f7');cover.addColorStop(1,'#87a8bb');
  ellipse(x,y,r+.6,r+.6,cover,'#082f328a',1.7);
  const spin=(b.x+b.y)*3;
  g.save();g.translate(x,y);g.rotate(spin);
  ellipse(0,1,r*.39,r*.35,'#172635');
  for(let i=0;i<5;i++){g.rotate(TAU/5);ellipse(r*.82,0,r*.15,r*.28,'#24394b')}
  g.restore()
 }

 function verticalRadar(){
  const {F,H:h}=S.field,w=clip(W*.128,43,60),height=w*1.51,left=W-w-9,top=H-height-15;
  const pos=p=>[clip(p.y/h,0,1)*w,clip(1-p.x/F,0,1)*height];
  g.save();g.translate(left,top);
  g.fillStyle='#0d1d28bd';g.fillRect(-5,-5,w+10,height+10);
  g.strokeStyle='#d9f0f582';g.lineWidth=1;g.strokeRect(0,0,w,height);
  g.strokeRect(w*.27,0,w*.46,height*.145);g.strokeRect(w*.27,height*.855,w*.46,height*.145);
  line(0,height*.50,w,height*.50,'#edf6f85a',1);ellipse(w*.50,height*.50,w*.134,height*.078,null,'#fcfffa6a');
  for(const p of S.p){const [x,y]=pos(p),r=p.i===S.selected?3.7:2.33;ellipse(x,y,r,r,p.i===S.selected?'#ffe07a':kit[p.t].main,'#f4fbfd9c',.8)}
  const b=pos(S.ball);ellipse(b[0],b[1],2.7,2.7,'#fff','#0d202b',1);g.restore()
 }
 function radar(){
  if(cam.raw.vertical)return verticalRadar();
  const {F,H:h}=S.field,v=cam.raw.mobile,w=Math.min(v?145:168,W*.24),height=w*.47,left=(W-w)*.5,top=H-height-(v?54:22);
  g.save();g.translate(left,top);
  g.fillStyle='#03141c7a';g.fillRect(-6,-5,w+12,height+10);
  g.strokeStyle='#d9f0f582';g.lineWidth=1;g.strokeRect(0,0,w,height);g.strokeRect(0,height*.27,w*.145,height*.46);g.strokeRect(w*.855,height*.27,w*.145,height*.46);
  line(w/2,0,w/2,height,'#edf6f85a',1);ellipse(w/2,height*.50,w*.074,height*.12,null,'#fcfffa6a');
  const position=p=>[clip(p.x/F,0,1)*w,clip(p.y/h,0,1)*height];
  for(const p of S.p){
   const [x,y]=position(p),selected=p.i===S.selected,r=selected?4:v?2.45:2.85;
   if(!p.t)ellipse(x,y,r,r,selected?'#f4fd62':kit[0].main,'#ebf6ff',.9);
   else {g.fillStyle=kit[1].main;g.fillRect(x-r,y-r,2*r,2*r);g.strokeStyle='#171e23';g.strokeRect(x-r,y-r,2*r,2*r)}
  }
  const a=position(S.ball);ellipse(a[0],a[1],2.75,2.75,'#fff','#0a2234',.9);g.restore()
 }
 function overlay(){
   const selected=S.p[S.selected];
   const edge=(p,label,color)=>{
    const e=C.edge(cam,p.x,p.y,30);if(!e)return;g.save();g.translate(e.x,e.y);g.rotate(e.angle);
    poly([[11,0],[-7,-7],[-7,7]],color,'#0f3038',1.8);g.restore();text(clip(e.x,62,W-62),clip(e.y+18,19,H-15),label,13,color)
   };
   edge(selected,selected.name.split(' ').at(-1),'#e5ff8b');edge(S.ball,'공','#fff');
   const q=S.p[S.ball.target]||S.p[S.burst?.i]||guide?.q;
   if(q&&q.t===0&&q!==selected&&Math.hypot(q.x-selected.x,q.y-selected.y)>5)edge(q,q.name.split(' ').at(-1),'#7dfdea')
   if(!cam.raw.overview)radar()
 }
 function helpers(){
  if(S.phase==='오프사이드'&&S.decision){
   const m=S.decision;g.setLineDash([7,5]);path([[m.x,0],[m.x,S.field.H]],null,'#ffc390',2.6);g.setLineDash([]);
   const [ix,iy]=point(m.ix,m.iy);ellipse(ix,iy,15,7,null,'#ffa682',2.8);
  }
  if(S.phase!=='live'||!guide)return;
  if(S.burst?.t===0&&S.ball.owner===S.burst.from){
    const q=S.p[S.burst.i],tx=clip(q.x+6,.5,S.field.F-.5),ty=S.burst.y,[x,y]=point(q.x,q.y),[u,v]=point(tx,ty),color='#75ffe7';
    g.setLineDash([5,4]);path([[q.x,q.y],[tx,ty]],null,color,2);g.setLineDash([]);
    g.save();g.translate(u,v);g.rotate(Math.atan2(v-y,u-x));poly([[7,0],[-6,-5],[-3,0],[-6,5]],color,'#10322f',1);g.restore()
  }
  const b=S.ball;
  const off=S.off?.t===0?S.off:null;
  if(off){g.setLineDash([8,6]);path([[off.x,0],[off.x,S.field.H]],null,'#ff9059bf',2);g.setLineDash([])}
  if(S.link.run?.until>S.play){
   const q=S.p[S.link.run.i],tx=clip(q.x+(q.t?-1:1)*(S.field.small?5:9),0,S.field.F);
   g.setLineDash([6,6]);path([[q.x,q.y],[tx,q.y]],null,'#ffed84c8',2.4);g.setLineDash([]);
  }
  if(guide?.q&&b.owner===S.selected){
   const q=guide.q,[x,y]=point(q.x,q.y);
   ellipse(x,y,14,6.3,null,guide.off?'#fb8958cc':'#f4f8ff8a',1.7);
   if(Math.hypot(S.held.x,S.held.y)>.19){
    const [bx,by]=point(b.x,b.y),tx=guide.x,ty=guide.y;
    g.setLineDash([2,10]);path([[b.x,b.y],[tx,ty]],null,guide.off?'#ff966e9b':'#fffffb6b',2.2);g.setLineDash([])
   }
  }
 }
 function paint(s,c,k,aim){
  S=s;cam=c;W=c.raw.w;H=c.raw.h;kit=k;guide=aim;
  if(key[0]!==kit[0].main||key[1]!==kit[1].main){crowd=null;key=kit.map(o=>o.main)}
  g.lineCap='round';g.lineJoin='round';g.setTransform(canvas.width/W,0,0,canvas.height/H,0,0);
  grass();goal(0);goal(S.field.F);helpers();
  const ps=S.p.slice().sort((a,b)=>cam.raw.vertical?b.x-a.x:a.y-b.y);
  for(const p of ps)body(p);
  if(fadeW!==W){fadeW=W;fade=g.createRadialGradient(W/2,H/2,H*.34,W/2,H/2,Math.hypot(W,H)*.55);fade.addColorStop(0,'#02192400');fade.addColorStop(1,'#03101951')}
  g.fillStyle=fade;g.fillRect(0,0,W,H);
  for(const p of ps)label(p);
  ball();overlay()
 }
 return {paint}
}
return {make}
})();


