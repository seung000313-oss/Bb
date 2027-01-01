import { integrateMotion } from '../locomotion.mjs';
// 공격권 한 번. 고정 간격으로 step을 부르면 같은 시드와 입력에서 항상 같은 결과가 나온다.
// 상태 s는 빠르게 돌리려고 제자리에서 바꾼다. 저장하지 않으며, 끝나면 s.out만 남긴다.
import { stepTip } from './tip.mjs';
import { makeRng } from '../rng.mjs';
import { advanceTime, bonusAt, buildSnapshot, fullcourtInit, FULL_LENGTH } from './fullcourt.mjs';
import { tacticalOffense, tacticalDefense, tacticalScreen, tacticalFoeRoute, tacticalHelp, tacticalCommand, tacticalDrive, defenseScheme } from './tactics.mjs';
import { contestOf, hyp, flightAt, gradeOf, hoopDist, isThree, makeChance, makeFlight, meter, passAt, passTime, SKILL, zoneOf, selectMidShotMotion, specialtyShotProfile, specialtyShotRelease, dribbleBallPosition } from './shot.mjs';

export const DT = 1 / 60;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const near = (a, b) => hyp(a.x - b.x, a.y - b.y);
const actor = (id, team, spot, who) => ({
  id, team, x: spot[0], y: spot[1], vx: 0, vy: 0, dir: { x: 0, y: team ? 1 : -1 }, r: who.r, h: who.h || 198, name: who.name, no: who.no ?? 0, look: who.look, key:who.key??id,slot:who.slot??id,pos:who.pos,
  action: null, plantedFor:0, dribbleT: 0, stun: 0, jump: -1, burst: 0, bx: 0, by: 0, cool: 0, stealCool: 0, trail: [],
});

/** side: 'off'면 내가 공격수 0번, 'def'면 내가 수비수 0번. off/def는 다섯 명씩. team이면 일반 경기라 패스를 받은 선수가 0번이 된다. */
export function createPlay({ side, scene, off, def, eff, clutch, seed, team = false, foeTiming = 1, full=null }, T) {
  if(full)T={...T,court:{...T.court,length:FULL_LENGTH,full:true}};
  if (team) scene = { ...scene, off: scene.off.map((p) => [...p]), moves: (scene.moves || []).map((m) => ({ ...m })) };
  const s = {
    team, foeTiming, feed: null, cutT: 2.2,
    side, T, t: 0, clock: scene.clock ?? T.play.clock, phase: 'live', scene, rng: makeRng(seed), eff: eff || {}, clutch: !!clutch,
    off: off.map((w, i) => actor(i, 0, scene.off[i], w)), def: null, holder: 0, shot: null, pass: null, catchAt: 0, helper: -1, helpT: 0, deadT: 0,
    out: null, moves: 0, fakes: 0, events: [], ai: null, freeT: 0,
  };
  s.def = def.map((w, i) => {
    const o = s.off[i], g = i ? T.help.sag : T.move.gap + (scene.slack || 0), d = Math.max(0.1, near(o, { x: 0, y: T.court.hoopY }));
    return actor(i, 1, [o.x - (o.x * g) / d, clamp(o.y - ((o.y - T.court.hoopY) * g) / d + (scene.transition && i !== 4 ? 1.7 : 0), 0.5, T.court.length - 2)], w);
  });
  if(scene.objective&&!team) {
    s.objective=scene.objective;s.goalMate=scene.goalMate??null;
    // These are pre-existing opportunities, not pre-awarded baskets: the actual
    // engine still determines the result after the user's input.
    scene.guards.forEach((spot,i)=>Object.assign(s.def[i],{x:spot[0],y:spot[1]}));
    if(s.objective==='shot'||s.objective==='pass'){
      s.def[0].stun=.55;
      if(s.goalMate){
        const target=s.off[s.goalMate];
        // Defense is recovering from a prior rotation, not frozen: nearby
        // defenders have staggered first steps rather than instantly closing.
        for(const d of s.def)if(d===s.def[s.goalMate]||near(d,target)<5.0)d.stun=d===s.def[s.goalMate]?1.0:.65;
      }
    }
  }
  if (side === 'def') {s.ai = foePlan(s); if(s.objective==='defense')Object.assign(s.ai,{want:'rim',wait:.15,next:1.2,fakes:0,look:99});}
  if(full)fullcourtInit(s,full);
  return s;
}
export const me = (s) => s.side==='off'?s.off[0]:(s.team&&s.def.find(a=>a.key===s.userDefKey))||s.def[0];
export function switchDefense(s,input={}){
  if(!s.team||s.side!=='def'||!['live','pass','gather'].includes(s.phase))return false;
  const current=me(s), index=Number.isInteger(input.switchTo)?input.switchTo:-1;
  let next=s.def[index];
  if(!next&&input.switch&&!s.switchHeld){
    const target=s.phase==='pass'?s.off[s.pass?.i]||s.off[0]:s.off[0];
    const order=[...s.def].sort((a,b)=>near(a,target)-near(b,target)||a.id-b.id);
    next=order[0]===current?(order[1]||current):order[0];
  }
  s.switchHeld=!!input.switch;
  if(!next||next===current)return false;
  s.userDefKey=next.key;current.bodyUp=false;say(s,'switch',{key:next.key,by:next.id});return true;
}
const isMe = (s, a) => a === me(s);
const E = (s, a, k) => (isMe(s, a) ? s.eff[k] || 0 : 0);
const say = (s, type, extra) => s.events.push({ type, t: s.t, ...extra });
const act = (a, kind, duration, side = 1) => { a.action = { kind, t: 0, duration, side }; };
export function dribbleKind(mx, my, moveType) {
  if (['cross', 'spin', 'stepback'].includes(moveType)) return moveType;
  return Math.abs(my) > Math.abs(mx) * 1.25 && Math.abs(my) > 0.3 ? my > 0 ? 'stepback' : 'spin' : 'cross';
}
export function shotMotion(a, o, requested) {
  if (o.zone !== 'rim') return selectMidShotMotion(requested,o.zone);
  const dunk = a.h >= 190 && a.r.finish >= 75 && o.dist <= 2.3 && (hyp(a.vx, a.vy) > 1.4 || o.dist < 1.15);
  return (requested === 'dunk' && dunk) || (requested !== 'layup' && dunk && o.contest < 0.55) ? 'dunk' : 'layup';
}
export const airborne = (a, T) => a.jump >= 0 && a.jump >= T.defend.upFrom && a.jump <= T.defend.upTo;
export const jumpHeight = (a, T) => (a.jump < 0 ? 0 : Math.max(0, 0.62 * Math.sin((Math.PI * a.jump) / T.defend.jump)));

function drive(a, mx, my, max, T, dt) {
  const m = hyp(mx, my), k = m > 1 ? 1 / m : 1;
  const tx = mx * k * max, ty = my * k * max, travel=integrateMotion(a,tx,ty,T.move.accel,dt,'five');
  a.x+=travel.x;a.y+=travel.y;
  const edge=a.inbound?-.48:.3, ymin=a.inbound?-.48:.4,ymax=T.court.full?(a.inbound?T.court.length+.48:T.court.length-.4):T.court.length-2;
  a.x=clamp(a.x,-T.court.halfWidth+edge,T.court.halfWidth-edge);a.y=clamp(a.y,ymin,ymax);
  if (hyp(a.vx, a.vy) > 0.6) { const v = hyp(a.vx, a.vy); a.dir = { x: a.vx / v, y: a.vy / v }; }
}
const seek = (a, x, y, max, T, dt) => { const dx = x - a.x, dy = y - a.y, d = hyp(dx, dy), f = Math.min(1, d / 0.35) / Math.max(d, 1e-6); drive(a, dx * f, dy * f, max, T, dt); };
function bump(a, b, r) { // 공격수가 수비 몸을 뚫지 못하게 민다. 수비가 버틴다.
  const d = near(a, b);
  if (d >= r || d < 1e-6) return false;
  const k = (r - d) / d, dx = a.x - b.x, dy = a.y - b.y;
  const nx = dx / d, ny = dy / d, closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
  if (closing < 0) { a.vx -= nx * closing * 0.65; a.vy -= ny * closing * 0.65; b.vx += nx * closing * 0.35; b.vy += ny * closing * 0.35; }
  a.x += dx * k * 0.75; a.y += dy * k * 0.75; b.x -= dx * k * 0.25; b.y -= dy * k * 0.25;
  return true;
}

