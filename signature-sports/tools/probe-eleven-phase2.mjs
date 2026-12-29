import fs from 'node:fs';
import * as G from '../core/eleven/game.mjs';
import {step} from '../core/eleven/match.mjs';
import assert from 'node:assert/strict';
const d=new URL('../data/eleven/',import.meta.url);
const pack={sport:JSON.parse(fs.readFileSync(new URL('tuning.json',d))),teams:JSON.parse(fs.readFileSync(new URL('league.json',d))).teams};
const total={goals:0,shots:0,pass:0,passOk:0,yellow:0,red:0,foul:0,advantage:0,penalty:0,steps:0,subs:0,keeperRoll:0,keeperThrow:0,keeperCatch:0};
for(let i=0;i<100;i++){
 let m=G.newGame({us:i%pack.teams.length,them:(i+7)%pack.teams.length,seed:1000+i*7919,len:3});
 while(m.phase!=='over'){
  m=G.resume(m);const base=m,s=G.open(m,pack);let n=0;
  while(s.phase!=='over'){
   step(s,null);if(++n>40000)throw Error('timeout');
   if(s.ball.owner>=0)assert.ok(!s.p[s.ball.owner].dismissed);
   for(const e of s.events){if(e.type==='advantage')total.advantage++;if(e.type==='gkCatch')total.keeperCatch++;if(e.type==='pass'&&s.p[e.by].action?.kind==='gkRoll')total.keeperRoll++;if(e.type==='pass'&&s.p[e.by].action?.kind==='gkThrow')total.keeperThrow++;}
  }
  total.steps+=n;m=G.snap(base,s);
  assert.deepEqual(G.cleanGame(JSON.parse(JSON.stringify(m)),pack),m);
  if(m.phase==='break'){
    const bench=pack.teams[m.us].players.findIndex((p,j)=>j>=11&&p[1]!==0&&!m.line[0].includes(j));
    if(bench>=0){const next=G.substitute(m,0,4,bench,pack);if(next!==m)total.subs++;m=next;}
  }
 }
 for(const x of m.stat)for(const k of ['goals','shots','pass','passOk','yellow','red','foul','penalty'])total[k]+=x[k];
 assert.equal(m.stat[0].goals,m.log.filter(e=>e.team===0).length);
 assert.equal(m.stat[1].goals,m.log.filter(e=>e.team===1).length);
}
console.log(JSON.stringify({...total,goalsPerMatch:total.goals/100,conversion:total.goals/total.shots,passAccuracy:total.passOk/total.pass},null,2));
