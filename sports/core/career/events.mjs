// 이벤트: 조건에 맞는 것을 고르고 선택 결과를 적용한다. 내용은 data/events.json에만 있다.
import { clamp, grow, overall, round1, typeOf } from './player.mjs';

const STATUS = ['coach', 'fame', 'chem', 'cond'];
export function allowed(e, c, pack) {
  const w = e.when || {};
  if (e.sport && e.sport !== pack.id) return false;
  if (w.stage && w.stage !== c.stage) return false;
  if ((w.minAge && c.p.age < w.minAge) || (w.maxAge && c.p.age > w.maxAge)) return false;
  if ((w.minPro && c.pro < w.minPro) || (w.minOvr && overall(c.p.st, c.p.pos, pack) < w.minOvr)) return false;
  for (const k of STATUS) { if (w[`${k}Min`] != null && c.s[k] < w[`${k}Min`]) return false; if (w[`${k}Max`] != null && c.s[k] > w[`${k}Max`]) return false; }
  return !(w.losing && c.season.w >= c.season.l) && !(w.winning && c.season.w <= c.season.l);
}
// A single career may see any narrative at most five times; old saves keep prior counts.
export const CAREER_EVENT_REPEAT_LIMIT = 5;
export function pickEvent(c, pack, rng) {
  const list = pack.events.filter((e) => allowed(e, c, pack) && !c.season.used.includes(e.id) && (c.seen[e.id] || 0) < CAREER_EVENT_REPEAT_LIMIT);
  const w = list.map((e) => (e.weight || 1) / (1 + (c.seen[e.id] || 0) * 2.5) ** 1.5);
  let r = rng.next() * w.reduce((a, b) => a + b, 0), i = 0;
  while (i < list.length - 1 && (r -= w[i]) > 0) i++;
  return list[i]?.id ?? null;
}
const groupStats = (key, c, pack) => {
  const g = pack.sport.groups.find((x) => x.id === key); if (g) return g.stats;
  const w = pack.sport.positions.find((p) => p.id === c.p.pos).w, t = typeOf(pack, c.p.type).grow;
  if (key === 'main') return Object.keys(t).sort((a, b) => t[b] - t[a]).slice(0, 2);
  return Object.keys(w).filter((k) => w[k] >= 0.07).sort((a, b) => c.p.st[a] - c.p.st[b]).slice(0, 2); // weak
};
/** 선택의 성공 확률. 화면에도 같은 값을 보여 준다. */
export function oddsOf(choice, c) {
  if (choice.p == null) return 1;
  return clamp(choice.p + (choice.by ? (c.s[choice.by] - 50) * 0.004 : 0), 0.05, 0.95);
}
export function applyEffect(c, eff, pack) {
  const out = [];
  for (const k of STATUS) if (eff[k]) { const v = clamp(c.s[k] + eff[k], 0, 100); if (v !== c.s[k]) out.push([k, round1(v - c.s[k])]); c.s[k] = v; }
  if (eff.grow) {
    const before = c.p.st, ks = groupStats(eff.grow[0], c, pack);
    c.p = grow(c.p, eff.grow[1], Object.fromEntries(ks.map((k) => [k, 1])), pack);
    for (const k of ks) if (c.p.st[k] !== before[k]) out.push([k, round1(c.p.st[k] - before[k])]);
  }
  if (eff.out) { c.season.out += eff.out; out.push(['out', -eff.out]); }
  return out;
}
export function choose(c, i, pack, rng) {
  const e = pack.events.find((x) => x.id === c.card.id), ch = e?.choices[i];
  if (!ch) return false;
  const good = ch.p == null || rng.chance(oddsOf(ch, c)), r = good ? ch.ok : ch.no;
  c.card = { ...c.card, pick: i, good, text: r.text, delta: applyEffect(c, r.eff || {}, pack) };
  return true;
}
