'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm');
const Ground=require('../assets/ground-physics.js'),src=fs.readFileSync(require('path').join(__dirname,'../index.html'),'utf8');
const extract=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
const I=[{k:'P',x:0,z:18.4},{k:'1B',x:16.5,z:24},{k:'2B',x:8,z:34},{k:'SS',x:-8.5,z:33},{k:'3B',x:-16.5,z:23}].map(f=>({...f,speed:3.7425,reaction:.25})),O=[{k:'LF',x:-38,z:68},{k:'CF',x:0,z:90},{k:'RF',x:38,z:68}].map(f=>({...f,speed:8,reaction:.35}));
const throwT=(k,l)=>.36+Math.hypot(l[0]-19.4,l[2]-19.4)/30;
test('ordinary effort missed grounder identified, clean pickup and fast runner are not errors',()=>{
 let routine=null,clean=0,difficult=0,missed=0;
 for(let a=-44;a<=44;a+=2)for(let speed=15;speed<=50;speed+=2)for(let vertical of [-12,-6,-2,2]){
   const defs=I.filter(f=>f.k!=='P'||Math.abs(a)<20),S=Ground.track({angle:a,speed,vertical}).frames,p=Ground.pickup(S,defs.concat(O));
   const m=Ground.routineMiss(S,defs,p,4,throwT);
   if(m){routine={S,defs,p,m};missed++;assert.ok(m.t+.7<=p.t);assert.ok(m.t+throwT(m.k,m.land)+.42<4);assert.ok(Math.hypot(m.land[0],m.land[2])<=42);assert.equal(Ground.routineMiss(S,defs,m,4,throwT),null);}
   else{if(p.t+throwT(p.k,p.land)<4)clean++;else difficult++}
 }
 assert.ok(routine);assert.ok(missed<3240*.03);assert.ok(clean>1000);assert.ok(difficult>100);
 assert.equal(Ground.routineMiss(routine.S,routine.defs,routine.p,.1,throwT),null);
 console.log({missed,clean,difficult,total:3240})
});
const E=vm.createContext({Math,BASES:[[19.4,0,19.4],[0,0,38.8],[-19.4,0,19.4]],HOME:[0,0,0],FP:Object.fromEntries(I.concat(O,[{k:'C',x:0,z:-1.3}]).map(x=>[x.k,[x.x,0,x.z]])),INFIELDERS:I.map(x=>x.k).concat('C'),BAL:{ifThr:19.5,thrV:13.7134,relayD:55},lerp:(a,b,t)=>a+(b-a)*t,bagDistance:(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]),kfEnd:k=>k.at(-1)[0]});
vm.runInContext(extract('function errRelay(p,h,pl)','function playBall('),E);
test('missed ball picked and returned immediately; safe runner not shown as phantom tag',()=>{
 for(const k of ['1B','2B','SS','3B','P','C']){
  const h={land:E.FP[k],fielder:k,T:.8,fum:{dx:0,dz:1},th:0};
  for(const d of [0,1,2,3]){
   const p={mv:{},R:d>0?[{d,K:[[0,0],[5,20]]},null,null]:[null,null,null],bat:{K:[[0,0],[5,27.4]]},legs:[]};
   const pl={bat:0},end=E.errRelay(p,h,pl);
   assert.ok(p.legs.length);assert.ok(p.rel>=h.T+1.2);assert.ok(end>=p.legs.at(-1).t1);assert.ok(p.mv[k]===undefined);assert.equal(p.pickAt,h.T+1.2);
   assert.ok(p.rel<5.1,'no delayed throw to manufacture a safe call');
   const last=p.legs.at(-1),bag=d===3?E.HOME:E.BASES[d];
   if(last.t1<5.12){assert.ok(E.bagDistance(last.b,bag)>3.8);assert.equal(Object.values(p.mv).at(-1).tag,false);}
  }
 }
});
test('model records reachable miss as an error and never grants a hit on error branch',()=>{
 const mark=extract('  // A genuine infield hit stays a hit.','  if(o.err==null&&G)');
 const m={k:'SS',t:1.2,land:[-8,0,30]},o={routineMiss:m,groundPath:[],res:'2B',how:'GB',pick:{},ipr:true,line:true};
 vm.runInNewContext(mark,{o,G:{},Math});assert.equal(o.err,true);assert.equal(o.res,'OUT');assert.equal(o.fielder,'SS');assert.equal(o.T,m.t);assert.equal(o.pick,undefined);assert.equal(o.ipr,undefined);
 const genuine={...o,routineMiss:null,res:'1B',err:false};vm.runInNewContext(mark,{o:genuine,G:{},Math});assert.equal(genuine.res,'1B');
 const trait={routineMiss:m,groundPath:[],res:'2B',trait:'특성',err:false};vm.runInNewContext(mark,{o:trait,G:{},Math});assert.equal(trait.res,'2B');
 assert.match(src,/else if\(h\.err!=null\?h\.err:errRoll\(h\)\)\{b\.st\.ab\+\+;G\.eo=.*teamErr\(\)/);
 assert.match(src,/B\[0\]=Object\.assign\(\{\},me,\{ue:true\}\)/);
 assert.match(src,/if\(pl\.kind==='hit'&&h\.groundPath&&h\.how==='IFH'&&!p\.legs\.length/);
});
