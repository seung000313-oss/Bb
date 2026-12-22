#!/usr/bin/env node
// 자동 플레이로 밸런스 목표를 잰다. 스레드로 나눠 돌린다. 사용: npm run sim [-- 커리어 수]
import fs from 'node:fs';
import os from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { probe } from './probe-clutch.mjs';
import { newCareer } from '../core/career/flow.mjs';
import { autoRun } from '../core/career/auto.mjs';
import { FORM, loadPack } from '../tests/helpers.mjs';

export function careers(from, n, policy) {
  const pack = loadPack(), P = pack.sport.positions, out = [];
  for (let i = from; i < from + n; i++) {
    const pos = P[i % P.length], types = pack.sport.typesByPos[pos.id];
    const c = autoRun(newCareer(i * 104729 + 11, { ...FORM, pos: pos.id, h: pos.height, type: types[Math.floor(i / 5) % types.length] }, pack), pack, (x) => x.phase === 'done', policy);
    const pro = c.hist.filter((h) => h.pro);
    out.push({ pos: pos.id, type: c.p.type, peak: c.peak, seasons: pro.length, rings: c.card.count.ring || 0, mvp: c.card.count.mvp || 0, score: c.card.score, hall: c.card.hall, grade: c.card.grade, pick: c.pick, best: Math.max(...pro.map((h) => h.avg.pts)), traits: c.p.traits.length, wins: pro.reduce((a, h) => a + h.w, 0) / pro.length, start: pro.findIndex((h) => h.min >= 28) + 1, reb: Math.max(...pro.map((h) => h.avg.reb)), ast: Math.max(...pro.map((h) => h.avg.ast)), seen: Math.max(0, ...Object.values(c.seen)), money: c.earn });
  }
  return out;
}
if (!isMainThread && workerData?.sim) parentPort.postMessage(workerData.sim.probe ? probe(workerData.sim.probe) : careers(...workerData.sim.careers));
export const spread = async (jobs) => { // 코어 수보다 두 개 적게만 동시에 돌린다
  const out = new Array(jobs.length); let next = 0;
  const lane = async () => { while (next < jobs.length) { const i = next++; out[i] = await new Promise((ok, no) => { const w = new Worker(fileURLToPath(import.meta.url), { workerData: { sim: jobs[i] } }); w.once('message', ok); w.once('error', no); }); } };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(12, os.availableParallelism() - 2)) }, lane));
  return out;
};
export function judge(m, targets) {
  const rows = targets.metrics.map((t) => ({ 지표: t.id, 값: m[t.id] === undefined ? '없음' : +m[t.id].toFixed(3), 목표: `${t.min}~${t.max}`, 판정: m[t.id] >= t.min && m[t.id] <= t.max ? '통과' : '벗어남' }));
  return { rows, fails: rows.filter((r) => r.판정 !== '통과').map((r) => r.지표) };
}
if (isMainThread && process.argv[1] === fileURLToPath(import.meta.url)) {
  const targets = JSON.parse(fs.readFileSync(new URL('../data/targets.json', import.meta.url), 'utf8'));
  const N = Number(process.argv[2]) || targets.careers, n = targets.matches, chunk = Math.ceil(N / 12), policy = process.argv[3];
  const probes = policy === 'career' ? [] : [['novice', 76], ['normal', 76], ['expert', 76], ['normal', 60], ['normal', 85], ['normal', 76, 'three'], ['normal', 76, 'drive'], ['normal', 76, 'pass']];
  const res = await spread([...Array.from({ length: 12 }, (_, i) => ({ careers: [i * chunk, chunk, policy === 'career' ? undefined : policy] })), ...probes.map(([skill, me, only]) => ({ probe: { skill, me, only, n } }))]);
  const cs = res.slice(0, 12).flat(), [nov, nor, exp, lo, hi, a, b, d] = policy === 'career' ? Array(8).fill({}) : res.slice(12), peaks = cs.map((c) => c.peak).sort((x, y) => x - y), rate = (f) => cs.filter(f).length / cs.length;
  const sc = cs.map((c) => c.score).sort((x, y) => x - y); console.log('은퇴 점수 25/50/75/80/85/90/95%', [25, 50, 75, 80, 85, 90, 95].map((q) => sc[Math.floor((cs.length * q) / 100)]).join(' '));
  const m = {
    'three.normal': nor.three, 'two.normal': nor.two, 'win.novice': nov.win, 'win.normal': nor.win, 'win.expert': exp.win, mixedEdge: nor.win - Math.max(a.win, b.win, d.win), ratingEffect: hi.win - lo.win,
    'peak.median': peaks[peaks.length >> 1], 'peak.95': rate((c) => c.peak >= 95), ring: rate((c) => c.rings > 0), hall: rate((c) => c.hall),
  };
  const { rows, fails } = judge(m, targets), avg = (k, l = cs) => +(l.reduce((s, c) => s + c[k], 0) / l.length).toFixed(1);
  console.table(rows);
  console.log('한 가지만', { 삼점: a.win, 돌파: b.win, 패스: d.win }, '최고 종합 10/90%', peaks[Math.floor(cs.length * 0.1)], peaks[Math.floor(cs.length * 0.9)]);
  console.table(Object.fromEntries(['PG', 'SG', 'SF', 'PF', 'C'].map((p) => { const l = cs.filter((c) => c.pos === p); return [p, Object.fromEntries(['peak', 'seasons', 'rings', 'mvp', 'best', 'reb', 'ast', 'wins', 'start', 'score', 'traits', 'seen', 'money'].map((k) => [k, avg(k, l)]))]; })));
  const g = {}; cs.forEach((c) => { g[c.grade] = (g[c.grade] || 0) + 1; }); console.log(g, '드래프트 지명', rate((c) => c.pick != null), '1라운드', rate((c) => c.pick && c.pick <= 30));
  if (fails.length) { console.error('목표 벗어남: ' + fails.join(', ')); process.exit(1); }
  console.log(`커리어 ${cs.length}개, 승부처 조합마다 ${n}판, 모든 목표 통과`);
}
