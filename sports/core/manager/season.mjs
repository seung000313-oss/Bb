// Offline manager simulation. Every action returns a new state or the previous reference for invalid input.
import { makeRng } from '../rng.mjs';
import { clamp, overall, round1, keeperOverall } from '../career/player.mjs';
import { keeperRatings } from '../eleven/keeper.mjs';
import { rosterAt, seedOf } from '../career/league.mjs';
import { payFor } from '../career/deals.mjs';
import { fixturesOf, calendarEligible, participants } from './schedule.mjs';
import { depthPack,rosterPack,worldAt,managerWorldMoves } from './world.mjs';
import { hasCalibratedFiveRatings,legacyFiveStockPack } from '../five/star-ratings-migration.mjs';
export { managerWorldMoves } from './world.mjs';
import {footballCupStart,footballCupNext,footballCupFixture,footballCupLabel,footballRows,logFootballCup} from './football-cups.mjs';
import {newNbaCup,cupCalendar,cupStandings,logCup} from './nba-cup.mjs';
import {nbaPostStart,nbaPostNext,seriesTarget,seriesFixture,nbaStageLabel} from './postseason.mjs';
import * as FiveGame from '../five/game.mjs';
import * as ElevenGame from '../eleven/game.mjs';
export const MANAGER_VERSION=1;
const R=n=>Math.round(n*100)/100;
const policy={style:['balanced','attack','defense'],tempo:['normal','fast','slow'],rotation:['normal','deep','short']};
const fivePolicy={offense:['adaptive','five-out','four-out'],defense:['man','zone-23','zone-32']};
const policyFor=pack=>pack.id==='five'?{...policy,...fivePolicy}:policy;
const baseTactic=()=>({style:'balanced',tempo:'normal',rotation:'normal'});
const positions=pack=>pack.id==='five'?['PG','SG','SF','PF','C']:['GK','FB','CB','CB','FB','CM','CM','CM','WG','ST','WG'];
const minRoster=pack=>positions(pack).length;
const rosterCap=pack=>pack.id==='five'?15:25;
const maxYears=30;
const sorted=(a,b)=>b.ovr-a.ovr||a.id.localeCompare(b.id);
const byId=(m,id)=>m.roster.find(p=>p.id===id);
const cleanLabel=s=>String(s).replace(/[<>\u0000-\u001f\u007f]/g,'').slice(0,60)||'선수';
const pay=(p,pack)=>payFor(p.ovr,pack);
export const GK_TRAINING=['gk','gk-reflex','gk-catch','gk-clear','gk-buildUp'];
const player=(p,pack,year,seed)=>({...p,name:cleanLabel(p.name),st:Object.fromEntries(pack.sport.stats.map(s=>[s.id, R(p.st[s.id])])),...(pack.id==='eleven'&&p.pos==='GK'?{gk:keeperRatings(p.st,p.gk)}:{}),ovr:R(overall(p.st,p.pos,pack,p.gk)),energy:100,injury:0,years:1+(seedOf(seed,year,p.no||0,p.age)%4),pay:pay(p,pack),pot:R(clamp(p.ovr+Math.max(0,25-p.age)*1.3+4,35,99)),training:null,stats:Object.fromEntries(pack.lineLabels.map(([k])=>[k,0])),minutes:0,gp:0});
function youth(m,pack,rng,slot,pos) {
  const cfg=pack.sport.positions.find(p=>p.id===pos)||pack.sport.positions[slot%pack.sport.positions.length];
  const level=rng.range(54,72), st=Object.fromEntries(pack.sport.stats.map(({id})=>[id,R(clamp(level+(cfg.w[id]*pack.sport.stats.length-1)*5+rng.normal(0,5),35,88))]));
  const names=pack.names, name=`${names.first[Math.floor(rng.next()*names.first.length)]} ${names.last[Math.floor(rng.next()*names.last.length)]}`;
  return player({id:`y-${m.team}-${m.year}-${slot}`,name,pos:cfg.id,age:19,h:Math.round(cfg.height+rng.normal(0,3)),st,ovr:overall(st,cfg.id,pack),rookie:true,no:slot+1},pack,m.year,m.seed);
}
const AI_CACHE=new WeakMap();
function aiRoster(m,team,pack){
  let cache=AI_CACHE.get(pack);if(!cache){cache=new Map();AI_CACHE.set(pack,cache);}
  const key=`${pack.id}:${m.seed}:${m.year}:${m.team}:${m.calendar||'virtual'}:${m.depth?1:0}:${m.worldStart??999}:${team}`;
  let list=cache.get(key); if(!list){list=worldAt(m,pack).rosters[team]; if(cache.size>1000)cache.clear();cache.set(key,list);}
  const removed=new Set(m.departed); for(const p of m.roster)removed.add(p.id);
  const free=list.filter(p=>!removed.has(p.id)), missing=list.filter(p=>removed.has(p.id));
  // Recruit a generated youth at EACH transferred player's position; never recreate the sold identity.
  for(let i=0;i<missing.length;i++){
    const [origin,slot]=missing[i].id.split('-').map(Number),j=origin*32+slot,pos=missing[i].pos;
    const p=youth({...m,team},pack,makeRng(seedOf(m.seed,m.year,team,j,119)),j,pos);p.id=`a-${team}-${m.year}-${j}`;p.no=1+j%55;free.push(p);
  }
  return free;
}
function news(m,text){m.news.unshift({year:m.year,round:m.round,text:String(text).slice(0,160)});m.news=m.news.slice(0,40);}
/** Global five-player assignment, rather than selecting the most famous
 * player for the first slot. Keep the old greedy resolver solely for earlier
 * live fixture reconstruction, so stored row indices remain stable. */
