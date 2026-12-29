// Modern NBA play-in, fixed bracket, and 2-2-1-1-1 home-court sequence.
// League rankings use the manager's simplified record/point-difference tiebreak.
export const nbaStageLabel=s=>['플레이인 1차','플레이인 8번 시드 결정전','플레이오프 1라운드','콘퍼런스 준결승','콘퍼런스 결승','NBA 파이널'][s]||'';
export const seriesTarget=P=>P.format==='nba-modern'&&P.stage<2?1:4;
export const seriesWinner=p=>p[p[2]>p[3]?0:1];
const seriesLoser=p=>p[p[2]>p[3]?1:0];
const pair=(a,b)=>[a,b,0,0];
export function nbaPostStart(ranked,pack){
 const seeds=[ranked.filter(r=>pack.teams[r.i].east).slice(0,10).map(r=>r.i),ranked.filter(r=>!pack.teams[r.i].east).slice(0,10).map(r=>r.i)];
 if(seeds.some(a=>a.length!==10))return null;
 return {format:'nba-modern',stage:0,seeds,pairs:seeds.flatMap(a=>[pair(a[6],a[7]),pair(a[8],a[9])]),qualified:[],archive:[]};
}
export function seriesFixture(P,p){const reverse=P.format==='nba-modern'&&P.stage>=2&&[2,3,5].includes(p[2]+p[3]);return {home:p[reverse?1:0],away:p[reverse?0:1],game:p[2]+p[3]+1,competition:P.format==='nba-modern'&&P.stage<2?'playin':'playoff',label:P.format==='nba-modern'?nbaStageLabel(P.stage):'플레이오프',post:true};}
export function nbaPostNext(P,ranked){
 P.archive.push({stage:P.stage,pairs:P.pairs.map(p=>[...p])});
 if(P.stage===0){P.qualified=[seriesWinner(P.pairs[0]),seriesWinner(P.pairs[2])];P.pairs=[pair(seriesLoser(P.pairs[0]),seriesWinner(P.pairs[1])),pair(seriesLoser(P.pairs[2]),seriesWinner(P.pairs[3]))];}
 else if(P.stage===1){P.qualified=P.seeds.map((a,i)=>[...a.slice(0,6),P.qualified[i],seriesWinner(P.pairs[i])]).flat();P.seeds=[P.qualified.slice(0,8),P.qualified.slice(8)];P.pairs=P.seeds.flatMap(a=>[pair(a[0],a[7]),pair(a[3],a[4]),pair(a[2],a[5]),pair(a[1],a[6])]);}
 else if(P.stage<5){const wins=P.pairs.map(seriesWinner),seedRank=t=>P.seeds.find(a=>a.includes(t)).indexOf(t),better=(a,b)=>P.stage===4?ranked.findIndex(r=>r.i===a)<ranked.findIndex(r=>r.i===b):seedRank(a)<seedRank(b);P.pairs=Array.from({length:wins.length/2},(_,i)=>{const [a,b]=wins.slice(i*2,i*2+2);return better(a,b)?pair(a,b):pair(b,a);});}
 else return seriesWinner(P.pairs[0]);
 P.stage++;return null;
}
