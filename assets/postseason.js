/* ===== v7.4 가을야구 모드 (KBO 포스트시즌) =====
   최대 5팀 · 시드 = 고른 순서(1~5위). 와일드카드(4위 1승 안고 시작, 최대 2경기) → 준플레이오프(5판 3선승) → 플레이오프(5판 3선승) → 한국시리즈(7판 4선승)
   풀리그: 모든 경기 진행(내 팀 경기는 직접, COM끼리는 시뮬레이션) · 파이널: 시리즈마다 동률을 가정하고 최종전 단판만
   경기 모드(나 vs COM, 드래프트 불가)와 PvP(최대 5명, 사람끼리 경기는 PvP·드래프트 가능)에서만 열 수 있음 */
const PS_KEY='dny_ps_v1';
let PS=null;
const PS_FMT={WC:{name:'와일드카드 결정전',full:{hi:1,lo:2,max:2},home:()=>true},
  SPO:{name:'준플레이오프',full:{hi:3,lo:3,max:5},home:n=>[1,2,5].includes(n)},
  PO:{name:'플레이오프',full:{hi:3,lo:3,max:5},home:n=>[1,2,5].includes(n)},
  KS:{name:'한국시리즈',full:{hi:4,lo:4,max:7},home:n=>[1,2,6,7].includes(n)}};
const PS_FINALG={WC:2,SPO:5,PO:5,KS:7};   // 파이널 모드: 동률 가정 최종전 번호
function psSave(){try{localStorage.setItem(PS_KEY,JSON.stringify(PS))}catch(e){}}
function psLoad(){try{PS=JSON.parse(localStorage.getItem(PS_KEY)||'null')}catch(e){PS=null}return PS}
function psClear(){PS=null;try{localStorage.removeItem(PS_KEY)}catch(e){}}
function psActive(){return!!(PS&&!PS.champ)}
function psTeam(i){return PS.teams[i]}
function psName(i){const t=PS.teams[i];return t?t.club:'-'}
// v10.5.3: 화면 표시만 2026 KBO 팀을 '2026 두산'처럼(저장·매칭 키는 psName 그대로)
function psTeamLabel(c){return typeof n9TeamName==='function'?n9TeamName(c):String(c??'')}
function psLabel(i){return psTeamLabel(psName(i))}
function psCtrlTxt(t){return t.ctrl==='me'||(typeof PSN!=='undefined'&&PSN.on&&t.ctrl===PSN.cid)?'나':t.ctrl==='com'?'COM':(t.nick||'참가자')}
// 대진: 팀 수에 따라 단계가 줄어듦(5팀: WC부터, 4팀: 준PO부터, 3팀: PO부터, 2팀: KS만)
function psBuild(teams,mode,opt){const n=teams.length;
  const ks=n>=5?['WC','SPO','PO','KS']:n===4?['SPO','PO','KS']:n===3?['PO','KS']:['KS'];
  const hiSeed={WC:3,SPO:2,PO:1,KS:0};
  const series=ks.map((k,j)=>({k,hi:k==='WC'?3:hiSeed[k],lo:j===0?(k==='WC'?4:k==='SPO'?3:k==='PO'?2:1):null,w:[0,0],games:[],done:false,winner:null}));
  PS={id:Date.now(),mode,teams:teams.map((t,i)=>Object.assign({seed:i+1,gp:0},t)),series,champ:null,innings:opt.innings,park:opt.park,net:!!opt.net,at:new Date().toISOString().slice(0,10)};
  psSave();return PS}
function psNeed(s){if(PS.mode==='final')return{hi:1,lo:1,max:1};return PS_FMT[s.k].full}
function psCur(){return PS.series.find(s=>!s.done)||null}
// 다음 경기: {s, n(차전), home(팀 인덱스), away}
function psNext(){const s=psCur();if(!s||s.lo==null)return null;const need=psNeed(s),n=PS.mode==='final'?PS_FINALG[s.k]:s.games.length+1;
  const hiHome=PS.mode==='final'?true:PS_FMT[s.k].home(n);return{s,n,home:hiHome?s.hi:s.lo,away:hiHome?s.lo:s.hi}}
function psRecord(s,g){s.games.push(g);const wi=g.sh>g.sa?g.home:g.sa>g.sh?g.away:s.hi;   // 무승부(최대 연장 뒤)는 상위 시드
  s.w[wi===s.hi?0:1]++;const need=psNeed(s);
  if(s.w[0]>=need.hi||s.w[1]>=need.lo||s.games.length>=need.max){s.done=true;s.winner=s.w[0]>=need.hi||(s.games.length>=need.max&&s.w[0]>=s.w[1])?s.hi:s.lo;
    const j=PS.series.indexOf(s),nx=PS.series[j+1];if(nx)nx.lo=s.winner;else PS.champ={club:psName(s.winner),idx:s.winner,opp:psName(s.winner===s.hi?s.lo:s.hi),score:`${Math.max(...s.w)}-${Math.min(...s.w)}`,draft:!!g.draft}}
  psSave()}
