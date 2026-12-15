export const RULES={
 nba:{size:5,clock:24,orb:14,periods:4,duration:45,street:false},
 street:{size:3,clock:12,orb:12,periods:1,duration:120,street:true,target:21}
};
export const CLOSEOUT={assigned:147,help:120,reactBase:.16,reactHelp:.26,brake:52};
export const TRAITS={
 pickpocket:{label:'볼 헌터',desc:'노출된 공을 향한 정면 스틸 창 확대',xp:80,goal:'stl',need:4},
 burst:{label:'첫 두 걸음',desc:'같은 체력으로 돌파가 더 오래 지속',xp:120,goal:'drive',need:5},
 thread:{label:'좁은 길 패스',desc:'빠른 패스와 차단 확률 일부 감소',xp:100,goal:'ast',need:5},
 steady:{label:'캐치 앤 슛',desc:'캐치 후 1.4초 동안 정지 슛 녹색 구간 확대',xp:120,goal:'three',need:5},
 rim:{label:'림 지킴이',desc:'점프 수비의 블록 범위 확대',xp:95,goal:'blk',need:3},
};
export const MISSIONS=[{key:'pts',n:8,label:'8득점'},{key:'ast',n:2,label:'2도움'},{key:'stl',n:2,label:'2스틸'}];
export const CAREER_KEY='signature-five-halfspace-career-v3', PRIOR_KEY='signature-five-halfspace-career-v2';
export function profile(db,old,id,name){
 const p=db[id]||old[name]||{};return {games:0,xp:0,pts:0,ast:0,stl:0,blk:0,reb:0,three:0,drive:0,missionWins:0,trait:'',...p};
}
export function mission(p){return MISSIONS[p.games%MISSIONS.length];}
export function earned(p){return Object.keys(TRAITS).filter(k=>p.xp>=TRAITS[k].xp&&p[TRAITS[k].goal]>=TRAITS[k].need);}
export function complete(p,stats,won){const target=mission(p),hit=(stats[target.key]||0)>=target.n,r={...p,games:p.games+1,missionWins:p.missionWins+Number(hit),xp:p.xp+15+(won?8:0)+(hit?20:0)};
 for(const k of ['pts','ast','stl','blk','reb','three','drive']){r[k]+=(stats[k]||0);r.xp+=(stats[k]||0)*({pts:2,ast:4,stl:5,blk:5,reb:2,three:0,drive:1}[k]);}return r;
}
export function stealChance({distance,facing,protectedBall,boosting,stamina,trait,defenderHand}){
 if(distance>(trait?39:34)||facing<.30||stamina<.22)return {chance:0,reason:'거리·각도'};
 if(protectedBall)return {chance:.04,reason:'볼 보호'};
 if(boosting)return {chance:.12,reason:'크로스오버'};
 return {chance:Math.min(.95,.63+(distance<25?.15:0)+(defenderHand?.10:0)+(trait?.09:0)),reason:'노출된 볼'};
}
export const SEASON_LENGTH=8;
const cleanSeason=(number=1,club='')=>({number,club,phase:'league',games:0,w:0,l:0,d:0,seriesW:0,seriesL:0,round:0,record:[]});
export function seasonState(p,club){return p.season?{...p.season,record:[...(p.season.record||[])]}:cleanSeason(1,club);}
const validTeams=(teams,club)=>[...new Set(teams.filter(t=>typeof t==='string'&&t&&t!==club))].sort();
function hash(s){let n=2166136261;for(const c of s)n=Math.imul(n^c.codePointAt(0),16777619)>>>0;n=Math.imul(n^(n>>>16),0x7feb352d)>>>0;n=Math.imul(n^(n>>>15),0x846ca68b)>>>0;return (n^(n>>>16))>>>0;}
const order=(pool,seed)=>[...pool].sort((a,b)=>hash(seed+'|'+a)-hash(seed+'|'+b)||(a<b?-1:1));
const historyLeague=c=>c.record.filter(r=>r.phase==='league');
function legacySeries(c){
 if(c.phase!=='playoffs')return [];
 let round=1,w=0,l=0,sets={1:[],2:[]};
 for(const r of c.record.filter(x=>x.phase==='playoffs')){
  const slot=r.round||round;if(!sets[slot])break;sets[slot].push(r);
  if(r.margin>0)w++;if(r.margin<0)l++;if(w===2||l===2){round++;w=l=0;}
 }
 return sets[c.round]||[];
}
export function prepareSeason(p,{club,preferred,identity,teams=[]}={}){
 const c=seasonState(p,club);c.club=c.club||club;
 if(c.phase==='complete'||c.scheduleVersion===1)return c;
 const pool=validTeams(teams,c.club);if(!pool.length)return c;
 const seed=[identity||'player',c.club,c.number].join('|');
 const played=historyLeague(c).map(r=>r.opponent).slice(0,SEASON_LENGTH);
 const first=!c.games&&!played.length&&pool.includes(preferred)?[preferred]:[];
 const left=order(pool.filter(t=>!played.includes(t)&&!first.includes(t)),seed+'|season');
 c.fixtures=Array.from({length:Math.min(c.games,SEASON_LENGTH)},(_,i)=>played[i]||null);
 for(const t of [...first,...left])if(c.fixtures.length<SEASON_LENGTH)c.fixtures.push(t);
 for(const t of order(pool,seed+'|overflow'))if(c.fixtures.length<SEASON_LENGTH)c.fixtures.push(t);
 const oldRound=legacySeries(c).map(r=>r.opponent).filter(t=>pool.includes(t)).at(-1);
 const postPool=order(pool,seed+'|playoffs');
 const choices=postPool.filter(t=>t!==oldRound);c.seriesOpponents=[choices[0]||postPool[0],choices[1]||postPool[0]];
 if(oldRound)c.seriesOpponents[c.round-1]=oldRound;
 if(c.seriesOpponents[0]===c.seriesOpponents[1])c.seriesOpponents[c.round===2?0:1]=postPool.find(t=>t!==c.seriesOpponents[c.round===2?1:0])||c.seriesOpponents[0];
 c.scheduleVersion=1;return c;
}
export function currentFixture(c){
 if(!c||c.phase==='complete')return null;
 const opponent=c.phase==='league'?c.fixtures?.[c.games]:c.seriesOpponents?.[c.round-1];
 if(!opponent)return null;
 const sequence=c.phase==='league'?c.games+1:c.record.filter(r=>r.phase==='playoffs').length+1;
 return {id:[c.number,c.club,c.phase,c.round,sequence,opponent].join(':'),opponent,sequence,label:c.phase==='league'?'정규 '+(c.games+1)+'/'+SEASON_LENGTH:'PO '+c.round+'R · '+(c.seriesW+c.seriesL+1)+'차전'};
}
export function stepSeason(p,club,opponent,margin,teams=[],fixtureId=null){
 let c=seasonState(p,club);
 if(c.phase==='complete')return p;
 const expected=currentFixture(c);
 if(c.scheduleVersion===1&&(!expected||expected.opponent!==opponent||c.club!==club||expected.id!==fixtureId))return p;
 c.record.push({club:c.club||club,opponent,margin,phase:c.phase,...(c.phase==='playoffs'?{round:c.round}:{}),...(fixtureId?{fixtureId}:{})});
 if(c.phase==='league'){c.games++;c[margin>0?'w':margin<0?'l':'d']++;if(c.games===SEASON_LENGTH){if(c.w+c.d*.5>=5){c.phase='playoffs';c.round=1;}else{c.phase='complete';c.outcome='정규 종료';}}}
 else if(margin!==0){c[margin>0?'seriesW':'seriesL']++;if(c.seriesW===2){if(c.round===2){c.phase='complete';c.outcome='우승';}else{c.round++;c.seriesW=0;c.seriesL=0;}}else if(c.seriesL===2){c.phase='complete';c.outcome='플레이오프 탈락';}}
 if(c.phase==='complete'){const rest=validTeams(teams,c.club||club),i=(c.number*7+c.w*3+p.games)%Math.max(1,rest.length);c.offers=[club,...Array.from({length:Math.min(rest.length,2)},(_,n)=>rest[(i+n*5)%rest.length])].filter((x,i,a)=>x&&a.indexOf(x)===i);}
 return {...p,season:c};
}
export function recordCareerMatch(p,fixtureId,{club,opponent,margin,stats,teams}){
 const c=currentFixture(p.season);if(!c||c.id!==fixtureId||c.opponent!==opponent||p.season.club!==club)return p;
 return stepSeason(complete(p,stats,margin>0),club,opponent,margin,teams,fixtureId);
}
export function nextSeason(p,club){const c=p.season;if(!c||c.phase!=='complete'||!c.offers.includes(club))return p;
 const archive=[...(p.archive||[]),{number:c.number,club:c.club,w:c.w,l:c.l,d:c.d,outcome:c.outcome}].slice(-20);
 return {...p,archive,season:cleanSeason(c.number+1,club)};
}
