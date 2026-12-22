import { diffOf } from '../../core/five/clutch.mjs';
import { button, h, homeKit, mount, signed } from '../ui.mjs';
import { reasonOf } from '../court/game.mjs';
import { band, chip, deltas, foot, lastLine, posOf, statBar, teamOf, topBand, typeName, minutesOf, myOvr } from './common.mjs';
import { oddsOf } from './rules.mjs';
import { historyTable } from './home.mjs';
import { face } from '../face.mjs';

const go = (app, label = '계속') => foot(button('next', label, () => app.act({ type: 'next' }), { main: true }));
const small = (app) => { const { pack, c } = app, t = teamOf(pack, c); return h('header', { class: 'stage', style: band(t.kit) }, h('span', { class: 'bigno', 'aria-hidden': 'true' }, c.p.no), h('p', null, `${c.p.name} · 종합 ${Math.round(myOvr(c, pack))}`), face(c.p.look, homeKit(t.kit), c.p.no)); };

function event(app) {
  const { c, pack } = app, e = pack.events.find((x) => x.id === c.card.id), done = c.card.pick != null;
  mount('event', small(app), h('section', { class: 'story' }, lastLine(c), h('h1', null, e.title), h('p', null, e.text), done && h('div', { class: `result ${c.card.good ? 'good' : 'bad'}` }, h('b', null, e.choices[c.card.pick].label), h('p', null, c.card.text), deltas(pack, c.card.delta))),
    done ? go(app) : foot(h('div', { class: 'rows' }, e.choices.map((x, i) => { const p = oddsOf(x, c); return button(`choice-${i}`, x.label, () => app.act({ type: 'choose', i }), { note: x.p == null ? '확실' : `성공 ${Math.round(p * 100)}%` }); }))));
}
function clutch(app) {
  const { c, pack } = app, g = c.card.game, us = teamOf(pack, c), them = teamOf(pack, c, c.card.opp), d = diffOf(g), n = g.log.length, P = pack.sport.play, S = c.season.post, left = Math.max(0, Math.ceil((P.possessions - n) / 2));
  const say = d > 0 ? `${d}점 앞서 있다` : d < 0 ? `${-d}점 뒤져 있다` : '동점이다';
  mount('clutch', h('div', { class: 'versus' }, h('div', { style: band(them.kit) }, h('b', null, them.name)), h('div', { style: band(us.kit) }, h('b', null, us.name), face(c.p.look, homeKit(us.kit), c.p.no))),
    h('section', { class: 'story' }, c.card.playoff ? h('p', { class: 'lastline' }, `플레이오프 ${roundName(pack, S.round)} · 시리즈 ${S.w} 대 ${S.l}`) : lastLine(c), h('h1', null, say), h('p', null, left ? `공격 ${left}번, 수비 ${Math.max(0, Math.floor((P.possessions - n) / 2))}번이 남았다. 여기서부터 네가 뛴다.` : '연장이다. 여기서부터 네가 뛴다.'), h('p', { class: 'say' }, app.rival())),
    foot(button('auto', '맡기기', () => app.act({ type: 'auto' })), button('play', n ? '이어서 뛰기' : '직접 뛰기', app.playClutch, { main: true })));
}
const KIND = { off: { make: '득점', miss: '실패', block: '막힘', strip: '턴오버', intercept: '턴오버', clock: '시간 끝' }, def: { make: '실점', miss: '방어', block: '블록', steal: '가로채기', clock: '방어', strip: '가로채기', intercept: '가로채기' } };
export function clutchResult(app, { game, res, us, them, base, next, label }) {
  const sum = (side) => game.log.filter((x) => x.side === side).reduce((v, x) => v + x.pts, 0), a = base + Math.max(0, game.diff) + sum('off'), b = base + Math.max(0, -game.diff) + sum('def'), x = res.box, me = app.c?.p.name;
  mount('clutchEnd', h('div', { class: `final ${res.win ? 'win' : 'loss'}`, style: band(us.kit) }, h('h1', null, res.win ? '이겼다' : '졌다'), h('p', { class: 'score' }, h('span', null, us.name), h('b', null, a), h('i', null, ':'), h('b', null, b), h('span', null, them.name)), res.tie && h('p', null, '세 번의 연장에도 승부가 나지 않아 팀 전력으로 갈렸다')),
    h('section', null, h('h2', null, res.star ? '네가 끝낸 경기' : '네 기록'), h('p', { class: 'say' }, `${x.pts}점(야투 ${x.fga}개 중 ${x.fgm}개), 도움 ${x.ast}, 막아 낸 수비 ${x.stops}번`)),
    h('ol', { class: 'log' }, game.log.map((r) => { const good = (r.pts > 0) === (r.side === 'off'); return h('li', { class: good ? 'good' : 'bad' }, h('span', null, r.side === 'off' ? '공격' : '수비'), h('b', null, `${KIND[r.side][r.kind]}${r.pts ? ` ${r.pts}점` : ''}`), h('span', null, r.side === 'off' ? (r.by ? '동료가 던졌다' : r.zone ? `${me ?? '내'} ${{ three: '3점', mid: '중거리', rim: '골밑' }[r.zone]}`.trim() : '') : r.zone ? { three: '3점 시도', mid: '중거리 시도', rim: '골밑 시도' }[r.zone] : '')); })),
    foot(button('next', label || '계속', next, { main: true })));
}
export const roundName = (pack, r) => { const n = Math.log2(pack.sport.season.playoffTeams); return r === n ? '파이널' : r === n - 1 ? '지구 결승' : r === n - 2 ? '2라운드' : '1라운드'; };
function playoff(app) {
  const { c, pack } = app, P = c.season.post, t = pack.teams[P.opp], us = pack.teams[c.team], N = Math.log2(pack.sport.season.playoffTeams);
  mount('playoff', h('div', { class: 'versus' }, h('div', { style: band(t.kit) }, h('b', null, t.name)), h('div', { style: band(us.kit) }, h('b', null, us.name), face(c.p.look, homeKit(us.kit), c.p.no))),
    h('section', { class: 'story' }, h('p', { class: 'lastline' }, `정규 시즌 ${c.season.w}승 ${c.season.l}패, 지구 ${c.season.rank}위`), h('h1', null, `플레이오프 ${roundName(pack, P.round)}`), h('p', null, `7전 4선승. 세 경기를 치른 뒤 네 번째 경기의 승부처를 직접 뛴다.`),
      h('ol', { class: 'rounds' }, Array.from({ length: N + 1 }, (_, i) => { const r = P.results[i]; return h('li', { class: r ? 'past' : i === P.round ? 'now' : '' }, h('span', null, roundName(pack, i)), h('b', null, r ? `${pack.teams[r[0]].name} ${r[1]} 대 ${r[2]}` : i === P.round ? t.name : '')); }))), go(app, '시리즈 시작'));
}
function summary(app) {
  const { c, pack } = app, { row, delta, from, to, board, sup } = c.card, S = pack.sport.stats, post = row.post < 0 ? (row.pro ? '플레이오프에 나가지 못했다' : null) : row.post > Math.log2(pack.sport.season.playoffTeams) ? '우승했다' : `${roundName(pack, row.post)}에서 멈췄다`;
  mount('summary', topBand(pack, c, h('div', { class: 'ovr' }, h('b', null, Math.round(to)), h('span', null, Math.abs(to - from) >= 0.05 ? signed(Math.round((to - from) * 10) / 10) : '종합'))),
    h('section', null, h('h2', null, `${row.age}세 시즌 결산`), h('p', { class: 'say' }, `${row.w}승 ${row.l}패${row.pro ? `, 지구 ${row.rank}위` : ''}. ${post ? post + '.' : ''} 승부처 ${row.cw}승 ${row.cl}패.`)),
    row.aw.length > 0 && h('ul', { class: 'awards' }, row.aw.map((a) => h('li', { class: ['ring', 'mvp', 'fmvp'].includes(a.id) ? 'big' : '' }, a.label))),
    h('dl', { class: 'line' }, pack.lineLabels.map(([k, l]) => h('div', null, h('dt', null, l), h('dd', null, row.avg[k].toFixed(1))))),
    h('section', null, h('h2', null, '성장'), sup && h('p', { class: 'say' }, '남다른 재능이 드러났다. 성장 폭이 다른 선수보다 크다.'), S.map((s) => statBar(s.label, c.p.st[s.id], Math.abs(delta[s.id]) < 0.05 ? c.p.st[s.id] : c.p.st[s.id] - delta[s.id]))),
    board && h('section', null, h('h2', null, '리그 기록 1위'), h('table', { class: 'rank' }, h('tbody', null, pack.lineLabels.map(([k, l]) => board[k]?.[0] && h('tr', { class: board[k][0][3] ? 'me' : '' }, h('td', null, l), h('td', null, board[k][0][0]), h('td', null, board[k][0][2].toFixed(1))))))),
    go(app, c.queue.length ? '계속' : '다음 시즌'));
}
function trait(app) {
  const { c, pack } = app, sig = c.phase === 'sig';
  mount(c.phase, small(app), h('section', { class: 'story' }, h('h1', null, sig ? '시그니처 무브' : '새 특성'), h('p', null, sig ? '이 선수를 떠올릴 때 생각날 기술 하나. 은퇴할 때까지 바꾸지 못한다.' : `최고 종합 ${Math.round(c.peak)}. 하나만 고른다.`)),
    foot(h('div', { class: 'rows picks' }, c.card.ids.map((id) => { const t = pack.traits.find((x) => x.id === id); return button(`pick-${id}`, h('span', null, h('b', null, t.label), h('small', null, t.desc)), () => app.act({ type: 'pick', id })); }))));
}
function draft(app) {
  const { c, pack } = app, d = c.card, t = pack.teams[d.team];
  mount('draft', h('div', { class: 'final win', style: band(t.kit) }, h('p', null, '드래프트'), h('h1', null, d.pick ? `전체 ${d.pick}순위` : '지명되지 않았다'), face(c.p.look, homeKit(t.kit), c.p.no), h('p', { class: 'say' }, `${t.name} · ${d.years}년 · 연봉 ${app.money(d.pay)}`)),
    h('section', null, h('p', null, d.pick && d.pick <= 14 ? '구단이 오래 지켜본 이름이다. 첫해부터 기회가 온다.' : d.pick ? '이름이 불렸다. 이제 자리를 빼앗을 차례다.' : `이름은 불리지 않았지만 ${t.name}에서 1년 계약을 내밀었다. 보여 주면 된다.`)), go(app, '프로에 간다'));
}
function offers(app) {
  const { c, pack } = app;
  mount('offers', small(app), h('section', { class: 'story' }, h('h1', null, '계약'), h('p', null, '계약이 끝났다. 어디서 뛸지 고른다. 팀을 옮기면 감독의 신뢰와 호흡을 새로 쌓는다.')),
    foot(h('div', { class: 'rows picks' }, c.card.list.map((o, i) => { const t = pack.teams[o.team]; return button(`offer-${i}`, h('span', null, h('b', null, chip(t.kit, t.name)), h('small', null, `${o.note} · 팀 전력 ${Math.round(o.power)} · 팀 내 ${o.rank}번째`)), () => app.act({ type: 'pick', i }), { note: `${o.years}년 · ${app.money(o.pay)}` }); }))));
}
function retire(app) {
  const { c } = app, must = c.card.must;
  mount('retire', topBand(app.pack, c), h('section', { class: 'story' }, h('h1', null, must ? '마지막 인사' : '떠날까, 더 뛸까'), h('p', null, must ? '몸이 더는 따라 주지 않는다. 코트를 떠날 때다.' : `${c.p.age}세. 능력은 해마다 떨어진다. 지금 떠나면 지금까지의 기록으로 평가받는다.`)),
    foot(!must && button('stay', '더 뛴다', () => app.act({ type: 'decide', yes: false }), { main: true }), button('leave', '은퇴한다', () => app.act({ type: 'decide', yes: true }), { main: must })));
}
function done(app) {
  const { c, pack } = app, l = c.card, t = pack.teams[c.team] ?? teamOf(pack, c), n = l.count;
  mount('done', h('div', { class: 'final win', style: band(t.kit) }, h('p', null, `${c.p.name} · ${posOf(pack, c.p.pos).label} · ${typeName(pack, c.p.type)}`), face(c.p.look, homeKit(t.kit), c.p.no), h('h1', null, l.grade), h('p', null, `${l.text}. 평가 ${l.score}점`)),
    h('dl', { class: 'line' }, [['시즌', l.seasons], ['최고 종합', Math.round(l.peak)], ['우승', n.ring || 0], ['MVP', n.mvp || 0], ['올스타', n.star || 0], ...pack.lineLabels.slice(0, 3).map(([k, x]) => [`통산 ${x}`, l.tot[k].toLocaleString('ko-KR')])].map(([a, b]) => h('div', null, h('dt', null, a), h('dd', null, b)))),
    historyTable(pack, c.hist), foot(button('keep', '명예의 전당에 남기기', app.finish, { main: true })));
}
export const CARDS = { event, clutch, playoff, summary, trait, sig: trait, draft, offers, retire, done };
export { minutesOf, reasonOf };
