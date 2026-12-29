import {isKeeper} from './keeper.mjs';
// Collective shape, support runs, pressing and keeper recovery.
// Pure deterministic target selection; match.mjs retains movement, rules and ball outcomes.
import { ahead, clamp, far, goalOf, hyp, LEN, maxSpeed, slotAt, toY, WID } from './pitch.mjs';
const cache=new WeakMap();
const nearest=(list,p)=>list.reduce((best,q)=>!best||far(p,q)<far(p,best)?q:best,null);
const ownDepth=(team,p)=>ahead(1-team,p.y);
const at=(team,d,x)=>({x,y:toY(team,d)});
const copy=(x)=>({x:x.x,y:x.y});
const mix=(a,b,k)=>({x:a.x+(b.x-a.x)*k,y:a.y+(b.y-a.y)*k});
const bound=(q,v=.85,role='shape')=>({x:clamp(q.x,-WID+1,WID-1),y:clamp(q.y,1,LEN-1),v,role});
const coverGoal=(team,p,k)=>{const g=goalOf(1-team),d=far(p,g)||1;return{x:p.x+(g.x-p.x)*k/d,y:p.y+(g.y-p.y)*k/d};};
export function tacticalContext(s,own,have) {
  let m=cache.get(s);if(!m){m={have:-1,since:s.t};cache.set(s,m);}
  if(have>=0&&have!==m.have){m.prev=m.have;m.have=have;m.since=s.t;}
  const transition=have>=0&&m.prev>=0&&m.prev!==have&&s.t-m.since<3.0;
  return {transition,previous:m.prev,have,age:s.t-m.since,own};
}
/** A second runner is a constrained tactical option, never a permanent forward charge.
 * Keep the far-side lane open until a controlling teammate has the ball and the rest defence is set.
 */
