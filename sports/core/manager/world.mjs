// Deterministic league-wide movement of AI roster slots. The original dated roster stays untouched.
// All moves after the opening season are fictional, seeded and position-compatible.
import { makeRng } from '../rng.mjs';
import { rosterAt, seedOf } from '../career/league.mjs';
import { participants } from './schedule.mjs';
import { legacyFiveStockPack } from '../five/star-ratings-migration.mjs';
const depthCache=new WeakMap(),worldCache=new WeakMap();
export function depthPack(pack){
  if(depthCache.has(pack))return depthCache.get(pack);let out=null;
  if(pack.id==='five'&&pack.exhibition?.teams?.length>=pack.teams.length){const teams=pack.teams.map((t,i)=>{const x=pack.exhibition.teams[i];return x?.id===t.id&&x.players?.length>=15&&JSON.stringify(x.players.slice(0,t.players.length))===JSON.stringify(t.players)?{...t,players:x.players.slice(0,15)}:null;});if(teams.every(Boolean))out={...pack,teams};}
  depthCache.set(pack,out);return out;
}
export const rosterPack=(m,pack)=>m.depth?depthPack(pack)||pack:pack;
/** Returns source slots as a permutation, so no AI athlete occurs for two clubs after trading. */
export function worldAt(m,pack){
  // Earlier transfers are a pure seeded function of the original stock OVR. Keep
  // that eligibility seed unchanged for Five so old saves do not silently
  // retroactively move known players. Apply corrected ability to allocated slots.
  const base=rosterPack(m,pack),tradeBase=rosterPack(m,legacyFiveStockPack(pack)),cache=worldCache.get(pack)||new Map();worldCache.set(pack,cache);
  const key=[m.seed,m.team,m.calendar||'virtual',m.depth?1:0,m.worldStart??999,m.year].join(':');if(cache.has(key))return cache.get(key);
  const active=participants(pack,m.calendar),teams=active.filter(t=>t!==m.team),map=base.teams.map((t,i)=>t.players.map((_,j)=>[i,j])),moves=[];
  const start=m.worldStart??m.year+1;
  for(let year=start;year<=m.year;year++){
    const rng=makeRng(seedOf(m.seed,year,m.team,993)),raw=tradeBase.teams.map((_,i)=>rosterAt(i,year,m.seed,tradeBase)),used=new Set(),tries=teams.length*6,target=pack.id==='five'?12:18;
    let trades=0;
    for(let k=0;k<tries&&trades<target;k++){
      const a=teams[Math.floor(rng.next()*teams.length)],b=teams[Math.floor(rng.next()*teams.length)];if(a===b)continue;
      const j=Math.floor(rng.next()*map[a].length),s=map[a][j],p=raw[s[0]][s[1]],choices=map[b].map((t,i)=>[t,i,raw[t[0]][t[1]]]).filter(([t,i,q])=>!used.has(q.id)&&q.pos===p.pos&&Math.abs(q.ovr-p.ovr)<=12&&Math.abs(q.age-p.age)<=10);
      if(used.has(p.id)||!choices.length)continue;const [t,i,q]=choices[Math.floor(rng.next()*choices.length)];
      map[a][j]=t;map[b][i]=s;used.add(p.id);used.add(q.id);trades++;
      if(year===m.year){moves.push({id:p.id,name:p.name,from:a,to:b,year,kind:pack.id==='five'?'trade':'transfer'},{id:q.id,name:q.name,from:b,to:a,year,kind:pack.id==='five'?'trade':'transfer'});}
    }
  }
  const raw=base.teams.map((_,i)=>rosterAt(i,m.year,m.seed,base)),rosters=map.map(list=>list.map(([i,j])=>raw[i][j]));const result={rosters,moves};if(cache.size>80)cache.clear();cache.set(key,result);return result;
}
export function managerWorldMoves(m,pack){const removed=new Set([...m.departed,...m.roster.map(p=>p.id)]);return worldAt(m,pack).moves.filter(x=>!removed.has(x.id));}
