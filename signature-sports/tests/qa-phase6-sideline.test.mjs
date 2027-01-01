import test from 'node:test';import assert from 'node:assert/strict';
import {createCamera as five} from '../app/court/camera.mjs';import {createCamera as eleven} from '../app/pitch/camera.mjs';import {projection} from '../app/play/nine-three-adapter.mjs';
const close=(a,b,e=1e-5)=>assert.ok(Math.abs(a-b)<=e,`${a} != ${b}`);
const apply=(m,v)=>Array.from({length:4},(_,i)=>m.slice(i*4,i*4+4).reduce((n,x,j)=>n+x*v[j],0));
for(const [w,h] of [[1280,720],[844,390],[390,844]])for(const [name,make] of [['Five',five],['Eleven',eleven]])test(`${name} ${w}x${h}: sideline yaw / screen input / ground inverse / GPU clip agreement`,()=>{
 const m=make(),c=m.c,Y=name==='Five'?14:52; m.fit(w,h,64,20);if(name==='Five')m.full(true,28);m.follow(0,Y,0,{instant:true});
 // Long dimension must project left/right; crosscourt dimension must project up/down. A mere elevated zoom will fail.
 assert.ok(c.ex>0,'camera not on +x sideline');assert.ok(Math.abs(c.ey-Y)<.01,'camera is not square to sideline');assert.ok(Math.atan2(c.sin,c.cos)*180/Math.PI<=35,'broadcast elevation still aerial');
 const a=m.at(0,Y,0),r=m.at(0,Y+1,0),d=m.at(1,Y,0);assert.ok(r[0]>a[0]);close(r[1],a[1]);assert.ok(d[1]>a[1]);close(d[0],a[0]);
 for(const [mx,my] of [[1,0],[-1,0],[0,1],[0,-1],[.6,-.8]]){let q=m.screenDir(mx,my);close(q.x,my);close(q.y,mx);assert.ok(Math.hypot(q.x,q.y)<=1.00001);}
 for(let i=0;i<25;i++)for(let j=0;j<25;j++){const x=(i-12)/5,y=Y+(j-12)/4,q=m.at(x,y,0),p=m.ground(q[0],q[1]);assert.ok(p);close(p.x,x);close(p.y,y);
  for(const z of [0,1.4,2.6]){let q=m.at(x,y,z),{view,proj}=projection(c),clip=apply(proj,apply(view,[x,y,z,1]));let px=(clip[0]/clip[3]+1)*w*.5,py=(1-clip[1]/clip[3])*h*.5;close(px,q[0]);close(py,q[1]);}}
 const prev={...c};m.follow(2,Y+2,0,{view:c.view+1,angle:(c.angle??20)+1});for(const k of ['ex','ey','ez','f','sin','cos','view','angle'])close(c[k],prev[k]);
});
import {worldAim} from '../app/play/input.mjs';
test('actual driver worldAim matches side-camera screen vector, preserves both Five teams and diagonals',()=>{
 const m=five();m.fit(844,390,58,14);m.full(true,28);m.follow(0,14,0,{instant:true});
 for(let team=0;team<2;team++)for(const [mx,my] of [[1,0],[-1,0],[0,1],[0,-1],[.6,-.8]]){let q=worldAim(m,mx,my,!!team);close(q.mx,my);close(q.my,team?-mx:mx);let local={x:0,y:team?14:14},worldY=team?28-local.y:local.y,worldY2=team?28-(local.y+q.my*.1):local.y+q.my*.1,p=m.at(local.x,worldY),r=m.at(local.x+q.mx*.1,worldY2),dx=r[0]-p[0],dy=r[1]-p[1];assert.ok(dx*mx+dy*my>0,'screen-relative vector wrong');}
 const e=eleven();e.fit(844,390);e.follow(0,52,0,{instant:true});for(const [mx,my] of [[1,0],[-1,0],[0,-1],[0,1]]){let q=worldAim(e,mx,my);close(q.mx,my);close(q.my,mx);}
});
