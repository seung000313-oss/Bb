'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const html=fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8');
const cut=(x,y)=>html.slice(html.indexOf(x),html.indexOf(y,html.indexOf(x)));
function pitchContext(){
 const ctx=vm.createContext({n9Rotation:ps=>ps.filter(p=>p.role==='SP').slice(0,5),n9Staff:r=>r.n9Pen.map(w=>r.pitchers.find(p=>p.name===w)||null),n9StaffChoices:r=>r.pitchers.filter(p=>!p.blk&&['RP','CP'].includes(p.role)),n9RotationToken:p=>p?.name,n9UseRotation:(ps,ids)=>[...ids.map(n=>ps.find(p=>p.name===n)),...ps.filter(p=>!ids.includes(p.name))]});
 vm.runInContext(cut('function n9MovePitchRole','function preLineup')+';this.move=n9MovePitchRole;',ctx);return ctx;
}
function roster(){return {pitchers:[1,2,3,4,5,6].map(n=>({name:'S'+n,role:'SP'})).concat([1,2,3].map(n=>({name:'R'+n,role:'RP'}))),n9Pen:['R1','R2',null,null,null]}}
test('tap/drag route rotates two starters, replaces starter from reserve and validates role',()=>{
 const {move}=pitchContext(),r=roster();a.equal(move(r,'r',0,'r',2),true);a.equal(r.pitchers[0].name,'S3');a.equal(r.pitchers[2].name,'S1');
 a.equal(move(r,'x',5,'r',1),true);a.equal(r.pitchers[1].name,'S6');a.equal(new Set(r.pitchers).size,9);
 const before=JSON.stringify(r);a.match(move(r,'r',0,'p',1),/자격/);a.match(move(r,'x',6,'r',0),/선발 투수/);a.equal(JSON.stringify(r),before);
});
test('relief roles swap and reserve reliever fills vacant role; no cross-role/duplicate move',()=>{
 const {move}=pitchContext(),r=roster();a.equal(move(r,'p',0,'p',1),true);a.deepEqual(Array.from(r.n9Pen),['R2','R1',null,null,null]);
 a.equal(move(r,'x',8,'p',4),true);a.equal(r.n9Pen[4],'R3');a.equal(move(r,'p',4,'p',3),true);a.equal(r.n9Pen[3],'R3');a.equal(r.n9Pen[4],null);
 a.match(move(r,'x',0,'p',0),/구원 투수/);a.match(move(r,'l',1,'p',0),/타자와 투수/);
});
function fakeUI(){
 function classes(){const c=new Set();return{toggle:(k,v)=>v?c.add(k):c.delete(k),add:k=>c.add(k),remove:k=>c.delete(k),has:k=>c.has(k)}}
 const keys=['l:0','l:1','b:0'],rows=keys.map(k=>({dataset:{n9MoveSlot:k},classList:classes(),addEventListener(n,f){this[n]=f;}}));
 const buttons=keys.map(k=>({dataset:{n9Move:k},isConnected:true,attrs:{},setAttribute(k,v){this.attrs[k]=v},setPointerCapture(){}}));
 const cancel={},label={textContent:'initial'},status={dataset:{},querySelector:s=>s==='span'?label:cancel};
 const el={querySelector:()=>status,querySelectorAll:s=>s.includes('slot')?rows:buttons,contains:x=>rows.includes(x),scrollTop:0,getBoundingClientRect:()=>({top:0,bottom:100})};
 let current=rows[1],raf=null;
 const ctx=vm.createContext({document:{elementFromPoint:()=>({closest:()=>current})},requestAnimationFrame:f=>(raf=f,1),cancelAnimationFrame:()=>{raf=null},setTimeout:f=>f()});
 vm.runInContext(cut('function n9BindMoves','function n9PitchRole')+';this.bind=n9BindMoves;',ctx);
 let calls=[];ctx.bind(el,(x,y)=>{calls.push([x,y]);return y==='b:0'?'invalid':true});
 return{rows,buttons,cancel,label,status,calls,el,setTarget:r=>current=r,frame:()=>raf?.()};
}
const ev=(x=10,y=10)=>({button:0,pointerId:1,clientX:x,clientY:y,preventDefault(){},stopPropagation(){}});
test('two taps select then move; name click not consumed; cancellation and invalid move stay safe',()=>{
 const f=fakeUI();f.buttons[0].onclick(ev());a.equal(f.buttons[0].attrs['aria-pressed'],'true');
 f.rows[1].click({target:{closest:()=>true}});a.equal(f.calls.length,0);
 f.buttons[2].onclick(ev());a.equal(f.label.textContent,'invalid');a.equal(f.buttons[0].attrs['aria-pressed'],'true');
 f.cancel.onclick();a.equal(f.buttons[0].attrs['aria-pressed'],'false');
 f.buttons[1].onclick(ev());f.buttons[0].onclick(ev());a.deepEqual(f.calls[1],['l:1','l:0']);a.equal(f.buttons[1].attrs['aria-pressed'],'false');
});
test('drag threshold, drag target and edge scrolling; cancellation never commits',()=>{
 const f=fakeUI(),h=f.buttons[0];h.onpointerdown(ev(10,10));h.onpointermove(ev(13,12));h.onpointerup(ev(13,12));a.equal(f.calls.length,0);
 h.onpointerdown(ev(10,10));h.onpointermove(ev(40,95));a.ok(f.rows[1].classList.has('n9-move-target'));f.frame();a.ok(f.el.scrollTop>0);h.onpointercancel(ev(40,95));a.equal(f.calls.length,0);
 h.onpointerdown(ev(10,10));h.onpointermove(ev(40,95));h.onpointerup(ev(40,95));a.deepEqual(f.calls[0],['l:0','l:1']);
});
