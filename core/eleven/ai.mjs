// 컴퓨터 선수. 자리 잡기와 공을 가진 선수의 판단. 동료와 상대가 같은 규칙을 쓴다.
import { ahead, clamp, far, goalOf, hyp, maxSpeed, slotAt, toY, WID } from './pitch.mjs';
import { chance, passOutlook, pressure, rolled } from './ball.mjs';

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
  if (!own) { // 흐르는 공: 팀마다 가장 빠른 한 명이 쫓는다. 패스를 받을 선수가 정해져 있으면 그 선수가 간다
    for (const t of [0, 1]) {
      let best = null; for (const p of s.p) if (p.team === t && p.stun < 0.3 && p.again <= 0) { if (!p.slot && ahead(t, b.y) < 86) continue; const m = meet(s, p); if (p.id === b.to) m.t -= 0.6; if (!best || m.t < best.m.t) best = { p, m }; }
      s.chase[t] = best ? best.p.id : -1; s.meetT[t] = best ? best.m.t : 9;
    }
  } else s.chase[0] = s.chase[1] = -1;
  const bx = own || b;
  for (const team of [0, 1]) {
    const mine = have === team || (have < 0 && s.meetT[team] < s.meetT[1 - team]), foes = s.p.filter((q) => q.team !== team), taken = new Set();
    let first = null, second = null; // 압박하는 선수와 뒤를 받치는 선수
    if (!mine && own) {
      const g = goalOf(1 - team), list = s.p.filter((p) => p.team === team && p.slot && p.stun < 0.25).map((p) => ({ p, v: far(p, own) + (far(p, g) > far(own, g) + 1 ? 5 : 0) })).sort((x, y) => x.v - y.v);
      first = list[0]?.p; second = list[1]?.p;
    }
    for (const p of s.p) {
      if (p.team !== team || p.id === b.owner) continue;
      if (s.chase[team] === p.id) { const m = meet(s, p); Object.assign(p.go, { x: m.x, y: m.y, v: 1 }); continue; }
      if (!p.slot) { keeper(s, p, bx); continue; }
      let q = slotAt(team, p.slot, bx, mine), v = 0.62;
      if (s.set?.kind === 'corner' && s.t < s.set.until) { q = corner(s, p, team, q); v = 0.9; } else if (mine) {
        const lineD = s.line[team], d = ahead(team, q.y), i = p.slot;
        if (i >= 8) { // 공격수: 오프사이드 줄에 걸쳐 있다가 번갈아 뒤로 파고든다
          const phase = Math.sin(s.t * 1.3 + i * 2.1), run = own && phase > 0.55 && ahead(team, own.y) < 62;
          q.y = toY(team, clamp(Math.max(lineD + (run ? 0.3 : 1.6 + (1 - phase) * 2), d * 0.55), 4, 80)); q.x += Math.sin(s.t * 0.7 + i) * 3; if (run) { q.x *= 0.72; v = 1; }
        } else if (i >= 5) { q.x += Math.sin(s.t * 0.55 + i * 1.7) * 4; q.y += Math.cos(s.t * 0.5 + i) * 3; }
        if (own && far(p, own) < 11 && i >= 5) { const l = far(p, own) || 1; q = { x: clamp(own.x + ((p.x - own.x) / l) * 12, -32, 32), y: own.y + ((p.y - own.y) / l) * 9 + (team ? 4 : -4) }; } // 너무 붙으면 비켜 준다
        v = Math.max(v, far(p, q) > 9 ? 0.95 : 0.6);
      } else if (p === first) { // 골문 쪽에서 막아선다
        const g = goalOf(1 - team), l = far(own, g) || 1, gap = p.stun > 0 ? 2 : clamp(s.T.ai.press - (p.r.defend - 70) * 0.012, 0.8, 1.6);
        q = { x: own.x + own.vx * 0.12 + ((g.x - own.x) / l) * gap, y: own.y + own.vy * 0.12 + ((g.y - own.y) / l) * gap }; v = 1;
      } else {
        const g = goalOf(1 - team); let near = null, nd = 13; // 구역 안의 상대를 골문 쪽에서 잡는다
        for (const f of foes) if (f.slot && !taken.has(f.id) && f.id !== b.owner) { const d = far(f, q) - (ahead(1 - team, f.y) < 30 ? 4 : 0); if (d < nd) { nd = d; near = f; } }
        if (near) { taken.add(near.id); const l = far(near, g) || 1, k = ahead(1 - team, near.y) < 34 ? 0.85 : 0.5, m = { x: near.x + ((g.x - near.x) / l) * 1.7 + (bx.x - near.x) * 0.06, y: near.y + ((g.y - near.y) / l) * 1.7 }; q = { x: q.x + (m.x - q.x) * k, y: q.y + (m.y - q.y) * k }; }
        if (p === second && own) { const l = far(own, g) || 1; q = { x: own.x + ((g.x - own.x) / l) * 6, y: own.y + ((g.y - own.y) / l) * 6 }; }
        v = far(p, q) > 5 || ahead(1 - team, bx.y) < 40 ? 0.95 : 0.68;
      }
      Object.assign(p.go, { x: clamp(q.x, -WID, WID), y: clamp(q.y, 1, 104), v });
    }
  }
}
function keeper(s, p, b) {
  const g = goalOf(1 - p.team), d = far(b, g), out = clamp(d * 0.16, 0.7, 9), own = s.ball.owner >= 0 ? s.p[s.ball.owner] : null;
  let o = out; if (own && own.team !== p.team && d < 17) { const cover = s.p.some((q) => q.team === p.team && q.slot && far(q, own) < 2.6); if (!cover) o = clamp(d * 0.42, 1.2, 6.5); } // 혼자 남으면 각을 좁히러 나온다
  const l = Math.max(0.5, d); Object.assign(p.go, { x: g.x + ((b.x - g.x) / l) * o, y: g.y + ((b.y - g.y) / l) * o, v: 0.9 });
}
const BOX = { 9: [0, 6], 2: [-4, 8], 3: [4, 8], 8: [-7, 10], 10: [7, 10], 6: [-2, 13], 7: [6, 17] };
function corner(s, p, team, q) { // 코너킥: 공격은 골문 앞, 수비는 그 앞을 막는다
  if (s.set.team === team) { const v = BOX[p.slot]; return v ? { x: v[0] * (team ? -1 : 1), y: toY(team, v[1]) } : q; }
  const spot = [[0, 2], [-10, 6], [-2.5, 4], [3, 4], [9, 6], [0, 10], [-5, 7], [5, 7], [-8, 14], [0, 30], [9, 16]][p.slot]; return { x: spot[0], y: toY(1 - team, spot[1]) };
}

