// 공격권 한 번. 고정 간격으로 step을 부르면 같은 시드와 입력에서 항상 같은 결과가 나온다.
// 상태 s는 빠르게 돌리려고 제자리에서 바꾼다. 저장하지 않으며, 끝나면 s.out만 남긴다.
import { makeRng } from '../rng.mjs';
import { contestOf, hyp, flightAt, gradeOf, hoopDist, isThree, makeChance, makeFlight, meter, passAt, passTime, SKILL, zoneOf } from './shot.mjs';

export const DT = 1 / 60;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const near = (a, b) => hyp(a.x - b.x, a.y - b.y);
const actor = (id, team, spot, who) => ({
  id, team, x: spot[0], y: spot[1], vx: 0, vy: 0, dir: { x: 0, y: team ? 1 : -1 }, r: who.r, h: who.h || 198, name: who.name, no: who.no ?? 0, look: who.look, key: who.key ?? id,
  stun: 0, jump: -1, burst: 0, bx: 0, by: 0, cool: 0, stealCool: 0, trail: [],
});

/** side: 'off'면 내가 공격수 0번, 'def'면 내가 수비수 0번. off/def는 다섯 명씩. team이면 일반 경기라 패스를 받은 선수가 0번이 된다. */
export function createPlay({ side, scene, off, def, eff, clutch, seed, team = false, foeTiming = 1 }, T) {
  if (team) scene = { ...scene, off: scene.off.map((p) => [...p]), moves: (scene.moves || []).map((m) => ({ ...m })) };
  const s = {
    team, foeTiming, feed: null, cutT: 2.2,
    side, T, t: 0, clock: scene.clock ?? T.play.clock, phase: 'live', scene, rng: makeRng(seed), eff: eff || {}, clutch: !!clutch,
    off: off.map((w, i) => actor(i, 0, scene.off[i], w)), def: null, holder: 0, shot: null, pass: null, catchAt: 0, helper: -1, helpT: 0, deadT: 0,
    out: null, moves: 0, fakes: 0, events: [], ai: null, freeT: 0,
  };
  s.def = def.map((w, i) => {
    const o = s.off[i], g = i ? T.help.sag : T.move.gap + (scene.slack || 0), d = Math.max(0.1, near(o, { x: 0, y: T.court.hoopY }));
    return actor(i, 1, [o.x - (o.x * g) / d, o.y - ((o.y - T.court.hoopY) * g) / d], w);
  });
  if (side === 'def') s.ai = foePlan(s);
  return s;
}
export const me = (s) => (s.side === 'off' ? s.off[0] : s.def[0]);
const isMe = (s, a) => a === me(s);
const E = (s, a, k) => (isMe(s, a) ? s.eff[k] || 0 : 0);
const say = (s, type, extra) => s.events.push({ type, t: s.t, ...extra });
export const airborne = (a, T) => a.jump >= 0 && a.jump >= T.defend.upFrom && a.jump <= T.defend.upTo;
export const jumpHeight = (a, T) => (a.jump < 0 ? 0 : Math.max(0, 0.62 * Math.sin((Math.PI * a.jump) / T.defend.jump)));