// All ten athletes have collision hulls, including off-ball cuts and rebound chases.
function separateAll(s) {
  const players=[...s.off,...s.def], r=s.T.move.body;
  for(let i=0;i<players.length;i++)for(let j=i+1;j<players.length;j++){
    const a=players[i],b=players[j];let dx=a.x-b.x,dy=a.y-b.y,d=hyp(dx,dy);
    if(d>=r)continue;
    if(d<1e-6){const k=(i*7+j)*2.399;dx=Math.cos(k);dy=Math.sin(k);d=1; }
    const penetration=Math.max(0,r-hyp(a.x-b.x,a.y-b.y)),nx=dx/d,ny=dy/d,push=Math.min(0.24,penetration/2);
    // During a dead-ball retrieval the stopped players make room for the inbounder.
    // Move the blocker, never shove the retrieving player away from the ball.
    const aInbound=s.phase==='inbound'&&a===s.off[s.restart?.by],bInbound=s.phase==='inbound'&&b===s.off[s.restart?.by];
    if(aInbound){b.x-=nx*push*2;b.y-=ny*push*2;}
    else if(bInbound){a.x+=nx*push*2;a.y+=ny*push*2;}
    else {a.x+=nx*push;a.y+=ny*push;b.x-=nx*push;b.y-=ny*push;}
    const close=(a.vx-b.vx)*nx+(a.vy-b.vy)*ny;
    if(close<0){if(!aInbound){a.vx-=nx*close*0.35;a.vy-=ny*close*0.35;}if(!bInbound){b.vx+=nx*close*0.35;b.vy+=ny*close*0.35;}}
  }
  for(const p of players){const edge=p.inbound?-.48:.3;p.x=clamp(p.x,-s.T.court.halfWidth+edge,s.T.court.halfWidth-edge);p.y=clamp(p.y,p.inbound?-.48:.4,s.fullCourt?(p.inbound?s.T.court.length+.48:s.T.court.length-.4):s.T.court.length-2);if(p.inbound&&!s.restart&&p.x>=-s.T.court.halfWidth+.35&&p.x<=s.T.court.halfWidth-.35&&p.y>=.45&&p.y<s.T.court.length-.45)p.inbound=false;}
}
function reboundSeek(s,R,dt){
  const winner=(R.team?s.def:s.off)[R.i],target=R.target;
  if(!R.jobs){
    const jobs=new Map(), nearBall=p=>near(p,target)-.025*p.r.rebound;
    for(const group of [s.off,s.def]){
      const order=group.filter(p=>p!==winner).sort((a,b)=>nearBall(a)-nearBall(b));
      const contender=order.shift(),boxer=order.shift();
      if(contender)jobs.set(contender,{role:'contest',side:contender.x<target.x?-1:1});
      if(boxer)jobs.set(boxer,{role:'box',x:boxer.x,y:boxer.y,side:boxer.x<target.x?-1:1});
      order.forEach((p,i)=>jobs.set(p,{role:'outlet',x:(p.x<0?-1:1)*(3.6+(i%2)*1.25),y:Math.max(7.5,p.y)}));
    }
    jobs.set(winner,{role:'winner'});R.jobs=jobs;
  }
  for(const [p,job] of R.jobs){
    if(job.role==='winner')seek(p,target.x,target.y,5.7,s.T,dt);
    else if(job.role==='contest')seek(p,target.x+job.side*1.2,target.y+1.15,3.55,s.T,dt);
    else if(job.role==='box')seek(p,clamp(job.x*.65+target.x*.35,-5,5),clamp(Math.max(target.y+2.7,job.y),2.0,s.T.court.length-2),2.25,s.T,dt);
    else seek(p,job.x,job.y,2.75,s.T,dt);
  }
  separateAll(s);
}
/** 지금 던지면 어떻게 되는지. 화면 안내와 판정이 같은 값을 쓴다. */
export function outlook(s, a = s.off[s.holder]) {
  const T = s.T, zone = zoneOf(a, T), skill = a.r[SKILL[zone]];
  let contest = 0, by = null, dist = 99;
  for (const d of s.def) {
    const gap = near(a, d);
    if (gap < dist) dist = gap;
    // 림으로 가는 길 뒤쪽에 있는 수비는 방해하지 못한다
    const behind = hoopDist(d, T.court) > hoopDist(a, T.court) + 0.35 ? 0.45 : 1;
    const c = contestOf(gap, airborne(d, T), d.r.defense + (isMe(s, d) ? (s.eff.contest || 0) * 100 : 0), T) * behind;
    if (c > contest) { contest = c; by = d; }
  }
  return { zone, skill, contest: Math.min(1, contest), by, gap: dist, dist: hoopDist(a, T.court) };
}
/** 지금 올라가면 공을 놓는 순간 얼마나 막힐지. 봇과 '간격' 표시가 같이 쓴다. */
export function shotOutlook(s) {
  const T = s.T, a = s.off[0], o = outlook(s, a), wait = o.zone === 'rim' ? T.shot.idealRim : T.shot.ideal;
  let contest = 0;
  for (const d of s.def) {
    const g = near(a, d); if (g > 5) continue;
    const v = T.move.defBase + d.r.defense * T.move.defPer + d.r.speed * T.move.defPerSpeed, gap = Math.max(T.move.body, g - Math.max(0, wait - d.stun) * v * (d.id === 0 || s.helper === d.id ? 0.7 : 0));
    const up = d.jump < 0 ? d.stun < wait - 0.2 && gap < 1.7 : d.jump + wait < T.defend.upTo, behind = hoopDist(d, T.court) > hoopDist(a, T.court) + 0.35 ? 0.45 : 1;
    contest = Math.max(contest, contestOf(gap, up, d.r.defense, T) * behind);
  }
  return { ...o, contest };
}
/** 지금 i번에게 주면 공을 놓는 순간 수비가 얼마나 붙어 있을지. 봇과 '빈 동료' 표시가 같이 쓴다. */
export function passOutlook(s, i) {
  const T = s.T, a = s.off[0], b = s.off[i], o = outlook(s, b), len = near(a, b), fly = len / T.pass.speed;
  const d = s.def[i], v = T.move.defBase + d.r.defense * T.move.defPer + d.r.speed * T.move.defPerSpeed;
  const run = Math.max(0, fly - T.help.close + 0.08 + T.shot.idealCatch - d.stun) * v * 0.8;
  const gap = Math.max(0.75, o.gap - run), contest = contestOf(gap, gap < 1.3, d.r.defense, T);
  let lane = 9;
  for (const e of s.def) { const k = clamp(((e.x - a.x) * (b.x - a.x) + (e.y - a.y) * (b.y - a.y)) / (len * len || 1), 0, 1); if (k > 0.12 && k < 0.97) lane = Math.min(lane, hyp(e.x - a.x - (b.x - a.x) * k, e.y - a.y - (b.y - a.y) * k)); }
  return { ...o, contest, lane, risky: lane < T.pass.steal, open: contest < 0.25 && lane >= T.pass.steal };
}
const effFor = (s, a, zone) => {
  if (!isMe(s, a)) return s.side === 'off' ? { any: -s.T.shot.mateNerve } : {}; // 승부처의 동료는 조금 떤다
  const e = { ...s.eff, any: (s.clutch ? s.eff.clutch || 0 : 0) + (zone !== 'rim' && s.moves > 0 ? s.eff.pullup || 0 : 0) };
  return e;
};

