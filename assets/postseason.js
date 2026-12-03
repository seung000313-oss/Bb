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
function psCtrlTxt(t){return t.ctrl==='me'?'나':t.ctrl==='com'?'COM':(t.nick||'참가자')}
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
  while(sa===sh&&xi<12){xi++;const a=psPois(lam(A.bat,H,false)/9*(xi>2?2.2:1)),h=psPois(lam(H.bat,A,true)/9*(xi>2?2.2:1));sa+=a;sh+=h}   // 연장·승부치기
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
  const mine=ta.ctrl==='me'?g.away:g.home,opp=mine===g.away?g.home:g.away;
  setClub(0,psName(mine));S.names[0]=psName(mine);setClub(1,psName(opp));S.names[1]=psName(opp);
  psRotate(0,psTeam(mine).gp);psRotate(1,psTeam(opp).gp);S.sp=['',''];S.first=mine===g.away?0:1;S.innings=PS.innings||S.innings;
  if(PS.park&&typeof setPark==='function')setPark(PS.park);
  setMode('game');closeModal();startGame();G.ps={id:PS.id,k:g.s.k,n:g.n,away:g.away,home:g.home};
  showBanner(`${PS_FMT[g.s.k].name} ${PS.mode==='final'?'최종전':g.n+'차전'}`,'ball',`${psName(g.away)} @ ${psName(g.home)}`)}
// 경기 끝(endGame에서 호출): 결과 기록
function psAfterGame(){if(!G||!G.ps||!PS||G.ps.id!==PS.id||G.ps.done)return;G.ps.done=true;const s=PS.series.find(x=>x.k===G.ps.k&&!x.done);if(!s)return;
  const sa=tot(G.away),sh=tot(G.home);psTeam(G.ps.away).gp++;psTeam(G.ps.home).gp++;
  psRecord(s,{n:G.ps.n,away:G.ps.away,home:G.ps.home,sa,sh,inn:G.inning,sim:false,draft:!!G.draft})}
/* --- 대진표 화면 --- */
function psSeriesHtml(s){const f=PS_FMT[s.k],need=psNeed(s),lo=s.lo!=null?psName(s.lo):'(대기)';
  const st=s.done?`<b style="color:#ffd23f">${esc(psName(s.winner))} 진출</b>`:s.lo==null?'대기':`진행 중`;
  const rule=PS.mode==='final'?'최종전 단판':s.k==='WC'?'4위 1승 안고 시작 · 최대 2경기':`${need.max}판 ${need.hi}선승`;
  return`<div class="pscard ${s.done?'done':''}"><div class="psh"><b>${f.name}</b><small>${rule}</small><span>${st}</span></div>
   <div class="psm"><span>${s.hi+1}위 ${esc(psName(s.hi))} <small>${psCtrlTxt(psTeam(s.hi))}</small></span><b>${s.w[0]} : ${s.w[1]}</b><span>${s.lo!=null?(s.lo+1)+'위 ':''}${esc(lo)} ${s.lo!=null?`<small>${psCtrlTxt(psTeam(s.lo))}</small>`:''}</span></div>
   ${s.games.length?`<div class="psg">${s.games.map(g=>`<span>${PS.mode==='final'?'최종전':g.n+'차전'} ${esc(psName(g.away))} ${g.sa}:${g.sh} ${esc(psName(g.home))}${g.inn>(PS.innings||9)?` <small>(${g.inn}회)</small>`:''}${g.sim?' <small>시뮬</small>':''}</span>`).join('')}</div>`:''}</div>`}
function psBracket(){if(!PS)return psSetup();closeModal();
  if(PS.champ&&!PS.champShown){PS.champShown=true;psSave();return psTrophy()}
  const g=psNext(),mineNext=g&&(psTeam(g.away).ctrl==='me'||psTeam(g.home).ctrl==='me'),out=!PS.teams.some((t,i)=>t.ctrl==='me'&&psAlive(i));
  overlay(`<div class="title" style="font-size:30px">🍂 가을야구<small>${PS.mode==='final'?'파이널 모드':'풀리그 모드'} · ${PS.innings||9}이닝</small></div>
   <div class="psb">${PS.series.map(psSeriesHtml).join('')}</div>
   ${PS.champ?`<p class="center" style="font-family:'Black Han Sans';font-size:22px;color:#ffd23f">🏆 ${esc(PS.champ.club)} 우승 (${PS.champ.score})</p>`:
     g?`<p class="center note">다음: ${PS_FMT[g.s.k].name} ${PS.mode==='final'?'최종전':g.n+'차전'} — ${esc(psName(g.away))} @ ${esc(psName(g.home))}</p>`:''}
   <div class="row">${PS.champ?'<button class="btn gold" id="psT">🏆 시상식 다시 보기</button>':mineNext?'<button class="btn gold" id="psP" style="font-size:22px">⚾ 경기 시작</button>':g?`<button class="btn gold" id="psA">▶ ${out?'끝까지 시뮬레이션':'COM 경기 진행'}</button>`:''}</div>
   <div class="row"><button class="btn sm gray" id="psCar">📊 누적 기록실</button><button class="btn sm red" id="psQ">${PS.champ?'가을야구 종료':'포기하고 나가기'}</button></div>
   <div class="row"><button class="btn sm gray" id="psH">← 시작 화면</button></div>`,el=>{
    const b=(id,f)=>{const x=el.querySelector(id);if(x)x.onclick=f};
    b('#psP',psPlay);b('#psT',psTrophy);b('#psCar',()=>careerModal('champ'));b('#psH',showStart);
    b('#psA',()=>{psAuto(!out);psBracket()});
    b('#psQ',()=>{if(PS.champ||confirm('진행 중인 가을야구를 그만둘까요?')){psClear();showStart()}})})}
