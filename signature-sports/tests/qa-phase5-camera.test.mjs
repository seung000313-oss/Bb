import test from 'node:test';import assert from 'node:assert/strict';
import {createCamera as fiveCamera} from '../app/court/camera.mjs';import {createCamera as elevenCamera} from '../app/pitch/camera.mjs';
const D=1/60;const near=(a,b,tol=1e-7)=>assert.ok(Math.abs(a-b)<=tol,`${a} != ${b}`);
for(const [w,h] of [[1280,720],[844,390],[390,844]]) {
 test(`basketball camera ${w}x${h}: bounded pan/zoom, exact ground inverse, fixed sideline orientation, immobile redraw`,()=>{
  let m=fiveCamera(),c=m.c;m.fit(w,h,64,20);m.full(true,28);m.follow(0,14,0,{instant:true,view:w>h?18:12,angle:36});
  let anchor=Object.freeze({x:3,y:5,z:0});
  for(let i=0;i<240;i++){let old={...c};m.follow(i<120?5.6:-5.6,i<120?25:3,D,{view:i<120?(w>h?24:15.5):(w>h?15.5:9.6),angle:i<120?48:30});assert.ok(Math.abs(c.trackX-old.trackX)<=20*D+1e-8);assert.ok(Math.abs(c.trackY-old.trackY)<=24*D+1e-8);assert.ok(Math.abs(c.view-old.view)<=8.5*D+1e-8);assert.ok(Math.abs(c.angle-old.angle)<=14*D+1e-8);let q=m.at(anchor.x,anchor.y,0),v=m.ground(q[0],q[1]);near(v.x,anchor.x);near(v.y,anchor.y);assert.ok(m.at(anchor.x,anchor.y+1)[0]>q[0]);assert.ok(m.at(anchor.x+1,anchor.y)[1]>q[1]);}
  let before={...c};m.follow(0,14,0,{view:20,angle:40});for(let k of ['trackX','trackY','view','angle','ex','ey','ez','f'])near(c[k],before[k]);assert.deepEqual(anchor,{x:3,y:5,z:0});
 });
 test(`football camera ${w}x${h}: bounded pass/flight pan/zoom, fixed sideline orientation, immobile redraw`,()=>{
  let m=elevenCamera(),c=m.c;m.fit(w,h);m.follow(0,52,0,{instant:true,view:w>h?28:17.5,angle:36});const anchor=Object.freeze({x:4,y:25,z:.3});
  for(let i=0;i<240;i++){let old={...c};m.follow(i<120?30:-30,i<120?95:7,D,{view:i<120?(w>h?42:23):(w>h?25:13.5),angle:i<120?48:30});assert.ok(Math.abs(c.tx-old.tx)<=38*D+1e-8);assert.ok(Math.abs(c.ty-old.ty)<=38*D+1e-8);assert.ok(Math.abs(c.view-old.view)<=12*D+1e-8);assert.ok(Math.abs(c.angle-old.angle)<=13*D+1e-8);let q=m.at(anchor.x,anchor.y,anchor.z);assert.ok(m.at(anchor.x,anchor.y+1,anchor.z)[0]>q[0]);assert.ok(m.at(anchor.x+1,anchor.y,anchor.z)[1]>q[1]);assert.ok(m.span().every(Number.isFinite));}
  let before={...c};m.follow(0,52,0,{view:25,angle:40});for(let k of ['tx','ty','view','angle','ex','ey','ez','f'])near(c[k],before[k]);assert.deepEqual(anchor,{x:4,y:25,z:.3});
 });
}