function startGather(s, a, requested) {
  const o = outlook(s, a), motion = shotMotion(a, o, requested), m = meter(o.zone, o.skill, o.contest, effFor(s, a, o.zone), s.T,motion);
  if (motion === 'dunk') m.ideal = s.T.shot.idealRim + 0.08;
  if (a.id && s.side === 'off') m.ideal = s.T.shot.idealCatch;
  s.phase = 'gather';
  s.shot = { by: a.id, t: 0, zone: o.zone, motion, ...m, three: o.zone === 'three', speed: hyp(a.vx, a.vy), pump: false };
  if(specialtyShotProfile(motion)){const dist=Math.max(.1,hoopDist(a,s.T.court));s.shot.driftDir={x:-a.x/dist,y:(s.T.court.hoopY-a.y)/dist};s.shot.driftApplied=0;a.burst=0;}
  act(a, motion, m.ideal + 0.3); say(s, 'gather', { zone: o.zone, motion });
}
function release(s, err) {
  const T = s.T, a = s.off[s.shot.by], o = outlook(s, a), zone = s.shot.zone, eff = effFor(s, a, zone);
  const grade = gradeOf(err, s.shot.half, T), moving = clamp(s.shot.speed / 5, 0, 1) * (zone === 'rim' ? 0 : 1 - (eff.pullup ? 0.5 : 0));
  let p = makeChance({ zone, dist: o.dist, skill: a.r[SKILL[zone]], contest: o.contest, grade, moving, eff, motion:s.shot.motion }, T);
  if(s.fullCourt&&o.dist>11)p*=Math.exp(-(o.dist-11)*.32);
  if (s.shot.motion === 'dunk') p = clamp(p + 0.06 * (1 - o.contest), T.shot.min, T.shot.max);
  const S = T.shot, b = o.by;
  const pb = b && o.gap < S.blockRange && airborne(b, T) ? clamp(S.blockBase + (b.r.defense - a.r[SKILL[zone]]) * S.blockPer + (b.h - a.h) * 0.004 + E(s, b, 'block') - (eff.tough || 0) * 0.2, 0.02, 0.5) : 0;
  const blocked = s.rng.chance(pb), made = !blocked && s.rng.chance(p), pts = s.shot.three ? 3 : 2;
  // Regular games: contact at the shooting arm can generate a shooting foul. No clutch log schema changes.
  const foul = !!(s.team && b && o.gap < 1.15 && (b.jump >= 0 || b.reachIntent) && s.rng.chance(clamp(0.045 + o.contest * 0.06 + (b.r.defense < 75 ? 0.025 : 0), 0, 0.17)));
  const awarded = foul ? (made ? 1 : pts) : 0;
  const ftProb = clamp(0.45 + ((a.r.mid + a.r.three) / 2) * 0.004, 0.58, 0.92);
  const ft = Array.from({ length: awarded }, () => s.rng.chance(ftProb));
  if (foul) { say(s, 'foul', { by: b.id }); b.action = null; }
  Object.assign(s.shot, { grade, err, p, contest: o.contest, gap: o.gap, dist: o.dist, made, blocked, blocker: blocked ? b.id : -1, ft: 0 });
  const releaseK=clamp(s.shot.t/s.shot.ideal,0,1);
  s.shot.releaseK=releaseK;
  const specialFrom=specialtyShotRelease(a,s.shot.motion,T.court,releaseK);
  const from=specialFrom||a, h0=specialFrom?.z??(s.shot.motion === 'dunk' ? T.court.rimH+0.13 : zone === 'rim' ? 2.5 : 2.35);
  s.shot.flight = blocked
    ? { from: { x: from.x, y: from.y, z: h0 }, to: { x: from.x, y: from.y, z: h0 }, T: 0.01, vz: 0, made: false, out: { x: s.rng.range(-3, 3), y: 4, z: 2 } }
    : makeFlight(from, h0, made, s.rng, T.court);
  if(s.shot.motion==='dunk'&&made&&!blocked){const f=s.shot.flight;f.T=0.2;f.vz=(f.to.z-f.from.z)/f.T+9.8*f.T/2;}
  s.shot.t = 0; s.phase = 'flight'; s.holder = -1; a.jump = Math.max(a.jump, 0);
  act(a, s.shot.motion, 0.65); if (blocked && b) act(b, 'block', 0.6);
  say(s, 'release', { grade }); if (blocked) say(s, 'block');
  s.result = { pts: (made ? pts : 0) + ft.filter(Boolean).length, kind: foul ? 'foul' : blocked ? 'block' : made ? 'make' : 'miss', fgm: made ? 1 : 0, fga: foul && !made ? 0 : 1, ftm: ft.filter(Boolean).length, fta:awarded,lastFtMade:ft.at(-1)??null,foulBy:foul?b.key:-1,foulType:foul?'shooting':null, by: a.id, zone, motion:s.shot.motion, three: s.shot.three, p, grade, contest: o.contest, gap: o.gap, assist: made && a.id !== 0 && s.side === 'off', early: err < 0, key: a.key, help: made && s.feed && s.feed.key !== a.key && s.t - s.feed.t < 4.5 ? s.feed.key : -1, stop: !foul && blocked ? b.key : -1 };
  if(s.objective){s.result.objective=s.objective;s.result.objectiveSuccess=s.objective==='shot'?made&&a.id===0:s.objective==='pass'?s.passCaught===s.goalMate:!made;}
  s.ft = ft; s.ftAt = 0;
  s.ftFlights=ft.map(m=>makeFlight({x:0,y:T.court.hoopY+4.23},2.22,m,s.rng,T.court));
  if (s.team && ((!made&&!foul)||(foul&&ft.at(-1)===false))) {
    const flight=foul?s.ftFlights.at(-1):s.shot.flight, landing=flightAt(flight,flight.T+0.62);
    if(s.fullCourt&&(Math.abs(landing.x)>T.court.halfWidth||landing.y>T.court.length||landing.y<0)){
      Object.assign(s.result,{outOfBounds:true,retain:blocked&&!foul,shotClockAfter:s.clock});
    } else {
    // Choose the actual player using reach, position, height and rebounding. Preserve the defensive box-out advantage.
    const groups = [s.off, s.def], weights = groups.map(list => list.map(q => {
      const arrival = near(q, landing), ability = Math.max(4, q.r.rebound - 35 + (q.h - 195) * 0.55);
      const reachable=arrival<=5.5*(flight.T+0.62)+0.7;return ability ** 1.15 / (1 + arrival * arrival * 0.13)*(reachable?1:0.015);
    }));
    const sum = weights.map(w => w.reduce((a,b) => a+b,0));
    const prob = clamp(0.24 + (sum[0]-sum[1]) / Math.max(1,sum[0]+sum[1]) * 0.18, 0.12, 0.38);
    const t = s.rng.chance(prob) ? 0 : 1;
    let q = s.rng.next() * sum[t], i = 0; while(i<4 && (q -= weights[t][i]) > 0) i++;
    s.rebound = { team: t, key: groups[t][i].key, i, target:landing,after:0.62,t:0,afterFree:foul };
    Object.assign(s.result,{reboundTeam:t,reboundKey:s.rebound.key});
    }
  }
  s.releaseTime=s.t; s.finishTime = s.t + s.shot.flight.T + (s.rebound?.after || 0);
}
function nextFreeThrow(s) {
  const a=s.off[s.shot.by],made=s.ft[s.ftAt];
  if(s.fullCourt&&s.ftAt===0&&!s.ftReady){
    const others=s.off.filter(p=>p!==a),targets=new Map([[a,{x:0,y:s.T.court.hoopY+4.23}]]);
    others.forEach((p,i)=>targets.set(p,{x:(i%2?1:-1)*2.6,y:s.T.court.hoopY+2.7+Math.floor(i/2)*2.25}));
    s.def.forEach((p,i)=>targets.set(p,{x:(i%2?1:-1)*2.6,y:s.T.court.hoopY+1.6+Math.floor(i/2)*2.0}));
    s.ftSetup={targets,t:0,from:ballPos(s)};s.phase='ftSetup';return;
  }
  if(!s.fullCourt){
    a.x=0;a.y=s.T.court.hoopY+4.23;a.vx=a.vy=0;
    if(s.ftAt===0){const other=s.off.filter(p=>p!==a);for(let i=0;i<other.length;i++)Object.assign(other[i],{x:(i%2?1:-1)*2.6,y:s.T.court.hoopY+2.7+Math.floor(i/2)*2.25,vx:0,vy:0});for(let i=0;i<s.def.length;i++)Object.assign(s.def[i],{x:(i%2?1:-1)*2.6,y:s.T.court.hoopY+1.6+Math.floor(i/2)*2.0,vx:0,vy:0});}
  }
  if(s.fullCourt&&s.manualFreeThrows&&s.side==='off'){
    s.phase='ftAim';s.ftAim={t:0,hold:0,ideal:.55,half:.12,started:false};act(a,'ftAim',2.8);say(s,'ftReady',{n:s.ftAt+1,total:s.ft.length});return;
  }
  launchFreeThrow(s);
}
function launchFreeThrow(s){
  const a=s.off[s.shot.by],f=s.ftFlights[s.ftAt];s.shot.flight=f;s.shot.t=0;s.phase='freeThrow';act(a,'freeThrow',f.T);
  say(s,'freeThrow',{n:s.ftAt+1,total:s.ft.length,made:s.ft[s.ftAt]});
}
// Manual FT timing uses the actual release instead of the original auto outcome.
// No manual input means the same precomputed auto result; normal bot/headless behavior is unchanged.
function freeThrowAim(s,inp,dt){
 const R=s.ftAim,a=s.off[s.shot.by],T=s.T;R.t+=dt;
 if(inp.ft){R.started=true;R.hold+=dt;if(R.hold<1.15)return;}
 if(!R.started&&R.t<2)return;
 if(R.started){
   const grade=gradeOf(R.hold-R.ideal,R.half,T),prob=clamp(.45+((a.r.mid+a.r.three)/2)*.004+(grade==='perfect'?.12:grade==='good'?.04:grade==='ok'?-.12:-.32),.08,.98);
   const made=s.rng.chance(prob),old=s.ft[s.ftAt];s.ft[s.ftAt]=made;s.result.pts+=Number(made)-Number(old);s.result.ftm+=Number(made)-Number(old);
   const f=makeFlight({x:0,y:T.court.hoopY+4.23},2.22,made,s.rng,T.court);s.ftFlights[s.ftAt]=f;
   if(s.ftAt===s.ft.length-1){
     s.result.lastFtMade=made;s.rebound=null;delete s.result.reboundTeam;delete s.result.reboundKey;delete s.result.outOfBounds;
     if(!made){const target=flightAt(f,f.T+.62);if(Math.abs(target.x)>T.court.halfWidth||target.y>T.court.length||target.y<0){s.result.outOfBounds=true;}else{
       const groups=[s.off,s.def],weights=groups.map(list=>list.map(q=>Math.max(4,q.r.rebound-35+(q.h-195)*.55)**1.15/(1+near(q,target)**2*.13))),sum=weights.map(w=>w.reduce((a,b)=>a+b,0)),team=s.rng.chance(clamp(.24+(sum[0]-sum[1])/Math.max(1,sum[0]+sum[1])*.18,.12,.38))?0:1;
       let i=0,n=s.rng.next()*sum[team];while(i<4&&(n-=weights[team][i])>0)i++;s.rebound={team,key:groups[team][i].key,i,target,after:.62,t:0,afterFree:true};Object.assign(s.result,{reboundTeam:team,reboundKey:s.rebound.key});
     }}
   }
   say(s,'ftRelease',{grade,prob,made});
 }
 s.ftAim=null;launchFreeThrow(s);
}
function finish(s,result,ball=ballPos(s)){
  if(s.fullCourt){result={...result,court:buildSnapshot(s,result,ball),gameUsed:s.gameUsed};}
  if(s.objective){
    const ok=s.objective==='shot'?result.kind==='make'&&result.by===0:s.objective==='pass'?s.passCaught===s.goalMate:result.kind!=='make';
    result={...result,objective:s.objective,objectiveSuccess:ok};
  }
  s.out=result;s.phase='dead';s.deadT=0;s.frozenBall=s.fullCourt?ball:null;say(s,'end',{kind:result.kind});
}
const lost=(s,kind,defender=null)=>{
  const ball=ballPos(s),steal=['strip','intercept','steal'].includes(kind),stop=steal?(defender??s.def[kind==='intercept'?s.pass.thief:0]).key:-1;
  s.holder=-1;finish(s,{pts:0,kind,by:0,key:s.off[0].key,help:-1,stop},ball);
};
// Narrow team-control charge: a driving ballhandler enters an established, grounded
// defender's cylinder outside the restricted arc. Ordinary body contact stays a bump.
export function chargeContact(s,a,d){
 if(!s.fullCourt||s.phase!=='live'||s.holder!==0||a.burst<=0||d.plantedFor<.24||d.jump>=0||d.stun>0||hyp(d.vx,d.vy)>.9)return false;
 const dx=a.x-d.x,dy=a.y-d.y,dist=hyp(dx,dy),speed=hyp(a.vx,a.vy);
 if(dist<1e-6||dist>s.T.move.body+.035||dy<.18||speed<3.5||hoopDist(d,s.T.court)<1.35)return false;
 const closing=-(a.vx*dx+a.vy*dy)/dist;return closing>3.4&&closing/speed>.82;
}
function charge(s,a,d){
 act(a,'charge',.40);act(d,'chargeFall',.65);say(s,'charge',{by:a.id,defender:d.id});
 finish(s,{pts:0,kind:'charge',foulType:'offensive',key:a.key,help:-1,stop:-1,foulBy:a.key,fta:0,ftm:0,fga:0,fgm:0});
}
function nonShootingFoul(s,d,a){
  if(!s.fullCourt||s.phase!=='live')return false;
  const bonus=bonusAt(s),fta=bonus?2:0,ftProb=clamp(0.45+((a.r.mid+a.r.three)/2)*.004,.58,.92),ft=Array.from({length:fta},()=>s.rng.chance(ftProb)),ftm=ft.filter(Boolean).length;
  const result={pts:ftm,kind:'foul',foulType:bonus?'bonus':'common',fta,ftm,lastFtMade:ft.at(-1)??null,fgm:0,fga:0,key:a.key,by:a.id,three:false,help:-1,stop:-1,foulBy:d.key,retain:!bonus,shotClockAfter:a.y>14?24:Math.max(s.clock,14),p:ftProb,grade:'good',gap:near(a,d)};
  say(s,'foul',{by:d.id,bonus});
  if(!bonus){finish(s,result);return true;}
  const foulBall=ballPos(s);
  s.result=result;s.ft=ft;s.ftAt=0;s.releaseTime=s.gameUsed;s.ftFlights=ft.map(m=>makeFlight({x:0,y:s.T.court.hoopY+4.23},2.22,m,s.rng,s.T.court));
  s.shot={by:a.id,t:0,zone:'rim',motion:'freeThrow',grade:'good',made:false,blocked:false,flight:s.ftFlights[0]};s.holder=-1;
  if(!ft.at(-1)){const f=s.ftFlights.at(-1),landing=flightAt(f,f.T+.62),groups=[s.off,s.def];const team=s.rng.chance(.22)?0:1;let i=0,best=-Infinity;for(const q of groups[team]){const n=q.r.rebound+(q.h-195)*.3-near(q,landing)*2;if(n>best){best=n;i=q.id;}}s.rebound={team,key:groups[team][i].key,i,target:landing,after:.62,t:0,afterFree:true};Object.assign(s.result,{reboundTeam:team,reboundKey:s.rebound.key});}
  nextFreeThrow(s);if(s.ftSetup)s.ftSetup.from=foulBall;return true;
}
export function stealChanceFor(s,d,a){
 const D=s.T.defend,gap=near(a,d),user=isMe(s,d)&&s.side==='def',controlled=isMe(s,a)&&s.side==='off';
 const range=D.stealRange+(user?.18:0);
 if(s.holder!==0||s.phase!=='live'||gap>=range)return 0;
 // Reach window depends on exposed dribble, range, ball-handler skill and body alignment.
 const exposed=.5+.5*Math.abs(Math.cos(a.dribbleT*(7+hyp(a.vx,a.vy)*.4)));
 const proximity=clamp(1-(gap-.65)*.48,.58,1.15);
 const p=D.stealBase+(d.r.defense-a.r.handle)*D.stealPer+(a.burst>0?D.stealMove:0)+E(s,d,'steal');
 const base=user?p*1.65+.105:controlled?p*.48:p;
 return clamp(base*proximity*(.78+.22*exposed),.015,user?.68:.48);
}
function stealAttempt(s,d,a){
  const D=s.T.defend;d.stealCool=D.stealCool*(s.side==='def'?.8:1.15);act(d,'steal',.35);d.reachIntent=.35;say(s,'reach');
  const gap=near(a,d),p=stealChanceFor(s,d,a);
  if(p>0&&s.rng.chance(p)){lost(s,'steal',d);return true;}
  if(s.fullCourt&&s.holder===0&&gap<1.08&&s.phase==='live'&&s.rng.chance(clamp((.14+(80-d.r.defense)*.004)*(s.regulation ? .75 : 1),s.regulation ? .03 : .04,.24)))return nonShootingFoul(s,d,a);
  d.stun=D.stealStun*(s.side==='def'?.76:1);return false;
}
function inboundStep(s,inp,dt){
  const R=s.restart,T=s.T,a=s.off[R.by];R.t+=dt;
  const collect={x:clamp(R.ball.x,-7.2,7.2),y:clamp(R.ball.y,.4,T.court.length-.4)};
  const reserve=(x,y,p)=>{const point=R.phase==='retrieve'?collect:R.at,dx=x-point.x,dy=y-point.y,d=hyp(dx,dy);if(d>=1.7)return{x,y};const vx=d>.05?dx/d:(p.id%2?1:-1)*.7,vy=d>.05?dy/d:(point.y>14?-1:1)*.7;return{x:point.x+vx*1.8,y:point.y+vy*1.8};};
  for(let i=1;i<5;i++){const p=s.off[i],d=s.def[i],side=i%2?1:-1,ty=R.at.y>14?clamp(R.at.y-3-(i%3)*2.2,7,25):clamp(R.at.y+2+(i%2)*2.5,2,13);const pt=reserve(side*(3.8+(i%2)*.5),ty,p),dtg=reserve(p.x*.9,p.y-(R.spaced?2.8:1.2),d);seek(p,pt.x,pt.y,3.5,T,dt);seek(d,dtg.x,dtg.y,R.spaced?4.6:3.5,T,dt);}
  const d0=reserve(clamp(a.x*.9,-6.9,6.9),clamp(a.y-(R.spaced?3.6:2),.8,T.court.length-.8),s.def[0]);seek(s.def[0],d0.x,d0.y,R.spaced?4.6:3.5,T,dt);
  if(R.phase==='retrieve'){
    const q={x:clamp(R.ball.x,-7.2,7.2),y:clamp(R.ball.y,.4,T.court.length-.4)};
    seek(a,q.x,q.y,4.8,T,dt);R.vz=(R.vz||0)-9.8*dt;R.ball.z=Math.max(.13,R.ball.z+R.vz*dt);if(R.ball.z<=.13)R.vz=0;
    if(near(a,q)<.48){R.phase='walk';R.t=0;}
  }else if(R.phase==='walk'){
    seek(a,R.at.x,R.at.y,4.4,T,dt);const k=Math.min(1,dt*15);R.ball.x+=(a.x-R.ball.x)*k;R.ball.y+=(a.y-R.ball.y)*k;R.ball.z+=(1.15-R.ball.z)*k;
    if(near(a,R.at)<.16){R.phase='ready';R.ready=0;a.vx=a.vy=0;say(s,'inboundReady');}
  }else if(R.phase==='ready'){
    R.ready+=dt;
    if(s.side==='off'&&R.ready>=3&&!R.spaced){
      R.spaced=true;say(s,'inboundReset');
    }
    const k=Math.min(1,dt*15);R.ball.x+=(a.x-R.ball.x)*k;R.ball.y+=(a.y-R.ball.y)*k;R.ball.z+=(1.35-R.ball.z)*k;
    const opts=[1,2,3,4].sort((i,j)=>(near(s.off[i],a)*.05+(passOutlook(s,i).risky?2:0))-(near(s.off[j],a)*.05+(passOutlook(s,j).risky?2:0)));
    const i=inp.pass>=1&&inp.pass<=4?inp.pass:(inp.shoot||inp.move||s.side==='def'&&R.ready>.55||R.spaced&&R.ready>=4.05)?opts[0]:0;
    if(i){s.holder=0;throwPass(s,i,inp.passStyle);s.inboundPass=true;s.restart=null;say(s,'inboundPass');return;}
    if(R.ready>=5){lost(s,'inboundClock');return;}
  }
  separateAll(s);return s;
}

