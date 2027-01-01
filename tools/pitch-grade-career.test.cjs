'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const vm=require('node:vm'), {spawnSync}=require('node:child_process');
const C=require('../career/core/create.js'), E=require('../career/core/events.js'), {createRng}=require('../career/core/rng.js');
const T=require('../career/data/tuning.json'), league=require('../career/data/alias-league.json'), table=require('../career/data/events.json');
const Engine=require('../career/engine/sim.js');
const PG=require('../assets/pitch-grade.js');
const real=vm.runInNewContext(spawnSync('python3',['tools/alias_engine.py'],{encoding:'utf8'}).stdout,{Math,Object,Array,Map,Number,isFinite,isNaN,JSON});
const engine=Engine.create({real,tuning:T,league});
const p=(rows)=>({role:'P',prole:'SP',stats:{control:65,stuff:65,velo:150},pitches:rows,skills:[]});
const event=table.events.find(q=>q.id==='relief_bases_loaded');
const live=rows=>engine.live({rng:createRng('grade-check'),player:p(rows),playerTeam:league.clubs[0].id,event});
test('career old saves get grade and usage without changing trained levels, including new special pitch codes',()=>{
 const rows=C.pitchRows([{id:'ff',lv:90},{id:'mt',lv:74},{id:'yp',lv:77},{id:'kn',lv:30,off:true}],T);
 assert.deepEqual(rows.map(r=>[r.id,r.lv,r.g]),[['ff',90,'S'],['mt',74,'B'],['yp',77,'A'],['kn',30,'C']]);
 assert.equal(rows.reduce((s,q)=>s+Math.round(q.u*10),0),1000);
 assert.equal(rows[3].u,0);
 const l=live(rows);
 assert.equal(l.pitches.length,3);
 assert.deepEqual(l.pitches.map(q=>q.id),['ff','mt','yp']);
 assert.equal(l.pitches.find(q=>q.id==='mt').grade,'S','unique pitch locked to S');
});
test('grade changes both actual dispersion and actual stuff at equal pitcher base stats and random seed',()=>{
 const s=live([{id:'ff',lv:96}]), c=live([{id:'ff',lv:31}]);
 assert.ok(s.aimSd('ff')<c.aimSd('ff'));
 const a=s.pitch('ff',{x:0,y:.7}).pitch,b=c.pitch('ff',{x:0,y:.7}).pitch;
 assert.equal(a.grade,'S');assert.equal(b.grade,'C');
 assert.equal(a.S-b.S,PG.delta.S.stuff-PG.delta.C.stuff);
 assert.ok(Math.abs(a.x)<Math.abs(b.x));assert.equal(a.velo,b.velo);
});
test('targeted training strengthens only selected pitch and injured repertoire remains unselected',()=>{
 const player=p([{id:'ff',lv:93},{id:'sl',lv:74},{id:'ch',lv:55}]);
 const up=E.applyPlayer(createRng(19),player,{pitchImprove:{id:'sl',range:[4,4]}},T,{});
 assert.equal(up.log.pitchImprove.from,'B');assert.equal(up.log.pitchImprove.to,'A');
 assert.deepEqual(up.player.pitches.map(q=>q.lv),[93,78,55]);
 const hurt=E.applyPlayer(createRng(19),up.player,{pitchHurt:{drop:[10,10]}},T,{});
 assert.equal(hurt.player.pitches.length,3);assert.equal(hurt.player.pitches.filter(q=>q.off).length,1);
 assert.equal(live(hurt.player.pitches).pitches.length,2);
 assert.equal(hurt.player.pitches.reduce((s,q)=>s+Math.round(q.u*10),0),1000);
});
test('career projected starter portfolios have identity-specific pitches and usage with real baseline immutable',()=>{
 const timeline=require('../career/core/timeline.js');
 const next=timeline.future(league,2051,'grade-pool',[],{});
 const generated=next.players.concat(next.prospects||[]).filter(q=>q.isP&&['fictionalDraft','foreignSigning','replacement'].includes(q.source));
 assert.ok(generated.length>20);
 const patterns=new Set();
 for(const q of generated){
   assert.ok(q.arsenal.length>=2&&q.arsenal.length<=6);
   assert.equal(q.arsenal.reduce((s,r)=>s+Math.round(r.u*10),0),1000);
   assert.ok(q.arsenal.every(r=>r.source==='game-estimate'&&PG.id(r.n)&&'SBAC'.includes(r.g)));
   patterns.add(q.arsenal.map(r=>r.n+':'+r.u).join('|'));
 }
 assert.ok(patterns.size>generated.length*.9);
});
