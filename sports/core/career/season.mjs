// 시즌 진행: 구간 경기, 출전 시간, 플레이오프, 수상. 종목별 기록 계산은 pack.line으로 받는다.
import { makeRng } from '../rng.mjs';
import { clamp, effects, overall, round1 } from './player.mjs';
import { buildLeague, half, rateOf, seedOf, standings, strength, winChance } from './league.mjs';

export const myOvr = (c, pack) => overall(c.p.st, c.p.pos, pack,c.p.gk);
export const yearOf = (c) => Math.max(0, c.p.age - START_AGE);
const START_AGE = 16; // 리그 0년째의 내 나이
let memo = { key: '', league: null };
export function leagueNow(c, pack) { // 같은 해의 리그는 한 번만 계산한다
  const key = `${pack.id}:${c.seed}:${yearOf(c)}`;
  if (memo.key !== key) memo = { key, league: buildLeague(yearOf(c), c.seed, pack) };
  return memo.league;
}
/** 팀 안에서의 서열과 감독 신뢰로 정한 출전 시간 */
export function minutesOf(c, pack) {
  const M = pack.sport.minutesByRank;
  if (c.stage === 'am') return M[3];
  const list = leagueNow(c, pack)[c.team].roster.map((p) => p.ovr), o = myOvr(c, pack), rank = list.filter((v) => v > o).length;
  return round1(clamp((M[rank] ?? M.at(-1)) + (c.s.coach - 50) * M[0] * 0.0022, M.at(-1) * 0.75, M[0] * 1.05)); // 감독의 신뢰가 몇 분을 더한다
}
export function myLine(c, pack, min = minutesOf(c, pack)) {
  // 아마추어 기록은 또래 수준에 견줘 계산한다
  const lift = c.stage === 'am' ? pack.amBase - pack.amLevel(c) : 0, st = lift ? Object.fromEntries(Object.entries(c.p.st).map(([k, v]) => [k, v + lift])) : c.p.st;
  const e = effects(c.p, pack), l = pack.line(st, myOvr(c, pack) + lift, min, c.p.h, c.p.pos), form = 1 + (c.s.cond - 70) * 0.0012;
  for (const k in l) l[k] *= form * (1 + (e[`stat_${k}`] || 0));
  return l;
}
export const teamPower = (c, pack) => strength(leagueNow(c, pack)[c.team].roster, pack, myOvr(c, pack)) + (c.s.chem - 50) * 0.012;

