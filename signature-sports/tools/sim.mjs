#!/usr/bin/env node
// 자동 플레이로 밸런스 목표를 잰다. 스레드로 나눠 돌린다. 사용: npm run sim [-- five|eleven|match] [커리어 수] [방침]
import fs from 'node:fs';
import os from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { probe } from './probe-clutch.mjs';
import { probe11 } from './probe-eleven-clutch.mjs';
import { cpuGames } from './probe-eleven.mjs';
import { fiveMatches } from './probe-five-match.mjs';
import { newCareer } from '../core/career/flow.mjs';
import { autoRun } from '../core/career/auto.mjs';
import { FORM, loadEleven, loadPack } from '../tests/helpers.mjs';
import { powerOf } from '../core/play/cup.mjs';

const read = (f) => JSON.parse(fs.readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
export function careers(sport, from, n, policy) {
  const pack = sport === 'eleven' ? loadEleven() : loadPack(), P = pack.sport.positions.filter((p) => !p.hidden), out = [], keys = pack.lineLabels.slice(0, 3).map((l) => l[0]);
  for (let i = from; i < from + n; i++) {
    const pos = P[i % P.length], types = pack.sport.typesByPos[pos.id];
    const c = autoRun(newCareer(i * 104729 + 11, { ...FORM, pos: pos.id, h: pos.height, type: types[Math.floor(i / 5) % types.length] }, pack), pack, (x) => x.phase === 'done', policy);
    const pro = c.hist.filter((h) => h.pro), n1 = c.card.count, top = (k) => Math.max(...pro.map((h) => h.avg[k] * (sport === 'eleven' ? h.gp : 1)));
    out.push({ pos: pos.id, peak: c.peak, seasons: pro.length, titles: (n1.ring || 0) + (n1.title || 0), mvp: n1.mvp || 0, score: c.card.score, hall: c.card.hall, grade: c.card.grade, pick: c.pick, [keys[0]]: top(keys[0]), [keys[1]]: top(keys[1]), [keys[2]]: top(keys[2]), wins: pro.reduce((a, h) => a + h.w, 0) / pro.length, start: pro.findIndex((h) => h.min >= pack.sport.minutesByRank[0] * 0.77) + 1, traits: c.p.traits.length, seen: Math.max(0, ...Object.values(c.seen)), money: c.earn });
  }
  return out;
}
function strong(from, n) { // 전력 상위 다섯 팀과 하위 다섯 팀을 붙인다
  const pack = loadEleven(), order = pack.teams.map((t, i) => [i, powerOf(t, pack)]).sort((a, b) => b[1] - a[1]).map((x) => x[0]), hi = order.slice(0, 5), lo = order.slice(-5);
  return cpuGames(n, {}, from, (g) => [hi[g % 5], lo[(g >> 1) % 5]]);
}
const RUN = { careers: (a) => careers(...a), probe, probe11, cpu: (a) => cpuGames(a[1], {}, a[0]), strong: (a) => strong(...a), five: fiveMatches };
if (!isMainThread && workerData?.sim) { const [k, a] = workerData.sim; parentPort.postMessage(RUN[k](a)); }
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
const at = (l, q) => l[Math.min(l.length - 1, Math.floor((l.length * q) / 100))];
async function career(sport, N, policy) {
  const targets = read(sport === 'five' ? 'targets.json' : 'eleven/targets.json'), n = targets.matches, total = N || targets.careers, chunk = Math.ceil(total / 12), only = policy === 'career', kind = sport === 'five' ? 'probe' : 'probe11', mid = sport === 'five' ? 76 : 78;
  const alone = sport === 'five' ? ['three', 'drive', 'pass'] : ['shoot', 'run', 'pass'], list = only ? [] : [['novice', mid], ['normal', mid], ['expert', mid], ['normal', 60], ['normal', sport === 'five' ? 85 : 88], ...alone.map((o) => ['normal', mid, o])];
  // 축구 승부처는 무거워서 같은 조건을 셋으로 나눈다
  const cut = sport === 'five' ? 1 : 3, res = await spread([...Array.from({ length: 12 }, (_, i) => ['careers', [sport, i * chunk, chunk, only ? undefined : policy]]), ...list.flatMap(([skill, me, o]) => Array.from({ length: cut }, (_, k) => [kind, { skill, me, only: o, n: Math.ceil(n / cut), from: k * n }]))]);
  const cs = res.slice(0, 12).flat(), pr = res.slice(12), P = list.map((_, i) => pr.slice(i * cut, i * cut + cut)), win = (i) => (P[i] ? P[i].reduce((a, x) => a + x.win, 0) / cut : undefined), rate = (f) => cs.filter(f).length / cs.length;
  const peaks = cs.map((c) => c.peak).sort((x, y) => x - y), sc = cs.map((c) => c.score).sort((x, y) => x - y);
  const m = {
    'three.normal': P[1]?.[0].three, 'two.normal': P[1]?.[0].two, 'win.novice': win(0), 'win.normal': win(1), 'win.expert': win(2), mixedEdge: win(1) - Math.max(win(5), win(6), win(7)), ratingEffect: win(4) - win(3),
    'peak.median': at(peaks, 50), 'peak.95': rate((c) => c.peak >= 95), ring: rate((c) => c.titles > 0), hall: rate((c) => c.hall),
  };
  const { rows, fails } = judge(m, targets), l = cs.filter((c) => c.pos), avg = (k, x) => +(x.reduce((s, c) => s + c[k], 0) / x.length).toFixed(1);
  console.log(`\n${sport}: 커리어 ${cs.length}개, 승부처 조합마다 ${n}판`); console.table(rows);
  console.log('한 가지만', Object.fromEntries(alone.map((o, i) => [o, win(5 + i)])), '최고 종합 10/90%', at(peaks, 10), at(peaks, 90), '은퇴 점수 25/50/75/85/95%', [25, 50, 75, 85, 95].map((q) => at(sc, q)).join(' '));
  console.table(Object.fromEntries([...new Set(l.map((c) => c.pos))].map((p) => [p, Object.fromEntries(Object.keys(cs[0]).filter((k) => typeof cs[0][k] === 'number').map((k) => [k, avg(k, l.filter((c) => c.pos === p))]))])));
  const g = {}; cs.forEach((c) => { g[c.grade] = (g[c.grade] || 0) + 1; }); console.log(g);
  return fails.map((f) => `${sport} ${f}`);
}
async function match() {
  const G = 80, lv = ['easy', 'normal', 'hard'], four = [0, 1, 2, 3], res = await spread([...four.map((k) => ['cpu', [k * G, G]]), ...four.map((k) => ['strong', [k * G, G]]), ...lv.flatMap((level) => four.map((k) => ['probe11', { skill: 'normal', level, n: 60, from: k * 1000 }])), ...lv.flatMap((level) => four.map((k) => ['five', { skill: 'normal', level, n: 90, from: k * 1000 }]))]);
  const sum = (l, k) => l.reduce((a, x) => a + x[k], 0), cpu = res.slice(0, 4), st = res.slice(4, 8), e = (i) => sum(res.slice(8 + i * 4, 12 + i * 4), 'win') / 4, f = (i) => sum(res.slice(20 + i * 4, 24 + i * 4), 'win') / 4;
  const m = { 'cpu.goals': sum(cpu, 'goals') / (4 * G), 'cpu.conversion': sum(cpu, 'goals') / sum(cpu, 'shots'), 'cpu.pass': sum(cpu, 'ok') / sum(cpu, 'pass'), 'cpu.strong': sum(st, 'pts') / (4 * G), 'eleven.easy': e(0), 'eleven.normal': e(1), 'eleven.hard': e(2), 'five.easy': f(0), 'five.normal': f(1), 'five.hard': f(2), 'five.ppp': sum(res.slice(24, 28), 'ppp') / 4 };
  const { rows, fails } = judge(m, read('match-targets.json')); console.log(`\n일반 경기: 축구 컴퓨터끼리 ${4 * G}경기, 난이도마다 축구 240·농구 360경기`); console.table(rows); return fails;
}
if (isMainThread && process.argv[1] === fileURLToPath(import.meta.url)) {
  const [a, b, c] = process.argv.slice(2), one = ['five', 'eleven', 'match'].includes(a) ? a : null, N = Number(one ? b : a) || 0, policy = one ? c : b, fails = [];
  for (const k of one ? [one] : ['five', 'eleven', 'match']) fails.push(...(k === 'match' ? await match() : await career(k, N, policy)));
  if (fails.length) { console.error('목표 벗어남: ' + fails.join(', ')); process.exit(1); }
  console.log('모든 목표 통과');
}
