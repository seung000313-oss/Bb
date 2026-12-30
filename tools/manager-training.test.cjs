'use strict';
const { test } = require('node:test'), assert = require('node:assert/strict');
const { api:A, save, tuning:T } = require('./sim/manager-load.cjs')(), P=A.P;
const clone = x => JSON.parse(JSON.stringify(x));
function season(seed='training') { const w=A.create('c01',seed); while(w.fa.d<T.fa.days)A.coachMarket(w);A.coachMarket(w);assert.equal(A.openSeason(w),'');return w; }
function reload(w) { const r=save.load(JSON.stringify(w),A); assert.ok(r.ok,r.error); return A.use(r.value); }
const pick=(w,f)=>A.list(w,w.me).find(f);
test('개별 훈련은 감독이 지정만 해서는 성장하지 않고 실제 경기일에만 진행하며 재현 가능하다',()=>{
 let w=season('training-week'),p=pick(w,p=>!p.isP&&p.lv===2); w.auto.roster=false;
 p.age=21;p.pot=95;p.contact=41;p.power=40;p.speed=42;p.fat=0;
 const first=p.contact;
 assert.equal(A.setTraining(w,p.id,'stat','contact'),'');
 const state=JSON.stringify(w);
 for(let i=0;i<20;i++) { assert.equal(A.setTraining(w,p.id,'stat','contact'),''); assert.equal(A.trainingInfo(w,p.id).progress,0); }
 assert.equal(JSON.stringify(w),state); assert.equal(p.contact,first);
 A.playDay(w); assert.equal(A.trainingInfo(w,p.id).due,6);
 // 직접 지휘 경기와 위임 처리 모두 같은 하루 훈련·경기 실적 결과를 낸다.
 let other=reload(clone(w)); A.use(w); A.playDay(w);
 A.use(other); let m=A.openMatch(other); A.match.auto(m); A.playDay(other,m);
 assert.deepEqual(A.trainingInfo(w,p.id),A.trainingInfo(other,p.id));
 assert.equal(other.players[p.id].contact,p.contact);
 for(let i=0;i<48;i++)A.playDay(w);
 assert.ok(p.contact>first,'정상적인 성공 판정으로 성장'); assert.ok(A.trainingInfo(w,p.id).seasonGain<=T.training.maxGain);
 const r=reload(w); assert.equal(r.players[p.id].contact,p.contact); assert.deepEqual(A.trainingInfo(r,p.id),A.trainingInfo(w,p.id));
});
test('피로/부상은 훈련을 멈추며 포지션은 누적 완료 후 실제 수비 페널티 해제되고 재접속·이적 후 유지한다',()=>{
 let w=season('position-course'),p=Object.values(w.players).find(p=>p.name==='구본혁'); if(p.club!==w.me)p=pick(w,p=>!p.isP&&p.lv===2&&p.positions.includes(p.pos));
 w.auto.roster=false; p.age=22; p.fat=0; const pos=A.trainingOptions(w,p.id).positions[0].id; const known=p.positions.slice(), source=clone(p.fieldGames||{});
 assert.equal(A.setTraining(w,p.id,'position',pos),''); const start=A.trainingInfo(w,p.id), pre=P.misfit(T,p,pos);assert.ok(pre>0);assert.ok(!P.familiar(p,pos));
 p.inj={n:'테스트',d:10,m:10};p.lv=2;A.playDay(w);assert.equal(A.trainingInfo(w,p.id).status,'paused');assert.equal(A.trainingInfo(w,p.id).due,start.due);delete p.inj;
 while(A.trainingInfo(w,p.id).status!=='complete'&&w.day<100)A.playDay(w);
 assert.equal(A.trainingInfo(w,p.id).status,'complete');assert.ok(P.familiar(p,pos));assert.equal(P.misfit(T,p,pos),0); assert.equal(A.match.defense({t:[{line:[{id:p.id,pos}]}]},0),0);assert.ok(known.every(x=>p.positions.includes(x)));assert.deepEqual(p.fieldGames||{},source);assert.equal(p.positionSources[pos],'감독모드 포지션 훈련');
 let q=reload(w).players[p.id];assert.ok(q.trainedPositions.includes(pos));assert.ok(P.familiar(q,pos));assert.equal(P.misfit(T,q,pos),0);assert.equal(A.match.defense({t:[{line:[{id:q.id,pos}]}]},0),0);assert.deepEqual(q.fieldGames||{},source);
 assert.equal(A.setTraining(w,p.id,'none'), '');assert.equal(A.trainingInfo(w,p.id).kind,'none');
});
test('개별 목표는 정확한 선수 종류·잠재력·시즌 상한·팀 소유권으로 제한된다',()=>{
 const w=season('training-guards'),p=pick(w,x=>!x.isP),q=pick(w,x=>x.isP),r=A.list(w,A.ids.find(c=>c!==w.me))[0];
 for(const [id,kind,target] of [[q.id,'position','C'],[p.id,'stat','stuff'],[p.id,'position','DH'],[p.id,'position',p.pos],[r.id,'stat','contact'],['missing','stat','power']]) assert.ok(A.setTraining(w,id,kind,target));
 assert.equal(A.trainingInfo(w,'missing').kind,'none');
 assert.equal(A.trainingOptions(w,r.id).allowed,false);
 p.contact=98;p.power=98;p.speed=98;p.pot=98;
 assert.ok(A.setTraining(w,p.id,'stat','contact'));
 p.pot=99; p.dev={y:w.year,gain:T.training.maxGain,passive:0,xp:0,last:''};
 assert.ok(A.setTraining(w,p.id,'stat','contact'));
 p.dev.gain=0;assert.equal(A.setTraining(w,p.id,'stat','contact'),'');p.club=r.club;assert.equal(A.trainingInfo(w,p.id).kind,'none');
});
test('실전 성과에 따른 어린 유망주 성장: 양 구단에 적용되고 출전/잠재력·시즌 한도를 지킨다',()=>{
 const w=season('young-play');w.auto.roster=false; const yours=pick(w,p=>p.lv===1&&!p.isP),other=A.list(w,A.ids.find(c=>c!==w.me)).find(p=>p.lv===1&&!p.isP), bench=pick(w,p=>!p.isP&&p.lv===2);
 for(const p of [yours,other,bench]){p.age=20;p.pot=96;p.contact=82;p.power=83;p.speed=70;p.fat=0;}
 // 수동 등록/자동 타순의 실제 성적을 여러 경기 누적한다.
 for(let i=0;i<80;i++)A.playDay(w);
 for(const p of [yours,other]) {
   assert.ok((p.b||{}).pa>0,p.name+' 출전');assert.ok(p.dev&&p.dev.passive>0,p.name+' 실전 성장');
   assert.ok(p.dev.passive<=T.training.maxPassive);assert.ok(p.dev.gain<=T.training.maxGain);assert.ok(A.ovr(p)<=p.pot+1e-6);
 }
 if(!(bench.b||{}).pa) assert.ok(!bench.dev||!bench.dev.passive,'출전하지 않은 선수는 실전 성장 없음');
});
test('기존 세이브 보존, 학습 포지션/훈련 목표 필드 검증, 2군 강등 후에도 훈련 유지',()=>{
 let w=season('training-save'),p=pick(w,p=>!p.isP&&p.lv===1&&p.pos!=='C');
 p.pot=95; p.age=21;p.train={club:w.me,kind:'stat',target:'contact',goal:T.training.statDays,days:3};
 assert.equal(A.level(w,p.id,2),'');assert.equal(A.trainingInfo(w,p.id).due,T.training.statDays-3);
 let ret=reload(w); assert.deepEqual(A.trainingInfo(ret,p.id),A.trainingInfo(w,p.id));
 let c=clone(w);c.players[p.id].trainedPositions=['P','DH','C','C','BAD',p.pos];c.players[p.id].train.target='stuff';c.players[p.id].dev={y:w.year,gain:999,passive:999,xp:500,last:'x'};
 ret=reload(c);let q=ret.players[p.id];assert.deepEqual(q.trainedPositions,['C']);assert.equal(q.train,undefined);assert.equal(q.dev.gain,T.training.maxGain);assert.equal(q.dev.passive,T.training.maxPassive);assert.ok(P.familiar(q,'C'));assert.ok(!P.familiar(q,'P'));
 c=clone(w);for(const x of Object.values(c.players)){delete x.train;delete x.dev;delete x.trainedPositions;}ret=reload(c);assert.equal(A.trainingInfo(ret,p.id).kind,'none');
});
test('두 훈련 동시 진척·독립 해제·세이브와 구버전 포지션 계획 이행',()=>{
 const w=season('dual-training'),p=pick(w,p=>!p.isP&&p.lv===2);w.auto.roster=false;
 p.age=21;p.pot=99;p.fat=0; const pos=A.trainingOptions(w,p.id).positions[0].id;
 p.train={club:w.me,kind:'position',target:pos,days:3,goal:30};
 assert.equal(A.setTraining(w,p.id,'stat','contact'),'');
 assert.equal(A.trainingInfo(w,p.id).position.due,27);
 A.playDay(w);let i=A.trainingInfo(w,p.id);assert.equal(i.stat.due,6);assert.equal(i.position.due,26);
 const r=reload(w);assert.deepEqual(A.trainingInfo(r,p.id),i);
 assert.equal(A.setTraining(r,p.id,'stat',null),'');assert.equal(A.trainingInfo(r,p.id).stat,null);assert.equal(A.trainingInfo(r,p.id).position.due,26);
 assert.equal(A.setTraining(r,p.id,'position',null),'');assert.equal(A.trainingInfo(r,p.id).kind,'none');
});
test('훈련반 일괄 편성·반장 1명·진척 유지·잘못된 선수 보호',()=>{
 const w=season('training-group');w.auto.roster=false;
 const [p,q]=A.list(w,w.me).filter(x=>!x.isP&&x.lv===2);const other=A.list(w,A.ids.find(c=>c!==w.me))[0];
 for(const x of [p,q]){x.pot=99;x.age=21;x.fat=0;}
 const pos=A.trainingOptions(w,p.id).positions[0].id;assert.equal(A.setTraining(w,p.id,'position',pos),'');
 assert.equal(A.setTrainingGroup(w,'contact',[p.id,q.id],p.id),'');
 A.playDay(w);const i=A.trainingInfo(w,p.id);assert.equal(i.stat.leader,true);assert.equal(i.stat.due,6);
 assert.equal(A.setTrainingGroup(w,'contact',[p.id,q.id],q.id),'');assert.equal(A.trainingInfo(w,p.id).stat.due,6);assert.equal(A.trainingInfo(w,p.id).stat.leader,false);assert.equal(A.trainingInfo(w,q.id).stat.leader,true);
 const before=JSON.stringify(w);assert.ok(A.setTrainingGroup(w,'contact',[p.id,other.id],p.id));assert.equal(JSON.stringify(w),before);
 const r=reload(w);assert.deepEqual(A.trainingGroups(r),A.trainingGroups(w));
 assert.equal(A.setTrainingGroup(r,'contact',[q.id],q.id),'');assert.equal(A.trainingInfo(r,p.id).stat,null);assert.equal(A.trainingInfo(r,p.id).position.due,i.position.due);
});
test('일주일 위임 경로 6경기, 성장 판정 후 초기화돼도 누적 진척도 보존',()=>{
  const w=season('weekly-progress');w.auto.roster=false;w.auto.line=false;
  const p=pick(w,p=>!p.isP&&p.lv===2);p.age=20;p.pot=99;p.fat=0;p.contact=40;
  assert.equal(A.setTraining(w,p.id,'stat','contact'),'');const pos=A.trainingOptions(w,p.id).positions[0].id;assert.equal(A.setTraining(w,p.id,'position',pos),'');
  // 주간 위임에서 실제로 실행하는 playDay를 6회 반복; 1회 선행으로 7일 판정 발생.
  A.playDay(w);let total=0;for(let j=0;j<6;j++){const result=A.playDay(w);total+=result.training.sessions;}
  const i=A.trainingInfo(w,p.id);assert.equal(w.day,7);assert.equal(i.stat.sessions,7);assert.equal(i.stat.cycles,1);assert.equal(i.stat.progress,0);assert.equal(i.position.sessions,7);assert.ok(i.position.progress>0);assert.equal(total,12);
  const r=reload(w);assert.equal(A.trainingInfo(r,p.id).stat.sessions,7);assert.equal(A.trainingInfo(r,p.id).stat.cycles,1);
});