function crossover(s, a, mx, my, moveType) {
  const D = s.T.dribble, d = s.def[a.id], side = Math.abs(mx) > 0.25 ? Math.sign(mx) : d.x >= a.x ? -1 : 1;
  const kind = dribbleKind(mx, my, moveType), cfg = kind === 'spin' ? [D.time*1.35, side*0.7, -0.95, 1.15] : kind === 'stepback' ? [D.time*1.15, side*0.35, 0.95, 1.08] : [D.time, side, -0.35, 1.2];
  const prevHand=a.dribbleHand??Math.sign(a.bx||1);
  a.dribbleHand=kind==='cross'?side:prevHand;
  a.burst = cfg[0]; a.bx = cfg[1]; a.by = cfg[2]; a.burstScale=cfg[3]; a.cool = D.cool * (1 - E(s, a, 'quick')) * (kind === 'spin' ? 1.25 : 1);
  act(a, kind, cfg[0]+0.15, side);if(kind==='cross')a.action.fromHand=prevHand;
  say(s, 'cross', { by: a.id, motion: kind });
  if (near(a, d) < D.stripRange && s.rng.chance(clamp((D.stripBase + (d.r.defense - a.r.handle) * D.stripPer - E(s, a, 'secure'))*(s.side==='off'?.55:1), 0.005, 0.16))) return lost(s, 'strip');
  if (near(a, d) < 2.4) {
    const fresh = D.repeat ** s.moves * (kind === 'stepback' ? 0.82 : kind === 'spin' ? 1.05 : 1);
    d.stun = Math.max(d.stun, clamp((D.stunBase + (a.r.handle - d.r.defense) * D.stunPer + E(s, a, 'ankle')) * fresh + s.rng.normal(0, D.stunSd), 0, 0.95));
    if (d.stun > 0.55) say(s, 'ankle');
  }
  s.moves++;
}
/** 슛 버튼을 짧게 누르면 속임 동작. 수비가 속으면 혼자 뛰어오른다. */
function pumpFake(s) {
  const d = s.def[0], T = s.T;
  s.shot = null; s.phase = 'live'; s.off[0].action = null; say(s, 'fake');
  if (d.jump < 0 && d.stun <= 0 && near(s.off[0], d) < 2.3 && s.rng.chance(clamp(T.shot.fakeBite * 0.5 ** s.fakes + (75 - d.r.defense) * 0.004 + E(s, s.off[0], 'sell'), 0.05, 0.85))) { d.jump = 0; say(s, 'bite'); }
  s.fakes++;
}
export function bestPassTarget(s){
 if(s.goalMate&&s.objective==='pass')return s.goalMate;
 return [1,2,3,4].sort((i,j)=>{
  const value=k=>{const o=passOutlook(s,k),p=s.off[k];return (o.risky?-3:0)+Math.min(o.lane,3)*.15-o.contest*1.5+p.r[SKILL[o.zone]]*.012-hoopDist(p,s.T.court)*.075;};
  return value(j)-value(i);
 })[0];
}
function throwPass(s, i, request) {
  const T = s.T, a = s.off[0], b = s.off[i], P = T.pass;
  const style=['lob','bounce'].includes(request)?request:'chest',pass = { from: { x: a.x, y: a.y }, to: { x: b.x, y: b.y }, speed: P.speed*(style==='lob'?.68:style==='bounce'?.85:1), style, i, t: 0, cut: -1 };
  s.chosenPass=i;
  const len = Math.max(0.5, near(a, b));
  for (const d of s.def) { // 길목에 선 수비가 있으면 끊길 수 있다
    const k = clamp(((d.x - a.x) * (b.x - a.x) + (d.y - a.y) * (b.y - a.y)) / (len * len), 0, 1), px = a.x + (b.x - a.x) * k, py = a.y + (b.y - a.y) * k;
    const height=passAt(pass,k*passTime(pass)).z;
    const reach=P.steal*(style==='bounce'?.82:style==='lob'?.95:1);
    const risk=(s.team ? P.team : 1)*(s.side==='off'?.72:1.08)*(style==='bounce'?.72:style==='lob'?.76:1);
    if (k > 0.12 && k < 0.97 && height<d.h/100+.62 && hyp(d.x - px, d.y - py) < reach && s.rng.chance(clamp(P.base + (d.r.defense - a.r.pass) * P.per - E(s, a, 'vision'), 0.05, 0.9) * risk)) { pass.cut = k; pass.thief = d.id; break; }
  }
  s.pass = pass; s.holder = -1; s.phase = 'pass'; s.feed = { key: a.key, t: s.t }; say(s, 'pass',{style});
}

