import { integrateMotion } from '../locomotion.mjs';
// 축구 엔진. 고정 간격으로 step을 부르면 같은 시드와 입력에서 항상 같은 결과가 나온다.
// 상태는 빠르게 돌리려고 제자리에서 바꾼다. 저장은 바깥(game.mjs, clutch.mjs)이 맡는다.
import {armContact,wallContact} from './contact.mjs';
import {makeWall,holdWall,holdPenaltyGuard} from './setpiece.mjs';
import { dogsoCard } from './rules.mjs';
import { keeperRatings,inKeeperBox,canHandle,isKeeper,keeperFor,careerKeeper } from './keeper.mjs';
import { makeRng } from '../rng.mjs';
import { ahead, clamp, far, goalOf, hyp, LEN, maxSpeed, offsideLine, SLOT_POS, slotAt, toY, WID } from './pitch.mjs';
import { decide, meet, plan, threat } from './ai.mjs';
import { keeperTarget } from './tactics.mjs';
import { aerial, chance, doPass, E, gradeOf, kick, meter, moveBall, passOutlook, pressure, say, shoot, setAction } from './ball.mjs';

export const DT = 1 / 60;
const newStat = () => ({ foul:0, penalty:0, yellow:0, red:0, goals: 0, shots: 0, on: 0, xg: 0, pass: 0, passOk: 0, hold: 0, won: 0, corner: 0, save: 0, off: 0 });
const actor = (id, w, stat) => ({
  id, team: id > 10 ? 1 : 0, slot: id % 11, name: w.name, key:w.key, signatureSkill:w.signatureSkill, no: w.no ?? 0, look: w.look, h: w.h || 180, r: stat ? Object.fromEntries(Object.entries(w.r).map(([k, v]) => [k, clamp(v + stat, 20, 99)])) : w.r,
  gk:id%11===0?keeperRatings(w.r,w.gk):null,x: 0, y: 0, vx: 0, vy: 0, dir: { x: 0, y: id > 10 ? 1 : -1 }, go: { x: 0, y: 0, v: 0 }, action:null, yellow:0,dismissed:false,played:0,stride:0, stun: 0, cool: 0, again: 0, reach: 0, burst: 0, bx: 0, by: 0, dive: null, slide: 0, tried: -1, g: 0, a: 0, sh: 0, tk: 0, sv: 0,
});
/**
 * squads: [우리 11명, 상대 11명]. mode 'match'는 조작 선수가 자동으로 바뀌고, 'clutch'는 star 한 명만 조작한다.
 * levels: [우리 동료, 상대]의 실력. kickoff: 먼저 차는 팀.
 */
