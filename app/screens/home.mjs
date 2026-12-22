import { button, h, mount } from '../ui.mjs';
import { averages, band, chip, foot, half, lastLine, minutesOf, myOvr, played, posOf, seedRank, stageName, statBar, table, teamOf, topBand, typeName } from './common.mjs';
import { leagueNow } from './rules.mjs';

let choice = 'shoot';
const meter = (label, v, note) => h('div', { class: `meter ${label === '체력' && v < 50 ? 'low' : ''}` }, h('span', null, label), h('b', null, Math.round(v)), h('i', null, h('i', { style: { width: `${v}%` } })), note && h('small', null, note));
const tabs = (app, now) => h('nav', { class: 'tabs' }, [['home', '훈련', home], ['player', '선수', player], ['records', '기록', records], ['league', '순위', league]].map(([id, label, f]) => button(`tab-${id}`, label, () => f(app), { on: id === now })), button('out', '나가기', app.hub));

export function home(app) {
  const c = app.c, { pack } = app, S = c.season, pro = c.stage === 'pro', avg = averages(c), g = pack.sport.groups; if (choice !== 'rest' && !g.some((x) => x.id === choice)) choice = g[0].id;
  const row = (id, label, text, side) => button(`train-${id}`, h('span', null, h('b', null, label), h('small', null, text)), () => { choice = id; home(app); }, { on: choice === id, note: side });
  mount('home', topBand(pack, c, h('div', { class: 'ovr' }, h('b', null, Math.round(myOvr(c, pack))), h('span', null, '종합'))),
    h('div', { class: 'season' }, h('div', null, h('b', null, S.w + S.l ? `${S.w}승 ${S.l}패` : '개막'), h('span', null, pro ? (S.w + S.l ? `지구 ${seedRank(c, pack)}위` : `${pack.teams[c.team].east ? '동부' : '서부'} 지구`) : '학교 대회')), h('ol', { class: 'track', 'aria-label': `${S.block + 1}번째 구간` }, S.plan.map((_, i) => h('li', { class: i < S.block ? 'past' : i === S.block ? 'now' : '' }, i + 1))), S.gp > 0 && h('p', null, pack.lineLabels.slice(0, 3).map(([k, l]) => `${l} ${avg[k].toFixed(1)}`).join(' · '))),
    h('div', { class: 'meters' }, meter('체력', c.s.cond, c.s.cond < 50 ? '훈련 효과가 줄고 다치기 쉽다' : null), meter('신뢰', c.s.coach, `출전 ${Math.round(minutesOf(c, pack))}분`), meter('호흡', c.s.chem), meter('인기', c.s.fame)),
    h('section', null, h('h2', null, `${S.block + 1}번째 구간, 무엇을 할까`), lastLine(c), h('div', { class: 'rows' }, g.map((x) => row(x.id, x.label, x.desc, x.stats.map((k) => Math.round(c.p.st[k])).join(' · '))), row('rest', '쉬기', '체력을 채운다', `체력 ${Math.round(c.s.cond)}`))),
    foot(button('skip', '시즌 끝까지', () => app.skip(choice)), button('go', '경기 진행', () => app.act({ type: 'train', id: choice }), { main: true })), tabs(app, 'home'));
}
function player(app) {
  const c = app.c, { pack } = app, T = pack.traits, mine = [...c.p.traits, c.p.sig].filter(Boolean).map((id) => T.find((t) => t.id === id));
  mount('player', topBand(pack, c, h('div', { class: 'ovr' }, h('b', null, Math.round(myOvr(c, pack))), h('span', null, '종합'))),
    h('section', null, h('h2', null, '능력치'), pack.sport.stats.map((s) => statBar(s.label, c.p.st[s.id], Math.abs(c.season.start[s.id] - c.p.st[s.id]) < 0.05 ? c.p.st[s.id] : c.season.start[s.id])), h('p', { class: 'say' }, `${typeName(pack, c.p.type)} · ${c.p.h}cm · 화살표 옆 숫자는 이번 시즌에 오른 양입니다.`.replace('화살표 옆 숫자는', '색이 있는 숫자는'))),
    h('section', null, h('h2', null, '특성'), mine.length ? h('ul', { class: 'traits' }, mine.map((t) => h('li', { class: t.sig ? 'sig' : '' }, h('b', null, t.label), h('span', null, t.desc)))) : h('p', { class: 'say' }, `종합 ${pack.career.traits.at[0]}에 닿으면 첫 특성을 고릅니다.`)),
    c.con && h('section', null, h('h2', null, '계약'), h('p', { class: 'say' }, `${pack.teams[c.team].name}, 남은 ${c.con.years}년, 연봉 ${app.money(c.con.pay)}`)), tabs(app, 'player'));
}
export function historyTable(pack, hist) {
  const L = pack.lineLabels.slice(0, 3);
  return h('div', { class: 'scroll' }, h('table', null, h('thead', null, h('tr', null, ['나이', '팀', ...L.map((l) => l[1]), '종합', '승'].map((x) => h('th', null, x)))), h('tbody', null, [...hist].reverse().flatMap((r) => [h('tr', null, h('td', null, r.age), h('td', null, r.pro ? pack.teams[r.team].name : pack.amTeams[r.am]), L.map(([k]) => h('td', null, r.avg[k].toFixed(1))), h('td', null, Math.round(r.ovr)), h('td', null, r.w)), r.aw.length > 0 && h('tr', { class: 'aw' }, h('td', { colspan: 7 }, r.aw.map((a) => a.label).join(', ')))]))));
}
function records(app) {
  const c = app.c;
  mount('records', h('header', { class: 'plain' }, h('h1', null, '시즌 기록'), h('p', null, `${c.p.name} · 번 돈 ${app.money(c.earn)}`)), c.hist.length ? historyTable(app.pack, c.hist) : h('p', { class: 'say pad' }, '첫 시즌이 끝나면 여기에 기록이 쌓입니다.'), tabs(app, 'records'));
}
function league(app) {
  const c = app.c, { pack } = app, pro = c.stage === 'pro';
  if (!pro) return mount('league', h('header', { class: 'plain' }, h('h1', null, '순위')), h('p', { class: 'say pad' }, '프로에 가면 30개 팀의 순위가 보입니다.'), tabs(app, 'league'));
  const rows = half(table(c, pack), c.team, pack), roster = [...leagueNow(c, pack)[c.team].roster].sort((a, b) => b.ovr - a.ovr), o = myOvr(c, pack);
  const list = [...roster.map((p) => [p.name, p.pos, p.age, p.ovr]), [c.p.name, c.p.pos, c.p.age, o, true]].sort((a, b) => b[3] - a[3]);
  mount('league', h('header', { class: 'plain' }, h('h1', null, `${pack.teams[c.team].east ? '동부' : '서부'} 순위`), h('p', null, played(c) ? `${played(c)}경기까지` : '아직 경기를 하지 않았습니다')),
    h('table', { class: 'rank' }, h('tbody', null, rows.map((r, i) => h('tr', { class: [r.me && 'me', i === pack.sport.season.playoffTeams - 1 && 'cut'].filter(Boolean).join(' ') }, h('td', null, i + 1), h('td', null, chip(pack.teams[r.i].kit, pack.teams[r.i].name)), h('td', null, `${r.w}승 ${r.l}패`))))),
    h('p', { class: 'say pad' }, `${pack.sport.season.playoffTeams}위까지 플레이오프에 나갑니다.`),
    h('section', null, h('h2', null, '우리 팀'), h('table', { class: 'rank' }, h('tbody', null, list.map((p) => h('tr', { class: p[4] ? 'me' : '' }, h('td', null, p[1]), h('td', null, p[0]), h('td', null, `${p[2]}세`), h('td', null, Math.round(p[3]))))))), tabs(app, 'league'));
}
/** 시즌이 바뀔 때 지난 고른 값을 비운다 */
export const resetChoice = () => { choice = 'shoot'; };
export { band, posOf, stageName, teamOf };
