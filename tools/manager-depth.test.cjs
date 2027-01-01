'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs'), path=require('node:path');
const G=require('../assets/pitch-grade.js');
const T=require('../manager/data/tuning.json'), P=require('../manager/core/players.js'), S=require('../manager/core/squad.js'), data=require('../manager/data/league.json');
const source=fs.readFileSync(path.join(__dirname,'../manager/ui/app.js'),'utf8');
const block=source.slice(source.indexOf('  function byOvr(a, b)'),source.indexOf('  // ---- 전술 ----'));
function node(tag, text, cls) {
  return {tag,textContent:text||'',className:cls||'',children:[],style:{setProperty(k,v){this[k]=v;}},attrs:{},appendChild(c){this.children.push(c);return c;},setAttribute(k,v){this.attrs[k]=v;}};
}
const A={P,S,ovr:p=>P.ovr(T,p),list:()=>[],payroll:()=>0}, POSK={P:'투수',C:'포수','1B':'1루수','2B':'2루수','3B':'3루수',SS:'유격수',LF:'좌익수',CF:'중견수',RF:'우익수',DH:'지명타자'}, ctx={T,A,C:{players:P},POSK,VIEW:{},el:node,add:(p,c)=>p.appendChild(c),box:(p,tag,cls)=>p.appendChild(node(tag,'',cls)),btn:(p,text,action,fn,cls)=>p.appendChild(Object.assign(node('button',text,cls),{action,fn})),para:(p,text,cls)=>p.appendChild(node('p',text,cls)),svg:(p,tag,attrs)=>p.appendChild(Object.assign(node(tag),{attrs})),status:p=>p.inj?[p.inj.n+' '+p.inj.d+'일','bad']:p.pain?['통증','bad']:['등판 가능','ok'],playerSheet:id=>{ctx.clicked=id;}};
vm.createContext(ctx); vm.runInContext(block+'\nglobalThis.depthBats=depthBats;globalThis.depthStaff=depthStaff;globalThis.depthField=depthField;globalThis.pitcherDepth=pitcherDepth;globalThis.pitchRole=pitchRole;',ctx);
const plain=v=>JSON.parse(JSON.stringify(v)), depth=all=>plain(ctx.depthBats(all)), staff=(all,k)=>plain(ctx.depthStaff(all,k));
const bat=(id,pos,score,extra={})=>Object.assign({id,name:id,isP:false,pos,positions:[pos],lv:1,fat:0,contact:score,power:score,speed:score},extra);
const pit=(id,role,lv=1)=>({id,name:id,isP:true,role,pos:'P',lv,control:75,stuff:75,velo:145,stamina:75,fat:0,pitchRepertoire:[{n:'포심',v:145,u:62,g:'B',source:'game-estimate'},{n:'슬라이더',v:126,u:38,g:'C',source:'game-estimate'}]});
const everyNode=(n)=>[n,...n.children.flatMap(everyNode)];

