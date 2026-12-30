globalThis.SF11Core=(()=>{
'use strict';
const F=105,H=68,Y=34,G=7.32,STEP=1/120,BR=.11,GOAL_DWELL=1.89,RESTART_GRACE=.86;
const P=[['GK',5,34],['LB',24,9],['CB',22,25],['CB',22,43],['RB',24,59],['DM',38,34],['CM',48,20],['CM',48,48],['LW',64,11],['ST',65,34],['RW',64,57]];
const STREET=[['GK',3,14],['CB',9,8],['CM',14,21],['LW',25,6],['ST',27,18]];
const plans={
 balanced:{line:0,width:1,press:0,risk:0},
 control:{line:.04,width:1.08,press:0,risk:-.4},
 counter:{line:-.065,width:.92,press:0,risk:.6},
 pressure:{line:.065,width:.87,press:1,risk:.12}
};
const clip=(x,a,b)=>Math.max(a,Math.min(b,x)),len=(x,y)=>Math.sqrt(x*x+y*y),
 d2=(a,b)=>(a.x-b.x)**2+(a.y-b.y)**2,d=(a,b)=>Math.sqrt(d2(a,b)),mix=(a,b,f)=>a+(b-a)*f,
 sg=t=>t===0?1:-1, has=(p,k)=>p?.traits?.includes(k);
function norm(x,y){const m=len(x,y);return m<1e-6?{x:0,y:0}:{x:x/m,y:y/m}}
// Tactical jobs follow each shape. Career eligibility remains on the player's stable slot.
// Five short, repeatable attacking situations. Same physics, rules, and player ratings as a normal match.
const tests=[
 {title:'골키퍼와 1대1',hint:'코스를 보고 D 또는 슛을 눌렀다 떼세요.',owner:9,x:90,y:34,back:83},
 {title:'왼쪽 컷백',hint:'측면에서 중앙으로 꺾어 패스하세요.',owner:8,x:94,y:15,back:89,run:[91,34]},
 {title:'수비 사이로',hint:'W 또는 패스 ←로 침투 타이밍을 잡으세요.',owner:7,x:72,y:40,back:84,run:[81,32]},
 {title:'오른쪽 크로스',hint:'A 또는 패스 ↑로 띄워 원터치 슛을 노리세요.',owner:10,x:91,y:55,back:87,run:[92,35]},
 {title:'하프스페이스',hint:'Z+D 또는 슛 옆 밀기로 먼 포스트를 겨냥하세요.',owner:9,x:87,y:26,back:87}
];
function nextChance(s){
 const d=s.drill;
 if(d.results.length===tests.length){s.phase='final';s.pending=null;log(s,'다섯 번의 기회 종료','final');return}
 const step=tests[d.results.length];
 start(s,0);d.index=d.results.length;d.start=s.play;d.title=step.title;d.hint=step.hint;
 for(const p of s.byTeam[0]){
  if(p.role!=='GK')p.x+=19;
  if(p.role==='ST'&&step.run)[p.x,p.y]=step.run;
  if(p.i===step.owner){p.x=step.x;p.y=step.y;p.fx=.96;p.fy=Math.sign(34-p.y)*.28}
 }
 for(const [i,p] of s.byTeam[1].entries()){
  p.x=i===0?102.1:i<=4?step.back:i<=7?step.back-15:step.back-31;
  if(i===2||i===3)p.y=d.index===4?(i===2?36:45):(i===2?27:41);
  if(i===1)p.y=6;if(i===4)p.y=62;
  if(i===5)p.y=23;
 }
 if(step.run&&step.run[0]>step.back)s.byTeam[1][2].x=step.run[0]+1.6;
 own(s,s.p[step.owner]);s.exempt=null;s.restartGate=null;log(s,step.hint,'challenge')
}
function endChance(s,win,why){
 const d=s.drill;
 d.results.push({name:d.title,hit:win,reason:why,elapsed:s.play-d.start});
 if(!win){s.score[1]++;log(s,why,'stop')}
 s.phase=win?'골':'공격 종료';s.pause=win?GOAL_DWELL:1.45;s.pending={challenge:true};s.restartGate=null;
 s.queue=[];s.off=null;s.assist=null;s.exempt=null;
 s.ball.owner=null;s.ball.vx=s.ball.vy=s.ball.vz=0;s.ball.spin=0;s.ball.tag=null;s.ball.protect=null;
}
const shapes={
 '433':P.map(([,x,y])=>[x,y]),
 '4231':[[5,34],[26,9],[23,25],[23,43],[26,59],[37,26],[37,42],[56,34],[55,9],[68,34],[55,59]],
 '4141':[[5,34],[22,10],[20,26],[20,42],[22,58],[32,34],[45,24],[45,44],[46,7],[65,34],[46,61]],
 '343':[[5,34],[44,7],[22,18],[22,50],[44,61],[20,34],[42,26],[42,42],[64,15],[68,34],[64,53]]
};
function changeShape(s,t,key){
 if(s.field.small||!Object.hasOwn(shapes,key)||!s.byTeam[t])return false;
 s.shapes[t]=key;
 for(const [i,p] of s.byTeam[t].entries()){
  let [x,y]=shapes[key][i];
  const attackingEight=key==='433'&&i===7&&s.team[t]?.legend&&s.team[t].players[i]?.jobs?.[0]==='AM';
  if(attackingEight)x+=6;
  p.hx=t?s.field.F-x:x;p.hy=t?s.field.H-y:y;p.job=attackingEight?'AM':globalThis.SF11Season?.rows[key][i]||p.role;
 }
 return true
}
function canSub(s,t,slot,inId){
 if(!s.team[t]||s.phase==='final'||s.mode==='street'||s.drill||t===0&&s.careerLock===slot)return false;
 const team=s.team[t],out=team.players[slot],incoming=team.bench.find(p=>p.id===inId);
 const queued=s.queueSubs[t];
 return !!(incoming&&out&&(out.pos===incoming.pos||globalThis.SF11Season?.fit(incoming,s.byTeam[t][slot].job)>=2)&&out.id!==incoming.id&&
  s.subs[t].length+queued.filter(a=>a.slot!==slot).length<5&&
  !queued.some(a=>a.slot!==slot&&a.id===inId)&&!team.players.some(a=>a.id===inId))
}
function queueSub(s,t,slot,inId){
 if(!s.queueSubs[t]||s.phase==='final'||!Number.isInteger(slot))return false;
 if(inId==null){s.queueSubs[t]=s.queueSubs[t].filter(a=>a.slot!==slot);return true}
 if(!canSub(s,t,slot,inId))return false;
 s.queueSubs[t]=s.queueSubs[t].filter(a=>a.slot!==slot).concat({slot,id:inId});return true
}
function applySubs(s){
 for(const t of [0,1]){
  const team=s.team[t];
  for(const {slot,id} of s.queueSubs[t]){
   if(!canSub(s,t,slot,id))continue;
   const p=s.byTeam[t][slot],newIdx=team.bench.findIndex(a=>a.id===id),a=team.bench.splice(newIdx,1)[0];
   s.subs[t].push({minute:Math.ceil(90*s.play/s.duration),off:{...p},on:a.name});
   team.players[slot]=a;team.overall=Math.round(team.players.reduce((n,p)=>n+(p.ovr||75),0)/s.N);
   Object.assign(p,{name:a.name,no:a.number,uid:a.id,legendSkill:validatedLegendSkill(a.legendSkill),appearance:a.appearance||null,ovr:a.ovr,record:a.record,traits:a.traits||[],
    vx:0,vy:0,goals:0,assists:0,passes:0,stops:0,load:0,stam:1,sliding:0,dive:0,boot:0,wait:0,hold:0,feint:0,dMove:null,recoveryUntil:0,cycle:0,confidence:a.confidence});
   for(const k of ['speed','pass','def','shot','control','fitness'])p[k]=clip(a[k]||(k==='control'?73:75),45,97);
   Object.assign(p,physicsAttributes(a),{stumble:0,fall:0,contactWait:0});
   log(s,team.abbr+' 교체 · '+s.subs[t].at(-1).off.name+' → '+a.name,'sub');
  }
  s.queueSubs[t]=[];
 }
}
function coach(s,t){
 if(s.field.small)return;
 const ratio=s.play/s.duration,diff=s.score[t]-s.score[1-t];
 if(ratio>=.61&&diff!==0&&ratio-s.lastTactic[t]>.16){
   s.lastTactic[t]=ratio;
   s.plans[t]=diff<0?'pressure':ratio>.77?'control':'counter';
   changeShape(s,t,diff<0&&ratio>.74?'343':diff<0?'4231':'4141');
 }
 if(ratio<.5||s.subs[t].length>=3||s.subs[t].length&&ratio<.67)return;
 const ranked=s.byTeam[t].slice(1).sort((a,b)=>a.stam-b.stam+(diff<0?((a.role==='ST'?-.12:0)-(b.role==='ST'?-.12:0)):0));
 for(const p of ranked){
  const slot=p.i%s.N,rev=s.team[t].bench.filter(a=>canSub(s,t,slot,a.id)&&a.record).sort((a,b)=>globalThis.SF11Season?SF11Season.rank(b,p.job)-SF11Season.rank(a,p.job):b.ovr-a.ovr)[0];
  if(rev&&p.stam<.87&&p.ovr-rev.ovr<12){queueSub(s,t,slot,rev.id);return}
 }
}
// These are bounded game estimates when no authored value is supplied, not measured player data.
function physicsAttributes(raw={}){
 const rating=(v,f)=>typeof v==='number'&&Number.isFinite(v)?clip(v,45,97):f;
 const speed=rating(raw.speed,75),control=rating(raw.control,73),fitness=rating(raw.fitness,75),def=rating(raw.def,75);
 const look=raw.appearance||globalThis.SF11Looks?.[raw.id]||{},height=raw.height??look.height,weight=raw.weight??look.weight;
 const size=Number.isFinite(weight)&&weight>=48&&weight<=115?clip((weight-75)*.44,-8,9):
   Number.isFinite(height)&&height>=145&&height<=215?clip((height-180)*.29,-6,7):0;
 const build=look.build==='strong'?4:look.build==='slim'?-3:0,role=raw.role??raw.pos;
 const cb=role==='CB'||role==='GK',wide=['LW','RW','WB','LB','RB'].includes(role);
 const accel=72+(speed-75)*.40+(control-73)*.19+(fitness-75)*.12+(wide?1.5:cb?-1.5:0)-size*.23;
 const physical=72+(def-75)*.29+(fitness-75)*.13+size+build+(cb?2.5:wide?-1:0);
 const balance=73+(control-73)*.66+(fitness-75)*.20-build*.30-size*.17;
 return {accel:Math.round(rating(raw.accel,rating(accel,72))),physical:Math.round(rating(raw.physical,rating(physical,72))),
   balance:Math.round(rating(raw.balance,rating(balance,73)))};
}
function tally(){return {shots:0,shotsOn:0,passes:0,completed:0,links:0,tackles:0,saves:0,offsides:0,blocks:0,corners:0,wood:0,headers:0,crosses:0,possession:0,xg:0,runs:0,served:0,throughs:0,cutbacks:0,lofts:0,split:0,intercepts:0,attemptUp:0,low:0}}
function create({duration,home={},away={},seed=17,autoHome=false,careerLock=null,mode='friendly',plan='balanced',shape='433',level='normal',momentMode=false}={}){
 const street=mode==='street',field={F:street?44:F,H:street?28:H,Y:street?14:Y,G:street?4.6:G,wall:street,small:street},N=street?5:11,kickoff=street?4:9,align=street?STREET:P;
 careerLock=careerLock==null?null:clip(Math.floor(careerLock),0,N-1);duration=duration||(street?84:mode==='league'?150:mode==='challenge'?50:120);
 let sr=seed>>>0;const rng=()=>((sr=(Math.imul(sr,1664525)+1013904223)>>>0)/4294967296);
 const s={time:0,play:0,duration,half:1,score:[0,0],stats:[tally(),tally()],phase:'live',pause:0,pending:null,restartGate:null,protectSerial:0,seq:0,last:null,log:[],capture:null,
 team:[home,away].map(t=>({...t,players:(t.players||[]).slice(0,N),bench:[...(t.bench??t.players?.slice(N)??[])]})),
 shapes:['433','433'],lastTactic:[0,0],subs:[[],[]],queueSubs:[[],[]],level:['easy','normal','hard'].includes(level)?level:'normal',p:[],selected:kickoff,N,field,kickoff,mode,
 ball:{x:field.F/2,y:field.Y,z:BR,vx:0,vy:0,vz:0,owner:null,last:0,kicker:null,target:null,tag:null,lock:0,spin:0},
 link:{owner:0,meter:0,receivers:[],time:-10,run:null},held:{x:0,y:0,sprint:false},queue:[],autoHome,careerLock,
 careerStat:{shots:0,shotsOn:0,passes:0,tackles:0,goals:0,assists:0,links:0,recoveries:0,saves:0},
 assist:null,keeperRush:-1,plans:[plan in plans?plan:'balanced',away.plan in plans?away.plan:['counter','control','balanced','pressure'][sr%4]],
 shotMap:[],scores:[],burst:null,nextBurst:[0,0],decision:null,off:null,exempt:null,switchUntil:0,duel:-1,seed:sr};
 for(let t=0;t<2;t++)align.forEach(([role,hx,hy],i)=>{
   let a=(t?away:home).players?.[i]||{};
   s.p.push({i:i+N*t,t,role,uid:a.id,legendSkill:validatedLegendSkill(a.legendSkill),appearance:a.appearance||null,load:0,hx:t?field.F-hx:hx,hy,x:t?field.F-hx:hx,y:hy,vx:0,vy:0,fx:sg(t),fy:0,stam:1,wait:0,hold:0,name:a.name||role,no:a.number||i+1,
   speed:clip(+a.speed||75,45,97),pass:clip(+a.pass||75,45,97),shot:clip(+a.shot||75,45,97),def:clip(+a.def||75,45,97),
   traits:Array.isArray(a.traits)?a.traits:[],control:clip(+a.control||73,45,97),...physicsAttributes(a),stumble:0,fall:0,contactWait:0,fitness:clip(+a.fitness||75,45,97),feint:0,sliding:0,
   boot:0,dive:0,cycle:(i*1.618)%1,goals:0,assists:0,stops:0,passes:0,confidence:a.confidence,ovr:a.ovr,record:a.record??null});
 });
 s.byTeam=[s.p.slice(0,N),s.p.slice(N)];s.rng=rng;changeShape(s,0,shape);changeShape(s,1,away.shape||['433','4231','4141','343'][(sr>>>4)%4]);
 if(mode==='challenge'){s.drill={results:[]};nextChance(s)}
 else if(mode==='career'&&careerLock!==null&&momentMode){s.moments={results:[]};nextMoment(s)}
 else start(s,0);
 return s;
}
function log(s,msg,kind='play'){const e={time:s.play,msg,kind,id:++s.seq};s.last=e;s.log.push(e);if(s.log.length>48)s.log.shift()}
function clearLink(s,t){s.link.owner=t;s.link.meter=0;s.link.receivers=[];s.link.time=s.play;s.link.run=null;s.link.support=null}
function own(s,p){
 let b=s.ball;p.recoveryUntil=0;if(p.t!==b.last)s.transitionAt=s.play;b.arrival=null;b.parry=null;b.protect=null;b.setFlight=null;b.second=null;b.firstTouch=null;b.throwing=false;b.owner=p.i;b.last=p.t;b.lock=0;b.kicker=null;b.target=null;b.tag=null;b.z=BR;b.vx=p.vx;b.vy=p.vy;b.vz=0;b.spin=0;
 b.x=clip(p.x+p.fx*.55,.02,s.field.F-.02);b.y=clip(p.y+p.fy*.55,.02,s.field.H-.02);p.hold=0;p.settleUntil=0;
 p.cut=false;p.scanned=false;p.think=.42+s.rng()*.35;s.off=null;s.exempt=null;b.mark=null;
 if(p.t===0)s.selected=s.careerLock??p.i;
 else if(s.careerLock===null&&s.play>s.switchUntil){s.selected=nearest(s.byTeam[0].slice(1),b).i}
 if(p.role==='GK')shieldSpace(s);
}

function heldFreeKick(s){
 const r=s.restartGate;
 return r&&(r.name==='코너킥'||r.name==='프리킥')&&s.ball.owner===r.i?r:null;
}
/* Physical restart space is separate from the finite initial-cut protection of a passed ball. */
function restartSpace(s){
 const b=s.ball,q=b.owner==null?null:s.p[b.owner];
 if(!q)return null;
 const held=heldFreeKick(s);if(held)return{kind:held.name==='코너킥'?'corner':'freeKick',t:q.t,p:q,spot:held};
 const mode=s.exempt?.id===q.i?s.exempt.name:'';
 if(mode==='킥오프')return{kind:'kickoff',t:q.t,p:q};
 if(q.role==='GK')return{kind:mode==='골킥'?'goalKick':'keeper',t:q.t,p:q};
 return null
}
function inKeeperArea(s,t,p,pad=0){
 const f=s.field;return (t?f.F-p.x:p.x)<(f.small?7:16.5)+pad&&Math.abs(p.y-f.Y)<(f.small?5:20.16)+pad;
}
function shieldSpace(s,r=restartSpace(s)){
 if(!r)return;
 const f=s.field;
 if(r.kind==='kickoff'){
  const cx=f.F*.5,cy=f.Y,radius=f.small?4.22:9.16;
  for(const q of s.byTeam[1-r.t]){
   const x=q.x-cx,y=q.y-cy,dist=len(x,y);if(dist>=radius)continue;
   const n=dist<1e-5?{x:sg(r.t),y:0}:{x:x/dist,y:y/dist};
   q.x=cx+n.x*radius;q.y=cy+n.y*radius;
   const dot=q.vx*n.x+q.vy*n.y;if(dot<0){q.vx-=n.x*dot;q.vy-=n.y*dot}
  }
  return
 }
 if(r.spot){
  const {x,y}=r.spot,radius=f.small?3.21:9.16;
  for(const q of s.byTeam[1-r.t]){
   const dx=q.x-x,dy=q.y-y,dist=len(dx,dy);
   if(dist>=radius)continue;
   const inward=norm(f.F*.5-x,f.Y-y);
   const n=dist<1e-5?(inward.x||inward.y?inward:{x:sg(r.t),y:0}):{x:dx/dist,y:dy/dist};
   q.x=clip(x+n.x*radius,.7,f.F-.7);q.y=clip(y+n.y*radius,.7,f.H-.7);
   if(len(q.x-x,q.y-y)<radius-1e-6){
    q.x=x+inward.x*radius;q.y=y+inward.y*radius;
   }
   q.vx=q.vy=0;
  }
  return
 }
 const depth=f.small?7:16.5,half=f.small?5:20.16;
 for(const q of s.byTeam[1-r.t]){
  if(!inKeeperArea(s,r.t,q,.07))continue;
  const xDepth=r.t?f.F-q.x:q.x,yGap=Math.abs(q.y-f.Y);
  if(depth-xDepth<=half-yGap){
   q.x=r.t?f.F-depth-.075:depth+.075;
   if(sg(r.t)*q.vx<0)q.vx=0;
  }else{
   const side=q.y>=f.Y?1:-1;q.y=f.Y+side*(half+.075);
   if(side*q.vy<0)q.vy=0;
  }
 }
}
function noRestartTackle(s,q){
 const r=restartSpace(s);if(!r||r.p!==q)return false;
 if(r.spot)return true;
 return r.kind==='kickoff'?len(q.x-s.field.F*.5,q.y-s.field.Y)<=(s.field.small?4.22:9.16):inKeeperArea(s,r.t,q,.04)
}
const PASS_TAGS=new Set(['pass','through','cross','lob','restartAir']);
function initialCut(s,p,tag){
 const m=restartSpace(s);if(!m||m.p!==p||m.spot||!PASS_TAGS.has(tag))return null;
 // Separate deterministic stream. All eligible opponents share one pass roll; per-frame
 // retries cannot turn a denied first-phase cut into a guaranteed interception.
 let n=(s.seed^Math.imul(++s.protectSerial,0x9e3779b9))>>>0;
 n=Math.imul(n^(n>>>16),0x7feb352d);n=Math.imul(n^(n>>>15),0x846ca68b);n=(n^(n>>>16))>>>0;
 return{from:p.i,t:p.t,kind:m.kind,until:s.play+(m.kind==='kickoff'?.94:1.23),cut:n<2147483648}
}
function loftChoice(s,p){
 const f=s.field;if(!p||f.small)return'lob';
 return (p.t?f.F-p.x:p.x)>=f.F*(2/3)&&Math.abs(p.y-f.Y)>=f.H*.24?'cross':'lob'
}
function headerWindow(s){
 const b=s.ball,q=s.p[b.target];
 if(s.phase!=='live'||b.owner!=null||b.tag!=='cross'||b.last!==0||!q||q.t!==0||q.role==='GK'||
   (s.careerLock!==null&&s.careerLock!==q.i))return null;
 const reach=1.06+(q.control-70)*.008+(has(q,'firstTouch')?.21:0);
 for(let t=0;t<=.29;t+=.024){
  const z=b.z+b.vz*t-4.905*t*t;
  if(z>.84&&z<1.87&&len(b.x+(b.vx-q.vx)*t-q.x,b.y+(b.vy-q.vy)*t-q.y)<reach+.36)return q.i;
 }
 return null
}

/* A touchline restart isn't a kick. A long delivery isn't an automatic trap.
   Phase-scoped state deliberately lives on the ball, not in career/save data. */
function setPiece(s){
 const b=s.ball, p=b.owner==null?null:s.p[b.owner], e=s.exempt;
 if(s.field.small||!p||e?.id!==p.i||!e.spot||d2(e.spot,p)>1.25)return null;
 if(e.name==='골킥'||e.name==='스로인')return{kind:e.name==='골킥'?'goalKick':'throwIn',t:p.t,p};
 return null;
}
function launchSetPiece(s,r,long,aim={},power=.58){
 const {p,kind,t}=r,{F,H,Y}=s.field,b=s.ball,throwIn=kind==='throwIn',side=sg(t),
  direct=aim&&len(aim.x||0,aim.y||0)>.16?norm(aim.x,aim.y):null,
  minimum=long?(throwIn?11:24):(throwIn?2.6:4),maximum=long?(throwIn?28:62):(throwIn?13:25),
  ideal=long?(throwIn?19+5*power:35+13*power):(throwIn?7.5:14);
 let best=null;
 const look=direct??norm(throwIn?side*.72:side,Y-p.y);
 for(const q of s.byTeam[t]){
  if(q===p||q.role==='GK')continue;
  const gap=d(p,q),adv=side*(q.x-p.x),dir=norm(q.x-p.x,q.y-p.y);
  const room=d(nearest(s.byTeam[1-t],q),q),projection=adv/Math.max(1,gap);
  const grade=-Math.abs(clip(gap,minimum,maximum)-ideal)*.90+
    (dir.x*look.x+dir.y*look.y)*(direct?38:long?15:6)+
    (long?projection*5+(q.control-70)*.17:Math.min(room,7)*2.40)-
    Math.abs(gap-clip(gap,minimum,maximum))*2.1+(q.i===s.careerLock&&gap<=maximum?4:0);
  if(!best||grade>best.grade)best={q,dir,gap,room,grade};
 }
 if(!best)return false;
 const {q,dir,gap}=best,travel=clip(gap,minimum,maximum);
 const x=clip(p.x+dir.x*travel,.92,F-.92),y=clip(p.y+dir.y*travel,throwIn?1.55:.92,throwIn?H-1.55:H-.92);
 const flight=long?(throwIn?1.32+.022*travel:1.62+.015*travel):(throwIn?.60+.025*travel:0);
 const z0=throwIn?1.71:BR,zt=long?1.44:.53;
 const dist=Math.max(.9,Math.hypot(x-p.x,y-p.y)-.68);
 // Drag is the same as flight integration; compensate distance on the descent.
 let v=flight?dist/flight:8.7+dist*.77;
 if(flight)for(let i=0;i<5;i++){const drag=.05+.0058*v;v=dist*drag/(1-Math.exp(-drag*flight));}
 const lift=flight?(zt-z0)/flight+4.905*flight:0;
 if(!kick(s,p,x,y,v,lift,q.i,'pass'))return false;
 b.z=z0;if(throwIn)p.boot=0;
 b.throwing=throwIn;
 if(!long)b.firstTouch={kind,t,i:q.i,until:s.play+(flight||1.25)+.35};
 if(throwIn)p.throwAnim=.46;
 if(flight){
  b.arrival={x,y,until:s.play+flight+.45};
  if(long){
   const rival=nearest(s.byTeam[1-t].filter(a=>a.role!=='GK'),{x,y});
   b.setFlight={x,y,at:s.play+flight,until:s.play+flight+.55,t,kind,primary:q.i,rival:rival?.i??null};
   b.tag='restartAir';
  }
 }
 if(s.careerLock===null){
  if(t===0)s.selected=q.i;
  else if(long&&b.setFlight?.rival!=null)s.selected=b.setFlight.rival;
 }
 s.stats[t].passes++;
 const title=throwIn?(long?'긴 스로인':'짧은 스로인'):(long?'긴 골킥':'짧은 골킥');
 log(s,title+' · '+p.name+(long?' → 경합 지점':' → '+q.name),long?'setAir':'setPass');
 return true;
}
function aerialWindow(s){
 const b=s.ball,a=b.setFlight,p=s.p[s.selected];if(!a||!p||p.t!==0||s.phase!=='live')return null;
 if(s.play<a.at-.37||s.play>a.at+.18)return null;
 if(b.protect&&!b.protect.cut&&p.t!==b.protect.t)return null;
 return Math.min(d2(p,a),d2(p,b))<8.41?p.i:null;
}
function aerialContests(s){
 const b=s.ball,a=b.setFlight;if(!a)return false;
 if(b.vz>=-.05||b.z>2.04)return true;
 if(b.z<.96||s.play>a.until){b.setFlight=null;b.tag='pass';return false}
 const picks=[];
 for(const p of s.p){
  if(p.role==='GK'||p.i===b.kicker&&b.lock>0||b.protect&&!b.protect.cut&&p.t!==b.protect.t)continue;
  const manual=p.airAt>=s.time-.30;
  const range=(p.i===a.primary||p.i===a.rival?1.02:.77)+(p.balance-70)*.007+(manual?.23:0);
  const dist=d(p,b);if(dist>range)continue;
  const jump=1.85+(p.balance-70)*.004+(manual?.13:0);
  if(b.z>jump)continue;
  picks.push({p,value:dist-(p.balance-74)*.009-(p.role==='CB'?.07:0)-(p.stam-.5)*.14-(manual?.31:0)});
 }
 if(!picks.length)return true;
 picks.sort((x,y)=>x.value-y.value||x.p.i-y.p.i);
 const winner=picks[0].p,rival=picks.find(k=>k.p.t!==winner.t)?.p??s.p[winner.t===a.t?a.rival:a.primary];
 const contested=!!rival&&rival.t!==winner.t&&d(rival,b)<2.12;
 winner.head=.41;if(contested)rival.head=.34;
 const feed=nearest(s.byTeam[winner.t].filter(q=>q!==winner&&q.role!=='GK'),{x:b.x+sg(winner.t)*5,y:b.y});
 const away=norm(b.x-(rival?.x??winner.x),b.y-(rival?.y??winner.y));
 const drive=norm(sg(winner.t)*.65+(feed?norm(feed.x-b.x,feed.y-b.y).x*.6:0)+away.x*.31,
  (feed?norm(feed.x-b.x,feed.y-b.y).y*.8:0)+away.y*.40);
 // No instant possession on the header: knock-down can still go to either side.
 const strength=contested?5.8:6.9;
 b.vx=drive.x*strength;b.vy=drive.y*strength;b.vz=contested?.88:-.59;b.last=winner.t;
 b.kicker=winner.i;b.target=null;b.tag=null;b.arrival=null;b.setFlight=null;b.protect=null;
 b.throwing=false;b.lock=.31;b.spin=0;b.kickAt=s.play;b.second={at:s.play,from:winner.i,kind:a.kind,contested};
 s.stats[winner.t].headers++;
 log(s,winner.name+(contested?' · 헤딩 경합':' · 헤딩')+' → 세컨드볼','setHeader');
 return true;
}

function armRestart(s,p,name){
 // Paused match clock, but a deliberate kick or dribble opens play immediately.
 s.restartGate={name,t:p.t,i:p.i,x:p.x,y:p.y,until:s.time+(name==='스로인'||name==='골킥'?(p.t===0&&!s.autoHome?3.3:.88):RESTART_GRACE)};
 for(const q of s.byTeam[1-p.t]){
  q.vx=q.vy=0;
  const {F,Y,small}=s.field;
  if(name==='골킥'&&!small&&Math.abs(q.y-Y)<20.18&&(p.t===0?q.x:F-q.x)<16.55)
   q.x=p.t?F-16.56:16.56;
  if(name==='킥오프'){
   const rr=small?4.22:9.18,side=sg(p.t),mid=F/2;
   q.x=mid+side*Math.max(.75,side*(q.x-mid));const n=norm(q.x-mid,q.y-Y);
   if(len(q.x-mid,q.y-Y)<rr){q.x=mid+n.x*rr;q.y=Y+n.y*rr}
  }
 }
}
function protectedRestart(s){
 const r=s.restartGate,p=r?s.p[r.i]:null;
 return r&&s.time<r.until&&s.ball.owner===r.i&&len(p.x-r.x,p.y-r.y)<.35?r:null;
}
function start(s,t){
 s.transitionAt=s.play-6;s.burst=null;s.decision=null;
 const {F,Y,small}=s.field,mid=F/2;s.assist=null;s.keeperRush=-1;s.helpUntil=-1;s.queue=[];s.off=null;
 for(const p of s.p){
   p.x=p.t?Math.max(mid+1.3,p.hx):Math.min(mid-1.3,p.hx);
   p.y=p.hy;p.vx=p.vy=0;p.fx=sg(p.t);p.fy=0;p.wait=p.hold=p.feint=p.sliding=p.boot=p.dive=p.stumble=p.fall=p.contactWait=p.recoveryUntil=0;p.dMove=null;
   if(p.i===s.kickoff+(1-t)*s.N)p.x=mid+sg(t)*(small?4.3:9.45);
   // Keep the opposing attacking midfielder out of the centre circle, away from the kick-off taker.
   if(!small&&p.role!=='ST'&&Math.hypot(mid-p.x,Y-p.y)<9.2){
     p.x=mid-sg(p.t)*(p.t===t?5.2:11.25);
     if(Math.abs(Y-p.y)<4.5)p.y+=p.i%2===0?5.15:-5.15;
   }
   if(p.role==='CM'&&small)p.x=p.t?F-11:11;
 }
 let p=s.p[t*s.N+s.kickoff];p.x=mid-sg(t)*.55;p.y=Y;own(s,p);s.selected=s.careerLock??s.kickoff;
 clearLink(s,t);s.phase='live';s.pending=null;s.exempt={id:p.i,name:'킥오프'};armRestart(s,p,'킥오프');
}

/* Career moments are short playable windows of the same physics, not precomputed matches. */
function snapshotMomentStats(s){
 const a=s.careerStat;return {pass:a.passes,stop:a.recoveries+a.saves,finish:a.goals+a.assists};
}
function nextMoment(s){
 const m=s.moments,at=m.results.length;
 if(at===3){s.phase='final';s.pending=null;m.waiting=false;log(s,'핵심 장면 종료','final');return}
 const phase=['pass','stop','finish'][at],p=s.p[s.careerLock],Y=s.field.Y;
 start(s,0);s.restartGate=null;s.exempt=null;
 m.index=at;m.phase=phase;m.start=s.play;m.waiting=true;m.armed=at===0||(len(s.held.x,s.held.y)<=.14&&!s.held.press);m.before=snapshotMomentStats(s);
 m.duration=phase==='finish'&&p.role==='GK'?18:phase==='finish'?12:13;
 m.title=phase==='pass'?'압박 속 연결':phase==='stop'?'박스 앞 저지':p.role==='GK'?'역습의 첫 패스':'막판 골 기회';
 for(const q of s.p)q.vx=q.vy=q.wait=q.hold=0;
 const lane=(s.seed&1?1:-1)*(at===1?-1:1),wing=p.role==='LW'||p.role==='LB'?-1:p.role==='RW'||p.role==='RB'?1:0;
 if(phase==='pass'){
   p.x=p.role==='GK'?8:p.role==='CB'||p.role==='LB'||p.role==='RB'?33:56;
   p.y=Y+(wing||lane)*5;
   const all=s.byTeam[0].filter(q=>q!==p&&q.role!=='GK');
   const short=all.find(q=>q.role==='CM')||all[0],long=all.find(q=>q!==short&&q.role==='ST')||all.at(-1);
   short.x=p.x+12;short.y=p.y-lane*5;long.x=p.x+25;long.y=p.y+lane*5;
   const marker=s.byTeam[1][s.kickoff];marker.x=p.x+5.9;marker.y=p.y+lane*3.7;
   s.byTeam[1][2].x=Math.max(s.byTeam[1][2].x,p.x+26);
   m.hint='스틱으로 동료를 겨냥해 패스를 성공시키세요.';
   own(s,p);
 }else if(phase==='stop'){
   const q=s.byTeam[1][s.kickoff],deeper=p.role==='GK'?4.6:13.4;
   p.x=deeper;p.y=Y+lane*(p.role==='GK'?1.8:3.7);
   q.x=p.role==='GK'?14.6:19.1;q.y=Y+lane*(p.role==='GK'?4.4:5.3);
   for(const teammate of s.byTeam[0]){
     if(teammate!==p&&teammate.role!=='GK'&&Math.hypot(teammate.x-q.x,teammate.y-q.y)<11)
      teammate.y=clip(q.y-lane*11.8+Math.sin(teammate.i)*4.7,2,66)
   }
   own(s,q);s.p[s.N+8].x=21;s.p[s.N+8].y=Y-lane*9;
   m.hint=p.role==='GK'?'슈팅 코스를 막아 선방하거나 공을 잡으세요.':'공을 가로채거나 태클로 공격을 끊으세요.';
 }else if(p.role==='GK'){
   p.x=10;p.y=Y+lane*5;
   const q=s.byTeam[0][lane===1?10:8];q.x=42;q.y=Y+lane*11;
   s.byTeam[0][s.kickoff].x=59;s.byTeam[0][s.kickoff].y=Y;
   own(s,p);m.hint='열린 측면으로 빠르게 보내 역습을 시작하세요.';
 }else{
   p.x=p.role==='CB'||p.role==='DM'?82:87;p.y=Y+(wing||lane)*7;
   const q=s.byTeam[0][s.kickoff]===p?s.byTeam[0][7]:s.byTeam[0][s.kickoff];q.x=88;q.y=Y-(wing||lane)*3.5;
   for(const v of s.byTeam[1]){
    if(v.role==='GK'){v.x=102;v.y=Y-lane*1.0;continue}
    v.x=clip(v.x+23,78,99);v.y=clip(v.y+lane*1.6,2,66)
   }
   const v=s.byTeam[1][2];v.x=91.7;v.y=Y+(wing||lane)*3.9;
   own(s,p);m.hint='슛으로 끝내거나 더 열린 동료를 찾아보세요.';
 }
 s.selected=s.careerLock;clearLink(s,s.ball.last);s.restartGate=null;s.exempt=null;
 log(s,m.title+' · 조작하면 시작','moment');
}
function finishMoment(s,why,isGoal=false){
 const m=s.moments;if(m.results.length!==m.index)return;
 const a=snapshotMomentStats(s),delta=a[m.phase]-m.before[m.phase],
       linked=m.phase==='finish'&&s.p[s.careerLock].role==='GK'&&a.pass>m.before.pass,
       success=delta>0||linked;
 m.results.push({title:m.title,success,why,side:isGoal?s.scores.at(-1)?.t:null,seconds:Math.max(0,s.play-m.start)});
 s.phase=isGoal?'골':'장면 종료';s.pause=isGoal?GOAL_DWELL:1.02;s.pending={moment:true};
 s.exempt=null;s.restartGate=null;s.off=null;s.queue=[];s.burst=null;
 const b=s.ball;b.owner=null;b.target=null;b.vx=b.vy=b.vz=b.spin=0;b.protect=null;
 if(!isGoal){b.tag=null;b.mark=null;log(s,m.title+' · '+why,'stop')}
}

function restart(s,t,name,x,y,goal=false){
 if(s.drill){endChance(s,goal,goal?'득점':name);return}
 if(s.moments){finishMoment(s,goal?(s.scores.at(-1)?.t===0?'득점':'실점'):name,goal);return}
 s.phase=name;s.pause=goal?GOAL_DWELL:name==='하프타임'?1.45:.83;s.restartGate=null;
 s.pending={t,x,y,ko:name==='하프타임'||name==='킥오프'||goal};
 const b=s.ball;b.protect=null;b.setFlight=null;b.second=null;b.firstTouch=null;b.throwing=false;if(!goal){b.x=x;b.y=y;b.z=BR;}b.vx=b.vy=b.vz=0;b.owner=null;b.last=1-t;b.kicker=b.target=b.tag=b.mark=null;b.spin=0;s.assist=null;
 s.keeperRush=-1;s.helpUntil=-1;s.off=null;s.exempt=null;s.burst=null;clearLink(s,t);s.queue=[];if(!goal)log(s,name,'stop')
}
function setStick(s,x,y,sprint=false,jockey=false,help=false,press=false,touch=false){
 const dead=touch?.065:.1,m=len(x,y);
 if(m<=dead){x=0;y=0}else{const v=clip((m-dead)/(1-dead),0,1)/m;x*=v;y*=v}
 const h=s.held;if(h.x!==x||h.y!==y||h.sprint!==sprint||h.jockey!==jockey||h.help!==help||h.press!==press||h.touch!==touch)
  s.held={x,y,sprint,jockey,help,press,touch};
}
function command(s,type,aim=s.held,power=.58,opts=null){
 if(s.phase!=='live')return;
 if(type==='aerialTap'&&aerialWindow(s)===null)return;
 const a={type,aim:{x:aim.x||0,y:aim.y||0},power:clip(power,0,1),at:s.time};
 if(opts?.feet)a.feet=true;
 if(Number.isInteger(opts?.actor))a.actor=opts.actor;
 if(type==='headerTap'){const receiver=headerWindow(s);if(receiver===null)return;a.receive=receiver;a.power=.50}
 if(type==='aerialTap')a.actor=s.selected;
 s.queue.push(a);if(s.queue.length>5)s.queue.shift()
}
function nearest(a,target){let best=null,k=Infinity;for(const q of a){const dd=d2(q,target);if(dd<k){best=q;k=dd}}return best}
function line(s,t,x=s.ball.x){
 const sign=sg(t);let first=-Infinity,second=-Infinity;
 for(const e of s.byTeam[1-t]){
  const z=sign*e.x;if(z>first){second=first;first=z}else if(z>second)second=z;
 }
 return sign*Math.max(second,sign*x,sign*s.field.F/2);
}
function isOffside(s,p,q){
 const exempt=s.exempt?.id===p.i&&['골킥','코너킥','스로인'].includes(s.exempt.name)&&(!s.exempt.spot||d2(s.exempt.spot,p)<1.25);
 return !s.field.wall&&!exempt&&q.t===p.t&&q.i!==p.i&&sg(q.t)*(q.x-line(s,q.t))>.14
}
function snapshot(s,p){
 s.off=null;if(s.field.wall)return;
 const marks=s.byTeam[p.t].filter(q=>isOffside(s,p,q)).map(q=>({i:q.i,x:q.x,y:q.y}));
 if(marks.length)s.off={t:p.t,x:line(s,p.t),marks,at:s.play};
}
function movementTarget(s,p,q,through){
 const r=d(p,q),b=sg(p.t),{F,H,small}=s.field;
 const seconds=r/(15.6+.28*r), lead=through?.57:.45;
 const x=clip(q.x+q.vx*seconds*lead+(through?b*(small?1.9:3.7):0),.74,F-.74);
 const y=clip(q.y+q.vy*seconds*lead,.75,H-.75);
 return {x,y}
}
function choose(s,p,aim={x:0,y:0},through=false,cpu=false){
 let m=len(aim.x,aim.y),a=m>.16?norm(aim.x,aim.y):{x:p.fx,y:p.fy},best=null;const b=sg(p.t),{F,H,Y,small}=s.field;
 for(const q of s.byTeam[p.t]){
  if(q===p)continue;const {x,y}=movementTarget(s,p,q,through);let dx=x-p.x,dy=y-p.y,r=len(dx,dy);
  if(r<2.02||r>(small?28:49))continue;
  let dot=(dx*a.x+dy*a.y)/r,lane=0,room=8;
  for(const e of s.byTeam[1-p.t]){
   let u=((e.x-p.x)*dx+(e.y-p.y)*dy)/(r*r);
   if(u>.09&&u<.96)lane=Math.max(lane,Math.max(0,1-len(e.x-p.x-u*dx,e.y-p.y-u*dy)/2.55));
   room=Math.min(room,len(e.x-x,e.y-y));
  }
  const off=isOffside(s,p,q);
  let score=dot*(m>.16?(cpu?32:83):28)+b*dx/r*(through?18:10)+room*(cpu?2.75:1.7)-r*.30-lane*(m>.16?(cpu?48:27):41)-
   (m>.16&&dot<.15?20:0)-(q.role==='GK'?13:0)-(off?(cpu?(sg(q.t)*(q.x-line(s,q.t))<1.05?4:64):m>.16?4:23):0);
  if(through&&s.burst?.i===q.i&&s.burst.from===p.i&&dot>0&&!off)score+=m>.16?28:44;
  if(cpu){
   score+=b*dx*.66-Math.abs(y-Y)*.65+(q.shot-69)*.24+(q.control-68)*.16;
   if(!small){
    const plan=s.plans[p.t],gain=b*dx,attY=Math.abs(y-Y),side=Math.abs(p.y-Y),
      flank=q.role==='LW'||q.role==='RW',fastBreak=plan==='counter'&&s.play-s.transitionAt<4.6;
    // Draw a defender inside, then exploit the open winger. Switch play if the near lane is shut.
    if(flank&&side<15&&Math.abs(p.x-F/2)<26&&gain>1.5&&attY>10&&room>2.8)
     score+=Math.min(22,room*2.9)+.43*attY+(plan==='control'?5:0);
    if(side>15&&attY<11&&b*(p.x-F/2)>24)score+=Math.min(16,room*2.4);
    if(fastBreak)score+=gain*.44+(flank?6:0)+(q.speed-75)*.5;
    if(plan==='control')score+=Math.max(-29,12-r*.64)+room*1.6-23*lane-gain*.30;
    if(plan==='pressure')score+=q.role==='ST'?3:0;
   }
  }
  if(!best||score>best.score)best={q,x,y,score,lane,r,off,room};
 }
 return best;
}
function kick(s,p,x,y,v,lift,target,tag,curve=0){
 const b=s.ball,a=norm(x-p.x,y-p.y);if(!a.x&&!a.y)return false;
 b.protect=initialCut(s,p,tag);
 snapshot(s,p);s.exempt=null;s.restartGate=null;b.arrival=null;b.parry=null;b.setFlight=null;b.second=null;b.firstTouch=null;b.throwing=false;b.owner=null;b.last=p.t;b.kicker=p.i;b.target=target??null;b.tag=tag;b.kickAt=s.play;b.spin=curve;b.lock=.22;
 b.x=clip(p.x+.68*a.x,.03,s.field.F-.03);b.y=clip(p.y+.68*a.y,.03,s.field.H-.03);b.z=BR;
 b.vx=a.x*v;b.vy=a.y*v;b.vz=lift;p.wait=.21;p.boot=.24;return true;
}
const THROUGH=new Set(['through','loftedThrough','throughStrong']),AIR=new Set(['loftedThrough','cross','earlyCross','bounceLob','lob','goalKick']),
 PASS=new Set(['pass','driven','through','loftedThrough','throughStrong','cross','earlyCross','bounceLob','givego','flairpass','lob','goalKick']),
 SHOTS=new Set(['shot','chip','finesse','flair']);
function pass(s,p,aim,style='pass',cpu=false,only=null,power=.58){
 if(style==='goalKick'&&(restartSpace(s)?.kind!=='goalKick'||s.ball.owner!==p.i))return false;
 const through=THROUGH.has(style),air=AIR.has(style),lob=style==='lob'||style==='goalKick';let q=choose(s,p,aim,through,cpu);
 if(only)q={q:only,...movementTarget(s,p,only,through),r:d(p,only)};
 if(!only&&!s.field.small&&(style==='cross'||style==='earlyCross')&&Math.abs(p.y-s.field.Y)>11&&(cpu||len(aim.x,aim.y)<.23)){
  const area=s.byTeam[p.t].filter(a=>a!==p&&a.role!=='GK'&&Math.abs(a.y-s.field.Y)<12&&d(a,p)<44&&!isOffside(s,p,a))
   .sort((x,y)=>sg(p.t)*(y.x-x.x)+Math.abs(x.y-s.field.Y)-Math.abs(y.y-s.field.Y)+(y.shot-x.shot)*.21)[0];
  if(area){const pos=movementTarget(s,p,area,false),sgn=sg(p.t),adv=sgn*(area.x-s.field.F*.5);if(adv>17)pos.x=clip(pos.x+sgn*clip((44-adv)*.64,0,4.6),.8,s.field.F-.8);pos.y=mix(pos.y,s.field.Y,.26);q={q:area,...pos,r:d(p,pos)}}
 }
 if(!q)return false;
 if(s.burst?.i===q.q.i&&s.burst?.from===p.i)s.stats[p.t].served++;
 if(through)s.stats[p.t].throughs++;
 if((through&&air)||lob)s.stats[p.t].lofts++;
 const {small}=s.field,fast=style==='driven'||style==='throughStrong',pres=clip((3-d(p,nearest(s.byTeam[1-p.t],p)))/2,0,1);
 const base=(through?17:air?16.5:13.4)+q.r*.25+(p.pass-75)*.037+(fast?4.5:0);
 // Human charge changes pace, not the target. CPU passes and default PC power are unchanged.
 const v=base*(1+(power-.58)*(air?.34:through?.54:.66));
 const drag=.05+.0058*v, flight=-Math.log(Math.max(.12,1-Math.max(0,q.r-1.32)*drag/v))/drag;
 // Put a cross just below head height on the downward leg, not near the apex.
 const lift=style==='bounceLob'?3.45:air?clip(through?flight*4.95+.1:flight*4.905+1.32/Math.max(flight,.41),3,small?6.1:10.45):0;
 const error=(p.role==='GK'&&has(p,'release')?.70:1)*q.r*(.009+(97-p.pass)*.00044+pres*.013+(air?.008:0))*(1+.32*(1-p.stam));
 const dx=(s.rng()+s.rng()-1)*error,dy=(s.rng()+s.rng()-1)*error;
 s.stats[p.t].passes++;if(air&&!through&&!lob)s.stats[p.t].crosses++;
 kick(s,p,q.x+dx,q.y+dy,v,lift,q.q.i,through?'through':lob?'lob':air?'cross':'pass');
 if(air&&!through&&!small){s.ball.arrival={x:q.x+dx,y:q.y+dy,until:s.play+flight+.12}}
 s.burst=null;
 if(style==='givego')s.link.run={i:p.i,until:s.play+2.8,givego:true};
 log(s,(style==='goalKick'?'골킥 · ':style==='lob'?'로빙 · ':'')+p.name+' → '+q.q.name,style);return true
}
function shot(s,p,aim,power=.58,style='shot'){
 let b=sg(p.t),{F,Y,G,small}=s.field,goal=p.t===0?F:0;
 const gap=len(goal-p.x,Y-p.y),finesse=style==='finesse',chip=style==='chip',flair=style==='flair',usable=finesse&&has(p,'place')&&gap<28;
 const pres=clip((3.3-d(p,nearest(s.byTeam[1-p.t],p)))/2.7,0,1), side=clip(p.y-Y,-8,8)/8;
 const wrongFoot=clip(.8-p.fx*b,0,1),pressure=1+.47*pres+.34*(1-p.stam)+(small?0:.27*wrongFoot),angle=clip(Math.abs(p.y-Y)/Math.max(1,gap),0,1);
 const m=len(aim.x,aim.y),guide=m>.24?clip(aim.y/m*1.12,-1,1):-side*.45;
 let targetY=Y+guide*G*.429;
 const err=(.55+(100-p.shot)*.036+gap*.034+angle*.48+(small?0:.12+gap*.009+angle*.18+Math.max(0,power-.76)*1.4))*pressure*(usable?.62:finesse?.78:flair?1.24:1);
 const sweet=!small&&power>=.49&&power<=.72&&style!=='header'&&style!=='chip';
 targetY+=(s.rng()+s.rng()-1)*err*(small?1.42:sweet?1.41:1.84);
 const low=!small&&style==='shot'&&power<.32;if(low)s.stats[p.t].low++;
 const header=style==='header',launchZ=header?s.ball.z:BR;
 const soft=small?.83:1,v=(header?13.3+6.9*power:chip?10.2+7.4*power:finesse?16.8+10.3*power:18.8+13.2*power)*soft*(1+(p.shot-75)*.0029);
 const flight=gap/v, lift=low?.54:header?clip(4.1*flight-(launchZ-1)/Math.max(.18,flight),-1,2.1):chip?clip(flight*4.5+1.1,3.3,8.5):finesse?1.5+power*1.77:1.38+3.65*power+clip(power-.79,0,1)*6;
 const curve=finesse?b*(p.y<Y?1:-1)*(usable?6.4:5.2):0;
 // Approximate travel compensation; curl develops after the initial velocity.
 targetY-=curve*b*flight*flight*.31;
 const chance=clip((.47-.012*gap-.11*angle-.12*pres)*(1+(p.shot-75)*.008),.02,.75);
 const mark={t:p.t,i:p.i,name:p.name,x:p.x,y:p.y,kind:low?'low':style,sweet,at:s.play,round:s.drill?s.drill.index+1:0,xg:chance,delay:s.rng()*(small?.15:.168),read:(s.rng()+s.rng()-1)*(small?.80:1.40),outcome:'miss',v};
 s.shotMap.push(mark);s.stats[p.t].xg+=chance;s.stats[p.t].shots++;if(gap>18)s.stats[p.t].attemptUp++;if(s.careerLock===p.i)s.careerStat.shots++;
 kick(s,p,goal+b*.32,targetY,v,lift,null,'shot',curve*b);s.ball.mark=mark;
 if(header){s.ball.z=launchZ;s.stats[p.t].headers++;p.head=.41;p.boot=0}
 log(s,p.name+' · '+(header?'헤더':low?'낮은 슛':chip?'칩 슛':finesse?'감아차기':flair?'플레어 슛':'슈팅')+(sweet?' · 정밀 ':' ')+Math.round(v*3.6)+' km/h','shot');return true
}

function linkRun(s,p,aim){
 const a=choose(s,p,aim,true);if(!a||s.link.owner!==p.t||s.link.meter<3)return false;
 s.link.meter=0;s.link.receivers=[];s.link.run={i:a.q.i,until:s.play+(has(p,'link')?4.35:3.6)};
 s.stats[p.t].links++;if(s.careerLock===p.i)s.careerStat.links++;log(s,'3인 연결 · '+a.q.name+' 침투','signature');return true
}

/* Game-assigned styles by stable player ID in lineups-remake.js. This is
   roster balance, not a claim that a real player performs a named move.
   The active position must still be an attacking role; names are not keys. */
const DRIBBLE_SKILLS=Object.freeze({
 // Phantom: close-control creators and inside forwards.
 Q113704154:'phantom', // Lamine Yamal
 Q96072055:'phantom', // Jamal Musiala
 Q28445512:'phantom', // Eberechi Eze
 Q30729096:'phantom', // Phil Foden
 Q64736321:'phantom', // Rayan Cherki
 Q99760796:'phantom', // Cole Palmer
 Q19560313:'phantom', // Dani Olmo
 Q94699949:'phantom', // Florian Wirtz
 Q61780902:'phantom', // Khvicha Kvaratskhelia
 Q66241169:'phantom', // Jude Bellingham

 // Lob: a short self-flick while attacking; distinct from a lofted pass.
 Q19509544:'flickLob', // Fede Valverde
 Q59209505:'flickLob', // Jérémy Doku
 Q59306386:'flickLob', // Bukayo Saka
 Q115332579:'flickLob', // Estêvão
 Q62050484:'flickLob', // Michael Olise
 Q99670930:'flickLob', // Bradley Barcola
 Q112170256:'flickLob', // Désiré Doué
 Q108159340:'flickLob', // Arda Güler
 Q65925174:'flickLob', // Xavi Simons
 Q56877051:'flickLob', // Mohammed Kudus

 // Scissors: wider one-on-one attackers and direct carriers.
 Q28973866:'scissors', // Vinícius Júnior
 Q52990659:'scissors', // Antoine Semenyo
 Q111366053:'scissors', // Alejandro Garnacho
 Q30036972:'scissors', // Pedro Neto
 Q28861547:'scissors', // Raphinha
 Q45179405:'scissors', // Anthony Gordon
 Q28531111:'scissors', // Luis Díaz
 Q49561427:'scissors', // Bryan Mbeumo
 Q20851003:'scissors', // Ousmane Dembélé
 Q21621995:'scissors', // Kylian Mbappé

 // Two new usable moves; these are game assignments, not real-world attributions.
 Q42728914:'marseille', // Rodrygo
 Q61598452:'marseille', // Morgan Rogers
 Q100602910:'marseille', // Hugo Ekitike
 Q66801705:'cruyff', // Noni Madueke
 Q27310755:'cruyff', // Kai Havertz
 Q72603655:'cruyff' // Amad
});
const LEGEND_SKILLS=Object.freeze(['phantom','flickLob','scissors','marseille','cruyff']);
const SKILL_TEXT=Object.freeze({phantom:'팬텀',flickLob:'로빙',scissors:'시저스',marseille:'마르세유 턴',cruyff:'크루이프 턴',knock:'치고 달리기'});
function validatedLegendSkill(v){return LEGEND_SKILLS.includes(v)?v:null}
function skillOf(p){
 if(!p||p.role==='GK'||p.job==='GK')return null;
 // Historical roster abilities are game design data, not assertions about a real player.
 const legend=validatedLegendSkill(p.legendSkill);
 if(legend)return ['LW','RW','ST','AM','CF','CM','DM','CDM','CAM','LM','RM','SS'].includes(p.job||p.role)?legend:null;
 return ['LW','RW','ST','AM','CF'].includes(p.job||p.role)&&Object.hasOwn(DRIBBLE_SKILLS,p.uid)?DRIBBLE_SKILLS[p.uid]:null
}
const isTurn=(kind)=>kind==='marseille'||kind==='cruyff';
const easeTurn=u=>{u=clip(u,0,1);return u*u*(3-2*u)};
function turnPose(p,clock){
 const a=p.dMove;if(!a||!isTurn(a.kind)||a.until<=clock||a.at>clock)return null;
 const u=clip((clock-a.at)/(a.until-a.at),0,1), {side,heading,delta}=a;
 if(a.kind==='marseille'){
  // Two sole contacts either side of the back-to-defender phase.
  const first=Math.sin(Math.PI*clip((u-.05)/.43,0,1))**2,
        second=Math.sin(Math.PI*clip((u-.40)/.45,0,1))**2;
  return {kind:a.kind,u,angle:heading+(side*2*Math.PI+delta)*easeTurn(u),side,
    foot:u<.47?side:-side,reach:u<.47?first:second,pull:u<.47?.72:-.56,
    crouch:Math.sin(Math.PI*u)*.68,spread:Math.sin(Math.PI*u)};
 }
 const sell=Math.sin(Math.PI*clip(u/.38,0,1))**2,
       cut=Math.sin(Math.PI*clip((u-.18)/.49,0,1))**2;
 return {kind:a.kind,u,angle:heading-side*.23*sell+delta*easeTurn((u-.26)/.74),side,
   foot:-side,reach:Math.max(sell*.65,cut),pull:mix(.50,-1,easeTurn((u-.20)/.27)),
   crouch:.66*cut+.23*sell,spread:.43*sell+.80*cut};
}
function quickDribble(s,p,aim,which){
 const b=s.ball;let d=norm(aim.x,aim.y);
 const kind=which==='skillDribble'?skillOf(p):'knock';
 if(!p||b.owner!==p.i||p.role==='GK'||!kind||p.wait>.06||s.play<(p.dMove?.ready??0)||len(d.x,d.y)<.9||
   p.stam<(kind==='knock'?.13:.24)||s.exempt?.id===p.i||isTurn(kind)&&(p.fall>0||p.stumble>.13))return false;
 const f=s.field,heading=Math.atan2(p.fy,p.fx),fx=Math.cos(heading),fy=Math.sin(heading);
 let delta=Math.atan2(d.y*fx-d.x*fy,d.x*fx+d.y*fy),side=delta<0?-1:1;
 if(Math.abs(delta)<.04)side=p.y<f.Y?1:p.y>f.Y?-1:1;
 if(kind==='cruyff'){
  if(Math.abs(delta)<Math.PI*.56)delta=side*Math.PI*.69;
  d={x:Math.cos(heading+delta),y:Math.sin(heading+delta)};
 }
 const lead=kind==='flickLob'?2.7:kind==='knock'?2.65:isTurn(kind)?1.35:.95;
 if(p.x+d.x*lead<.66||p.x+d.x*lead>f.F-.66||p.y+d.y*lead<.66||p.y+d.y*lead>f.H-.66)return false;
 const length=kind==='phantom'?.29:kind==='scissors'?.39:kind==='flickLob'?.62:kind==='marseille'?.64:kind==='cruyff'?.53:.49;
 p.dMove={kind,x:d.x,y:d.y,at:s.play,until:s.play+length,chaseUntil:s.play+(kind==='knock'?.98:kind==='flickLob'?1.32:0),flowUntil:s.play+length+(isTurn(kind)?.15:.09),ready:s.play+(kind==='knock'?1.13:isTurn(kind)?2.44:2.24)};
 p.stam=Math.max(0,p.stam-(kind==='knock'?.066:kind==='flickLob'?.106:isTurn(kind)?.098:.083));
 if(isTurn(kind)){
  const bx=b.x-p.x,by=b.y-p.y;
  Object.assign(p.dMove,{heading,side,delta,localX:clip(bx*fx+by*fy,-.9,.95),localY:clip(-bx*fy+by*fx,-.7,.7)});
  p.feint=.12;p.boot=0;p.wait=.09;
 }else{
  p.fx=d.x;p.fy=d.y;
  if(kind==='knock'||kind==='flickLob'){
   const v=(kind==='knock'?8.95+(p.speed-76)*.08:6.9+(p.control-76)*.042)*(f.small?.81:1);
   b.owner=null;b.kicker=p.i;b.target=p.i;b.tag='carry';b.kickAt=s.play;b.lock=kind==='knock'?.245:.32;b.z=BR;b.spin=0;b.arrival=null;b.protect=null;
   b.x=p.x+d.x*.59;b.y=p.y+d.y*.59;b.vx=d.x*v;b.vy=d.y*v;b.vz=kind==='flickLob'?4.8:0;
   p.boot=.24;p.wait=.11;s.off=null;s.assist=null;
  }else{
   p.feint=kind==='phantom'?.22:.27;p.boot=kind==='scissors'?.22:.115;p.wait=.09;
  }
 }
 log(s,p.name+' · '+SKILL_TEXT[kind],kind==='knock'?'knock':'skill');return true
}
function dribbleMove(p,dx,dy,clock){
 const a=p.dMove;if(!a||a.kind==='knock'||a.kind==='flickLob')return{x:dx,y:dy};
 if(a.until<clock){
  if(clock<a.flowUntil&&len(dx,dy)<.13){
   const u=easeTurn((a.flowUntil-clock)/(a.flowUntil-a.until));
   return{x:a.x*u*.48,y:a.y*u*.48};
  }return{x:dx,y:dy};
 }
 if(isTurn(a.kind)){
  const u=clip((clock-a.at)/(a.until-a.at),0,1);
  const step=a.kind==='marseille'?easeTurn((u-.13)/.77):easeTurn((u-.26)/.64);
  const start=a.kind==='marseille'?.33:.37;
  const fx=Math.cos(a.heading),fy=Math.sin(a.heading);
  const side=Math.sin(Math.PI*clip(u*1.15,0,1))*a.side*(a.kind==='marseille'?.25:.075);
  const exitBlend=easeTurn((u-.72)/.28),hasInput=len(dx,dy)>.13;
  const hold=hasInput?exitBlend:exitBlend*.38,mag=.83;
  return {x:clip((fx*start*(1-step)+a.x*mag*step-fy*side)*(1-hold)+dx*hold,-1,1),
    y:clip((fy*start*(1-step)+a.y*mag*step+fx*side)*(1-hold)+dy*hold,-1,1)};
 }
 const elapsed=clock-a.at,side=elapsed<(a.kind==='phantom'?.078:.124)?-.60:0,mag=side?(a.kind==='scissors'?.64:.83):1;
 return{x:clip((a.x*mag-a.y*side)*.80+dx*.20,-1,1),y:clip((a.y*mag+a.x*side)*.80+dy*.20,-1,1)}
}
function turnTouch(a,clock,normalX,normalY){
 if(!a||!isTurn(a.kind)||clock>=a.until)return null;
 const u=clip((clock-a.at)/(a.until-a.at),0,1),fx=Math.cos(a.heading),fy=Math.sin(a.heading);
 // Roulette drags rearward then changes sole; Cruyff first presents the pass and hooks behind the planted leg.
 const keys=a.kind==='marseille'?[[0,a.localX,a.localY],[.24,.35,-.12*a.side],[.53,-.49,.30*a.side],[.78,.02,.55*a.side]]:
  [[0,a.localX,a.localY],[.23,.68,-.25*a.side],[.49,-.58,-.14*a.side],[.73,-.46,.42*a.side]];
 const last=keys.at(-1);let x=last[1],y=last[2];
 for(let i=1;i<keys.length;i++)if(u<=keys[i][0]){
  const from=keys[i-1],to=keys[i],v=easeTurn((u-from[0])/(to[0]-from[0]));
  x=mix(from[1],to[1],v);y=mix(from[2],to[2],v);break;
 }
 const finish=easeTurn((u-last[0])/(1-last[0]));
 return{x:mix(fx*x-fy*y,normalX,finish),y:mix(fy*x+fx*y,normalY,finish)};
}

function tackle(s,p,style='tackle'){
 const b=s.ball,q=b.owner==null?null:s.p[b.owner];if(!q||q.t===p.t||p.wait>0||protectedRestart(s)||noRestartTackle(s,q))return false;
 const slide=style==='slide',hard=style==='hardTackle';
 const controls=(a)=>!s.autoHome&&a.t===0&&a.i===(s.careerLock??s.selected),
  user=controls(p),cpuVsUser=p.t===1&&controls(q);
 p.wait=slide?.98:hard?.76:user?.41:cpuVsUser?.65:.49;
 if(slide){p.sliding=.36;p.vx+=p.fx*2;p.vy+=p.fy*2;}else p.boot=.17;
 const dx=q.x-p.x,dy=q.y-p.y,n=len(dx,dy),forward=(dx*p.fx+dy*p.fy)/Math.max(n,.01);
 const difficulty=!s.autoHome&&p.t===1?(s.level==='easy'?-.19:s.level==='hard'?.09:0):0;
 const recovery=cpuVsUser?clip(((q.recoveryUntil||0)-s.play)/.64,0,1):0;
 const win=clip(.59+difficulty+(user?.13:cpuVsUser?-.17-.16*recovery:0)+(p.def-(q.control??q.balance))*.009+clip(((p.physical??72)-(q.physical??72))*.002,-.08,.08)+(has(p,'slideProof')&&forward>.3?.09:0)+(slide?.12:hard?.075:0)-(q.hold<.28?.17:0)-(q.shield?.26:0)-(q.feint>0?.28:0),.11,.93);
 if(n<(slide?2.53:hard?1.84:1.62)+(user?.17:cpuVsUser?-.12:0)&&forward>(slide?.28:user?-.32:-.24)&&s.rng()<win){
   own(s,p);if(user)p.recoveryUntil=s.play+.64;clearLink(s,p.t);s.stats[p.t].tackles++;p.stops++;
   if(s.careerLock===p.i){s.careerStat.tackles++;s.careerStat.recoveries++}
   s.assist=null;log(s,p.name+' 탈취','tackle');return true
 }
 if(n<(slide?2:hard?1.65:1.15)&&forward<(slide?.4:hard?.16:-.4)&&s.rng()<(slide?.82:hard?.62:.48)){restart(s,q.t,'프리킥',q.x,q.y);return true}
 return true
}
function apply(s){
 const b=s.ball,p=s.p[s.selected],q=b.owner==null?null:s.p[b.owner];
 if(!s.queue.length)return;
 const a=s.queue.shift();if(s.time-a.at>((a.turnAt!==undefined&&a.turnAt===p.dMove?.at) ? .53 : .34))return;
 if(a.type==='aerialTap'){if(a.actor===p.i&&aerialWindow(s)===p.i)p.airAt=s.time;return}
 const restart=setPiece(s);
 if(restart){
  if(restart.t!==0)return;
  if(a.type==='restartShort'||a.type==='pass')launchSetPiece(s,restart,false,a.aim,a.power);
  if(['restartLong','goalKick','lob','cross','loftedThrough'].includes(a.type))launchSetPiece(s,restart,true,a.aim,a.power);
  return
 }
 if(a.type==='knockOn'||a.type==='skillDribble'){
  if(q===p&&(a.actor===undefined||a.actor===p.i))quickDribble(s,p,a.aim,a.type);
  return;
 }
 if(a.type==='headerTap'){
  if(!q&&b.tag==='cross'&&b.last===0&&b.target===a.receive)s.queue.unshift(a);
  return;
 }
 if(q===p&&isTurn(p.dMove?.kind)&&s.play<p.dMove.at+(p.dMove.until-p.dMove.at)*.64&&(PASS.has(a.type)||SHOTS.has(a.type))){
  // Short, bounded buffer while the ball is behind the support leg; no delay once the exit step starts.
  a.turnAt=p.dMove.at;s.queue.unshift(a);return;
 }
 if(!q&&b.last===0&&b.target!==null&&(PASS.has(a.type)||SHOTS.has(a.type))){
   // One-touch input buffering: only execute when the intended receiver controls it.
   a.receive=b.target;s.queue.unshift(a);return;
 }
 if(a.receive!=null&&q?.i!==a.receive)return;
 if(s.careerLock!==null&&q?.t===0&&q!==p){
   // Player lock: ask for a particular delivery or signal a teammate to finish. Never take over the teammate.
   if(a.type==='support'||a.type==='link'){
    if(p.role==='GK'){log(s,'후방 패스는 S · 패스 요청','support');return}
    if(a.type==='link'&&s.link.owner===p.t&&s.link.meter>=3){
      s.link.meter=0;s.link.receivers=[];s.link.run={i:p.i,until:s.play+(has(p,'link')?4.35:3.6)};
      s.stats[p.t].links++;s.careerStat.links++;log(s,p.name+' 침투 · 스루로 요청','signature')
    }else{s.link.support={i:p.i,until:s.play+2.2};log(s,p.name+' 패스 받으러 이동','support')}
   }else if(q.wait>.08&&(PASS.has(a.type)||SHOTS.has(a.type)))log(s,q.name+' 볼을 잡는 중','support');
   else if(PASS.has(a.type)){
    if(d(q,p)<(AIR.has(a.type)?55:42))pass(s,q,a.aim,a.type,false,p,a.power);
    else log(s,'멀어요 · 동료 가까이 이동하세요','support')
   }else if(SHOTS.has(a.type)){
    if(q.role!=='GK'&&Math.hypot(s.field.F-q.x,s.field.Y-q.y)<28)shot(s,q,a.aim,clip(a.power,.35,.94),a.type);
    else log(s,'슛 요청은 골문 28m 안에서','support')
   }
   return;
 }
 if(['switch','switchDir'].includes(a.type)&&s.careerLock!==null){
   if(q?.t!==0){s.helpUntil=s.play+1.4;log(s,'동료 압박 요청','support')}
   return
 }
 if(a.type==='switchDir'&&q?.t!==0&&Math.hypot(a.aim.x,a.aim.y)>.1){
   const v=norm(a.aim.x,a.aim.y),choices=s.byTeam[0].filter(u=>u!==p&&u.role!=='GK').map(u=>{const dx=u.x-p.x,dy=u.y-p.y,l=Math.hypot(dx,dy),cos=(dx*v.x+dy*v.y)/Math.max(.01,l);return{u,cos,score:l+(1-cos)*22}}).filter(x=>x.cos>.22).sort((a,b)=>a.score-b.score);
   if(choices.length){s.selected=choices[0].u.i;s.switchUntil=s.play+1.6}return
 }
 if(a.type==='switch'&&q?.t!==0){
   const options=s.byTeam[0].slice(1).sort((u,v)=>d2(u,b)-d2(v,b));
   s.selected=(options[0]===p?options[1]:options[0]).i;s.switchUntil=s.play+1.6;return
 }
 if(q?.t===0){
   if(SHOTS.has(a.type))shot(s,q,a.aim,a.power,a.type);
   if(PASS.has(a.type))pass(s,q,a.aim,a.type,false,null,a.power);
   if(a.type==='link')linkRun(s,q,a.aim);
   if(a.type==='feint'&&q.feint<=0){q.feint=.35;log(s,q.name+' · 방향 전환','skill')}
   if(a.type==='support'){
    const target=nearest(s.byTeam[0].filter(x=>x.role!=='GK'&&x!==q&&d2(x,q)>16),q);
    if(target)s.link.support={i:target.i,until:s.play+2.5};
   }
 }
 else if(['tackle','slide','hardTackle'].includes(a.type))tackle(s,p,a.type);
 else if(a.type==='keeper'){s.keeperRush=s.play+1.35;log(s,'골키퍼 앞으로','keeper')}
 else if(a.type==='help'){s.helpUntil=s.play+1.4;}
}
function move(p,dx,dy,dt,target,sprint,dribble,field,jockey=false,now=0,touch=false,controlled=false){
 const m=len(dx,dy),u=m>.001?1/m:0;
 const max=(6.97+(p.speed-70)*.052)*(field.small?.86:1)*(p.role==='GK'&&field.small?.72:1)*(dribble?.9:1)*(sprint&&p.stam>.08?(controlled?1.29:1.17):1)*(jockey?.68:1)*(p.feint>0?1.09:1)*(p.sliding>0?.65:1)*(.87+.13*Math.min(1,p.stam*2.4))*(1-.15*p.load);
 let requested=target?clip(m*3.05,0,max):max*Math.min(1,m);
 const cur=len(p.vx,p.vy),alignment=cur>.1?(dx*u*p.vx+dy*u*p.vy)/cur:1;
 const turn=m>.13&&cur>1&&alignment<0;
 // In a fast reversal, brake in the old direction until the planted foot can redirect it.
 const plant=!field.small&&p.role!=='GK'&&!jockey&&!p.feint&&m>.32&&alignment<.18&&
   (cur>5.1&&(sprint||cur>6.8)||p.plantUntil>now&&cur>1.2);
 if(plant&&!(p.plantUntil>now)){
  p.plantUntil=now+.14;
  const k=p.cycle<.42||p.cycle>.92?1:-1,n={x:p.vx/cur,y:p.vy/cur};
  // One sole remains in world space through braking; the other can step round it.
  p.plantFoot={k,x:p.x+n.x*.48-n.y*k*.19,y:p.y+n.y*.48+n.x*k*.19,at:now};
 }
 if(plant)requested=0;
 if(p.fall>0)requested*=.23;
 else if(p.stumble>0)requested*=1-.46*clip(p.stumble/.20,0,1);
 if(dribble&&p.settleUntil>now)requested*=.64;
 const ax=dx*u*requested,ay=dy*u*requested;
 const response=plant?38:turn?29:m>.1?(controlled&&sprint&&cur<6.4?34:touch&&cur<4.25?30:24):32;
 const accelFactor=m>.1&&!plant&&!turn?1+((p.accel??72)-72)*.012:1;
 const a=Math.max(11,response*accelFactor+(p.feint>0?16:0)+(has(p,'pivot')&&turn?6:0));
 const k=Math.min(1,a*dt/Math.max(.001,len(ax-p.vx,ay-p.vy)));
 p.vx+=(ax-p.vx)*k;p.vy+=(ay-p.vy)*k;
 p.x=clip(p.x+p.vx*dt,.52,field.F-.52);p.y=clip(p.y+p.vy*dt,.52,field.H-.52);
 p.load=clip(p.load+cur*dt*(sprint?.00118:.000535)*(1.05-(p.fitness-70)*.009),0,.78);
 p.stam=clip(p.stam+dt*(sprint&&cur>5.2?-.112+(p.fitness-75)*.0014:cur<3?.074:.034),0,1-p.load);
 if(m>.12){
  const x=dx*u,y=dy*u;let angle=Math.atan2(y*p.fx-x*p.fy,x*p.fx+y*p.fy);
  angle=clip(angle,-dt*(p.feint?26:plant?5.8:12.5),dt*(p.feint?26:plant?5.8:12.5));
  const co=Math.cos(angle),si=Math.sin(angle),fx=co*p.fx-si*p.fy;
  p.fy=si*p.fx+co*p.fy;p.fx=fx;
 }
 p.cycle=(p.cycle+dt*cur*.333)%1;
}
function separate(s){
 const {F,H,small}=s.field,size=small?.78:.94;
 for(let i=0;i<s.p.length;i++){
  const p=s.p[i];
  for(let j=i+1;j<s.p.length;j++){
   const q=s.p[j],dx=q.x-p.x;if(Math.abs(dx)>size)continue;
   const dy=q.y-p.y;if(Math.abs(dy)>size)continue;
   const rr=len(dx,dy);if(rr>=size)continue;
   const push=(size-rr)*.49,nx=rr>1e-5?dx/rr:1,ny=rr>1e-5?dy/rr:0;
   let lean=p.shield?.59:q.shield?1.41:1;
   if(p.t!==q.t&&p.role!=='GK'&&q.role!=='GK'&&!p.sliding&&!q.sliding&&!s.exempt){
    const strength=(p.physical??72)-(q.physical??72)+(p.shield?9:0)-(q.shield?9:0);
    lean=clip(lean-strength*.009,.36,1.64);
    const closing=(p.vx-q.vx)*nx+(p.vy-q.vy)*ny;
    if(closing>2.45){
     // Transfer bounded contact momentum without changing possession or foul rules.
     const impulse=clip((closing-2.45)*.15,0,.69);
     p.vx-=nx*impulse*lean;p.vy-=ny*impulse*lean;
     q.vx+=nx*impulse*(2-lean);q.vy+=ny*impulse*(2-lean);
     for(const [a,weight] of [[p,lean],[q,2-lean]]){
      const shock=closing*weight,stability=(a.balance??73)-73;
      if(a.contactWait>0||shock<4.5+stability*.060)continue;
      a.stumble=clip(.16+(shock-4.5)*.026-stability*.003,.09,.34);
      a.fall=shock>8.4+stability*.080?clip(.30+(shock-8.4)*.018-stability*.003,.22,.52):0;
      a.contactSide=Math.sign(a.fx*ny-a.fy*nx)*(a===p?-1:1)||(a.i%2?-1:1);
      a.contactWait=.58;
     }
    }
   }
   p.x=clip(p.x-push*nx*lean,.5,F-.5);p.y=clip(p.y-push*ny*lean,.5,H-.5);
   q.x=clip(q.x+push*nx*(2-lean),.5,F-.5);q.y=clip(q.y+push*ny*(2-lean),.5,H-.5);
  }
 }
}
function keeperSecondBall(s,p,b){
 if(b.owner!=null||!b.second||s.play-b.second.at>4||b.tag==='shot'||p.t===0&&s.keeperRush>s.play)return null;
 const f=s.field,ownGoal=p.t?f.F:0,rate=f.small?.32:.40;
 const air=Math.max(0,b.z-BR),eta=clip((b.vz+Math.sqrt(b.vz*b.vz+19.62*air))/9.81,.07,rate);
 const target={x:clip(b.x+b.vx*eta*.91,.70,f.F-.70),y:clip(b.y+b.vy*eta*.91,.70,f.H-.70)};
 const playable=Math.abs(target.x-ownGoal)<(f.small?6.7:15.8)&&Math.abs(target.y-f.Y)<(f.small?5.1:18.6);
 const reach=(f.small?2.85:3.75)+(p.def-75)*.016+eta*(f.small?2.35:3.1);
 const claim=playable&&(d2(p,target)<reach*reach||d2(p,b)<1.25);
 if(claim)return{...target,claim:true};
 const depth=f.small?.92:1.75;
 return{x:p.t?f.F-depth:depth,y:clip(f.Y+(b.y-f.Y)*.11,f.Y-f.G*.42,f.Y+f.G*.42),claim:false};
}
function rivalJustReceived(s,p,owner){return owner&&owner.t!==p.t&&d2(p,owner)<110}
function mark(s,t,b){
 let p1,p2,r1=Infinity,r2=Infinity;
 for(let i=t*s.N+1,end=i+s.N-1;i<end;i++){
  const p=s.p[i],v=d2(p,b);
  if(v<r1){p2=p1;r2=r1;p1=p;r1=v}else if(v<r2){p2=p;r2=v}
 }
 return [p1,p2]
}
function resume(s){
 const e=s.pending,f=s.field,{F,H,small,Y}=f;s.pending=null;
 if(!e)return start(s,(s.half+1)%2);
 if(e.challenge)return nextChance(s);
 if(e.moment)return nextMoment(s);
 coach(s,1);if(s.autoHome)coach(s,0);applySubs(s);
 if(s.phase==='하프타임')for(const p of s.p){p.load*=.8;p.stam=Math.min(1-p.load,p.stam+.23)}
 if(e.ko)return start(s,e.t);
 s.decision=null;const name=s.phase,p=name==='골킥'?s.byTeam[e.t][0]:nearest(s.byTeam[e.t].slice(1),e);
 p.x=clip(e.x,.7,F-.7);p.y=clip(e.y,.7,H-.7);p.vx=p.vy=0;p.wait=0;p.fx=sg(p.t);p.fy=0;
 const c=name==='코너킥';
 if(c||name==='스로인'){
   const n=norm(c?sg(p.t)*-6:sg(p.t)*3,Y-e.y);p.fx=n.x;p.fy=n.y;
 }
 if(name==='스로인'){
   const support=nearest(s.byTeam[p.t].filter(q=>q!==p&&q.role!=='GK'),p);
   if(support&&d2(support,p)>12.4**2){
    // A thrower always has one short outlet at the restart, not only the distant winger.
    const aim=norm(support.x-p.x,(Y-p.y)*.24+(support.y-p.y)*.47);
    support.x=clip(p.x+aim.x*8.8,1,F-1);support.y=clip(p.y+aim.y*8.8,2.3,H-2.3);
    support.vx=support.vy=0;
   }
 }
 if(c){
   const target=s.byTeam[p.t][s.kickoff]===p?s.byTeam[p.t][5]:s.byTeam[p.t][s.kickoff];
   target.x=p.t?10:F-10;target.y=Y;target.vx=target.vy=0;
 }
 for(const q of s.byTeam[1-e.t]){
  if(q.role==='GK')continue;
  const range=small?3.2:name==='스로인'?2.05:9.17;
  if(d2(p,q)<range*range){
    const n=norm(q.x-p.x||sg(p.t),q.y-p.y);
    q.x=clip(p.x+n.x*range,.8,F-.8);q.y=clip(p.y+n.y*range,.8,H-.8);
    if(d2(p,q)<range*range-.01){
      const axis=norm(F/2-p.x,Y-p.y);q.x=p.x+axis.x*range;q.y=p.y+axis.y*range
    }
    q.vx=q.vy=0
  }
 }
 own(s,p);s.phase='live';s.exempt={id:p.i,name,spot:{x:p.x,y:p.y}};s.queue=[];
 if(name==='골킥'||name==='스로인'||name==='코너킥'||name==='프리킥')armRestart(s,p,name);
 if(heldFreeKick(s)){
  // Align the dead ball with the designated taker's kick origin, not their dribble offset.
  s.ball.x=p.x;s.ball.y=p.y;
  p.dMove=null;p.plantFoot=null;p.plantUntil=0;
  shieldSpace(s);
 }
}
// The receiver can go too early. Initiate one diagonal run only when the carrier
// can see the forward and somebody else can offer a safe short pass.
function senseRun(s,p,bound){
 if(s.field.small||s.drill||!p||p.role==='GK'||s.exempt||s.link.run?.until>s.play||p.hold<.10)return;
 if(s.burst||s.play<s.nextBurst[p.t])return;
 const side=sg(p.t),goal=p.t?0:s.field.F,space=side*(goal-p.x),Y=s.field.Y,plan=s.plans[p.t];
 if(space<24||space>67||side*p.fx<-.14||Math.abs(p.y-Y)>26)return;
 let best=0,target;
 for(const i of [9,8,10,7]){
   const q=s.byTeam[p.t][i];if(q===p||q.stam<.18)continue;
   const gain=side*(q.x-p.x),toLine=side*(bound-q.x),wide=Math.abs(q.y-p.y),distance=d(p,q);
   if(gain<4||distance>38||toLine<.13||toLine>8.3||wide>26||q===s.p[s.careerLock])continue;
   const score=23-toLine-.24*wide+.18*(q.speed-70)+.07*(q.shot-70)+q.stam*1.9-.16*distance;
   if(score>best){target=q;best=score}
 }
 if(!target)return;
 const rate=s.team[p.t].sprint90||102;
 const wing=target.role==='ST'?(p.y<Y?1:-1):target.y<Y?-1:1;
 const destY=target.role==='ST'?Y+wing*5.1:mix(target.y,Y,.46);
 s.burst={i:target.i,t:p.t,from:p.i,until:s.play+1.88,y:destY,
  send:s.play+.24+clip((side*(bound-target.x)-2.6)*.074,0,.4)+s.rng()*.32};
 s.nextBurst[p.t]=s.play+(plan==='counter'?3.35:plan==='control'?5.25:4.12)*clip(102/rate,.8,1.16);
 s.stats[p.t].runs++;
}
function supply(s,p,style='through'){
 const q=s.p[s.burst.i],side=sg(p.t),b=s.burst;
 if(!q||p.t!==q.t||b.from!==p.i)return false;
 const lag=side*(q.x-line(s,p.t)),gain=side*(q.x-p.x);
 // The AI has a human-sized release window. It cannot foresee a defender stepping up.
 if(lag>1.75||gain<.7||d(p,q)>42||Math.abs(q.y-p.y)>26)return false;
 let cover=0;const dx=q.x-p.x,dy=q.y-p.y;
 for(const e of s.byTeam[1-p.t]){
  const f=((e.x-p.x)*dx+(e.y-p.y)*dy)/(dx*dx+dy*dy);
  if(f>.05&&f<.88&&len(e.x-p.x-f*dx,e.y-p.y-f*dy)<1.18)cover++;
 }
 if(cover>1||cover===1&&gain<14)return false;
 const ok=pass(s,p,{x:side,y:0},cover?'loftedThrough':style,true,q);return ok
}
function cutback(s,p){
 const side=sg(p.t),Y=s.field.Y,goal=p.t?0:s.field.F;
 let best=0,q;
 for(const target of s.byTeam[p.t]){
  const lag=side*(p.x-target.x),gap=Math.abs(target.x-goal);
  if(lag<.35||lag>15||gap>23.6||Math.abs(target.y-Y)>10||target.role==='GK'||target===p)continue;
  const room=d(target,nearest(s.byTeam[1-p.t],target)),score=Math.min(5,room)*2.5+.16*(target.shot-72)-Math.abs(gap-11)*.45;
  if(room>1.15&&score>best){q=target;best=score}
 }
 if(q&&pass(s,p,{x:-side*.1,y:Y-p.y},'driven',true,q)){s.stats[p.t].cutbacks++;return true}
 return false
}
function tick(s,dt=STEP){
 const m=s.moments;
 if(m&&s.phase==='live'&&m.waiting){
  // An old held stick cannot silently start the next scene; fresh movement or a command can.
  const moving=len(s.held.x,s.held.y)>.14||s.held.press;
  if(!moving)m.armed=true;
  if(s.queue.length||m.armed&&moving||s.autoHome){m.waiting=false;log(s,m.title,'start')}
  else return;
 }
 stepMatch(s,dt);
 if(!m||s.phase!=='live')return;
 const line=snapshotMomentStats(s);
 if(m.phase==='stop'&&line.stop>m.before.stop)finishMoment(s,'공격 저지');
 else if(m.phase==='pass'&&line.pass>m.before.pass)finishMoment(s,'패스 연결');
 else if(s.play-m.start>=m.duration)finishMoment(s,'시간 종료');
}
// Corners and free kicks remain dead indefinitely for a human taker. The CPU takes
// a normal kick after its setup delay; the kick itself clears the entire restart.
function waitForFreeKick(s,r){
 const p=s.p[r.i],b=s.ball,cpu=s.autoHome||p.t===1||s.careerLock!==null&&s.careerLock!==p.i;
 p.x=b.x=r.x;p.y=b.y=r.y;p.vx=p.vy=b.vx=b.vy=b.vz=0;b.z=BR;
 if(!cpu){
  const a=s.queue.shift();
  if(a&&s.time-a.at<=.34){
   if(SHOTS.has(a.type))shot(s,p,a.aim,a.power,a.type);
   else if(PASS.has(a.type))pass(s,p,a.aim,a.type,false,null,a.power);
  }
 }else{
  // Do not let a defensive press buffered before the whistle act on the release frame.
  s.queue=[];
  if(s.time>=r.until){
   const f=s.field,goal=p.t?0:f.F,aim={x:r.name==='코너킥'?0:sg(p.t),y:0};
   const closer=r.name==='프리킥'&&len(goal-p.x,f.Y-p.y)<(f.small?10:27)&&Math.abs(f.Y-p.y)<(f.small?6:14);
   if(closer)shot(s,p,aim,.59,'shot');
   else if(!pass(s,p,aim,r.name==='코너킥'?'cross':'pass',true))shot(s,p,aim,.53,'shot');
  }
 }
 return b.owner===r.i
}
function stepMatch(s,dt){
 if(s.phase==='final')return;
 const f=s.field,{F,H,Y,small}=f,mid=F/2;s.time+=dt;
 for(const p of s.p){
  p.stumble=Math.max(0,p.stumble-dt);p.fall=Math.max(0,p.fall-dt);p.contactWait=Math.max(0,p.contactWait-dt);p.wait=Math.max(0,p.wait-dt);p.feint=Math.max(0,p.feint-dt);p.sliding=Math.max(0,p.sliding-dt);p.throwAnim=Math.max(0,(p.throwAnim||0)-dt);p.head=Math.max(0,(p.head||0)-dt);p.boot=Math.max(0,p.boot-dt);p.dive=Math.max(0,p.dive-dt);p.shield=false;
 }
 if(s.phase!=='live'){s.pause-=dt;if(s.pause<=0)resume(s);return}
 shieldSpace(s);
 const heldKick=heldFreeKick(s);if(heldKick&&waitForFreeKick(s,heldKick))return;
 const special=setPiece(s);
 if(special){
  apply(s);
  if(setPiece(s)){
   const timer=s.restartGate?.until??s.time;
   if(s.time<timer)return;
   const keeper=special.kind==='goalKick',p=special.p,friends=s.byTeam[p.t].filter(q=>q!==p&&q.role!=='GK');
   const free=friends.some(q=>d(p,q)<(keeper?23:12)&&d(nearest(s.byTeam[1-p.t],q),q)>3.2);
   launchSetPiece(s,special,!free||s.plans[p.t]==='counter',null,.57);
  }
 }
 const waiting=protectedRestart(s);
 if(waiting){
   // Apply a legitimate kick before the deadline. Opponents can switch, not press.
   apply(s);if(s.phase!=='live')return;
   const acted=s.ball.owner!==waiting.i;
   const moved=waiting.t===0&&waiting.i===s.selected&&!s.autoHome&&len(s.held.x,s.held.y)>.14;
   if(!acted&&!moved)return;
 }
 s.restartGate=null;
 s.play+=dt;
 if(s.link.receivers.length&&s.play-s.link.receivers[0].at>7){s.link.receivers.shift();s.link.meter=Math.min(3,s.link.receivers.length)}
 if(s.drill&&(s.play-s.drill.start>=10||s.ball.owner!=null&&s.p[s.ball.owner].t===1)){endChance(s,false,s.play-s.drill.start>=10?'시간 종료':'수비 성공');return}
 if(!s.drill&&!s.moments&&s.play>=s.duration){s.play=s.duration;s.phase='final';s.ball.protect=null;log(s,'경기 종료','final');return}
 if(!s.drill&&!s.moments&&s.half===1&&s.play>=s.duration/2){s.half=2;restart(s,1,'하프타임',mid,Y);return}
 if(!waiting)apply(s);if(s.phase!=='live')return;
 const b=s.ball;
 if(s.held.press&&!s.autoHome&&b.owner!=null&&s.p[b.owner].t===1){
  const p=s.p[s.selected],q=s.p[b.owner],heading=norm(q.x-p.x,q.y-p.y),h=s.held;
  if(d2(p,q)<2.75&&(p.fx*heading.x+p.fy*heading.y)>.16&&
    (len(h.x,h.y)<.10||h.x*heading.x+h.y*heading.y>.22)&&p.wait<=0)tackle(s,p);
  if(s.phase!=='live')return;
 }
 const owner=b.owner==null?null:s.p[b.owner],flight=b.setFlight;if(owner)owner.hold+=dt;
 // Each side commits just one nearby player to the contested drop; others keep shape.
 const second=b.second&&!owner&&s.play-b.second.at<1.4?b.second:null;
 const bounce=second?clip((b.vz+Math.sqrt(Math.max(0,b.vz*b.vz+19.62*Math.max(0,b.z-BR))))/9.81,.04,.58):0;
 const drop=second?{x:clip(b.x+b.vx*bounce*.89,.72,F-.72),y:clip(b.y+b.vy*bounce*.89,.72,H-.72)}:null;
 const sweepers=drop?s.byTeam.map(group=>nearest(group.filter(p=>p.role!=='GK'&&(p.i!==b.kicker||b.lock<=0)),drop)):[];
 const attack=owner?.t??b.last,marks=[mark(s,0,b),mark(s,1,b)],offX=line(s,attack);
 s.stats[attack].possession+=dt;
 if(s.burst&&(s.burst.until<s.play||owner?.i!==s.burst.from||s.link.run?.until>s.play))s.burst=null;
 senseRun(s,owner,offX);
 for(const p of s.p){
   const drift=s.careerLock===p.i&&p!==owner&&!s.held.sprint&&!s.held.jockey&&Math.hypot(s.held.x||0,s.held.y||0)<.13;
   const secondKeep=p.role==='GK'?keeperSecondBall(s,p,b):null;
   const handsOff=secondKeep&&!s.held.sprint&&!s.held.press&&!s.held.jockey&&len(s.held.x,s.held.y)<.12;
   const ai=p.t===1||s.autoHome||p.i!==s.selected||drift||handsOff,side=sg(p.t),dribble=p===owner;
   if(!ai){
    p.shield=dribble&&s.held.jockey;let {x:dx,y:dy}=s.held;
    if(flight&&(p.i===flight.primary||p.i===flight.rival)&&len(dx,dy)<.10&&s.careerLock===null){
     dx=clip((flight.x-p.x)*.54,-1,1);dy=clip((flight.y-p.y)*.54,-1,1);
    }
    const pressing=s.held.press&&!dribble&&(owner?.t===1||!owner)&&(p.role!=='GK'||d2(p,b)<25);
    if(pressing){
     const manual=len(dx,dy),lead=owner?.t===1 ? .091 : .044,tx=b.x+b.vx*lead,ty=b.y+b.vy*lead;
     const vx=tx-p.x,vy=ty-p.y,gap=len(vx,vy),heading=norm(vx,vy);
     // Neutral stick assists the run. A directional stick remains fully authoritative.
     if(manual<.10&&gap>.62){dx=heading.x*Math.min(1,gap*.99);dy=heading.y*Math.min(1,gap*.99)}
    }
    if(s.held.jockey&&owner?.t===1&&d2(p,b)<190){
     // Match up between the dribbler and the centre of our goal; manual stick steers the cover lane.
     const cover=norm(-b.x,Y-b.y),gap=small?1.55:2.18;
     dx=clip(dx*.68+(b.x+cover.x*gap-p.x)*.55,-1,1);dy=clip(dy*.68+(b.y+cover.y*gap-p.y)*.55,-1,1);
    }
    const carry=p.dMove?.chaseUntil>s.play&&b.kicker===p.i&&b.target===p.i;
    // The first two steps follow the knock-on. A deliberate stick input can still abort/steer the chase.
    if(carry&&len(dx,dy)<.12){
     const gap=d(p,b),guided=norm(b.x+b.vx*.055-p.x,b.y+b.vy*.055-p.y);
     dx=guided.x*Math.min(1,gap*1.45);dy=guided.y*Math.min(1,gap*1.45);
    }
    const aim=dribble?dribbleMove(p,dx,dy,s.play):{x:dx,y:dy};
    move(p,aim.x,aim.y,dt,false,s.held.sprint||(carry&&p.dMove.kind==='knock'),s.ball.owner===p.i,f,s.held.jockey,s.play,s.held.touch,true);
    if(!dribble&&s.held.jockey){const look=norm(b.x-p.x,b.y-p.y);if(look.x||look.y){p.fx=look.x;p.fy=look.y}}
    continue;
   }
   const plan=plans[s.plans[p.t]]||plans.balanced,ahead=p.t===attack,rank=marks[p.t].indexOf(p),
    loose=!owner&&!drop&&(!b.tag||len(b.vx,b.vy)<3||s.play-b.kickAt>1.85),
    role=p.job||p.role,late=role==='CM'||role==='AM',
    isAtt=p.role==='LW'||p.role==='ST'||p.role==='RW',isBack=role==='CB'||p.role==='LB'||p.role==='RB';
   let x=p.hx+clip((b.x-mid)*.49,-F*.22,F*.22)+side*(ahead?1:.6)*plan.line*F,
       y=Y+(p.hy-Y)*(ahead?plan.width:small?.83:.76)+clip((b.y-Y)*(ahead?.27:.38),-H*.17,H*.17),sprint=false;
   if(!small&&ahead){
     // A 4-1-4-1 becomes 4-3-3 on the break. A low defensive line must not pin both wingers behind their striker.
     const breakaway=s.plans[p.t]==='counter';
     if(breakaway)x+=side*(isAtt?9.3:late?6.8:isBack?2.4:4.1);
     if((p.role==='LW'||p.role==='RW')&&s.shapes[p.t]==='4141'){
       x+=side*9.6;y=mix(y,Y,.14);
     }
     if(breakaway&&isAtt&&owner&&owner!==p&&s.play-s.transitionAt<4.5&&side*(b.x-mid)>-F*.24){
       x+=side*3.1;sprint=p.stam>.25;
     }
   }
   if(p.role==='GK'){
    const depth=clip((p.t?F-b.x:b.x)*.174,small?1.22:2.45,small?2.2:5.35);
    x=p.t?F-depth:depth;y=clip(Y+(b.y-Y)*.17,Y-f.G*.64,Y+f.G*.64);
    if(p.t===0&&s.keeperRush>s.play||!ahead&&owner&&Math.abs(b.x-(p.t?F:0))<(small?5.4:9)&&Math.abs(b.y-Y)<f.G*.76){
     x=clip(b.x,p.t?F*.74:1,p.t?F-1:F*.26);y=clip(b.y,2,H-2);sprint=true
    }
    if(!owner&&b.tag==='shot'&&b.last!==p.t&&Math.abs(b.vx)>.1){
     const t=(p.x-b.x)/b.vx;
     if(s.play-(b.kickAt??0)>(small?.222:.277)+(77-p.def)*.0015+(b.mark?.delay||0)&&t>0&&t<1.12){
      const projected=clip(b.y+b.vy*t+b.spin*t*t*.32+(b.mark?.read||0),Y-f.G*.72,Y+f.G*.72);
      y=projected;x=p.x;if(t<.30&&Math.abs(projected-p.y)>.68){p.dive=.38;p.diveDir=projected>p.y?1:-1;sprint=true}
     }
    }
    if(secondKeep){
     ({x,y}=secondKeep);sprint=secondKeep.claim||d2(p,secondKeep)>(small?6:13);
    }else if(!owner&&((loose&&d2(p,b)<40)||b.target===p.i)){x=b.x+b.vx*.12;y=b.y+b.vy*.12}
   }else if(dribble){
    const touchline=!small&&(p.role==='LW'||p.role==='RW')&&Math.abs(p.y-Y)>12&&side*(p.x-mid)<34;
    x=p.x+side*(small?4:7.1);y=p.y+(Y-p.y)*(small?.38:touchline?.045:.24);
    const e=nearest(s.byTeam[1-p.t],p);
    if(e&&d2(e,p)<(small?14:30)&&side*(e.x-p.x)>-.55){
     const sweep=p.y<5?1:p.y>H-5?-1:p.y<e.y?-1:1;y+=sweep*(small?3.4:5.45)
    }
    sprint=p.hold<.83||plan.risk>.3;
   }else if(drop&&sweepers[p.t]===p){
    x=drop.x;y=drop.y;sprint=d2(p,drop)>8;
   }else if(flight&&(p.i===flight.primary||p.i===flight.rival)){
    x=flight.x;y=flight.y;sprint=d2(p,flight)>15;
   }else if(!owner&&(b.target===p.i||loose&&rank===0)){
    if(b.target===p.i&&b.arrival&&b.arrival.until>=s.play){
      x=b.arrival.x;y=b.arrival.y;sprint=d2(p,b.arrival)>10;
    }else{
     const u=clip(d(b,p)/(len(b.vx,b.vy)+4),.06,.53);x=b.x+b.vx*u;y=b.y+b.vy*u;sprint=b.target===p.i&&b.tag==='through';
    }
   }else if(!ahead){
    const help=p.t===0&&(s.held.help||s.helpUntil>s.play), double=(help||plan.press===1&&p.stam>.26&&(owner?.hold<1.28||Math.abs(b.y-Y)>H*.29||!owner))&&rank===1;
    if(!s.autoHome&&p.t===1&&s.level==='easy'&&owner?.hold<.6&&rivalJustReceived(s,p,owner)) {
     x=mix(p.x,x,.74);y=mix(p.y,y,.74)
    }else if(rank===0||double){
     x=b.x-side*(double?1.8:.59)+(owner?owner.vx*.105:b.vx*.11);y=b.y+(owner?owner.vy*.105:b.vy*.11);
     sprint=double||((p.def>76||plan.press===1)&&d2(p,b)>21);
    }else if(rank===1){x=b.x-side*(small?2.5:5.1);y=mix(b.y,p.hy,.37)}
    else if(isBack){
     if(!small){
      const theirDepth=p.t?F-b.x:b.x;
      const step=owner&&owner.fx*side>-.35&&theirDepth>20;
      const lineDepth=clip(17+(theirDepth-35)*.42+plan.line*F*.85+(step?2.3:0),7.2,37);
      const offset=p.job==='CB'?0:Math.abs(b.y-p.hy)<17?1.45:.15;
      x=p.t?F-lineDepth-offset:lineDepth+offset;
     }
     const close=nearest(s.byTeam[1-p.t].slice(small?3:8),p);
     if(close&&Math.abs(close.y-p.hy)<13&&side*(close.x-mid)<F*.13){x=mix(x,close.x-side*1.8,small?.48:owner?.hold>.35?.29:.5);y=mix(y,close.y,.50)}
    }
   }else if(s.burst?.i===p.i&&s.burst.until>s.play){
    const lag=side*(p.x-offX),green=lag<2.15;
    x=green?p.x+side*8:offX-side*1.2;y=s.burst.y;sprint=green;
   }else if(s.link.run?.i===p.i&&s.play<s.link.run.until){x=p.x+side*(small?5:10);y=p.hy*.65+b.y*.35;sprint=true}
   else if(s.link.support?.i===p.i&&s.play<s.link.support.until){x=b.x-side*(small?4.5:7.5);y=clip(b.y+(p.hy<Y?-1:1)*(small?4.5:8.2),2,H-2)}
   else if(!small&&ahead&&owner&&(p.role==='LB'||p.role==='RB')&&(owner.y-Y)*(p.hy-Y)>120&&side*(b.x-mid)>-2&&p.stam>.28&&plan.risk<.5){
    x=side*Math.min((b.x+side*6)*side,side*offX-1.3);y=p.hy<Y?5:H-5;sprint=d2(p,b)<560;
   }else if(ahead&&owner&&(isAtt||late)){
    const progress=side*(owner.x-mid)/F;
    x+=side*(small?3:isAtt?9:5)*(1+plan.risk*.6+progress*.37);
    if(isAtt&&progress>.08){x+=side*4;y=mix(y,Y,progress*(p.role==='ST'?1.25:.68))}
    if(!small&&isAtt&&progress>.12&&Math.abs(owner.y-Y)>12){
      const weakSide=(p.hy-Y)*(owner.y-Y)<0;
      if(p.role==='ST'||weakSide){x+=side*6;y=p.role==='ST'?Y+Math.sign(owner.y-Y)*1.9:mix(p.hy,Y,.72);sprint=true}
    }
    if(!small&&late&&side*(owner.x-mid)>24&&Math.abs(owner.y-Y)>10&&
      (role==='AM'||(owner.y-Y)*(p.hy-Y)>0)){
     // A late midfielder arrives behind the runner. Do not send both pivots into the box.
     const depth=clip((side>0?F-owner.x:owner.x)+4.4,12.4,21.9);
     x=p.t?depth:F-depth;y=Y+Math.sign(owner.y-Y)*4.8;sprint=true;
    }
    if(!small){
      // The run is timed, not clamped to an infallible invisible wall.
      const check=isAtt&&progress>.035?(1.56+Math.max(0,plan.risk)*.78)*Math.sin(s.play*2.15+p.i*1.27)-.23:-.82;
      x=side*Math.min(side*x,side*offX+check);
    }
    if(d2(owner,p)<46&&p!==owner)y+=(p.y<=owner.y?-4:4)
   }
   move(p,clip(x,.72,F-.72)-p.x,clip(y,.72,H-.72)-p.y,dt,true,sprint,dribble,f,false,s.play);
 }
 separate(s);if(owner)shieldSpace(s);
 if(!owner){integrate(s,dt);return}
 const stride=Math.min(1,len(owner.vx,owner.vy)/7),phase=Math.sin(owner.cycle*Math.PI*4);
 const touch=(owner.shield?.36:.49)+stride*(.29+.16*phase+(85-owner.balance)*.003),moveFx=owner.dMove;
 let sideTouch=0;
 if(moveFx&&moveFx.until>s.play&&(moveFx.kind==='phantom'||moveFx.kind==='scissors')){
  const u=clip((s.play-moveFx.at)/(moveFx.until-moveFx.at),0,1);
  sideTouch=Math.sin(u*(moveFx.kind==='phantom'?Math.PI*2:Math.PI*3))*.26*(1-u*.52);
 }
 const alongX=owner.fx*touch-owner.fy*sideTouch,alongY=owner.fy*touch+owner.fx*sideTouch,
       trick=turnTouch(moveFx,s.play,alongX,alongY),oldX=b.x,oldY=b.y;
 b.x=clip(owner.x+(trick?.x??alongX),.03,F-.03);b.y=clip(owner.y+(trick?.y??alongY),.03,H-.03);
 b.z=BR+(trick?easeTurn(((s.play-moveFx.at)/(moveFx.until-moveFx.at)-.78)/.22):1)*Math.abs(phase)*stride*.092;
 b.vx=trick?(b.x-oldX)/dt:owner.vx;b.vy=trick?(b.y-oldY)/dt:owner.vy;
 const autonomous=owner.t===1||s.autoHome||s.careerLock!==null&&owner.i!==s.careerLock;
 if(autonomous&&owner.wait<=0)decide(s,owner);
 if(b.owner!=null){
   const p=marks[1-owner.t][0];
   if(!p)return;
   const cpuVsUser=!s.autoHome&&p.t===1&&owner.t===0&&owner.i===(s.careerLock??s.selected);
   if((p.t===1||s.autoHome||s.careerLock!==null&&p.i!==s.careerLock)&&p.wait<=0&&
      owner.hold>(cpuVsUser?(owner.recoveryUntil>s.play?.48:.40):.23)&&d2(p,owner)<(cpuVsUser?1.62:1.92))tackle(s,p)
 }
}
function decide(s,p){
 const {F,Y,small}=s.field,goal=p.t?0:F,gap=len(goal-p.x,Y-p.y),enemy=nearest(s.byTeam[1-p.t],p),r=d(p,enemy),
   plan=plans[s.plans[p.t]]||plans.balanced;
 const delay=p.t===1&&!s.autoHome?(s.level==='easy'?.36:s.level==='hard'?-.12:0):0;
 // A side with no attempts opens up its shooting range, not its accuracy or power.
 const drought=!small&&s.stats[p.t].shots===0&&s.play>s.duration*.30&&s.score[p.t]<=s.score[1-p.t],
       quick=drought&&p.shot>69&&gap<27;
 if(p.hold<Math.min(quick?.135:.29,p.think)+delay)return;
 const inRange=gap<(small?11.6:24.8)+(drought?3.7:0)+(p.shot-70)*(small?.045:.12), open=Math.abs(p.y-Y)<gap*.93;
 if(!small&&s.burst?.from===p.i&&s.play>s.burst.send+delay&&p.hold>.36){
  const burst=s.burst;
  if(!burst.tested){
    burst.tested=true;
    const impulse=s.plans[p.t]==='counter'?.78:s.plans[p.t]==='control'?.25:.45;
    if(s.rng()<impulse+(r<2.3?.13:0)&&supply(s,p))return;
  }
 }
 const wide=!small&&Math.abs(p.y-Y)>11.2&&Math.abs(p.x-goal)<25&&s.byTeam[p.t].some(a=>a!==p&&Math.abs(a.y-Y)<11&&Math.abs(a.x-goal)<23);
 if(wide&&p.hold>.32&&!p.cut&&s.exempt?.name!=='코너킥'&&Math.abs(goal-p.x)<18.5){
  p.cut=true;
  if(s.rng()<.72&&cutback(s,p))return;
 }
 // Looking up before the long shot: play an onside runner if the channel stays open,
 // carry farther if there is no cover, or strike from range before a tackle.
 if(!small&&p.role!=='GK'&&gap<29&&!p.scanned&&gap>11&&p.hold>.31&&r>1.42){
   p.scanned=true;
   let choice=null,best=0;
   for(const q of s.byTeam[p.t]){
    if(q===p||q.role==='GK'||isOffside(s,p,q))continue;
    const step=sg(p.t)*(q.x-p.x),dist=d(p,q),rival=d(nearest(s.byTeam[1-p.t],q),q);
    if(dist<4||dist>24||rival<1.8||step<2||gap-Math.hypot(goal-q.x,q.y-Y)<4.2)continue;
    let space=6;
    for(const e of s.byTeam[1-p.t]){
      const u=clip(((e.x-p.x)*(q.x-p.x)+(e.y-p.y)*(q.y-p.y))/(dist*dist),0,1);
      space=Math.min(space,Math.hypot(e.x-mix(p.x,q.x,u),e.y-mix(p.y,q.y,u)))
    }
    const value=step+rival*.7+space*1.1-Math.abs(q.y-Y)*.8+(q.shot-70)*.21;
    if(value>best&&space>1.27){best=value;choice=q}
   }
   if(choice&&s.rng()<0.78&&pass(s,p,{x:choice.x-p.x,y:choice.y-p.y},Math.abs(goal-choice.x)>11&&sg(p.t)*choice.vx>1?'through':'pass',true,choice)){s.stats[p.t].split++;return}
 }
 if(!small&&!drought&&p.role!=='GK'&&inRange&&open&&!wide&&gap>15&&p.hold<1.67&&
  r>2.4&&(sg(p.t)*(enemy.x-p.x)<1||Math.abs(p.y-enemy.y)>1.85||r>4.8)&&
  (gap>19.8||p.shot<81||s.plans[p.t]==='control'))return;
 if(p.role!=='GK'&&!(wide&&Math.abs(p.y-Y)>gap*.7)&&((inRange&&open&&p.hold>(quick?.12:.21))||(p.hold>1.43&&gap<(small?14:25.5)&&open))){
   const keeper=s.byTeam[1-p.t][0],far=(keeper.y<=Y?1:-1),aim=(s.rng()<.85?far:-far)*(.50+s.rng()*.56);
   const style=Math.abs(goal-keeper.x)>(small?3.6:6.1)&&gap>(small?6:12)?'chip':s.rng()<.14?'finesse':'shot';
   shot(s,p,{x:.55*sg(p.t),y:aim},!small&&gap<12&&s.rng()<.22?.29:.53+s.rng()*.32,style);return
 }

 const strikeWindow=wide&&p.hold>(r<2||Math.abs(goal-p.x)<18.8?.39:.87) || s.exempt?.name==='코너킥';
 const circulate=!small&&s.plans[p.t]==='control'&&gap>24,burst=!small&&s.plans[p.t]==='counter'&&s.play-s.transitionAt<4.6;
 if(p.hold>p.think+delay&&(r<(circulate||burst?3.6:2.83)||p.hold>(burst?.89:circulate?1.31:small?2.07+plan.risk*.55:1.95)||p.role==='GK'||strikeWindow)){
  const avoidY=(Y-p.y)*.023+(s.rng()-.5)*.47,dir={x:sg(p.t)*.64,y:avoidY};
  if(s.link.owner===p.t&&s.link.meter>=3&&s.rng()<.48)linkRun(s,p,dir);
  const chance=s.rng(),style=strikeWindow&&(chance<.8||s.exempt?.name==='코너킥')?'cross':chance<(burst?.52:circulate?.085:.18+plan.risk*.13)?'through':chance>.87?'driven':'pass';
  if(!pass(s,p,dir,style,true))p.wait=.25
 }
}

function reflect(b,nx,ny,nz,coef=.64){
 const dv=(1+coef)*(b.vx*nx+b.vy*ny+b.vz*nz);
 if(dv<0){b.vx-=nx*dv;b.vy-=ny*dv;b.vz-=nz*dv}
}
function frameHit(s,px,py,pz){
 const {F,Y,G,small}=s.field,b=s.ball,c=small?1.92:2.44,r=BR+.064;
 const side=b.x<F/2?1:-1,x=side>0?0:F;if(Math.abs(b.x-x)>.48&&Math.abs(px-x)>.48)return false;
 if(Math.abs(b.y-Y)>G*.5+.42||b.z>c+.42)return false;
 // Swept sphere versus two posts and a crossbar. Solve first time of impact within this 120 Hz step.
 const hits=[],dx=b.x-px;
 for(const [axis,limit] of [['y',Y-G/2],['y',Y+G/2],['z',c]]){
   const cross=axis==='z',qy=cross?pz:py,dy=b[axis]-qy,ax=px-x,ay=qy-limit;
   const A=dx*dx+dy*dy,B=2*(ax*dx+ay*dy),C=ax*ax+ay*ay-r*r,v=B*B-4*A*C;
   if(v<0||A<1e-10||B>=0)continue;
   const t=(-B-Math.sqrt(v))/(2*A);if(t<-.001||t>1)continue;
   if(cross?Math.abs(mix(py,b.y,t)-Y)>G/2:r+c<mix(pz,b.z,t))continue;
   hits.push({t,cross,nx:(ax+dx*t)/r,ny:(ay+dy*t)/r});
 }
 if(!hits.length)return false;
 const hit=hits.sort((a,b)=>a.t-b.t)[0],{t,cross,nx,ny}=hit;
 b.x=mix(px,b.x,t)+nx*.005;b.y=mix(py,b.y,t)+(cross?0:ny*.005);b.z=mix(pz,b.z,t)+(cross?ny*.005:0);
 reflect(b,nx,cross?0:ny,cross?ny:0);b.spin*=.2;
 if(b.mark){b.mark.outcome='post';s.stats[b.mark.t].wood++;b.mark=null}
 b.tag=null;b.target=null;b.second={at:s.play,from:b.kicker,kind:'frame'};log(s,cross?'크로스바!':'골대 맞고 나옵니다','post');return true
}
function onTarget(s,outcome){
 const b=s.ball,m=b.mark;if(!m||m.outcome!=='miss')return;
 s.stats[m.t].shotsOn++;if(s.careerLock===m.i)s.careerStat.shotsOn++;m.outcome=outcome;
}
function goal(s,sc,cross,z,line){
 const b=s.ball,deflected=b.parry?.t===sc&&s.play-b.parry.at<2.4,credit=deflected?b.parry.i:b.kicker,
  p=s.p[credit],assist=p?.t===sc&&s.assist?.to===credit&&s.play-s.assist.time<6?s.p[s.assist.from]:null;
 if(deflected){
  b.parry.outcome='goal';
  if(s.stats[1-sc].saves>0)s.stats[1-sc].saves--;
  if(s.careerLock===b.kicker&&s.careerStat.saves>0)s.careerStat.saves--;
 }
 if(b.mark?.t===sc){if(b.mark.outcome==='frame')b.mark.outcome='miss';onTarget(s,'goal')}
 s.score[sc]++;
 if(p?.t===sc){p.goals++;if(s.careerLock===p.i)s.careerStat.goals++}
 if(assist){assist.assists++;if(s.careerLock===assist.i)s.careerStat.assists++}
 const who=p?.t===sc?p.name:p?.name?p.name+' (자책골)':s.team[sc].name||'골';
 s.scores.push({t:sc,at:s.play,who,assist:assist?.name||'',line,y:cross,z,minute:s.drill?s.drill.index+1:s.moments?[24,53,82][s.moments.index]+Math.floor((s.play-s.moments.start)/4):Math.ceil(s.play/s.duration*90)});
 b.x=line+sg(sc)*.61;b.y=cross;b.z=z;log(s,'골! '+who,'goal');restart(s,1-sc,'골',s.field.F/2,s.field.Y,true)
}
function integrate(s,dt){
 const {F,H,Y,G,wall}=s.field,b=s.ball;b.lock=Math.max(0,b.lock-dt);
 if(b.second&&s.play-b.second.at>4)b.second=null;
 if(b.firstTouch&&s.play>b.firstTouch.until)b.firstTouch=null;
 if(b.protect&&(s.play>=b.protect.until||b.kicker!==b.protect.from||!PASS_TAGS.has(b.tag)))b.protect=null;
 let px=b.x,py=b.y,pz=b.z,air=b.z>BR+.0001||b.vz>0,sp=len(b.vx,b.vy);
 const dec=air?Math.exp(-(.05+.0058*sp)*dt):Math.max(0,1-(2.48+.071*sp+.005*sp*sp)*dt/Math.max(.001,sp));
 b.vx*=dec;b.vy*=dec;
 if(b.spin){const u=b.spin*dt;b.vy+=u;b.spin*=Math.exp(-dt*1.05)}
 if(air){
  b.z+=b.vz*dt-4.905*dt*dt;b.vz-=9.81*dt;
  if(b.z<=BR){b.z=BR;b.vz=-b.vz*.41;b.vx*=.915;b.vy*=.915;if(b.vz<.75)b.vz=0}
 }else{b.z=BR;b.vz=0}
 b.x+=b.vx*dt;b.y+=b.vy*dt;
 if(frameHit(s,px,py,pz))return;
 if(b.x< -BR||b.x>F+BR){
   const line=b.x<0?0:F,u=clip((line-px)/((b.x-px)||.001),0,1),cross=mix(py,b.y,u),z=mix(pz,b.z,u),
   inside=Math.abs(cross-Y)<G/2&&z<(wall?1.92:2.44),sc=line===F?0:1;
   if(inside&&b.throwing){
    const own=b.last!==sc;if(own)s.stats[sc].corners++;
    restart(s,own?sc:1-sc,own?'코너킥':'골킥',line===0?(own?.7:5.5):F-(own?.7:5.5),own?(cross<Y?.75:H-.75):Y)
   }else if(inside)goal(s,sc,cross,z,line);
   else if(wall){
    b.x=clip(b.x,BR,F-BR);b.vx*=-.73;b.vy*=.93;b.spin=0;
    if(b.tag==='shot')b.tag=null;b.mark=null;log(s,'펜스 리바운드','wall')
   }else{
    const corner=b.last!==sc;if(corner)s.stats[sc].corners++;
    restart(s,corner?sc:1-sc,corner?'코너킥':'골킥',line===0?(corner?.7:5.5):F-(corner?.7:5.5),corner?(cross<Y?.75:H-.75):Y)
   }
   return;
 }
 if(b.y< -BR||b.y>H+BR){
   if(wall){b.y=clip(b.y,BR,H-BR);b.vy*=-.76;b.vx*=.94;b.spin=0;if(b.tag==='shot')b.tag=null;b.mark=null;log(s,'벽 패스 · 경기 계속','wall')}
   else restart(s,1-b.last,'스로인',clip(b.x,1,F-1),b.y<0?.7:H-.7);return
 }
 if(aerialContests(s))return;
 const v=len(b.vx,b.vy);
 let q=null,closest=Infinity;
 for(const p of s.p){
   const keeper=p.role==='GK'&&(p.t?F-p.x:p.x)<(wall?7:16.5)&&Math.abs(p.y-Y)<(wall?5:20.16);
   const r=d2(p,b);if(r>4.84||r>=closest||b.kicker===p.i&&b.lock>0)continue;
   if(b.protect&&!b.protect.cut&&p.t!==b.protect.t)continue;
   const read=p.def-75,reach=keeper?(wall?.50:.83)+(has(p,'reach')?.15:0)+read*.004+(p.dive>0?.14:0):
    p.i===b.target?1.06+(p.control-70)*.008+(has(p,'firstTouch')?.21:0):.74+read*.0035;
   const height=keeper?(wall?1.55:2.03)+(p.dive>.02?.22:0)+read*.005:b.tag==='cross'?1.79:b.tag==='lob'?1.24:b.tag==='shot'?1.24:.7;
   if(r<reach*reach&&b.z<height){q=p;closest=r}
 }
 if(!q)return;
 // The accepted physical contact ends the initial flight immediately, even on a miscontrol.
 b.protect=null;b.throwing=false;
 const last=b.last,tag=b.tag,from=b.kicker,second=b.second,first=b.firstTouch;
 if(s.off?.marks.some(m=>m.i===q.i)){
   const snap=s.off,mark=snap.marks.find(e=>e.i===q.i);
   s.decision={x:snap.x,ix:mark.x,iy:mark.y,dx:Math.abs(mark.x-snap.x),t:q.t,name:q.name,at:s.time};
   s.stats[q.t].offsides++;restart(s,1-q.t,'오프사이드',q.x,q.y);return
 }
 if(tag==='shot'&&q.role==='GK'&&q.t!==last&&(q.t?F-q.x:q.x)<(wall?7:16.5)&&Math.abs(q.y-Y)<(wall?5:20.16)){
   onTarget(s,'saved');if(s.careerLock===q.i)s.careerStat.saves++;q.stops++;s.stats[q.t].saves++;
   if(v>19&&s.rng()<clip(.36+(v-24)*.026+(75-q.def)*.009,.16,.65)){
    b.parry=b.mark;const split=s.rng();b.vx*=split<.36?.36:-.32;b.vy=b.vy*.45+(q.y<Y?-1:1)*(split<.36?12.8:6.25);b.vz=1.3;b.tag=null;b.mark=null;b.kicker=q.i;b.lock=.22;b.last=q.t;b.target=null;b.spin=0;b.second={at:s.play,from:q.i,kind:'parry'};
    log(s,'골키퍼 쳐내기','save');return
   }
   log(s,q.name+' · 선방','save')
 }
 if(tag==='shot'&&v>15.5&&q.role!=='GK'){
   if(b.mark)b.mark.outcome='blocked';if(q.t!==last){s.stats[q.t].blocks++;q.stops++}
   b.vx*=-.28;b.vy=b.vy*.6+(q.y<Y?-1:1)*4.7;b.vz=.85;b.tag=null;b.mark=null;b.kicker=q.i;b.lock=.19;b.last=q.t;b.target=null;b.spin=0;b.second={at:s.play,from:q.i,kind:'block'};
   log(s,q.name+' 블록','block');return
 }
 // A queued shot is evaluated on the actual aerial contact, never before it or through an offside whistle.
 if(tag==='cross'&&q.t===last&&q.i!==from&&b.z>.85&&q.role!=='GK'){
   const forced=s.queue.find(a=>(a.type==='headerTap'||SHOTS.has(a.type)&&!a.feet)&&a.receive===q.i&&s.time-a.at<=.34);
   const ai=q.t===1||s.autoHome||s.careerLock!==null&&s.careerLock!==q.i;
   if(forced||ai&&len(q.t?q.x:F-q.x,q.y-Y)<16.4){
    s.queue=[];s.stats[q.t].completed++;s.p[from].passes++;
    if(from===s.careerLock)s.careerStat.passes++;
    s.assist={from,to:q.i,time:s.play};if(q.t===0)s.selected=s.careerLock??q.i;
    shot(s,q,forced?.aim||{x:sg(q.t),y:s.rng()-.5},forced?.power||.61,'header');return
   }
 }
 if(q.t===last&&q.i!==from&&PASS_TAGS.has(tag)&&v>16.2&&!has(q,'firstTouch')){
   const tight=clip((2.6-d(q,nearest(s.byTeam[1-q.t],q)))/2,0,1),
      relative=len(b.vx-q.vx,b.vy-q.vy),turn=clip(-(q.fx*b.vx+q.fy*b.vy)/(v||1),0,1);
   const slip=clip((relative-16.2)*.009+(69-q.control)*.003+tight*.055+turn*.03+Math.max(0,b.z-BR)*.045,0,.24);
   if(s.rng()<slip){
    b.vx*=.30;b.vy*=.31;b.vz=.46;b.tag=null;b.target=null;b.lock=.17;b.kicker=q.i;b.spin=0;
    log(s,q.name+' · 긴 첫 터치','deflect');return
   }
 }
 const received=first&&first.i===q.i&&first.t===q.t&&q.i!==from;
 const incoming=received?norm(b.vx,b.vy):null;
 const pressure=received?d(nearest(s.byTeam[1-q.t],q),q):Infinity;
 own(s,q);
 if(received){
  // Plant through the reception, then release to the same controls. Don't grant tackle immunity.
  const backFoot=clip(-(q.fx*incoming.x+q.fy*incoming.y),0,1);
  const settle=clip(.092+backFoot*.045+Math.max(0,2.6-pressure)*.022+(74-q.balance)*.0015-(has(q,'firstTouch')?.026:0),.07,.22);
  q.vx*=.60;q.vy*=.60;q.settleUntil=s.play+settle;
  log(s,q.name+(pressure<2.6?' · 압박 속 첫 터치':' · 첫 터치'),'restartControl');
 }
 if(second&&s.play-second.at<=4)log(s,q.name+' · 세컨드볼 확보','secondBall');
 if(q.t!==last){
   clearLink(s,q.t);s.assist=null;if(s.careerLock===q.i)s.careerStat.recoveries++;
   if(PASS_TAGS.has(tag)){s.stats[q.t].intercepts++;q.stops++;log(s,q.name+' · 가로채기','intercept')}
   return;
 }
 if(PASS_TAGS.has(tag)&&q.i!==from){
   s.stats[q.t].completed++;if(s.careerLock===from)s.careerStat.passes++;if(s.p[from])s.p[from].passes++;
   s.assist={from,to:q.i,time:s.play};if(s.link.owner!==q.t)clearLink(s,q.t);
   s.link.receivers=s.link.receivers.filter(o=>s.play-o.at<=7&&o.i!==q.i);
   s.link.receivers.push({i:q.i,at:s.play});s.link.time=s.play;s.link.meter=Math.min(3,s.link.receivers.length);
 }
}
return {create,tick,physicsAttributes,shapes,changeShape,queueSub,canSub,setStick,command,choose,dims:[F,H],dt:STEP,goalDwell:GOAL_DWELL,line,isOffside,plans,restartSpace,setPiece,aerialWindow,loftChoice,headerWindow,skillOf,turnPose,skills:DRIBBLE_SKILLS,skillText:SKILL_TEXT};
})();