function drive(a, mx, my, max, T, dt) {
  const m = hyp(mx, my), k = m > 1 ? 1 / m : 1;
  const tx = mx * k * max, ty = my * k * max, dx = tx - a.vx, dy = ty - a.vy, d = hyp(dx, dy), step = T.move.accel * dt;
  const f = d > step ? step / d : 1;
  a.vx += dx * f; a.vy += dy * f; a.x += a.vx * dt; a.y += a.vy * dt;
  a.x = clamp(a.x, -T.court.halfWidth + 0.3, T.court.halfWidth - 0.3); a.y = clamp(a.y, 0.4, T.court.length - 2);
  if (hyp(a.vx, a.vy) > 0.6) { const v = hyp(a.vx, a.vy); a.dir = { x: a.vx / v, y: a.vy / v }; }
}
const seek = (a, x, y, max, T, dt) => { const dx = x - a.x, dy = y - a.y, d = hyp(dx, dy), f = Math.min(1, d / 0.35) / Math.max(d, 1e-6); drive(a, dx * f, dy * f, max, T, dt); };
function bump(a, b, r) { // 공격수가 수비 몸을 뚫지 못하게 민다. 수비가 버틴다.
  const d = near(a, b);
  if (d >= r || d < 1e-6) return false;
  const k = (r - d) / d, dx = a.x - b.x, dy = a.y - b.y;
  a.x += dx * k * 0.75; a.y += dy * k * 0.75; b.x -= dx * k * 0.25; b.y -= dy * k * 0.25;
  return true;
}

/** 지금 던지면 어떻게 되는지. 화면 안내와 판정이 같은 값을 쓴다. */
export function outlook(s, a = s.off[s.holder]) {
  const T = s.T, zone = zoneOf(a, T), skill = a.r[SKILL[zone]];
  let contest = 0, by = null, dist = 99;
  for (const d of s.def) {
    const gap = near(a, d);
    if (gap < dist) dist = gap;
    // 림으로 가는 길 뒤쪽에 있는 수비는 방해하지 못한다
    const behind = hoopDist(d, T.court) > hoopDist(a, T.court) + 0.35 ? 0.45 : 1;
    const c = contestOf(gap, airborne(d, T), d.r.defense + (isMe(s, d) ? (s.eff.contest || 0) * 100 : 0), T) * behind;
    if (c > contest) { contest = c; by = d; }
  }
  return { zone, skill, contest: Math.min(1, contest), by, gap: dist, dist: hoopDist(a, T.court) };
}
/** 지금 올라가면 공을 놓는 순간 얼마나 막힐지. 봇과 '간격' 표시가 같이 쓴다. */
export function shotOutlook(s) {
  const T = s.T, a = s.off[0], o = outlook(s, a), wait = o.zone === 'rim' ? T.shot.idealRim : T.shot.ideal;
  let contest = 0;
  for (const d of s.def) {
    const g = near(a, d); if (g > 5) continue;
    const v = T.move.defBase + d.r.defense * T.move.defPer + d.r.speed * T.move.defPerSpeed, gap = Math.max(T.move.body, g - Math.max(0, wait - d.stun) * v * (d.id === 0 || s.helper === d.id ? 0.7 : 0));
    const up = d.jump < 0 ? d.stun < wait - 0.2 && gap < 1.7 : d.jump + wait < T.defend.upTo, behind = hoopDist(d, T.court) > hoopDist(a, T.court) + 0.35 ? 0.45 : 1;
    contest = Math.max(contest, contestOf(gap, up, d.r.defense, T) * behind);
  }
  return { ...o, contest };
}
/** 지금 i번에게 주면 공을 놓는 순간 수비가 얼마나 붙어 있을지. 봇과 '빈 동료' 표시가 같이 쓴다. */
export function passOutlook(s, i) {
  const T = s.T, a = s.off[0], b = s.off[i], o = outlook(s, b), len = near(a, b), fly = len / T.pass.speed;
  const d = s.def[i], v = T.move.defBase + d.r.defense * T.move.defPer + d.r.speed * T.move.defPerSpeed;
  const run = Math.max(0, fly - T.help.close + 0.08 + T.shot.idealCatch) * v * 0.8;
  const gap = Math.max(0.75, o.gap - run), contest = contestOf(gap, gap < 1.3, d.r.defense, T);
  let lane = 9;
  for (const e of s.def) { const k = clamp(((e.x - a.x) * (b.x - a.x) + (e.y - a.y) * (b.y - a.y)) / (len * len || 1), 0, 1); if (k > 0.12 && k < 0.97) lane = Math.min(lane, hyp(e.x - a.x - (b.x - a.x) * k, e.y - a.y - (b.y - a.y) * k)); }
  return { ...o, contest, lane, risky: lane < T.pass.steal, open: contest < 0.25 && lane >= T.pass.steal };
}
const effFor = (s, a, zone) => {
  if (!isMe(s, a)) return s.side === 'off' ? { any: -s.T.shot.mateNerve } : {}; // 승부처의 동료는 조금 떤다
  const e = { ...s.eff, any: (s.clutch ? s.eff.clutch || 0 : 0) + (zone !== 'rim' && s.moves > 0 ? s.eff.pullup || 0 : 0) };
  return e;
};