export function createMatch({ squads, mode = 'match', levels, kickoff = 0, clock, duration=clock, seed, star = -1, eff = {}, energy = 0, discipline=[], managerTactic=null }, T) {
  const s = {
    T,mode,managerTactic,duration,startClock:clock,human:-1,longFatigue:energy,longBuild:mode==='match'?clamp((duration-180)/120,0,1):0,lv: levels,rng: makeRng(seed), t: 0, clock, phase: 'live', p: [], star, eff, me: star >= 0 ? star : 9, energy, events: [], tick: 0,
    ball: { x: 0, y: LEN / 2, z: 0, vx: 0, vy: 0, vz: 0, owner: -1, last: 0, kind: 'loose', t: 0, flight: 0, to: -1, off: [], air: false },
    chase: [-1, -1], meetT: [9, 9], line: [40, 40], stat: [newStat(), newStat()], from: -1, shot: null, charge: null, mind: { t: 0, plan: null }, set: null, fresh: false, dead: 0, next: null, skillN: 0, held: 0, pen: null, log: [], call: false, advantage:null, pendingCards:[], abandoned:null,wall:null,
  };
  squads.forEach((q, t) => q.forEach((w, i) => s.p.push(actor(t * 11 + i, w, levels[t].stat))));
  for(const p of s.p){const d=discipline[p.id];if(d){p.yellow=d.yellow||0;p.dismissed=!!d.dismissed;p.emergencyKeeper=!!d.emergencyKeeper;if(p.emergencyKeeper)p.gk=Object.fromEntries(Object.entries(keeperRatings(p.r)).map(([k,v])=>[k,k==='buildUp'?v:Math.max(20,v-15)]));if(p.dismissed)park(p);}}
  place(s, { kind: 'kickoff', team: kickoff, x: 0, y: LEN / 2 });
  return s;
}
/** 멈춘 공을 다시 찰 자리로 모두 옮긴다. */
export function place(s, n) {
  const b = s.ball, first = n.kind === 'kickoff';
  for (const p of s.p) {
    if(p.dismissed){park(p);continue;}
    const q = first ? slotAt(p.team,isKeeper(p)?0:p.slot, { x: 0, y: LEN / 2 }, false) : null;
    if (first) { p.x = q.x; p.y = !isKeeper(p) ? toY(p.team, Math.max(54, ahead(p.team, q.y) * 0.72 + 22)) : toY(p.team, 101); p.vx = p.vy = 0; p.dir = { x: 0, y: p.team ? 1 : -1 }; }
    p.stun = p.burst = p.slide = p.again = 0; p.controlGuardUntil=0; p.dive = null; p.action=null;
  }
  Object.assign(b, { x: n.x, y: n.y, z: 0, vx: 0, vy: 0, vz: 0, kind: 'loose', to: -1, off: [], air: false, spin:0,restartBy:-1,restart:null,indirect:false,handHeld:false,handTime:0,backPass:null,rehandleBy:-1 }); s.shot = null; s.charge = null; s.lastPass=null;
  const pick = n.kind === 'goalkick' ? 0 : first || n.kind==='penalty' ? 9 : n.kind === 'corner' ? (n.x * (n.team ? -1 : 1) < 0 ? 8 : 10) : null;
  let who=pick===0?keeperFor(s,n.team):pick==null?null:s.p[n.team*11+pick];
  if(who?.dismissed)who=null;
  if (!who) for (const p of s.p) if (!p.dismissed&&p.team === n.team && p.slot && (!who || far(p, n) < far(who, n))) who = p;
  if (s.mode === 'match' && n.team === 0) s.me = who.id;
  Object.assign(who, { x: n.x, y: n.y, vx: 0, vy: 0 }); b.owner = b.last = who.id; const g = goalOf(n.team), l = far(who, g) || 1; who.dir = n.kind === 'throw' ? { x: -Math.sign(n.x), y: 0 } : { x: (g.x - who.x) / l, y: (g.y - who.y) / l };
  s.set = { kind:n.kind, team:n.team, until:s.t+(n.kind==='corner'?4:1.4), at:s.t, by:who.id, x:n.x,y:n.y, direct:n.kind==='free'?n.direct!==false:!!n.direct };
  if(n.kind==='penalty'){
    const gk=keeperFor(s,1-n.team);Object.assign(gk,{x:0,y:toY(n.team,0.5),vx:0,vy:0});
  }
  s.wall=makeWall(s,n);if(s.wall){holdWall(s);say(s,'wallSet',{team:1-n.team,ids:[...s.wall.ids]});}
  protectRestart(s);
  s.fresh = ['throw','goalkick','corner'].includes(n.kind); s.mind = { t: n.kind === 'corner' ? 1 : 0.7, plan: null }; s.phase = 'live'; s.next = null; s.held = 0;
  for (const t of [0, 1]) s.line[t] = offsideLine(s, t); plan(s);
}
function resetKeeperKick(s,p){
  // A broadcast cut is signalled to the real renderer; move opponents only at this dead-ball reset.
  place(s,{kind:'goalkick',team:0,x:clamp(p.x,-5,5),y:toY(0,99.5)});
  s.set.reset=true;s.set.ready=s.t+.55;s.set.at=s.t;
  for(const q of s.p)if(q.team===1&&!q.dismissed&&q.y>80){
    q.y=80-Math.abs(q.x)*.08;q.vx=q.vy=0;
  }
  const outlets=s.p.filter(q=>q.team===0&&q!==p&&q.slot&&!q.dismissed).sort((a,b)=>far(a,p)-far(b,p)).slice(0,2);
  outlets.forEach((q,i)=>{q.x=i?9:-9;q.y=91-i*1.8;q.vx=q.vy=0;});
  s.tick=0;protectRestart(s);say(s,'goalKickReset',{by:s.set.by});
}
export function protectRestart(s) {
  if(!s.set||s.ball.owner!==s.set.by)return;
  holdWall(s);holdPenaltyGuard(s);
  const n=s.set, d0=n.kind==='throw'?2:9.15;
  for(const p of s.p) {
    if(p.dismissed||p.id===n.by)continue;
    if(n.kind==='penalty'){
      if(p===keeperFor(s,1-n.team))continue;
      const depth=ahead(n.team,p.y);
      if(depth<16.55 && Math.abs(p.x)<20.2){p.y=toY(n.team,20.3);p.vy=0;}
      if(depth<11.05){p.y=toY(n.team,20.3);p.vy=0;}
    } else if(p.team===n.team)continue;
    if(n.kind==='goalkick'&&n.reset&&p.team!==n.team&&p.y>80){p.y=80;p.vy=0;}
    const dx=p.x-n.x,dy=p.y-n.y, d=hyp(dx,dy);
    if(d<d0){const ux=d>0.1?dx/d:Math.sign(p.x||1),uy=d>0.1?dy/d:n.team?-1:1;p.x=clamp(n.x+ux*d0,-WID,WID);p.y=clamp(n.y+uy*d0,0.3,LEN-0.3);p.vx=p.vy=0;}
  }
}
// Arm contact has an actual position from swept geometry, not an RNG foul.
function refereeHandball(s,p,hit){
 const b=s.ball,team=1-p.team,inside=Math.abs(hit.point.x)<s.T.pitch.boxHalf&&ahead(team,hit.point.y)<s.T.pitch.boxDepth;
 const denied=b.kind==='shot'&&s.shot?.on&&!s.shot.save&&s.shot.team===team&&ahead(team,hit.point.y)<16.5;
 s.stat[p.team].foul++;if(inside)s.stat[team].penalty++;
 if(denied)issueCard(s,p,inside&&!hit.deliberate?'yellow':'red');else if(hit.deliberate&&ahead(team,hit.point.y)<26)issueCard(s,p,'yellow');
 if(b.kind==='shot'&&s.shot){if(s.shot.on)s.stat[s.shot.team].on--;s.shot.blocked=true;s.shot.done=true;}
 Object.assign(b,{owner:-1,x:hit.point.x,y:hit.point.y,z:hit.point.z,vx:0,vy:0,vz:0,kind:'loose',last:p.id});
 say(s,'handball',{by:p.id,team,penalty:inside,point:hit.point,denied,deliberate:!!hit.deliberate});
 return stop(s,inside?{kind:'penalty',team,x:0,y:toY(team,11),direct:true,reason:'handball'}:{kind:'free',team,x:hit.point.x,y:clamp(hit.point.y,1,LEN-1),direct:true,reason:'handball'});
}
function contactDeflect(s,p,hit,type){
 const b=s.ball,old={vx:b.vx,vy:b.vy,vz:b.vz},nx=hit.point.x-hit.axis.x,ny=hit.point.y-hit.axis.y,nz=hit.point.z-hit.axis.z,l=Math.hypot(nx,ny,nz)||1,ux=nx/l,uy=ny/l,uz=nz/l,v=old.vx*ux+old.vy*uy+old.vz*uz;
 if(b.kind==='shot'&&s.shot){if(s.shot.on)s.stat[s.shot.team].on--;s.shot.blocked=true;s.shot.done=true;for(const g of s.p)g.dive=null;}
 kick(s,p,(old.vx-2*v*ux)*.46,(old.vy-2*v*uy)*.46,Math.max(.4,(old.vz-2*v*uz)*.35),'loose',hit.point.z);
 Object.assign(b,hit.point);p.armFlight=b.flight;p.again=.25;s.wall=null;
 say(s,type,{by:p.id,point:hit.point});
}
export function collideFlight(s,previous){
 const b=s.ball;if(b.owner>=0)return false;const wall=wallContact(s,previous,b),arm=armContact(s,previous,b);
 const hit=!wall?arm:!arm?wall:wall.t<=arm.t?wall:arm;if(!hit)return false;
 const p=s.p[hit.by];if(hit.illegal)refereeHandball(s,p,hit);else contactDeflect(s,p,hit,hit.kind==='wall'?'wallBlock':'armContact');
 return true;
}
// An explicit alternate defensive reach (not normal tackle) and rare deterministic
// last-line emergency reach use actual arm extension. No random handball decisions.
function considerArmReach(s,p,inp){
 const b=s.ball;if(s.set||s.mode!=='match'||isKeeper(p)||p.dismissed||b.owner>=0||p.action||p.again>0||b.z<.9||b.z>1.8||far(p,b)>2.7)return;
 const manual=inp?.arm===true&&p.id===s.me;
 const lastLine=(!inp||p.id!==s.me)&&s.shot?.on&&!s.shot.save&&b.kind==='shot'&&p.team!==s.shot.team&&ahead(1-p.team,p.y)<8&&(p.r.balance??p.r.dribble)<67&&p.go?.role==='back-line';
 if(!manual&&!lastLine)return;
 const F=p.dir,R={x:-F.y,y:F.x},side=Math.sign((b.x-p.x)*R.x+(b.y-p.y)*R.y)||1;setAction(p,manual?'armBlock':'armSpread',.42,side);
}
const park=p=>Object.assign(p,{x:100+p.slot,y:100+p.team*10,vx:0,vy:0,dive:null,action:null});
export function issueCard(s,p,card) {
  if(p.dismissed||!card)return;
  if(card==='yellow'){p.yellow=(p.yellow||0)+1;s.stat[p.team].yellow=(s.stat[p.team].yellow||0)+1;if(p.yellow>=2)card='secondYellow';}
  if(card==='red'||card==='secondYellow'){
    const wasKeeper=isKeeper(p);p.dismissed=true;p.emergencyKeeper=false;park(p);
    if(wasKeeper){const rating=q=>Object.values(keeperRatings(q.r)).reduce((a,b)=>a+b,0);const q=s.p.filter(q=>q.team===p.team&&!q.dismissed).sort((a,b)=>rating(b)-rating(a))[0];if(q){q.emergencyKeeper=true;q.gk=Object.fromEntries(Object.entries(keeperRatings(q.r)).map(([k,v])=>[k,k==='buildUp'?v:Math.max(20,v-15)]));q.x=0;q.y=toY(q.team,103);q.vx=q.vy=0;say(s,'keeperChange',{team:q.team,by:q.id});}}
s.stat[p.team].red=(s.stat[p.team].red||0)+1;
    if(s.me===p.id){const q=s.p.find(q=>q.team===p.team&&q.slot&&!q.dismissed);if(q)s.me=q.id;}
    if(s.p.filter(q=>q.team===p.team&&!q.dismissed).length<7)s.abandoned=p.team;
  }
  say(s,'card',{team:p.team,by:p.id,card});
}
const flushCards=s=>{for(const c of s.pendingCards.splice(0))issueCard(s,s.p[c.by],c.card);};
const stop = (s, next, wait = s.T.match.restart) => { flushCards(s);s.advantage=null;s.wall=null;if(s.abandoned!==null){s.phase='over';say(s,'abandoned',{team:s.abandoned});return;} s.phase = 'dead'; s.dead = wait; s.next = next; s.charge = null; if (next.kind !== 'kickoff') say(s, 'whistle', { kind: next.kind, team: next.team,reason:next.reason }); };
const own = (s) => (s.ball.owner >= 0 ? s.p[s.ball.owner] : null);

