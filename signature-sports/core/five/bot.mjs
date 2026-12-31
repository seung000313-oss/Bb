// 사람 대신 뛰는 봇. '맡기기'와 밸런스 측정이 같이 쓴다. 실력은 타이밍·판단·반응의 오차로만 나눈다(추정값).

import { hoopDist, hyp, isThree, makeChance } from './shot.mjs';
import { passOutlook, shotOutlook, me } from './play.mjs';
import { tacticalRoute, tacticalState, tacticalScreen, tacticalDefense, defenseScheme } from './tactics.mjs';

export const BOTS = {
  novice: { timing: 0.095, react: 0.36, think: 0.42, trust: 0.8, judge: 0.16, bite: 0.6, want: 0.36 },
  normal: { timing: 0.05, react: 0.25, think: 0.28, trust: 0.9, judge: 0.08, bite: 0.36, want: 0.28 },
  expert: { timing: 0.024, react: 0.17, think: 0.18, trust: 0.92, judge: 0.03, bite: 0.14, want: 0.2 },
};
// 측정용 극단값. 가만히 선 사람과 실수가 없는 사람.
BOTS.idle = { timing: 0.16, react: 3, think: 0.6, trust: 0.7, judge: 0.4, bite: 1, want: 0.3 };
BOTS.ideal = { timing: 0.008, react: 0.12, think: 0.08, trust: 0.92, judge: 0.01, bite: 0, want: 0.2 };
const clampForCourt=(v,a,b)=>Math.min(b,Math.max(a,v));
export const newMind = () => ({ think: 0, plan: null, side: 0, err: null, seen: 0, fakeSeen: false, jumped: false });

