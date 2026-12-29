'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync(require('node:path').join(__dirname,'..','index.html'),'utf8');
function fixture(){
 const c=vm.createContext({});
 const a=src.indexOf('function n9ReachableRelayCutoffs('),b=src.indexOf('// 중계 송구 중 공 위치',a),m=src.indexOf('function playMover('),n=src.indexOf('// 화면: 주자',m);
 assert.ok(a>=0&&b>a&&m>=0&&n>m);
 vm.runInContext(`const FP={'2B':[8,0,34],SS:[-8.5,0,33]}, BASES=[[19.4,0,19.4],[0,0,38.8],[-19.4,0,19.4]],HOME=[0,0,0];
 const lerp=(a,b,t)=>a+(b-a)*t, bagDistance=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]),runS=(t,v,acc=.45)=>t<=0?0:t<acc?v*t*t/(2*acc):v*(t-acc/2);
 `+src.slice(a,b)+src.slice(m,n),c);
 return c;
}
function example(){return {tgt:1,held:'SS',kind:'hit',legs:[{a:[21.20699,1.3,99.77105],b:[12.81618,1.25,75.64709],t0:2.8,t1:4.6625257},{a:[12.81618,1.3,75.64709],b:[.22996,1.25,39.46115],t0:5.0625257,t1:7.0272611}],mv:{'2B':{to:[12.81618,0,75.64709],start:1.1789494,from:[7.26204,0,34.16523],v:6.8,catchAt:4.6625257,throwAt:5.0625257},SS:{to:[.22996,0,39.46115],start:.9063063,v:6.8,catchAt:7.0272611,tag:true}},bat:{K:[[0,0],[3.808,27.44],[7.072,54.88]]}}}
function check(p){
 const c=fixture();c.p=p;
 vm.runInContext('n9ReachableRelayCutoffs(p)',c);
 return vm.runInContext('p.legs.map(l=>{const hit=Object.entries(p.mv).find(([k,m])=>m.catchAt===l.t1);return hit?bagDistance(playMover(hit[1],hit[0],l.t1).p,l.b):Infinity})',c)
}
test('unreachable 2B actual relay becomes reachable without changing release/arrival times or runner result',()=>{
 const p=example(),before=structuredClone(p);
 assert.ok(check(p).every(x=>x<.001));
 assert.ok(p.legs[0].b[2]<60);
 assert.equal(p.legs[0].b[2],p.legs[1].a[2]);assert.equal(p.legs[0].b[0],p.legs[1].a[0]);
 assert.deepEqual(p.legs.map(x=>[x.t0,x.t1]),before.legs.map(x=>[x.t0,x.t1]));
 assert.deepEqual(p.legs[1].b,before.legs[1].b);
 assert.deepEqual(p.bat,before.bat);
});
test('cutoff-only throw is reachable and keeps its original no-play result',()=>{
 const p=example();p.legs.length=1;p.held='2B';p.mv['2B'].throwAt=null;p.mv.SS.catchAt=null;
 assert.ok(check(p)[0]<.001);assert.equal(p.legs.length,1);assert.equal(p.held,'2B');assert.equal(p.legs[0].t1,4.6625257);
});
test('direct base targets untouched even when cutoff path is modified',()=>{
 const p=example();const f=structuredClone(p.legs[1].b);check(p);assert.deepEqual(p.legs[1].b,f);
});
test('noncompetitive near-instant cutoff extends only its own flight to limit speed',()=>{
 const p=example();p.legs.length=1;p.held='2B';p.mv.SS.catchAt=null;
 const l=p.legs[0];l.t0=.5;l.t1=.51;
 const m=p.mv['2B'];m.start=.6;m.catchAt=.51;m.throwAt=null;
 assert.ok(check(p)[0]<.001);
 const speed=Math.hypot(l.b[0]-l.a[0],l.b[2]-l.a[2])/(l.t1-l.t0);
 assert.ok(speed<=32+1e-8);assert.ok(l.t1>.51);assert.equal(m.catchAt,l.t1);assert.equal(p.held,'2B');
});