/* --- COM끼리 경기 시뮬레이션: 타선(컨택·파워)·선발·불펜 능력으로 기대 득점 → 포아송 --- */
function psStr(club,gp){const r=rosterFromClub(club);if(!r)return{bat:60,sp:60,bp:60};const all=[...r.lineup,...r.bench].filter(Boolean);
  const bat=all.map(d=>(+d.contact||50)*0.55+(+d.power||50)*0.45).sort((a,b)=>b-a).slice(0,9);
  const ps=r.pitchers||[],sps=ps.filter(p=>p.role==='SP');const sp=(sps.length?sps:ps)[(gp||0)%Math.max(1,Math.min(4,(sps.length?sps:ps).length))]||{};
  const q=p=>((+p.stuff||55)+(+p.control||55))/2,bp=ps.filter(p=>p!==sp).map(q).sort((a,b)=>b-a).slice(0,5);
  return{bat:bat.reduce((a,b)=>a+b,0)/Math.max(1,bat.length),sp:q(sp),bp:bp.reduce((a,b)=>a+b,0)/Math.max(1,bp.length),spName:sp.name||''}}
function psPois(l){let L=Math.exp(-l),k=0,p=1;do{k++;p*=Math.random()}while(p>L);return k-1}
function psSim(awayClub,homeClub,ga,gh,inn){const A=psStr(awayClub,ga),H=psStr(homeClub,gh),N=(inn||9)/9;
  const lam=(b,pp,home)=>Math.max(0.5,4.4*N*Math.pow(b/62,1.8)*Math.pow(62/((pp.sp*0.62+pp.bp*0.38)||62),1.5)*(home?1.04:1));
  let sa=psPois(lam(A.bat,H,false)),sh=psPois(lam(H.bat,A,true)),xi=0;
  while(sa===sh&&xi<3){xi++;const a=psPois(lam(A.bat,H,false)/9*(xi>2?2.2:1)),h=psPois(lam(H.bat,A,true)/9*(xi>2?2.2:1));sa+=a;sh+=h}   // 연장 2이닝 + 승부치기 1이닝, 그래도 동점이면 무승부
  return{sa,sh,inn:(inn||9)+xi,spA:A.spName,spH:H.spName}}
// COM 경기들을 사람 경기 전까지 진행
function psAuto(stopAtHuman=true){let k=0;for(;;){const g=psNext();if(!g)break;const ta=psTeam(g.away),th=psTeam(g.home);
    if(stopAtHuman&&(ta.ctrl!=='com'||th.ctrl!=='com'))break;
    const r=psSim(ta.club,th.club,ta.gp,th.gp,PS.innings);ta.gp++;th.gp++;
    psRecord(g.s,{n:g.n,away:g.away,home:g.home,sa:r.sa,sh:r.sh,inn:r.inn,sim:true});if(++k>40)break}
  return k}
/* --- 내 경기 시작: 선발 로테이션(정규 선발 4명 순환), 와일드카드·드래프트 없이 --- */
function psRotate(i,gp){const r=S.rosters[i];if(!r||!r.pitchers)return;const sps=r.pitchers.filter(p=>p.role==='SP').slice(0,4);if(!sps.length)return;
  const sp=sps[(gp||0)%sps.length];r.pitchers=[sp,...r.pitchers.filter(p=>p!==sp)]}
function psPlay(){const g=psNext();if(!g)return psBracket();const ta=psTeam(g.away),th=psTeam(g.home);
  const mine=psnMine(ta)?g.away:g.home,opp=mine===g.away?g.home:g.away;
  setClub(0,psName(mine),{specials:false});S.names[0]=psName(mine);setClub(1,psName(opp),{specials:false});S.names[1]=psName(opp);
  psRotate(0,psTeam(mine).gp);psRotate(1,psTeam(opp).gp);S.first=mine===g.away?0:1;S.innings=PS.innings||S.innings;
  if(PS.park&&typeof setPark==='function')setPark(PS.park);
  setMode('game');closeModal();if(!startGame(null,{specials:false}))return;G.ps={id:PS.id,k:g.s.k,n:g.n,away:g.away,home:g.home};
  showBanner(`${PS_FMT[g.s.k].name} ${PS.mode==='final'?'최종전':g.n+'차전'}`,'ball',`${psLabel(g.away)} @ ${psLabel(g.home)}`)}
// 경기 끝(endGame에서 호출): 결과 기록
function psAfterGame(){if(!G)return;if(!G.ps&&PSG)G.ps=Object.assign({},PSG);if(!G.ps||!PS||G.ps.id!==PS.id||G.ps.done)return;G.ps.done=true;
  if(NET.on&&!NET.host)return;   // 1:1 PvP 참가자는 보고하지 않음(방장이 보고)
  // 사람 팀이 어느 쪽인지로 원정·홈 점수 매칭(1:1 PvP·드래프트에선 A/B 팀 = 방장/참가자)
  const ma=psnMine(psTeam(G.ps.away)),A=G.teams[0],B=G.teams[1],a=[tot(ma?A:B),tot(ma?B:A)];   // A팀(G.teams[0]) = 내 팀(경기 모드) 또는 1:1 PvP 방장 팀
  const r={k:G.ps.k,n:G.ps.n,sa:a[0],sh:a[1],inn:G.inning,draft:!!G.draft};PSG=null;
  if(PS.net)return psnReport(r);
  const s=PS.series.find(x=>x.k===r.k&&!x.done);if(!s)return;psTeam(G.ps.away).gp++;psTeam(G.ps.home).gp++;
  psRecord(s,{n:r.n,away:G.ps.away,home:G.ps.home,sa:r.sa,sh:r.sh,inn:r.inn,sim:false,draft:r.draft})}