function value(s, a, eff, o = shotOutlook(s)) { // 지금 던졌을 때의 기대 점수
  const p = makeChance({ zone: o.zone, dist: o.dist, skill: o.skill, contest: o.contest, grade: 'good', eff }, s.T);
  return { v: p * (o.zone === 'three' ? 3 : 2), o };
}
export function botInput(s, bot, rng, m, dt, only = null) {
  const T = s.T, inp = { mx: 0, my: 0, shoot: false, move: false, pass: 0, jump: false, steal: false };
  if(s.phase==='tip'){inp.tip=s.tip.t>=.77&&s.tip.t<.81;return inp;}
  if(s.fullCourt&&s.phase==='inbound'){if(s.side==='off'&&s.restart?.phase==='ready'&&s.restart.ready>.35){inp.pass=[1,2,3,4].sort((i,j)=>(passOutlook(s,i).risky?1:0)-(passOutlook(s,j).risky?1:0)||s.off[j].y-s.off[i].y)[0];}return inp;}
  if (s.side === 'off') {
    if (s.phase === 'gather' && s.shot.by === 0) { m.err ??= rng.normal(0, bot.timing); inp.shoot = s.shot.t < s.shot.ideal + m.err; return inp; }
    if (s.phase !== 'live') return inp;
    const a=s.off[0],d=s.def[0],C=T.court;
    if(!only&&s.objective==='pass'){inp.pass=s.goalMate;return inp;}
    if(!only&&s.objective==='shot'){inp.shoot=true;return inp;}
    if(s.fullCourt&&a.y>13.7){inp.mx=clampForCourt(-a.x*.12+(d.x>a.x?-.32:.32),-.65,.65);inp.my=-1;inp.move=s.backcourt<2&&a.cool<=0;return inp;}
    if (!m.side) m.side = d.x > a.x ? -1 : rng.chance(0.5) ? 1 : -1;
    if ((m.think -= dt) <= 0) {
      m.think = bot.think * rng.range(0.7, 1.4);
      const hurry = s.clock < 2.2, my = value(s, a, s.eff), see = (v) => v + rng.normal(0, bot.judge);
      let best = { v: see(my.v * (my.o.zone === 'rim' ? 0.88 : bot.trust)), kind: 'shoot' };
      const okShot = only === 'three' ? my.o.zone === 'three' : only === 'drive' ? my.o.zone === 'rim' : only !== 'pass';
      if (!okShot) best.v = hurry ? 0.2 : -1;
      if (only === null || only === 'pass') for (let i = 1; i < 5; i++) {
        const q = value(s, s.off[i], s.team ? {} : { any: -T.shot.mateNerve }, passOutlook(s, i)), action=tacticalState(s), roll=action?.phase==='roll'&&action.screen===s.off[i].key&&!q.o.risky&&q.o.zone==='rim';
        const v = see(q.v * (q.o.risky ? (s.team ? 0.35 : 0.5) : 0.98)+(roll?.10:0));
        if (v > best.v) best = { v, kind: 'pass', i };
      }
      // 기다리면 더 좋은 기회가 온다는 기대. 시간이 줄수록 낮아진다.
      const wait = (s.team ? 0.98 : 0.86) + (s.regulation&&s.clock>10 ? .18 : 0) + bot.want * Math.min(1, s.clock / 9) + (only === 'pass' ? -0.1 : 0);
      m.plan = best.v > wait || (hurry && best.v > -0.5) ? best : { kind: 'move' };
      if (m.plan.kind === 'move' && a.cool <= 0 && hyp(a.x - d.x, a.y - d.y) < 1.7 && s.moves < 3 && rng.chance(bot.cross ?? 0.45)) { m.plan.cross = true; m.side = rng.chance(0.7) ? -m.side : m.side; }
      else if (m.plan.kind === 'move' && s.fakes < 1 && d.jump < 0 && my.o.gap < 1.9 && only !== 'pass' && rng.chance(bot.fake ?? 0.25)) m.plan.fake = true;
    }
    const p = m.plan;
    if (p?.fake) { inp.shoot = true; p.fake = false; m.err = -1; return inp; } // 한 프레임만 누르면 속임 동작
    m.err = null;
    if (p?.kind === 'shoot') { inp.shoot = true; const o=shotOutlook(s); inp.shootType=o.zone==='rim'?(a.h>=195&&a.r.finish>=82&&o.gap>1.1?'dunk':'layup'):'jumper'; }
    else if (p?.kind === 'pass') { inp.pass = p.i; if (s.team) { m.plan = null; m.think = bot.react; } }
    else {
      const l = Math.max(0.2, hoopDist(a, C)), past = hoopDist(d, C) > l - 0.1 || Math.abs(d.x - a.x) > 0.9;
      if (only === 'three') { inp.mx = m.side; inp.my = isThree(a, C) ? 0 : 1; if (Math.abs(a.x) > 5.5) m.side = -Math.sign(a.x); } else {
        inp.mx = -a.x / l + (past ? 0 : m.side * 0.95); inp.my = (C.hoopY - a.y) / l;
      }
      const route=only!=='three' && s.clock>2.2?tacticalRoute(s):null; if(route){inp.mx=route.mx;inp.my=route.my;}
      if (p?.cross) { inp.move = true; inp.moveType=a.r.handle>=83 && a.r.three>82&&hoopDist(a,C)>5.7&&s.clock<5.5?'stepback':a.r.handle>=77&&hoopDist(a,C)<5?'spin':'cross';inp.mx = m.side; p.cross = false; }
    }
    return inp;
  }
  // 수비: 늦게 본 위치로 앞을 막고, 올라가면 뛴다
  const a=s.off[0],d=me(s),C=T.court,mark=s.off[d.id]||a;
  if(m.defKey!==d.key||m.markKey!==mark.key){m.trail=[];m.defKey=d.key;m.markKey=mark.key;}
  (m.trail??=[]).push(mark.x,mark.y);if(m.trail.length>90)m.trail.splice(0,2);
  const i=Math.max(0,m.trail.length-2-Math.round(bot.react*60)*2),x=m.trail[i],y=m.trail[i+1];
  const l=Math.max(.3,hyp(x,y-C.hoopY)),g=Math.min(1.05,l*.6);
  const pos=tacticalDefense(s,d.id,{x:x-x*g/l,y:y-(y-C.hoopY)*g/l});
  const dx=pos.x-d.x,dy=pos.y-d.y,q=Math.max(.6,hyp(dx,dy));
  const screened=tacticalScreen(s,d);inp.mx=dx/q*screened;inp.my=dy/q*screened;
  if (s.ai?.fakeT > 0 && !m.fakeSeen) { m.fakeSeen = true; if (rng.chance(bot.bite)) m.jumpIn = bot.react; }
  if (s.ai?.fakeT <= 0) m.fakeSeen = false;
  if (s.phase === 'gather' && !m.jumped && (!s.team||hyp(a.x-d.x,a.y-d.y)<2.3)) { m.jumped = true; m.jumpIn ??= bot.react * rng.range(0.8, 1.25); }
  if (m.jumpIn != null && (m.jumpIn -= dt) <= 0) { inp.jump = true; m.jumpIn = null; }
  if (a.burst > 0 && !m.reached && hyp(a.x - d.x, a.y - d.y) < 1.2) { m.reached = true; inp.steal = rng.chance(s.regulation ? .20 : .3); }
  if (a.burst <= 0) m.reached = false;
  return inp;
}
