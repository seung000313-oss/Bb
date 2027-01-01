import {isKeeper} from './keeper.mjs';
// 컴퓨터 선수. 자리 잡기와 공을 가진 선수의 판단. 동료와 상대가 같은 규칙을 쓴다.
import { ahead, clamp, far, goalOf, hyp, maxSpeed, slotAt, toY, WID } from './pitch.mjs';
import { chance, passOutlook, pressure, rolled } from './ball.mjs';
import { attackingTarget, defensePlan, keeperCanSweep, keeperTarget, tacticalContext } from './tactics.mjs';

/** 그 자리에서 공을 가졌을 때의 가치. 골문 앞 가운데가 가장 높다. */
export function threat(team, x, y) { const d = hyp(ahead(team, y), x * 0.75); return 0.34 * Math.exp(-d / 17) + 0.05 * Math.exp(-ahead(team, y) / 60); }

/** 흐르는 공에 가장 먼저 닿는 시간과 자리 */
export function meet(s, p) {
  const b = s.ball, k = s.T.ball.ground, v = hyp(b.vx, b.vy), m = maxSpeed(p, s.T), ux = v ? b.vx / v : 0, uy = v ? b.vy / v : 0;
  if (b.air && b.z + b.vz > 0.5) { const t = Math.max(0.1, (b.vz + Math.sqrt(b.vz * b.vz + 19.6 * b.z)) / 9.8), x = b.x + b.vx * t, y = b.y + b.vy * t; return { t: Math.max(t, hyp(x - p.x, y - p.y) / m), x, y }; }
  for (let t = 0; t < 3.2; t += 0.12) { const r = rolled(v, t, k), x = b.x + ux * r, y = b.y + uy * r; if (hyp(x - p.x, y - p.y) - 0.7 <= m * Math.max(0, t - 0.05)) return { t, x, y }; }
  const r = v / k, x = b.x + ux * r, y = b.y + uy * r; return { t: hyp(x - p.x, y - p.y) / m, x, y };
}

/** 모든 선수의 갈 곳을 정한다. 0.1초마다 부른다. */
export function plan(s) {
  const b = s.ball, own = b.owner >= 0 ? s.p[b.owner] : null, have = own ? own.team : b.kind === 'loose' ? -1 : s.p[b.last].team;
  const context=tacticalContext(s,own,have);
  if (!own) {
    for (const team of [0,1]){
      let best=null;
      for (const p of s.p) if(!p.dismissed&&p.team===team && p.stun<.3 && p.again<=0){
        const m=meet(s,p); if(isKeeper(p)&&!keeperCanSweep(s,p,m))continue;
        const cost=m.t-(p.id===b.to ? .6:0);
        if(!best||cost<best.cost)best={p,m,cost};
      }
      s.chase[team]=best?.p.id??-1;s.meetT[team]=best?.m.t??9;
    }
  } else {s.chase[0]=s.chase[1]=-1;s.meetT[0]=s.meetT[1]=9;}
  const bx=own||b;
  for(const team of [0,1]){
    const mine=have===team||(have<0&&s.meetT[team]<s.meetT[1-team]), plans=mine?null:defensePlan(s,team,bx,context);
    for(const p of s.p){if(p.dismissed)continue;
      if(p.team!==team||p.id===b.owner)continue;
      let q;
      if(s.chase[team]===p.id){const m=meet(s,p);q={x:m.x,y:m.y,v:1,role:!isKeeper(p)?'intercept':'sweep'};}
      else if(isKeeper(p)){q=keeperTarget(s,p,bx);}
      else if(s.set?.kind==='corner'&&s.ball.owner===s.set.by){q={...corner(s,p,team,slotAt(team,p.slot,bx,mine)),v:.9,role:'set-piece'};}
      else if(mine){q=attackingTarget(s,p,bx,context);}
      else {q=plans.roles[p.id]??{...slotAt(team,p.slot,bx,false),v:.8,role:'compact'};}
      // Before set-piece restart, keep defenders away from the kicker instead of following through the dead ball.
      if(own&&s.set&&s.set.by===own.id&&own.team!==team&&far(q,own)<(s.set.kind==='throw'?2:9.15)){
        const dx=q.x-own.x,dy=q.y-own.y,l=hyp(dx,dy)||1,distance=s.set.kind==='throw'?2:9.15;
        q={...q,x:own.x+(dx||(!dy?1:0))/l*distance,y:own.y+dy/l*distance,role:'set-piece-distance'};
      }
      Object.assign(p.go,{x:clamp(q.x,-WID,WID),y:clamp(q.y,1,104),v:q.v,role:q.role});
    }
  }
}
const BOX = { 9: [0, 6], 2: [-4, 8], 3: [4, 8], 8: [-7, 10], 10: [7, 10], 6: [-2, 13], 7: [6, 17] };
function corner(s, p, team, q) { // 코너킥: 공격은 골문 앞, 수비는 그 앞을 막는다
  if (s.set.team === team) { const v = BOX[p.slot]; return v ? { x: v[0] * (team ? -1 : 1), y: toY(team, v[1]) } : q; }
  const spot = [[0, 2], [-10, 6], [-2.5, 4], [3, 4], [9, 6], [0, 10], [-5, 7], [5, 7], [-8, 14], [0, 30], [9, 16]][p.slot]; return { x: spot[0], y: toY(1 - team, spot[1]) };
}