function balancedFiveLine(roster,pack){
 const roles=positions(pack),n=roles.length,players=[...roster].sort((a,b)=>a.id.localeCompare(b.id));
 if(players.length<n)throw Error('부족한 선발');
 const dp=new Array(1<<n).fill(null);dp[0]={score:0,line:Array(n).fill(null)};
 for(const p of players){
  const fit=roles.map((role,i)=>{
   const distance=Math.abs(roles.indexOf(p.pos)-i),roleOvr=p.st?overall(p.st,role,pack):p.ovr;
   const score=roleOvr*(.8+.002*(p.energy??100))-(p.injury>0?70:0);
   return score-(distance===0?0:14+distance*8);
  });
  // Descending masks: one player may fill exactly one of the unfilled slots.
  for(let mask=(1<<n)-2;mask>=0;mask--){
   const from=dp[mask];if(!from)continue;
   for(let i=0;i<n;i++)if(!(mask&(1<<i))){
    const to=mask|(1<<i),score=from.score+fit[i];
    if(!dp[to]||score>dp[to].score+1e-8){const line=[...from.line];line[i]=p.id;dp[to]={score,line};}
   }
  }
 }
 return dp[(1<<n)-1].line;
}
export function bestLine(roster,pack){
  if(pack.id==='five'&&hasCalibratedFiveRatings(pack))return balancedFiveLine(roster,pack);
  const used=new Set(), out=[];
  for(const pos of positions(pack)){
    const candidates=roster.filter(p=>!used.has(p.id)&&(pack.id!=='eleven'||(p.pos==='GK')===(pos==='GK'))).sort((a,b)=>effective(b,pos)-effective(a,pos));
    const p=candidates[0]; if(!p)throw Error('부족한 선발');out.push(p.id);used.add(p.id);
  }
  return out;
}
const effective=(p,pos)=>(pos==='GK'&&p.pos==='GK'?keeperOverall(p.st,p.gk):p.ovr)*(.8+.002*(p.energy??100))-(p.injury>0?70:0)-(p.pos===pos?0:8);
function emptyTable(pack){return pack.teams.map((_,i)=>({i,w:0,d:0,l:0,pf:0,pa:0,points:0}));}
export function newManager(seed,team,pack,options={}){
  if(!Number.isInteger(team)||!pack.teams[team])return null;
  const m={v:1,sport:pack.id,seed:seed>>>0,rng:seed>>>0,team,year:0,round:0,phase:'season',budget:pack.id==='five'?180:120,roster:[],outgoing:[],lineup:[],tactic:baseTactic(),table:emptyTable(pack),stats:{},postStats:{},finalStats:{},history:[],news:[],results:[],departed:[],awards:[],champion:null,post:null,record:{w:0,d:0,l:0},serial:0,worldStart:1,leagueCareer:[]};
  if(options.competitions!==false&&pack.id==='five'||options.competitions===true&&pack.id==='eleven')m.competitionV=1;
  if(options.calendar==='official'&&calendarEligible(pack,team))m.calendar='official';
  if(options.competitions===true&&m.competitionV&&pack.id==='five'&&pack.teams.length===30)m.nbaCup=newNbaCup(pack,m.year);
  if(m.calendar==='official'&&depthPack(pack))m.depth=true;
  m.roster=rosterAt(team,0,m.seed,rosterPack(m,pack)).map(p=>player(p,pack,0,m.seed)); m.lineup=bestLine(m.roster,pack);news(m,'감독 계약을 맺고 선수단을 인수했습니다.');return m;
}
export function managerSchedule(m,pack){return cupCalendar(m.nbaCup,fixturesOf(pack,m.year,m.calendar),pack,m.calendar==='official'&&m.year===0);}
const cupLabel={group:'NBA 컵 조별리그',quarter:'NBA 컵 8강',semi:'NBA 컵 준결승',final:'NBA 컵 결승',placement1:'NBA 컵 편성 경기',placement2:'NBA 컵 편성 경기'};
const fixtureMeta=(f)=>({date:f[2],source:f[3]||'generated',neutral:f[4],cupStage:f[5],competition:f[5]&&!f[5].startsWith('placement')?'nba-cup':'regular',label:cupLabel[f[5]]||'정규 시즌'});
export function managerFixture(m,pack){ const rounds=managerSchedule(m,pack); if(m.phase==='post'&&m.post?.pairs?.length){const need=pack.id==='five'?seriesTarget(m.post):1,p=m.post.pairs.find(p=>(p[0]===m.team||p[1]===m.team)&&p[2]<need&&p[3]<need); return p?{round:m.round,...(pack.id==='five'?seriesFixture(m.post,p):m.post.format==='football-cups'?footballCupFixture(m.post,p):{home:p[0],away:p[1],post:true,competition:'league-cup',label:'컵 대회'})}:null;} for(let i=m.round;i<rounds.length;i++){if(!rounds[i])return null;const f=rounds[i].find(([a,b])=>a===m.team||b===m.team);if(f){const meta=fixtureMeta(f);return{round:i+1,home:f[0],away:f[1],...(f[2]?{date:f[2]}:{}),source:meta.source,competition:meta.competition,label:meta.label,...(f[4]?{neutral:true}:{}),...(f[5]?{cupStage:f[5]}:{}),...(f[5]==='final'?{post:true}:{})};}} return null; }
// An actual playable fixture is detached from the ordinary match save. The token guards against stale or duplicate completion.
function stateToken(m,fixture){const str=JSON.stringify([m.seed,m.rng,m.year,m.round,m.phase,m.post?.format?[m.post.format,m.post.kind??null,m.post.stage,m.post.pairs,m.post.seeds,m.post.qualified,m.post.archive?.map(a=>[a.stage,a.pairs,a.label??null])]:m.post,m.serial,m.attempt||0,m.tactic,m.lineup,m.roster.map(p=>[p.id,p.st,p.injury,p.energy]),fixture]);let h=2166136261;for(let i=0;i<str.length;i++)h=Math.imul(h^str.charCodeAt(i),16777619);return (h>>>0).toString(16);}
function baseMatchContext(m,pack,live=m.live){
  if(live&&pack.id==='five'&&live.ratingSet!==1)pack=legacyFiveStockPack(pack);
  const fixture=managerFixture(m,pack);if(!fixture||m.phase==='summary')return null;
  const opponent=fixture.home===m.team?fixture.away:fixture.home,sport=pack.id,G=sport==='five'?FiveGame:ElevenGame;
  function lineupRoster(roster,selected){const health=roster.filter(p=>!p.injury);if(health.length<minRoster(pack)||(sport==='eleven'&&!health.some(p=>p.pos==='GK')))return null;const line=selected.every(id=>health.some(p=>p.id===id))?selected:bestLine(health,pack);return [...line.map(id=>health.find(p=>p.id===id)),...health.filter(p=>!line.includes(p.id))];}
  const opp=aiRoster(m,opponent,pack),ours=lineupRoster(m.roster,m.lineup),theirs=lineupRoster(opp,bestLine(opp,pack));if(!ours||!theirs)return null;
  const rosters=[ours,theirs],teams=[...pack.teams],keys=pack.sport.stats.map(s=>s.id);
  const convert=(p,t)=>[p.name,pack.sport.positions.findIndex(x=>x.id===p.pos),p.age,p.h,...keys.map(k=>R(clamp(p.st[k]*(t===0?.86+.0014*p.energy:1),25,99))),p.no];
  for(const [i,t] of [m.team,opponent].entries())teams[t]={...teams[t],players:rosters[i].map(p=>convert(p,i)),identities:rosters[i].map(p=>{const parts=p.id.split('-').map(Number),identity=parts.length===3&&parts[2]===0?pack.teams[parts[0]]?.identities?.[parts[1]]:null;return{id:p.id,...(identity?.skill?{skill:identity.skill}:{}),...(p.pos==='GK'?{gk:keeperRatings(p.st,p.gk)}:{})};})};
  const dynamic={...pack,teams,managerTactic:{...m.tactic}};dynamic.match={clean:g=>G.cleanGame(g,dynamic)};
  const line=positions(pack).map((_,i)=>i),seed=seedOf(m.seed,m.year,m.round,m.rng),len=sport==='five'?(pack.sport.match.lengths.includes(12)?12:Math.max(...pack.sport.match.lengths)):3;
  const game=G.newGame({us:m.team,them:opponent,level:'normal',len,seed,cup:!!fixture.post&&!fixture.drawAllowed,line},dynamic);game.line=[line,[...line]];if(sport==='five')game.energy[0]=ours.map(p=>R(clamp(p.energy/100,0,1)));
  return {pack:dynamic,game,initialGame:game,expected:{year:m.year,round:fixture.round,opponent,token:stateToken(m,fixture)},fixture,rosters};
}
function expectedMatches(expected,want){return expected&&want&&Object.keys(want).every(k=>expected[k]===want[k]);}
const tacticOf=(v,pack)=>v&&Object.keys(policy).every(k=>policy[k].includes(v[k]))&&Object.keys(policyFor(pack)).every(k=>v[k]===undefined||policyFor(pack)[k].includes(v[k]))?Object.fromEntries(Object.keys(policyFor(pack)).filter(k=>v[k]!==undefined).map(k=>[k,v[k]])):null;
function validMatchGame(raw,ctx,pack){const G=pack.id==='five'?FiveGame:ElevenGame;let g;try{g=G.cleanGame(raw,ctx.pack);}catch{return null;}if(g.us!==ctx.initialGame.us||g.them!==ctx.initialGame.them||g.seed!==ctx.initialGame.seed||g.len!==ctx.initialGame.len||g.cup!==ctx.initialGame.cup||g.level!==ctx.initialGame.level)return null;
  const score=G.scoreOf(g),total=[0,0];if(!score.every(v=>Number.isInteger(v)&&v>=0&&v<=999))return null;for(const [id,v] of Object.entries(g.pl))total[Number(id[0])]+=v[0];if(total.some((v,i)=>v!==score[i]))return null;
  return g;}
function canAdvance(prior,g,pack){if(!prior)return true;if(g.turn<prior.turn||g.part<prior.part||(g.part===prior.part&&g.left>prior.left+.001))return false;const G=pack.id==='five'?FiveGame:ElevenGame,a=G.scoreOf(prior),b=G.scoreOf(g);if(a.some((v,i)=>b[i]<v))return false;
  for(const [k,row] of Object.entries(prior.pl))if(row.some((v,i)=>(g.pl[k]?.[i]||0)<v))return false;
  if(pack.id==='eleven'){if(prior.pens?.some((p,i)=>!g.pens?.[i]||p[0]!==g.pens[i][0]||p[1]!==g.pens[i][1]))return false;for(let t=0;t<2;t++){if(prior.subs?.[t]?.some((p,i)=>JSON.stringify(p)!==JSON.stringify(g.subs?.[t]?.[i])))return false;for(const [id,d] of Object.entries(prior.discipline?.[t]||{})){const q=g.discipline?.[t]?.[id];if(!q||(q.yellow||0)<(d.yellow||0)||d.dismissed&&!q.dismissed)return false;}}}
  for(const [id,min] of Object.entries(prior.minutes||{}))if((g.minutes?.[id]||0)<min)return false;
  if(prior.phase==='over'&&g.phase!=='over')return false;
  if(g.turn===prior.turn&&g.part===prior.part&&g.left===prior.left&&JSON.stringify(prior.line)!==JSON.stringify(g.line)&&g.phase!=='play')return false;
  return true;}
