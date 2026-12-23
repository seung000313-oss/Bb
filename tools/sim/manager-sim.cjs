#!/usr/bin/env node
'use strict';
/* 감독모드 밸런스 측정: node tools/sim/manager-sim.cjs
   목표와 근거는 manager-targets.json. SEEDS=4 시즌 시드 수, YEARS=5 이어 돌릴 시즌 수, PAIRS=10 관리 비교 짝 수, SEED0=1, ONLY=season|years|manage
   PATCH='fatigue.bat.loss=0.2,clutch=1' 처럼 숫자만 바꿔 비교한다(career. 로 시작하면 타석 엔진 숫자). 목표를 벗어나면 종료 코드 1. */
const load = require('./manager-load.cjs'), TG = require('./manager-targets.json');
const E = process.env, N = +E.SEEDS || 4, YEARS = +E.YEARS || 5, PAIRS = +E.PAIRS || 10, S0 = +E.SEED0 || 1;
const patch = E.PATCH && ((t, c) => E.PATCH.split(',').forEach((kv) => { const [k, v] = kv.split('='), ks = k.split('.'), root = ks[0] === 'career' ? (ks.shift(), c) : t, last = ks.pop(); ks.reduce((o, x) => o[x], root)[last] = JSON.parse(v); }));
const { api: A, data } = load(patch), mean = (a) => a.reduce((s, v) => s + v, 0) / a.length, sum = (l, k) => l.reduce((s, x) => s + (x[k] || 0), 0);
let bad = 0;
function report(title, group, rows) {
  console.log('\n' + title);
  for (const [k, [lo, hi]] of Object.entries(TG[group])) { const v = rows[k], ok = v >= lo && v <= hi; if (!ok) bad++; console.log(`${ok ? '통과' : '벗어남'}  ${k.padEnd(9)} ${v.toFixed(3).padStart(8)}  목표 ${lo}~${hi}`); }
}
function open(w) { if (w.phase === 'draft') A.draftAuto(w); while (w.fa.d < A.T.fa.days) A.coachMarket(w); A.coachMarket(w); const why = A.openSeason(w); if (why) throw Error('개막 실패: ' + why); }
function season(w, each) { while (w.phase === 'season') { if (each) each(w); A.playDay(w); } }
function measure(w, hurt) {
  const P = Object.values(w.players), b = P.filter((p) => p.b).map((p) => p.b), q = P.filter((p) => p.q).map((p) => p.q), t = A.table(w), top = (k) => A.leaders(w, k, 1)[0].v, B = {}, Q = {};
  ['pa', 'ab', 'h', 'd2', 'd3', 'hr', 'bb', 'hbp', 'sf', 'so', 'sb'].forEach((k) => { B[k] = sum(b, k); }); ['er', 'outs'].forEach((k) => { Q[k] = sum(q, k); });
  return { avg: A.AVG(B), ops: A.OPS(B), era: Q.er * 27 / Q.outs, kpct: B.so / B.pa, bbpct: B.bb / B.pa, hrpa: B.hr / B.pa, sbTeam: B.sb / 10, top: t[0].pct, bottom: t[9].pct, avgTop: top('avg'), hrTop: top('hr'), eraTop: top('era'), ipTop: top('ip'), svTop: top('sv'), wTop: top('w'), soTop: top('so'), gTop: Math.max(...q.map((x) => x.g || 0)), injury: hurt / 10 };
}
function counted(w) { let n = 0; const seen = new Map(); season(w, (x) => Object.values(x.players).forEach((p) => { if (p.inj && p.inj.m >= 10 && seen.get(p.id) !== p.inj) { if (p.club) n++; seen.set(p.id, p.inj); } })); return n; }
// 수비 자리까지 본 전력. 자리를 무시하고 능력만 모으면 포수 자리에 1루수가 서게 되어 약해진다
function quality(w) { const l = A.list(w, w.me).filter((p) => !p.inj || p.inj.d < 40), bat = A.S.autoLine(A.T, l.filter((p) => !p.isP), false), best = (f, n) => mean(l.filter(f).map(A.ovr).sort((a, b) => b - a).slice(0, n)); return 0.5 * mean(bat.map((x) => A.S.slotScore(A.T, w.players[x.id], x.pos))) + 0.32 * best((p) => p.isP && p.role === 'SP', 5) + 0.18 * best((p) => p.isP && p.role !== 'SP', 6); }
function greedyOf() {
  // 욕심 봇: 종합 능력이 오르는 1대1·2대1 교환을 거절당할 때까지 되풀이한다
  function greedy(w) { let done = 0; for (const c of A.ids) { if (c === w.me) continue; for (let k = 0; k < 2; k++) { const before = quality(w); let best = null; const mine = A.list(w, w.me), their = A.list(w, c); for (const y of their.sort((a, b) => A.ovr(b) - A.ovr(a)).slice(0, 16)) for (const x of mine) { if (A.ovr(y) <= A.ovr(x)) continue; const give = [x.id]; let v = A.tradeValue(w, c, give, [y.id]); if (v.in < v.out && v.in > v.out * 0.6) { const z = mine.find((m) => m !== x && A.ovr(m) < 54 && ((r) => r.in >= r.out)(A.tradeValue(w, c, [x.id, m.id], [y.id]))); if (z) { give.push(z.id); v = { in: 1, out: 1 }; } } if (v.in < v.out || A.tradeCheck(w, c, give, [y.id])) continue; x.club = c; y.club = w.me; const g = quality(w) - before; x.club = w.me; y.club = c; if (g > (best ? best.g : 0.05)) best = { g, give, get: [y.id] }; } if (!best || !A.propose(w, c, best.give, best.get).ok) break; done++; } } return done; }
  return greedy;
}
const greedy = greedyOf();
const JOBS = {
  season(i) { const w = A.create(A.ids[i % 10], S0 + i); open(w); const h = counted(w); return measure(w, h); },
  years(i) {
    const act = (w) => Object.values(w.players).filter((p) => p.club).map(A.ovr), w = A.create(A.ids[(i * 3) % 10], S0 + 100 + i), o0 = mean(act(w)), champs = [], fa = [], sp = [];
    for (let y = 0; y < YEARS; y++) { open(w); season(w); const p = A.table(w).map((x) => x.pct), m = mean(p); sp.push(Math.sqrt(mean(p.map((x) => (x - m) ** 2)))); while (w.phase === 'post') A.playDay(w); champs.push(w.champs.at(-1).c); if (w.trust < 20) w.trust = 50; A.closeYear(w); A.draftAuto(w); fa.push(A.pool(w).filter((x) => x.fa).length); }
    open(w); const pay = A.ids.map((c) => A.payroll(w, c) / 1e4);
    return { fa: mean(fa), ovrShift: mean(act(w)) - o0, payMin: Math.min(...pay), payMax: Math.max(...pay), spread: mean(sp), saveKB: Buffer.byteLength(JSON.stringify(w)) / 1024, note: '우승 ' + champs.map((c) => data.clubs.find((x) => x.id === c).short).join(' ') + ' · 연봉 ' + pay.map(Math.round).join(' ') + ' · 종합 85 이상 ' + act(w).filter((o) => o >= 85).length + ' · 인원 ' + A.ids.map((c) => A.list(w, c).length).join(' ') };
  },
  manage(i) {
    const me = A.ids[i % 10], seed = S0 + 200 + i, run = (bot) => { const w = A.create(me, seed); if (bot === 'greedy') greedy(w); open(w); if (bot === 'plain') w.auto.line = false; season(w, bot === 'greedy' ? (x) => { if (A.canTrade(x) && x.day % 10 === 0) greedy(x); } : null); const k = w.clubs[me], r = Math.pow(k.rs, 1.83); return 144 * r / (r + Math.pow(k.ra, 1.83)); };   // 승수는 운에 크게 흔들려 득실점으로 셈한 기대 승수를 쓴다
    const base = run(); return { plain: base - run('plain'), greedy: run('greedy') - base };
  }
};
const { Worker, isMainThread, parentPort } = require('node:worker_threads');
if (!isMainThread) parentPort.on('message', ([kind, i]) => parentPort.postMessage([kind, i, JOBS[kind](i)]));
else {
  const count = { season: N, years: Math.max(1, N >> 1), manage: PAIRS }, title = { season: '한 시즌', years: YEARS + '시즌 연속', manage: '관리 효과' }, kinds = Object.keys(JOBS).filter((k) => !E.ONLY || E.ONLY === k), out = {};
  const queue = kinds.slice().reverse().flatMap((k) => Array.from({ length: count[k] }, (_, i) => [k, i])); let left = queue.length; kinds.forEach((k) => { out[k] = []; });
  for (let n = 0; n < Math.min(+E.W || require('node:os').availableParallelism(), queue.length); n++) {
    const wk = new Worker(__filename), next = () => { if (queue.length) wk.postMessage(queue.pop()); else wk.terminate(); };
    wk.on('error', (e) => { console.error(e); process.exit(2); });
    wk.on('message', ([k, i, r]) => { out[k][i] = r; next(); if (--left) return; for (const g of kinds) { const m = {}; Object.keys(TG[g]).forEach((x) => { m[x] = mean(out[g].map((r) => r[x])); }); report(`${title[g]} (${count[g]}개 평균)`, g, m); out[g].forEach((r) => r.note && console.log(r.note)); if (g === 'manage') console.log('짝별 plain', out[g].map((r) => r.plain.toFixed(1)).join(' '), '/ greedy', out[g].map((r) => r.greedy.toFixed(1)).join(' ')); } console.log(bad ? `\n목표를 벗어난 지표 ${bad}개` : '\n모든 지표가 목표 안에 있음'); process.exit(bad ? 1 : 0); }); next();
  }
}