function foePlan(s) { // 상대 공격수의 성향. 시작할 때 정해 두고 상황에 맞춰 쓴다.
  const r = s.rng, h = s.off[0].r;
  const w = [h.three + 4, h.finish + 8, h.mid - 14], pick = r.next() * w.reduce((a, b) => a + Math.max(4, b - 40), 0);
  const want = pick < w[0] - 40 ? 'three' : pick < w[0] + w[1] - 80 ? 'rim' : 'mid';
  return { want, side: r.chance(0.5) ? 1 : -1, wait: r.range(0.5, 1.4), next: r.range(0.9, 1.8), err: r.normal(0, s.T.foe.timingSd * s.foeTiming), fakes: r.chance(s.T.foe.fakeRate) ? 1 : 0, fakeT: 0, look: s.team ? r.range(0.4, 1.2) : 0 };
}
/** 받은 선수를 0번 자리로 옮긴다. 맡은 수비도 함께 바뀌어, 판정은 늘 0번 대 0번이다. */
function handOver(s, i) {
  for (const l of [s.off, s.def]) { [l[0], l[i]] = [l[i], l[0]]; l[0].id = 0; l[i].id = i; }
  const O = s.scene.off; [O[0], O[i]] = [O[i], O[0]]; s.scene.moves = s.scene.moves.filter((m) => m.i !== i);
  Object.assign(s, { holder: 0, phase: 'live', pass: null, helper: -1, helpT: 0, moves: 0, fakes: 0 }); for (const p of [s.off[0], s.def[0]]) p.trail = []; s.off[0].cool = 0.15; if (s.side === 'def') { s.ai = foePlan(s); s.ai.wait *= 0.3; }
}
function cuts(s, dt) { // 공 없는 동료가 번갈아 골밑으로 뛰었다가 빈 자리로 돌아온다
  if ((s.cutT -= dt) > 0) return; s.cutT = s.rng.range(1.8, 3); const i = 1 + Math.floor(s.rng.next() * 4), [x, y] = s.scene.off[i];
  s.scene.moves.push({ i, t: s.t, x: s.rng.range(-1.6, 1.6), y: 3 }, { i, t: s.t + 1.5, x: x > 0 ? Math.max(3.4, x) : Math.min(-3.4, x), y });
}
/** 상대가 넘겨줄 동료를 찾는다. 나보다 확실히 좋은 기회일 때만 준다. */
function foePass(s, dt) {
  const A = s.ai, T = s.T; if (!s.team || s.phase !== 'live' || A.fakeT > 0 || (A.look -= dt) > 0) return 0; A.look = s.rng.range(0.4, 0.9);
  const val = (o) => makeChance({ zone: o.zone, dist: o.dist, skill: o.skill, contest: o.contest, grade: 'good' }, T) * (o.zone === 'three' ? 3 : 2), mine = val(shotOutlook(s)) + (s.clock < 4 ? -0.1 : 0.05); let best = 0, v = Math.max(mine, 0.82);
  for (let i = 1; i < 5; i++) { const o = passOutlook(s, i), q = val(o) * (o.risky ? 0.45 : 0.97) + s.rng.normal(0, 0.08); if (q > v) { v = q; best = i; } }
  return best || (s.rng.chance(0.34) && s.clock > 5 ? [1, 2, 3, 4].find((i) => !passOutlook(s, i).risky) || 0 : 0);
}
function foeInput(s, dt) {
  const T = s.T, a = s.off[0], A = s.ai, o = outlook(s, a), inp = { mx: 0, my: 0, shoot: false, move: false };
  if (s.phase === 'gather') { inp.shoot = s.shot.t < s.shot.ideal + A.err; return inp; }
  if(s.fullCourt&&a.y>13.7&&s.phase==='live'){inp.mx=clamp(-a.x*.12+(s.def[0].x>a.x?-.3:.3),-.65,.65);inp.my=-1;if(s.backcourt<2)inp.move=a.cool<=0;return inp;}
  if (A.fakeT > 0) { A.fakeT -= dt; if (s.def[0].jump >= 0 && A.want !== 'rim') { A.want = 'rim'; A.fakeT = 0; A.side = s.def[0].x > a.x ? -1 : 1; } return inp; } // 속으면 바로 파고든다
  if ((A.wait -= dt) > 0) { inp.mx = A.side * 0.25; return inp; }
  if ((A.next -= dt) <= 0) { A.next = s.rng.range(0.8, 1.7); if (s.rng.chance(0.6)) { A.side = -A.side; inp.move = a.cool <= 0; } }
  const d = s.def[0], past = hoopDist(a, T.court) < hoopDist(d, T.court) - 0.2, hurry = s.clock < T.foe.patience;
  if (A.want === 'three') { inp.mx = A.side; inp.my = isThree(a, T.court) && o.dist > 7.6 ? -0.2 : 0.55; } else {
    const tx = -a.x, ty = T.court.hoopY - a.y, l = hyp(tx, ty) || 1;
    inp.mx = tx / l + (past ? 0 : A.side * 0.8); inp.my = ty / l;
  }
  const route=tacticalFoeRoute(s); if(route && !hurry) {inp.mx=route.mx; inp.my=route.my;}
  const to = foePass(s, dt); if (to) return { mx: 0, my: 0, pass: to };
  const good = A.want === o.zone || (A.want === 'three' && o.zone === 'three') || (past && o.zone === 'rim');
  if ((good && (o.contest < (s.regulation&&s.clock>16 ? .28 : .42) || o.zone === 'rim')) || (hurry && o.contest < 0.7) || s.clock < 1.3) {
    if (A.fakes > 0 && s.clock > 2.5 && o.gap < 2.2) { A.fakes--; A.fakeT = T.foe.fake; A.wait = 0; say(s, 'fake'); return { mx: 0, my: 0 }; }
    inp.shoot = true;
  }
  return inp;
}

