// 축구 종목 묶음. 공용 육성 규칙(core/career)이 요구하는 것을 모두 여기서 채운다.
import {keeperRatings} from './keeper.mjs';
import { makeRng } from '../rng.mjs';
import { overlay } from '../career/pack.mjs';
import { effects } from '../career/player.mjs';
import { leagueNow, myOvr, yearOf } from '../career/season.mjs';
import { seedOf } from '../career/league.mjs';
import { autoClutch, boxOf, cleanClutch, commit, createClutch, roleScenes, backgroundDiff, verdict } from './clutch.mjs';
import { cleanGame } from './game.mjs';
import { guardOf, LINE, lineOf, valueOf } from './line.mjs';
import { SLOT_POS } from './pitch.mjs';

export function elevenPack({ tuning, league, moments, traits, names, career, own, events }) {
  const data = { tuning, moments };
  const pack = {
    id: 'eleven', name: '시그니처 일레븐', sport: tuning, career: overlay(career, own), events: events.filter((e) => !e.sport || e.sport === 'eleven'), traits, names, data, teams: league.teams, amTeams: names.schools, digits: 3,
    ringLabel: '챔피언스 우승', finalMvp: '결승 MVP', fmvpWins: 2,
    lineLabels: LINE, noise: tuning.line.noise, line: (st, ovr, min, h, pos) => lineOf(st, ovr, min, pos, tuning), value: valueOf, guard: guardOf,
    milestones: [['goal', 250, 14], ['assist', 150, 10], ['win', 900, 16], ['key', 1100, 8]],
    rookieBar: 14, amBase: 78, amLevel: (c) => 42 + (c.p.age - 16) * 6,
    match: { clean: (v) => cleanGame(v, pack) },
    clutch: {
      star: (b) => b.goal + b.assist + (b.win >= 2 ? 1 : 0) >= 1, boxKeys: ['goal', 'assist', 'shots', 'stops', 'win'], box: boxOf, commit, clean: (v) => cleanClutch(v, data), verdict: (g) => verdict(g, tuning.play),
      create(rng, playoff, position) {
        if(position){const seed=(rng.next()*2**32)>>>0,plan=roleScenes(position,seed,data);return createClutch({seed,diff:pick(rng,playoff?moments.cupDiffs:moments.diffs)+backgroundDiff(plan.sides,seed,tuning.play),playoff,...plan});}
        const of = (side) => { const l = moments.scenes.filter((s) => s.side === side).map((s) => s.id); for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
        const o = of('off'), d = of('def');
        return createClutch({ seed: rng.next() * 2 ** 32, diff: pick(rng, playoff ? moments.cupDiffs : moments.diffs), playoff, scenes: o.flatMap((id, i) => [id, d[i % d.length]]) });
      },
      auto: (c) => autoClutch(c.card.game, squadOf(c, pack), data, 'normal'),
    },
  };
  return pack;
}
const pick = (rng, l) => l[Math.floor(rng.next() * l.length)];
/** 자리마다 그 자리에서 가장 좋은 선수를 세운다. 없으면 남은 선수 중 종합이 높은 선수가 선다. */
function lineup(roster) {
  const used = new Set(), out = [];
  for (let i = 0; i < 11; i++) {
    const free = roster.filter((p) => !used.has(p.id)), P = SLOT_POS[i], same = free.filter((p) => p.pos === P), l = same.length ? same : free.filter((p) => p.pos !== 'GK' || P === 'GK'), rating=p=>P==='GK'?Object.values(keeperRatings(p.st,p.gk)).reduce((a,b)=>a+b,0)/4:p.ovr,best=l.reduce((a,b)=>rating(b)>rating(a)?b:a); used.add(best.id); out.push(best);
  } return out;
}
function school(c, pack, n, tag) { // 아마추어 동료와 상대. 나이에 맞는 수준으로 만든다.
  const r = makeRng(seedOf(c.seed, c.p.age, n, tag)), base = pack.amLevel(c), ids = pack.sport.stats.map((s) => s.id);
  return SLOT_POS.map((id, i) => { const P = pack.sport.positions.find((p) => p.id === id); return { id: `s${i}`, name: pack.names.kr[(Math.floor(r.next() * 3) + i * 3 + n * 5) % pack.names.kr.length], pos: id, h: P.height - 5 + Math.round(r.normal(0, 3)), no: i + 1, st: Object.fromEntries(ids.map((k) => [k, Math.max(30, base + (P.w[k] * 6 - 1) * 5 + r.normal(0, 4))])), ovr: base + r.normal(0, 4) }; });
}
/** 승부처에 설 스물두 명. 내 선수는 같은 자리에서 가장 약한 동료의 자리를 맡는다. */
export function squadOf(c, pack) {
  const am = c.stage === 'am', opp = c.card.opp, seat = (p) => ({ r: p.st, h: p.h, name: p.name, no: p.no,gk:p.pos==='GK'?keeperRatings(p.st,p.gk):null }), up = c.card.playoff ? pack.sport.season.playoffTough : 0; // 컵은 단판이라 상대가 주축을 다 내보낸 힘을 능력치에 바로 더한다
  const foe = (p) => ({ ...seat(p), r: Object.fromEntries(Object.entries(p.st).map(([k, v]) => [k, Math.min(99, v + up)])) });
  const ours = am ? school(c, pack, c.amTeam, 1) : lineup(leagueNow(c, pack)[c.team].roster), theirs = am ? school(c, pack, opp, 2) : lineup(leagueNow(c, pack)[opp].roster);
  let slot = -1; SLOT_POS.forEach((id, i) => { if (id === c.p.pos && (slot < 0 || ours[i].ovr < ours[slot].ovr)) slot = i; });
  return { me: { r: c.p.st, h: c.p.h, name: c.p.name, no: c.p.no, look: c.p.look,gk:c.p.pos==='GK'?keeperRatings(c.p.st,c.p.gk):null }, slot, mates: ours.filter((_, i) => i !== slot).map(seat), foes: theirs.map(foe), eff: effects(c.p, pack), ovr: myOvr(c, pack), year: yearOf(c) };
}
