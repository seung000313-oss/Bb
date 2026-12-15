/* Source-linked photo study. All positions are decorative, game-space approximations. */
(function(root){
'use strict';
const A=root.NineParkArchitecture;
const source={
 material:'steel',seat:'#a04450',ribbon:'#b8a0a0',horizon:['#485268','#2f3846'],
 bowl:[[-84,-52,3,15.5,5.3,'#ab4858'],[-52,-45,2,12,4.5,'#aa4752'],
  [-44,-30,1,12.5,3.9,'#658356'],[-30,-18,1,13,3.3,'#698455'],[-18,-7,1,13,3.2,'#677d56'],
  [-7,4,1,9,3.0,'#575e57'],[4,10,1,9,3.5,'#565a57'],
  [19,31,1,11.5,3.3,'#648459'],[31,43,1,11.8,3.4,'#62855e'],
  [44,51,1,9,3.8,'#a24553'],[51,65,3,14.2,5.2,'#ab4755'],[65,84,3,15.5,5.3,'#ab4858']],
 canopies:[[-84,-51,37,21.5,15,'#b9bfc3'],[51,84,37,21.5,15,'#b9bfc3']],
 towers:[[-79,41,44,8],[-54,40,45,8],[-33,28,39,7],[37,33,40,8],[60,41,45,8],[78,41,44,8]],
 notes:['실제 항공사진: 내야 은백색 U자 차양, 붉은·분홍 좌석, 낮게 벌어진 외야, 우중간 전광판. 범위는 실측 아님.'],
};
const raw=A.forPark;
const paletteCache=new WeakMap();
function tone(scene){
 if(!scene||globalThis.NINE_WIZ_RAINBOW_REVIEW)return scene;
 if(!paletteCache.has(scene)){
  const dots=scene.layers.bowl.map(x=>x.t==='dot'?{...x,c:x.level?'#b69a9c':'#947579'}:x);
  paletteCache.set(scene,{...scene,layers:{...scene.layers,bowl:dots}});
 }
 return paletteCache.get(scene);
}
function recipe(on,bnd,wallH){
 if(!on)return raw.call(A,'kt',bnd,wallH);
 return tone(raw.call(A,globalThis.NINE_WIZ_RAINBOW_REVIEW?'kt-photo-demo':'kt-photo-muted',bnd,wallH));
}
A.add({'kt-photo-demo':source,'kt-photo-muted':{
 ...source,seat:'#754951',ribbon:'#8e8588',
 bowl:source.bowl.map(([a,b,n,width,h,col])=>[a,b,n,width,h,
  col?.startsWith('#a')?'#815259':col==='#575e57'||col==='#565a57'?'#555954':'#5c7053']),
 canopies:source.canopies.map(([a,b,o,y,d])=>[a,b,o,y,d,'#b0b4b8']),
}});
function draw(phase,{P,bnd,fence,wallH,poly,line,pt,ctx}){
 const seq=(n,f)=>Array.from({length:n+1},(_,i)=>f(i/n));
 const old=!!globalThis.NINE_WIZ_RAINBOW_REVIEW;
 if(phase==='wall'&&!old){
   // Photo reference: mostly dark ground-level sign bands, with restrained burgundy lettering panels.
   // These are anonymous scenic colors; no third-party sponsor logos are added.
   for(let i=0;i<17;i++){
    const lo=-44.7+i*5.23+.16,hi=lo+4.89, shade=i===4||i===15?'#632e39':i===1||i===12?'#374654':i===8||i===10||i===11?'#352e31':'#333640';
    const p=(a,h)=>P(fence(a)-.065,a,wallH(a)*h), m=lo+(hi-lo)*.5;
    poly([p(lo,.22),p(hi,.22),p(hi,.82),p(lo,.82)],shade);
    const q=pt(p(m,.51));
    if(q&&q.k>=.5&&q.x>=1){
      ctx.fillStyle=(i===6||i===14)?'#a99a77':'#b3aaa6';
      ctx.fillRect(q.x-q.k*1.18,q.y-q.k*.12,q.k*2.36,Math.max(.65,q.k*.17));
    }
   }
 }
 if(phase==='back'){
  const oval=(x,z,rx,rz,base,roof,col)=>{
   const f=(t,y)=>[x+Math.cos(t*2*Math.PI)*rx,y,z+Math.sin(t*2*Math.PI)*rz];
   for(let i=0;i<30;i++){
    const a=i/30,b=(i+1)/30;
    poly([f(a,0),f(b,0),f(b,base),f(a,base)],i%3===0?'#657179':col);
   }
   if(roof){for(let i=0;i<32;i++){const a=i/32,b=(i+1)/32,p=f(a,base),q=f(b,base);
     poly([p,q,[x,base+roof,z]],i%2?'#9ca8b1':'#aebcc5');line([p,[x,base+roof,z]],'#7b8d99',.6);}
   }else{poly(seq(34,t=>f(t,base)),'#8d989c');poly(seq(32,t=>[x+Math.cos(t*2*Math.PI)*rx*.84,base+.18,z+Math.sin(t*2*Math.PI)*rz*.82]),'#435863');}
   line(seq(32,t=>f(t,base+.08)),'#c8cbd0',1.1);
  };
  // Actual adjacent Suwon Sports Complex main oval (left) and gym's silver roof (right).
  oval(-98,243,60,34,18,0,'#687783');oval(94,215,29,25,13.5,8,'#667785');
  for(let i=0;i<11;i++){
   const X=-202+i*36+i%2*7,Z=281+(i%3)*18,H=12+(i*41%29), c=['#63707b','#74828c','#7b8791'][i%3];
   poly([[X,0,Z],[X+13,0,Z],[X+13,H,Z],[X,H,Z]],c);
   for(let h=4;h<H-1;h+=3)line([[X+2,h,Z-.15],[X+11,h,Z-.15]],'rgba(211,218,214,.32)',.6);
  }
 }
 if(phase==='front'){
  // Raised, long grassy freedom-seating terraces and wide pale separators; photo-derived zones.
  for(const [lo,hi] of [[-43,-5],[19,43]])for(const [o,h,col] of (old?[[3.1,4.45,'#5d7f52'],[6.4,5.52,'#6f8d5e'],[9.3,6.59,'#779565']]:[[3.1,4.45,'#53694f'],[6.4,5.52,'#617353'],[9.3,6.59,'#6f805e']])){
   const arc=k=>seq(18,t=>{const a=lo+(hi-lo)*t;return P(fence(a)+o+k,a,h+k*.24)});
   poly([...arc(0),...arc(2.1).reverse()],col);line(arc(2.1),'#9ba69a',1.1);
  }
  // A solid dark control/terrace front under the scoreboard, not a detached planet.
  const f=(a,y)=>P(bnd(a)+14,a,y);
  poly([f(5,0),f(19,0),f(19,10.5),f(5,10.5)],'#454c53');
  line([f(4.7,10.6),f(19.3,10.6)],'#bcbfc4',2);
  for(let a=6;a<=17;a+=1.45){const q=pt(f(a,8.55));if(q&&q.k>.35){ctx.fillStyle='#72808c';ctx.fillRect(q.x,q.y,Math.max(1,q.k*1.2),Math.max(1,q.k*1.4));}}
  // Keep the outfield room low and to the right, without crossing the video screen.
  const pub=(a,y)=>P(bnd(a)+12,a,y);
  poly([pub(24,5.5),pub(33,5.5),pub(33,9.0),pub(24,9.0)],'#556777');
  line([pub(24,9),pub(33,9)],'#88656b',1.35);
  for(let a=25;a<=32;a+=1.2){const q=pt(pub(a,7));if(q&&q.k>.32){ctx.fillStyle='#a7afad';ctx.fillRect(q.x,q.y,q.k*.48,q.k*.65);}}
  // One field-facing curved silver roof as seen from elevated outfield: arc runs behind home plate.
  const roof=(t,o,h)=>[(63+o)*Math.sin(t*Math.PI),h,26-(73+o)*Math.cos(t*Math.PI)];
  for(let i=-11;i<11;i++){
   const a=i/22,b=(i+1)/22;
   const A=roof(a,12,4),B=roof(b,12,4),C=roof(b,12,23.8),D=roof(a,12,23.8);
   poly([A,B,C,D],i%2?'#686772':'#74777d');
   for(const h of [7,13,18])line([roof(a,12,h),roof(b,12,h)],'#91929b',.72);
   poly([roof(a,0,22),roof(b,0,22),roof(b,13,25.2),roof(a,13,25.2)],i%2?'#aeb8c1':'#bac2c9');
   line([roof(a,0,22),roof(a,13,25.2)],'#8797a3',.72);
  }
  line(seq(26,t=>roof(t-.5,0,22)),'#d7dce0',1.38);
 }
}
root.NineWizPhoto=Object.freeze({recipe,draw,board:{angle:13,width:19,height:16,y:12,offset:15}});
})(globalThis);