function startGather(s, a) {
  const o = outlook(s, a), m = meter(o.zone, o.skill, o.contest, effFor(s, a, o.zone), s.T);
  if (a.id && s.side === 'off') m.ideal = s.T.shot.idealCatch;
  s.phase = 'gather';
  s.shot = { by: a.id, t: 0, zone: o.zone, ...m, three: o.zone === 'three', speed: hyp(a.vx, a.vy), pump: false };
  say(s, 'gather', { zone: o.zone });
}
function release(s, err) {
  const T = s.T, a = s.off[s.shot.by], o = outlook(s, a), zone = s.shot.zone, eff = effFor(s, a, zone);
  const grade = gradeOf(err, s.shot.half, T), moving = clamp(s.shot.speed / 5, 0, 1) * (zone === 'rim' ? 0 : 1 - (eff.pullup ? 0.5 : 0));
  let p = makeChance({ zone, dist: o.dist, skill: a.r[SKILL[zone]], contest: o.contest, grade, moving, eff }, T);
  const S = T.shot, b = o.by;
  const pb = b && o.gap < S.blockRange && airborne(b, T) ? clamp(S.blockBase + (b.r.defense - a.r[SKILL[zone]]) * S.blockPer + (b.h - a.h) * 0.004 + E(s, b, 'block') - (eff.tough || 0) * 0.2, 0.02, 0.5) : 0;
  const blocked = s.rng.chance(pb), made = !blocked && s.rng.chance(p), pts = s.shot.three ? 3 : 2;
  Object.assign(s.shot, { grade, err, p, contest: o.contest, gap: o.gap, dist: o.dist, made, blocked, blocker: blocked ? b.id : -1, ft: 0 });
  const h0 = zone === 'rim' ? 2.5 : 2.35;
  s.shot.flight = blocked
    ? { from: { x: a.x, y: a.y, z: h0 }, to: { x: a.x, y: a.y, z: h0 }, T: 0.01, vz: 0, made: false, out: { x: s.rng.range(-3, 3), y: 4, z: 2 } }
    : makeFlight(a, h0, made, s.rng, T.court);
  s.shot.t = 0; s.phase = 'flight'; s.holder = -1; a.jump = Math.max(a.jump, 0);
  say(s, 'release', { grade }); if (blocked) say(s, 'block');
  s.result = { pts: made ? pts : 0, kind: blocked ? 'block' : made ? 'make' : 'miss', by: a.id, zone, three: s.shot.three, p, grade, contest: o.contest, gap: o.gap, assist: made && a.id !== 0 && s.side === 'off', early: err < 0, key: a.key, help: made && s.feed && s.feed.key !== a.key && s.t - s.feed.t < 4.5 ? s.feed.key : -1, stop: blocked ? b.key : -1 };
}
function finish(s, result) { s.out = result; s.phase = 'dead'; s.deadT = 0; say(s, 'end', { kind: result.kind }); }
const lost = (s, kind) => { s.holder = -1; finish(s, { pts: 0, kind, by: 0, key: s.off[0].key, help: -1, stop: kind === 'clock' ? -1 : s.def[kind === 'intercept' ? s.pass.thief : 0].key }); };

