'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),path=require('path');
const root=path.resolve(__dirname,'..'),players=fs.readFileSync(path.join(root,'engine/pc-players.js'),'utf8'),render=fs.readFileSync(path.join(root,'engine/pc-three.js'),'utf8'),html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const ctx=vm.createContext({});
vm.runInContext(players.slice(players.indexOf('const NEAR_M ='),players.indexOf('export function setQuality')).replace('export function','function')+';globalThis.lodPolicy=lodPolicy;',ctx);
vm.runInContext(fs.readFileSync(path.join(root,'assets/defense-pose.js'),'utf8'),ctx);
test('High quality has no distance cutoff and enough slots for a full baseball defense on both platforms',()=>{
for(const mobile of [false,true]){
 const h=ctx.lodPolicy('high',mobile),n=ctx.lodPolicy('normal',mobile),l=ctx.lodPolicy('low',mobile);
 a.ok(h.count>=14);a.equal(h.range,Infinity);a.equal(h.mainRange,Infinity);
 a.ok(l.count<n.count&&n.count<h.count);a.ok(l.range<n.range);
}
a.match(render,/Players\.setQuality\(q\)/);a.match(render,/quality==='high'&&defender\?-1000/);
a.match(players,/total \+ Object\.values\(pending\)\.filter\(Boolean\)\.length < maxNear \+ 2/);
});
const ready={ftT:[-.14,0],ftG:[.14,0],knT:[-.13,.22],knG:[.13,.22],hip:[0,.42],neck:[0,.7],head:[0,.81],shT:[-.1,.69],shG:[.1,.69],elT:[-.14,.55],elG:[.14,.55],haT:[-.07,.48],haG:[.07,.48]};
test('relay is continuous at both ends, cleat heights remain grounded, release precedes follow-through',()=>{
 const f=ctx.DefensePose.relay;
 a.equal(f(ready,-.35),null);a.equal(f(ready,.51),null);
 for(const t of [-.34,.5])for(const k of Object.keys(ready))a.ok(Math.hypot(f(ready,t)[k][0]-ready[k][0],f(ready,t)[k][1]-ready[k][1])<1e-10);
 let old=null;
 for(let i=0;i<=840;i++){
  const t=-.34+i/1000,j=f(ready,t);if(!j)continue;
  for(const k of Object.keys(ready)){a.ok(j[k].every(Number.isFinite));if(old)a.ok(Math.hypot(j[k][0]-old[k][0],j[k][1]-old[k][1])<.025)}
  a.equal(j.ftT[1],0);a.equal(j.ftG[1],0);old=j;
 }
 a.ok(f(ready,0).haT[1]>f(ready,.17).haT[1]);
});
test('render-only foot planting uses bounded correction, resets on changed actor and excludes slides',()=>{
 a.match(players,/I\.pmS = I\.swap = I\.swapL = I\.planted = null/);
 a.match(players,/if\(!m\|\|\/slide\|dive\/\.test\(m\.name\)/);
 a.match(players,/if\(d\.length\(\)>\.23\*ctx\.scale\)/);
 a.match(html,/const v14Throw=n9ThrowNow\(p\)/);a.match(html,/DefensePose\.relay\(J,t\)/);
});
