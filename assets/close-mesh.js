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
// back: the camera is behind the player, so mirror the screen x axis and reverse the depth order.
function paint(ctx,x,y,h,J,U,face=1,look=null,back=false){
 const mesh=geometry(J,U,face,look);if(!mesh)return false;
 const sx=back?-1:1,at=q=>[x+h*sx*q[0],y-h*q[1]];
 ctx.save();ctx.lineJoin='round';ctx.lineCap='round';
 const g=mesh.anchors;
 ctx.fillStyle='rgba(8,15,19,.25)';ctx.beginPath();ctx.ellipse(x+h*sx*(g.ftT[0]+g.ftG[0])/2,y,h*.24,Math.max(1,h*.032),0,0,7);ctx.fill();
 const jobs=[...mesh.faces,...mesh.detail].sort((a,b)=>(a.z-b.z)*sx);
 for(const j of jobs){
  ctx.beginPath();j.v.forEach((v,i)=>i?ctx.lineTo(...at(v)):ctx.moveTo(...at(v)));
  if(j.v.length>2){const c=tone(j.col,j.k);ctx.closePath();ctx.fillStyle=c;ctx.fill();ctx.strokeStyle=c;ctx.lineWidth=Math.max(.27,h*.004);ctx.stroke()}
  else {ctx.strokeStyle=j.col;ctx.lineWidth=Math.max(.64,h*.0105);ctx.stroke()}
 }
 ctx.restore();return true;
}
root.CloseMesh=Object.freeze({MIN_CATCH,MIN_PITCH,MIN_BAT,geometry,paint,faceLight,tone});
})(globalThis);
