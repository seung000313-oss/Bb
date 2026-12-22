'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ROOT=path.join(__dirname,'..'),records=require('../career/core/records.js');
const build=fs.readFileSync(path.join(ROOT,'tools/build_career_real.py'),'utf8'),html=fs.readFileSync(path.join(ROOT,'index.html'),'utf8');
const source=build.slice(build.indexOf('    function decorateSeasonCards('),build.indexOf('    function historyRng('));
function bridge(league,board){
 let calls=0;const ctx={flow:{seasonRanks(){calls++;return board}},seasonBundle(){return {league}},D:{league},C:{records},Map};
 vm.createContext(ctx);vm.runInContext(source,ctx);
 return {run:ctx.decorateSeasonCards,calls:()=>calls};
}
function roster(lineup,pitchers,bench=[]){return {lineup,bench,pitchers}}
test('career native cards use exactly the same season ranking board for own and opponent, independent of original card stats',()=>{
 const league={players:[
  {id:'b1',club:'mine',name:'동명이인',dbId:'b-1'},{id:'b2',club:'mine',name:'동명이인',dbId:'b-2'},
  {id:'p1',club:'rival',name:'상대 투수',isP:true,dbId:'p-1'},
  {id:'b3',club:'rival',name:'상대 타자',rankCardKey:'b-3'},{id:'never',club:'rival',name:'미출장',isP:true},
  {id:'new-7',club:'rival',name:'새 외국인',isP:true}
 ]};
 const board={bat:[{id:'me',stats:{g:4,pa:20,ab:18,h:6,hr:1,rbi:3}},{id:'b2',stats:{g:8,ab:30,h:7,hr:0}},{id:'b3',stats:{g:7,ab:30,h:5,hr:2}}],pit:[{id:'p1',stats:{g:4,outs:27,er:1,w:1}},{id:'new-7',stats:{g:3,outs:9,er:2,hld:1}}]};
 const before=JSON.stringify({league,board}), f=bridge(league,board);
 const mine=roster([{name:'동명이인',dbId:'b-2',avg:.999,hr:999},{name:'동명이인'}],[]);
 const rival=roster([{name:'상대 타자',dbId:'b-3',avg:.999,hr:999}], [{name:'상대 투수',dbId:'p-1',era:99},{name:'미출장'},{name:'새 외국인',dbId:'career-season:new-7'}]);
 const own={name:'내 선수',careerLock:true};
 f.run({player:{}},'mine',mine,'rival',rival,own,'B');
 assert.equal(f.calls(),1);
 assert.deepEqual(own.careerSeasonStats,records.batBlock(board.bat[0].stats));
 assert.deepEqual(mine.lineup[0].careerSeasonStats,records.batBlock(board.bat[1].stats));assert.equal(mine.lineup[1].careerSeasonStats,undefined);
 assert.deepEqual(rival.lineup[0].careerSeasonStats,records.batBlock(board.bat[2].stats));
 assert.deepEqual(rival.pitchers[0].careerSeasonStats,records.pitBlock(board.pit[0].stats));assert.equal(rival.pitchers[1].careerSeasonStats.g,0);
 assert.deepEqual(rival.pitchers[2].careerSeasonStats,records.pitBlock(board.pit[1].stats));
 assert.equal(rival.lineup[0].avg,.999);assert.equal(rival.pitchers[0].era,99);
 assert.equal(JSON.stringify({league,board}),before,'ranking and roster source not mutated');
});
test('unavailable career rankings never fall back to real card data; own pitching uses same ranking board',()=>{
 const league={players:[]}, m=roster([],[]), r=roster([],[]), own={careerLock:true,era:0.77};
 bridge(league,null).run({player:{}},'m',m,'r',r,own,'P');assert.equal(own.careerSeasonStats,undefined);
 const f=bridge(league,{bat:[],pit:[{id:'me',stats:{g:2,outs:18,er:2,sv:1}}]});f.run({player:{}},'m',m,'r',r,own,'P');
 assert.equal(own.careerSeasonStats.era,3);assert.equal(own.careerSeasonStats.sv,1);
 const ctx={};vm.createContext(ctx);vm.runInContext(html.slice(html.indexOf('function n9CareerSeasonCard('),html.indexOf('function n9CardDetail(')),ctx);
 assert.match(ctx.n9CareerSeasonCard(own,'p'),/ERA 3\.00.*1세/);
 assert.equal(ctx.n9CareerSeasonCard({season:{avg:.999,hr:999}},'b'),'시즌 기록 없음');
 assert.equal(ctx.n9CareerSeasonCard({careerSeasonStats:{g:0}},'b'),'시즌 미출장');
 assert.match(ctx.n9CareerSeasonCard({careerSeasonStats:records.batBlock({g:5,ab:18,h:6,hr:1,rbi:2})},'b'),/\.333.*1HR.*2타점/);
 assert.match(html,/G\.careerEvent\?n9CareerSeasonCard\(p,'p'\)/);assert.match(html,/G\.careerEvent\?n9CareerSeasonCard\(b,'b'\)/);
});
test('explicit career season toggle overrides Doctor K forced rating display only for the current game',()=>{
 assert.match(html,/RT=G\.careerEvent&&typeof G\.careerCardRt==='boolean'\?G\.careerCardRt:\(st\.cardRt\|\|rating\.dk\)/);
 assert.match(html,/G\.careerCardRt=!shown\}else st\.cardRt=!st\.cardRt;updateHUD/);
});