/* --- 대진표 화면 --- */
function psSeriesHtml(s){const f=PS_FMT[s.k],need=psNeed(s),lo=s.lo!=null?psLabel(s.lo):'(대기)';
  const st=s.done?`<b style="color:#ffd23f">${esc(psLabel(s.winner))} 진출</b>`:s.lo==null?'대기':`진행 중`;
  const rule=PS.mode==='final'?'최종전 단판':s.k==='WC'?'4위 1승 안고 시작 · 최대 2경기':`${need.max}판 ${need.hi}선승`;
  return`<div class="pscard ${s.done?'done':''}"><div class="psh"><b>${f.name}</b><small>${rule}</small><span>${st}</span></div>
   <div class="psm"><span>${s.hi+1}위 ${esc(psLabel(s.hi))} <small>${psCtrlTxt(psTeam(s.hi))}</small></span><b>${s.w[0]} : ${s.w[1]}</b><span>${s.lo!=null?(s.lo+1)+'위 ':''}${esc(lo)} ${s.lo!=null?`<small>${psCtrlTxt(psTeam(s.lo))}</small>`:''}</span></div>
   ${s.games.length?`<div class="psg">${s.games.map(g=>`<span>${PS.mode==='final'?'최종전':g.n+'차전'} ${esc(psLabel(g.away))} ${g.sa}:${g.sh} ${esc(psLabel(g.home))}${g.inn>(PS.innings||9)?` <small>(${g.inn}회)</small>`:''}${g.sim?' <small>시뮬</small>':''}</span>`).join('')}</div>`:''}</div>`}
const PS_SHOWN=new Set();
function psBracket(){if(!PS)return psSetup();closeModal();if(NET.on&&(!G||G.over))netClose();
  if(PS.champ&&!PS_SHOWN.has(PS.id)){PS_SHOWN.add(PS.id);return psTrophy()}
  const g=psNext(),ma=g&&psnMine(psTeam(g.away)),mh=g&&psnMine(psTeam(g.home)),mineNext=ma||mh,vs=mineNext&&psTeam(ma?g.home:g.away).ctrl!=='com',
    out=!PS.teams.some((t,i)=>psnMine(t)&&psAlive(i)),wait=PS.net&&g&&!mineNext,whoP=g?[psTeam(g.away),psTeam(g.home)].filter(t=>t.ctrl!=='com').map(t=>t.nick||'참가자'):[];
  overlay(`<div class="title" style="font-size:30px">🍂 가을야구<small>${PS.mode==='final'?'파이널 모드':'풀리그 모드'} · ${PS.innings||9}이닝</small></div>
   <div class="psb">${PS.series.map(psSeriesHtml).join('')}</div>
   ${PS.champ?`<p class="center" style="font-family:'Black Han Sans';font-size:22px;color:#ffd23f">🏆 ${esc(psTeamLabel(PS.champ.club))} 우승 (${PS.champ.score})</p>`:
     g?`<p class="center note">다음: ${PS_FMT[g.s.k].name} ${PS.mode==='final'?'최종전':g.n+'차전'} — ${esc(psLabel(g.away))} @ ${esc(psLabel(g.home))}</p>`:''}
   ${PS.net?`<p class="center note">PvP 방 ${esc(PSN.code)} · ${PSN.members.length}명${wait?` · <b>${esc(whoP.join(' vs '))}</b> 님 경기 중`:''}</p>`:''}
   <div class="row">${PS.champ?'<button class="btn gold" id="psT">🏆 시상식 다시 보기</button>':mineNext?(vs?'<button class="btn gold" id="psV" style="font-size:22px">⚔ PvP 경기 입장</button>':'<button class="btn gold" id="psP" style="font-size:22px">⚾ 경기 시작</button>'):g&&!PS.net?`<button class="btn gold" id="psA">▶ ${out?'끝까지 시뮬레이션':'COM 경기 진행'}</button>`:''}</div>
   <div class="row"><button class="btn sm gray" id="psCar">📊 누적 기록실</button><button class="btn sm red" id="psQ">${PS.champ?'가을야구 종료':'포기하고 나가기'}</button></div>
   <div class="row"><button class="btn sm gray" id="psH">← 시작 화면</button></div>`,el=>{
    const b=(id,f)=>{const x=el.querySelector(id);if(x)x.onclick=f};
    b('#psP',psPlay);b('#psV',()=>psnVersus(g));b('#psT',psTrophy);b('#psCar',()=>careerModal('champ'));b('#psH',showStart);
    b('#psA',()=>{psAuto(!out);psBracket()});
    b('#psQ',()=>{if(PS.champ||confirm('진행 중인 가을야구를 그만둘까요?')){if(PSN.on){psnOut({t:'leave',cid:PSN.cid});psnClose()}psClear();showStart()}})})}
