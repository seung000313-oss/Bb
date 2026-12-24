/* 스페셜 구장 4곳: 해저 신전, 천공섬, 달 기지, 거대한 책상 위. 모두 가상 구장이며 실제 상표·작품의 그림은 쓰지 않는다.
   구장마다 back(먼 풍경)·roof·ground(바닥·선·베이스)·wall(담장)을 그린다. 2D에 그린 것이 3D에도 그대로 옮겨진다.
   'solid' 표시의 면은 겹치지 않게 실제로 띄워 그린다(3D에서 깊이로 가리기 때문). */
(function(root){
'use strict';
const A=root.NineParkArchitecture, brush=root.NineInfinityCastle?.brush;
if(!A||!brush)throw Error('Stadium architecture renderer and brush required');
const {shade,hash,stroke,inkLine}=brush, D=Math.PI/180, R2=Math.SQRT1_2, B=27.44, MZ=18.4;
const pol=(r,a,y=0)=>[r*Math.sin(a*D),y,r*Math.cos(a*D)], uv=(u,v,y=.02)=>[(u-v)*R2,y,(u+v)*R2];
const BAGS=[[B,0],[B,B],[0,B]], seq=(n,f)=>Array.from({length:n},(_,i)=>f(i));
const disc=(x,z,r,n=16,y=.02,o=0)=>seq(n,i=>{const t=(i/n+o)*2*Math.PI;return[x+Math.cos(t)*r,y,z+Math.sin(t)*r]});
// 홈을 바라보고 선 그림판: 방향 a, 거리 r에 가로 u·높이 v 좌표로 그린다
const card=(r,a,y=0)=>(u,v,o=0)=>{const p=pol(r-o,a);return[p[0]+u*Math.cos(a*D),y+v,p[2]-u*Math.sin(a*D)]};
const oval=(C,u,v,a,b,n=14,o=0,f=0,t=1)=>seq(n+(t<1?1:0),i=>{const k=(f+i/n*t)*2*Math.PI;return C(u+Math.cos(k)*a,v+Math.sin(k)*b,o)});
function box(g,r,a,w,d,y,h,front,side=shade(front,.7),top=shade(front,1.15)){
 const C=card(r,a,y),q=w/2;for(const s of [-q,q])g.poly([C(s,0),C(s,0,-d),C(s,h,-d),C(s,h)],side);
 g.poly([C(-q,h),C(q,h),C(q,h,-d),C(-q,h,-d)],top);g.poly([C(-q,0),C(q,0),C(q,h),C(-q,h)],front);return C;
}
function column(g,r,a,w,y,h,c){const C=card(r,a,y),q=w/2;[[-1,-.4,.68],[-.4,.35,1],[.35,1,.82]].forEach(([x0,x1,k])=>g.poly([C(x0*q,0),C(x1*q,0),C(x1*q,h),C(x0*q,h)],shade(c,k)));return C}

/* 담장: knots의 꼭짓점을 그대로 이은 곧은 면 */
function segs(P){const k=P.knots,o=[];for(let i=0;i<k.length-1;i++)o.push({a0:k[i][0],a1:k[i+1][0],d0:k[i][1],d1:k[i+1][1],h:k[i][2],h1:k[i+1][2],jump:k[i+1][0]-k[i][0]<.1,i});return o}
const face=s=>{const p=pol(s.d0,s.a0),q=pol(s.d1,s.a1),L=Math.hypot(q[0]-p[0],q[2]-p[2]),nx=(q[2]-p[2])/L,nz=-(q[0]-p[0])/L;   // n: 필드 쪽
 return{L,at:(t,y,o=0)=>[p[0]+(q[0]-p[0])*t+nx*o,y,p[2]+(q[2]-p[2])*t+nz*o]}};
function plain(g,s,c,rim,w=2.2){const f=face(s);g.poly([f.at(0,0),f.at(1,0),f.at(1,s.h),f.at(0,s.h)],c);if(rim)g.line([f.at(0,s.h,.15),f.at(1,s.h,.15)],rim,w);return f}

/* 바닥: 홈에서 본 외곽선 밖으로 나가는 점은 외곽선까지 당긴다 */
function limiter(out){const H=[];for(let a=0;a<360;a++){const s=Math.sin(a*D),c=Math.cos(a*D);let m=0;for(let i=0;i<out.length;i++){const p=out[i],q=out[(i+1)%out.length],ex=q[0]-p[0],ez=q[2]-p[2],den=s*ez-c*ex;if(Math.abs(den)<1e-9)continue;
  const t=(p[0]*ez-p[2]*ex)/den,u=(p[0]*c-p[2]*s)/den;if(t>0&&u>=-1e-6&&u<=1+1e-6)m=m?Math.min(m,t):t}H.push(m||20)}
 return p=>{const r=Math.hypot(p[0],p[2]),a=((Math.atan2(p[0],p[2])/D)%360+360)%360,i=Math.floor(a),f=a-i,m=H[i%360]*(1-f)+H[(i+1)%360]*f-.1;return r>m?[p[0]*m/r,p[1],p[2]*m/r,1]:p}}
function kit(g){const fit=limiter(g.outline);
 const fill=(p,c)=>{const q=p.map(fit);if(q.some(v=>v.length<4))g.poly(q.map(v=>v.slice(0,3)),c)};
 const wire=(p,c,w=1,straight)=>{let s=[];const end=()=>{if(s.length>1)g.line(straight?[s[0],s.at(-1)]:s,c,w);s=[]};for(const v of p){const q=fit(v);if(q.length<4)s.push(q);else end()}end()};
 const ring=(x,z,r0,r1,c,n=36,a0=0,a1=360)=>{for(let i=0;i<n;i++){const t0=(a0+(a1-a0)*i/n)*D,t1=(a0+(a1-a0)*(i+1)/n)*D,q=(r,t)=>[x+Math.sin(t)*r,.02,z+Math.cos(t)*r];fill([q(r0,t0),q(r0,t1),q(r1,t1),q(r1,t0)],typeof c==='function'?c(i):c)}};
 return{fill,wire,ring}}
// 담장 앞 경고 구역: 발밑 색이 바뀌면 벽이 가깝다
function track(g,P,c,edge,w=4.6){for(const s of segs(P)){if(s.jump)continue;g.poly([pol(s.d0,s.a0,.02),pol(s.d1,s.a1,.02),pol(s.d1-w,s.a1,.02),pol(s.d0-w,s.a0,.02)],c);if(edge)g.line([pol(s.d0-w,s.a0,.02),pol(s.d1-w,s.a1,.02)],edge,1.4)}}
const alongFoul=(P,f)=>{for(const [s,d] of [[-1,P.knots[0][1]],[1,P.knots.at(-1)[1]]])f(s,d)};
const HOME=[[-.23,.21],[.23,.21],[.23,-.02],[0,-.25],[-.23,-.02]], homeShape=(k,y=.02)=>HOME.map(p=>[p[0]*k,y,p[1]*k]);
const boxLines=(g,c,w)=>{for(const x of [-1,1]){const r=(a,b,e,f)=>g.poly([[a*x,.02,b],[e*x,.02,b],[e*x,.02,f],[a*x,.02,f]],c);r(.34,-.95,1.58,-.95+w);r(.34,1-w,1.58,1);r(.34,-.95,.34+w,1);r(1.58-w,-.95,1.58,1)}};
const ribbon=(g,s,a,b,w,c,o=0)=>{const q=(t,k)=>s>0?uv(t,k+o):uv(k+o,t);g.poly([q(a,-w/2),q(b,-w/2),q(b,w/2),q(a,w/2)],c)};

const base={shape:'poly',unit:'m',scale:1,city:'가상 구장'}, th=o=>({dots:'mix',board:'center',bg:[],special:[],...o});
const bowl=(t=2,w=11,h=5)=>[[-84,-50,t,w,h],[50,84,t,w,h]];
const parks=[];

/* ───────── 해저 신전 ───────── */
{
 const c=37.7,R=74.3,dist=a=>{const k=c*Math.cos(a*D);return k+Math.sqrt(k*k-c*c+R*R)};
 const P={...base,id:'sea-temple',name:'해저 신전',carry:.94,knots:seq(31,i=>[-45+i*3,dist(-45+i*3),3.4]),labels:[-45,-24,0,24,45],
  feat:'유리 돔으로 덮은 바닷속 신전. 담장이 둥근 원이라 좌우 폴 96m, 중앙 112m로 거리는 짧지만, 무거운 공기 때문에 타구가 약 6% 덜 날아가요. 투수에게 유리해요.',
  th:th({sky:'dome',skyColors:['#031a30','#07405f','#1a7d8c'],roof:'#0b3550',far:'#0c4152',seats:['#1d5a68','#184c59','#133f4b'],fence:'#1f5a68',pad:'#e8d9a0',pole:'#ffe9a8',turf:{grass:'#3f8f92',dirt:'#c79a7b',inner:'#58a7a2',mound:'#dcb594',rubber:'#fff6ea'}})};
 const recipe={material:'glass',seat:'#1f6a78',ribbon:'#7fe0d8',horizon:['#1b7384','#0b3d4e'],bowl:bowl(),boards:[{a0:0,w:36,h:12,y:23,o:14,kind:'video',col:'#8fb0a8',screen:'#0a2a38',strip:'#1c6f78',title:'해저 신전'}]};
 const STONE='#a9c3b6';
 function fish(g,r,a,y,s,c,dir){const C=card(r,a,y);g.poly([C(-1.5*s*dir,0),C(0,.62*s),C(1.5*s*dir,.05*s),C(0,-.6*s)],c);g.poly([C(-1.3*s*dir,0),C(-2.3*s*dir,.7*s),C(-2.3*s*dir,-.7*s)],shade(c,.75))}
 function whale(g,r,a,y,s,dir){const C=card(r,a,y),q=(pts,c,o=0)=>g.poly(pts.map(([u,v])=>C(u*s*dir,v*s,o)),c);
  q([[20,1],[17,5],[8,7.4],[-3,6.6],[-13,3],[-21,1.6],[-21,.2],[-12,-1.6],[2,-4],[13,-4],[19,-1.6]],'#164a66');
  q([[19.6,.4],[18,-2.2],[12,-4],[2,-4],[-6,-2.8],[2,-1.8],[12,-1.2]],'#9cc4c8',.4);
  for(const u of [5,8,11,14])g.line([C(u*s*dir,-1.7*s,.8),C((u-1.5)*s*dir,-3.8*s,.8)],'#5f94a2',1);
  q([[-20,1],[-28,7],[-25,1.4],[-29,-3]],'#123f58',.4);q([[4,-2.6],[-3,-9],[8,-3.4]],'#123f58',.8);q([[-6,5],[-10,8],[-10,4.4]],'#123f58',.4);
  g.poly(oval(C,14.6*s*dir,.9*s,.5*s,.5*s,8,.9),'#e8f6f2')}
 function coral(g,r,a,h,c){const C=card(r,a);for(let i=0;i<5;i++){const u=(i-2)*h*.16,l=(.6+.4*hash(a+i))*h;g.line([C(u*.3,0),C(u,l*.5),C(u*1.5+h*.05,l)],c,5);g.line([C(u,l*.5),C(u+h*.13,l*.8)],c,3.4)}}
 const draw={
  roof(g){for(let i=0;i<16;i++){const t=i*22.5*D;g.line(seq(9,k=>{const e=k/8*Math.PI/2;return[Math.sin(t)*152*Math.cos(e),92*Math.sin(e),42+Math.cos(t)*152*Math.cos(e)]}),'#6fc3c9',1.6)}
   for(const e of [.32,.66,1])g.line(seq(33,k=>{const t=k/16*Math.PI;return[Math.sin(t)*152*Math.cos(e),92*Math.sin(e),42+Math.cos(t)*152*Math.cos(e)]}),'#6fc3c9',1.4)},
  back(g){
   for(let i=0;i<26;i++){const a=-88+i*7,r=300+30*hash(i),h=12+34*hash(i+.4),w=26+20*hash(i+.8),C=card(r,a);g.poly([C(-w,0),C(-w*.6,h*.7),C(-w*.1,h),C(w*.5,h*.6),C(w,0)],shade('#0e4a5e',.85+.3*hash(i+.2)))}
   whale(g,270,-33,84,1.7,1);whale(g,285,41,60,1.05,-1);
   for(let k=0;k<6;k++){const a=[-58,-17,13,28,55,-42][k],y=[46,88,97,72,64,34][k],col=['#ffd27a','#ff9d7a','#cfeee8','#ffd27a','#ff9d7a','#cfeee8'][k];for(let i=0;i<11;i++)fish(g,215+hash(k*9+i)*8,a+(hash(k+i*1.3)-.5)*13,y+(hash(k*3+i)-.5)*15,1+.5*hash(i+k),col,k%2?1:-1)}
   for(const [a,y] of [[-25,58],[22,46],[64,50],[-70,62]]){const C=card(200,a,y);for(let i=0;i<5;i++)g.line([C((i-2)*2,0),C((i-2)*2.4+1.4,-6),C((i-2)*2,-13)],'#c79ad0',1.6);g.poly([...oval(C,0,0,6.4,6,12,.3,0,.5)],'#e3b7de');g.poly([...oval(C,0,.2,3.4,3.2,10,.6,0,.5)],'#f6dcef')}
   // 신전: 계단, 기둥, 삼각 지붕
   for(let i=0;i<3;i++)box(g,150-i*3,0,112-i*8,8,i*2.4,2.4,shade(STONE,.62+.08*i));
   box(g,156,0,88,2,7,33,'#0d3947','#0a2d39');for(let i=0;i<8;i++){const x=(i-3.5)*11.6,r=Math.hypot(141,x),a=Math.atan2(x,141)/D;column(g,r,a,5,7,29,STONE);const C=card(r,a,7);g.poly([C(-3.4,28,.3),C(3.4,28,.3),C(3.8,31,.3),C(-3.8,31,.3)],shade(STONE,1.08));g.poly([C(-3.2,0,.3),C(3.2,0,.3),C(2.8,2,.3),C(-2.8,2,.3)],shade(STONE,.86))}
   const T=box(g,140,0,96,14,38,5,shade(STONE,.94));for(let i=0;i<19;i++)g.poly([T(-45+i*5,1,.3),T(-42.6+i*5,1,.3),T(-42.6+i*5,4,.3),T(-45+i*5,4,.3)],shade(STONE,.7));
   g.poly([T(-50,5,.2),T(50,5,.2),T(0,22,.2)],STONE);g.poly([T(-38,6.6,.5),T(38,6.6,.5),T(0,19,.5)],shade(STONE,.7));g.poly(oval(T,0,11,3.8,3.8,14,.8),'#e8d9a0');g.poly(oval(T,0,11,2.2,2.2,12,1.1),'#ffffff');
   // 부러진 기둥과 산호
   for(const [a,r,h] of [[-52,140,30],[-43,146,17],[-35,138,38],[-27,150,22],[27,150,34],[35,138,15],[43,146,40],[52,140,24]]){column(g,r,a,6,0,h,shade(STONE,.84));const C=card(r,a,h);g.poly([C(-3,0,.2),C(3,0,.2),C(2,2.6,.2),C(.4,.8,.2),C(-1.4,3.4,.2)],shade(STONE,.98))}
   for(const [a,h,c2] of [[-48,13,'#e8756a'],[-39,10,'#f0a35c'],[-31,14,'#d66aa0'],[-23,9,'#e8756a'],[23,12,'#d66aa0'],[31,10,'#f0a35c'],[39,14,'#e8756a'],[48,11,'#d66aa0']])coral(g,122,a,h,c2);
  },
  ground(g){const {poly,line}=g,{fill,wire,ring}=kit(g),T=P.th.turf;
   poly(g.outline,T.grass);
   for(let k=0;k<7;k++)ring(0,MZ,34+k*13,40.5+k*13,i=>shade(k%2?'#4a9c9c':'#37858a',.96+.08*hash(k*31+i)),48);
   for(let i=0;i<48;i++){const t=i*7.5*D;wire(seq(12,k=>[Math.sin(t)*(31+k*8),.02,MZ+Math.cos(t)*(31+k*8)]),'#2f787e',1)}
   track(g,P,'#b58d72','#e8d9a0');
   poly(disc(0,MZ,30.6,48),'#e8d9a0');poly(disc(0,MZ,30,48),T.dirt);for(let k=0;k<3;k++)wire(disc(0,MZ,24.5+k*2,48),'#a87d61',1);poly(disc(0,0,5,28),'#e8d9a0');poly(disc(0,0,4.7,28),T.dirt);
   const e=2.6;poly([uv(e,e),uv(B-e,e),uv(B-e,B-e),uv(e,B-e)],'#e8d9a0');poly([uv(e+.3,e+.3),uv(B-e-.3,e+.3),uv(B-e-.3,B-e-.3),uv(e+.3,B-e-.3)],T.inner);
   for(let k=0;k<4;k++)wire(disc(0,MZ,4.4+k*2.2,36),'#a9dccf',1.2);for(let i=0;i<12;i++){const t=i*30*D;poly([[Math.sin(t)*4.4,.02,MZ+Math.cos(t)*4.4],[Math.sin(t+.1)*7.4,.02,MZ+Math.cos(t+.1)*7.4],[Math.sin(t)*10.6,.02,MZ+Math.cos(t)*10.6],[Math.sin(t-.1)*7.4,.02,MZ+Math.cos(t-.1)*7.4]],'#a9dccf')}
   poly(disc(0,MZ,3,24),'#e8d9a0');poly(disc(0,MZ,2.7,24),T.mound);
   g.mark('fieldMarks');
   poly([[-.32,.02,MZ-.08],[.32,.02,MZ-.08],[.32,.02,MZ+.08],[-.32,.02,MZ+.08]],'#fff6ea');
   alongFoul(P,(s,d)=>{ribbon(g,s,1.7,d,.12,'#fff3d8');for(let t=1.9;t<d;t+=t<34?.72:2.4){const r=t<34?.15:.3,p=s>0?uv(t,0):uv(0,t);poly(disc(p[0],p[2],r,t<34?10:6),'#fffaf0');if(t<34)poly(disc(p[0]-.04,p[2]+.04,r*.42,6),'#f3c9c4')}});
   for(const [u,v] of BAGS){const p=uv(u,v),q=(r,t)=>[p[0]+Math.sin(t)*r,.02,p[2]-.35+Math.cos(t)*r];poly(disc(p[0],p[2],1.25,20),'#a87d61');    // 가리비 베이스
    poly([q(.12,-2),...seq(15,i=>{const t=-1.15+i*2.3/14;return q(i%2?1.12:.98,t)}),q(.12,2)],'#fff1ea');for(let i=0;i<7;i++){const t=-.98+i*.327;poly([q(.15,t),q(.9,t-.05),q(.9,t+.05)],'#e79b98')}poly(disc(p[0],p[2]-.2,.13,10),'#ffffff')}
   if(!g.hideHome){boxLines(g,'#fff3d8',.07);poly(homeShape(1.35),'#e8c66a');poly(homeShape(1.08),'#fffaf0');poly(disc(0,.02,.07,10),'#f3c9c4')}
  },
  wall(g){for(const s of segs(P)){const f=plain(g,s,s.i%2?'#2b717d':'#26656f','#e8d9a0',2.6);g.poly([f.at(0,0,.1),f.at(1,0,.1),f.at(1,.6,.1),f.at(0,.6,.1)],'#174650');
    g.line(seq(9,i=>f.at(i/8,1.5+.3*Math.sin(i*Math.PI/2),.2)),'#8fd3cb',1.4);const C=f.at(0,2.4,.3);g.poly(oval(card(Math.hypot(C[0],C[2]),s.a0,2.4),0,0,.32,.32,8),'#fffaf0')}}
 };
 parks.push({stadium:P,recipe,draw});
}

/* ───────── 천공섬 ───────── */
{
 const P={...base,id:'sky-island',name:'천공섬',knots:[[-45,101,1.2],[-32,113,1.2],[-18,126,1.2],[-7,133,1.2],[7,133,1.2],[18,126,1.2],[32,113,1.2],[45,101,1.2]],labels:[-45,-22,0,22,45],
  feat:'구름 위에 떠 있는 섬. 외야 끝은 바로 절벽이라 담장이 1.2m로 아주 낮아요. 대신 중앙이 133m로 깊어서 2루타와 3루타가 많이 나와요. 좌우 폴은 101m예요.',
  th:th({sky:'day',skyColors:['#3f86d8','#8fc4f0','#fbe6d2'],far:'#eaf2fa',seats:['#d9cfba','#cbbfa8','#bcaf97'],fence:'#cfc4ac',pad:'#ffd98a',pole:'#ffd257',turf:{grass:'#6f9fb4',dirt:'#b89568',inner:'#86b3bd',mound:'#cfae7d',rubber:'#fffdf4'}})};
 const recipe={material:'ivory',seat:'#a9b9cf',ribbon:'#ffd98a',horizon:['#f6f1ee','#dfeaf6'],bowl:bowl(),boards:[{a0:0,w:38,h:13,y:20,o:18,kind:'video',col:'#d8ccb2',screen:'#2c4f78',strip:'#5c86b4',title:'천공섬'}]};
 const ROCK='#8d7f78', LEAF='#6fb08c';
 function cloud(g,r,a,y,s,c='#ffffff'){const C=card(r,a,y);for(const [u,v,w,k] of [[-1.5,.1,1,.93],[1.5,.05,1.1,.93],[-.6,.55,1.15,.97],[.7,.6,1.05,1],[0,.05,1.5,1]])g.poly(oval(C,u*s,v*s,w*s,w*s*.62,14,(k-.9)*4),shade(c,k))}
 function island(g,r,a,y,s,fall){const C=card(r,a,y),q=(p,c,o=0)=>g.poly(p.map(([u,v])=>C(u*s,v*s,o)),c);
  q([[-10,0],[10,0],[7,-5],[3.4,-9],[1,-15],[-2,-10],[-6,-6]],ROCK);q([[-10,0],[-3,0],[-2.4,-10],[-6,-6]],shade(ROCK,.78),.3);q([[4,0],[10,0],[7,-5],[4.4,-8]],shade(ROCK,1.14),.3);
  if(fall){q([[-1.4,.2],[1,.2],[1.5,-24],[-2,-24]],'#e6f5fc',.8);q([[-.7,.2],[.1,.2],[.4,-20],[-1,-20]],'#ffffff',1.1)}
  g.poly(oval(C,0,0,10.4*s,1.5*s,16,.6),LEAF);for(const [u,k] of [[-6,1],[-3.6,1.4],[5,1.2],[7.4,.8]]){g.line([C(u*s,0,1),C(u*s,1.8*k*s,1)],'#7a5b45',2.4);g.poly(oval(C,u*s,2.6*k*s,1.5*k*s,1.4*k*s,10,1.2),k>1.1?'#f0b7c6':'#8cc79f')}
  if(!fall)for(const u of [-1,1,3])column({poly:(p,c)=>g.poly(p,c)},r-1.4,a+Math.atan(u*s/r)/D,.7*s,y,3.6*s,'#efe6d2')}
 const draw={
  roof(){},
  back(g){
   for(let i=0;i<30;i++)cloud(g,420+60*hash(i),-88+i*6,2+9*hash(i+.3),22+14*hash(i+.6),i%3?'#ffffff':'#ffeede');
   const sun=card(560,-30,120);g.poly(oval(sun,0,0,30,30,24),'#ffe9b8');g.poly(oval(sun,0,0,23,23,24,1),'#fff8e4');
   for(const [r,a,y,s,c] of [[380,20,120,20],[400,-62,96,17],[390,56,104,22],[380,-8,150,16]])cloud(g,r,a,y,s);
   island(g,330,-46,66,3,1);island(g,300,37,72,2.5,1);island(g,350,-14,82,1.8,0);island(g,340,14,54,1.6,1);island(g,320,68,60,2.6,0);island(g,320,-76,54,2.4,0);
   for(let i=0;i<20;i++)cloud(g,205+26*hash(i+.1),-80+i*8.4,-3+3*hash(i+.7),11+7*hash(i+.9),i%4?'#ffffff':'#ffe9dc');
   // 섬 가장자리 바위와 옛 문
   for(let i=0;i<36;i++){const a=-52+i*3,k=Math.min(133,Math.max(101,133-Math.max(0,Math.abs(a)-7)*.84)),C=card(k+7+4*hash(i),a);g.poly([C(-5,-.2),C(-4,1.2+2.4*hash(i+.4)),C(0,2+2.6*hash(i+.2)),C(4,1+2*hash(i+.6)),C(5,-.2)],shade(ROCK,.86+.3*hash(i+.8)))}
   for(const s of [-1,1]){column(g,150,s*12,8,0,48,'#e2d7bf');const C=card(150,s*12,48);g.poly([C(-6,0,.4),C(6,0,.4),C(7,4,.4),C(-7,4,.4)],'#f2e9d5');g.poly([C(-3,4,.4),C(3,4,.4),C(0,13,.4)],'#ffd257');
    for(const k of [21,30,39])column(g,146,s*k,4.4,0,[30,21,12][(k-21)/9],shade('#e2d7bf',.94))}
   for(let i=0;i<13;i++){const t0=Math.PI*i/13,t1=Math.PI*(i+1)/13,q=(r,t)=>[-Math.cos(t)*r*.99,50+Math.sin(t)*r*.5,147];g.poly([q(27,t0),q(27,t1),q(36,t1),q(36,t0)],i%2?'#e8dec8':'#d6cab0')}
   for(let i=0;i<9;i++){const C=card(260,-40+i*9+hash(i)*5,96+hash(i+.4)*22);g.line([C(-3,1),C(-1.2,1.6),C(0,0),C(1.2,1.6),C(3,1)],'#54789c',1.6)}
  },
  ground(g){const {poly}=g,{fill,wire,ring}=kit(g),T=P.th.turf;
   poly(g.outline,T.grass);
   for(let u=-3;u<14;u++)for(let v=-3;v<14;v++){if((u+v)%2)continue;const s=10.4,p=uv(u*s+s/2,v*s+s/2);if(p[2]<-24||Math.hypot(p[0],p[2])>140)continue;fill([uv(u*s,v*s),uv(u*s+s,v*s),uv(u*s+s,v*s+s),uv(u*s,v*s+s)],shade('#7aabbd',.97+.06*hash(u*7+v)))}
   for(let i=0;i<9;i++){const a=-40+i*10,r=74+20*hash(i+.5),p=pol(r,a);for(const [x,z,w] of [[0,0,4],[3.4,.6,3],[-3.2,.4,2.8]])fill(disc(p[0]+x,p[2]+z,w,16),'#8dbbc9')}     // 바닥에 비친 구름
   track(g,P,'#c9b88f','#fff3cf',5);
   const oct=(r,o=.0625)=>disc(0,MZ,r,8,.02,o);poly(oct(32.6),'#fff3cf');poly(oct(32),T.dirt);wire([...oct(29.5),oct(29.5)[0]],'#d8bd8b',1.6);poly(disc(0,0,5.2,8,.02,.0625),'#fff3cf');poly(disc(0,0,4.9,8,.02,.0625),T.dirt);
   const e=2.6;poly([uv(e,e),uv(B-e,e),uv(B-e,B-e),uv(e,B-e)],'#fff3cf');poly([uv(e+.3,e+.3),uv(B-e-.3,e+.3),uv(B-e-.3,B-e-.3),uv(e+.3,B-e-.3)],T.inner);
   for(let i=0;i<8;i++){const t=(i*45+22.5)*D,q=(r,k)=>[Math.sin(t+k)*r,.02,MZ+Math.cos(t+k)*r];poly([q(3.4,0),q(6.4,.16),q(i%2?9.4:11.4,0),q(6.4,-.16)],i%2?'#a9cdd3':'#ffe3a0')}
   poly(disc(0,MZ,3.1,8,.02,.0625),'#fff3cf');poly(disc(0,MZ,2.8,8,.02,.0625),T.mound);
   g.mark('fieldMarks');
   poly([[-.32,.02,MZ-.08],[.32,.02,MZ-.08],[.32,.02,MZ+.08],[-.32,.02,MZ+.08]],'#fffdf4');
   alongFoul(P,(s,d)=>{const q=(t,k)=>s>0?uv(t,k):uv(k,t);for(let t=1.7;t<d;){const L=t<34?1.1:4.4,e2=Math.min(d,t+L),n=6,w=t<34?.2:.26;                                    // 구름 띠: 가장자리가 몽글몽글하다
     poly([...seq(n+1,i=>q(t+(e2-t)*i/n,w*(.62+.55*Math.sin(Math.PI*i/n)))),...seq(n+1,i=>q(e2-(e2-t)*i/n,-w*(.62+.55*Math.sin(Math.PI*i/n))))],'#fffdf4');t=e2}ribbon(g,s,1.7,d,.07,'#ffd257')});
   for(const [u,v] of BAGS){const p=uv(u,v);poly(disc(p[0],p[2],1.15,8,.02,.0625),'#e0a93c');poly(disc(p[0],p[2],.98,8,.02,.0625),'#fff3cf');poly(seq(16,i=>{const t=i*Math.PI/8,r=i%2?.3:.78;return[p[0]+Math.sin(t)*r,.02,p[2]+Math.cos(t)*r]}),'#e0a93c');poly(disc(p[0],p[2],.24,10),'#ffffff')}
   if(!g.hideHome){boxLines(g,'#fffdf4',.07);poly(homeShape(1.35),'#e0a93c');poly(homeShape(1.08),'#fffdf4')}
  },
  wall(g){for(const s of segs(P)){const f=plain(g,s,'#d8ccb2','#ffd98a',2.6),n=Math.round(f.L/3.2);g.poly([f.at(0,s.h),f.at(1,s.h),f.at(1,s.h,-1),f.at(0,s.h,-1)],'#efe6d2');
    for(let i=0;i<n;i++)g.poly([f.at((i+.06)/n,.15,.1),f.at((i+.94)/n,.15,.1),f.at((i+.94)/n,.92,.1),f.at((i+.06)/n,.92,.1)],shade('#c4b699',.94+.12*hash(i+s.i*9)));
    for(const t of [0,.5]){const p=f.at(t,0,-.6),r=Math.hypot(p[0],p[2]),a=Math.atan2(p[0],p[2])/D;column(g,r,a,1.1,0,3.2,'#efe6d2');g.poly(oval(card(r-.2,a,3.7),0,0,.7,.7,10),'#ffd257')}}}
 };
 parks.push({stadium:P,recipe,draw});
}

/* ───────── 달 기지 ───────── */
{
 const P={...base,id:'moon-base',name:'달 기지',carry:1.27,pitchPlus:15,knots:[[-45,122,2.6],[-30,138,2.6],[-15,147,2.6],[0,150,2.6],[15,147,2.6],[30,138,2.6],[45,122,2.6]],labels:[-45,-22,0,22,45],
  feat:'지구가 떠오르는 달 표면의 구장. 중력이 약해 타구가 약 27% 더 날아가지만, 펜스도 좌우 122m, 중앙 150m로 훨씬 멀어요. 공기가 없어 공이 느려지지 않는 만큼 투구가 15km/h 빨라요. 외야가 아주 넓어서 외야수의 주력이 중요해요.',
  th:th({sky:'night',skyColors:['#02030a','#05070f','#0c1020'],far:'#4d5058',seats:['#3d4555','#343b49','#2b313d'],fence:'#3a404c',pad:'#ff9d3c',pole:'#ff9d3c',turf:{grass:'#74777f',dirt:'#5b5e68',inner:'#82858d',mound:'#a0a3ab',rubber:'#ffffff'}})};
 const recipe={material:'steel',seat:'#4a566c',ribbon:'#6fd8ff',horizon:['#6d7079','#4a4d55'],bowl:bowl(),boards:[{a0:-16,w:44,h:15,y:20,o:20,kind:'video',col:'#8f97a6',screen:'#0b1220',strip:'#1d4a66',title:'달 기지'}]};
 function crater(k,x,z,r,far){k.fill(disc(x,z,r,18),'#8b8e96');k.fill(disc(x+r*.05,z-r*.07,r*.84,18),'#5e616a');k.fill(disc(x-r*.08,z-r*.16,r*.6,16),'#6c6f78')}
 function dome(g,r,a,w,h){const C=card(r,a);for(let j=0;j<4;j++){const e0=j/4*Math.PI/2,e1=(j+1)/4*Math.PI/2;for(let i=0;i<8;i++){const u=k=>-Math.cos(k/8*Math.PI)*w;g.poly([C(u(i)*Math.cos(e0),h*Math.sin(e0)),C(u(i+1)*Math.cos(e0),h*Math.sin(e0)),C(u(i+1)*Math.cos(e1),h*Math.sin(e1)),C(u(i)*Math.cos(e1),h*Math.sin(e1))],hash(r+a+i*3+j*7)<.3?'#ffd98a':shade('#9aa6ba',.62+.09*i))}}
  g.line(seq(17,i=>C(-Math.cos(i/16*Math.PI)*w,Math.sin(i/16*Math.PI)*h,.4)),'#dfe7f2',1.8)}
 const draw={
  roof(){},
  back(g){
   for(let i=0;i<170;i++){const C=card(700,-95+190*hash(i),30+330*hash(i+.4)),s=.8+1.5*hash(i+.7);g.poly([C(-s,0),C(0,-s),C(s,0),C(0,s)],hash(i+.2)<.2?'#ffe2b0':'#e4ecff')}
   const E=card(620,17,176),R=60,cl=(p,c,o)=>g.poly(p.map(([u,v])=>{const d=Math.hypot(u,v),k=d>.985?.985/d:1;return E(u*k*R,v*k*R,o)}),c);
   g.poly(oval(E,0,0,R*1.05,R*1.05,36),'#2f63a8');g.poly(oval(E,0,0,R,R,36,1),'#2f7fd0');
   for(const p of [[[-.7,.55],[-.3,.75],[-.05,.5],[-.25,.25],[-.2,-.05],[-.45,.05],[-.75,.3]],[[-.2,-.1],[.1,-.2],[.05,-.55],[-.12,-.8],[-.25,-.45]],[[.3,.7],[.75,.55],[.95,.2],[.6,.1],[.45,.3],[.2,.45]],[[.45,0],[.7,-.05],[.62,-.45],[.42,-.35]]])cl(p,'#4f9a5c',2);
   for(const p of [[[-.95,.2],[-.4,.16],[.2,.3],[.3,.22],[-.3,.04],[-.9,.08]],[[-.5,-.3],[.2,-.36],[.7,-.24],[.8,-.32],[.1,-.5],[-.5,-.42]],[[-.3,.9],[.3,.93],[.1,.8],[-.25,.8]]])cl(p,'#f2f7ff',3);
   g.poly([...seq(17,i=>{const t=-Math.PI/2-.5+i/16*Math.PI;return E(Math.cos(t+Math.PI)*-R,Math.sin(t)*R,4)}),...seq(17,i=>{const t=-Math.PI/2-.5+(16-i)/16*Math.PI,c=Math.cos(-t)*R,s=Math.sin(t)*R;return E(c*.52-6,s*.94,4)})].map(p=>p),'#0b1c3a');
   for(const [r,n,h,c] of [[430,24,52,'#3b3e47'],[330,28,30,'#54575f']])for(let i=0;i<n;i++){const a=-92+184*i/(n-1),C=card(r+20*hash(i+r),a),w=r*.09,y=h*(.45+.6*hash(i+r*.1));g.poly([C(-w,-1),C(-w*.5,y*.7),C(-w*.1,y),C(w*.3,y*.62),C(w,-1)],shade(c,.9+.2*hash(i)));g.poly([C(-w,-1,1),C(-w*.5,y*.7,1),C(-w*.1,y,1),C(-w*.2,y*.3,1),C(-w*.45,-1,1)],shade(c,1.3))}
   for(const [a,r,w,h] of [[-47,205,24,20],[-33,214,16,13],[30,210,22,19],[47,200,18,15],[60,190,15,12]]){dome(g,r,a,w,h);box(g,r-3,a,w*.4,6,0,h*.34,'#6b7587');const C=card(r-3,a);g.poly([C(-w*.09,0,.4),C(w*.09,0,.4),C(w*.09,h*.25,.4),C(-w*.09,h*.25,.4)],'#ffd98a')}
   // 로켓과 발사대
   {const C=column(g,212,8,11,8,56,'#e8ecf4');g.poly([C(-5.5,56,.1),C(5.5,56,.1),C(3,66,.1),C(0,72,.1),C(-3,66,.1)],'#ff7a3c');for(const s of [-1,1])g.poly([C(s*5.5,0,.3),C(s*12,-8,.3),C(s*5.5,16,.3)],'#ff7a3c');g.poly(oval(C,0,44,2.6,2.6,14,.4),'#29507a');g.poly(oval(C,0,44,1.7,1.7,12,.7),'#8fd8ff');for(const y of [20,30])g.poly([C(-5.5,y,.4),C(5.5,y,.4),C(5.5,y+2,.4),C(-5.5,y+2,.4)],'#ff7a3c');
    const K=card(214,12.6);for(const u of [-4,4])g.line([K(u,0),K(u,66)],'#9aa3b4',3);for(let i=0;i<8;i++)g.line([K(-4,i*8),K(4,i*8+8)],'#7a8396',1.6)}
   for(const a of [-60,-24,21,38]){const C=card(178,a);g.line([C(0,0),C(0,10)],'#8c94a4',4);for(let i=0;i<4;i++){const q=(u,v)=>C(-13+i*6.6+u*6,10+v*7+(-13+i*6.6)*.12);g.poly([q(0,0),q(1,0),q(1,1),q(0,1)],i%2?'#234a86':'#2b589c');g.line([q(0,.5),q(1,.5)],'#7fb2ea',1)}}
   for(const a of [-52,-8,14,52]){const C=card(170,a);g.line([C(-1,0),C(-1,42)],'#8c94a4',2.6);g.line([C(1,0),C(1,42)],'#8c94a4',2.6);g.poly([C(-7,42,.2),C(7,42,.2),C(7,49,.2),C(-7,49,.2)],'#3b4352');for(let i=0;i<8;i++)g.poly(oval(C,-5+(i%4)*3.35,44+(i>3?3:0),1.2,1.2,8,.6),'#f4fbff')}
  },
  ground(g){const {poly}=g,K=kit(g),{fill,wire,ring}=K,T=P.th.turf;
   poly(g.outline,T.grass);
   for(let i=0;i<46;i++){const a=-70+140*hash(i+.3),r=44+100*hash(i+.6),p=pol(r,a),w=4+9*hash(i+.8);fill(disc(p[0],p[2],w,12).map((v,k)=>[v[0],v[1],p[2]+(v[2]-p[2])*.7]),shade(T.grass,hash(i)<.5?.95:1.06))}
   for(const [a,r,w] of [[-36,84,6],[-24,112,8],[-10,76,3.4],[-6,122,7],[7,96,5],[17,126,9],[26,82,4],[34,104,7],[40,74,3],[-40,108,4],[-66,38,3],[64,40,3.6],[-15,100,3],[24,60,2.4]]){const p=pol(r,a);crater(K,p[0],p[2],w)}
   for(const o of [-1,1])wire(seq(40,i=>{const t=i/39;return[-52+118*t+o*.0,.02,92-36*t+12*Math.sin(t*5)+o*.9]}),'#5b5e67',1.6);                             // 탐사차 바퀴 자국
   track(g,P,'#50535c','#ff9d3c',5);
   const hex=(r)=>disc(0,MZ,r,6,.02,.0833*1);poly(hex(33.4),'#ff9d3c');poly(hex(32.9),'#3f434d');poly(hex(32.2),T.dirt);for(let i=0;i<6;i++){const q=hex(32.2);wire([[0,.02,MZ],q[i]],'#4e515b',1.4)}wire([...hex(25),hex(25)[0]],'#4e515b',1.4);
   poly(disc(0,0,5,6,.02,.0833),'#ff9d3c');poly(disc(0,0,4.7,6,.02,.0833),T.dirt);
   const e=2.6;poly([uv(e,e),uv(B-e,e),uv(B-e,B-e),uv(e,B-e)],'#6fd8ff');poly([uv(e+.22,e+.22),uv(B-e-.22,e+.22),uv(B-e-.22,B-e-.22),uv(e+.22,B-e-.22)],T.inner);
   for(const [x,z,w] of [[-6,14,1.5],[7,22,1.9],[-3,28,1.2],[4,11,.9]])crater(K,x,z,w);
   poly(disc(0,MZ,3,6,.02,.0833),'#ff9d3c');poly(disc(0,MZ,2.75,6,.02,.0833),T.mound);
   g.mark('fieldMarks');
   poly([[-.32,.02,MZ-.08],[.32,.02,MZ-.08],[.32,.02,MZ+.08],[-.32,.02,MZ+.08]],'#ffffff');
   alongFoul(P,(s,d)=>{ribbon(g,s,1.7,d,.34,'#24303f');ribbon(g,s,1.7,d,.14,'#d8f5ff');for(let t=3;t<d;t+=t<40?3:9)ribbon(g,s,t,t+(t<40?.5:1.4),.34,'#ff9d3c')});
   for(const [u,v] of BAGS){const p=uv(u,v);poly(disc(p[0],p[2],1.35,20),'#ff9d3c');poly(disc(p[0],p[2],1.12,20),'#2b303b');poly([uv(u-.62,v-.62),uv(u+.62,v-.62),uv(u+.62,v+.62),uv(u-.62,v+.62)],'#6fd8ff');poly([uv(u-.5,v-.5),uv(u+.5,v-.5),uv(u+.5,v+.5),uv(u-.5,v+.5)],'#ffffff')}   // 착륙 표지 베이스
   if(!g.hideHome){boxLines(g,'#d8f5ff',.07);poly(homeShape(1.4),'#ff9d3c');poly(homeShape(1.12),'#ffffff')}
  },
  wall(g){for(const s of segs(P)){const f=plain(g,s,'#5a6373','#ff9d3c',2.8),n=Math.round(f.L/5);
    for(let i=0;i<n;i++){g.poly([f.at((i+.05)/n,.75,.12),f.at((i+.95)/n,.75,.12),f.at((i+.95)/n,2.2,.12),f.at((i+.05)/n,2.2,.12)],i%4===1?'#2c5f86':shade('#7d8798',.92+.14*hash(i+s.i*7)))}
    for(let i=0;i<n*2;i++)g.poly([f.at(i/n/2,.1,.12),f.at((i+.5)/n/2,.1,.12),f.at((i+.8)/n/2,.6,.12),f.at((i+.3)/n/2,.6,.12)],'#ff9d3c');g.line([f.at(0,2.35,.25),f.at(1,2.35,.25)],'#8fe4ff',1.6)}}
 };
 parks.push({stadium:P,recipe,draw});
}

/* ───────── 거대한 책상 위 ───────── */
{
 const mug=(a)=>{const c=pol(119,31),R=12,x=Math.sin(a*D),z=Math.cos(a*D),k=c[0]*x+c[2]*z,q=k*k-(c[0]**2+c[2]**2-R*R);return q>0?k-Math.sqrt(q):119};
 const P={...base,id:'giant-desk',name:'거대한 책상 위',knots:[[-45,99,3],[-25.02,112,3],[-25,108,7.5],[-10.02,111,7.5],[-10,122,4.6],[11.98,122,4.6],[12,112,12],[25.3,108,12],...seq(9,i=>{const a=25.4+i*1.4;return[a,mug(a),10]}),[36.65,104,3],[45,98,3]],labels:[-45,-17,0,19,45],
  feat:'작아진 선수들이 책상 위에서 야구를 해요. 담장은 자, 지우개, 연필, 책 더미, 머그잔, 메모지라서 높이가 3m에서 12m까지 물건마다 달라요. 좌측 폴 99m, 중앙 120m, 우측 폴 98m예요.',
  th:th({sky:'roof',skyColors:['#8a7a68','#b8a68c','#d9c9ab'],roof:'#8a7a68',far:'#8b5e3a',seats:['#c9b48a','#b9a47b','#a9946c'],fence:'#a87848',pad:'#f2c14e',pole:'#ff7f50',turf:{grass:'#9fb0a6',dirt:'#d3b155',inner:'#aebdb2',mound:'#e2c573',rubber:'#3b3d42'}})};
 const recipe={material:'timber',seat:'#b58a5a',ribbon:'#f2c14e',horizon:['#9a6a42','#7f5534'],bowl:bowl(),boards:[{a0:0,w:74,h:30,y:27,o:44,post:0,kind:'video',col:'#23262d',screen:'#10233c',strip:'#2c6fb0',title:'거대한 책상'}]};
 const LEAD='#3b3d42';
 const lead=g=>(p)=>g.poly(p,LEAD);
 const draw={
  roof(){},
  back(g){
   // 벽지와 창문
   for(let i=0;i<24;i++){const C=card(470,-92+i*8);g.poly([C(-34,0),C(34,0),C(34,230),C(-34,230)],i%2?'#cdbd9f':'#c4b393')}
   {const C=card(440,-44,52);g.poly([C(-74,0),C(74,0),C(74,130),C(-74,130)],'#f4efe2');for(const [u,v] of [[-68,6],[4,6],[-68,70],[4,70]])g.poly([C(u,v,2),C(u+64,v,2),C(u+64,v+55,2),C(u,v+55,2)],v>50?'#a9d3ef':'#c3e2f3')}
   {const C=card(430,56,30);for(let j=0;j<3;j++){g.poly([C(-70,j*48),C(70,j*48),C(70,j*48+4),C(-70,j*48+4)],'#6f4629');for(let i=0;i<14;i++){const h=24+14*hash(i+j*9);g.poly([C(-66+i*9.4,j*48+4,2),C(-58+i*9.4,j*48+4,2),C(-58+i*9.4,j*48+4+h,2),C(-66+i*9.4,j*48+4+h,2)],['#a8433a','#2f6a7c','#d9a441','#5a7a4c','#6d4f82','#c9b89a'][Math.floor(hash(i*3+j)*6)])}}}
   // 모니터(전광판)와 키보드
   {const C=card(178,0);g.poly([C(-20,0),C(20,0),C(9,5),C(-9,5)],'#3a3e47');g.poly([C(-6,4),C(6,4),C(5,28),C(-5,28)],'#4a4f5a');g.poly([C(-46,20,3),C(46,20,3),C(46,70,3),C(-46,70,3)],'#23262d');g.poly([C(-43,24,3.4),C(43,24,3.4),C(43,67,3.4),C(-43,67,3.4)],'#14304f');
    for(let i=0;i<5;i++)g.poly([C(-40,61-i*1.1-.7,3.8),C(-40+16+20*hash(i),61-i*1.1-.7,3.8),C(-40+16+20*hash(i),61-i*1.1,3.8),C(-40,61-i*1.1,3.8)],['#7fd1a8','#f2c14e','#8fb8ea'][i%3])}
   box(g,150,0,86,14,0,3.4,'#4b505b','#3a3e47','#5d6370');for(let j=0;j<3;j++)for(let i=0;i<16;i++){const C=card(150,0,3.5);g.poly([C(-41+i*5.15,.1,-1-j*4.2),C(-36.8+i*5.15,.1,-1-j*4.2),C(-36.8+i*5.15,.1,-4.4-j*4.2),C(-41+i*5.15,.1,-4.4-j*4.2)],i===3&&j===1?'#f2c14e':'#d8dbe2')}
   // 스탠드
   {const C=card(190,-31);g.poly(oval(C,0,2,22,5,20),'#2f5d62');g.line([C(0,4),C(-16,58)],'#3d757b',9);g.line([C(-16,58),C(22,98)],'#3d757b',9);g.poly(oval(C,-16,58,4,4,12,1),'#f2c14e');g.poly([C(12,100,2),C(28,108,2),C(50,86,2),C(16,72,2)],'#3d757b');g.poly([C(16,72,2.4),C(50,86,2.4),C(46,82,2.4),C(20,71,2.4)],'#fff0b8');g.poly(oval(C,33,76,6,5,14,2.2),'#fff6d2')}
   // 연필꽂이와 화분
   {const C=card(182,-52);for(const [u,h,c,t] of [[-11,62,'#f2c14e',-3],[-4,74,'#d9534f',2],[4,66,'#4f86c6',5],[11,58,'#5fa870',8]]){g.poly([C(u-2.6,20),C(u+2.6,20),C(u+2.6+t,h),C(u-2.6+t,h)],c);g.poly([C(u-2.6+t,h),C(u+2.6+t,h),C(u+t*1.15,h+8)],'#ecd3a4');g.poly([C(u-.9+t*1.1,h+5.3,.3),C(u+.9+t*1.1,h+5.3,.3),C(u+t*1.15,h+8,.3)],LEAD)}column(g,180,-52,34,0,36,'#59708c')}
   {const C=card(186,54);for(let i=0;i<9;i++){const t=(i-4)*.3,L=30+12*hash(i),q=(k,w)=>C(Math.sin(t)*L*k+Math.cos(t)*w,26+Math.cos(t)*L*k-Math.sin(t)*w,i*.2);g.poly([q(0,-1.4),q(.5,-4.6),q(1,0),q(.5,4.6),q(0,1.4)],i%2?'#4f8a5b':'#64a36c')}const Q=card(184,54);g.poly([Q(-13,0),Q(13,0),Q(17,26),Q(-17,26)],'#c26e4a');g.poly([Q(-18,22,.3),Q(18,22,.3),Q(18,28,.3),Q(-18,28,.3)],'#d98360')}
   for(const [a,r,c] of [[-64,120,'#e36f8a'],[63,122,'#6fb0d8']]){const C=box(g,r,a,24,18,0,9,c);for(let i=1;i<6;i++)g.line([C(-12,i*1.5,.1),C(12,i*1.5,.1)],shade(c,.84),1)}
  },
  ground(g){const {poly}=g,{fill,wire}=kit(g),T=P.th.turf;
   poly(g.outline,T.grass);
   for(let i=-12;i<=24;i++){const m=i%5===0,u=i*5.5;wire(seq(136,k=>uv(u,-60+k*1.5)),m?'#6b8f96':'#8aa39f',m?1.7:1,1);wire(seq(136,k=>uv(-60+k*1.5,u)),m?'#6b8f96':'#8aa39f',m?1.7:1,1)}
   {const p=pol(92,20);wire([...disc(p[0],p[2],10,40),disc(p[0],p[2],10,40)[0]],'#8a6a48',3);wire(seq(30,i=>disc(p[0]+.8,p[2]-.5,9.2,40)[i]),'#8a6a48',1.6)}   // 커피잔 자국
   track(g,P,'#8fa39a','#e36f5a',4.4);
   const S=[-5.2,B+7],q=(a,b,k=0)=>uv(S[a]+k,S[b]+k);poly([uv(S[0]+.8,S[0]-.6),uv(S[1]+.9,S[0]-.6),uv(S[1]+.9,S[1]-.6),uv(S[0]+.8,S[1]-.6)],'#7d8c84');poly([q(0,0),q(1,0),uv(S[1],S[1]-4),uv(S[1]-4,S[1]),q(0,1)],T.dirt);poly([uv(S[1],S[1]-4),uv(S[1]-4,S[1]),uv(S[1]-4.2,S[1]-4.2)],'#f0d68c');   // 모서리가 접힌 메모지
   const e=2.6;poly([uv(e,e),uv(B-e,e),uv(B-e,B-e),uv(e,B-e)],T.inner);for(let i=1;i<8;i++){const u=e+(B-2*e)*i/8;wire([uv(u,e),uv(u,B-e)],'#8aa39f',1);wire([uv(e,u),uv(B-e,u)],'#8aa39f',1)}
   const tape=(u,v)=>poly([uv(u-3,v-.2),uv(u-.4,v-2.8),uv(u+3,v+.2),uv(u+.4,v+2.8)],'#c9d3cd');tape(S[0]+1,S[0]+1);tape(S[1]-.6,S[0]+.6);tape(S[0]+.6,S[1]-.6);
   poly(disc(0,MZ,2.9,26),'#c79f45');poly(disc(0,MZ,2.7,26),T.mound);
   g.mark('fieldMarks');
   const L=lead(g);stroke(L,-.34,MZ,.34,MZ,.16,5,.3);
   alongFoul(P,(s,d)=>{const f=(o,w,k,y)=>s>0?inkLine(L,1.6,o,d-.2,o,w,k,y,-.6):inkLine(L,o,1.6,o,d-.2,w,k,y,-.6);f(.03,.26,s>0?131:177,.8)});                    // 연필로 거칠게 그은 선
   if(!g.hideHome){for(const x of [-1,1]){const k=x*3+60;stroke(L,x*.3,1,x*1.62,.98,.07,k,.6);stroke(L,x*1.55,1.06,x*1.53,-.98,.07,k+1,.7);stroke(L,x*1.62,-.9,x*.33,-.92,.07,k+2,.7);stroke(L,x*.36,-1,x*.37,1.05,.07,k+4,.6)}
    poly(homeShape(1.12),'#ffffff');for(let i=0;i<5;i++){const a=homeShape(1.12)[i],b=homeShape(1.12)[(i+1)%5];stroke(L,a[0],a[2],b[0],b[2],.05,91+i*3,.4)}}
   BAGS.forEach(([u,v],i)=>{const c=['#ef7f9a','#7fc4ea','#8fce86'][i],w=.92;poly([uv(u-w+.16,v-w-.12),uv(u+w+.16,v-w-.12),uv(u+w+.16,v+w-.12),uv(u-w+.16,v+w-.12)],'#a5873a');poly([uv(u-w,v-w),uv(u+w,v-w),uv(u+w,v+w*.45),uv(u+w*.45,v+w),uv(u-w,v+w)],c);poly([uv(u+w,v+w*.45),uv(u+w*.45,v+w),uv(u+w*.42,v+w*.42)],shade(c,1.2));   // 메모지 베이스
    const S2=(a,b,e2,f,k)=>{const p=uv(u+a,v+b),r=uv(u+e2,v+f);stroke(L,p[0],p[2],r[0],r[2],.08,k+i*31,.5)};S2(-.55,-.5,.5,-.52,1);S2(.5,-.55,.48,.3,2);S2(.5,.36,-.5,.4,3);S2(-.5,.45,-.52,-.5,4)});
  },
  wall(g){const at=(a,b)=>segs(P).filter(s=>!s.jump&&s.a0>=a-.01&&s.a1<=b+.01);
   for(const s of at(-10,12)){const f=face(s),n=6;                                                         // 연필
    for(let i=0;i<n;i++){const y=k=>s.h/2-Math.cos(k/n*Math.PI)*s.h/2;g.poly([f.at(0,y(i)),f.at(.86,y(i)),f.at(.86,y(i+1)),f.at(0,y(i+1))],shade('#f2b632',[.62,.78,.95,1.08,1.02,.86][i]))}
    g.poly([f.at(0,0,.1),f.at(.05,0,.1),f.at(.05,s.h,.1),f.at(0,s.h,.1)],'#e58aa0');g.poly([f.at(.05,0,.1),f.at(.09,0,.1),f.at(.09,s.h,.1),f.at(.05,s.h,.1)],'#c9ced6');g.poly([f.at(.86,0),f.at(.95,1.3),f.at(.95,s.h),f.at(.86,s.h)],'#ecd3a4');g.poly([f.at(.86,0),f.at(1,0),f.at(1,s.h),f.at(.95,s.h),f.at(.95,1.3)],'#dcc08c');g.poly([f.at(.95,1.5,.1),f.at(1,2,.1),f.at(1,3.2,.1),f.at(.95,3.6,.1)],LEAD);g.line([f.at(0,s.h,.15),f.at(1,s.h,.15)],'#ffe08a',2.4)}
   for(const s of at(-45,-25)){const f=plain(g,s,'#d6a65c','#f4d79a',2.6),n=60;g.poly([f.at(0,s.h),f.at(1,s.h),f.at(1,s.h,-2.4),f.at(0,s.h,-2.4)],'#e8c07c');for(let i=0;i<=n;i++)g.line([f.at(i/n,s.h-.1,.12),f.at(i/n,s.h-(i%10?i%5?.7:1.05:1.5),.12)],'#5b3a1c',i%10?1:1.8)}   // 자
   for(const s of at(-25,-10)){const f=plain(g,s,'#f3efe8');const b=k=>[f.at(0,s.h,k),f.at(1,s.h,k)];g.poly([...b(0),...b(-9).reverse()],'#ffffff');const e=pol(s.d0,s.a0),e2=pol(s.d1,s.a1);g.poly([f.at(.0,0,.1),f.at(.66,0,.1),f.at(.66,s.h,.1),f.at(0,s.h,.1)],'#3f6fb0');for(const [y,c] of [[1.4,'#ffffff'],[5.4,'#ffffff']])g.poly([f.at(0,y,.2),f.at(.66,y,.2),f.at(.66,y+.7,.2),f.at(0,y+.7,.2)],c);g.line([...b(.15)],'#c9d6ea',2.4)}   // 지우개
   for(const s of at(12,25.35)){const f=face(s);let y=0;for(const [h,c,o,k] of [[3.4,'#a8433a',.0,1],[2.5,'#2f6a7c',.4,.94],[3.3,'#d9a441',-.2,1],[2.8,'#5a7a4c',.1,.97]]){g.poly([f.at(0,y,.05),f.at(k,y,.05),f.at(k,y+h,.05),f.at(0,y+h,.05)],c);for(const t of [.12,.2,.78])g.poly([f.at(t,y,.15),f.at(t+.02,y,.15),f.at(t+.02,y+h,.15),f.at(t,y+h,.15)],shade(c,1.3));g.poly([f.at(.34,y+h*.35,.15),f.at(.62,y+h*.35,.15),f.at(.62,y+h*.65,.15),f.at(.34,y+h*.65,.15)],shade(c,1.45));g.line([f.at(0,y+h,.2),f.at(k,y+h,.2)],shade(c,.6),1.6);y+=h}
     g.poly([f.at(0,s.h),f.at(1,s.h),f.at(1,s.h,-12),f.at(0,s.h,-12)],'#6f9560');g.line([f.at(0,s.h,.3),f.at(1,s.h,.3)],'#cfe3b8',2.4)}   // 책 더미
   {const M=at(25.4,36.65),c=pol(119,31);g.poly(disc(c[0],c[2],12,28,10),'#f4f1ea');g.poly(disc(c[0],c[2],10.8,28,10.12),'#4a2c1a');M.forEach((s,i)=>{const f=face({...s,h:10});g.poly([f.at(0,0),f.at(1,0),f.at(1,10),f.at(0,10)],shade('#e06d4c',[.7,.84,.96,1.06,1.08,1,.88,.74][i]||.7));g.poly([f.at(0,4,.1),f.at(1,4,.1),f.at(1,6,.1),f.at(0,6,.1)],shade('#f4e3c4',[.7,.84,.96,1.04,1.04,1,.88,.74][i]||.7));g.line([f.at(0,10,.2),f.at(1,10,.2)],'#fff6e6',2.6)});   // 머그잔
    for(const o of [-3,2]){const C=card(119,31,10);g.line(seq(9,i=>C(o+Math.sin(i*.9)*1.3,.6+i*1.5)),'#efe6d6',2)}}
   for(const s of at(36.65,45)){const f=plain(g,s,'#f2e27a','#fff6b8',2.6);for(let i=1;i<6;i++)g.line([f.at(0,i*.5,.1),f.at(1,i*.5,.1)],'#d6c35a',1);g.poly([f.at(0,s.h),f.at(1,s.h),f.at(1,s.h,-9),f.at(0,s.h,-9)],'#fbf0a0')}   // 메모지 묶음
  }
 };
 parks.push({stadium:P,recipe,draw});
}

A.add(Object.fromEntries(parks.map(p=>[p.stadium.id,p.recipe])));
const list=parks.map(({stadium,draw})=>{
 const floor=new Map();                                                              // 바닥은 바뀌지 않는다: 만든 도형 목록을 다시 쓴다
 return Object.freeze({stadium,has:v=>v===stadium.id,draw(phase,g){
  if(phase==='ground'){const key=g.hideHome?1:0;let l=floor.get(key);
   if(!l){l=[];draw.ground({outline:g.outline,hideHome:g.hideHome,poly:(p,c)=>l.push([p,c]),line:(p,c,w)=>l.push([p,c,w]),mark:m=>l.push([m])});floor.set(key,l)}
   for(const o of l)o.length===1?g.mark(o[0]):o.length===2?g.poly(o[0],o[1]):g.line(o[0],o[1],o[2]);return}
  if(phase==='roof')draw.roof(g);else if(phase==='back'||phase==='wall'){g.mark('solid');draw[phase](g);g.mark(phase)}
 }});
});
root.NineSpecialParks=Object.freeze(list);
})(globalThis);
