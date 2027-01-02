'use strict';
const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),test=require('node:test');
const Ground=require('../assets/ground-physics.js');
const x=vm.createContext({G:{},st:{mode:'inplay'},document:{hidden:false},$:()=>({animate(){}}),matchMedia:()=>({matches:false}),humanBat:()=>false});
vm.runInContext(fs.readFileSync(require.resolve('../assets/nine-batting.js'),'utf8')+';this.B=NineBat;',x);
const p={name:'포심',sz:{lo:.5,hi:1.1},ty:.92,zone:true};
test('normal uncalled stays neutral and does not modify physics',()=>{
 const k={evB:106,evP:30,evSd:9,evQ:45,laSd:24,laB:8},before={...k};
 const a=x.B.plan(1,'',p);assert.equal(a.window,1);x.B.adjust(k,a,1,1,1);assert.deepEqual(k,before);
 assert.ok(x.B.plan(0,'',p).window>1&&x.B.plan(2,'',p).window<1)
});
test('a single pitch or height decision is based on the actual pitch and zone',()=>{
 for(const g of ['포심','높게'])assert.ok(x.B.plan(1,g,p).window>1);
 for(const g of ['슬라이더','가운데','낮게'])assert.ok(x.B.plan(1,g,p).window<1);
 assert.equal(x.B.plan(1,'높게',{...p,zone:false}).read,-1);
 assert.equal(x.B.plan(1,'낮게',{...p,ty:.53}).read,1);
});
test('hit stop gates only draws at 40 and 80 ms, without mutating game state',()=>{
 for(const [kind,d] of [['hr',80],['solid',40],['k',0],['weak',0]]){
 x.B.impact(kind);assert.ok(x.B.renderAt(100));if(d)assert.equal(x.B.renderAt(100+d-1),false);assert.ok(x.B.renderAt(100+d));
 assert.deepEqual(x.st,{mode:'inplay'});assert.deepEqual(x.G,{})
 }
});
test('short toss flight is monotone and returns to original speed at six metres',()=>{
 let prev=0;for(let i=1;i<=600;i++){const t=Ground.throwFlight(i/100);assert.ok(t>prev);prev=t}
 assert.ok(Ground.throwFlight(1)>.07);assert.equal(Ground.throwFlight(6),.2);
});
test('soft contact has continuous forward motion up to fielding',()=>{
 for(const mode of ['normal','weak','bunt','bad']){
 const f=Ground.track({speed:16,vertical:-1,mode}).frames;
 for(let i=1;i<f.length;i++){assert.ok(f[i][3]>=f[i-1][3]);assert.ok(f[i][2]>=0)}
 }
});