const defaultSubs=()=>({used:0,windows:0,out:[],lastTurn:-1});
function cleanSubs(raw,ctx,pack){const s=raw??defaultSubs(),max=ctx.rosters[0].length;if(!s||!Number.isInteger(s.used)||s.used<0||s.used>5||!Number.isInteger(s.windows)||s.windows<0||s.windows>3||!Array.isArray(s.out)||s.out.length!==s.used||new Set(s.out).size!==s.out.length||s.out.some(i=>!Number.isInteger(i)||i<0||i>=max)||!Number.isInteger(s.lastTurn)||s.lastTurn<-1||s.lastTurn>5000)return null;if(pack.id==='five'&&(s.used||s.windows||s.out.length))return null;return {used:s.used,windows:s.windows,out:[...s.out],lastTurn:s.lastTurn};}
/** Validate persisted manager match against reconstructable fixture and roster snapshot. */
export function cleanManagerLive(m,raw,pack){
  if(!raw||(raw.ratingSet!==undefined&&(pack.id!=='five'||raw.ratingSet!==1)))return null;
  const ctx=baseMatchContext(m,pack,raw);if(!ctx||!expectedMatches(raw.expected,ctx.expected))return null;const game=validMatchGame(raw.game,ctx,pack),tactic=tacticOf(raw.tactic,pack),subs=cleanSubs(raw.subs,ctx,pack);if(!game||!tactic||!subs||!canAdvance(ctx.initialGame,game,pack))return null;
  if(pack.id==='eleven'&&(subs.out.some(i=>game.line[0].includes(i))||(game.subs?.[0]||[]).length!==subs.used||JSON.stringify((game.subs?.[0]||[]).map(s=>s.out))!==JSON.stringify(subs.out)||(game.subWindows?.[0]||0)!==subs.windows||(game.lastSubTurn?.[0]??-1)!==subs.lastTurn))return null;
  return {expected:ctx.expected,game,tactic,subs,...(raw.ratingSet===1?{ratingSet:1}:{})};
}
export function managerMatchContext(m,pack){
  const ctx=baseMatchContext(m,pack);if(!ctx||!m.live)return ctx;
  const live=cleanManagerLive(m,m.live,pack);if(!live)return null;ctx.game=live.game;ctx.pack.managerTactic={...live.tactic};return {...ctx,live:true,tactic:live.tactic,subs:live.subs};
}
export const managerLiveContext=managerMatchContext;
function completedGame(m,a,pack){
  const ctx=managerMatchContext(m,pack);if(!ctx||!expectedMatches(a.expected,ctx.expected))return null;const G=pack.id==='five'?FiveGame:ElevenGame,g=validMatchGame(a.game,ctx,pack);if(!g||!canAdvance(ctx.game,g,pack))return null;
  if(g.phase!=='over'||g.left!==0||g.turn<=0||(g.abandoned==null&&g.part<(pack.id==='five'?3:1)))return null;
  const score=G.scoreOf(g),win=G.winnerOf(g);if((pack.id==='five'||g.cup)&&win<0)return null;
  return {ctx,g,score,win};
}

