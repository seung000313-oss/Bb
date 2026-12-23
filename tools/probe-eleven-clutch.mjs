#!/usr/bin/env node
// 일레븐 승부처와 일반 경기를 봇으로 잰다. 사용: node tools/probe-eleven-clutch.mjs '{"shot.sd":0.07}' [판수]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { autoClutch, createClutch, verdict } from '../core/eleven/clutch.mjs';
import { createMatch, DT, step } from '../core/eleven/match.mjs';
import { BOTS, botInput, newMind } from '../core/eleven/bot.mjs';
import { makeRng } from '../core/rng.mjs';
import { elevenData, flat11, squad11 } from '../tests/helpers.mjs';

const set = (o, path, v) => { const ks = path.split('.'), last = ks.pop(); ks.reduce((a, k) => a[k], o)[last] = v; };
export function probe11({ skill, me = 78, only = null, n, from = 0, change = {}, slot = 9, foes = 78, level = null }) {
  const data = elevenData(), diffs = data.moments.diffs, T = data.tuning; for (const k in change) set(T, k, change[k]);
  if (level) { // 일반 경기
    let pts = 0, gf = 0, ga = 0, shots = 0; for (let i = 0; i < n; i++) { const score = [0, 0]; for (const half of [0, 1]) { const s = createMatch({ squads: [flat11(foes), flat11(foes)], levels: [T.levels.mate, T.levels[level]], kickoff: half, clock: 180, seed: (i + from) * 977 + half * 31 + 5, energy: half * 0.5 }, T), m = newMind(), r = makeRng(i + from + 77); while (s.phase !== 'over') { step(s, skill ? botInput(s, BOTS[skill], r, m, DT, only) : null); } score[0] += s.stat[0].goals; score[1] += s.stat[1].goals; shots += s.stat[0].shots; } gf += score[0]; ga += score[1]; pts += score[0] > score[1] ? 1 : score[0] === score[1] ? 0.5 : 0; }
    return { win: pts / n, gf: gf / n, ga: ga / n, shots: shots / n };
  }
  const o = { win: 0, off: [0, 0], def: [0, 0], k: {}, sc: {} };
  for (let i = 0; i < n; i++) {
    const c = autoClutch(createClutch({ seed: (i + from) * 7919 + 13, diff: diffs[i % diffs.length], scenes: [] }), squad11(me, foes, slot), data, skill, undefined, only), v = verdict(c, T.play);
    o.win += v === 'win' ? 1 : v === 'tie' ? 0.5 : 0; for (const r of c.log) { const q = o[r.side]; q[1]++; q[0] += r.pts; if (r.side === 'off') o.k[r.kind] = (o.k[r.kind] || 0) + 1; }
  }
  const f = (q) => +(q[0] / q[1]).toFixed(3); return { win: +(o.win / n).toFixed(3), 넣음: f(o.off), 먹음: f(o.def), ...Object.fromEntries(Object.entries(o.k).map(([k, v]) => [k, +(v / o.off[1]).toFixed(2)])) };
}
if (!isMainThread && workerData?.probe11) parentPort.postMessage(probe11(workerData.probe11));
else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const change = JSON.parse(process.argv[2] || '{}'), n = Number(process.argv[3]) || 300;
  const jobs = { 초보: { skill: 'novice' }, 보통: { skill: 'normal' }, 고수: { skill: 'expert' }, 보통60: { skill: 'normal', me: 62 }, 보통88: { skill: 'normal', me: 88 }, 슛만: { skill: 'normal', only: 'shoot' }, 패스만: { skill: 'normal', only: 'pass' }, 몰기만: { skill: 'normal', only: 'run' }, 수비수: { skill: 'normal', slot: 2 }, 경기쉬움: { skill: 'normal', level: 'easy' }, 경기보통: { skill: 'normal', level: 'normal' }, 경기어려움: { skill: 'normal', level: 'hard' } };
  const out = await Promise.all(Object.entries(jobs).map(([k, j]) => new Promise((ok, no) => { const w = new Worker(fileURLToPath(import.meta.url), { workerData: { probe11: { ...j, change, n: j.level ? Math.ceil(n / 4) : n } } }); w.once('message', (m) => ok([k, m])); w.once('error', no); })));
  console.table(Object.fromEntries(out));
}