function crossover(s, a, mx) {
  const D = s.T.dribble, d = s.def[a.id], side = Math.abs(mx) > 0.25 ? Math.sign(mx) : d.x >= a.x ? -1 : 1;
  a.burst = D.time; a.bx = side; a.by = -0.35; a.cool = D.cool * (1 - E(s, a, 'quick'));
  say(s, 'cross', { by: a.id });
  if (near(a, d) < D.stripRange && s.rng.chance(clamp(D.stripBase + (d.r.defense - a.r.handle) * D.stripPer - E(s, a, 'secure'), 0.01, 0.2))) return lost(s, 'strip');
  if (near(a, d) < 2.4) {
    const fresh = D.repeat ** s.moves;
    d.stun = Math.max(d.stun, clamp((D.stunBase + (a.r.handle - d.r.defense) * D.stunPer + E(s, a, 'ankle')) * fresh + s.rng.normal(0, D.stunSd), 0, 0.95));
    if (d.stun > 0.55) say(s, 'ankle');
  }
  s.moves++;
}
/** 슛 버튼을 짧게 누르면 속임 동작. 수비가 속으면 혼자 뛰어오른다. */
function pumpFake(s) {
  const d = s.def[0], T = s.T;
  s.shot = null; s.phase = 'live'; say(s, 'fake');
  if (d.jump < 0 && d.stun <= 0 && near(s.off[0], d) < 2.3 && s.rng.chance(clamp(T.shot.fakeBite * 0.5 ** s.fakes + (75 - d.r.defense) * 0.004 + E(s, s.off[0], 'sell'), 0.05, 0.85))) { d.jump = 0; say(s, 'bite'); }
  s.fakes++;
}
function throwPass(s, i) {
  const T = s.T, a = s.off[0], b = s.off[i], P = T.pass;
  const pass = { from: { x: a.x, y: a.y }, to: { x: b.x, y: b.y }, speed: P.speed, i, t: 0, cut: -1 };
  const len = Math.max(0.5, near(a, b));
  for (const d of s.def) { // 길목에 선 수비가 있으면 끊길 수 있다
    const k = clamp(((d.x - a.x) * (b.x - a.x) + (d.y - a.y) * (b.y - a.y)) / (len * len), 0, 1), px = a.x + (b.x - a.x) * k, py = a.y + (b.y - a.y) * k;
    if (k > 0.12 && k < 0.97 && hyp(d.x - px, d.y - py) < P.steal && s.rng.chance(clamp(P.base + (d.r.defense - a.r.pass) * P.per - E(s, a, 'vision'), 0.05, 0.9) * (s.team ? P.team : 1))) { pass.cut = k; pass.thief = d.id; break; }
  }
  s.pass = pass; s.holder = -1; s.phase = 'pass'; s.feed = { key: a.key, t: s.t }; say(s, 'pass');
}

