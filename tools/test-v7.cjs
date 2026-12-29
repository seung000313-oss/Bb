#!/usr/bin/env node
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');

const ROOT = path.resolve(__dirname, '..');
const FILES = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.csv':'text/csv; charset=utf-8',
  '.json':'application/json','.png':'image/png','.css':'text/css; charset=utf-8'};
const delay = ms => new Promise(r=>setTimeout(r,ms));

async function until(predicate, label, timeout=15000) {
  const end=Date.now()+timeout;
  while(Date.now()<end){
    const result=await predicate();
    if(result)return result;
    await delay(50);
  }
  throw Error('Timed out: '+label);
}
class Page {
  constructor(socket) {
    this.socket=socket;this.id=0;this.waiting=new Map();this.errors=[];
    socket.addEventListener('message',e=>{
      const m=JSON.parse(e.data);
      if(m.id){
        const {resolve,reject}=this.waiting.get(m.id);this.waiting.delete(m.id);
        if(m.error)reject(Error(m.error.message));else resolve(m.result);
      }else if(m.method==='Runtime.exceptionThrown'){
        this.errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);
      }
    });
  }
  send(method,params={}){
    return new Promise((resolve,reject)=>{
      const id=++this.id;this.waiting.set(id,{resolve,reject});
      this.socket.send(JSON.stringify({id,method,params}));
    });
  }
  async eval(expression){
    const value=await this.send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,userGesture:true});
    if(value.exceptionDetails)throw Error(value.exceptionDetails.exception?.description||value.exceptionDetails.text);
    return value.result?.value;
  }
  wait(expression,label,timeout){return until(()=>this.eval(expression),label,timeout)}
  async click(sel){
    await this.wait('!!document.querySelector('+JSON.stringify(sel)+')',sel);
    await this.eval('document.querySelector('+JSON.stringify(sel)+').click()');
  }
  async open(url,width,height){
    await this.send('Runtime.enable');
    await this.send('Page.enable');
    await this.send('Network.enable');
    await this.send('Network.setBlockedURLs',{urls:['https://fonts.googleapis.com/*','https://fonts.gstatic.com/*','https://www.gstatic.com/firebasejs/*']});
    await this.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});
    await this.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    await this.send('Page.addScriptToEvaluateOnNewDocument',{source:"localStorage.setItem('dny_opening_entry',JSON.stringify('auto')); localStorage.setItem('dny_tut_done','1'); localStorage.setItem('dny_snd','{\"all\":0}');"});
    await this.send('Page.navigate',{url});
    await this.wait('!!document.querySelector("#stMa")','start page');
    await this.click('#stMa');
    await this.wait('!!document.querySelector("#bReady")','major setup');
  }
}
async function browser() {
  const binary=process.env.BB_CHROME||
    (process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':'chromium');
  const profile=fs.mkdtempSync(path.join(os.tmpdir(),'bb-v7-browser-'));
  // 마우스가 없는 CI에서도 PC 배치(hover·pointer:fine)를 확인할 수 있게 마우스 환경으로 켠다.
  const processHandle=spawn(binary,['--headless=new','--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4','--disable-gpu','--no-first-run','--no-default-browser-check',
    '--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows','--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true});
  processHandle.on('error',e=>console.error(e.message));
  // CI 서버에서는 크롬이 켜지는 데 15초를 넘길 때가 있다. 끝내 켜지지 않으면 크롬을 꺼서 검사가 멈춰 있지 않고 바로 실패하게 한다.
  const port=await until(()=>{
    try{return Number(fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split(/\r?\n/)[0])}catch{return 0}
  },'Chrome debugging port',60000).catch(e=>{close();throw e});
  async function newPage(){
    const endpoint='http://127.0.0.1:'+port;
    const info=await fetch(endpoint+'/json/new?about:blank',{method:'PUT'}).then(r=>r.json());
    const socket=new WebSocket(info.webSocketDebuggerUrl);
    await once(socket,'open');
    return new Page(socket);
  }
  function close(){processHandle.kill()}
  return {newPage,close};
}
function server(){
  return http.createServer((req,res)=>{
    const url=new URL(req.url,'http://localhost');
    const file=path.resolve(ROOT, '.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));
    if(!file.startsWith(ROOT+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return}
    res.setHeader('Content-Type',FILES[path.extname(file)]||'application/octet-stream');
    fs.createReadStream(file).pipe(res);
  });
}

const catalogChecks=()=>{
  const years=Object.fromEntries(Array.from({length:10},(_,i)=>{
    const y=2016+i;return [y,clubs().filter(c=>clubGroups(c).includes(y+' KBO')).length];
  }));
  const runner=clubs().filter(c=>clubGroups(c).includes(RUNNER_GROUP));
  const series=clubs().filter(c=>SEASON_META.get(c)>=2016&&SEASON_META.get(c)<=2025||runner.includes(c));
  const errors=[];
  for(const c of series){
    const r=rosterFromClub(c),source=CLUB_ROWS.get(c);
    if(r.lineup.length!==9||new Set(r.lineup.map(x=>x.pos)).size!==9||r.lineup.some(x=>!source.some(row=>row.name===x.name))||
       !r.pitchers.some(p=>p.role==='SP')||!r.pitchers.some(p=>p.role==='RP'))errors.push(c);
  }
  const allStars=clubs().filter(c=>/^(2010|2020)년대/.test(c));
  const teams=draftCatalogue();
  if(teams.some(t=>!t.cards.length||!Number.isInteger(t.year)||t.id.endsWith('올스타'))||new Set(teams.map(t=>t.id)).size!==teams.length)errors.push('draft catalogue');
  const narrow=draftCatalogue({from:2025,to:2025,mlb:false,npb:false}),wide=draftCatalogue({allstar:true});
  if(narrow.some(t=>t.year!==2025||draftKind(t.id)!=='kbo')||!draftPoolCheck(narrow).ok||!wide.some(t=>t.year==='올스타')||wide.length<=teams.length)errors.push('draft range');
  return {years,runner,errors,allStars,pool:teams.length};
};
const draftsCheck=()=>{
  const teams=draftCatalogue(),bad=[],positions=[...BaseballDraft.BAT,...BaseballDraft.ARMS];
  for(let seed=1;seed<=180;seed++){
    const d=new BaseballDraft.Draft(teams,seed);
    const random=mulberry(seed^0xe713a4be);
    for(let turn=0;turn<11;turn++){
      const round=d.draw();if(!round){bad.push([seed,'blocked']);break}
      const legal=d.candidates();
      if(legal.some(p=>d.counts[p.pos])||(turn===10&&new Set(legal.map(p=>p.pos)).size!==1))bad.push([seed,'position limit']);
      const {card,pos}=legal[Math.floor(random()*legal.length)];
      if(!d.pick(round.no,card.key,pos)||d.pick(round.no,card.key,pos))bad.push([seed,'double pick']);
    }
    const r=d.roster();
    if(!d.complete||!r||d.bat!==9||d.pit!==2||positions.some(p=>d.counts[p]!==1)||
      d.ids.size!==11||r.lineup.length!==9||r.bench.length!==0||r.pitchers.length!==2||
      r.lineup.map(x=>x.pos).join()!==BaseballDraft.BAT.join()||r.pitchers.map(p=>p.role).join()!=='SP,RP')bad.push([seed,'roster']);
  }
  for(let seed=0;seed<40;seed++) {
    const d=BaseballDraft.auto(teams,seed);
    if(!d?.complete||!BaseballDraft.replay(teams,seed,d.log())||
      BaseballDraft.replay(teams,seed,d.log().concat(Array(12).fill(d.log()[0]))))bad.push([seed,'COM/replay']);
  }
  return bad;
};

const traitProfileChecks=()=>{
  const check=(ok,msg)=>{if(!ok)throw Error(msg)};
  const version=$('.logo .ver').textContent;
  check(/^v\d+\.\d+(?:\.\d+)?$/.test(version),'version');
  const updated=DB.filter(r=>KBO_PITCH_PROFILES[r.team]?.[r.playerId+'|'+r.name]);
  check(updated.length===Object.values(KBO_PITCH_PROFILES).flatMap(Object.keys).length,'all actual profiles applied');
  check(updated.every(p=>!p.veloModel&&p.veloAvg&&p.arsenal.length>=2
    &&p.arsenal.every(x=>PITCHES.some(k=>k.n===x.n))
    &&Math.abs(p.arsenal.reduce((v,x)=>v+x.u,0)-100)<.00001),'profile model and weights');
  check(updated.every(p=>JSON.stringify(mkP(p).arsenal)===JSON.stringify(p.arsenal)),'game uses each measured profile');
  check(DB.some(p=>p.isP&&p.verified&&p.veloModel),'untargeted models remain');
  const team='2025 한화',r=rosterFromClub(team),p=r.pitchers.find(p=>p.name.includes('폰세'));
  check(p.arsenal.some(x=>x.v>150)&&mkP(p).arsenal.some(x=>x.v>150),'measured player in game');
  check(draftCatalogue().find(t=>t.id===team).cards.some(c=>c.row.name===p.name),'player in draft');
  setMinor(false);G=null;
  const before=JSON.stringify(TR_OVR);
  traitModal(0,'B');
  check(JSON.stringify(TR_OVR)===before,'viewing defaults does not write overrides');
  const btn=$('.tslot.on[data-pk]'),j=btn.dataset.pk,k=btn.dataset.sl,sel='[data-pk="'+j+'"][data-sl="'+k+'"]';
  const d=traitRoster(0,'B').list[+j];
  $(sel).click();
  check(!$('.tcell')&&!!$('#tclr'),'clear before replacement');
  $('#tclr').click();
  check(!$(sel).classList.contains('on'),'clear persists when modal rerenders');
  $(sel).click();
  const choice=$('.tcell:enabled');
  check(!!choice,'available replacement after clearing');
  const chosen=choice.dataset.t;choice.click();
  const edited=traitRoster(0,'B');
  check($(sel).classList.contains('on')&&edited.slots.get(edited.list[+j])[+k]===chosen,'manual slot saved');
  closeModal();setMode('game');startGame();
  check(G.teams.every(t=>[...t.lineup,...t.bench,t.pitcher,...t.bullpen].every(p=>Array.isArray(p.traitSlots))),'both clubs and reserves assigned');
  check(G.teams[0].lineup.concat(G.teams[0].bench).find(p=>p.name===d.name)?.traitSlots[+k]===chosen,'manual slot follows player into match');
  setMinor(true);startGame();
  check(G.teams.every(t=>!traitsOf(t.pitcher).length&&t.lineup.every(p=>!traitsOf(p).length)),'minor mode excludes traits');
  setMinor(false);G=null;TR_OVR=JSON.parse(before);saveTr();closeOverlay();showMajorSetup();
  return updated.length;
};

const seedWildcards=(prefix='검증 야구선수',count=7)=>{
  const deck=Array.from({length:count},(_,i)=>({
    name:prefix+(i+1),type:i===count-1?'P':'H',role:'RP',pos:'DH',nat:['DH'],hand:'R',
    contact:112,power:110,velo:153,control:90,stuff:90,stamina:65,
    img:'Banner/fixture/card.png',traits:[i===count-1?'파이어볼러':'거포'],ars:[{n:'포심',v:153,u:100}],
  }));
  SPECIALS.push(...deck);
  ACC.d.owned=deck.map(q=>spId(q.name));
  ACC.d.spPick=[];
  return deck.map(q=>q.name);
};

const wildcardChecks=()=>{
  const check=(ok,msg)=>{if(!ok)throw Error(msg)};
  const oldAccount=ACC.d,oldSpecials=SPECIALS.slice(),oldRosters=S.rosters,oldClubs=S.club,oldMode=MODE;
  ACC.d=accBlank();
  const names=seedWildcards();
  setMode('game');G=null;setMinor(false);S.rosters=[genRoster(11),genRoster(29)];S.club=['검증 A','검증 B'];
  showMajorSetup();
  const specials=(r)=>[...r.bench,...r.pitchers].filter(p=>p.special).map(p=>p.name);
  check(S.rosters.every(r=>specials(r).length===7),'all owned candidates enter both local benches');
  check(!$('#spA')&&!$('#spB'),'old team card selectors absent');
  spDex();
  for(const n of names.slice(0,3))$('#mdp [data-deck="'+n+'"]').click();
  check(S.rosters.every(r=>specials(r).join()===names.slice(0,3).join()),'three designated by cards');
  check($('#mdp [aria-pressed=true][data-deck]').parentNode!==null,'selection badge');
  for(const n of names.slice(0,3))$('#mdp [data-deck="'+n+'"]').click();
  closeModal();
  const promote=(r,num)=>{
    r.lineup=r.autoLineup.slice();
    for(let i=0;i<num;i++){
      const p=r.bench.find(p=>p.name===names[i]);
      if(!p)throw Error('missing starter '+i);
      r.lineup[i]={...p,pos:r.lineup[i].pos};
    }
    r.bench=r.bench.filter(p=>!r.lineup.some(x=>x.name===p.name));
  };
  S.rosters.forEach(r=>{r.autoLineup=r.lineup.slice();promote(r,3)});
  const r=S.rosters[0];r.lineup.splice(3,3,...names.slice(3,6).map((n,i)=>({...r.bench.find(p=>p.name===n),pos:r.lineup[i+3].pos})));
  preLineup(0);
  check($('#svlu').disabled,'six starters cannot be saved');
  closeModal();check(!startGame(),'six starters cannot start');closeModal();
  S.rosters[0].lineup.splice(3,3,...r.autoLineup.slice(3,6));
  check(startGame(),'valid starter configuration');$('#ovp #go').click();
  const bt=batTeam(),ft=fieldTeam(),shared=bt.lineup[0];
  check(bt.spAppeared.length===3&&ft.spAppeared.length===3,'three starting appearances');
  check(ft.lineup[0].name===shared.name&&ft.lineup[0]!==shared&&ft.lineup[0].st!==shared.st,'mirror card records are isolated');
  check(hasTrait(shared,'거포')&&hasTrait(ft.lineup[0],'거포'),'mirror card traits preserved');
  shared.st.h=1;G.bases[0]={b:shared,p:ft.pitcher};
  check(ft.lineup[0].st.h===0&&teamOfP(shared)===bt&&teamOfP(ft.lineup[0])===ft,'mirror card team and baserunner resolve by object');
  const slot=(t,n)=>t.bench.findIndex(p=>p.name===names[n]);
  bt.idx=3;
  check(subDo('H',slot(bt,3)),'fourth special via pinch hitter');
  check(subDo('R',0,slot(bt,4)),'fifth special via pinch runner');
  check(bt.spAppeared.length===5&&ft.spAppeared.length===3,'limit is per team');
  bt.idx=4;st.mode='ready';tacticModal();$('#tH').click();
  const disabled=$('#mdp [data-j="'+slot(bt,5)+'"]');
  check(disabled.getAttribute('aria-disabled')==='true'&&disabled.textContent.includes('출전 한도 5/5'),'sixth special disabled in substitution UI');
  closeModal();check(!subDo('H',slot(bt,5))&&!subDo('R',0,slot(bt,5)),'sixth pinch hitter/runner blocked');
  G.inning=G.innings;bt.lineup[bt.idx].contact=1;bt.lineup[bt.idx].power=1;
  aiPHMgr(bt);check(bt.spAppeared.length===5&&!bt.lineup.some(p=>p.name===names[5]),'CPU pinch hitter respects limit');
  G.half=1-G.half;
  let pslot=bt.bullpen.findIndex(p=>p.name===names[6]);
  check(!subDo('P',pslot)&&!subDo('D',4,slot(bt,5)),'sixth pitcher/defender blocked');
  bt.lineup[4].pos='SS';bt.lineup[4].nat=['DH'];bt.bench[slot(bt,5)].nat=['SS'];
  aiDefMgr(bt);check(!bt.lineup.some(p=>p.name===names[5]),'CPU defender respects limit');
  const available=bt.bullpen.find(p=>!p.special);bt.bullpen=[bt.bullpen[pslot],available];
  bt.pitcher.pc=180;aiPitchMgr(bt,true);
  check(bt.pitcher===available,'CPU chooses eligible reliever');
  {const keepAp=bt.spAppeared.slice(),keepPen=bt.bullpen.slice(),keepPH=bt._phN,cur=bt.pitcher;bt.spAppeared.length=0;
    bt.bullpen=keepPen.filter(p=>p.special);cur.pc=180;aiPitchMgr(bt,true);
    check(bt.pitcher===cur&&!bt.pitcher.special,'CPU never brings in a special reliever');
    const sb=bt.bench.findIndex(p=>p.special);bt.bench[sb].contact=bt.bench[sb].power=99;bt._phN=0;
    const keepIdx=bt.idx;bt.idx=bt.lineup.findIndex(p=>!p.special);const before=bt.lineup[bt.idx];before.contact=before.power=1;aiPHMgr(bt);
    check(!bt.lineup[bt.idx].special,'CPU never pinch-hits with a special');bt.idx=keepIdx;
    bt.spAppeared.push(...keepAp.filter(k=>!bt.spAppeared.includes(k)));bt.bullpen=keepPen;bt._phN=keepPH}
  pslot=bt.bullpen.findIndex(p=>p.name===names[6]);
  const saved=graphDec(graphEnc(G));
  check(saved.teams[bt.key].spAppeared.length===5,'limit survives serialized game');
  bt.bullpen[pslot].name=shared.name;bt.bullpen[pslot].spKey=shared.spKey;
  check(subDo('P',pslot)&&bt.spAppeared.length===5,'two roles count as one athlete');
  saveLive();G=null;check(resumeLive()&&G.teams[bt.key].spAppeared.length===5,'resume retains capacity');
  G=null;closeOverlay();ACC.d=oldAccount;accSave();SPECIALS.splice(0,SPECIALS.length,...oldSpecials);S.rosters=oldRosters;S.club=oldClubs;
  setMode(oldMode);showMajorSetup();
  return 'owned cards, deck, starter check, mirror copies, cap UI/CPU, and snapshot passed';
};

const traitUpdateChecks=()=>{
  const eq=(n,a,b)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error(n+': '+JSON.stringify(a)+' / '+JSON.stringify(b))};
  // 옛 이름은 새 이름으로 읽고, 엔진·일람·아이콘에 빠진 특성이 없다
  eq('old names',n9MergedSkills(['대타 신화','수비왕','__proto__']),['슈퍼 서브','땅볼 유도','__proto__']);
  eq('merge refill',[n9MergedSkills(['대주자','대도']),n9MergedSkills(['대타 신화','지명수비']),n9MergedSkills(['','','거포'])],[['대도','기분파'],['슈퍼 서브','기분파'],['','거포']]);
  eq('old saved slots',playerTraitSlots({traitSlots:['지명수비',null,'거포']}),['슈퍼 서브',null,'거포']);
  for(const t of TRAIT_DATA){if(!TRAIT_ENGINE[t.name]||!HEX_SYM[TRAIT_ENGINE[t.name].sym]||!t.desc)throw Error('missing '+t.name);if(Object.hasOwn(N9_OLD_TRAIT,t.name))throw Error('retired '+t.name)}
  const fresh=['땅볼 유도','슬로 스타터','연투 체질','플래툰','선구안','추격자','슈퍼 서브'],rules=traitRulesHTML();
  for(const t of fresh)if(!rules.includes('data-holders="'+t+'"')||hexIcon(t,30).includes('>?<'))throw Error('list '+t);
  const symbols=Object.values(TRAIT_ENGINE).map(e=>HEX_SYM[e.sym]);eq('unique icons',new Set(symbols).size,symbols.length);
  const junk=traitsOf({name:'없는 선수',contact:60,power:60,pos:'DH',traitSlots:['constructor','__proto__',5,{},'<img src=x>','거포']});if(!junk.includes('거포')||junk.some(t=>!Object.hasOwn(TRAIT_ENGINE,t)))throw Error('junk slots '+JSON.stringify(junk));
  // 효과
  const oldMode=MODE;setMode('pitch');startGame();$('#ovp #go').click();
  const keep={inning:G.inning,half:G.half,outs:G.outs,balls:G.balls,strikes:G.strikes,bases:G.bases},b=curBatter(),p=fieldTeam().pitcher,bt=batTeam(),ft=fieldTeam();
  const old=traitsOf,own=new Map(),oldLog=p&&ft.pitchLog,oldEnt=p._entInn,oldLs=[bt.ls,ft.ls],st0={...b.st},hand=[b.curHand,p.hand],ss=b._ssPA;
  try{
    traitsOf=o=>own.get(o)||[];
    const c=t=>{own.set(b,[t]);return[tSum(b,'c'),tSum(b,'p')]},q=(t,n)=>{own.set(p,[t]);const x=traitBonuses(p,'ctl',p.control);return[x.regular,tSum(p,'s')]};
    G.balls=0;G.strikes=0;G.outs=0;G.bases=[null,null,null];
    b.curHand='L';p.hand='R';eq('platoon opp',c('플래툰')[0],6);b.curHand='R';eq('platoon same',c('플래툰')[0],-3);
    eq('eye 0',c('선구안')[0],0);G.balls=3;eq('eye 3',c('선구안')[0],6);G.balls=0;
    const lead=n=>{bt.ls=[Math.max(0,n)];ft.ls=[Math.max(0,-n)]};
    lead(0);eq('chase tie',c('추격자'),[0,0]);lead(-1);eq('chase 1',c('추격자'),[4,4]);lead(-3);eq('chase 3',c('추격자'),[7,7]);lead(2);eq('chase lead',c('추격자'),[0,0]);
    Object.assign(b.st,{pa:2,h:1});eq('200',c('200')[0],5);Object.assign(b.st,{pa:5,h:4});eq('200 cap',c('200')[0],12);
    G.innings=9;G.inning=6;delete b._ssPA;eq('sub early',c('슈퍼 서브')[0],0);G.inning=7;b._ssPA=5;eq('sub late',c('슈퍼 서브')[0],Math.round(b.contact*.1));b._ssPA=4;eq('sub second PA',c('슈퍼 서브')[0],0);
    b.pinchPA=true;eq('sub pinch',c('슈퍼 서브')[0],Math.round(b.contact*.2));delete b.pinchPA;
    ft.pitchLog=[p];G.inning=1;eq('slow 1',q('슬로 스타터'),[-3,0]);G.inning=2;eq('slow 2',q('슬로 스타터'),[0,0]);G.inning=4;eq('slow 4',q('슬로 스타터'),[5,5]);
    ft.pitchLog=[{},p];p._entInn=7;G.inning=7;eq('again same inning',secondInn(p),false);G.inning=8;eq('again next',secondInn(p),true);
    own.set(p,['12-6']);const s0=pitchRatings(p,'포심').stuff,s1=pitchRatings(p,'커브').stuff;eq('signature',s1-s0>=3&&s1-s0<=4,true);
    G.bases=[null,{b,p},null];eq('fireball',q('파이어볼러'),[6,10]);
    if(!psOn()&&!oppChamp(bt)){G.inning=3;lead(0);eq('autumn early',c('가을사나이'),[0,0]);G.inning=8;eq('autumn late',c('가을사나이'),[auUp(b,b.contact),auUp(b,b.power)]);if(!(auUp(b,b.contact)>=2))throw Error('autumn floor');lead(-5);eq('autumn far',c('가을사나이'),[0,0])}
  }finally{traitsOf=old;Object.assign(G,keep);ft.pitchLog=oldLog;p._entInn=oldEnt;[bt.ls,ft.ls]=oldLs;Object.assign(b.st,st0);[b.curHand,p.hand]=hand;b._ssPA=ss;delete b.pinchPA;setMode(oldMode)}
  return fresh.length;
};
const synergyChecks=()=>{
  const eq=(n,a,b)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error(n+': '+JSON.stringify(a)+' / '+JSON.stringify(b))};
  const club=c=>{const r=rosterFromClub(c);luFill(r);return r},group=g=>clubs().filter(c=>CLUB_GROUP[c]===g);
  // 1) 일반 특성 칸 KBO 3·NPB 4·MLB 5, WBC 일본은 NPB와 같고 한국은 KBO와 같다
  const one=c=>mkP((CLUB_ROWS.get(c)||[]).find(x=>!x.special));
  const kbo=group('2026 KBO')[0],npb=clubs().find(c=>one(c)?.leagueTier===2),mlb=clubs().find(c=>one(c)?.leagueTier===3);
  eq('slots',[kbo,npb,mlb,'09 WBC 일본'].map(c=>maxT(one(c))),[3,4,5,4]);
  eq('caps',[kbo,npb,mlb].map(c=>[teamCap(club(c).lineup,'B'),teamCap(club(c).lineup,'P')]),[[4,7],[5,9],[7,12]]);
  eq('bad tier',[maxT({leagueTier:99}),maxT({leagueTier:'3'}),maxT({leagueTier:-5}),maxT(null)],[3,3,3,3]);
  eq('forged tier',maxT({...one(kbo),leagueTier:3}),3);
  eq('career slots',maxT({leagueTier:3,careerLock:true}),3);
  // 2) 모든 구단에서 일반 특성은 칸 수 이하이고 시너지 소속은 칸에 없다. 표시 함수는 오류 없이 돈다
  const count={};
  for(const c of clubs()){const r=club(c),x=n9SynPre(r),t=buildTeam(0,null,r);t.club=c;assignTeamTraits(t);
    const B=[...t.lineup,...t.bench],P=[t.pitcher,...t.bullpen];
    for(const [f,list] of [['B',B],['P',P]]){const ps=list.filter(p=>!p.special),cap=teamCap(list,f);
      for(const p of ps){const own=traitsOf(p);
        if(own.some(n=>SYN_T.includes(n)))throw Error('synergy in slot '+c+' '+p.name);
        if(own.filter(n=>!UNIQUE_T.includes(n)).length>maxT(p))throw Error('over slot '+c+' '+p.name)}
      for(const n of traitPool(f)){const base=ps.filter(p=>baseOf(p).includes(n)).length,all=ps.filter(p=>traitsOf(p).includes(n)).length;if(all>Math.max(cap,base+1))throw Error('cap '+c+' '+n+' '+all+'/'+cap)}}
    if(JSON.stringify(JSON.parse(JSON.stringify(t.n9Syn)))!==JSON.stringify(t.n9Syn))throw Error('n9Syn json '+c);
    n9SynPanel(x);for(const y of n9SynBat(x))count[y.d.id]=(count[y.d.id]||0)+1;for(const y of x.pit)count[y.id]=(count[y.id]||0)+1}
  // 3) 조건을 갖추면 켜지고 어긋나면 꺼진다
  const base=club(kbo),mk=(o={})=>({...base.lineup[8],special:undefined,dbTraits:[],pos:'DH',hand:'R',contact:50,power:50,speed0:50,...o});
  const on=L=>n9SynBat({L,sp:null,ps:[],pit:[]}).map(x=>x.d.id);
  const flat=()=>Array.from({length:9},(_,i)=>mk({name:'검증'+i,contact:60-i,power:40+i,speed0:50}));
  const T=flat();T[0].speed0=T[1].speed0=70;eq('table on',on(T).includes('table'),true);T[1].contact=1;eq('table off',on(T).includes('table'),false);
  const C=flat();[70,71,72].forEach((v,i)=>C[2+i].power=v);eq('cleanup same hand',on(C).includes('cleanup'),false);C[3].hand='L';eq('cleanup on',on(C).includes('cleanup'),true);
  const R=flat();R[0].speed0=R[4].speed0=99;eq('run 2',on(R).includes('run'),false);R[7].speed0=99;eq('run 3',on(R).includes('run'),true);
  const Z=flat();[1,3,5].forEach(i=>Z[i].hand='L');eq('zigzag',on(Z).includes('zigzag'),true);
  const D=flat(),duo=n=>mkP(DB.find(x=>(x.dbTeam===n[0]||x.team===n[0])&&n9OneTwoName(x)===n[1]));
  for(const d of N9_SYN_DUO){D[4]=duo([d[1],d[2]]);D[5]=duo([d[1],d[3]]);eq('duo '+d[0],on(D).includes('duo'),true);D[6]=D[5];D[5]=mk();eq('duo apart '+d[0],on(D).includes('duo'),false)}
  for(const a of N9_SYN_ACES)eq(a[0],n9PitchSyn(a[2].map(n=>duo([a[1],n])),[]).filter(x=>x.id==='aces').length,1);
  eq('empty slot',on([null,...flat().slice(1)]),[]);
  eq('career off',on(flat().map((p,i)=>i?p:{...p,careerLock:true})),[]);
  // 4) 이름에 든 HTML은 글자로만 나온다
  const X=flat();X[0].speed0=X[1].speed0=70;X[0].name='<img src=x onerror=alert(1)>';
  if(/<img src=x/.test(n9SynPanel({L:X,sp:null,ps:[],pit:[]})))throw Error('unescaped name');
  eq('bad ids',n9SynPanel({L:flat(),sp:null,ps:[],pit:[null,7,{id:'__proto__',keys:['a']},{id:'constructor',keys:null},{id:'aces'}]}).includes('undefined'),false);
  return count;
};
const bannerReloadChecks=async()=>{
  if(bannerRefreshPending)await bannerRefreshPending;
  const original=window.fetch,all=ALL_BANNERS,live=BANNERS,stamp=bannerRefreshAt;
  let visible=false,requests=0;
  window.fetch=(url,...args)=>{
    const pathname=new URL(url,location.href).pathname;
    if(pathname.endsWith('/Banner/index.json')){
      requests++;return Promise.resolve(Response.json({banners:[{id:'fixture',live:visible}]}));
    }
    if(pathname.endsWith('/Banner/fixture/banner.json'))return Promise.resolve(Response.json({title:'검증 배너',cards:[{id:'fixture-card',name:'검증 카드'}]}));
    return original(url,...args);
  };
  try{
    G=null;bannerRefreshAt=-Infinity;showMajorSetup();await bannerRefreshPending;
    if($('#gbWrap [data-gb="fixture"]'))throw Error('hidden banner rendered');
    visible=true;showMajorSetup();
    if(requests!==1)throw Error('banner throttle ignored');
    bannerRefreshAt-=61000;showMajorSetup();await bannerRefreshPending;
    if(!$('#gbWrap [data-gb="fixture"]'))throw Error('republished banner missing on return to setup');
    visible=false;bannerRefreshAt-=61000;document.dispatchEvent(new Event('visibilitychange'));await bannerRefreshPending;
    if($('#gbWrap [data-gb="fixture"]'))throw Error('hidden banner remained after visibilitychange');
    visible=true;bannerRefreshAt-=61000;G={over:false};document.dispatchEvent(new Event('visibilitychange'));await refreshBanners();
    if(requests!==3)throw Error('banner refreshed during play');
    return 'off → republished → off without reloading, throttled during play';
  }finally{G=null;window.fetch=original;ALL_BANNERS=all;BANNERS=live;bannerRefreshAt=stamp;showMajorSetup()}
};

const engineChecks=()=>{
  const ver=document.querySelector('.logo .ver').textContent;
  const marks=[];
  const check=(name,condition)=>{if(!condition)throw Error(name);marks.push(name)};
  const oldMode=MODE;setMode('pitch');startGame();$('#ovp #go').click();
  const t=fieldTeam(),p=t.pitcher,b=curBatter();p.name='검증 닥터K';
  p.traitSlots=['닥터K','파이어볼러'];p.arsenal=[{n:'포심',v:148},{n:'체인지업',v:130},{n:'CS싱커',v:144}];p.pc=85;p.control=83;p.stuff=68;
  const hasK=hasTrait(p,'닥터K'),hasFire=hasTrait(p,'파이어볼러');
  check('test traits available',hasK&&hasFire);
  for(const strikes of [0,1,2])for(const scoring of [false,true]){
    st.mode='ready';G.strikes=strikes;G.bases=[null,scoring?{b,p}:null,null];PAD_KEY='';syncPad(true);
    const pitchButton=n=>document.querySelector('#pbtns button[data-n="'+n+'"]');
    pitchButton('포심').click();
    const ready=currentPitchRatings(p);
    check('strike '+strikes+' / scoring '+scoring,ready.dk===(strikes===2));
    if(strikes===2){
      check('95 on card before pitch',document.querySelector('#cardP').textContent.includes('제구 95')&&document.querySelector('#cardP').textContent.includes('닥터K'));
      const value=ready.stuff;
      pitchButton('체인지업').click();
      check('restored non-finisher',!currentPitchRatings(p).dk&&Math.abs(currentPitchRatings(p).stuff+7-value)<1e-8);
      pitchButton('CS싱커').click();check('special fastball',currentPitchRatings(p).dk);
      pitchButton('포심').click();check('reselect adds seven once',currentPitchRatings(p).stuff===value);
      doPitch();check('live pitch ratings match',st.pitch.dk&&st.pitch.ctl===95&&st.pitch.stuff===value);
    }
  }
  st.mode='ready';G.strikes=2;p.control=104;
  check('above 95 and global cap',pitchRatings(p,'포심').control===100&&effCtl(p)===100);
  for(const n of ['직구','포심','투심','커터','싱커','CS싱커','MS투심','업슛'])check('fastball '+n,doctorK(p,n));
  check('YP signature not automatic',!doctorK(p,'YP체인지업'));
  p.control=83;p.traitSlots=['닥터K','경화수월'];p.arsenal=[{n:'포심',v:148},{n:'체인지업',v:130},{n:'팜볼',v:125}];
  for(const strikes of [0,1,2]){
    G.strikes=strikes;st.mode='ready';PAD_KEY='';syncPad(true);
    for(const name of ['체인지업','팜볼','YP체인지업'])check('changeup finisher '+name+' / '+strikes,doctorK(p,name)===(strikes===2));
    check('unboosted fastball excluded '+strikes,!doctorK(p,'포심'));
  }
  document.querySelector('#pbtns button[data-n="체인지업"]').click();
  const changeReady=currentPitchRatings(p);
  check('changeup card shows Doctor K',changeReady.dk&&changeReady.control===95&&document.querySelector('#cardP').textContent.includes('닥터K'));
  document.querySelector('#pbtns button[data-n="포심"]').click();
  check('changeup bonus clears on other pitch',!currentPitchRatings(p).dk&&currentPitchRatings(p).stuff===changeReady.stuff-7-4);   // 닥터K +7, 경화수월 체인지업 +4
  document.querySelector('#pbtns button[data-n="체인지업"]').click();doPitch();
  check('changeup retains fade and Doctor K in flight',st.pitch.dk&&st.pitch.fade&&st.pitch.ctl===95&&st.pitch.stuff===changeReady.stuff);
  G.strikes=2;p.traitSlots=['경화수월'];check('fade alone no automatic Doctor K',!doctorK(p,'체인지업'));
  p.traitSlots=['닥터K'];check('Doctor K alone no changeup bonus',!doctorK(p,'체인지업'));
  subDo('P',0);check('new pitcher does not inherit last selection',!st.pitch);
  const mock={...b,name:'검증 상한',nat:[b.pos],pos:b.pos,contact:94,power:105,moodUp:true};
  mock.traitSlots=['기분파','출루왕'];G.strikes=2;
  check('active cap exception',effC(mock)===112&&effP(mock)>=105);
  G.strikes=1;check('inactive cap exception',effC(mock)===100);
  const m=new Array(3).fill(null).map((_,i)=>({...b,name:["'26 김대한","'26 안재석","'26 김민석"][i],contact:92,power:105,pos:'DH'}));
  const bt=batTeam(),lineup=bt.lineup.slice();
  bt.lineup.splice(0,3,...m);
  check('95 synergy and power above 95',effC(m[0])===95&&effP(m[0])===105);
  bt.lineup=lineup;
  const hrL={res:'HR',how:'HR',type:'ld',fielder:'3B',land:[-75,0,95]};
  const hrR={...hrL,fielder:'1B',land:[75,0,95]};
  const converted={...hrL,type:'fb',trait:'슈퍼스타',fielder:'SS'};
  for(const h of [hrL,hrR,converted])check('home run '+h.fielder,!tracksHit(h,h.fielder));
  check('outer hit skips IF',!tracksHit({res:'1B',how:'OFHIT',fielder:'SS'},'SS'));
  check('shortstop grounder',tracksHit({res:'OUT',how:'GO',fielder:'SS'},'SS'));
  check('infield fly',tracksHit({res:'OUT',how:'IF',fielder:'3B'},'3B'));
  const drawFigure=fig,frameTime=NOW;
  let figures;
  fig=(point,uniform,options)=>{
    if(options?.sid)figures[options.sid]=point;
    return drawFigure(point,uniform,options);
  };
  function scene(hit,at){
    figures={};NOW=frameTime;G.bases=[null,null,null];G.outs=0;
    startHit({T:1,h:15,dist:64,th:0,err:false,...hit});
    NOW=st.hitT0+at;render();
    return figures;
  }
  try{
    for(const h of [hrL,hrR,converted]){
      const row=scene(h,.85)['F'+h.fielder];
      check('rendered home run '+h.fielder,row&&bagDistance(row,FP[h.fielder])<.01);
    }
    const grounder=scene({res:'OUT',how:'GO',type:'gb',fielder:'SS',land:[-12,0,29]},.85).FSS;
    const pop=scene({res:'OUT',how:'IF',type:'fb',fielder:'3B',land:[-20,0,21]},.85).F3B;
    check('rendered shortstop grounder',grounder&&bagDistance(grounder,FP.SS)>1);
    check('rendered infield fly',pop&&bagDistance(pop,FP['3B'])>1);
  }finally{fig=drawFigure;NOW=frameTime}
  const bases=[{b,p},null,null],patterns=new Map();
  for(let z=19;z<=34;z+=1)for(let x=6;x<=31;x+=1)for(const T of [0.6,0.9,1.2,1.5]){
    const play=groundPlay({fielder:'1B',land:[x,0,z],T},bases,0,b,true);
    if(play.legs.length===2&&play.legs[0].base===1)patterns.set(play.legs[1].cov,play);
    if(play.legs[0]?.base===0&&play.legs[1])check('tag after batter out',play.legs[1].tag);
  }
  for(const who of ['1B','P'])check('3–6–'+(who==='P'?1:3),patterns.get(who)?.legs[0].cov==='SS');
  for(const outer of [0,1,2])for(const runners of [[1,0,0],[1,0,1],[1,1,1]]){
    const h={fielder:'1B',land:[12,0,25],T:1.05,how:'GO',res:'OUT',dp:true},pit=fieldTeam().pitcher;
    G.outs=outer;G.bases=runners.map(v=>v?{b,p:pit}:null);mkThrow(h);const first=h.force.legs[0];
    const result=applyGroundPlay(h,{b,p:pit});
    check('force '+outer+'/'+runners.join(''),!!first&&(G.outs<3||h.force.legs.at(-1).tag||result.sc.length===0));
  }
  G.outs=0;G.paP=[];G.bases=[null,null,null];G.halt=false;st.mode='ready';
  bt.lineup[bt.idx]={...b,name:"'24 김도영"};
  const sp=fieldTeam().pitcher,original=sp.name;sp.name="'85 김시진";sp.pc=0;
  check('venue title independent of special pitcher and batter',parkBoardTitle()===PARK.name);
  // The display prefixes current-season KBO clubs, but the roster keeps their original keys.
  const boardClub=t=>CLUB_GROUP[t.name]==='2026 KBO'&&!/^\d{4}\s/.test(t.name)?'2026 '+t.name:t.name;
  check('board score uses display team names, not player intros',parkBoardScore()===boardClub(G.away)+' '+tot(G.away)+' : '+tot(G.home)+' '+boardClub(G.home));
  sp.name=original;
  NOW+=1;G.paP=[{}];check('scoreboard venue unchanged',parkBoardTitle()===PARK.name);
  setMinor(true);check('minor scoreboard',parkBoardTitle()===PARK.name);setMinor(false);
  setMode(oldMode);showMajorSetup();
  return {ver,marks:marks.length};
};

async function selectDraftPlayers(page){
  for(let i=0;i<11;i++){
    await page.wait('!!document.querySelector("[data-choose]:enabled")','pick '+(i+1),5000);
    assert.equal(await page.eval('document.querySelector(".draft-track span").textContent'),'라운드 '+(i+1)+'/11');
    await page.eval('document.querySelector("[data-choose]:enabled").click()');
  }
  await page.wait('document.querySelector(".draft-summary")?.childElementCount===11 || !!$("#draftCountdown")','11 player roster');
}
async function manualDraft(page){
  await page.click('#mdS [data-m="game"]');await page.click('#md2 [data-k="draft"]');await page.click('#bReady');await page.click('#bPlay');
  await page.wait('!!$("#dpGo:enabled")','draft range');await page.click('#dpGo');
  await selectDraftPlayers(page);
  await page.wait('!!document.querySelector("#draftPlay:enabled")','ready all teams');
  await page.click('#draftPlay');
  assert.equal(await page.eval('G.draft && MODE==="game" && G.teams.every(t=>t.lineup.length===9&&t.bench.length===0&&t.pitcher.role==="SP"&&t.bullpen.length===1&&t.bullpen[0].role==="RP"&&!t.joined.length)'),true);
  await page.eval('if(fieldTeam()!==G.teams[0]){G.half=1-G.half;updateHUD()}');
  await page.eval('tacticModal()');
  await page.click('#tP');await page.click('#mdp .it[data-j="0"]');
  return await page.eval('fieldTeam().used.length===1&&fieldTeam().pitcher.role==="RP"&&fieldTeam().bullpen.length===0');
}

async function pvpTest(host,guest,mocked,draft=true){
  if(mocked)await Promise.all([host.eval('window.NET_BC=true'),guest.eval('window.NET_BC=true')]);
  if(!draft){
    await host.eval('('+seedWildcards+')("검증 방장선수",2)');
    await guest.eval('('+seedWildcards+')("검증 참가자선수",7)');
  }
  await Promise.all([host.click('#mdS [data-m="pvp"]'),guest.click('#mdS [data-m="pvp"]')]);
  await host.click('#pvH');
  const code=await host.wait("$('#pvS').textContent.match(/방 코드\\s+(\\d{4})/)?.[1]",'room code',20000);
  await guest.eval("$('#pvC').value="+JSON.stringify(code));
  await guest.click('#pvJ');
  await Promise.all([host.wait('NET.on','host connected',20000),guest.wait('NETX.welcomed','guest welcomed',20000)]);
  await host.send('Page.bringToFront');
  await host.click('#pvX');
  await guest.eval("for(const p of liveBatters(0))if(p)TR_OVR[p.name]=['거포']");
  await host.click(draft?'#md2 [data-k="draft"]':'#md2 [data-k="normal"]');await host.click('#bReady');
  await guest.click('#bReady');
  assert.deepEqual(await host.eval("[$('#cA').disabled,$('#cB').disabled,$('#bEB').disabled]"),[false,true,true],'host edits only team A');
  assert.deepEqual(await guest.eval("[$('#cA').disabled,$('#cB').disabled,$('#bEB').disabled]"),[true,false,false],'guest edits only team B');
  if(!draft){
    assert.equal(await host.eval("$('#bPlay').disabled"),true,'PLAY BALL waits for both ready');
    assert.deepEqual(await guest.eval("[$('#sgI button').disabled,$('#pkS').disabled]"),[true,true],'guest cannot change innings or park');
    await guest.click('#rdB');await host.wait('NET.oppReady===true','host sees guest ready');
    await host.click('#rdA');await guest.wait('NET.oppReady===true','guest sees host ready');
    await host.wait("!$('#bPlay').disabled",'PLAY BALL enabled');
  }
  await host.click('#bPlay');
  if(draft){
    await host.wait('!!$("#dpGo:enabled")','draft range');await host.click('#dpGo');
    await Promise.all([selectDraftPlayers(host),selectDraftPlayers(guest)]);
    await Promise.all([host.wait('!!$("#draftCountdown")','host introduction'),guest.wait('!!$("#draftCountdown")','guest introduction')]);
    const started=Date.now();
    for(const tab of [host,guest])assert.equal(await tab.eval('document.querySelectorAll(".draft-intro li").length===9&&!!$(".draft-starter")'),true);
    await Promise.all([host.wait('G?.draft&&!G.halt','host ready'),guest.wait('G?.draft&&!G.halt','guest ready')]);
    assert(Date.now()-started>=5500,'Opponent introduction lasted about six seconds');
  }else{
    await host.click('#ovp #go');
    await Promise.all([host.wait('G&&!G.draft&&!G.halt','host ready'),guest.wait('G&&!G.draft&&!G.halt','guest ready')]);
    for(const tab of [host,guest])assert.deepEqual(await tab.eval(
      'G.teams.map(t=>t.bench.concat(t.bullpen).filter(p=>p.special).map(p=>p.name.slice(0,-1)))'
    ),[Array(2).fill('검증 방장선수'),Array(7).fill('검증 참가자선수')]);
    await host.eval(`(()=>{const t=G.teams[1];G.half=G.home===t?1:0;
      for(let i=0;i<5;i++){t.idx=i;if(!subDo('H',t.bench.findIndex(p=>p.special)))throw Error('special substitution');}
      if(subDo('H',t.bench.findIndex(p=>p.special)))throw Error('sixth special entered');
      t.idx=5;NET.lk='';netTick();
    })()`);
    if(!mocked)await guest.eval("netSend({t:'sync'})");
    await guest.wait('G.teams[1].spAppeared.length===5','guest sees special cap');
    assert.equal(await guest.eval('!spCanEnter(G.teams[1],G.teams[1].bench.find(p=>p.special))'),true);
  }
  const pitcher=await host.eval('humanPitch()')?host:guest;
  await pitcher.send('Page.bringToFront');
  await pitcher.wait('!$("#btnPitch").disabled','first pitch enabled');
  await pitcher.eval("$('#btnPitch').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,pointerType:'touch'}))");
  await Promise.all([host.wait('!!st.pitch&&fieldTeam().pitcher.pc===1','host first pitch'),guest.wait('!!st.pitch&&fieldTeam().pitcher.pc===1','guest first pitch')]);
  assert.equal(await host.eval('G.gameId'),await guest.eval('G.gameId'));
  const state='G.teams.map(t=>t.lineup.concat(t.pitcher,t.bullpen).map(p=>traitsOf(p)))';
  assert.deepEqual(await host.eval(state),await guest.eval(state));
  assert.equal(await host.eval('G.teams.every(t=>[...t.lineup,t.pitcher,...t.bullpen].every(p=>traitsOf(p).length>0))'),true);
  if(mocked){
    await guest.eval('ffModal()');await guest.click('#modal #ok');
    await host.wait('$("#modal").classList.contains("on")&&/빠른 진행 요청/.test($("#modal").textContent)','host consent popup');
    await host.click('#modal #ok');
    await Promise.all([host.wait('G.ffOK===true','host fast-forward allowed'),guest.wait('G.ffOK===true','guest fast-forward allowed')]);
    if(!draft){await host.eval('closeModal();fastForward(999);true');await host.wait('G.over','host finished by fast-forward',120000);
      await guest.wait('G&&G.over&&$("#overlay").classList.contains("on")','guest sees game end after fast-forward',20000);
      assert.equal(await guest.eval('tot(G.away)+":"+tot(G.home)'),await host.eval('tot(G.away)+":"+tot(G.home)'),'final score synced');}
  }
  assert.deepEqual(host.errors,[]);assert.deepEqual(guest.errors,[]);
  console.log((draft?'Draft PvP, six-second lineups and first pitch':'Standard major PvP, automatic traits and first pitch')+' passed using '+(mocked?'BroadcastChannel mock':'live MQTT relay')+'.');
}

async function main(){
  const app=server();app.listen(0,'127.0.0.1');await once(app,'listening');
  const url='http://127.0.0.1:'+app.address().port+(process.argv.includes('--preview')?'/versions/next.html':'/');
  let chrome;
  try{
    chrome=await browser();
    const page=await chrome.newPage(),started=Date.now();await page.open(url,390,844);
    console.log('Phone-width setup ready in '+(Date.now()-started)+' ms (headless, local HTTP).');
    const catalog=await page.eval('('+catalogChecks+')()');
    assert.deepEqual(Object.values(catalog.years),Array(10).fill(10));assert.equal(catalog.runner.length,17);
    assert.deepEqual(catalog.errors,[]);assert.equal(catalog.allStars.length,2);
    console.log('Catalogue',JSON.stringify(catalog));
    const automatic=await page.eval('('+draftsCheck+')()');
    assert.deepEqual(automatic,[]);
    console.log('180 random user drafts and 40 COM/replays passed with exactly one card in each of 11 positions.');
    console.log('Trait edit and measured pitch cards',await page.eval('(()=>{'+fs.readFileSync(path.join(ROOT,'assets/pitch-profiles.js'),'utf8')+';return ('+traitProfileChecks+')()})()'));
    await page.eval('window.seedWildcards=('+seedWildcards+')');
    console.log('Wildcards',await page.eval('('+wildcardChecks+')()'));
    console.log('Synergy',JSON.stringify(await page.eval('('+synergyChecks+')()')));
    console.log('Banner refresh',await page.eval('('+bannerReloadChecks+')()'));
    console.log('Engine',await page.eval('('+engineChecks+')()'));
    console.log('Trait update',await page.eval('('+traitUpdateChecks+')()'));
    if(process.argv.includes('--engine-only')){assert.deepEqual(page.errors,[]);page.socket.close();return}
    assert.equal(await page.eval("setTheme('night'); document.documentElement.dataset.theme"),'night');
    for(const [width,height] of [[390,844],[768,1024]]){
      await page.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});
      const teamOptions=await page.eval("showMajorTeams();$('#gA').value='2025 KBO'; $('#gA').dispatchEvent(new Event('change')); [innerWidth,$('#cA').options.length,document.documentElement.scrollWidth]");
      assert.deepEqual(teamOptions,[width,11,width]);
      await page.eval("traitsModal()");
      const opened=await page.eval("(()=>{const buttons=[...document.querySelectorAll('.trait-rules button')],b=buttons[0],p=document.getElementById(b?.getAttribute('aria-controls'));if(!p)return false;const before=!p.textContent&&p.hidden;b.click();const during=!p.hidden&&p.textContent.length>0;b.click();return before&&during&&p.hidden&&[...document.querySelectorAll('.trait-rules h4')].map(x=>x.textContent).join('/')==='일반 특성/시너지 소속(특성 칸 미사용)/고유 기술/팀 시너지(라인업 조건)'})()");
      assert.equal(opened,true);
      await page.eval('closeModal();closeOverlay();showMajorSetup()');
    }
    await page.send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
    const desktop=await page.eval(`(()=>{const field=$('#stage').getBoundingClientRect(),hud=$('#cardP').getBoundingClientRect();
      const setup=$('.mh').getBoundingClientRect();
      return WIDE.matches&&getComputedStyle($('#app')).display==='grid'&&field.width>800&&hud.left>field.right&&
        setup.width>320&&!$('#sn-records').open&&document.documentElement.scrollWidth===innerWidth&&
        getComputedStyle($('#gbWrap')).display==='none'})()`);
    assert.equal(desktop,true,'desktop landscape workspace');
    await page.click('#sn-banners');
    assert.equal(await page.eval("getComputedStyle($('#gbWrap')).display"),'grid');
    await page.click('#sn-banners');
    await page.eval("setMode('pitch');startGame();$('#ovp #go').click();$('#sn-records').open=true");
    await page.wait("!!$('#side .sideL')",'desktop optional lineup');
    await page.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
    await page.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
    assert.equal(await page.eval('fieldTeam().pitcher.pc'),1);
    await page.eval("$('#sn-records').open=false;showMajorSetup()");
    console.log('1440×900 desktop field, setup, optional lineups and Enter to pitch passed.');
    await page.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    assert.equal(await manualDraft(page),true);
    console.log('Phone-width manual draft and live pitcher substitution passed.');
    await page.eval('closeModal()');
    const frame=await page.eval("new Promise(resolve=>{const d=[];let tail=performance.now();const tick=t=>{d.push(t-tail);tail=t;if(d.length===45){const n=d.sort((a,b)=>a-b);resolve({median:n[22],p95:n[42]})}else requestAnimationFrame(tick)};requestAnimationFrame(tick)})");
    console.log('Draft field frame times',frame);
    const finished=await page.eval('closeModal();fastForward(99);true');assert.equal(finished,true);
    await page.wait('G?.over','draft match final score');
    console.log('Draft match finished',await page.eval('G.teams.map(t=>t.name+" "+tot(t)).join(" / ")'));
    assert.equal(await page.eval(`G.teams.every(t=>{const hs=[...new Set([...t.lineup,...t.used.filter(p=>p.pc==null),...t.bench])];
      return hs.reduce((a,b)=>a+(b.st.r||0),0)===tot(t)&&hs.every(b=>(b.st.log||[]).length===b.st.pa)})`),true,'runs scored and plate-appearance results match the game');
    assert.deepEqual(page.errors,[]);
    page.socket.close();
    if(process.argv.includes('--pvp')||process.argv.includes('--pvp-live')){
      const mocked=!process.argv.includes('--pvp-live');
      const second=mocked?chrome:await browser();
      try{
        for(const draft of [false,true]){
          const host=await chrome.newPage(),guest=await second.newPage();
          await Promise.all([host.open(url,390,844),guest.open(url,768,1024)]);
          await pvpTest(host,guest,mocked,draft);
          await Promise.all([host.eval('netClose()'),guest.eval('netClose()')]);
          host.socket.close();guest.socket.close();
        }
      }finally{if(!mocked)second.close()}
    }
  }finally{chrome?.close();app.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
