import { community } from './community.mjs';
import { button, h, homeKit, mount, signed } from '../ui.mjs';
import { band, chip, deltas, foot, lastLine, posOf, statBar, teamOf, topBand, typeName, myOvr, GK_LABELS, ratingNumber, ratingProps } from './common.mjs';
import { finalRound, oddsOf } from './rules.mjs';
import { assets, historyTable } from './home.mjs';
import { face } from '../face.mjs';

const burstLabel=(pack,a)=>a?((pack.sport.stats.find(s=>s.id===a.stat)?.label??GK_LABELS[a.stat])+' +'+a.gain):'';
const go = (app, label = '계속') => foot(button('next', label, () => app.act({ type: 'next' }), { main: true }));
const small = (app) => { const { pack, c } = app, t = teamOf(pack, c); return h('header', { class: 'stage', style: band(t.kit) }, h('span', { class: 'bigno', 'aria-hidden': 'true' }, c.p.no), h('p', null, pack.id==='five'?[c.p.name+' / 종합 ',ratingNumber(pack,myOvr(c,pack))]:`${c.p.name} · 종합 ${Math.round(myOvr(c, pack))}`), face(c.p.look,homeKit(t.kit),c.p.no,{sport:pack.id,pos:c.p.pos,height:c.p.h})); };

