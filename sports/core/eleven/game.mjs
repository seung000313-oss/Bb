// 일반 경기 한 판. 기록 m은 저장할 수 있는 값만 가진다. 공이 멈출 때마다 snap으로 갱신하고, 이어 하면 마지막 재개부터 다시 한다.
import { makeRng } from '../rng.mjs';
import { createMatch, place, setPen } from './match.mjs';
import { LEN } from './pitch.mjs';

export const ROW = ['g', 'a', 'sh', 'tk', 'sv'];
const KEYS = ['goals', 'shots', 'on', 'pass', 'passOk', 'hold', 'won', 'corner', 'save', 'off'];
const zero = () => Object.fromEntries(KEYS.map((k) => [k, 0]));
const eleven = () => Array.from({ length: 11 }, (_, i) => i);
export function newGame({ us, them, level = 'normal', len = 3, seed, cup = false, line = null }) {
  return { sport: 'eleven', us, them, level, len, seed: seed >>> 0, cup, phase: 'play', part: 0, left: len * 60, turn: 0, next: { kind: 'kickoff', team: 0, x: 0, y: LEN / 2 }, line: [line || eleven(), eleven()], stat: [zero(), zero()], pl: {}, log: [], pens: null };
}
export const scoreOf = (m) => m.stat.map((s) => s.goals);
const seat = (row, ids) => ({ name: row[0], h: row[3], no: row[10], r: Object.fromEntries(ids.map((k, i) => [k, row[4 + i]])) });
export function squadsOf(m, pack) { const ids = pack.sport.stats.map((s) => s.id); return [m.us, m.them].map((t, k) => m.line[k].map((i) => seat(pack.teams[t].players[i], ids))); }
export function open(m, pack) {
  const T = pack.sport, s = createMatch({ squads: squadsOf(m, pack), levels: [T.levels.mate, T.levels[m.level]], kickoff: m.next?.team ?? 0, clock: m.left, seed: makeRng((m.seed ^ Math.imul(m.turn + 1, 0x9e3779b1)) >>> 0).next() * 2 ** 32, energy: m.part * 0.5 + (1 - m.left / (m.len * 60)) * 0.5 }, T);
  if (m.next && m.next.kind !== 'kickoff') place(s, m.next); return s;
}
/** base에서 시작한 엔진 s의 지금까지를 더한 새 기록 */
export function snap(base, s) {
  const stat = base.stat.map((b, t) => Object.fromEntries(KEYS.map((k) => [k, Math.round((b[k] + s.stat[t][k]) * 10) / 10]))), pl = { ...base.pl };
  for (const p of s.p) { const add = ROW.map((k) => p[k]); if (add.some(Boolean)) { const key = `${p.team}-${base.line[p.team][p.slot]}`, was = pl[key] || [0, 0, 0, 0, 0]; pl[key] = was.map((v, i) => v + add[i]); } }
  const log = [...base.log, ...s.log.map((g) => ({ team: g.team, by: base.line[g.team][g.by % 11], help: g.help < 0 ? -1 : base.line[g.team][g.help % 11], min: minute(base, g.left) }))];
  const m = { ...base, stat, pl, log, left: Math.max(0, Math.round(s.clock * 100) / 100), next: s.next ? { ...s.next } : base.next, turn: base.turn + 1 };
  if (s.phase === 'over' || m.left <= 0) return endPart(m); return m;
}
export const minute = (m, left) => Math.min((m.part + 1) * 45, Math.max(1, Math.ceil((m.part + 1 - left / (m.len * 60)) * 45)));
function endPart(m) {
  if (m.part === 0) return { ...m, phase: 'break', part: 1, left: m.len * 60, next: { kind: 'kickoff', team: 1, x: 0, y: LEN / 2 } };
  const [a, b] = scoreOf(m); return a === b && m.cup ? { ...m, phase: 'pens', left: 0, pens: [] } : { ...m, phase: 'over', left: 0 };
}
export const resume = (m) => (m.phase === 'break' ? { ...m, phase: 'play' } : m);
/** 하프타임과 시작 전에 선수를 바꾼다. 골키퍼 자리에는 골키퍼만 선다. */
export function sub(line, slot, row, team) {
  const gk = (i) => team.players[i]?.[1] === 0; if (!team.players[row] || slot < 0 || slot > 10 || gk(row) !== (slot === 0)) return line;
  const at = line.indexOf(row), out = [...line]; if (at >= 0) out[at] = line[slot]; out[slot] = row; return out;
}
/** 승부차기: 다섯 번씩, 뒤집을 수 없으면 끝, 같으면 한 번씩 더 */
export function penScore(m) { const s = [0, 0], n = [0, 0]; for (const [t, g] of m.pens || []) { n[t]++; s[t] += g ? 1 : 0; } return { s, n }; }
export function penWinner(m) { const { s, n } = penScore(m), left = n.map((v) => Math.max(0, 5 - v)); if (n[0] <= 5 && n[1] <= 5 && (n[0] < 5 || n[1] < 5)) return s[0] > s[1] + left[1] ? 0 : s[1] > s[0] + left[0] ? 1 : -1; return n[0] === n[1] && s[0] !== s[1] ? (s[0] > s[1] ? 0 : 1) : -1; }
export const penTurn = (m) => m.pens.length % 2;
export function openPen(m, pack) {
  const T = pack.sport, t = penTurn(m), k = Math.floor(m.pens.length / 2), squads = squadsOf(m, pack), order = squads[t].map((p, i) => i).slice(1).sort((a, b) => squads[t][b].r.shot - squads[t][a].r.shot);
  const s = createMatch({ squads, levels: [T.levels.mate, T.levels[m.level]], clock: 30, seed: makeRng((m.seed ^ Math.imul(m.pens.length + 77, 0x9e3779b1)) >>> 0).next() * 2 ** 32 }, T); setPen(s, t * 11 + order[k % 10], t ? 0 : 11); return s;
}
export function commitPen(m, goal) { const n = { ...m, pens: [...m.pens, [penTurn(m), !!goal]] }; return penWinner(n) >= 0 ? { ...n, phase: 'over' } : n; }
/** 0 우리 승, 1 상대 승, -1 무승부 */
export function winnerOf(m) { const [a, b] = scoreOf(m); return a > b ? 0 : b > a ? 1 : m.pens ? penWinner(m) : -1; }
/** 최고 선수: 골, 도움, 뺏기, 선방에 점수를 준다. 이긴 쪽이 조금 유리하다. */
export function bestOf(m) {
  const w = winnerOf(m), rate = ([k, v]) => 6 + v[0] * 1.3 + v[1] * 0.8 + v[2] * 0.08 + v[3] * 0.12 + v[4] * 0.35 + (Number(k[0]) === w ? 0.5 : 0); let best = null;
  for (const e of Object.entries(m.pl)) { const r = Math.min(10, rate(e)); if (!best || r > best.rate) best = { team: Number(e[0][0]), row: Number(e[0].slice(2)), rate: Math.round(r * 10) / 10, v: e[1] }; } return best;
}
export function cleanGame(v, pack) {
  const int = (x, a, b) => Number.isInteger(x) && x >= a && x <= b, num = (x, a, b) => Number.isFinite(x) && x >= a && x <= b, need = (ok) => { if (!ok) throw Error('경기 형식'); }, N = pack.teams.length - 1, T = pack.sport;
  need(v && v.sport === 'eleven' && int(v.us, 0, N) && int(v.them, 0, N) && v.us !== v.them && Object.hasOwn(T.levels, v.level) && T.match.lengths.includes(v.len) && int(v.seed, 0, 0xffffffff) && typeof v.cup === 'boolean' && ['play', 'break', 'pens', 'over'].includes(v.phase) && int(v.part, 0, 1) && num(v.left, 0, v.len * 60) && int(v.turn, 0, 5000));
  need(v.next && ['kickoff', 'throw', 'goalkick', 'corner', 'free'].includes(v.next.kind) && int(v.next.team, 0, 1) && num(v.next.x, -40, 40) && num(v.next.y, -5, 110) && Array.isArray(v.line) && v.line.length === 2);
  const line = v.line.map((l, t) => { const P = pack.teams[t ? v.them : v.us].players; need(Array.isArray(l) && l.length === 11 && new Set(l).size === 11 && l.every((i, k) => int(i, 0, P.length - 1) && (P[i][1] === 0) === (k === 0))); return [...l]; });
  need(Array.isArray(v.stat) && v.stat.length === 2 && v.stat.every((s) => s && KEYS.every((k) => num(s[k], 0, 1e5)))); const pl = {}, size = (t) => pack.teams[t ? v.them : v.us].players.length - 1;
  for (const [k, a] of Object.entries(v.pl || {})) { const q = /^([01])-(\d{1,2})$/.exec(k); need(q && int(Number(q[2]), 0, size(Number(q[1]))) && Array.isArray(a) && a.length === 5 && a.every((x) => int(x, 0, 999))); pl[k] = [...a]; }
  need(Array.isArray(v.log) && v.log.length <= 99 && v.log.every((g) => int(g.team, 0, 1) && int(g.by, 0, size(g.team)) && int(g.help, -1, size(g.team)) && int(g.min, 1, 90)));
  need(v.phase !== 'pens' || v.cup); need(v.pens === null || (Array.isArray(v.pens) && v.pens.length <= 200 && v.pens.every((p, i) => Array.isArray(p) && p[0] === i % 2 && typeof p[1] === 'boolean'))); need((v.phase === 'pens') <= Array.isArray(v.pens));
  return { sport: 'eleven', us: v.us, them: v.them, level: v.level, len: v.len, seed: v.seed, cup: v.cup, phase: v.phase, part: v.part, left: v.left, turn: v.turn, next: { kind: v.next.kind, team: v.next.team, x: v.next.x, y: v.next.y }, line, stat: v.stat.map((s) => Object.fromEntries(KEYS.map((k) => [k, s[k]]))), pl, log: v.log.map((g) => ({ team: g.team, by: g.by, help: g.help, min: g.min })), pens: v.pens && v.pens.map((p) => [...p]) };
}