function psAlive(i){return!PS.series.some(s=>s.done&&(s.hi===i||s.lo===i)&&s.winner!==i)}
/* --- 설정 화면: 최대 5팀, 내 팀 선택, 풀리그/파이널 --- */
function psGroups(){return[...new Set(clubs().flatMap(clubGroups))]}
function psClubOpts(g,sel){return`<option value="">팀 ▾</option>`+clubs().filter(c=>!g||clubGroups(c).includes(g)).map(c=>`<option value="${esc(c)}" ${c===sel?'selected':''}>${esc(psTeamLabel(c))}</option>`).join('')}
const PSD={teams:['','','','',''],grp:['','','','',''],me:0,mode:'full'};
/* 🎲 주사위: 고른 팀들의 시작 순위를 무작위로 섞음(내 팀 표시·PvP 팀 선택은 팀을 따라감) */
function psDice(){const idx=[0,1,2,3,4].filter(i=>PSD.teams[i]);if(idx.length<2)return false;
  const rows=idx.map(i=>({t:PSD.teams[i],g:PSD.grp[i],me:PSD.me===i,cl:typeof PSN!=='undefined'&&PSN.claims?PSN.claims[i]:undefined}));
  let o;for(let k=0;k<8;k++){o=rows.slice();for(let j=o.length-1;j>0;j--){const r=Math.floor(Math.random()*(j+1));[o[j],o[r]]=[o[r],o[j]]}if(o.some((x,j)=>x!==rows[j]))break}
  const cl={};idx.forEach((i,j)=>{const x=o[j];PSD.teams[i]=x.t;PSD.grp[i]=x.g;if(x.me)PSD.me=i;if(x.cl)cl[i]=x.cl});
  if(typeof PSN!=='undefined'&&PSN.claims){for(const k in PSN.claims)delete PSN.claims[k];Object.assign(PSN.claims,cl)}
  showBanner('🎲 순위 섞기','ball',o.map(x=>x.t).join(' · '));return true}
/* 🎲 주사위(팀 랜덤): 연도별 KBO 리그 팀 중 5팀을 무작위로 뽑음(연도·팀 모두 랜덤, 내 팀 칸 위치는 그대로) */
function psDiceTeams(){const pool=[];clubs().forEach(c=>{const ys=clubGroups(c).filter(g=>/^\d{4} KBO$/.test(g));if(ys.length)pool.push({c,g:ys[Math.floor(Math.random()*ys.length)]})});
  if(pool.length<5)return false;for(let j=pool.length-1;j>0;j--){const r=Math.floor(Math.random()*(j+1));[pool[j],pool[r]]=[pool[r],pool[j]]}
  const pk=pool.slice(0,5);pk.forEach((x,i)=>{PSD.teams[i]=x.c;PSD.grp[i]=x.g});
  showBanner('🎲 팀 랜덤','ball',pk.map(x=>psTeamLabel(x.c)).join(' · '));return true}
function psSetup(){if(psActive())return psBracket();const gs=psGroups();
  if(!PSD.teams.some(Boolean)){const k=gs.find(g=>/2026 KBO/.test(g))||gs[0];const cs=clubs().filter(c=>clubGroups(c).includes(k)).slice(0,5);PSD.teams=[0,1,2,3,4].map(i=>cs[i]||'');PSD.grp=PSD.teams.map(()=>k)}
  overlay(`<div class="n9-first-post"><div class="mt-top"><button type="button" class="mh-ic" id="psBk" aria-label="돌아가기">←</button><h3 class="title"><small class="n9-step">02 / 03</small>가을야구</h3><span class="mt-mode">KBO 포스트시즌</span></div><h4 class="n9-label">진출 순위 · 내 팀 선택</h4>
   ${[0,1,2,3,4].map(i=>`<div class="row"><label class="lbl" style="width:auto"><input type="radio" name="psme" value="${i}" ${PSD.me===i?'checked':''}> ${i+1}위</label><select data-g="${i}" style="flex:1;min-width:0"><option value="">카테고리 ▾</option>${gs.map(g=>`<option ${g===PSD.grp[i]?'selected':''}>${esc(g)}</option>`).join('')}</select><select data-c="${i}" style="flex:1.3;min-width:0">${psClubOpts(PSD.grp[i],PSD.teams[i])}</select></div>`).join('')}
   <details><summary>대회 규칙</summary><p class="note">순위 = 고른 순서(1~5위). 5팀이면 와일드카드 결정전부터, 4팀은 준플레이오프, 3팀은 플레이오프, 2팀은 한국시리즈만 해요. 선택한 팀을 직접 맡아요. (경기 모드 · 드래프트 없음)</p></details><div class="row"><button class="btn sm" id="psDiceT">팀 랜덤</button><button class="btn sm" id="psDice">순위 섞기</button></div><h4 class="n9-label">경기 방식</h4>
   <div class="row"><span class="lbl">방식</span><div class="seg" id="psM"><button data-v="full">풀리그</button><button data-v="final">파이널</button></div></div>
   <div class="status" id="psMI"></div>
   <div class="row"><span class="lbl">이닝</span><div class="seg" id="psI"><button data-v="3">3이닝</button><button data-v="6">6이닝</button><button data-v="9">9이닝</button></div></div>
   <div class="n9-post-foot"><button class="btn sm gray" id="psPvp">PvP로 하기 (최대 5명)</button><button class="btn gold" id="psGo" style="font-size:22px">가을야구 시작</button></div></div>`,el=>{
    const mi=()=>{el.querySelector('#psMI').innerHTML=PSD.mode==='final'?'파이널: 시리즈마다 두 팀이 동률로 최종전까지 왔다고 보고 그 경기만 해요 (예: 플레이오프 2:2 → 5차전 단판).':'풀리그: 모든 경기를 해요. 내 팀 경기는 직접, COM끼리 경기는 시뮬레이션으로 결과만 나와요.';
      el.querySelectorAll('#psM button').forEach(b=>b.classList.toggle('on',b.dataset.v===PSD.mode))};mi();
    el.querySelector('#psM').onclick=e=>{const b=e.target.closest('button');if(b){PSD.mode=b.dataset.v;mi()}};
    const si=()=>el.querySelectorAll('#psI button').forEach(b=>b.classList.toggle('on',+b.dataset.v===S.innings));si();
    el.querySelector('#psI').onclick=e=>{const b=e.target.closest('button');if(b){S.innings=+b.dataset.v;si()}};
    el.querySelectorAll('[data-g]').forEach(s=>s.onchange=()=>{const i=+s.dataset.g;PSD.grp[i]=s.value;el.querySelector(`[data-c="${i}"]`).innerHTML=psClubOpts(s.value,PSD.teams[i])});
    el.querySelectorAll('[data-c]').forEach(s=>s.onchange=()=>{PSD.teams[+s.dataset.c]=s.value});
    el.querySelectorAll('[name=psme]').forEach(r=>r.onchange=()=>{PSD.me=+r.value});
    el.querySelector('#psBk').onclick=showMajorSetup;
    el.querySelector('#psDice').onclick=()=>{if(!psDice())return showBanner('2팀 이상 골라 주세요','k','');psSetup()};
    el.querySelector('#psDiceT').onclick=()=>{if(psDiceTeams())psSetup()};
    el.querySelector('#psPvp').onclick=()=>typeof psNetLobby==='function'?psNetLobby():showBanner('준비 중','ball','');
    el.querySelector('#psGo').onclick=()=>{const picked=PSD.teams.map((c,i)=>({c,i})).filter(x=>x.c);
      if(picked.length<2)return showBanner('2팀 이상 골라 주세요','k','');if(new Set(picked.map(x=>x.c)).size<picked.length)return showBanner('같은 팀이 두 번 있어요','k','');
      if(!PSD.teams[PSD.me])return showBanner('내 팀 칸이 비었어요','k','');
      psBuild(picked.map(x=>({club:x.c,ctrl:x.i===PSD.me?'me':'com'})),PSD.mode,{innings:S.innings,park:PARK&&PARK.id});psBracket()}})}
