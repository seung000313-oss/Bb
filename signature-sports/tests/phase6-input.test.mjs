import test from 'node:test';
import assert from 'node:assert/strict';
import { worldAim,radialAxis } from '../app/play/input.mjs';
import { createCamera as fiveCamera } from '../app/court/camera.mjs';
import { createCamera as elevenCamera } from '../app/pitch/camera.mjs';
const dirs=[[1,0],[0,1],[-1,0],[0,-1],[.6,.8],[0,0]];
for(const [sport,make] of [['five',fiveCamera],['eleven',elevenCamera]])for(const [w,h] of [[1280,720],[844,390],[390,844]]){
  test(sport+' '+w+'×'+h+' screen axes and fixed sideline basis',()=>{
    const cam=make();if(sport==='five'){cam.fit(w,h,58,14);cam.full(true,28);cam.follow(0,14,0,{instant:true,view:20,angle:22});}else{cam.fit(w,h);cam.follow(0,52,0,{instant:true,view:44,angle:22});}
    for(const [x,y] of dirs){const v=worldAim(cam,x,y);assert.equal(v.mx,y);assert.equal(v.my,x);assert.ok(Math.abs(Math.hypot(v.mx,v.my)-Math.hypot(x,y))<1e-10);
      if(sport==='five'){const opposite=worldAim(cam,x,y,true);assert.equal(opposite.mx,y);assert.equal(opposite.my,-x);}
    }
    const anchor=sport==='five'?14:52,p=cam.at(0,anchor,0),right=cam.at(0,anchor+1,0),down=cam.at(1,anchor,0);assert.ok(right[0]>p[0]);assert.ok(down[1]>p[1]);
  });
}
test('radial controller deadzone and normalization',()=>{
  assert.deepEqual(radialAxis(.05,.08),[0,0]);
  assert.deepEqual(radialAxis(1,0),[1,0]);
  assert.deepEqual(radialAxis(0,-1),[0,-1]);
  const d=radialAxis(1,1);assert.ok(Math.abs(Math.hypot(...d)-1)<1e-10);
  assert.deepEqual(radialAxis(NaN,.2),[0,0]);
});
