'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const html=fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8');
const start=html.indexOf("const FIELD_POS="),end=html.indexOf("const isPitchPos=",start);
const box=vm.createContext({esc:s=>String(s).replace(/"/g,'&quot;')});vm.runInContext(html.slice(start,end)+';this.api={n9AssignFieldPositions,n9PositionAllowed,n9PositionOptions,FIELD_POS};',box);
const {n9AssignFieldPositions:assign,n9PositionAllowed:allowed,n9PositionOptions:options,FIELD_POS}=box.api;
const row=(name,pos,nat)=>({name,pos,nat});
const fixture=()=>[row('A','C',['C','1B']),row('B','1B',['1B','2B']),row('C','2B',['2B','C']),...['3B','SS','LF','CF','RF','DH'].map(x=>row(x,x,[x]))];
test('multi-step legal assignment, explicit selection pinned, unchanged order and six other positions',()=>{
 const lineup=fixture(),order=lineup.map(x=>x.name);
 const out=assign(lineup,0,'1B');
 a.deepEqual(lineup.map(p=>p.pos),['1B','2B','C','3B','SS','LF','CF','RF','DH']);a.deepEqual(lineup.map(p=>p.name),order);a.equal(out.incompatible,0);a.equal(out.changes.length,3);a.equal(new Set(lineup.map(p=>p.pos)).size,9);
});
test('manual incompatible choice retained, optimal remaining matching and DH compatibility',()=>{
 const l=fixture();a.equal(allowed(l[0],'DH'),true);a.equal(allowed(l[0],'RF'),false);
 const out=assign(l,0,'RF');a.equal(l[0].pos,'RF');a.equal(new Set(l.map(p=>p.pos)).size,9);a.ok(out.incompatible>=1);
 const d=fixture(),old=d[0].name;a.equal(assign(d,0,'DH').filled,9);a.equal(d[0].name,old);a.equal(d[0].pos,'DH');a.equal(new Set(d.map(p=>p.pos)).size,9);
});
test('already legal assigned slots preserved, partial lineup does not manufacture players',()=>{
 const l=fixture(),prior=JSON.stringify(l);a.equal(assign(l,0,'C').changes.length,0);a.equal(JSON.stringify(l),prior);
 l[2]=null;l[6]=null;const out=assign(l,0,'1B');a.equal(out.filled,7);a.equal(l[2],null);a.equal(l[6],null);a.equal(new Set(l.filter(Boolean).map(p=>p.pos)).size,7);
});
test('white legal and red incompatible options pre-render, selected incompatible still allowed',()=>{
 const p=row('X','RF',['C','1B']);const h=options(p,Object.fromEntries(FIELD_POS.map(x=>[x,x])));
 a.match(h,/value="C" data-position-fit="yes"[^>]*color:#fff/);a.match(h,/value="1B" data-position-fit="yes"[^>]*color:#fff/);a.match(h,/value="DH" data-position-fit="yes"[^>]*color:#fff/);
 a.match(h,/value="RF" data-position-fit="no"[^>]*color:#ff6269[^>]*selected/);a.doesNotMatch(h,/disabled/);
});
test('pre-existing conflict is repaired deterministically when position is selected',()=>{
 const l=fixture();l[1].pos='C';l[2].pos='C';
 const result=assign(l,0,'1B');a.equal(result.incompatible,0);a.deepEqual(l.map(p=>p.pos),['1B','2B','C','3B','SS','LF','CF','RF','DH']);
 const again=fixture();again[1].pos='C';again[2].pos='C';assign(again,0,'1B');a.deepEqual(again,l);
});
