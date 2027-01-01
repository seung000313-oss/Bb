/* Close camera art only. Every 2.5D joint projects to the source screen joint unchanged. */
(function(root){
'use strict';
const MIN_CATCH=52,MIN_PITCH=52,MIN_BAT=52;
const smooth=x=>{x=Math.min(1,Math.max(0,x));return x*x*(3-2*x)};
const add=(a,b)=>a.map((v,i)=>v+b[i]), sub=(a,b)=>a.map((v,i)=>v-b[i]);
const mul=(a,k)=>a.map(v=>v*k),dot=(a,b)=>a.reduce((t,v,i)=>t+v*b[i],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=a=>mul(a,1/(Math.hypot(...a)||1));
const mean=(a,b)=>mul(add(a,b),.5);
const COLORS=new Map();
function tone(hex,l,alpha=1){
 let raw=COLORS.get(hex);
 if(!raw){const v=typeof hex==='string'&&/^#[\da-f]{6}$/i.test(hex)?hex:'#9eabb0';raw=[1,3,5].map(i=>parseInt(v.slice(i,i+2),16));COLORS.set(hex,raw)}
 const c=raw.map(v=>Math.round(Math.min(255,v*l)));return alpha===1?'rgb('+c.join(',')+')':'rgba('+c.join(',')+','+alpha+')';
}
const LIGHT=unit([-.48,.77,.55]), MODEL_LIGHT=unit([-.48,.77,-.55]);
function faceLight(normal,model=false){
 const light=model?MODEL_LIGHT:LIGHT;
 const n=unit(normal), lam=Math.abs(dot(n,light));
 return .68+.35*lam+.065*Math.max(0,n[1]);
}
function geometry(J,U,facing=1,look=null){
 if(!J||!['ftT','ftG','knT','knG','hip','head','shT','shG','elT','elG','haT','haG'].every(k=>Array.isArray(J[k])&&J[k].every(Number.isFinite)))return null;
 const faces=[], detail=[], anchors={};
 const joint=(k,z)=>anchors[k]=[J[k][0]*facing,J[k][1],z], hip=joint('hip',.024);
 const ftT=joint('ftT',-.012),ftG=joint('ftG',.05),kT=joint('knT',-.015),kG=joint('knG',.064);
 const shT=joint('shT',-.012),shG=joint('shG',.038),eT=joint('elT',.005),eG=joint('elG',.077);
 const haT=joint('haT',.012),haG=joint('haG',.128),head=joint('head',.065);
 const neck=Array.isArray(J.neck)?joint('neck',.043):mean(shT,shG);
 const sleeve=U.sleeve||U.trim||U.jersey, pants=U.pants||'#e6e2dd', jersey=U.jersey||'#f4efdc', cap=U.cap||U.trim||'#242f39', glove='#845631';
 function panel(v,col,bias=0){const n=unit(cross(sub(v[1],v[0]),sub(v[2],v[0])));faces.push({v,col,k:faceLight(n),z:v.reduce((t,p)=>t+p[2],0)/v.length+bias})}
 function stitch(A,B,color,bias=0){detail.push({v:[A,B],col:color,z:(A[2]+B[2])/2+bias})}
 function rings(rings,col,bias=0){
  for(let k=1;k<rings.length;k++)for(let i=0;i<rings[k].length;i++){const j=(i+1)%rings[k].length;panel([rings[k-1][i],rings[k-1][j],rings[k][j],rings[k][i]],col,bias)}
  panel(rings[0].slice().reverse(),col,bias);panel(rings[rings.length-1],col,bias);
 }
 function tube(A,B,r1,r2,col,n=6,bias=0,factor=1){
  const axis=unit(sub(B,A)), side=unit(cross(axis,Math.abs(axis[2])<.91?[0,0,1]:[0,1,0])), depth=unit(cross(axis,side));
  if(Math.hypot(...axis)<.5)return;
  function ring(o,r){return Array.from({length:n},(_,i)=>{const t=(i+.5)*Math.PI*2/n;return add(o,add(mul(side,r*Math.cos(t)),mul(depth,r*Math.sin(t)*factor)))})}
  rings([ring(A,r1),ring(B,r2)],col,bias);
 }
 function oval(O,rx,ry,rz,col,n=9,bias=0){
  const layers=[[-.80,.59],[-.26,.97],[.43,.88],[.86,.49]].map(([y,r])=>Array.from({length:n},(_,i)=>{const t=(i+.5)*Math.PI*2/n;return[O[0]+r*rx*Math.cos(t),O[1]+y*ry,O[2]+r*rz*Math.sin(t)]}));
  rings(layers,col,bias);
 }
 function leg(F,K,depthHint){
  const split=add(mul(K,.57),mul(F,.43));
  tube(add(hip,[depthHint*.025,0,depthHint*.029]),K,.053,.044,pants);
  tube(K,split,.047,.036,pants); tube(split,F,.035,.023,U.sock||cap);
  tube(add(F,[-.044*facing,-.002,.017]),add(F,[.072*facing,-.004,.018]),.027,.020,'#1b2228',7);
  oval(add(K,[0,.004,.043]),.050,.068,.019,'#304558',8);
 }
 leg(ftT,kT,-1);leg(ftG,kG,1);
 const mid=mean(shT,shG), chest=add(mid,[0,-.035,.025]);
 tube(hip,chest,.083,.115,jersey,8,0,.79);
 tube(add(hip,[0,.023,.015]),add(chest,[0,-.027,.022]),.075,.105,'#344c62',8,.015,.80);
 const guard1=add(hip,[0,.055,.103]), guard2=add(chest,[0,-.040,.12]);
 for(const s of [-.65,-.23,.23,.65]){
  const A=add(guard1,[s*.065,0,-Math.abs(s)*.013]);const B=add(guard2,[s*.095,0,-Math.abs(s)*.018]);stitch(A,B,'#547089',.025)
 }
 const pal=look?.verifiedSkin?look:null;
 tube(mid,neck,.044,.040,pal?.skinD||'#c88d6e');tube(neck,head,.041,.043,pal?.skin||'#dca585');
 function arm(A,E,H,skin){
  tube(A,E,.037,.029,sleeve,7);tube(E,H,.029,.022,skin,7);
  oval(E,.024,.031,.024,skin,7);oval(H,.029,.035,.025,skin,7);
 }
 arm(shT,eT,haT,pal?.skinD||'#dba987');arm(shG,eG,haG,pal?.skin||'#e5b18e');
 oval(head,.079,.103,.073,cap,9);
 const face=add(head,[0,-.014,.076]);oval(face,.062,.076,.018,'#28323a',8,.018);
 for(let i=0;i<3;i++){const y=.04-i*.036;stitch(add(face,[-.055,y,.028]),add(face,[.055,y,.028]),'#9ba7ac',.09)}
 for(const x of [-.033,0,.033])stitch(add(face,[x,-.052,.027]),add(face,[x,.054,.027]),'#798c96',.09);
 // The glove mouth is centered on haG, not on a second animated point.
 const c=add(haG,[0,0,.095]), n=10;
 const ring=(r,z)=>Array.from({length:n},(_,i)=>{const t=i*Math.PI*2/n;return add(c,[Math.cos(t)*r,Math.sin(t)*r*.86,z])});
 const A=ring(.045,-.065),B=ring(.071,0),I=ring(.049,.003),K=ring(.024,-.027);
 for(let i=0;i<n;i++){const j=(i+1)%n;panel([A[i],A[j],B[j],B[i]],glove,.155);panel([B[i],B[j],I[j],I[i]],'#bc8c57',.17);panel([I[i],I[j],K[j],K[i]],'#624025',.164)}
 panel(K,'#452c1e',.157);
 return{faces,detail,anchors,mouth:c};
}
/* ===== 매끈한 선수 그림 =====
   면을 하나씩 칠하지 않고, 굵기가 이어지는 둥근 관(원 두 개를 감싸는 곡선)과 빛 방향을 따른 음영으로 그린다. 모서리와 관절 틈이 보이지 않는다.
   손·발·배트·머리 방향은 받은 관절 그대로 두고, 골반만 척추를 따라 올려 상체를 줄이고 다리를 늘린다(판정과 공을 놓는 위치는 그대로다). */
const len=a=>Math.hypot(a[0],a[1],a[2]), mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
const lin=(a,b,t)=>a+(b-a)*t, UP=[0,1,0], TAU=Math.PI*2, RAD=Math.PI/180;
const HIP_UP=.038;
function slim(J){
 const o={...J},hc=mean(J.hipL,J.hipR),sc=mean(J.shL,J.shR),sp=unit(sub(sc,hc)),rise=mul(sp,HIP_UP);
 for(const s of ['L','R']){
  const h=J['hip'+s],k=J['kn'+s],a=J['an'+s],H=add(mix(h,hc,.1),rise);
  let l1=len(sub(k,h))*1.075,l2=len(sub(a,k))*1.075;const v=sub(a,H),d=len(v)||1e-6,n=mul(v,1/d);
  if(d>(l1+l2)*.995){const q=d/((l1+l2)*.995);l1*=q;l2*=q}
  const x=Math.min(l1,Math.max(-l1,(l1*l1-l2*l2+d*d)/(2*d))),y=Math.sqrt(Math.max(0,l1*l1-x*x));
  let b=sub(sub(k,h),mul(n,dot(sub(k,h),n)));if(len(b)<1e-5)b=sub(J['toe'+s],a);
  o['hip'+s]=H;o['kn'+s]=add(add(H,mul(n,x)),mul(unit(b),y));o['sh'+s]=mix(J['sh'+s],sc,.03);
 }
 return o;
}
// 얼굴 방향: 가슴이 어디를 향하든 앞(투수는 홈)을 보되, 목이 돌아가는 만큼(약 80도)만 따라간다. 가슴이 등 쪽으로 넘어가도 끊기지 않는다
function gaze(chest){const yaw=Math.atan2(chest[0],chest[2]),lim=80*RAD,y=yaw-lim*Math.tanh(yaw/lim);return[Math.sin(y),0,Math.cos(y)]}
function hull(P){
 P.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);const run=Q=>{const h=[];for(const p of Q){while(h.length>1){const a=h[h.length-2],b=h[h.length-1];if((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0])<=0)h.pop();else break}h.push(p)}h.pop();return h};
 return run(P).concat(run(P.slice().reverse()));
}
function figure(ctx,J0,pr,opt){
 const U=opt.U,LK=opt.look,skin=LK?.skin||U.skin||'#e7b48f',J=slim(J0),gear=opt.gear;
 const hipC=mean(J.hipL,J.hipR),shC=mean(J.shL,J.shR),spine=unit(sub(shC,hipC));
 // 화면 축: 깊이가 늘어나는 방향과 화면 오른쪽을 모형 좌표로 구한다
 const o0=pr(shC);if(!o0)return false;
 const grad=[0,1,2].map(i=>{const e=[0,0,0];e[i]=.05;const q=pr(add(shC,e));return q?(q.z-o0.z)/.05:0}),unitZ=len(grad)||1,eye=mul(grad,-1/unitZ);
 let right=unit(cross(eye,UP));{const q=pr(add(shC,mul(right,.1)));if(q&&q.x<o0.x)right=mul(right,-1)}
 let top=unit(cross(eye,right));if(top[1]<0)top=mul(top,-1);
 const sun=unit(add(add(mul(right,-.5),mul(top,.72)),mul(eye,.6)));
 const lit=n=>{const h=dot(n,sun)*.5+.5;return .60+.45*h*Math.sqrt(h)};
 const at=(p,r=0)=>{const a=pr(p);if(!a)return null;if(!r)return{x:a.x,y:a.y,z:a.z,r:0};const b=pr(add(p,mul(right,r)));return b?{x:a.x,y:a.y,z:a.z,r:Math.hypot(b.x-a.x,b.y-a.y)}:null};
 const q0=at(shC,1);if(!q0)return false;const H=q0.r,near=H>=70,edge=Math.max(.5,H*.0042);
 const jobs=[],job=(z,draw)=>jobs.push({z,draw}),depth=(...p)=>p.reduce((t,v)=>t+(pr(v)?.z??0),0)/p.length;
 ctx.save();ctx.lineJoin='round';ctx.lineCap='round';
 // 관 하나를 지금 경로에 더한다. flat이면 끝을 소매 단처럼 납작하게 닫는다
 function shape(a,b,flat,tilt){
  const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy),ra=a.r,rb=b.r;
  if(d<=Math.abs(ra-rb)+.01){const m=ra>rb?a:b;ctx.moveTo(m.x+m.r,m.y);ctx.arc(m.x,m.y,Math.max(.01,m.r),0,TAU);return}
  const th=Math.atan2(dy,dx),ph=Math.acos(Math.max(-1,Math.min(1,(ra-rb)/d)));
  ctx.moveTo(a.x+ra*Math.cos(th+ph),a.y+ra*Math.sin(th+ph));ctx.arc(a.x,a.y,ra,th+ph,th-ph+TAU);
  if(flat)ctx.ellipse(b.x,b.y,Math.max(.01,rb*tilt),rb,th,-Math.PI/2,Math.PI/2);else ctx.arc(b.x,b.y,rb,th-ph,th+ph);
  ctx.closePath();
 }
 const sx=dot(sun,right),sy=-dot(sun,top),STEPS=near?8:4;
 function ball(p,c,R,col){
  const g=ctx.createRadialGradient(c.x+sx*R*.55,c.y+sy*R*.55,R*.05,c.x,c.y,R*1.08);
  g.addColorStop(0,tone(col,1.04));g.addColorStop(.6,tone(col,.96));g.addColorStop(1,tone(col,.78));return g;
 }
 // 관을 이어 그린다. pts: {p,r,c,flat}. 색은 앞쪽 점의 것. 마디를 한 경로로 합쳐 칠하므로 이음매가 없고,
 // 조금씩 작고 밝은 모양을 빛 쪽으로 겹쳐 둥근 음영을 낸다. fade: 몸통과 만나는 앞쪽을 서서히 나타나게 하는 마디 수
 function chain(pts,shadow=1,fade=0){
  const S=pts.map(q=>at(q.p,q.r));if(S.some(s=>!s))return;
  const tilt=pts.slice(1).map((q,i)=>Math.abs(dot(unit(sub(q.p,pts[i].p)),eye)));
  let fx=null;if(fade){const a=S[0],b=S[fade],d=Math.hypot(b.x-a.x,b.y-a.y),k=Math.max(0,Math.min(1,d/(a.r*1.1)-.25));if(k>0)fx={a,b,k}}
  const paintOf=c=>{if(!fx)return c;const m=/\d+/g,[R,G,B]=c.match(m),g=ctx.createLinearGradient(fx.a.x,fx.a.y,fx.b.x,fx.b.y);g.addColorStop(.12,`rgba(${R},${G},${B},${1-fx.k})`);g.addColorStop(1,`rgb(${R},${G},${B})`);return g};
  const run=(i,j,f)=>{ctx.beginPath();const Q=S.slice(i,j+1).map(f);for(let k=0;k<Q.length-1;k++)shape(Q[k],Q[k+1],pts[i+k].flat,tilt[i+k]);ctx.fill()};
  if(shadow){ctx.fillStyle=paintOf('rgb(20,18,30)');ctx.globalAlpha=.3;run(0,S.length-1,q=>({x:q.x,y:q.y,r:q.r+edge*shadow}));ctx.globalAlpha=1}
  for(let i=0;i<S.length-1;){let j=i+1;while(j<S.length-1&&pts[j].c===pts[i].c)j++;
   for(let k=0;k<STEPS;k++){const t=k/STEPS,o=t*.72;ctx.fillStyle=paintOf(tone(pts[i].c,.77+.28*Math.pow((k+.5)/STEPS,.62)));run(i,j,q=>({x:q.x+sx*q.r*o,y:q.y+sy*q.r*o,r:q.r*(1-t*.86)}))}
   i=j}
 }
 function stroke(P,col,w){const Q=P.map(p=>pr(p));if(Q.some(q=>!q))return;ctx.strokeStyle=col;ctx.lineWidth=Math.max(.5,w*H);ctx.beginPath();Q.forEach((q,i)=>i?ctx.lineTo(q.x,q.y):ctx.moveTo(q.x,q.y));ctx.stroke()}
 function dot2(p,r,col){const s=at(p,r);if(!s)return;ctx.beginPath();ctx.arc(s.x,s.y,Math.max(.4,s.r),0,TAU);ctx.fillStyle=col;ctx.fill()}
 // 관절이 접히는 바깥쪽(무릎뼈·팔꿈치 끝) 방향. 거의 펴졌으면 alt 쪽을 쓴다
 function outer(a,k,b,alt){const ax=unit(sub(b,a)),f=sub(k,mix(a,b,dot(sub(k,a),ax)/(len(sub(b,a))||1))),g=add(f,mul(sub(alt,mul(ax,dot(alt,ax))),.02));return unit(g)}
 // 관절 음영: 접히는 안쪽은 그늘, 바깥쪽은 뼈가 튀어나온 밝은 자리, 아랫마디는 다른 면을 향한 만큼 명암을 달리한다.
 // 팔다리 윤곽 안에만 칠하므로 겉모양은 매끈하게 남는다
 function joint(a,k,b,out,ra,rk,rb,power=1,dark='48,50,66'){
  const A=at(a,ra),K=at(k,rk),B=at(b,rb);if(!A||!K||!B)return;
  const u=unit(sub(k,a)),v=unit(sub(b,k)),flex=Math.min(1,Math.acos(Math.max(-1,Math.min(1,dot(u,v))))/1.3),R=K.r;
  ctx.save();ctx.beginPath();shape(A,K,0,1);shape(K,B,0,1);ctx.clip();
  const glow=(p,rad,c,al)=>{const q=pr(p);if(!q||al<.01)return;const g=ctx.createRadialGradient(q.x,q.y,0,q.x,q.y,rad);g.addColorStop(0,`rgba(${c},${al})`);g.addColorStop(.45,`rgba(${c},${al*.62})`);g.addColorStop(1,`rgba(${c},0)`);ctx.fillStyle=g;ctx.fillRect(q.x-rad,q.y-rad,rad*2,rad*2)};
  // 윗마디와 아랫마디가 향한 면의 밝기 차이
  const face=d=>lit(unit(sub(eye,mul(d,dot(d,eye)*.9)))),df=(face(v)-face(u))*1.5-.10*flex,L=Math.hypot(B.x-K.x,B.y-K.y);
  if(L>R*.4){const x=(B.x-K.x)/L,y=(B.y-K.y)/L,g=ctx.createLinearGradient(K.x-x*R*.35,K.y-y*R*.35,B.x,B.y),c=df<0?dark:'255,255,255',m=Math.min(.24,Math.abs(df))*power;
   g.addColorStop(0,`rgba(${c},0)`);g.addColorStop(Math.min(.5,R*.8/L),`rgba(${c},${m})`);g.addColorStop(1,`rgba(${c},0)`);ctx.fillStyle=g;ctx.beginPath();shape(K,B,0,1);ctx.fill()}
  const inn=mul(out,-1),vis=dot(out,eye);
  glow(add(k,mul(inn,rk*.95)),R*1.5,dark,(.07+.25*flex)*power*(vis>.75?.5:1));
  if(vis>-.45){glow(add(k,add(mul(out,rk*.45),mul(v,rk*.75))),R*.95,dark,(.10+.08*flex)*power);glow(add(k,add(mul(out,rk*.55),mul(u,-rk*.12))),R*.85,'255,255,255',(.14+.16*flex)*power)}
  ctx.restore();
 }
 // 무릎·팔꿈치 중심선. 꺾이는 자리를 조금만 둥글려 관절 위치가 드러나게 한다
 function bend(a,k,b,t){const c=.055,u=t*2;if(u<1-c)return mix(a,k,u);if(u>1+c)return mix(k,b,u-1);const e=(u-1+c)/(2*c);return mix(mix(mix(a,k,1-c),k,e),mix(k,mix(k,b,c),e),e)}

 // ── 다리: 양말·신발 위로 바지가 이어진다
 const under=[];
 for(const s of ['L','R']){
  const h=J['hip'+s],k=J['kn'+s],a=J['an'+s],toe=J['toe'+s],sm=mix(k,a,.52),root=mix(hipC,h,.62);
  // 허벅지는 앞쪽, 종아리는 뒤쪽이 부르고 무릎 위아래는 잘록하다. push: 바깥(무릎 앞)쪽으로 민 거리
  const out=outer(h,k,a,sub(toe,a)),
   PF=[[.02,.062,0],[.10,.061,.002],[.20,.0575,.005],[.31,.051,.005],[.40,.0435,.002],[.455,.0405,.001],[.495,.0420,.005],[.535,.0395,.002],[.585,.0400,-.004],[.65,.0415,-.006],[.71,.0385,-.004],[.76,.0355,-.002]];
  const pants=PF.map(([t,r,o])=>({p:t<.05?add(root,mul(spine,-.012)):add(bend(h,k,a,t),mul(out,o)),r,c:U.pants}));pants[pants.length-2].flat=1;
  under.push(()=>chain(pants.slice(0,4)));
  job(depth(h,k,sm),()=>{
   const f=unit(sub(toe,a)),heel=add(a,add(mul(f,-.022),[0,-.014,0])),ballP=add(mix(a,toe,.62),[0,-.009,0]);
   const sock=[[.70,.034,-.003],[.80,.0310,-.002],[.90,.0245,0],[1,.0225,0]].map(([t,r,o])=>({p:add(bend(h,k,a,t),mul(out,o)),r,c:U.sock}));
   const shoe=()=>chain([{p:heel,r:.0215,c:U.shoe},{p:ballP,r:.0235,c:U.shoe},{p:add(toe,[0,-.003,0]),r:.0165,c:U.shoe}]);
   const low=pr(toe),an=pr(a);if(low&&an&&low.z>an.z+.03*unitZ){shoe();chain(sock)}else{chain(sock);shoe()}
   chain(pants,1,3);
   joint(mix(h,k,.45),k,mix(k,a,.52),out,.056,.043,.036);
   if(U.sideStripe){const lat=unit(sub(J.hipL,J.hipR)),d=s==='L'?1:-1;if(dot(lat,eye)*d>-.25)stroke(PF.slice(1).map(([t,q,o])=>add(add(bend(h,k,a,t),mul(out,o)),mul(lat,d*q*.93))),U.sideStripe,.0085)}
   if(gear&&!opt.back&&!opt.plateUmp){const guard=[{p:add(k,mul(eye,.028)),r:.051,c:'#3a5063'},{p:add(mix(k,a,.22),mul(eye,.023)),r:.043,c:'#304558'},{p:add(mix(k,a,.60),mul(eye,.015)),r:.036,c:'#304558'},{p:add(mix(k,a,.88),mul(eye,.012)),r:.028,c:'#304558'}];chain(guard);for(const q of [guard[1],guard[2]])stroke([add(q.p,mul(right,-q.r*.92)),add(q.p,mul(right,q.r*.92))],'#668095',.006);}

  });
 }

 // ── 몸통: 골반에서 목 밑까지 타원 단면을 촘촘히 이어 허리와 가슴 곡선을 만든다
 const lat0=unit(sub(J.hipL,J.hipR)),lat1=unit(sub(J.shL,J.shR)),ring=[];
 //      높이   좌우    앞뒤
 const PR=[[-.16,.066,.056],[-.06,.088,.071],[.05,.093,.073],[.13,.090,.070],[.17,.092,.072],[.30,.089,.069],[.46,.092,.070],[.62,.105,.077],[.78,.116,.082],[.90,.114,.076],[1,.096,.062],[1.07,.064,.047],[1.12,.042,.038]];
 for(const [t,rx,rz] of PR){
  const l=unit(sub(mix(lat0,lat1,smooth(t)),mul(spine,dot(mix(lat0,lat1,smooth(t)),spine)))),f=cross(l,spine),c=add(hipC,mul(sub(shC,hipC),t));
  ring.push({t,c,l,f,rx,rz,pt:(a,k=1)=>add(c,add(mul(l,Math.cos(a)*rx*k),mul(f,Math.sin(a)*rz*k))),n:a=>unit(add(mul(l,Math.cos(a)/rx),mul(f,Math.sin(a)/rz)))});
 }
 const N=near?22:14,torsoZ=depth(hipC,shC);
 job(torsoZ,()=>{
  const scr=ring.map(r=>seqN(N,i=>{const q=pr(r.pt(i/N*TAU));return q&&[q.x,q.y]}));if(scr.some(r=>r.some(p=>!p)))return;
  const path=(i,P=hull(scr[i].concat(scr[i+1])))=>{ctx.beginPath();P.forEach((p,k)=>k?ctx.lineTo(p[0],p[1]):ctx.moveTo(p[0],p[1]));ctx.closePath()};
  const col=i=>i<3?U.pants:i===3?U.belt:U.jersey;
  ctx.strokeStyle='rgba(20,18,30,.30)';ctx.lineWidth=edge*2;for(let i=1;i<ring.length-1;i++){path(i);ctx.stroke()}
  for(let i=0;i<ring.length-1;i++){
   const r=ring[i],m=ring[i+1],a=pr(r.c),b=pr(m.c);let ux=b.x-a.x,uy=b.y-a.y;const d=Math.hypot(ux,uy);
   if(d<1e-3){const s=pr(add(r.c,mul(spine,.1)));ux=s.x-a.x;uy=s.y-a.y}const e=Math.hypot(ux,uy)||1,nx=-uy/e,ny=ux/e,L=[];
   for(let k=0;k<24;k++){const t=k/24*TAU,n=r.n(t);if(dot(n,eye)<-.02)continue;const q=pr(r.pt(t));L.push([(q.x-a.x)*nx+(q.y-a.y)*ny,lit(n)])}
   if(L.length<2)continue;L.sort((x,y)=>x[0]-y[0]);const x0=L[0][0],x1=L[L.length-1][0],w=Math.max(.5,x1-x0),g=ctx.createLinearGradient(a.x+nx*x0,a.y+ny*x0,a.x+nx*(x0+w),a.y+ny*(x0+w));
   for(const [x,k] of L)g.addColorStop(Math.min(1,Math.max(0,(x-x0)/w)),tone(col(i),k));
   path(i);ctx.fillStyle=g;ctx.fill();ctx.strokeStyle=g;ctx.lineWidth=.6;ctx.stroke();
  }
  const seam=(ang,from,to,c,w,k=1.005)=>{let run=[];for(let i=from;i<=to;i++){const r=ring[i];if(dot(r.n(ang),eye)>.04)run.push(r.pt(ang,k));else{if(run.length>1)stroke(run,c,w);run=[]}}if(run.length>1)stroke(run,c,w)};
  if(U.pin&&near){ctx.globalAlpha=.75;for(let i=0;i<20;i++)seam(i/20*TAU+.08,4,10,U.pin,.0036);ctx.globalAlpha=1}
  if(!gear||opt.back){seam(opt.frontAngle??Math.PI/2,4,11,U.trim,.0085)}
  if(near){const a=opt.frontAngle??Math.PI/2,r=ring[3];if(dot(r.n(a),eye)>.1)stroke([mix(r.pt(a-.13,1.03),ring[4].pt(a-.13,1.03),.5),mix(r.pt(a+.13,1.03),ring[4].pt(a+.13,1.03),.5)],'#b9b9b4',.011)}
  if(gear){   // 포수 보호대
   const mid=opt.frontAngle??Math.PI/2;
   if(!opt.back){const rows=[4,5,6,7,8,9,10],W=[.8,.95,1.05,1.1,1.05,.95,.7],P=[...rows.map((i,k)=>ring[i].pt(mid-W[k],1.12)),...rows.map((i,k)=>ring[i].pt(mid+W[k],1.12)).reverse()].map(p=>pr(p));
    ctx.beginPath();P.forEach((q,i)=>i?ctx.lineTo(q.x,q.y):ctx.moveTo(q.x,q.y));ctx.closePath();const a=pr(ring[7].pt(mid-1.1,1.1)),b=pr(ring[7].pt(mid+1.1,1.1)),g=ctx.createLinearGradient(a.x,a.y,b.x,b.y);const pad=opt.plateUmp?'#33373d':'#456078';g.addColorStop(0,tone(pad,.76));g.addColorStop(.45,pad);g.addColorStop(1,tone(pad,.72));ctx.fillStyle=g;ctx.fill();ctx.strokeStyle='#22303c';ctx.lineWidth=Math.max(.6,H*.006);ctx.stroke();
    for(const d of [-.6,-.2,.2,.6])seam(mid+d,4,9,'#2a3b49',.0055,1.13);
    for(const i of [5,6,7,8,9]){const r=ring[i],a=W[i-4]*.9;stroke(seqN(11,j=>r.pt(mid-a+2*a*j/10,1.14)),opt.plateUmp?'#53555b':'#8297a8',.005);}
    for(const d of [-1,1]){const r=ring[9],q=r.pt(mid+d*.88,1.16),v=at(q,.028);if(v){ctx.fillStyle=opt.plateUmp?'#282b31':'#344c62';ctx.beginPath();ctx.ellipse(v.x,v.y,v.r,v.r*1.36,d*.22,0,TAU);ctx.fill();}}

   }else{const A=[ring[9].pt(mid+Math.PI-.9,1.03),ring[6].pt(mid+Math.PI+.75,1.03)],B=[ring[9].pt(mid+Math.PI+.9,1.03),ring[6].pt(mid+Math.PI-.75,1.03)];stroke(A,'#2a3b49',.016);stroke(B,'#2a3b49',.016)}
  }
 });

 // ── 팔
 for(const s of ['L','R']){
  const sh=J['sh'+s],el=J['el'+s],ha=J['ha'+s],inner=opt.batter?U.trim:skin,cut=mix(sh,el,.60);
  const sl=gear?(U.sleeve||U.trim||U.jersey):U.jersey;
  const sleeve=[{p:add(mix(shC,sh,.40),mul(spine,-.030)),r:.052,c:sl},{p:add(mix(shC,sh,.70),mul(spine,-.014)),r:.0495,c:sl},{p:add(mix(shC,sh,.96),mul(spine,-.004)),r:.0475,c:sl},{p:mix(sh,el,.18),r:.0455,c:sl},{p:mix(sh,el,.38),r:.0435,c:sl,flat:1},{p:cut,r:.042,c:sl}];
  under.push(()=>chain(sleeve.slice(0,4)));
  const tip=outer(sh,el,ha,mul(eye,-1)),zu=depth(sh,el)-.004*unitZ,zf=depth(el,ha)-.006*unitZ,elbow=()=>joint(mix(sh,el,.62),el,mix(el,ha,.6),tip,.034,.0285,.029,.7,'120,58,34');
  job(zu,()=>{
   chain([{p:mix(sh,el,.5),r:.0340,c:inner},{p:mix(sh,el,.72),r:.0320,c:inner},{p:mix(sh,el,.90),r:.0275,c:inner},{p:add(el,mul(tip,.003)),r:.0275,c:inner}],.8);
   chain(sleeve,1,gear?0:3);
   if(U.cuff&&near)chain([{p:mix(sh,el,.545),r:.0422,c:U.cuff,flat:1},{p:mix(sh,el,.605),r:.042,c:U.cuff}],0);
   if(zf>zu)elbow();
  });
  const wr=mix(el,ha,.9),d=unit(sub(ha,el)),mitt=opt.glove===s;
  job(zf,()=>{
   if(opt.batter)chain([{p:mix(sh,el,.90),r:.0280,c:inner},{p:add(el,mul(tip,.003)),r:.0282,c:inner,flat:1},{p:mix(el,ha,.13),r:.0285,c:inner}],0);
   chain([{p:opt.batter?mix(el,ha,.08):add(el,mul(tip,.003)),r:.0272,c:skin},{p:mix(el,ha,.12),r:.0272,c:skin},{p:add(mix(el,ha,.32),mul(tip,.002)),r:.0315,c:skin},{p:mix(el,ha,.60),r:.0250,c:skin},{p:wr,r:.0190,c:skin}],.8,opt.batter?0:1);
   if(zf<=zu)elbow();
  });
  if(gear&&s===gear){job(depth(ha)+(opt.back?.1:-.16)*unitZ,()=>{   // 포수 미트: 공이 들어오는 자리는 손 관절과 같은 화면 위치다
    const c=add(ha,mul(eye,opt.back?0:.05));chain([{p:add(c,add(mul(right,-.012),mul(top,-.018))),r:.062,c:'#845631'},{p:add(c,mul(top,.012)),r:.066,c:'#845631'}]);
    if(!opt.back){const m=at(c,.047);if(m){const g=ctx.createRadialGradient(m.x,m.y,m.r*.1,m.x,m.y,m.r);g.addColorStop(0,'#3c2616');g.addColorStop(1,'#6a4627');ctx.fillStyle=g;ctx.beginPath();ctx.arc(m.x,m.y,m.r,0,TAU);ctx.fill();ctx.strokeStyle='#bc8c57';ctx.lineWidth=Math.max(.7,H*.007);ctx.stroke();if(near){for(let i=0;i<12;i++){const a=i*TAU/12;ribbon(m,a)}function ribbon(m,a){ctx.beginPath();ctx.moveTo(m.x+Math.cos(a)*m.r*.91,m.y+Math.sin(a)*m.r*.91);ctx.lineTo(m.x+Math.cos(a+.08)*m.r*1.10,m.y+Math.sin(a+.08)*m.r*1.10);ctx.stroke()}}}}});continue}
  if(mitt)job(depth(ha)-.03*unitZ,()=>{
   // 글러브: 손가락 넷·엄지·포켓·그물을 손목 방향 기준의 3차원 좌표로 놓는다(d 손끝, w 엄지, n 손바닥)
   const c=U.glove,f=ring[8].f,ref=add(UP,mul(f,.45)),w=unit(sub(ref,mul(d,dot(ref,d)))),chi=dot(cross(f,UP),sub(J.shR,J.shL))<0?-1:1,n=mul(cross(d,w),(s==='L'?1:-1)*chi);
   const q=(a,b,k)=>add(ha,add(mul(d,a),add(mul(w,b),mul(n,k)))),open=dot(n,eye),dk='#5f3d20',lt='#c4935c';
   const F=[0,1,2,3].map(i=>[q(.022,-.031+.020*i,-.004),q(.064,-.044+.0275*i,-.008),q([.092,.103,.106,.100][i],-.043+.0265*i,.020)]),T=[q(.004,.032,.002),q(.040,.069,.002),q(.080,.074,.024)];
   const finger=(P,r)=>chain([{p:P[0],r:r[0],c},{p:P[1],r:r[1],c},{p:P[2],r:r[2],c}],near?.55:.35),fingers=()=>{for(const i of (dot(w,eye)>0?[0,1,2,3]:[3,2,1,0]))finger(F[i],[.0165,.0158,.0128])};
   const web=()=>{const A=[mix(F[3][0],F[3][1],.7),F[3][1],F[3][2]],B=[mix(T[0],T[1],.6),T[1],T[2]],P=[A[0],A[1],A[2],B[2],B[1],B[0]].map(p=>pr(p));if(P.some(p=>!p))return;
    ctx.beginPath();P.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath();ctx.fillStyle=tone(c,open>0?.55:.74);ctx.fill();if(near){for(const t of [.25,.6,.95])stroke([mix(A[1],A[2],t),mix(B[1],B[2],t)],lt,.0052);stroke([mix(A[1],B[1],.5),mix(A[2],B[2],.5)],lt,.0045)}};
   const palm=()=>chain([{p:q(-.008,.002,0),r:.031,c},{p:q(.022,.004,-.004),r:.0385,c},{p:q(.040,.006,-.004),r:.036,c}],.7);
   if(open>0){web();fingers();palm();finger(T,[.0205,.0180,.0135]);
    // 포켓: 바깥은 밝은 가죽 테두리, 안으로 갈수록 어둡다
    const m=pr(q(.044,.012,.030)),O=(k,h)=>seqN(22,i=>pr(q(.043+.040*k*Math.cos(i/22*TAU),.011+.043*k*Math.sin(i/22*TAU),h)));
    const fill=(P,z)=>{if(P.some(p=>!p))return 0;ctx.beginPath();P.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath();ctx.fillStyle=z;ctx.fill();return 1};
    if(open>.12&&m){const R=H*.045,g=ctx.createRadialGradient(m.x-R*.2,m.y-R*.3,R*.08,m.x,m.y,R);g.addColorStop(0,'#2f1c0e');g.addColorStop(.55,'#4e3018');g.addColorStop(1,'#7b4f2a');if(fill(O(1,.030),g)&&near){ctx.strokeStyle=lt;ctx.lineWidth=Math.max(.6,H*.0048);ctx.stroke()}}
   }else{finger(T,[.0205,.0180,.0135]);web();palm();fingers();
    if(near){for(let i=0;i<3;i++)stroke([mix(F[i][0],F[i+1][0],.5),mix(F[i][1],F[i+1][1],.5)].map(p=>add(p,mul(n,-.013))),'rgba(40,22,8,.55)',.0042);stroke([F[0][1],F[1][1],F[2][1],F[3][1]].map((p,i)=>add(mix(p,F[i][2],.35),mul(n,-.013))),lt,.0036)}}
   chain([{p:q(-.030,0,0),r:.0245,c:dk,flat:1},{p:q(-.016,0,0),r:.0275,c:dk}],.6);
  });
  else job(depth(ha)-(opt.batter?.030:.012)*unitZ,()=>chain([{p:wr,r:.0215,c:opt.batter?'#f2f2f2':skin},{p:add(ha,mul(d,.006)),r:.0255,c:opt.batter?'#f2f2f2':skin}],.8,opt.batter?0:1));
 }

 // ── 머리: 턱으로 갈수록 좁아지는 타원체 위에 머리카락·모자를 같은 식으로 얹는다
 {
  const big=opt.batter||opt.helmet,hr=big?.0675:.0625,hd=add(mix(J.neck,J.head,.56),[0,big?.004:0,0]);   // 헬멧 쓴 선수는 넓은 어깨에 맞춰 머리를 조금 키운다
 const fz=opt.face||(opt.batter?[0,0,1]:gaze(ring[8].f));
  const hx=unit(cross(UP,fz)),fs=opt.hand==='L'?-1:1,facing=dot(fz,eye);
  const dir=(la,az)=>add([0,Math.sin(la),0],mul(add(mul(fz,Math.cos(az)),mul(hx,Math.sin(az))),Math.cos(la)));
  const surf=(la,az,k=1)=>{const n=dir(la,az),w=(1-.20*Math.max(0,-n[1])**1.4)*.95*k*hr;return add(hd,[n[0]*w,n[1]*hr*1.16*k,n[2]*w])};
  const dome=c=>(la,az,k)=>{const n=dir(la,az);return add(c,mul(n,hr*k))};
  // 앞을 향한 조각만 한 길로 합쳐 칠한다. 가장자리가 촘촘해 곡선으로 보인다
  function skinPatch(fn,la0,la1,az0,az1,k,col,nl=9,na=18,wob){
   const P=[];for(let r=0;r<=nl;r++)P.push(seqN(na+1,i=>{let la=lin(la0,la1,r/nl)*RAD,az=lin(az0,az1,i/na)*RAD;if(wob)[la,az]=wob(la,az,r/nl,i/na);const q=pr(fn(la,az,k));return q&&{x:q.x,y:q.y,v:dot(dir(la,az),eye)}}));
   ctx.beginPath();let any=0;
   for(let r=0;r<nl;r++)for(let i=0;i<na;i++){const a=P[r][i],b=P[r][i+1],c=P[r+1][i+1],d=P[r+1][i];if(!a||!b||!c||!d||Math.max(a.v,b.v,c.v,d.v)<=0)continue;any=1;
    const ar=(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x)+(c.x-a.x)*(d.y-a.y)-(c.y-a.y)*(d.x-a.x);const q=ar>0?[a,b,c,d]:[d,c,b,a];ctx.moveTo(q[0].x,q[0].y);for(let m=1;m<4;m++)ctx.lineTo(q[m].x,q[m].y);ctx.closePath()}
   if(!any)return;const c=at(hd,hr*k);if(!c)return;const f=ball(hd,c,c.r*1.08,col);ctx.fillStyle=f;ctx.fill();ctx.strokeStyle=f;ctx.lineWidth=.7;ctx.stroke();
  }
  const spot=(la,az,dl,da,k,col)=>{la*=RAD;az*=RAD;if(dot(dir(la,az),eye)<.06)return;const P=seqN(14,i=>pr(surf(la+dl*RAD*Math.sin(i/14*TAU),az+da*RAD*Math.cos(i/14*TAU),k)));if(P.some(p=>!p))return;ctx.beginPath();P.forEach((q,i)=>i?ctx.lineTo(q.x,q.y):ctx.moveTo(q.x,q.y));ctx.closePath();ctx.fillStyle=col;ctx.fill()};
  const helmet=opt.batter||opt.helmet,hair=LK?LK.hair:'#211b17',shaved=LK?.style==='shaved',capC=add(hd,[0,helmet?.010:.016,0]),capR=helmet?1.17:1.07,rim=helmet?0:6,brimC=U.brim||U.cap;
  const brim=()=>{const a=rim*RAD,P=[],B=[];for(let i=0;i<=16;i++){const az=lin(-68,68,i/16)*RAD,n=dir(0,az),e=Math.cos(az*1.28);P.push(add(add(capC,mul(n,hr*capR*.97)),[0,hr*capR*Math.sin(a),0]));B.push(add(add(capC,mul(n,hr*capR*.97+(helmet?.038:.060)*Math.max(0,e))),[0,hr*capR*Math.sin(a)-.010*Math.max(0,e),0]))}
   const Q=P.concat(B.reverse()).map(p=>pr(p));if(Q.some(q=>!q))return;const c=at(capC,hr);ctx.beginPath();Q.forEach((q,i)=>i?ctx.lineTo(q.x,q.y):ctx.moveTo(q.x,q.y));ctx.closePath();ctx.fillStyle=tone(brimC,top[1]*0+(eye[1]>-.02?.9:.62));ctx.fill();ctx.strokeStyle=tone(brimC,.72);ctx.lineWidth=Math.max(.8,H*.0075);ctx.stroke()};
  const drape=()=>{if(!LK||shaved||!LK.len||LK.len==='short')return;const L=LK.len==='long'?.105:LK.style==='curly'?.045:.050,b=mul(fz,-.030);
   chain([{p:add(hd,add(b,[0,-.012,0])),r:.047,c:hair},{p:add(hd,add(mul(b,1.35),[0,-.03-L*.55,0])),r:LK.style==='curly'?.044:.040,c:hair},{p:add(hd,add(mul(b,1.45),[0,-.035-L,0])),r:.026,c:hair}],.7)};
  job(depth(hd)-.02*unitZ,()=>{
   const neckBase=add(shC,mul(spine,.030));if(facing>.15)drape();
   chain([{p:neckBase,r:.0345,c:LK?.skinD||skin},{p:J.neck,r:.0315,c:LK?.skinD||skin},{p:mix(J.neck,hd,.55),r:.0315,c:LK?.skinD||skin}],.6);
   if(facing<-.12)brim();
   {const c=at(hd,hr);if(c){ctx.fillStyle='rgba(20,18,30,.28)';ctx.beginPath();ctx.ellipse(c.x,c.y,c.r*.95+edge,c.r*1.16+edge,0,0,TAU);ctx.fill()}}
   skinPatch(surf,-88,88,0,360,1,skin,14,26);
   for(const e of [-1,1])if(!(helmet&&e===fs))spot(-9,e*94,13,9,1.05,tone(skin,.86));
   if(facing>-.35){dot2(add(hd,add(mul(fz,hr*.985),[0,-.007,0])),.0085,tone(skin,.97));
    if(H>=46)for(const e of[-1,1]){spot(-3,e*23,6.5,6,1.01,'#2a2420');if(near)spot(7,e*24,2.2,10,1.02,tone(hair,.9))}
    if(near&&(!LK?.beard||LK.beard==='none'))spot(-31,0,1.6,13,1.01,tone(skin,.68))}
   if(!shaved&&!gear)skinPatch(surf,-46,20,100,260,1.045,hair,8,16);
   if(LK?.beard&&LK.beard!=='none'){
    const D={mustache:[[-27,-17],[-31,31]],stubble:[[-80,-24],[-84,84]],short:[[-80,-26],[-86,86]],full:[[-84,-17],[-100,100]],goatee:[[-80,-42],[-30,30]]},c=LK.beard==='stubble'?LK.beardC:(LK.chin||hair);
    for(const [l,z] of LK.beard==='goatee'?[D.mustache,D.goatee]:[D[LK.beard]||D.stubble]){const lip=l===D.mustache[0];
     skinPatch(surf,l[0],l[1],z[0],z[1],1.03,c,6,16,lip?(la,az,v,h)=>[la-(2*h-1)**2*5*RAD,az]:(la,az,v,h)=>[la-(LK.beard==='full'?0:v*12*RAD*Math.exp(-(((h-.5)*5)**2))),az]);}
    if(LK.beard==='full'||LK.beard==='short')spot(-33,0,2,10,1.045,'#9c5f52');
   }
   if(LK?.glasses&&facing>-.1)for(const e of [-1,1]){const P=seqN(13,i=>surf((5+9*Math.sin(i/12*TAU))*RAD,(e*25+14*Math.cos(i/12*TAU))*RAD,1.1));if(dot(dir(0,e*25*RAD),eye)>.05)stroke(P,LK.glasses,.007);if(e>0&&facing>.2)stroke([surf(6*RAD,-11*RAD,1.12),surf(6*RAD,11*RAD,1.12)],LK.glasses,.007)}
   if(facing<=.15)drape();
   if(gear&&!opt.back){   // 포수 마스크
    skinPatch(dome(capC),-30,88,0,360,1.2,U.cap,12,24);const m=[];for(let i=0;i<20;i++){const t=i/20*TAU;m.push(add(add(hd,mul(fz,.052)),add(mul(hx,Math.cos(t)*.052),[0,-.012+Math.sin(t)*.060,0])))}
    const Q=m.map(p=>pr(p));ctx.beginPath();Q.forEach((q,i)=>i?ctx.lineTo(q.x,q.y):ctx.moveTo(q.x,q.y));ctx.closePath();ctx.fillStyle='#262d33';ctx.fill();ctx.strokeStyle='#8b979d';ctx.lineWidth=Math.max(.8,H*.009);ctx.stroke();
    const bar=(a,b)=>stroke([a,b].map(([x,y])=>add(add(hd,mul(fz,.062)),add(mul(hx,x),[0,y,0]))),'#a5b0b5',.0062);for(const y of [.022,-.008,-.040])bar([-.045,y],[.045,y]);for(const x of [-.022,.022])bar([x,-.062],[x,.040]);
    return}
   skinPatch(dome(capC),gear?-34:rim,88,0,360,gear?1.2:capR,U.cap,10,26);
   if(near&&!gear)for(const a of [0,60,120])stroke(seqN(9,i=>add(capC,mul(dir(lin(rim+6,90,i/8)*RAD,(a+(facing<0?180:0)+30)*RAD),hr*capR*1.003))).filter(p=>dot(sub(p,capC),eye)>.004),tone(U.cap,.78),.0028);
   if(helmet){const e=fs*88,keep=dot(dir(-20*RAD,e*RAD),eye);if(keep>-.05){const P=seqN(20,i=>{const t=i/20*TAU,q=Math.sin(t);return pr(add(capC,mul(dir((-26+24*q)*RAD,(e+(q<0?21:25)*Math.cos(t))*RAD),hr*capR*1.02)))});if(P.every(Boolean)){ctx.beginPath();P.forEach((q,i)=>i?ctx.lineTo(q.x,q.y):ctx.moveTo(q.x,q.y));ctx.closePath();const c=at(capC,hr*capR);ctx.fillStyle=ball(capC,c,c.r*1.2,U.cap);ctx.fill()}
     if(near)spot(-14,e,6,6,1.2,tone(U.cap,.55))}
    const g=at(add(capC,add(mul(sun,hr*.9),mul(eye,hr*.5))),.016);if(g&&near){ctx.fillStyle='rgba(255,255,255,.22)';ctx.beginPath();ctx.ellipse(g.x,g.y,g.r,g.r*.6,-.5,0,TAU);ctx.fill()}}
   if(facing>=-.12&&!gear)brim();
  });
 }

 // ── 배트: 손잡이에서 배럴까지 굵기가 부드럽게 늘어난다
 if(J.batK){
  const d=unit(sub(J.batT,J.batK)),P=t=>add(J.batK,mul(d,t*.47)),w='#c5935a',prof=t=>t<.42?.0098+.002*t:lin(.0106,.0235,smooth((t-.42)/.42));
  for(const [a,b,n] of [[0,.36,3],[.36,.68,4],[.68,1,3]])job(depth(P(a),P(b)),()=>{if(a===0)chain([{p:P(-.012),r:.0165,c:w},{p:P(.012),r:.0145,c:w}]);
   chain(seqN(n+1,i=>{const t=lin(a,b,i/n);return{p:P(t),r:t>.985?.021:prof(t),c:t<.33&&near?'#4a3524':w}}),0)});
 }
 for(const d of under)d();
 jobs.sort((a,b)=>b.z-a.z);for(const j of jobs)j.draw();
 ctx.restore();return true;
}
function seqN(n,f){const o=[];for(let i=0;i<n;i++)o.push(f(i));return o}
// 포수: 2.5D 관절을 입체로 옮겨 같은 방식으로 그린다. back이면 카메라가 뒤에 있으므로 좌우와 깊이를 뒤집는다.
function paint(ctx,x,y,h,J,U,face=1,look=null,back=false){
 const mesh=geometry(J,U,face,look);if(!mesh)return false;
 const g=mesh.anchors,sx=back?-1:1,swap=g.haG[0]<g.haT[0],A=swap?'G':'T',B=swap?'T':'G',P={};
 for(const [s,k,d] of [['L',B,1],['R',A,-1]]){
  const f=g['ft'+k];P['hip'+s]=add(g.hip,[d*.072,0,0]);P['kn'+s]=add(g['kn'+k],[0,0,.075]);P['an'+s]=add(f,[0,.034,-.02]);P['toe'+s]=add(f,[d*.026,.018,.068]);
  P['sh'+s]=g['sh'+k];P['el'+s]=g['el'+k];P['ha'+s]=g['ha'+k];
 }
 P.neck=g.neck||add(mean(P.shL,P.shR),[0,.022,.008]);P.head=add(g.head,mul(sub(g.head,P.neck),.55));
 ctx.fillStyle='rgba(8,15,19,.25)';ctx.beginPath();ctx.ellipse(x+h*sx*(g.ftT[0]+g.ftG[0])/2,y,h*.24,Math.max(1,h*.032),0,0,7);ctx.fill();
 return figure(ctx,P,p=>({x:x+h*sx*p[0],y:y-h*p[1],z:-sx*p[2]}),{U:{...U,shoe:'#1b2228',belt:'#1d1d1d',jersey:U.jersey||'#f4efdc',pants:U.pants||'#e6e2dd',cap:U.cap||U.trim||'#242f39',sock:U.sock||U.cap||'#242f39',trim:U.trim||'#1d3557'},
  look:look?.verifiedSkin?look:{skin:'#dca585',skinD:'#c88d6e',hair:look?.hair||'#231c18',beard:'none',len:'short'},gear:swap?'R':'L',back,face:[0,0,1],hand:'R'});
}
root.CloseMesh=Object.freeze({MIN_CATCH,MIN_PITCH,MIN_BAT,geometry,paint,figure,gaze,faceLight,tone});
})(globalThis);
