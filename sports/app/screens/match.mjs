// 일반 경기의 화면: 경기 준비, 팀 고르기, 선발, 쉬는 시간, 결과, 토너먼트. 규칙은 core/*/game.mjs와 core/play/cup.mjs에 있다.
import { alive, champion, powerOf, rivalOf, rowOvr, ROUNDS } from '../../core/play/cup.mjs';
import { button, h, mount } from '../ui.mjs';
import { openRosterArchive } from './archive.mjs';
import { band, chip, foot, keeperOfRow, keeperBars, GK_LABELS, keeperScoreOfRow, ratingNumber, ratingProps } from './common.mjs';

const LEVELS = ['easy', 'normal', 'hard'];
export const fiveSchemeFields={offense:['공격 배치',[['adaptive','유동적'],['five-out','5아웃'],['four-out','4아웃 1인사이드']]],defense:['수비 배치',[['man','대인방어'],['zone-23','2-3 지역방어'],['zone-32','3-2 지역방어']]]};
export const schemeDefault=k=>k==='offense'?'adaptive':'man';
const seg = (id, list, now, set) => h('div', { class: 'seg' }, list.map(([v, label]) => button(`${id}-${v}`, label, () => set(v), { on: v === now })));
export const ovrOf = (pack, row) => Math.round(rowOvr(row, pack));
const strong = (pack, row) => { const w = pack.sport.positions[row[1]].w; const q=pack.sport.stats.map((s, i) => [s, w[s.id], row[4 + i]]).sort((a, b) => b[1] - a[1]).slice(0, 3);return pack.id==='five'?q.flatMap(([s,,v],i)=>[i?' / ':'',s.label+' ',ratingNumber(pack,v)]):q.map(([s,,v])=>`${s.label} ${v}`).join(' · '); };
const power = (pack, i) => Math.round(powerOf(pack.teams[i], pack));
/** 진행 중인 경기 한 줄 */
export function liveText(app, m) { const { matchPack: pack, G } = app, [a, b] = G.scoreOf(m); return `${pack.teams[m.us].name} ${a} : ${b} ${pack.teams[m.them].name}, ${G.partText(m)}`; }

