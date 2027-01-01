'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),P=require('../manager/ui/profile.js');
const displayRating=v=>Number.isFinite(v)?Math.round(Math.min(99,30+.7*v)):null;
const hitter={id:'a',name:'타자',age:27,pos:'CF',club:'a',current:75,contact:82.7,power:91,speed:89,acceleration:52,fieldReaction:71,catching:63,throwPower:84,fieldRange:73,pot:87};
const pitcher={id:'b',name:'투수',age:30,pos:'P',isP:true,club:'a',current:70,control:86,stuff:76,velo:149,stamina:56,fieldReaction:77,tempo:36,pickoff:91,mental:48,pot:92,ars:['ff','sl','ch']};
function config(p,level){return {player:p,team:[p],ovr:p=>p.current,current:p.current,potential:p.pot,displayRating,scoutLevel:level};}
function mockDoc(){function Elem(tag){this.tagName=tag;this.childNodes=[];this.style={};this.attrs={};this.textContent='';}Elem.prototype.appendChild=function(x){this.childNodes.push(x);return x;};Elem.prototype.setAttribute=function(k,v){this.attrs[k]=String(v);};return {createElement:k=>new Elem(k),createElementNS:(_,k)=>new Elem(k)};}
function flatten(n){return [n,...n.childNodes.flatMap(flatten)];}
for(const p of [hitter,pitcher])test(p.name+' 4개 공개 수준의 렌더/정확값 격리',()=>{
 const doc=mockDoc(),parent=doc.createElement('root');
 const full=P.render(parent,{...config(p,'full'),doc});
 assert.ok(flatten(full).some(x=>x.tagName==='svg'));
 for(const level of ['partial','mostly','hidden']){
   const spec=config(p,level),before=JSON.stringify(spec.player),v=P.scoutView(spec),nodes=flatten(P.render(parent,{...spec,doc}));
   assert.equal(JSON.stringify(spec.player),before);
   assert.equal(v.current,displayRating(p.current)); assert.equal(nodes.filter(x=>x.attrs['data-value']).length,1);
   assert.equal(nodes.filter(x=>x.tagName==='svg'||x.tagName==='details'||x.className==='sp-track').length,0);
   assert.equal(nodes.filter(x=>x.attrs.title||x.className==='sp-stars').length,0);
   if(level==='partial'){assert.deepEqual(v.rows.filter(x=>x.exact).map(x=>x.id),p.isP?['control','stuff']:['contact','power']);assert.equal(v.rows.length,9);assert.ok(v.rows.every(x=>x.color));}
   if(level==='mostly'){assert.ok(v.rows.every(x=>!x.exact&&x.color));assert.ok(v.rows.every(x=>x.id!=='potential'));assert.equal(v.rows.length,8);}
   if(level==='hidden'){assert.ok(v.rows.length>=1&&v.rows.length<=3);assert.ok(v.rows.every(x=>!x.exact&&!x.color));assert.deepEqual(P.scoutView(spec),v);}
   for(const row of v.rows.filter(x=>!x.exact)){const parts=row.text.match(/^(\d+)~(\d+)/);assert.ok(parts,row.text);const actual=row.id==='potential'?displayRating(p.pot):p[row.id];assert.ok(+parts[1]<=actual&&actual<=+parts[2],row.id+' '+actual+' '+row.text);assert.ok(+parts[2]-+parts[1]<=(level==='partial'?5:10));}
 }
});
test('범위 경계 및 상한과 고정 숨김 필드',()=>{
 for(let x=0;x<=100;x+=.1)for(const width of [5,10]){let v=P.scoutRange('control',x,width);assert.ok(v.low<=x&&x<=v.high);assert.ok(v.high-v.low<=width);}
 for(let i=0;i<100;i++){const p={...hitter,id:String(i)},a=P.scoutView(config(p,'hidden')),updated=P.scoutView(config({...p,contact:31,power:62,pot:99},'hidden'));assert.deepEqual(a.rows.map(x=>x.id),updated.rows.map(x=>x.id));}
 assert.equal(P.disclosureLevel('bad'),'full');
});
