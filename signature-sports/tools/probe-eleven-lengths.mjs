// Deterministic real-match engine comparison by selected half length.
// node tools/probe-eleven-lengths.mjs 20 2,3,5
import assert from 'node:assert/strict';
import {loadEleven} from '../tests/helpers.mjs';
import * as G from '../core/eleven/game.mjs';
import {step} from '../core/eleven/match.mjs';

const n=Math.max(1,Math.min(1000,Number(process.argv[2])||20));
const lengths=(process.argv[3]||'2,3,5').split(',').map(Number);
const first=Math.max(0,Number(process.argv[4])||0);
const pack=loadEleven();

for(const len of lengths){
  assert(pack.sport.match.lengths.includes(len), 'unsupported length');
  const sum={g:0,sh:0,on:0,pass:0,ok:0,won:0,wall:0},distribution=[];
  for(let i=first;i<first+n;i++){
    const nTeams=pack.teams.length,us=i%nTeams,x=(i*7+11)%nTeams,them=us===x?(us+1)%nTeams:x;
    let m=G.newGame({us,them,len,seed:i*7919+7},pack), goals=0;
    while(m.phase!=='over'){
      m=G.resume(m);const s=G.open(m,pack);
      let frames=0;while(s.phase!=='over'){step(s,null);assert(++frames<85000,'half timeout');}
      m=G.snap(m,s);sum.wall+=s.t;
    }
    for(const stat of m.stat){
      assert(stat.goals<=stat.on && stat.on<=stat.shots,'shot total mismatch');
      assert(stat.passOk<=stat.pass,'pass total mismatch');
      sum.g+=stat.goals;goals+=stat.goals;sum.sh+=stat.shots;sum.on+=stat.on;sum.pass+=stat.pass;sum.ok+=stat.passOk;sum.won+=stat.won;
    }
    distribution.push(goals);
  }
  console.log(JSON.stringify({len,n,first,goals:sum.g/n,shots:sum.sh/n,on:sum.on/n,conversion:sum.g/Math.max(1,sum.sh),pass:sum.pass/n,accuracy:sum.ok/Math.max(1,sum.pass),won:sum.won/n,fullTime:sum.wall/n,distribution}));
}
