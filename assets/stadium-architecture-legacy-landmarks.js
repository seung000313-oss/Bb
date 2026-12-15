/* Native-feature-adjacent visuals only; all positions are render-space approximations. */
(function(root){
'use strict';
const A=root.NineParkArchitecture,old=root.NineLegacyOverseas;
if(!A||!old)throw Error('Load legacy overseas architectural pack first');
const parks={
 minute:{
  material:'brick',seat:'#7b4139',ribbon:'#c7a282',
  bowl:[[-84,-64,3,13.8,5],[-64,-51,2,12,4.6],[-47,-30,1,7,2.5,'#8b5141'],[-27,-12,1,12,4.1],[-12,8,1,12,4.0],[8,28,2,13,4.7],[28,48,2,13,4.8],[48,64,3,13,5.2],[64,84,3,15,5.3]],
  canopies:[[-83,-64,37,29,9,'#466455'],[52,83,35,25,12,'#466455']],
  notes:['트러스·유리창·크로퍼드 박스와 열차를 함께 보이게 하는 열린 원경. 브래킷/보 폭과 좌석 수는 표현용.']
 },
 oracle:{
  material:'brick',seat:'#45654b',ribbon:'#b68765',
  bowl:[[-84,-65,3,14.8,5.3],[-65,-43,2,14,4.9],[-43,-27,2,14,4.6],[-27,-11,2,12,4.4],[-11,4,1,13,3.9],[4,18,1,10,3.4],[51,65,1,9,3.5],[65,84,2,14,4.7]],
  canopies:[[-84,-57,35,24,10,'#59574d'],[65,84,24,15.7,11,'#59574d']],
  notes:['우익은 물을 가리는 새 상단석 없이 낮은 벽돌 아케이드·바닷가 보행로, 기존 바다·요트·유니폼 로고 유지.']
 },
};
A.add(parks);
root.NineLegacyOverseas=Object.freeze({has:id=>old.has(id)||Object.hasOwn(parks,id)});
function draw(id,phase,io){
 const {P,bnd,fence,wallH,poly,line,pt,ctx,w}=io;
 const chain=(min,max,n,f)=>Array.from({length:n+1},(_,i)=>f(min+(max-min)*i/n));
 const band=(min,max,n,bot,top,c)=>poly([...chain(min,max,n,bot),...chain(min,max,n,top).reverse()],c);
 const face=(a,b,y0,y1,f,c)=>poly([f(a,y0),f(b,y0),f(b,y1),f(a,y1)],c);
 if(id==='minute'&&phase==='back'){
  // Open view between steelwork. Actual roof deployment is not simulated.
  const t=(a,y,o=0)=>P(bnd(Math.max(-84,Math.min(84,a)))*.92+40+o,a,y);
  for(const offsets of [0,10]){
   for(const h of [46.5,50.2,59.5])line(chain(-87,86,35,a=>t(a,h,offsets)),'#36594e',h===59.5?2.5:1.65);
   for(let a=-86;a<84;a+=8){
    line([t(a,47,offsets),t(a+4,59.5,offsets),t(a+8,47,offsets)],'#638072',1.1);
    if(a%16===-6||a%16===10)line([t(a,50.2,0),t(a,50.2,10)],'#617c71',1.2);
   }
  }
  for(const a of [-76,-57,-36,30,54,74]){
   const f=(u,y)=>t(a+u,y,.3);
   face(-.35,.35,4,47,f,'#38564c');line([f(0,40),f(1.8,47)],'#6a8373',1);
  }
 }
 if(id==='minute'&&phase==='front'){
  // Rail gantry behind the boxes, and added detail to the train already in the engine.
  const rr=fence(-35)+14,y=16, f=(a,h,o=0)=>P(rr+o,a,h);
  for(let a=-46;a<-25;a+=3.2){
   face(a,a+.26,11.3,16,f,'#556155');
   line([f(a,11.7),f(a+3.2,15.8)],'#a09a81',.85);
  }
  line([f(-46,16.13,-.72),f(-25,16.13,-.72)],'#c2b68e',1.3);
  line([f(-46,16.5,-.92),f(-25,16.5,-.92)],'#3e5147',1.05);
  face(-39.15,-32.3,17.05,18.26,(a,h)=>f(a,h,-.94),'#3b514a');
  face(-38.7,-36.9,18.52,19.56,(a,h)=>f(a,h,-.94),'#af9767');
  line([f(-40,20.02,-.98),f(-32,20.02,-.98)],'#55493a',1.15);
  for(let a=-40;a<=-33;a+=1.65){
   const q=pt(f(a,16.86,-1));if(q&&q.k>.4){ctx.fillStyle='#182321';ctx.beginPath();ctx.arc(q.x,q.y,Math.max(.7,q.k*.62),0,Math.PI*2);ctx.fill()}
  }
  // Warm masonry footing and reserved view gaps behind Crawford Boxes.
  const wall=(a,h)=>P(bnd(a)+10.0,a,h);
  for(let a=-60;a<-43;a+=2.3){
   face(a,a+1.7,2,10.4,wall,'#844838');line([wall(a+.3,9.8),wall(a+1.5,9.8)],'#d1ad85',.85);
  }
 }
 if(id==='oracle'&&phase==='back'){
  // Cove-side promenade and subtle wake lines; leave the native boats and cove intact.
  const p=(a,o,y=.12)=>P(bnd(a)+o,a,y);
  band(24,82,30,a=>p(a,10),a=>p(a,15),'#82786e');
  for(const o of [16.7,36,51,69]){
   for(let a=28+(o%7);a<78;a+=10.5){
    line([p(a,o),p(a+3.5,o+.55),p(a+7.2,o+.1)],o<20?'#a0bed0':'#6594b0',o<20?1.25:.82);
   }
  }
  for(let a=28;a<=80;a+=4){
   line([p(a,14.8),p(a,14.8,1.6)],'#606768',.88);
  }
  line(chain(24,81,32,a=>p(a,14.8,1.52)),'#a2a8a8',1.55);
 }
 if(id==='oracle'&&phase==='wall'){
  // Add brick courses and rounded lintels in front of the existing arcade only.
  const f=(a,h,o=.46)=>P(fence(a)+o,a,wallH(a)+h);
  for(const h of [.20,3.05,3.42])line(chain(25.5,44.8,34,a=>f(a,h)),'#de9b6a',h===3.42?1.52:.80);
  for(let a=25.25;a<44.5;a+=1.5){
   const u=a+.73, bw=.49, h=1.79;
   const edge=chain(0,Math.PI,8,t=>f(u-bw*Math.cos(t),h+.72*Math.sin(t),.37));
   poly([f(u-bw,.35,.37),...edge,f(u+bw,.35,.37)],'#49392f');
   line([f(u-bw,.38,.35),...edge,f(u+bw,.38,.35)],'#bd875e',.99);
   line([f(a-.03,.22,.39),f(a-.03,3.46,.39)],'#8e573b',.73);
  }
  if(w>=620)for(let h=.62;h<6.3;h+=.69)line(chain(25,45,31,a=>P(fence(a)-.035,a,h)),'rgba(230,159,106,.31)',.59);
 }
}
root.NineLegacyLandmarks=Object.freeze({has:id=>Object.hasOwn(parks,id),draw});
})(globalThis);
