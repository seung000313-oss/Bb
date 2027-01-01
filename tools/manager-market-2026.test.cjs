'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const load=require('./sim/manager-load.cjs');
const {api:A,save,tuning:T,data}=load();
const clone=x=>JSON.parse(JSON.stringify(x));
function open(w){for(let i=0;i<6;i++)A.coachMarket(w);assert.equal(A.openSeason(w),'');return w;}
function check(w){for(const c of A.ids){const q=A.foreignQuota(w,c);assert.ok(q.ordinary<=3&&q.asia<=1&&q.pitchers<=2&&q.batters<=2,JSON.stringify({c,q}));assert.ok(q.used<=q.cap);assert.ok(A.list(w,c).length<=68);for(const p of A.list(w,c).filter(p=>p.foreignGenerated)){assert.ok(p.fullName.split(' ').includes(p.name));if(p.foreignCategory==='asia')assert.ok(['JP','TW','AU'].includes(p.foreignNation)&&p.asiaLeague);}}}
test('2026 foreign ledger distinguishes season cards from active contracts; fixed 2027 moves',()=>{const {api:B}=load(t=>t.startYear=2026);const w=B.create('c03','2026');check(w);assert.equal(B.foreignQuota(w,'c03').ordinary,3);assert.equal(B.foreignQuota(w,'c03').asia,1);assert.ok(!B.list(w,'c03').some(p=>p.name==='오러클린'));assert.equal(Object.values(w.players).find(p=>p.name==='오러클린').club,'');assert.ok(!Object.values(w.players).some(p=>p.name==='박성웅'));const next=A.create('c03','2027');for(const [n,c] of [['구자욱','c08'],['고종욱','c05'],['박성웅','c10'],['박동원','c02']])assert.ok(A.list(next,c).some(p=>p.name===n));});
test('ordinary/Asia contract caps and surname, renewal, replacement, save',()=>{let w=A.create('c03','quota');const c=w.me,old=A.list(w,c).find(p=>p.foreignCategory==='ordinary'&&p.isP),asia=A.list(w,c).find(p=>p.foreignCategory==='asia'),P=A.foreignCandidates(w,c).find(p=>p.foreignCategory==='ordinary'&&p.isP),B=A.foreignCandidates(w,c).find(p=>p.foreignCategory==='ordinary'&&!p.isP),Q=A.foreignCandidates(w,c).find(p=>p.foreignCategory==='asia');assert.ok(A.foreignSign(w,c,P.id,900000));assert.ok(A.foreignSign(w,c,Q.id,210000,asia.id));assert.equal(A.foreignRenew(w,c,asia.id,300000),'');assert.ok(A.foreignRenew(w,c,asia.id,310000));assert.equal(A.foreignSign(w,c,P.id,800000,old.id),'');assert.equal(w.players[P.id].name,P.name);assert.equal(w.players[P.id].fullName,P.fullName);assert.equal(w.players[old.id].club,'');assert.ok(!A.pool(w).some(A.isForeign));assert.ok(A.tradeCheck(w,'c01',[P.id],[A.list(w,'c01')[0].id]));let r=save.load(JSON.stringify(w),A);assert.ok(r.ok,r.error);assert.equal(r.value.players[P.id].fullName,P.fullName);w=A.use(r.value);check(w);});
test('season replacement limit, 6-week injury replacement independent, persistent counters',()=>{let w=open(A.create('c03','temp'));let c=w.me,old=A.list(w,c).find(p=>p.foreignCategory==='ordinary'&&p.isP),choose=()=>A.foreignCandidates(w,c).find(p=>p.foreignCategory==='ordinary'&&p.isP);old.inj={n:'test',d:41,m:41};old.lv=2;let p=choose();assert.ok(A.foreignSign(w,c,p.id,500000,old.id,true));old.inj.d=60;old.inj.m=60;assert.equal(A.foreignSign(w,c,p.id,500000,old.id,true),'');assert.equal(A.foreignQuota(w,c).ordinaryChanges,0);assert.equal(A.foreignQuota(w,c).temporary,1);assert.ok(A.level(w,old.id,1));const q=save.load(JSON.stringify(w),A);assert.ok(q.ok,q.error);w=A.use(q.value);assert.equal(w.players[p.id].foreignTempFor,old.id);check(w);
let x=open(A.create('c03','replacement')),f=A.list(x,c).find(p=>p.foreignCategory==='ordinary'&&p.isP);for(let i=0;i<2;i++){const cand=A.foreignCandidates(x,c).find(p=>p.foreignCategory==='ordinary'&&p.isP&&p.id!==f.id);assert.equal(A.foreignSign(x,c,cand.id,100000,f.id),'');f=x.players[cand.id];}assert.ok(A.foreignSign(x,c,A.foreignCandidates(x,c).find(p=>p.foreignCategory==='ordinary'&&p.isP).id,100000,f.id));assert.equal(A.foreignQuota(x,c).ordinaryChanges,2);check(x);});
test('FA external compensation and ordinary domestic movement ledger',()=>{const w=A.create('c03','fa-comp'),pid=A.list(w,'c02').filter(p=>!A.isForeign(p)).sort((a,b)=>A.market(a)-A.market(b))[0].id,p=w.players[pid];p.fa=1;p.faGrade='A';p.faOldSalary=20000;p.from=p.club;p.club='';p.yr=0;p.lv=2;p.sal=20000;w.fa.bids={};w.fa.mine[pid]={y:1,s:Math.min(A.room(w,w.me),Math.max(A.market(p)*2,50000))};w.fa.d=4;let res=A.marketDay(w);assert.ok(res.some(x=>x.p===pid&&x.c===w.me),JSON.stringify(res));assert.ok(w.clubs[w.me].marketPaid>=40000);assert.equal(w.clubs[w.me].marketPaid,w.clubs['c02'].marketReceived);assert.ok(w.moves.some(x=>x.t.includes('FA 보상')));});
test('biennial secondary draft only eligible blocked domestic players, no duplicate or over-limit',()=>{const w=A.create('c03','2nd');w.year=2028;w.prev=A.ids.slice();w.secondDraftYear=0;for(const c of A.ids){const roster=A.list(w,c);let base=roster.find(p=>!A.isForeign(p)&&!p.isP);for(let i=0;i<Math.min(22,65-roster.length);i++){let p=clone(base);p.id='q'+c+'_'+i;p.name='가상'+c+'_'+i;p.service=5;p.lv=2;p.contact=63+(i%5);p.power=60;p.speed=55;p.sal=3300;p.pot=72;w.players[p.id]=p;}}const rng=require('../career/core/rng.js').createRng('second');const before=new Map(Object.values(w.players).map(p=>[p.id,p.club]));const d=A.secondDraft(w,rng);assert.ok(d.length>0,'at least one eligible blocked player');assert.equal(new Set(d.map(x=>x.id)).size,d.length);for(const x of d){assert.equal(before.get(x.id),x.from);assert.equal(w.players[x.id].club,x.to);assert.ok(!A.isForeign(w.players[x.id])&&w.players[x.id].service>=3);if(x.round<=2)assert.equal(w.players[x.id].secondDuty.days,x.round===1?50:30);}assert.deepEqual(A.secondDraft(w,rng),[]);w.year=2029;assert.deepEqual(A.secondDraft(w,rng),[]);check(w);});
test('seeded 2027–2030 offseasons remain legal and old saves survive',()=>{for(const seed of ['a','b','c']){let w=A.create('c05',seed);for(let year=2027;year<=2030;year++){open(w);check(w);let old=clone(w);delete old.foreignRules;for(const p of Object.values(old.players))if(data.players.some(x=>x.id===p.id&&x.foreignCategory)){delete p.foreignCategory;delete p.foreignStatus;}const s=save.load(JSON.stringify(old),A);assert.ok(s.ok,s.error);A.use(s.value);w.phase='review';w.final=A.ids.slice();w.trust=100;A.closeYear(w);A.draftAuto(w);assert.equal(w.phase,'market');check(w);const r=save.load(JSON.stringify(w),A);assert.ok(r.ok,r.error);w=A.use(r.value);}}});

