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
  g.font='800 '+sz+'px -apple-system,Segoe UI,sans-serif';g.textAlign=align;g.textBaseline='middle';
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
  const count=small?12:18;
  for(let j=0;j<count;j++)rect(j*F/count,0,F/count+.032,h,small?(j%2?'#2e5468':'#2c5166'):(j%2?'#3d8a47':'#438f4d'));
  if(!small)for(let j=0;j<8;j++)if(j%2===0)rect(0,j*h/8,F,h/8,'#d8ffb405');
  const shine=cam.raw.vertical?g.createLinearGradient(0,0,0,H):g.createLinearGradient(0,y0,0,y1);
  shine.addColorStop(0,small?'#0c113465':'#11342c42');shine.addColorStop(.46,small?'#6eb7b111':'#e7ffb114');shine.addColorStop(1,'#12251f23');
  rect(0,0,F,h,shine);if(!bgPat)texture();
  g.save();g.beginPath();for(const [i,q] of [[0,0],[F,0],[F,h],[0,h]].entries()){const a=point(...q);if(!i)g.moveTo(...a);else g.lineTo(...a)}
  g.closePath();g.clip();g.translate(-Math.round(cam.x*cam.scale),-Math.round(cam.y*cam.scale*.69));g.fillStyle=bgPat;g.fillRect(Math.round(cam.x*cam.scale)-2,Math.round(cam.y*cam.scale*.69)-2,W+4,H+4);g.restore();
  if(!small){
   path([[0,0],[0,h],[Math.min(4,F),h],[F*.14,Y],[F*.22,0]],'#0e313126');
   const off=F*.80;path([[off,0],[F,0],[F,h*.42],[F*.93,h*.37]],'#0c344d1a');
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

 function body(p){
  const [x,y]=point(p.x,p.y),small=S.field.small;
  if(x< -55||x>W+55||y< -25||y>H+93)return;
  const sr=C.factor(cam,p.y,p.x),scale=clip(cam.scale*sr*.051*(small?.78:1),.54,1.74),w=scale;
  const sp=clip(Math.hypot(p.vx,p.vy)/7.1,0,1.14),cycle=p.cycle*TAU,swing=Math.sin(cycle)*sp,bob=Math.abs(Math.cos(cycle))*sp*1.95,
        dx=cam.raw.vertical?p.fy:p.fx,dy=cam.raw.vertical?-p.fx:p.fy,keeper=p.role==='GK',selected=p.i===S.selected,owner=S.ball.owner===p.i,diving=p.dive>0,
        slide=p.sliding>0,kick=Math.sin(clip(p.boot/.24,0,1)*Math.PI),celebrate=S.phase==='골'&&S.scores.at(-1)?.t===p.t;
  const visual=globalThis.SF11Looks?.[p.uid]||p.appearance||{},build=visual.build==='strong'?1.11:visual.build==='slim'?.91:1;
  const height=visual.height?clip(.42+.58*visual.height/181,.917,1.085):1;
  const kit1=kit[p.t],main=keeper?(p.t?'#ffb83f':'#d8ff45'):kit1.main,accent=keeper?'#152744':kit1.accent,
        shorts=keeper?'#14253b':kit1.shorts,sleeve=kit1.pattern==='sleeve'&&!keeper?accent:main,
        hair=visual.hair||'#272523',skin=visual.skin||'#c99368',boot=['#14202c','#f78d4a','#f6f9dc','#b2f14b'][(p.i+(+p.no||1))%4];
  const left=dx<0?-1:1;
  g.save();g.translate(x,y);g.scale(w*build,w*height);
  const move=p.dMove&&p.dMove.until>S.play?p.dMove:null;
  if(move){
   const u=clip((S.play-move.at)/(move.until-move.at),0,1);
   const f=Math.sin(u*Math.PI);
   if(move.kind==='phantom'||move.kind==='scissors'){
    const yaw=Math.sin(u*(move.kind==='phantom'?2:3)*Math.PI)*.21*(1-u*.45);
    g.rotate(yaw);
   }
   const trail=move.kind==='knock'?'#b9f4ff':'#fff0a3';
   ellipse(0,2,17+u*15,7+u*5,null,trail+Math.round(160*f).toString(16).padStart(2,'0'),1.7);
  }
  ellipse(6,1,18,5,'#001c2d40',null,0,-.14);ellipse(-2,1.5,14,4.5,'#04162055');
  if(selected||owner){
   ellipse(0,1,17,7.3,null,'#0026338a',4);
   ellipse(0,1,17,7.3,null,selected?'#f3ff87':'#fefefe',2);
   if(selected&&S.phase==='live'){
    const u=owner?S.held:p;if(owner&&Math.hypot(u.x,u.y)>.2){
     g.save();g.rotate(cam.raw.vertical?Math.atan2(-u.x*cam.raw.sy,u.y):Math.atan2(u.y*.69,u.x));poly([[21,-4],[31,0],[21,4]],'#edff7b','#142e30aa',1);g.restore()
    }
   }
  }
  if(p.head>0)g.translate(1.5*left,-10*Math.sin(Math.PI*p.head/.41));
  if(diving){g.translate(0,-6);g.rotate((p.diveDir||1)*.72)}
  if(slide){g.translate(-left*4,0);g.rotate(-left*.94)}
  const hx=dx*sp*1.3,hip=-17.2-bob*.53,tx=dx*(1+sp*2.6),top=-34-bob+Math.abs(dy)*1.5;
  const lift=dy*2.4;
  function limb(a,b,c,width){line(a[0],a[1],b[0],b[1],'#10202d8c',width+1.9);line(a[0],a[1],b[0],b[1],c,width)}
  // Feet, knees, shorts. Leading leg follows the same stride angle as possession.
  for(const side of [1,-1].sort((a,b)=>(a-b)*dx)){
   const phase=side*swing,jump=Math.max(0,-phase)*5,sole=(side<0?kick*10:0),
     ox=side*4.1*(.58+Math.abs(dy)*.47),oy=side*dx*1.65,
     knee=[hx+ox+dx*(phase*5+2+sole*.5),-10.4-bob*.3+dy*phase*3+oy-sole*.49],
     foot=[ox+dx*(phase*9+sole),-.9+dy*(phase*5+sole*.56)+oy-jump-sole*.75];
   limb([hx+ox*.75,hip],knee,skin,5.3);
   line(hx+ox*.75,hip,hx*.32+ox+dx*(phase*3.5+sole*.3),hip+5,shorts,6.8);
   limb(knee,foot,keeper?accent:shorts,4.25);
   line(knee[0],knee[1]+.7,knee[0]*.8+foot[0]*.2,knee[1]*.8+foot[1]*.2,main,4.45);
   limb(foot,[foot[0]+dx*4,foot[1]+dy*2.1+.5],boot,3.25)
  }
  function arm(k){
    const offset=swing*k, raise=celebrate||diving,
      start=[tx+k*6.75,top+2.7+k*dx],mid=[tx+k*(raise?11.4:9.35)-dx*offset*4.8,top+(raise?-3:8.5)+k*dx-offset*dy*2],
      tip=[mid[0]+dx*(raise?1:3.8)-offset*dx*4.5+k*(p.shield?5:.8),mid[1]+(raise?-5.4:4.1)-sp*1.6-k*dy];
    limb(start,mid,sleeve,4.65);limb(mid,tip,skin,3.58);
    if(keeper)ellipse(tip[0],tip[1],2.95,3,'#ffffee','#293542',.9)
  }
  arm(-left);
  const shirt=[[tx-6.8,top+1.8],[tx-2.4,top],[tx+2.4,top],[tx+6.8,top+1.8],[hx+5.65,hip+.3],[hx-5.65,hip+.3]];
  poly(shirt,main,'#081d23c6',1.55);
  g.save();g.clip();
  if(!keeper){
   if(kit1.pattern==='stripe')for(let k=-1;k<=1;k++)line(tx+5.1*k,top,hx+4.35*k,hip,accent,2.47);
   if(kit1.pattern==='center')line(tx,top,hx,hip,accent,3.6);
   if(kit1.pattern==='sash')line(tx-6.2,top+1.8,hx+6,hip-2,accent,3.3);
   if(kit1.pattern==='lines')for(let k=-1;k<=1;k+=2)line(tx+k*5.3,top,hx+k*5.2,hip,accent,1.12)
  }
  const gl=g.createLinearGradient(tx-7,0,tx+7,0);gl.addColorStop(0,'#080f2b60');gl.addColorStop(.44,'#fffefa0f');gl.addColorStop(.83,'#f5f6fa2d');gl.addColorStop(1,'#08122148');
  g.fillStyle=gl;g.fillRect(-16,-38,32,27);
  g.restore();
  line(tx-3,top+1,tx+3,top+1,accent,1.8);
  line(hx-4.5,hip,hx+4.5,hip,shorts,3.3);
  if(!slide&&!diving)text((tx+hx)*.5,top+9.8,String(p.no),9,'#fff','center',2.1);
  arm(left);
  const cx=tx+dx*1.34,cy=top-4.9+lift*.42;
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
  const top=y-height;
  poly([[x-6.5,top-8],[x+6.5,top-8],[x,top-.7]],shade,'#112e36bd',1.5);
  const name=p.name.length>18?p.name.split(' ').slice(-1)[0]:p.name;
  text(clip(x,65,W-65),Math.max(19,top-19),name,cam.raw.mobile?16:14,shade,'center',3.8)
 }
 function ball(){
  const b=S.ball,[x,y]=point(b.x,b.y,b.z),base=point(b.x,b.y),r=clip(cam.scale*C.factor(cam,b.y,b.x)*(S.field.small?.23:.282),4.6,7.8);
  if(b.owner==null&&Math.hypot(b.vx,b.vy)>13&&S.phase==='live'){
   const prev=point(b.x-b.vx*.06,b.y-b.vy*.06,b.z-b.vz*.06),dx=x-prev[0],dy=y-prev[1];
   const trail=g.createLinearGradient(x,y,x-dx,y-dy);trail.addColorStop(0,'#f1fcdc7b');trail.addColorStop(1,'#fffff000');
   line(x,y,x-dx,y-dy,trail,r*.96)
  }
  ellipse(base[0]+2,base[1]+1.5,r*1.34,r*.63,'#0616209b');
  if(b.z>.5)ellipse(base[0],base[1],r*1.55,r*.69,null,'#ffffefaf',1.4);
  ellipse(x,y,r+.6,r+.6,'#fafffd','#082f328a',1.7);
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


