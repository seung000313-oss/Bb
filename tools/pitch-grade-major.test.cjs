'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.resolve(__dirname,'..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8'),PG=require('../assets/pitch-grade.js');
const cut=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const context=vm.createContext({N9PitchGrade:PG,PITCHES:Object.values(PG.names).map(n=>({n,s:.85,on:true})),N9PitchGradeRegistry:global.N9PitchGradeRegistry,baseOf:p=>p.dbTraits||[],traitsOf:p=>[...(p.dbTraits||[]),...(p.traitSlots||[])],spLockD:p=>!!p.special,spOf:()=>null,ARS_OVR:{},console});
vm.runInContext(cut('function n9GradeGameRows','const _mkP0')+cut('function applyOvr','function livePitchers')+';this.x={n9GradeGameRows,n9RefreshPitchGrade,n9PitchRows,n9PitchGradeEffect,n9PitchChips,baseArs,curArs,applyOvr};',context);
const x=context.x,copy=o=>JSON.parse(JSON.stringify(o));
test('runtime uses canonical card row and preserves saved trained repertoire',()=>{
 const id=Object.keys(global.N9PitchGradeRegistry).find(k=>global.N9PitchGradeRegistry[k]?.pitches?.length>0)||Object.keys(global.N9PitchGradeRegistry).find(k=>global.N9PitchGradeRegistry[k]?.length>0);
 assert.ok(id);const p={name:'Test',dbId:id,velo:145,control:80,stuff:80,arsenal:[{n:'포심',v:145}]};
 x.n9RefreshPitchGrade(p,p);assert.ok(p.arsenal.length<=6);assert.ok(p.arsenal.every(a=>/^[SABC]$/.test(a.g)&&a.v>0));
 const trained={...p,pitchRepertoire:[{n:'커터',g:'S',u:100,v:149,source:'game-trained'}]};
 x.n9RefreshPitchGrade(p,trained);assert.equal(trained.arsenal[0].n,'커터');assert.equal(trained.arsenal[0].g,'S');
});
test('direct override retains edits; restoring recovers card base and custom training is isolated',()=>{
 const p={name:'Player',velo:145,control:80,stuff:80,arsenal:[{n:'포심',v:145,u:100,g:'A'}]};
 context.ARS_OVR.Player={arm:'side',ars:[{n:'커터',v:140,u:60,g:'S'},{n:'포크',v:130,u:40,g:'C'}]};
 x.applyOvr(p);assert.deepEqual(copy(p.arsenal.map(a=>[a.n,a.v,a.u,a.g])),[['커터',140,60,'S'],['포크',130,40,'C']]);
 delete context.ARS_OVR.Player;x.applyOvr(p);assert.equal(p.arsenal[0].n,'포심');assert.equal(p.arsenal[0].g,'A');
});
test('owned pitch trait locks S; selected pitch trait lifts one tier only; labels and delta agree',()=>{
 const p={name:'Test',velo:145,stuff:75,control:75,arsenal:[{n:'포심',g:'B',u:50,v:145},{n:'커브',g:'C',u:50,v:120}],dbTraits:['파이어볼러'],traitSlots:['12-6']};
 assert.equal(x.n9PitchGradeEffect(p,'포심').grade,'S');assert.equal(x.n9PitchGradeEffect(p,'포심').control,7);
 assert.equal(x.n9PitchGradeEffect(p,'커브').grade,'B');assert.match(x.n9PitchChips(p),/data-pitch-grade="S"/);
});
test('native current rating, lineup and controls share grade and preserve missing pitch flags',()=>{
 assert.match(html,/grade:pg,velo,feel/);assert.match(html,/stuff:n9RatingInt\([\s\S]{0,500}\+pg\.stuff\)/);
 assert.match(html,/function padPitches[\s\S]{0,400}filter\(a=>!a\.off\)/);
 assert.match(html,/data-pitch-grade="\$\{ratings\[i\]\.grade\}"/);
 assert.match(html,/구종 등급 및 구사율[\s\S]{0,100}n9PitchChips\(d,rows\)/);
 assert.doesNotMatch(html,/function n9LineupStats\(/);
 assert.match(html,/n9LineupSelected\(d,club\)\{return n9LineupScore\(ovrOf\(d,club\),'ovr'\)/);
 assert.doesNotMatch(html,/<b>\$\{ratings\[i\]\.grade\}\<\/b>/);
});
test('native selected pitch changes control and stuff by exact 7/9,3/4,0/0,-2/-3',()=>{
 const ctx=vm.createContext({console,PG,doctorK:()=>false,fatigue:()=>0,isSlider:()=>false,hasTrait:()=>false,n9Pressure:()=>false,effCtl:p=>p.control,n9Active:()=>true,n9RatingInt:Math.round,n9Finite:(v,d)=>Number.isFinite(v)?v:d,n9Boost:()=>1,tSum:()=>0,n9SynBonus:()=>({s:0}),udsD:()=>0,sigPitch:()=>0,G:null,clamp:(n,a,b)=>Math.max(a,Math.min(b,n)),n9PitchGradeEffect:(p,n)=>PG.effective(p,n,{rows:p.arsenal})});
 vm.runInContext(cut('function pitchRatings','const pitchInProgress')+';this.rate=pitchRatings;',ctx);
 for(const g of ['S','A','B','C']){
  const p={stuff:80,control:75,arsenal:[{n:'커터',g}]},r=ctx.rate(p,'커터');
  assert.equal(r.grade,g);assert.equal(r.control,75+PG.delta[g].control);assert.equal(r.stuff,80+PG.delta[g].stuff);
 }
});
