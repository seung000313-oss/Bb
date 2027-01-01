// Offline manager view: each button delegates to the immutable season engine. No external services.
import { newManager, managerAct, managerSquad, managerTable, managerMarket, managerFixture, managerLeaders, managerYouth, managerCareerTotals, managerLeagueCareer, managerWorldMoves, managerCompetitions, managerSchedule, bestLine } from '../../core/manager/season.mjs';
import '../../core/manager/match-news.js';
import { variantsForFact } from '../../core/career/community.mjs';
import '../reaction-stickers.js';
import { officialCalendar } from '../../core/manager/schedule.mjs';
import { button, h, mount } from '../ui.mjs';
import { fiveSchemeFields, schemeDefault } from './match.mjs';
import { band, chip, foot, statBar, keeperOfPlayer, keeperBars, GK_LABELS, ratingNumber, ratingProps } from './common.mjs';

const labels = { overview:'시즌', squad:'선수단', tactics:'전술', table:'순위표', leaders:'개인 기록', market:'이적시장', news:'뉴스', history:'통산' };
const num = (n) => Math.round(n ?? 0).toLocaleString('ko-KR');
const pos = (sport) => sport === 'five' ? ['PG','SG','SF','PF','C'] : ['GK','FB','CB','CB','FB','CM','CM','CM','WG','ST','WG'];
const coords = (sport) => sport === 'five' ? [[50,74],[19,52],[81,52],[30,28],[70,28]] : [[50,87],[15,65],[37,65],[63,65],[85,65],[24,43],[50,43],[76,43],[16,20],[50,14],[84,20]];
const storeManager = (app, m) => { app.save = { ...app.save, managers: { ...app.save.managers, [app.sport]: m } }; app.persist(); };
const selected = new Map();
const makeState = () => ({tab:'overview',picked:null,filter:'',rankKey:null,draft:null,detail:null,marketLimit:24,newsView:'news',newsQuery:'',newsOpen:null});
const fitText=(p,slot)=>p.pos===slot?'주포지션':Math.abs(pos('five').indexOf(p.pos)-pos('five').indexOf(slot))===1?'인접 포지션':'포지션 불일치';
const perGame=(p,k)=>p.gp?((p.stats?.[k]??0)/p.gp).toFixed(1):'—';
const flag = (p) => p.injury ? `부상 ${p.injury}경기` : p.energy<50?'피로':'건강';
const tableHead = cols => h('thead',null,h('tr',null,cols.map(c=>h('th',{scope:'col'},c))));
const tableWrap = (cols,rows) => h('div',{class:'scroll'},h('table',{class:'manager-table'},tableHead(cols),h('tbody',null,rows)));
function teamSelect(app,seed) {
  const pack=app.pack,state={...makeState(),calendar:'official'};
  const officialIDs=new Set((officialCalendar(pack)?.ids??[]).map(i=>pack.teams[i].id));
  if(!officialIDs.size)state.calendar='virtual';
  function render(){
    const official=state.calendar==='official', eligible=t=>!official||officialIDs.has(t.id), teams=pack.teams.map((t,i)=>[t,i]).filter(([t])=>eligible(t)&&t.name.toLowerCase().includes(state.filter.toLowerCase()));
    mount('manager',h('header',{class:'plain'},h('h1',null,`${app.w.name} 감독 모드`),h('p',null,'구단·시즌 일정 선택')),
      h('section',null,h('h2',null,'시즌 일정'),
        h('div',{class:'seg settingseg'},[[ 'official','2026/27 공식 일정' ],['virtual',pack.id==='five'?'가상 정규시즌':'가상 통합 리그']].map(([k,label])=>button(`calendar-${k}`,label,()=>{state.calendar=k;state.filter='';render();},{on:state.calendar===k,off:k==='official'&&!officialIDs.size}))),
        h('p',{class:'say',style:{'margin-top':'8px'}},official?(pack.id==='five'?'공개된 NBA 일정 80경기와 미정된 컵 경기의 가상 배정 2경기로 정규시즌 82경기.':'실제 프리미어리그 20팀, 홈·원정 38경기. 바르셀로나·바이에른·파리·레알은 가상 통합 리그에서 선택.'):(pack.id==='five'?'82경기 가상 일정 및 플레이오프.':'24개 클럽의 가상 통합 리그 46경기 및 8강 컵 대회.')),
        official&&h('p',{class:'say'},'기준 시즌 이후의 일정과 경기 결과는 가상 시뮬레이션입니다.'),
        official&&pack.calendar?.source&&h('a',{href:pack.calendar.source,rel:'noopener noreferrer',target:'_blank',class:'btn text'},'공식 일정 출처')),
      h('section',null,h('h2',null,'구단 선택'),h('input',{type:'search',class:'manager-search',placeholder:'구단 이름','aria-label':'구단 검색',value:state.filter,on:{change:e=>{state.filter=e.target.value;render();}}}),
        h('div',{class:'teamgrid'},teams.map(([t,i])=>button(`manager-start-${i}`,chip(t.kit,t.name),()=>{const m=newManager(seed(),i,pack,{calendar:state.calendar,competitions:true});if(m){storeManager(app,m);openManager(app,seed);}},{ note:official?'공식 일정':null }))),
        teams.length===0&&h('p',{class:'say'},'해당하는 구단이 없습니다.')),
      foot(button('back','게임 메뉴로',app.hub,{main:true})));
  }
  render();
}
const fixtureSource = (fixture,m) => fixture?.source==='official'?'공식 일정':fixture?.source==='simulated-cup-final'?'가상 컵 결승':fixture?.source==='simulated-cup'?'가상 컵 배정':fixture?.source==='generated'?'가상 일정':fixture?.post?'가상 포스트시즌':m.calendar==='official'&&m.year===0?'공식 기반':'가상 일정';
export function openManager(app, seed) {
  let m=app.save.managers?.[app.sport]; if(!m)return teamSelect(app,seed);
  const pack=app.pack, sport=pack.id, state=selected.get(sport)??makeState(); selected.set(sport,state);
  const team=pack.teams[m.team], money=(v)=>app.money(v), getM=()=>app.save.managers[sport], render=()=>draw();
  function act(a,message) {
    m=getM();if(m.live&&a.type!=='discardMatch'){app.say('경기 중에는 일시정지 화면에서 전술을 변경하세요.');return;}let next;
    try { next=managerAct(m,a,pack); } catch { app.say('현재 상태에서는 진행할 수 없습니다.'); return; }
    if(next===m||!next){app.say('현재 상태에서는 변경할 수 없습니다.');return;}
    storeManager(app,next); m=next; if(message)app.say(message); draw();
  }
  function tab(key) { state.tab=key;state.picked=null;state.detail=null;state.filter='';state.marketLimit=24;if(key==='tactics')state.draft={...m.tactic};draw();document.getElementById('screen').scrollTop=0; }
  const rowFor = p => h('tr',{class:p.starter?'me':''},
    h('td',null,p.pos),h('td',null,p.name),h('td',null,p.age),h('td',null,ratingNumber(pack,p.ovr)),
    h('td',null,Math.round(p.energy)),h('td',null,p.gp),h('td',null,button(`detail-${p.id}`,'관리',()=>{state.detail=p.id;state.tab='squad';draw();document.getElementById('screen').scrollTop=0;})));
  const competitions=()=>managerCompetitions(m,pack);
  const competitionBy=id=>competitions().find(c=>c.id===id);
  const competitionLabel=id=>competitionBy(id)?.label??(id==='post'?'포스트시즌':id==='regular'?'정규시즌':'대회');
  const selection=(kind,items,current,onChange)=>h('label',{class:'manager-filter'},h('span',null,kind==='competition'?'대회':kind==='history-competition'?'통산 대회':'대회'),h('select',{class:'manager-select','aria-label':kind==='history-competition'?'통산 대회':'대회 선택',on:{change:e=>onChange(e.target.value)}},items.map(c=>h('option',{value:c.id,selected:c.id===current},c.label))));
  const resultRows=rows=>tableWrap(['일정','홈','점수','원정','대회'],[...rows].reverse().map(r=>h('tr',null,h('td',null,r.date??(r.post?'PO':r.round)),h('td',null,pack.teams[r.home]?.name??'—'),h('td',null,r.score?.join(' : ')??'—',r.score?.[0]===r.score?.[1]&&r.winner!=null&&h('small',null,' · '+pack.teams[r.winner]?.name+' 승')),h('td',null,pack.teams[r.away]?.name??'—'),h('td',null,r.label??competitionLabel(r.competition??(r.post?'post':'regular'))))));
  function competitionSummary(){
    const comps=competitions();
    return h('section',{class:'manager-competitions'},h('h2',null,'대회 현황'),h('div',{class:'competition-overview'},comps.map(c=>button('competition-open-'+c.id,h('span',null,h('b',null,c.label),h('small',null,c.stageLabel??c.stage??'—')),()=>{state.competition=c.id;tab('table');},{class:'competition-tile',note:c.champion!=null&&c.stage==='종료'?pack.teams[c.champion]?.name??'—':(c.results?.length?c.results.length+'경기':'—')}))));
  }
  function overview() {
    const table=managerTable(m,pack), r=m.table[m.team], rank=table.findIndex(x=>x.i===m.team)+1, fixture=managerFixture(m,pack), last=m.results.at(-1);
    const live=m.live, g=live?.game, score=g&&app.G.scoreOf(g);
    return [
      live&&h('section',{class:'manager-live'},h('h2',null,'진행 중 경기'),h('p',{class:'scoreline'},`${pack.teams[g.us].name} ${score.join(' : ')} ${pack.teams[g.them].name}`),h('p',{class:'say'},g.phase==='over'?'종료된 경기 기록 반영 대기':app.G.partText(g)),
          h('p',{class:'say'},'안전 저장 지점에서 이어집니다.'),h('div',{class:'manager-controls'},button('manager-play',g.phase==='over'?'결과 확인':'3D 경기 이어하기',()=>app.playManagerMatch(),{main:true}),sport==='five'&&g.phase!=='over'&&button('manager-watch','2D 전술 관전',()=>app.playManagerMatch('spectator')),button('manager-discard','경기 폐기',()=>{state.discardPending=true;draw();})),
          state.discardPending&&h('div',{class:'ask'},h('p',null,'진행 중 경기만 폐기합니다. 시즌 기록은 바뀌지 않습니다.'),h('div',{class:'pair'},button('manager-discard-cancel','취소',()=>{state.discardPending=false;draw();}),button('manager-discard-confirm','폐기',()=>{state.discardPending=false;act({type:'discardMatch',expected:live.expected},'진행 중 경기를 폐기했습니다.');},{class:'danger'})))),
      h('section',null,h('div',{class:'manager-stats'},[['리그 순위',rank+'위'],['경기',r.w+r.d+r.l],['전적',`${r.w}승 ${sport==='five'?'':r.d+'무 '}${r.l}패`]].map(([l,v])=>h('div',null,h('span',null,l),h('b',null,v))))),
      !live&&h('section',null,h('h2',null,m.phase==='summary'?'시즌 결산':fixture?.label??(m.phase==='post'?'포스트시즌':'다음 경기')),
        m.phase==='summary'?h('div',null,h('p',null,`최종 ${rank}위 · ${pack.teams[m.champion]?.name??'미정'} 우승`),
            h('div',{class:'rows'},button('manager-next','다음 시즌 시작',()=>act({type:'nextSeason'},'다음 시즌이 시작됐습니다.'),{main:true})))
        :[fixture?h('div',{class:'manager-fixture'},h('div',{class:'club'},chip(pack.teams[fixture.home].kit,pack.teams[fixture.home].name)),h('span',null,'VS'),h('div',{class:'club'},chip(pack.teams[fixture.away].kit,pack.teams[fixture.away].name))):h('p',{class:'say'},'다음 대진 확정 대기'),
          fixture&&m.phase!=='summary'&&h('div',{class:'rows'},button('manager-play','직접 경기하기',()=>app.playManagerMatch(),{note:sport==='five'?'48분(12분×4) · 빠른 진행 별도':'전후반 3분씩 · 종료 시 시즌 반영',main:true}),sport==='five'&&button('manager-watch','2D 전술 관전',()=>app.playManagerMatch('spectator'),{note:'실제 경기 엔진으로 자동 진행'})),
          fixture&&h('p',{class:'say manager-fixture-date'},`${fixture.date??fixture.round+'라운드'} · ${fixtureSource(fixture,m)}${fixture.neutral?' · 중립 경기장':''}`),
          h('p',{class:'say'},m.calendar==='official'?(m.year===0?(sport==='five'?'2026/27 NBA 공식 배정 80경기 + 가상 컵 배정 2경기':'2026/27 프리미어리그 공식 38경기'):(sport==='five'?'미래 시즌 가상 82경기':'미래 시즌 프리미어리그 가상 38경기')):(sport==='five'?'NBA 형식 가상 82경기':'24개 클럽 홈/원정 46경기 · 통합 가상 리그')),
          h('div',{class:'manager-controls',style:{'margin-top':'12px'}},[[1,'한 라운드'],[5,'5라운드'],[10,'10라운드'],[99,'시즌 마무리']].map(([v,l])=>button(`advance-${v}`,l,()=>act({type:'advance',rounds:v}),{main:v===1})))],
        last&&h('p',{class:'say',style:{'margin-top':'8px'}},`직전 결과: ${pack.teams[last.home].name} ${last.score[0]} : ${last.score[1]} ${pack.teams[last.away].name}`)),
      competitionSummary(),
      m.results.length>0&&h('section',null,h('h2',null,'최근 경기'),resultRows(m.results.slice(-8))),
      m.phase==='summary'&&h('section',null,h('h2',null,sport==='five'?'드래프트 후보':'유소년 승격 후보'),h('p',{class:'say'},'새 시즌 선수 선택'),tableWrap(['포지션','선수','나이','종합','비용','선택'],managerYouth(m,pack).map(p=>h('tr',null,h('td',null,p.pos),h('td',null,p.name),h('td',null,p.age),h('td',null,ratingNumber(pack,p.ovr)),h('td',null,money(p.fee)),h('td',null,button(`draft-${p.id}`,'선택',()=>act({type:'draft',id:p.id},'선택했습니다.'),{off:m.budget<p.fee})))))),
      m.phase==='summary'&&h('section',null,h('h2',null,'시즌 시상'),tableWrap(['시상','선수','구단'],m.awards.map(a=>h('tr',null,h('td',null,a.label),h('td',null,a.name),h('td',null,pack.teams[a.team]?.name??'—')))))];
  }
  function lineupBoard(squad) {
    const by=new Map(squad.map(p=>[p.id,p])), line=m.lineup;
    function swap(id){
      if(m.live){app.say('경기 중 전술판에서 교체하세요.');return;}
      if(state.picked===id){state.picked=null;draw();return;}
      if(!state.picked){state.picked=id;draw();return;}
      const i=line.indexOf(state.picked),j=line.indexOf(id),next=[...line];
      if(i>=0&&j>=0)[next[i],next[j]]=[next[j],next[i]];
      else if(i>=0)next[i]=id;else if(j>=0)next[j]=state.picked;else{state.picked=id;draw();return;}
      state.picked=null;act({type:'lineup',ids:next},'선발 명단을 변경했습니다.');
    }
    const marks=sport==='five'?['M1 1h98v98H1z','M25 2v30a25 25 0 0 0 50 0V2','M10 2a40 45 0 0 0 80 0','M36 4h28','M0 78h100']:['M1 1h98v98H1z','M1 50h98','M50 37a13 13 0 1 0 .1 0','M26 1v15h48V1','M26 99V84h48v15'];
    return [h('div',{class:`manager-board ${sport}`},h('svg',{viewBox:'0 0 100 100',preserveAspectRatio:'none','aria-hidden':'true'},marks.map(d=>h('path',{d}))),
      coords(sport).map(([x,y],i)=>{const p=by.get(line[i]);return p&&h('div',{class:'spot',style:{left:x+'%',top:y+'%'}},button(`line-${i}`,h('span',null,h('i',ratingProps(pack,p.ovr,{'--team':team.kit[0]}),Math.round(p.ovr)),h('b',null,sport==='five'?`${pos(sport)[i]} · ${p.name}`:p.name),sport==='five'&&h('small',{class:'mg-line-cond'},`${fitText(p,pos(sport)[i])} / 체력 ${Math.round(p.energy)}`)),()=>swap(p.id),{class:'man',on:state.picked===p.id,aria:`${pos(sport)[i]} ${p.name} 종합 ${Math.round(p.ovr)}`}))})),
      h('p',{class:'say'},state.picked?`선택: ${by.get(state.picked)?.name??''} · 교체할 선수를 고르세요`:'교체할 두 선수를 선택'),
      h('div',{class:'rows'},button('best-line','최적 선발 자동 선택',()=>act({type:'lineup',ids:bestLine(m.roster,pack)},'최적 선발을 구성했습니다.'),{off:!!m.live})),
      h('h3',null,sport==='five'?'벤치 / 포지션별 뎁스':'벤치'),sport==='five'&&h('div',{class:'mg-depth-five'},pos('five').map(k=>h('span',null,h('b',null,k),h('small',null,String(squad.filter(p=>p.pos===k&&!p.injury).length)+'명 출전 가능')))),h('div',{class:'rows'},(sport==='five'?[...squad.filter(p=>!line.includes(p.id))].sort((a,b)=>pos('five').indexOf(a.pos)-pos('five').indexOf(b.pos)||b.ovr-a.ovr):squad.filter(p=>!line.includes(p.id))).map(p=>button(`bench-${p.id}`,sport==='five'?h('span',null,h('b',null,p.pos+' '+p.name),h('small',null,`체력 ${Math.round(p.energy)}% / ${perGame(p,'pts')} PPG`)):`${p.pos} · ${p.name}`,()=>swap(p.id),{on:state.picked===p.id,note:pack.id==='five'?[ratingNumber(pack,p.ovr),' / '+flag(p)]:`${Math.round(p.ovr)} · ${flag(p)}`})))];
  }
  function detail(p) {
    if(!p)return null;
    return h('section',{class:'manager-player'},h('div',{class:'manager-player-head'},h('div',null,h('h2',null,p.name),h('p',null,`${p.pos} · ${p.age}세 · ${p.years}년 계약 · ${flag(p)}`)),h('strong',null,keeperOfPlayer(pack,p)?`GK 종합 ${Math.round(p.ovr)}`:ratingNumber(pack,p.ovr))),
      h('p',{class:'note'},pack.id==='five'?[`연봉 ${money(p.pay)} / 잠재력 `,ratingNumber(pack,p.pot),` / ${p.minutes}분 출전`]:`연봉 ${money(p.pay)} · 잠재력 ${Math.round(p.pot)} · ${p.minutes}분 출전`),
      pack.sport.stats.map(s=>statBar(s.label,p.st[s.id],p.st[s.id],pack)),keeperBars(keeperOfPlayer(pack,p)),
      h('label',null,'개별 훈련',h('select',{class:'manager-select','aria-label':'훈련 방식',disabled:!!m.live,on:{change:e=>act({type:'train',id:p.id,group:e.target.value||null},'훈련 계획을 저장했습니다.')}},[h('option',{value:'',selected:!p.training},'없음'),...pack.sport.groups.map(g=>h('option',{value:g.id,selected:p.training===g.id},g.label)), ...(keeperOfPlayer(pack,p)?[h('option',{value:'gk',selected:p.training==='gk'},'GK 종합 훈련'),...Object.entries(GK_LABELS).map(([k,label])=>h('option',{value:`gk-${k}`,selected:p.training===`gk-${k}`},label))]:[])])),
      h('div',{class:'pair'},button('manager-renew','재계약',()=>act({type:'renew',id:p.id},'재계약했습니다.'),{note:money(p.pay*.3),off:!!m.live||p.years>=5||m.budget<p.pay*.3}),
        button('manager-release','방출 검토',()=>{state.release=p.id;draw();},{off:!!m.live})),
      state.release===p.id&&h('div',{class:'ask'},h('p',null,`${p.name}을(를) 방출합니다. 선수단에서 제외됩니다.`),h('div',{class:'pair'},button('cancel-release','취소',()=>{state.release=null;draw();}),button('confirm-release','방출',()=>{state.release=null;state.detail=null;act({type:'release',id:p.id},'선수단에서 제외했습니다.');},{class:'danger'}))),
      button('close-detail','상세 닫기',()=>{state.detail=null;draw();},{class:'text'}));
  }
  function squad() {
    const all=managerSquad(m,pack), p=all.find(p=>p.id===state.detail);
    return [p&&detail(p),h('section',null,h('h2',null,'전술판 · 선발'),lineupBoard(all)),h('section',null,h('h2',null,`선수단 ${all.length}명`),tableWrap(['위치','선수','나이','종합','체력','경기','관리'],all.map(rowFor)))];
  }
  function tactics() {
    state.draft??={...m.tactic};
    const fields={style:['운영 방향',[['balanced','균형'],['attack','공격'],['defense','수비']]],tempo:['경기 템포',[['slow','천천히'],['normal','일반'],['fast','빠르게']]],rotation:['선수 기용',[['short','주전 중심'],['normal','일반'],['deep','넓은 로테이션']]],...(sport==='five'?fiveSchemeFields:{})};
    const planBoard=(kind,shape,label)=>h('div',{class:'mg-plan-court'},h('b',null,label),h('svg',{viewBox:'0 0 100 100',preserveAspectRatio:'none','aria-hidden':'true'},['M1 1h98v98H1z','M25 2v30a25 25 0 0 0 50 0V2','M10 2a40 45 0 0 0 80 0','M36 4h28','M0 78h100'].map(d=>h('path',{d}))),shape.map(([x,y],i)=>h('div',{class:'mg-plan-dot '+kind,style:{left:x+'%',top:y+'%'}},h('i',null,pos('five')[i]),h('small',null,m.roster.find(p=>p.id===m.lineup[i])?.name??''))));
    const off=state.draft.offense??'adaptive',def=state.draft.defense??'man';
    const preview=sport==='five'&&h('div',{class:'mg-plan-preview'},planBoard('off',off==='five-out'?[[50,78],[13,25],[87,25],[20,65],[80,65]]:[[50,78],[13,25],[87,25],[21,65],[55,23]],off==='five-out'?'5아웃 공격':off==='four-out'?'4아웃 1인사이드':'유동적 공격'),planBoard('def',def==='zone-23'?[[34,55],[66,55],[20,29],[50,22],[80,29]]:def==='zone-32'?[[20,55],[50,62],[80,55],[32,23],[68,23]]:[[50,69],[24,50],[76,50],[30,24],[70,24]],def==='zone-23'?'2-3 지역방어':def==='zone-32'?'3-2 지역방어':'대인방어'));
    return [h('section',null,h('h2',null,'경기 플랜'),m.live&&h('p',{class:'say'},'경기 일시정지 → 전술 변경'),sport==='five'&&h('p',{class:'say'},'기본 배치 예시 / 경기 중 공 위치에 따라 자동 조정'),preview,
      Object.entries(fields).map(([key,[l,opts]])=>h('div',{class:'settingrow'},h('h3',null,l),h('div',{class:'seg settingseg'},opts.map(([v,t])=>button(`tactic-${key}-${v}`,t,()=>{state.draft[key]=v;draw();},{on:(state.draft[key]??schemeDefault(key))===v}))))),
      h('div',{class:'pair'},button('tactic-cancel','변경 취소',()=>{state.draft={...m.tactic};draw();}),button('tactic-apply','전술 적용',()=>act({type:'tactic',...state.draft},'전술을 적용했습니다.'),{main:true,off:!!m.live})))];
  }
  function standings() {
    const comps=competitions();const c=competitionBy(state.competition)??comps[0];state.competition=c?.id??'regular';const regular=c?.id==='regular',rows=c?.table??(regular?managerTable(m,pack):[]);
    const normalize=p=>Array.isArray(p)?{home:p[0],away:p[1],score:[p[2],p[3]]}:p;
    const archived=(c?.archive??[]).map(a=>({...a,pairs:(a.pairs??[]).map(normalize)}));
    const pairRows=(c?.pairs??[]).map(normalize);
    const duplicates=archived.some(a=>JSON.stringify(a.pairs)===JSON.stringify(pairRows));
    const stages=[...archived,...(pairRows.length&&!duplicates&&c?.stage!=='종료'?[{label:c?.stageLabel??c?.stage,pairs:pairRows,pending:true}]:[])];
    const stageName=a=>a.label??a.stageLabel??['플레이인 1차','8번 시드 결정','플레이오프 1R','콘퍼런스 준결승','콘퍼런스 결승','NBA 파이널'][a.stage]??'대진표';
    const calendarRows=m.phase==='season'?managerSchedule(m,pack).slice(m.round):[];
    const scheduled=c?.fixtures??((regular||c?.id==='nba-cup')?calendarRows.flatMap((rr,i)=>(rr??[]).filter(f=>(f[0]===m.team||f[1]===m.team)&&(regular?f[5]!=='final':f[5]&&!f[5].startsWith('placement'))).map(f=>({home:f[0],away:f[1],date:f[2],round:m.round+i+1,source:f[3]}))):[]);
    const awaiting=(regular||c?.id==='nba-cup')&&calendarRows.some(rr=>!rr);
    const visibleRows=regular&&sport==='five'&&state.conference&&state.conference!=='all'?rows.filter(r=>!!pack.teams[r.i].east===(state.conference==='east')):rows;
    const grouped=visibleRows.some(r=>r.group!=null);
    const groupTables=grouped?[...new Set(visibleRows.map(r=>r.group))].map(group=>({title:sport==='five'&&c?.id==='nba-cup'?(group<3?'동부 ':'서부 ')+String.fromCharCode(65+group%3)+'조':String.fromCharCode(65+group)+'조',rows:visibleRows.filter(r=>r.group===group)})):[{title:null,rows:visibleRows}];
    return h('section',{class:'manager-competition-page'},h('div',{class:'manager-comp-toolbar'},h('h2',null,'대회별 순위 · 일정'),selection('competition',comps,state.competition,v=>{state.competition=v;draw();})),
      h('div',{class:'competition-heading'},h('b',null,c?.label),h('span',null,c?.stageLabel??c?.stage??'')),
      c?.champion!=null&&c.stage==='종료'&&h('div',{class:'competition-winner'},h('small',null,'우승'),h('b',null,pack.teams[c.champion]?.name??'—')),
      regular&&sport==='five'&&h('div',{class:'seg settingseg conference-filter'},[['all','전체'],['east','동부'],['west','서부']].map(([id,l])=>button('competition-conf-'+id,l,()=>{state.conference=id;draw();},{on:(state.conference??'all')===id}))),
      groupTables.filter(g=>g.rows.length).map(g=>h('div',{class:g.title?'competition-block':null},g.title&&h('h3',null,g.title),tableWrap(['순위','구단','승',...(sport==='five'?[]:['무']),'패','득실',sport==='five'?'승률':'승점'],g.rows.map((r,i)=>h('tr',{class:r.i===m.team?'me':''},h('td',null,i+1),h('td',null,chip(pack.teams[r.i].kit,pack.teams[r.i].name)),h('td',null,r.w),sport!=='five'&&h('td',null,r.d),h('td',null,r.l),h('td',null,r.pf-r.pa),h('td',null,sport==='five'?((r.w/(r.w+r.l||1))*100).toFixed(1)+'%':r.points)))))),
      stages.map(a=>h('div',{class:'competition-block'},h('h3',null,stageName(a)),tableWrap(['구단',c?.id==='playoff'?'시리즈 승수':c?.id==='playin'?'승패':'점수','구단'],a.pairs.map(p=>h('tr',{class:(p.home===m.team||p.away===m.team)?'me':''},h('td',null,pack.teams[p.home]?.name??'—'),h('td',null,a.pending&&c?.id!=='playoff'?'예정':p.score?.join(' : ')??'—'),h('td',null,pack.teams[p.away]?.name??'—')))))),
      awaiting&&h('p',{class:'say'},'미정 대진은 추후 확정'),
      scheduled.length>0&&h('div',{class:'competition-block'},h('h3',null,'우리 팀 예정 경기'),tableWrap(['일정','홈','원정','출처'],scheduled.map(f=>h('tr',null,h('td',null,f.date??f.round??'—'),h('td',null,pack.teams[f.home]?.name??'—'),h('td',null,pack.teams[f.away]?.name??'—'),h('td',null,fixtureSource(f,m)))))),
      c?.results?.length>0&&h('div',{class:'competition-block'},h('h3',null,'우리 팀 경기 결과'),resultRows(c.results.slice(-100))),
      c?.awards?.length>0&&h('div',{class:'competition-block'},h('h3',null,'시상'),tableWrap(['구분','선수','구단'],c.awards.map(a=>h('tr',null,h('td',null,a.label),h('td',null,a.name),h('td',null,pack.teams[a.team]?.name??'—'))))),
      !rows.length&&!pairRows.length&&!c?.results?.length&&!scheduled.length&&h('p',{class:'say'},'아직 진행되지 않았습니다.'));
  }
  function leaders(){
    const comps=competitions(),chosen=competitionBy(state.leaderCompetition)??comps[0];state.leaderCompetition=chosen?.id??'regular';
    const key=state.rankKey??pack.lineLabels[0][0], list=managerLeaders(m,pack,key,state.leaderCompetition);
    const row=list.filter(p=>p.name.toLowerCase().includes(state.filter.toLowerCase())&&(!state.leaderTeam||String(p.team)===state.leaderTeam));
    return h('section',{class:'manager-record-page'},h('div',{class:'manager-comp-toolbar'},h('h2',null,'개인 기록'),selection('leader-competition',comps,state.leaderCompetition,v=>{state.leaderCompetition=v;draw();})),
      h('div',{class:'manager-filter-row'},h('label',{class:'manager-filter'},'정렬 기준',h('select',{class:'manager-select',on:{change:e=>{state.rankKey=e.target.value;draw();}}},pack.lineLabels.map(([k,l])=>h('option',{value:k,selected:k===key},l)))),
      h('label',{class:'manager-filter'},'구단',h('select',{class:'manager-select','aria-label':'개인 기록 구단',on:{change:e=>{state.leaderTeam=e.target.value;draw();}}},[h('option',{value:'',selected:!state.leaderTeam},'전체'),...pack.teams.map((t,i)=>h('option',{value:String(i),selected:state.leaderTeam===String(i)},t.name))]))),
      h('input',{type:'search',class:'manager-search',placeholder:'선수 이름 검색','aria-label':'선수 이름 검색',value:state.filter,on:{change:e=>{state.filter=e.target.value;draw();}}}),
      row.length?tableWrap(['순위','선수','구단','경기','출전(분)',...pack.lineLabels.map(([,l])=>l)],row.slice(0,100).map(p=>h('tr',{class:p.team===m.team?'me':''},h('td',null,list.indexOf(p)+1),h('td',null,p.name),h('td',null,pack.teams[p.team]?.name??''),h('td',null,p.gp),h('td',null,num(p.minutes)),pack.lineLabels.map(([k])=>h('td',null,num(p.stats[k])))))):h('p',{class:'say'},'아직 기록이 없습니다.'));
  }
  function market(){
    const rows=managerMarket(m,pack).filter(p=>[p.name,p.pos,pack.teams[p.team]?.name].some(s=>String(s).toLowerCase().includes(state.filter.toLowerCase())));
    return h('section',null,h('h2',null,'영입 후보'),h('input',{type:'search',class:'manager-search',placeholder:'선수·팀·포지션 검색','aria-label':'영입 후보 검색',value:state.filter,on:{change:e=>{state.filter=e.target.value;state.marketLimit=24;draw();}}}),
      h('p',{class:'say'},`${rows.length}명 검색 결과 · 예산 ${money(m.budget)}`),tableWrap(['포지션','선수 / 구단','나이','종합','이적료','영입'],
        rows.slice(0,state.marketLimit).map(p=>h('tr',null,h('td',null,p.pos),h('td',null,p.name,h('br'),h('small',null,pack.teams[p.team]?.name??'')),h('td',null,p.age),h('td',null,ratingNumber(pack,p.ovr)),h('td',null,money(p.fee)),
          h('td',null,button(`sign-${p.id}`,'영입',()=>act({type:'transfer',id:p.id},`${p.name} 영입 완료`),{off:!!m.live||m.budget<p.fee}))))),
      rows.length>state.marketLimit&&button('market-more','후보 더 보기',()=>{state.marketLimit+=24;draw();},{class:'text'}));
  }
  function history() {
    state.historyScope??='club';state.historyKey??=pack.lineLabels[0][0];
    const comps=competitions(),chosen=competitionBy(state.historyCompetition)??comps[0];state.historyCompetition=chosen?.id??'regular';
    const regular=state.historyCompetition==='regular',league=!regular||state.historyScope==='league';
    const base=league?managerLeagueCareer(m,pack,state.historyKey,state.historyCompetition):managerCareerTotals(m,pack).sort((a,b)=>(b.stats[state.historyKey]||0)-(a.stats[state.historyKey]||0));
    const totals=base.filter(p=>p.name.toLowerCase().includes(state.filter.toLowerCase()));
    const cupHistory=[...m.history].reverse().flatMap(r=>(r.cups??[]).map(c=>({year:r.year,...c})));
    return h('section',{class:'manager-record-page'},h('h2',null,'시즌별 구단 성적'),m.history.length?tableWrap(['시즌','순위','전적','득실','우승팀'],[...m.history].reverse().map(r=>h('tr',null,h('td',null,r.year+1),h('td',null,r.rank),h('td',null,`${r.w}승 ${r.d}무 ${r.l}패`),h('td',null,r.pf-r.pa),h('td',null,pack.teams[r.champion]?.name??'—')))):h('p',{class:'say'},'아직 완료된 시즌 없음'),
      cupHistory.length>0&&h('div',{class:'competition-block'},h('h3',null,'시즌별 대회 우승 · 시상'),tableWrap(['시즌','대회','우승팀','시상'],cupHistory.map(c=>h('tr',null,h('td',null,c.year+1),h('td',null,competitionLabel(c.id)),h('td',null,pack.teams[c.champion]?.name??'—'),h('td',null,c.awards?.map(a=>a.label+' '+a.name).join(' · ')||'—'))))),
      m.history.length>0&&h('div',{class:'manager-log'},[...m.history].reverse().slice(0,8).map(r=>h('div',{class:'manager-player'},h('h3',null,`${r.year+1}시즌 우리 팀 시상`),h('p',{class:'say'},r.awards.map(a=>a.label+' '+a.name).join(' · ')||'수상 없음')))),
      h('div',{class:'manager-comp-toolbar'},h('h2',null,'선수 통산 기록'),selection('history-competition',comps,state.historyCompetition,v=>{state.historyCompetition=v;draw();})),
      regular&&h('div',{class:'seg settingseg'},[['club','구단'],['league','리그 전체']].map(([id,label])=>button(`history-${id}`,label,()=>{state.historyScope=id;draw();},{on:state.historyScope===id}))),
      h('p',{class:'say'},regular?'정규시즌 통산 · 리그 전체는 기록 보존 시작 시점부터':'대회 통산 · 신규 대회 기록부터 누적'),
      h('select',{class:'manager-select','aria-label':'통산 기록 정렬',on:{change:e=>{state.historyKey=e.target.value;draw();}}},pack.lineLabels.map(([k,l])=>h('option',{value:k,selected:state.historyKey===k},l))),
      h('input',{type:'search',class:'manager-search',value:state.filter,placeholder:'선수 이름 검색','aria-label':'통산 선수 이름 검색',on:{change:e=>{state.filter=e.target.value;draw();}}}),
      totals.length?tableWrap(['선수',...(league?['구단']:[]),'시즌','경기','출전(분)',...pack.lineLabels.map(([,l])=>l)],totals.slice(0,100).map(p=>h('tr',null,h('td',null,p.name),league&&h('td',null,pack.teams[p.team]?.name??'—'),h('td',null,p.seasons),h('td',null,p.gp),h('td',null,num(p.minutes)),pack.lineLabels.map(([k])=>h('td',null,num(p.stats[k])))))):h('p',{class:'say'},'누적 기록 없음'));
  }
  function news(){
    const moves=managerWorldMoves(m,pack), query=String(state.newsQuery||'').normalize('NFKC').toLowerCase().trim(),talk=state.newsView==='talk',names=i=>pack.teams[i]?.name;
    const records=(m.results||[]).map((r,i)=>({id:[m.year,r.round,r.competition||'regular',r.game||0,r.home,r.away,i].join('-'),home:names(r.home),away:names(r.away),homeId:r.home,awayId:r.away,hs:r.score?.[0],as:r.score?.[1],winner:r.winner,date:r.date||('시즌 '+(m.year+1)+' / '+r.round+'라운드'),label:r.label}));
    const posts=globalThis.SignatureMatchNews.build(records,pack.id,m.seed,team.name,60);
    const fact=(topic,id,subject,club,detail,value,meta)=>({topic,sport:pack.id,id,detail,value,season:m.year+1,gp:m.round,sort:m.round,team:club,player:subject,tags:[subject,club].filter(Boolean),meta,verified:true});
    const marketFacts=moves.slice(0,24).filter(x=>names(x.from)&&names(x.to)).map(x=>fact('transfer','manager-transfer-'+x.id,x.name,names(x.to),x.name+' '+names(x.from)+'에서 '+names(x.to)+'로 이적',names(x.from)+' → '+names(x.to),{from:names(x.from),to:names(x.to)}));
    const standingsFacts=managerTable(m,pack).slice(0,12).filter(x=>x.w+x.l+x.d>0).map((x,i)=>fact('ranking','manager-rank-'+x.i,names(x.i),names(x.i),names(x.i)+' 현재 '+(i+1)+'위, '+x.w+'승 '+x.d+'무 '+x.l+'패',(i+1)+'위 '+x.w+'승 '+x.d+'무 '+x.l+'패',{rank:i+1,w:x.w,l:x.l,d:x.d}));
    for(const f of [...marketFacts,...standingsFacts]){
      const ks=['news','community'].map(k=>variantsForFact(f,k,m.seed));if(!ks[0].length||!ks[1].length)continue;
      const ix=(m.seed+f.id.length)%Math.min(ks[0].length,ks[1].length),a=ks[0][ix],t=ks[1][ix];
      posts.push({id:f.id,home:f.team,away:f.player,headline:a.title,lead:f.detail,detail:a.body,talkTitle:t.title,body:t.body,comments:t.comments,date:'시즌 '+(m.year+1),label:f.topic==='transfer'?'이적 소식':'순위표'});
    }
    const searchable=r=>[r.home,r.away,r.headline,r.talkTitle,r.body,r.lead,r.detail,...r.comments.flatMap(c=>[c.author,c.text,...(c.replies||[]).map(q=>q.text)])].join(' ').normalize('NFKC').toLowerCase();
    const shown=posts.filter(r=>!query||query.split(/\s+/).every(q=>searchable(r).includes(q)));
    const stickers=globalThis.SignatureReactionStickers;
    const comment=c=>h('div',{class:'manager-log-item comm-comment'},h('div',{class:'comm-comment-top'},h('strong',null,c.author),h('small',null,'추천 '+(c.likes||0))),c.sticker&&stickers?.has(c.sticker)?h('img',{src:stickers.src(c.sticker),alt:stickers.describe(c.sticker),width:70,height:70,loading:'lazy'}):h('p',null,c.text),(c.replies||[]).map(q=>h('div',{class:'comm-comment reply',style:{'padding-left':'16px'}},h('strong',null,q.author),h('p',null,q.text))));
    const search=h('input',{type:'search',class:'manager-search',placeholder:'구단, 선수, 기사 또는 댓글 검색','aria-label':'뉴스 검색',value:state.newsQuery||'',on:{change:e=>{state.newsQuery=e.target.value;state.newsOpen=null;draw();}}});
    return h('section',null,h('h2',null,talk?'커뮤니티':'구단 뉴스'),h('div',{class:'seg settingseg'},[['news','기사'],['talk','커뮤니티']].map(([id,l])=>button('manager-feed-'+id,l,()=>{state.newsView=id;state.newsOpen=null;draw();},{on:(state.newsView||'news')===id}))),search,
      ...shown.map(r=>h('article',{class:'manager-player manager-feed-story'},button('manager-story-'+r.id,talk?r.talkTitle:r.headline,()=>{state.newsOpen=state.newsOpen===r.id?null:r.id;draw();},{class:'text manager-feed-title'}),h('small',null,[r.date,r.label,talk?'댓글 '+r.comments.length:'게임 내 경기 기록'].filter(Boolean).join(' / ')),state.newsOpen===r.id&&h('div',null,...(talk?r.body.split('\n'):[r.lead,r.detail]).map(t=>h('p',null,t)),talk&&h('div',{class:'comm-thread manager-feed-thread'},r.comments.map(comment))))),
      !shown.length&&h('p',{class:'say'},query?'검색 결과 없음':'완료된 경기부터 기사와 커뮤니티 글이 자동 생성됩니다.'),
      !talk&&moves.filter(x=>!query||[x.name,names(x.from),names(x.to)].join(' ').toLowerCase().includes(query)).length>0&&h('div',{class:'manager-player'},h('h3',null,'리그 이적'),tableWrap(['선수','이전 구단','새 구단'],moves.filter(x=>!query||[x.name,names(x.from),names(x.to)].join(' ').toLowerCase().includes(query)).map(x=>h('tr',null,h('td',null,x.name),h('td',null,names(x.from)),h('td',null,names(x.to)))))),
      !talk&&h('ul',{class:'manager-log'},m.news.filter(n=>!query||n.text.toLowerCase().includes(query)).map(n=>h('li',null,h('small',null,'시즌 '+(n.year+1)+' / '+n.round+'라운드'),h('p',null,n.text)))));
  }
  const pages={overview,squad,tactics,table:standings,leaders,market,history,news};
  function draw() {
    m=getM();
    mount('manager',h('header',{class:'manager-top',style:band(team.kit)},h('div',null,h('p',null,`${app.w.name} · 감독 모드`),h('h1',null,team.name),h('p',null,`시즌 ${m.year+1} · ${m.calendar==='official'?(m.year===0?'2026/27 공식 일정':'가상 미래 일정'):'가상 리그'} · ${m.phase==='season'?'정규시즌':m.phase==='post'?'포스트시즌':'시즌 결산'}`)),h('div',{class:'balance'},h('span',null,'구단 예산'),h('b',null,money(m.budget)))),
      h('nav',{class:'manager-nav','aria-label':'감독 메뉴'},Object.entries(labels).map(([id,l])=>button(`manager-tab-${id}`,l,()=>tab(id),{on:state.tab===id}))),
      pages[state.tab](),
      foot(button('manager-home','게임 메뉴로',app.hub,{main:true})));
  }
  draw();
}