export function managerTable(m,pack){return m.table.filter(r=>participants(pack,m.calendar).includes(r.i)).sort((a,b)=>pack.id==='five'?b.w-a.w||(b.pf-b.pa)-(a.pf-a.pa)||a.i-b.i:b.points-a.points||(b.pf-b.pa)-(a.pf-a.pa)||b.pf-a.pf||a.i-b.i);}
export function managerSquad(m,pack){return [...m.roster].sort(sorted).map(p=>({...p,...(p.pos==='GK'?{gk:keeperRatings(p.st,p.gk),ovr:R(keeperOverall(p.st,p.gk))}:{}),starter:m.lineup.includes(p.id)}));}
const rowOf=(m,team)=>({id:m.id,name:m.name,team,pos:m.pos,age:m.age,gp:m.gp,minutes:m.minutes,stats:{...m.stats}});
export function managerLeaders(m,pack,key=pack.lineLabels[0][0],stage='regular'){
  const ids=pack.lineLabels.map(([k])=>k);if(!ids.includes(key))key=ids[0];const list=[],table=stage==='playin'?m.playinStats||{}:stage==='nba-cup'?m.cupStats||{}:stage==='champions'?m.championsStats||{}:stage==='league-cup'&&m.footballCups?m.leagueCupStats||{}:stage==='post'||stage==='playoff'||stage==='league-cup'?m.postStats||{}:stage==='final'?m.finalStats||{}:m.stats;
  for(const t of participants(pack,m.calendar)){
    const roster=t===m.team?[...m.roster,...(m.outgoing||[])]:aiRoster(m,t,pack);
    for(const p of roster){const stat=table[p.id]; if(stat?.[0])list.push({id:p.id,name:p.name,team:t,pos:p.pos,gp:stat[0],minutes:stat[1],stats:Object.fromEntries(ids.map((k,i)=>[k,stat[i+2]])),rookie:!!p.rookie,st:p.st,...(p.pos==='GK'?{gk:keeperRatings(p.st,p.gk)}:{}),value:stat[ids.indexOf(key)+2],avg:R(stat[ids.indexOf(key)+2]/stat[0])});}
  }
  return list.sort((a,b)=>b.value-a.value||b.gp-a.gp||a.id.localeCompare(b.id));
}
// Completed seasons plus current regular-season totals, keyed by stable roster identity.
export function managerCareerTotals(m,pack){
  const by=new Map();const merge=(p,year)=>{const key=p.id??`${p.team}:${p.name}:${p.pos}`,a=by.get(key)||{id:key,name:p.name,pos:p.pos,gp:0,minutes:0,stats:Object.fromEntries(pack.lineLabels.map(([k])=>[k,0])),seasons:0,first:year,last:year};a.gp+=p.gp;a.minutes=R(a.minutes+p.minutes);for(const k of Object.keys(a.stats))a.stats[k]+=p.stats[k]||0;a.seasons++;a.last=year;by.set(key,a);};
  for(const h of m.history)for(const p of h.players)merge(p,h.year);
  if(m.phase!=='summary')for(const p of [...m.roster,...(m.outgoing||[])])if(p.gp>0)merge(p,m.year);
  return [...by.values()].sort((a,b)=>b.stats[pack.lineLabels[0][0]]-a.stats[pack.lineLabels[0][0]]||a.id.localeCompare(b.id));
}
function seasonIdentityMap(m,pack){const map=new Map();for(const t of participants(pack,m.calendar)){const roster=t===m.team?[...m.roster,...(m.outgoing||[])]:aiRoster(m,t,pack);for(const p of roster)map.set(p.id,{...p,team:t});}return map;}
function accumulatedLeague(m,pack,includeCurrent){const key=pack.lineLabels.map(([k])=>k),width=key.length,by=new Map((m.leagueCareer||[]).map(r=>[r[0],[...r]]));if(includeCurrent){const identities=seasonIdentityMap(m,pack);for(const [id,v] of Object.entries(m.stats)){if(!v[0])continue;const p=identities.get(id);if(!p)continue;const a=by.get(id)||[id,p.name,p.pos,m.year,m.year,p.team,0,0,0,...Array(width).fill(0)];a[4]=m.year;a[5]=p.team;a[6]++;a[7]+=v[0];a[8]=R(a[8]+v[1]);for(let j=0;j<width;j++)a[9+j]+=v[j+2];by.set(id,a);}}return [...by.values()].sort((a,b)=>a[0].localeCompare(b[0]));}
const competitionStats=(m,id)=>({playin:m.playinStats,playoff:m.postStats,'nba-cup':m.cupStats,'league-cup':m.leagueCupStats||(!m.competitionV?m.postStats:null),champions:m.championsStats})[id]||{};
const competitionIds=m=>m.sport==='five'?['playin','playoff','nba-cup']:['league-cup','champions'];
function accumulatedCompetition(m,pack,id,includeCurrent){const width=pack.lineLabels.length,by=new Map((m.competitionCareer?.[id]||[]).map(r=>[r[0],[...r]]));if(includeCurrent){for(const [pid,v] of Object.entries(competitionStats(m,id))){if(!v[0])continue;const a=by.get(pid)||[pid,m.year,m.year,0,0,0,...Array(width).fill(0)];a[2]=m.year;a[3]++;a[4]+=v[0];a[5]=R(a[5]+v[1]);for(let j=0;j<width;j++)a[j+6]+=v[j+2];by.set(pid,a);}}return [...by.values()].sort((a,b)=>a[0].localeCompare(b[0]));}
export function managerLeagueCareer(m,pack,key=pack.lineLabels[0][0],competition='regular'){const list=pack.lineLabels.map(([k])=>k),k=list.indexOf(key),idx=k<0?0:k;if(competition!=='regular'){const regular=new Map(accumulatedLeague(m,pack,m.phase!=='summary').map(a=>[a[0],a])),current=seasonIdentityMap(m,pack),extra=new Map((m.competitionIdentity||[]).map(r=>[r[0],r]));return accumulatedCompetition(m,pack,competition,m.phase!=='summary').map(a=>{const r=regular.get(a[0]),p=current.get(a[0]),e=extra.get(a[0]);return {id:a[0],name:r?.[1]||e?.[1]||p?.name||a[0],pos:r?.[2]||e?.[2]||p?.pos||'',first:a[1],last:a[2],team:r?.[5]??e?.[3]??p?.team??m.team,seasons:a[3],gp:a[4],minutes:a[5],stats:Object.fromEntries(list.map((id,i)=>[id,a[6+i]]))};}).sort((a,b)=>b.stats[list[idx]]-a.stats[list[idx]]||a.id.localeCompare(b.id));}
return accumulatedLeague(m,pack,m.phase!=='summary').map(a=>({id:a[0],name:a[1],pos:a[2],first:a[3],last:a[4],team:a[5],seasons:a[6],gp:a[7],minutes:a[8],stats:Object.fromEntries(list.map((id,i)=>[id,a[9+i]]))})).sort((a,b)=>b.stats[list[idx]]-a.stats[list[idx]]||a.id.localeCompare(b.id));}
export function managerMarket(m,pack){
  const all=[];for(const t of participants(pack,m.calendar))if(t!==m.team)for(const p of aiRoster(m,t,pack))if(!m.departed.includes(p.id)&&!p.id.startsWith('a-')){ const fee=R(Math.max(.5,(p.ovr-47)**2/35*(p.age<26?1.25:p.age>31?.66:1)));all.push({id:p.id,name:p.name,pos:p.pos,age:p.age,ovr:R(p.ovr),...(p.pos==='GK'?{gk:keeperRatings(p.st,p.gk)}:{}),fee,pay:pay(p,pack),team:t}); }
  return all.sort((a,b)=>a.fee-b.fee||a.name.localeCompare(b.name));
}
// Draft/academy catalogue is deterministic. Real names are kept separate; these are explicitly generated prospects.
export function managerYouth(m,pack){
  if(m.phase!=='summary'||m.year>=maxYears-1)return[];const limit=pack.id==='five'?2:3,count=m.serial||0;if(count>=limit)return[];
  const c=pack.id==='five'?60:18, rng=makeRng(seedOf(m.seed,m.year,m.team,715)), year=m.year+1;
  const generated=Array.from({length:c},(_,i)=>youth({...m,year},pack,rng,20+i,pack.sport.positions[i%pack.sport.positions.length].id)).sort(sorted);
  const rank=managerTable(m,pack).findIndex(r=>r.i===m.team), pick=pack.id==='five'?Math.max(0,pack.teams.length-1-rank+count*30):count*4;
  const used=new Set(m.roster.map(p=>p.id));return generated.slice(pick,pick+Math.min(8,c-pick)).filter(p=>!used.has(p.id)&&!m.departed.includes(p.id)).map(p=>({...p,fee:R(p.pay*.25),pick:pack.id==='five'?pick+1:null}));
}
function power(roster,ids,pack,tactic){const line=ids.map(id=>roster.find(p=>p.id===id)).filter(Boolean);const pos=positions(pack);const mean=line.reduce((s,p,i)=>s+effective(p,pos[i]),0)/Math.max(1,line.length);return mean+(tactic.style==='attack'?.6:tactic.style==='defense'?.3:0);}
function scoreOf(a,b,home,pack,ta,tb,rng,post){
  const attack=t=>t.style==='attack'?1.1:t.style==='defense'?.92:1,pace=t=>t.tempo==='fast'?1.08:t.tempo==='slow'?.94:1;
  const n=pack.id==='five'; let x,y;
  if(n){const m=108+(a+b-150)*.22, rate=(pace(ta)+pace(tb))/2; x=Math.max(60,Math.round(rng.normal(m*rate*attack(ta)/Math.sqrt(attack(tb))+(a-b)*.75+home,10))); y=Math.max(60,Math.round(rng.normal(m*rate*attack(tb)/Math.sqrt(attack(ta))-(a-b)*.75,10)));if(x===y)rng.chance(.5)?x+=rng.range(1,10)|0:y+=rng.range(1,10)|0;}
  else{const poisson=mu=>{let k=0,v=1;do{k++;v*=rng.next();}while(v>Math.exp(-mu)&&k<20);return k-1;};x=poisson(clamp(1.38*Math.exp((a-b)/22)*attack(ta)*pace(ta)+home*.12,.25,5));y=poisson(clamp(1.38*Math.exp((b-a)/22)*attack(tb)*pace(tb),.25,5));if(post&&x===y)rng.chance(clamp(.5+(a-b)*.012,.25,.75))?x++:y++;}
  return [x,y];
}
function playing(roster,requested,pack,tactic){
  const available=roster.filter(p=>!p.injury); let chosen=requested.map(id=>available.find(p=>p.id===id)).filter(Boolean);const pos=positions(pack);
  // Preserve intended positions where players are healthy; emergency fallback never knowingly uses duplicate players.
  const replacement=()=>bestLine(roster,pack); if(chosen.length!==pos.length)chosen=replacement().map(id=>roster.find(p=>p.id===id));
  const bench=available.filter(p=>!chosen.includes(p)&&(pack.id==='five'||p.pos!=='GK')).sort(sorted);
  const useBench=pack.id==='five'?(tactic.rotation==='deep'?5:tactic.rotation==='short'?2:4):(tactic.rotation==='deep'?5:tactic.rotation==='short'?2:3);
  const total=pack.id==='five'?240:990, reserve=pack.id==='five'?(tactic.rotation==='deep'?100:tactic.rotation==='short'?38:75):(tactic.rotation==='deep'?110:tactic.rotation==='short'?34:70);
  const subs=bench.slice(0,useBench), valid=chosen.filter(p=>!p.injury), b= Math.min(reserve,subs.length*(pack.id==='five'?30:45)); const m=Math.min(total-b,valid.length*(pack.id==='five'?48:90));
  const field=valid.filter(p=>pack.id==='five'||p.pos!=='GK'),keepers=valid.filter(p=>pack.id==='eleven'&&p.pos==='GK'),fieldMinutes=Math.min(m-keepers.length*90,field.length*(pack.id==='five'?48:90));
  return [...keepers.map(p=>({p,min:90})),...field.map((p,i)=>({p,min:Math.floor(fieldMinutes/field.length)+(i<fieldMinutes%field.length?1:0)})),...subs.map((p,i)=>({p,min:Math.floor(b/subs.length)+(i<b%subs.length?1:0)}))];
}
function distribute(total,weights,rng){const out=Array(weights.length).fill(0);let sum=weights.reduce((a,b)=>a+b,0);for(let i=0;i<total&&sum>0;i++){let x=rng.next()*sum,j=0;while(j<weights.length-1&&(x-=weights[j])>0)j++;out[j]++;}return out;}
function addBox(table,id,min,stats){const arr=table[id]||Array(stats.length+2).fill(0);arr[0]++;arr[1]=R(arr[1]+min);stats.forEach((v,i)=>arr[i+2]+=v);table[id]=arr;}
function gameStats(m,roster,ids,team,score,pack,tactic,rng,post,meta){
  const playingNow=playing(roster,ids,pack,tactic),keys=pack.lineLabels.map(([k])=>k),primary=keys[0];
  const rows=playingNow.map(({p,min})=>({p,min,line:pack.line(p.st,p.ovr,min,p.h,p.pos)}));
  const shares=distribute(score,rows.map(({line})=>Math.max(.01,line[primary])),rng),assists=pack.id==='eleven'?distribute(Math.round(score*.78),rows.map(({line})=>Math.max(.01,line.assist)),rng):null;
  const cup=meta?.competition==='nba-cup',cupFinal=meta?.cupStage==='final';const playin=post&&m.post?.format==='nba-modern'&&m.post.stage<2,football=post&&m.post?.format==='football-cups',table=football?(m.post.kind==='league-cup'?(m.leagueCupStats??={}):(m.championsStats??={})):cupFinal?(m.cupStats??={}):playin?(m.playinStats??={}):post?(m.postStats??={}):m.stats,final=post&&!football&&!cupFinal&&!playin&&m.post?.pairs?.length===1?(m.finalStats??={}):null;
  rows.forEach(({p,min,line},i)=>{
    const values=keys.map((k,j)=>{const v=j===0?shares[i]:k==='assist'&&assists?assists[i]:Math.max(0,Math.round(rng.normal(line[k],Math.max(.25,Math.sqrt(line[k])*.55))));return pack.id==='five'&&k==='tpm'?Math.min(v,Math.floor(shares[i]/3)):pack.id==='eleven'&&k==='assist'?Math.min(v,score):v;});
    addBox(table,p.id,min,values);if(cup&&!cupFinal)addBox(m.cupStats??={},p.id,min,values);if(final)addBox(final,p.id,min,values);
    if(team===m.team){if(!post){p.gp++;p.minutes+=min;keys.forEach((k,j)=>p.stats[k]+=values[j]);}const stress=(min/(pack.id==='five'?48:90))*9*(m.tactic.tempo==='fast'?1.2:1);p.energy=R(clamp(p.energy-stress+4,0,100));if(rng.chance(.004+Math.max(0,60-p.energy)*.0007)){p.injury=1+Math.floor(rng.next()*7);news(m,`${p.name} 부상 · ${p.injury}경기 결장`);}if(!post&&p.age<=23&&p.ovr<p.pot&&rng.chance(.035+min*.0005)){const stat=pack.sport.stats[Math.floor(rng.next()*pack.sport.stats.length)].id;p.st[stat]=R(clamp(p.st[stat]+.35,20,99));p.ovr=R(overall(p.st,p.pos,pack,p.gk));}}
  });
}