function onBall(s, dt) { // 컴퓨터 수비수가 내 앞을 막는다. 반응 시간만큼 늦게 따라온다.
  const T = s.T, M = T.move, a = s.off[0], d = s.def[0], C = T.court;
  a.trail.push(a.x, a.y); if (a.trail.length > 80) a.trail.splice(0, 2);
  const lag = Math.round(clamp(M.lagSlow - d.r.defense * M.lagPer, 0.08, 0.4) / DT) * 2, i = Math.max(0, a.trail.length - 2 - lag);
  const px = a.trail[i], py = a.trail[i + 1], dh = Math.max(0.3, hyp(px, py - C.hoopY));
  const tight = clamp((a.r.three - 70) * 0.012, -0.2, 0.3), gap = Math.min(dh * 0.6, dh > 8.2 ? M.gap + 0.5 : M.gap - tight);
  let max = M.defBase + d.r.defense * M.defPer + d.r.speed * M.defPerSpeed;
  if (d.jump >= 0) max = 0.6;
  if (d.stun > 0) max *= 0.12;
  max *= tacticalScreen(s,d);
  if (s.phase === 'gather' && d.jump < 0 && d.stun <= 0 && s.shot.t > T.defend.react * (1.6 - d.r.defense / 100) && near(a, d) < 2.2) { d.jump = 0; say(s, 'jump', { by: 'foe' }); }
  const pos=tacticalDefense(s,0,{x:px-(px*gap)/dh,y:py-((py-C.hoopY)*gap)/dh});seek(d,pos.x,pos.y,max,T,dt);
}
function offBall(s, dt) {
  const T = s.T, C = T.court, h = s.off[0], H = T.help;
  const beaten = s.holder === 0 && hoopDist(h, C) < H.from && (hoopDist(h, C) < hoopDist(s.def[0], C) + H.beat || s.def[0].stun > 0.1);
  if(defenseScheme(s)!=='man'){s.helper=-1;s.helpT=0;}else if (!beaten) {
    s.helpT=0;
    if(s.helper>=0){s.recoverHelp=(s.recoverHelp||0)+dt;if(s.recoverHelp>.32||s.holder===0&&hoopDist(h,C)>H.from+.6)s.helper=-1;}
  }
  else if ((s.helpT += dt) > (s.side === 'def' ? H.mateDelay : H.delay) && s.helper < 0) {
    s.helper=tacticalHelp(s);s.recoverHelp=0;
    if(s.helper>=0)say(s, 'help', { id: s.helper });
  }
  for (let i = 1; i < s.off.length; i++) {
    const a = s.off[i], d = s.def[i], max = T.move.defBase + d.r.defense * T.move.defPer + d.r.speed * T.move.defPerSpeed;
    const go = s.scene.moves?.filter((m) => m.i === i && s.t >= m.t).at(-1);
    let off=tacticalOffense(s,i,go ? {x:go.x,y:go.y} : {x:s.scene.off[i][0],y:s.scene.off[i][1]});
    if(s.fullCourt&&h.y>11.8){const ix=i%2?1:-1,oy=i<3?Math.max(2.5,h.y-6.2):Math.min(26,h.y+1.4);off={x:ix*(i<3?5.8:3.2),y:oy,v:i<3?5.8:4.8};}
    if(s.tactic?.style==='attack')off={...off,v:(off.v??4.4)*1.07};else if(s.tactic?.tempo==='slow')off={...off,v:(off.v??4.4)*.93};
    if (s.pass?.i !== i && !(s.phase === 'gather' && s.shot.by === i)) seek(a,off.x,off.y,off.v ?? 4.4,T,dt);
    const target = (s.pass?.i === i && s.pass.t > H.close) || s.holder === i || s.shot?.by === i;
    let tx, ty;
    if (target) { const l = Math.max(0.3, hoopDist(a, C)); tx = a.x - (a.x * 0.75) / l; ty = a.y - ((a.y - C.hoopY) * 0.75) / l; if (s.phase === 'gather' && d.jump < 0 && near(a, d) < 1.6 && s.shot.t > 0.3) d.jump = 0; }
    else if (s.helper === i) { tx = h.x * 0.55; ty = C.hoopY + Math.max(0.5, (h.y - C.hoopY) * 0.55); if (s.phase === 'gather' && s.shot.by === 0 && s.shot.t > 0.2 && d.jump < 0 && near(h, d) < 1.7) d.jump = 0; }
    else { const l = Math.max(0.5, hoopDist(a, C)), k = Math.min(0.45, H.sag / l); tx = a.x * (1 - k) + (h.x - a.x) * 0.06; ty = a.y + (C.hoopY - a.y) * k; }
    if(s.side==='def'&&d===me(s))continue;
    const rot=tacticalDefense(s,i,{x:tx,y:ty});tx=rot.x;ty=rot.y;if(s.defTactic?.style==='defense'){tx*=.91;ty=Math.max(.6,ty-.35);}
    seek(d, tx, ty, d.jump >= 0 ? 0.6 : d.stun>0 ? max*.14 : target ? max * 1.05 : max * 0.9, T, dt);
  }
}