export function newSeason(c, pack, rng) {
  const S = pack.sport.season, am = c.stage === 'am', blocks = am ? S.amBlocks : S.blocks, cl = am ? S.amClutches : S.clutches;
  const plan = Array.from({ length: blocks }, (_, i) => (i < cl ? 'clutch' : 'event'));
  for (let i = plan.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [plan[i], plan[j]] = [plan[j], plan[i]]; }
  if(am&&c.p.age===16&&c.p.prospect?.hs==='pending'){const first=plan.indexOf('clutch');if(first>0)[plan[0],plan[first]]=[plan[first],plan[0]];}
  c.season = { no: c.hist.length + 1, block: 0, plan, w: 0, l: 0, gp: 0, sum: Object.fromEntries(pack.lineLabels.map(([k]) => [k, 0])), focus: {}, cw: 0, cl: 0, out: 0, post: null, used: [], start: { ...c.p.st }, ...(S.draw ? { d: 0 } : {}) };
}
function addGames(c, pack, rng, n) { // 뛴 경기의 기록을 더한다
  const l = myLine(c, pack), N = pack.noise;
  for (const k in l) c.season.sum[k] += Math.max(0, l[k] * n * (1 + rng.normal(0, N / Math.sqrt(Math.max(1, n)) * 2)));
  c.season.gp += n;
}
/** 한 구간의 경기를 빠르게 치른다. 승부처가 있으면 마지막 한 경기는 남겨 둔다. */
export function playBlock(c, pack, rng) {
  const S = pack.sport.season, am = c.stage === 'am', total = am ? S.amGames : S.games, blocks = am ? S.amBlocks : S.blocks, b = c.season.block;
  let n = Math.round((total * (b + 1)) / blocks) - Math.round((total * b) / blocks);
  const clutch = c.season.plan[b] === 'clutch'; if (clutch) n--;
  const B = pack.career.block;
  let hurt = 0;
  if (rng.chance(B.injuryBase + Math.max(0, 60 - c.s.cond) * B.injuryPer)) hurt = Math.min(n, Math.round(rng.range(...B.injuryGames)));
  const miss = Math.min(n, c.season.out + hurt); c.season.out = 0;
  const lg = am ? null : leagueNow(c, pack), us = am ? 0 : teamPower(c, pack), bare = am ? 0 : strength(lg[c.team].roster, pack);
  let w = 0, d = 0;
  for (let g = 0; g < n; g++) {
    let p; if (S.draw && rng.chance(S.draw)) { d++; continue; }
    if (am) p = clamp(0.5 + (myOvr(c, pack) - pack.amLevel(c)) * 0.012, 0.2, 0.9);
    else { let o = Math.floor(rng.next() * (lg.length - 1)); if (o >= c.team) o++; p = winChance(g < miss ? bare : us, lg[o].power, g % 2 ? 1 : -1, pack); }
    if (rng.chance(p)) w++;
  }
  c.season.w += w; c.season.l += n - w - d; if (S.draw) c.season.d += d; addGames(c, pack, rng, n - miss);
  c.last = { games: n, w, l: n - w - d, miss, hurt, clutch, ...(S.draw ? { d } : {}) };
  c.season.block++;
  return clutch;
}
export const played = (c) => c.season.w + c.season.l + (c.season.d || 0);
export const table = (c, pack) => standings(leagueNow(c, pack), yearOf(c), c.seed, played(c), { team: c.team, w: c.season.w, l: c.season.l, d: c.season.d }, pack);
export function seedRank(c, pack) { return half(table(c, pack), c.team, pack).findIndex((r) => r.me) + 1; }

export function startPlayoffs(c, pack) {
  const S = pack.sport.season, rows = table(c, pack), mine = half(rows, c.team, pack).slice(0, S.playoffTeams).map((r) => r.i), other = S.oneTable ? [] : rows.filter((r) => pack.teams[r.i].east !== pack.teams[c.team].east).slice(0, S.playoffTeams).map((r) => r.i);
  c.season.rank = seedRank(c, pack);
  if (!mine.includes(c.team)) return false;
  c.season.post = { round: 0, mine, other, w: 0, l: 0, opp: -1, results: [], cw: 0, cl: 0 };
  nextOpponent(c, pack);
  return true;
}
/** 마지막 라운드. 지구가 둘이면 다른 지구 1위와 한 번 더 붙는다. */
export const finalRound = (pack) => Math.log2(pack.sport.season.playoffTeams) - (pack.sport.season.oneTable ? 1 : 0);
const bracket = (list) => { const o = []; for (let i = 0; i < list.length / 2; i++) o.push([list[i], list[list.length - 1 - i]]); return o; };
function nextOpponent(c, pack) {
  const P = c.season.post, lg = leagueNow(c, pack), r = makeRng(seedOf(c.seed, yearOf(c), P.round, 5));
  const beat = (a, b) => (r.chance(winChance(lg[a].power, lg[b].power, 0.3, pack) ** 1.6 / (winChance(lg[a].power, lg[b].power, 0.3, pack) ** 1.6 + (1 - winChance(lg[a].power, lg[b].power, 0.3, pack)) ** 1.6)) ? a : b);
  if (P.round === finalRound(pack) && P.other.length) P.opp = P.other[0];
  else P.opp = bracket(P.mine).find((m) => m.includes(c.team)).find((t) => t !== c.team);
  const adv = (list) => (list.length > 1 ? bracket(list).map(([a, b]) => (a === c.team || b === c.team ? c.team : beat(a, b))) : list);
  P.nextMine = adv(P.mine); P.nextOther = adv(P.other); P.w = 0; P.l = 0;
}
/** 시리즈를 승부처 직전까지, 또는 끝까지 진행한다. */
export function playSeries(c, pack, rng, stop) {
  const P = c.season.post, S = pack.sport.season, us = teamPower(c, pack), them = leagueNow(c, pack)[P.opp].power + S.playoffTough; // 가을에는 상대가 주축을 더 오래 쓴다
  while (P.w < S.seriesWins && P.l < S.seriesWins && !(stop && P.w + P.l >= S.seriesWins - 1)) rng.chance(winChance(us, them, (P.w + P.l) % 2 ? -1 : 1, pack)) ? P.w++ : P.l++;
  return P.w >= S.seriesWins ? 'win' : P.l >= S.seriesWins ? 'loss' : null;
}
export function endSeries(c, pack, won) {
  const P = c.season.post; P.results.push([P.opp, P.w, P.l]);
  if (!won) { P.done = 'out'; return; }
  if (P.round === finalRound(pack)) { P.done = 'champion'; return; }
  P.mine = P.nextMine; P.other = P.nextOther; P.round++; nextOpponent(c, pack);
}

