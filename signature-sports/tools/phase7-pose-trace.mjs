// Deterministic controlled animation fixture. No claims this is an actual match capture.
import fs from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';import assert from 'node:assert/strict';
const root=process.argv[2],report=process.argv[3],M=await import(pathToFileURL(path.join(root,'app/court/people.mjs'))),A=await import(pathToFileURL(path.join(root,'app/play/action-pose.mjs')));
const DT=1/60,TAU=2*Math.PI,wrap=x=>((x+Math.PI)%TAU+TAU)%TAU-Math.PI;
const stats=[];function trace(sport){
 const a={id:1,team:0,h:sport==='five'?198:183,x:0,y:0,vx:0,vy:0,dir:{x:1,y:0},r:{speed:85,balance:85,acceleration:85,dribble:85,rebound:80,power:80},action:null},o=M.newPose(a,sport),rhythm=[];
 let prev=null,drift=[],steps=[],angles=[],activeFootAnchorSamples=0,reanchor=0,rest=[],skill=[],rootTravel=0;
 const action=sport==='five'?'spin':'marseille';
 for(let i=0;i<600;i++){
  const t=i*DT,old={x:a.x,y:a.y};
  // Accelerate, run, 90-degree curve, brake, idle, execute action, recover; same input trajectory before/after.
  let v=t<.6?6*t/.6:t<2?6:t<2.6?6:t<3.2?6*(3.2-t)/.6:t<4?0:t<4.3?4*(t-4)/.3:t<4.8?4:t<5.1?4*(5.1-t)/.3:0;
  let ang=t<2?0:t<2.6?(t-2)/.6*Math.PI*.5:Math.PI*.5;
  a.vx=Math.cos(ang)*v;a.vy=Math.sin(ang)*v;a.x+=a.vx*DT;a.y+=a.vy*DT;if(v>.15)a.dir={x:Math.cos(ang),y:Math.sin(ang)};rootTravel+=Math.hypot(a.x-old.x,a.y-old.y);
  a.action=t>=4&&t<4.65?{kind:action,t:t-4,duration:.65,side:1}:null;
  const w={ang:Math.atan2(a.dir.y,a.dir.x),fast:v>4,low:0,lift:0,lean:0},w2=A.actionPose(a,sport,w);const before=JSON.stringify(a);M.movePose(o,a,w2,DT);const rig=M.buildRig(a,o,1,{sport});assert.equal(JSON.stringify(a),before,'pose mutated gameplay actor');
  const afterFirst=JSON.stringify(o),rigAgain=M.buildRig(a,o,1,{sport}),afterSecond=JSON.stringify(o);const rigIdempotent=afterFirst===afterSecond;
  const points=[...rig.legs.flatMap(l=>[l.hip,l.knee,l.foot,l.toe]),...rig.arms.flatMap(l=>[l.S,l.elbow,l.t]),rig.headAt];assert(points.flat().every(Number.isFinite),'nonfinite rig');
  let now={t,v,rigIdempotent,loc:o.loc?{...o.loc,weights:[...(o.loc.weights||[])]}:null,run:o.run,ang:o.ang,step:o.step,accel:o.accel,feet:rig.legs.map(l=>l.foot),anchors:o.plant.map(p=>({...p})),points,H:rig.H};
  if(prev){angles.push(Math.abs(wrap(now.ang-prev.ang)));for(let j=0;j<2;j++){
   const p=prev.anchors[j],q=now.anchors[j],d=Math.hypot(now.feet[j][0]-prev.feet[j][0],now.feet[j][1]-prev.feet[j][1]);steps.push(d);
   if(p.on&&q.on){if(Math.hypot((q.x??0)-(p.x??0),(q.y??0)-(p.y??0))<1e-7){activeFootAnchorSamples++;drift.push(d);}else reanchor++;}
  }}
  if(t>3.8&&t<4||t>5.6){rest.push({run:o.run,step:o.step,feet:now.feet});}
  if(t>=4&&t<4.65)skill.push(now);
  rhythm.push(now);prev=now;
 }
 function stat(x){return {n:x.length,max:Math.max(0,...x),mean:x.length?x.reduce((a,b)=>a+b,0)/x.length:0,p95:x.length?[...x].sort((a,b)=>a-b)[Math.min(x.length-1,Math.floor(x.length*.95))]:0};}
 // Compute angular excursion using unwrapped consecutive deltas; a spin should never snap.
 let spin=0;for(let i=1;i<skill.length;i++)spin+=wrap(skill[i].ang-skill[i-1].ang);
 stats.push({sport,rootTravel,frames:rhythm.length,idempotentFrames:rhythm.filter(f=>f.rigIdempotent).length,stablePlantFrames:activeFootAnchorSamples,reanchorWithinContact:reanchor,plantDrift:stat(drift),footStep:stat(steps),yawStep:stat(angles),peakRestRun:Math.max(...rest.map(x=>x.run)),restStepDelta:Math.abs(rest.at(-1).step-rest[rest.length-20].step),skillYawExcursion:spin,framesRaw:rhythm});
}
trace('five');trace('eleven');fs.writeFileSync(report,JSON.stringify(stats,null,2));for(const {framesRaw,...r} of stats)console.log(JSON.stringify(r));