function foePlan(s) { // 상대 공격수의 성향. 시작할 때 정해 두고 상황에 맞춰 쓴다.
  const r = s.rng, h = s.off[0].r;
  const w = [h.three + 4, h.finish + 8, h.mid - 14], pick = r.next() * w.reduce((a, b) => a + Math.max(4, b - 40), 0);
  const want = pick < w[0] - 40 ? 'three' : pick < w[0] + w[1] - 80 ? 'rim' : 'mid';
  return { want, side: r.chance(0.5) ? 1 : -1, wait: r.range(0.5, 1.4), next: r.range(0.9, 1.8), err: r.normal(0, s.T.foe.timingSd * s.foeTiming), fakes: r.chance(s.T.foe.fakeRate) ? 1 : 0, fakeT: 0, look: s.team ? r.range(0.4, 1.2) : 0 };
}
/** 받은 선수를 0번 자리로 옮긴다. 맡은 수비도 함께 바뀌어, 판정은 늘 0번 대 0번이다. */
function handOver(s, i) {
  for (const l of [s.off, s.def]) { [l[0], l[i]] = [l[i], l[0]]; l[0].id = 0; l[i].id = i; }
  const O = s.scene.off; [O[0], O[i]] = [O[i], O[0]]; s.scene.moves = s.scene.moves.filter((m) => m.i !== i);
  Object.assign(s, { holder: 0, phase: 'live', pass: null, helper: -1, helpT: 0, moves: 0, fakes: 0 }); for (const p of [s.off[0], s.def[0]]) p.trail = []; s.off[0].cool = 0.15; if (s.side === 'def') { s.ai = foePlan(s); s.ai.wait *= 0.3; }
}
function cuts(s, dt) { // 공 없는 동료가 번갈아 골밑으로 뛰었다가 빈 자리로 돌아온다
  if ((s.cutT -= dt) > 0) return; s.cutT = s.rng.range(1.8, 3); const i = 1 + Math.floor(s.rng.next() * 4), [x, y] = s.scene.off[i];
  s.scene.moves.push({ i, t: s.t, x: s.rng.range(-1.6, 1.6), y: 3 }, { i, t: s.t + 1.5, x: x > 0 ? Math.max(3.4, x) : Math.min(-3.4, x), y });
}
/** 상대가 넘겨줄 동료를 찾는다. 나보다 확실히 좋은 기회일 때만 준다. */
function foePass(s, dt) {
  const A = s.ai, T = s.T; if (!s.team || s.phase !== 'live' || A.fakeT > 0 || (A.look -= dt) > 0) return 0; A.look = s.rng.range(0.4, 0.9);
  const val = (o) => makeChance({ zone: o.zone, dist: o.dist, skill: o.skill, contest: o.contest, grade: 'good' }, T) * (o.zone === 'three' ? 3 : 2), mine = val(shotOutlook(s)) + (s.clock < 4 ? -0.1 : 0.05); let best = 0, v = Math.max(mine, 0.82);
  for (let i = 1; i < 5; i++) { const o = passOutlook(s, i), q = val(o) * (o.risky ? 0.45 : 0.97) + s.rng.normal(0, 0.08); if (q > v) { v = q; best = i; } }
  return best || (s.rng.chance(0.34) && s.clock > 5 ? [1, 2, 3, 4].find((i) => !passOutlook(s, i).risky) || 0 : 0);
}
function foeInput(s, dt) {
  const T = s.T, a = s.off[0], A = s.ai, o = outlook(s, a), inp = { mx: 0, my: 0, shoot: false, move: false };
  if (s.phase === 'gather') { inp.shoot = s.shot.t < s.shot.ideal + A.err; return inp; }
  if (A.fakeT > 0) { A.fakeT -= dt; if (s.def[0].jump >= 0 && A.want !== 'rim') { A.want = 'rim'; A.fakeT = 0; A.side = s.def[0].x > a.x ? -1 : 1; } return inp; } // 속으면 바로 파고든다
  if ((A.wait -= dt) > 0) { inp.mx = A.side * 0.25; return inp; }
  if ((A.next -= dt) <= 0) { A.next = s.rng.range(0.8, 1.7); if (s.rng.chance(0.6)) { A.side = -A.side; inp.move = a.cool <= 0; } }
  const d = s.def[0], past = hoopDist(a, T.court) < hoopDist(d, T.court) - 0.2, hurry = s.clock < T.foe.patience;
  if (A.want === 'three') { inp.mx = A.side; inp.my = isThree(a, T.court) && o.dist > 7.6 ? -0.2 : 0.55; } else {
    const tx = -a.x, ty = T.court.hoopY - a.y, l = hyp(tx, ty) || 1;
    inp.mx = tx / l + (past ? 0 : A.side * 0.8); inp.my = ty / l;
  }
  const to = foePass(s, dt); if (to) return { mx: 0, my: 0, pass: to };
  const good = A.want === o.zone || (A.want === 'three' && o.zone === 'three') || (past && o.zone === 'rim');
  if ((good && (o.contest < 0.42 || o.zone === 'rim')) || (hurry && o.contest < 0.7) || s.clock < 1.3) {
    if (A.fakes > 0 && s.clock > 2.5 && o.gap < 2.2) { A.fakes--; A.fakeT = T.foe.fake; A.wait = 0; say(s, 'fake'); return { mx: 0, my: 0 }; }
    inp.shoot = true;
  }
  return inp;
}

