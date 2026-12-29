/* 감독모드 core — 타순·로테이션·불펜 편성, 피로, 부상. DOM·실명 참조 없음. */
(function (root, factory) {
  'use strict';
  const api = factory(typeof module === 'object' && module.exports ? require('./players.js') : root.ManagerCore.players);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ManagerCore.squad = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (P) {
  'use strict';
  const { clamp, interp, ovr, misfit, FIELD } = P;
  const fit = (p) => !p.inj && !(p.role === undefined && p.isP);
  const ready = (p) => !p.inj && !p.foreignReturnDay && p.lv === 1;

  // 오늘 실제로 낼 수 있는 능력: 피로와 조기 복귀를 뺀 값
  function eff(T, p) {
    const F = T.fatigue, e = p.soft ? T.injury.early.loss : 0;
    if (p.isP) { const k = Math.max(0, p.fat - F.pit.free) * F.pit.loss + e; return { control: Math.max(15, p.control - k), stuff: Math.max(15, p.stuff - k), velo: p.velo - k * 0.08 }; }
    const k = Math.max(0, p.fat - F.bat.free) * F.bat.loss + e;
    return { contact: Math.max(15, p.contact - k), power: Math.max(15, p.power - k), speed: Math.max(20, p.speed - k * 0.7) };
  }
  const batScore = (T, p) => { const e = eff(T, p); return 0.46 * e.contact + 0.44 * e.power + 0.1 * e.speed; };
  const armScore = (T, p) => { const e = eff(T, p); return 0.5 * e.control + 0.5 * e.stuff; };
  const slotScore = (T, p, pos) => batScore(T, p) - misfit(T, p, pos) * T.defense.weight[pos] * T.defense.ovr;

  // bats에서 9명을 골라 수비 자리와 타순을 정한다. rest=true면 지친 선수와 통증이 있는 선수를 쉬게 한다.
  function autoLine(T, bats, rest) {
    const score = new Map();
    const base = (p) => (rest ? Math.max(0, p.fat - T.fatigue.bat.tired) * 0.45 + (p.pain ? 14 : 0) : 0);
    bats.forEach((p) => { const t = base(p); score.set(p.id, Object.fromEntries(P.POS.map((q) => [q, slotScore(T, p, q) - t * (q === 'DH' ? 0.5 : 1)]))); });
    const order = ['C', 'SS', 'CF', '2B', '3B', 'RF', 'LF', '1B', 'DH'], left = bats.slice(), at = {};
    order.forEach((q) => {
      let bi = -1; left.forEach((p, i) => { if (bi < 0 || score.get(p.id)[q] > score.get(left[bi].id)[q]) bi = i; });
      if (bi >= 0) at[q] = left.splice(bi, 1)[0];
    });
    for (let go = true, n = 0; go && n < 12; n++) {   // 자리 바꾸기와 벤치 교체로 합이 늘지 않을 때까지
      go = false;
      for (const a of order) {
        if (!at[a]) continue;
        for (const b of order) { if (a === b || !at[b]) continue; const x = score.get(at[a].id), y = score.get(at[b].id); if (x[b] + y[a] > x[a] + y[b] + 1e-6) { [at[a], at[b]] = [at[b], at[a]]; go = true; } }
        for (let i = 0; i < left.length; i++) if (score.get(left[i].id)[a] > score.get(at[a].id)[a] + 1e-6) { [at[a], left[i]] = [left[i], at[a]]; go = true; }
      }
    }
    return batOrder(T, order.filter((q) => at[q]).map((q) => ({ id: at[q].id, pos: q })), (id) => bats.find((p) => p.id === id));
  }
  function batOrder(T, line, get) {
    const rows = line.map((x) => ({ x, p: get(x.id), s: batScore(T, get(x.id)) })).sort((a, b) => b.s - a.s);
    if (rows.length < 5) return rows.map((r) => r.x);
    const top = rows.slice(0, 6), lead = top.slice(1).sort((a, b) => b.p.contact * 0.6 + b.p.speed * 0.4 - a.p.contact * 0.6 - a.p.speed * 0.4)[0];
    const rest = rows.filter((r) => r !== lead), four = rest.slice(0, 3).sort((a, b) => b.p.power - a.p.power)[0], r2 = rest.filter((r) => r !== four);
    return [lead, r2[1], r2[0], four].concat(r2.slice(2)).map((r) => r.x);
  }
  // 사용자가 짠 타순에서 못 뛰는 자리만 채운다
  function patchLine(T, line, bats, rest) {
    const ok = new Map(bats.map((p) => [p.id, p])), used = new Set(), pos = new Set();
    const keep = (line || []).slice(0, 9).map((x) => { const good = x && ok.has(x.id) && !used.has(x.id) && P.POS.includes(x.pos) && !pos.has(x.pos); if (good) { used.add(x.id); pos.add(x.pos); } return good ? { id: x.id, pos: x.pos } : null; });
    while (keep.length < 9) keep.push(null);
    if (keep.every((x) => !x)) return autoLine(T, bats, rest);
    const free = P.POS.filter((q) => !pos.has(q));
    keep.forEach((x, i) => {
      if (x) return;
      const want = line && line[i] && free.includes(line[i].pos) ? line[i].pos : free[0], pool = bats.filter((p) => !used.has(p.id));
      if (!pool.length) return;
      const p = pool.sort((a, b) => slotScore(T, b, want) - slotScore(T, a, want))[0];
      keep[i] = { id: p.id, pos: want }; used.add(p.id); free.splice(free.indexOf(want), 1);
    });
    return keep.filter(Boolean);
  }
  function autoStaff(T, arms) {
    const by = arms.slice().sort((a, b) => P.ovr(T, b) - P.ovr(T, a)), sp = by.filter((p) => p.role === 'SP');
    const rot = sp.slice(0, 5); by.filter((p) => p.role !== 'SP').sort((a, b) => b.stamina - a.stamina || P.ovr(T, b) - P.ovr(T, a)).forEach((p) => { if (rot.length < 5) rot.push(p); });
    const pen = by.filter((p) => !rot.includes(p)).sort((a, b) => (a.role === 'SP') - (b.role === 'SP'));
    return { rot: rot.map((p) => p.id), cl: pen[0] ? pen[0].id : null, su: pen.slice(1, 3).map((p) => p.id) };
  }
  // 1군 30명 고르기: 선발 6, 불펜 7, 야수 17(포수 2명 이상)
  function pickActive(T, all) {
    const ok = all.filter((p) => !p.inj && !p.foreignReturnDay && !(p.lock > 0 && p.lv === 2)), by = (a, b) => ovr(T, b) - ovr(T, a), out = new Set(), add = (l, n) => l.slice().sort(by).filter((p) => !out.has(p)).slice(0, n).forEach((p) => out.add(p));
    const R = T.roster, arms = ok.filter((p) => p.isP), bats = ok.filter((p) => !p.isP);
    add(arms.filter((p) => p.role === 'SP'), 6); add(arms.filter((p) => p.role !== 'SP'), R.arms - 6); add(arms, Math.max(0, R.arms - out.size));
    const n = R.active - out.size;
    add(bats.filter((p) => P.familiar(p, 'C')), 2); add(bats.filter((p) => ['SS', '2B', '3B'].some((pos) => P.familiar(p, pos))), 5); add(bats.filter((p) => ['CF', 'LF', 'RF'].some((pos) => P.familiar(p, pos))), 4);
    add(bats, Math.max(0, R.active - R.arms - (out.size - (R.active - n))));
    return out;
  }
  // 자리를 못 채우는 상태를 검사한다(이적·2군 이동 전에 확인)
  function shortage(T, all) {
    const ok = all.filter((p) => !p.inj), R = T.roster;
    if (all.length < R.min) return '보유 선수가 ' + R.min + '명보다 적어져요';
    if (ok.filter((p) => p.isP).length < R.minArms) return '던질 수 있는 투수가 ' + R.minArms + '명보다 적어져요';
    if (ok.filter((p) => !p.isP).length < R.minBats) return '뛸 수 있는 야수가 ' + R.minBats + '명보다 적어져요';
    if (!ok.some((p) => P.familiar(p, 'C'))) return '뛸 수 있는 포수가 없어져요';
    return '';
  }

  // ---- 피로와 부상 ----
  function hazard(T, p, sp) {
    const I = T.injury;
    return (p.isP ? (sp ? I.sp : I.pit) : I.bat) * (1 + Math.pow(p.fat / 60, 2) * I.fat) * (1 + Math.max(0, p.age - I.ageFrom) * I.age) * (p.pain ? I.painMul : 1) * (p.soft ? I.earlyMul : 1);
  }
  function hurt(T, rng, p) {
    const I = T.injury, k = I.kinds.filter((x) => x.t === 'A' || x.t === (p.isP ? 'P' : 'B')), x = k[rng.weighted(k.map((y) => y.w))];
    const d = rng.int(x.d[0], x.d[1]);
    p.inj = { n: x.n, d, m: d }; p.pain = 0; p.soft = 0; p.lv = 2; p.lock = 0;
    if (d >= I.scar) P.shift(T, p, -rng.int(1, 3));
    return p.inj;
  }
  function tire(T, p, pos, pc, sp) {
    const F = T.fatigue, old = Math.max(0, p.age - F.bat.ageFrom);
    const add = p.isP ? (sp ? pc * F.pit.spPer : F.pit.rpBase + pc * F.pit.rpPer) : (F.bat.play[pos] || 0) + (pos === 'DH' ? 0 : old * F.bat.age);
    p.fat = clamp(Math.round((p.fat + add) * 10) / 10, 0, 100);
  }
  // 경기 뒤 하루가 지난다. off=휴식일
  function recover(T, p, off, days) {
    const F = T.fatigue, n = days || 1;
    for (let i = 0; i < n; i++) p.fat = Math.max(0, Math.round((p.isP ? p.fat - F.pit.rest : p.fat - F.bat.rest - p.fat * F.bat.restPct - (off ? F.bat.dayOff : 0)) * 10) / 10);
    if (p.pain) p.pain = Math.max(0, p.pain - n);
    if (p.lock) p.lock = Math.max(0, p.lock - n);
    if (p.soft) p.soft = Math.max(0, p.soft - n);
    if (p.inj) { p.inj.d -= n; if (p.inj.d <= 0) { delete p.inj; p.fat = 0; return true; } }
    return false;
  }
  function canEarly(T, p) { const E = T.injury.early; return !!p.inj && p.inj.d <= E.maxDays && p.inj.d <= Math.max(3, p.inj.m * E.share); }
  const pitchLimit = (T, p, sp) => { const L = T.limit[sp ? 'SP' : 'RP']; return L[0] + p.stamina * L[1]; };
  return { fit, ready, eff, batScore, armScore, slotScore, autoLine, batOrder, patchLine, autoStaff, pickActive, shortage, hazard, hurt, tire, recover, canEarly, pitchLimit, interp, FIELD };
});
