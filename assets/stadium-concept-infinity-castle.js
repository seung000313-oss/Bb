/* 무한성: 위아래도 끝도 없는 목조 성 한가운데 놓인 가상 구장. 특정 작품의 인물·문양·로고·장면은 쓰지 않는다. */
(function(root){
'use strict';
const id='infinity-castle', A=root.NineParkArchitecture;
if(!A)throw Error('Stadium architecture renderer required');
const stadium={
 id,name:'무한성',city:'가상 구장',shape:'poly',unit:'m',
 knots:[[-45,97,3.6],[-28,115,3.6],[-13,123.5,3.6],[0,120.4,3.6],[13,123.5,3.6],[28,115,3.6],[45,97,3.6]],labels:[-45,-28,0,28,45],
 feat:'끝없는 목조 성 안에 다다미를 깐 가상 구장. 중앙 담장이 방 벽처럼 일직선이라 정중앙 120m보다 좌우중간 123m가 더 깊어요. 좌우 폴은 97m, 펜스는 3.6m예요. 실내라 비와 바람이 없어요.',
 th:{sky:'dome',skyColors:['#140a06','#3a1e0e','#6e3d1a'],roof:'#2a1710',far:'#150b06',seats:['#6b2a22','#5a231d','#4a1d18'],dots:'mix',fence:'#2c1811',pad:'#e2a24a',pole:'#ffd27a',board:'center',bg:[],special:[],
  plainFence:true,
  turf:{grass:'#737a41',dirt:'#7b4c2b',inner:'#737a41',mound:'#8a5733',track:'#5b3620',seam:'#23231c',mat:6}}
};
A.add({[id]:{
 material:'timber',seat:'#74302a',ribbon:'#d9923c',horizon:['#4a2612','#1c0f08'],
 bowl:[[-84,-56,3,15,5.2],[-56,-41,2,14,5],[-41,-27,2,12,4.4],[-27,-13,1,11,4],[-13,13,1,9,3.4],[13,27,1,11,4],[27,41,2,12,4.4],[41,56,2,14,5],[56,84,3,15,5.2]],
 boards:[{a0:0,w:46,h:15,y:17,o:20,kind:'video',col:'#3a2015',title:'무한성'}]
}});
const D=Math.PI/180, hash=n=>{const v=Math.sin(n*127.1+31.7)*43758.5453;return v-Math.floor(v)};
const HAZE=[74,40,19], hex=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16));
const fogged=(c,k)=>'#'+hex(c).map((v,i)=>Math.round(v+(HAZE[i]-v)*k).toString(16).padStart(2,'0')).join('');
// 건물 덩어리: [방위각, 거리, 바닥 높이, 너비, 높이, 깊이, 돌림(0 바로, 1·3 옆으로, 2 거꾸로), 번호]
const blocks=(()=>{
 const out=[];let n=0;
 for(let a=-180;a<180;a+=9){
  const near=n++, d=168+hash(near)*52;let y=-6+hash(near+.3)*12;
  while(y<148){
   const k=n++, h=22+Math.floor(hash(k)*4)*5.5, w=20+Math.floor(hash(k+.2)*4)*7;
   if(hash(k+.4)>.13)out.push([a+hash(k+.6)*5-2.5,d+hash(k+.8)*44-22,y,w,h,14+hash(k+.7)*16,[0,1,0,2,3,0,1,2][Math.floor(hash(k+.9)*8)],k]);
   y+=h+(hash(k+.5)<.3?7:1.5);
  }
 }
 return out.sort((p,q)=>q[1]-p[1]);
})();
const bridges=[[-34,-4,44,178,0],[8,40,58,172,1],[-66,-30,74,186,0],[36,72,38,180,1],[-12,22,92,190,0],[96,140,52,176,0],[-150,-104,64,182,1]];
const stairs=[[-24,150,26,1],[27,154,34,-1],[-52,160,58,-1],[56,158,66,1],[4,176,70,1]];
function castle({poly,line,pt,ctx,w,all}){
 for(const [a,d,y0,bw,bh,dep,rot,k] of blocks){
  let plain=w<580&&!all;const s=Math.sin(a*D),c=Math.cos(a*D),mid=[d*s,y0+bh/2,d*c];
  if(!all){const q=pt(mid);if(!q||q.k<=0||q.x<-bw*q.k||q.x>w+bw*q.k||q.y<-bh*q.k)continue;if(q.k<3.4)plain=true}
  const fog=Math.min(.55,Math.max(.03,(d-150)/170)), tone=.82+.3*hash(k+.11), F=v=>fogged(v,fog);
  const turned=rot%2, W=turned?bh:bw, H=turned?bw:bh;                  // 돌린 덩어리는 층이 세로로 선다
  const at=(u,v,o=0)=>{let x=u-W/2,z=v-H/2;if(rot===1)[x,z]=[-z,x];else if(rot===2)[x,z]=[-x,-z];else if(rot===3)[x,z]=[z,-x];
   return[(d+o)*s+x*c,y0+bh/2+z,(d+o)*c-x*s]};
  const quad=(u0,u1,v0,v1,col,o=0)=>poly([at(u0,v0,o),at(u1,v0,o),at(u1,v1,o),at(u0,v1,o)],F(col));
  // 옆면과 밑면: 깊이 방향으로 이어져 상자가 아니라 건물로 보인다
  const P0=(x,y,o)=>[(d+o)*s+x*c,y,(d+o)*c-x*s], side=(x)=>poly([P0(x,y0,0),P0(x,y0,dep),P0(x,y0+bh,dep),P0(x,y0+bh,0)],F('#24130c'));
  side(-bw/2);side(bw/2);
  poly([P0(-bw/2,y0,0),P0(bw/2,y0,0),P0(bw/2,y0,dep),P0(-bw/2,y0,dep)],F('#1c0f09'));
  quad(0,W,0,H,'#2a170e');
  const floors=Math.max(1,Math.round(H/5.5)), fh=H/floors, bays=Math.max(2,Math.round(W/7)), bwid=W/bays;
  for(let j=0;j<floors;j++){
   const v=j*fh;
   for(let i=0;i<bays;i++){
    const r=hash(k*7+j*3.3+i*1.7),u=i*bwid+.35,e=(i+1)*bwid-.35;
    if(r<.40){                                                        // 앞이 트인 다다미방: 안벽·바닥·등불
     quad(u,e,v+.9,v+fh-1.15,tone>.97?'#e0953f':'#c87b30',-.05);
     quad(u,e,v+.9,v+1.9,'#a08c48',-.1);
     if(!plain){quad(u+.5,u+2.0,v+1.9,v+fh-1.7,'#f0c47c',-.12);quad((u+e)/2-.35,(u+e)/2+.35,v+fh-2.3,v+fh-1.4,'#ffe9b4',-.15)}
    }else if(r<.78){                                                  // 불 켜진 창호지문
     quad(u,e,v+.9,v+fh-1.15,r<.6?'#f2bd6a':'#ffd894',-.05);
     if(!plain)for(let m=1;m<4;m++){const x=u+(e-u)*m/4;line([at(x,v+.9,-.1),at(x,v+fh-1.15,-.1)],F('#4a2a17'),m===2?1.6:.8)}
     if(!plain)line([at(u,v+fh*.5,-.1),at(e,v+fh*.5,-.1)],F('#4a2a17'),.8);
    }else quad(u,e,v+.9,v+fh-1.15,r<.9?'#7a4622':'#472717',-.05);
   }
   poly([at(-.8,v+fh-1.1,-3),at(W+.8,v+fh-1.1,-3),at(W,v+fh-.1,0),at(0,v+fh-.1,0)],F(j%2?'#1f2024':'#191a1e'));   // 기와 처마
   line([at(-.8,v+fh-1.1,-3),at(W+.8,v+fh-1.1,-3)],F('#5a4636'),1);
   line([at(0,v+1.9,-1),at(W,v+1.9,-1)],F('#7a4a28'),1.1);           // 난간
  }
 }
 const arc=(a0,a1,r,y,n=10)=>Array.from({length:n+1},(_,i)=>{const a=(a0+(a1-a0)*i/n)*D;return[r*Math.sin(a),y,r*Math.cos(a)]});
 for(const [a0,a1,y,r,covered] of bridges){                          // 벽에서 벽으로 건너는 나무 회랑
  poly([...arc(a0,a1,r,y-1.4),...arc(a0,a1,r,y+.2).reverse()],'#3b2114');line(arc(a0,a1,r,y+.3),'#a0632f',1.6);
  for(const h of [1.5,2.8])line(arc(a0,a1,r-.1,y+h),'#7f4b27',1);
  const n=Math.round((a1-a0)/3.2);
  for(let i=0;i<=n;i++){const a=a0+(a1-a0)*i/n,[p]=arc(a,a,r-.15,y,1),t=[p[0],y+(covered?6.6:2.9),p[2]];line([p,t],'#5a341d',covered?1.9:1.2);
   if(i%2)lantern(a,r-.6,y+(covered?4.1:3.4),.62,{poly,pt,ctx,w})}
  if(covered)poly([...arc(a0-1,a1+1,r-3,y+6.2),...arc(a0,a1,r+1,y+8.6).reverse()],'#1d1e22');
 }
 for(const [a,r,y,dir] of stairs){                                   // 허공에서 끊기는 계단
  const s=Math.sin(a*D),c=Math.cos(a*D),q=(u,v)=>[r*s+u*c*dir,y+v,r*c-u*s*dir],N=w<580&&!all?9:16;
  poly([q(0,-1.4),q(N*1.5,N*1.2-1.4),q(N*1.5,N*1.2),q(0,0)],'#342014');
  for(let i=0;i<N;i++){poly([q(i*1.5,i*1.2),q(i*1.5+1.6,i*1.2),q(i*1.5+1.6,i*1.2+.55),q(i*1.5,i*1.2+.55)],i%2?'#8a552d':'#75462a')}
  line([q(0,3.4),q(N*1.5,N*1.2+3.4)],'#8a552d',1.6);for(let i=0;i<=N;i+=4)line([q(i*1.5,i*1.2),q(i*1.5,i*1.2+3.4)],'#5a341d',1.2);
 }
}
function lantern(a,r,y,size,{poly,pt,ctx,w}){
 const s=Math.sin(a*D),c=Math.cos(a*D),q=(u,v,o=0)=>[(r-o)*s+u*c,y+v,(r-o)*c-u*s],h=size*1.35;
 const p=pt(q(0,0));
 if(p&&p.k>.2&&p.x>-60&&p.x<w+60){const R=Math.min(60,Math.max(3,p.k*size*4.2)),g=ctx.createRadialGradient(p.x,p.y,0,p.x,p.y,R);g.addColorStop(0,'rgba(255,196,104,.50)');g.addColorStop(1,'rgba(255,160,60,0)');ctx.fillStyle=g;ctx.fillRect(p.x-R,p.y-R,R*2,R*2)}
 poly([q(-size,-h),q(size,-h),q(size,h),q(-size,h)],'#ffe2a0');
 for(const v of [-h,h])poly([q(-size*1.12,v-size*.16,.05),q(size*1.12,v-size*.16,.05),q(size*1.12,v+size*.16,.05),q(-size*1.12,v+size*.16,.05)],'#24130c');
}
function draw(phase,g){
 const {P,bnd,fence,wallH,poly,line}=g;
 if(phase==='back')castle(g);
 if(phase==='front')for(const a of [-78,-66,-54,-44,-34,-24,24,34,44,54,66,78]){   // 관중석 사이 등롱 기둥
  const r=bnd(a)+4.5,y=Math.abs(a)>50?14:12.5;
  line([P(r,a,2.5),P(r,a,y+2.6)],'#4a2a18',3.2);line([P(r,a-.9,y+2.5),P(r,a+.9,y+2.5)],'#4a2a18',2.6);lantern(a,r-.4,y,1.15,g);
 }
 if(phase==='wall'){                                                              // 격자 나무 담장과 처마 끝 불빛
  const f=(a,h)=>P(fence(a)-.06,a,wallH(a)*h),run=h=>Array.from({length:61},(_,i)=>f(-45+i*1.5,h));
  for(let a=-45;a<45;a+=3){poly([f(a+.25,.16),f(a+2.75,.16),f(a+2.75,.70),f(a+.25,.70)],a%2?'#4a2a19':'#3f2315');for(let m=1;m<4;m++)line([f(a+.25+m*.62,.16),f(a+.25+m*.62,.70)],'#6b3f24',1)}
  line(run(.12),'#1a0d08',2);line(run(.78),'#d58a37',2.2);line(run(.9),'#5b3620',1.4);
 }
}
// 외야 다다미 이음선. 안쪽만 남기도록 담장 거리로 자른다
function seams(turf,{line,reach}){
 const m=turf.mat,keep=(x,z)=>{const r=Math.hypot(x,z);return z>-14&&r<reach(Math.atan2(x,z)/D)-.6};
 const run=(from,to,f)=>{let seg=[];const end=()=>{if(seg.length>1)line([seg[0],seg[seg.length-1]],turf.seam,1);seg=[]};for(let t=from;t<=to;t+=2){const [x,z]=f(t);keep(x,z)?seg.push([x,.006,z]):end()}end()};
 for(let z=-12;z<=126;z+=m/2*2)run(-108,108,t=>[t,z]);
 for(let x=-102;x<=102;x+=m*2)run(-14,126,t=>[x,t]);
}
root.NineInfinityCastle=Object.freeze({stadium,has:v=>v===id,draw,seams});
})(globalThis);