/** 시즌 평균 기록 */
export const averages = (c, pack) => Object.fromEntries(Object.entries(c.season.sum).map(([k, v]) => [k, fine(v / Math.max(1, c.season.gp), pack)]));
const fine = (v, pack) => { const n = 10 ** (pack?.digits ?? 1); return Math.round(v * n) / n; }; // 골처럼 작은 값은 소수 셋째 자리까지
/** 리그 전체와 비교해 수상을 정한다. 내 기록과 상대 기록은 같은 식으로 나온다. */
export function awardsOf(c, pack) {
  const rows = table(c, pack), lg = leagueNow(c, pack), S = pack.sport.season, out = [];
  const wins = Object.fromEntries(rows.map((r) => [r.i, rateOf(r)]));
  const me = averages(c, pack), games = c.season.gp, list = [];
  for (const t of lg) [...t.roster].sort((a, b) => b.ovr - a.ovr).forEach((p, i) => { const line = pack.line(p.st, p.ovr, pack.sport.minuteWeight[i] ?? 6, p.h, p.pos); list.push({ name: p.name, team: t.i, line, st: p.st, rookie: p.rookie, win: wins[t.i] }); });
  const mine = { me: true, name: c.p.name, team: c.team, line: me, st: c.p.st, win: wins[c.team], rookie: c.pro === 1 }; list.push(mine);
  const mvp = (x) => pack.value(x.line) * (0.75 + x.win * 0.55), top = (f, src = list) => [...src].sort((a, b) => f(b) - f(a));
  const rank = (f) => top(f).indexOf(mine) + 1, ok = games >= S.games * 0.7, board = {};
  for (const [k, label] of pack.lineLabels) { const o = top((x) => x.line[k]); board[k] = o.slice(0, 5).map((x) => [x.name, x.team, fine(x.line[k], pack), !!x.me]); if (ok && o[0] === mine) out.push({ id: 'leader', key: k, label: `${label}왕` }); }
  const r = rank(mvp); if (S.oneTable && rows[0].me) out.push({ id: 'title', label: '리그 우승' });
  if (ok && r === 1) out.push({ id: 'mvp', label: 'MVP' });
  if (ok && r <= 15) out.push({ id: 'best', label: r <= 5 ? '올해의 팀 1팀' : r <= 10 ? '올해의 팀 2팀' : '올해의 팀 3팀' });
  if (games >= S.games * 0.5 && rank((x) => mvp(x) + (x.me ? c.s.fame * 0.03 : 0)) <= 26) out.push({ id: 'star', label: '올스타' });
  if (ok && top((x) => pack.guard(x.line, x.st))[0] === mine) out.push({ id: 'def', label: '수비왕' });
  if (c.pro === 1 && games >= S.games * 0.5 && top(mvp, list.filter((x) => x.rookie))[0] === mine && pack.value(me) > pack.rookieBar) out.push({ id: 'roy', label: '신인왕' });
  c.season.board = board; c.season.mvpRank = r;
  return out;
}
