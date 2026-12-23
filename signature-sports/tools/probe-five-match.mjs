#!/usr/bin/env node
// 농구 일반 경기를 봇으로 잰다. 사용: node tools/probe-five-match.mjs [경기 수]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { DT, step } from '../core/five/play.mjs';
import { BOTS, botInput, newMind } from '../core/five/bot.mjs';
import { commit, newGame, open, resume, winnerOf } from '../core/five/game.mjs';
import { makeRng } from '../core/rng.mjs';
import { loadPack } from '../tests/helpers.mjs';

export function fiveMatches({ skill, level, n, from = 0 }) {
  const pack = loadPack(), o = { win: 0, us: 0, them: 0, poss: [0, 0], pts: [0, 0], ot: 0, ast: 0, reb: 0, turn: 0, tov: [0, 0], secs: 0, k: {} };
  for (let i = 0; i < n; i++) {
    let m = newGame({ us: (i + from) % 30, them: (i * 7 + from + 11) % 30 === (i + from) % 30 ? (i + from + 1) % 30 : (i * 7 + from + 11) % 30, level, len: 1, seed: i * 991 + from }, pack); const r = makeRng(i + 5);
    while (m.phase !== 'over') { m = resume(m); const s = open(m, pack), mind = newMind(); let k = 0; while (!s.out) { step(s, botInput(s, BOTS[skill], r, mind, DT)); if (++k > 3000) throw Error('안 끝남'); } if (!m.again) o.poss[m.poss]++; o.pts[m.poss] += s.out.pts; if (['strip', 'intercept', 'steal', 'clock'].includes(s.out.kind)) o.tov[m.poss]++; o.secs += s.t; if (!m.poss) o.k[s.out.kind + (s.out.three ? 3 : '')] = (o.k[s.out.kind + (s.out.three ? 3 : '')] || 0) + 1; m = commit(m, s.out, s.t, pack); o.turn++; }
    o.win += winnerOf(m) === 0; o.us += m.score[0]; o.them += m.score[1]; o.ot += m.part > 3; for (const v of Object.values(m.pl)) { o.reb += v[1]; o.ast += v[2]; }
  }
  const f = (v) => +(v / n).toFixed(2); return { win: f(o.win), 우리: f(o.us), 상대: f(o.them), ppp: +(o.pts[0] / o.poss[0]).toFixed(3), 상대ppp: +(o.pts[1] / o.poss[1]).toFixed(3), 공격권: f(o.poss[0]), 실책: +(o.tov[0] / o.poss[0]).toFixed(2), 상대실책: +(o.tov[1] / o.poss[1]).toFixed(2), 도움: f(o.ast), 리바: f(o.reb), 연장: f(o.ot), k: JSON.stringify(Object.fromEntries(Object.entries(o.k).map(([k, v]) => [k, +(v / o.poss[0]).toFixed(2)]))), 초: +(o.secs / o.turn).toFixed(1) };
}
if (!isMainThread && workerData?.fm) parentPort.postMessage(fiveMatches(workerData.fm));
else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const n = Number(process.argv[2]) || 60, jobs = ['novice', 'normal', 'expert'].flatMap((skill) => ['easy', 'normal', 'hard'].map((level) => ({ skill, level, n })));
  const out = await Promise.all(jobs.map((j) => new Promise((ok, no) => { const w = new Worker(fileURLToPath(import.meta.url), { workerData: { fm: j } }); w.once('message', (v) => ok([`${j.skill} ${j.level}`, v])); w.once('error', no); }))); console.table(Object.fromEntries(out));
}