/* --- 우승 시상식 + 기록 --- */
function psTrophy(){const c=PS.champ;if(!c)return psBracket();
  {const C=loadCareer();C.champs=C.champs||[];const t=psTeam(c.idx);if(!c.draft&&!C.champs.some(x=>x.id===PS.id)){
      C.champs.push({id:PS.id,at:PS.at,club:c.club,opp:c.opp,score:c.score,mode:PS.mode,by:psnMine(t)?'나':psCtrlTxt(t),net:!!PS.net,teams:PS.teams.map(x=>x.club)});setCareer(C)}}
  overlay(`<div class="trophy-stage"><div class="confetti">${Array.from({length:36},(_,i)=>`<i style="left:${(i*37)%100}%;animation-delay:${(i%9)*0.18}s;background:${['#ffd23f','#ff6b6b','#4dd4ff','#8fe39a','#ffffff'][i%5]}"></i>`).join('')}</div>
   <svg class="trophy" viewBox="0 0 120 150" width="150"><defs><linearGradient id="tg" x1="0" x2="1"><stop offset="0" stop-color="#b8860b"/><stop offset=".45" stop-color="#ffe680"/><stop offset="1" stop-color="#c9961a"/></linearGradient></defs>
    <path d="M30 12h60v30c0 22-13 36-30 38-17-2-30-16-30-38z" fill="url(#tg)" stroke="#7a5a10" stroke-width="2"/>
    <path d="M30 20H14c0 18 8 28 18 30M90 20h16c0 18-8 28-18 30" fill="none" stroke="url(#tg)" stroke-width="6" stroke-linecap="round"/>
    <rect x="53" y="80" width="14" height="22" fill="url(#tg)"/><rect x="36" y="102" width="48" height="10" rx="3" fill="url(#tg)"/><rect x="28" y="112" width="64" height="22" rx="4" fill="#3b2a12" stroke="#7a5a10"/>
    <text x="60" y="127" text-anchor="middle" font-size="9" fill="#ffd23f" font-family="Black Han Sans">KOREAN SERIES</text><circle cx="60" cy="40" r="10" fill="#fff8e4" stroke="#b8321f" stroke-width="1.5"/></svg>
   <div class="big" style="color:#ffd23f">CHAMPION!</div>
   <p class="center" style="font-family:'Black Han Sans';font-size:28px;margin:4px 0">${esc(psTeamLabel(c.club))}</p>
   <p class="center note">한국시리즈 ${esc(c.score)} · 상대 ${esc(c.opp)} · ${PS.mode==='final'?'파이널 모드':'풀리그 모드'}${c.draft?'<br>드래프트 팀 우승은 우승 기록에 남지 않아요.':''}</p></div>
   <div class="row"><button class="btn gold" id="psB">대진표</button><button class="btn gray" id="psC">🏆 우승 기록</button></div>
   <div class="row"><button class="btn gray" id="psE">가을야구 종료</button></div>`,el=>{
    el.querySelector('#psB').onclick=psBracket;el.querySelector('#psC').onclick=()=>careerModal('champ');el.querySelector('#psE').onclick=()=>{psClear();showStart()}});
  try{sfxFanfare&&sfxFanfare();crowdCheer&&crowdCheer(1,6)}catch(e){}}