function drive(p, tx, ty, acc, dt) {
  const travel=integrateMotion(p,tx,ty,acc,dt,'eleven');
  p.x=clamp(p.x+travel.x,-WID-1.5,WID+1.5);p.y=clamp(p.y+travel.y,-1.5,LEN+1.5);
  const v = hyp(p.vx, p.vy); p.stride=(p.stride||0)+v*dt; if (v > 0.5) { const k = Math.min(1, dt * 14), x = p.dir.x + (p.vx / v - p.dir.x) * k, y = p.dir.y + (p.vy / v - p.dir.y) * k, l = hyp(x, y) || 1; p.dir = { x: x / l, y: y / l }; }
}
const seek = (p, x, y, max, acc, dt) => { const dx = x - p.x, dy = y - p.y, d = hyp(dx, dy), f = Math.min(1, d / 0.9) / Math.max(d, 1e-6); drive(p, dx * f * max, dy * f * max, acc, dt); };

function take(s, p, clean = true) { // 공을 잡는다
  const b = s.ball, was = s.p[b.last], T = s.T;
  if(b.restartBy===p.id){b.restartBy=-1;return stop(s,{kind:'free',team:1-p.team,x:p.x,y:clamp(p.y,1,LEN-1),direct:false,reason:'doubleTouch'});}
  b.restartBy=-1;b.restart=null;b.indirect=false;
  if (b.off.includes(p.id) && was.team === p.team) { s.stat[p.team].off++; b.off = []; return stop(s, { kind: 'free', team: 1 - p.team, x: p.x, y: clamp(p.y, 6, LEN - 6),direct:false,reason:'offside' }); }
  if (was.team === p.team && was !== p && ['pass', 'lob', 'cross'].includes(b.kind)) { s.stat[p.team].passOk++; s.lastPass = { from: was.id, to: p.id, t: s.t }; }
  if (was.team !== p.team) { s.stat[p.team].won++; if (p.slot) p.tk++; s.lastPass = null; say(s, 'win', { by: p.id }); }
  Object.assign(b, { owner: p.id, last: p.id, z: 0, vx: 0, vy: 0, vz: 0, spin:0, off: [], to: -1, air: false, kind: 'held' }); s.charge = null; s.shot = null; s.held = 0;
  if(was.team!==p.team)b.backPass=null;
  if(was.id!==p.id)b.rehandleBy=-1;
  b.handHeld=canHandle(s,p);b.handTime=0;
  if(b.handHeld){setAction(p,'gkCatch',.42);say(s,'gkCatch',{by:p.id});} s.skillN = 0;
  s.mind = { t: (p.slot ? 0.16 + s.longBuild*0.28:0.9+s.longBuild*0.35) * s.lv[p.team].think * s.rng.range(0.7, 1.3), plan: null }; if (clean) say(s, 'touch', { by: p.id });
  if (s.mode === 'match' && p.team === 0 && !p.dismissed) s.me = p.id;
  if(p.team===0&&s.human>=0&&(s.mode==='match'||p.id===s.star))p.controlGuardUntil=s.t+.65;
}
/** 뺏기 한 번. 뒤에서 들어가거나 상대가 막 제친 직후면 잘 안 된다. */
export function tackleOdds(s, d, a) {
  const K = s.T.tackle, away = (a.dir.x * (d.x - a.x) + a.dir.y * (d.y - a.y)) / (far(a, d) || 1);
  const human=d.id===s.human,enemyVsHuman=d.team===1&&a.id===s.human,guard=enemyVsHuman&&s.t<(a.controlGuardUntil||0);
  return clamp((K.base+(human?.24:enemyVsHuman?-.20-(guard?.12:0):0) + ((d.r.defend+(d.r.physical??d.r.power)*0.15) - (a.r.dribble+(a.r.balance??a.r.dribble)*0.15)) * K.per - (away < -0.3 ? K.behind : 0) - (a.burst > 0 || a.action?.kind==='knockon' ? K.burst : 0) + (s.charge?.by === a.id ? 0.12 : 0) + E(s, d, 'steal') + (d.id === s.star ? s.T.play.grip : 0) - E(s, a, 'keep')) * s.lv[d.team].tackle, 0.025, 0.92);
}
export function refereeFoul(s,d,a,{card=null,allowAdvantage=true,playingBall=true}={}){
  const inside=Math.abs(a.x)<s.T.pitch.boxHalf&&ahead(a.team,a.y)<s.T.pitch.boxDepth;
  const prior=card;card=dogsoCard(s,d,a,inside,card,playingBall);
  s.stat[d.team].foul++;say(s,'foul',{by:d.id,on:a.id,penalty:inside,dogso:card!==prior});
  const restart=inside?{kind:'penalty',team:a.team,x:0,y:toY(a.team,11),direct:true,reason:'foul'}:{kind:'free',team:a.team,x:a.x,y:clamp(a.y,1,LEN-1),direct:true,reason:'foul'};
  const severe=card==='red'||(card==='yellow'&&d.yellow>=1);
  if(allowAdvantage&&!inside&&!severe&&!s.advantage&&ahead(a.team,a.y)<60&&s.ball.owner===a.id&&s.p.filter(q=>!q.dismissed&&q.team!==a.team&&q!==d&&far(q,a)<3).length===0){
    if(card)s.pendingCards.push({by:d.id,card});s.advantage={team:a.team,by:d.id,until:s.t+1.6,restart};d.stun=Math.max(d.stun,.5);say(s,'advantage',{team:a.team,by:d.id});return;
  }
  if(card)issueCard(s,d,card);if(inside)s.stat[a.team].penalty++;
  stop(s,restart);
}
export function checkAdvantage(s){
  const v=s.advantage;if(!v)return;
  if(s.t>=v.until){s.advantage=null;return;}
  if(s.ball.owner>=0&&s.p[s.ball.owner].team!==v.team){say(s,'advantageRecall',{team:v.team});stop(s,v.restart);}
}
function tackle(s, d, lunge) {
  const a = own(s), K = s.T.tackle; const manual=d.id===s.human,enemyVsHuman=a?.id===s.human&&d.team===1;d.reach = K.cool*(manual?.66:enemyVsHuman?1.6:1); if (lunge) { d.slide = 0.3;
    const dx=(a?.x??d.x+d.dir.x)-d.x,dy=(a?.y??d.y+d.dir.y)-d.y;
    const heading=Math.hypot(dx,dy)>.1?Math.atan2(dy,dx):Math.atan2(d.dir.y,d.dir.x);
    const lead=Math.sign(-Math.sin(heading)*d.dir.x+Math.cos(heading)*d.dir.y)||((d.id%2)?1:-1);
    setAction(d,'tackle',.68,lead);d.action.slide=true;d.action.heading=heading;
    d.action.slideSpeed=clamp(Math.hypot(d.vx,d.vy)*.68+1.4,1.4,4.4);
  }
  if (d.dismissed||!a || a.team === d.team || far(a, d) > (lunge ? K.lunge : K.range)+(manual?(lunge?.22:.28):enemyVsHuman?-.16:0) || (isKeeper(a)&&s.ball.handHeld) || (s.set && s.set.by === a.id)) { if (lunge) d.stun = K.lungeStun * 0.6; return; }
  if(!lunge)setAction(d,'tackle',.26,Math.sign(a.x-d.x)||1);
  // A missed late/behind lunge in contact range is a direct free kick (inside the box, penalty).
  const back=(a.dir.x*(d.x-a.x)+a.dir.y*(d.y-a.y))/(far(a,d)||1);
  if(s.mode==='match'&&far(a,d)<1.2&&s.rng.chance(clamp((lunge?0.065:0.015)+(back<-0.25?0.07:0)+(75-d.r.defend)*0.0015,0.005,0.25))){
    const severity=s.rng.next(),red=lunge&&back<-.45&&severity<.12,yellow=severity<(lunge?.55:back<-.3?.35:.18);
    return refereeFoul(s,d,a,{card:red?'red':yellow?'yellow':null});
  }
  if (s.rng.chance(tackleOdds(s, d, a))) {
    say(s, 'tackle', { by: d.id, on: a.id }); a.stun = clamp(0.52-(a.r.balance??(a.r.dribble+a.r.power)/2)*0.003,0.12,0.42);
    if (s.rng.chance(manual?Math.min(.91,K.clean+.23):enemyVsHuman?K.clean*.70:K.clean)) take(s, d); else { const t = Math.atan2(d.dir.y, d.dir.x) + s.rng.range(-1, 1), v = s.rng.range(4, 9); s.ball.last = d.id; kick(s, a, Math.cos(t) * v, Math.sin(t) * v, 0, 'loose'); s.ball.last = d.id; d.again = 0; }
  } else { d.stun = lunge ? K.lungeStun : K.stun * 0.6; say(s, 'miss', { by: d.id }); }
}
export function skillName(p,x,y,requested) {
  const list=['stepover','marseille','cruyff','phantom','knockon','flickLob','scissors'];
  if(list.includes(requested))return requested;
  if(list.includes(p.signatureSkill))return p.signatureSkill;
  const l=hyp(x,y);
  if(l<0.2)return 'stepover';
  const dot=(p.dir.x*x+p.dir.y*y)/l, cross=(p.dir.x*y-p.dir.y*x)/l;
  return dot<-0.55?'cruyff':Math.abs(cross)>0.76?(p.r.dribble>=78?'marseille':'phantom'):dot>0.7?'knockon':'stepover';
}
function skill(s,p,x,y,requested) {
  const K=s.T.skill;if(p.cool>0||s.set?.by===p.id)return;
  const kind=skillName(p,x,y,requested),l=hyp(x,y),ux=l>0.2?x/l:p.dir.x,uy=l>0.2?y/l:p.dir.y;
  const cfg={stepover:[0.40,1.13,0.3],marseille:[0.56,0.98,0.45],cruyff:[0.40,1.08,0.4],phantom:[0.32,1.17,0.25],knockon:[0.5,1.38,0.15],flickLob:[0.48,1.06,0.28],scissors:[0.48,1.06,0.32]}[kind];
  p.cool=K.cool*(1-E(s,p,'quick'))*(kind==='marseille'?1.12:1);
  p.burst=cfg[0]; p.bx=ux;p.by=uy;p.burstScale=cfg[1];
  setAction(p,kind,cfg[0]+0.12,Math.sign(p.dir.x*uy-p.dir.y*ux)||1);
  let near=null;for(const q of s.p)if(!q.dismissed&&q.team!==p.team&&q.slot&&far(p,q)<K.range&&(!near||far(p,q)<far(p,near)))near=q;
  say(s,'skill',{by:p.id,kind});if(!near)return;
  const balance=near.r.balance??(near.r.power+near.r.dribble)*0.5;
  if(s.rng.chance(clamp((K.stun+(p.r.dribble-near.r.defend)*K.per+E(s,p,'skill')+cfg[2]*0.15)*K.repeat**s.skillN,0.08,0.9))){
    near.stun=Math.max(near.stun,0.76-balance*0.003+cfg[2]*0.42);say(s,'beat',{by:p.id,on:near.id,kind});
  } else near.reach=Math.max(0,near.reach-0.2);
  s.skillN++;
}
function beginShot(s, p,style='normal') { if (!s.charge) { s.charge = { by: p.id, t: 0, style, ...meter(s, p) }; say(s, 'charge', { by: p.id }); } }
function letGo(s, p, err, aim) { const c = s.charge; s.charge = null; shoot(s, p, gradeOf(err, c.half, s.T.shot), aim,false,c.style); s.shot.early = err < 0; }

