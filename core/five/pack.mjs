// 농구 종목 묶음. 공용 육성 규칙(core/career)이 요구하는 것을 모두 여기서 채운다.
import { makeRng } from '../rng.mjs';
import { effects } from '../career/player.mjs';
import { leagueNow, myOvr, yearOf } from '../career/season.mjs';
import { seedOf } from '../career/league.mjs';
import { autoClutch, boxOf, cleanClutch, commit, createClutch, verdict } from './clutch.mjs';
import { cleanGame } from './game.mjs';
import { guardOf, LINE, lineOf, valueOf } from './line.mjs';

export function fivePack({ tuning, league, moments, traits, names, career, events }) {
  const data = { tuning, moments };
  const pack = {
    id: 'five', name: '시그니처 파이브', sport: tuning, career, events: events.filter((e) => !e.sport || e.sport === 'five'), traits, names, data, teams: league.teams, amTeams: names.schools,
    lineLabels: LINE, noise: tuning.line.noise, line: (st, ovr, min, h) => lineOf(st, ovr, min, h, tuning), value: valueOf, guard: guardOf,
    milestones: [['pts', 20000, 10], ['reb', 10000, 6], ['ast', 8000, 6], ['tpm', 2500, 5]],
    rookieBar: 17, amBase: 74, amLevel: (c) => 42 + (c.p.age - 16) * 6,
    match: { clean: (v) => cleanGame(v, pack) },
    clutch: {
      star: (b) => b.pts + b.ast * 2 >= 7, boxKeys: ['pts', 'ast', 'stops', 'fgm', 'fga', 'tpm', 'tpa', 'tov'], box: boxOf, commit, clean: (v) => cleanClutch(v, data), verdict: (g) => verdict(g, tuning.play),
      create(rng, playoff) {
        const of = (side) => { const l = moments.scenes.filter((s) => s.side === side).map((s) => s.id); for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
        const o = of('off'), d = of('def');
        return createClutch({ seed: rng.next() * 2 ** 32, diff: moments.diffs[Math.floor(rng.next() * moments.diffs.length)], playoff, scenes: o.flatMap((id, i) => [id, d[i % d.length]]) });
      },
      auto: (c) => autoClutch(c.card.game, squadOf(c, pack), data, 'normal'),
    },
  };
  return pack;
}
const idx = (pack, pos) => pack.sport.positions.findIndex((p) => p.id === pos);
/** 아마추어 동료와 상대. 나이에 맞는 수준으로 만든다. */
function school(c, pack, n, tag) {
  const r = makeRng(seedOf(c.seed, c.p.age, n, tag)), base = pack.amLevel(c);
  return pack.sport.positions.map((p, i) => ({
    name: pack.names.kr[Math.floor(r.next() * pack.names.kr.length)], pos: p.id, h: p.height - 6 + Math.round(r.normal(0, 3)), no: 4 + ((i * 7 + Math.floor(r.next() * 5)) % 50),
    st: Object.fromEntries(pack.sport.stats.map(({ id }) => [id, Math.max(30, base + (p.w[id] * 8 - 1) * 4 + r.normal(0, 4))])), ovr: base + r.normal(0, 4),
  }));
}
const five = (roster) => { const o = []; for (const p of roster) if (!o.some((q) => q.pos === p.pos)) o.push(p); for (const p of roster) if (o.length < 5 && !o.includes(p)) o.push(p); return o.slice(0, 5); };
/** 승부처에 설 열 명. 0번끼리 맞붙는다. */
export function squadOf(c, pack) {
  const am = c.stage === 'am', opp = c.card.opp, seat = (p) => ({ r: p.st, h: p.h, name: p.name, no: p.no });
  const by = (a, b) => idx(pack, a.pos) - idx(pack, b.pos), top = (l) => [...l].sort((a, b) => b.ovr - a.ovr);
  const ours = am ? school(c, pack, c.amTeam, 1) : top(leagueNow(c, pack)[c.team].roster), theirs = am ? school(c, pack, opp, 2) : top(leagueNow(c, pack)[opp].roster);
  const mates = five([{ pos: c.p.pos, me: true }, ...ours]).filter((p) => !p.me).sort(by).slice(0, 4);
  const foes = five(theirs).sort(by), mine = idx(pack, c.p.pos), star = [...foes].sort((a, b) => b.ovr - a.ovr).find((p) => Math.abs(idx(pack, p.pos) - mine) <= 1) || foes[0];
  return { me: { r: c.p.st, h: c.p.h, name: c.p.name, no: c.p.no, look: c.p.look }, mates: mates.map(seat), foes: [star, ...foes.filter((p) => p !== star)].map(seat), eff: effects(c.p, pack), ovr: myOvr(c, pack), year: yearOf(c) };
}
