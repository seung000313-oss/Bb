'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {api:A,save,tuning:T}=require('./sim/manager-load.cjs')();
const fresh=(seed='fa-cap')=>A.create('c03',seed);
const eligible=(w,c)=>A.list(w,c).filter(p=>!A.isForeign(p)&&(!p.draftYear||p.draftYear!==w.year||p.returningPro)&&!new RegExp('^n'+w.year+'_').test(p.id));
const total=(w,c)=>eligible(w,c).sort((a,b)=>b.sal-a.sal).slice(0,40).reduce((n,p)=>n+p.sal,0);
function candidate(w,grade,from='c02'){const p=A.list(w,from).find(p=>!A.isForeign(p)&&A.P.service(p)>1&&!p.openingFixed);Object.assign(p,{club:'',from,fa:1,faGrade:grade,faOldSalary:10000,sal:10000,lv:2,yr:0});w.fa.bids={};w.fa.mine={};return p;}
test('top 40 domestic, foreign and true first-year rookies excluded; real list and totals agree',()=>{
 const w=fresh();for(const c of A.ids){const info=A.capInfo(w,c);assert.equal(info.total,total(w,c));assert.equal(info.players.length,Math.min(40,eligible(w,c).length));}
 const info=A.capInfo(w,w.me),foreign=A.list(w,w.me).find(A.isForeign),rookie=A.list(w,w.me).find(p=>p.draftYear===w.year&&!p.returningPro);
 foreign.sal=999999;rookie.sal=999999;assert.equal(A.payroll(w,w.me),info.total);
 const q=eligible(w,w.me).sort((a,b)=>b.sal-a.sal)[0];q.sal+=500;assert.equal(A.payroll(w,w.me),info.total+500);
});
test('40th salary threshold matters: a low offer can cost zero while a higher offer costs the difference',()=>{
 const w=fresh('threshold'),p=candidate(w,'C'), domestic=eligible(w,w.me);while(domestic.length<42){const q={...domestic[0],id:'test_cap_'+domestic.length,draftYear:undefined};w.players[q.id]=q;domestic.push(q);}
 domestic.forEach((x,i)=>x.sal=10000+i*100);w.clubs[w.me].budget=A.payroll(w,w.me);
 assert(A.bidFits(w,p,3300));assert.equal(A.bidDelta(w,p,3300),0);assert(!A.bidFits(w,p,99999));assert(A.bidDelta(w,p,99999)>0);
});
test('FA grade rules: rank, first 35+, second and third, grade C retained',()=>{
 const w=fresh(),pool=Object.values(w.players).filter(p=>!A.isForeign(p)&&p.club);
 pool.forEach(p=>{p.salaryHistory=[1000,1000];p.sal=1000;p.faCount=0;p.age=27;delete p.faFirstGrade;});
 const team=pool.filter(p=>p.club==='c03');team[0].sal=200000;team[1].sal=180000;team[2].sal=170000;team[3].sal=160000;
 assert.equal(A.faGrade(w,team[0]),'A');assert.equal(A.faGrade(w,team[3]),'B');team[0].age=35;assert.equal(A.faGrade(w,team[0]),'C');team[0].age=32;team[0].faCount=1;assert.equal(A.faGrade(w,team[0]),'B');team[0].faFirstGrade='C';assert.equal(A.faGrade(w,team[0]),'C');team[0].faFirstGrade='A';team[0].faCount=2;assert.equal(A.faGrade(w,team[0]),'C');
});
test('automatic exclusions never consume protection count, custom protection reloads and actual compensation honors it',()=>{
 const w=fresh('protect'),p=candidate(w,'A'),a=A.faProtection(w,w.me,'A');assert.equal(a.selected.length,20);assert(a.eligible.every(p=>!A.isForeign(p)&&A.P.service(p)>0));
 const ids=a.eligible.slice(-20).map(p=>p.id);assert.equal(A.setFaProtection(w,'A',ids),'');assert.deepEqual(A.faProtection(w,w.me,'A').selected,ids);
 const r=save.load(JSON.stringify(w),A);assert(r.ok,r.error);const ww=A.use(r.value);assert.deepEqual(A.faProtection(ww,ww.me,'A').selected,ids);
 ww.fa.d=T.fa.days;ww.clubs[ww.me].budget=A.cap(ww.year);ww.fa.limit=4;const before=ww.clubs[ww.me].marketPaid||0;assert.equal(A.sign(ww,p.id),'');assert.equal(ww.players[p.id].club,ww.me);
 const paid=ww.clubs[ww.me].marketPaid-before;assert([20000,30000].includes(paid));assert(ids.every(id=>ww.players[id].club===ww.me));assert.equal(ww.players[p.id].faCount,1);
});
test('C-grade late contract pays exactly 150%, same-team retention pays zero, quota 4 persists',()=>{
 const w=fresh('late'),p=candidate(w,'C');w.fa.d=T.fa.days;w.fa.limit=4;const k=w.clubs[w.me];k.faLimit=4;k.faExternal=3;k.budget=A.cap(w.year);
 const old=k.marketPaid||0;assert.equal(A.sign(w,p.id),'');assert.equal(k.marketPaid-old,15000);assert.equal(k.faExternal,4);
 const q=candidate(w,'B');assert.match(A.sign(w,q.id),/한도/);
 const r=save.load(JSON.stringify(w),A);assert(r.ok,r.error);assert.equal(r.value.fa.limit,4);assert.equal(r.value.clubs[w.me].faExternal,4);
 const ww=fresh('retain'),same=candidate(ww,'A',ww.me);ww.fa.d=T.fa.days;ww.clubs[ww.me].budget=A.cap(ww.year);assert.equal(A.sign(ww,same.id),'');assert.equal(ww.clubs[ww.me].marketPaid||0,0);
});