/** 컴퓨터가 공을 가졌을 때 */
function drivenByAi(s, p, dt) {
  const lv = s.lv[p.team], c = s.charge;
  if(isKeeper(p)&&s.ball.handHeld&&s.ball.handTime>4)s.mind.t=0;
  if (c && c.by === p.id) { c.err ??= s.rng.normal(0, lv.timing); c.t += dt; if (c.t >= c.ideal + c.err) letGo(s, p, c.err, null); return [0.35, null]; }
  if ((s.mind.t -= dt) <= 0) {
    s.mind.t = s.T.ai.think * lv.think*(1+s.longBuild*0.42)*(p.team===0&&s.managerTactic?.tempo==='fast'?.82:p.team===0&&s.managerTactic?.tempo==='slow'?1.22:1) * s.rng.range(0.7, 1.3); const d = decide(s, p, lv, s.rng);
    if (isKeeper(p) && d.kind !== 'pass') { const q = s.p.filter((x) => !x.dismissed&&x.team === p.team && x.slot&&!isKeeper(x)).map((x) => ({ x, o: passOutlook(s, p, x) })).sort((m, n) => n.o.p - m.o.p)[0]; doPass(s, p, q.x, q.o); return [0, null]; }
    if (d.kind === 'shoot') beginShot(s, p); else if (d.kind === 'pass') doPass(s, p, s.p[d.to], d.o); else if (d.kind === 'cross') doPass(s, p, s.p[d.to], undefined, true); else if (d.skill) skill(s, p, d.x, d.y);
    s.mind.plan = d;
  }
  return [1-s.longBuild*(s.mind.plan?.room>4?0.05:0.18),s.mind.plan?.kind==='run'?s.mind.plan:null];
}
/** 발밑으로 줄지 앞 공간으로 줄지, 이어질 확률과 자리의 가치로 정한다. */
export function bestPass(s, p, q) {
  let best = null; for (const space of q.slot >= 6 && ahead(p.team, p.y) < 78 ? [0, 9] : [0]) { const o = passOutlook(s, p, q, space), v = o.p * (0.05 + threat(p.team, o.to.x, o.to.y)); if (!best || v > best.v) best = { v, o }; } return best.o;
}
/** 사람이 누른 '패스'가 갈 곳. 끄는 방향에 가깝고 잘 이어질 동료. 화면에도 같은 동료를 표시한다. */
export function passTarget(s, p, mx = 0, my = 0) {
  const l = hyp(mx, my), ux = l > 0.25 ? mx / l : p.dir.x, uy = l > 0.25 ? my / l : p.dir.y; let best = null;
  for (const q of s.p) {
    if (q.dismissed||q.team !== p.team || q === p || !q.slot) continue; const d = far(p, q); if (d < 3 || d > 46) continue;
    const c = ((q.x - p.x) * ux + (q.y - p.y) * uy) / d; if (c < 0.35) continue; const o = bestPass(s, p, q), v = c * 1.5 + o.p * 0.7 - d * 0.008 - (ahead(p.team, q.y) < s.line[p.team] - 0.25 ? 0.7 : 0);
    if (!best || v > best.v) best = { v, q, o };
  }
  return best;
}
const isOff = (s, q) => ahead(q.team, q.y) < s.line[q.team] - 0.25 && !s.fresh;
export { isOff, chance, passOutlook, pressure, decide, meet, own as holder };