function psChampTable(C){const L=(C.champs||[]).slice().reverse();if(!L.length)return'<p class="note">아직 가을야구 우승 기록이 없어요. 드래프트 팀으로 거둔 우승은 기록되지 않아요.</p>';
  const cnt={};L.forEach(x=>cnt[x.club]=(cnt[x.club]||0)+1);
  return`<div style="overflow-x:auto"><table class="pt"><tr><th class="l">날짜</th><th class="l">우승팀</th><th>KS</th><th class="l">상대</th><th>방식</th><th>조종</th></tr>
   ${L.map(x=>`<tr><td class="l">${esc(x.at||'')}</td><td class="l">🏆 ${esc(psTeamLabel(x.club))}</td><td>${esc(x.score)}</td><td class="l">${esc(psTeamLabel(x.opp))}</td><td>${x.mode==='final'?'파이널':'풀리그'}</td><td>${esc(x.by||'')}</td></tr>`).join('')}</table></div>
   <h4>팀별 우승 횟수</h4><p>${Object.entries(cnt).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`${esc(k)} <b>${v}</b>회`).join(' · ')}</p>`}
psLoad();
/* ===== 가을야구 PvP: 최대 5명 로비 (방장이 대진·결과를 관리) =====
   · 각자 팀을 하나씩 고름(선택받지 못한 팀은 COM) · 사람 vs COM 경기는 그 사람이 직접(경기 모드)
   · 사람 vs 사람 경기는 1:1 PvP 방을 자동으로 열어 대결(상위 시드가 방장, 드래프트로 대결 가능) · COM끼리는 방장이 시뮬레이션 */
const PSN={on:false,host:false,code:'',cid:'c'+Math.random().toString(36).slice(2,9),mq:null,bc:null,members:[],claims:{},status:''};
function psnMine(t){return t&&(t.ctrl==='me'||(PSN.on&&t.ctrl===PSN.cid))}
function psnOut(o){o.from=PSN.cid;const s=JSON.stringify(o);try{if(PSN.bc)PSN.bc.postMessage(s);else if(PSN.mq)PSN.mq.pub(`dny5/ps${PSN.code}`,s)}catch(e){}}
async function psnOpen(code){PSN.code=code;const on=s=>{let m;try{m=JSON.parse(s)}catch(e){return}if(m.from===PSN.cid)return;try{psnMsg(m)}catch(e){console.error(e)}};
  if(window.NET_BC){PSN.bc=new BroadcastChannel('dny-ps'+code);PSN.bc.onmessage=e=>on(e.data);return}
  PSN.mq=await mqOpen((t,s)=>{if(t===`dny5/ps${code}`)on(s)});PSN.mq.sub(`dny5/ps${code}`)}
function psnClose(){try{PSN.mq&&PSN.mq.close()}catch(e){}try{PSN.bc&&PSN.bc.close()}catch(e){}PSN.mq=PSN.bc=null;PSN.on=false;PSN.host=false;PSN.members=[];PSN.claims={}}
function psnBroadcast(){if(!PSN.host)return;psnOut({t:'state',members:PSN.members,claims:PSN.claims,psd:{teams:PSD.teams,mode:PSD.mode},inn:S.innings,ps:PS})}
function psnRefresh(){const ov=document.querySelector('#ovp');if(!ov)return;if(ov.querySelector('#psnL'))psnLobbyDraw();else if(ov.querySelector('.psb'))psBracket()}
function psnMsg(m){
  if(PSN.host){
    if(m.t==='join'){if(!PSN.members.some(x=>x.cid===m.cid)){if(PSN.members.length>=5)return psnOut({t:'full',to:m.cid});PSN.members.push({cid:m.cid,nick:nickClean(m.nick)||'참가자'})}psnBroadcast();psnRefresh();return}
    if(m.t==='claim'){if(PS)return;const i=m.i;for(const k in PSN.claims)if(PSN.claims[k]===m.cid)delete PSN.claims[k];if(i!=null&&i>=0&&!PSN.claims[i])PSN.claims[i]=m.cid;psnBroadcast();psnRefresh();return}
    if(m.t==='leave'){PSN.members=PSN.members.filter(x=>x.cid!==m.cid);for(const k in PSN.claims)if(PSN.claims[k]===m.cid)delete PSN.claims[k];psnBroadcast();psnRefresh();return}
    if(m.t==='res'){psnApply(m);return}
    return}
  if(m.t==='full'&&m.to===PSN.cid){psnClose();showBanner('방이 꽉 찼어요','k','최대 5명');return}
  if(m.t==='state'){const was=PSN.on;PSN.on=true;PSN.members=m.members;PSN.claims=m.claims;if(m.psd){PSD.teams=m.psd.teams;PSD.mode=m.psd.mode}if(m.inn)S.innings=m.inn;
    if(m.ps){const fresh=!PS||PS.id!==m.ps.id;PS=m.ps;PS.net=true;psSave();if(fresh||document.querySelector('.psb')||document.querySelector('#psnL'))psBracket()}else if(!was||!document.querySelector('#psnL')&&!(G&&!G.over))psnLobbyDraw();else psnRefresh()}}
// 방장: 경기 결과 반영 → COM 경기 진행 → 모두에게 알림
function psnApply(r){if(!PS||r.id!==PS.id)return;const s=PS.series.find(x=>x.k===r.k&&!x.done);if(!s)return;const g=psNext();if(!g||g.s!==s||g.n!==r.n)return;
  psTeam(g.away).gp++;psTeam(g.home).gp++;psRecord(s,{n:r.n,away:g.away,home:g.home,sa:r.sa,sh:r.sh,inn:r.inn,sim:false,draft:!!r.draft});psAuto(true);psnBroadcast();psnRefresh()}
