import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {keeperRatings} from '../core/eleven/keeper.mjs';
import {newGame,squadsOf,open} from '../core/eleven/game.mjs';
import {refereeFoul} from '../core/eleven/match.mjs';
const read=f=>JSON.parse(fs.readFileSync(new URL('../data/eleven/'+f,import.meta.url)));
const sport=read('tuning.json'),teams=read('league.json').teams,pack={sport,teams},ev=read('keeper-evidence.json');
test('source-backed GK estimates use named rows only, base six stats are unchanged and unsupported stay on fallback',()=>{
 let verified=0,all=0;
 for(const team of teams)for(const [idx,row] of team.players.entries()){
  if(row[1]!==0){assert.ok(!team.identities?.[idx]?.gk);continue;}
  all++;const r=Object.fromEntries(sport.stats.map((s,i)=>[s.id,row[4+i]])),meta=team.identities?.[idx];
  if(!meta?.gk)continue;
  const e=ev.players.find(e=>e.team===team.id&&e.row===idx&&e.name===row[0]);assert.ok(e);assert.deepEqual(e.base,keeperRatings(r));assert.deepEqual(meta.gk,e.estimate);assert.ok(Object.values(e.delta).every(x=>x>=0&&x<=6));assert.ok(Object.values(e.observations).every(x=>x.source.startsWith('https://www.')));verified++;
 }
 assert.equal(all,48);assert.equal(verified,13);
 const m=newGame({us:0,them:1,seed:1}),line=squadsOf(m,pack);assert.deepEqual(line[0][0].gk,{reflex:87,catch:87,clear:86,buildUp:74});assert.deepEqual(open(m,pack).p[11].gk,{reflex:85,catch:82,clear:84,buildUp:76});
});
function foulScenario(y,{cover=false,sideways=false,playingBall=true}={}){
 const s=open(newGame({us:0,them:1,seed:2}),pack),a=s.p[9],d=s.p[13];s.set=null;s.ball.owner=a.id;s.ball.last=a.id;a.x=0;a.y=y;a.dir={x:sideways?1:0,y:sideways?0:-1};
 for(const p of s.p)if(p.team===1){p.x=25;p.y=45;}d.x=0;d.y=y+1;if(cover){s.p[14].x=1;s.p[14].y=y-3;}
 refereeFoul(s,d,a,{allowAdvantage:false,playingBall});
 return {s,d};
}
test('narrow DOGSO: outside box red; honest challenge inside yellow, deliberate non-ball red; covering defender prevents DOGSO',()=>{
 let {s,d}=foulScenario(20);assert.equal(s.next.kind,'free');assert.ok(d.dismissed);
 ({s,d}=foulScenario(10));assert.equal(s.next.kind,'penalty');assert.equal(d.yellow,1);assert.equal(d.dismissed,false);
 ({s,d}=foulScenario(10,{playingBall:false}));assert.equal(d.dismissed,true);
 ({d}=foulScenario(20,{cover:true}));assert.equal(d.dismissed,false);assert.equal(d.yellow,0);
 ({d}=foulScenario(20,{sideways:true}));assert.equal(d.dismissed,false);
});
test('actual minutes count only active players during elapsed clock and persist across snap',async()=>{
 const {step,issueCard}=await import('../core/eleven/match.mjs'),G=await import('../core/eleven/game.mjs');
 const m=newGame({us:0,them:1,seed:2}),s=open(m,pack);s.set=null;
 const p=s.p[15];for(let i=0;i<60;i++)step(s,null);issueCard(s,p,'red');const before=p.played;
 for(let i=0;i<60;i++)step(s,null);
 assert.equal(p.played,before);assert.ok(s.p[0].played>before);
 const n=G.snap(m,s);assert.equal(n.minutes['1-4'],Math.round(before*45/(m.len*60)*100)/100);assert.deepEqual(G.cleanGame(n,pack).minutes,n.minutes);
});
