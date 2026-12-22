#!/usr/bin/env node
// 승부처만 빠르게 잰다. 조합마다 스레드 하나. 사용: node tools/probe-clutch.mjs '{"shot.contestCut":0.42}' [판수]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { autoClutch, createClutch, verdict } from '../core/five/clutch.mjs';
import { fiveData, squad } from '../tests/helpers.mjs';

const set = (o, path, v) => { const ks = path.split('.'), last = ks.pop(); ks.reduce((a, k) => a[k], o)[last] = v; };
export function probe({ skill, me, only = null, eff = {}, n, change = {}, foes = 76 }) {
  const data = fiveData(), diffs = data.moments.diffs;
  for (const k in change) set(data.tuning, k, change[k]);
  const o = { win: 0, z: {}, off: 0, poss: 0, tov: 0, foe: 0, stops: 0, three: [0, 0], two: [0, 0] };
  for (let i = 0; i < n; i++) {
    const c = autoClutch(createClutch({ seed: i * 7919 + 13, diff: diffs[i % diffs.length], scenes: [] }), squad(me, foes, eff), data, skill, undefined, only);
    if (verdict(c, data.tuning.play) === 'win') o.win++;
    for (const r of c.log) if (r.side === 'off') {
      o.poss++; o.off += r.pts; if (!r.zone) { o.tov++; continue; }
      const z = (o.z[(r.by ? '동료 ' : '나 ') + r.zone] ??= [0, 0]); z[1]++; if (r.pts) z[0]++;
      const k = r.three ? o.three : o.two; k[1]++; if (r.pts) k[0]++;
    } else { o.stops++; o.foe += r.pts; }
  }
  const row = { win: o.win / n, ppp: o.off / o.poss, foe: o.foe / o.stops, tov: o.tov / o.poss, three: o.three[0] / o.three[1], two: o.two[0] / o.two[1] };
  for (const k in row) row[k] = +row[k].toFixed(3);
  for (const k of Object.keys(o.z).sort()) row[k] = `${(o.z[k][0] / o.z[k][1]).toFixed(2)} (${Math.round((o.z[k][1] / o.poss) * 100)}%)`;
  return row;
}
/** 여러 조합을 동시에 잰다 */
export const probeAll = (jobs) => Promise.all(jobs.map((job) => new Promise((ok, no) => {
  const w = new Worker(fileURLToPath(import.meta.url), { workerData: { probe: job } });
  w.once('message', ok); w.once('error', no);
})));
if (!isMainThread && workerData?.probe) parentPort.postMessage(probe(workerData.probe));
else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const change = JSON.parse(process.argv[2] || '{}'), n = Number(process.argv[3]) || 600;
  const set1 = { 방치: ['idle', 76], 완벽: ['ideal', 76], 초보: ['novice', 76], 보통: ['normal', 76], 고수: ['expert', 76], '보통60': ['normal', 60], '보통85': ['normal', 85], '보통95': ['normal', 95], '3점만': ['normal', 76, 'three'], 돌파만: ['normal', 76, 'drive'], 패스만: ['normal', 76, 'pass'] };
  const names = Object.keys(set1), rows = await probeAll(names.map((k) => ({ skill: set1[k][0], me: set1[k][1], only: set1[k][2] ?? null, n, change })));
  console.table(Object.fromEntries(names.map((k, i) => [k, rows[i]])));
}