function simulateFixture(m,a,b,pack,rng,post=false,meta=null){
  const ownA=a===m.team,ownB=b===m.team,ra=ownA?m.roster:aiRoster(m,a,pack),rb=ownB?m.roster:aiRoster(m,b,pack),la=ownA?m.lineup:bestLine(ra,pack),lb=ownB?m.lineup:bestLine(rb,pack),ta=ownA?m.tactic:baseTactic(),tb=ownB?m.tactic:baseTactic();
  const injured = ownA||ownB ? m.roster.filter(p=>p.injury>0) : [];
  if(ownA||ownB){for(const p of m.roster){p.energy=R(clamp(p.energy+(p.injury?9:3),0,100));}}
  const sel=(r,l)=>l.some(id=>r.find(p=>p.id===id)?.injury>0)?bestLine(r,pack):l;
  const [x,y]=scoreOf(power(ra,sel(ra,la),pack,ta),power(rb,sel(rb,lb),pack,tb),meta?.neutral?0:pack.id==='five'?3:1,pack,ta,tb,rng,post&&!meta?.drawAllowed);
  gameStats(m,ra,la,a,x,pack,ta,rng,post,meta);gameStats(m,rb,lb,b,y,pack,tb,rng,post,meta);for(const p of injured)p.injury--;
  applyResult(m,a,b,x,y,pack,post,false,null,meta);

  return x===y?-1:x>y?a:b;
}
function applyResult(m,a,b,x,y,pack,post,played=false,winner=null,meta=null){
  if(m.footballCups&&post&&m.post?.format==='football-cups')logFootballCup(m,a,b,x,y,winner!==null?winner:x===y?-1:x>y?a:b);
  if(m.nbaCup&&meta?.cupStage){logCup(m.nbaCup,a,b,x,y,meta.cupStage,meta.regulation);if(meta.cupStage==='final')news(m,pack.teams[m.nbaCup.champion].name+' NBA 컵 우승');}
  if(!post){const update=(t,f,g)=>{const row=m.table[t];row.pf+=f;row.pa+=g;if(winner!==null&&winner>=0)winner===t?row.w++:row.l++;else f>g?row.w++:f<g?row.l++:row.d++;row.points=pack.id==='five'?row.w:row.w*3+row.d;};update(a,x,y);update(b,y,x);}
  if(a===m.team||b===m.team){const ownA=a===m.team;m.results.push({round:m.round+1,home:a,away:b,score:[x,y],post,...(played?{played:true}:{}),...(winner!==null?{winner}: {}),...(meta?.date?{date:meta.date}:{}),...(meta?.source?{source:meta.source}:{}),...(meta?.neutral?{neutral:true}:{}),...(meta?.competition?{competition:meta.competition}:{}),...(meta?.label?{label:meta.label}:{}),...(meta?.game?{game:meta.game}:{}),...(meta?.cupStage?{cupStage:meta.cupStage}:{}),...(meta?.abandoned!==undefined?{abandoned:meta.abandoned}:{})});m.results=m.results.slice(-125);const f=ownA?x:y,g=ownA?y:x;
    if(winner!==null&&winner>=0)winner===m.team?m.record.w++:m.record.l++;else f>g?m.record.w++:f<g?m.record.l++:m.record.d++;m.budget=R(m.budget+(ownA?1.35:.55)+(f>g?.25:.1));}
}
function manualFixture(m,manual,pack,rng,post=false){
  const {ctx,g,score,win}=manual, {home:a,away:b}=ctx.fixture, ownHome=a===m.team, winner=win<0?-1:win===0?g.us:g.them;
  const keys=pack.lineLabels.map(([k])=>k),injured=m.roster.filter(p=>p.injury>0),nba=pack.id==='five';
  for(let t=0;t<2;t++){
    const measuredMinutes=g.minutes&&Object.keys(g.minutes).length>0;const ids=new Set([...(measuredMinutes?[]:ctx.initialGame.line[t]),...(measuredMinutes?[]:g.line[t]),...Object.keys(g.pl).filter(k=>Number(k[0])===t).map(k=>Number(k.slice(2))),...Object.keys(g.minutes||{}).filter(k=>Number(k[0])===t&&(g.minutes[k]||0)>0).map(k=>Number(k.slice(2)))]), selected=[...ids];
    // Existing match engine has no per-athlete time tracker. Count known participants and allocate an explicitly estimated amount of minutes.
    const total=nba?240+Math.max(0,g.part-3)*25:990, each=Math.floor(total/selected.length), extra=total-each*selected.length;
    for(const [i,slot] of selected.entries()){
      const p=ctx.rosters[t][slot], row=g.pl[`${t}-${slot}`]||[],measured=g.minutes?.[`${t}-${slot}`],min=measuredMinutes?R((Number.isFinite(measured)?measured:0)*(nba?12/g.len/60:1)):each+(i<extra?1:0);if(!p)continue;
      const stats=nba?[row[0]||0,row[1]||0,row[2]||0,row[3]||0,row[4]||0,row[7]||0]:[row[0]||0,row[1]||0,row[1]||0,row[3]||0]; // football key opportunities are confirmed assists only
      const cup=ctx.fixture.competition==='nba-cup',cupFinal=ctx.fixture.cupStage==='final';const playin=post&&m.post?.format==='nba-modern'&&m.post.stage<2,football=post&&m.post?.format==='football-cups',table=football?(m.post.kind==='league-cup'?(m.leagueCupStats??={}):(m.championsStats??={})):cupFinal?(m.cupStats??={}):playin?(m.playinStats??={}):post?(m.postStats??={}):m.stats;addBox(table,p.id,min,stats);if(cup&&!cupFinal)addBox(m.cupStats??={},p.id,min,stats);if(post&&!football&&!cupFinal&&!playin&&m.post?.pairs?.length===1)addBox(m.finalStats??={},p.id,min,stats);
      if(t===0){const own=byId(m,p.id);if(!own)continue;if(!post){own.gp++;own.minutes=R(own.minutes+min);keys.forEach((k,j)=>own.stats[k]+=stats[j]);}own.energy=R(clamp(nba?(g.energy[0][slot]??own.energy/100)*100:own.energy-min*.10+4,0,100));if(rng.chance(.004+Math.max(0,60-own.energy)*.0007)){own.injury=1+Math.floor(rng.next()*7);news(m,`${own.name} 부상 · ${own.injury}경기 결장`);}}
    }
  }
  for(const p of injured)p.injury--;const [x,y]=ownHome?score:[score[1],score[0]];
  const regulation=nba?g.quarters.slice(0,4).reduce((a,q)=>[a[0]+q[0],a[1]+q[1]],[0,0]):null;applyResult(m,a,b,x,y,pack,post,true,post||g.abandoned!=null?winner:null,{...ctx.fixture,...(regulation?{regulation:ownHome?regulation:[regulation[1],regulation[0]]}:{}),...(g.abandoned!=null?{abandoned:g.abandoned===0?g.us:g.them}:{})});return winner;
}
function beginPost(m,pack){
  const ranked=managerTable(m,pack);if(pack.id==='eleven'&&m.competitionV){const F=footballCupStart(m,ranked);if(F){m.footballCups=F.cups;m.post=F.post;m.phase='post';m.champion=ranked[0].i;news(m,footballCupLabel(m.post));return;}} if(pack.id==='five'&&m.competitionV){const modern=nbaPostStart(ranked,pack);if(modern){m.post=modern;m.phase='post';m.playinStats={};news(m,'플레이인 토너먼트 개막');return;}} const order=pack.id==='five'?[...ranked.filter(r=>pack.teams[r.i].east).slice(0,8).map(r=>r.i),...ranked.filter(r=>!pack.teams[r.i].east).slice(0,8).map(r=>r.i)]:ranked.slice(0,8).map(r=>r.i);
  const bracket=ids=>Array.from({length:ids.length/2},(_,i)=>[ids[i],ids[ids.length-1-i],0,0]);
  const pairs=pack.id==='five'?[...bracket(order.slice(0,8)),...bracket(order.slice(8))]:bracket(order);m.post={stage:0,pairs};m.phase='post';news(m,pack.id==='five'?'플레이오프 개막':'8강 컵 대회 개막');
}
function awards(m,pack){
  const lines=pack.lineLabels.map(([k,l])=>[k,l]),nba=pack.id==='five',games=nba?82:participants(pack,m.calendar).length*2-2;
  const all=managerLeaders(m,pack,lines[0][0]),eligible=all.filter(p=>p.gp>=Math.ceil(games*.65)),seasonAwards=nba?all.filter(p=>p.gp>=65):eligible;
  const lists=lines.map(([k,l])=>{const ranked=managerLeaders(m,pack,k).filter(p=>p.gp>=(nba?58:Math.ceil(games*.55)));if(nba)ranked.sort((a,b)=>b.avg-a.avg||b.value-a.value);return {label:l+'왕',top:ranked[0]};});
  const value=p=>pack.value(Object.fromEntries(lines.map(([k])=>[k,p.stats[k]/Math.max(1,p.gp)])));seasonAwards.sort((a,b)=>value(b)-value(a));if(seasonAwards[0])lists.push({label:'MVP',top:seasonAwards[0]});
  const byGuard=p=>p.pos==='GK'&& !nba?keeperOverall(p.st,p.gk)*.8:pack.guard(Object.fromEntries(lines.map(([k])=>[k,p.stats[k]/Math.max(1,p.gp)])),p.st);const d=[...seasonAwards].sort((a,b)=>byGuard(b)-byGuard(a))[0],rookie=[...eligible].filter(p=>p.rookie).sort((a,b)=>value(b)-value(a))[0];if(rookie)lists.push({label:'신인왕',top:rookie});
  if(d)lists.push({label:'올해의 수비 선수',top:d});
  if(nba){for(let i=0;i<3;i++)for(let j=0;j<5;j++)if(seasonAwards[i*5+j])lists.push({label:`올NBA ${i+1}팀`,top:seasonAwards[i*5+j]});}
  else {const used=new Set();for(const pos of positions(pack)){const top=seasonAwards.find(p=>p.pos===pos&&!used.has(p.id));if(top){used.add(top.id);lists.push({label:`올해의 팀 (${pos})`,top});}}}
  if(m.nbaCup?.champion!==null&&m.nbaCup?.champion!==undefined){const cup=managerLeaders(m,pack,lines[0][0],'nba-cup').filter(p=>p.team===m.nbaCup.champion).sort((a,b)=>value(b)-value(a));if(cup[0])lists.push({label:'NBA 컵 MVP',top:cup[0]});}
  if(m.footballCups){for(const [id,c] of [['league-cup',m.footballCups.league],['champions',m.footballCups.champions]]){const top=managerLeaders(m,pack,lines[0][0],id).filter(p=>p.team===c.champion).sort((a,b)=>value(b)-value(a))[0];if(top)lists.push({label:id==='league-cup'?'리그컵 MVP':'챔피언스컵 MVP',top});}}
  const finals=managerLeaders(m,pack,lines[0][0],'final').filter(p=>p.team===m.champion).sort((a,b)=>value(b)-value(a));if(finals[0])lists.push({label:nba?'파이널 MVP':'컵 결승 MVP',top:finals[0]});
  return lists.filter(x=>x.top).map(({label,top})=>({label,id:top.id,name:top.name,team:top.team}));
}

