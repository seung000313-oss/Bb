// 16팀 토너먼트. 종목을 모른다. 다른 경기의 결과는 전력으로 정하고, 내 경기 결과는 바깥에서 받는다.
import { makeRng } from '../rng.mjs';
import { seedOf } from '../career/league.mjs';

export const ROUNDS = ['16강', '8강', '4강', '결승'];
/** 선발의 전력. 앞자리 선수일수록 비중이 크다. */
export function powerOf(team, pack) {
  const ids = pack.sport.stats.map((s) => s.id), { pivot, stretch } = pack.sport.overall, n = pack.sport.match.starters, list = team.players.map((row) => rowOvr(row, pack, ids, pivot, stretch));
  const top = n === 11 ? list.slice(0, 11) : [...list].sort((a, b) => b - a).slice(0, 8); return top.reduce((a, b) => a + b, 0) / top.length;
}
export function rowOvr(row, pack, ids = pack.sport.stats.map((s) => s.id), pivot = pack.sport.overall.pivot, stretch = pack.sport.overall.stretch) { const w = pack.sport.positions[row[1]].w; let v = 0; ids.forEach((k, i) => { v += w[k] * row[4 + i]; }); return Math.min(99, pivot + (v - pivot) * stretch); }
export function newCup({ us, level, len, seed }, pack) {
  const r = makeRng(seed), chosen = pack.teams[us], compatible = pack.teams.map((_, i) => i).filter((i) => i !== us && (chosen?.legend ? pack.teams[i].legend && pack.teams[i].kind === chosen.kind && (chosen.kind !== 'season' || pack.teams[i].era === chosen.era) : !pack.teams[i].legend)), rest = compatible.length >= 15 ? compatible : pack.teams.map((_, i) => i).filter((i) => i !== us); for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(r.next() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  const t = rest.slice(0, 15); t.splice(Math.floor(r.next() * 16), 0, us); return { us, level, len, seed: seed >>> 0, teams: t, rounds: [], out: false };
}
/** 이번 라운드에 남은 팀. 앞에서부터 둘씩 붙는다. */
export const alive = (c) => (c.rounds.length ? c.rounds.at(-1) : c.teams);
export const rivalOf = (c) => { const l = alive(c), i = l.indexOf(c.us); return i < 0 || l.length < 2 ? -1 : l[i ^ 1]; };
export const champion = (c) => (c.rounds.length === 4 ? c.rounds[3][0] : -1);
export function advance(c, won, pack) {
  if (rivalOf(c) < 0 || c.out) return c; let l = alive(c), rounds = [...c.rounds], out = !won, first = true;
  do { // 지면 나머지 라운드도 끝까지 채워 우승 팀을 보여 준다
    const r = makeRng(seedOf(c.seed, rounds.length, 21)), next = [];
    for (let i = 0; i < l.length; i += 2) { const [a, b] = [l[i], l[i + 1]]; next.push(first && (a === c.us || b === c.us) ? (won ? c.us : a === c.us ? b : a) : r.chance(1 / (1 + Math.exp(-(powerOf(pack.teams[a], pack) - powerOf(pack.teams[b], pack)) * 0.3))) ? a : b); }
    rounds.push(next); l = next; first = false;
  } while (out && l.length > 1);
  return { ...c, rounds, out };
}
export function cleanCup(v, pack, lens) {
  const N = pack.teams.length - 1, ok = (x) => Number.isInteger(x) && x >= 0 && x <= N, need = (q) => { if (!q) throw Error('토너먼트 형식'); };
  need(v && ok(v.us) && Object.hasOwn(pack.sport.levels, v.level) && lens.includes(v.len) && Number.isInteger(v.seed) && v.seed >= 0 && v.seed <= 0xffffffff && Array.isArray(v.teams) && v.teams.length === 16 && new Set(v.teams).size === 16 && v.teams.every(ok) && v.teams.includes(v.us) && Array.isArray(v.rounds) && v.rounds.length <= 4 && typeof v.out === 'boolean');
  let l = v.teams; for (const r of v.rounds) { need(Array.isArray(r) && r.length === l.length / 2 && r.every((t, i) => t === l[i * 2] || t === l[i * 2 + 1])); l = r; } need(v.out === !l.includes(v.us)); need(!v.out || v.rounds.length === 4);
  return { us: v.us, level: v.level, len: v.len, seed: v.seed, teams: [...v.teams], rounds: v.rounds.map((r) => [...r]), out: v.out };
}