/** inp: {mx,my 이동 -1~1, shoot 누르고 있음, move 개인기, pass 동료 번호, jump, steal} */
export function step(s, inp, dt = DT) {
  const T = s.T, M = T.move, a = s.off[0], d = s.def[0];
  s.t += dt; s.events.length = 0;
  switchDefense(s,inp);const userDef=me(s);
  for (const p of [...s.off, ...s.def]) { p.plantedFor=p.jump<0&&hyp(p.vx,p.vy)<.65?(p.plantedFor||0)+dt:0;if(p.action && (p.action.t += dt) > p.action.duration) p.action = null; p.dribbleT += dt; p.stun = Math.max(0, p.stun - dt); p.cool = Math.max(0, p.cool - dt); p.stealCool = Math.max(0, p.stealCool - dt); p.reachIntent=Math.max(0,(p.reachIntent||0)-dt); if (p.jump >= 0 && (p.jump += dt) > T.defend.jump) p.jump = -1; }
  if(s.phase==='dead'){s.deadT+=dt;return s;}
  if(s.receive){s.receive.t+=dt;if(s.receive.t>=s.receive.duration)s.receive=null;}
  if(s.phase==='ftAim'){freeThrowAim(s,inp,dt);return s;}
  if(s.phase==='tip'){stepTip(s,inp,dt,finish,advanceTime);return s;}
  if(s.phase==='inbound')return inboundStep(s,inp,dt);
  if(s.phase==='ftSetup'){
    const R=s.ftSetup;R.t+=dt;let ready=true;for(const [p,target] of R.targets){seek(p,target.x,target.y,4.7,T,dt);if(near(p,target)>.25)ready=false;}
    const a=s.off[s.shot.by];if(ready||R.t>9&&near(a,R.targets.get(a))<.3){s.ftReady=true;nextFreeThrow(s);}return s;
  }
  if (s.phase === 'flight') {
    if(!s.ft?.length)advanceTime(s,dt);
    s.shot.t += dt;
    if (s.rebound&&!s.rebound.afterFree) reboundSeek(s,s.rebound,dt);
    else {for (const p of [...s.off,...s.def]){if(p===s.off[s.shot.by])continue;const retreat=p.team===0&&s.fullCourt?Math.max(p.y,6.8):p.y;seek(p,p.x,retreat,1.35,T,dt);}separateAll(s);}
    if (s.shot.t >= s.shot.flight.T) {
      say(s, s.shot.made ? 'make' : 'miss');
      if (s.ft?.length) nextFreeThrow(s);
      else if (s.rebound) { s.phase='rebound'; say(s,'reboundStart'); }
      else finish(s, s.result);
    }
    return s;
  }
  if (s.phase === 'freeThrow') {
    s.shot.t += dt;
    if(s.ftAt===s.ft.length-1&&s.rebound&&s.shot.t>=s.shot.flight.T){s.phase='rebound';say(s,'reboundStart');}
    else if (s.shot.t >= s.shot.flight.T + 0.35) { if(++s.ftAt < s.ft.length) nextFreeThrow(s); else finish(s,s.result); }
    return s;
  }
  if (s.phase === 'rebound') {
    advanceTime(s,dt);
    const R=s.rebound, winner=(R.team?s.def:s.off)[R.i]; R.t+=dt; s.shot.t+=dt;
    reboundSeek(s,R,dt);
    if(R.t >= R.after-0.22 && !winner.action) { winner.jump=0;act(winner,'rebound',0.65); }
    if(R.t>=R.after) {say(s,'rebound',{team:R.team,key:R.key});finish(s,s.result);}
    return s;
  }
  if(!s.inboundPass){advanceTime(s,dt);s.clock=Math.max(0,s.clock-dt);}
  const ball = s.side === 'off' ? inp : foeInput(s, dt), guard = s.side === 'def' ? inp : null;
  tacticalCommand(s,{screen:!!ball.screen,drive:!!ball.drive});
  const driveRoute=tacticalDrive(s), aim=driveRoute&&hyp(ball.mx||0,ball.my||0)<.20?driveRoute:ball;
  if (guard) { // 내 수비: 가로채기를 슛보다 먼저 판정한다
    const D = T.defend;
    const g=userDef;
    if (guard.jump && g.jump < 0 && g.stun <= 0) { g.jump = 0; act(g,'block',T.defend.jump); say(s, 'jump', { by: 'me' }); }
    if (guard.steal && g.stealCool <= 0 && g.jump < 0 && g.stun <= 0) {
      if(stealAttempt(s,g,a))return s;
    }
  }
  if (s.holder === 0) {
    const max = (M.base + a.r.speed * M.perSpeed) * (1 + E(s, a, 'burst'))*(driveRoute?1.10:1);
    if (s.phase === 'gather') {
      if (s.shot.zone === 'rim') { const l = Math.max(0.2, hoopDist(a, T.court)); if (l > 0.75) seek(a, (a.x / l) * 0.6, T.court.hoopY + ((a.y - T.court.hoopY) / l) * 0.6, 2.6, T, dt); } else {
        const pr=specialtyShotProfile(s.shot.motion);
        if(pr&&s.shot.driftDir){
          const k=clamp((s.shot.t+dt)/pr.driftTime,0,1),smooth=k*k*(3-2*k),target=pr.drift*smooth,ds=target-s.shot.driftApplied;
          const dir=s.shot.driftDir;s.shot.driftApplied=target;
          drive(a,0,0,0,T,dt);a.x+=dir.x*ds;a.y+=dir.y*ds;
        }else drive(a,0,0,0,T,dt);
      }
    } else if (a.burst > 0) { a.burst -= dt; drive(a, a.bx * T.dribble.burst, a.by * T.dribble.burst + (ball.my||0) * 0.4, max * T.dribble.burst * (a.burstScale||1), T, dt); } else drive(a, aim.mx || 0, aim.my || 0, max, T, dt);
    if (s.phase === 'live') {
      if (ball.move && !ball.shoot && a.cool <= 0) { crossover(s, a, ball.mx || 0, ball.my || 0, ball.moveType); if (s.phase === 'dead') return s; }
      if (ball.pass >= 1 && ball.pass <= 4) throwPass(s, ball.pass,ball.passStyle); else if (ball.shoot) startGather(s, a, ball.shootType);
    }
  }
  if (guard) {
    const g=userDef, mark=s.off[g.id]||a, l=Math.max(.3,hoopDist(mark,T.court)),gap=Math.min(M.gap,l*.6);
    const base={x:mark.x-mark.x*gap/l,y:mark.y-(mark.y-T.court.hoopY)*gap/l};
    const target=tacticalDefense(s,g.id,base),max=(M.defBase+g.r.defense*M.defPer+g.r.speed*M.defPerSpeed)*(g.jump>=0?.12:g.stun>0?.15:1)*(1+(s.eff.lateral||0));
    const dx=target.x-g.x,dy=target.y-g.y,q=Math.max(1,hyp(dx,dy)/.85),k=guard.guard?.95:T.defend.assist;
    g.bodyUp=!!guard.guard;
    drive(g,(inp.mx||0)*(guard.guard?.68:1)+dx/q*k,(inp.my||0)*(guard.guard?.68:1)+dy/q*k,max,T,dt);
    // The primary matchup continues its normal AI when the user selects a
    // different defender; no array reorder occurs and assignments are preserved.
    if(g!==d)onBall(s,dt);
  } else {
    onBall(s,dt);
    if(s.fullCourt&&s.phase==='live'&&s.holder===0&&d.stealCool<=0&&d.stun<=0&&d.jump<0&&near(a,d)<.93&&s.rng.chance(dt*(s.regulation?.13:.28))){if(stealAttempt(s,d,a))return s;}
  }
  // Coordinated tacticalOffense owns off-ball cuts in full matches.
  offBall(s, dt);
  if (s.phase !== 'gather' || s.shot.zone === 'rim') { for (const p of s.def) {if(chargeContact(s,a,p)){charge(s,a,p);return s;}bump(a,p,M.body);} }
  for (let i = 1; i < s.off.length; i++) bump(d, s.off[i], 0.6); separateAll(s);
  if (s.phase === 'pass') {
    s.pass.t += dt; const T1 = passTime(s.pass);
    if (s.pass.cut >= 0 && s.pass.t >= T1 * s.pass.cut) { lost(s, 'intercept'); return s; }
    if (s.pass.t >= T1 && s.team) {
      const inbound=s.inboundPass,from=passAt(s.pass,s.pass.t);handOver(s,s.pass.i);say(s,'catch');
      if(inbound){s.inboundPass=false;s.frontEstablished=s.off[0].y<13.85;s.backcourt=8;s.receive={from,t:0,duration:.18};}
    } else if (s.pass.t >= T1) { s.holder = s.pass.i; s.phase = 'caught'; s.catchAt = s.t; s.passCaught=s.pass.i;say(s, 'catch'); }
  } else if (s.phase === 'caught' && s.t - s.catchAt >= 0.08) {
    startGather(s, s.off[s.holder]); s.shot.auto = clamp(s.rng.normal(0, 0.05), -0.14, 0.14);
  } else if (s.phase === 'gather') {
    s.shot.t += dt;
    const mine = s.shot.by === 0 && s.side === 'off';
    if (mine && !inp.shoot && s.shot.t < T.shot.fakeUnder) { pumpFake(s); return s; }
    const held = mine ? inp.shoot : s.shot.by === 0 ? ball.shoot : s.shot.t < s.shot.ideal + s.shot.auto;
    if (!held || s.shot.t >= s.shot.end) release(s, s.shot.t - s.shot.ideal);
  }
  if(s.fullCourt&&!s.inboundPass&&['live','gather','pass'].includes(s.phase)){
    const controlled=s.holder===0;
    if(controlled&&s.off[0].y<13.85)s.frontEstablished=true;
    else if(controlled&&s.frontEstablished&&s.off[0].y>14.15){lost(s,'backcourt');return s;}
    else if(!s.frontEstablished&&(s.backcourt-=dt)<=0){lost(s,'eightSeconds');return s;}
  }
  if(s.clock<=0&&['live','pass','caught','gather'].includes(s.phase)&&!s.inboundPass)lost(s,'clock');
  return s;
}

