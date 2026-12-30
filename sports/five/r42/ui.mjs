import {ballAction} from './ball-action.mjs';
import {look, hairNames, beardNames} from '../r41/appearance.mjs';
import {TRAITS,CAREER_KEY,PRIOR_KEY,profile,mission,earned,prepareSeason,currentFixture,recordCareerMatch,nextSeason} from '../r41/basketball.mjs';
import {GameTape} from '../r41/tape.mjs';
import {BallCamera,sidelineInput,EndlineCamera,endlineInput,weightForCamera} from '../r41/camera.mjs';
import {SceneDissolve,isCourtReset} from '../r41/screen-motion.mjs';
import {MatchPresentation,NORMAL,layout,nextPace,paceText} from './presentation.mjs';
import {CareerMoments,settleMoments} from './moments.mjs';
import {Five,ShotLab,DRILLS,dist,clamp,ARC,CORNER,RIM_X,STRIPE} from './engine.mjs?v=defender-1';
import {Arena,kits,portrait as drawPortrait} from './arena.mjs';
import {lineup,neutral,roles,specialty,lastName,label} from '../r41/selection.mjs';
const $=id=>document.getElementById(id);
const ctx=$('court').getContext('2d'),teams=globalThis.SF_ROSTERS.teams;
const motionPref=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
const reducedMotion=()=>!!motionPref?.matches;
const dissolve=new SceneDissolve($('court'),$('transitionFrame'));
const beginDissolve=k=>dissolve.begin(k,performance.now(),reducedMotion());
const view=globalThis.SignatureReviewView.make({canvas:$('court'),button:$('view'),sport:'five',W:960,H:540,
 onFallback:()=>beginDissolve('fallback')});