function onBall(s, dt) { // 컴퓨터 수비수가 내 앞을 막는다. 반응 시간만큼 늦게 따라온다.
  const T = s.T, M = T.move, a = s.off[0], d = s.def[0], C = T.court;
  a.trail.push(a.x, a.y); if (a.trail.length > 80) a.trail.splice(0, 2);
  const lag = Math.round(clamp(M.lagSlow - d.r.defense * M.lagPer, 0.08, 0.4) / DT) * 2, i = Math.max(0, a.trail.length - 2 - lag);
  const px = a.trail[i], py = a.trail[i + 1], dh = Math.max(0.3, hyp(px, py - C.hoopY));
  const tight = clamp((a.r.three - 70) * 0.012, -0.2, 0.3), gap = Math.min(dh * 0.6, dh > 8.2 ? M.gap + 0.5 : M.gap - tight);
  let max = M.defBase + d.r.defense * M.defPer + d.r.speed * M.defPerSpeed;
  if (d.jump >= 0) max = 0.6;
  if (d.stun > 0) max *= 0.12;
  if (s.phase === 'gather' && d.jump < 0 && d.stun <= 0 && s.shot.t > T.defend.react * (1.6 - d.r.defense / 100) && near(a, d) < 2.2) { d.jump = 0; say(s, 'jump', { by: 'foe' }); }
  seek(d, px - (px * gap) / dh, py - ((py - C.hoopY) * gap) / dh, max, T, dt);
}
function offBall(s, dt) {
  const T = s.T, C = T.court, h = s.off[0], H = T.help;
  const beaten = s.holder === 0 && hoopDist(h, C) < H.from && (hoopDist(h, C) < hoopDist(s.def[0], C) + H.beat || s.def[0].stun > 0.1);
  if (!beaten) { s.helpT = 0; if (s.holder === 0 && hoopDist(h, C) > H.from + 0.6) s.helper = -1; }
  else if ((s.helpT += dt) > (s.side === 'def' ? H.mateDelay : H.delay) && s.helper < 0) {
    let best = 99; for (const d of s.def.slice(1)) { const v = near(d, { x: h.x * 0.4, y: C.hoopY + 0.6 }); if (v < best) { best = v; s.helper = d.id; } }
    say(s, 'help', { id: s.helper });
  }
  for (let i = 1; i < 5; i++) {
    const a = s.off[i], d = s.def[i], max = T.move.defBase + d.r.defense * T.move.defPer + d.r.speed * T.move.defPerSpeed;
    const go = s.scene.moves?.filter((m) => m.i === i && s.t >= m.t).at(-1);
    if (s.pass?.i !== i && !(s.phase === 'gather' && s.shot.by === i)) seek(a, go ? go.x : s.scene.off[i][0], go ? go.y : s.scene.off[i][1], 4.4, T, dt);
    const target = (s.pass?.i === i && s.pass.t > H.close) || s.holder === i || s.shot?.by === i;
    let tx, ty;
    if (target) { const l = Math.max(0.3, hoopDist(a, C)); tx = a.x - (a.x * 0.75) / l; ty = a.y - ((a.y - C.hoopY) * 0.75) / l; if (s.phase === 'gather' && d.jump < 0 && near(a, d) < 1.6 && s.shot.t > 0.3) d.jump = 0; }
    else if (s.helper === i) { tx = h.x * 0.55; ty = C.hoopY + Math.max(0.5, (h.y - C.hoopY) * 0.55); if (s.phase === 'gather' && s.shot.by === 0 && s.shot.t > 0.2 && d.jump < 0 && near(h, d) < 1.7) d.jump = 0; }
    else { const l = Math.max(0.5, hoopDist(a, C)), k = Math.min(0.45, H.sag / l); tx = a.x * (1 - k) + (h.x - a.x) * 0.06; ty = a.y + (C.hoopY - a.y) * k; }
    seek(d, tx, ty, d.jump >= 0 ? 0.6 : target ? max * 1.05 : max * 0.9, T, dt);
  }
}