test('old market save drops only legacy foreign FA bids, preserves domestic proposal and reserved salary',()=>{const w=A.create('c03','legacy-market');delete w.foreignRules;const foreign=Object.values(w.players).find(p=>p.foreignCategory&&data.players.some(x=>x.id===p.id&&x.foreignCategory)&&!p.club),domestic=A.pool(w)[0];assert.ok(foreign&&domestic);delete foreign.foreignCategory;delete foreign.foreignStatus;foreign.fa=1;w.fa.mine[foreign.id]={y:1,s:25000};w.fa.bids[foreign.id]=[{c:'c01',y:1,s:25000}];w.fa.mine[domestic.id]={y:1,s:40000};w.fa.bids[domestic.id]=[{c:'c02',y:1,s:40000}];const r=save.load(JSON.stringify(w),A);assert.ok(r.ok,r.error);const v=A.use(r.value);assert.ok(!v.fa.mine[foreign.id]&&!v.fa.bids[foreign.id]);assert.deepEqual(v.fa.mine[domestic.id],{y:1,s:40000});assert.deepEqual(v.fa.bids[domestic.id],[{c:'c02',y:1,s:40000}]);assert.equal(A.reserved(v),Object.values(v.fa.mine).reduce((sum,b)=>sum+b.s,0));assert.equal(A.reserved(v),40000);});

