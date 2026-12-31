import {loadPack} from '../tests/helpers.mjs';
import {newGame,open,commit,resume,cleanGame} from '../core/five/game.mjs';
import {botInput,newMind,BOTS} from '../core/five/bot.mjs';
import {step,DT,ballPos} from '../core/five/play.mjs';
import {makeRng} from '../core/rng.mjs';
const p=loadPack(), count=Number(process.argv[2]||100), mode=process.argv[3]||'adaptive';
let results=[],samples=0,swarm=0,liveSamples=0,liveSwarm=0,rebSamples=0,rebSwarm=0,nearSum=0,posCount=0, errors=0, kinds={}, rebNearMax=0, offenseNear=0,passed=0;
for(let seed=1;seed<=count;seed++){
 let m=newGame({us:seed%30,them:(seed+13)%30,seed,len:1,...(mode==='schemes'?{tactic:{offense:seed%2?'five-out':'four-out',defense:seed%3===0?'zone-23':seed%3===1?'zone-32':'man'}}:{})},p),rng=makeRng(seed^0x89abcdef), possessions=0;
 while(m.phase!=='over'&&possessions<400){
  m=resume(m);const s=open(m,p),mind=newMind();let i=0;
  while(!s.out&&i++<3000){step(s,botInput(s,BOTS.normal,rng,mind,DT),DT);
   if(s.events.some(e=>e.type==='pass'))passed++;
   if(i%30===0&&['live','flight','rebound'].includes(s.phase)){
    const b=ballPos(s), ps=[...s.off,...s.def];let near=ps.filter(q=>Math.hypot(q.x-b.x,q.y-b.y)<2.2).length;
    samples++;nearSum+=near;swarm+=+(near>=5);if(s.phase==='live'){liveSamples++;liveSwarm+=+(near>=5);offenseNear+=s.off.slice(1).filter(q=>Math.hypot(q.x-b.x,q.y-b.y)<2.2).length;}
    if(s.phase==='rebound'){rebSamples++;rebSwarm+=+(near>=5);rebNearMax=Math.max(rebNearMax,near);}
    if(ps.some(q=>!Number.isFinite(q.x)||!Number.isFinite(q.y)||!Number.isFinite(q.vx)||!Number.isFinite(q.vy)))throw Error('non-finite');
   }
  }
  if(!s.out){console.error('stalled',seed,m.part,m.turn,s.phase,s.clock,s.t,s.gameUsed,s.restart?.phase,s.restart?.t,s.ftSetup?.t);errors++;break;}possessions++;posCount++;kinds[s.out.kind]=(kinds[s.out.kind]||0)+1;
  m=commit(m,s.out,s.gameUsed,p);try{cleanGame(JSON.parse(JSON.stringify(m)),p)}catch(e){errors++;throw e;}
 }
 if(m.phase!=='over')errors++;
 const total=Object.values(m.pl).reduce((v,r)=>v+r[0],0);if(total!==m.score[0]+m.score[1])throw Error('score mismatch');
 results.push({score:m.score,possessions});
}
console.log(JSON.stringify({mode,count,completed:results.length-errors,errors,posCount,samples,avgNearby:nearSum/samples,swarmRate:swarm/samples,liveSwarm:liveSwarm/liveSamples,offenseOffballNearby:offenseNear/liveSamples,reboundSwarm:rebSwarm/rebSamples,rebNearMax,rebSamples,passed,avgScore:results.reduce((v,r)=>v+r.score[0]+r.score[1],0)/count,kinds},null,2));
