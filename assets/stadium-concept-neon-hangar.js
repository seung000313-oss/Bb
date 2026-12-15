/* Original fictional arena. No third-party logos, campaign imagery or real venue measurements. */
(function(root){
'use strict';
const id='neon-hangar', A=root.NineParkArchitecture;
const formats={
 dock:{label:'육각 도킹베이',mx:[[-95*Math.SQRT1_2,95*Math.SQRT1_2],[-62,86],[-46,106],[-25,120],[0,120],[25,120],[46,106],[62,86],[95*Math.SQRT1_2,95*Math.SQRT1_2]]},
 hangar:{label:'비대칭 격납고',mx:[[-95*Math.SQRT1_2,95*Math.SQRT1_2],[-65,106],[-54,126],[-31,125],[0,120],[23,109],[39,91],[61,88],[95*Math.SQRT1_2,95*Math.SQRT1_2]]},
 airlock:{label:'2단 에어록',mx:[[-95*Math.SQRT1_2,95*Math.SQRT1_2],[-48,81],[-50,98],[-25,101],[-27,120],[0,120],[27,120],[25,101],[50,98],[48,81],[95*Math.SQRT1_2,95*Math.SQRT1_2]]}
};
const toA=([x,z])=>Math.atan2(x,z)*180/Math.PI;
function curve(a){
 const blend=(x,y,t)=>[x[0]+(y[0]-x[0])*t,x[1]+(y[1]-x[1])*t];
 const out=[a[0]];
 for(let i=1;i<a.length-1;i++){
  const p=a[i],q=blend(p,a[i-1],.46),r=blend(p,a[i+1],.46);
  if(!p[0]){out.push(p);continue;}
  for(let j=0;j<=7;j++){const t=j/7;out.push(blend(blend(q,p,t),blend(p,r,t),t));}
 }
 out.push(a.at(-1));return out;
}
const smoothFence=curve(formats.airlock.mx);

const anglePoints = k=>formats[k].mx.map((v,i,a)=>i===0?-45:i===a.length-1?45:toA(v));
const builds=['airlock'].map(k=>({id,variant:k,name:'우주정거장',city:'가상 구장',shape:'poly',unit:'m',
 knots:(k==='airlock'?smoothFence:formats[k].mx).map((v,i,a)=>[i===0?-45:i===a.length-1?45:toA(v),i===0||i===a.length-1?95:Math.hypot(...v),4]),labels:[-45,0,45],
 feat:'좌·중·우 95·120·95 m · 펜스 4 m',
 th:{sky:'dome',roof:'#10151c',seats:['#3b4852','#343c47','#222a34'],dots:'mix',fence:'#1d3036',pad:'#a5f5f1',pole:'#d076ff',board:'center',bg:[],special:[]}}));
const stadium=builds[0], has=k=>builds.some(v=>v.id===k);
const panels=k=>{const a=anglePoints(k);return a.slice(0,-1).map((x,i)=>[x,a[i+1]]);};
A.add(Object.fromEntries(builds.map(p=>[p.id,{
 material:'steel',seat:'#3d424f',ribbon:'#55616f',horizon:['#101b27','#171d27'],
 bowl:[[-83,-57,2,15,4.1,'#45525e'],[-57,-39,1,13,4.2],[-36,-19,1,10,3.4],[-17,-10,1,8,3],[-8,8,0,10,3],[9,19,1,9,3.3],[23,41,1,12,3.9],[42,61,2,13,4.4],[61,83,2,14,4.6]],
 boards:[{a0:0,w:51,h:17,y:16,o:23,kind:'video',col:'#23333d',title:'우주정거장'}],
 wall:[['seams',-44,44,'#43636f']]
}])));
const CYAN='#68d9df',PINK='#c964a6',COLD='#869eac';
function draw(phase,{P,bnd,fence,wallH,poly,line,pt,ctx,w,variant}){
 const ultra=root.NINE_STATION_BLACK!==false;
 const lineN=(a,b,n,f)=>Array.from({length:n+1},(_,i)=>f(a+(b-a)*i/n));
 const slab=(x0,x1,z,h0,h1,c)=>poly([[x0,h0,z],[x1,h0,z],[x1,h1,z],[x0,h1,z]],c);
 if(phase==='back'){
  // Straight warehouse end wall, segmented shutter bays and upper mezzanines.
  slab(-156,156,159,0,48,'#171e2a');
  // Dark viewing apertures look out from a fictional station; no branded imagery.
  for(const k of [-1,1]){
   const x=k*82;
   slab(x-20,x+20,157,36,44,'#111625');
   line([[x-20,36,156.8],[x+20,36,156.8]],k<0?'#6b8d9f':'#8b6999',1.3);
   for(let i=0;i<12;i++){
    const X=x-19+(i*27%36),Y=36.7+(i*17%61)*.105;
    if(i%3!==1){const q=pt([X,Y,156.5]);if(q&&q.k>.35){ctx.fillStyle=i%2?'#c0cedc':'#8299c8';ctx.fillRect(q.x,q.y,1,1)}}
   }
  }
  for(let x=-150,i=0;x<150;x+=15,i++){
   slab(x,x+13,158,0,11,i%2?'#33414b':'#2e3b46');
   slab(x,x+13,157.8,11,18,'#53616a');
   slab(x+.6,x+12.4,157.6,21,31,i%3===0?'#36444e':'#2a3540');
   for(let y=2;y<10.8;y+=1.05)line([[x, y,157.55],[x+13,y,157.55]],'#52626b',.62);
   for(let y=23;y<30;y+=2)line([[x+1,y,157.48],[x+12,y,157.48]],'#596872',.65);
   slab(x+13,x+15.6,157.2,0,49,'#667782');
   if(i%4===0)line([[x+.5,18.1,156],[x+7.0,18.1,156]],i%8===0?CYAN:PINK,2.25);
  }
  for(const y of [15.6,34.7]){
   poly([[-155,y,155],[155,y,155],[155,y+1.1,154],[-155,y+1.1,154]],'#16242f');
   line([[-155,y+1.75,154],[155,y+1.75,154]],'#7b8b94',1.6);
  }
  // Side work bays and joists recede in perspective. Light strips sit on steel, not on the field.
  for(const side of [-1,1]){
   const col=side<0?CYAN:PINK;
   for(let z=39;z<155;z+=12){
    const a=side*79,b=side*82;
    poly([[a,6,z],[a,6,z+10],[a,31,z+10],[a,31,z]],'#263743');
    poly([[b,1,z],[b,1,z+1.8],[b,38,z+1.8],[b,38,z]],'#536573');
    line([[a,14,z],[a,30,z+10],[a,14,z+10]],'#51616d',1.0);
    if(z%24===15)line([[a,30,z+2],[a,30,z+8]],col,2.1);
   }
  }
 }
 if(phase==='roof'){
  const span=117, roof=(x,z)=>[x,45+11*(1-Math.abs(x)/span),z];
  for(let z=17;z<164;z+=12){
   for(let x=-span,i=0;x<span;x+=13,i++){
    const xx=Math.min(x+13,span);
    poly([roof(x,z),roof(xx,z),roof(xx,z+12),roof(x,z+12)],(i+(z%5))%3===0?'#36464f':'#2c3a45');
   }
  }
  for(let z=17;z<=165;z+=16){
   const vi=lineN(-span,span,16,x=>roof(x,z));
   const low=vi.map(([x,y,zz])=>[x,y-4.4,zz-.6]);
   line(vi,'#718795',1.7);line(low,'#536f80',2.3);
   for(let i=0;i<vi.length-1;i++){
    line([low[i],vi[i+1],low[i+1]],i%3===0?'#6a8191':'#466879',1.0);
   }
  }
  for(const x of [-61,-28,28,61]){
   for(let z=49;z<152;z+=19){
    const Y=roof(x,z)[1]-4.8;
    const pts=[[x-3,Y,z],[x+3,Y,z],[x+3,Y,z+2],[x-3,Y,z+2]];
    poly(pts,'#ecf5e7');
    const q=pt([x,Y,z+1]);if(q&&q.k>.3&&q.x>=0&&q.x<=w){const r=Math.min(14,Math.max(2,q.k*3));const g=ctx.createRadialGradient(q.x,q.y,0,q.x,q.y,r);g.addColorStop(0,'rgba(222,248,237,.58)');g.addColorStop(1,'rgba(222,248,237,0)');ctx.fillStyle=g;ctx.fillRect(q.x-r,q.y-r,r*2,r*2);}
   }
  }
 }
 if(phase==='front'){
  // Two walkways, inspection catwalks, braced access towers visible near the live scoreboard.
  for(const [side,a0,a1] of [[-1,-49,-17],[1,17,49]]){
   const color=side<0?CYAN:PINK, f=(a,y,o=0)=>P(bnd(a)+20+o,a,y);
   const arc=(y,o)=>lineN(a0,a1,16,a=>f(a,y,o));
   poly([...arc(13,0),...arc(13,4).reverse()],'#33434c');
   line(arc(13,0),'#8498a2',1.8);line(arc(14.4,0),'#708c9c',1.05);
   for(let a=a0+.6;a<a1;a+=3.2)line([f(a,13,0),f(a,14.4,0)],'#556c7a',.7);
   for(let a=a0+3;a<a1-1;a+=10){
    const v=(o,y)=>f(a+o,y,0);
    line([v(-1.55,1),v(-1.55,25),v(1.45,25),v(1.45,1)],'#7f94a1',1.75);
    for(let y=3;y<24;y+=4)line([v(-1.5,y),v(1.45,y+4),v(1.45,y)],'#526f80',.93);
    line([v(-1.25,24.6),v(1.1,24.6)],color,2.15);
   }
  }
 }
 if(phase==='wall'){
  for(const [i,[l,r]] of panels(variant||'dock').entries()){
   const f=(a,y)=>P(fence(a)-.06,a,wallH(a)*y);
   const col=(ultra?['#22f6ff','#ff61db','#ae93ff']:['#68d9df','#bf81b6','#89a5e2'])[i%3],g=.13;
   const sweep=(y,k=0)=>lineN(l+g,r-g,variant==='airlock'?13:1,a=>f(a,y+k*Math.sin(a*Math.PI/13)));
   const floor=sweep(.29),crest=sweep(.86);
   poly([...floor,...crest.slice().reverse()],['#203a48','#332b47','#293451'][i%3]);
   const edge=[floor[0],...crest,floor.at(-1)];
   if(ultra){ctx.save();ctx.globalAlpha=.28;line(edge,col,5.6);ctx.restore()}
   line(edge,col,ultra?1.8:1.35);
   line(sweep(.36),'#486073',.85);
   if(variant==='airlock'){
    line(sweep(.55,.095),'rgba(151,62,255,.28)',5);
    line(sweep(.55,.095),'#c78cff',1.25);
   }
  }
 }
 if(phase==='fieldMarks'){
  // Colored core plus very faint broader secondary stroke, never a white pixel core.
  const light=(points,col,soft,core)=>{line(points,soft,core+(ultra?5.2:2.4));line(points,col,core+(ultra?.55:0))};
  for(const side of [-1,1]){
   const end=P(fence(45*side),45*side,.015);
   light([[0,.015,0],end],ultra?'#0af2ff':'#62dce3',ultra?'rgba(0,220,255,.33)':'rgba(55,179,196,.22)',1.6);
   const box=[[side*.35,.023,-.9],[side*1.55,.023,-.9],[side*1.55,.023,1],[side*.35,.023,1]];
   light([...box,box[0]],ultra?'#ffca5a':'#e6b570',ultra?'rgba(255,168,15,.30)':'rgba(214,143,57,.19)',1.25);
  }
 }
 if(phase==='coach'){
  // Standard visually separate coaching boxes placed on the foul side of 1B and 3B.
  for(const side of [-1,1]){
   const c=(a,b)=>[side*(a+b)/Math.SQRT2,.027,(a-b)/Math.SQRT2];
   const q=[c(17,3.1),c(23.2,3.1),c(23.2,5),c(17,5)];
   poly(q,'rgba(34,50,47,.53)');
   line([...q,q[0]],'rgba(159,105,213,.21)',4.2);
   line([...q,q[0]],'#ba9bdc',1.75);
  }
 }
}
function plate(points,kind,{poly,line,pt,ctx}){
 const pal={
   home:{edge:'#efbd70',fill:'#eee2c7',soft:'rgba(223,148,53,.19)',core:2.3},
   bag:{edge:'#83dceb',fill:'#e3eef0',soft:'rgba(69,193,222,.20)',core:2.2},
   rubber:{edge:'#b69fe0',fill:'#e5ddec',soft:'rgba(148,118,199,.17)',core:1.25}
 }[kind];
 if(kind==='bag'){
  // Small field-painted corner guides surround the bag, but the bag itself retains original size.
  const cx=(points[0][0]+points[2][0])/2, cz=(points[0][2]+points[2][2])/2;
  for(const sx of [-1,1])for(const sz of [-1,1]){
   const x=cx+sx*.43,z=cz+sz*.43, v=[[x-sx*.14,.024,z],[x,.024,z],[x,.024,z-sz*.14]];
   line(v,'rgba(92,211,231,.19)',3.3);line(v,'#68cedd',1.2);
  }
 }
 const closed=[...points,points[0]];
 line(closed,pal.soft,pal.core+3.0);
 poly(points,pal.fill);
 line(closed,pal.edge,pal.core);
}
function outline(q,line,c,halo,core=1.6){
 const path=[...q,q[0]];
 if(root.NINE_STATION_BLACK!==false){const neon=c.includes('bb9')||c.includes('a999')?'#c58aff':'#ff79af';line(path,halo,core+5.5);line(path,neon,core+.5);}
 else {line(path,halo,core+2.5);line(path,c,core);}
}
function contacts(frames,polar,toWorld,limit=Infinity){
 const result=[];
 for(let i=1;i<frames.length;i++){
  const a=frames[i-1],b=frames[i],h=2;
  if(b[0]>limit)break;
  if(a[h]>0.00001&&b[h]===0){
   const p=polar?toWorld(b[1]):[b[1],0,b[3]];
   result.push([b[0],p[0],p[2]]);
  }
 }
 return result;
}
const savedSamples=new WeakMap();
function activeContacts(hit,elapsed){
 if(!hit||hit.splash||hit.res==='HR'||hit.how==='FF'||elapsed<0)return [];
 let path=hit.stationContacts;
 if(hit.groundPath&&hit.type==='gb'){
  if(!savedSamples.has(hit.groundPath))savedSamples.set(hit.groundPath,contacts(hit.groundPath,false,null,hit.T+.001));
  path=savedSamples.get(hit.groundPath);
 }
 return (path||[]).map(([t,x,z])=>({age:elapsed-t,x,z})).filter(x=>x.age>=0&&x.age<.34);
}
function ripple(hit,elapsed,{line,pt,ctx,w}){
 for(const {age,x,z} of activeContacts(hit,elapsed)){
  const fade=(1-age/.34)**1.7,r=.18+age*3.7;
  const points=Array.from({length:21},(_,i)=>{const a=2*Math.PI*i/20;return[x+Math.cos(a)*r,.047,z+Math.sin(a)*r]});
  line(points,`rgba(88,219,232,${fade*.47})`,1.35);
  if(w>620&&age<.19)for(let i=0;i<5;i++){
   const a=i*2.3999,q=pt([x+Math.cos(a)*age*3.15,.08+age*(1.8+(.27*(i%3))),z+Math.sin(a)*age*3.15]);
   if(q){ctx.fillStyle=`rgba(169,152,224,${fade*.48})`;ctx.fillRect(q.x,q.y,1.25,1.25)}
  }
 }
}
function wallImpact(hit,elapsed,{P,fence,wallH,line,pt,ctx,w,h}){
 const impact=hit?.stationWall;
 if(!Array.isArray(impact)||impact.length!==3||!impact.every(Number.isFinite))return false;
 const [time,ang,contactY]=impact,age=elapsed-time;
 if(age<0||age>=.72||!Number.isFinite(age))return false;
 const y=Math.min(wallH(ang)-.04,Math.max(.07,contactY));
 const color=ang<-12?'100,235,239':ang>12?'245,134,204':'159,207,255';
 const opacity=Math.min(1,(.72-age)/.27),span=.32+age*4.8;
 const p=(a,height)=>{const t=Math.max(-45,Math.min(45,a));return P(fence(t)-.1,t,Math.min(wallH(t),Math.max(.03,height)));};
 if(age<.46){
   const top=Array.from({length:13},(_,i)=>{const a=ang+(i/6-1)*span;return p(a,wallH(a)*.81);});
   const glow=(1-age/.46)**1.3;
   line(top,`rgba(${color},${glow*.25})`,7);
   line(top,`rgba(${color},${glow*.92})`,2.5);
   const ring=Array.from({length:17},(_,i)=>{const t=i*Math.PI/8;return p(ang+Math.cos(t)*span*.39,y+Math.sin(t)*(.09+age*2.4));});
   line(ring,`rgba(${color},${glow*.81})`,1.4);
 }
 const point=pt(p(ang,y));
 if(!point||point.x<0||point.x>w||point.y<0||point.y>h)return false;
 const bx=Math.max(37,Math.min(w-37,point.x)),by=Math.max(27,Math.min(h-27,point.y-20-age*26));
 const size=w<580?15:19;
 ctx.save();
 ctx.globalAlpha=opacity;
 ctx.fillStyle='rgba(12,22,35,.86)';ctx.fillRect(bx-30,by-13,60,26);
 ctx.strokeStyle=`rgb(${color})`;ctx.lineWidth=1.2;
 ctx.beginPath();ctx.moveTo(bx-30,by-7);ctx.lineTo(bx-30,by-13);ctx.lineTo(bx-20,by-13);
 ctx.moveTo(bx+20,by+13);ctx.lineTo(bx+30,by+13);ctx.lineTo(bx+30,by+7);ctx.stroke();
 ctx.font='bold '+size+'px ui-monospace, monospace';ctx.textAlign='center';ctx.textBaseline='middle';
 ctx.shadowColor=`rgb(${color})`;ctx.shadowBlur=6;ctx.fillStyle=`rgb(${color})`;ctx.fillText('HIT',bx,by);
 ctx.restore();return true;
}
function homer(hit,elapsed,{P,fence,wallH,line,poly,pt,ctx,w,variant}){
 if(hit?.res!=='HR'||!Number.isFinite(hit.stationHRAt)||elapsed<hit.stationHRAt||elapsed-hit.stationHRAt>1.65)return false;
 const age=elapsed-hit.stationHRAt, ang=hit.th, sel=panels(variant).find(([l,r])=>ang>=l&&ang<=r);
 if(!sel)return false;
 let [l,r]=sel;
 const at=(a,v)=>P(fence(a)-.105,a,wallH(a)*v);
 const bottom=Array.from({length:13},(_,i)=>at(l+.08+(r-l-.16)*i/12,.22));
 const top=Array.from({length:13},(_,i)=>at(l+.08+(r-l-.16)*i/12,.9));
 const q=[...bottom,...top.reverse()];
 const p=pt(at((l+r)/2,.55)),la=pt(q[0]),ra=pt(bottom.at(-1));
 const fade=Math.min(1,(1.65-age)/.36);
 ctx.save();ctx.globalAlpha=fade;
 poly(q,'#40334b');line([...q,q[0]],'#ffd789',2.3);
 if(p&&la&&ra&&p.x>=0&&p.x<=w){
  const width=Math.min(100,Math.hypot(ra.x-la.x,ra.y-la.y)*.84);
  if(width>=7){
   ctx.font='bold '+Math.max(9,Math.min(w<580?17:23,width*.48))+'px sans-serif';
   ctx.textAlign='center';ctx.textBaseline='middle';ctx.shadowColor='#fcbf66';ctx.shadowBlur=7;ctx.fillStyle='#ffe8ad';
   ctx.fillText('HOME RUN',p.x,p.y,width);
  }
 }
 ctx.restore();return true;
}
root.NineNeonHangar=Object.freeze({stadium,builds,formats,has,draw,plate,outline,contacts,activeContacts,ripple,wallImpact,homer});
})(globalThis);
