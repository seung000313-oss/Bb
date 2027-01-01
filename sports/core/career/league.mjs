// 리그: 해마다 바뀌는 명단, 팀 전력, 순위. 시드와 연도로 다시 계산할 수 있어 저장하지 않는다.
import { makeRng } from '../rng.mjs';
import { clamp, overall } from './player.mjs';
import { keeperRatings } from '../eleven/keeper.mjs';

const mix = (...n) => n.reduce((h, v) => Math.imul(h ^ (v + 0x9e3779b9), 0x85ebca6b) >>> 0, 0x1234567);
export const seedOf = mix;
const drift = (age) => (age < 23 ? 1.6 : age < 27 ? 0.8 : age < 31 ? 0 : age < 34 ? -1.1 : -2.2);

/** 가상 신인. 은퇴한 자리를 채운다. */
function rookie(rng, pos, pack) {
  const N = pack.names, w = pack.sport.positions[pos].w, n = pack.sport.stats.length, base = clamp(rng.normal(N.rookie[0], N.rookie[1]), 54, 84), st = {};
  for (const { id } of pack.sport.stats) st[id] = clamp(base + (w[id] * n - 1) * 5 + rng.normal(0, 5), 35, 92);
  return { name: `${N.first[Math.floor(rng.next() * N.first.length)]} ${N.last[Math.floor(rng.next() * N.last.length)]}`, pos, st, h: pack.sport.positions[pos].height + Math.round(rng.normal(0, 4)), made: true };
}
/** year년 뒤의 명단. 실제 선수는 나이를 먹고, 37세가 넘으면 가상 신인으로 바뀐다. */
export function rosterAt(team, year, seed, pack) {
  const S = pack.sport, ids = S.stats.map((s) => s.id);
  return pack.teams[team].players.map((row, slot) => {
    let [name, pos, age, h, ...v] = row, who = { name, pos, h, st: Object.fromEntries(ids.map((k, i) => [k, v[i]])) }, gen = 0;
    const last = 34 + (mix(seed, team, slot, 7) % 5);
    for (let y = 0; y < year; y++) {
      if (++age > last - (gen ? 1 : 0)) { gen++; age = 20; who = rookie(makeRng(mix(seed, team, slot, gen)), pos, pack); } else {
        const d = drift(age); for (const k of ids) who.st[k] = clamp(who.st[k] + d, 30, 99);
      }
    }
    const pid = S.positions[pos].id;let gk;
    if(pack.id==='eleven'&&pid==='GK'){const identity=gen===0?pack.teams[team].identities?.[slot]?.gk:null;if(identity){const before=Object.fromEntries(ids.map((k,i)=>[k,v[i]])),old=keeperRatings(before),now=keeperRatings(who.st),base=keeperRatings(before,identity);gk=keeperRatings(who.st,Object.fromEntries(Object.keys(base).map(k=>[k,base[k]+now[k]-old[k]])));}else gk=keeperRatings(who.st);}
    return { id: `${team}-${slot}-${gen}`, name: who.name, pos: pid, age, h: who.h, st: who.st,...(gk?{gk}:{}), ovr: overall(who.st, pid, pack,gk), rookie: gen > 0 && age === 20, no: gen || v[ids.length] == null ? mix(team, slot, gen) % 56 : v[ids.length] };
  });
}
/** 출전 시간 비중으로 구한 팀 전력. me가 있으면 순위에 맞는 자리에 끼운다. */
export function strength(roster, pack, me = null) {
  const list = roster.map((p) => p.ovr); if (me != null) list.push(me);
  list.sort((a, b) => b - a);
  let sum = 0, w = 0; // 1.4제곱 평균이라 에이스의 몫이 크다
  pack.sport.minuteWeight.forEach((m, i) => { if (list[i] != null) { sum += Math.max(0, list[i] - 50) ** 1.4 * m; w += m; } });
  return 50 + (sum / w) ** (1 / 1.4);
}
export const winChance = (us, them, home, pack) => { const S = pack.sport.season; return 1 / (1 + Math.exp(-(us - them) * S.winK - home * S.home)); };

export function buildLeague(year, seed, pack) {
  return pack.teams.map((t, i) => { const roster = rosterAt(i, year, seed, pack); return { i, roster, power: strength(roster, pack) }; });
}
/** 다른 팀의 성적. 전력과 시드로 정해지며 played가 늘면 이어서 는다. */
export function standings(league, year, seed, played, mine, pack) {
  const avg = league.reduce((a, t) => a + t.power, 0) / league.length;
  const D = pack.sport.season.draw || 0, rows = league.map((t) => {
    if (mine && t.i === mine.team) return { i: t.i, w: mine.w, l: mine.l, d: mine.d || 0, me: true };
    const r = makeRng(mix(seed, year, t.i, 99)), p = clamp(winChance(t.power, avg, 0, pack), 0.12, 0.88);
    let w = 0, d = 0; for (let g = 0; g < played; g++) if (D && r.chance(D)) d++; else if (r.chance(p)) w++;
    return { i: t.i, w, l: played - w - d, d };
  });
  return rows.sort((a, b) => (D ? b.w * 3 + b.d - a.w * 3 - a.d : rateOf(b) - rateOf(a)) || a.i - b.i);
}
export const rateOf = (r) => (r.w + (r.d || 0) / 2) / Math.max(1, r.w + r.l + (r.d || 0));
/** 순위를 다투는 묶음. 리그가 하나면 전체, 아니면 같은 지구. */
export const half = (rows, team, pack) => (pack.sport.season.oneTable ? rows : rows.filter((r) => pack.teams[r.i].east === pack.teams[team].east));
