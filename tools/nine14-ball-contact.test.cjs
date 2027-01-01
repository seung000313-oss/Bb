'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),path=require('path'),root=path.resolve(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),engine=fs.readFileSync(path.join(root,'engine/pc-three.js'),'utf8'),players=fs.readFileSync(path.join(root,'engine/pc-players.js'),'utf8');
const cut=(s,x,y)=>s.slice(s.indexOf(x),s.indexOf(y,s.indexOf(x)));
const c=vm.createContext({});vm.runInContext('const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),ease=t=>t*t*(3-2*t),lerp=(a,b,t)=>a+(b-a)*t;'+cut(html,'function n9FieldContactCue','function hitBallAt')+cut(html,'function n9BallVisualRadius','let n9CatchScreen')+'const BALL_R=.0366,BALL_PX=1.05;'+cut(engine,'function n9VisualBallRadius','function ball('),c);
const cue=c.n9FieldContactCue;
test('visual-only small brightness/size increase, exact physical radius while held',()=>{
 for(let i=1;i<=100;i++){const r=c.n9VisualBallRadius(i*.01);a.ok(r>=.0366*1.12&&r<=.20);}
 a.equal(c.n9VisualBallRadius(.005),.0366*1.12);a.ok(Math.abs(c.n9VisualBallRadius(.17)/.17-1.05)<1e-8);a.equal(c.n9VisualBallRadius(1),.20);a.equal(c.n9BallVisualRadius(100),.0366*100*1.12);a.equal(c.n9BallVisualRadius(100,1),3.66);a.equal(c.n9BallVisualRadius(1),1.05);a.match(engine,/lerp\(freeR,BALL_R,heldK\)/);a.match(engine,/transparent:false,opacity:1,depthWrite:true/);a.match(engine,/m\.scale\.setScalar\(r\);/);a.doesNotMatch(engine,/m\.position\.lerp\(camera\.position/);
});
test('6-4-3 explicit possession: glove, transfer to hand, airborne ball, then next glove',()=>{
 const h={res:'OUT',fielder:'SS',T:1,force:{legs:[{t0:1.4,t1:1.8,by:'SS',cov:'2B'},{t0:2.12,t1:2.48,by:'2B',cov:'1B'}]}};
 a.equal(cue(h,.85),null);a.equal(cue(h,1).sid,'FSS');a.equal(cue(h,1).w,1);
 a.equal(cue(h,1.36).hand,'hand');a.ok(cue(h,1.36).transfer>0&&cue(h,1.36).transfer<1);
 a.equal(cue(h,1.55),null);a.equal(cue(h,1.8).sid,'F2B');a.equal(cue(h,2.3),null);a.equal(cue(h,2.48).sid,'F1B');
 const before=JSON.stringify(h);for(let t=0;t<3;t+=.01)cue(h,t);a.equal(JSON.stringify(h),before);
});
test('outfield relay identifies exact receiving player, skips homer/fumble and throwing-error landing',()=>{
 const h={res:'2B',pick:{k:'CF',t:3},play:{rel:3.3,legs:[{a:[0,1,75],b:[4,1,40],t0:3.3,t1:4.2},{a:[4,1,40],b:[0,1,27],t0:4.5,t1:5}],mv:{'2B':{to:[4,0,40],catchAt:4.2},SS:{to:[0,0,27],catchAt:5}}}};
 a.equal(cue(h,3).sid,'FCF');a.equal(cue(h,3.8),null);a.equal(cue(h,4.2).sid,'F2B');a.equal(cue(h,5).sid,'FSS');
 a.equal(cue({...h,res:'HR'},3),null);a.equal(cue({...h,err:true,fum:{}},3),null);
 a.equal(cue({...h,te:{leg:{t1:5}}},5),null);
 a.match(players,/ctx\.hold\.glove\.copy\(grip\(\)\)/);a.match(engine,/H\.find\(x=>x.sid===cue.sid\)/);
});
test('unassisted force-out retains glove possession during carry to bag',()=>{
 const h={res:'OUT',fielder:'1B',T:1,force:{legs:[{t0:1.08,t1:1.6,by:'1B',cov:null}]}};
 for(let t=1;t<2;t+=.05){a.equal(cue(h,t).sid,'F1B');a.equal(cue(h,t).hand,'glove');a.equal(cue(h,t).w,1)}
});
