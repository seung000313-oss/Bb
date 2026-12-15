/* Review only — no team/stadium routing assumptions and no official fence measurements. */
(function(root){
'use strict';
const id='cheongna-review', A=root.NineParkArchitecture;
if(!A)throw Error('Stadium architecture renderer required');
const stadium={
 id,name:'청라돔',city:'인천 청라국제도시',shape:'smooth',unit:'m',
 knots:[[-45,95,3],[-22.5,112,3],[0,120,3],[22.5,112,3],[45,95,3]],
 labels:[-45,-22.5,0,22.5,45],
 feat:'공사 중인 스타필드 청라의 조감도 기반 게임 콘셉트. 좌·중·우 95·120·95m는 사용자 지정 임시 거리, 좌우중간 112m 및 펜스 높이 3m도 게임 가정입니다.',
 th:{sky:'dome',roof:'#333943',seats:['#724a4f','#623a43','#483641'],dots:'red',fence:'#2d423b',pad:'#f0c6bd',pole:'#ffd86a',board:'center',bg:[],special:[]}
};
A.add({
 [id]:{
  material:'steel',seat:'#8b3b48',ribbon:'#8c4650',horizon:['#454d5c','#292a33'],
  bowl:[[-84,-59,3,17,5.5],[-59,-43,3,16,5.1],[-43,-20,2,15,4.6],[-20,-7,1,10,4.0],[-7,9,1,10,4.2],[9,23,2,15,4.8],[23,45,3,14,4.9],[45,63,3,15,5.1],[63,84,3,17,5.6]],
  boards:[{a0:1,w:53,h:15,y:19,o:29,shape:'rectangle',title:'CHEONGNA',post:2}],
  notes:['DLA+/Thornton Tomasetti와 신세계 공개 조감도 기반: 고정 대공간 돔, 복합몰과 맞닿는 단차/개방면, 난간을 따라 구획화된 다층 관람석.']
 }
});
function draw(phase,{P,bnd,poly,line,pt,ctx,w}){
 const N=8, seq=(n,f)=>Array.from({length:n+1},(_,i)=>f(i/n));
 if(phase==='rear'){
  // Stacked concourses and visually open retail frontage, no third-party assets/logotypes.
  const r=(a,h,o=0)=>P(bnd(a)+34+o,a,h);
  for(const [lo,hi] of [[-60,-16],[14,64]]){
   const shell=(h,o=0)=>seq(25,t=>r(lo+(hi-lo)*t,h,o));
   for(const [y,c] of [[9,'#49525e'],[16,'#5b646e'],[24,'#59636d'],[31,'#63717c']]){
    poly([...shell(y),...shell(y+4.8).reverse()],c);
    line(shell(y+5.3,-.15),'#a5a9b0',1.35);
    for(let a=lo+.8;a<hi-1;a+=3.6){
     const k=hi-a<2.2?hi:a+2.25,f=(ang,h)=>r(ang,h,-.35);
     poly([f(a,y+.8),f(k,y+.8),f(k,y+3.65),f(a,y+3.65)],a>5?'#9a877d':'#7e8a95');
     if(w>600)line([f(a+.53,y+.82),f(a+.53,y+3.60)],'#d2cfcc',.7);
    }
   }
  }
 }
 if(phase==='roof'){
  // Fixed polygonal ceiling perimeter; panel shape is an interpretation of the designer render.
  const t=i=>(i/N)*Math.PI*2+Math.PI/N,
        ring=(i,r,h)=>[130*r*Math.sin(t(i)),h,50+122*r*Math.cos(t(i))];
  for(let i=0;i<N;i++){
   const j=(i+1)%N;
   poly([ring(i,1,43),ring(j,1,43),ring(j,.66,68),ring(i,.66,68)],i%2?'#666f79':'#707984');
   poly([ring(i,.66,68),ring(j,.66,68),ring(j,.33,77),ring(i,.33,77)],i%2?'#777f89':'#818996');
   poly([ring(i,.33,77),ring(j,.33,77),[0,79,50]],'#858d98');
   line([ring(i,1,43),ring(i,.65,65),ring(i,.32,73.5),[0,76,50]],'#a5adb6',2);
   line([ring(i,1,43),ring(j,1,43)],'#bdc4ca',2.8);
   line([ring(i,.94,48),ring(j,.94,48)],'#3f4955',3.1);
   line([ring(i,.62,65),ring(j,.62,65)],'#aeb7c1',1.7);
   for(let k=0;k<8;k++){
    const a=ring(i,.90,50),b=ring(j,.90,50),u=(k+.3)/8;
    const q=pt(a.map((v,l)=>v+(b[l]-v)*u));
    if(q&&q.x>=0&&q.x<w&&q.k>.25){
     const sz=Math.max(1,q.k*.9);
     ctx.fillStyle='#f5f4e5';ctx.fillRect(q.x-sz,q.y-sz*.25,sz*2,sz*.55);
    }
   }
  }
 }
}
root.NineCheongnaReview=Object.freeze({stadium,draw});
})(globalThis);
