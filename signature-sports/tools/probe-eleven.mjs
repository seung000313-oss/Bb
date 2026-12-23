#!/usr/bin/env node
// 축구 엔진만 빠르게 잰다. 컴퓨터끼리 붙여 실제 기록과 비교한다. 사용: node tools/probe-eleven.mjs [경기 수] '{"shot.sd":0.08}'
import fs from 'node:fs';
import { createMatch, step } from '../core/eleven/match.mjs';
const read = (p) => JSON.parse(fs.readFileSync(new URL(`../data/${p}`, import.meta.url), 'utf8'));
const set = (o, path, v) => { const ks = path.split('.'), last = ks.pop(); ks.reduce((a, k) => a[k], o)[last] = v; };
export function cpuGames(n, change = {}, from = 0, pick = null) {
  const T = read('eleven/tuning.json'), L = read('eleven/league.json').teams, ids = T.stats.map((s) => s.id); for (const k in change) set(T, k, change[k]);
  const seat = (row) => ({ name: row[0], h: row[3], no: row[10], r: Object.fromEntries(ids.map((k, i) => [k, row[4 + i]])) }), o = { goals: 0, shots: 0, on: 0, xg: 0, pass: 0, ok: 0, hold: 0, won: 0, corner: 0, off: 0, save: 0, steps: 0, draws: 0, pts: 0 }, hist = {};
  for (let g = 0; g < n; g++) {
    const [a, b] = pick ? pick(g + from) : [(g + from) % L.length, (g + from + 7) % L.length], lv = T.levels.mate; const tot = [0, 0];
    for (const half of [0, 1]) { const s = createMatch({ squads: [L[a].players.slice(0, 11).map(seat), L[b].players.slice(0, 11).map(seat)], levels: [lv, lv], kickoff: half, clock: 180, seed: (g + from) * 7919 + half * 13 + 1, energy: half * 0.5 }, T);
      while (s.phase !== 'over') { step(s, null); o.steps++; if (s.t > 400) throw Error('안 끝남'); }
      s.stat.forEach((x, i) => { tot[i] += x.goals; o.goals += x.goals; o.shots += x.shots; o.on += x.on; o.xg += x.xg; o.pass += x.pass; o.ok += x.passOk; o.hold += x.hold; o.won += x.won; o.corner += x.corner; o.off += x.off; o.save += x.save; }); }
    if (tot[0] === tot[1]) o.draws++; o.pts += tot[0] > tot[1] ? 1 : tot[0] === tot[1] ? 0.5 : 0; const k = tot[0] + tot[1]; hist[k] = (hist[k] || 0) + 1;
  }
  return { ...o, n, hist };
}
if (process.argv[1]?.endsWith('probe-eleven.mjs')) {
  const n = Number(process.argv[2]) || 40, t = performance.now(), o = cpuGames(n, JSON.parse(process.argv[3] || '{}')), f = (v) => +(v / n).toFixed(2);
  console.log({ 골: f(o.goals), 슛: f(o.shots), 유효: f(o.on), xg: f(o.xg), 전환: +(o.goals / o.shots).toFixed(3), 패스: f(o.pass), 성공률: +(o.ok / o.pass).toFixed(3), 뺏음: f(o.won), 코너: f(o.corner), 오프: f(o.off), 소유초: f(o.hold), 무: f(o.draws), 분포: o.hist }, `한 간격 ${((performance.now() - t) / o.steps * 1000).toFixed(1)}µs`);
}
