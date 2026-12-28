/* 감독모드 core — 선수 능력·가치·연봉·성장·신인 생성. DOM·실명 참조 없음, 숫자는 모두 tuning에서 읽는다. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.ManagerCore = root.ManagerCore || {}; root.ManagerCore.players = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const POS = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH'];
  const FIELD = POS.slice(0, 8);
  function interp(pts, x) {
    if (x <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [a, b] = pts[i - 1], [c, d] = pts[i]; return b + (d - b) * (x - a) / (c - a); }
    return pts[pts.length - 1][1];
  }
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h ^ h >>> 15) >>> 0) / 4294967296; };

  function ovr(T, p) {
    const O = T.ovr;
    if (!p.isP) return O.B[0] * p.contact + O.B[1] * p.power + O.B[2] * p.speed;
    const v = clamp((p.velo - O.veloLo) / (O.veloHi - O.veloLo), 0, 1) * 79 + 20;
    return interp(O.pCurve, O.P[0] * p.control + O.P[1] * p.stuff + O.P[2] * v);
  }
  // 수비 자리와 맞지 않는 정도(0 = 제자리, 4 = 처음 서는 자리)
  // 실제 기록 기반 다중 포지션. 출전 경험은 없던 자리의 수비 페널티를 줄인다.
  // 50이닝은 숙련 기준(게임 내 설정), 포지션 사용 자격 제한은 아니다.
  const familiar = (p, pos) => p.pos === pos || (!p.isP && FIELD.includes(pos) && ((Array.isArray(p.positions) && p.positions.includes(pos)) || (Array.isArray(p.trainedPositions) && p.trainedPositions.includes(pos))));
  function misfit(T, p, pos) {
    if (pos === 'DH' || p.pos === pos) return 0;
    const f = T.fit[p.pos], defaultPenalty = f && f[pos] !== undefined ? f[pos] : pos === 'C' ? T.fit.otherC : T.fit.other;
    if (!familiar(p, pos)) return defaultPenalty;
    const outs = p.fieldGames && p.fieldGames[pos] && p.fieldGames[pos].outs;
    const games = p.fieldGames && p.fieldGames[pos] && p.fieldGames[pos].games;
    const experience = Number.isFinite(outs) ? outs >= 150 ? 0.15 : outs >= 30 ? 0.6 : 1.35 : Number.isFinite(games) ? games >= 20 ? 0.4 : games >= 5 ? 0.85 : 1.35 : (p.trainedPositions || []).includes(pos) ? 0.7 : 0.85;
    return Math.min(defaultPenalty, experience);
  }
  const isStar = (T, p) => ovr(T, p) >= 70;

  // 시장에서 한 해에 받을 금액. 자유계약 전(보류권) 선수는 control 배율.
  function market(T, p, year) {
    const o = ovr(T, p), up = Math.max(0, p.pot - o) * (p.age <= 25 ? 0.12 : 0);
    const age = p.age <= 32 ? 1 : clamp(1 - (p.age - 32) * 0.07, 0.4, 1);
    return round(T, interp(T.money.curve, o + up) * age);
  }
  function round(T, v) { return Math.max(T.money.min, Math.round(v / 100) * 100); }
  const service = (p) => Math.max(0, p.age - (p.isP ? 20 : 21));
  const freeAgent = (T, p) => service(p) >= T.money.controlYears;
  function yearly(T, p) {   // 보류권 선수의 재계약 금액: 시장가의 절반에서 연차가 쌓일수록 시장가로
    const k = freeAgent(T, p) ? 1 : clamp(T.money.control + service(p) / T.money.controlYears * 0.35, 0.4, 0.9);
    return round(T, market(T, p) * k);
  }
  const maxYears = (T, p) => T.money.years.find((r) => p.age <= r[0])[1];

  // 트레이드 가치: 종합 능력, 나이와 잠재력, 계약의 이득
  function value(T, p) {
    const V = T.value, o = ovr(T, p), w = interp(V.potWeight, p.age), eff = o * (1 - w) + Math.max(o, p.pot) * w;
    let v = Math.pow(Math.max(0, eff - V.base), V.pow) * V.scale * interp(V.age, p.age);
    v += clamp((market(T, p) - p.sal) * Math.max(1, Math.min(3, p.yr)) * V.surplus, -v * 0.6 - 3, v * 0.6 + 2);
    if (p.inj && p.inj.d > 30) v *= V.injured;
    return Math.max(0.2, v);
  }
  // 여러 명을 묶으면 뒤쪽 선수의 가치는 덜 쳐 준다(보통 선수 셋으로 스타 한 명을 데려올 수 없게)
  function bundle(T, vals) { return vals.slice().sort((a, b) => b - a).reduce((s, v, i) => s + v * (T.value.bundle[i] || 0), 0); }

  function shift(T, p, d) {   // 종합 능력이 d만큼 움직이도록 세부 능력치를 옮긴다
    if (p.isP) {
      const o = ovr(T, p), q = Object.assign({}, p, { control: p.control + 2, stuff: p.stuff + 2 }), per = Math.max(0.35, (ovr(T, q) - o) / 2), k = d / per;
      p.control = clamp(Math.round(p.control + k), 20, 99); p.stuff = clamp(Math.round(p.stuff + k), 20, 99);
      p.velo = clamp(Math.round((p.velo + d * 0.12) * 10) / 10, 120, 163);
    } else {
      p.contact = clamp(Math.round(p.contact + d * 1.05), 20, 99); p.power = clamp(Math.round(p.power + d * 1.05), 20, 99);
      p.speed = clamp(Math.round(p.speed + (d < 0 ? d * 1.1 : d * 0.3)), 20, 99);
    }
  }
  // 시즌 끝 성장·노쇠. played는 0(출전 없음)~1(주전)
  function grow(T, rng, p, played) {
    const G = T.growth, o = ovr(T, p), gap = Math.max(0, p.pot - o);
    const up = gap * interp(G.rate, p.age) * (1 - G.play + 2 * G.play * played), d = up - interp(G.drop, p.age) + rng.normal(0, G.sd);
    shift(T, p, d); p.age++;
    if (p.age >= 27) p.pot = Math.max(Math.round(ovr(T, p)), Math.round(p.pot - 1.5));
    return ovr(T, p) - o;
  }
  function retires(T, rng, p) {
    const pr = interp(T.growth.retire, p.age) * (ovr(T, p) >= 66 ? 0.35 : 1);
    return p.age >= 34 && (rng.chance(pr) || ovr(T, p) < T.growth.retireOvr) || p.age >= 44;
  }
  function rookie(T, rng, id, used) {
    const D = T.draft, N = T.names, isP = rng.chance(0.52), college = rng.chance(D.college);
    let name = '';
    for (let i = 0; i < 40 && (!name || used.has(name)); i++) name = rng.pick(N.last) + rng.pick(N.a) + rng.pick(N.b);
    used.add(name);
    const p = { id, name, club: '', isP, hand: rng.chance(isP ? 0.28 : 0.42) ? 'L' : 'R', age: college ? 23 : 19, sal: T.money.min, yr: 3, lv: 2, fat: 0 };
    const target = clamp(rng.normal(D.ovr[0], D.ovr[1]) + (college ? 4 : 0), 32, 62);
    if (isP) {
      Object.assign(p, { role: rng.chance(0.6) ? 'SP' : 'RP', pos: 'P', control: 55, stuff: 55, velo: clamp(Math.round(rng.normal(144, 4)), 134, 157), stamina: 50 });
      p.stamina = p.role === 'SP' ? 80 : 45;
      p.ars = ['ff', 'sl'].concat(rng.chance(0.6) ? [rng.pick(['ch', 'cu', 'fk', 'fc'])] : []);
      const w = Math.round(rng.normal(0, 6)); p.control += w; p.stuff -= w;
    } else {
      p.pos = rng.pick(['C', '1B', '2B', '3B', 'SS', 'SS', 'LF', 'CF', 'CF', 'RF', '2B']);
      const w = Math.round(rng.normal(0, 7));
      Object.assign(p, { contact: 45 + w, power: 45 - w, speed: clamp(Math.round(rng.normal({ C: 38, '1B': 40, SS: 62, CF: 68, '2B': 58 }[p.pos] || 52, 9)), 25, 92) });
    }
    for (let i = 0; i < 4; i++) shift(T, p, target - ovr(T, p));
    p.pot = Math.round(clamp(rng.normal(D.pot[0], D.pot[1]), ovr(T, p) + 2, D.potMax));
    return p;
  }
  return { POS, FIELD, clamp, interp, hash, ovr, misfit, familiar, isStar, market, yearly, freeAgent, service, maxYears, value, bundle, round, grow, retires, rookie, shift };
});
