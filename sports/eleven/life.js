// XI | One player, one career. Local, additive store; never changes a real roster or old V1 saves.
globalThis.SF11Life=(()=>{
 'use strict';
 const R=globalThis.SF11Season,C=globalThis.SF11Competition;
 const key='signature-eleven:journeys:v1';
 const statName={speed:'주력',pass:'패스',shot:'슈팅',def:'수비',control:'컨트롤',fitness:'체력'};
 const choices={speed:'스프린트',pass:'원터치 연결',shot:'마무리',def:'대인 방어',control:'퍼스트 터치',fitness:'인터벌'};
 const types={
  pace:{name:'침투형',ratio:[5,0,2,-2,1,2]},
  maker:{name:'플레이메이커',ratio:[0,5,0,-1,4,0]},
  stopper:{name:'압박형',ratio:[2,1,-3,5,0,3]},
  finish:{name:'결정력형',ratio:[2,1,5,-3,2,1]},
  keeper:{name:'선방형',ratio:[1,0,-3,6,2,2]},
  sweep:{name:'빌드업형',ratio:[2,5,-3,1,3,0]}
 };
 const styles={short:'짧은 머리',crop:'크롭',curls:'컬',bun:'묶은 머리',long:'긴 머리',bald:'삭발'};
 const gear=[
  {id:'wing',name:'가벼운 스터드',cost:14,add:{speed:3,control:-1}},
  {id:'tape',name:'발목 테이프',cost:10,add:{fitness:2}},
  {id:'fine',name:'터치 인솔',cost:12,add:{control:2}},
  {id:'stride',name:'롱패스 부츠',cost:13,add:{pass:3,speed:-1}},
  {id:'shin',name:'하드 신가드',cost:9,add:{def:2}},
  {id:'lock',name:'그립 장갑',cost:16,add:{def:4,pass:-1},gk:true},
  {id:'drive',name:'슈팅 부츠',cost:15,add:{shot:4,pass:-1},field:true},
  {id:'compression',name:'압박 슬리브',cost:16,add:{fitness:3,def:1,speed:-1}}
 ];
 const ads=[
  {id:'local',name:'동네 스포츠숍',pay:12,reach:0,extra:1},
  {id:'running',name:'러닝 클럽',pay:18,reach:20,extra:3},
  {id:'boots',name:'축구화 캠페인',pay:27,reach:35,extra:4},
  {id:'sports',name:'스포츠 브랜드',pay:43,reach:60,extra:5},
  {id:'global',name:'글로벌 캠페인',pay:72,reach:80,extra:7}
 ];
 const clamp=(n,a,b)=>Math.max(a,Math.min(b,n)),club=id=>R.teams.find(t=>t.id===id);
 const seed=(...parts)=>{let h=2166136261;for(const ch of parts.join('|'))h=Math.imul(h^ch.charCodeAt(0),16777619);return h>>>0};
 const unit=(...parts)=>seed(...parts)/4294967296;
 function order(items,...parts){
  const a=items.slice();let h=seed(...parts);
  for(let n=a.length-1;n>0;n--){h=(Math.imul(1664525,h)+1013904223)>>>0;const j=h%(n+1);[a[j],a[n]]=[a[n],a[j]]}return a
 }
 function init(){return {v:1,preferred:'',profiles:[]}}
 function valid(p){
  return p&&typeof p.id==='string'&&/^p[a-z0-9_-]{3,40}$/i.test(p.id)&&
   typeof p.name==='string'&&p.name.length>0&&p.name.length<=30&&Number.isInteger(p.slot)&&p.slot>=0&&p.slot<11&&
   Number.isInteger(p.year)&&p.year>=0&&p.year<=21&&!!club(p.team)&&p.m&&p.m.data&&p.m.seen&&Array.isArray(p.m.traits)&&Array.isArray(p.m.selected)&&Array.isArray(p.m.log)&&
   !!p.base&&R.stats.every(k=>Number.isFinite(p.base[k]))&&Number.isFinite(p.funds)&&
   ['active','window','retired'].includes(p.stage)&&Array.isArray(p.ledger)&&Array.isArray(p.history)&&Array.isArray(p.offers)&&
   p.cup&&Number.isInteger(p.cup.round)&&Array.isArray(p.cup.rounds)&&p.cup.rounds.every(row=>Array.isArray(row)&&row.length>0&&row.every(x=>Array.isArray(x)&&x.length===2&&x.every(club)))&&p.cup.round>=0&&p.cup.round<=p.cup.rounds.length&&Array.isArray(p.cup.results)
 }
 function load(store){
   try{
    const s=store??globalThis.localStorage,raw=s?.getItem(key);if(!raw)return init();
    const q=JSON.parse(raw);if(q.v===1&&Array.isArray(q.profiles)&&q.profiles.every(valid))return q;
   }catch{}
   return {...init(),blocked:true}
 }
 function save(d,store){
  if(d.blocked||!d.profiles.every(valid))return false;
  try{const s=store??globalThis.localStorage;if(!s?.setItem)return false;s.setItem(key,JSON.stringify(d));return true}catch{return false}
 }
 function teamNumber(p){
  const t=club(p.team),busy=new Set(t.players.map(q=>q.number));
  if(!busy.has(p.number))return p.number;
  for(let i=20;i<=99;i++)if(!busy.has(i))return i;
  return p.number
 }
 function tier(p){return p.year===0?'유스 평가전':'시그니처컵'}
 function calendar(p){
  const n=p.year===0?4:6;
  const others=order(R.teams.filter(t=>t.id!==p.team).map(t=>t.id),p.id,'season',p.year).slice(0,n-1);
  const id=p.id+'-'+p.year;
  p.cup={id,name:tier(p),club:p.team,round:0,rounds:C.schedule([p.team,...others]).slice(0,n-1),results:[],seen:{}};
  p.stage='active';p.event=null;p.offers=[];p.trained='';p.gear='';p.ad='';p.last=null;
  p.season={wins:0,draws:0,goals:0,assists:0,tackles:0,saves:0,passes:0,onTarget:0,clean:0,missions:0,score:0};
  p.actualNumber=teamNumber(p);
 }
 function create(data,opts={},fixed){
  let slot=Number(opts.slot),team=String(opts.team||''),name=String(opts.name??'').replace(/[\u0000-\u001f\u007f<>]/g,'').trim();
  if(!club(team)||!Number.isInteger(slot)||slot<0||slot>10||!name||[...name].length>12||data.profiles.length>=5)return null;
  const pk=slot===0?['keeper','sweep']:['pace','maker','stopper','finish'];
  const type=pk.includes(opts.type)?opts.type:pk[0];
  const role=R.slots[slot],id='p'+(fixed||Date.now().toString(36)+Math.random().toString(36).slice(2,6));
  if(data.profiles.some(a=>a.id===id))return null;
  const base={};
  for(const [i,stat] of R.stats.entries()){
    const median=R.teams.map(t=>t.players[slot][stat]).sort((a,b)=>a-b)[11];
    base[stat]=clamp(Math.round(median-11+types[type].ratio[i]),48,81);
  }
  const p={id,name,slot,role,team,type,base,year:0,number:clamp(Math.round(+opts.number)||10,1,99),
    look:{height:clamp(Math.round(+opts.height)||178,155,207),build:['slim','normal','strong'].includes(opts.build)?opts.build:'normal',
        style:Object.hasOwn(styles,opts.style)?opts.style:'short',skin:['#edbb91','#d59568','#9f6141','#714332'].includes(opts.skin)?opts.skin:'#d59568',
        hair:['#262323','#7d4433','#d7ae74','#5c4641'].includes(opts.hair)?opts.hair:'#262323',beard:opts.beard==='short'?'short':'none'},
    m:C.career({careers:{}},{club:team,id,role,name}),funds:14,salary:0,history:[],ledger:[],offers:[],vol:18,trust:50,coach:50,public:55,energy:100,
    contract:0,signature:null,retired:false};
  calendar(p);if(!valid(p))return null;
  data.profiles.push(p);data.preferred=id;return p
 }
 const fixture=p=>p?.stage==='active'?C.leagueFixture(p.cup):null;
 function allowed(p){return p?.stage==='active'&&!!fixture(p)&&!p.event}
 const items=p=>order(gear.filter(g=>(p.slot===0?!g.field:!g.gk)),p.id,p.year,'shop').slice(0,4);
 const offers=p=>ads.filter(a=>a.reach<=p.vol&&a.reach<=p.public+14).slice(-2);
 function styleText(a){return Object.entries(a).map(([k,v])=>statName[k]+(v>0?' +':' ')+v).join(' · ')}
 function spend(p,id){
  const g=items(p).find(q=>q.id===id);if(!g||p.gear||!allowed(p)||p.funds<g.cost)return false;
  p.gear=id;p.funds-=g.cost;return true
 }
 function endorse(p,id){
  const q=offers(p).find(a=>a.id===id);if(!q||p.ad||!allowed(p)||p.year===0)return false;
  p.ad=id;p.funds+=q.pay;p.vol=clamp(p.vol+q.extra,0,100);return true
 }
 function player(p,gameday=true){
  const id=p.id,j=p.slot,pos=R.group[j],kit=gear.find(g=>g.id===p.gear);
  const b={id,name:p.name,original:p.name,number:p.actualNumber,pos,jobs:[p.role],record:null,recordState:'custom',appearance:p.look};
  const fatigue=gameday?(p.energy>=70?0:p.energy>=45?2:4):0;
  for(const k of R.stats){
   const decline=Math.max(0,17+p.year-32)*(k==='speed'||k==='fitness'?1.4:k==='control'||k==='pass'?.24:.6);
   const plus=gameday?(kit?.add[k]||0)+(p.trained===k?1:0):0;
   b[k]=clamp(Math.round(p.base[k]+plus-decline-fatigue),45,97)
  }
  const out=C.attributes(p.m,b);
  if(p.signature&&!out.traits.includes(p.signature))out.traits.push(p.signature);
  out.ovr=R.overall(out);return out
 }
 function train(p,stat){
   if(!allowed(p)||p.trained||!(R.stats.includes(stat)||stat==='rest'))return false;
   if(stat==='rest')p.energy=Math.min(100,p.energy+34);
   else{
    if(p.energy<31||player(p,false)[stat]>=97)return false;
    const value=player(p,false)[stat],step=value<74?.87:value<83?.54:value<91?.27:.12;
    p.base[stat]=Math.round(100*(p.base[stat]+step))/100;
    p.energy=clamp(p.energy-11,0,100);
   }
   p.trained=stat;return true
 }
 function develop(p,k){
  if(!allowed(p)||!R.stats.includes(k)||player(p,false)[k]>=97)return false;
  return C.upgrade(p.m,k,p.base)
 }
 function equip(p,k){
  if(!allowed(p)||!p.m.traits.includes(k)||k===p.signature)return false;
  return C.equip(p.m,k)
 }
 function contractOptions(p){
  const s=p.season,score=s.score/p.cup.round,potential=player(p,false).ovr;
  const prestige=score*2.8+p.coach*.23+p.trust*.13+p.vol*.1+potential*.5;
  const rivals=order(R.teams.filter(t=>t.id!==p.team),p.id,'window',p.year).sort((a,b)=>Math.abs(a.overall-prestige)-Math.abs(b.overall-prestige));
  const shortlist=[club(p.team),rivals[0],rivals[1]];
  const wage=Math.max(17,Math.round(13+score*3+Math.max(0,potential-62)*2.1+(p.coach+p.trust-55)*.2+p.vol*.21));
  return shortlist.map((team,i)=>{
   const boost=team.plan==='pressure'?'fitness':team.plan==='counter'?'speed':team.plan==='control'?'pass':p.slot===0?'def':'control';
   return {id:team.id,renew:i===0,amount:Math.max(18,Math.round(wage*(i===0?1+(p.trust-53)*.002:i===1?1.12:.89))),
    focus:boost,growth:i===0?1:i===1?0:2,plan:team.plan}
  })
 }
 function chooseContract(p,id){
  if(p.stage!=='window'||p.year>=20||p.event)return false;
  const item=p.offers.find(a=>a.id===id);if(!item)return false;
  p.year++;p.team=item.id;p.m.club=p.team;p.salary=item.amount;p.contract=item.amount;p.m.sp+=item.growth;
  if(item.growth)p.base[item.focus]=Math.min(97,p.base[item.focus]+1);
  if(!item.renew){p.trust=50;p.coach=50}
  p.funds+=item.amount;p.energy=100;calendar(p);return true
 }
 function retire(p){
   if(p.stage!=='window')return false;
   p.stage='retired';p.retired=true;p.event=null;p.offers=[];return true
 }
 const rank=p=>C.standings(p.cup).findIndex(t=>t.id===p.team)+1;
 function skillChoices(p){
  const pool=p.role==='GK'?['firstTouch','release','reach']:R.group[p.slot]==='DF'?['firstTouch','slideProof','pivot']:
   p.role==='DM'?['pivot','slideProof','link']:['pivot','place','link'];
  return pool;
 }
 const skills={...C.TRAITS,release:{name:'배급의 시작',detail:'골키퍼가 패스할 때 패스 오차를 한 번 더 줄임'},reach:{name:'긴 손끝',detail:'슈팅에 반응하는 순간 골키퍼의 다이빙 범위를 소폭 늘림'}};
 function eventChoice(p,id){
   if(!p.event)return false;
   const which=p.event;
   if(which==='debut'){
      if(!skillChoices(p).includes(id))return false;
      p.signature=id;
      p.m.selected=p.m.selected.filter(x=>x!==id);
   }else if(which==='media'){
      if(id==='fans'){p.vol+=7;p.public+=4;p.energy-=8}
      else if(id==='video'){p.coach+=6;p.trust+=4;p.energy-=2}
      else return false;
   }else return false;
   p.event=null;
   for(const k of ['vol','coach','public','trust','energy'])p[k]=clamp(p[k],0,100);
   return true
 }
 function playId(p){return p.cup.id+':'+p.cup.round}
 function finish(p,expected,result){
  if(!allowed(p)||expected!==playId(p)||!result||!Array.isArray(result.score)||result.score.length!==2||
   !result.score.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=150)||p.m.seen[expected])return null;
  const [a,b]=result.score,wasHome=fixture(p).home===p.team,foe=fixture(p).foe;
  const success=C.mission(p.role,result.tally).success;
  const earned=C.result(p.m,expected,result.tally,a>b?'win':a===b?'draw':'loss');
  if(!earned||!C.leagueResult(p.cup,expected,a,b))return null;
  const line=p.m.log[0].tally;
  const quality=clamp(5.4+(a>b?.5:a===b?.15:0)+(success?.7:0)+line.goals*.9+line.assists*.56+line.saves*.19+line.recoveries*.09+line.tackles*.12+line.passes*.037+line.shotsOn*.1-(R.group[p.slot]==='DF'||p.slot===0?b*.1:0),4.5,10);
  const grade=+quality.toFixed(1);
  p.coach+=grade>=7.1?5:success?3:-2;p.trust+=a>b?4:a===b?1:-1;
  p.vol+=Math.min(6,(line.goals||0)*2+line.assists+line.saves+Math.max(0,Math.floor(grade-5)));
  p.public+=grade>=7?3:a<b?-2:1;
  p.energy+=(10-Math.round((1-clamp(result.stamina??.7,0,1))*17));
  for(const k of ['coach','trust','vol','public','energy'])p[k]=clamp(p[k],0,100);
  const premium=(success?2:0)+(a>b?3:a===b?2:1);p.funds+=premium;
  const s=p.season;
  s.wins+=(a>b?1:0);s.draws+=a===b?1:0;s.missions+=success?1:0;s.clean+=b?0:1;
  for(const k of ['goals','assists','passes','tackles','saves'])s[k]+=line[k];
  s.onTarget+=line.shotsOn;s.score+=grade;
  p.last={id:expected,t:p.team,foe,home:wasHome,year:p.year,a,b,grade,success,xp:earned.xp,premium,tally:line,...(result.how==='moments'?{how:'moments'}:{})};
  p.ledger.unshift(p.last);if(p.ledger.length>120)p.ledger.length=120;
  p.trained='';
  if(!fixture(p)){
    const row={year:p.year,team:p.team,rank:rank(p),games:p.cup.round,grade:+(s.score/p.cup.round).toFixed(1),...s};
    p.history.unshift(row);p.stage='window';
    if(p.year>=20)retire(p);
    else {p.offers=contractOptions(p);if(!p.signature)p.event='debut'}
  }else if(p.year>0&&p.cup.round===2)p.event='media';
  return p.last
 }
 return {key,load,save,valid,create,calendar,fixture,allowed,items,offers,spend,endorse,train,develop,equip,chooseContract,retire,rank,player,skills,skillChoices,eventChoice,playId,finish,tier,club,statName,styleText,types,choices,styles,gear,ads}
})();