const arena=new Arena($('court'),ctx),camera=new BallCamera(),verticalCamera=new EndlineCamera();
const changeView=$('view').onclick;
$('view').onclick=e=>{
 if(!active||rotateBlocked||portrait||replay)return;
 beginDissolve('view');tap=null;hitAreas=[];
 changeView?.(e);
};
const key=CAREER_KEY,clubIds=teams.map(x=>x.abbr);
const stage=new MatchPresentation();
const held=new Set,owners=new Map,stick={id:null,x:0,y:0};
const captures=new Map,fieldFingers=new Set;
const gamepad={x:0,y:0,held:new Set};
const manual=new Map();
let game=null,pause=true,last=0,stored=false,lastUi=0,cameraTime=0,pace=NORMAL,active=false;
let useVertical=false,portrait=false,rotateBlocked=false,rotateSince=0,shownResult=0,previousPose=null;
let chooser=null,saveWarning='',prevOrigin=null,screenTarget=null,screen='menu',careerView='choose',inputBlocked=false;
const create=(tag,cl='',txt='')=>{const el=document.createElement(tag);if(cl)el.className=cl;if(txt!=='')el.textContent=txt;return el;};
const club=id=>teams.find(t=>t.abbr===id)||teams[0];
const db=(k=key)=>{try{const data=JSON.parse(localStorage.getItem(k)||'{}');return data&&typeof data==='object'?data:{};}catch{return {};}};
function storeCareer(id,value){
 try{const data=db();data[id]=value;localStorage.setItem(key,JSON.stringify(data));return true;}
 catch{saveWarning='브라우저 저장 설정을 확인하세요.';return false;}
}
const gameMode=()=>$('matchType').value==='street'?'street':'nba';
function careerChoice(){
 const career=$('matchType').value==='career'?+$('mode').value:null;
 const custom=$('createName').value.trim().slice(0,24);
 const origin=club($('origin').value);
 const player=origin.players.find(p=>String(p.id)===$('careerPlayer').value);
 const p=career===null?null:custom?{name:custom,id:'mypath:'+custom.toLocaleLowerCase('ko'),position:roles('nba')[career],number:0,rating:{...neutral}}:player||lineup(origin)[career];
 return {career,p,record:p?profile(db(),db(PRIOR_KEY),p.id,p.name):null};
}
const proposal=(r,p)=>prepareSeason(r,{club:$('home').value,preferred:$('away').value,identity:p.id,teams:clubIds});
function loadCareerPlayers(){
 const code=$('origin').value+'-'+$('mode').value;
 if(prevOrigin===code)return;
 prevOrigin=code;
 const t=club($('origin').value),r=db(),select=$('careerPlayer');
 const all=t.players.slice().sort((a,b)=>Number(!!r[b.id])-Number(!!r[a.id])||b.rating.ovr-a.rating.ovr);
 select.replaceChildren();
 for(const p of all)select.append(new Option((r[p.id]?'★ ':'')+p.name+' · '+p.position,String(p.id)));
 select.value=String(lineup(t)[+$('mode').value].id);
}
function fillCareers(){
 const sel=$('careerSaves'),value=sel.value,current=db(),prior=db(PRIOR_KEY);
 const people=teams.flatMap(t=>t.players.map(p=>({...p,abbr:t.abbr})));
 const options=[];
 for(const player of people){
   const id=String(player.id),data=current[id]||prior[player.name];
   if(data)options.push([id,player.name+' · '+player.abbr+' · '+(data.games||0)+'경기']);
 }
 for(const [id,v] of Object.entries(current))if(id.startsWith('mypath:'))options.push([id,(v.bio?.name||id.slice(7))+' · 생성 선수 · '+(v.games||0)+'경기']);
 sel.replaceChildren(new Option('불러올 선수 선택',''),...options.map(([id,label])=>new Option(label,id)));
 if(options.some(o=>o[0]===value))sel.value=value;
 $('legacyChooser').hidden=!options.length;
}
function careerPanel(){
 loadCareerPlayers();
 const {p,record}=careerChoice(),select=$('trait');
 $('careerControls').hidden=!p;$('careerPlayer').disabled=!!$('createName').value.trim();
 select.replaceChildren(new Option('장착 안 함',''));
 for(const t of earned(record||{xp:0}))select.append(new Option(TRAITS[t].label,t));
 if(record){
   select.value=record.trait||'';
   const m=mission(record),season=proposal(record,p),fixture=currentFixture(season),locked=!!(record.season?.scheduleVersion||record.season?.games);
   $('home').disabled=locked;$('away').disabled=locked;$('awayLabel').hidden=false;
   if(locked){$('home').value=season.club;if(fixture)$('away').value=fixture.opponent;}
   $('nextFixture').textContent=saveWarning||(fixture?fixture.label+' · 상대 '+fixture.opponent+(locked?' · 확정':' · 첫 경기 시작 시 확정'):'예정 경기 없음');
   $('fixtureList').textContent=(season.fixtures||[]).map((t,i)=>(i+1)+' '+(t||'기록 없음')+(i<season.games?' ✓':'')).join(' · ');
   $('seasonPanel').textContent='시즌 '+season.number+' · '+season.w+'승 '+season.l+'패 '+season.d+'무 · '+(season.phase==='playoffs'?'PO '+season.round+'R '+season.seriesW+':'+season.seriesL:season.phase==='complete'?season.outcome:season.games+'/8경기')+' · 우승 '+(record.archive||[]).filter(r=>r.outcome==='우승').length+'회';
   $('careerResults').replaceChildren(...(season.record||[]).slice(-4).reverse().map(x=>create('li','',(x.phase==='playoffs'?'PO ':'')+x.opponent+' · '+(x.margin>0?'승 (+':x.margin<0?'패 (':'무 (')+x.margin+')')));
   $('offers').replaceChildren();$('negotiations').hidden=$('renew').hidden=season.phase!=='complete';
   for(const tag of season.offers||[])$('offers').append(new Option(club(tag).ko+(tag===season.club?' · 잔류':''),tag));
   $('careerTitle').textContent=p.name;
   $('careerClub').textContent=club(season.club).ko+' · '+roles('nba')[+$('mode').value];
   const level=1+Math.floor(record.xp/100),tier=Math.min(7,Math.floor(record.xp/120));
   $('careerBrief').textContent='미션 '+m.label+' · 레벨 '+level+' · 획득 '+earned(record).length+'/'+Object.keys(TRAITS).length+' 특성';
   $('careerRank').textContent=record.xp+' XP · 능력 성장 +'+tier+'/7';
   $('careerXP').value=tier===7?120:record.xp%120;
   $('growthLine').textContent=tier===7?'기본 능력 성장 상한에 도달했습니다.':'다음 성장까지 '+(120-record.xp%120)+' XP';
   $('start').disabled=season.phase==='complete';
   $('careerGame').hidden=$('careerMoments').hidden=$('careerMomentsNote').hidden=season.phase==='complete';
   $('careerGame').disabled=$('careerMoments').disabled=!fixture;
   $('traitsStatus').textContent=Object.entries(TRAITS).map(([k,t])=>t.label+' '+(earned(record).includes(k)?'획득':Math.min(record[t.goal]||0,t.need)+'/'+t.need+' · '+t.xp+' XP')+' : '+t.desc).join(' ｜ ');
 }else{
   $('start').disabled=false;$('home').disabled=false;$('away').disabled=false;$('awayLabel').hidden=false;
 }
 if(screen==='career'&&careerView==='choose')fillCareers();
 showLobby();
}
function setCareerView(next){careerView=next;document.body.dataset.careerView=next;}
$('careerSaves').onchange=()=>{
 const id=$('careerSaves').value;if(!id)return;
 const saved=db()[id];if(id.startsWith('mypath:')){
   $('createName').value=saved?.bio?.name||id.slice(7);
   $('origin').value=saved?.bio?.origin||saved?.season?.club||$('home').value;
   if(Number.isInteger(saved?.bio?.position))$('mode').value=String(saved.bio.position);
   prevOrigin=null;careerPanel();return;
 }
 const t=teams.find(t=>t.players.some(p=>String(p.id)===id));if(!t)return;
 const p=t.players.find(p=>String(p.id)===id);
 $('createName').value='';$('origin').value=t.abbr;
 const role=Number.isInteger(saved?.bio?.position)?saved.bio.position:p.position?.startsWith('C')?4:p.position?.startsWith('F')?2:0;
 $('mode').value=String(role);
 prevOrigin=null;loadCareerPlayers();$('careerPlayer').value=id;careerPanel();
};
$('careerConfirm').onclick=()=>{
 const {career,p,record}=careerChoice();if(!p)return;
 const present=record.season?.club,origin=$('origin').value;
 if(!present){$('home').value=origin;if($('away').value===origin)$('away').value=clubIds.find(t=>t!==origin);}
 const bio={...(record.bio||{}),name:p.name,origin,position:career};
 const season=proposal(record,p);
 if(!storeCareer(p.id,{...record,bio,season})){
    $('entryTitle').textContent=saveWarning;return;
 }
 $('entryTitle').textContent='선수 선택';saveWarning='';setCareerView('hub');careerPanel();
};
$('changeCareer').onclick=()=>{saveWarning='';setCareerView('choose');careerPanel();};
$('careerGame').onclick=()=>start();
$('careerMoments').onclick=()=>start('moments');
$('careerTrain').onclick=()=>{
 const {p}=careerChoice();if(p)startLab(club($('home').value),p);
};
$('renew').onclick=()=>{
 const {p,record}=careerChoice();if(!p)return;
 const club=$('offers').value,updated=nextSeason(record,club);
 if(updated===record)return;
 if(!storeCareer(p.id,updated)){$('nextFixture').textContent=saveWarning;return;}
 $('home').value=club;careerPanel();
};
$('trait').addEventListener('change',()=>{
 const {p,record}=careerChoice();
 if(p&&careerView==='hub'&&!storeCareer(p.id,{...record,trait:$('trait').value}))$('nextFixture').textContent=saveWarning;
});
for(const t of [...teams].sort((a,b)=>a.name.localeCompare(b.name)))for(const id of ['home','away','origin','trainTeam']){
 const o=create('option','',t.abbr+' · '+t.name);o.value=t.abbr;$(id).append(o);
}
$('home').value='GSW';$('away').value='BOS';$('origin').value='GSW';$('trainTeam').value='GSW';
function trainRoster(){
 const t=club($('trainTeam').value),players=t.players.slice().sort((a,b)=>b.rating.ovr-a.rating.ovr);
 $('trainPlayer').replaceChildren(...players.map(p=>new Option(p.name+' · '+p.position,String(p.id))));
 trainSummary();
}
function trainSummary(){
 const t=club($('trainTeam').value),p=t.players.find(v=>String(v.id)===$('trainPlayer').value);
 $('trainSummary').textContent=p?p.name+' · OVR '+p.rating.ovr+' · 3점 '+p.rating.three+' · 골밑 '+p.rating.finish+' · 15개 시도':'';
}
$('trainTeam').onchange=trainRoster;$('trainPlayer').onchange=trainSummary;
$('trainStart').onclick=()=>{const t=club($('trainTeam').value),p=t.players.find(v=>String(v.id)===$('trainPlayer').value);if(p)startLab(t,p);};
function openMode(mode){
 active=false;document.body.dataset.live='0';saveWarning='';syncLayout();
 screen=mode==='menu'?'menu':mode==='practice'?'practice':mode==='career'?'career':'match';
 document.body.dataset.screen=screen;
 if(screen==='practice'){trainRoster();}
 else if(screen!=='menu'){
   $('matchType').value=mode;
   $('modeStamp').textContent=mode==='career'?'선수 키우기':mode==='street'?'스트리트':'빠른 경기';
   $('setupTitle').textContent=mode==='career'?'선수 키우기':'오늘의 매치업';
   if(screen==='career'){setCareerView('choose');}
   careerPanel();
 }
 globalThis.scrollTo?.(0,0);
}
for(const e of document.querySelectorAll('[data-enter]'))e.onclick=()=>openMode(e.dataset.enter);
for(const e of document.querySelectorAll('[data-menu]'))e.onclick=()=>openMode('menu');
for(const id of ['home','away','matchType','mode','origin','createName','careerPlayer'])$(id).addEventListener('change',()=>{
 if(id==='matchType'&&screen==='match'&&$('matchType').value==='career'){openMode('career');return;}
 if(id==='matchType'&&screen==='match'){$('modeStamp').textContent=$('matchType').value==='street'?'스트리트':$('matchType').value==='watch'?'전술 관전':'빠른 경기';}
 if($('home').value===$('away').value)$(id==='away'?'home':'away').value=clubIds.find(t=>t!==$('home').value);
 careerPanel();
});
$('createName').addEventListener('input',careerPanel);
const gameTeams=()=>[club($('home').value),club($('away').value)];
const rosterKey=(t,mode=gameMode())=>mode+':'+t.abbr;
function starters(t,side,mode=gameMode(),role=careerChoice()){
 const activeCareer=role.career!==null;
 const fixed=activeCareer?[]:(manual.get(rosterKey(t,mode))||[]);
 const slots=fixed.slice();
 if(activeCareer&&side===0){
   const r=role.record,p=role.p;
   const tier=Math.min(7,Math.floor(r.xp/120));
   const rating={...p.rating};
   for(const k of ['ovr','three','finish','mid','pass','handle','defense','rebound','motor'])rating[k]=Math.min(99,rating[k]+tier);
   slots[role.career]={...p,rating};
 }
 if(activeCareer&&side===1&&t.players.some(p=>p.id===role.p.id))t={...t,players:t.players.filter(p=>p.id!==role.p.id)};
 return lineup(t,mode,slots);
}
function jersey(side,t,p){
 // Original vector warm-up jerseys. Names supplied by the user are never parsed as SVG.
 const [primary,edge]=t.kit,body=side?'#f4f4eb':primary,ink=side?primary:'#fffce9';
 const id='cloth'+side,num=String(p.number??'').replace(/\D/g,'').slice(0,2);
 const pattern='M47 14 73 5C76 31 112 31 115 5L141 14C132 47 147 58 162 64L158 174Q94 182 30 174L26 64C41 58 56 47 47 14Z';
 $('jersey'+side).innerHTML='<defs><linearGradient id="'+id+'"><stop stop-color="#000" stop-opacity=".38"/><stop offset=".28" stop-color="#fff" stop-opacity=".03"/><stop offset=".49" stop-color="#fff" stop-opacity=".2"/><stop offset=".63" stop-color="#fff" stop-opacity=".05"/><stop offset="1" stop-color="#000" stop-opacity=".44"/></linearGradient></defs>'+
 '<g transform="rotate(8,94,90)"><path d="'+pattern+'" fill="'+body+'" stroke="'+ink+'" stroke-width="2"/>'+
 '<path fill="none" stroke="'+edge+'" stroke-width="5" d="M66 8C69 43 119 43 122 8M53 14C62 49 46 63 27 70L32 173M135 14C129 49 143 63 161 70L157 173"/>'+
 '<path d="M37 69 43 174M152 69 145 174" stroke="'+ink+'" stroke-width="2.6"/>'+
 '<text x="94" y="72" fill="'+ink+'" text-anchor="middle" font-family="Arial,sans-serif" font-size="22" font-weight="900" letter-spacing="3">'+t.abbr+'</text>'+
 '<text x="94" y="139" fill="'+ink+'" stroke="'+edge+'" stroke-width="1.6" text-anchor="middle" font-family="Arial,sans-serif" font-size="68" font-weight="1000">'+num+'</text>'+
 '<path d="'+pattern+'" fill="url(#'+id+')"/></g>';
}
const seasonCode=r=>r?(r.league==='NBA'?'':r.league+' ')+String(r.year-1).slice(-2)+'/'+String(r.year).slice(-2):'생성';
const avg=(r,k)=>(r[k]/r.gp).toFixed(1);
const ratingBadge=r=>create('span','rating'+(r.ovr>=85?' elite':''),r.ovr);
function showLobby(){
 const match=gameTeams(),choice=careerChoice(),mode=gameMode(),positions=roles(mode);
 for(const [side,t] of match.entries()){
   const wrap=$('team'+side),list=$('line'+side),players=starters(t,side,mode,choice);
   wrap.style.setProperty?.('--club',t.kit[0]);wrap.style.setProperty?.('--trim',t.kit[1]);
   $('badge'+side).textContent=t.abbr;$('club'+side).textContent=t.ko+' · OVR '+Math.round(players.reduce((a,p)=>a+p.rating.ovr,0)/players.length);
   jersey(side,t,[...players].sort((a,b)=>b.rating.ovr-a.rating.ovr)[0]);
   list.replaceChildren();
   for(const [i,p] of players.entries()){
     const row=create('button','pRow'),r=p.rating,rec=p.record;
     const role=create('span','pRole',positions[i]);role.append(create('i','',p.number!=null?'#'+p.number:''));
     const label=create('span','pName',p.name);
     label.append(create('small','',rec?seasonCode(rec)+' · '+avg(rec,'pts')+' PTS / '+avg(rec,'reb')+' REB / '+avg(rec,'ast')+' AST':'커리어'));
     for(const el of [role,label,create('span','badge',(!side&&i===choice.career?'나 · ':'')+specialty(r)),ratingBadge(r),create('span','caret','›')])row.append(el);
     row.onclick=()=>openSwap(t,side,i,players,choice.career!==null);
     list.append(row);
   }
 }
 $('reset').hidden=choice.career!==null;
 $('lineHint').textContent=choice.career!==null?'실제 선수는 아래에서 변경할 수 있습니다. 120 XP마다 기본 능력치 +1 (최대 +7).':'선수를 누르면 시즌 기록 · 슛 훈련 · 선발 교체';
 $('format').textContent=mode==='street'?'120초 · 21점 선취':'4 × 45초';
 $('lengthNote').textContent=mode==='street'?'공격 12초 · 안쪽 1점 / 바깥 2점':'공격 24초 · 공격 리바운드 14초';
}
$('reset').onclick=()=>{for(const t of gameTeams())manual.delete(rosterKey(t));showLobby();};
function showFacts(p){
 const panel=$('factCard'),r=p.rating,rec=p.record;
 panel.replaceChildren();const h=create('h3','',p.name);h.append(create('strong','','OVR '+r.ovr));panel.append(h);
 const app=look(p);
 const info=[label(rec),p.position,app.inches?Math.round(app.inches*2.54)+' cm':'',app.listed?Math.round(app.listed*.453592)+' kg':'',specialty(r)].filter(Boolean).join('  ·  ');
 panel.append(create('p','',info));
 if(p.id&&typeof p.id==='number'){
   const sample=create('div','appearanceSample'),c=create('canvas'),details=create('div');
   c.setAttribute('aria-label','코트에서 쓰는 선수 모델 외형');drawPortrait(c,p);sample.append(c,details);
   details.append(create('strong','','선수 모델'),create('p','',[
     app.kind?hairNames[app.kind]:'헤어 미확인',
     app.beard?beardNames[app.beard]:'수염 미확인',
     app.skinCode?'사진 색조를 단순화':'색조 미확인'
   ].join(' · ')));
   const a=create('a','','NBA 공식 프로필');a.href='https://www.nba.com/player/'+p.id;a.target='_blank';a.rel='noopener noreferrer';details.append(a);
   panel.append(sample);
 }
 if(rec){
   const f=a=>a.toFixed(1)+'%',three=rec.fg3a?f(100*rec.fg3m/rec.fg3a):'시도 없음';
   panel.append(create('p','',rec.gp+'경기   /   경기당 '+avg(rec,'pts')+'득점 · '+avg(rec,'reb')+'리바운드 · '+avg(rec,'ast')+'도움 · 3점 '+three+' ('+rec.fg3m+'/'+rec.fg3a+')'));
   if(r.priorYear||rec.league!=='NBA'||rec.min<190)panel.append(create('p','',r.priorYear?'적은 출전 시간 보완 · '+String(r.priorYear-1)+'–'+String(r.priorYear).slice(-2)+' 일부 반영':rec.league!=='NBA'?'NBA 출전 기록 없음 · 이전 리그 기록을 낮은 가중치로 반영':'출전 시간이 짧아 포지션 기준치로 보완'));
 }
 const statGrid=create('div','statGrid');
 for(const [k,n] of Object.entries({three:'3점',mid:'중거리',finish:'골밑',ft:'자유투',speed:'속도',handle:'드리블',pass:'패스',strength:'몸싸움',steal:'스틸',block:'블록',defense:'수비',rebound:'리바운드'})){
   const item=create('div'),name=create('label','',n),bg=create('span'),bar=create('i');
   name.append(create('strong','',r[k]));bar.style.width=r[k]+'%';bg.append(bar);item.append(name);item.append(bg);statGrid.append(item);
 }
 panel.append(statGrid);
}
function openSwap(t,side,i,players,locked){
 const pool=$('pool');pool.replaceChildren();$('swapTitle').textContent=t.ko+' · '+roles(gameMode())[i];
 const buttons=[];
 const select=p=>{
   chooser={t,side,i,p,players,locked};showFacts(p);
   for(const [el,v] of buttons)el.className=p.id===v.id?'selected':'';
   const other=players.findIndex(v=>v.id===p.id);
   $('swapNote').textContent=locked?'커리어 선발 고정':other===i?'현재 선발':other>=0?roles(gameMode())[other]+'와 자리 교환':lastName(players[i])+' 대신 출전';
   $('accept').hidden=locked;$('accept').disabled=other===i;
 };
 const current=players[i];
 const list=[...t.players].sort((a,b)=>b.rating.ovr-a.rating.ovr);
 for(const p of list){
   const b=create('button'),status=players.findIndex(v=>v.id===p.id);
   b.append(create('span','pRole',status>=0?roles(gameMode())[status]:p.position));
   b.append(create('span','pName',p.name));b.append(ratingBadge(p.rating));
   b.onclick=()=>select(p);buttons.push([b,p]);pool.append(b);
 }
 select(current);openDialog($('swapDialog'));pool.scrollTop=0;
}
$('accept').onclick=()=>{
 if(!chooser||chooser.locked)return;
 const {t,i,p,players}=chooser,team=players.slice(),other=team.findIndex(v=>v.id===p.id);
 if(other>=0)team[other]=team[i];
 team[i]=p;manual.set(rosterKey(t),team);$('swapDialog').close();showLobby();
};
function capture(e){
 const el=e.currentTarget,id=e.pointerId;
 try{el.setPointerCapture(id);captures.set(id,el);}catch{/* Safari may already have cancelled this touch. */}
}
function clearTouch(){
 const shooting=owners.has('shoot');
 tap=null;fieldFingers.clear();owners.clear();stick.id=null;stick.x=stick.y=0;
 for(const [id,el] of captures){
   try{if(el.hasPointerCapture(id))el.releasePointerCapture(id);}catch{/* Pointer may have ended during rotation. */}
 }
 captures.clear();
 $('thumb').style.transform='';
 for(const el of document.querySelectorAll('#actions .down'))el.classList.remove('down');
 if(shooting&&game)game.charge=null;
}
function resetInputs(){
 clearTouch();hitAreas=[];guide=false;
 held.clear();gamepad.held.clear();gamepad.x=gamepad.y=0;
 if(game)game.charge=null;
}
const gameDialogs=['statsDialog','coachDialog','swapDialog'].map($);
const dialogSource=new WeakMap();
const dialogOpen=()=>gameDialogs.some(el=>el.open);
function openDialog(el,opener=document.activeElement){
 if(el.open)return;
 dialogSource.set(el,opener);
 resetInputs();last=0;stage.clearStep();el.showModal();
 if(active&&game)hud();
}
for(const el of gameDialogs){
 const backdrop=e=>{const rect=el.getBoundingClientRect();return e.target===el&&
   (e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom);};
 let beganOutside=false;
 el.addEventListener('pointerdown',e=>{beganOutside=backdrop(e);});
 el.addEventListener('pointercancel',()=>{beganOutside=false;});
 el.addEventListener('click',e=>{if(beganOutside&&backdrop(e))el.close();beganOutside=false;});
 el.addEventListener('close',()=>{
   beganOutside=false;resetInputs();last=0;stage.clearStep();
   const opener=dialogSource.get(el);dialogSource.delete(el);
   if(!dialogOpen()&&opener?.isConnected&&opener.getClientRects().length)opener.focus({preventScroll:true});
   if(active&&game)hud();
 });
}
const hasTouch=()=>!!(globalThis.navigator?.maxTouchPoints||globalThis.matchMedia?.('(pointer: coarse)').matches);
const tape=new GameTape(),reviewCamera=new BallCamera(),reviewVertical=new EndlineCamera();
let replay=null;
const descriptions={
 auto:'선수별 성향과 빈 공간에 따라 공격을 선택합니다.',
 arc:'코너와 윙으로 벌립니다. 수비가 몰리면 반대편 슈터에게 넘기세요.',
 pick:'아크 근처에서 자동으로 스크린을 요청합니다. 수비가 걸릴 때 돌파하고 롤인하는 빅맨을 찾으세요.',
 drive:'코너를 넓게 벌리고 빅맨은 반대편으로 이동합니다. 돌파 후 골밑이나 코너를 노리세요.',
 switch:'키 차이와 거리를 보고 각자 한 명씩 맡습니다.',
 paint:'도움 수비가 안쪽으로 파고듭니다. 골밑은 단단하지만 외곽슛을 허용할 수 있습니다.',
 press:'한 걸음 더 붙어 패스 길을 압박합니다. 체력 부담과 돌파를 허용할 위험이 커집니다.'
};
const tactics={
 auto:[[100,140],[42,71],[159,94],[74,61],[135,48],'M100 140 42 71 74 61'],
 pick:[[88,139],[24,41],[177,28],[162,97],[71,112],'M88 139 48 108 64 69M71 112 87 55'],
 arc:[[101,148],[19,29],[181,29],[39,115],[159,115],'M101 148 39 115 19 29 M101 148 159 115 181 29'],
 drive:[[100,142],[19,31],[182,31],[43,111],[139,58],'M100 142 82 80 98 39 M82 80 182 31']
};
function diagram(){
 const p=$('playSelection').value,d=$('coverSelection').value;
 $('offNote').textContent=descriptions[p];$('defNote').textContent=descriptions[d];
 const pts=tactics[p];
 for(const [i,c] of [...$('playboard').children].entries()){
   c.setAttribute('cx',pts[i][0]);c.setAttribute('cy',pts[i][1]);
   c.setAttribute('fill',i?'#54edc2':'#ffe3a0');
   c.style.display=game.rules.street&&i>2?'none':'';
 }
 $('routes').setAttribute('d',game.rules.street?'M100 140 44 75':pts[5]);
}
function showQueue(){
 const g=game;
 $('changes').textContent=g.queue.length?g.queue.map(v=>lastName(g.team(v.t)[v.slot])+' → '+lastName(v.target)).join('   •   '):'교체는 다음 5대5 득점 후 또는 쿼터 시작에 진행됩니다.';
 $('clearSub').disabled=!g.queue.length;
}
$('addSub').onclick=()=>{
 const ok=game.queueChange(+$('benchOut').value,$('benchIn').value);
 $('coachNote').textContent=ok?'교체가 예약됐습니다.':'이미 다른 자리에 예약한 선수입니다.';
 showQueue();
};
$('clearSub').onclick=()=>{game.queue=[];$('coachNote').textContent='';showQueue();};
$('playSelection').onchange=diagram;$('coverSelection').onchange=diagram;
$('coach').onclick=()=>{
 if(!game||game.over||replay)return;
 const g=game;
 $('coachHeadline').textContent=g.tags[0]+'   •   '+g.box[0].ast+'도움  /  '+g.box[0].to+'턴오버  /  '+g.box[0].orb+'공격 리바운드';
 $('playSelection').value=g.offense;$('coverSelection').value=g.coverage;
 $('coachNote').textContent=g.autoplay?'관전 중에는 홈 팀 전술을 조정합니다.':'';
 $('rosterSwap').hidden=g.rules.street;
 if(!g.rules.street){
   const now=$('benchOut'),next=$('benchIn');
   now.replaceChildren();next.replaceChildren();
   for(const p of g.team(0))if(p.i!==g.career)now.append(new Option(roles('nba')[p.i]+' · '+p.name+' · '+Math.round(p.stamina*100)+'%',p.i));
   for(const p of g.reserve[0].slice().sort((a,b)=>b.rating.ovr-a.rating.ovr))
     next.append(new Option(p.position+' · '+p.name+' · '+p.rating.ovr,p.id));
   showQueue();
 }
 diagram();openDialog($('coachDialog'),$('coach'));$('coachDialog').scrollTop=0;
};
$('acceptCoach').onclick=()=>{
 const offense=$('playSelection').value,coverage=$('coverSelection').value;
 game.setPlaybook(offense,coverage);
 $('prePlay').value=offense;$('preCover').value=coverage;
 $('coachDialog').close();$('live').textContent='작전 적용 · '+$('playSelection').selectedOptions[0].text;
};
function playback(recent){
 if(!game||replay||(!pause&&!game.over))return;
 const clip=tape.clip(recent);if(!clip)return;
 beginDissolve('replay');reviewCamera.clear();reviewVertical.clear();replay={...clip,start:performance.now(),index:0,lastFrame:0};
 document.body.dataset.replay='1';$('stopTape').hidden=false;
}
function endTape(){
 if(!replay)return;
 beginDissolve('replay');document.body.dataset.replay='0';$('stopTape').hidden=true;
 replay=null;last=0;cameraTime=0;previousPose=null;view.rebase?.();hud();
}
$('stopTape').onclick=endTape;
$('recent').onclick=()=>playback(true);
$('highlight').onclick=()=>playback(false);
$('lastHighlight').onclick=()=>playback(false);
function showTape(t){
 const video=replay,elapsed=Math.max(0,(t-video.start)*.00072),a=video.frames;
 if(elapsed>a.at(-1).tx-a[0].tx+.53){endTape();return;}
 while(a[video.index+1]&&a[video.index+1].tx<=a[0].tx+elapsed)video.index++;
 const e=a[video.index],v=e.fpos(),dt=video.lastFrame?Math.min(.055,(t-video.lastFrame)/1000):0;video.lastFrame=t;
 fitCanvas(true);
 const framing={aspect:$('court').width/$('court').height,shot:e.flight?.kind==='shot',lead:e.fpos(.10),reduced:reducedMotion()};
 const pose={x:v.x,y:v.y,side:e.t,kind:e.flight?.kind,period:e.period,ft:!!e.ft};
 if(!dissolve.current&&isCourtReset(video.priorPose,pose))beginDissolve('reset');
 video.priorPose=pose;
 const c=portrait?reviewVertical.update(v,e.own(),e.hoop(e.t),dt,framing):
   reviewCamera.update(v,e.own(),e.hoop(e.t),dt,hasTouch(),framing.lead,framing);
 arena.draw(e,c,false,hasTouch(),{replay:true,portrait,reduced:reducedMotion()});
 $('clock').textContent='다시보기';$('live').textContent=video.label+'   ·   '+e.msg;
 $('shot').textContent='영상';
 $('careerOut').textContent='득점과 기록에는 반영되지 않습니다.';
 const pc=video.index/(a.length-1);
 ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle='#54edc2';
 ctx.fillRect(0,$('court').height-6,$('court').width*pc,6);ctx.restore();
}
function fitCanvas(follow){
 const canvas=$('court');
 const aspect=canvas.clientWidth/Math.max(canvas.clientHeight||1,1);
 const desired=portrait?Math.max(250,Math.round(aspect*810)):follow&&aspect>1.79?Math.min(2304,Math.round(aspect*810)):1440;
 if(canvas.width!==desired)canvas.width=desired;
}