function psnStart(){const picked=PSD.teams.map((c,i)=>({c,i})).filter(x=>x.c);if(picked.length<2)return showBanner('2팀 이상 골라 주세요','k','');
  const nick=cid=>(PSN.members.find(x=>x.cid===cid)||{}).nick;
  psBuild(picked.map(x=>{const cid=PSN.claims[x.i];return{club:x.c,ctrl:cid||'com',nick:cid?nick(cid):''}}),PSD.mode,{innings:S.innings,park:PARK&&PARK.id,net:true});
  psAuto(true);psnBroadcast();psBracket()}
/* 로비 화면 */
function psNetLobby(){if(!PSN.on){modal(`<h3>⚔ 가을야구 PvP (최대 5명)</h3><p class="note">방장이 팀 5개를 정하고, 참가자는 각자 할 팀을 골라요. 아무도 안 고른 팀은 COM이 맡아요.</p>
   <div class="row"><input id="psnN" maxlength="10" placeholder="닉네임" value="${esc(myNick())}" style="flex:1;font-size:18px;text-align:center"></div>
   <div class="row"><button class="btn gold" id="psnH">방 만들기</button></div>
   <div class="row"><input id="psnC" inputmode="numeric" maxlength="4" placeholder="코드 4자리" style="flex:1;font-size:20px;text-align:center"><button class="btn" id="psnJ">참가</button></div>
   <div class="status" id="psnS" style="text-align:center"></div><div class="row"><button class="btn sm gray" id="psnX">닫기</button></div>`,el=>{
    const nk=el.querySelector('#psnN');nk.oninput=()=>setNick(nk.value);const msg=t=>{el.querySelector('#psnS').innerHTML=t};
    el.querySelector('#psnX').onclick=closeModal;
    el.querySelector('#psnH').onclick=async()=>{psnClose();PSN.host=true;const code=String(1000+Math.floor(Math.random()*9000));msg('중계 서버에 연결하는 중…');
      try{await psnOpen(code)}catch(e){PSN.host=false;return msg('✖ '+e.message)}PSN.on=true;PSN.members=[{cid:PSN.cid,nick:myNick()||'방장'}];closeModal();psnLobbyDraw()};
    el.querySelector('#psnJ').onclick=async()=>{const c=el.querySelector('#psnC').value.trim();if(!/^\d{4}$/.test(c))return msg('코드 4자리를 넣어 주세요');psnClose();msg('연결하는 중…');
      try{await psnOpen(c)}catch(e){return msg('✖ '+e.message)}let n=0;const tryJ=()=>{if(PSN.on){closeModal();return}if(n++>=5){msg('✖ 그 코드의 방이 없거나 방장이 응답하지 않아요');return}psnOut({t:'join',cid:PSN.cid,nick:myNick()});setTimeout(tryJ,1800)};tryJ()}});return}
  if(PS&&PS.net)return psBracket();psnLobbyDraw()}
function psnLobbyDraw(){const gs=psGroups(),H=PSN.host,mineIdx=+Object.keys(PSN.claims).find(k=>PSN.claims[k]===PSN.cid);
  const who=i=>{const c=PSN.claims[i];return c?((PSN.members.find(x=>x.cid===c)||{}).nick||'참가자'):'COM'};
  overlay(`<div class="title" style="font-size:28px">🍂 가을야구 PvP<small>방 코드 ${esc(PSN.code)} · ${PSN.members.length}/5명</small></div>
   <div id="psnL"><p class="note">참가자: ${PSN.members.map(m=>esc(m.nick)+(m.cid===PSN.cid?' (나)':'')).join(', ')}</p>
   ${[0,1,2,3,4].map(i=>`<div class="row"><span class="lbl" style="width:auto">${i+1}위</span>${H?`<select data-g="${i}" style="flex:1;min-width:0"><option value="">카테고리 ▾</option>${gs.map(g=>`<option ${g===PSD.grp[i]?'selected':''}>${esc(g)}</option>`).join('')}</select><select data-c="${i}" style="flex:1.2;min-width:0">${psClubOpts(PSD.grp[i],PSD.teams[i])}</select>`:`<span style="flex:1">${esc(PSD.teams[i]||'—')}</span>`}
     ${PSD.teams[i]?`<button class="btn sm ${PSN.claims[i]===PSN.cid?'gold':PSN.claims[i]?'gray':''}" data-cl="${i}">${PSN.claims[i]===PSN.cid?'내 팀 ✓':esc(who(i))}</button>`:''}</div>`).join('')}
   ${H?`<div class="row"><span class="lbl">방식</span><div class="seg" id="psM"><button data-v="full" class="${PSD.mode==='full'?'on':''}">풀리그</button><button data-v="final" class="${PSD.mode==='final'?'on':''}">파이널</button></div></div>
     <div class="row"><span class="lbl">이닝</span><div class="seg" id="psI">${[3,6,9].map(v=>`<button data-v="${v}" class="${S.innings===v?'on':''}">${v}이닝</button>`).join('')}</div></div>
     <div class="row"><button class="btn sm" id="psnDiceT">🎲 주사위 (팀 랜덤)</button><button class="btn sm" id="psnDice">🎲 주사위 (순위 섞기)</button></div>
     <div class="row"><button class="btn gold" id="psnGo" style="font-size:22px">가을야구 시작</button></div>`:`<p class="center note">${PSD.mode==='final'?'파이널':'풀리그'} · ${S.innings}이닝 — 방장이 시작하길 기다리는 중…</p>`}
   <p class="note">팀 버튼을 눌러 내 팀으로 골라요(한 명당 한 팀). 사람끼리 만나면 1:1 PvP로, COM과는 각자 경기 모드로 해요. 사람끼리 경기는 드래프트로 대결할 수도 있어요(드래프트 우승은 우승 기록 제외).</p>
   <div class="row"><button class="btn sm gray" id="psnQ">방 나가기</button></div></div>`,el=>{
    el.querySelectorAll('[data-cl]').forEach(b=>b.onclick=()=>{const i=+b.dataset.cl,mine=PSN.claims[i]===PSN.cid;if(PSN.claims[i]&&!mine)return;
      if(H){for(const k in PSN.claims)if(PSN.claims[k]===PSN.cid)delete PSN.claims[k];if(!mine)PSN.claims[i]=PSN.cid;psnBroadcast();psnLobbyDraw()}else psnOut({t:'claim',cid:PSN.cid,i:mine?null:i})});
    if(H){el.querySelectorAll('[data-g]').forEach(s=>s.onchange=()=>{const i=+s.dataset.g;PSD.grp[i]=s.value;el.querySelector(`[data-c="${i}"]`).innerHTML=psClubOpts(s.value,PSD.teams[i])});
      el.querySelectorAll('[data-c]').forEach(s=>s.onchange=()=>{PSD.teams[+s.dataset.c]=s.value;if(!s.value)delete PSN.claims[+s.dataset.c];psnBroadcast();psnLobbyDraw()});
      el.querySelector('#psM').onclick=e=>{const b=e.target.closest('button');if(b){PSD.mode=b.dataset.v;psnBroadcast();psnLobbyDraw()}};
      el.querySelector('#psI').onclick=e=>{const b=e.target.closest('button');if(b){S.innings=+b.dataset.v;psnBroadcast();psnLobbyDraw()}};
      el.querySelector('#psnDice').onclick=()=>{if(!psDice())return showBanner('2팀 이상 골라 주세요','k','');psnBroadcast();psnLobbyDraw()};
      el.querySelector('#psnDiceT').onclick=()=>{if(psDiceTeams()){psnBroadcast();psnLobbyDraw()}};
      el.querySelector('#psnGo').onclick=psnStart}
    el.querySelector('#psnQ').onclick=()=>{psnOut({t:'leave',cid:PSN.cid});psnClose();psClear();showStart()}})}