function psAlive(i){return!PS.series.some(s=>s.done&&(s.hi===i||s.lo===i)&&s.winner!==i)}
/* --- 설정 화면: 최대 5팀, 내 팀 선택, 풀리그/파이널 --- */
function psGroups(){return[...new Set(clubs().flatMap(clubGroups))]}
function psClubOpts(g,sel){return`<option value="">팀 ▾</option>`+clubs().filter(c=>!g||clubGroups(c).includes(g)).map(c=>`<option ${c===sel?'selected':''}>${esc(c)}</option>`).join('')}
const PSD={teams:['','','','',''],grp:['','','','',''],me:0,mode:'full'};
function psSetup(){if(psActive())return psBracket();const gs=psGroups();
  if(!PSD.teams.some(Boolean)){const k=gs.find(g=>/2026 KBO/.test(g))||gs[0];const cs=clubs().filter(c=>clubGroups(c).includes(k)).slice(0,5);PSD.teams=[0,1,2,3,4].map(i=>cs[i]||'');PSD.grp=PSD.teams.map(()=>k)}
  overlay(`<div class="title" style="font-size:30px">🍂 가을야구<small>KBO 포스트시즌</small></div>
   <p class="note">순위 = 고른 순서(1~5위). 5팀이면 와일드카드 결정전부터, 4팀은 준플레이오프, 3팀은 플레이오프, 2팀은 한국시리즈만 해요. 내 팀을 고르면 나머지는 COM이 맡아요. (경기 모드 · 드래프트 없음)</p>
   ${[0,1,2,3,4].map(i=>`<div class="row"><label class="lbl" style="width:auto"><input type="radio" name="psme" value="${i}" ${PSD.me===i?'checked':''}> ${i+1}위</label><select data-g="${i}" style="flex:1;min-width:0"><option value="">카테고리 ▾</option>${gs.map(g=>`<option ${g===PSD.grp[i]?'selected':''}>${esc(g)}</option>`).join('')}</select><select data-c="${i}" style="flex:1.3;min-width:0">${psClubOpts(PSD.grp[i],PSD.teams[i])}</select></div>`).join('')}
   <p class="note">● 표시 = 내가 직접 할 팀</p>
   <div class="row"><span class="lbl">방식</span><div class="seg" id="psM"><button data-v="full">풀리그</button><button data-v="final">파이널</button></div></div>
   <div class="status" id="psMI"></div>
   <div class="row"><span class="lbl">이닝</span><div class="seg" id="psI"><button data-v="3">3이닝</button><button data-v="6">6이닝</button><button data-v="9">9이닝</button></div></div>
   <div class="row"><button class="btn gold" id="psGo" style="font-size:22px">가을야구 시작</button></div>
   <div class="row"><button class="btn sm gray" id="psPvp">⚔ PvP로 하기 (최대 5명)</button><button class="btn sm gray" id="psBk">← 돌아가기</button></div>`,el=>{
    const mi=()=>{el.querySelector('#psMI').innerHTML=PSD.mode==='final'?'파이널: 시리즈마다 두 팀이 동률로 최종전까지 왔다고 보고 그 경기만 해요 (예: 플레이오프 2:2 → 5차전 단판).':'풀리그: 모든 경기를 해요. 내 팀 경기는 직접, COM끼리 경기는 시뮬레이션으로 결과만 나와요.';
      el.querySelectorAll('#psM button').forEach(b=>b.classList.toggle('on',b.dataset.v===PSD.mode))};mi();
    el.querySelector('#psM').onclick=e=>{const b=e.target.closest('button');if(b){PSD.mode=b.dataset.v;mi()}};
    const si=()=>el.querySelectorAll('#psI button').forEach(b=>b.classList.toggle('on',+b.dataset.v===S.innings));si();
    el.querySelector('#psI').onclick=e=>{const b=e.target.closest('button');if(b){S.innings=+b.dataset.v;si()}};
    el.querySelectorAll('[data-g]').forEach(s=>s.onchange=()=>{const i=+s.dataset.g;PSD.grp[i]=s.value;el.querySelector(`[data-c="${i}"]`).innerHTML=psClubOpts(s.value,PSD.teams[i])});
    el.querySelectorAll('[data-c]').forEach(s=>s.onchange=()=>{PSD.teams[+s.dataset.c]=s.value});
    el.querySelectorAll('[name=psme]').forEach(r=>r.onchange=()=>{PSD.me=+r.value});
    el.querySelector('#psBk').onclick=showMajorSetup;
    el.querySelector('#psPvp').onclick=()=>typeof psNetLobby==='function'?psNetLobby():showBanner('준비 중','ball','');
    el.querySelector('#psGo').onclick=()=>{const picked=PSD.teams.map((c,i)=>({c,i})).filter(x=>x.c);
      if(picked.length<2)return showBanner('2팀 이상 골라 주세요','k','');if(new Set(picked.map(x=>x.c)).size<picked.length)return showBanner('같은 팀이 두 번 있어요','k','');
      if(!PSD.teams[PSD.me])return showBanner('내 팀 칸이 비었어요','k','');
      psBuild(picked.map(x=>({club:x.c,ctrl:x.i===PSD.me?'me':'com'})),PSD.mode,{innings:S.innings,park:PARK&&PARK.id});psBracket()}})}
