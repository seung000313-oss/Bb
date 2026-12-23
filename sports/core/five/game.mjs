// 농구 일반 경기 한 판. 공격권마다 기록이 정해지고 저장된다. 조작과 판정은 승부처와 같은 play.mjs를 쓴다.
import { makeRng } from '../rng.mjs';
import { createPlay } from './play.mjs';

export const ROW = ['pts', 'reb', 'ast', 'stl', 'blk', 'fgm', 'fga', 'tpm', 'tpa'];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const rngOf = (m, k = 0) => makeRng((m.seed ^ Math.imul(m.turn * 4 + k + 1, 0x9e3779b1)) >>> 0);
/** 자리가 겹치지 않는 주전 다섯. 기운이 떨어진 선수는 뒤로 밀린다. */
export function bestFive(team, pack, energy = () => 1) {
  const ids = pack.sport.stats.map((s) => s.id), val = team.players.map((r, i) => { const w = pack.sport.positions[r[1]].w; return ids.reduce((v, k, j) => v + w[k] * r[4 + j], 0) * (0.8 + 0.2 * energy(i)); }), order = val.map((_, i) => i).sort((a, b) => val[b] - val[a]), out = [];
  let best = null, top = -1; // 다섯 자리를 함께 따진다. 제 자리가 아니면 한 칸마다 조금 깎는다
  const pick = (pos, sum) => { if (pos === 5) { if (sum > top) { top = sum; best = [...out]; } return; } for (const i of order) if (!out.includes(i)) { const v = val[i] - 4 * Math.abs(team.players[i][1] - pos); out.push(i); pick(pos + 1, sum + v); out.pop(); } };
  pick(0, 0); return best;
}
export function newGame({ us, them, level = 'normal', len = 2, seed, cup = false, line = null }, pack) {
  const T = pack.teams; return { sport: 'five', us, them, level, len, seed: seed >>> 0, cup, phase: 'play', part: 0, left: len * 60, turn: 0, poss: makeRng(seed).chance(0.5) ? 0 : 1, first: makeRng(seed).chance(0.5) ? 0 : 1, again: 0, score: [0, 0], quarters: [[0, 0]], line: [line || bestFive(T[us], pack), bestFive(T[them], pack)], energy: [T[us].players.map(() => 1), T[them].players.map(() => 1)], pl: {}, last: null };
}
export const scoreOf = (m) => m.score;
function seats(m, pack, t) {
  const T = pack.sport, ids = T.stats.map((s) => s.id), team = pack.teams[t ? m.them : m.us], add = t ? T.levels[m.level].stat : 0;
  return m.line[t].map((i) => { const r = team.players[i], k = 1 - T.match.fade * (1 - m.energy[t][i]); return { name: r[0], h: r[3], no: r[12] ?? 0, key: i, pos: r[1], r: Object.fromEntries(ids.map((id, j) => [id, clamp(r[4 + j] * k + add, 25, 99)])) }; });
}
export function squadOf(m, pack) { return [seats(m, pack, 0), seats(m, pack, 1)]; }
/** 다음 공격권. poss 0이면 우리 공격. */
export function open(m, pack) {
  const T = pack.sport, r = rngOf(m), side = m.poss ? 'def' : 'off', [a, b] = squadOf(m, pack), off = m.poss ? b : a, def = m.poss ? a : b;
  // 공은 볼 핸들러가 잡을 때가 많고 득점력이 좋은 선수도 자주 맡는다. 맡는 수비는 같은 자리끼리
  const w = off.map((p) => Math.max(1, (p.r.handle + p.r.pass) * 0.5 + Math.max(p.r.three, p.r.finish) * 0.5 - 62) ** 1.7); let q = r.next() * w.reduce((x, y) => x + y, 0), h = 0; while (h < 4 && (q -= w[h]) > 0) h++;
  const order = [h, ...[0, 1, 2, 3, 4].filter((i) => i !== h)], list = pack.data.moments.scenes.filter((x) => x.side === 'off' && !x.clock); let scene = list[Math.floor(r.next() * list.length)], clock = T.play.clock;
  if (m.again) { clock = 6; scene = { ...scene, label: '공격 리바운드', text: '다시 우리 공이다', off: [[r.range(-3, 3), r.range(3.4, 4.6)], ...scene.off.slice(1)], moves: [] }; }
  return createPlay({ side, scene: { ...scene, clock: Math.max(1.2, Math.min(clock, m.left)) }, off: order.map((i) => off[i]), def: order.map((i) => def[i]), eff: {}, seed: r.next() * 2 ** 32, team: true, foeTiming: T.levels[m.level].timing }, T);
}
/** 끝난 공격권을 더한다. used는 흐른 시간(초). */
export function commit(m, out, used, pack) {
  const T = pack.sport, M = T.match, t = m.poss, r = rngOf(m, 2), pl = { ...m.pl }, add = (team, key, k, v = 1) => { if (key < 0) return; const id = `${team}-${key}`; pl[id] = [...(pl[id] || ROW.map(() => 0))]; pl[id][ROW.indexOf(k)] += v; }, score = [...m.score], quarters = m.quarters.map((q) => [...q]);
  score[t] += out.pts; quarters.at(-1)[t] += out.pts; const shot = ['make', 'miss', 'block'].includes(out.kind); let again = 0;
  if (shot) { add(t, out.key, 'fga'); if (out.three) add(t, out.key, 'tpa'); }
  if (out.pts) { add(t, out.key, 'pts', out.pts); add(t, out.key, 'fgm'); if (out.three) add(t, out.key, 'tpm'); add(t, out.help, 'ast'); }
  if (out.kind === 'block') add(1 - t, out.stop, 'blk'); if (['strip', 'intercept', 'steal'].includes(out.kind)) add(1 - t, out.stop, 'stl');
  if (out.kind === 'miss' || out.kind === 'block') { // 리바운드: 키와 능력이 좋은 쪽이 유리하고, 수비 쪽 자리가 좋다
    const s = squadOf(m, pack), w = s.map((l) => l.map((p) => Math.max(4, p.r.rebound - 40 + (p.h - 195) * 0.8) ** 1.4)), sum = w.map((l) => l.reduce((a, b) => a + b, 0)), get = r.chance(clamp(M.orb + ((sum[t] - sum[1 - t]) / 40) * M.orbPer, 0.12, 0.38)) ? t : 1 - t;
    let q = r.next() * sum[get], i = 0; while (i < 4 && (q -= w[get][i]) > 0) i++; add(get, m.line[get][i], 'reb'); if (get === t && m.again < 2) again = m.again + 1;
  }
  const energy = m.energy.map((l, k) => l.map((e, i) => Math.round(clamp(e + (m.line[k].includes(i) ? -M.tire * (used / 10) : M.rest * (used / 10)), 0, 1) * 1000) / 1000)), left = Math.max(0, Math.round((m.left - used) * 100) / 100);
  const n = { ...m, score, quarters, pl, energy, left, turn: m.turn + 1, again: left > 0.4 ? again : 0, poss: left > 0.4 && again ? t : 1 - t, last: { t, kind: out.kind, pts: out.pts, key: out.key } };
  return left > 0.4 ? n : endPart(n, pack);
}
function endPart(m, pack) {
  const M = pack.sport.match, part = m.part + 1, tie = m.score[0] === m.score[1], rest = m.energy.map((l) => l.map((e) => Math.min(1, e + (part === 2 ? 0.25 : 0.12))));
  if (part >= M.quarters && !tie) return { ...m, phase: 'over', left: 0 };
  const line = [m.line[0], bestFive(pack.teams[m.them], pack, (i) => rest[1][i])], len = part >= M.quarters ? M.overtime : 1; // 상대는 지친 선수를 쉬게 한다
  return { ...m, phase: 'break', part, energy: rest, line, left: Math.round(m.len * 60 * len), quarters: [...m.quarters, [0, 0]], again: 0, poss: (m.first + part) % 2 };
}
export const resume = (m) => (m.phase === 'break' ? { ...m, phase: 'play' } : m);
export function sub(line, slot, row, team) { if (!team.players[row] || slot < 0 || slot > 4) return line; const at = line.indexOf(row), out = [...line]; if (at >= 0) out[at] = line[slot]; out[slot] = row; return out; }
export const winnerOf = (m) => (m.score[0] > m.score[1] ? 0 : m.score[1] > m.score[0] ? 1 : -1);
export const partName = (m) => (m.part < 4 ? `${m.part + 1}쿼터` : `연장 ${m.part - 3}`);
export function bestOf(m) {
  const w = winnerOf(m); let best = null; for (const [k, v] of Object.entries(m.pl)) { const r = v[0] + v[1] * 1.1 + v[2] * 1.5 + v[3] * 2 + v[4] * 2 - (v[6] - v[5]) * 0.6 + (Number(k[0]) === w ? 3 : 0); if (!best || r > best.rate) best = { team: Number(k[0]), row: Number(k.slice(2)), rate: Math.round(r * 10) / 10, v }; } return best;
}
export function cleanGame(v, pack) {
  const int = (x, a, b) => Number.isInteger(x) && x >= a && x <= b, num = (x, a, b) => Number.isFinite(x) && x >= a && x <= b, need = (ok) => { if (!ok) throw Error('경기 형식'); }, N = pack.teams.length - 1, T = pack.sport, two = (f) => (x) => Array.isArray(x) && x.length === 2 && x.every(f);
  need(v && v.sport === 'five' && int(v.us, 0, N) && int(v.them, 0, N) && v.us !== v.them && Object.hasOwn(T.levels, v.level) && T.match.lengths.includes(v.len) && int(v.seed, 0, 0xffffffff) && typeof v.cup === 'boolean' && ['play', 'break', 'over'].includes(v.phase) && int(v.part, 0, 40) && num(v.left, 0, 600) && int(v.turn, 0, 5000) && int(v.poss, 0, 1) && int(v.first, 0, 1) && int(v.again, 0, 2));
  const size = (t) => pack.teams[t ? v.them : v.us].players.length; need(two((x) => int(x, 0, 999))(v.score) && Array.isArray(v.quarters) && v.quarters.length === v.part + 1 && v.quarters.every(two((x) => int(x, 0, 999))) && Array.isArray(v.line) && v.line.length === 2 && Array.isArray(v.energy) && v.energy.length === 2);
  v.line.forEach((l, t) => need(Array.isArray(l) && l.length === 5 && new Set(l).size === 5 && l.every((i) => int(i, 0, size(t) - 1)))); v.energy.forEach((l, t) => need(Array.isArray(l) && l.length === size(t) && l.every((e) => num(e, 0, 1)))); need([0, 1].every((t) => v.quarters.reduce((a, q) => a + q[t], 0) === v.score[t]));
  const pl = {}; for (const [k, a] of Object.entries(v.pl || {})) { const q = /^([01])-(\d{1,2})$/.exec(k); need(q && int(Number(q[2]), 0, size(Number(q[1])) - 1) && Array.isArray(a) && a.length === ROW.length && a.every((x) => int(x, 0, 999))); pl[k] = [...a]; }
  return { sport: 'five', us: v.us, them: v.them, level: v.level, len: v.len, seed: v.seed, cup: v.cup, phase: v.phase, part: v.part, left: v.left, turn: v.turn, poss: v.poss, first: v.first, again: v.again, score: [...v.score], quarters: v.quarters.map((q) => [...q]), line: v.line.map((l) => [...l]), energy: v.energy.map((l) => [...l]), pl, last: null };
}
