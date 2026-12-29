// 드래프트, 계약, 특성 후보, 은퇴 평가
import { clamp, round1 } from './player.mjs';
import { leagueNow, myOvr } from './season.mjs';
import { strength } from './league.mjs';
import { bonusTerms } from './assets.mjs';

export function payFor(ovr, pack) { const P = pack.career.pay; return round1(clamp(P.min + clamp((ovr - P.from) / P.span, 0, 1) ** P.pow * P.max, P.min, P.max)); }

/** 드래프트가 없는 종목: 실력이 좋을수록 강한 구단이 계약을 제안한다. */
function signOf(c, pack, rng, score) {
  const D = pack.career.draft, P = pack.career.pay, k = clamp((score - D.from) / (D.to - D.from), 0, 1), order = [...leagueNow(c, pack)].sort((a, b) => a.power - b.power);
  return { pick: null, team: order[Math.min(order.length - 1, Math.floor(k * (order.length - 6) + rng.next() * 6))].i, years: D.years, pay: round1(P.rookieMin + (P.rookieTop - P.rookieMin) * k ** 2) };
}
export function draftOf(c, pack, rng, perf) {
  const D = pack.career.draft, score = myOvr(c, pack) + (perf - 0.5) * 2 * D.perf + c.s.fame * D.fame + rng.normal(0, D.sd);
  if (D.mode === 'sign') return signOf(c, pack, rng, score);
  const pick = Math.max(1, Math.round(1 + (D.top - score) * D.perPoint));
  const order = leagueNow(c, pack).map((t) => [t.i, t.power + rng.normal(0, 0.8)]).sort((a, b) => a[1] - b[1]).map((x) => x[0]);
  const P = pack.career.pay, in1 = pick <= D.picks, slot = (Math.min(pick, D.picks) - 1) / (D.picks - 1);
  const team = in1 ? order[(pick - 1) % order.length] : order[Math.floor(rng.next() * 8)];
  return { pick: in1 ? pick : null, team, years: in1 ? (pick <= 30 ? 4 : 2) : 1, pay: in1 ? round1(P.rookieMin + (P.rookieTop - P.rookieMin) * (1 - slot) ** 2) : P.rookieMin };
}

export function offersOf(c, pack, rng) {
  const o = myOvr(c, pack), base = payFor(o, pack), lg = leagueNow(c, pack), long = c.p.age < 29 ? 4 : c.p.age < 32 ? 3 : 1;
  const others = lg.filter((t) => t.i !== c.team), pick = (list) => list[Math.floor(rng.next() * list.length)];
  const sorted = [...others].sort((a, b) => b.power - a.power), strong = pick(sorted.slice(0, 8)), weak = pick(sorted.slice(14));
  const make = (team, k, years, note) => {
    const rank = lg[team].roster.filter((p) => p.ovr > o).length;
    return { team, pay: round1(Math.max(pack.career.pay.min, base * k)), years, note, rank: rank + 1, power: round1(strength(lg[team].roster, pack, o)) };
  };
  const out = [];
  if (c.s.coach >= 30) out.push(make(c.team, 0.95 + c.s.coach * 0.002, long, '남는다'));
  out.push(make(strong.i, 0.8, Math.max(1, long - 1), '우승에 도전한다'), make(weak.i, 1.18, long, '팀의 중심이 된다'));
  return out.map(o => ({...o, ...bonusTerms(o.pay, pack)}));
}

const fits = (t, p) => (!t.types || t.types.includes(p.type)) && (!t.pos || t.pos.includes(p.pos));
export function traitChoices(c, pack, rng, sig) {
  const pool = pack.traits.filter((t) => !!t.sig === sig && !c.p.traits.includes(t.id) && c.p.sig !== t.id), out = [];
  const w = pool.map((t) => (fits(t, c.p) ? 3 : t.types || t.pos ? 0.6 : 1.5));
  while (out.length < pack.career.traits.offer && out.length < pool.length) {
    let r = rng.next() * w.reduce((a, b) => a + b, 0), i = 0;
    while (i < w.length - 1 && (r -= w[i]) > 0) i++;
    if (w[i] > 0) { out.push(pool[i].id); w[i] = 0; } else { const j = w.findIndex((x) => x > 0); if (j < 0) break; out.push(pool[j].id); w[j] = 0; }
  }
  return out;
}

export function legacyOf(c, pack) {
  const L = pack.career.legacy, count = {}; let score = 0;
  for (const h of c.hist) for (const a of h.aw) { count[a.id] = (count[a.id] || 0) + 1; score += L[a.id] || 0; }
  const pro = c.hist.filter((h) => h.pro), tot = {};
  for (const [k] of pack.lineLabels) tot[k] = Math.round(pro.reduce((s, h) => s + h.avg[k] * h.gp, 0));
  const gp = pro.reduce((s, h) => s + h.gp, 0);
  score += pack.milestones.reduce((s, [k, n, v]) => s + Math.min(v * 2, (tot[k] / n) * v), 0);
  score = Math.round(score);
  const g = L.grades.find(([n]) => score >= n);
  return { score, grade: g[1], text: g[2], hall: score >= L.hall, count, tot, gp, seasons: pro.length, peak: c.peak };
}