test('새 테마의 금색 버튼은 글자색과 바탕색이 겹치지 않는다(스토브리그 첫 화면)', () => {
  assert.match(require('node:fs').readFileSync(require('node:path').join(__dirname, '../manager/ui/app.js'), 'utf8'), /\.mg-first-menu \.career-app \.btn\.gold\{background:none!important;color:#f6cf68!important\}/);
});


// Candidate-list refresh limits are independent of KBO contract limits.
const mk=require('../career/core/rng.js').createRng;
const rows=(w,kind)=>A.foreignCandidates(w,w.me).filter(p=>p.foreignCategory===kind);
const info=(w,kind)=>A.foreignRefreshInfo(w,w.me,kind);
function legacyRows(w){const serial=w.clubs[w.me].foreignSerial||0,rng=mk(w.seed+'|foreign-market|'+w.year+'|'+w.me+'|'+serial),out=[];for(const kind of ['ordinary','asia'])for(let i=0;i<(kind==='ordinary'?12:8);i++){const id='f'+w.year+'_'+w.me+'_'+serial+'_'+kind[0]+i;const p=A.P.foreignCandidate(T,rng,id,kind,i%3!==2,w.year);if(!w.players[id])out.push(p);}return out;}
test('off default permits unlimited refresh; only the selected category changes and initial list is free',()=>{
  const w=A.create('c03','off-refresh'),me=w.me,initial=rows(w,'ordinary'),asia=rows(w,'asia');
  assert.equal(w.foreignRefreshLimit,false);assert.equal(info(w,'ordinary').used,0);assert.equal(info(w,'ordinary').remaining,null);assert.deepEqual(A.foreignCandidates(w,me),legacyRows(w));
  for(let i=0;i<8;i++)assert.equal(A.foreignRefresh(w,me,'ordinary'),'');
  assert.equal(info(w,'ordinary').used,8);assert.deepEqual(rows(w,'asia'),asia);assert.notDeepEqual(rows(w,'ordinary'),initial);
  const ordinary=rows(w,'ordinary');assert.equal(A.foreignRefresh(w,me,'asia'),'');assert.deepEqual(rows(w,'ordinary'),ordinary);assert.equal(info(w,'asia').used,1);
});
test('5 per category on; denied refresh never changes selector, candidates, funds or RNG',()=>{
  const w=A.create('c03','limited-refresh');assert.equal(A.setForeignRefreshLimit(w,true),true);
  for(const kind of ['ordinary','asia']){
    for(let i=0;i<5;i++){assert.equal(info(w,kind).remaining,5-i);assert.equal(info(w,kind).allowed,true);assert.equal(A.foreignRefresh(w,w.me,kind),'');}
    assert.equal(info(w,kind).used,5);assert.equal(info(w,kind).remaining,0);assert.equal(info(w,kind).allowed,false);
    const before=clone(w),pool=rows(w,kind);assert.ok(A.foreignRefresh(w,w.me,kind));assert.deepEqual(w,before);assert.deepEqual(rows(w,kind),pool);
  }
  assert.ok(A.foreignRefresh(w,w.me));assert.ok(A.foreignRefresh(w,w.me,'bad'));assert.ok(A.foreignRefresh(w,'c01','ordinary'));
  assert.equal(A.setForeignRefreshLimit(w,'false'),false);assert.equal(w.foreignRefreshLimit,true);
  assert.equal(A.setForeignRefreshLimit(w,false),true);assert.equal(A.foreignRefresh(w,w.me,'ordinary'),'');assert.equal(A.setForeignRefreshLimit(w,true),true);
  assert.equal(info(w,'ordinary').used,6);assert.equal(info(w,'ordinary').remaining,0);assert.ok(A.foreignRefresh(w,w.me,'ordinary'));
});
test('legacy shared serial is migrated to each category without changing names or candidate ratings',()=>{
  const w=A.create('c03','legacy-refresh'),k=w.clubs[w.me];delete k.foreignOrdinarySerial;delete k.foreignAsiaSerial;k.foreignSerial=3;delete w.foreignRefreshLimit;
  const before=legacyRows(w);assert.deepEqual(A.foreignCandidates(w,w.me),before);
  const loaded=save.load(JSON.stringify(w),A);assert.ok(loaded.ok,loaded.error);const v=A.use(loaded.value);
  assert.equal(v.foreignRefreshLimit,false);assert.equal(info(v,'ordinary').used,3);assert.equal(info(v,'asia').used,3);assert.deepEqual(A.foreignCandidates(v,v.me),before);
  assert.equal(A.setForeignRefreshLimit(v,true),true);assert.equal(A.foreignRefresh(v,v.me,'asia'),'');assert.equal(info(v,'ordinary').used,3);assert.equal(info(v,'asia').used,4);assert.deepEqual(rows(v,'ordinary'),before.filter(p=>p.foreignCategory==='ordinary'));
  const checkLegacy=clone(v);checkLegacy.clubs[v.me].foreignSerial=4;assert.deepEqual(rows(v,'asia'),legacyRows(checkLegacy).filter(p=>p.foreignCategory==='asia'));
  const after=save.load(JSON.stringify(v),A);assert.ok(after.ok,after.error);assert.equal(after.value.foreignRefreshLimit,true);assert.equal(info(after.value,'ordinary').used,3);assert.equal(info(after.value,'asia').used,4);assert.deepEqual(A.foreignCandidates(after.value,v.me),A.foreignCandidates(v,v.me));
});
test('contract renew/sign after last refresh are independent from refresh count',()=>{
  const w=A.create('c03','contract-refresh'),c=w.me;A.setForeignRefreshLimit(w,true);
  for(const kind of ['ordinary','asia'])for(let i=0;i<5;i++)assert.equal(A.foreignRefresh(w,c,kind),'');
  const asia=A.list(w,c).find(p=>p.foreignCategory==='asia');assert.ok(asia);assert.equal(A.foreignRenew(w,c,asia.id,100000),'');
  const old=A.list(w,c).find(p=>p.foreignCategory==='ordinary'&&p.isP);assert.ok(old);const candidate=rows(w,'ordinary').find(p=>p.isP);assert.equal(A.foreignSign(w,c,candidate.id,100000,old.id),'');
  assert.equal(info(w,'ordinary').used,5);assert.equal(info(w,'asia').used,5);
});
test('same season carries refresh count from stove through season and resets at next stove, retains setting',()=>{
  let w=A.create('c03','next-year-refresh');A.setForeignRefreshLimit(w,true);for(let i=0;i<5;i++)A.foreignRefresh(w,w.me,'ordinary');A.foreignRefresh(w,w.me,'asia');
  open(w);assert.equal(info(w,'ordinary').remaining,0);assert.equal(info(w,'asia').remaining,4);assert.ok(A.foreignRefresh(w,w.me,'ordinary'));assert.equal(A.foreignRefresh(w,w.me,'asia'),'');
  let r=save.load(JSON.stringify(w),A);assert.ok(r.ok,r.error);w=A.use(r.value);assert.equal(info(w,'ordinary').used,5);assert.equal(info(w,'asia').used,2);
  w.phase='review';w.final=A.ids.slice();w.trust=100;A.closeYear(w);assert.ok(A.foreignRefresh(w,w.me,'asia'));A.draftAuto(w);
  assert.equal(w.phase,'market');assert.equal(w.foreignRefreshLimit,true);assert.equal(info(w,'ordinary').used,0);assert.equal(info(w,'asia').used,0);assert.equal(info(w,'ordinary').remaining,5);assert.equal(info(w,'asia').remaining,5);
});

test('candidate refresh UI disables exhausted category, retains independent tab and settings toggles',()=>{
  const fs=require('node:fs'),vm=require('node:vm'),src=fs.readFileSync(require('node:path').join(__dirname,'../manager/ui/app.js'),'utf8');
  const w=A.create('c03','ui-refresh'),V={sub:{foreignKind:'ordinary'}}, buttons=new Map(),paras=[],toggles=new Map(), messages=[];
  A.setForeignRefreshLimit(w,true);
  const ctx=vm.createContext({A,T,w,V,locked:false,owner:()=>true,lock:()=>{},
    add:(p,e)=>e,el:()=>({}),box:()=>({}),para:(p,text)=>{const e={textContent:text};paras.push(e);return e;},meter:()=>({lastChild:{}}),usd:v=>String(v),brief:()=>'',byOvr:()=>0,prow:()=>{},chips:()=>{},
    toggle:(p,k,label,on,fn)=>{toggles.set(k,{label,on,fn});return {};},
    btn:(p,label,k,fn)=>{const b={label,disabled:false,fn,click(){if(!this.disabled)this.fn(this);}};buttons.set(k,b);return b;},
    act:fn=>messages.push(fn())});
  vm.runInContext(src.slice(src.indexOf('  function marketRefreshSetting(c)'),src.indexOf('  function foreignContractSheet(p,renew)'))+';globalThis.paint=foreignView;globalThis.settings=marketRefreshSetting;',ctx);
  ctx.settings({});const toggle=toggles.get('foreign-refresh-limit');assert.equal(toggle.on,true);assert.match(paras.at(-1).textContent,/일반 0회 사용.*남은 5회.*아시아 0회 사용/);
  for(let i=0;i<5;i++){ctx.paint({});const b=buttons.get('foreign-refresh');assert.equal(b.disabled,false);assert.match(b.label,new RegExp('\\('+String(5-i)+'/5\\)'));b.click();}
  ctx.paint({});let b=buttons.get('foreign-refresh');assert.equal(b.disabled,true);assert.match(b.label,/\(0\/5\)/);b.click();assert.equal(info(w,'ordinary').used,5);b.fn();assert.match(messages.at(-1),/5회를 모두 사용/);assert.equal(info(w,'ordinary').used,5);
  V.sub.foreignKind='asia';ctx.paint({});b=buttons.get('foreign-refresh');assert.equal(b.disabled,false);assert.match(b.label,/\(5\/5\)/);b.click();assert.equal(info(w,'asia').used,1);
  toggle.fn(false);assert.equal(w.foreignRefreshLimit,false);V.sub.foreignKind='ordinary';ctx.paint({});b=buttons.get('foreign-refresh');assert.equal(b.disabled,false);b.click();assert.equal(info(w,'ordinary').used,6);toggle.fn(true);ctx.paint({});assert.equal(buttons.get('foreign-refresh').disabled,true);
});
