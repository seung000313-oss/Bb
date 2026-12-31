import { community } from './community.mjs';
import { button, h, mount } from '../ui.mjs';
import { averages, band, chip, foot, half, lastLine, minutesOf, myOvr, played, posOf, seedRank, stageName, statBar, table, teamOf, topBand, typeName, keeperOfPlayer, keeperBars, ratingNumber, ratingProps } from './common.mjs';
import { walletOf, careerAssets } from '../../core/career/assets.mjs';
import { leagueNow } from './rules.mjs';

let choice = 'shoot';
const meter = (label, v, note) => h('div', { class: `meter ${label === '체력' && v < 50 ? 'low' : ''}` }, h('span', null, label), h('b', null, Math.round(v)), h('i', null, h('i', { style: { width: `${v}%` } })), note && h('small', null, note));
const tabs = (app, now) => h('nav', { class: 'tabs career-tabs' }, [['home', '훈련', home], ['player', '선수', player], ['records', '기록', records], ['league', '순위', league], ['assets','자산',assets], ['community','소식',(a)=>community(a,{tabs})]].map(([id, label, f]) => button(`tab-${id}`, label, () => f(app), { on: id === now })), button('out', '나가기', app.hub));

let confirmReroll=null;
export function home(app) {
  const c = app.c, { pack, w } = app, S = c.season, pro = c.stage === 'pro', avg = averages(c, pack), g = pack.sport.groups; if (choice !== 'rest' && !g.some((x) => x.id === choice)) choice = g[0].id;
  const row = (id, label, text, side) => button(`train-${id}`, h('span', null, h('b', null, label), h('small', null, text)), () => { choice = id; home(app); }, { on: choice === id, note: side });
  const initial=!pro&&c.p.age===16&&!c.hist.length&&S.block===0;
  mount('home', topBand(pack, c, h('div', { class: 'ovr' }, h('b', ratingProps(pack,myOvr(c, pack)), Math.round(myOvr(c, pack))), h('span', null, '종합'))),
    initial&&h('section',{class:'prospect'},h('h2',null,c.p.sup?'슈퍼 유망주':'일반 유망주'),c.p.sup&&h('p',{class:'say'},'첫 고교 승부처 직접 플레이에 성공하면 능력치 하나가 크게 성장합니다.'),confirmReroll===c.seed?h('div',{class:'pair'},button('reroll-cancel','유지',()=>{confirmReroll=null;home(app);}),button('reroll-confirm','새 선수 생성',()=>{confirmReroll=null;app.rerollProspect();},{class:'danger'})):button('reroll-prospect','다시 생성',()=>{confirmReroll=c.seed;home(app);},{class:'text'})),
    h('div', { class: 'season' }, h('div', null, h('b', null, played(c) ? w.record(S) : '개막'), h('span', null, pro ? (played(c) ? w.rank(pack, c, seedRank(c, pack)) : w.open(pack, c)) : '학교 대회')), h('ol', { class: 'track', 'aria-label': `${S.block + 1}번째 구간` }, S.plan.map((_, i) => h('li', { class: i < S.block ? 'past' : i === S.block ? 'now' : '' }, i + 1))), S.gp > 0 && h('p', null, w.line(pack, avg, S.gp))),
    h('div', { class: 'meters' }, meter('체력', c.s.cond, c.s.cond < 50 ? '훈련 효과가 줄고 다치기 쉽다' : null), meter('신뢰', c.s.coach, `출전 ${Math.round(minutesOf(c, pack))}분`), meter('호흡', c.s.chem), meter('인기', c.s.fame)),
    h('section', null, h('h2', null, `${S.block + 1}번째 구간, 무엇을 할까`), lastLine(c), h('div', { class: 'rows' }, g.map((x) => row(x.id, x.label, x.desc, pack.id==='five'?x.stats.flatMap((k,i)=>[i?' / ':'',ratingNumber(pack,c.p.st[k])]):x.stats.map((k) => Math.round(c.p.st[k])).join(' · '))), row('rest', '쉬기', '체력을 채운다', `체력 ${Math.round(c.s.cond)}`))),
    h('section',null,h('div',{class:'rows'},button('quick-season','퀵 모드로 시즌 진행',()=>app.act({type:'quickSeason',focus:choice}),{note:'정규시즌 이벤트 생략'}))),
    foot(button('skip', '시즌 끝까지', () => app.skip(choice)), button('go', '경기 진행', () => app.act({ type: 'train', id: choice }), { main: true })), tabs(app, 'home'));
}
function player(app) {
  const c = app.c, { pack } = app, T = pack.traits, mine = [...c.p.traits, c.p.sig].filter(Boolean).map((id) => T.find((t) => t.id === id));
  mount('player', topBand(pack, c, h('div', { class: 'ovr' }, h('b', ratingProps(pack,myOvr(c, pack)), Math.round(myOvr(c, pack))), h('span', null, '종합'))),
    h('section', null, h('h2', null, '능력치'), c.p.sup&&h('p',{class:'say'},'슈퍼 유망주'), pack.sport.stats.map((s) => statBar(s.label, c.p.st[s.id], Math.abs(c.season.start[s.id] - c.p.st[s.id]) < 0.05 ? c.p.st[s.id] : c.season.start[s.id],pack)), keeperBars(keeperOfPlayer(pack,c.p)), h('p', { class: 'say' }, `${typeName(pack, c.p.type)} · ${c.p.h}cm`)),
    h('section', null, h('h2', null, '특성'), mine.length ? h('ul', { class: 'traits' }, mine.map((t) => h('li', { class: t.sig ? 'sig' : '' }, h('b', null, t.label), h('span', null, t.desc)))) : h('p', { class: 'say' }, `종합 ${pack.career.traits.at[0]}에 닿으면 첫 특성을 고릅니다.`)),
    c.con && h('section', null, h('h2', null, '계약'), h('p', { class: 'say' }, `${pack.teams[c.team].name}, 남은 ${c.con.years}년, 연봉 ${app.money(c.con.pay)}`),c.con.bonus!=null&&h('p',{class:'say'},`계약금 ${app.money(c.con.bonus)}`),c.con.incentive&&h('p',{class:'say'},`인센티브: ${pack.lineLabels.find(([k])=>k===c.con.incentive.key)?.[1]??c.con.incentive.key} ${c.con.incentive.target}${c.con.incentive.total?' 이상':' 평균 이상'} · ${app.money(c.con.incentive.amount)}`)), tabs(app, 'player'));
}
export function assets(app, summary = false) {
  const c=app.c, w=walletOf(c), list=careerAssets(c,app.pack), total=w.cash+list.filter(a=>a.owned).reduce((n,a)=>n+a.value,0);
  const can=c.stage==='pro'&&['block','summary'].includes(c.phase);
  mount('assets',h('header',{class:'plain'},h('h1',null,'내 자산'),h('p',null,c.p.name)),
    h('div',{class:'asset-total'},h('span',null,'순자산'),h('strong',null,app.money(total)),h('p',null,`현금 ${app.money(w.cash)} · 누적 임대 수입 ${app.money(w.income)}`)),
    h('section',{class:'asset-options'},h('h2',null,'보유 자산'),list.some(a=>a.owned)?h('div',{class:'rows'},list.filter(a=>a.owned).map(a=>button(`sell-${a.id}`,h('span',null,h('b',null,a.label),h('small',null,`현재 가치 ${app.money(a.value)}`)),()=>app.act({type:'sellAsset',id:a.id},()=>assets(app,summary)),{off:!can,note:'매각'}))):h('p',{class:'say'},'아직 보유한 자산이 없습니다.')),
    h('section',{class:'asset-options'},h('h2',null,'구매 가능 자산'),!can&&h('p',{class:'say'},'프로 계약 후 자산을 구매할 수 있습니다.'),h('div',{class:'rows'},list.filter(a=>!a.owned).map(a=>button(`buy-${a.id}`,h('span',null,h('b',null,a.label),h('small',null,a.income>0?`연 임대 수입 기준 ${app.money(a.income)}`:'매년 가치 변동')),()=>app.act({type:'buyAsset',id:a.id},()=>assets(app,summary)),{off:!can||w.cash<a.cost,note:app.money(a.cost)})))),
    summary?foot(button('asset-return','시즌 결산으로 돌아가기',app.career,{main:true})):tabs(app,'assets'));
}
export function historyTable(app, hist) {
  const { pack, w } = app, L = pack.lineLabels;
  return h('div', { class: 'scroll' }, h('table', null, h('thead', null, h('tr', null, ['나이', '팀', ...L.map((l) => l[1]), '종합', '승'].map((x) => h('th', null, x)))), h('tbody', null, [...hist].reverse().flatMap((r) => [h('tr', null, h('td', null, r.age), h('td', null, r.pro ? pack.teams[r.team].name : pack.amTeams[r.am]), L.map(([k]) => h('td', null, w.stat(k, r.avg, r.gp))), h('td', null, ratingNumber(pack,r.ovr)), h('td', null, r.w)), r.aw.length > 0 && h('tr', { class: 'aw' }, h('td', { colspan: 4+L.length }, r.aw.map((a) => a.label).join(', ')))]))));
}
function records(app) {
  const c = app.c;
  mount('records', h('header', { class: 'plain' }, h('h1', null, '시즌 기록'), h('p', null, `${c.p.name} · 번 돈 ${app.money(c.earn)}`)), c.hist.length ? historyTable(app, c.hist) : h('p', { class: 'say pad' }, '첫 시즌이 끝나면 여기에 기록이 쌓입니다.'), tabs(app, 'records'));
}
function league(app) {
  const c = app.c, { pack } = app, pro = c.stage === 'pro';
  if (!pro) return mount('league', h('header', { class: 'plain' }, h('h1', null, '순위')), h('p', { class: 'say pad' }, app.w.beforePro), tabs(app, 'league'));
  const rows = half(table(c, pack), c.team, pack), roster = [...leagueNow(c, pack)[c.team].roster].sort((a, b) => b.ovr - a.ovr), o = myOvr(c, pack);
  const list = [...roster.map((p) => [p.name, p.pos, p.age, p.ovr]), [c.p.name, c.p.pos, c.p.age, o, true]].sort((a, b) => b[3] - a[3]);
  mount('league', h('header', { class: 'plain' }, h('h1', null, app.w.table(pack, c)), h('p', null, played(c) ? `${played(c)}경기까지` : '아직 경기를 하지 않았습니다')),
    h('table', { class: 'rank' }, h('tbody', null, rows.map((r, i) => h('tr', { class: [r.me && 'me', i === pack.sport.season.playoffTeams - 1 && 'cut'].filter(Boolean).join(' ') }, h('td', null, i + 1), h('td', null, chip(pack.teams[r.i].kit, pack.teams[r.i].name)), h('td', null, r.d == null ? `${r.w}승 ${r.l}패` : `${r.w}승 ${r.d}무 ${r.l}패`))))),
    h('p', { class: 'say pad' }, app.w.cut(pack.sport.season.playoffTeams)),
    h('section', null, h('h2', null, '우리 팀'), h('table', { class: 'rank' }, h('tbody', null, list.map((p) => h('tr', { class: p[4] ? 'me' : '' }, h('td', null, p[1]), h('td', null, p[0]), h('td', null, `${p[2]}세`), h('td', null, ratingNumber(pack,p[3]))))))), tabs(app, 'league'));
}
/** 시즌이 바뀔 때 지난 고른 값을 비운다 */
export const resetChoice = () => { choice = 'shoot'; };
export { band, posOf, stageName, teamOf };