/* 사람 vs 사람 경기: 1:1 PvP 방 자동 연결(상위 시드 = 방장) */
let PSG=null;   // 지금 하는 가을야구 PvP 경기 정보
function psnVersus(g){const iHost=psnMine(psTeam(g.s.hi)),code2=`${PSN.code}${g.s.k}${g.n}`,mine=psnMine(psTeam(g.away))?g.away:g.home,opp=mine===g.away?g.home:g.away;
  PSG={id:PS.id,k:g.s.k,n:g.n,away:g.away,home:g.home,myClub:psName(mine)};setMode('pvp');NET.oppLU=null;
  if(iHost){setClub(0,psName(mine),{specials:false});S.names[0]=psName(mine);setClub(1,psName(opp),{specials:false});S.names[1]=psName(opp);psRotate(0,psTeam(mine).gp);psRotate(1,psTeam(opp).gp);
    S.first=mine===g.away?0:1;S.innings=PS.innings||S.innings;if(PS.park)setPark(PS.park);
    pvpHost(code2).catch(e=>showBanner('연결 실패','k',e.message));
    overlay(`<div class="big" style="font-size:30px">⚔ ${esc(PS_FMT[g.s.k].name)}</div><p class="center">${esc(psLabel(g.away))} @ ${esc(psLabel(g.home))}</p><div class="status" id="pvS" style="text-align:center">상대 접속을 기다리는 중…</div>
      <div class="row"><button class="btn gold" id="pgS">경기 시작</button><button class="btn" id="pgD">드래프트로 대결</button></div><div class="row"><button class="btn sm gray" id="pgB">← 대진표</button></div>`,el=>{
      el.querySelector('#pgS').onclick=()=>{if(!NET.on)return showBanner('상대 접속 대기 중','ball','');
        if(NET.oppLU&&S.club[1]&&NET.oppLU[S.club[1]])luInit(1,NET.oppLU[S.club[1]]);   // 상대(참가자) 팀은 상대가 저장한 타순으로
        if(!startGame(null,{specials:false}))return;G.ps=Object.assign({},PSG)};
      el.querySelector('#pgD').onclick=()=>{if(!NET.on)return showBanner('상대 접속 대기 중','ball','');draftBegin('pvp')};
      el.querySelector('#pgB').onclick=()=>{netClose();PSG=null;psBracket()}})}
  else{overlay(`<div class="big" style="font-size:30px">⚔ ${esc(PS_FMT[g.s.k].name)}</div><p class="center">${esc(psLabel(g.away))} @ ${esc(psLabel(g.home))}</p><div class="status" id="pvS" style="text-align:center">상대 방에 연결하는 중…</div>
      <div class="row"><button class="btn sm gray" id="pgB">← 대진표</button></div>`,el=>{el.querySelector('#pgB').onclick=()=>{netClose();PSG=null;psBracket()}});
    setTimeout(()=>pvpJoin(code2).catch(e=>showBanner('연결 실패','k',e.message)),1500)}}
// 결과 보고(경기 모드 경기 또는 1:1 PvP의 방장)
function psnReport(r){r.t='res';r.id=PS.id;if(PSN.host)psnApply(r);else psnOut(r)}
