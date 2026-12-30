/* Nine skill profile v1. Optional additive attributes, never included in existing OVR.
   Source codes describe game-model estimates rather than measured fielding or pitching data. */
(function(root){
'use strict';
const keysB=['acceleration','fieldReaction','catching','throwPower','fieldRange'];
const keysP=['fieldReaction','tempo','pickoff','mental'];
const keys=[...new Set([...keysB,...keysP])];
const labels={acceleration:'순발력',fieldReaction:'수비 반응',catching:'포구력',throwPower:'송구력',fieldRange:'수비 범위',tempo:'완급조절',pickoff:'견제',mental:'멘탈'};
const prior={C:[65,72,72,70,58],'1B':[65,70,72,67,65],'2B':[72,74,70,68,74],'3B':[68,74,70,74,69],SS:[74,75,70,74,76],LF:[71,70,70,72,73],CF:[75,72,70,73,77],RF:[70,70,70,76,72]};
const valid=x=>typeof x==='number'&&Number.isFinite(x);
const clamp=x=>Math.round(Math.min(99,Math.max(20,x)));
const copy=x=>JSON.parse(JSON.stringify(x));
const trimName=s=>String(s||'').replace(/^'\d{2}\s+/,'').trim();
const roleOf=p=>typeof p?.isP==='boolean'?(p.isP?'P':'B'):p?.role==='P'||p?.role==='SP'||p?.role==='RP'||p?.role==='CL'||p?.pos==='P'?'P':'B';
let byDb=Object.create(null),byIdentity=Object.create(null);
function register(d,i){byDb=d||Object.create(null);byIdentity=i||Object.create(null)}
function lookup(p,ctx={}){
 if(!p)return null; const role=ctx.role||roleOf(p);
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
 const pos=p.pos|| (Array.isArray(p.nat)?p.nat[0]:null)||p.position;
 const vals=role==='B'?(prior[pos]||[70,70,70,70,70]):[70,70,70,70];
 const ks=role==='B'?keysB:keysP,stats={},source={};
 ks.forEach((k,i)=>{stats[k]=vals[i];source[k]=role==='B'&&prior[pos]?'position-prior':'neutral'});
 if(role==='B'&&valid(p.speed)){stats.acceleration=clamp(vals[0]+(p.speed-65)*.4);source.acceleration='existing-rating'}
 return {v:1,stats,source};
}
function normalize(p={},ctx={}){
 const result=initial(p,ctx),existing=p.statProfile||p.stats?.statProfile;
 if(existing&&existing.v===1&&existing.stats&&typeof existing.stats==='object'){
  for(const k of keys)if(valid(existing.stats[k])){result.stats[k]=clamp(existing.stats[k]);result.source[k]=existing.source?.[k]||'neutral'}
  if(Array.isArray(existing.seasonRef))result.seasonRef=existing.seasonRef.slice(0,3);
 }
 return result;
}
function profile(p={},ctx={}){return normalize(p||{},ctx).stats}
function value(p,key){if(!p||!keys.includes(key))return 70;const raw=p.statProfile?.stats?.[key]??p.stats?.statProfile?.stats?.[key];return valid(raw)?clamp(raw):(profile(p)[key]??70)}
function ensure(p,ctx={}){if(p&&typeof p==='object')p.statProfile=normalize(p,ctx);return p?.statProfile}
function set(p,key,n,ctx={}){if(!p||!keys.includes(key)||!valid(n))return false;const v=ensure(p,ctx);v.stats[key]=clamp(n);v.source[key]='trained';return v.stats[key]}
function tier(value){return value>=90?'mint':value>=80?'green':value>=70?'yellow':value>=60?'orange':'red'}
function color(value){return {mint:'#76e4c9',green:'#80d27b',yellow:'#f0d26a',orange:'#f3a064',red:'#ff7777'}[tier(value)]}
root.SignatureStatProfile={keysB,keysP,keys,labels,lookup,initial,normalize,ensure,set,profile,value,tier,color,register,roleOf,copy};
})(typeof window!=='undefined'?window:globalThis);