function user(s, p, inp, dt) { // 조작 선수. 반환값은 [속도 배율, 방향]
  const T = s.T, has = s.ball.owner === p.id, stick = hyp(inp.mx || 0, inp.my || 0) > 0.12;
  if (!has) {
    const enemy=own(s),body=inp.cHeld===true;
    if(careerKeeper(s,p)){
      const ball=enemy||s.ball,ready=!!(inp.cHeld||inp.a||inp.jockey),rush=!!(inp.keeperRush||(inp.sprint&&!stick));
      const q=keeperTarget(s,p,ball),speed=hyp(p.vx,p.vy);
      // Holding the ready control sets the feet before the strike. Rushing or
      // running at speed cannot receive the full planted-stance advantage.
      const target=(!rush&&speed<2.2)?(ready?1:.36):0;
      p.keeperPrepared=clamp((p.keeperPrepared||0)+(target-(p.keeperPrepared||0))*Math.min(1,dt*(target>.36?5.5:4.2)),0,1);
      if(stick)return [ready?.52:inp.sprint?1.19:.9,{x:inp.mx,y:inp.my}];
      if(!enemy||enemy.team===p.team){if(s.ball.to===p.id)return null;}
      const aim=rush&&enemy?.team!==p.team?{x:clamp(ball.x,-12,12),y:clamp(ball.y+1.8,LEN-15,LEN-1)}:q;
      const dx=aim.x-p.x,dy=aim.y-p.y,d=hyp(dx,dy)||1;
      return [rush?1.05:ready?.46:.62,{x:dx/d*Math.min(1,d/.8),y:dy/d*Math.min(1,d/.8)}];
    }
    if (enemy&&enemy.team!==p.team&&inp.a&&p.reach<=0&&p.stun<=0) tackle(s,p,true);
    if(enemy&&enemy.team!==p.team&&inp.standingTackle&&p.reach<=0&&p.stun<=0&&!s.set&&!s.ball.handHeld&&!isKeeper(p))tackle(s,p,false);
    if(enemy&&enemy.team!==p.team&&body&&!s.set&&!s.ball.handHeld&&!isKeeper(p)){
      const dx=enemy.x+enemy.vx*.1-p.x,dy=enemy.y+enemy.vy*.1-p.y,gap=hyp(dx,dy)||1,ux=dx/gap,uy=dy/gap;
      if(gap<T.tackle.range+.28&&p.reach<=0&&p.stun<=0)tackle(s,p,false);
      if(s.ball.owner===enemy.id){
        // Steer toward the attacker's projected position, but respect an intentional retreat.
        const dot=(inp.mx||0)*ux+(inp.my||0)*uy,weight=!stick?1:dot>=-.15?.65:0;
        const z=clamp((gap-.75)/1.4,0,1);
        s.hold=s.t+.2;
        return [1.10,{x:(inp.mx||0)*(1-weight)+ux*z*weight,y:(inp.my||0)*(1-weight)+uy*z*weight}];
      }
    }
    s.call = own(s)?.team === p.team && !!inp.b; if(s.ball.to===p.id&&s.ball.owner<0)return null;return stick?[inp.jockey?.58:inp.sprint?1.19:1,{x:inp.mx,y:inp.my}]:[0,null];
  }
  const c = s.charge;
  if (c) { c.style=inp.shotStyle||c.style;c.t += dt; if (!inp.a || c.t >= c.end) letGo(s, p, c.t - c.ideal, Math.abs(inp.mx || 0) > 0.3 ? Math.sign(inp.mx) : null); return [T.move.charge * 0.6, stick ? { x: inp.mx, y: inp.my } : null]; }
  if (s.set?.kind!=='penalty' && inp.to >= 0 && inp.to !== p.id && s.p[inp.to]?.team === p.team&&!s.p[inp.to].dismissed) { const q = s.p[inp.to]; doPass(s,p,q,stylePass(s,p,q,bestPass(s,p,q),inp.passStyle),cornerKick(s)||crossing(p,q)||inp.passStyle==='cross'); return [0, null]; }
  if (inp.b && s.set?.kind!=='penalty') { const o = passTarget(s, p, inp.mx, inp.my) || passTarget(s, p, 0, p.team ? 1 : -1); if (o) { doPass(s,p,o.q,stylePass(s,p,o.q,o.o,inp.passStyle),cornerKick(s)||crossing(p,o.q)||inp.passStyle==='cross'); return [0, null]; } }
  if (inp.a && s.set?.kind!=='goalkick'&&!s.ball.handHeld && !cornerKick(s) && s.set?.kind!=='throw' && !(s.set?.kind==='free'&&!s.set.direct)) { beginShot(s,p,inp.shotStyle); return [T.move.charge, null]; }
  if (inp.c) skill(s,p,inp.mx||0,inp.my||0,inp.skill);
  return [inp.sprint?1.19:1, stick ? { x: inp.mx, y: inp.my } : null];
}
const stylePass=(s,p,q,o,style)=>style==='ground'?{...passOutlook(s,p,q,0),forceGround:true}:style==='through'?{...passOutlook(s,p,q,12),forceGround:true}:style==='lobThrough'?{...passOutlook(s,p,q,12),forceLob:true}:style==='lob'||style==='cross'?{...o,forceLob:true}:o;
const cornerKick = (s) => s.set?.kind === 'corner' && s.ball.owner === s.set.by && s.held < 6 && hyp(s.ball.x, 0) > 28;
const crossing = (p, q) => Math.abs(p.x) > 14 && ahead(p.team, p.y) < 26 && Math.abs(q.x) < 10 && ahead(p.team, q.y) < 17;