function start(variant='full'){
 endTape();tape.clear();
 resetInputs();camera.clear();verticalCamera.clear();cameraTime=0;screenTarget=null;view.rebase?.(true);dissolve.reset();
 let [a,b]=gameTeams();const choice=careerChoice(),{career,p,record}=choice,mode=gameMode();
 if(record?.season?.phase==='complete'||record&&careerView!=='hub'||variant==='moments'&&!record)return;
 saveWarning='';let lock=null;
 if(record){
   const c=proposal(record,p),f=currentFixture(c);if(!f)return;
   if(variant!=='moments'&&!storeCareer(p.id,{...record,season:c})){$('nextFixture').textContent='일정을 저장하지 못했습니다. '+saveWarning;return;}
   a=club(c.club);b=club(f.opponent);
   lock={id:p.id,name:p.name,record,fixture:f};careerPanel();
 }
 if(a.abbr===b.abbr)b=teams.find(t=>t!==a);
 const ra=starters(a,0,mode,choice),rb=starters(b,1,mode,choice);
 const GameClass=variant==='moments'?CareerMoments:Five;
 game=new GameClass([ra,rb],{career,mode,offense:$('prePlay').value,defense:$('preCover').value,difficulty:$('difficulty').value,
   fixture:lock?.fixture,identity:p?.id,autoplay:$('matchType').value==='watch',trait:earned(record||{xp:0}).includes($('trait').value)?$('trait').value:''});
 game.registerBench(a,0);game.registerBench(b,1,p?.id);game.tags=[a.abbr,b.abbr];game.clubs=[a,b];game.strip=kits(game.clubs);game.profile=lock;
 launch();
}
function launch(){
 document.body.dataset.lab=game.lab?'1':'0';document.body.dataset.moments=game.moments?'1':'0';
 $('statsHeading').textContent=game.lab?'릴리스 분석':game.moments?'승부 장면 기록':'경기 기록';
 $('detail').textContent=game.lab?'내 릴리스':'경기 기록';
 $('coach').hidden=!!game.lab;
 $('shotmap').hidden=$('shotMapLabel').hidden=!!game.lab;
 document.body.dataset.live='1';document.body.dataset.touch=hasTouch()?'1':'0';
 globalThis.scrollTo?.(0,0);stored=false;pause=false;active=true;last=0;lastUi=0;pace=NORMAL;
 stage.reset(game);shownResult=0;previousPose=null;syncLayout();renderPace();$('pause').textContent='정지';$('pause').disabled=false;
 $('hint').textContent=game.autoplay?'CPU끼리 경기를 진행합니다. 기록에서 선수별 성적과 슛 지도를 확인하세요.':
   '초록 링은 내 선수 · 수비수 목록 또는 1~5로 변경 · 동료를 눌러 직접 패스 · 초록 구간에서 슛 떼기';
 if(game.lab)$('hint').textContent='D 또는 슛을 누르고 초록 구간에 놓으세요. 레이업은 빠르게, 장거리는 조금 늦게 놓습니다. 기록에서 위치별로 비교하세요.';
 $('again').textContent=game.lab?'다시 훈련':game.profile?'다음 일정':'다시 경기';hud();audio.reset();
}
function startLab(t,p){
 endTape();tape.clear();resetInputs();camera.clear();verticalCamera.clear();cameraTime=0;screenTarget=null;view.rebase?.(true);dissolve.reset();
 const b=teams.find(q=>q.abbr!==t.abbr);
 game=new ShotLab(p);game.clubs=[t,b];game.strip=kits(game.clubs);game.tags=[t.abbr,'LAB'];
 game.key='sf:lab:v1:'+p.id;
 try{game.best=clamp(parseInt(localStorage.getItem(game.key))||0,0,15);}catch{}
 launch();
}
$('momentGo').onclick=()=>{
 if(!game?.moments||pause||rotateBlocked||stage.notice||replay)return;
 const index=game.index;
 if(!game.startScene())return;
 resetInputs();last=0;stage.clearStep();tape.clear();
 if(index!==game.index){
   beginDissolve('moment');camera.clear();verticalCamera.clear();cameraTime=0;previousPose=null;view.rebase?.(true);
 }
 hud();
};
$('momentSave').onclick=()=>{if(game?.moments&&game.completed&&!stored)saveCareerResult(game);hud();};
$('labStart').onclick=()=>{
 if(!chooser)return;
 $('swapDialog').close();startLab(chooser.t,chooser.p);
};
function syncLayout(){
 const n=layout(globalThis.innerWidth,globalThis.innerHeight,hasTouch(),useVertical);
 const blocked=active&&n.rotate,vertical=active&&n.vertical;
 document.body.dataset.handheld=n.mobile?'1':'0';
 $('rotateGate').hidden=!blocked;
 $('scene').dataset.layout=blocked?'rotate':vertical?'portrait':n.mobile?'landscape':'desktop';
 document.body.dataset.rotate=blocked?'1':'0';document.body.dataset.vertical=vertical?'1':'0';
 if(blocked===rotateBlocked&&vertical===portrait)return;
 const now=performance.now();
 if(blocked){rotateSince=now;dissolve.finish();}
 else {
   if(rotateBlocked&&replay){replay.start+=now-rotateSince;replay.lastFrame=0;}
   if(active)beginDissolve('rotate');
 }
 const changedAxis=vertical!==portrait;
 rotateBlocked=blocked;portrait=vertical;
 resetInputs();stage.clearStep();last=0;lastUi=0;cameraTime=0;view.rebase?.();
 if(changedAxis&&!blocked){
   if(portrait){verticalCamera.clear();reviewVertical.clear();}
   else{camera.clear();reviewCamera.clear();}
 }
 globalThis.scrollTo?.(0,0);
 if(active&&game)hud();
}
$('useVertical').onclick=()=>{useVertical=true;syncLayout();};
$('returnLandscape').onclick=()=>{useVertical=false;syncLayout();};
addEventListener('resize',syncLayout);
globalThis.screen?.orientation?.addEventListener?.('change',syncLayout);
function setPause(force){
 if(!active||!game||rotateBlocked||game.waiting||game.over||replay)return;
 pause=typeof force==='boolean'?force:!pause;resetInputs();last=0;stage.clearStep();$('pause').textContent=pause?'계속':'정지';hud();
}
$('start').onclick=e=>{start();e.currentTarget.blur();};
$('pause').onclick=()=>setPause();
$('resume').onclick=()=>setPause(false);
$('desk').onclick=()=>{
 if(game&&!pause)setPause(true);
 active=false;document.body.dataset.live='0';syncLayout();dissolve.reset();saveWarning='';careerPanel();globalThis.scrollTo?.(0,0);
};
$('again').onclick=()=>{if(game.lab)startLab(game.clubs[0],game.card);else if(game.profile)$('desk').onclick();else start();};
function renderPace(){
 const s=paceText(pace);$('pace').textContent=s;
 $('pace').setAttribute('aria-label','경기 속도, 현재 '+(pace===NORMAL?'정상 1배':s));
 $('pace').title=pace===NORMAL?'정상 속도':'정상 대비 '+s;
}
$('pace').onclick=()=>{pace=nextPace(pace,game?.autoplay);renderPace();};
const map={ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right',KeyS:'pass',KeyD:'shoot',Space:'shoot',KeyE:'drive',KeyW:'call',KeyQ:'pick',KeyA:'steal',KeyC:'protect',KeyJ:'pass',KeyK:'shoot',KeyL:'drive',KeyI:'call'};
function input(){
 let x=+held.has('right')-+held.has('left'),y=+held.has('down')-+held.has('up');
 if(!x&&!y){x=stick.x;y=stick.y;}
 if(!x&&!y){x=gamepad.x;y=gamepad.y;}
 const p=game?.sel(),guard=held.has('call')||owners.has('call')||gamepad.held.has('call');
 const v=portrait?endlineInput({x,y}):view.mode==='ball'?sidelineInput({x,y}):p?view.world({x,y},p.x,p.y,1,1):{x,y};
 return {x:v.x,y:v.y,guard};
}
function act(a){
 if(!canInput()||(game.lab&&a!=='shoot'))return;
 const {x,y}=input();
 if(a==='pass'&&game.commandPass(x,y))hud();
 if(a==='shoot')game.pressShot();
 if(a==='drive')game.drive();
 if(a==='steal')game.attemptReach();
 if(a==='protect')game.protect();
 if(a==='call'&&!game.t)game.signal();
 if(a==='pick'){
   if(game.flight?.kind==='rebound')game.board();
   else if(!game.t)game.pick();
 }
}
// Keep the screen-space hit areas in the same projection as the displayed frame.
// Touchdown only records intent; a drag/cancel is never a pass.
let hitAreas=[],tap=null,guide=false;
function canInput(){return !!(game&&active&&!pause&&!rotateBlocked&&!stage.notice&&!replay&&!dialogOpen()&&!game.autoplay&&!game.waiting&&!game.over);}
function releaseShot(){
 if(!canInput())return;
 game.release();
 if(stage.observe(game)){last=0;hud();}
}
function manualAllowed(){return canInput()&&!game.lab&&!game.ft;}
const field=$('court');
field.onpointerdown=e=>{
 if(e.pointerType==='touch'){
   if(!manualAllowed())return;
   fieldFingers.add(e.pointerId);
   if(fieldFingers.size>1){tap=null;return;}
 }
 if(!manualAllowed()||tap||e.button>0)return;
 const rect=field.getBoundingClientRect();
 const scale=Math.min(rect.width/field.width,rect.height/field.height);
 const sx=(e.clientX-rect.left-rect.width/2)/scale+field.width/2;
 const sy=(e.clientY-rect.top-rect.height/2)/scale+field.height/2;
 if(sx<0||sy<0||sx>field.width||sy>field.height)return;
 let best=1,pick=null;
 for(const h of hitAreas){
   if(!h||!game.t&&h.i===game.idx)continue;
   if(game.career!==null&&(game.t||game.sel()!==game.own()&&h.i!==game.career))continue;
   const x=(sx-h.x)/(Math.max(h.rx,17/scale)),y=(sy-h.y)/(Math.max(h.ry,17/scale));
   if(x*x+y*y<best){best=x*x+y*y;pick=h;}
 }
 if(!pick)return;
 e.preventDefault();capture(e);
 tap={id:e.pointerId,at:game.tx,side:game.t,slot:pick.i,x:e.clientX,y:e.clientY};
};
field.onpointercancel=field.onlostpointercapture=e=>{
 fieldFingers.delete(e.pointerId);if(tap?.id===e.pointerId)tap=null;
};
field.onpointerup=e=>{
 fieldFingers.delete(e.pointerId);
 if(!tap||e.pointerId!==tap.id)return;
 const a=tap;tap=null;
 if(!manualAllowed()||a.side!==game.t||game.tx-a.at>.66||
     Math.hypot(e.clientX-a.x,e.clientY-a.y)>23)return;
 if(game.direct(a.slot))hud();
};


addEventListener('keydown',e=>{
 if(!active||rotateBlocked||$('statsDialog').open||$('swapDialog').open||$('coachDialog').open)return;
 if(replay){if(e.code==='Escape')endTape();return;}
 if(e.code==='Escape'){setPause();return;}
 if(stage.notice)return;
 if(e.target?.closest?.('select,input'))return;
 if(e.code==='ShiftLeft'||e.code==='ShiftRight'){guide=true;return;}
 if(/^(Digit|Numpad)[1-5]$/.test(e.code)&&manualAllowed()){
   e.preventDefault();if(!e.repeat&&game.direct(Number(e.code.slice(-1))-1))hud();return;
 }
 const a=map[e.code];if(!a||e.target?.closest?.('select,input'))return;
 if(e.code==='Space'&&e.target?.closest?.('button'))return;
 e.preventDefault();if(held.has(a)||e.repeat)return;held.add(a);act(a);
});
addEventListener('keyup',e=>{
 if(e.code==='ShiftLeft'||e.code==='ShiftRight')guide=false;
 const a=map[e.code];if(!a)return;
 if(held.delete(a)&&a==='shoot'&&!owners.has(a))releaseShot();
});
addEventListener('blur',()=>{resetInputs();if(active&&!pause&&!hasTouch())setPause(true);});
function resetAfterBackground(){
 if(!active)return;
 resetInputs();last=0;lastUi=0;cameraTime=0;stage.clearStep();
 if(replay)dissolve.finish();
}
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){
   resetAfterBackground();
   if(!pause&&!rotateBlocked&&!replay&&!dialogOpen())setPause(true);
 }else{resetAfterBackground();if(active&&game)hud();}
});
addEventListener('pagehide',resetAfterBackground);
addEventListener('pageshow',e=>{if(e.persisted){resetAfterBackground();syncLayout();if(active&&game)hud();}});
function liveSurface(target){return active&&!rotateBlocked&&!dialogOpen()&&target?.closest?.('#scene,#liveNav');}
for(const type of ['gesturestart','gesturechange','gestureend'])document.addEventListener(type,e=>{
 if(liveSurface(e.target)&&e.cancelable)e.preventDefault();
},{passive:false});
for(const type of ['pointerup','pointercancel','lostpointercapture'])document.addEventListener(type,e=>{
 captures.delete(e.pointerId);
 if(type!=='lostpointercapture')fieldFingers.delete(e.pointerId);
 if(type==='pointercancel'&&(stick.id===e.pointerId||tap?.id===e.pointerId||[...owners.values()].includes(e.pointerId)))clearTouch();
},true);
const s=$('stick');
function move(e){
 if(e.pointerId!==stick.id)return;
 const b=s.getBoundingClientRect(),dx=e.clientX-b.x-b.width/2,dy=e.clientY-b.y-b.height/2,d=Math.hypot(dx,dy)||1;
 const r=b.width*.40,f=clamp((d/r-.08)/.92,0,1);
 stick.x=dx/d*f;stick.y=dy/d*f;
 $('thumb').style.transform='translate('+dx/d*f*r+'px,'+dy/d*f*r+'px)';
}
s.onpointerdown=e=>{if(!canInput()||stick.id!==null)return;e.preventDefault();stick.id=e.pointerId;capture(e);move(e);};
s.onpointermove=move;
for(const n of ['pointerup','pointercancel','lostpointercapture'])s.addEventListener(n,e=>{
 if(stick.id===e.pointerId){stick.id=null;stick.x=stick.y=0;$('thumb').style.transform='';}
});
for(const b of document.querySelectorAll('[data-act]')){
 let a;
 b.onpointerdown=e=>{
   if(!canInput()||a&&owners.has(a))return;
   a=b.dataset.act;
   if(owners.has(a)||held.has(a))return;
   e.preventDefault();owners.set(a,e.pointerId);capture(e);
   b.classList.add('down');act(a);
 };
 for(const n of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(n,e=>{
   if(owners.get(a)!==e.pointerId)return;
   owners.delete(a);b.classList.remove('down');
   if(a==='shoot'&&game){
     if(n==='pointerup'&&canInput())releaseShot();
     else game.charge=null;
   }
 });
}
let padStart=false;
function pollPad(){
 let pad;
 try{pad=Array.from(globalThis.navigator?.getGamepads?.()||[]).find(p=>p&&p.mapping==='standard');}catch{}
 if(!pad){
   if(gamepad.held.has('shoot')&&game)game.charge=null;
   gamepad.x=0;gamepad.y=0;gamepad.held.clear();padStart=false;return;
 }
 const startNow=!!pad.buttons[9]?.pressed;
 if(startNow&&!padStart&&!$('statsDialog').open&&!$('coachDialog').open)setPause();
 padStart=startNow;if(!canInput())return;
 const x=pad.axes[0]||0,y=pad.axes[1]||0,len=Math.hypot(x,y)||1;
 const amp=clamp((len-.16)/.84,0,1);
 gamepad.x=x*amp/len;gamepad.y=y*amp/len;
 const keys=['pass','drive','shoot','call','pick',game.t?'steal':'protect'],next=new Set();
 for(const [i,k] of keys.entries())if(pad.buttons[i]?.pressed){
   next.add(k);if(!gamepad.held.has(k))act(k);
 }
 if(!next.has('shoot')&&gamepad.held.has('shoot'))releaseShot();
 gamepad.held=next;
}
const audio=(()=>{
 let ac=null,enabled=false,points=0,contact=0,bounce=0,lastBall=0;
 function tap(freq,duration,gain,to=freq,wait=0){
   if(!enabled||!ac||ac.state!=='running')return;
   const osc=ac.createOscillator(),env=ac.createGain(),t=ac.currentTime+wait;
   osc.type='sine';osc.frequency.setValueAtTime(freq,t);osc.frequency.exponentialRampToValueAtTime(to,t+duration);
   env.gain.setValueAtTime(.0001,t);env.gain.exponentialRampToValueAtTime(gain,t+.006);
   env.gain.exponentialRampToValueAtTime(.0001,t+duration);
   osc.connect(env);env.connect(ac.destination);osc.start(t);osc.stop(t+duration+.015);
 }
 function reset(){points=0;contact=0;bounce=0;lastBall=0;}
 $('sound').onclick=()=>{
   try{
    if(!ac)ac=new (globalThis.AudioContext||globalThis.webkitAudioContext)();
    enabled=!enabled;if(enabled)ac.resume();
    $('sound').textContent=enabled?'음향 켬':'음향 끔';
    $('sound').setAttribute('aria-label',enabled?'게임 음향 끄기':'게임 음향 켜기');tap(330,.13,.04,495);
   }catch{$('sound').textContent='음향 불가';}
 };
 function cues(g){
   if(!enabled||pause)return;
   const n=g.score[0]+g.score[1],z=g.fpos().z;
   if(n>points){tap(392,.14,.042,440);tap(523,.24,.054,660,.09);}
   if(!g.flight&&z<12&&lastBall>=12&&bounce<g.tx){tap(137,.092,.065,54);bounce=g.tx+.16;}
   if(g.flight?.kind==='rebound'&&contact<g.tx){tap(360,.089,.041,140);contact=g.tx+.78;}
   lastBall=z;points=n;
 }
 return {cues,reset};
})();
function shotMap(g){
 const el=$('shotmap'),c=el.getContext('2d');c.fillStyle='#111d2b';c.fillRect(0,0,816,237);
 for(const t of [0,1]){
   const ox=t*405+8,oy=118,scale=.47;
   c.save();c.translate(ox,oy);c.scale(scale,scale);c.strokeStyle='#587083';c.lineWidth=2.4;
   c.strokeRect(0,-233,830,466);c.strokeRect(STRIPE-99,-74,179,148);c.beginPath();
   c.arc(RIM_X-99,0,ARC,Math.PI-Math.asin(CORNER/ARC),Math.PI+Math.asin(CORNER/ARC));c.stroke();
   for(const side of [-1,1]){c.beginPath();c.moveTo(RIM_X-99-Math.sqrt(ARC*ARC-CORNER*CORNER),side*CORNER);c.lineTo(825,side*CORNER);c.stroke();}
   c.beginPath();c.arc(RIM_X-99,0,10,0,Math.PI*2);c.stroke();
   c.fillStyle='#b7cad7';c.font='900 25px Arial';c.fillText(g.tags[t],19,-186);
   for(const f of g.shotLog.filter(f=>f.t===t)){
     const x=clamp((t&&!g.rules.street?960-f.x:f.x)-99,16,813),y=clamp(f.y-270,-221,221);
     if(f.made){c.fillStyle='#54edc2';c.beginPath();c.arc(x,y,8.6,0,Math.PI*2);c.fill();}
     else{c.strokeStyle='#ff825a';c.lineWidth=4;c.beginPath();c.moveTo(x-6,y-6);c.lineTo(x+6,y+6);c.moveTo(x-6,y+6);c.lineTo(x+6,y-6);c.stroke();}
   }
   c.restore();
 }
}
$('stats').onclick=e=>{
 if(!game||replay)return;const opener=e?.currentTarget||$('stats');
 const g=game,stats=$('statsBody');stats.replaceChildren();$('statsHead').replaceChildren();
 const row=(target,cells,heading=false)=>{
   const tr=create('tr');
   for(const [i,v] of cells.entries())tr.append(create(heading||!i?'th':'td','',v));
   target.append(tr);
 };
 if(g.lab){
   row($('statsHead'),['지점','성공','그린','평균 오차'],true);
   for(const [spot] of DRILLS){
     const attempts=g.shotLog.filter(a=>a.location===spot),n=attempts.length;
     const goals=attempts.filter(a=>a.made).length,green=attempts.filter(a=>a.grade==='그린').length;
     const delta=n?Math.round(attempts.reduce((s,a)=>s+Math.abs(a.offset),0)/n)+' ms':'–';
     row(stats,[spot,goals+'/'+n,green+'/'+n,delta]);
   }
   const a=$('playerStats');a.replaceChildren();
   const p=create('p','',lastName(g.sel())+' · 그린 '+g.greens+'/'+g.shotLog.length+' · 최고 '+g.best+'/15');
   a.append(p);
   const early=g.shotLog.filter(a=>a.grade==='빠름').length,late=g.shotLog.filter(a=>a.grade==='늦음').length;
   a.append(create('p','', '빠름 '+early+'회 · 늦음 '+late+'회. '+(early>late?'슛을 조금 더 길게 눌러보세요.':late>early?'슛을 조금 일찍 놓아보세요.':'초록 구간의 중앙을 노리세요.')));
   openDialog($('statsDialog'),opener);return;
 }
 row($('statsHead'),['항목',...g.tags],true);
 const pairs=[['점수',...g.score],...(g.moments?[['장면 시작 점수',...g.opening],['플레이한 장면 득점',...g.score.map((v,i)=>v-g.opening[i])]]:[]),['야투',...g.box.map(a=>a.fg+'/'+a.fga)],
   [g.rules.street?'외곽 2점':'3점',...g.box.map(a=>a.three+'/'+a.threeA)],
   ['자유투',...g.ftMakes.map((x,i)=>x+'/'+g.ftAtt[i])],
   ...Object.entries({ast:'도움',reb:'리바운드',stl:'스틸',blk:'블록',to:'턴오버'}).map(([k,n])=>[n,...g.box.map(a=>a[k])]),
   ['파울',...g.fouls]];
 for(const line of pairs)row(stats,line);
 $('playerStats').replaceChildren();
 for(const t of [0,1]){
   const table=create('table'),head=create('thead'),body=create('tbody');
   row(head,[g.tags[t],'득점','야투','도움','REB','STL','BLK'],true);
   for(const p of g.boxPlayers(t)){
     const a=p.line;
     row(body,[lastName(p),a.pts,a.fg+'/'+a.fga,a.ast,a.reb,a.stl,a.blk]);
   }
   table.append(head);table.append(body);$('playerStats').append(table);
 }
 shotMap(g);openDialog($('statsDialog'),opener);
};
$('detail').onclick=$('stats').onclick;
function draw(now){
 if(!game)return;
 fitCanvas(view.mode==='ball'||view.is3D);
 const dt=cameraTime?(now-cameraTime)/1000:0;cameraTime=now;
 const g=game,b=g.fpos(),p=g.autoplay?g.own():g.sel(),owner=g.own(),target=screenTarget;
 const pose={x:b.x,y:b.y,side:g.t,kind:g.flight?.kind,period:g.period,ft:!!g.ft};
 if(!pause&&!dissolve.current&&isCourtReset(previousPose,pose))beginDissolve('reset');
 previousPose=pose;
 const phase=g.flight?.kind;
 const rim=g.hoop(g.inbound?1-g.t:g.t),shot=phase==='shot'||phase==='net'||phase==='rebound',reduced=reducedMotion();
 const dr=dist(b,rim),dp=target?dist(b,target):Infinity,ds=dist(b,p);
 const br=.25*weightForCamera(dr,shot?223:176,shot?348:249),bp=.16*weightForCamera(dp,155,226),bx=.11*weightForCamera(ds,132,225);
 const viewFocus={x:b.x+(rim.x-b.x)*br+(target?target.x-b.x:0)*bp+(p.x-b.x)*bx,
   y:b.y+(rim.y-b.y)*br+(target?target.y-b.y:0)*bp+(p.y-b.y)*bx};
 const nearN=Math.max(dr*weightForCamera(dr,shot?250:178,shot?365:267),
   target?dp*weightForCamera(dp,161,245):0);
 if(!portrait&&view.render({
   theme:g.clubs[0].kit,street:!!g.rules.street,clock:g.lab||g.ft?null:Math.ceil(g.timer),guide:guide&&manualAllowed(),
   focus:viewFocus,framing:{near:Math.min(260,nearN),shot,reduced,freeze:pause},ball:b,
   players:g.players.map(q=>{
     const motion=ballAction(g,q,b);
     const shooting=q.action!=='board'&&q.shotAt>g.tx-.4;
     return {
     x:q.x,y:q.y,t:q.t,i:q.i,number:q.number,charging:!g.flight&&q===g.own()&&g.charge!==null,color:g.strip[q.t].body,trim:g.strip[q.t].edge,
     appearance:look(q),face:q.heading,scale:look(q).modelHeight,
     letter:g.strip[q.t].text,label:lastName(q),speed:Math.hypot(q.vx,q.vy),cycle:q.phase/(2*Math.PI),
     pose:motion.kind||(q===owner&&g.charge!==null?'gather':q.reach?'steal':q.guard?'reach':shooting?'shoot':q.protect?'protect':q.boost?'drive':''),
     jump:motion.lift||(!motion.kind?(q.guard>0?Math.sin(q.guard/.53*Math.PI)*.9:shooting?Math.sin((g.tx-q.shotAt)*Math.PI/.4)*.87:0):0),
     poseWeight:motion.weight,
     owner:q===owner&&!g.flight,hand:q.hand,target:q===target||q===owner,active:q===p
   };})
 },now)){
   hitAreas=g.teams[0].map(q=>{
     const at=view.project?.(q.x,q.y,2.85);
     return at?{x:at.x*$('court').width/960,y:at.y*1.5,rx:29,ry:49,i:q.i}:null;
   });
   if(!pause&&!g.over){
     const ratio=$('court').height/540,bleed=Math.max(0,($('court').width/ratio-960)*.5);
     ctx.save();ctx.setTransform(ratio,0,0,ratio,bleed*ratio,0);
     const caption=(x,y,w,label,color='#fff6d9')=>{
       ctx.fillStyle='#0c1727ed';ctx.fillRect(x-w/2,y-16,w,32);
       ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=color;ctx.font='800 16px system-ui';ctx.fillText(label,x,y);
     };
     const s=g.shotFeedback;
     if(s&&s.until>g.tx&&!g.ft)caption(480,27,284,[s.grade,s.label,s.contest].filter(Boolean).join('  /  '),s.accuracy&&s.grade?'#63ffd9':'#fff6d9');
     if(!g.lab&&!g.ft){
       const hoop=g.hoop(g.t),rim=view.project?.(hoop.x,hoop.y,5);
       if(rim&&(rim.x<12||rim.x>948||rim.y<7||rim.y>345)){
         const x=rim.x>480?887+bleed:73-bleed;
         caption(x,28,112,rim.x>480?'골대  ▶':'◀  골대');
       }
       if(target&&target!==p){
         const spot=view.project?.(target.x,target.y,2.85);
         if(spot&&(spot.x<20||spot.x>940||spot.y<18||spot.y>348)){
           const x=spot.x>480?864+bleed:96-bleed;
           const y=spot.y>280?374:94;
           const label='패스 · '+lastName(target);
           caption(x,y,142,label,'#f5df9a');
           if(!target.t)hitAreas[target.i]={i:target.i,x:(x+bleed)*ratio,y:y*ratio,rx:67*ratio,ry:21*ratio};
         }
       }
       const w=143,h=75,x=12-bleed,y=11;
       ctx.fillStyle='#091322d1';ctx.fillRect(x-4,y-4,w+8,h+8);ctx.strokeStyle='#a4b3c7';ctx.lineWidth=.94;ctx.strokeRect(x,y,w,h);
       ctx.fillStyle='#657284';ctx.fillRect(x+w*.5,y,1,h);
       const dot=(p,r,color)=>{ctx.beginPath();ctx.arc(x+(p.x-36)*w/888,y+(p.y-37)*h/466,r,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();};
       for(const q of g.players)dot(q,q===p||q===target?4.47:3.26,q===target?'#ffd26c':q.t?'#ff8e6e':'#54edc2');
       dot(b,2.72,'#ffdebe');
     }
     ctx.restore();
   }
   if(pause||g.over){
     ctx.save();ctx.fillStyle='#06111c75';ctx.fillRect(0,0,960,540);ctx.fillStyle='white';ctx.font='800 36px system-ui';ctx.textAlign='center';
     ctx.fillText(g.over?(g.lab?'훈련 완료':'경기 종료'):'일시정지',480,248);ctx.restore();
   }
   return;
 }
 $('court').dataset.render=portrait?'portrait-endline':view.mode;
 const narrow=hasTouch()||$('court').clientWidth<900;
 const lead=g.flight?g.fpos(.135):{x:b.x+owner.vx*.15,y:b.y+owner.vy*.11,z:23};
 const anchor=g.flight||g.gather?b:{x:owner.x,y:owner.y,z:30};
 const framing={aspect:$('court').width/$('court').height,receiver:target,shot,lead,reduced,freeze:pause};
 const c=portrait?verticalCamera.update(anchor,p,rim,pause?0:dt,framing):view.mode==='flat'?{x:0,y:0,z:1}:
   camera.update(anchor,p,rim,pause?0:dt,narrow,lead,framing);
 hitAreas=arena.draw(g,c,!portrait&&view.mode==='flat',narrow,{paused:pause,target,guide:guide&&manualAllowed(),portrait,reduced})||[];
}
function saveCareerResult(g){
 if(!g.profile||!g.over||stored)return;
 const p=g.profile,existing=db()[p.id],meta={club:g.tags[0],opponent:g.tags[1],teams:clubIds};
 const got=g.moments?settleMoments(existing,g,meta):
   existing&&recordCareerMatch(existing,p.fixture.id,{...meta,margin:g.score[0]-g.score[1],stats:g.careerStats});
 if(!got||got===existing){
   stored=true;saveWarning='이미 저장됐거나 일정이 바뀌어 결과를 추가하지 않았습니다.';return;
 }
 if(storeCareer(p.id,got)){
   stored=true;saveWarning=g.moments?'경기 결과 저장 완료':'';
 }else if(!g.moments)stored=true;
}
function showMoment(g,notice){
 const waiting=!!(g.moments&&g.waiting&&!pause&&!replay&&!rotateBlocked&&!notice);
 $('momentCard').hidden=!waiting;
 $('momentSave').hidden=!(g.moments&&g.completed&&!stored&&!notice);
 $('again').hidden=!!(g.moments&&g.completed&&!stored);
 if(!waiting)return;
 const i=g.report.length,next=g.scenes[i],previous=g.report.at(-1);
 $('momentStep').textContent='4쿼터 · 승부 장면 '+(i+1)+'/'+g.scenes.length;
 $('momentTitle').textContent=next.label;
 $('momentIdea').textContent=next.idea;
 $('momentStory').textContent=previous?
   (previous.side===0?'직전 공격 '+previous.points[0]+'득점':previous.won?'직전 수비 성공':'직전 수비 '+previous.points[1]+'실점')+
   ' · '+g.score.join(' : '):'시작 '+g.score.join(' : ')+' · 이전 구간은 점수만 반영합니다.';
 $('momentGo').textContent=i?'다음 장면':'장면 1 시작';
}
// Select only currently eligible on-court defenders, without modifying the lineup.
const defenderSwitch=$('defenderSwitch'),defenderSlots=$('defenderSlots');
let defenderLineup='';
function defenseSwitchAllowed(){
 return manualAllowed()&&game.ready&&game.t===1&&game.career===null;
}
defenderSlots.addEventListener('click',e=>{
 const b=e.target.closest('button[data-slot]');
 if(!b||!defenseSwitchAllowed())return;
 if(game.direct(Number(b.dataset.slot)))hud();
});
function paintDefenderSwitch(g){
 const show=defenseSwitchAllowed();
 defenderSwitch.hidden=!show;
 if(!show)return;
 const players=g.teams[0];
 const signature=JSON.stringify(players.map(p=>[p.id,p.name,p.i,p.number]));
 if(signature!==defenderLineup){
   defenderLineup=signature;
   defenderSlots.replaceChildren(...players.map(p=>{
     const b=create('button','defenderSlot');
     b.type='button';b.dataset.slot=String(p.i);
     b.setAttribute('aria-label',(p.i+1)+'번 슬롯 · '+p.name+' 수비수 선택');
     b.title=p.name+' · 키 '+(p.i+1);
     b.append(create('span','defenderNumber',String(p.number??p.i+1)),
              create('span','defenderPosition',roles(g.rules.street?'street':'nba')[p.i]));
     return b;
   }));
 }
 for(const b of defenderSlots.children){
   const on=Number(b.dataset.slot)===g.sel().i;
   if(b.getAttribute('aria-pressed')!==String(on))b.setAttribute('aria-pressed',String(on));
 }
}
function hud(){
 if(!game)return;
 const g=game,s=g.score,board=g.flight?.kind==='rebound',notice=stage.notice;
 const showResult=!!notice&&!pause&&!replay&&!rotateBlocked;
 const blocked=pause||rotateBlocked||g.waiting||g.over||g.autoplay||!!replay||dialogOpen();
 if((blocked||notice)&&!inputBlocked)resetInputs();
 inputBlocked=!!(blocked||notice);
 const hold=g.charge!==null;
 $('scoreResult').hidden=!showResult;
 document.body.dataset.result=showResult?'1':'0';
 if(notice&&shownResult!==notice.id){
   shownResult=notice.id;
   $('scoreResult').dataset.side=String(notice.side);$('scoreResult').dataset.made=notice.made?'1':'0';
   $('resultTeam').textContent=[g.tags[notice.side],notice.name].filter(Boolean).join(' · ');
   $('resultTitle').textContent=notice.title;
   $('resultScore').textContent=g.tags[0]+' '+s[0]+' : '+s[1]+' '+g.tags[1]+' · '+notice.after;
 }
 showMoment(g,notice);
 document.body.dataset.block=blocked?'1':'0';
 $('score').textContent=g.tags[0]+' '+s[0]+' : '+s[1]+' '+g.tags[1];
 $('broadcastScore').dataset.pos=String(g.t);
 $('hudHome').textContent=g.tags[0];$('hudAway').textContent=g.tags[1];$('hudPointsH').textContent=s[0];$('hudPointsA').textContent=s[1];
 $('clock').textContent=(g.overtime?'OT'+g.otCount:g.rules.street?'3×3':'Q'+g.period)+' · '+g.time.toFixed(1);
 $('shot').textContent=g.ft?'FT':g.inbound?'재개':Math.ceil(g.timer)+'초';$('shot').dataset.urgent=g.timer<5?'1':'0';
 $('fouls').textContent='파울 '+g.periodFouls[0]+':'+g.periodFouls[1];
 $('flow').textContent=g.ft?'자유투 '+g.ft.left+'/'+g.ft.total:'연결 '+g.flow[0]+'/2';
 $('live').textContent=g.over?(g.autoplay?'경기 종료':s[0]===s[1]?'무승부':s[0]>s[1]?'승리':'경기 종료'):
   (rotateBlocked?'회전 대기':pause?'일시정지':notice?(notice.title+' · '+notice.after):g.moments?'장면 '+(g.index+1)+'/'+g.scenes.length+' · '+g.msg:(($('court').dataset.fallback==='slow-3d'&&!portrait?'중계 화면 전환 ｜ ':'')+g.msg));
 $('pass').textContent=g.t?(g.career!==null?'고정':'변경'):g.inbound?'인바운드':g.career!==null&&g.sel()!==g.own()?'콜 패스':'패스';
 $('pass').setAttribute('aria-label',g.t?(g.career!==null?'커리어 선수 고정':'가까운 수비수로 변경'):g.inbound?'인바운드 패스':'패스');
 $('pass').disabled=!!game.lab||!!g.ft||!!(g.t&&g.career!==null);
 paintDefenderSwitch(g);
 $('shoot').textContent=g.ft?'자유투':g.t?'견제':'슛';
 $('reach').textContent=g.t?'스틸':'보호';$('reach').dataset.act=g.t?'steal':'protect';
 $('drive').textContent=g.t?'가속':'돌파';$('call').disabled=!!g.inbound;$('call').textContent=g.t?'밀착':'컷';
 $('pick').textContent=board?'리바운드':'스크린';$('pick').disabled=!!g.inbound||!!(g.t&&!board);
 $('shoot').disabled=$('drive').disabled=$('reach').disabled=!!g.inbound;
 $('meter').hidden=!hold;
 if(hold){
   const {target:center,width:w}=g.shotWindow();
   $('window').style.left=100*(center-w)+'%';$('window').style.width=200*w+'%';
   $('fill').style.left=100*clamp(g.charge,0,1)+'%';
 }
 $('timeoutTools').hidden=!pause||g.over;$('recent').disabled=tape.frames.length<3;
 $('highlight').disabled=!tape.lastBasket;$('lastHighlight').disabled=tape.frames.length<3;
 $('resume').hidden=!pause||g.over;$('finalBtns').hidden=!g.over||!!notice;$('pause').disabled=g.over||!!g.waiting;
 if(g.lab){
   if(g.over&&!stored){
     stored=true;game.best=Math.max(g.greens,g.best);
     try{localStorage.setItem(g.key,String(game.best));}catch{}
   }
   screenTarget=null;
   $('score').textContent='그린 '+g.greens+'/15';
   $('hudHome').textContent='그린';$('hudPointsH').textContent=g.greens;
   $('hudAway').textContent='성공';$('hudPointsA').textContent=g.box[0].fg;
   $('broadcastScore').dataset.pos='';
   $('clock').textContent=g.over?'종료':g.spot;
   $('shot').textContent=g.shotLog.length+'/15';
   $('flow').textContent='최고 '+g.best+'/15';
   $('fouls').textContent='성공 '+g.box[0].fg;
   $('live').textContent=pause?'훈련 정지':g.msg;
   const a=g.shotWindow();
   $('careerOut').textContent=lastName(g.sel())+' · '+(g.over?'최고 '+g.best+'/15':'목표 '+Math.round(a.target*1000)+' ms');
   return;
 }
 const v=input();screenTarget=!g.flight&&!g.t&&!g.ft&&!g.autoplay?(g.career!==null&&g.sel()!==g.own()?g.sel():g.receiver(g.own(),v.x,v.y)):null;
 if(g.profile){
   const p=g.profile,a=g.careerStats,m=mission(p.record);
   if(g.over&&!stored&&!g.moments)saveCareerResult(g);
   $('careerOut').textContent=saveWarning||(g.moments&&g.over&&!stored?'결과 저장 시 커리어에 반영':p.name+' · '+(g.trait?TRAITS[g.trait].label+' · ':'')+a.pts+'득점 '+a.ast+'도움 '+a.stl+'스틸 '+a.blk+'블록 · 미션 '+m.label+' '+a[m.key]+'/'+m.n);
 }else $('careerOut').textContent=g.autoplay?'CPU 관전':(g.t?'수비 · ':'공격 · ')+lastName(g.sel())+' #'+(g.sel().number??'–');
}
function frame(t){
 const dt=last?Math.max(0,(t-last)/1000):0;last=t;
 if(active&&game&&!rotateBlocked&&!document.hidden){
   if(replay){showTape(t);dissolve.paint(t);requestAnimationFrame(frame);return;}
   const previous=stage.notice;
   pollPad();
   if(!pause&&!dialogOpen()){
     stage.advance(game,dt,pace,input(),g=>tape.record(g));
     audio.cues(game);
   }
   if(previous!==stage.notice||t-lastUi>33||game.over&&!stored){hud();lastUi=t;}
   draw(t);dissolve.paint(t);
 }
 requestAnimationFrame(frame);
}
careerPanel();openMode('menu');requestAnimationFrame(frame);