export function setup(app, f) {
  const { matchPack: pack, w, play } = app, S = pack.sport, set = (o) => setup(app, Object.assign(f, o)), live = play.live, side = (key, label) => { const t = pack.teams[f[key]]; return h('div', { class: 'pick', style: band(t.kit) }, h('p', null, label), button(`team-${key}`, h('span', null, h('b', null, t.name), h('small', null, '전력 ',ratingNumber(pack,power(pack,f[key])))), () => teams(app, f, key), { class: 'bare', note: '바꾸기' })); };
  mount('setup', h('header', { class: 'plain' }, h('h1', null, `${w.game} 경기`), h('p', null, play.w + play.d + play.l ? `지금까지 ${play.w}승 ${play.d ? `${play.d}무 ` : ''}${play.l}패${play.cups ? `, 토너먼트 우승 ${play.cups}번` : ''}` : '일반 경기')),
    live && h('section', { class: 'livebox' }, h('h2', null, '하던 경기'), h('p', null, liveText(app, live)), button('continue', '이어서 하기', () => app.resumeGame(live), { main: true })),
    h('div', { class: 'picks2' }, side('us', '우리 팀'), side('them', '상대 팀')),
    h('div',{class:'rows'},button('historical-rosters',app.sport==='eleven'?'역대 PL 등록명단':'역대 NBA 선수 기록',()=>openRosterArchive(()=>setup(app,f),app.sport),{note:'2016/17~2025/26 · 10시즌'})),
    pack.id==='five'&&h('section',null,Object.entries(fiveSchemeFields).map(([k,[title,opts]])=>h('div',{class:'settingrow'},h('h2',null,title),seg(k,opts,f[k]??schemeDefault(k),v=>set({[k]:v}))))),
    h('section', null, h('h2', null, '난이도'), seg('level', LEVELS.map((k) => [k, S.levels[k].label || { easy: '쉬움', normal: '보통', hard: '어려움' }[k]]), f.level, (v) => set({ level: v }))),
    h('section', null, h('h2', null, `${w.parts} 시간`), seg('len', S.match.lengths.map((n) => [n, `${n}분`]), f.len, (v) => set({ len: Number(v) })), h('p', { class: 'say' }, `한 판에 약 ${Math.round(f.len * w.partCount * 1.25)}분`)),
    h('section', null, h('div', { class: 'rows' }, button('cup', h('span', null, h('b', null, '16팀 토너먼트'), h('small', null, play.cup && rivalOf(play.cup) >= 0 ? `${ROUNDS[play.cup.rounds.length]}에 올라 있다` : '4연승 우승')), () => app.openCup(f)))),
    foot(button('back', '첫 화면', app.hub), button('lineup', '선발 확인', () => app.prepare(f), { main: !live, class: live ? 'line' : null })));
}
function teams(app, f, key, filter = 'modern', search = '', year = '2025-26') {
  const { matchPack: pack, w } = app, other = f[key === 'us' ? 'them' : 'us'], term = search.trim().toLowerCase(), visible = pack.teams.map((t,i)=>({t,i})).filter(({t}) => (
    filter === 'all' || filter === 'modern' && !t.legend || filter === 'worldcup' && t.legend && t.kind === 'worldcup' || filter === 'league' && t.legend && !['worldcup','season'].includes(t.kind) || filter === 'season' && t.kind==='season' && t.era===year
  ) && (!term || [t.name,t.id,t.era,t.league].some(x=>String(x??'').toLowerCase().includes(term)))),
  groups = pack.sport.season.oneTable ? [['', visible.map(({i})=>i)]] : [['동부',visible.filter(({t})=>!t.legend&&t.east).map(({i})=>i)], ['서부',visible.filter(({t})=>!t.legend&&!t.east).map(({i})=>i)], ['레전드',visible.filter(({t})=>t.legend&&t.kind!=='season').map(({i})=>i)],['시즌 스쿼드',visible.filter(({t})=>t.kind==='season').map(({i})=>i)]];
  const take = (i) => () => { if (i === other) f[key === 'us' ? 'them' : 'us'] = f[key]; f[key] = i; setup(app, f); };
  const sel = h('input',{type:'search',class:'manager-search',value:search,placeholder:'팀·시대 검색','aria-label':'팀 검색',on:{change:e=>teams(app,f,key,filter,e.target.value,year)}});
  mount('teams', h('header', { class: 'plain' }, h('h1', null, key === 'us' ? '우리 팀' : '상대 팀'), h('p', null, `선발 전력`)),
    h('section',null,pack.teams.some(t=>t.legend) && h('div',{class:'exhibition-filter'},[['modern','현역'],...(pack.teams.some(t=>t.kind==='worldcup')?[['worldcup','월드컵']]:[]),['league','시대별 리그'],...(pack.teams.some(t=>t.kind==='season')?[['season','연도별 NBA']]:[]),['all','전체']].map(([id,label])=>button(`filter-${id}`,label,()=>teams(app,f,key,id,search,year),{on:filter===id}))),filter==='season'&&h('select',{class:'manager-select','aria-label':'스쿼드 시즌',on:{change:e=>teams(app,f,key,filter,search,e.target.value)}},Array.from(new Set(pack.teams.filter(t=>t.kind==='season').map(t=>t.era))).reverse().map(n=>h('option',{value:n,selected:n===year},n))),sel),
    groups.filter(([,list])=>list.length).map(([name,list])=>h('section',null,name&&h('h2',null,name),h('div',{class:'teamgrid'},[...list].sort((a,b)=>powerOf(pack.teams[b],pack)-powerOf(pack.teams[a],pack)).map(i=>button(`pick-${pack.teams[i].id}`,chip(pack.teams[i].kit,pack.teams[i].name),take(i),{on:i===f[key],note:ratingNumber(pack,power(pack,i))}))))),
    visible.length===0&&h('p',{class:'say pad'},'해당하는 팀이 없습니다.'), foot(button('back','돌아가기',()=>setup(app,f),{main:true})));
}
/** 선발 고르기. 두 사람을 차례로 누르면 자리를 바꾼다. */
function squadBox(app, m, change, picked, pick) {
  const { matchPack: pack, G } = app, team = pack.teams[m.us], line = m.line[0], tired = m.energy?.[0], rest = team.players.map((_, i) => i).filter((i) => !line.includes(i)), P = pack.sport.positions;
  const blocked = new Set([...(app.blockedRows??[]), ...Object.entries(m.discipline?.[0]??{}).filter(([,x])=>x.dismissed).map(([i])=>Number(i)), ...(m.subs?.[0]??[]).map(x=>x.out)]);
  const hit = (i) => () => { if (blocked.has(i)||blocked.has(picked)) {app.say('교체 제한 선수입니다.');return;} if (picked == null) return pick(i); if (picked === i) return pick(null); const a = line.indexOf(picked), b = line.indexOf(i); let next = line;
    if(pack.id==='eleven'&&m.phase==='break'&&!app.draftOnly&&typeof G.substitute==='function'&&(a>=0)!==(b>=0)){
      const n=G.substitute(m,0,a>=0?a:b,a>=0?i:picked,pack,{halftime:true});if(n===m){app.say('교체 규정을 확인해 주세요.');return;}change(n.line[0],n);return;
    }
    if (a >= 0) next = G.sub(line, a, i, team); else if (b >= 0) next = G.sub(line, b, picked, team); else return pick(i); if (next === line) app.say('골키퍼 자리에는 골키퍼만 설 수 있습니다.'); change(next); };
  const fuel = (i) => tired && h('i', { class: `fuel ${tired[i] < 0.5 ? 'low' : ''}`, 'aria-label': `기운 ${Math.round(tired[i] * 100)}%` }, h('i', { style: { width: `${tired[i] * 100}%` } }));
  const row = (i, tag) => { const p = team.players[i], total=keeperScoreOfRow(pack,team,i)??ovrOf(pack,p); return button(`man-${i}`, h('span', null, h('b', null, `${tag} ${p[0]}`), h('small', null, keeperOfRow(pack,team,i)?Object.entries(GK_LABELS).map(([k,l])=>`${l} ${keeperOfRow(pack,team,i)[k]}`).join(' · '):strong(pack,p)), fuel(i)), hit(i), { on: picked === i, note: blocked.has(i)?'교체 제한':ratingNumber(pack,total),off:blocked.has(i) }); };
  const field = pack.id === 'eleven' && h('div', { class: 'formation' }, h('svg', { viewBox: '0 0 280 300', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, ['M4 4h272v292H4z', 'M4 40h272', 'M100 296v-44h80v44', 'M108 40a34 34 0 0 0 64 0'].map((d) => h('path', { d }))), G.SHAPE.map(([x, y], s) => { const i = line[s], p = team.players[i],total=keeperScoreOfRow(pack,team,i)??ovrOf(pack,p); return h('div', { class: 'spot', style: { left: `${50 + x * 1.62}%`, top: `${s ? 72 - y * 58 : 90}%` } }, button(`man-${i}`, h('span', null, h('i', { style: { '--team': s ? team.kit[0] : '#3a3f46', '--on': '#fff' } }, total), h('b', null, p[0])), hit(i), { on: picked === i, off:blocked.has(i), class: 'man', aria: `${P[p[1]].label} ${p[0]} 종합 ${total}` })); }));
  const fiveField=pack.id==='five'&&app.draftOnly&&h('div',{class:'formation five-live-court'},h('svg',{viewBox:'0 0 100 100',preserveAspectRatio:'none','aria-hidden':'true'},['M2 2H98V98H2Z','M33 2V32H67V2','M33 32A17 12 0 0 0 67 32','M12 2V14A38 52 0 0 0 88 14V2','M44 7H56','M45 2A5 5 0 0 0 55 2'].map(d=>h('path',{d}))),
    (m.tactic?.offense==='five-out'?[[50,79],[16,27],[84,27],[18,65],[82,65]]:[[50,78],[17,31],[83,31],[22,67],[55,27]]).map(([x,y],slot)=>{
      const i=line[slot],p=team.players[i],fit=p[1]===slot?'주포지션':Math.abs(p[1]-slot)===1?'인접':'불일치';return h('div',{class:'spot',style:{left:x+'%',top:y+'%'}},button(`man-${i}`,h('span',null,h('i',ratingProps(pack,ovrOf(pack,p),{'--team':team.kit[0]}),ovrOf(pack,p)),h('b',null,P[slot].id+' '+p[0]),h('small',{class:'five-court-condition'},fit+' / '+Math.round((tired?.[i]??1)*100)+'%')),hit(i),{class:'man',on:picked===i,off:blocked.has(i),aria:`${P[slot].id} ${p[0]} 종합 ${ovrOf(pack,p)}`}));
    }));
  return [h('section', null, h('h2', null, app.w.lineTitle), h('p', { class: 'say' }, picked == null ? '교체할 두 선수를 선택' : `${team.players[picked][0]} 교체 대상 선택`), field || fiveField || h('div', { class: 'rows live-five-line' }, line.map((i, s) => row(i, P[s].id))),pack.id==='eleven'&&keeperOfRow(pack,team,line[0])&&h('div',{class:'keeper-inline'},h('h3',null,`GK · ${team.players[line[0]][0]} · 종합 ${keeperScoreOfRow(pack,team,line[0])}`),keeperBars(keeperOfRow(pack,team,line[0])))), h('section', null, h('h2', null, '벤치'), h('div', { class: 'rows' }, rest.map((i) => row(i, P[team.players[i][1]].id))))];
}
const head = (app, m, top, mid) => { const { matchPack: pack } = app, us = pack.teams[m.us], them = pack.teams[m.them]; return h('div', { class: 'scorehead' }, h('div', { style: band(us.kit) }, h('b', null, us.name)), h('div', null, h('span', null, top), h('strong', null, mid)), h('div', { style: band(them.kit) }, h('b', null, them.name))); };
export function lineup(app, m, picked = null) {
  const { matchPack: pack } = app; mount('lineup', head(app, m, m.cup ? ROUNDS[app.play.cup.rounds.length] : pack.sport.levels[m.level].label || '경기', '대'), h('h1', { class: 'sr' }, '선발'), squadBox(app, m, (line) => lineup(app, { ...m, line: [line, m.line[1]] }), picked, (i) => lineup(app, m, i)), foot(button('back', '뒤로', () => (m.cup ? cup(app) : app.setup())), button('kick', '경기 시작', () => app.startGame(m), { main: true })));
}
export function pause(app, m, picked = null) { // 하프타임과 쿼터 사이
  const { G } = app, [a, b] = G.scoreOf(m); mount('break', head(app, m, G.breakText(m), `${a} : ${b}`), h('h1', { class: 'sr' }, '쉬는 시간'), m.quarters ? quarters(app, m) : numbers(app, m), squadBox(app, m, (line,updated) => { const n = updated??{ ...m, line: [line, m.line[1]] }; app.keepGame(n); pause(app, n); }, picked, (i) => pause(app, m, i)), foot(button('back', '나가기', app.hub), button('go', '이어서 뛰기', () => app.resumeGame(m, true), { main: true })));
}
const quarters = (app, m) => h('div', { class: 'scroll' }, h('table', { class: 'quarters' }, h('thead', null, h('tr', null, h('th', null, ''), m.quarters.map((_, i) => (m.phase === 'break' && i === m.part ? null : h('th', null, i < 4 ? i + 1 : `연장${i - 3}`))), h('th', null, '합계'))), h('tbody', null, [m.us, m.them].map((t, k) => h('tr', null, h('td', null, app.matchPack.teams[t].name), m.quarters.map((q, i) => (m.phase === 'break' && i === m.part ? null : h('td', null, q[k]))), h('td', null, h('b', null, m.score[k])))))));
function numbers(app, m) { // 팀 기록을 좌우로 견준다
  const rows = app.G.teamRows(m), kit = [app.matchPack.teams[m.us].kit, app.matchPack.teams[m.them].kit]; return h('div', { class: 'versusrows' }, rows.map(([label, a, b, show = String]) => h('div', null, h('b', null, show(a)), h('span', null, label), h('b', null, show(b)), h('i', { 'aria-hidden': 'true' }, h('i', { style: { width: `${a + b ? (a / (a + b)) * 100 : 50}%`, background: kit[0][0] } }), h('i', { style: { flex: 1, background: kit[1][0] } })))));
}
export function result(app, m) {
  const { matchPack: pack, G } = app, [a, b] = G.scoreOf(m), w = G.winnerOf(m), us = pack.teams[m.us], them = pack.teams[m.them], best = G.bestOf(m), bp = best && pack.teams[best.team ? m.them : m.us].players[best.row], c = m.cup ? app.play.cup : null, won = c && champion(c) === m.us;
  mount('result', h('div', { class: `final ${w === 0 ? 'win' : 'loss'}`, style: band(us.kit) }, c && h('p', null, won ? '16팀 토너먼트' : w === 0 ? `${ROUNDS[c.rounds.length]} 진출` : '토너먼트 탈락'), h('h1', null, won ? '우승' : w === 0 ? '이겼다' : w === 1 ? '졌다' : '비겼다'), h('p', { class: 'score' }, h('span', null, us.name), h('b', null, a), h('i', null, ':'), h('b', null, b), h('span', null, them.name)), G.after(m) && h('p', null, G.after(m))),
    best && h('section', { class: 'best' }, h('h2', null, '최고 선수'), h('p', null, h('b', null, bp[0]), ` ${pack.teams[best.team ? m.them : m.us].name}`), h('p', { class: 'say' }, G.bestText(best))), G.goals && m.log.length > 0 && h('ol', { class: 'goals' }, m.log.map((g) => h('li', { class: g.team ? 'them' : 'us' }, h('b', null, `${g.min}′`), h('span', null, pack.teams[g.team ? m.them : m.us].players[g.by][0], g.help >= 0 && h('small', null, ` 도움 ${pack.teams[g.team ? m.them : m.us].players[g.help][0]}`))))),
    m.quarters && quarters(app, m), app.replay?.available&&h('section',null,h('div',{class:'rows'},button('replay','하이라이트 재생',()=>app.replay.open()))), h('section', null, h('h2', null, '팀 기록')), numbers(app, m), [0, 1].map((t) => box(app, m, t)), foot(button('home', '첫 화면', app.hub), c ? button('next', '대진표', () => cup(app), { main: true }) : button('again', '다시 하기', app.setup, { main: true })));
}
function box(app, m, t) {
  const { matchPack: pack, G } = app, team = pack.teams[t ? m.them : m.us], list = Object.entries(m.pl).filter(([k]) => Number(k[0]) === t).map(([k, v]) => [team.players[Number(k.slice(2))][0], v]).sort((x, y) => G.weight(y[1]) - G.weight(x[1])); if (!list.length) return null;
  return h('section', null, h('h2', null, team.name), h('div', { class: 'scroll' }, h('table', { class: 'boxscore' }, h('thead', null, h('tr', null, h('th', null, '선수'), G.cols.map(([l]) => h('th', null, l)))), h('tbody', null, list.map(([n, v]) => h('tr', null, h('td', null, n), G.cols.map(([, f]) => h('td', null, f(v)))))))));
}
export function cup(app) {
  const { matchPack: pack, play } = app, c = play.cup, rival = rivalOf(c), champ = champion(c), levels = [c.teams, ...c.rounds.slice(0, 3)], T = (i) => pack.teams[i], live = play.cupLive;
  const pair = (r, i) => { const l = levels[r], next = c.rounds[r], [a, b] = [l[i], l[i + 1]]; return h('li', { class: a === c.us || b === c.us ? 'me' : '' }, [a, b].map((t) => h('span', { class: next ? (next[i / 2] === t ? 'won' : 'lost') : '' }, chip(T(t).kit, T(t).name)))); };
  mount('cup', h('header', { class: 'stage cuphead', style: band(T(champ >= 0 ? champ : c.us).kit) }, h('div', null, h('h1', null, champ < 0 ? ROUNDS[c.rounds.length] : champ === c.us ? '우승' : `${T(champ).name} 우승`), h('p', null, champ === c.us ? `네 번을 모두 이겼다` : c.out ? `${T(c.us).name}의 도전은 끝났다` : `${T(c.us).name} 대 ${T(rival).name}`))),
    levels.map((l, r) => h('section', null, h('h2', null, ROUNDS[r]), h('ul', { class: 'pairs' }, l.map((_, i) => (i % 2 ? null : pair(r, i)))))).reverse(),
    foot(button('home', '첫 화면', app.hub), champ < 0 ? button('next', live ? '이어서 하기' : '다음 경기', () => (live ? app.resumeGame(live) : app.prepareCup()), { main: true }) : button('new', '새 토너먼트', () => { app.dropCup(); app.setup(); }, { main: true })));
}

// Manager live tactics: stage candidate substitutions and strategy in memory; only Apply calls manager core.
export function managerTactics(app,m,dynamicPack,initial,handlers,picked=null,draft=null){
  const managerApp={matchPack:dynamicPack,G:app.G,w:app.w,say:app.say,draftOnly:true,blockedRows:handlers.subs?.out??[]},G=managerApp.G,[a,b]=G.scoreOf(m);
  draft??={line:[...m.line[0]],tactic:{...initial}};
  const render=(nextPicked=picked)=>managerTactics(app,m,dynamicPack,initial,handlers,nextPicked,draft);
  const d={...m,line:[draft.line,m.line[1]],tactic:{...draft.tactic}},fields={style:['전술',[['balanced','균형'],['attack','공격'],['defense','수비']]],tempo:['템포',[['slow','느림'],['normal','기본'],['fast','빠름']]],rotation:['로테이션',[['short','주전'],['normal','균형'],['deep','벤치']]],...(dynamicPack.id==='five'?fiveSchemeFields:{})};
  const edits=draft.line.reduce((n,id,i)=>n+(id!==m.line[0][i]?1:0),0);
  const tacticEdits=Object.keys(fields).reduce((n,k)=>n+(draft.tactic[k]!==initial[k]?1:0),0);
  const renderField=(key,[name,opts])=>h('div',{class:'settingrow'},h('h3',null,name),h('div',{class:'seg settingseg'},opts.map(([v,t])=>button(`match-tactic-${key}-${v}`,t,()=>{draft.tactic[key]=v;render(null);},{on:(draft.tactic[key]??schemeDefault(key))===v}))));
  const benchTop=document.querySelector('.match-tactic-columns>section+section')?.scrollTop??0;
  mount('manager-match-tactics',head(managerApp,m,m.phase==='break'?G.breakText(m):'일시정지',`${a} : ${b}`),
    h('header',{class:'plain manager-tactic-header'},h('h1',null,'전술 · 교체'),h('p',{class:'say'},`선발 ${edits}자리 · 전술 ${tacticEdits}개 변경 예정`),handlers.subs&&dynamicPack.id==='eleven'&&h('p',{class:'say'},`교체 ${handlers.subs.used}/5 · 교체 기회 ${handlers.subs.windows}/3`)),
    h('section',{class:'manager-tactic-panel'},Object.entries(fields).map(([key,val])=>renderField(key,val))),
    h('div',{class:'match-tactic-columns'},squadBox(managerApp,d,line=>{draft.line=[...line];render(null);},picked,i=>render(i))),
    h('section',{class:'match-tactic-exit'},h('div',{class:'rows'},button('match-tactic-save-exit','저장 후 감독 화면',handlers.exit,{note:'변경안 미적용'}))),
    foot(button('match-tactic-cancel','취소 · 재개',handlers.cancel),button('match-tactic-apply','일괄 적용 · 재개',()=>handlers.apply(draft.line,draft.tactic),{main:true})));
  const bench=document.querySelector('.match-tactic-columns>section+section');if(bench)bench.scrollTop=benchTop;
}
// Backward-compatible named export for callers outside manager live flow.
export function managerBreak(app,m,dynamicPack,next,exit,picked=null){
  managerTactics(app,m,dynamicPack,{style:'balanced',tempo:'normal',rotation:'normal'},{exit,cancel:()=>next(app.G.resume(m)),apply:(line)=>next(app.G.resume({...m,line:[line,m.line[1]]}))},picked);
}