/** inp: {mx,my 이동 -1~1, shoot 누르고 있음, move 개인기, pass 동료 번호, jump, steal} */
export function step(s, inp, dt = DT) {
  const T = s.T, M = T.move, a = s.off[0], d = s.def[0];
  s.t += dt; s.events.length = 0;
  for (const p of [...s.off, ...s.def]) { p.stun = Math.max(0, p.stun - dt); p.cool = Math.max(0, p.cool - dt); p.stealCool = Math.max(0, p.stealCool - dt); if (p.jump >= 0 && (p.jump += dt) > T.defend.jump) p.jump = -1; }
  if (s.phase === 'dead') { s.deadT += dt; return s; }
  if (s.phase === 'flight') {
    s.shot.t += dt;
    for (const p of s.def) seek(p, p.x * 0.8, p.y * 0.9 + 0.2, 1.4, T, dt);
    if (s.shot.t >= s.shot.flight.T) { say(s, s.shot.made ? 'make' : 'miss'); finish(s, s.result); }
    return s;
  }
  s.clock = Math.max(0, s.clock - dt);
  const ball = s.side === 'off' ? inp : foeInput(s, dt), guard = s.side === 'def' ? inp : null;
  if (guard) { // 내 수비: 가로채기를 슛보다 먼저 판정한다
    const D = T.defend;
    if (guard.jump && d.jump < 0 && d.stun <= 0) { d.jump = 0; say(s, 'jump', { by: 'me' }); }
    if (guard.steal && d.stealCool <= 0 && d.jump < 0 && d.stun <= 0) {
      d.stealCool = D.stealCool; say(s, 'reach');
      const p = D.stealBase + (d.r.defense - a.r.handle) * D.stealPer + (a.burst > 0 ? D.stealMove : 0) + E(s, d, 'steal');
      if (s.holder === 0 && near(a, d) < D.stealRange && s.phase === 'live' && s.rng.chance(clamp(p, 0.03, 0.6))) { lost(s, 'steal'); return s; }
      d.stun = D.stealStun;
    }
  }
  if (s.holder === 0) {
    const max = (M.base + a.r.speed * M.perSpeed) * (1 + E(s, a, 'burst'));
    if (s.phase === 'gather') {
      if (s.shot.zone === 'rim') { const l = Math.max(0.2, hoopDist(a, T.court)); if (l > 0.75) seek(a, (a.x / l) * 0.6, T.court.hoopY + ((a.y - T.court.hoopY) / l) * 0.6, 2.6, T, dt); } else drive(a, 0, 0, 0, T, dt);
    } else if (a.burst > 0) { a.burst -= dt; drive(a, a.bx * T.dribble.burst, a.by * T.dribble.burst + ball.my * 0.4, max * T.dribble.burst, T, dt); } else drive(a, ball.mx || 0, ball.my || 0, max, T, dt);
    if (s.phase === 'live') {
      if (ball.move && a.cool <= 0) { crossover(s, a, ball.mx || 0); if (s.phase === 'dead') return s; }
      if (ball.pass >= 1 && ball.pass <= 4) throwPass(s, ball.pass); else if (ball.shoot) startGather(s, a);
    }
  }
  if (guard) {
    const l = Math.max(0.3, hoopDist(a, T.court)), g = Math.min(M.gap, l * 0.6), tx = a.x - (a.x * g) / l, ty = a.y - ((a.y - T.court.hoopY) * g) / l;
    const max = (M.defBase + d.r.defense * M.defPer + d.r.speed * M.defPerSpeed) * (d.jump >= 0 ? 0.12 : d.stun > 0 ? 0.15 : 1) * (1 + (s.eff.lateral || 0));
    const dx = tx - d.x, dy = ty - d.y, q = Math.max(1, hyp(dx, dy) / 0.6), k = T.defend.assist;
    drive(d, (inp.mx || 0) + (dx / q) * k, (inp.my || 0) + (dy / q) * k, max, T, dt);
  } else onBall(s, dt);
  if (s.team) cuts(s, dt);
  offBall(s, dt);
  if (s.phase !== 'gather' || s.shot.zone === 'rim') { for (const p of s.def) bump(a, p, M.body); }
  for (let i = 1; i < 5; i++) bump(d, s.off[i], 0.6);
  if (s.phase === 'pass') {
    s.pass.t += dt; const T1 = passTime(s.pass);
    if (s.pass.cut >= 0 && s.pass.t >= T1 * s.pass.cut) { lost(s, 'intercept'); return s; }
    if (s.pass.t >= T1 && s.team) { handOver(s, s.pass.i); say(s, 'catch'); } else if (s.pass.t >= T1) { s.holder = s.pass.i; s.phase = 'caught'; s.catchAt = s.t; say(s, 'catch'); }
  } else if (s.phase === 'caught' && s.t - s.catchAt >= 0.08) {
    startGather(s, s.off[s.holder]); s.shot.auto = clamp(s.rng.normal(0, 0.05), -0.14, 0.14);
  } else if (s.phase === 'gather') {
    s.shot.t += dt;
    const mine = s.shot.by === 0 && s.side === 'off';
    if (mine && !inp.shoot && s.shot.t < T.shot.fakeUnder) { pumpFake(s); return s; }
    const held = mine ? inp.shoot : s.shot.by === 0 ? ball.shoot : s.shot.t < s.shot.ideal + s.shot.auto;
    if (!held || s.shot.t >= s.shot.end) release(s, s.shot.t - s.shot.ideal);
  }
  if (s.clock <= 0 && ['live', 'pass', 'caught', 'gather'].includes(s.phase)) lost(s, 'clock');
  return s;
}

