// 승부처 한 판. 공격과 수비를 번갈아 하고, 끝난 공격권의 결과만 저장한다.
import { makeRng } from '../rng.mjs';
import { createPlay, step, DT } from './play.mjs';
import { BOTS, botInput, newMind } from './bot.mjs';

/** squad: { me, mates[4], foes[5], eff, foeStar } 능력치 묶음. diff는 시작 점수 차(우리 - 상대). */
export const createClutch = ({ seed, diff, scenes, playoff = false }) => ({ seed: seed >>> 0, diff, scenes: [...scenes], playoff, log: [] });
export const sideOf = (c) => (c.log.length % 2 ? 'def' : 'off');
export const diffOf = (c) => c.log.reduce((v, r) => v + (r.side === 'off' ? r.pts : -r.pts), c.diff);
export function verdict(c, P) {
  const n = c.log.length, d = diffOf(c);
  if (n < P.possessions) {
    const left = P.possessions - n, ours = Math.floor((left + (n % 2 ? 0 : 1)) / 2), theirs = left - ours;
    if (d > theirs * 3) return 'win';
    if (-d > ours * 3) return 'loss';
    return null;
  }
  if ((n - P.possessions) % P.overtime) return n % 2 && d > 3 ? 'win' : n % 2 && d < 0 ? 'loss' : null;
  if (d) return d > 0 ? 'win' : 'loss';
  return n >= P.possessions + P.overtime * P.maxOvertimes ? 'tie' : null;
}
export function makePlay(c, squad, data) {
  const n = c.log.length, side = sideOf(c), T = data.tuning, list = data.moments.scenes.filter((x) => x.side === side), id = c.scenes[n % c.scenes.length];
  const scene = list.find((x) => x.id === id) || list[(c.seed + n * 7) % list.length];
  const us = [squad.me, ...squad.mates], off = side === 'off' ? us : squad.foes, def = side === 'off' ? squad.foes : us;
  return createPlay({ side, scene, off, def, eff: squad.eff, clutch: n >= 2, seed: makeRng((c.seed ^ Math.imul(n + 1, 0x9e3779b1)) >>> 0).next() * 2 ** 32 }, T);
}
export function commit(c, out, side = sideOf(c)) {
  const { pts, kind, by, zone = null, grade = null, assist = false, three = false } = out;
  return { ...c, log: [...c.log, { side, pts, kind, by, zone, grade, assist, three }] };
}
export function autoPossession(c, squad, data, bot, rng, only = null) {
  const s = makePlay(c, squad, data), m = newMind();
  for (let i = 0; i < 1500 && !s.out; i++) step(s, botInput(s, bot, rng, m, DT, only));
  return s.out;
}
export function autoClutch(c, squad, data, skill = 'normal', rng = makeRng(c.seed ^ 0x51f15e), only = null) {
  while (!verdict(c, data.tuning.play)) c = commit(c, autoPossession(c, squad, data, (BOTS[skill] ?? skill), rng, only));
  return c;
}
const KINDS = ['make', 'miss', 'block', 'strip', 'intercept', 'steal', 'clock'], ZONES = [null, 'three', 'mid', 'rim'], GRADES = [null, 'perfect', 'good', 'ok', 'bad'];
/** 저장값 검사. 규칙대로 나올 수 있는 기록만 받고, 아니면 던진다. */
export function cleanClutch(v, data) {
  const ids = data.moments.scenes.map((s) => s.id), int = (x, a, b) => Number.isInteger(x) && x >= a && x <= b, need = (ok) => { if (!ok) throw Error('승부처 형식'); };
  need(v && int(v.seed, 0, 0xffffffff) && int(v.diff, -20, 20) && typeof v.playoff === 'boolean' && Array.isArray(v.scenes) && v.scenes.length <= 24 && v.scenes.every((s) => ids.includes(s)) && Array.isArray(v.log));
  const P = data.tuning.play; need(v.log.length <= P.possessions + P.overtime * P.maxOvertimes);
  const log = v.log.map((r, i) => {
    need(r && r.side === (i % 2 ? 'def' : 'off') && KINDS.includes(r.kind) && ZONES.includes(r.zone) && GRADES.includes(r.grade) && int(r.by, 0, 4) && typeof r.assist === 'boolean' && typeof r.three === 'boolean');
    need(r.pts === (r.kind === 'make' ? (r.three ? 3 : 2) : 0) && r.three === (r.zone === 'three'));
    return { side: r.side, pts: r.pts, kind: r.kind, by: r.by, zone: r.zone, grade: r.grade, assist: r.assist, three: r.three };
  });
  return { seed: v.seed, diff: v.diff, scenes: [...v.scenes], playoff: v.playoff, log };
}
/** 내 기록 */
export function boxOf(c) {
  const b = { pts: 0, ast: 0, stops: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, tov: 0 };
  for (const r of c.log) {
    if (r.side === 'def') { if (!r.pts) b.stops++; continue; }
    if (r.by === 0 && r.zone) { b.fga++; if (r.three) b.tpa++; if (r.pts) { b.fgm++; b.pts += r.pts; if (r.three) b.tpm++; } }
    if (r.by === 0 && !r.zone) b.tov++;
    if (r.assist) b.ast++;
  }
  return b;
}
