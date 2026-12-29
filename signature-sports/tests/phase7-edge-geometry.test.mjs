import test from 'node:test';
import assert from 'node:assert/strict';
import { Mesh,rigGeometry } from '../app/play/gpu-world.mjs';
import {newPose} from '../app/court/people.mjs';
const kit={main:'#990000',short:'#eeeeee',skin:'#c39371',shoe:'#222222',sock:'#ffffff',trim:'#f0b13b',ink:'#ffffff',hair:'#262021',style:'buzz',width:1};
const xyz=a=>[...a].map(v=>Number(v.toFixed(6))).join(',');
test('continuous bent limb rings share vertex normals across skin/jersey transitions',()=>{
 const m=new Mesh();m.limb([[0,0,0],[0,0,.35],[.15,0,.7],[.45,.03,.9]],[.09,.08,.065,.045],[['#bb1111',7],['#ad805e',8],['#ad805e',8]],10);
 const q=m.view(),positions=new Map();
 // Side wall triangles only; endcaps intentionally have their axial normal.
 for(let i=0;i<3*2*10*30;i+=10){const pos=xyz(q.slice(i,i+3)),norm=xyz(q.slice(i+3,i+6));if(positions.has(pos))assert.equal(positions.get(pos),norm);positions.set(pos,norm);}
 assert.equal(m.n/30,76); // 3 ring intervals *20 + two cap fans *8.
});
test('player silhouette and normals are finite across both sports, all LODs and real pose extremes',()=>{
 for(const sport of ['five','eleven'])for(const px of [20,50,90])for(const state of ['idle','run','kick','reach','slide']){
  const a={x:0,y:0,id:4,no:14,h:sport==='five'?202:182,r:{power:80,rebound:75},dir:{x:0,y:-1},vx:0,vy:0},opts={sport,guard:state==='reach'},cam={c:{size:1.2},at:()=>[0,0,px]},p=newPose(a);
  if(state==='run')Object.assign(p,{run:1,step:1.15,lean:.45});
  if(state==='kick')Object.assign(p,{kick:.92,kickSide:1,twist:.2});
  if(state==='reach')Object.assign(p,{up:.9,low:.4,spread:.8});
  if(state==='slide')Object.assign(p,{slip:.8,roll:.3,kick:.9});
  const m=new Mesh();rigGeometry(m,cam,a,p,kit,opts);const q=m.view(),labels=new Set();
  for(let i=0;i<q.length;i+=10){for(let j=0;j<10;j++)assert(Number.isFinite(q[i+j]));assert(Math.abs(Math.hypot(q[i+3],q[i+4],q[i+5])-1)<1e-5);labels.add(q[i+9]);}
  for(let i=0;i<q.length;i+=30){const u=[q[i+10]-q[i],q[i+11]-q[i+1],q[i+12]-q[i+2]],v=[q[i+20]-q[i],q[i+21]-q[i+1],q[i+22]-q[i+2]];assert(Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])>1e-9);}
  assert(labels.has(7)&&labels.has(8)&&labels.has(9));assert(m.n/30<=(px===20?760:px===50?1400:1650),[sport,px,state,m.n/30].join(':'));
 }
});
