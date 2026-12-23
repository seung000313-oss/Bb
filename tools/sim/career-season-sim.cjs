#!/usr/bin/env node
'use strict';
/* 선수키우기 시즌 성적 측정: node tools/sim/career-season-sim.cjs
   빌드된 assets/career.js로 정규시즌 144경기를 통째로 돌려 내 선수와 리그(AI) 선수의 성적을 실제 KBO 범위(career-targets.json)와 비교한다.
   PATCH='engine.auto.foul=0.8' 상수만 바꿔 비교(쉼표로 여러 개)  SEEDS=8 유형별 시즌 수  SEED0=101 첫 시드  W=4 동시에 돌릴 프로세스 수  ONLY=B-109 한 유형만 */
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { spawn } = require('node:child_process');
const ROOT = path.resolve(__dirname, '..', '..');
const TARGETS = JSON.parse(fs.readFileSync(path.join(__dirname, 'career-targets.json'), 'utf8'));

function load() {
  // 화면은 쓰지 않으므로 아무것도 그리지 않는 대역 DOM이면 충분하다.
  const node = () => { const n = { children: [], style: {}, attrs: {}, className: '', value: '', textContent: '', get firstChild() { return this.children[0] || null; }, setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k] ?? null; }, removeAttribute(k) { delete this.attrs[k]; }, hasAttribute(k) { return k in this.attrs; },
    appendChild(c) { this.children.push(c); return c; }, removeChild(c) { this.children = this.children.filter((x) => x !== c); return c; }, querySelector: () => node(), querySelectorAll: () => [], addEventListener() {}, focus() {}, attachShadow: () => node() }; n.ownerDocument = doc; return n; };
  const doc = { createElement: node, createElementNS: node, querySelector: () => null, getElementById: () => null, addEventListener() {} };
  doc.body = node();
  const store = new Map();
  const ctx = { document: doc, navigator: {}, location: { protocol: 'file:' }, console: { log() {}, warn() {}, error() {} }, setTimeout: () => 0,
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) }, Date, Math, JSON, TextEncoder, Promise };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  let code = fs.readFileSync(process.env.CAREER_JS || path.join(ROOT, 'assets/career.js'), 'utf8');
  if (process.env.PATCH) code = code.replace(/^var DATA = (.+);$/m, (_, j) => {   // 빌드하지 않고 상수만 바꿔 비교: PATCH='engine.auto.foul=0.8,…'
    const d = JSON.parse(j);
    for (const kv of process.env.PATCH.split(',')) { const [k, v] = kv.split('='), ks = k.split('.'), last = ks.pop(); ks.reduce((o, x) => o[x], d.tuning)[last] = +v; }
    return 'var DATA = ' + JSON.stringify(d) + ';';
  });
  vm.runInContext(code, ctx);
  ctx.CareerReal.open();
  if (!ctx.CareerReal.flow) throw Error('선수키우기를 열지 못했습니다');
  return ctx;
}
function season(R, type, seed) {
  const F = R.flow, isP = type.role === 'P';
  const st = F.newCareer({ name: '측정', role: type.role, position: isP ? 'P' : 'CF', prole: type.prole || 'SP', number: 7, look: { skin: 0, hair: 0, hairColor: 0, beard: 0, eyes: 0 }, seed, quickMode: true });
  F.chooseType(st, st.player.recommendedType);
  while (st.stage === 'hs') F.quickSeason(st);
  F.runDraft(st); F.enterPro(st, 7);
  Object.assign(st.player.stats, type.stats); st.player.age = 27;
  Object.assign(st.status, { managerTrust: 100, clubTrust: 100, injury: null });
  if (isP) st.player.prole = type.prole || 'SP';
  st.season.evPos = []; st.season.playDone = true;   // 이벤트 없이 경기 결과만 잰다
  for (let n = 0; st.season.phase === 'regular'; n++) { if (n > 60) throw Error('시즌이 끝나지 않습니다'); F.step(st, 10, true); }
  const ranks = F.seasonRanks(st), team = ranks.bat.concat(ranks.pit).find((r) => r.id === 'me').team;
  return { ovr: F.ovr(st), team, line: R.adapter.seasonLine(), ranks, env: R.adapter.envTotals() };
}
const add = (o, r) => { for (const k in r) if (Number.isFinite(r[k])) o[k] = (o[k] || 0) + r[k]; return o; };
const rate = (b) => { const obp = (b.h + b.bb + b.hbp) / (b.ab + b.bb + b.hbp + b.sf), slg = (b.h + b.d2 + 2 * b.d3 + 3 * b.hr) / b.ab; return { avg: b.h / b.ab, obp, slg, ops: obp + slg, k: b.so / b.pa, bb: b.bb / b.pa, hrpa: b.hr / b.pa }; };
// 투수 분업과 도루: 구단별로 센 뒤 평균(내 팀은 따로 보도록 only로 고를 수 있다)
function staff(ranks, only) {
  const T = {}, sb = {}; ranks.pit.forEach((r) => (T[r.team] = T[r.team] || []).push(r.stats)); ranks.bat.forEach((r) => { sb[r.team] = (sb[r.team] || 0) + r.stats.sb; });
  const ids = Object.keys(T).filter((id) => !only || id === only), avg = (f) => ids.reduce((a, id) => a + f(T[id], id), 0) / ids.length;
  const ip = (i) => avg((v) => (v.map((x) => x.outs / 3).sort((a, b) => b - a)[i] || 0)), sum = (v, k) => v.reduce((a, x) => a + x[k], 0), top = (v, k) => Math.max(...v.map((x) => x[k]));
  return { sbTeam: avg((v, id) => sb[id]), ip1: ip(0), ip3: ip(2), ip5: ip(4), ip8: ip(7), ip11: ip(10), ip14: ip(13), pen40: avg((v) => v.filter((x) => x.g >= 40).length), gTop: avg((v) => top(v, 'g')), svTeam: avg((v) => sum(v, 'sv')), hldTeam: avg((v) => sum(v, 'hld')), hldTop: avg((v) => top(v, 'hld')) };
}
function league(ranks) {
  const bat = ranks.bat.filter((r) => r.id !== 'me').map((r) => r.stats), pit = ranks.pit.filter((r) => r.id !== 'me').map((r) => r.stats);
  const q = bat.filter((b) => b.pa >= 446), qp = pit.filter((p) => p.outs >= 432), max = (a, f) => Math.max(...a.map(f)), t = add({}, {}); bat.forEach((b) => add(t, b));
  const p = {}; pit.forEach((x) => add(p, x)); const r = rate(t), hr = q.map((b) => b.hr).sort((a, b) => b - a), av = q.map((b) => b.h / b.ab).sort((a, b) => b - a);
  return { avg: r.avg, ops: r.ops, hrpa: r.hrpa, kpct: r.k, bbpct: r.bb, era: p.er * 27 / p.outs, q: q.length, avgTop: av[0], avg10: av[9], hrTop: hr[0], hr10: hr[9], opsTop: max(q, (b) => rate(b).ops), rbiTop: max(q, (b) => b.rbi), sbTop: max(bat, (b) => b.sb), hTop: max(q, (b) => b.h),
    qp: qp.length, eraTop: Math.min(...qp.map((x) => x.er * 27 / x.outs)), soTop: max(pit, (x) => x.so), ...staff(ranks), wTop: max(pit, (x) => x.w), svTop: max(pit, (x) => x.sv), ipTop: max(pit, (x) => x.outs) / 3 };
}
// 내 팀 경기(상세 엔진) 전체의 평균
function own(env) { const r = rate(env.bat); return { avg: r.avg, ops: r.ops, hrpa: r.hrpa, kpct: r.k, bbpct: r.bb, era: env.pit.er * 27 / env.pit.outs }; }
function mine(type, x) {
  if (type.role === 'P') { const p = x.line.pit; return { ovr: x.ovr, g: p.g, ip: p.outs / 3, era: p.er * 27 / p.outs, so9: p.so * 27 / p.outs, bb9: p.bb * 27 / p.outs, hr9: p.hr * 27 / p.outs, so: p.so, w: p.w, sv: p.sv }; }
  const b = x.line.bat, r = rate(b); return { ovr: x.ovr, g: b.g, pa: b.pa, avg: r.avg, obp: r.obp, slg: r.slg, ops: r.ops, hr: b.hr, rbi: b.rbi, sb: b.sb, h: b.h, kpct: r.k, bbpct: r.bb };
}
function report(rows) {
  let bad = 0;
  const show = (title, list, goal) => {
    console.log('\n' + title);
    for (const k of Object.keys(list[0])) {
      const v = list.map((x) => x[k]).filter(Number.isFinite).sort((a, b) => a - b); if (!v.length) continue;
      const m = v.reduce((a, b) => a + b, 0) / v.length, f = (n) => Math.abs(n) < 2 ? n.toFixed(3) : n.toFixed(1), g = goal && goal[k], ok = !g || (m >= g[0] && m <= g[1]);
      if (!ok) bad++;
      if (g || !process.env.BRIEF) console.log('  ' + k.padEnd(7), '평균', f(m).padStart(7), ' 최소', f(v[0]).padStart(7), ' 최대', f(v[v.length - 1]).padStart(7), g ? '  목표 ' + f(g[0]) + '~' + f(g[1]) + (ok ? '  통과' : '  벗어남') : '');
    }
  };
  show('리그(AI 선수) · 시즌 ' + rows.length + '개', rows.map((r) => r.league), TARGETS.league);
  show('내 팀 경기(상세 엔진)', rows.map((r) => r.own), TARGETS.league);
  for (const id of Object.keys(TARGETS.me)) { const l = rows.filter((r) => r.id === id); if (l.length) show('내 선수 ' + id + ' ' + TARGETS.me[id].label + ' · 시즌 ' + l.length + '개', l.map((r) => r.mine), TARGETS.me[id].goal); }
  console.log('\n목표를 벗어난 지표 ' + bad + '개');
  return bad;
}
async function main() {
  const seeds = +(process.env.SEEDS || 8), W = +(process.env.W || 4), ids = Object.keys(TARGETS.me).filter((id) => !process.env.ONLY || process.env.ONLY.split(',').includes(id));
  const jobs = []; for (let s = 0; s < seeds; s++) ids.forEach((id) => jobs.push([id, +(process.env.SEED0 || 101) + s]));
  if (process.argv[2] === '--part') {
    const w = +process.argv[3], R = load().CareerReal, out = [];
    jobs.forEach(([id, seed], i) => { if (i % W === w) { const x = season(R, TARGETS.me[id], seed); out.push({ id, mine: mine(TARGETS.me[id], x), league: league(x.ranks), own: { ...own(x.env), ...staff(x.ranks, x.team) } }); } });
    process.stdout.write(JSON.stringify(out)); return;
  }
  const parts = await Promise.all(Array.from({ length: W }, (_, w) => new Promise((ok, no) => {
    const c = spawn(process.execPath, [__filename, '--part', w], { env: process.env, stdio: ['ignore', 'pipe', 'inherit'] }); let t = '';
    c.stdout.on('data', (d) => { t += d; }); c.on('close', (code) => code ? no(Error('측정 실패')) : ok(JSON.parse(t)));
  })));
  if (report(parts.flat())) process.exitCode = 1;
}
if (require.main === module) main().catch((e) => { console.error(e); process.exit(2); });
module.exports = { load, season, mine, league, TARGETS };