/** 공의 위치. 화면과 판정이 같이 쓴다. */
export function ballPos(s) {
  if (s.shot?.flight) { const f = s.shot.flight, t = s.phase === 'dead' ? f.T + s.deadT : s.shot.t; return flightAt(f, Math.max(0, t)); }
  if (s.phase === 'pass') return passAt(s.pass, s.pass.t);
  if (s.out && s.pass?.cut >= 0) { const q = s.def[s.pass.thief]; return { x: q.x, y: q.y, z: 1.2 }; }
  if (s.out && s.holder < 0) { const q = s.out.kind === 'clock' ? s.off[0] : s.def[0]; return { x: q.x + 0.3, y: q.y, z: 1 }; }
  const a = s.off[Math.max(0, s.holder)], side = a.bx || 1;
  if (s.phase === 'gather') { const k = clamp(s.shot.t / s.shot.ideal, 0, 1); return { x: a.x + 0.16 * (1 - k), y: a.y - 0.2, z: 1.1 + k * 1.3 }; }
  if (s.ai?.fakeT > 0) { const k = Math.sin((Math.PI * s.ai.fakeT) / s.T.foe.fake); return { x: a.x + 0.1, y: a.y - 0.2, z: 1.1 + k * 0.55 }; }
  if (s.phase === 'caught') return { x: a.x, y: a.y - 0.2, z: 1.2 };
  return { x: a.x + side * 0.42, y: a.y - 0.18, z: 0.14 + Math.abs(Math.cos(s.t * 7.5)) * 0.85 };
}
