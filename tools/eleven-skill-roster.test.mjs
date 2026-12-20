import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const file=(n)=>readFileSync(new URL('../sports/eleven/'+n,import.meta.url),'utf8');
const sandbox=vm.createContext({});sandbox.window=sandbox;
for(const n of ['lineups-remake.js','r17/core.js'])vm.runInContext(file(n),sandbox);
const {skills,skillOf,create,command,tick}=sandbox.SF11Core;
const roster=sandbox.SF11_ROSTERS.teams.flatMap(t=>t.players);
const stableOriginal={Q113704154:'phantom',Q96072055:'phantom',Q19509544:'flickLob',Q59209505:'flickLob',Q28973866:'scissors',Q52990659:'scissors'};
test('36 unique roster IDs and all six original assignments preserved',()=>{
 const counts={phantom:0,flickLob:0,scissors:0,marseille:0,cruyff:0};
 for(const [id,style] of Object.entries(skills)){
   assert.match(id,/^Q[0-9]+$/);
   const rows=roster.filter(p=>p.id===id);
   assert.equal(rows.length,1,id);
   assert.match(rows[0].pos,/^(MF|FW)$/,rows[0].name);
   counts[style]++;
 }
 assert.deepEqual(counts,{phantom:10,flickLob:10,scissors:10,marseille:3,cruyff:3});
 for(const [id,style] of Object.entries(stableOriginal))assert.equal(skills[id],style);
});
test('abilities are stable ID and role gated; keeper/deep players are ineligible',()=>{
 for(const [id,style] of Object.entries(skills)){
   assert.equal(skillOf({uid:id,job:'RW',role:'ST'}),style);
   assert.equal(skillOf({uid:id,job:'DM',role:'ST'}),null);
   assert.equal(skillOf({uid:id,job:'GK',role:'GK'}),null);
 }
 assert.equal(skillOf({uid:'test-unknown',job:'ST',name:roster[0].name}),null);
 assert.equal(skillOf({uid:'constructor',job:'ST'}),null);
});
test('real engine command triggers each ability; knock-on still works for a non-skill outfielder',()=>{
 for(const [id,kind] of [['Q30729096','phantom'],['Q115332579','flickLob'],['Q20851003','scissors'],['Q42728914','marseille'],['Q66801705','cruyff'],['ordinary','knock']]){
   const players=Array.from({length:11},(_,i)=>({id:i===9?id:'fixture-'+i,name:'Fixture '+i}));
   const g=create({home:{players},away:{players},seed:153}),p=g.p[g.kickoff];
   g.exempt=g.restartGate=null;
   p.x=52;p.y=34;p.wait=0;p.dMove=null;g.ball.owner=p.i;g.selected=p.i;
   command(g,kind==='knock'?'knockOn':'skillDribble',{x:1,y:0},.58,{actor:p.i});tick(g);
   assert.equal(p.dMove?.kind,kind);
   assert.equal(g.ball.owner==null,kind==='flickLob'||kind==='knock');
 }
});

test('explicit historic skills allow creative and holding midfield slots, not defensive lines',()=>{
 for(const job of ['CM','AM','DM','CDM','CAM','RW','ST'])assert.equal(skillOf({uid:'historic',job,legendSkill:'marseille'}),'marseille');
 for(const job of ['GK','CB','LB','RB','LWB','RWB'])assert.equal(skillOf({uid:'historic',job,legendSkill:'marseille'}),null);
});