/** 공을 가진 선수의 판단. lv는 팀(또는 봇)의 실력, only는 측정용으로 한 가지만 시킨다. */
export function decide(s, p, lv, rng, only = null) {
  const T = s.T, N = T.ai.noise * lv.noise, noise = () => rng.normal(0, N), press = pressure(s, p), d = ahead(p.team, p.y), here = threat(p.team, p.x, p.y), late = s.mode === 'clutch' ? clamp((5 - s.clock) / 5, 0, 1) : 0;
  let best = { v: -9, kind: 'run' };
  const take = (o) => { if (o.v > best.v) best = o; };
  if (!only || only === 'shoot') { const xg = hyp(d, p.x) < 34 ? chance(s, p) : 0; if (xg > T.ai.shootAt * (1 - late * 0.7) || (only && d < 25)) take({ v: xg * (1.05 + late) + noise(), kind: 'shoot', xg }); }
  if (!only || only === 'pass') for (const q of s.p) {
    if (q.team !== p.team || q === p || (!q.slot && press < 0.7) || ahead(p.team, q.y) < s.line[p.team] - 0.1) continue;
    const L = far(p, q); if (L < 4 || L > 44) continue;
    for (const space of q.slot >= 6 && d < 75 ? [0, 9] : [0]) {
      const o = passOutlook(s, p, q, space); let free = 9; for (const f of s.p) if (f.team !== p.team && f.slot) free = Math.min(free, far(f, o.to));
      const gain = threat(p.team, o.to.x, o.to.y) * (0.75 + Math.min(free, 6) * 0.08); take({ v: o.p * gain - (1 - o.p) * (0.05 + here * 0.6) + press * 0.012 + noise() * 0.6 + (q.id === s.star ? T.play.trust * (s.call ? 3 : 1) * o.p : 0), kind: 'pass', to: q.id, o });
    }
    if (d < 22 && Math.abs(p.x) > 13 && ahead(p.team, q.y) < 15 && Math.abs(q.x) < 9) take({ v: 0.075 + noise(), kind: 'cross', to: q.id });
  }
  if (only !== 'pass' || late > 0.9) { // 몰고 가기. 앞이 막혔으면 옆으로 돌거나 제친다
    const g = goalOf(p.team); let run = null;
    for (const a of [-1.5, -1, -0.5, 0, 0.5, 1, 1.5]) {
      const gl = far(p, g) || 1, ux = (g.x * 1 - p.x * (d > 30 ? 0.25 : 1)) / gl, uy = (g.y - p.y) / gl, n = hyp(ux, uy) || 1, c = Math.cos(a), t = Math.sin(a), x = (ux * c - uy * t) / n, y = (ux * t + uy * c) / n, to = { x: p.x + x * 6, y: p.y + y * 6 };
      if (Math.abs(to.x) > 33 || to.y < 1 || to.y > 104) continue;
      let room = 9; for (const f of s.p) if (f.team !== p.team && f.stun < 0.2) { const l = hyp(f.x - p.x - x * 3, f.y - p.y - y * 3); room = Math.min(room, l); }
      const keep = clamp(0.35 + room * 0.17 + (p.r.dribble - 75) * 0.006, 0.2, 0.96), v = keep * threat(p.team, to.x, to.y) - (1 - keep) * (0.045 + here * 0.5) + noise() * 0.5;
      if (!run || v > run.v) run = { v, kind: 'run', x, y, room };
    }
    if (run) { if (press > 0.45 && run.room < 3.2 && p.cool <= 0 && rng.chance(0.25 + (p.r.dribble - 60) * 0.012)) run.skill = true; take(run); }
  }
  return best;
}