function finish(m,pack){m.leagueCareer=accumulatedLeague(m,pack,true);if(m.competitionV){m.competitionCareer=Object.fromEntries(competitionIds(m).map(id=>[id,accumulatedCompetition(m,pack,id,true)]));const regular=new Set(m.leagueCareer.map(r=>r[0])),extra=new Map((m.competitionIdentity||[]).filter(r=>!regular.has(r[0])).map(r=>[r[0],r])),current=seasonIdentityMap(m,pack);for(const pid of new Set(competitionIds(m).flatMap(id=>Object.keys(competitionStats(m,id))))){const p=current.get(pid);if(p&&!regular.has(pid))extra.set(pid,[pid,p.name,p.pos,p.team]);}m.competitionIdentity=[...extra.values()].sort((a,b)=>a[0].localeCompare(b[0]));}m.phase='summary';m.awards=awards(m,pack);const row=m.table[m.team],rank=managerTable(m,pack).findIndex(x=>x.i===m.team)+1;m.history.push({year:m.year,rank,w:row.w,d:row.d,l:row.l,pf:row.pf,pa:row.pa,champion:m.champion,...(m.competitionV?{cups:managerCompetitions(m,pack).filter(c=>c.id!=='regular'&&c.champion!=null).map(c=>({id:c.id,champion:c.champion,awards:c.awards}))}:{}),awards:m.awards.filter(a=>a.team===m.team),budget:m.budget,players:[...m.roster,...(m.outgoing||[])].map(p=>rowOf(p,m.team))});news(m,`시즌 종료 · 리그 ${rank}위 · ${pack.teams[m.champion]?.name||'우승 미정'} 우승`);}
function postRound(m,pack,rng,manual=null){const P=m.post,rounds=pack.id==='five'?seriesTarget(P):1;if(!P?.pairs?.length)return finish(m,pack);for(const p of P.pairs)if(p[2]<rounds&&p[3]<rounds){const f=pack.id==='five'?seriesFixture(P,p):P.format==='football-cups'?footballCupFixture(P,p):{home:p[0],away:p[1],competition:'league-cup',label:'컵 대회'};const win=manual&&(p[0]===m.team||p[1]===m.team)?manualFixture(m,manual,pack,rng,true):simulateFixture(m,f.home,f.away,pack,rng,true,f);if(win<0&&P.format==='football-cups'&&P.kind==='champions'&&P.stage<8){p[2]++;p[3]++;}else p[win===p[0]?2:3]++;}if(P.pairs.every(p=>p[2]>=rounds||p[3]>=rounds)){if(P.format==='football-cups'){if(footballCupNext(m,managerTable(m,pack)))return finish(m,pack);news(m,footballCupLabel(m.post));return;}if(P.format==='nba-modern'){const champion=nbaPostNext(P,managerTable(m,pack));if(champion!==null){m.champion=champion;return finish(m,pack);}news(m,nbaStageLabel(P.stage));return;}const wins=P.pairs.map(p=>p[p[2]>=rounds?0:1]);if(wins.length===1){m.champion=wins[0];return finish(m,pack);}P.pairs=Array.from({length:wins.length/2},(_,i)=>[wins[i*2],wins[i*2+1],0,0]);P.stage++;}}
function trainRound(m,pack,rng){for(const p of m.roster){if(!p.training||p.injury||p.energy<40)continue;
  if(p.pos==='GK'&&GK_TRAINING.includes(p.training)){if(rng.chance(p.age<25?.35:.21)){const g=keeperRatings(p.st,p.gk),keys=Object.keys(g),key=p.training==='gk'?keys[Math.floor(rng.next()*keys.length)]:p.training.slice(3);p.gk={...g,[key]:R(clamp(g[key]+(p.ovr<p.pot?1:.6),20,99))};p.ovr=R(keeperOverall(p.st,p.gk));p.energy=R(clamp(p.energy-2,0,100));}continue;}
  const group=pack.sport.groups.find(g=>g.id===p.training);if(!group)continue;if(rng.chance(p.age<25?.24:.12)){const k=group.stats[Math.floor(rng.next()*group.stats.length)];p.st[k]=R(clamp(p.st[k]+(p.ovr<p.pot?.45:.13),20,99));p.ovr=R(overall(p.st,p.pos,pack,p.gk));p.energy=R(clamp(p.energy-2,0,100));}}}

