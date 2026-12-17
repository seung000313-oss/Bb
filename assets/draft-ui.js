
let DRAFT=null,DRAFT_CHECKED=false;
const DRAFT_POS={SP:'선발',RP:'구원',C:'포수','1B':'1루수','2B':'2루수','3B':'3루수',SS:'유격수',LF:'좌익수',CF:'중견수',RF:'우익수',DH:'지명타자'};
const draftSeed=()=>crypto.getRandomValues(new Uint32Array(1))[0];
const draftClubName=t=>t.id.replace(/^\d{4}\s+/,'');
const nameKey=n=>n.replace(/^'?\d{2,4}\s*/,'').replace(/\((투|타)\)$/,'').replace(/[\s\-]/g,'');
// 12/17: 드래프트 출현 선수 범위(KBO 연도, MLB·NPB·올스타 포함 여부). 기본값은 예전과 같은 목록(올스타 제외).
const DRAFT_POOL_KEY='dny_draft_pool';
function draftKind(id){
  const g=CLUB_GROUP[id]||'';
  if(SEASON_META.has(id))return /\bMLB\b/.test(g)?'mlb':/\bNPB\b/.test(g)?'npb':'kbo';
  return /올스타/.test(g)?'allstar':null;
}
function draftKboYears(){return [...new Set([...SEASON_META].filter(([id])=>draftKind(id)==='kbo').map(([,y])=>y))].filter(Number.isInteger).sort((a,b)=>a-b)}
function draftPoolDefault(){const ys=draftKboYears();return {from:ys[0]??0,to:ys[ys.length-1]??0,mlb:true,npb:true,allstar:false}}
function draftPoolClean(p){   // 저장값·상대 패킷은 믿지 않는다: 정수 연도는 범위 안으로, 나머지는 불리언만
  const d=draftPoolDefault();
  if(!p||typeof p!=='object'||Array.isArray(p))return d;
  const year=v=>Number.isInteger(v)?Math.min(d.to,Math.max(d.from,v)):null;
  let from=year(p.from)??d.from,to=year(p.to)??d.to;
  if(from>to)[from,to]=[to,from];
  const flag=k=>typeof p[k]==='boolean'?p[k]:d[k];
  return {from,to,mlb:flag('mlb'),npb:flag('npb'),allstar:flag('allstar')};
}
function draftPoolLabel(p){
  const d=draftPoolDefault(),parts=['KBO '+(p.from===d.from&&p.to===d.to?'전체':p.from===p.to?p.from:p.from+'~'+p.to)];
  if(p.mlb)parts.push('MLB');if(p.npb)parts.push('NPB');if(p.allstar)parts.push('올스타');
  return parts.join(' · ');
}
function draftCatalogue(pool){
  pool=draftPoolClean(pool);
  const canonical=new Map(),allstars=pool.allstar?Object.keys(CLUB_GROUP).filter(id=>draftKind(id)==='allstar').map(id=>[id,'올스타']):[];
  for(const [team,year] of [...SEASON_META,...allstars]){   // 이름 정리는 예전처럼 전체 시즌 기준(범위에 따라 카드 키가 바뀌지 않게)
    for(const row of CLUB_ROWS.get(team)||[]){
      if(!row.playerId)continue;
      const k=year+'|'+nameKey(row.name)+'|'+row.isP;
      if(!canonical.has(k))canonical.set(k,new Set());
      canonical.get(k).add(row.playerId);
    }
  }
  const inPool=([id,year])=>{const kind=draftKind(id);return kind==='kbo'?year>=pool.from&&year<=pool.to:kind==='mlb'?pool.mlb:kind==='npb'?pool.npb:kind==='allstar'};
  const teams=[];
  for(const [id,year] of [...SEASON_META,...allstars].filter(inPool)){
    const roster=CLUB_ROWS.get(id)||[],seen=new Set(),cards=[];
    for(const row of roster){
      const k=year+'|'+nameKey(row.name)+'|'+row.isP,aliases=canonical.get(k);
      const player=row.playerId||(aliases?.size===1?[...aliases][0]:nameKey(row.name));
      const key=year+'|'+(row.isP?'P':'B')+'|'+player;
      if(seen.has(key))continue;
      const actual=(BPOS[row.name]||'').split(',').filter(p=>BaseballDraft.BAT.includes(p));
      const positions=row.isP?BaseballDraft.ARMS.includes(row.role)?[row.role]:[]:
        [...new Set(row.nat??[row.pos,...actual])].filter(p=>BaseballDraft.BAT.includes(p));
      if(!positions.length)continue;
      seen.add(key);cards.push({key,row,positions});
    }
    cards.sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0);
    if(cards.length)teams.push({id,year,cards});
  }
  const order=t=>typeof t.year==='number'?t.year:1e4;   // 올스타는 맨 뒤
  return teams.sort((a,b)=>order(a)-order(b)||(a.id<b.id?-1:a.id>b.id?1:0));
}
function draftPoolCheck(teams){   // 11개 포지션을 서로 다른 카드로 한 번에 채울 수 있는지(이분 매칭)
  const positions=[...BaseballDraft.BAT,...BaseballDraft.ARMS],by=Object.fromEntries(positions.map(p=>[p,[]]));
  let cards=0;
  for(const t of teams)for(const c of t.cards){cards++;for(const p of c.positions)by[p]?.push(c.key)}
  const owner=new Map(),seen=new Set();
  const place=pos=>{for(const key of by[pos]){if(seen.has(key))continue;seen.add(key);const o=owner.get(key);if(o===undefined||place(o)){owner.set(key,pos);return true}}return false};
  const short=positions.filter(pos=>{seen.clear();return !place(pos)});
  return {ok:!short.length,short,teams:teams.length,cards};
}
function draftPoolModal(mode){
  const ys=draftKboYears(),saved=draftPoolClean(LS.get(DRAFT_POOL_KEY,null));
  const opts=v=>ys.map(y=>'<option value="'+y+'"'+(y===v?' selected':'')+'>'+y+'</option>').join('');
  const kinds=k=>[...SEASON_META.keys()].filter(id=>draftKind(id)===k).length;
  modal('<h3>드래프트 선수 범위</h3><div class="draft-pool">'+
    '<fieldset><legend>KBO 연도</legend><label>시작 <select id="dpFrom">'+opts(saved.from)+'</select></label><span>~</span><label>끝 <select id="dpTo">'+opts(saved.to)+'</select></label></fieldset>'+
    '<label class="draft-check"><input type="checkbox" id="dpMlb"'+(saved.mlb?' checked':'')+'>MLB 포함 <small>2026 · '+kinds('mlb')+'개 구단</small></label>'+
    '<label class="draft-check"><input type="checkbox" id="dpNpb"'+(saved.npb?' checked':'')+'>NPB 포함 <small>2026 · '+kinds('npb')+'개 구단</small></label>'+
    '<label class="draft-check"><input type="checkbox" id="dpAll"'+(saved.allstar?' checked':'')+'>올스타 팀 포함 <small>KBO·MLB·NPB 시대별 올스타, 국가대표</small></label>'+
    '<p class="draft-status" id="dpInfo" role="status"></p></div>'+
    '<div class="row playbar"><button type="button" class="btn gray" id="dpCancel">취소</button><button type="button" class="btn gold" id="dpGo">드래프트 시작</button></div>',el=>{
      const read=()=>draftPoolClean({from:+el.querySelector('#dpFrom').value,to:+el.querySelector('#dpTo').value,
        mlb:el.querySelector('#dpMlb').checked,npb:el.querySelector('#dpNpb').checked,allstar:el.querySelector('#dpAll').checked});
      const paint=()=>{
        const pool=read(),check=draftPoolCheck(draftCatalogue(pool)),info=el.querySelector('#dpInfo');
        info.textContent=check.ok?draftPoolLabel(pool)+' · 시즌 팀 '+check.teams+'개 · 선수 카드 '+check.cards+'장':
          '선수가 모자라요: '+check.short.map(p=>DRAFT_POS[p]).join(' · ')+' 자리를 채울 카드가 없어요. 범위를 넓혀 주세요.';
        info.classList.toggle('draft-warn',!check.ok);
        el.querySelector('#dpGo').disabled=!check.ok;
      };
      el.querySelectorAll('select,input').forEach(x=>x.onchange=paint);paint();
      el.querySelector('#dpCancel').onclick=closeModal;
      el.querySelector('#dpGo').onclick=()=>{
        const pool=read();if(!draftPoolCheck(draftCatalogue(pool)).ok)return paint();
        LS.set(DRAFT_POOL_KEY,pool);draftStart(mode,pool);
      };
    });
}
function draftMessages(reason){
  if(!reason)return '';
  switch(reason.type){
    case 'duplicate':return '이미 선택한 시즌 카드';
    case 'filled':return DRAFT_POS[reason.pos]+' 선발 완료';
    default:return '등록할 수 없는 포지션';
  }
}
function draftOrder(roster){return {...roster,lineup:battingOrder(roster.lineup)}}
function draftRefreshNotice(){
  modal('<h3>11인 드래프트 안내</h3><p>양쪽 모두 게임을 새로고침한 뒤 방에 다시 들어와 주세요.</p><button class="btn" id="draftNoticeClose">닫기</button>',
    el=>el.querySelector('#draftNoticeClose').onclick=closeModal);
}
function draftBegin(mode){
  if(mode==='pvp'&&NET.draftSize!==BaseballDraft.SIZE){draftRefreshNotice();return}
  draftPoolModal(mode);
}
function draftStart(mode,pool){
  pool=draftPoolClean(pool);
  const teams=draftCatalogue(pool);
  const id=String(draftSeed())+'-'+Date.now(),seed=draftSeed(),opponentSeed=draftSeed();
  const state={id,teams,pool,mode,seed,opponentSeed,game:{first:S.first,innings:S.innings,park:PARK.id},phase:'spin',local:new BaseballDraft.Draft(teams,seed)};
  DRAFT=state;closeModal();
  if(mode==='pvp'){
    netSend({t:'draft-start',id,size:BaseballDraft.SIZE,seed:opponentSeed,game:state.game,pool});
  }else{
    setTimeout(()=>{if(DRAFT!==state)return;state.opponent=BaseballDraft.auto(teams,opponentSeed);if(!state.opponent){draftError(state);return}if(state.phase==='ready')draftScreen(state)},0);
  }
  draftRound(state);
}
function draftError(state){
  if(DRAFT!==state)return;
  state.phase='failed';
  overlay('<h3>드래프트를 계속할 수 없어요</h3><p>등록 가능한 팀 또는 선수가 부족합니다.</p><button class="btn" id="draftCancel">설정으로</button>',
    el=>el.querySelector('#draftCancel').onclick=()=>draftAbort(state));
}
function draftAbort(state,notify=true){
  if(DRAFT!==state)return;
  if(notify&&state.mode==='pvp')netSend({t:'draft-cancel',id:state.id});
  DRAFT=null;clearInterval(state.spin);clearTimeout(state.timer);closeModal();showSetup();
}
function draftRound(state){
  const round=state.local.draw();
  if(!round){draftError(state);return}
  state.phase='spin';draftScreen(state);
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const advance=(values,selector,final,ms,next)=>{
    if(DRAFT!==state)return;
    const node=$(selector);let i=0;
    if(!reduced)state.spin=setInterval(()=>{node.textContent=values[i++%values.length]},80);
    state.timer=setTimeout(()=>{
      clearInterval(state.spin);if(DRAFT!==state)return;node.textContent=final;next();
    },reduced?120:ms);
  };
  advance(round.years,'#draftYear',round.year,630,()=>advance(round.clubs.map(draftClubName),'#draftClub',draftClubName(round.team),670,()=>{
    state.phase='pick';draftScreen(state);$('#draftPickTitle')?.focus();
  }));
}
function draftSelect(state,round,card,pos){
  if(DRAFT!==state||state.phase!=='pick'||!state.local.pick(round,card,pos))return;
  state.phase='spin';
  if(!state.local.complete){draftRound(state);return}
  state.phase='ready';
  if(state.mode==='pvp'&&!NET.host)netSend({t:'draft-ready',id:state.id,picks:state.local.log()});
  draftScreen(state);
  if(state.mode==='pvp'&&NET.host)draftIntroIfReady(state);
}
function draftScreen(state){
  if(DRAFT!==state)return;
  const draft=state.local,round=draft.round,ready=state.phase==='ready',pvp=state.mode==='pvp';
  const missing=[...draft.missingBatters,...draft.missingArms].map(p=>DRAFT_POS[p]).join(' · ');
  let content='';
  if(state.phase==='pick'){
    const ovr=c=>typeof ovrOf==='function'?ovrOf(c.row,round.team.id)||0:0;   // 12/11: 오버롤 표시·높은 순 정렬(뽑기 인덱스는 원래 순서 i 유지)
    const rows=round.team.cards.map((card,i)=>({card,i,o:ovr(card)})).sort((a,b)=>b.o-a.o||a.i-b.i).map(({card,i,o})=>{
      const badges=card.positions.map(pos=>{
        const reason=draftMessages(draft.reason(card,pos));
        return '<button type="button" data-choose="'+i+'" data-pos="'+pos+'" '+(reason?'disabled':'')+'>'+DRAFT_POS[pos]+(reason?'<small>'+esc(reason)+'</small>':'')+'</button>';
      }).join('');
      const r=card.row,stat=r.isP?'제구 '+r.control+' · 구위 '+r.stuff:'컨택 '+r.contact+' · 파워 '+r.power;
      return '<li><div><b><span class="draft-ovr">'+o+'</span>'+esc(draftName(r,round.team.id))+'</b><small>'+esc(stat)+'</small></div><div class="draft-positions">'+badges+'</div></li>';
    }).join('');
    content='<h4 id="draftPickTitle" tabindex="-1">선수 한 명 선택</h4><ul class="draft-players">'+rows+'</ul>';
  }
  if(ready){
    const text=pvp?(state.opponent?'상대 선발 명단을 준비 중입니다.':'상대가 선수를 선택 중입니다.'):state.opponent?'양쪽 스쿼드가 완성됐습니다.':'COM이 선수를 선택 중입니다.';
    content='<p class="draft-status" role="status">'+text+'</p><ol class="draft-summary">'+draft.picks.map(p=>'<li>'+esc(draftName(p.card.row,p.team))+' <small>'+DRAFT_POS[p.pos]+' · '+esc(typeof n9TeamName==='function'?n9TeamName(p.team):p.team)+'</small></li>').join('')+'</ol>';
  }
  overlay('<section class="draft-ui"><div class="draft-head"><h3>144-0-0 드래프트</h3><button type="button" class="btn sm gray" id="draftCancel">취소</button></div>'+
    '<div class="draft-track"><span>'+ (ready?'스쿼드 완성':'라운드 '+(round?.no||1)+'/'+BaseballDraft.SIZE)+'</span><span>타자 '+draft.bat+'/'+BaseballDraft.BAT.length+'</span><span>투수 '+draft.pit+'/'+BaseballDraft.ARMS.length+'</span></div>'+
    '<p class="draft-needs">필수 포지션 '+(missing||'충족')+(state.pool?' · 범위 '+esc(draftPoolLabel(state.pool)):'')+'</p>'+
    (round?'<div class="draft-roll" role="status"><div><small>연도</small><b id="draftYear">'+(state.phase==='pick'?round.year:'—')+'</b></div><div><small>구단</small><b id="draftClub">'+(state.phase==='pick'?esc(draftClubName(round.team)):'—')+'</b></div></div>':'')+
    content+(ready&&!pvp?'<div class="row playbar"><button type="button" class="btn gold" id="draftPlay" '+(state.opponent?'':'disabled')+'>Play ball</button></div>':'')+
    '</section>',el=>{
      // Retain the interactive state for exactly one pick from the visible round.
      el.querySelector('#draftCancel').onclick=()=>draftAbort(state);
      el.querySelectorAll('[data-choose]').forEach(button=>button.onclick=()=>draftSelect(state,round.no,round.team.cards[+button.dataset.choose].key,button.dataset.pos));
      const play=el.querySelector('#draftPlay');if(play)play.onclick=()=>draftLocalPlay(state);
    });
  $('#ovp').scrollTop=0;
}
function draftLabels(state){
  return state.mode==='pvp'?[myNick()||'방장',NET.opp||'참가자']:['내 드래프트','COM 드래프트'];
}
function draftLocalPlay(state){
  if(DRAFT!==state||!state.local.complete||!state.opponent?.complete||state.phase!=='ready')return;
  const rosters=[state.local,state.opponent].map(x=>draftOrder(x.roster()));
  const names=draftLabels(state);
  DRAFT=null;startGame({rosters,names});$('#ovp #go')?.click();
}
// v10.5.3: 드래프트 화면 이름도 라인업과 같은 'YY 한글 이름
function draftName(row,team){return typeof n9LineupName==='function'?n9LineupName(row,team||row?.dbTeam||row?.team):String(row?.name||'')}
function draftIntro(state,roster,name){
  const clean=roster.lineup.map(x=>'<li><span>'+esc(draftName(x))+'</span><b>'+esc(DRAFT_POS[x.pos])+'</b></li>');
  const pitcher=roster.pitchers[0];
  state.phase='intro';
  closeModal();
  overlay('<section class="draft-intro"><h3>상대 선발 명단</h3><p>'+esc(name)+'</p><ol>'+clean.join('')+'</ol><div class="draft-starter"><span>'+esc(draftName(pitcher))+'</span><b>선발투수</b></div><p role="status" id="draftCountdown">경기 준비 중</p></section>');
  $('#ovp').scrollTop=0;
}
function draftIntroIfReady(state){
  if(DRAFT!==state||state.phase!=='ready'||!state.local.complete||!state.opponent?.complete)return;
  state.phase='handshake';
  netSend({t:'draft-intro',id:state.id,picks:state.local.log(),seed:state.seed});
}
function draftCountdown(state){
  const end=Date.now()+6000;
  const tick=()=>{
    if(DRAFT!==state)return;
    const el=$('#draftCountdown');if(el)el.textContent='경기 시작까지 '+Math.max(1,Math.ceil((end-Date.now())/1000))+'초';
  };
  tick();state.spin=setInterval(tick,170);
}
const CLOSED_DRAFTS=new Set();
function draftPacket(m,host){
  if(typeof m.t!=='string'||!m.t.startsWith('draft-'))return false;
  if(!NET.on||MODE!=='pvp'||typeof m.id!=='string'||!/^[0-9]+-[0-9]+$/.test(m.id))return true;
  const state=DRAFT;
  if(m.t==='draft-start'&&!host&&!state&&!G&&!CLOSED_DRAFTS.has(m.id)&&Number.isInteger(m.seed)){
    if(m.size!==BaseballDraft.SIZE){
      CLOSED_DRAFTS.add(m.id);netSend({t:'draft-cancel',id:m.id});draftRefreshNotice();return true;
    }
    const pool=draftPoolClean(m.pool),teams=draftCatalogue(pool);   // 방장이 고른 범위(없으면 예전 기본 목록)
    DRAFT={id:m.id,teams,pool,mode:'pvp',game:m.game,phase:'spin',local:new BaseballDraft.Draft(teams,m.seed)};
    closeModal();if(!draftPoolCheck(teams).ok){draftError(DRAFT);return true}draftRound(DRAFT);return true;
  }
  if(!state||m.id!==state.id)return true;
  if(m.t==='draft-cancel'){CLOSED_DRAFTS.add(state.id);draftAbort(state,false);return true}
  if(m.t==='draft-ready'&&host&&!state.opponent){
    const valid=BaseballDraft.replay(state.teams,state.opponentSeed,m.picks);
    if(valid){state.opponent=valid;draftIntroIfReady(state)}
  }else if(m.t==='draft-intro'&&!host&&state.phase==='ready'&&state.local.complete&&Number.isInteger(m.seed)){
    const rival=BaseballDraft.replay(state.teams,m.seed,m.picks);
    if(!rival)return true;
    draftIntro(state,draftOrder(rival.roster()),NET.opp||'방장');draftCountdown(state);
    netSend({t:'draft-ack',id:state.id});
  }else if(m.t==='draft-ack'&&host&&state.phase==='handshake'&&state.opponent){
    draftIntro(state,draftOrder(state.opponent.roster()),NET.opp||'참가자');draftCountdown(state);
    state.timer=setTimeout(()=>{
      if(DRAFT!==state||!NET.on)return;
      clearInterval(state.spin);CLOSED_DRAFTS.add(state.id);DRAFT=null;
      const rosters=[state.local,state.opponent].map(x=>draftOrder(x.roster()));
      startGame({rosters,names:draftLabels(state),synchronized:true,game:state.game});netTick();
    },6000);
  }
  return true;
}