test('all 10 real team rosters: unique best nine, familiar position, 2 backups maximum, no roster mutation',()=>{
  for(const club of data.clubs){
    const all=data.players.filter(p=>p.club===club.id).map((p,i)=>({...p,lv:i%4===0?2:1,fat:0})), old=JSON.stringify(all), l=depth(all);
    assert.deepEqual(l.map(x=>x.pos),P.POS);
    const ids=l.flatMap(x=>x.first?[x.first.id]:[]);assert.equal(new Set(ids).size,ids.length,club.name);
    for(const x of l){if(x.first)assert.ok(!x.first.isP&&!x.first.inj&&(x.pos==='DH'||P.familiar(x.first,x.pos)),club.name+x.pos);assert.ok(x.backs.length<=2);assert.ok(x.backs.every(b=>b.p.id!==x.first?.id&&!b.p.isP&&(x.pos==='DH'||P.familiar(b.p,x.pos))));}
    assert.equal(JSON.stringify(all),old);
  }
});
test('maximum matching reserves versatile player for scarce place, favors healthy first-team, allows unlocked second-team',()=>{
  const all=[bat('flex','2B',99,{positions:['2B','SS']}),bat('second','2B',46),bat('catcher','C',60),bat('right','RF',62),bat('center','CF',62),bat('left','LF',60),bat('third','3B',58),bat('1st','1B',56),bat('dh','DH',65),bat('2g','C',98,{lv:2}),bat('inj','SS',99,{inj:{n:'부상',d:10}}),pit('pitch','SP')];
  const l=depth(all);
  assert.equal(l.find(x=>x.pos==='SS').first.id,'flex');assert.equal(l.find(x=>x.pos==='2B').first.id,'second');assert.equal(l.find(x=>x.pos==='C').first.id,'catcher');assert.equal(l.find(x=>x.pos==='C').backs[0].p.id,'2g');assert.equal(l.find(x=>x.pos==='SS').backs[0].p.id,'inj');assert.equal(l.filter(x=>x.first).length,9);
  const without=depth(all.filter(p=>p.id!=='catcher'));assert.equal(without.find(x=>x.pos==='C').first.id,'2g');
  const locked=depth(all.filter(p=>p.id!=='catcher').map(p=>p.id==='2g'?{...p,lock:3}:p));assert.equal(locked.find(x=>x.pos==='C').first,null);
});
test('pitchers grouped by actual assigned role and roster level, stable rotation/setup order',()=>{
  const all=[pit('starterB','SP'),pit('starterA','RP'),pit('closer','RP'),pit('setupB','SP'),pit('setupA','RP'),pit('mid','SP'),pit('farmSP','SP',2),pit('farmRP','RP',2),bat('notPit','C',60)];
  const club={rot:['starterA','starterB','farmSP'],cl:'closer',su:['setupA','setupB']};
  const l=staff(all,club).map(g=>[g[1],g[2].map(p=>p.id)]);
  assert.deepEqual(l,[['SP',['starterA','starterB']],['SU',['setupA','setupB']],['CL',['closer']],['RP',['mid']],['2G',['farmSP','farmRP']]]);
  assert.equal(new Set(l.flatMap(x=>x[1])).size,8);assert.equal(staff([],{}).every(x=>x[2].length===0),true);
});
test('actual depth field renderer yields nine click-targets (vacancies disabled), no pitcher and detail routing intact',()=>{
  const all=[bat('first','C',50),bat('next','C',40,{lv:2}),bat('third','C',35,{inj:{n:'부상',d:2}})];
  const root=node('section');ctx.depthField(root,ctx.depthBats(all));const nodes=everyNode(root);
  const cards=nodes.filter(n=>/^depth:[A-Z0-9]+$/.test(n.action||''));assert.equal(cards.length,9);assert.equal(cards.filter(c=>c.disabled).length,7);assert.ok(!cards.some(c=>c.action==='depth:P'));
  const catcher=cards.find(c=>c.action==='depth:C');catcher.fn();assert.equal(ctx.clicked,'first');assert.ok(catcher.attrs['aria-label'].includes('1군'));
  assert.equal(nodes.filter(n=>/^depth-back:C:/.test(n.action||'')).length,2);
  const backups=nodes.filter(n=>/^depth-back:C:/.test(n.action||''));
  assert.ok(everyNode(backups[0]).some(n=>n.textContent==='2군'));assert.ok(everyNode(backups[1]).some(n=>String(n.textContent).includes('부상')));
  assert.ok(cards.every(c=>Number.isFinite(parseFloat(c.style.left))&&Number.isFinite(parseFloat(c.style.top))));
});

test('five ordered rotation slots, role depth all pitchers exactly once, real profile actions',()=>{
 const all=[pit('starterB','SP'),pit('starterA','RP'),pit('closer','RP'),pit('setupB','SP'),pit('setupA','RP'),pit('mid','SP'),pit('farmSP','SP',2),pit('farmRP','RP',2),bat('notPit','C',60)];
 const club={rot:['starterA','starterB','missing','mid'],cl:'closer',su:['setupA','setupB']};
 const prior=JSON.stringify([all,club]),root=node('section');ctx.pitcherDepth(root,all,club,'starterB');
 const nodes=everyNode(root),cards=nodes.filter(n=>/^pit-rot:/.test(n.action||''));
 assert.equal(cards.length,5);assert.equal(cards.filter(c=>c.disabled).length,2);
 assert.equal(cards[1].className.includes('next'),true);assert.ok(cards[1].attrs['aria-label'].includes('다음 선발'));
 cards[0].fn();assert.equal(ctx.clicked,'starterA');assert.equal(everyNode(cards[0]).filter(x=>x.className.includes('n9-pitch-chip')).length,2);assert.ok(everyNode(cards[0]).some(x=>x.attrs['data-pitch-grade']==='B'));
 const depth=nodes.filter(n=>/^pit-depth:/.test(n.action||''));
 assert.equal(depth.length,8);assert.equal(new Set(depth.map(r=>{r.fn();return ctx.clicked;})).size,8);
 assert.deepEqual(JSON.stringify([all,club]),prior);
 assert.equal(ctx.pitchRole(all[6],club),'2군 선발 후보');
 assert.equal(ctx.pitchRole(all[7],club),'2군 구원 후보');
});