function regularRound(m,pack,rng,manual=null){const rounds=managerSchedule(m,pack),day=rounds[m.round];if(!day)throw Error('컵 대진 미확정');for(const f of day){const [a,b]=f,meta=fixtureMeta(f),post=meta.cupStage==='final';if(manual&&(a===m.team||b===m.team))manualFixture(m,manual,pack,rng,post);else simulateFixture(m,a,b,pack,rng,post,meta);}if(day.some(([a,b])=>a===m.team||b===m.team)&&!day.some(f=>f[5]==='final'))trainRound(m,pack,rng);m.round++;if(m.round===rounds.length)beginPost(m,pack);}
function advance(m,count,pack,rng){for(let i=0;i<count&&m.phase!=='summary';i++){if(m.phase==='season')regularRound(m,pack,rng);else if(m.phase==='post')postRound(m,pack,rng);}}
function nextSeason(m,pack,rng){m.year++;if(m.worldStart===undefined)m.worldStart=m.year;if(!m.leagueCareer)m.leagueCareer=[];m.round=0;m.phase='season';if(m.footballCups){delete m.footballCups;m.leagueCupStats={};m.championsStats={};}if(m.nbaCup){m.nbaCup=newNbaCup(pack,m.year);m.cupStats={};}m.table=emptyTable(pack);m.stats={};m.postStats={};m.finalStats={};if(m.playinStats)m.playinStats={};m.results=[];m.awards=[];m.champion=null;m.post=null;m.record={w:0,d:0,l:0};m.serial=0;m.outgoing=[];
  const kept=[];for(const p of m.roster){const fresh=p.id.startsWith(`y-${m.team}-${m.year}-`);if(!fresh){p.age++;p.years--;}if(p.age>=(pack.id==='five'?40:39)||p.years<=0){m.departed.push(p.id);news(m,`${p.name} ${p.age>=39?'은퇴':'계약 만료'}`);continue;}
    const drift=fresh?0:p.age<25?1.2:p.age<29?.35:p.age<32?-.35:p.age<35?-1.05:-2.0;for(const k of Object.keys(p.st))p.st[k]=R(clamp(p.st[k]+drift+(fresh?0:rng.normal(0,.35)),20,99));if(p.pos==='GK'){const g=keeperRatings(p.st,p.gk);p.gk=Object.fromEntries(Object.entries(g).map(([k,v])=>[k,R(clamp(v+drift*(k==='reflex'?1.1:k==='buildUp'?.45:.8),20,99))]));}p.ovr=R(overall(p.st,p.pos,pack,p.gk));p.rookie=fresh;p.energy=100;p.injury=0;p.gp=0;p.minutes=0;p.stats=Object.fromEntries(pack.lineLabels.map(([k])=>[k,0]));kept.push(p);}
  m.roster=kept;const target=pack.id==='five'?(m.depth?15:10):19;let slot=0;while(m.roster.length<target){const pos=pack.id==='eleven'&&!m.roster.some(p=>p.pos==='GK')?'GK':positions(pack)[slot%minRoster(pack)];m.roster.push(youth(m,pack,rng,slot++,pos));}
  const salary=m.roster.reduce((n,p)=>n+p.pay,0);m.budget=R(clamp(m.budget+ (pack.id==='five'?145:80)-salary,0,1e6));m.lineup=bestLine(m.roster,pack);for(const move of managerWorldMoves(m,pack))news(m,`${move.name} · ${pack.teams[move.from].name} → ${pack.teams[move.to].name} ${move.kind==='trade'?'트레이드':'이적'}`);news(m,`${m.year+1}번째 시즌 · 신인 ${slot}명 합류, 연봉 ${R(salary)} 지급`);}
