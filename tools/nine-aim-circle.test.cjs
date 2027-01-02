'use strict';
const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),test=require('node:test');
let x=vm.createContext({G:{},st:{mode:'ready'},document:{hidden:false},matchMedia:()=>({matches:false})});
vm.runInContext(fs.readFileSync(require.resolve('../assets/nine-batting.js'),'utf8')+';this.B=NineBat;',x);
const B=x.B,z={w:.22,lo:.45,hi:1.05},p={name:'포심',tx:0,ty:.75,sz:z,zone:true};
test('contact ability expands world radius; contact normal power strictly narrow',()=>{
 for(let ct of [35,60,80,100,125]){
  assert(B.radius(0,ct)>B.radius(1,ct));assert(B.radius(1,ct)>B.radius(2,ct))
 }
 for(let s=0;s<3;s++)assert(B.radius(s,100)>B.radius(s,40))
});
test('course and pitch selections both lock to actual pitch, independent of appearance',()=>{
 let a=B.plan(1,{pitch:'포심',aim:{u:.5,v:.5},contact:80},p);
 let b=B.plan(1,{pitch:'슬라이더',aim:{u:0,v:0},contact:80},p);
 assert.equal(a.pitchRead,1);assert.equal(a.zoneRead,1);assert.equal(b.pitchRead,-1);assert.equal(b.zoneRead,-1);
 assert(a.window>b.window);assert(b.window>0);
 let c=B.plan(1,{pitch:'포심',aim:{u:.5,v:.5},contact:80},{...p,tx:.20,ty:1.03});
 assert.equal(c.pitchRead,1);assert.equal(c.zoneRead,-1);
});
test('screen inverse tracks world strike plane including mirrored camera',()=>{
 for(let dir of [-1,1])for(let u of [0,.1,.5,.8,1])for(let v of [0,.17,.5,.75,1]){
  const f=([x,y])=>({x:200+dir*500*x/(1-.14*y),y:560-500*y/(1-.14*y)});
  const a=B.aimPoint({u,v},z),s=f([a.x,a.y]),q=B.fromScreen(s.x,s.y,z,f);
  assert(Math.abs(q.u-u)<.001);assert(Math.abs(q.v-v)<.001);
 }
});
test('same timing quality produces power increase and contact swing decrease',()=>{
 const base={evB:105,evQ:45,evSd:9,evP:30,laSd:24,laB:8};
 const ys=[0,1,2].map(s=>{let k={...base};B.adjust(k,B.plan(s,{pitch:'',aim:{u:.5,v:.5},contact:80},p),.9,.9,.8);return k.evB;});
 assert(ys[0]<ys[1]&&ys[1]<ys[2]);
});

test('effective contact 100 in contact mode matches previous review maximum reference',()=>{
 const expected=(.115+.00165*80)*1.23;
 assert(Math.abs(B.radius(0,100)-expected)<1e-12);
 assert(B.radius(0,87)<expected);
 assert.equal(B.radius(0,125),B.radius(0,100));
});

test('check swing umpire chance increases with later second tap and later plate timing',()=>{
 const early=B.checkSwingProbability(45,-.2),late=B.checkSwingProbability(200,.12);
 assert(early>0&&late<1&&late>early);
 assert(B.checkSwingProbability(100,.1)>B.checkSwingProbability(100,-.3));
});
