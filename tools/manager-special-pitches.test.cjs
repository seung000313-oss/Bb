'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.resolve(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8'),J=f=>JSON.parse(read(f));
const {api:A,data,tuning:T,save}=require('./sim/manager-load.cjs')(),P=A.P,MX=A.match,CAT=J('manager/data/pitches.json').list;
const ids=Object.fromEntries(CAT.map(p=>[p.id,p])), byName=Object.fromEntries(CAT.map(p=>[p.label,p.id]));
const profile=require('../manager/ui/profile.js'),raw=J('data/player-db.json').players;
const stock=data.players.filter(p=>p.isP), special=['r0052','r0368'];
const open=w=>{while(w.fa.d<T.fa.days)A.coachMarket(w);A.coachMarket(w);assert.equal(A.openSeason(w),'');return w};
test('27 manager pitch IDs match every main game pitch name and every actual stock player card',()=>{
 const h=read('index.html'),pitches=h.slice(h.indexOf('const PITCHES=['),h.indexOf(']].map(([n,s,bx,by,k,rev,sig])')+2);
 const names=Array.from(pitches.matchAll(/\['([^']+)',/g),m=>m[1]);assert.equal(names.length,27);assert.deepEqual([...names].sort(),Object.keys(byName).sort());
 for(const id of CAT.map(p=>p.id))assert.equal(P.pitchName(id),ids[id].label);
 for(const p of stock){const d=raw.find(r=>r.dbId===p.rankCardKey);assert.ok(d,p.name);const exp=[...new Set((d.arsenal||[]).map(a=>byName[a.n]).filter(Boolean))]; if(exp.length)assert.deepEqual(p.ars,exp,p.name);}
 assert.deepEqual(stock.find(p=>p.id==='r0052').ars,['mt','fc','mw','fk']);assert.deepEqual(stock.find(p=>p.id==='r0368').ars,['yp','ft','cu','ff']);
 const career=J('career/data/tuning.json').pitches.list;assert.equal(career.length,10);for(const p of career){assert.deepEqual({...ids[p.id],label:p.label},p);}
});
test('legacy saves rebase exact stock repertoire; preserve trade, OVR, training and unrelated generated player repertoire',()=>{
 const w=A.create('c03','legacy-special');const p=w.players.r0052,p2=w.players.r0368;delete p.rankCardKey;p.ars=['ft','fc','sl','fk'];p.club='c03';p.control=97;
 p2.ars=['ch','ft','cu','ff'];p2.stuff=91;const q=Object.values(w.players).find(p=>p.isP&&p.foreignGenerated);assert.ok(q);q.ars=['ff','sw','sw','xx','constructor'];
 const r=save.load(JSON.stringify(w),A);assert.ok(r.ok,r.error);A.use(r.value);
 assert.deepEqual(r.value.players.r0052.ars,['mt','fc','mw','fk']);assert.equal(r.value.players.r0052.club,'c03');assert.equal(r.value.players.r0052.control,97);
 assert.deepEqual(r.value.players.r0368.ars,['yp','ft','cu','ff']);assert.equal(r.value.players.r0368.stuff,91);
 assert.deepEqual(r.value.players[q.id].ars,['ff','sw']);assert.equal(P.pitchName('constructor'),'');
});
test('simulated manager matches actually throw all three stock signatures; logs reflect real trace and survive save',()=>{
 const w=open(A.create('c03','signature-matches')),g=A.mine(w),seen={mt:0,mw:0,yp:0};assert.ok(g);let example;
 for(const id of special){
  const p=w.players[id],repertoire=p.ars;
  for(let i=0;i<25;i++){const m=A.openMatch(w);m.seed+=':'+id+':'+i;m.t[1].p=m.t[1].sp=id;m.t[1].pc={[id]:0};const out={};const e=MX.step(m,null,out);
   for(const c of out.trace){assert.ok(repertoire.includes(c.id),JSON.stringify(c));assert.ok(c.v>60&&c.v<170);if(c.id in seen)seen[c.id]++;}
   if(out.trace.length){const last=out.trace.at(-1);assert.equal(e.pitch,last.id);assert.equal(e.pitchVelo,last.v);const s=save.loadMatch(JSON.stringify(m),w,A);assert.ok(s.ok,s.error);assert.equal(s.value.log.at(-1).pitch,last.id);assert.equal(s.value.log.at(-1).pitchVelo,last.v);if(last.id in seen)example=e;}
   else assert.equal(e.pitch,undefined);
  }
 }
 for(const [id,n] of Object.entries(seen))assert.ok(n>0,id+': '+n);
 assert.ok(example);console.log('actual manager special-pitch deliveries:',seen);
});
test('profile, text commentary and watch use exact pitch names, all 27 including movement-enabled main game names',()=>{
 const watch=read('manager/ui/watch.js'),app=read('manager/ui/app.js'),calls=[];
 const ctx={DATA:{engine:{...J('career/data/tuning.json'),pitches:{list:CAT}}},G:{balls:0,strikes:0,paP:[]},st:{pitch:{sz:{lo:.4,hi:1,w:.2}}},S:{},SLOW:1,NOW:1,clamp:(v,l,h)=>Math.max(l,Math.min(h,v)),n9CurrentZone:()=>({lo:.4,hi:1,w:.2}),startPitch:o=>{calls.push(o)},renderPList:()=>{},C:{players:P},name:id=>id};vm.createContext(ctx);
 vm.runInContext(watch.slice(watch.indexOf('  var CATALOG'),watch.indexOf('  var COVER'))+watch.slice(watch.indexOf('  function count('),watch.indexOf('  // Use bounded active frame')),ctx);
 vm.runInContext(app.slice(app.indexOf('  function word('),app.indexOf('  // ---- 저장 ----')),ctx);
 for(const p of CAT){const c={id:p.id,x:0,y:.8,v:142+p.dv,k:'B'};ctx.count(c);ctx.pitch(c);assert.equal(ctx.G.paP.at(-1).n,p.label);assert.equal(calls.at(-1).name,p.label);assert.equal(ctx.st.pitch.velo,c.v);assert.match(ctx.evText({id:'타자',res:'K',pitch:p.id,pitchVelo:c.v}),new RegExp(p.label+' '+c.v+'km/h'));assert.equal(profile.pitchData({ars:[p.id],stuff:80},null,2.6).rows[0].name,p.label);}
 assert.doesNotMatch(ctx.evText({id:'타자',res:'BB',pitch:'constructor'}),/constructor/);assert.equal(calls.length,27);
});
test('manager engine accepts all 27 catalog IDs without ordinary-pitch fallback',()=>{
 const w=open(A.create('c03','all-pitch-catalog')),p=Object.values(w.players).find(p=>p.isP&&p.foreignGenerated);assert.ok(p);
 for(const kind of CAT){p.ars=[kind.id];let traces=0;
  for(let i=0;i<3;i++){const m=A.openMatch(w);m.seed+=':full:'+kind.id+':'+i;m.t[1].p=m.t[1].sp=p.id;m.t[1].pc={[p.id]:0};const out={};MX.step(m,null,out);for(const c of out.trace){assert.equal(c.id,kind.id);assert.ok(Number.isFinite(c.v));traces++;}}
  assert.ok(traces,kind.label);
 }
});