export function managerAct(m0,a,pack){if(!m0||m0.sport!==pack.id||!a||typeof a.type!=='string')return m0;const m=structuredClone(m0),rng=makeRng(m.rng),done=()=>{m.rng=rng.state;m.departed=[...new Set(m.departed)].slice(-600);return m;};
  if(m.live&&!['saveMatch','matchTactics','discardMatch','played'].includes(a.type))return m0;
  switch(a.type){
    case 'startMatch':{m.attempt=(m.attempt||0)+1;const ctx=baseMatchContext(m,pack);if(!ctx)return m0;const g=validMatchGame(ctx.game,ctx,pack);if(!g)return m0;m.live={expected:ctx.expected,game:g,tactic:{...m.tactic},subs:defaultSubs(),...(hasCalibratedFiveRatings(pack)?{ratingSet:1}:{})};return done();}
    case 'saveMatch':{if(!m.live||!expectedMatches(a.expected,m.live.expected))return m0;const ctx=managerMatchContext(m0,pack),g=ctx&&validMatchGame(a.game,ctx,pack);if(!g||!canAdvance(ctx.game,g,pack))return m0;if(pack.id==='eleven'&&(m.live.subs.out.some(i=>g.line[0].includes(i))||JSON.stringify(g.line[0])!==JSON.stringify(ctx.game.line[0])))return m0;m.live.game=g;return done();}
    case 'matchTactics':{if(!m.live||!expectedMatches(a.expected,m.live.expected)||m.live.game.phase==='over'||m.live.game.phase==='pens')return m0;const ctx=managerMatchContext(m0,pack);if(!ctx)return m0;let g=structuredClone(ctx.game);const tactic=a.tactic===undefined?ctx.tactic:tacticOf(a.tactic,pack);if(!tactic)return m0;const line=a.line===undefined?g.line[0]:a.line;if(!Array.isArray(line)||line.length!==minRoster(pack)||new Set(line).size!==line.length||line.some(i=>!Number.isInteger(i)||!ctx.rosters[0][i]))return m0;const removed=g.line[0].filter(i=>!line.includes(i)),added=line.filter(i=>!g.line[0].includes(i));let subs={...m.live.subs,out:[...m.live.subs.out]};
      if(pack.id==='eleven'){
        const beforeKickoff=g.turn===0&&g.part===0&&g.left===g.len*60;
        if(!beforeKickoff){const remaining=[...added];for(const out of removed){const slot=g.line[0].indexOf(out),index=remaining.findIndex(i=>(ctx.rosters[0][i].pos==='GK')===(slot===0));if(index<0)return m0;const [row]=remaining.splice(index,1),next=ElevenGame.substitute(g,0,slot,row,ctx.pack);if(next===g)return m0;g=next;}}
        subs={used:g.subs?.[0]?.length||0,windows:g.subWindows?.[0]||0,out:(g.subs?.[0]||[]).map(s=>s.out),lastTurn:g.lastSubTurn?.[0]??-1};
      }else if(line.some(i=>(g.pl[`0-${i}`]?.[11]||0)>=6))return m0;
      g.line[0]=[...line];const clean=validMatchGame(g,ctx,pack);if(!clean)return m0;m.live={expected:ctx.expected,game:clean,tactic,subs,...(m.live.ratingSet===1?{ratingSet:1}:{})};return done();}
    case 'discardMatch':{if(!m.live||!expectedMatches(a.expected,m.live.expected))return m0;delete m.live;m.attempt=(m.attempt||0)+1;return done();}
    case 'train':{const p=byId(m,a.id);if(!p||m.phase==='summary'||(!pack.sport.groups.some(g=>g.id===a.group)&&!(p.pos==='GK'&&GK_TRAINING.includes(a.group))&&a.group!==null))return m0;p.training=a.group;return done();}
    case 'lineup':{const ids=a.ids,pos=positions(pack);if(!Array.isArray(ids)||ids.length!==pos.length||new Set(ids).size!==ids.length||!ids.every((id,i)=>{const p=byId(m,id);return p&&(pack.id!=='eleven'||(p.pos==='GK')===(i===0));}))return m0;m.lineup=[...ids];return done();}
    case 'tactic':{for(const k of Object.keys(policyFor(pack)))if(a[k]!==undefined&&!policyFor(pack)[k].includes(a[k]))return m0;for(const k of Object.keys(policyFor(pack)))if(a[k]!==undefined)m.tactic[k]=a[k];return done();}
    case 'played':{const manual=completedGame(m0,a,pack);if(!manual)return m0;delete m.live;if(m.phase==='season'){const until=manual.ctx.fixture.round-1;while(m.round<until)regularRound(m,pack,rng);regularRound(m,pack,rng,manual);}else if(m.phase==='post')postRound(m,pack,rng,manual);else return m0;return done();}
    case 'advance':if(m.phase==='summary'||![1,5,10,99].includes(a.rounds))return m0;advance(m,a.rounds===99?500:a.rounds,pack,rng);return done();
    case 'transfer':{if(m.roster.length>=rosterCap(pack))return m0;const offer=managerMarket(m,pack).find(p=>p.id===a.id);if(!offer||offer.fee>m.budget)return m0;const p=aiRoster(m,offer.team,pack).find(p=>p.id===a.id);if(!p)return m0;m.budget=R(m.budget-offer.fee);const signed=player(p,pack,m.year,m.seed);m.roster.push(signed);news(m,`${p.name} 영입 · 이적료 ${offer.fee}`);return done();}
    case 'release':{const p=byId(m,a.id);if(!p||(m.outgoing?.length||0)>=rosterCap(pack)*2||m.roster.length<=minRoster(pack)||(pack.id==='eleven'&&p.pos==='GK'&&m.roster.filter(q=>q.pos==='GK').length===1))return m0;m.departed.push(p.id);if(m.phase!=='summary'&&p.gp>0)(m.outgoing??=[]).push(p);m.roster=m.roster.filter(q=>q.id!==p.id);m.lineup=bestLine(m.roster,pack);news(m,`${p.name} 방출`);return done();}
    case 'draft':{if(m.roster.length>=rosterCap(pack))return m0;const p=managerYouth(m,pack).find(p=>p.id===a.id);if(!p||m.budget<p.fee)return m0;const {fee,pick,...signed}=p;signed.years=pack.id==='five'?4:3;m.budget=R(m.budget-fee);m.roster.push(signed);m.serial++;news(m,`${signed.name} ${pack.id==='five'?`드래프트 ${pick}순위 지명`:'유소년 승격'}`);return done();}
    case 'renew':{const p=byId(m,a.id);if(!p||p.years>=5||m.budget<p.pay*.3)return m0;m.budget=R(m.budget-p.pay*.3);p.years+=2;p.pay=R(p.pay*1.08);news(m,`${p.name} 재계약 · ${p.years}년`);return done();}
    case 'nextSeason':if(m.phase!=='summary'||m.year>=maxYears-1)return m0;nextSeason(m,pack,rng);return done();
    default:return m0;
  }
}

function managerCompetitionsNow(m,pack){const regular={id:'regular',label:'정규 시즌',stage:m.phase==='season'?'진행 중':'종료',champion:m.phase==='season'?null:managerTable(m,pack)[0]?.i??null,table:managerTable(m,pack),results:m.results.filter(r=>!r.post),awards:m.awards.filter(a=>!a.label.includes('파이널')&&!a.label.includes('컵 결승')&&!a.label.includes('NBA 컵')&&!a.label.includes('리그컵')&&!a.label.includes('챔피언스컵'))};const P=m.post;if(pack.id==='five'&&m.competitionV){const info=(playin)=>{const stages=(P?.archive||[]).filter(a=>(a.stage<2)===playin);const current=P&&(P.stage<2)===playin?P.pairs:[];return{id:playin?'playin':'playoff',label:playin?'플레이인':'NBA 플레이오프',stage:m.phase==='season'||!P?'예정':playin&&P.stage>=2?'종료':!playin&&P.stage<2?'예정':m.phase==='summary'?'종료':nbaStageLabel(P.stage),champion:playin?null:m.champion,pairs:current,archive:stages,results:m.results.filter(r=>r.competition===(playin?'playin':'playoff')),awards:playin?[]:m.awards.filter(a=>a.label==='파이널 MVP')};};const cup=m.nbaCup?{id:'nba-cup',label:'NBA 컵',stage:m.nbaCup.champion!==null?'종료':m.nbaCup.games.filter(g=>g[4]==='group').length<60?'조별리그':'결선',champion:m.nbaCup.champion,table:cupStandings(m.nbaCup,pack),results:m.results.filter(r=>r.competition==='nba-cup'),awards:m.awards.filter(a=>a.label==='NBA 컵 MVP'),pairs:[],archive:['quarter','semi','final'].map((stage,i)=>({stage:i,label:cupLabel[stage],pairs:m.nbaCup.games.filter(g=>g[4]===stage).map(g=>[g[0],g[3],g[1],g[2]])})).filter(a=>a.pairs.length)}:null;return[regular,...(cup?[cup]:[]),info(true),info(false)];}if(pack.id==='eleven'&&m.competitionV){const C=m.footballCups;return [regular,...['league-cup','champions'].map(id=>{const c=id==='league-cup'?C?.league:C?.champions,active=P?.kind===id;return{id,label:id==='league-cup'?'리그컵 (가상)':'챔피언스컵 (16팀 축소형)',stage:c?.champion!=null?'종료':active?footballCupLabel(P):'예정',champion:c?.champion??null,table:id==='champions'&&c?footballRows(c):undefined,pairs:active?P.pairs:[],archive:c?[...new Set(c.games.map(g=>g[4]))].map(stage=>({stage,label:footballCupLabel({kind:id,stage}),pairs:c.games.filter(g=>g[4]===stage).map(g=>[g[0],g[3],g[1],g[2]])})):[],results:m.results.filter(r=>r.competition===id),awards:m.awards.filter(a=>a.label===(id==='league-cup'?'리그컵 MVP':'챔피언스컵 MVP'))};})];}return[regular,{id:pack.id==='five'?'playoff':'league-cup',label:pack.id==='five'?'플레이오프':'컵 대회',stage:m.phase==='season'?'예정':m.phase==='summary'?'종료':'진행 중',champion:m.champion,pairs:P?.pairs||[],results:m.results.filter(r=>r.post),awards:m.awards.filter(a=>a.label.includes('파이널')||a.label.includes('컵 결승'))}];}

export function managerCompetitions(m,pack){return managerCompetitionsNow(m,pack).map(c=>({...c,history:m.history.flatMap(h=>(h.cups||[]).filter(x=>x.id===c.id).map(x=>({...x,year:h.year})))}));}
