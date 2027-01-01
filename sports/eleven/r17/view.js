(()=>{'use strict';
const E=globalThis.SF11Core,INPUT=globalThis.SF11Input,COMP=globalThis.SF11Competition,R=globalThis.SF11Season,C=globalThis.SF11Camera;
const $=id=>document.getElementById(id),put=(id,value)=>{const el=$(id),str=String(value).replace(/ *·+ */g,' / ');if(el&&el.textContent!==str)el.textContent=str};
const visualKey='signature-eleven:visual-theme:v1',visualSelect=$('visualTheme'),broadcastKey='signature-eleven:broadcast-style:v2';
if(visualSelect){
 const visualApply=(v,save)=>{const legacy=v==='legacy',broadcast=v==='broadcast';document.documentElement.toggleAttribute('data-xi-legacy',legacy);document.documentElement.toggleAttribute('data-broadcast-desk',broadcast);visualSelect.value=broadcast?'broadcast':legacy?'legacy':'first';if(save)try{localStorage.setItem(visualKey,legacy?'legacy':'first');if(broadcast)localStorage.setItem(broadcastKey,'1');else localStorage.removeItem(broadcastKey)}catch{}};
 addEventListener('storage',e=>{if(e.key===broadcastKey)visualApply(e.newValue==='1'?'broadcast':(localStorage.getItem(visualKey)||'first'),false)});
 let selected='first';try{selected=localStorage.getItem(broadcastKey)==='1'?'broadcast':localStorage.getItem(visualKey)||'first'}catch{}visualApply(selected,false);
 visualSelect.addEventListener('change',e=>visualApply(e.target.value,true));
}
const keyboardKey='signature-eleven:keyboard-layout:v1';
const getKeyboardLayout=()=>{try{return ['fifa','fifa-strategic'].includes(localStorage.getItem(keyboardKey))?'fifa':'legacy'}catch{return'legacy'}};
const c=$('pitch'),paint=SF11Pitch.make(c),keys=INPUT.create(getKeyboardLayout()),teams=R.teams,fixtureState=COMP.load();
const legendTeams=globalThis.SF11LegendCatalog?.normalize(globalThis.SF11Legends)||[];
const r3=SignatureReviewView.make({canvas:c,button:$('view'),sport:'eleven',W:1000,H:590}),sx=910/105,sy=506/68,px=x=>45+x*sx,py=y=>42+y*sy;
const statLabels=['주력','패스','슈팅','수비','컨트롤','체력'];
const movementLabels=[
 ['accel','순발력','출발과 가속 · 게임 추정치'],
 ['physical','피지컬','몸싸움과 접촉 시 버티는 힘 · 게임 추정치'],
 ['balance','밸런스','방향 전환과 접촉 후 자세 유지 · 게임 추정치']
];
const plans=Object.keys(E.plans),planText={
 balanced:'간격을 유지하고 공에 가장 가까운 한 명이 압박합니다.',
 control:'측면을 넓게 쓰고 일찍 연결해 패스 선택지를 늘립니다.',
 counter:'수비선을 내리고 공을 따내면 전방으로 길게 움직입니다.',
 pressure:'높은 위치에서 첫 터치와 측면을 두 명이 압박합니다. 체력 소모가 큽니다.'
};
let localNames=true;
const showName=a=>localNames&&(globalThis.SF11PreferredNames?.[a.id]||a.nameKo||globalThis.SF11Hangul?.[a.id])||a.name;
const localize=a=>({...a,name:showName(a),original:a.name});
let S,mode='friendly',legendSide=0,paused=true,careerProfile=null,league=null,matchId='',counted=false,live=false,suspended=false;
let cam,dim={w:1000,h:590},camMode='near',rendered3D=false,kit,playerSlot=9,squadSide=0,planNotice='',noticeUntil=0;
let last=0,acc=0,lastHud='',lastEvent=0,dirty=true,joy=null,touchGesture=null,sprintHold=null,recentFlick=null,portraitHold=false,portraitMatch=false,portraitChoice=false;
let replay=null,tape=[],highlight=null,clipAt=0,tapeTime=0,lastScore=0,renew=false;
let clips=[],nextFrame=null,recorded=0,activeClip=-1;
let ctx=null,audible=false;
const clip=(x,a,b)=>Math.max(a,Math.min(b,x));
const combat=()=>S?.ball.owner==null?(S?.ball.last===0?'attack':'defense'):(S.p[S.ball.owner].t===0?'attack':'defense');
function node(tag,cls,text){const el=document.createElement(tag);if(cls)el.className=cls;if(text!=null)el.textContent=text;return el}
function option(sel,value,label){const o=node('option','',label);o.value=String(value);sel.append(o);return o}
function focus(){try{c.focus({preventScroll:true})}catch{c.focus()}}
function readyAudio(){
 if(!audible)return;
 try{const Audio=window.AudioContext||window.webkitAudioContext;if(Audio){ctx??=new Audio();if(ctx.state==='suspended')ctx.resume().catch(()=>{})}}catch{audible=false}
}
function sound(kind){
 if(!audible||!ctx||ctx.state!=='running')return;
 const note=(hz,to,duration,gain,delay=0,type='sine')=>{
  const t=ctx.currentTime+delay,osc=ctx.createOscillator(),v=ctx.createGain();osc.type=type;
  osc.frequency.setValueAtTime(hz,t);osc.frequency.exponentialRampToValueAtTime(to,t+duration);
  v.gain.setValueAtTime(.0001,t);v.gain.exponentialRampToValueAtTime(gain,t+.006);v.gain.exponentialRampToValueAtTime(.0001,t+duration);
  osc.connect(v);v.connect(ctx.destination);osc.start(t);osc.stop(t+duration+.015)
 };
 if(['pass','through','driven','cross','lob','goalKick','givego','flairpass','loftedThrough','shot','tackle','save','block','knock','setPass','setAir','setHeader','secondBall'].includes(kind)){
  note(kind==='shot'?194:125,47,.12,kind==='shot'?.12:.063);note(302,172,.08,.026,.003,'triangle');
 }else if(kind==='goal'){
   [294,370,440,587].forEach((f,i)=>note(f,f,.56,.065,i*.085,'triangle'))
 }else if(kind==='post')note(780,509,.33,.04);
 else if(kind==='signature'){note(494,494,.13,.05);note(740,740,.19,.05,.09)}
 else if(['start','stop','final'].includes(kind)){note(1440,2035,.18,.026);if(kind==='final')note(1900,1560,.53,.026,.20)}
}
$('sound').onclick=()=>{audible=!audible;readyAudio();$('sound').setAttribute('aria-pressed',String(audible));put('sound',audible?'소리 켜짐':'소리 꺼짐');if(audible)sound('signature');if(live)focus()};
for(const s of [$('home'),$('away')])teams.forEach((t,i)=>option(s,i,t.name));$('away').value='1';
const legendReady=legendTeams.length>=2;
$('legendMenu').hidden=$('legendMode').hidden=$('legendMode').disabled=!legendReady;
for(const select of [$('legendHome'),$('legendAway')]){
 const groups=new Map();
 for(const [index,team] of legendTeams.entries()){
  if(!groups.has(team.group)){const group=node('optgroup');group.label=team.group;select.append(group);groups.set(team.group,group)}
  option(groups.get(team.group),index,team.name)
 }
}
if(legendReady)$('legendAway').value='1';
function sourceLink(list,label,url){
 const a=node('a','',label);a.href=url;a.target='_blank';a.rel='noopener noreferrer';list.append(a)
}
function legendRoster(){
 const visible=mode==='legends';$('legendRoster').hidden=!visible;
 if(!visible||!S)return;
 const team=S.team[legendSide];
 put('legendTitle',team.name+' · 30명');
 put('legendMethod',[team.method||'대회·리그 출전 기록과 포지션을 기준으로 선발과 후보를 나눴습니다.',team.through&&'기록 범위 '+team.through,team.evidenceLicense&&'자료 '+team.evidenceLicense].filter(Boolean).join(' · '));
 for(const [id,on] of [['legendRosterHome',!legendSide],['legendRosterAway',!!legendSide]])$(id).setAttribute('aria-pressed',String(on));
 const links=$('legendSources');links.replaceChildren();
 team.sources.forEach((url,i)=>sourceLink(links,'팀 출처 '+(i+1),url));
 for(const [id,players] of [['legendStarts',team.players],['legendBench',team.bench]]){
  const list=$(id);list.replaceChildren();
  for(const p of players){
   const item=node('li'),note=[p.jobs[0],p.country,p.club,p.historical?.season,p.historical?.appearances!=null&&p.historical.appearances+'경기',p.legendSkill&&E.skillText[p.legendSkill]].filter(Boolean).join(' · ');
   item.append(node('span','legendPlayerName',p.name));
   if(note)item.append(node('span','legendPlayerNote',note));
   if(p.sources.length)sourceLink(item,'기록',p.sources[0]);
   list.append(item)
  }
 }
}
$('legendRosterHome').onclick=()=>{legendSide=0;legendRoster()};
$('legendRosterAway').onclick=()=>{legendSide=1;legendRoster()};
function renderKit(el,o){
 const pattern={stripe:'repeating-linear-gradient(90deg,'+o.main+' 0 6px,'+o.accent+' 6px 10px)',center:'linear-gradient(90deg,'+o.main+' 0 39%,'+o.accent+' 39% 61%,'+o.main+' 61%)',sleeve:'linear-gradient(90deg,'+o.accent+' 0 21%,'+o.main+' 21% 79%,'+o.accent+' 79%)',sash:'linear-gradient(45deg,'+o.main+' 40%,'+o.accent+' 41% 54%,'+o.main+' 55%)'};
 el.style.background=pattern[o.pattern]||'linear-gradient(180deg,'+o.accent+' 0 5%,'+o.main+' 6% 90%,'+o.accent+' 91%)';
}
function readSource(){
 const all=teams.flatMap(t=>t.players);
 put('sourceNote','2026년 12월 15일 기준 · 2026/27 시즌 도중 자료. 24팀 '+all.length+'명 중 출전 기록 '+all.filter(p=>p.record).length+'명, 무출전 또는 미연결 '+all.filter(p=>!p.record).length+'명(FPL 0분 '+all.filter(p=>p.recordState==='zero').length+'명 / 기록 미연결 '+all.filter(p=>p.recordState==='missing').length+'명). PL 15라운드 진행 중 집계, UEFA 리그 페이즈 기준. 최고 속도 반영 '+all.filter(p=>p.peak).length+'명이며, 나머지 주력은 출전 기록 또는 포지션을 기준으로 잡았습니다.');
 const credit=$('attribution');
 const looks=globalThis.SF11Looks||{},starters=teams.flatMap(t=>t.players.slice(0,11)).map(p=>looks[p.id]||{});
 const count=k=>starters.filter(p=>p[k]).length;
 credit.append(node('p','','기본 선발 '+starters.length+'명 중 공식 사진 '+count('url')+'명, 공식 신장 '+count('height')+'명, 공식 신장·체중 기반 체형 '+count('build')+'명을 반영했습니다. 사진은 스타일과 색상 참고용이며 확인되지 않은 항목은 공통 표현입니다. 선수 카드에서 해당 출처를 엽니다.'));
 credit.append(node('p','','2026년 12월 13일 명단 스냅샷 · 위키백과 및 OpenFootballBase-Data 기여자. 이름·등번호·포지션을 게임용으로 재구성했습니다. Wikidata 식별자와 확인된 한국어 이름은 CC0입니다. 한국어 493명은 공개 표기, 나머지 214명은 게임용 음역입니다. ‘선수명 한글’을 누르면 원래 표기로 볼 수 있습니다.'));
 for(const item of [{name:'CC BY-SA 4.0',url:'https://creativecommons.org/licenses/by-sa/4.0/'},...teams]){
  const a=node('a','',item.name);a.href=item.url;a.target='_blank';a.rel='noopener noreferrer';credit.append(a,'  ')
 }
}
function readTeam(t,careerSlot){
 const field=mode==='street'?[0,2,6,8,9]:[0,1,2,3,4,5,6,7,8,9,10],players=field.map(i=>localize(t.players[i]));
 if(careerSlot!=null&&story){
  careerProfile=story.p.m;
  players[careerSlot]=L.player(story.p);
 }else if(careerSlot!=null){
  const a=players[careerSlot],f=COMP.career(fixtureState,{club:t.id,role:R.slots[careerSlot],id:a.id,name:a.name});
  careerProfile=f;f.role=R.slots[careerSlot];players[careerSlot]={...COMP.attributes(f,a),name:a.name};
  players[careerSlot].ovr=R.overall(players[careerSlot]);
 }
 return {...t,players,bench:mode==='street'?[]:t.players.slice(11).map(localize),overall:Math.round(players.reduce((sum,p)=>sum+p.ovr,0)/players.length)}
}
function begin(run=false){
 const homeSelect=$('home');mode=$('mode').value;
 if(mode==='legends'&&!legendReady)mode=$('mode').value='friendly';
 const legend=mode==='legends';
 $('legendPair').hidden=!legend;
 homeSelect.closest('.club').hidden=$('away').closest('.club').hidden=legend;
 for(const opt of homeSelect.options){const excluded=mode==='league'&&!COMP.isPL(teams[+opt.value]);opt.disabled=opt.hidden=excluded}
 if(mode==='league'&&!COMP.isPL(teams[+homeSelect.value]))homeSelect.value=String(teams.findIndex(COMP.isPL));
 const home=legend?+$('legendHome').value:+homeSelect.value,pool=legend?legendTeams:teams,club=pool[home],slot=mode==='career'?+$('careerRole').value:null;
 $('careerRole').hidden=slot==null||!!story;
 $('career').hidden=legend;
 $('mode').querySelector('[value="career"]').textContent=story?'선수 키우기':'실명 선수 육성';$('career').setAttribute('aria-pressed',String(mode==='career'));
 $('view').hidden=mode==='street';$('pitch').setAttribute('aria-label',mode==='street'?'실시간 5대5 벽 반사 풋볼':'실시간 11대11 축구 경기');
 careerProfile=league=null;
 if(!legend)R.arrange(club,mode==='street'||mode==='career'?'433':$('shape').value);
 const awaySelect=$(legend?'legendAway':'away');let away=+awaySelect.value,ht=readTeam(club,slot);
 if(away===home)away=(home+1)%pool.length;
 if(careerProfile&&!story)away=(home+1+careerProfile.data.appearances%(teams.length-1))%teams.length;
 if(mode==='league'){
   const season=fixtureState.settings.seasons?.[club.id]||1;
   league=COMP.openLeague(fixtureState,club.id,teams,'2026/27 개인 시즌 '+season);const upcoming=COMP.leagueFixture(league);
   if(upcoming){let idx=teams.findIndex(t=>t.id===upcoming.foe);if(idx>=0)away=idx}else run=false
 }
 awaySelect.value=String(away);
 const rival=pool[away],at=readTeam(legend?rival:R.arrange({...rival,manualShape:false},mode==='street'?'433':rival.shape),null);
 matchId=globalThis.crypto?.randomUUID?.()??(Date.now().toString(36)+Math.random().toString(36).slice(2));
 const seed=(Date.now()&0xffffff)||17;
 S=E.create({home:ht,away:at,mode,duration:story?(story.p.year?80:64):undefined,careerLock:slot,seed,momentMode:!!story?.moments,plan:$('plan').value,shape:legend?'433':$('shape').value,level:$('level').value});
 kit=R.kits(ht,at);document.documentElement.style.setProperty('--home',kit[0].main);document.documentElement.style.setProperty('--away',kit[1].main);
 renderKit($('homeKit'),kit[0]);renderKit($('awayKit'),kit[1]);put('homeOvr',ht.overall);put('awayOvr',at.overall);
 cam=C.create({fieldW:S.field.F,fieldH:S.field.H});
 playerSlot=slot??S.kickoff;squadSide=0;counted=false;lastHud='';lastEvent=0;noticeUntil=0;
 tape=[];clips=[];nextFrame=null;recorded=0;activeClip=-1;highlight=null;replay=null;clipAt=tapeTime=lastScore=0;renew=false;
 $('storyResult').hidden=true;$('careerMomentResult').hidden=true;$('fulltime').hidden=true;$('replay').hidden=true;put('log',mode==='career'?S.p[slot].name+' · 한 선수만 조작':'오른쪽 골문으로 공격합니다.');
 if(run)put('log',S.moments?S.moments.hint:S.drill?S.drill.hint:'오른쪽 골문으로 공격합니다.');
 matchState(run,false);renderModes();squad();legendRoster();hud(true);if(run){readyAudio();sound('start')}
}
function matchState(playing,onHold){
 live=playing;paused=!playing;suspended=onHold;acc=0;dirty=true;clearInput();
 document.body.classList.toggle('playing',playing||!!replay);document.body.classList.toggle('replaying',!!replay);
 for(const k of ['home','away','legendHome','legendAway','career','careerRole','mode','swap'])$(k).disabled=onHold||!!story;
 put('toMenu',story?'‹ 일정':'‹ 처음');
 $('toMenu').setAttribute('aria-label',story?'선수 일정으로':'처음으로');
 put('reset',story?'경기 중단 · 일정으로':'중단하고 새 경기 설정');
 $('away').disabled=onHold||!!league||!!careerProfile;
 $('level').disabled=$('language').disabled=onHold||!!story;$('shape').disabled=mode==='street'||mode==='legends'||!!story;
 $('manage').hidden=$('returnMatch').hidden=!onHold||mode==='street'||!!S.drill||!!S.moments;
 $('pause').hidden=!playing;$('reset').hidden=!onHold;$('exitReplay').hidden=!replay;
 const complete=league&&!COMP.leagueFixture(league);
 $('start').disabled=!!complete;
 put('start',story&&S.phase==='final'?'선수 일정으로  →':complete?'시즌 완료':onHold?'경기 재개  →':S.phase==='final'?(league?'다음 라운드  →':'한 경기 더  →'):'킥오프  →');
 if(playing||replay)focus();
 if(!playing&&!replay){renderModes();squad()}
 resize();hud(true);
}
function setPlan(i,liveChange=false){
 const id=plans[i];if(!id)return;
 $('plan').value=id;S.plans[0]=id;put('planHint',planText[id]);
 if(liveChange){planNotice='전술 · '+$('plan').selectedOptions[0].textContent;noticeUntil=S.time+1.65;hud(true)}
}
function challengeID(){return [S.team[0].id,S.team[1].id,S.level].join(':')}
// Older saves refer to the original player ID, not a first-team slot. Bring a bench player back safely.
function availableCareers(){
 const out=[];
 for(const f of Object.values(fixtureState.careers)){
   if(!f||!(f?.data?.appearances>0||f?.xp>0))continue;
   const h=teams.findIndex(t=>t.id===f.club);if(h<0)continue;
   const t=teams[h],i=t.players.findIndex(p=>t.id+':'+p.id===f.key);if(i<0)continue;
   const p=t.players[i],slots=R.group.map((pos,j)=>p.pos===pos||R.fit(p,R.slots[j])>=2?j:-1).filter(j=>j>=0);
   let slot=slots.find(j=>j===i&&R.slots[j]===f.role)??slots.find(j=>R.slots[j]===f.role)??slots[0];
   if(slot!=null)out.push({f,h,t,i,p,slot})
 }
 return out.sort((a,b)=>b.f.data.appearances-a.f.data.appearances)
}
$('resumeCareer').onchange=()=>{
 if(live||suspended||replay)return;
 const a=availableCareers().find(o=>o.f.key===$('resumeCareer').value);
 if(!a)return;
 const {h,t,i,p,slot}=a;
 t.manualShape=true;if(i!==slot)[t.players[i],t.players[slot]]=[t.players[slot],p];
 $('home').value=String(h);$('careerRole').value=String(slot);begin(false);
 put('log',showName(p)+' · 기존 커리어 불러옴');
};
function renderModes(){
 const fx=COMP.leagueFixture(league);
 put('modeHint',S.drill?'기회당 10초 · 최고 '+(fixtureState.settings.challenges?.[challengeID()]||0)+' / 5':league?fx?fx.round+' / 38 R · '+(fx.home===league.club?'홈':'원정'):'시즌 완료':mode==='street'?'벽 반사 · 오프사이드 없음':careerProfile?'조작 선수를 골라 경기를 마치면 XP 획득':mode==='legends'?'역사 기록으로 편성한 11대11 · 팀당 30명':'11 대 11');syncTempo(tempo);
 put('planHint',planText[S.plans[0]]);
 $('leaguePanel').hidden=!league;$('careerPanel').hidden=!careerProfile;
 const t=$('standings');t.replaceChildren();
 if(league){
  const last=Object.values(fixtureState.leagues).filter(l=>l.club===league.club&&l.round>=38);
  $('newSeason').hidden=!!fx||suspended||live;
  put('leagueHistory',league.name+' · '+(last.length?last.map(l=>{const a=COMP.standings(l),i=a.findIndex(x=>x.id===league.club);return (i+1)+'위 '+(a[i]?.pts||0)+'점'}).join(' / '):'38라운드 진행'));
  let names=Object.fromEntries(teams.map(t=>[t.id,t.name]));
  for(const [i,r] of COMP.standings(league,names).entries()){
   const tr=node('tr',r.id===league.club?'active':'');
   for(const v of [i+1,r.name,r.p,r.w,r.d,r.l,r.gd,r.pts])tr.append(node('td','',v));t.append(tr)
  }
 }
 const buttons=$('traits');buttons.replaceChildren();const f=careerProfile;
 const resume=$('resumeCareer');resume.replaceChildren();$('resumeRow').hidden=true;
 $('careerFoot').hidden=!!story;
 if(!f)return;
 if(story){const m=COMP.mission(story.p.role,S.careerStat);const u=story.p;put('careerline',u.name+' · '+u.role+' · Lv '+u.m.level+' · '+u.m.xp+' XP · '+u.m.data.appearances+'경기');put('mission',m.label+' '+m.current+' / '+m.target+(m.success?' · 달성':' · 목표'));return}
 const careers=availableCareers();if(careers.length){
   $('resumeRow').hidden=false;resume.disabled=live||suspended;
   option(resume,'','육성해 둔 선수 선택');
   for(const {f:old,p,t} of careers)option(resume,old.key,t.abbr+' · '+showName(p)+' / '+old.data.appearances+'경기');
   if(careers.some(a=>a.f.key===f.key))resume.value=f.key;
 }
 put('careerline',S.p[S.careerLock].name+' · Lv '+f.level+' · '+f.xp+' XP · 훈련점수 '+f.sp+' · 누적 '+f.data.appearances+'경기 '+f.data.goals+'골 '+f.data.assists+'도움');
 const mission=COMP.mission(f.role,S.careerStat);
 put('mission','경기 목표 · '+mission.label+'  '+Math.min(mission.current,mission.target)+' / '+mission.target+' · 달성 시 +8 XP');
 const base=teams[+$('home').value].players[S.careerLock],effective=COMP.attributes(f,base);
 R.stats.forEach((key,i)=>{
   const v=effective[key],b=node('button','',statLabels[i]+' '+v+'  ('+(f.upgrades[key]||0)+'/4)');
   b.disabled=live||suspended||f.sp<1||(f.upgrades[key]||0)>=4||v>=97;
   b.onclick=()=>{if(COMP.upgrade(f,key,base)){const ok=COMP.save(fixtureState);begin(false);if(!ok)put('log','브라우저가 저장을 허용하지 않습니다.')}};buttons.append(b)
 });
 const ui={goals:'득점',assists:'도움',shotsOn:'유효슈팅',passes:'패스',tackles:'태클',recoveries:'볼 회수',links:'연결'};
 for(const [key,v] of Object.entries(COMP.TRAITS)){
  if(!v.who.includes(f.role))continue;
  const have=f.traits.includes(key),equipped=f.selected.includes(key);
  const b=node('button','',v.name+(equipped?' · 장착':have?'': ' · '+Object.entries(v.unlock).map(([k,n])=>ui[k]+' '+f.data[k]+'/'+n).join(' ')));
  b.title=v.detail;b.disabled=suspended||live||!have;b.setAttribute('aria-pressed',String(equipped));
  b.onclick=()=>{if(COMP.equip(f,key)){const ok=COMP.save(fixtureState);begin(false);if(!ok)put('log','저장 공간을 확인해 주세요.')}else put('careerline','특성은 동시에 2개까지 장착할 수 있습니다.')};buttons.append(b)
 }
}
const coordinates={
 '433':[[10,50],[28,12],[30,37],[30,63],[28,88],[50,50],[59,22],[59,78],[82,15],[89,50],[82,85]],
 '4231':[[10,50],[27,12],[29,37],[29,63],[27,88],[49,34],[49,66],[68,50],[75,15],[89,50],[75,85]],
 '4141':[[10,50],[26,12],[29,37],[29,63],[26,88],[49,50],[67,37],[67,63],[62,12],[89,50],[62,88]],
 '343':[[10,50],[50,10],[29,25],[29,75],[50,90],[30,50],[55,37],[55,63],[84,22],[89,50],[84,78]],
 five:[[11,50],[32,28],[52,69],[68,24],[85,57]]
};
function squad(){
 if(!S)return;
 const t=S.team[squadSide],actual=(mode==='legends'?legendTeams:teams).find(q=>q.id===t.id),rawIdx=mode==='street'?[0,2,6,8,9][playerSlot]:playerSlot;
 const a=t.players[playerSlot];if(!a)return;
 $('squadHome').setAttribute('aria-pressed',String(!squadSide));$('squadAway').setAttribute('aria-pressed',String(!!squadSide));
 put('sheetTitle',t.name+' · '+(S.field.small?'5인제':S.shapes[squadSide].split('').join('-'))+(suspended&&!squadSide?' · 교체 '+S.subs[0].length+' / 5':''));
 $('returnMatch').hidden=!suspended;
 const opposite=squadSide?0:1;
 put('scout',(squadSide?'내 팀':'상대')+' · '+S.team[opposite].name+' / '+(S.field.small?'5인제':S.shapes[opposite].split('').join('-'))+' · '+$('plan').options[plans.indexOf(S.plans[opposite])]?.textContent+(squadSide?'':'  (게임 전술)'));
 const coords=coordinates[S.field.small?'five':S.shapes[squadSide]];
 const subs=S.queueSubs[squadSide];
 const list=$('lines');list.replaceChildren();
 t.players.forEach((p,i)=>{
  const b=node('button');b.setAttribute('aria-pressed',String(i===playerSlot));b.setAttribute('aria-controls','ratings');
  b.title=p.name;b.append(node('span','role',(S.p[squadSide*S.N+i].job||S.p[squadSide*S.N+i].role)),node('span','rosterName',p.name),node('b','overall',p.ovr));
  b.style.setProperty('--pitch-x',coords[i][0]+'%');b.style.setProperty('--pitch-y',coords[i][1]+'%');
  b.dataset.sub=String(subs.some(o=>o.slot===i));
  if(suspended){
    const bar=node('span','condition'),fill=node('i');fill.style.width=Math.round(S.p[squadSide*S.N+i].stam*100)+'%';bar.append(fill);b.append(bar);
    if(b.dataset.sub==='true')b.firstChild.textContent='교체'
  }
  b.onclick=e=>{
    playerSlot=i;squad();
    if(e.detail===0)list.children[i]?.focus({preventScroll:true});
    else if(matchMedia('(max-width:620px)').matches)$('cardName').scrollIntoView({block:'center'});
  };list.append(b)
 });
 put('cardName',a.name);put('cardOvr',a.ovr);
 const r=a.record,historical=a.historical;
 put('recordTag',t.legend?a.jobs.join('/')+' · 레전드 명단 · 게임 추정 능력치':a.recordState==='custom'?a.jobs[0]+' · 내 선수 · #'+a.number:(a.jobs?.length?a.jobs.join('/')+' · ':'')+(a.name!==a.original?a.original+' · ':'')+(r?'26/27 '+r.comp+' · #'+a.number:'포지션 기준치 · #'+a.number));
 put('record',t.legend?[a.country,a.club,t.era,historical?.appearances!=null&&'출전 '+historical.appearances+'경기',historical?.goals!=null&&historical.goals+'골',...(historical?.awards??[]),E.skillText[a.legendSkill]].filter(Boolean).join(' · '):a.recordState==='custom'&&story?story.p.ledger.length+'경기  ·  '+story.p.m.data.goals+'골  ·  '+story.p.m.data.assists+'도움  ·  컨디션 '+story.p.energy:r?r.min+'분  ·  '+(a.pos==='GK'?r.sv+'선방  ·  '+r.ga+'실점':r.g+'골'+(r.a!=null?'  ·  '+r.a+(r.comp==='PL'?' FPL 도움':'도움'):'')+(r.tk!=null?'  ·  태클 '+r.tk:'')+(a.peak?'  ·  '+a.peak.event+' 최고 '+a.peak.value+' km/h':'')):(a.recordState==='zero'?'FPL 0분 · 포지션 기준치 사용':(t.league==='ENG-PL'?'FPL':'UEFA')+' 출전 기록 미연결 · 포지션 기준치 사용'));
 const proof=$('evidence'),profile=globalThis.SF11Looks?.[a.id],sources=[
   [a.peak?.event+' 속도',a.peak?.url],
   ['선수 기록',a.sources?.[0]],['선수 사진',profile?.url],[profile?.height+' cm',profile?.heightUrl],
   [profile?.weight+' kg',profile?.buildUrl]
 ].filter(([title,url])=>url&&/^https:\/\//i.test(url));
 proof.replaceChildren();
 for(const [label,url] of sources){const a=node('a','',label);a.target='_blank';a.rel='noopener noreferrer';a.href=url;proof.append(a)}
 proof.hidden=!sources.length;
 const rates=$('ratings');rates.replaceChildren();
 const addRate=(key,label,value,description)=>{
  const n=Number.isFinite(value)?Math.round(value):null;
  const row=node('div','rate'),track=node('span'),fill=node('i');
  row.dataset.stat=key;
  if(description){row.title=description;row.setAttribute('aria-description',description)}
  track.setAttribute('aria-hidden','true');
  fill.style.width=(n==null?0:clip(n,0,100))+'%';
  if(n>=85)fill.style.background='var(--gold)';
  track.append(fill);row.append(label,track,node('b','',n??'—'));rates.append(row)
 };
 R.stats.forEach((key,i)=>addRate(key,statLabels[i],a[key]));
 const gamePlayer=S.byTeam[squadSide][playerSlot];
 const fallback=E.physicsAttributes?.(a);
 for(const [key,label,description] of movementLabels){
  addRate(key,label,Number.isFinite(gamePlayer?.[key])?gamePlayer[key]:fallback?.[key],description)
 }
 const select=$('swap');select.replaceChildren();
 if(suspended||S.phase==='final'){
  const request=subs.find(a=>a.slot===playerSlot),current=S.p[squadSide*S.N+playerSlot];
  const can=suspended&&!squadSide&&!S.field.small&&!S.drill&&S.careerLock!==playerSlot;
  put('slotLabel','교체 예약 · 다음 정지 시 투입');
  option(select,'','교체 안 함');
  if(can)for(const q of t.bench){if(E.canSub(S,squadSide,playerSlot,q.id))option(select,q.id,q.name+' · '+q.ovr+(q.record?'':'  기준치'))}
  select.value=String(request?.id??'');select.disabled=!can||select.options.length<2;
  $('swapLabel').hidden=!can;
  const posts=S.queueSubs[0].length,matchEndNote=S.phase==='final'?'경기가 끝났습니다.':squadSide?'상대 선수 정보':S.drill?'다섯 번의 기회에서는 교체할 수 없습니다.':S.field.small?'스트리트는 교체 없이 5명으로 뜁니다.':!can?'커리어 조작 선수는 교체할 수 없습니다.':
      '교체 '+S.subs[0].length+'명 · 예약 '+posts+'명 / 최대 5명. 다음 정지 전에는 예약을 취소할 수 있습니다.';
  put('playerNote','체력 '+Math.round(current.stam*100)+'% · '+matchEndNote);
  select.onchange=()=>{
   const q=t.bench.find(p=>String(p.id)===select.value);
   if(suspended&&!squadSide&&E.queueSub(S,0,playerSlot,q?.id??null))squad()
  };
  return;
 }
 if(t.legend){$('swapLabel').hidden=true;put('playerNote','레전드 선발 명단 · 경기 중 후보와 교체할 수 있습니다.');return}
 select.disabled=false;put('slotLabel','이 자리에 기용할 선수');
 actual.players.forEach((p,i)=>{if(p.pos===a.pos||R.fit(p,S.byTeam[0][playerSlot].job||R.slots[rawIdx])>=2)option(select,i,showName(p)+' · '+p.ovr+(i<11?'  선발':'')+(p.record?'':'  기준치'))});select.value=String(rawIdx);
 $('swapLabel').hidden=!!squadSide||suspended||live;
 put('playerNote',suspended?'경기 전 설정 화면에서만 선발을 바꿀 수 있습니다.':squadSide?'상대 팀 선발은 자동으로 편성됩니다.':'같은 포지션이나 겸임 선수를 기용합니다. 경기 전에 포메이션을 바꾸면 자동 정렬합니다.');
 select.onchange=()=>{
  if(suspended||live||squadSide)return;
  const j=+select.value;[actual.players[rawIdx],actual.players[j]]=[actual.players[j],actual.players[rawIdx]];
  actual.manualShape=true;const remember=playerSlot;begin(false);playerSlot=remember;squad()
 };
}
$('squadHome').onclick=()=>{squadSide=0;squad()};$('squadAway').onclick=()=>{squadSide=1;squad()};

$('language').onclick=()=>{if(suspended||live)return;localNames=!localNames;$('language').setAttribute('aria-pressed',String(localNames));put('language',localNames?'선수명 한글':'선수명 원어');begin(false)};
$('manage').onclick=()=>{squadSide=0;playerSlot=clip(S.selected,0,S.N-1);squad();$('lineup').scrollIntoView({block:'start'})};
$('returnMatch').onclick=()=>{if(suspended)pause()};
$('boardBtn').onclick=()=>{const on=$('lines').classList.toggle('board');$('boardBtn').setAttribute('aria-pressed',String(on));put('boardBtn',on?'배치도':'목록')};
$('shape').onchange=()=>{if(suspended){E.changeShape(S,0,$('shape').value);squad()}else{if(mode!=='career')R.arrange(teams[+$('home').value],$('shape').value,true);begin(false)}};
$('level').onchange=()=>begin(false);
$('newSeason').onclick=()=>{
 if(live||suspended||!league||COMP.leagueFixture(league))return;
 const m=fixtureState.settings.seasons??={};m[league.club]=(m[league.club]||1)+1;
 begin(false);const ok=COMP.save(fixtureState);if(!ok)put('log','저장할 수 없습니다.');
 $('mode').scrollIntoView({block:'center'})
};
function clearInput(){
 INPUT.cancel(keys);dropGesture();dropSprint(true);releaseStick();clearMeters();
 if(S){S.queue=[];E.setStick(S,0,0)}
 phaseStamp.ready=false;phaseStamp.epoch++;
}
function pause(){if(replay){finishReplay();return}if(S.phase==='final'||(!live&&!suspended))return;matchState(!live,live)}
$('start').onclick=()=>{if(suspended)pause();else if(story)clubhouse();else begin(true)};
$('career').onclick=()=>clubhouse();
$('pause').onclick=pause;
$('reset').onclick=()=>story?clubhouse():begin(false);
$('mode').onchange=$('home').onchange=$('away').onchange=$('legendHome').onchange=$('legendAway').onchange=$('careerRole').onchange=()=>begin(false);
$('plan').onchange=()=>setPlan($('plan').selectedIndex);
const camToggle=node('button','','근접');camToggle.type='button';camToggle.setAttribute('aria-label','근접 중계와 전술 시점 전환');
camToggle.setAttribute('aria-pressed','true');$('view').after(camToggle);
camToggle.onclick=()=>{camMode=camMode==='near'?'overview':'near';camToggle.textContent=camMode==='near'?'근접':'전술';camToggle.setAttribute('aria-pressed',String(camMode==='near'));cam.initialized=false;dirty=true;if(live)focus()};
$('view').addEventListener('click',()=>{dirty=true;resize();if(live)focus()});

const touchQuery=matchMedia('(any-pointer:coarse),(max-height:530px),(max-width:680px)');
const touch=()=>touchQuery.matches;
const allowed=()=>live&&!replay&&!portraitHold&&S?.phase==='live';
const phoneGate=$('turnPhone'),fullButton=$('fullscreen');
function syncViewport(){
 const phone=touch(),vertical=phone&&(live||!!replay)&&innerWidth<innerHeight,canPortrait=innerWidth>=300&&innerHeight>=492,
   gated=vertical&&!replay&&!(portraitChoice&&canPortrait),native=vertical&&!gated;
 document.body.classList.toggle('touch-match',phone);
 document.body.classList.toggle('rotate-match',gated);
 document.body.classList.toggle('portrait-match',native);
 phoneGate.hidden=!gated;$('portraitPlay').hidden=!canPortrait;
 if(gated)put('turnTitle',canPortrait?'어떤 화면으로 뛸까요?':'화면을 가로로 돌려주세요');
 if(gated!==portraitHold||native!==portraitMatch){
  portraitHold=gated;portraitMatch=native;clearInput();cam.initialized=false;
  if(native)rendered3D=false;
  if(live&&!S.last&&!S.drill)put('log',native?'위쪽 골문으로 공격합니다.':'오른쪽 골문으로 공격합니다.');
  if(gated)$(canPortrait?'portraitPlay':'portraitBack').focus({preventScroll:true});else if(live)focus()
 }
 fullButton.hidden=!((live||replay)&&phone&&!gated&&document.fullscreenEnabled);
 fullButton.setAttribute('aria-pressed',String(!!document.fullscreenElement));
 fullButton.setAttribute('aria-label',document.fullscreenElement?'전체 화면 닫기':'전체 화면');
 fullButton.title=fullButton.getAttribute('aria-label');
 refreshTouch();
}
function resize(){
 if(!S)return;
 syncViewport();
 if(portraitHold){dirty=true;return}
 const box=c.parentElement.getBoundingClientRect(),full=live||!!replay,ar=full?clip(box.width/Math.max(1,box.height),portraitMatch?.39:.59,3.25):1000/590;
 const three=!S.field.small&&r3.is3D&&!replay&&!portraitMatch;
 dim={w:Math.round(ar*590),h:590};
 const density=three?1:clip((devicePixelRatio||1)*box.width/dim.w,.74,full&&touch()?1.25:1.57);
 const bw=Math.round(dim.w*density),bh=Math.round(dim.h*density);
 if(c.width!==bw||c.height!==bh){c.width=bw;c.height=bh;cam.initialized=false}
 dirty=true;
}
$('portraitBack').onclick=pause;
$('portraitPlay').onclick=()=>{portraitChoice=true;resize();hud(true)};
fullButton.onclick=async()=>{
 if(!live||portraitHold)return;
 try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{}
 if(allowed())focus()
};
document.addEventListener('fullscreenchange',resize);
function rawAim(){if(joy)return{x:joy.x,y:joy.y};const {x,y}=INPUT.snapshot(keys);return{x,y}}
function aim(){
 const raw=rawAim(),p=S.p[S.selected];if(rendered3D)return r3.world(raw,px(p.x),py(p.y),sx,sy);
 if(!cam.raw||!!cam.raw.vertical!==portraitMatch)return portraitMatch?{x:-raw.y,y:raw.x}:raw;
 const m=Math.hypot(raw.x,raw.y);if(m<1e-6)return raw;
 const a=C.map(cam,p.x,p.y),xx=C.map(cam,p.x+1,p.y),yy=C.map(cam,p.x,p.y+1),
   ax=xx[0]-a[0],ay=xx[1]-a[1],bx=yy[0]-a[0],by=yy[1]-a[1],det=ax*by-ay*bx;
 if(Math.abs(det)<1e-6)return raw;
 const x=(by*raw.x-bx*raw.y)/det,y=(ax*raw.y-ay*raw.x)/det,mag=Math.hypot(x,y)||1;
 return{x:x*m/mag,y:y*m/mag}
}
function syncStick(){
 const a=aim(),k=INPUT.snapshot(keys,combat()),held=allowed()&&pressing(performance.now());
 const contain=allowed()&&k.contain;
 if(allowed()&&k.keeper&&!E.setPiece(S))S.keeperRush=Math.max(S.keeperRush,S.play+.22);
 if(held&&touchGesture)touchGesture.wasPressing=true;
 E.setStick(S,a.x,a.y,held||!!sprintHold||!!joy?.boost||k.sprint,k.jockey,k.help,held||!!contain,!!joy)
}
function keyEvent(e,edge){
 const arrow=/^Arrow(Left|Right|Up|Down)$/.test(e.code);
 if(e.altKey||e.metaKey||e.ctrlKey&&!arrow)return;
 const editing=e.target?.closest?.('input,textarea,select,[contenteditable=true]')||e.isComposing;
 if(editing){if(edge==='up'&&keys.codes.has(e.code))INPUT.input(keys,'up',e.code,combat(),performance.now());return}
 if(edge==='down'&&e.code==='Escape'&&(live||replay||suspended)){e.preventDefault();if(!e.repeat)pause();return}
 if(!live||replay||portraitHold)return;
 if(edge==='up'&&keys.codes.has(e.code)&&e.ctrlKey&&!arrow){INPUT.input(keys,'up',e.code,combat(),performance.now());return}
 if(edge==='down'&&/^Digit[1-4]$/.test(e.code)){e.preventDefault();setPlan(+e.code.at(-1)-1,true);return}
 if(e.code==='KeyX'||e.code==='KeyV'){
  e.preventDefault();if(edge==='down'&&!e.repeat)fireMove(e.code==='KeyX'?'skillDribble':'knockOn');return
 }
 if(!INPUT.active.has(e.code))return;e.preventDefault();
 if(edge==='down'&&e.repeat)return;
 const piece=E.setPiece(S);
 if(piece?.t===0&&S.phase==='live'&&['KeyS','KeyA','KeyD','KeyW'].includes(e.code)){
  if(edge==='down'&&!e.repeat)E.command(S,e.code==='KeyS'||e.code==='KeyW'?'restartShort':'restartLong',aim());
  if(edge==='up'&&keys.codes.has(e.code))INPUT.input(keys,'up',e.code,combat(),performance.now());return
 }
 if(S.ball.setFlight&&e.code==='KeyD'){
  if(edge==='down'&&!e.repeat)E.command(S,'aerialTap',aim());
  if(edge==='up'&&keys.codes.has(e.code))INPUT.input(keys,'up',e.code,combat(),performance.now());return
 }
 const a=INPUT.input(keys,edge,e.code,combat(),performance.now(),aim());
 if(a&&S.phase==='live'&&a.name!=='pause')E.command(S,a.name,a.aim,a.power);
 if(arrow&&edge==='down'&&!e.repeat&&allowed()&&!E.setPiece(S)){
  if(e.ctrlKey&&combat()==='attack')fireMove('knockOn');
  else if(e.shiftKey){if(combat()==='attack')fireMove('skillDribble');else E.command(S,'switchDir',aim())}
 }
 if(allowed())syncStick();
}
function applyKeyboardLayout(value,save=false){
 keys.layout=['fifa','fifa-strategic'].includes(value)?'fifa':'legacy';clearInput();
 if(save)try{localStorage.setItem(keyboardKey,keys.layout==='fifa'?'fifa-strategic':'fifa-basic')}catch{}
 for(const id of ['keyboardTop','keyboardMode'])if($(id))$(id).value=keys.layout==='fifa'?'fifa-strategic':'fifa-basic';
 put('keyboardDefense',keys.layout==='fifa'?'Q 선수 전환 / S 몸싸움 압박 / D 태클 / A 슬라이딩 / W 골키퍼 전진 / Z 협력 수비 / C 견제':'S 선수 전환 / D 태클(유지 시 압박) / A 슬라이딩 / W 골키퍼 전진 / Q 협력 수비 / C 견제');
 put('keyboardSupport','Z 지원 요청 / Q 페인팅');
}
for(const id of ['keyboardTop','keyboardMode'])if($(id)){$(id).value=keys.layout==='fifa'?'fifa-strategic':'fifa-basic';$(id).addEventListener('change',e=>applyKeyboardLayout(e.target.value,true))}
document.addEventListener('focusin',e=>{if(e.target?.closest?.('input,textarea,select,[contenteditable=true]')&&live)clearInput()});
window.addEventListener('keydown',e=>keyEvent(e,'down'));window.addEventListener('keyup',e=>keyEvent(e,'up'));
window.addEventListener('resize',resize);window.visualViewport?.addEventListener('resize',resize);
 const blur=()=>{if(live&&!portraitHold)pause();else if(replay)finishReplay();clearInput()};
window.addEventListener('blur',blur);document.addEventListener('visibilitychange',()=>{if(document.hidden)blur()});

const stick=$('stick'),phaseStamp=INPUT.touchState();
const passButton=document.querySelector('[data-act=pass]'),shotButton=document.querySelector('[data-act=shot]'),
 goalKickButton=document.querySelector('[data-act=goalKick]'),sprintButton=document.querySelector('[data-act=sprint]'),
 skillButton=document.querySelector('[data-act=skill]');
const actionButtons=[passButton,shotButton,goalKickButton],meters={pass:$('passMeter'),shot:$('shotMeter')};
const keyMeter=$('keyboardCharge');
const holdMeter={pass:{last:null},shot:{last:null},key:{last:null}};
function goalKickHere(){const g=E.restartSpace(S);return g?.kind==='goalKick'&&g.t===0&&phaseStamp.ready}
function setGauge(el,k,power,on,zone=false){
 const value=on?Math.round(power*100):0,lit=on&&zone&&power>=.49&&power<=.72;
 const signature=[value,on,zone,lit].join(':');if(holdMeter[k].last===signature)return;
 holdMeter[k].last=signature;el.dataset.active=String(on);el.dataset.zone=String(zone);el.dataset.precise=String(lit);
 el.querySelector('.chargeRail > i').style.width=value+'%';
 if(k==='key')el.hidden=!on;else el.setAttribute('aria-valuenow',String(value));
 el.querySelector('.chargeText b').textContent=lit?'정밀 '+value+'%':value+'%';
}
function clearMeters(){
 setGauge(meters.pass,'pass',0,false);setGauge(meters.shot,'shot',0,false,!S?.field.small);setGauge(keyMeter,'key',0,false)
}
function dropGesture(){
 const g=touchGesture;if(!g)return;
 touchGesture=null;g.el.classList.remove('held','pressing');
 try{if(g.el.hasPointerCapture(g.id))g.el.releasePointerCapture(g.id)}catch{}
}
function dropSprint(cancel=false){
 const h=sprintHold;sprintHold=null;sprintButton.classList.remove('held');
 if(h)try{if(sprintButton.hasPointerCapture(h.id))sprintButton.releasePointerCapture(h.id)}catch{}
 if(cancel){recentFlick=null;if(S?.queue)S.queue=S.queue.filter(a=>a.type!=='knockOn'&&a.type!=='skillDribble')}
}
function refreshTouch(){
 const b=S?.ball,t=b?.owner==null?null:S.p[b.owner]?.t;
 const special=E.setPiece(S)?.kind??null;
 if(special!==phaseStamp.special){phaseStamp.special=special;phaseStamp.epoch++;dropGesture();dropSprint(true);keys.charge=null;clearMeters();lastHud=''}
 if(INPUT.observeTouch(phaseStamp,allowed(),t,b?.last)){
  dropGesture();dropSprint(true);keys.charge=null;clearMeters();lastHud='';
  if(S?.held){S.held.press=false;S.held.sprint=!!joy?.boost||INPUT.snapshot(keys).sprint}
 }else if(phaseStamp.ready&&phaseStamp.special&&sprintHold)dropSprint(true)
 return phaseStamp.side
}
function cancellableAttack(g){
 const b=S.ball,receiver=b.owner??b.target;
 const here=b.owner!=null?S.p[b.owner]?.t===0:b.last===0&&b.target!=null;
 return !here||(g?.receiver!=null&&g.receiver!==receiver);
}
function fireMove(type){
 const p=S.p[S.selected];
 if(!allowed()||S.ball.owner!==p.i||S.exempt?.id===p.i||E.setPiece(S)||
    S.play<(p.dMove?.ready??0)||p.stam<(type==='skillDribble'?.24:.13)||
    type==='skillDribble'&&!E.skillOf(p))return;
 const vec=aim(),direction=Math.hypot(vec.x,vec.y)>.14?vec:{x:p.fx,y:p.fy};
 E.command(S,type,direction,.58,{actor:p.i});
}
skillButton?.addEventListener('click',()=>fireMove('skillDribble'));
function queueCombo(f){
 const h=sprintHold,id=S.ball.owner,p=S.p[S.selected];
 if(!h||!f||!phaseStamp.ready||phaseStamp.side!=='attack'||h.epoch!==phaseStamp.epoch||f.epoch!==phaseStamp.epoch||
    touchGesture||id!==p.i||id!==f.owner||f.used||E.setPiece(S))return;
 const k=INPUT.comboIntent(h.at,f.at);if(!k)return;
 f.used=true;
 if(k==='skillDribble'&&h.actor!==id)return;
 const action=k==='skillDribble'&&!E.skillOf(p)?'knockOn':k;
 if(S.play<(p.dMove?.ready??0))return;
 E.command(S,action,f.aim,.58,{actor:id})
}
function drive(e){
 if(!joy||e.pointerId!==joy.id)return;
 const x=(e.clientX-joy.cx)/joy.r,y=(e.clientY-joy.cy)/joy.r,n=Math.hypot(x,y),m=Math.max(1,n);
 joy.x=x/m;joy.y=y/m;joy.boost=n>(joy.boost?.99:1.13);stick.dataset.boost=String(joy.boost);
 const now=performance.now(),f=INPUT.stickFlick(joy.flick,x,y,now,e.type==='pointermove');
 if(f&&phaseStamp.ready&&phaseStamp.side==='attack'&&!touchGesture){
  recentFlick={at:now,aim:aim(),epoch:phaseStamp.epoch,owner:S.ball.owner,used:false};queueCombo(recentFlick)
 }
 stick.firstElementChild.style.transform='translate('+(joy.x*joy.r*.89)+'px,'+(joy.y*joy.r*.89)+'px)';syncStick()
}
function releaseStick(keep=false){
 const prev=joy;joy=null;stick.dataset.boost='false';stick.firstElementChild.style.transform='';
 if(!keep)recentFlick=null;
 if(prev)try{if(stick.hasPointerCapture(prev.id))stick.releasePointerCapture(prev.id)}catch{}
}
stick.addEventListener('pointerdown',e=>{
 if(joy||!allowed()||e.button!==0)return;
 const r=stick.getBoundingClientRect();if(r.width===0)return;
 e.preventDefault();try{stick.setPointerCapture(e.pointerId)}catch{}
 joy={id:e.pointerId,cx:r.left+r.width/2,cy:r.top+r.height/2,r:r.width*.43,x:0,y:0,boost:false,flick:INPUT.stickFlickState()};
 drive(e)
});
stick.addEventListener('pointermove',drive);
for(const k of ['pointerup','pointercancel','lostpointercapture'])stick.addEventListener(k,e=>{
 if(joy?.id!==e.pointerId)return;
 if(k!=='pointerup'&&S?.queue)S.queue=S.queue.filter(a=>a.type!=='knockOn'&&a.type!=='skillDribble');
 releaseStick(k==='pointerup');syncStick()
});
sprintButton.addEventListener('pointerdown',e=>{
 if(refreshTouch()!=='attack'||!phaseStamp.ready||E.setPiece(S)||sprintHold||e.button!==0)return;
 e.preventDefault();try{sprintButton.setPointerCapture(e.pointerId)}catch{}
 const now=performance.now();
 sprintHold={id:e.pointerId,at:now,epoch:phaseStamp.epoch,actor:S.ball.owner};
 sprintButton.classList.add('held');
 if(recentFlick&&now-recentFlick.at<=INPUT.comboWindow)queueCombo(recentFlick);
 syncStick();updatePower(now)
});
for(const k of ['pointerup','pointercancel','lostpointercapture'])sprintButton.addEventListener(k,e=>{
 if(sprintHold?.id===e.pointerId){dropSprint(k!=='pointerup');syncStick();updatePower(performance.now())}
});
function pressing(now){
 const a=touchGesture;
 return !!a&&a.side==='defense'&&a.slot==='shot'&&!S.restartGate&&!S.ball.setFlight&&now-a.start>=INPUT.pressDelay&&Math.hypot(a.dx,a.dy)<24;
}
const touchTitles={pass:'패스',cross:'크로스',lob:'로빙',mobileLob:'로빙',through:'스루',driven:'강한 패스',shot:'슛',chip:'칩',finesse:'감아차기',link:'침투',goalKick:'골킥',headerTap:'헤더',restartShort:'짧은 재개',restartLong:'긴 재개',aerialTap:'헤딩 경합'};
function steerSwipe(g,e,ts){
 g.dx=e.clientX-g.x;g.dy=e.clientY-g.y;
 if(!g.dir&&g.side==='attack'){
  const d=INPUT.swipeDirection(g.dx,g.dy);
  if(d){g.dir=d;g.swiped=ts}
 }
}
function reflectTouch(g,ts,preview=false){
 const ms=ts-g.start,p=S.ball.owner==null?null:S.p[S.ball.owner],
   choice=INPUT.touchIntent(g.slot,'attack',ms,g.dx,g.dy,S.link.owner===0&&S.link.meter===3,false,g.dir,g.dir?ts-g.swiped:0);
 if(g.restart)return E.setPiece(S)?.t===0?(g.slot==='pass'?'restartShort':'restartLong'):null;
 if(g.aerial)return E.aerialWindow(S)===S.selected?'aerialTap':null;
 if(choice==='mobileLob')return E.loftChoice(S,p);
 if(g.fromCross&&!g.dir&&ms<=INPUT.headerTap){
  if(E.headerWindow(S)===g.receiver)return 'headerTap';
  return preview?'headerWait':null;
 }
 return choice;
}
function updatePower(ts){
 const g=touchGesture,pc=keys.charge,zone=!S.field.small;
 const at=allowed()&&g?.side==='attack'?g:null,choice=at?reflectTouch(at,ts,true):null;
 const passLike=at?.slot==='pass'&&!at.restart,shotLike=at?.slot==='shot',
       shotClassic=shotLike&&!at.restart&&!at.aerial&&choice!=='headerTap'&&choice!=='headerWait';
 setGauge(meters.pass,'pass',passLike?INPUT.power(at.slot,ts-at.start):0,passLike);
 setGauge(meters.shot,'shot',shotClassic?INPUT.power('shot',ts-at.start):0,shotClassic,zone&&choice!=='chip');
 setGauge(keyMeter,'key',pc?INPUT.power('shot',ts-pc.now):0,allowed()&&!!pc,zone&&pc?.name!=='chip');
 if(g&&at){
  const note=choice==='headerWait'?'공이 올 때 탭':choice==='headerTap'?'떼면 헤더':choice?touchTitles[choice]+' · 떼기':
    g.slot==='pass'&&g.dir?'잠시 유지':'손을 떼면 취소';
  put(at.slot==='pass'?'passCue':at.slot==='goalKick'?'goalKickCue':'shotCue',note);
 }
 if(g?.side==='defense'&&g.slot==='shot'&&!g.aerial){
  const running=pressing(ts);
  if(running)g.wasPressing=true;
  g.el.classList.toggle('pressing',running);
  put('shotCue',running?'압박 중':S.restartGate?'재개 대기':Math.hypot(g.dx,g.dy)>=24&&!g.wasPressing?'슬라이딩':'길게 누르기');
 }
 if(sprintHold){
  const p=S.p[S.selected],near=ts-sprintHold.at<=INPUT.comboWindow,age=ts-sprintHold.at,skill=E.skillOf(p);
  put('sprintCue',near&&skill?E.skillText[skill]+' · 튕기기':age>=INPUT.knockAfter?'스틱 튕겨 치고 달리기':'질주 중');
 }else{
  const skill=E.skillOf(S.p[S.selected]);
  put('sprintCue',skill?E.skillText[skill]+' 가능':'누르면 질주');
 }
}
function attackControl(g,ts){
 const k=reflectTouch(g,ts);if(k)E.command(S,k,aim(),INPUT.power(g.slot,ts-g.start),{feet:k!=='headerTap'})
}
for(const button of actionButtons){
 const slot=button.dataset.act;
 button.addEventListener('pointerdown',e=>{
  const side=refreshTouch(),restart=E.setPiece(S)?.t===0,aerial=slot==='shot'&&E.aerialWindow(S)===S.selected;
  if(!phaseStamp.ready||touchGesture||e.button!==0||button.hidden||
     (side==='attack'&&!restart&&!aerial&&cancellableAttack()))return;
  if(S.ball.setFlight&&!aerial)return;
  e.preventDefault();try{button.setPointerCapture(e.pointerId)}catch{}
  button.classList.add('held');
  touchGesture={id:e.pointerId,slot,el:button,x:e.clientX,y:e.clientY,dx:0,dy:0,start:performance.now(),side,epoch:phaseStamp.epoch,
   receiver:side==='attack'?(S.ball.owner??S.ball.target):null,wasPressing:false,dir:null,swiped:null,
   restart,aerial,fromCross:slot==='shot'&&S.ball.owner==null&&S.ball.tag==='cross'};
  updatePower(performance.now())
 });
 button.addEventListener('pointermove',e=>{
  const g=touchGesture;if(g?.id!==e.pointerId)return;
  steerSwipe(g,e,performance.now());if(e.cancelable)e.preventDefault()
 });
 const end=(e,fire)=>{
  refreshTouch();const g=touchGesture;if(g?.id!==e.pointerId)return;
  const ts=performance.now(),ms=ts-g.start;
  if(fire)steerSwipe(g,e,ts);
  dropGesture();syncStick();updatePower(ts);hud(true);
  if(!fire||!phaseStamp.ready||g.epoch!==phaseStamp.epoch||g.side!==phaseStamp.side)return;
  if(g.restart||g.aerial){attackControl(g,ts);return}
  if(g.side==='attack'){
   if(!cancellableAttack(g))attackControl(g,ts);
   return
  }
  const k=INPUT.touchIntent(slot,'defense',ms,g.dx,g.dy,false,g.wasPressing);if(k)E.command(S,k,aim())
 };
 button.addEventListener('pointerup',e=>end(e,true));
 button.addEventListener('pointercancel',e=>end(e,false));
 button.addEventListener('lostpointercapture',e=>end(e,false));
 button.addEventListener('click',e=>{
  if(e.detail!==0||e.pointerType==='touch'||e.sourceCapabilities?.firesTouchEvents||touchGesture)return;
  const side=refreshTouch();if(!phaseStamp.ready||button.hidden)return;
  const ts=performance.now();
  const restart=E.setPiece(S)?.t===0,aerial=slot==='shot'&&E.aerialWindow(S)===S.selected;
  if(S.ball.setFlight&&!aerial)return;
  if(restart||aerial||side==='attack'&&!cancellableAttack()){
   attackControl({slot,dx:0,dy:0,start:ts,restart,aerial,fromCross:slot==='shot'&&S.ball.owner==null&&S.ball.tag==='cross',receiver:S.ball.owner??S.ball.target},ts)
  }else E.command(S,INPUT.touchIntent(slot,'defense',0),aim())
 });
}
c.addEventListener('pointerdown',()=>{if(allowed())focus()});
let lastKits='',lastAt=0,preview=null;
function draw(s,dt,ts){
 if(!s)return;
 const p=s.p[s.selected],b=s.ball;
 const active3=!s.field.small&&r3.is3D&&!replay&&!portraitMatch;
 if(active3){
  rendered3D=r3.render({
   focus:{x:px(b.x+clip((p.x-b.x)*.11,-3.25,3.25)+clip(b.vx*.15,-2.7,2.7)),y:py(b.y+clip((p.y-b.y)*.10,-2.7,2.7))},ball:{x:px(b.x),y:py(b.y),z:b.z*8.63},
   players:s.p.map(p=>({x:px(p.x),y:py(p.y),color:p.role==='GK'?(p.t?'#ffc965':'#d8ff44'):kit[p.t].main,
    keeper:p.role==='GK',trim:p.role==='GK'?'#12283e':kit[p.t].accent,shorts:p.role==='GK'?'#142339':kit[p.t].shorts,pattern:p.role==='GK'?'cuff':kit[p.t].pattern,
    active:p.i===s.selected,owner:b.owner===p.i,target:s.link.run?.i===p.i&&s.link.run.until>s.play,label:p.name,look:0,appearance:globalThis.SF11Looks?.[p.uid]||p.appearance,
    speed:Math.hypot(p.vx,p.vy)*15,face:Math.atan2(p.fx,p.fy),trick:E.turnPose(p,s.play),cycle:p.cycle,boot:p.boot,throwAnim:p.throwAnim,plant:p.plantUntil>s.play&&p.plantFoot?{
      k:p.plantFoot.k,x:(p.plantFoot.x-p.x)*sx*.1,z:(p.plantFoot.y-p.y)*sy*.1,weight:clip((p.plantUntil-s.play)/.07,0,1)
    }:null,trap:clip(((p.settleUntil||0)-s.play)/.08,0,1),slide:p.sliding,stumble:p.stumble,fall:p.fall,contactSide:p.contactSide,pose:p.dive>0?'reach':null,head:p.head,shield:p.shield,jump:p.dive>0?.14:p.head>0?.43*Math.sin(Math.PI*p.head/.41):p.dMove?.kind==='flickLob'&&p.dMove.until>s.play?.22*Math.sin(Math.PI*clip((s.play-p.dMove.at)/.62,0,1)):0}))
  },ts);
  if(rendered3D&&(s.phase==='live'||s.phase==='오프사이드')&&!replay){
   // Match the broadcast view's target feedback and offside warning on the 3D pitch.
   const ctx=c.getContext('2d'),pos=(x,y,z=.1)=>{
    const a=r3.project(px(x),py(y),z);
    return a?[a.x*c.width/1000,a.y*c.height/590]:null
   };
   ctx.save();
   if(s.ball.owner===s.selected&&s.selected<s.N&&!E.setPiece(s)){
     if(ts-lastAt>58||!preview){preview=E.choose(s,p,aim());lastAt=ts}
     if(preview){
       const u=pos(preview.q.x,preview.q.y);
       if(u){
        ctx.strokeStyle=preview.off?'#ff9059':'#e1fff5aa';ctx.lineWidth=1.6;
        ctx.beginPath();ctx.ellipse(...u,13.6,6.5,0,0,Math.PI*2);ctx.stroke();
       }
     }
   }
   if(b.setFlight){
    const u=pos(b.setFlight.x,b.setFlight.y);
    if(u){ctx.strokeStyle='#ffe9a9d9';ctx.lineWidth=1.9;ctx.setLineDash([4,3]);ctx.beginPath();ctx.ellipse(...u,17,9,0,0,Math.PI*2);ctx.stroke();ctx.setLineDash([])}
   }
   const off=s.phase==='오프사이드'?s.decision:s.off?.t===0?s.off:null;
   if(s.burst?.t===0&&s.burst.from===s.ball.owner){
    const target=s.p[s.burst.i],u=pos(target.x,target.y),v=pos(target.x+6,s.burst.y);
    if(u&&v){ctx.strokeStyle='#74ffe2';ctx.lineWidth=2;ctx.setLineDash([5,3]);ctx.beginPath();ctx.moveTo(...u);ctx.lineTo(...v);ctx.stroke()}
   }
   if(off){
    const a=pos(off.x,0),b=pos(off.x,s.field.H);
    if(a&&b){ctx.setLineDash([8,6]);ctx.lineWidth=2;ctx.strokeStyle='#ff9059bd';ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke()}
   }
   ctx.restore()
  }
 }else rendered3D=false;
 camToggle.hidden=!!rendered3D;
 if(!rendered3D){
  if(active3)resize();
  const mode=replay?'near':camMode;
  C.step(cam,b,p,dim.w,dim.h,dt,{mode,mobile:touch(),vertical:portraitMatch,target:s.ball.target!=null?s.p[s.ball.target]:null,attacking:(b.owner==null?b.last:s.p[b.owner].t)===0,shot:b.tag==='shot'||s.phase==='골',slow:!!replay});
  if(!replay&&s.phase==='live'&&s.ball.owner===s.selected){if(ts-lastAt>58||!preview){preview=E.choose(s,p,aim());lastAt=ts}}
  else preview=null;
  paint.paint(s,cam,kit,!replay&&(preview||true))
 }
 if(!replay)updatePower(ts);
}
function hud(force=false){
 if(!S||replay)return;
 const sec=Math.min(90*60,Math.floor(S.play/S.duration*90*60)),period=S.half===1?'1H':'2H',event=S.last,bar=S.link.owner===0?S.link.meter:0,stage=combat(),P=S.p[S.selected];
 const m=S.moments,remaining=m?Math.max(0,m.duration-S.play+m.start):null;
 const key=[sec,period,S.phase,event?.id,bar,stage,P.i,S.score.join(':'),Math.ceil(P.stam*100),noticeUntil>S.time,phaseStamp.epoch,S.ball.owner,S.ball.target,S.exempt?.name,S.restartGate?.name,m?.index,m?.waiting,remaining?.toFixed(1),phaseStamp.special,E.headerWindow(S),E.aerialWindow(S),!!S.ball.setFlight,!!S.ball.second,S.play>=(P.dMove?.ready??0),P.stam>=.24].join('|');
 if(!force&&key===lastHud)return;lastHud=key;
 put('h',S.drill?'성공':S.team[0].abbr);put('a',S.drill?'실패':S.team[1].abbr);put('hscore',S.score[0]);put('ascore',S.score[1]);
 put('period',period+' · '+({career:'PLAYER',league:'PL',street:'5V5',friendly:'XI',legends:'LEGENDS',challenge:'훈련'}[mode]));
 put('clock',Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0'));
 const restart=live&&!portraitHold&&S.phase==='live'?S.restartGate:null;
 const special=E.setPiece(S),airborne=live&&!portraitHold&&S.phase==='live'?S.ball.setFlight:null;
 const second=live&&!portraitHold&&S.phase==='live'?S.ball.second:null;
 $('restartNote').hidden=!(restart||airborne||second);
 if(restart){
  put('restartTitle',restart.name+' · '+S.team[restart.t].abbr);
  put('restartCue',restart.t===0?(special?(touch()?'짧게 또는 길게':'S 짧게 · A 길게'):touch()?'지금 패스 가능':'지금 S로 패스 가능'):'상대가 재개할 때까지 대기');
 }else if(airborne){
  put('restartTitle','공중볼 경합');
  put('restartCue',E.aerialWindow(S)===S.selected?(touch()?'지금 헤딩 탭':'지금 D · 헤딩'):'공이 떨어질 자리를 잡으세요');
 }else if(second){
  put('restartTitle','세컨드볼');
  put('restartCue','흘러나온 공을 먼저 잡으세요');
 }
 $('chanceHint').hidden=!(S.drill||m)||!live||S.phase!=='live';
 if(S.drill){
  put('period',(S.drill.index+1)+' / 5');
  put('clock',Math.max(0,10-S.play+S.drill.start).toFixed(1));
  put('chanceHint',(S.drill.index+1)+'. '+S.drill.title);
 }else if(m){
  put('period',Math.min(3,m.index+1)+' / 3');put('clock',S.phase==='final'?'종료':remaining.toFixed(1));
  put('chanceHint',(m.index+1)+'. '+m.title+(m.waiting?' · 조작하면 시작':''));
 }
 let banner=suspended?'일시정지':S.phase==='live'?'':S.phase==='final'?'FULL TIME · '+S.score.join(' : '):S.phase==='골'?'GOAL  '+S.score.join(' : '):S.phase;
 if(S.drill&&S.phase==='final')banner='종료 · '+S.score[0]+' / 5 성공';
 if(m&&S.phase==='final')banner='핵심 장면 종료 · '+S.score.join(' : ');
 $('banner').hidden=!banner;$('banner').firstElementChild.textContent=banner;
 const goal=S.phase==='골'?S.scores.at(-1):null;put('goalSub',S.phase==='오프사이드'&&S.decision?S.decision.name+' · 패스 순간 '+S.decision.dx.toFixed(1)+'m 앞':goal?(S.drill?'':goal.minute+"'  ")+goal.who+(goal.assist?' · '+goal.assist+' 도움':''):S.drill&&S.phase==='공격 종료'?S.last?.msg||'':m&&S.phase==='장면 종료'?m.results.at(-1)?.why||'':'');
 put('roleTag',P.job||P.role);put('playerName',P.name);
 if(noticeUntil>S.time)put('log',planNotice);else if(m?.waiting&&S.phase==='live')put('log',m.hint);else if(event&&!(S.phase==='final'&&careerProfile&&counted))put('log',event.msg);
 $('stamina').style.width=Math.floor(P.stam*100)+'%';$('stamina').style.background=P.stam<.26?'#ff9464':'var(--gold)';
 put('tickLabel',stage==='attack'?'ATTACK  →':'DEFEND  ←');
 put('linknote',bar===3?'U · 침투 지시 가능':bar+' / 3  ·  서로 다른 동료에게 연결');
 $('linkbar').querySelectorAll('i').forEach((e,i)=>e.classList.toggle('hot',bar>i));

const side=phaseStamp.side,ok=phaseStamp.ready,att=side==='attack',piece=special?.t===0?special:null;
 const head=E.headerWindow(S)!=null,aerial=!!S.ball.setFlight,aerialReady=E.aerialWindow(S)===S.selected;
 const call=!!careerProfile&&S.ball.owner!=null&&S.ball.owner!==S.selected;
 const usable=ok&&(piece||aerialReady||(!aerial&&(!att||!cancellableAttack())));
 const labels=piece?['짧게','길게']:aerial?['패스','헤딩 경합']:att?
  [call?'패스 요청':'패스',head?'헤더':call?'슛 요청':'슛']:[careerProfile?'협력':'전환','질주·압박'];
 const dock=$('actionDock');dock.dataset.team=side;dock.dataset.ready=String(!!usable);dock.dataset.goal='false';
 dock.dataset.air=String(head||aerialReady);dock.dataset.flight=String(aerial);dock.dataset.set=String(!!piece);dock.dataset.run=String(att&&bar===3&&!piece&&!aerial);
 put('touchPhase',piece?(piece.kind==='throwIn'?'스로인':'골킥'):aerial?'공중볼':att?'공격':'수비');
 passButton.hidden=aerial;shotButton.hidden=false;sprintButton.hidden=!att||!!piece||aerial;goalKickButton.hidden=true;
 if(skillButton){
  const personal=E.skillOf(P),show=ok&&att&&!piece&&!aerial&&S.ball.owner===P.i&&S.exempt?.id!==P.i;
  const state=!personal?'보유 기술 없음':P.stam<.24?'체력 부족':S.play<(P.dMove?.ready??0)?'준비 중':E.skillText[personal];
  skillButton.hidden=!show;skillButton.disabled=!show||state!==E.skillText[personal];
  const hint=skillButton.querySelector('small');if(hint&&hint.textContent!==state)hint.textContent=state;
  skillButton.setAttribute('aria-label','개인기 · '+state);
 }
 [passButton,shotButton].forEach((v,i)=>{if(v.firstElementChild.textContent!==labels[i])v.firstElementChild.textContent=labels[i]});
 for(const v of actionButtons)v.setAttribute('aria-disabled',String(!usable));
 meters.pass.setAttribute('aria-hidden',String(!att||!!piece||aerial));meters.shot.setAttribute('aria-hidden',String(!att||!!piece||aerial));
 if(!touchGesture||touchGesture.slot!=='pass')put('passCue',piece?'가까운 동료':att?(usable?'↑ 로빙 · ↓ 스루':'공을 받으면 사용'):'탭 · '+(careerProfile?'동료 압박':'선수 바꾸기'));
 if(!touchGesture||touchGesture.slot!=='shot')put('shotCue',piece?'공중볼 경합':aerial?(aerialReady?'지금 탭':'낙하지점 접근'):att?(usable?(head?'짧게 탭':'↑ 칩 · ↓ 감아차기'):'공을 받으면 사용'):'길게 누르기');
}

function report(){
 const [h,a]=S.stats,$stats=$('stats');$stats.replaceChildren();
 const elapsed=h.possession+a.possession||1;
 const names=S.team.map(t=>t.name),columns=[
 ['결과',S.score[0],S.score[1]],['점유율',Math.round(100*h.possession/elapsed)+'%',100-Math.round(100*h.possession/elapsed)+'%'],
 ['슈팅',h.shots,a.shots],['유효슈팅',h.shotsOn,a.shotsOn],['패스 성공',h.completed+'/'+h.passes,a.completed+'/'+a.passes],['태클 성공',h.tackles,a.tackles],
 ['스루패스',h.throughs,a.throughs],['침투 연결',h.served,a.served],['컷백',h.cutbacks,a.cutbacks],['선방',h.saves,a.saves],['침투 지시',h.links,a.links],['골대',h.wood,a.wood],['코너킥',h.corners,a.corners],['오프사이드',h.offsides,a.offsides]
 ];
 $('careerMomentResult').hidden=!S.moments;
 if(S.moments)put('careerMomentResult',S.moments.results.map((v,i)=>(i+1)+'. '+v.title+' · '+v.why+(v.success&&v.why==='시간 종료'?' (연결 성공)':'')).join('  /  '));
 $('challengeResult').hidden=!S.drill;
 if(S.drill){
  put('challengeResult','이 조합 최고 기록 '+(fixtureState.settings.challenges?.[challengeID()]||0)+' / 5  ·  '+S.drill.results.map(d=>d.name+' '+(d.hit?'성공':'실패')).join('  /  '));
  columns[0]=['득점 / 저지',S.score[0],S.score[1]];
 }
 put('resultTitle',S.drill?'다섯 번의 기회 · '+S.score[0]+'회 성공':names[0]+' '+S.score.join(' : ')+' '+names[1]);
 for(const [label,m,n] of columns){
  const row=node('div','compare');row.append(node('b',parseFloat(m)>parseFloat(n)?'better':'',m),node('span','',label),node('b',parseFloat(n)>parseFloat(m)?'better':'',n));$stats.append(row)
 }
 const score=p=>p.goals*6+p.assists*4+Math.min(p.stops,7)*.88+Math.min(p.passes,14)*.32;
 const mvp=[...S.p,...S.subs.flatMap(u=>u.map(e=>e.off))].sort((a,b)=>score(b)-score(a))[0];
 put('mvp','경기 MVP  ·  '+mvp.name+'  /  '+mvp.goals+'골  '+mvp.assists+'도움  '+mvp.stops+'수비 성공');
 const map=$('shotMap'),g=map.getContext('2d'),w=map.width,hh=map.height;
 g.fillStyle='#15523e';g.fillRect(0,0,w,hh);g.strokeStyle='#e4ffea96';g.lineWidth=1.8;
 g.strokeRect(15,15,w-30,hh-30);g.strokeRect(15,hh*.22,88,hh*.56);g.strokeRect(w-103,hh*.22,88,hh*.56);
 g.beginPath();g.moveTo(w*.5,15);g.lineTo(w*.5,hh-15);g.stroke();
 g.beginPath();g.ellipse(w/2,hh/2,48,37,0,0,Math.PI*2);g.stroke();
 for(const e of S.shotMap){
  const x=15+e.x/S.field.F*(w-30),y=15+e.y/S.field.H*(hh-30),goal=e.outcome==='goal';
  g.beginPath();g.arc(x,y,goal?8:5,0,Math.PI*2);g.fillStyle=goal?'#dcff68':e.outcome==='saved'?'#f9ffff':'#0c2633';g.fill();g.lineWidth=2;g.strokeStyle='#e5fff6cf';g.stroke()
 }
 const scorers=$('scorers');scorers.replaceChildren(node('small','','슈팅 위치 · 연두 득점 / 흰색 선방 / 남색 그 외'));
 for(const e of S.scores)scorers.append(node('p','',(S.drill?e.minute+'번째 ':e.minute+"'  ")+S.team[e.t].abbr+' · '+e.who+(e.assist?'  ('+e.assist+')':'')));
 for(const team of [0,1]){
    const r=S.stats[team],e=S.subs[team];
    scorers.append(node('p','',S.team[team].abbr+' · 크로스 '+r.crosses+'  /  헤더 '+r.headers+'  /  교체 '+e.length+'명'))
   }
   if(careerProfile){const m=COMP.mission(careerProfile.role,S.careerStat);scorers.append(node('p','',m.label+' · '+(m.success?'달성 +8 XP':'미달성')))}
   if(nextFrame)archiveReplay();
   const list=$('moments');list.replaceChildren();
   $('momentPanel').hidden=clips.length===0;
   if(clips.length){
    let preferred=clips.map(q=>q.event.outcome).lastIndexOf('goal');
    if(preferred<0)preferred=clips.length-1;
    activeClip=preferred;highlight=clips[preferred].frames;
    for(const [i,r] of clips.entries()){
     const m=r.event,label=m.outcome==='goal'?'골':m.outcome==='saved'?'선방':m.outcome==='post'?'골대':m.outcome==='blocked'?'블록':'슈팅';
     const stamp=m.round?m.round+'회':Math.max(1,Math.ceil(m.at/S.duration*90))+"′";
     const team=S.team[m.t].abbr;
     const item=node('button','moment');
     item.dataset.score=String(m.outcome==='goal');item.setAttribute('aria-label',stamp+' '+team+' '+m.name+' '+label+' 장면 다시 보기');
     item.append(node('b','',stamp+'  '+team+'  ·  '+label),node('span','',m.name));
     item.onclick=()=>{activeClip=i;highlight=r.frames;startReplay()};list.append(item)
    }
   }
   const quality=t=>S.stats[t].xg.toFixed(2);
   put('gameXg',S.drill?'기회별 슈팅을 눌러 다시 볼 수 있습니다.':'경기 내 예상 득점  '+S.team[0].abbr+' '+quality(0)+'  :  '+quality(1)+' '+S.team[1].abbr+'  ·  거리·각도·압박에 따른 게임 추정치');
   $('fulltime').hidden=false;$('replay').hidden=!highlight;
}
function countResult(){
 if(counted||S.phase!=='final')return;counted=true;const [a,b]=S.score;let changed=false;
 if(S.drill){
  const best=fixtureState.settings.challenges??={};
  best[challengeID()]=Math.max(a,best[challengeID()]||0);changed=true
 }
 if(league)changed=COMP.leagueResult(league,matchId,a,b);
 if(story){
  const res=L.finish(story.p,story.id,{score:S.score,tally:S.careerStat,stamina:S.p[story.p.slot].stam,how:S.moments?'moments':'full'});
  const ok=res&&journey.persist();$('storyResult').hidden=false;
  put('storyText',res?story.p.name+' · 평점 '+res.grade+' · +'+res.xp+' XP · +'+res.premium+' C'+(ok?'':' · 저장 공간 확인 필요'):'이미 처리된 경기');
 }else if(careerProfile){
  const out=COMP.result(careerProfile,matchId,S.careerStat,a>b?'win':a<b?'loss':'draw');
  if(out){changed=true;put('log','경기 완료 · +'+out.xp+' XP'+(out.won.length?' · '+out.won.map(k=>COMP.TRAITS[k].name).join(', ')+' 해금':''))}
 }
 if(changed&&!COMP.save(fixtureState))put('log','기록 저장이 차단되었습니다.');
 report();matchState(false,false);renderModes();
 $('fulltime').scrollIntoView({behavior:'auto',block:'nearest'});
}
function archiveReplay(){
 if(!nextFrame||tape.length<2)return;
 clips.push({event:nextFrame,frames:tape.slice()});
 if(clips.length>24)clips.shift();nextFrame=null;
}
function remember(){
 // Lightweight rolling snapshots. Replays never tick the active simulation or write rewards.
 const goal=S.scores.length!==lastScore;
 if(S.time-tapeTime<1/24&&!goal&&S.phase!=='final'&&recorded===S.shotMap.length)return;
 tapeTime=S.time;const b=S.ball;
 tape.push({time:S.time,play:S.play,phase:S.phase,pause:S.pause,selected:S.selected,ball:{x:b.x,y:b.y,z:b.z,vx:b.vx,vy:b.vy,vz:b.vz,owner:b.owner,last:b.last,tag:b.tag,target:b.target},
 p:S.p.map(p=>[p.x,p.y,p.vx,p.vy,p.fx,p.fy,p.cycle,p.boot,p.sliding,p.dive,p.diveDir,p.name,p.no,p.head,p.uid,p.dMove?{...p.dMove}:null,p.plantFoot,p.plantUntil,p.settleUntil,p.stumble,p.fall,p.contactSide]),run:S.link.run?{...S.link.run}:null,held:{...S.held}});
 while(tape.length>1&&S.time-tape[0].time>3.5)tape.shift();
 if(S.shotMap.length>recorded){
   if(nextFrame)archiveReplay();nextFrame=S.shotMap.at(-1);recorded=S.shotMap.length;nextFrame.captureAfter=null
 }
 if(nextFrame){
   if(nextFrame.captureAfter==null&&(b.tag!=='shot'||b.mark!==nextFrame||S.phase!=='live'))nextFrame.captureAfter=S.time+.42;
   if(S.phase==='final'||(nextFrame.captureAfter!=null&&nextFrame.captureAfter<=S.time))archiveReplay()
 }
 if(goal){clipAt=S.time+.52;lastScore=S.scores.length;highlight=tape.slice()}
 else if(clipAt&&S.time>=clipAt){clipAt=0;highlight=tape.slice()}
 else if(!lastScore&&['save','post','shot'].includes(S.last?.kind))highlight=tape.slice()
}
function replayDraw(ts,dt){
 if(!replay)return;
 const elapsed=(ts-replay.start)/1000*.63,time=highlight[0].time+elapsed;
 if(time>highlight.at(-1).time+.28){finishReplay();return}
 while(replay.i<highlight.length-1&&highlight[replay.i+1].time<time)replay.i++;
 const a=highlight[replay.i],b=highlight[Math.min(replay.i+1,highlight.length-1)],frac=clip((time-a.time)/Math.max(.0001,b.time-a.time),0,1),lerp=(x,y)=>x+(y-x)*frac;
 const temp={...S,...a,play:lerp(a.play,b.play),ball:{...a.ball},link:{run:a.run},p:[],off:null};
 for(const k of ['x','y','z'])temp.ball[k]=lerp(a.ball[k],b.ball[k]);
 temp.p=a.p.map((vals,j)=>{
  const q={...S.p[j],name:vals[11],no:vals[12],head:vals[13],uid:vals[14],dMove:vals[15],plantFoot:vals[16],plantUntil:vals[17],settleUntil:vals[18],stumble:vals[19],fall:vals[20],contactSide:vals[21]};['x','y','vx','vy','fx','fy','cycle','boot','sliding','dive','diveDir'].forEach((k,l)=>{
   const u=vals[l],v=b.p[j][l];q[k]=k==='diveDir'?u:k==='cycle'&&u>v?lerp(u,v+1)%1:lerp(u,v)
  });return q
 });
 draw(temp,dt,ts)
}
function startReplay(){
 const r=clips[activeClip]?.event;
 put('replayTag','● REPLAY'+(r?'  ·  '+S.team[r.t].abbr+'  '+r.name:''));
 if(!highlight||S.phase!=='final')return;replay={start:performance.now(),i:0};cam.initialized=false;matchState(false,false);$('banner').hidden=true;$('replayTag').hidden=false
};
$('replay').onclick=startReplay;
$('exitReplay').onclick=finishReplay;
function finishReplay(){
 if(!replay)return;replay=null;cam.initialized=false;$('replayTag').hidden=true;matchState(false,false);hud(true);
}
function frame(ts){
 if(work.hidden){last=ts;requestAnimationFrame(frame);return}
 const dt=clip((ts-last)/1000||0,0,.075);last=ts;
 if(replay)replayDraw(ts,dt);
 else if(live&&portraitHold){
  if(dirty){dirty=false;hud(true)}
 }
 else if(live){
  refreshTouch();syncStick();
  acc+=dt*tempo;
  while(acc>=E.dt){E.tick(S);refreshTouch();remember();acc-=E.dt}
  if(lastEvent!==S.seq){lastEvent=S.seq;sound(S.last?.kind)}
  countResult();draw(S,dt,ts);hud()
 }else if(dirty){dirty=false;draw(S,dt,ts);hud(true)}
 requestAnimationFrame(frame)
}
window.SignatureEleven={
 snapshot:()=>({
  version:'26.12-XI-R18',moments:S.moments?{index:S.moments.index+1,waiting:S.moments.waiting,results:S.moments.results.slice(),timeLeft:Math.max(0,S.moments.duration-S.play+S.moments.start)}:null,tempo,controls:{touch:touch(),rotate:portraitHold,portrait:portraitMatch,side:phaseStamp.side,held:touchGesture?.slot??null,press:!!S.held.press,keyboard:keys.layout==='fifa'?'fifa-strategic':'fifa-basic',keeperRush:S.keeperRush,help:!!S.held.help,sprint:!!S.held.sprint,sprintHeld:!!sprintHold,goalKick:!!goalKickHere(),header:E.headerWindow(S),skill:E.skillOf(S.p[S.selected]),epoch:phaseStamp.epoch},stage:!gates.hidden?'menu':!hub.hidden?'journey':'field',replays:clips.length,challenge:S.drill?{index:S.drill.index+1,title:S.drill.title,results:S.drill.results.slice()}:null,substitutions:S.subs.map(r=>r.map(e=>({minute:e.minute,on:e.on,off:e.off.name}))),pending:S.queueSubs.map(a=>a.map(x=>({...x}))),shapes:S.shapes.slice(),difficulty:S.level,score:[...S.score],restart:S.restartGate?{name:S.restartGate.name,side:S.restartGate.t,secondsLeft:Math.max(0,S.restartGate.until-S.time)}:null,phase:replay?'replay':suspended?'paused':S.phase==='final'?'final':paused?'paused':S.phase,time:S.play,selected:S.selected,
  players:S.p.map(p=>({x:p.x,y:p.y,n:p.name,t:p.t,role:p.job||p.role,native:p.role,speed:p.speed,shot:p.shot,pass:p.pass,def:p.def,control:p.control??p.balance,accel:p.accel,physical:p.physical,balance:p.balance,fitness:p.fitness,ovr:p.ovr,minutes:p.record?.min||0,stamina:p.stam,playerID:p.uid,skill:E.skillOf(p),move:p.dMove??null})),
  ball:{...S.ball},stats:S.stats.map(o=>({...o})),link:{...S.link},matchMode:mode,plans:S.plans.slice(),career:careerProfile?{level:careerProfile.level,xp:careerProfile.xp,games:careerProfile.data.appearances}:null,
  camera:{mode:rendered3D?'3d':camMode,vertical:!!cam.raw?.vertical,x:cam.x,y:cam.y,zoom:cam.raw?.zoom,ball:cam.raw?C.map(cam,S.ball.x,S.ball.y,S.ball.z):null,selectedEdge:cam.raw?C.edge(cam,S.p[S.selected].x,S.p[S.selected].y):null}
 })
};
const gates=$('entrance'),work=$('workspace'),hub=$('journey');
const TEMPO_KEY='signature-eleven:tempo:v1',validTempo=v=>[.75,.86,1].includes(v);
function loadTempo(){
 let separate;
 try{separate=Number(globalThis.localStorage.getItem(TEMPO_KEY))}catch{}
 const legacy=Number(fixtureState.settings?.tempo);
 return validTempo(separate)?separate:validTempo(legacy)?legacy:.86;
}
let tempo=loadTempo();
function syncTempo(v,save=false){
 if(!validTempo(v))return;
 tempo=v;$('tempoTop').value=$('tempo').value=String(v);
 // A preference click must never rewrite a stale competition snapshot from another tab.
 if(save)try{globalThis.localStorage.setItem(TEMPO_KEY,String(v))}catch{}
 const seconds=mode==='league'?150:mode==='street'?84:120;
 if(mode==='friendly'||mode==='street')put('modeHint',(mode==='street'?'벽 반사 · 오프사이드 없음':'11 대 11')+' · 순 경기 약 '+Math.round(seconds/v)+'초')
}
syncTempo(tempo);$('tempoTop').onchange=$('tempo').onchange=e=>syncTempo(+e.target.value,true);
function route(el){
 for(const stage of [gates,work,hub])stage.hidden=stage!==el;
 scrollTo(0,0);dirty=true;
}
function menu(){
 if(live||replay)return;
 if(suspended&&!confirm('진행 중인 경기를 중단하고 처음으로 돌아갈까요? 이번 경기 결과는 기록되지 않습니다.'))return;
 if(suspended)matchState(false,false);
 story=null;clearInput();route(gates);
 const latest=Object.values(fixtureState.leagues).filter(l=>l.round>0&&l.round<38).at(-1);
 const club=latest&&teams.find(t=>t.id===latest.club);
 put('leagueBlurb',club?club.name+' / '+(latest.round+1)+'R 계속':'20개 팀 / 38라운드');
 if(club)$('leagueBlurb').dataset.continue=String(teams.indexOf(club));
 else delete $('leagueBlurb').dataset.continue;
 const saved=journey.active();if(saved){put('careerBlurb',saved.name+' / '+(17+saved.year)+'세 / '+(saved.retired?'은퇴':L.club(saved.team).name));return}
 const resumable=availableCareers()[0];
 put('careerBlurb',resumable?showName(resumable.p)+' / '+resumable.f.data.appearances+'경기':'선수 커리어')
}
function enter(key,legacy=false){
 if(key==='career'&&!legacy){clubhouse();return}
 story=null;
 if(key==='league'&&$('leagueBlurb').dataset.continue)$('home').value=$('leagueBlurb').dataset.continue;
 $('mode').value=key;route(work);begin(false)
}
let story=null;
const L=globalThis.SF11Life,journey=globalThis.SF11Journey({
 el:hub,home:menu,legacy:()=>enter('career',true),
 openMatch:(p,moments=false)=>{
   const f=L.fixture(p);if(!f||!L.allowed(p))return;
   story={p,id:L.playId(p),moments};
   $('mode').value='career';$('home').value=String(teams.findIndex(t=>t.id===p.team));
   $('away').value=String(teams.findIndex(t=>t.id===f.foe));$('careerRole').value=String(p.slot);
   $('shape').value='433';$('plan').value=L.club(p.team).plan;
   route(work);begin(true)
 }
});
function clubhouse(){
 if(live||replay)return;
 if(suspended&&!confirm('경기 기록 없이 선수 일정으로 돌아갈까요?'))return;
 if(suspended)matchState(false,false);
 clearInput();story=null;route(hub);journey.open()
}
$('storyNext').onclick=clubhouse;
$('toMenu').onclick=()=>story?clubhouse():menu();
for(const el of document.querySelectorAll('[data-mode]'))el.onclick=()=>enter(el.dataset.mode);
readSource();begin(false);menu();applyKeyboardLayout(keys.layout);requestAnimationFrame(frame);
})();