/** 공을 가진 선수의 판단. lv는 팀(또는 봇)의 실력, only는 측정용으로 한 가지만 시킨다. */
export function decide(s, p, lv, rng, only = null) {
  const T = s.T, N = T.ai.noise * lv.noise, noise = () => rng.normal(0, N), press = pressure(s, p), d = ahead(p.team, p.y), here = threat(p.team, p.x, p.y), late = s.mode === 'clutch' ? clamp((5 - s.clock) / 5, 0, 1) : 0, long=clamp(s.longBuild||0,0,1);
  // A restart is a kick/throw, not a dribbling situation.
  if(s.set&&s.set.by===p.id){
    const kind=s.set.kind, free=kind==='free';
    if(kind==='penalty')return {kind:'shoot',v:.75};
    if(free&&s.set.direct&&!only&&d<27&&chance(s,p)>.11)return {kind:'shoot',v:.15};
    let best=null;
    for(const q of s.p)if(!q.dismissed&&q.team===p.team&&q.id!==p.id&&q.slot){
      const L=far(p,q);if(L<2||L>47)continue;
      if(free&&ahead(p.team,q.y)<s.line[p.team]-.15)continue;
      const o=passOutlook(s,p,q), cross=kind==='corner'&&ahead(p.team,q.y)<19&&Math.abs(q.x)<15;
      const v=o.p + (cross?.5:0) + (kind==='goalkick'&&q.slot>=6?.13:0) + (kind==='kickoff'&&ahead(p.team,q.y)>d?.2:0);
      if(!best||v>best.v)best={kind:cross?'cross':'pass',to:q.id,o,v};
    }
    if(best)return best;
    const safe=s.p.filter(q=>!q.dismissed&&q.team===p.team&&q.id!==p.id&&q.slot).sort((q,r)=>far(q,p)-far(r,p))[0];
    if(safe)return {kind:'pass',to:safe.id,o:passOutlook(s,p,safe),v:0};
  }
  let best = { v: -9, kind: 'run' };
  const take = (o) => { if (o.v > best.v) best = o; };
  if (!only || only === 'shoot') { const xg = hyp(d, p.x) < 34 ? chance(s, p) : 0; if (xg > T.ai.shootAt * (1 - late * 0.7) * (1 + long * (d>15?.78:.30)) || (only && d < 25)) take({ v: xg * (1.05 + late) + noise(), kind: 'shoot', xg }); }
  if (!only || only === 'pass') for (const q of s.p) {if(q.dismissed)continue;
    if (q.team !== p.team || q === p || (!q.slot && press < 0.7) || ahead(p.team, q.y) < s.line[p.team] - 0.1) continue;
    const L = far(p, q); if (L < 4 || L > 44) continue;
    for (const space of q.slot >= 6 && d < 75 ? [0, q.go?.role?.startsWith('penetrate')?6:4,9] : [0]) {
      const o = passOutlook(s, p, q, space); let free = 9; for (const f of s.p) if (!f.dismissed&&f.team !== p.team && f.slot) free = Math.min(free, far(f, o.to));
      const advance=clamp((d-ahead(p.team,o.to.y))/20,-.5,1), switchSide=Math.abs(p.x-q.x)>25&&free>3?.022:0, support=(press>.45&&o.p>.68&&free>3)?.025:0, run=q.go?.role?.startsWith('penetrate')&&advance>0?(q.go.role==='penetrate-second'?.012:.021):0;
      const recycle=long&&d>27&&o.p>.58&&L<25&&advance<.47?(press<.35?.031:.020)*long*(1-Math.max(0,advance)) : 0;
      const gain = threat(p.team, o.to.x, o.to.y) * (0.75 + Math.min(free, 6) * 0.08); take({ v: o.p * (gain+advance*.018+switchSide+support+run+recycle) - (1 - o.p) * (0.05 + here * 0.6) + press * 0.012 + noise() * 0.6 + (q.id === s.star ? T.play.trust * (s.call ? 3 : 1) * o.p : 0), kind: 'pass', to: q.id, o });
    }
    if (d < 22 && Math.abs(p.x) > 13 && ahead(p.team, q.y) < 15 && Math.abs(q.x) < 9) {const o=passOutlook(s,p,q);take({ v: 0.045+o.p*.07 + noise()-long*(o.p<.5?.035:.01), kind: 'cross', to: q.id,o });}
  }
  if (only !== 'pass' || late > 0.9) { // 몰고 가기. 앞이 막혔으면 옆으로 돌거나 제친다
    const g = goalOf(p.team); let run = null;
    for (const a of [-1.5, -1, -0.5, 0, 0.5, 1, 1.5]) {
      const gl = far(p, g) || 1, ux = (g.x * 1 - p.x * (d > 30 ? 0.25 : 1)) / gl, uy = (g.y - p.y) / gl, n = hyp(ux, uy) || 1, c = Math.cos(a), t = Math.sin(a), x = (ux * c - uy * t) / n, y = (ux * t + uy * c) / n, to = { x: p.x + x * 6, y: p.y + y * 6 };
      if (Math.abs(to.x) > 33 || to.y < 1 || to.y > 104) continue;
      let room = 9; for (const f of s.p) if (!f.dismissed&&f.team !== p.team && f.stun < 0.2) { const l = hyp(f.x - p.x - x * 3, f.y - p.y - y * 3); room = Math.min(room, l); }
      const keep = clamp(0.35 + room * 0.17 + (p.r.dribble - 75) * 0.006, 0.2, 0.96), v = keep * threat(p.team, to.x, to.y) - (1 - keep) * (0.045 + here * 0.5) + noise() * 0.5-long*(d>33?.024:.009);
      if (!run || v > run.v) run = { v, kind: 'run', x, y, room };
    }
    if (run) { if (press > 0.45 && run.room < 3.2 && p.cool <= 0 && rng.chance(0.25 + (p.r.dribble - 60) * 0.012)) run.skill = true; take(run); }
  }
  return best;
}
