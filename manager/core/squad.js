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
  // 추천 시 등록/훈련 포지션과 피로를 함께 평가한다. 낯선 포지션은 주전 공백·피로 시만 허용한다.
  function slotScore(T, p, pos, rest = true) {
    const B = T.fatigue.bat, weight = T.defense.weight[pos], unknown = pos !== 'DH' && !P.familiar(p, pos);
    const fatigue = rest ? Math.max(0, p.fat - B.tired) * (B.coachRest ?? 1.4) + Math.max(0, p.fat - (B.coachSevereFrom ?? 72)) * (B.coachSevere ?? 3.5) + (p.pain ? (B.coachPain ?? 22) : 0) : 0;
    return batScore(T, p) - misfit(T, p, pos) * weight * T.defense.ovr + (pos==='DH'?0:((P.statProfile.value(p,'fieldRange')-70)*.035+(P.statProfile.value(p,'fieldReaction')-70)*.025)*weight)
      - (unknown ? T.defense.coachUnfamiliar ?? 70 : 0) - fatigue * (pos === 'DH' ? 0.5 : 1);
  }
  // 모든 배치 합을 최대화한다. 직사각형 Hungarian 배정, 입력 순서로 동률 해소.
  function assignField(T, bats, slots, rest) {
    const n = slots.length;
    if (!n || !bats.length) return {};
    const cols = bats.slice();
    while (cols.length < n) cols.push(null);
    const m = cols.length, cost = slots.map(q => cols.map(player => player ? -slotScore(T, player, q, rest) : 10000));
    const u = new Float64Array(n + 1), v = new Float64Array(m + 1), owner = new Int32Array(m + 1), way = new Int32Array(m + 1);
    for (let i = 1; i <= n; i++) {
      owner[0] = i;
      let j0 = 0;
      const min = new Float64Array(m + 1).fill(Infinity), used = new Uint8Array(m + 1);
      do {
        used[j0] = 1;
        const row = owner[j0];
        let delta = Infinity, j1 = 0;
        for (let j = 1; j <= m; j++) if (!used[j]) {
          const cur = cost[row - 1][j - 1] - u[row] - v[j];
          if (cur < min[j]) { min[j] = cur; way[j] = j0; }
          if (min[j] < delta) { delta = min[j]; j1 = j; }
        }
        for (let j = 0; j <= m; j++) {
          if (used[j]) { u[owner[j]] += delta; v[j] -= delta; }
          else min[j] -= delta;
        }
        j0 = j1;
      } while (owner[j0]);
      do { const j1 = way[j0]; owner[j0] = owner[j1]; j0 = j1; } while (j0);
    }
    const at = {};
    for (let j = 1; j <= m; j++) if (owner[j] && cols[j - 1]) at[slots[owner[j] - 1]] = cols[j - 1];
    return at;
  }
  function autoLine(T, bats, rest) {
    const order = ['C', 'SS', 'CF', '2B', '3B', 'RF', 'LF', '1B', 'DH'];
    const at = assignField(T, bats, order, rest);
    const byId = new Map(bats.map(p => [p.id, p]));
    return batOrder(T, order.filter(q => at[q]).map(q => ({ id: at[q].id, pos: q })), id => byId.get(id));
  }
  function batOrder(T, line, get) {
    const rows = line.map((x) => ({ x, e: eff(T, get(x.id)), s: batScore(T, get(x.id)) })).sort((a, b) => b.s - a.s);
    if (rows.length < 5) return rows.map((r) => r.x);
    const top = rows.slice(0, 6), lead = top.slice(1).sort((a, b) => b.e.contact * 0.6 + b.e.speed * 0.4 - a.e.contact * 0.6 - a.e.speed * 0.4)[0];
    const rest = rows.filter((r) => r !== lead), four = rest.slice(0, 3).sort((a, b) => b.e.power - a.e.power)[0], r2 = rest.filter((r) => r !== four);
    return [lead, r2[1], r2[0], four].concat(r2.slice(2)).map((r) => r.x);
  }
  // 사용자가 짠 타순에서 못 뛰는 자리만 채운다
  function patchLine(T, line, bats, rest) {
    const ok = new Map(bats.map((p) => [p.id, p])), used = new Set(), pos = new Set();
    const keep = (line || []).slice(0, 9).map((x) => { const good = x && ok.has(x.id) && !used.has(x.id) && P.POS.includes(x.pos) && !pos.has(x.pos); if (good) { used.add(x.id); pos.add(x.pos); } return good ? { id: x.id, pos: x.pos } : null; });
    while (keep.length < 9) keep.push(null);
    if (keep.every((x) => !x)) return autoLine(T, bats, rest);
    const free = P.POS.filter((q) => !pos.has(q)), gaps = [];
    keep.forEach((x, i) => {
      if (x || !free.length) return;
      const want = line && line[i] && free.includes(line[i].pos) ? line[i].pos : free[0];
      gaps.push({ i, pos: want }); free.splice(free.indexOf(want), 1);
    });
    const at = assignField(T, bats.filter(p => !used.has(p.id)), gaps.map(g => g.pos), rest);
    gaps.forEach(g => { if (at[g.pos]) keep[g.i] = { id: at[g.pos].id, pos: g.pos }; });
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
    P.pitchRestriction(T,p,p.inj);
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
    P.recoverPitch(p,n);
    if (p.inj) { p.inj.d -= n; if (p.inj.d <= 0) { delete p.inj; p.fat = 0; return true; } }
    return false;
  }
  function canEarly(T, p) { const E = T.injury.early; return !!p.inj && p.inj.d <= E.maxDays && p.inj.d <= Math.max(3, p.inj.m * E.share); }
  const pitchLimit = (T, p, sp) => { const L = T.limit[sp ? 'SP' : 'RP']; return L[0] + p.stamina * L[1]; };
  return { fit, ready, eff, batScore, armScore, slotScore, autoLine, batOrder, patchLine, autoStaff, pickActive, shortage, hazard, hurt, tire, recover, canEarly, pitchLimit, interp, FIELD };
});
