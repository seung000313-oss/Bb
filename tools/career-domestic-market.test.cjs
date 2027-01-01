'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),cp=require('node:child_process'),path=require('node:path');
const T=require('../career/core/timeline.js');
const ROOT=path.join(__dirname,'..');
const code=`
import sys,json
sys.path.insert(0,'tools')
import build_career_real as br, build_career_kbo as bk
base=br.league();ids={c['id']:br.CLUBS[c['short']][3] for c in base['clubs']}
k=bk.make(json.load(open('data/player-db.json')),base,br.parks(),ids,br.strip_name,br.player_row,json.load(open('career/data/kbo-draft-2027.json')))
print(json.dumps({'base':k['years'][2026],'rookies':k['rookies'],'config':k['future']},ensure_ascii=False))
`;
const d=JSON.parse(cp.execFileSync('python3',['-c',code],{cwd:ROOT,encoding:'utf8',maxBuffer:16*1024*1024}));
const market=(y,seed)=>T.future(d.base,y,seed,d.rookies,d.config);
test('career domestic market: only the four fictional routes, 2027 fixed scenario, bounded movement, compensation and protected eligible second draft',()=>{
 const before=JSON.stringify(d.base);
 let total=0,fa=0,comp=0,trade=0,second=0;
 for(let seed=0;seed<6;seed++){
   const r=market(2051,seed),t=r.timeline,all=r.players.concat(r.prospects);
   assert.equal(new Set(all.map(x=>x.id)).size,all.length);
   assert.equal(new Set(all.map(x=>x.personId)).size,all.length);
   assert.equal(t.moves.filter(x=>!x.foreign&&!x.fixed&&x.year===2027).length,0);
   const m=t.moves.filter(x=>!x.foreign&&!x.fixed);
   assert.deepEqual(m,t.domesticTransactions);
   const protectLists=new Map(t.secondDraftLists.map(x=>[x.year+':'+x.club,new Set(x.protectedPlayerIds)]));
   for(const [key,set] of protectLists)assert.ok(set.size<=35,key);
   for(let year=2028;year<=2051;year++){
     const rows=m.filter(x=>x.year===year),byRoute=route=>rows.filter(x=>x.route===route);
     assert.equal(new Set(rows.map(x=>x.id)).size,rows.length,'move at most once per season');
     assert.ok(byRoute('fa').length<=2);
     assert.ok(byRoute('trade').length<=2);
     assert.ok(byRoute('secondDraft').length<=(year%2===0?7:0));
     for(const p of rows){
       assert.ok(p.from&&p.to&&p.from!==p.to&&p.simulated&&p.name&&p.transactionId);
       switch(p.route){
         case 'fa':{
           fa++; assert.ok(p.serviceSeasons>=7&&p.serviceSource);
           assert.ok(['A','B','C'].includes(p.grade));
           const c=byRoute('faCompensation').filter(x=>x.transactionId===p.transactionId);
           assert.equal(c.length,p.compensationPlayerId?1:0);
           if(c.length){assert.equal(c[0].id,p.compensationPlayerId);assert.equal(c[0].faPlayerId,p.id);assert.equal(c[0].from,p.to);assert.equal(c[0].to,p.from);assert.ok(!p.protectedPlayerIds.includes(c[0].id));}
           assert.equal(p.protectedCount,p.grade==='A'?20:p.grade==='B'?25:0);
           assert.ok(p.protectedPlayerIds.length<=p.protectedCount);
           assert.equal(p.compensationPct,p.grade==='A'?(c.length?200:300):p.grade==='B'?(c.length?100:200):150);
           assert.ok(p.compensationWon10k>0&&p.salaryProxy);
           break;
         }
         case 'faCompensation':comp++; assert.ok(byRoute('fa').some(x=>x.transactionId===p.transactionId&&x.compensationPlayerId===p.id));break;
         case 'trade':trade++; assert.ok(byRoute('trade').some(x=>x.id===p.counterpartId&&x.from===p.to&&x.to===p.from&&x.transactionId===p.transactionId));break;
         case 'secondDraft':{
           second++;assert.equal(year%2,0);assert.ok(p.entryYear<=year-4);
           assert.ok(!protectLists.get(year+':'+p.from).has(p.id));
           assert.equal(p.requiredRegistrationDays,p.round===1?50:p.round===2?30:0);
           break;
         }
         default:assert.fail('unsupported domestic route '+p.route);
       }
     }
   }
   total+=m.length;
 }
 assert.equal(JSON.stringify(d.base),before);
 assert.ok(fa>0&&comp>0&&trade>0&&second>0);
 assert.ok(total/(6*24)<6.2,{total});
 console.log('Domestic movement simulated:',{total,leagueSeasons:144,perLeagueSeason:total/144,fa,comp,trade,second});
});
test('Foreign surname, stable full name and annual budget caps in 2026-compatible future model',()=>{
 const start=JSON.stringify(d.base),r=market(2051,'foreign-cap'),r2=market(2050,'foreign-cap');
 assert.strictEqual(T.future(d.base,2026,1,d.rookies,d.config),d.base);
 assert.equal(JSON.stringify(d.base),start);
 assert.deepEqual(r.timeline.foreignContracts.filter(x=>x.year<=2050),r2.timeline.foreignContracts);
 const fc=r.timeline.foreignContracts;
 for(let year=2027;year<=2051;year++)for(const club of r.clubs){
   const own=fc.filter(x=>x.year===year&&x.club===club.id);
   assert.equal(own.length,4);
   const ordinary=own.filter(x=>x.category==='ordinary'),asia=own.filter(x=>x.category==='asia');
   assert.equal(ordinary.length,3);assert.equal(asia.length,1);
   assert.ok(ordinary.reduce((a,p)=>a+p.totalUSD,0)<=4000000+ordinary.reduce((n,p)=>n+p.renewalYears*100000,0));
   for(const p of own){
     assert.equal(p.totalUSD,p.salaryUSD+p.signingBonusUSD+p.optionUSD+p.transferFeeUSD);
     if(p.category==='asia')assert.ok(p.totalUSD<=200000+p.renewalYears*100000);
     else if(!p.renewalYears)assert.ok(p.totalUSD<=1000000);
     assert.ok(p.fullName&&p.expected===true);
   }
 }
 const generated=r.players.filter(x=>x.source==='foreignSigning');
 for(const p of generated){
   const parts=p.fullName.split(' ');
   assert.equal(parts.length,2);assert.ok(p.foreignNation);
   assert.equal(p.name,['JP','TW'].includes(p.foreignNation)?parts[0]:parts[1]);
   assert.equal(p.displayName,"'51 "+p.name);assert.equal(p.personId,p.id);
   if(p.foreignCategory==='asia')assert.ok(p.priorAsianLeague&&['JP','TW','AU'].includes(p.foreignNation));
 }
 assert.ok(generated.length>0);
 const full=new Map();
 fc.filter(x=>x.id.startsWith('foreign-')).forEach(p=>{
   if(full.has(p.id))assert.equal(full.get(p.id),p.fullName);
   else full.set(p.id,p.fullName);
 });
 assert.equal(new Set(full.values()).size,full.size,'distinct full names across fictional careers');
});