/* --- 우승 시상식 + 기록 --- */
function psTrophy(){const c=PS.champ;if(!c)return psBracket();
  if(!PS.champSaved){PS.champSaved=true;psSave();if(!c.draft){const C=loadCareer();C.champs=C.champs||[];const t=psTeam(c.idx);
      C.champs.push({id:PS.id,at:PS.at,club:c.club,opp:c.opp,score:c.score,mode:PS.mode,by:psCtrlTxt(t),teams:PS.teams.map(x=>x.club)});setCareer(C)}}
  overlay(`<div class="trophy-stage"><div class="confetti">${Array.from({length:36},(_,i)=>`<i style="left:${(i*37)%100}%;animation-delay:${(i%9)*0.18}s;background:${['#ffd23f','#ff6b6b','#4dd4ff','#8fe39a','#ffffff'][i%5]}"></i>`).join('')}</div>
   <svg class="trophy" viewBox="0 0 120 150" width="150"><defs><linearGradient id="tg" x1="0" x2="1"><stop offset="0" stop-color="#b8860b"/><stop offset=".45" stop-color="#ffe680"/><stop offset="1" stop-color="#c9961a"/></linearGradient></defs>
    <path d="M30 12h60v30c0 22-13 36-30 38-17-2-30-16-30-38z" fill="url(#tg)" stroke="#7a5a10" stroke-width="2"/>
    <path d="M30 20H14c0 18 8 28 18 30M90 20h16c0 18-8 28-18 30" fill="none" stroke="url(#tg)" stroke-width="6" stroke-linecap="round"/>
    <rect x="53" y="80" width="14" height="22" fill="url(#tg)"/><rect x="36" y="102" width="48" height="10" rx="3" fill="url(#tg)"/><rect x="28" y="112" width="64" height="22" rx="4" fill="#3b2a12" stroke="#7a5a10"/>
    <text x="60" y="127" text-anchor="middle" font-size="9" fill="#ffd23f" font-family="Black Han Sans">KOREAN SERIES</text><circle cx="60" cy="40" r="10" fill="#fff8e4" stroke="#b8321f" stroke-width="1.5"/></svg>
   <div class="big" style="color:#ffd23f">CHAMPION!</div>
   <p class="center" style="font-family:'Black Han Sans';font-size:28px;margin:4px 0">${esc(c.club)}</p>
   <p class="center note">한국시리즈 ${esc(c.score)} · 상대 ${esc(c.opp)} · ${PS.mode==='final'?'파이널 모드':'풀리그 모드'}${c.draft?'<br>드래프트 팀 우승은 우승 기록에 남지 않아요.':''}</p></div>
   <div class="row"><button class="btn gold" id="psB">대진표</button><button class="btn gray" id="psC">🏆 우승 기록</button></div>
   <div class="row"><button class="btn gray" id="psE">가을야구 종료</button></div>`,el=>{
    el.querySelector('#psB').onclick=psBracket;el.querySelector('#psC').onclick=()=>careerModal('champ');el.querySelector('#psE').onclick=()=>{psClear();showStart()}});
  try{sfxFanfare&&sfxFanfare();crowdCheer&&crowdCheer(1,6)}catch(e){}}
function psChampTable(C){const L=(C.champs||[]).slice().reverse();if(!L.length)return'<p class="note">아직 가을야구 우승 기록이 없어요. 드래프트 팀으로 거둔 우승은 기록되지 않아요.</p>';
  const cnt={};L.forEach(x=>cnt[x.club]=(cnt[x.club]||0)+1);
  return`<div style="overflow-x:auto"><table class="pt"><tr><th class="l">날짜</th><th class="l">우승팀</th><th>KS</th><th class="l">상대</th><th>방식</th><th>조종</th></tr>
   ${L.map(x=>`<tr><td class="l">${esc(x.at||'')}</td><td class="l">🏆 ${esc(x.club)}</td><td>${esc(x.score)}</td><td class="l">${esc(x.opp)}</td><td>${x.mode==='final'?'파이널':'풀리그'}</td><td>${esc(x.by||'')}</td></tr>`).join('')}</table></div>
   <h4>팀별 우승 횟수</h4><p>${Object.entries(cnt).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`${esc(k)} <b>${v}</b>회`).join(' · ')}</p>`}
psLoad();
