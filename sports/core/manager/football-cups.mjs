// Fictional competitions limited to the roster scope, following the real cup and league-phase structures.
// All clubs in domestic cup; 16 ranked clubs in a compressed European-style 8-match league phase.
const pair=(a,b)=>[a,b,0,0];
const win=p=>p[p[2]>p[3]?0:1];
const reverseSeed=ids=>Array.from({length:ids.length/2},(_,i)=>pair(ids[i],ids[ids.length-1-i]));
export function footballCupStart(m,ranked){const ids=ranked.map(r=>r.i),pre=ids.length-16;if(pre<=0||pre>8)return null;return {cups:{league:{champion:null,games:[]},champions:{champion:null,games:[],ids:ids.slice(0,16)}},post:{format:'football-cups',kind:'league-cup',stage:0,pairs:reverseSeed(ids.slice(ids.length-pre*2)),seeds:[ids.slice(0,ids.length-pre*2)],qualified:[],archive:[]}};}
export function footballCupLabel(P){if(P.kind==='league-cup')return ['리그컵 예선','리그컵 16강','리그컵 8강','리그컵 준결승','리그컵 결승'][P.stage];return P.stage<8?'챔피언스컵 리그 '+(P.stage+1)+'차전':['챔피언스컵 진출전','챔피언스컵 8강','챔피언스컵 준결승','챔피언스컵 결승'][P.stage-8];}
export function footballCupFixture(P,p){return {home:p[0],away:p[1],competition:P.kind,label:footballCupLabel(P),post:true,...((P.kind==='league-cup'&&P.stage===4||P.kind==='champions'&&P.stage===11)?{neutral:true}:{}),...(P.kind==='champions'&&P.stage<8?{drawAllowed:true}:{})};}
// Four distinct opponents in each home/away direction via a cyclic tournament. For each distance
// 1,3,5,7 (odd), partition even→odd in the first round and odd→even in the second.
function leagueRound(ids,r){const d=[1,3,5,7][Math.floor(r/2)];return ids.map((a,i)=>i%2===r%2?pair(a,ids[(i+d)%16]):null).filter(Boolean);}
export function footballRows(c){const rows=c.ids.map(i=>({i,w:0,d:0,l:0,pf:0,pa:0,points:0})),by=new Map(rows.map(r=>[r.i,r]));for(const [a,x,y,b,stage,winner] of c.games){if(stage>=8)continue;for(const [i,pf,pa] of [[a,x,y],[b,y,x]]){const r=by.get(i);r.pf+=pf;r.pa+=pa;if(winner===-1)r.d++;else if(winner===i)r.w++;else r.l++;r.points=r.w*3+r.d;}}return rows.sort((a,b)=>b.points-a.points||(b.pf-b.pa)-(a.pf-a.pa)||b.pf-a.pf||a.i-b.i);}
export function logFootballCup(m,a,b,x,y,winner){const C=m.footballCups[m.post.kind==='league-cup'?'league':'champions'];C.games.push([a,x,y,b,m.post.stage,winner]);}
export function footballCupNext(m,ranked){const P=m.post,c=m.footballCups;P.archive.push({stage:P.stage,label:footballCupLabel(P),pairs:P.pairs.map(p=>[...p])});const winners=P.pairs.map(win);
 if(P.kind==='league-cup'){if(P.stage===0){P.pairs=reverseSeed([...P.seeds[0],...winners]);P.stage++;return false;}if(P.pairs.length>1){P.pairs=Array.from({length:winners.length/2},(_,i)=>pair(winners[i*2],winners[i*2+1]));P.stage++;return false;}c.league.champion=winners[0];m.post={format:'football-cups',kind:'champions',stage:0,pairs:leagueRound(c.champions.ids,0),seeds:[c.champions.ids],qualified:[],archive:[]};return false;}
 if(P.stage<7){P.stage++;P.pairs=leagueRound(c.champions.ids,P.stage);return false;}
 if(P.stage===7){const order=footballRows(c.champions).map(r=>r.i);P.qualified=order.slice(0,4);P.pairs=reverseSeed(order.slice(4,12));P.stage++;return false;}
 if(P.stage===8){P.pairs=P.qualified.map((a,i)=>pair(a,winners[winners.length-1-i]));P.stage++;return false;}
 if(P.pairs.length>1){P.pairs=Array.from({length:winners.length/2},(_,i)=>pair(winners[i*2],winners[i*2+1]));P.stage++;return false;}
 c.champions.champion=winners[0];return true;
}