/** 공의 위치. 화면과 판정이 같이 쓴다. */
export function ballPos(s) {
  if(s.frozenBall)return s.frozenBall;
  if(s.phase==='tip')return {...s.tip.ball};
  if(s.phase==='ftAim'){const a=s.off[s.shot.by],k=clamp(s.ftAim.hold/s.ftAim.ideal,0,1);return{x:a.x,y:a.y-.15,z:1.32+1.0*k};}
  if(s.phase==='inbound'&&s.restart)return {...s.restart.ball};
  if(s.phase==='ftSetup'&&s.ftSetup){const a=s.off[s.shot.by],f=s.ftSetup.from,k=Math.min(1,s.ftSetup.t*.9);return{x:f.x+(a.x-f.x)*k,y:f.y+(a.y-f.y)*k,z:f.z+(1.35-f.z)*k};}
  if (s.shot?.flight) { const f=s.shot.flight, t=s.phase==='dead'?s.shot.t+s.deadT:s.shot.t;
    if(s.phase==='dead'&&s.rebound){const R=s.rebound,winner=(R.team?s.def:s.off)[R.i],a=flightAt(f,s.shot.t),k=clamp(s.deadT/0.35,0,1);return {x:a.x+(winner.x-a.x)*k,y:a.y+(winner.y-a.y)*k,z:a.z+(1.75-a.z)*k};}
    return flightAt(f,Math.max(0,t)); }
  if (s.phase === 'pass') return passAt(s.pass, s.pass.t);
  if (s.out && s.pass?.cut >= 0) { const q = s.def[s.pass.thief]; return { x: q.x, y: q.y, z: 1.2 }; }
  if (s.out && s.holder < 0) { const q = s.out.kind === 'clock' ? s.off[0] : s.def[0]; return { x: q.x + 0.3, y: q.y, z: 1 }; }
  const a = s.off[Math.max(0, s.holder)];
  if (s.phase === 'gather') { const k = clamp(s.shot.t / s.shot.ideal, 0, 1); const special=specialtyShotRelease(a,s.shot.motion,s.T.court,k);if(special)return special;return { x: a.x + 0.16 * (1 - k), y: a.y - 0.2, z: 1.1 + k * 1.3 }; }
  if (s.ai?.fakeT > 0) { const k = Math.sin((Math.PI * s.ai.fakeT) / s.T.foe.fake); return { x: a.x + 0.1, y: a.y - 0.2, z: 1.1 + k * 0.55 }; }
  if (s.phase === 'caught') return { x: a.x, y: a.y - 0.2, z: 1.2 };
  const b=dribbleBallPosition(a,s.T.court);
  if(s.receive){const R=s.receive,k=clamp(R.t/R.duration,0,1);return{x:R.from.x+(b.x-R.from.x)*k,y:R.from.y+(b.y-R.from.y)*k,z:R.from.z+(b.z-R.from.z)*k};}return b;
}