export function attackingRunPlan(s,team,context) {
  const own=context.own, front=[8,9,10];
  if(!own||own.team!==team||s.set?.by===own.id)return {first:-1,second:-1};
  const d=ahead(team,own.y),line=s.line[team]??52.5,m=team?-1:1;
  if(d<=12||d>=76)return {first:-1,second:-1};
  const long=clamp(s.longBuild||0,0,1);
  if(long>0&&d>41&&!context.transition&&(s.held||0)<.9*long)return {first:-1,second:-1};
  let first=context.transition?9:8+Math.floor((s.t+own.slot*.4)/2.2)%3;
  if(first===own.slot)first=front.find(i=>i!==own.slot);
  const farWing=Math.sign(own.x||1)===m?8:10;
  const mates=s.p.filter(q=>!q.dismissed&&q.team===team&&q.slot&&!isKeeper(q)&&q.id!==own.id),foes=s.p.filter(q=>!q.dismissed&&q.team!==team&&q.slot&&!isKeeper(q)&&q.stun<.3);
  const room=foes.reduce((r,q)=>Math.min(r,far(q,own)),99);
  const anchor=mates.filter(q=>[2,3,5].includes(q.slot)&&ahead(team,q.y)>d+3).length;
  const support=mates.some(q=>q.slot>=5&&q.slot<=7&&far(q,own)<20&&ahead(team,q.y)>d-3&&q.stun<.3);
  const ready=(slot)=>mates.some(q=>q.slot===slot&&q.stun<.3&&ahead(team,q.y)>line+.25);
  // More than one attacking lane only if the line is high, there is a passing window,
  // both runners are available and two of three rest defenders actually sit behind the ball.
  const dual=d>=31&&d<=69-7*long&&line>=27&&d>line+3&&room>3.1+long*.7&&anchor>=2&&support&&ready(9)&&ready(farWing);
  if(dual){first=9;return {first,second:farWing};}
  return {first,second:-1};
}
export function attackingTarget(s,p,ball,context) {
  const team=p.team,i=p.slot,own=context.own,d=ahead(team,ball.y),g=goalOf(team),q=slotAt(team,i,ball,true),m=team?-1:1;
  const pals=s.p.filter(a=>!a.dismissed&&a.team===team&&a.slot&&!isKeeper(a)&&a!==p),foes=s.p.filter(a=>!a.dismissed&&a.team!==team&&a.slot&&!isKeeper(a));
  const sameSide=Math.sign(ball.x||1)===Math.sign(q.x),laneD=ahead(team,q.y),runs=attackingRunPlan(s,team,context);
  let x=q.x,y=q.y,v=.72,role='shape';
  // Stable central defenders/pivot keep rest defence; the ball-side fullback can overlap.
  if(i===2||i===3){x=(i===2?-10:10)*m+ball.x*.2;y=toY(team,clamp(d+25,44,98));role='anchor';}
  if(i===5){x=ball.x*.22;y=toY(team,clamp(d+11,18,86));role='pivot';}
  if(i===1||i===4){
    const wide=own&&d<68&&d>14&&sameSide&&own.slot!==i&&runs.second<0;
    if(wide){x=Math.sign(q.x||1)*(Math.abs(ball.x)>22?29:26);y=toY(team,clamp(d-7,12,67));v=.9;role='overlap';}
    else {x=(i===1?-24:24)*m+ball.x*.15;y=toY(team,clamp(d+12,24,92));role='balance';}
  }
  if(i===6||i===7){
    const side=i===6?-m:m;
    if(own&&Math.abs(own.x)>19&&sameSide&&d<43){x=side*12;y=toY(team,clamp(d-5,8,50));role='underlap';v=.9;}
    else {x=clamp(ball.x*.32+side*13,-28,28);y=toY(team,clamp(d+(sameSide?5:-4),8,90));role='support';}
  }
  if(i>=8){
    const side=(i===8?-m:i===10?m:0),line=s.line[team]??52.5;
    const secondary=i===runs.second,accelerating=i===runs.first||secondary;
    const margin=(secondary?2.25:1.4)+Math.max(0,Math.abs(p.vy))*0.19;
    const depth=clamp(Math.max(line+margin,accelerating?d-(secondary?17:23):laneD-4),3,89);
    x=side?(side*(sameSide?23:27)+ball.x*.07):ball.x*.23;
    if(accelerating&&d>12){x=secondary?side*20+ball.x*.08:side?side*15+ball.x*.13:clamp(ball.x*.32,-10,10);v=secondary?.91:1;role=secondary?'penetrate-second':'penetrate';}
    else if(d<23){x=side?side*12:clamp(ball.x*.15,-6,6);role='box-run';v=.93;}
    else role=side?'width':'line';
    y=toY(team,depth);
  }
  // Face the passer in open triangles, not shoulder-to-shoulder.
  if(own&&i>=5&&far({x,y},own)<7){const ux=(x-own.x)||((i%2?1:-1)*m),uy=y-own.y,l=hyp(ux,uy)||1;x=own.x+ux/l*11;y=own.y+uy/l*11;}
  // Resolve a crowded target sideways. The far-side winger and rest defence retain their lane.
  let nearby=nearest(foes,{x,y});
  if(i>=5&&nearby&&far(nearby,{x,y})<3.5&&!role.startsWith('penetrate')){const a=clamp(x-3,-31,31),b=clamp(x+3,-31,31);x=far(nearby,{x:a,y})>far(nearby,{x:b,y})?a:b;}
  const partner=nearest(pals,{x,y});if(partner&&far(partner,{x,y})<2.3&&partner.slot!==own?.slot&&i>=5)x=clamp(x+((x-partner.x)>0?1:-1)*2.5,-31,31);
  if(i>=6&&!s.fresh){const margin=role==='penetrate-second'?2.25:role==='penetrate'?1.4:1.1;y=toY(team,Math.max(ahead(team,y),(s.line[team]??0)+margin));}
  if(team===0&&s.managerTactic){const style=s.managerTactic.style,tempo=s.managerTactic.tempo,delta=style==='attack'?3.5:style==='defense'?-4:0;y=toY(team,clamp(ahead(team,y)-delta,Math.max(1,(s.line[team]??0)+1.1),104));v=clamp(v*(tempo==='fast'?1.12:tempo==='slow'?.88:1),.5,1);}
  if(far(p,{x,y})>9)v=Math.max(v,.95);
  return bound({x,y},v,role);
}
/** Choose one active presser and one cover player, unless a defensive line must recover. */
export function defensePlan(s,team,ball,context) {
  const own=context.own, pals=s.p.filter(p=>!p.dismissed&&p.team===team&&p.slot&&!isKeeper(p)),g=goalOf(1-team),depth=ownDepth(team,ball),high=depth>72, immediate=!!own&&context.transition&&far(own,g)>32,long=clamp(s.longBuild||0,0,1);
  const candidates=pals.filter(p=>p.stun<.25).map(p=>({p,c:far(p,ball)+(far(p,g)>far(ball,g)+1?6:0)+(p.slot===2||p.slot===3?depth>25?4:0:0)})).sort((a,b)=>a.c-b.c);
  const a=own&&own.team!==team?candidates[0]?.p:null,b=a?candidates[1]?.p:null;
  const press=!!a&&((high&&far(a,ball)<15-1.2*long)||(immediate&&far(a,ball)<9)||far(a,ball)<10-1.0*long||depth<30);
  const first=press?a:null,second=press&&(far(b??a,ball)<15-.9*long||depth<30)?b:null;
  // Near goal stay inside, in middle/high phase use narrow lines rather than chase.
  const style=team===0?s.managerTactic?.style:null,base=clamp(depth-12-3*long+(style==='attack'?5:style==='defense'?-5:0),7,68),line=depth<20?Math.max(5,depth-6-long):base;
  const roles={},marked=new Set(),foes=s.p.filter(q=>!q.dismissed&&q.team!==team&&q.slot&&!isKeeper(q)&&q.id!==s.ball.owner);
  const slotOrder=pals.slice().sort((a,b)=> (a.slot===2||a.slot===3?0:a.slot===1||a.slot===4?1:2)-(b.slot===2||b.slot===3?0:b.slot===1||b.slot===4?1:2));
  for(const p of slotOrder){
    if(first===p){const gap=clamp(s.T.ai.press-(p.r.defend-70)*.012,.85,1.6);let z=coverGoal(team,{x:ball.x+(own?.vx??0)*.12,y:ball.y+(own?.vy??0)*.12},gap);
      // Approach slightly from centre to block the central pass and show the wing.
      z.x-=Math.sign(ball.x||1)*.45;roles[p.id]=bound(z,1,'press');continue;
    }
    if(second===p){let z=coverGoal(team,ball,5.5);z.x+=(p.x>ball.x?1:-1)*2.7;roles[p.id]=bound(z,.95,'cover');continue;}
    const i=p.slot;let q=slotAt(team,i,ball,false),role='compact',v=.85;
    // CB pair stay in a line, fullbacks narrow if the opposite side has the ball.
    if(i<=4){const lateral=(i===1?-21:i===2?-7:i===3?7:21)*(team?-1:1);q={x:lateral*(depth<28?.65:.83)*(1-.14*long)+ball.x*.36,y:toY(1-team,line+(i===1||i===4?2.2:0))};role='back-line';}
    else {const mid=i<=7,dd=clamp(line+(mid?12-3*long:27-6*long),5,100);q.y=toY(1-team,dd);q.x=q.x*.88*(1-.10*long);}
    let best=null,bestCost=13.5;
    for(const f of foes){if(marked.has(f.id))continue;const fd=ownDepth(team,f);const cost=far(f,q)-(fd<24?3.3:0)-(Math.abs(f.x)<13?1:0);if(cost<bestCost){best=f;bestCost=cost;}}
    if(best){marked.add(best.id);const danger=ownDepth(team,best)<32, mark=coverGoal(team,best,danger?1.8:2.7);let k=danger?.72:.44;
      if((i===2||i===3)&&!danger)k=.25;
      q=mix(q,mark,k);role=danger?'mark':role;v=danger?.95:.79;
      // No following a dropping forward out of the defensive line for a harmless lane.
      if((i===2||i===3)&&depth>26&&ownDepth(team,q)>line+7)q.y=toY(1-team,line+7);
    }
    if(immediate&&far(p,g)>far(ball,g)+3){v=1;role='recover';}
    roles[p.id]=bound(q,far(p,q)>8?Math.max(v,.95):v,role);
  }
  return {first:first?.id??-1,second:second?.id??-1,line,roles};
}
/** Keeper main position: set angle and bounded depth, recover when danger is distant. */
export function keeperTarget(s,p,ball) {
  const g=goalOf(1-p.team),d=far(ball,g),own=s.ball.owner>=0?s.p[s.ball.owner]:null,team=p.team;
  const sd=ownDepth(team,ball);
  const opponent=own&&own.team!==team;
  const guarded=opponent&&s.p.some(q=>!q.dismissed&&q.team===team&&q.slot&&!isKeeper(q)&&far(q,own)<3.1&&far(q,g)<far(own,g)+1);
  let o=sd>37?clamp(sd*.055,1.5,4.6):clamp(sd*.125,1.05,4.4);
  if(opponent&&d<17&&!guarded)o=clamp(d*.37,1.2,6.0);
  if(sd>42&&s.ball.kind==='loose')o=2.2; // don't follow far second balls away from goal
  if(own&&own.team===team&&sd<26)o=clamp(sd*.21,2.4,6.5); // offer safe outlet
  const l=Math.max(.5,d);
  return bound({x:clamp(g.x+(ball.x-g.x)/l*o,-3.1,3.1),y:g.y+(ball.y-g.y)/l*o},.94,'keeper');
}
export function keeperCanSweep(s,p,m) {
  const g=goalOf(1-p.team),b=s.ball;
  if(b.kind==='shot'||m.t>2.2||ownDepth(p.team,m)>17.5||Math.abs(m.x)>14.5||ownDepth(p.team,b)>25)return false;
  // Physically feasible claim and clear time advantage. Never abandon goal on a distant rebound.
  const opponents=s.p.filter(q=>!q.dismissed&&q.team!==p.team&&q.slot&&!isKeeper(q)&&q.stun<.3);
  const closest=opponents.reduce((v,q)=>Math.min(v,far(q,m)/maxSpeed(q,s.T)),Infinity);
  return m.t+.22<closest&&far(p,m)<far(m,g)+4.5;
}
