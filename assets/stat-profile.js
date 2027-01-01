/* Nine skill profile v1. Optional additive attributes, never included in existing OVR.
   Source codes describe game-model estimates rather than measured fielding or pitching data. */
(function(root){
'use strict';
const keysB=['acceleration','fieldReaction','catching','throwPower','fieldRange'];
const keysP=['fieldReaction','tempo','pickoff','mental'];
const keys=[...new Set([...keysB,...keysP])];
const labels={acceleration:'순발력',fieldReaction:'수비 반응',catching:'포구력',throwPower:'송구력',fieldRange:'수비 범위',tempo:'완급조절',pickoff:'견제',mental:'멘탈'};
const prior={C:[53,75,82,77,51],'1B':[58,69,79,61,57],'2B':[75,79,73,65,78],'3B':[65,78,72,81,66],SS:[78,82,73,80,81],LF:[74,70,68,72,73],CF:[82,76,73,77,85],RF:[71,70,69,83,74],DH:[55,58,58,59,52],PR:[88,66,65,65,77],IF:[69,74,72,72,73],OF:[74,70,70,76,76]};
const residual=(p,k,amp)=>{let h=2166136261;for(const c of String(p.playerId||p.id||trimName(p.name||p.displayName)||'')+'|'+k){h=Math.imul(h^c.charCodeAt(0),16777619)}return ((((h>>>0)&255)+((h>>>8)&255))/255-1)*amp};
const traitMax=(traits,table)=>Math.max(0,...Object.entries(table).filter(([t])=>traits.includes(t)).map(([,v])=>v));
const valid=x=>typeof x==='number'&&Number.isFinite(x);
const clamp=x=>Math.round(Math.min(99,Math.max(20,x)));
const copy=x=>JSON.parse(JSON.stringify(x));
const trimName=s=>String(s||'').replace(/^'\d{2}\s+/,'').trim();
const specialDef=p=>p?.special===true?(p.cardDef||p):p?.img&&p?.type&&Number.isFinite(p?.ovr)?p:null;
const roleOf=p=>typeof p?.isP==='boolean'?(p.isP?'P':'B'):p?.type==='P'||p?.role==='P'||p?.role==='SP'||p?.role==='RP'||p?.role==='CL'||p?.pos==='P'?'P':'B';
let byDb=Object.create(null),byIdentity=Object.create(null),running=Object.create(null),runningCache=new WeakMap();
function register(d,i,r){byDb=d||Object.create(null);byIdentity=i||Object.create(null);running=r||Object.create(null);runningCache=new WeakMap()}
function lookup(p,ctx={}){
 if(!p||specialDef(p))return null; const role=ctx.role||roleOf(p);
 const id=p.dbId||p.cardId;
 if(id&&Object.hasOwn(byDb,id)){
  const item=byDb[id]; let explicitYear=Number(ctx.year||p.cardSeason||0),explicitTeam=ctx.team||p.sourceTeam||'';
  let expectedYear=item[2]?.[1]||0,expectedTeam=item[2]?.[2]||'';
  try{const a=JSON.parse(id);if(Array.isArray(a)){const m=String(a[0]).match(/^(\d{4})\s+(.+)$/),n=String(a[1]).match(/^'(\d{2})\s+/);expectedTeam=expectedTeam||(m?m[2]:a[0]);expectedYear=expectedYear||Number(m?.[1]||(n?Number(n[1])+(Number(n[1])<50?2000:1900):0));}}catch(_){}
  if(explicitTeam)explicitTeam=String(explicitTeam).replace(/^\d{4}\s+/,'');
  if(item[0].length===(role==='P'?4:5)&&(!explicitYear||!expectedYear||explicitYear===expectedYear)&&(!explicitTeam||!expectedTeam||explicitTeam===expectedTeam))return expand(item,role);
  return null;
 }
 const sourceTeam=ctx.team||p.sourceTeam||p.team||p.clubKey;
 let team=String(sourceTeam||'');let match=team.match(/^(\d{4})\s+(.+)$/);
 const display=String(p.displayName||p.name||'');const seasonPrefix=display.match(/^'(\d{2})\s+/);
 let year=Number(ctx.year||p.cardSeason||p.season||p.year||match?.[1]|| (seasonPrefix?Number(seasonPrefix[1])+(Number(seasonPrefix[1])<50?2000:1900):0));
 if(match)team=match[2];
 if(!team||!year||year>2026)return null;
 const ident=JSON.stringify([year,team,role,trimName(display)]);
 const hit=Object.hasOwn(byIdentity,ident)?byIdentity[ident]:null;
 return hit?expand(byDb[hit],role):null;
}
function runningOfUncached(p,ctx={}){
 if(!p||p.special||specialDef(p)||ctx.role==='P'||roleOf(p)==='P')return null;
 const id=p.dbId||p.cardId;
 let item=id&&Object.hasOwn(running,id)?running[id]:null;
 if(id&&!item)return null;
 if(id&&!lookup(p,ctx))return null;
 if(!id){
  let team=String(ctx.team||p.sourceTeam||p.dbTeam||p.team||p.clubKey||''),m=team.match(/^(\d{4})\s+(.+)$/),display=String(p.displayName||p.name||''),n=display.match(/^'(\d{2})\s+/);
  const year=Number(ctx.year||p.cardSeason||p.season||p.year||m?.[1]||(n?Number(n[1])+(Number(n[1])<50?2000:1900):0));if(m)team=m[2];
  const key=JSON.stringify([year,team,'B',trimName(display)]),match=byIdentity[key];item=match&&Object.hasOwn(running,match)?running[match]:null;
 }
 if(!item)return null;
 // An explicit editor change to legacy speed overrides this supplemental model.
 if(id&&valid(p.speed)&&p.speed!==item[3])return null;
 return {floor:item[0]||0,bonus:item[1]||0,attempt:item[2]||1,baseSpeed:valid(item[3])?item[3]:null};
}

function runningOf(p,ctx={}){if(!p||typeof p!=='object')return null;if(Object.keys(ctx).length)return runningOfUncached(p,ctx);const cached=runningCache.get(p);if(cached&&cached.speed===p.speed&&cached.id===p.dbId&&cached.name===p.name&&cached.special===p.special)return cached.value;const value=runningOfUncached(p,ctx);runningCache.set(p,{speed:p.speed,id:p.dbId,name:p.name,special:p.special,value});return value;}

// Career NPCs carry an exact source-card key. Their simulation speed may be aged
// or trained, unlike a Major-mode editor override, so don't discard that delta.
function careerRunningOf(p){
 if(!p||p.careerLock||p.me||p.id==='me'||p.special||specialDef(p)||p.foreignGenerated||p.generatedReserve||roleOf(p)==='P')return null;
 const id=p.rankCardKey||p.dbId;if(!id||!Object.hasOwn(running,id))return null;
 let card;try{card=JSON.parse(id.replace(/#\d+$/,''))}catch(_){}
 if(Array.isArray(card)){
  if(card[2]!=='B'||trimName(card[1])!==trimName(p.displayName||p.name))return null;
 }else{
  // Non-JSON historic card IDs encode an immutable source player identifier.
  // These aren't normally in career league rosters, but exact source-ID rows
  // can still use the approved model without a homonym/name guess.
  const m=id.match(/^mlb-era:[^:]+:([^:]+)$/),n=id.match(/^npb-legends-[^:]+:([^:]+)$/);
  if(!(m&&m[1]===p.playerId||n&&'npb-legend:'+n[1]===p.playerId))return null;
 }
 const item=running[id];return {floor:item[0]||0,bonus:item[1]||0,attempt:item[2]||1,baseSpeed:valid(item[3])?item[3]:null};
}
// The evidence floor is a game-movement estimate, not measured sprint speed;
// retain the existing OVR/legacy value, positive training and aging deltas.
function movementSpeed(p,fallback,model=p?.runningModel){
 const speed=valid(p?.speed)?p.speed:fallback;
 if(!valid(speed)||!model||!valid(model.floor)||model.floor<=0)return fallback;
 const delta=valid(model.baseSpeed)?speed-model.baseSpeed:0;
 const loss=Math.max(0,speed-fallback);
 return Math.max(fallback,Math.max(20,Math.min(99,model.floor+delta-loss)));
}
const codes=['neutral','position-prior','existing-rating','kbo-season-proxy','manual','generated','trained'];
function expand(item,role){
 if(!item)return null;
 const ks=role==='P'?keysP:keysB,stats={},source={};
 ks.forEach((k,i)=>{stats[k]=item[0][i]??70;source[k]=codes[item[1][i]]||'neutral'});
 const out={v:1,stats,source}; if(item[2])out.seasonRef=item[2].slice();return out;
}
function initial(p={},ctx={}){
 const known=lookup(p,ctx); if(known)return known;
 const role=ctx.role||roleOf(p);
 const card=specialDef(p),q=card||p, pos=q.pos|| (Array.isArray(q.nat)?q.nat[0]:null)||q.position;
 const vals=prior[pos]||[68,68,68,68,68],ks=role==='B'?keysB:keysP,stats={},source={};
 const tr=q.traits||q.dbTraits||p.cardTraits||p.dbTraits||[],traits=Array.isArray(tr)?tr:[];
 const trait=t=>traitMax(traits,t),num=(x,d)=>valid(x)?x:d,j=(k,a)=>residual(q,k,a),put=(k,v,src='existing-rating')=>{stats[k]=clamp(v);source[k]=src};
 if(role==='B'){
  const [a,f,c,t,g]=vals,ct=num(q.contact,55),pw=num(q.power,50),speed=q.speed??p.speed0??p.speed,move=valid(speed)?(speed-65)*.78:0;
  const run=trait({'대도':10,'스틸러':11,'대주자':14,'슈퍼소닉':18,'전문대주자':18,'원조 대도':18,'바람의아들':18});
  put('acceleration',card&&valid(speed)?speed:70+(a+move+run+j('acceleration',10)-64)*.86,valid(speed)||run?'existing-rating':'position-prior');
  put('fieldReaction',f+(ct-55)*.22+trait({'수비왕':13,'내야 사령관':11,'센터라인 지배자':10,'코너 날개':8,'철통 보안':8,'지명수비':12})+j('fieldReaction',13)-2);
  put('catching',c+(ct-55)*.16+trait({'수비왕':13,'내야 사령관':8,'센터라인 지배자':8,'코너 날개':8,'철통 보안':12,'지명수비':11})+j('catching',14)-2);
  put('throwPower',t+(pw-50)*.19+trait({'철통 보안':13,'내야 사령관':9,'수비왕':10,'코너 날개':6,'지명수비':7})+j('throwPower',15)-1);
  put('fieldRange',70+(g+move*.58+run*.35+trait({'수비왕':13,'센터라인 지배자':12,'내야 사령관':11,'코너 날개':9,'지명수비':11})+j('fieldRange',12)-67)*.78);
 }else{
  const ct=num(q.control,65),st=num(q.stuff,65),ars=q.arsenal||q.ars||[],pitches=Array.isArray(ars)?ars.map(x=>x?.v).filter(v=>valid(v)&&v>=60&&v<=175):[],gap=pitches.length>=2?Math.max(...pitches)-Math.min(...pitches):15;
  put('fieldReaction',69+(ct-65)*.28+(st-65)*.12+j('fieldReaction',14));
  put('tempo',66+(ct-65)*.30+(gap-15)*.65+(Math.min(5,Array.isArray(ars)?ars.length:3)-3)*2.2+trait({'변칙 템포':13,'팔색조':9,'매덕스':6,'칼제구':8,'완투 본능':5})+j('tempo',11));
  put('pickoff',68+(ct-65)*.42+(q.hand==='L'?4:0)+trait({'매덕스':4,'칼제구':6,'변칙 템포':3})+j('pickoff',15));
  put('mental',67+(ct-65)*.17+(st-65)*.31+trait({'파이널보스':9,'돌부처':13,'가을사나이':10,'완투 본능':6,'불사조':9,'괴물':6})+j('mental',10));
 }
 return {v:1,stats,source};
}
function normalize(p={},ctx={}){
 const result=initial(p,ctx),card=specialDef(p),existing=card?(p.cardDef?.statProfile||(!p.special&&card.statProfile)):p.statProfile||p.stats?.statProfile;
 if(existing&&existing.v===1&&existing.stats&&typeof existing.stats==='object'){
  for(const k of keys)if(valid(existing.stats[k])){result.stats[k]=clamp(existing.stats[k]);result.source[k]=existing.source?.[k]||'neutral'}
  if(Array.isArray(existing.seasonRef))result.seasonRef=existing.seasonRef.slice(0,3);
 }
 return result;
}
function profile(p={},ctx={}){return normalize(p||{},ctx).stats}
function value(p,key){if(!p||!keys.includes(key))return 70;if(specialDef(p))return profile(p)[key]??70;const raw=p.statProfile?.stats?.[key]??p.stats?.statProfile?.stats?.[key];return valid(raw)?clamp(raw):(profile(p)[key]??70)}
function ensure(p,ctx={}){if(p&&typeof p==='object')p.statProfile=normalize(p,ctx);return p?.statProfile}
function set(p,key,n,ctx={}){if(!p||!keys.includes(key)||!valid(n))return false;const v=ensure(p,ctx);v.stats[key]=clamp(n);v.source[key]='trained';return v.stats[key]}
function tier(value){return value>=90?'mint':value>=80?'green':value>=70?'yellow':value>=60?'orange':'red'}
function color(value){return {mint:'#76e4c9',green:'#80d27b',yellow:'#f0d26a',orange:'#f3a064',red:'#ff7777'}[tier(value)]}
root.SignatureStatProfile={keysB,keysP,keys,labels,lookup,initial,normalize,ensure,set,profile,value,tier,color,register,roleOf,copy,runningOf,careerRunningOf,movementSpeed};
})(typeof window!=='undefined'?window:globalThis);
