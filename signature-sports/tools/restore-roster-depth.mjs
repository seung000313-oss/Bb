#!/usr/bin/env node
// Rebuild supplemental exhibition rosters from the already committed archival data.
// Existing active team and player indices are preserved; career rosters are unchanged.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const read=p=>fs.readFileSync(root+p,'utf8');
const json=p=>JSON.parse(read(p));
const write=(p,v)=>fs.writeFileSync(root+p,JSON.stringify(v)+'\n');
const assignment=(p,key)=>JSON.parse(read(p).split(key+'=')[1].trim().replace(/;$/,''));
const historical=assignment('../sports/eleven/legends-rosters.js','globalThis.SF11Legends');
const normalized=await import('data:text/javascript;base64,'+Buffer.from(read('../sports/eleven/legends.js')).toString('base64')).then(()=>globalThis.SF11LegendCatalog.normalize(historical));
if(normalized.length!==59)throw Error('Missing historical teams');
const pos=p=>p.pos==='GK'?0:p.pos==='DF'?(p.jobs.some(j=>['LB','RB','LWB','RWB'].includes(j))?2:1):p.pos==='MF'?3:p.jobs.some(j=>['LW','RW','LM','RM'].includes(j))?4:5;
const heights=[189,186,179,181,178,184];
const legends=normalized.map(t=>({
  id:t.id,name:t.name,legend:true,kind:t.kind,era:t.era,league:t.league,east:false,kit:[t.color,'#f7f4e8'],
  source:t.sources[0], license:t.evidenceLicense||'See archival source credits',
  players:t.players.map(p=>[p.nameKo||p.name,pos(p),27,heights[pos(p)],p.shot,p.pass,p.control,p.speed,p.def,p.fitness,p.number]),
  identities:t.players.map(p=>({id:p.id,jobs:p.jobs,country:p.country,club:p.club,skill:p.legendSkill,source:p.sources[0]||t.sources[0],historical:p.historical})),
}));
write('data/eleven/legends.json',{note:'Archive team selection and game ratings, not official FIFA best XI or measured athletic stats. Age/height are role-based estimates; license/provenance: docs/RENEWAL-ROSTERS.md and legacy sports/eleven/legend-data.md.',teams:legends});
const nba=assignment('../sports/five/r41/rosters.js','globalThis.SF_ROSTERS'), modern=json('data/five/league.json');
const keys=['three','mid','finish','pass','handle','speed','defense','rebound'];
const idx=p=>{const cm=Math.round(p.rating.inches*2.54),a=p.position[0]; return a==='C'||(p.position.includes('C')&&cm>=208)?4:a==='F'?(cm>=204?3:2):cm>=196?1:0;};
const extras=modern.teams.map(t=>{
  const src=nba.teams.find(x=>x.abbr===t.id);
  if(!src)throw Error('No NBA archive team: '+t.id);
  const matched=new Set(t.players.map(p=>p[0]));
  const more=src.players.filter(p=>!matched.has(p.name)).sort((a,b)=>b.rating.ovr-a.rating.ovr);
  return {id:t.id,players:more.map(p=>[p.name,idx(p),Math.min(38,20+(parseInt(p.experience,10)||0)),Math.round(p.rating.inches*2.54),...keys.map(k=>p.rating[k]),Number(p.number)||0]),identities:more.map(p=>({id:String(p.id),twoWay:!!p.twoWay,source:nba.source.endpoint}))};
});
write('data/five/depth.json',{note:'Original 2026-12-13 archived NBA snapshot. First ten active player rows kept verbatim. Ratings are existing game estimates.',asOf:nba.asOfDate,teams:extras});
console.log('Eleven slots',legends.reduce((a,t)=>a+t.players.length,0),'NBA supplemental players',extras.reduce((a,t)=>a+t.players.length,0));