/** inp: {mx,my 이동, a 슛(누르고 떼기)·뺏기, b 패스·달라고 하기, c 제치기, to 누른 동료 번호, sw 선수 바꾸기}. null이면 컴퓨터가 대신한다. */
export function step(s, inp, dt = DT) {
  const T = s.T, b = s.ball; s.events.length = 0;
  if (s.phase === 'over') return s;
  s.t += dt;
  if (s.phase === 'dead') { s.dead -= dt; for (const p of s.p) { if(p.dismissed)continue; if (p.dive) dive(s, p, dt); else drive(p, p.vx * 0.9, p.vy * 0.9, 9, dt); } moveBall(s, dt); if (b.kind === 'shot' && s.shot?.goal) net(s); if (s.dead <= 0) { if (s.clock <= 0 || s.mode === 'clutch') s.phase = 'over'; else place(s, s.next); } return s; }
  // The 3-second fast release window applies to a player-controlled keeper only.
  const g=own(s),humanKeeper=inp&&s.mode==='match'&&g?.team===0&&isKeeper(g);
  if(humanKeeper&&!inp.b&&!(inp.to>=0)&&((s.set?.kind==='goalkick'&&!s.set.reset&&s.t-s.set.at>=3)||(b.handHeld&&!s.set&&inKeeperBox(g)&&b.handTime>=3&&b.handTime<3.14))){
    resetKeeperKick(s,g);return s;
  }
  if(s.set?.reset&&s.t<s.set.ready){protectRestart(s);return s;}
  if(!s.set||b.owner!==s.set.by){const elapsed=Math.min(s.clock,dt);s.clock=Math.max(0,s.clock-dt);for(const p of s.p)if(!p.dismissed)p.played=(p.played||0)+elapsed;}
  if (--s.tick <= 0) { s.tick = 6; for (const t of [0, 1]) s.line[t] = offsideLine(s, t); plan(s); if (s.mode === 'match'&&!(inp?.cHeld&&own(s)?.team===1)) choose(s); }
  if (s.fresh && b.owner<0) s.fresh=false;
  if (s.mode === 'match' && (inp?.sw||inp?.switchDir)) swap(s,inp.switchDir?inp:null);
  if(inp&&own(s)?.team===1&&!s.set&&!b.handHeld){
    const enemy=own(s);
    if(inp.keeperRush){const g=keeperFor(s,0);if(g&&!g.dive&&g.id!==s.me)Object.assign(g.go,{x:clamp(enemy.x,-WID,WID),y:clamp(enemy.y,1,LEN-1),v:1,role:'manual-rush'});}
    if(inp.helpPress){const q=s.p.filter(p=>p.team===0&&p.slot&&!p.dismissed&&p.id!==s.me).sort((a,b)=>far(a,enemy)-far(b,enemy))[0];if(q)Object.assign(q.go,{x:enemy.x,y:enemy.y,v:1,role:'manual-help'});}
    if((!inp.keeperRush&&s.p.some(p=>p.go.role==='manual-rush'))||(!inp.helpPress&&s.p.some(p=>p.go.role==='manual-help')))plan(s);
  }
  const h = own(s),me=inp?s.p[s.me]:null;s.human=me?.id??-1;s.longFatigue=clamp(s.energy+(s.startClock-s.clock)/Math.max(1,s.duration)*0.5,0,1); if (h) { s.stat[h.team].hold += dt; s.held += dt; }
  for (const p of s.p) {
    if(p.dismissed)continue;
    considerArmReach(s,p,inp);
    if(p.action&&(p.action.t+=dt)>p.action.duration)p.action=null; p.stun = Math.max(0, p.stun - dt); p.cool = Math.max(0, p.cool - dt); p.again = Math.max(0, p.again - dt); p.reach = Math.max(0, p.reach - dt); p.slide = Math.max(0, p.slide - dt);
    if (p.dive) { dive(s, p, dt); continue; }
    const lv = s.lv[p.team], tired = 1 - T.move.tired * s.energy * (1.45 - p.r.power / 100), max = maxSpeed(p, T) * (p.team ? lv.speed : 1) * tired * (1 + E(s, p, 'speed')) * (p.stun > 0 ? 0.14 : 1), has = b.owner === p.id;
    const waiting=has&&s.set?.by===p.id;if(s.set?.kind==='penalty'&&p===keeperFor(s,1-s.set.team)){p.vx=p.vy=0;continue;}if(s.wall?.ids.includes(p.id)&&(s.set||s.wall.flight===b.flight&&s.t-s.wall.release<.65)){p.vx=p.vy=0;continue;}
    let r=p===me&&!(waiting&&(s.set.reset?s.t>s.set.ready+3:s.t-s.set.at>6))?user(s,p,inp,dt):has?drivenByAi(s,p,dt):null;
    if(waiting&&s.ball.owner===p.id){p.vx=p.vy=0;continue;}
    if (s.phase !== 'live') return s;
    // Glide from existing running momentum, then stop on turf friction. This is
    // a bounded follow-through after the unchanged tackle verdict, not a reach boost.
    if(p.action?.slide&&p.slide>0){
      const v=p.action.slideSpeed*Math.pow(clamp(p.slide/.3,0,1),1.55),ang=p.action.heading;
      drive(p,Math.cos(ang)*v,Math.sin(ang)*v,20,dt);continue;
    }
    if (p.burst > 0) { p.burst -= dt; drive(p, p.bx * max * (p.burstScale||T.skill.boost), p.by * max * (p.burstScale||T.skill.boost), 28, dt); continue; }
    if (r) { const m = max * r[0] * (b.owner === p.id ? T.move.ball + (p.r.dribble - 75) * 0.002 : 1), q = r[1], l = q ? Math.max(1, hyp(q.x, q.y)) : 1; q ? drive(p, (q.x / l) * m, (q.y / l) * m, T.move.accel, dt) : drive(p, 0, 0, T.move.accel * 0.8, dt); } else seek(p, p.go.x, p.go.y, max * p.go.v, T.move.accel, dt);
  }
  bodies(s);protectRestart(s);
  const a = own(s);
  if (a) { // 컴퓨터 수비의 뺏기. 공이 발에서 멀어지는 순간을 노린다
    const restarting=s.set?.by===a.id, stride=touchOut(s), sprint=me===a&&inp?.sprint?0.28:0;
    const dist=0.42+stride*(0.48-(a.r.dribble-50)*0.003)+sprint+(a.action?.kind==='knockon'?0.32:0);
    if(!restarting){const tx=a.x+a.dir.x*dist,ty=a.y+a.dir.y*dist,k=Math.min(1,dt*24);b.x+=(tx-b.x)*k;b.y+=(ty-b.y)*k;b.z=a.action?.kind==='flickLob'?Math.max(0,0.56*Math.sin(Math.PI*clamp(a.action.t/a.action.duration,0,1))):0;}
    else{b.x=s.set.x;b.y=s.set.y;b.z=0;}
    for (const d of s.p) if (!restarting&&!b.handHeld && !d.dismissed&&d.team !== a.team && d.slot && d !== me && d.reach <= 0 && d.stun <= 0 && far(a, d) < T.tackle.range) { const againstPlayer=d.team===1&&a===me;if(againstPlayer&&(s.held<.5||s.t<(a.controlGuardUntil||0)))continue; d.reach = T.ai.tackleEvery * s.rng.range(0.6, 1.4) / s.lv[d.team].tackle*(againstPlayer?1.55:1); if (s.rng.chance(againstPlayer?.33:.55)) { tackle(s, d, false); break; } }
    if (s.phase!=='live')return s;
    if(own(s)&&isKeeper(a)&&b.handHeld&&!restarting){
      b.handTime=(b.handTime||0)+dt;b.z=.95;b.x=a.x+a.dir.x*.3;b.y=a.y+a.dir.y*.3;
      if(!inKeeperBox(a)){b.handHeld=false;b.handTime=0;b.rehandleBy=a.id;return stop(s,{kind:'free',team:1-a.team,x:clamp(a.x,-WID,WID),y:clamp(a.y,1,LEN-1),direct:true,reason:'handling'});}
      if(b.handTime>=8){const atk=1-a.team;s.stat[atk].corner++;return stop(s,{kind:'corner',team:atk,x:Math.sign(a.x||1)*(WID-.4),y:toY(atk,.4),reason:'keeperTime'});}
    }
    if (s.ball.owner >= 0 && (Math.abs(b.x) > WID + 0.4 || b.y < -0.4 || b.y > LEN + 0.4)) { b.owner = -1; b.kind = 'loose'; b.last = a.id; }
  } else {const previous={x:b.x,y:b.y,z:b.z};moveBall(s,dt);if(!collideFlight(s,previous))loose(s); }
  if(s.phase==='live')checkAdvantage(s);
  if (s.phase === 'live') lines(s);
  if (s.phase === 'live' && s.clock <= 0 && b.kind !== 'shot') { flushCards(s);s.phase = 'over'; say(s, 'end'); }
  return s;
}
/** 승부차기 한 번. 차는 쪽이 우리면 슛을, 상대면 골키퍼가 뛸 방향을 고른다. */
export function setPen(s, kicker, guard) {
  for (const p of s.p) if(!p.dismissed)Object.assign(p, { x: (p.slot - 5) * 2.2, y: p.team ? 56 : 50, vx: 0, vy: 0, dive: null });
  const k = s.p[kicker], g = s.p[guard], top = k.team === 0; Object.assign(k, { x: 0, y: top ? 12.2 : LEN - 12.2, dir: { x: 0, y: top ? -1 : 1 } }); Object.assign(g, { x: 0, y: top ? 0 : LEN, dir: { x: 0, y: top ? 1 : -1 } });
  Object.assign(s.ball, { x: 0, y: top ? 11 : LEN - 11, z: 0, vx: 0, vy: 0, vz: 0, owner: -1, last: k.id, kind: 'spot' }); s.mode = 'pen'; s.me = top ? k.id : g.id; s.pen = { by: k.id, guess: 0, wait: s.rng.range(1.1, 1.9), aim: s.rng.chance(0.5) ? 1 : -1, end: 0 }; s.set = null; s.charge = null; s.clock = 30;
}
export function stepPen(s, inp, dt = DT) {
  s.events.length = 0; s.t += dt; const P = s.pen, k = s.p[P.by], b = s.ball; if (s.out) { P.end += dt; for (const p of s.p) if (p.dive) dive(s, p, dt); moveBall(s, dt); if (s.shot?.goal) net(s); return s; }
  if (b.kind === 'spot') {
    if (k.team === 0) {
      if (!s.charge && inp?.a) beginShot(s, k); else if (s.charge) { const c = s.charge; c.t += dt; if (!inp?.a || c.t >= c.end) { P.guess = s.rng.chance(0.12) ? 0 : s.rng.chance(0.5) ? 1 : -1; k.dir = { x: 0, y: -1 }; letGo(s, k, c.t - c.ideal, Math.abs(inp?.mx || 0) > 0.3 ? Math.sign(inp.mx) : s.rng.chance(0.5) ? 0.35 : -0.35); } }
    } else if ((P.wait -= dt) <= 0) { P.guess = Math.abs(inp?.mx || 0) > 0.3 ? Math.sign(inp.mx) : 0; shoot(s, k, s.rng.chance(0.7) ? 'good' : 'ok', P.aim * (s.rng.chance(0.15) ? 0.2 : 1)); }
    return s;
  }
  for (const p of s.p) if (p.dive) dive(s, p, dt); moveBall(s, dt); const was = s.shot; if (b.kind === 'shot') { s.clock = 30; lines(s); }
  if (was.goal || was.wide || was.done || b.kind !== 'shot' || s.phase === 'dead') { s.phase = 'live'; s.out = { goal: !!was.goal, kind: was.goal ? 'goal' : was.save ? 'save' : 'wide' }; }
  return s;
}
export const touchOut = (s) => Math.max(0,Math.sin((own(s)?.stride||s.t)*2.5)); // 공을 치고 나가는 박자
function dive(s, p, dt) { const d = p.dive; d.t += dt; if (d.t > d.wait) { const left = Math.max(dt, d.end - d.t), v = clamp((d.x - p.x) / left, -9, 9); p.x += v * dt; p.vx = v; p.vy = 0; } if (d.t > d.end + 0.55) p.dive = null; }
function bodies(s) { // 서로 겹치지 않게 민다
  const r = s.T.move.body; for (let i = 0; i < 22; i++) for (let j = i + 1; j < 22; j++) { const a = s.p[i], c = s.p[j];if(a.dismissed||c.dismissed)continue;const dx = a.x - c.x, dy = a.y - c.y; if (dx > r || dx < -r || dy > r || dy < -r) continue; const d = hyp(dx, dy); if (d >= r || d < 1e-6) continue; const k = (r-d)/d/2, strength=(p)=>p.r.physical??p.r.power, w=clamp(1+(strength(c)-strength(a))*0.008+(c.id===s.ball.owner?0.12:a.id===s.ball.owner?-0.12:0),0.55,1.45); a.x += dx * k * w; a.y += dy * k * w; c.x -= dx * k * (2 - w); c.y -= dy * k * (2 - w); }
}
function loose(s) { // 흐르는 공에 누가 닿는지
  const b = s.ball, T = s.T, v = hyp(b.vx, b.vy), last = s.p[b.last];
  if (b.air && b.vz < 0 && b.z < T.ball.head && b.z > 1.1 && b.contest !== b.flight) {
    const w = aerial(s); if (w) { b.contest = b.flight; return header(s, w); }
  }
  for (const p of s.p) {
    if(p.dismissed)continue;const d = far(p, b); if (d > 1.6 || p.again > 0 || p.stun > 0.3 || p.tried === b.flight) continue;
    if (b.kind === 'shot') { // 몸으로 막기. 골키퍼는 lines에서 처리한다
      if (p.team === last.team || isKeeper(p) || (s.wall?.flight===b.flight&&s.wall.ids.includes(p.id)) || d > T.shot.blockWide || b.z > 1.9 || !s.shot) continue; p.tried = b.flight;
      if (s.rng.chance(T.shot.block + E(s, p, 'wall'))) { const t = s.rng.range(0, 6.28); say(s, 'block', { by: p.id }); s.shot.blocked = true; s.stat[last.team].on -= s.shot.on ? 1 : 0; const q = s.p.find((x) => x.dive); if (q) q.dive = null; kick(s, p, Math.cos(t) * 5, Math.sin(t) * 5, 2, 'loose'); p.again = 0.2; return; }
      continue;
    }
    if (b.z > (!isKeeper(p)?1.2:T.ball.head) || d > (!isKeeper(p)?T.ball.reach:inBox(p) ? T.ball.gkReach : 0.6)) continue;
    const pal=p.team===last.team, targeted=b.to===p.id;
    // Longer CPU possessions create cumulative fatigue; receiving a fast ball becomes less clean.
    // A player's direct pass or directly controlled receiver does not receive this adjustment.
    const controlLoss=targeted&&pal&&!b.userKick&&p.id!==s.human?(s.longBuild||0)*(0.045+0.025*(s.longFatigue||0)+clamp((v-6)*0.003,0,0.022))*(1+clamp((80-p.r.dribble)*0.007,-0.2,0.2)):0;
    const hit=clamp(targeted?T.touch.mate+(p.r.dribble-75)*0.003-controlLoss:pal||b.kind==='loose'?0.92:T.touch.base+(p.r.defend-72)*T.touch.per-(v-12)*T.touch.fast+E(s,p,'read'),0.06,0.99);
    if (isKeeper(p)||s.rng.chance(hit)) return take(s, p); p.tried = b.flight; if (b.to === p.id) { b.vx *= 0.45; b.vy *= 0.45; b.kind = 'loose'; } // 받다가 흘렸다
  }
}
const inBox = (p) => Math.abs(p.x) < 20 && (p.team ? p.y < 16.5 : p.y > LEN - 16.5);
function header(s, p) {
  if(isKeeper(p))return take(s,p); const g = goalOf(p.team), d = far(p, g), b = s.ball;
  if (b.off.includes(p.id)) return take(s, p);
  if (d < 13) { const c = chance(s, p, 'ok', true); if (c > 0.03) { p.x = b.x - 0.2; if (s.p[b.last].team === p.team) { s.stat[p.team].passOk++; s.lastPass = { from: b.last, to: p.id, t: s.t }; } return shoot(s, p, s.rng.chance(0.5) ? 'good' : 'ok', null, true); } }
  if (ahead(1 - p.team, p.y) < 24) { const x = s.rng.range(-1, 1); kick(s, p, x * 9, (p.team ? 1 : -1) * 12, 5, 'loose', 1.8); return say(s, 'clear', { by: p.id }); } // 걷어 낸다
  take(s, p);
}
function net(s) { // 골이 된 공은 그물 안에 머문다
  const b = s.ball, P = s.T.pitch, back = b.y < LEN / 2 ? -1.7 : LEN + 1.7, side = P.goalHalf - 0.12, roof = P.goalH - 0.12;
  if (b.y < LEN / 2 ? b.y < back : b.y > back) { b.y = back; b.vx *= 0.2; b.vy = 0; }
  if (Math.abs(b.x) > side) { b.x = Math.sign(b.x) * side; b.vx = 0; }
  if (b.z > roof) { b.z = roof; b.vz = Math.min(0, b.vz); }
}
function lines(s) {
  const b = s.ball, P = s.T.pitch, S = s.shot;
  if (b.kind === 'shot' && (!S || s.t - S.t0 > S.t + 0.7)) b.kind = 'loose';
  if (b.kind === 'shot' && S) {
    const gk=keeperFor(s,1-S.team), top = S.team === 0, reach = top ? b.y <= Math.max(0.35, gk.y - 0.3) : b.y >= Math.min(LEN - 0.35, gk.y + 0.3);
    if (S.save && reach) {
      const hold = s.rng.chance(clamp(s.T.keeper.hold+(gk.gk.catch-75)*.008-Math.max(0,hyp(b.vx,b.vy)-22)*.03,.08,.96)); s.stat[gk.team].save++; gk.sv++; gk.x = b.x; say(s, 'save', { by: gk.id, hold }); S.done = true;
      if (hold) { gk.dive = null;take(s,gk,false); s.mind.t = 1.1; } else { const out = Math.sign(b.x - 0.01) || 1; kick(s,gk,out*s.rng.range(6,11)*(0.65+gk.gk.clear*.005),(top?1:-1)*s.rng.range(-12,7),2.5,'loose',Math.max(0,b.z));setAction(gk,'gkPunch',.5);gk.again = 0.7; } return;
    }
    if ((b.y < 0 || b.y > LEN) && Math.abs(b.x) < P.goalHalf && b.z < P.goalH && (b.y < 0) === top) return b.indirect||b.restart==='throw'?stop(s,{kind:'goalkick',team:1-S.team,x:0,y:toY(S.team,6)}):goal(s, S);
    if((b.y<0||b.y>LEN)&&!S.wide){S.wide=true;if(S.on){s.stat[S.team].on--;S.on=false;}say(s,'wide',{by:S.by});}
  }
  const t = s.p[b.last].team;
  if(s.advantage&&(Math.abs(b.x)>WID+.12||b.y<-.12||b.y>LEN+.12)&&t===s.advantage.team){return stop(s,s.advantage.restart);}
  if (Math.abs(b.x) > WID + 0.12) return stop(s, { kind: 'throw', team: 1 - t, x: Math.sign(b.x) * (WID - 0.2), y: clamp(b.y, 1, LEN - 1) });
  if (b.y < -0.12 || b.y > LEN + 0.12) {
    const atk = b.y < 0 ? 0 : 1; if (t === atk) stop(s, { kind: 'goalkick', team: 1 - atk, x: Math.sign(b.x || 1) * 6, y: toY(atk, 6) });
    else { s.stat[atk].corner++; stop(s, { kind: 'corner', team: atk, x: Math.sign(b.x || 1) * (WID - 0.4), y: toY(atk, 0.4) }); }
  }
}
function goal(s, S) {
  if(!S.on){s.stat[S.team].on++;S.on=true;}
  const p = s.p[S.by], L = s.lastPass, help = L && L.to === p.id && s.t - L.t < 9 && L.from !== p.id ? L.from : -1; S.goal = S.done = true; p.g++; if (help >= 0) s.p[help].a++; s.stat[S.team].goals++;
  s.log.push({ team: S.team, by: p.id, help, left: s.clock }); say(s, 'goal', { by: p.id, help, team: S.team }); stop(s, { kind: 'kickoff', team: 1 - S.team, x: 0, y: LEN / 2 }, s.T.match.goalWait);
}
/** 수비할 때 조작 선수를 공에 가까운 선수로 자동으로 바꾼다. 자주 튀지 않게 확실히 나을 때만. */
function choose(s) {
  const b = s.ball, h = own(s); if (h?.team === 0) return; if (b.owner < 0 && b.to >= 0 && s.p[b.to].team === 0 && s.p[b.to].slot&&!s.p[b.to].dismissed) { s.me = b.to; return; }
  const g = goalOf(1), cost = (p) => (h ? far(p, h) + (far(p, g) > far(h, g) + 1 ? 4 : 0) : meet(s, p).t * 7) + (p.stun > 0.2 ? 4 : 0); let best = s.p[s.me], v = cost(best) - (h ? 3.5 : 2.5);
  if (s.hold > s.t) return; for (const p of s.p) if (p.team === 0 && p.slot&&!p.dismissed) { const c = cost(p); if (c < v) { v = c; best = p; } } s.me = best.id;
}
function swap(s,dir=null) { // 버튼으로 바꾸기: 공에 가까운 순서로 다음 선수
  const h = own(s); if (h?.team === 0) return; const at = h || s.ball, l = s.p.filter((p) => p.team === 0 && p.slot&&!p.dismissed).sort((a, c) => far(a, at) - far(c, at)); if(!l.length)return;let next=l[0].id===s.me?l[1]:l[0];
  if(dir){const p=s.p[s.me],m=hyp(dir.mx||0,dir.my||0);if(m>.2){let score=-Infinity;for(const q of l){if(q.id===p.id)continue;const d=far(p,q)||1,v=((q.x-p.x)*dir.mx+(q.y-p.y)*dir.my)/(d*m)-d*.012;if(v>score&&v>0){score=v;next=q;}}}}
  if(!next)return;s.me=next.id; s.hold = s.t + 1.6; say(s, 'switch', { to: s.me });
}
export const seatPos = (i) => SLOT_POS[i];
