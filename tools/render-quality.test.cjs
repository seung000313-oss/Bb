const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8'),engine=fs.readFileSync(path.join(root,'engine/pc-three.js'),'utf8');
const src=html.slice(html.indexOf("const N9_GRAPHICS_KEY="),html.indexOf('/* 화면 설정: 경기 화면에 띄울 요소.'));
function boot(stored){const state={v:stored},ctx=vm.createContext({LS:{get:()=>state.v,set:(k,v)=>state.v=v},window:{},resize:()=>{},N9E3:{}});vm.runInContext(src,ctx);return {ctx,state,call:expr=>vm.runInContext(expr,ctx)}}
test('invalid settings normalize; quality and fps retained',()=>{const x=boot({quality:'junk',fps:999});assert.equal(x.call('N9_GRAPHICS.quality'),'normal');assert.equal(x.call('N9_GRAPHICS.fps'),60);x.call('n9SetGraphics({quality:"high",fps:120})');assert.equal(x.state.v.quality,'high');assert.equal(x.state.v.fps,120);assert.equal(boot(x.state.v).call('N9_GRAPHICS.fps'),120)});
test('30/60/120 targets at 120Hz host and no burst on stall',()=>{for(const fps of [30,60,120]){const x=boot({quality:'normal',fps});const n=x.call('Array.from({length:240},(_,i)=>n9RenderDue(i*1000/120)).filter(Boolean).length');assert.ok(Math.abs(n-fps*2)<=1);assert.equal(x.call('n9RenderDue(10000)'),true);assert.equal(x.call('n9RenderDue(10001)'),false)}});
test('120 target naturally limited by 60Hz host',()=>{const x=boot({quality:'high',fps:120});assert.equal(x.call('Array.from({length:60},(_,i)=>n9RenderDue(i*1000/60)).filter(Boolean).length'),60)});
test('rendering budget caps pixels and quality increases resolution',()=>{const x=boot();const px=x.call('[...["low","normal","high"].map(q=>n9GraphicsDpr(390,844,3,true,q))]');assert.ok(px[0]<px[1]&&px[1]<px[2]);assert.ok(x.call('n9GraphicsDpr(3840,2160,3,false,"high")**2*3840*2160')<=10000000.1)});
test('3D stadium curves, anti-alias and homers use different radius',()=>{assert.match(engine,/high:\{curve:LITE\?1.5:2,tex:2,aniso:16,arc:.25\}/);assert.match(engine,/quality==="high"\?\.25:\.5/);assert.match(engine,/hr \? BALL_R : n9VisualBallRadius\(px\)/);assert.match(html,/n9BallVisualRadius\(q.k\)/);assert.match(html,/if\(N9_PAUSE==null\)\{n9AimHold\(\);update\(\)\}if\(n9RenderDue\(ts\)&&ts-n9DefenseRenderAt>500\)/);assert.match(html,/n9BindGraphics\(el.querySelector\('#viewGraphics'\)\)/);assert.match(html,/n9BindGraphics\(el.querySelector\('#settingsGraphics'\)\)/)});
test('120hz native pixel budget instead of duplicate supersampling, normal modes remain unchanged',()=>{
 const s=engine.slice(engine.indexOf('let fastRefresh='),engine.indexOf('function configureRefresh('));
 const x=vm.createContext({LITE:false,quality:'high',window:{devicePixelRatio:1}});vm.runInContext(s,x);
 const calc=expr=>vm.runInContext(expr,x);
 assert.equal(calc('n9FrameBudget({DPR:1.5,W:1280,H:720},false)'),1.5);
 assert.equal(calc('n9FrameBudget({DPR:1.5,W:1280,H:720},true)'),1);
 calc('window.devicePixelRatio=2');
 assert.ok(calc('n9FrameBudget({DPR:3,W:3840,H:2160},true)**2*3840*2160')<=2200000.01);
 assert.match(engine,/rt\.samples!==samples/);assert.match(engine,/const samples=on\?0:4/);
 assert.match(engine,/u\.taps\.value=fastRefresh\?8:16/);assert.match(engine,/u\.taps\.value=fastRefresh\?6:12/);
 assert.match(engine,/renderer\.shadowMap\.autoUpdate=!fastRefresh/);
 assert.match(engine,/clock-lastShadow>=1\/60/);
 assert.match(engine,/fieldMotion \|\| fastRefresh/);
});
test('120hz scale requires measured sustained load, restores only with ample headroom',()=>{
 const s=engine.slice(engine.indexOf('let fastRefresh='),engine.indexOf('function configureRefresh('));
 const x=vm.createContext({LITE:false,quality:'high',window:{devicePixelRatio:1}});vm.runInContext(s,x);
 const calc=expr=>vm.runInContext(expr,x);
 for(let i=0;i<3;i++)assert.equal(calc('n9AdjustRefresh(12)'),false);
 assert.equal(calc('n9AdjustRefresh(12)'),true);assert.equal(calc('refreshStep'),1);
 assert.equal(calc('n9FrameBudget({DPR:1.5,W:1280,H:720},true)'),.9);
 for(let i=0;i<15;i++)assert.equal(calc('n9AdjustRefresh(4)'),false);
 assert.equal(calc('n9AdjustRefresh(4)'),true);assert.equal(calc('refreshStep'),0);
 calc('for(let i=0;i<60;i++)n9AdjustRefresh(15)');assert.equal(calc('refreshStep'),3);
 assert.equal(calc('n9FrameBudget({DPR:1.5,W:1280,H:720},false)'),1.5);
 calc('resetRefresh()');assert.equal(calc('refreshStep'),0);
});
test('60↔120 changes HDR buffers and shadow allocations once, restores original resources',()=>{
 const s=engine.slice(engine.indexOf('let fastRefresh='),engine.indexOf('const PC_EDITION'));
 const x=vm.createContext({LITE:false,quality:'high',window:{devicePixelRatio:1},lastD:1,composer:{renderTarget1:{samples:4,disposals:0,dispose(){this.disposals++}},renderTarget2:{samples:4,disposals:0,dispose(){this.disposals++}}},sunLight:{shadow:{map:{dispose(){}},mapSize:{x:4096,y:4096,set(x,y){this.x=x;this.y=y}}}}});
 vm.runInContext(s,x);const calc=expr=>vm.runInContext(expr,x);
 calc('configureRefresh(true)');assert.equal(calc('composer.renderTarget1.samples'),0);assert.equal(calc('sunLight.shadow.mapSize.x'),3072);assert.equal(calc('lastD'),0);
 calc('configureRefresh(true)');assert.equal(calc('composer.renderTarget1.disposals'),1);
 calc('configureRefresh(false)');assert.equal(calc('composer.renderTarget1.samples'),4);assert.equal(calc('sunLight.shadow.mapSize.x'),4096);assert.equal(calc('composer.renderTarget1.disposals'),2);
});
