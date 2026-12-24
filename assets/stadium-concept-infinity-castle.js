/* 무한성: 방들이 직각으로 뒤엉킨 성 안의 아주 큰 다다미방에서 야구를 하는 가상 구장.
   특정 작품의 인물·문양·로고·장면은 쓰지 않는다. 라인·베이스·타석은 먹을 묻힌 붓으로 거칠게 그은 획이다.
   평면은 1루선(u)·3루선(v)에 나란한 직각 좌표로 정하고, 실제 m를 게임에 그대로 쓴다. */
(function(root){
'use strict';
const id='infinity-castle', A=root.NineParkArchitecture;
if(!A)throw Error('Stadium architecture renderer required');
const D=Math.PI/180, R2=Math.SQRT1_2;
const RF=99, LF=92, LH=12, RH=4;                              // 폴까지의 거리와 기본 담장 높이(베이커 볼과 반대로 좌측이 높다)
// 외야로 밀고 들어온 방: [u0,u1,v0,v1,높이]
const BLOCKS=[[22,36,84,LF,9],[52,66,80,LF,6.5],[74,89.1,89.1,LF,5],[89.1,RF,74,LF,5],[92.5,RF,59,69,7],[86,RF,38,49,3.6],[91,RF,13,27,5.5]];
const hash=n=>{const v=Math.sin(n*127.1+31.7)*43758.5453;return v-Math.floor(v)};
// 홈에서 th 방향으로 가장 먼저 만나는 벽
function wallAt(th){
 const a=(th+45)*D, s=Math.sin(a), c=Math.cos(a); let d=1e9,h=0;   // u=d*s, v=d*c
 const hit=(x,y)=>{if(x>0&&x<d-1e-9){d=x;h=y}};
 hit(s>1e-9?RF/s:1e9,RH);hit(c>1e-9?LF/c:1e9,LH);
 for(const [u0,u1,v0,v1,y] of BLOCKS){
  if(s>1e-9){const t=u0/s;if(t*c>=v0-1e-9&&t*c<=v1+1e-9)hit(t,y)}
  if(c>1e-9){const t=v0/c;if(t*s>=u0-1e-9&&t*s<=u1+1e-9)hit(t,y)}
 }
 return[d,h];
}
const knots=(()=>{
 const E=.02, th=(u,v)=>Math.atan2(u,v)/D-45, cut=new Set([-45,45]);
 cut.add(th(RF,LF));for(const [u0,u1,v0,v1] of BLOCKS)for(const u of [u0,u1])for(const v of [v0,v1])cut.add(th(u,v));
 const a=[...cut].sort((x,y)=>x-y), out=[];
 for(let i=0;i<a.length-1;i++){if(a[i+1]-a[i]<3*E)continue;
  const l=i?a[i]+E:-45, r=i<a.length-2?a[i+1]-E:45;for(const t of [l,r]){const [d,h]=wallAt(t);out.push([t,d,h])}}
 return out;
})();
const stadium={walled:true,
 id,name:'무한성',city:'가상 구장',shape:'poly',unit:'m',scale:1,knots,labels:[-45,-26,-9,0,17.3,45],
 feat:'무한성 안에 생긴 아주 큰 다다미방 구장. 좌측 폴 92m, 중앙 126m, 우측 폴 99m인 사각형 방에 다른 방들이 직각으로 밀고 들어와 펜스 거리와 높이가 자리마다 달라요. 좌측 벽은 12m로 높고 우측은 낮아요. 라인과 베이스, 타석은 검은 먹으로 거칠게 그은 붓 획이에요.',
 th:{sky:'dome',skyColors:['#120805','#2a160c','#4a2a15'],roof:'#2a1710',far:'#150b06',seats:['#5b2a22','#4b221c','#3c1b17'],dots:'mix',fence:'#33190f',pad:'#e2a24a',pole:'#0b0a0a',board:'center',bg:[],special:[],
  turf:{square:true,rubber:'#15100d',grass:'#9a7a42',dirt:'#8f6b3c',inner:'#b99a5e',mound:'#c9a969'}}
};
A.add({[id]:{
 material:'timber',seat:'#6a2c26',ribbon:'#d9923c',horizon:['#2c170c','#160b06'],
 bowl:[[-84,-50,2,11,5],[50,84,2,11,5]],
 boards:[{a0:0,w:34,h:13,y:27,o:-17,kind:'video',col:'#3a2015',post:0,screen:'#1a0f0a',strip:'#6b1d18',title:'무한성'}]
}});
// 직각 좌표(게임 m) → 게임 공간
const W=(u,v,y=0)=>[(u-v)*R2,y,(u+v)*R2];
const U=RF, V=LF, FOUL=17, BACK=46, TOP=64;
const plan=()=>[W(-FOUL,-FOUL),W(U,-FOUL),W(U,V),W(-FOUL,V)].map(p=>[p[0],p[2]]);
const MEMO=new Map(), shade=(c,k)=>{const n=Math.round(k*50),key=c+n;let v=MEMO.get(key);if(!v)MEMO.set(key,v=tint(c,n/50));return v};
const tint=(c,k)=>'#'+[1,3,5].map(i=>Math.max(0,Math.min(255,Math.round(parseInt(c.slice(i,i+2),16)*k))).toString(16).padStart(2,'0')).join('');

// 벽 한 칸(bw×bh)을 방으로 채운다. Q(x,y,o)는 벽 좌표를 공간으로 옮기고 o는 방 안쪽(+)·앞쪽(-)
function rooms(g,Q,bw,bh,rot,k,lum){
 const {poly,line,pt,w,all}=g;let plain=false;
 if(!all){const q=[Q(0,0,0),Q(bw,0,0),Q(bw,bh,0),Q(0,bh,0)].map(pt),on=q.filter(Boolean);
  if(!on.length)return;if(on.length===4&&(on.every(p=>p.x<-20)||on.every(p=>p.x>w+20)||on.every(p=>p.y<-20)))return;
  plain=on.every(p=>p.k<(w<700?6:4.6))}
 const C=c=>shade(c,lum), turned=rot%2, X=turned?bh:bw, Y=turned?bw:bh;
 const at=(x,y,o=0)=>rot===1?Q(y,bh-x,o):rot===2?Q(bw-x,bh-y,o):rot===3?Q(bw-y,x,o):Q(x,y,o);
 const quad=(x0,x1,y0,y1,c,o=0)=>poly([at(x0,y0,o),at(x1,y0,o),at(x1,y1,o),at(x0,y1,o)],C(c));
 quad(0,X,0,Y,'#2a170e');
 const floors=Math.max(1,Math.round(Y/5)), fh=Y/floors, bays=Math.max(1,Math.round(X/6)), b=X/bays, t=Math.min(.9,fh*.17);
 for(let j=0;j<floors;j++){const y=j*fh,y0=y+t*.8,y1=y+fh-t*1.1;
  for(let i=0;i<bays;i++){const r=hash(k*7.3+j*3.3+i*1.7),x0=i*b+.3,x1=(i+1)*b-.3;
   if(r<.38){                                                   // 앞이 트인 방: 안벽, 다다미, 옆벽, 등불
    quad(x0,x1,y0,y1,r<.2?'#cf8436':'#b9702c',-.12);
    poly([at(x0,y0,-.24),at(x1,y0,-.24),at(x1-b*.14,y0+fh*.17,-.24),at(x0+b*.14,y0+fh*.17,-.24)],C('#a88a48'));
    if(!plain){poly([at(x0,y0,-.24),at(x0+b*.14,y0+fh*.17,-.24),at(x0+b*.14,y1,-.24),at(x0,y1,-.24)],C('#7b4520'));
     quad(x0+b*.30,x0+b*.58,y0+fh*.17,y1-fh*.12,'#efc27a',-.24);quad(x1-b*.27,x1-b*.17,y0+fh*.2,y0+fh*.42,'#ffe9b4',-.24)}
   }else if(r<.76){                                             // 불 켜진 창호지문
    quad(x0,x1,y0,y1,r<.58?'#e6b062':'#f4cd88',-.12);
    if(!plain){for(let m=1;m<4;m++)line([at(x0+(x1-x0)*m/4,y0,-.24),at(x0+(x1-x0)*m/4,y1,-.24)],C('#4a2a17'),m===2?1.5:.8);
     for(const m of [.36,.68])line([at(x0,y0+(y1-y0)*m,-.24),at(x1,y0+(y1-y0)*m,-.24)],C('#4a2a17'),.8)}
   }else quad(x0,x1,y0,y1,r<.88?'#6d3d1f':'#44260f',-.12);           // 닫힌 판문
  }
  quad(0,X,y+fh-t,y+fh,j%2?'#22181a':'#1b1416',-.36);line([at(0,y+fh-t,-.42),at(X,y+fh-t,-.42)],C('#8a5a34'),1);
  if(!plain)line([at(0,y0+fh*.22,-.42),at(X,y0+fh*.22,-.42)],C('#7a4a28'),1);
 }
 line([Q(0,0,-.48),Q(bw,0,-.48),Q(bw,bh,-.48),Q(0,bh,-.48),Q(0,0,-.48)],'#140a06',1.6);
}
// 벽 하나를 크기와 방향이 제각각인 방 묶음으로 나눈다
function split(x,y,w,h,k,out){
 const big=w>30||h>24, r=hash(k);
 if(!big&&(w<15||h<12||r<.3)){out.push([x,y,w,h,k]);return}
 if(w*(.8+.5*r)>h*1.15){const c=w*(.36+.28*hash(k+.3));split(x,y,c,h,k*2.17+1,out);split(x+c,y,w-c,h,k*2.17+2,out)}
 else{const c=h*(.36+.28*hash(k+.6));split(x,y,w,c,k*2.17+3,out);split(x,y+c,w,h-c,k*2.17+4,out)}
}
// [시작 u,v, 방향 u,v, 길이, 아래 높이, 번호] — 안쪽(방 바깥쪽) 법선은 방향에서 정한다
const SHELL=[[-BACK,V,1,0,U+BACK,0,1,0,1],[U,V,0,-1,V+BACK,0,2,1,0],[U,-BACK,-1,0,U+BACK,0,3,0,-1],[-BACK,-BACK,0,1,V+BACK,0,4,-1,0]]
 .map(([u,v,du,dv,len,y0,k,nu,nv])=>{const p=[];split(0,y0,len,TOP-y0,k*11.3,p);
  return{u,v,du,dv,nu,nv,p:p.map(([x,y,w,h,s])=>{const r=hash(s+.17);return{x,y,w,h,s,rot:Math.floor(hash(s+.41)*4),
   o:r<.30?5+r*12:y>30&&r>.66?-3-6*(r-.66)*3:0}}).sort((a,b)=>b.o-a.o)}});
// 공이 들어갈 수 없는 곳인지: 외야로 밀고 들어온 방, 사방의 벽(방마다 깊이가 다르다), 천장
function solid(x,y,z){
 const u=(x+z)*R2, v=(z-x)*R2;
 if(y>=TOP)return true;
 for(const b of BLOCKS)if(y<b[4]&&u>=b[0]&&u<=b[1]&&v>=b[2]&&v<=b[3])return true;
 if(u<U-3.2&&v<V-3.2&&u>3.2-BACK&&v>3.2-BACK)return false;
 const deep=(f,s,out)=>{if(out<-3.2)return false;if(y<(f===SHELL[0]?LH:f===SHELL[1]?RH:0))return out>=0;const q=f.p.find(q=>s>=q.x&&s<q.x+q.w&&y>=q.y&&y<q.y+q.h);return out>=(q?q.o:0)};
 return deep(SHELL[0],u+BACK,v-V)||deep(SHELL[1],V-v,u-U)||deep(SHELL[2],U-u,-BACK-v)||deep(SHELL[3],v+BACK,-BACK-u);
}
// 사람이 방 안으로 들어가지 않게 가장 가까운 앞면으로 밀어낸다
function keepOut(x,z,m=.6){
 let u=(x+z)*R2, v=(z-x)*R2, moved=false;
 if(u>RF-m){u=RF-m;moved=true}if(v>LF-m){v=LF-m;moved=true}   // 좌우 외야 벽
 for(const [u0,u1,v0,v1] of BLOCKS){
  if(u<=u0-m||u>=u1+m||v<=v0-m||v>=v1+m)continue;
  const c=[[u-u0+m,u0-m,v],[v-v0+m,u,v0-m]];if(u1<RF)c.push([u1+m-u,u1+m,v]);if(v1<LF)c.push([v1+m-v,u,v1+m]);
  c.sort((a,b)=>a[0]-b[0]);[,u,v]=c[0];moved=true;
 }
 return moved?[(u-v)*R2,(u+v)*R2]:[x,z];
}
function shell(g){
 const eye=g.eye;
 for(const f of SHELL){
  const Q0=(x,y,o)=>W(f.u+f.du*x+f.nu*o,f.v+f.dv*x+f.nv*o,y);
  for(const {x,y,w,h,s,rot,o} of f.p){
   const lum=(o>0?.62:o<0?1:.84)*(.86+.24*hash(s+.7))*(1-.28*Math.max(0,y-26)/38), rim=(a,b,c)=>g.poly([Q0(a[0],a[1],0),Q0(b[0],b[1],0),Q0(b[0],b[1],o),Q0(a[0],a[1],o)],c);
   if(o){rim([x,y],[x,y+h],'#2c170d');rim([x+w,y],[x+w,y+h],'#2c170d');rim([x,y],[x+w,y],o>0?'#5a4826':'#170c07');rim([x,y+h],[x+w,y+h],o>0?'#1a0e08':'#3a2415')}
   rooms(g,(a,b,c)=>Q0(x+a,y+b,o+c),w,h,rot,s,lum);
  }
 }
}
function ceiling({poly,line}){                                  // 격자 천장
 poly([W(-BACK,-BACK,TOP),W(U,-BACK,TOP),W(U,V,TOP),W(-BACK,V,TOP)],'#1d0f08');
 const n=9;for(let i=0;i<n;i++)for(let j=0;j<n;j++){const s=(U+BACK)/n,t=(V+BACK)/n,u=-BACK+i*s,v=-BACK+j*t;
  poly([W(u+1.2,v+1.2,TOP-.3),W(u+s-1.2,v+1.2,TOP-.3),W(u+s-1.2,v+t-1.2,TOP-.3),W(u+1.2,v+t-1.2,TOP-.3)],hash(i*9+j)<.16?'#a8662a':(i+j)%2?'#3b2012':'#331b0f')}
 for(let i=0;i<=n;i++){const u=-BACK+(U+BACK)*i/n,v=-BACK+(V+BACK)*i/n;line([W(u,-BACK,TOP-.5),W(u,V,TOP-.5)],'#6b3f22',2);line([W(-BACK,v,TOP-.5),W(U,v,TOP-.5)],'#6b3f22',2)}
}
// 허공을 건너는 회랑과 끊긴 계단은 외야 모서리 위와 벽 가까이에만 둔다
function lantern(p,size,{poly,pt,ctx,w}){
 const q=(a,b)=>[p[0]+a,p[1]+b,p[2]],h=size*1.35,c=pt(p);
 if(c&&c.k>.2&&c.x>-60&&c.x<w+60){const R=Math.min(60,Math.max(3,c.k*size*4.2)),g=ctx.createRadialGradient(c.x,c.y,0,c.x,c.y,R);g.addColorStop(0,'rgba(255,196,104,.45)');g.addColorStop(1,'rgba(255,160,60,0)');ctx.fillStyle=g;ctx.fillRect(c.x-R,c.y-R,R*2,R*2)}
 poly([q(-size,-h),q(size,-h),q(size,h),q(-size,h)],'#ffe2a0');
 for(const v of [-h,h])poly([q(-size*1.1,v-size*.16),q(size*1.1,v-size*.16),q(size*1.1,v+size*.16),q(-size*1.1,v+size*.16)],'#24130c');
}
const BRIDGE=[[46,V,U,46,45],[-20,V,-BACK,50,38],[U,-6,64,-BACK,40]], STAIR=[[70,V-3,-1,0,17],[U-3,58,0,-1,20],[14,V-3,-1,0,30],[U-3,20,0,-1,34],[-BACK+3,30,0,1,16],[30,-BACK+3,1,0,16]];
function hanging(g){
 const {poly,line}=g;
 for(const [u0,v0,u1,v1,y] of BRIDGE){
  const L=Math.hypot(u1-u0,v1-v0),n=Math.round(L/4),a=(t,h,o=0)=>W(u0+(u1-u0)*t+(v0-v1)/L*o,v0+(v1-v0)*t+(u1-u0)/L*o,y+h);
  poly([a(0,0,-1.6),a(1,0,-1.6),a(1,0,1.6),a(0,0,1.6)],'#4b2a17');
  for(const o of [-1.6,1.6]){poly([a(0,-.9,o),a(1,-.9,o),a(1,.2,o),a(0,.2,o)],'#6e3d20');for(const h of [1.4,2.6])line([a(0,h,o),a(1,h,o)],'#a0592c',1.3);
   for(let i=0;i<=n;i++)line([a(i/n,0,o),a(i/n,2.9,o)],'#5a341d',1.3)}
  for(let i=1;i<n;i+=3)lantern(a(i/n,3.6),.55,g);
 }
 for(const [u,v,du,dv,y] of STAIR){const q=(s,h,o=0)=>W(u+du*s-dv*o,v+dv*s+du*o,y+h),N=11;
  poly([q(0,-1.3),q(N*1.3,N*1.05-1.3),q(N*1.3,N*1.05),q(0,0)],'#3a2214');
  for(let i=0;i<N;i++){poly([q(i*1.3,i*1.05,-1.5),q(i*1.3,i*1.05,1.5),q(i*1.3,i*1.05+1.05,1.5),q(i*1.3,i*1.05+1.05,-1.5)],i%2?'#8a552d':'#75462a');poly([q(i*1.3,i*1.05+1.05,-1.5),q(i*1.3,i*1.05+1.05,1.5),q(i*1.3+1.3,i*1.05+1.05,1.5),q(i*1.3+1.3,i*1.05+1.05,-1.5)],'#a56b38')}
  for(const o of [-1.5,1.5])line([q(0,3.2,o),q(N*1.3,N*1.05+3.2,o)],'#a0592c',1.5);
 }
}

/* 바닥: 다다미 */
const cross=(a,b,p)=>(b[0]-a[0])*(p[2]-a[2])-(b[2]-a[2])*(p[0]-a[0]);
function hull(pts){const s=pts.slice().sort((a,b)=>a[0]-b[0]||a[2]-b[2]),h=l=>{const o=[];for(const p of l){while(o.length>1&&cross(o[o.length-2],o[o.length-1],p)<=0)o.pop();o.push(p)}o.pop();return o};return[...h(s),...h(s.slice().reverse())]}
function clip(q,H){for(let i=0;i<H.length&&q.length;i++){const a=H[i],b=H[(i+1)%H.length],o=[];
 for(let j=0;j<q.length;j++){const p=q[j],n=q[(j+1)%q.length],x=cross(a,b,p),y=cross(a,b,n);if(x>=0)o.push(p);if((x>=0)!==(y>=0)){const t=x/(x-y);o.push([p[0]+(n[0]-p[0])*t,p[1],p[2]+(n[2]-p[2])*t])}}q=o}return q}
const CLOTH='#1d1712';
function mats(g,u0,v0,u1,v1,size,tones,cloth,H){                 // size×size 칸마다 두 장, 이웃 칸과 방향을 엇갈리게. 천 테두리 색을 깔고 장판을 조금 작게 올린다
 const put=(a,b,c,d,col)=>{const q=clip([W(a,b),W(c,b),W(c,d),W(a,d)],H);if(q.length>2)g.poly(q,col)}, e=size*.024, f=size*.008;
 put(u0,v0,u1,v1,cloth);
 const nu=Math.round((u1-u0)/size),nv=Math.round((v1-v0)/size),su=(u1-u0)/nu,sv=(v1-v0)/nv;
 for(let i=0;i<nu;i++)for(let j=0;j<nv;j++){const u=u0+i*su,v=v0+j*sv,col=m=>shade(tones[(i+j)%2],.95+.10*hash(i*31+j*17+m));
  for(let m=0;m<2;m++)if((i+j)%2)put(u+f,v+m*sv/2+e,u+su-f,v+(m+1)*sv/2-e,col(m));else put(u+m*su/2+e,v+f,u+(m+1)*su/2-e,v+sv-f,col(m))}
}
/* 먹 획: 붓털 가닥(strand)을 나란히 긋고, 가장자리와 획 끝으로 갈수록 가닥이 끊겨 갈라진다.
   [x0,z0]→[x1,z1], wide 굵기, seed 모양, dry 마른 정도, fine 1보다 크면 멀리 있는 획이라 성기게 그린다 */
const INK='#15100d';
function stroke(poly,x0,z0,x1,z1,wide,seed,dry=.5,fine=1){
 const L=Math.hypot(x1-x0,z1-z0),dx=(x1-x0)/L,dz=(z1-z0)/L,n=Math.max(5,Math.round(L/(wide*.8*fine))),S=fine>2?3:7,at=(t,o)=>[x0+dx*L*t-dz*o,.02,z0+dz*L*t+dx*o];
 const bow=(hash(seed+.9)-.5)*wide*.35, body=t=>(t<.06?.72+4.6*t:1.02-.24*t)*(1+.16*(hash(seed+Math.floor(t*n)*.7)-.5));   // 처음은 눌러 굵고 끝은 가늘다
 for(let i=0;i<S;i++){
  const c=(i+.5)/S-.5,edge=Math.abs(c)*2,own=hash(seed*3.1+i*5.3),from=-own*wide*.5/L,to=1+(hash(seed+i*2.7)-.55)*wide*1.6/L;let up=[],lo=[];
  const end=()=>{if(up.length>1)poly([...up,...lo.reverse()],INK);up=[];lo=[]};
  for(let k=0;k<=n;k++){const t=from+(to-from)*k/n,q=Math.max(0,Math.min(1,k/n));
   if(k&&k<n&&hash(seed*7+i*13.7+k*3.1)<dry*(.10+.55*q*q+.30*edge)*(own>.35?1:.45)){up.push(at(t-.4/n,c*wide*body(q)+bow*Math.sin(q*Math.PI)));lo.push(up[up.length-1].slice());end();continue}
   const m=c*wide*body(q)+bow*Math.sin(q*Math.PI),h=wide/S*(.60+.34*hash(seed+i*1.9+k*.83))*body(q);up.push(at(t,m-h));lo.push(at(t,m+h))}
  end();
 }
}
// 튄 먹방울
function drops(poly,x,z,far,n,seed){for(let i=0;i<n;i++){const a=hash(seed+i)*6.283,d=far*(.55+.7*hash(seed+i*1.7)),r=.018+.05*hash(seed+i*2.9)**2*far;
 poly([0,1,2,3,4,5].map(k=>{const t=k*Math.PI/3;return[x+Math.cos(a)*d+Math.cos(t)*r*(1+.4*hash(seed+i+k)),.02,z+Math.sin(a)*d+Math.sin(t)*r]}),INK)}}
// 여러 번 먹을 다시 묻혀 긋는 긴 선. 획 이음매는 조금씩 겹친다
function inkLine(poly,u0,v0,u1,v1,wide,seed,dry,gap=-.3){
 const L=Math.hypot(u1-u0,v1-v0),du=(u1-u0)/L,dv=(v1-v0)/L;let d=0,i=0;
 while(d<L-.8){const len=Math.min(L-d,d<30?5+4*hash(seed+i):12+6*hash(seed+i)),e=L-d-len<1.5?L:d+len,a=W(u0+du*d,v0+dv*d),b=W(u0+du*e,v0+dv*e);
  stroke(poly,a[0],a[2],b[0],b[2],wide,seed+i*17.3,dry,d>45?4:d>18?2:1);d=e+gap;i++;if(e===L)break}
}
const FLOOR=new Map();
function ground(g){                                            // 바닥은 바뀌지 않는다: 한 번 만든 도형 목록을 다시 쓴다
 const key=g.hideHome?1:0;let list=FLOOR.get(key);
 if(!list){list=[];paintGround({outline:g.outline,hideHome:g.hideHome,poly:(p,c)=>list.push([p,c]),line:(p,c,w)=>list.push([p,c,w]),mark:m=>list.push([m])});FLOOR.set(key,list)}
 for(const o of list)o.length===1?g.mark(o[0]):o.length===2?g.poly(o[0],o[1]):g.line(o[0],o[1],o[2]);
}
function paintGround(g){
 const {poly,line,outline,hideHome}=g,T=stadium.th.turf,H=hull(outline),B=27.44;
 poly(outline,'#4a3520');
 const s=9.2;mats(g,-2*s,-2*s,-2*s+Math.ceil((U+2*s)/s)*s,-2*s+Math.ceil((V+2*s)/s)*s,s,[T.grass,shade(T.grass,.87)],'#5b4526',H);
 // 벽 앞 4.5m는 마루: 달려가다 발밑이 바뀌면 벽이 가깝다는 뜻이다
 const plank=(a,b,c,d,along)=>{const q=clip([W(a,b),W(c,b),W(c,d),W(a,d)],H);if(q.length>2)poly(q,'#6f492a');
  for(let m=1;m<3;m++)line(along?[W(a,b+(d-b)*m/3),W(c,b+(d-b)*m/3)]:[W(a+(c-a)*m/3,b),W(a+(c-a)*m/3,d)],'#4a2d18',1);
  line([W(a,b),W(c,b),W(c,d),W(a,d),W(a,b)],'#8a5a30',1)};
 const P=4.5;plank(-FOUL,V-P,U,V,true);plank(U-P,-FOUL,U,V,false);plank(-FOUL,-FOUL,U,-FOUL+P*.8,true);plank(-FOUL,-FOUL,-FOUL+P*.8,V,false);
 for(const [a,b,c,d] of BLOCKS){poly([W(a-P,c-P),W(b+(b<RF?P:0),c-P),W(b+(b<RF?P:0),d),W(a-P,d)],'#6f492a');
  line([W(a-P,d),W(a-P,c-P),W(b+(b<RF?P:0),c-P)],'#8a5a30',1.2);line([W(a-P*.5,d),W(a-P*.5,c-P*.5),W(b+(b<RF?P*.5:0),c-P*.5)],'#4a2d18',1)}
 // 내야: 오래 묵은 다다미, 베이스 안쪽은 새 다다미
 const I=[-4.6,B+6.9];mats(g,I[0],I[0],I[1],I[1],(I[1]-I[0])/8,[T.dirt,shade(T.dirt,.9)],'#5f4526',H);
 const e=2.4;mats(g,e,e,B-e,B-e,(B-2*e)/4,[T.inner,shade(T.inner,.9)],'#7d6136',H);
 line([W(e,e),W(B-e,e),W(B-e,B-e),W(e,B-e),W(e,e)],'#6b4a28',1.4);line([W(I[0],I[0]),W(I[1],I[0]),W(I[1],I[1]),W(I[0],I[1]),W(I[0],I[0])],'#6b4a28',1.4);
 // 마운드: 반 장짜리 다다미 단
 const c=18.4*R2,m=(k,col)=>poly([W(c-k,c-k),W(c+k,c-k),W(c+k,c+k),W(c-k,c+k)],col);m(2.6,'#6b4a28');m(2.4,shade(T.mound,.86));m(1.5,T.mound);
 g.mark('fieldMarks');
 stroke(poly,-.34,18.38,.34,18.38,.17,5,.3);
 inkLine(poly,1.5,0,U-.2,0,.36,11,.55);inkLine(poly,0,1.5,0,V-.2,.36,47,.55);
 inkLine(poly,B,2,B,B-2,.2,71,1.15,1.1);inkLine(poly,B-2,B,2,B,.2,83,1.15,1.1);                    // 1→2→3루는 마른 붓으로 흐리게
 if(!hideHome){
  for(const x of [-1,1]){const s=x*3+20;stroke(poly,x*.30,1,x*1.62,.98,.11,s,.5);stroke(poly,x*1.55,1.08,x*1.53,-.98,.12,s+1,.6);stroke(poly,x*1.62,-.9,x*.33,-.92,.11,s+2,.6);stroke(poly,x*.36,-1,x*.37,1.07,.11,s+4,.5);drops(poly,x*1.55,1,.3,4,s)}
  const h=[[-.25,.2],[.27,.2],[.23,-.03],[0,-.26],[-.24,-.02],[-.23,.24]];                         // 홈플레이트: 다섯 획
  poly(h.slice(0,5).map(p=>[p[0]*.94,.02,p[1]*.94]),'#e4d3a6');
  for(let i=0;i<5;i++)stroke(poly,h[i][0],h[i][1],h[i+1][0],h[i+1][1],.085,31+i*3,.4);
 }
 for(const [u,v,k] of [[B,0,1],[B,B,2],[0,B,3]]){                                                 // 베이스: 네 획으로 두른 네모와 가운데 눌러 찍은 먹
  const q=(a,b)=>W(u+a,v+b),S=(a,b,c,d,w,n,y)=>{const p=q(a,b),r=q(c,d);stroke(poly,p[0],p[2],r[0],r[2],w,k*41+n,y)};
  poly([q(-.62,-.62),q(.62,-.62),q(.62,.62),q(-.62,.62)],'#d9c591');
  S(-.78,-.62,.74,-.65,.22,1,.45);S(.63,-.76,.60,.72,.22,2,.5);S(.76,.62,-.72,.60,.22,3,.6);S(-.62,.74,-.60,-.70,.22,4,.6);
  S(-.27,-.05,.30,.06,.5,5,.35);const p=q(0,0);drops(poly,p[0],p[2],1.05,7,k*9)}
}
// 담장과 외야로 밀고 들어온 방
function walls(g){
 const {poly,line,eye,all}=g, face=(u0,v0,u1,v1,h,k,lum=.72)=>{const L=Math.hypot(u1-u0,v1-v0),du=(u1-u0)/L,dv=(v1-v0)/L,n=Math.max(1,Math.round(L/16));
  for(let i=0;i<n;i++)rooms(g,(x,y,o)=>W(u0+du*(x+i*L/n)-dv*o,v0+dv*(x+i*L/n)+du*o,y),L/n,h,[0,1,2,0,3][Math.floor(hash(k+i*.37)*5)],k+i,lum);
  const e=y=>[W(u0+dv*.6,v0-du*.6,y),W(u1+dv*.6,v1-du*.6,y)];line(e(h-.45),'#5a2b14',1.6);line(e(h),'#ffb347',2.4)};
 face(0,V,U,V,LH,301);face(U,V,U,0,RH,311);
 const E=eye?[(eye[0]+eye[2])*R2,(eye[2]-eye[0])*R2,eye[1]]:null, far=b=>-Math.hypot((b[0]+b[1])/2,(b[2]+b[3])/2);
 BLOCKS.map((b,i)=>[b,i]).sort((a,b)=>far(a[0])-far(b[0])).forEach(([b,i])=>{
  const [u0,u1,v0,v1]=b,h=b[4],k=401+i*13,see=f=>all||!E||f(E);
  if(see(e=>e[2]>h)){poly([W(u0,v0,h),W(u1,v0,h),W(u1,v1,h),W(u0,v1,h)],'#a08146');const along=u1-u0>v1-v0,n=Math.max(1,Math.round((along?u1-u0:v1-v0)/4));
   for(let m=1;m<n;m++)line(along?[W(u0+(u1-u0)*m/n,v0,h+.12),W(u0+(u1-u0)*m/n,v1,h+.12)]:[W(u0,v0+(v1-v0)*m/n,h+.12),W(u1,v0+(v1-v0)*m/n,h+.12)],CLOTH,1.6)}
  if(b[1]<RF&&see(e=>e[0]>u1))face(u1,v0,u1,v1,h,k+1,.6);
  if(b[3]<LF&&see(e=>e[1]>v1))face(u1,v1,u0,v1,h,k+2,.6);
  if(see(e=>e[1]<v0))face(u0,v0,u1,v0,h,k+3,.86);
  if(see(e=>e[0]<u0))face(u0,v1,u0,v0,h,k+4,.74);
 });
}
function draw(phase,g){
 if(phase==='back'){g.mark('solid');shell(g);hanging(g);for(const x of [-13,13])g.line([[x,39.5,109],[x,TOP,109]],'#1a0e08',3)}
 if(phase==='roof')ceiling(g);
 if(phase==='ground')ground(g);
 if(phase==='wall'){g.mark('solid');walls(g);g.mark('wall')}
}
root.NineInfinityCastle=Object.freeze({stadium,has:v=>v===id,draw,plan,wallAt,solid,keepOut,brush:Object.freeze({shade,hash,stroke,inkLine})});
})(globalThis);
