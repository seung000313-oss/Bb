'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { api:A, save, tuning:T } = require('./sim/manager-load.cjs')(), MX=A.match;
const clone = x => JSON.parse(JSON.stringify(x));
const BASE=A.create('c03','tactics'); while(BASE.fa.d<T.fa.days) A.coachMarket(BASE); A.coachMarket(BASE); assert.equal(A.openSeason(BASE),'');
const setup=(s)=>{const w=A.use(clone(BASE)), m=A.openMatch(w);m.half=1-s;const t=m.t[s];return {w,m,t,plan:{pitcher:t.p,line:t.line.map(x=>({...x}))}};};
for(const side of [0,1]) test('원정/홈 '+side+' 투수·야수·수비 위치 일괄 변경 원자성·저장',()=>{
 const {w,m,t,plan}=setup(side); const before=clone(m); const p=t.pen[0], b=t.bench[0]; assert.ok(p&&b);
 plan.pitcher=p; plan.line[0].id=b; [plan.line[0].pos,plan.line[1].pos]=[plan.line[1].pos,plan.line[0].pos];
 const preview=MX.previewPlan(m,side,plan); assert.ok(preview.ok,preview.error); assert.deepEqual(m,before,'미리보기 변경 금지');
 assert.equal(preview.value.t[side].p,p); assert.deepEqual(preview.value.t[side].line,plan.line); assert.equal(preview.value.log.length,2);
 assert.ok(MX.applyPlan(m,side,plan).ok);assert.deepEqual(m,preview.value);assert.ok(!m.t[side].bench.includes(b));assert.ok(!m.t[side].pen.includes(p));
 assert.deepEqual(m.t[1-side],before.t[1-side]); assert.equal(m.n,before.n); assert.deepEqual(m.bases,before.bases);
 const loaded=save.loadMatch(JSON.stringify(m),w,A);assert.ok(loaded.ok,loaded.error);assert.deepEqual(loaded.value.t[side].line,m.t[side].line);
 const invalid={pitcher:before.t[side].p,line:plan.line.map(x=>({...x}))}; const after=clone(m);assert.equal(MX.applyPlan(m,side,invalid).ok,false);assert.deepEqual(m,after);
});
test('잘못된 포지션, 중복, 교체 선수 재사용, 공격 중 요청 모두 거부',()=>{
 const {m,t,plan}=setup(1);const before=clone(m),bad=clone(plan);bad.pitcher=t.pen[0];
 bad.line[0].id=t.line[1].id;assert.equal(MX.applyPlan(m,1,bad).ok,false);assert.deepEqual(m,before);
 bad.line[0].id=t.bench[0];bad.line[0].pos=bad.line[1].pos;assert.equal(MX.applyPlan(m,1,bad).ok,false);assert.deepEqual(m,before);
 bad.line[0].pos='P';assert.equal(MX.applyPlan(m,1,bad).ok,false);assert.deepEqual(m,before);
 assert.equal(MX.applyPlan(m,0,clone(plan)).ok,false);assert.deepEqual(m,before);
});
