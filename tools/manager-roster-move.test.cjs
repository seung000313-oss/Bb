'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const app=fs.readFileSync(path.resolve(__dirname,'../manager/ui/app.js'),'utf8');
const a=app.slice(app.indexOf('  function swapAt('),app.indexOf('  // Only dedicated move controls'));
const P=require('../manager/core/players.js');const POSK=Object.fromEntries(P.POS.map(q=>[q,q]));const c=vm.createContext({A:{P},POSK});vm.runInContext(a,c);
const plain=x=>JSON.parse(JSON.stringify(x));
const mk=(id,isP=false,lv=1)=>({id,isP,lv,inj:0});
test('tap or drag committed lineup exchange preserves unique identities and field positions',()=>{
 let line=[{id:'a',pos:'SS'},{id:'b',pos:'C'}],p=[mk('a'),mk('b'),mk('c')],r=c.swapMoveLine(line,p,'0','1');
 assert.deepEqual(plain(r.line),[{id:'b',pos:'C'},{id:'a',pos:'SS'}]);assert.equal(line[0].id,'a');
 for(const args of [['0','bench:c'],['bench:c','0']])assert.deepEqual(plain(c.swapMoveLine(line,p,...args).line),[{id:'c',pos:'SS'},{id:'b',pos:'C'}]);
});
test('bench to bench, injured, 2군, pitchers and duplicates are rejected',()=>{
 let line=[{id:'a',pos:'SS'},{id:'b',pos:'C'}],p=[mk('a'),mk('b'),mk('c',true),mk('d',false,2),{...mk('e'),inj:{d:3}}];
 for(const [a,b] of [['bench:c','bench:d'],['0','bench:c'],['0','bench:d'],['0','bench:e'],['0','bench:b']])assert.ok(c.swapMoveLine(line,p,a,b).error);
 assert.equal(line[0].id,'a');
});
test('staff swaps rotation/closer/setup while keeping unique assignment; replaces from available pitcher bench',()=>{
 let k={rot:['a','b','c','d','e'],cl:'f',su:['g','h']},p='abcdefghij'.split('').map(id=>mk(id,true));let r=c.swapMoveStaff(k,p,'rot:0','cl');
 assert.deepEqual(plain(r),{rot:['f','b','c','d','e'],cl:'a',su:['g','h']});assert.equal(k.rot[0],'a');
 r=c.swapMoveStaff(k,p,'su:0','bench:i');assert.deepEqual(plain(r.su),['i','h']);assert.equal(new Set([...r.rot,r.cl,...r.su]).size,8);
 assert.ok(c.swapMoveStaff(k,p,'bench:i','bench:j').error);assert.ok(c.swapMoveStaff(k,[...p,mk('x')],'cl','bench:x').error);
});
test('live field exchange swaps positions only; pitcher and invalid targets do not alter draft',()=>{
 let line=[{id:'a',pos:'SS'},{id:'b',pos:'C'}];
 const players={a:{id:'a',isP:false,pos:'SS',trainedPositions:['C']},b:{id:'b',isP:false,pos:'C',trainedPositions:['SS']}};assert.equal(c.swapMoveDefense(line,'SS','C',players),'');assert.deepEqual(line,[{id:'a',pos:'C'},{id:'b',pos:'SS'}]);
 assert.ok(c.swapMoveDefense(line,'P','C',players));assert.ok(c.swapMoveDefense(line,'XXX','SS',players));assert.equal(line[0].pos,'C');
});
test('tap selection survives scrolling; drag autoscroll and drop use the same commit callback',()=>{
 const nodes=[],commits=[],scroll={scrollTop:0,getBoundingClientRect:()=>({top:0,bottom:200})};let raf,seq=0;
 function node(rect={left:0,right:100,top:0,bottom:44,width:100,height:44}){const attrs={},events={},classes=new Set(),o={attrs,events,isConnected:true,rect,classList:{toggle(k,on){on?classes.add(k):classes.delete(k);},remove(k){classes.delete(k);},contains:k=>classes.has(k)},setAttribute(k,v){attrs[k]=v;},getBoundingClientRect(){return o.rect;},getRootNode(){return {};},setPointerCapture(){},addEventListener(k,f){events[k]=f;}};return o;}
 const parent=node(),context={para:()=>node(),btn:(p,l,k,fn)=>{let z=node();z.click=fn;nodes.push(z);return z;},host:scroll,locked:false,requestAnimationFrame:f=>{raf=f;return ++seq;},cancelAnimationFrame(){raf=null;},setTimeout:f=>f(),getComputedStyle:()=>({overflowY:'auto'})};vm.createContext(context);
 vm.runInContext(app.slice(app.indexOf('  function moveGroup('),app.indexOf('  function tacticalPanel(')),context);
 const rows=[node({left:0,right:100,top:0,bottom:44,width:100,height:44}),node({left:0,right:100,top:130,bottom:180,width:100,height:50})],bind=context.moveGroup(parent,'fixture',(a,b)=>{commits.push([a,b]);});
 const one=bind(rows[0],'a','A'),two=bind(rows[1],'b','B');
 one.click();assert.equal(one.attrs['aria-pressed'],'true');scroll.scrollTop=80;assert.equal(one.attrs['aria-pressed'],'true');two.click();assert.deepEqual(commits,[['a','b']]);
 const e=(x,y)=>({button:0,pointerId:4,clientX:x,clientY:y});
 one.events.pointerdown(e(10,20));one.events.pointermove(e(10,175));assert.ok(rows[1].classList.contains('mg-move-target'));raf();assert.equal(scroll.scrollTop,92);one.events.pointerup(e(10,175));assert.deepEqual(commits,[['a','b'],['a','b']]);
 one.click();one.events.keydown({key:'Escape',stopPropagation(){}});assert.equal(one.attrs['aria-pressed'],'false');
});
test('automatic field assignment resolves three-way chain with trained positions, no duplicated/empty position, no batting-order or identity changes',()=>{
 const players={a:{id:'a',pos:'SS',trainedPositions:['2B']},b:{id:'b',pos:'2B',trainedPositions:['3B']},c:{id:'c',pos:'3B',trainedPositions:['SS']},d:{id:'d',pos:'C'}};
 const line=[{id:'a',pos:'SS'},{id:'b',pos:'2B'},{id:'c',pos:'3B'},{id:'d',pos:'C'}],before=JSON.stringify(line);
 const moved=plain(c.autoFieldPositions(line,0,'2B',players));
 assert.deepEqual(moved,[{id:'a',pos:'2B'},{id:'b',pos:'3B'},{id:'c',pos:'SS'},{id:'d',pos:'C'}]);
 assert.equal(JSON.stringify(line),before);
 assert.ok(moved.every(x=>c.positionFits(players[x.id],x.pos)));assert.equal(new Set(moved.map(x=>x.pos)).size,line.length);
 assert.deepEqual(plain(c.autoFieldPositions(line,0,'2B',players)),moved);
});
test('an explicit incompatible position stays requested while remaining players prefer legal slots; prior non-conflicting draft lock remains',()=>{
 const players={a:{id:'a',pos:'SS'},b:{id:'b',pos:'2B',trainedPositions:['3B']},c:{id:'c',pos:'3B',trainedPositions:['SS']},d:{id:'d',pos:'C'}};
 const line=[{id:'a',pos:'SS'},{id:'b',pos:'2B'},{id:'c',pos:'3B'},{id:'d',pos:'C'}];
 const moved=plain(c.autoFieldPositions(line,0,'2B',players,{d:'C'}));
 assert.equal(moved[0].pos,'2B');assert.equal(moved[3].pos,'C');
 assert.equal(moved.filter(x=>!c.positionFits(players[x.id],x.pos)).length,1);
 assert.deepEqual(moved.map(x=>x.id),line.map(x=>x.id));
 assert.equal(c.autoFieldPositions(line,0,'P',players),null);
 assert.equal(c.autoFieldPositions([{id:'a',pos:'SS'},{id:'a',pos:'2B'}],0,'2B',players),null);
});
test('white for primary/secondary/trained and DH, red for incompatible from initial option construction, no label differences; runtime penalty untouched',()=>{
 const T=require('../manager/data/tuning.json'),p={id:'x',isP:false,pos:'SS',positions:['SS','2B'],trainedPositions:['3B']};
 const options=plain(c.positionOptions(p));
 assert.deepEqual(options.filter(x=>x[2]).map(x=>x[0]).sort(),['2B','3B','DH','SS']);
 assert.ok(options.every(x=>x[0]===x[1]));
 const node={attrs:{},style:{},setAttribute(k,v){this.attrs[k]=v;}};node.style.setProperty=function(k,v,prio){this[k]=[v,prio];};
 c.markPositionFit(node,true);assert.deepEqual(node.style.color,['#ffffff','important']);assert.equal(node.attrs['data-position-fit'],'yes');
 c.markPositionFit(node,false);assert.deepEqual(node.style.color,['#ff7479','important']);assert.equal(node.attrs['data-position-fit'],'no');
 assert.equal(P.misfit(T,p,'3B'),0);assert.ok(P.misfit(T,p,'C')>0);
});
test('all 10 real club rosters: every possible requested field assignment preserves batting order and is at least as compatible as direct swap',()=>{
 const T=require('../manager/data/tuning.json'),data=require('../manager/data/league.json'),S=require('../manager/core/squad.js');
 let checks=0,improved=0;
 for(const club of data.clubs){const pool=data.players.filter(p=>p.club===club.id&&!p.isP).map(p=>({...p,fat:0,lv:1})),players=Object.fromEntries(pool.map(p=>[p.id,p])),line=S.autoLine(T,pool,false);
  if(line.length!==9)continue;
  const bad=l=>l.filter(x=>!c.positionFits(players[x.id],x.pos)).length;
  for(let i=0;i<line.length;i++)for(const q of P.POS){const next=plain(c.autoFieldPositions(line,i,q,players)),simple=plain(line),j=simple.findIndex(x=>x.pos===q),old=simple[i].pos;simple[i].pos=q;simple[j].pos=old;
   assert.equal(next[i].pos,q);assert.equal(new Set(next.map(x=>x.pos)).size,9);assert.deepEqual(next.map(x=>x.id),line.map(x=>x.id));assert.ok(bad(next)<=bad(simple));if(bad(next)<bad(simple))improved++;checks++;
  }
 }
 assert.equal(checks,810);assert.ok(improved>0);console.log('810 real-roster forced assignments, improved over direct swaps:',improved);
});
