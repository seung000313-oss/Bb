'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.resolve(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8'),watch=read('manager/ui/watch.js'),app=read('manager/ui/app.js'),bundle=read('assets/manager.js');
test('manager bundle is synchronized with both canonical sources',()=>{for(const src of [watch,app])assert.ok(bundle.includes(src.trimEnd()+';'))});
const code=watch.slice(watch.indexOf('  function clockStep('),watch.indexOf('  function tick()'));
const c={};vm.createContext(c);vm.runInContext(code,c);
test('new scene with no previous clock cannot rewind after a long text-only interval',()=>{assert.equal(c.clockStep(3000,0,1),0);assert.match(watch,/function play\(o, done, failed\) \{\s*last = 0/);assert.match(watch,/seed = m.seed;[^\n]+last = 0/);assert.match(watch,/stop\(\); on = false;[^\n]+last = 0/);});
test('visible 0.8 second frames progress at least half a simulated second rather than 0.05',()=>{for(let i=1;i<20;i++){let d=.8,adj=c.clockStep(i*d+1,(i-1)*d+1,1);assert.ok(Math.abs(d-adj-.5)<1e-8)}});
test('normal frame at 2× advances twice the measured time; hidden-sized gap is bounded',()=>{assert.ok(Math.abs(c.clockStep(1.02,1,2)+.02)<1e-8);assert.equal(c.clockStep(100,1,1),98.5)});
test('invalid replay timing falls back once to already committed text outcome',()=>{
 const ctx={S:{g:{},at:0,failed(){ctx.failed++}},G:null,last:0,speed:1,NOW:1,N9_POFF:0,st:{mode:'flight',until:NaN},performance:{now:()=>1000},document:{hidden:false},anyOpen:()=>false,console:{warn(){}},failed:0};ctx.G=ctx.S.g;
 vm.createContext(ctx);vm.runInContext(watch.slice(watch.indexOf('  function clockStep('),watch.indexOf('  function next()')),ctx);
 ctx.tick();ctx.tick();assert.equal(ctx.failed,1);assert.equal(ctx.S,null);assert.match(app,/VW.mode='text'; vsave\(\); Watch.leave\(\); over\(false\); V.stop=.*after\(e,true\)/);
});
