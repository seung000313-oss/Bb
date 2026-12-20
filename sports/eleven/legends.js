globalThis.SF11LegendCatalog=(()=>{
 'use strict';
 const slots=['GK','LB','CB','CB','RB','DM','CM','CM','LW','ST','RW'];
 const roleGroup={GK:'GK',LB:'DF',RB:'DF',CB:'DF',SW:'DF',LWB:'DF',RWB:'DF',DM:'MF',CM:'MF',AM:'MF',LM:'MF',RM:'MF',LW:'FW',RW:'FW',ST:'FW',CF:'FW',SS:'FW'};
 const family=['GK','DF','MF','FW'];
 const skills=new Set(['phantom','flickLob','scissors','marseille','cruyff']);
 const defaults={GK:'GK',DF:'CB',MF:'CM',FW:'ST'};
 const knownId=v=>typeof v==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,119}$/.test(v);
 const str=(s,n=100)=>typeof s==='string'?s.trim().slice(0,n):'';
 const cleanUrl=v=>{try{const u=new URL(typeof v==='string'?v:v?.url);return u.protocol==='https:'&&!u.username&&!u.password?u.href:''}catch{return ''}};
 const urls=(...list)=>[...new Set(list.flat().map(cleanUrl).filter(Boolean))].slice(0,24);
 const groups={ENG:'잉글랜드 1부',ITA:'이탈리아 · 세리에 A',ESP:'스페인 · 라리가',GER:'독일 최상위 리그',FIFA:'월드컵 올스타'};
 const mapGroup=value=>{
  const v=str(value,60).toUpperCase();
  return /^(ENGLAND|ENGLISH|EPL|ENG(?:-.*)?|PL|PREMIER.*|FIRST DIVISION)$/.test(v)?'ENG':
  /^(ITALY|ITALIAN|ITA(?:-.*)?|SERIE.?A)$/.test(v)?'ITA':
  /^(SPAIN|SPANISH|ESP(?:-.*)?|LA.?LIGA|LALIGA|PRIMERA DIVISI.*)$/.test(v)?'ESP':
  /^(GERMANY|GERMAN|GER(?:-.*)?|BUNDESLIGA|OBERLIGA|DEU(?:-.*)?)$/.test(v)?'GER':null;
 };
 const compact={GK:[59,74,46,88,72,76],DF:[77,77,59,86,77,83],MF:[78,87,74,72,88,83],FW:[86,77,89,56,87,80]};
 const weights={GK:[.06,.12,.01,.62,.10,.09],DF:[.14,.13,.05,.40,.13,.15],MF:[.13,.28,.12,.12,.25,.10],FW:[.24,.15,.36,.04,.16,.05]};
 const statKeys=['speed','pass','shot','def','control','fitness'];
 const bound=(value,min,max)=>Math.max(min,Math.min(max,Math.round(value)));
 const count=(value,max=1000)=>Number.isFinite(value)&&value>=0?bound(value,0,max):null;
 const factor=(value,saturation)=>Number.isFinite(value)&&value>=0?Math.min(value/saturation,1):0;
 function ratingsFromEvidence(raw,position,i,j){
  const app=factor(raw.appearances??raw.apps??raw.matches,25), starts=factor(raw.starts,9), tournament=factor(raw.selectionScore,105);
  const goals=factor(raw.goals,20),assists=factor(raw.assists,12),knockouts=factor(raw.knockoutStarts,5);
  const honor=Array.isArray(raw.awards)&&raw.awards.length>0?1:0;
  // Reconstruct in-game estimates, not period scouting data. Scoring evidence affects shooting more than raw speed.
  const contribution=[app,assists*5,goals*(position==='FW'?9:6),position==='GK'||position==='DF'?starts*3+knockouts*2:0,
    assists*2+honor,app*4+starts*2][j];
  return compact[position][j]+(i<11?2:0)+tournament*(j===0?1.5:3.6)+contribution+honor*(j===0?0:1.4);
 }
 function normalizePlayer(raw,i){
  if(!knownId(raw?.id)||!str(raw?.name))return null;
  const role=str(raw.job??raw.role??raw.jobs?.[0],12).toUpperCase();
  const pos=str(raw.pos??raw.position,12).toUpperCase();
  const position=family.includes(pos)?pos:roleGroup[pos]??roleGroup[role];
  if(!position)return null;
  const job=Object.hasOwn(roleGroup,role)?role:Object.hasOwn(roleGroup,pos)?pos:defaults[position];
  const jobs=[...new Set([...(Array.isArray(raw.jobs)?raw.jobs:[]),job].map(s=>str(s,12).toUpperCase()).filter(s=>Object.hasOwn(roleGroup,s)))];
  const stats=Object.fromEntries(statKeys.map((key,j)=>[key,bound(Number.isFinite(raw[key])?raw[key]:ratingsFromEvidence(raw,position,i,j),45,97)]));
  const ovr=bound(statKeys.reduce((sum,k,j)=>sum+stats[k]*weights[position][j],0),45,97);
  const ability=raw.legendSkill??raw.skill;
  return {id:raw.id,name:str(raw.name),nameKo:str(raw.nameKo??raw.ko),pos:position,jobs,number:i+1,
   club:str(raw.club),country:str(raw.country??raw.nation),sources:urls(raw.evidence??[],raw.source??[],raw.sources??[],raw.dfbProfile??[],raw.profile??[]),historical:{season:str(raw.evidenceSeason??raw.season,20),appearances:count(raw.appearances??raw.apps??raw.matches),goals:count(raw.goals),awards:Array.isArray(raw.awards)?raw.awards.map(x=>str(x,45)).filter(Boolean).slice(0,4):[]},recordState:'legend',legendSkill:skills.has(ability)&&position!=='GK'?ability:null,...stats,ovr};
 }
 function normalize(data){
  const rows=Array.isArray(data)?data:Array.isArray(data?.teams)?data.teams:[];
  const seen=new Set(),leaguePlayers=new Set(),teams=[];
  for(const raw of rows){
   const name=str(raw?.name,120),era=str(String(raw?.era??raw?.year??''),35);
   const world=/^(world|worldcup|world-cup|fifa|wc)$/i.test(raw?.kind??'')||/^(fifa|worldcup|world-cup|wc)$/i.test(raw?.league??'');
   const group=world?'FIFA':mapGroup(raw?.league),sources=urls(raw?.source??[],raw?.sources??[]);
   if(!name||!knownId(raw?.id)||seen.has(raw.id)||!era||!group||!sources.length||!Array.isArray(raw.players)||raw.players.length!==30)continue;
   if(raw.starterCount!=null&&raw.starterCount!==11)continue;
   const original=raw.players.map(normalizePlayer);
   if(original.some(p=>!p)||new Set(original.map(p=>p.id)).size!==30)continue;
   const players=original.slice(),start=players.slice(0,11),bench=players.slice(11);
   const slotGroups=['GK','DF','DF','DF','DF','MF','MF','MF','FW','FW','FW'];
   if(start.some((p,i)=>p.pos!==slotGroups[i])||!bench.some(p=>p.pos==='GK'))continue;
   if(!world&&players.some(p=>leaguePlayers.has(p.id)))continue;
   if(!world)players.forEach(p=>leaguePlayers.add(p.id));
   const short=world?'WC'+String(era).replace(/\D/g,'').slice(-2):group+(/이전|^pre|^</i.test(era)?'49':String(era).replace(/\D/g,'').slice(-2));
   const color={FIFA:'#653198',ITA:'#1a53a6',ENG:'#9e2d39',ESP:'#963b19',GER:'#46525a'}[group];
   seen.add(raw.id);
   teams.push({id:raw.id,name,legend:true,kind:world?'worldcup':'league',league:group,group:groups[group],era,abbr:short,color,url:sources[0],sources,
    method:str(raw.method??raw.note??raw.description,320),through:str(raw.through,30),evidenceLicense:str(raw.evidenceLicense,80),players,shape:'433',plan:'balanced',overall:Math.round(start.reduce((sum,p)=>sum+p.ovr,0)/11)});
  }
  return teams;
 }
 return {normalize,slots};
})();