function event(app) {
  const { c, pack } = app, e = pack.events.find((x) => x.id === c.card.id), done = c.card.pick != null;
  mount('event', small(app), h('section', { class: 'story' }, lastLine(c), h('h1', null, e.title), h('p', null, e.text), done && h('div', { class: `result ${c.card.good ? 'good' : 'bad'}` }, h('b', null, e.choices[c.card.pick].label), h('p', null, c.card.text), deltas(pack, c.card.delta))),
    done ? go(app) : foot(h('div', { class: 'rows' }, e.choices.map((x, i) => { const p = oddsOf(x, c); return button(`choice-${i}`, x.label, () => app.act({ type: 'choose', i }), { note: x.p == null ? '확실' : `성공 ${Math.round(p * 100)}%` }); }))));
}
function clutch(app) {
  const { c, pack, w } = app, g = c.card.game, us = teamOf(pack, c), them = teamOf(pack, c, c.card.opp), d = w.diff(g), n = g.log.length, P = pack.sport.play, S = c.season.post, left = Math.max(0, Math.ceil((P.possessions - n) / 2));
  const remain=g.sides?.slice(n,P.possessions),offLeft=remain?remain.filter(x=>x==='off').length:left,defLeft=remain?remain.filter(x=>x==='def').length:Math.max(0,Math.floor((P.possessions-n)/2));
  const unit = pack.id === 'eleven' ? '골' : '점', say = d > 0 ? `${d}${unit} 앞서 있다` : d < 0 ? `${-d}${unit} 뒤져 있다` : '동점이다';
  mount('clutch', h('div', { class: 'versus' }, h('div', { style: band(them.kit) }, h('b', null, them.name)), h('div', { style: band(us.kit) }, h('b', null, us.name), face(c.p.look,homeKit(us.kit),c.p.no,{sport:app.sport,pos:c.p.pos,height:c.p.h}))),
    h('section', { class: 'story' }, c.card.playoff ? h('p', { class: 'lastline' }, `${w.post} ${w.round(pack, S.round)} · ${w.series(S)}`) : lastLine(c), h('h1', null, c.card.breakout?'슈퍼 유망주 급성장':say),c.card.breakout&&h('p',null,say),h('p', null, offLeft+defLeft ? `공격 ${offLeft}번, 수비 ${defLeft}번이 남았다.` : '연장이다. 여기서부터 네가 뛴다.'), h('p', { class: 'say' }, app.rival()),c.card.breakout&&h('p',{class:'say'},'직접 성공하면 능력치 하나가 10~14 상승합니다. 자동 진행은 급성장 보상에서 제외됩니다.')),
    foot(button('auto', '맡기기', () => app.act({ type: 'auto' })), button('play', n ? '이어서 뛰기' : '직접 뛰기', app.playClutch, { main: true })));
}
export function clutchResult(app, { game, res, us, them, base, next, label, who }) {
  const { w } = app, sum = (side) => game.log.filter((x) => x.side === side).reduce((v, x) => v + x.pts, 0), a = base + Math.max(0, game.diff) + sum('off'), b = base + Math.max(0, -game.diff) + sum('def'), x = res.box, me = who ?? app.c?.p.name;
  mount('clutchEnd', h('div', { class: `final ${res.win ? 'win' : 'loss'}`, style: band(us.kit) }, h('h1', null, res.win ? '이겼다' : res.draw ? '비겼다' : '졌다'), h('p', { class: 'score' }, h('span', null, us.name), h('b', null, a), h('i', null, ':'), h('b', null, b), h('span', null, them.name)), res.tie && h('p', null, res.draw ? '연장까지 승부가 나지 않았다' : w.tie)),
    h('section', null, h('h2', null, res.star ? '네가 끝낸 경기' : '네 기록'), h('p', { class: 'say' }, w.box(x))),
    app.c?.card?.breakout&&app.c.p.prospect?.hs==='earned'&&h('section',{class:'prospect'},h('h2',null,'슈퍼 유망주 급성장'),h('p',null,burstLabel(app.pack,app.c.p.prospect.hsAward))),
    app.replay?.available&&h('section',null,h('div',{class:'rows'},button('clutch-replay','장면 리플레이',()=>app.replay.open()))),
    h('ol', { class: 'log' }, game.log.map((r) => { const judged = r.objectiveSuccess ?? r.taskSuccess, good = judged ?? ((r.pts > 0) === (r.side === 'off')); const goal = r.objective==='pass' ? (good?'패스 성공':'패스 실패')+' · ' : ''; return h('li', { class: good ? 'good' : 'bad' }, h('span', null, r.side === 'off' ? '공격' : '수비'), h('b', null, `${goal}${w.kinds[r.side][r.kind] ?? r.kind}${r.pts && w.pts(r.pts) ? ` ${w.pts(r.pts)}` : ''}`), h('span', null, judged==null ? w.logNote(r, me) : (good?'목표 성공':'목표 실패'))); })),
    foot(button('next', label || '계속', next, { main: true })));
}
function playoff(app) {
  const { c, pack, w } = app, P = c.season.post, t = pack.teams[P.opp], us = pack.teams[c.team], N = finalRound(pack);
  mount('playoff', h('div', { class: 'versus' }, h('div', { style: band(t.kit) }, h('b', null, t.name)), h('div', { style: band(us.kit) }, h('b', null, us.name), face(c.p.look,homeKit(us.kit),c.p.no,{sport:app.sport,pos:c.p.pos,height:c.p.h}))),
    h('section', { class: 'story' }, h('p', { class: 'lastline' }, `정규 시즌 ${w.record(c.season)}, ${w.rank(pack, c, c.season.rank)}`), h('h1', null, `${w.post} ${w.round(pack, P.round)}`), h('p', null, w.postRule),
      h('ol', { class: 'rounds' }, Array.from({ length: N + 1 }, (_, i) => { const r = P.results[i]; return h('li', { class: r ? 'past' : i === P.round ? 'now' : '' }, h('span', null, w.round(pack, i)), h('b', null, r ? w.postRow(pack.teams[r[0]].name, r) : i === P.round ? t.name : '')); }))), go(app, w.startPost));
}
function summary(app) {
  const { c, pack, w } = app, { row, delta, from, to, board, sup,breakout } = c.card, S = pack.sport.stats, post = row.post < 0 ? (row.pro ? w.noPost : null) : row.post > finalRound(pack) ? `${pack.id === 'eleven' ? '챔피언스컵을 들어 올렸다' : w.champion}` : `${pack.id === 'eleven' ? '챔피언스컵 ' : ''}${w.round(pack, row.post)}에서 멈췄다`;
  mount('summary', topBand(pack, c, h('div', { class: 'ovr' }, h('b', ratingProps(pack,to), Math.round(to)), h('span', null, Math.abs(to - from) >= 0.05 ? signed(Math.round((to - from) * 10) / 10) : '종합'))),
    h('section', null, h('h2', null, `${row.age}세 시즌 결산`), h('p', { class: 'say' }, `${w.record(row)}${row.pro ? `, ${w.rank(pack, c, row.rank)}` : ''}. ${post ? post + '.' : ''} 승부처 ${row.cw}승 ${row.cl}패.`)),
    row.aw.length > 0 && h('ul', { class: 'awards' }, row.aw.map((a) => h('li', { class: ['ring', 'mvp', 'fmvp'].includes(a.id) ? 'big' : '' }, a.label))),
    h('dl', { class: 'line' }, pack.lineLabels.map(([k, l]) => h('div', null, h('dt', null, l), h('dd', null, w.stat(k, row.avg, row.gp))))),
    h('section', null, h('h2', null, '성장'), sup && h('p', { class: 'say' }, '슈퍼 유망주'),breakout&&h('p',{class:'say'},'급성장: '+burstLabel(pack,breakout)), S.map((s) => statBar(s.label, c.p.st[s.id], Math.abs(delta[s.id]) < 0.05 ? c.p.st[s.id] : c.p.st[s.id] - delta[s.id],pack))),
    board && h('section',null,h('h2',null,'시즌 기록 상위 5명'),pack.lineLabels.filter(([k])=>board[k]?.length).map(([k,l])=>h('div',null,h('h3',null,l),h('table',{class:'rank'},h('tbody',null,board[k].map((r,i)=>h('tr',{class:r[3]?'me':''},h('td',null,i+1),h('td',null,r[0]),h('td',null,w.stat(k,{[k]:r[2]},pack.id==='eleven'?pack.sport.season.games:1))))))))),
    h('section',null,h('div',{class:'rows'},button('summary-community','뉴스 · 커뮤니티',()=>community(app,{back:app.career})),c.stage==='pro'&&button('summary-assets','자산 관리',()=>assets(app,true)))),
    go(app, c.queue.length ? '계속' : '다음 시즌'));
}
function trait(app) {
  const { c, pack } = app, sig = c.phase === 'sig';
  mount(c.phase, small(app), h('section', { class: 'story' }, h('h1', null, sig ? '시그니처 무브' : '새 특성'), h('p', null, sig ? '이 선수를 떠올릴 때 생각날 기술 하나. 은퇴할 때까지 바꾸지 못한다.' : `최고 종합 ${Math.round(c.peak)}. 하나만 고른다.`)),
    foot(h('div', { class: 'rows picks' }, c.card.ids.map((id) => { const t = pack.traits.find((x) => x.id === id); return button(`pick-${id}`, h('span', null, h('b', null, t.label), h('small', null, t.desc)), () => app.act({ type: 'pick', id })); }))));
}
function draft(app) {
  const { c, pack, w } = app, d = c.card, t = pack.teams[d.team];
  mount('draft', h('div', { class: 'final win', style: band(t.kit) }, h('p', null, w.draft.head), h('h1', null, w.draft.big(d, t)), face(c.p.look,homeKit(t.kit),c.p.no,{sport:pack.id,pos:c.p.pos,height:c.p.h}), h('p', { class: 'say' }, `${t.name} · ${d.years}년 · 연봉 ${app.money(d.pay)}`),d.bonus!=null&&h('p',null,`계약금 ${app.money(d.bonus)}`)),
    h('section', null, h('p', null, w.draft.text(d, t))), go(app, '프로에 간다'));
}
function offers(app) {
  const { c, pack } = app;
  mount('offers', small(app), h('section', { class: 'story' }, h('h1', null, '계약'), h('p', null, '계약이 끝났다. 어디서 뛸지 고른다. 팀을 옮기면 감독의 신뢰와 호흡을 새로 쌓는다.')),
    foot(h('div', { class: 'rows picks' }, c.card.list.map((o, i) => { const t = pack.teams[o.team]; return button(`offer-${i}`, h('span', null, h('b', null, chip(t.kit, t.name)), h('small', null, `${o.note} · 팀 전력 ${Math.round(o.power)} · 팀 내 ${o.rank}번째${o.bonus!=null?' · 계약금 '+app.money(o.bonus):''}`)), () => app.act({ type: 'pick', i }), { note: `${o.years}년 · ${app.money(o.pay)}` }); }))));
}
function retire(app) {
  const { c } = app, must = c.card.must;
  mount('retire', topBand(app.pack, c), h('section', { class: 'story' }, h('h1', null, must ? '마지막 인사' : '떠날까, 더 뛸까'), h('p', null, must ? `몸이 더는 따라 주지 않는다. ${app.w.goBack}.` : `${c.p.age}세. 능력은 해마다 떨어진다. 지금 떠나면 지금까지의 기록으로 평가받는다.`)),
    foot(!must && button('stay', '더 뛴다', () => app.act({ type: 'decide', yes: false }), { main: true }), button('leave', '은퇴한다', () => app.act({ type: 'decide', yes: true }), { main: must })));
}
function done(app) {
  const { c, pack } = app, l = c.card, t = pack.teams[c.team] ?? teamOf(pack, c), n = l.count;
  mount('done', h('div', { class: 'final win', style: band(t.kit) }, h('p', null, `${c.p.name} · ${posOf(pack, c.p.pos).label} · ${typeName(pack, c.p.type)}`), face(c.p.look,homeKit(t.kit),c.p.no,{sport:pack.id,pos:c.p.pos,height:c.p.h}), h('h1', null, l.grade), h('p', null, `${l.text}. 평가 ${l.score}점`)),
    h('dl', { class: 'line' }, [['시즌', l.seasons], ['최고 종합', Math.round(l.peak)], [pack.id === 'eleven' ? '챔피언스컵' : '우승', n.ring || 0], ...(pack.id === 'eleven' ? [['리그 우승', n.title || 0]] : []), ['MVP', n.mvp || 0], ['올스타', n.star || 0], ...pack.lineLabels.slice(0, 3).map(([k, x]) => [`통산 ${x}`, l.tot[k].toLocaleString('ko-KR')])].map(([a, b]) => h('div', null, h('dt', null, a), h('dd', null, b)))),
    historyTable(app, c.hist), foot(button('keep', '명예의 전당에 남기기', app.finish, { main: true })));
}
export const CARDS = { event, clutch, playoff, summary, trait, sig: trait, draft, offers, retire, done };
