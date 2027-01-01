'use strict';
const assert=require('node:assert/strict'), test=require('node:test'), fs=require('node:fs'), path=require('node:path');
const P=require('../manager/ui/profile.js'), G=require('../career/core/growth.js'), T=require('../career/data/tuning.json');
const bat=(id,current,pot,age=24)=>({id,name:id,club:'c01',role:'B',age,current,potential:pot,contact:current,power:current,speed:current});
const pitcher=(id,rating,ars)=>({id,name:id,club:'c01',isP:true,role:'SP',current:rating,pot:rating+5,stuff:rating,control:rating,velo:146,ars});
const ovr=p=>p.current;
function mockDoc(){function Elem(tag){this.tagName=tag;this.childNodes=[];this.style={};this.attrs={};this.textContent='';}Elem.prototype.appendChild=function(x){this.childNodes.push(x);return x;};Elem.prototype.setAttribute=function(k,v){this.attrs[k]=String(v);};return {createElement:k=>new Elem(k),createElementNS:(_,k)=>new Elem(k)};}
function flatten(n){return [n,...n.childNodes.flatMap(flatten)];}
test('midrank percentile, 10% half-star bands, ties and minimum population',()=>{
 const a=P.rank(100,[100,90,80,70,60,50,40,30,20,10]);assert.deepEqual(a,{rank:1,n:10,top:5,stars:5,ties:1});
 const b=P.rank(80,[80,100,80,30]);assert.equal(b.rank,2);assert.equal(b.top,50);assert.equal(b.ties,2);assert.equal(P.rank(1,[1]),null);
 assert.equal(P.rank(10,[100,90,80,70,60,50,40,30,20,10]).stars,.5);
 assert.equal(P.rank(30,[40,20]).n,3,'self is included when not in peer list');
});
test('team rankings include self once and never compare pitchers to hitters or missing potential',()=>{
 const me=bat('me',80,92),other=bat('x',80,90),lower=bat('y',60,undefined),p=pitcher('p',99,['ff']);
 const team=[other,lower,p],before=JSON.stringify({team,me});
 const a=P.analyze({player:me,team,current:me.current,ovr});assert.equal(a.rank.n,3);assert.equal(a.rank.ties,2);assert.equal(a.potentialRank.n,2);assert.equal(a.potentialRank.rank,1);assert.equal(a.stats[0].rank.n,3);
 assert.equal(P.analyze({player:me,team:[me,other],ovr}).rank.n,2);assert.equal(P.analyze({player:me,team,ovr,teamComparable:false}).rank,null);assert.equal(JSON.stringify({team,me}),before);
});
test('neutral potential projection does not alter player, old player peak does not fall, unrecorded values remain unknown',()=>{
 const p={age:22,role:'B',potential:.87},before=JSON.stringify(p),v=P.projectedPeak(67,p.age,p.potential,T,G.ageBase,p);assert.ok(v>67&&v<110);assert.equal(P.projectedPeak(83,37,.85,T,G.ageBase,{}),83);assert.equal(P.projectedPeak(67,null,.85,T,G.ageBase,{}),null);assert.equal(JSON.stringify(p),before);
 const t=P.analyze({player:bat('m',70,undefined),team:[bat('b',80,94)],ovr,project:(p,v)=>({value:v+4,kind:'estimated',label:'추정'})});assert.equal(t.potential.value,74);assert.equal(t.potential.kind,'estimated');assert.equal(t.potentialEstimated,1);
});
test('hot/cold visualization score derives from abilities not fake batting rates, pitch mix recorded > card > labelled model > unknown',()=>{
 const z=P.zoneData({contact:80,power:70});assert.equal(z.length,3);assert.ok(z[1][1]>z[0][0]);assert.equal(P.zoneData({contact:80}),null);
 const p=pitcher('p',70,['ff','sl','ch']);const plan=P.pitchData(p,null,T.pitches.firstShare);assert.equal(plan.kind,'planned');assert.equal(plan.rows[0].name,'포심');assert.ok(Math.abs(plan.rows.reduce((s,x)=>s+x.share,0)-100)<.2);assert.ok(plan.rows[0].share>plan.rows[1].share);
 const observed=P.pitchData(p,[{id:'ff',n:30,velo:148.1},{id:'sl',n:10,velo:129.7}],T.pitches.firstShare);assert.equal(observed.kind,'recorded');assert.equal(observed.rows[0].share,75);assert.equal(observed.rows[0].velo,148.1);
 const db=P.pitchData({...p,arsenal:[{n:'포심',v:150,u:65},{n:'커브',v:120,u:35}]},null,T.pitches.firstShare);assert.equal(db.kind,'card');assert.equal(db.rows[1].share,35);assert.equal(P.pitchData(p,null,undefined).rows[0].share,null);
});
test('both types render accessible SVG cards, numeric ratings and labels without mutating the roster',()=>{
 const doc=mockDoc(), parent=doc.createElement('root'),team=[bat('a',75,85),bat('b',80,94),pitcher('p',79,['ff','sl'])],before=JSON.stringify(team);
 for(const player of [team[0],team[2]]){const c=P.render(parent,{doc,player,team,ovr,firstShare:T.pitches.firstShare,teamName:'검증팀'});const elems=flatten(c),strings=elems.map(x=>x.textContent).join(' ');assert.ok(elems.some(x=>x.attrs['data-act']==='player-profile-card'));assert.ok(elems.some(x=>x.tagName==='svg'&&x.attrs.role==='img'));assert.match(strings,/현재 능력/);assert.match(strings,/잠재 능력/);assert.match(strings,player.isP?/실제 구사율 아님/:/실측 코스별 타율 아님/);}
 assert.equal(JSON.stringify(team),before);
});
test('real career, alias, and manager build paths include profile module, own and rank profile hooks',()=>{
 const root=path.resolve(__dirname,'..'),str=x=>fs.readFileSync(path.join(root,x),'utf8');
 assert.match(str('tools/build_manager.py'),/manager\/ui\/profile\.js/);
 for(const file of ['tools/build_career_real.py','tools/build_alias_release.py'])assert.match(str(file),/career\/ui\/profile\.js/);
 const s=str('career/ui/app.js');assert.match(s,/scoutCard\(page,d\)/);assert.match(s,/'my-player-profile'/);assert.match(s,/F\.myTeam\(st\)/);assert.match(str('career/ui/flow.js'),/profileRoster:/);
});

test('career and manager both provide role-specific eight stats and preserve recorded hot/cold data',()=>{
 const C=require('../career/ui/profile.js');
 for(const Q of [P,C])for(const player of [bat('b',70,85),({...pitcher('p',80,['ff','sl']),stamina:70})]){const a=Q.analyze({player,team:[player],ovr});assert.equal(a.stats.length,8);assert.equal(a.current,player.current);assert.deepEqual(a.stats.map(x=>x.id),player.isP?['control','stuff','velo','stamina','fieldReaction','tempo','pickoff','mental']:['contact','power','speed','acceleration','fieldReaction','catching','throwPower','fieldRange']);}
});

test('manager display scale affects only shown current/potential, not rank, stats, save, or career',()=>{
 const doc=mockDoc(),parent=doc.createElement('root'),p=bat('a',75.01,85),q=bat('b',75.02,85.1),team=[p,q],cfg={doc,player:p,team,ovr},before=JSON.stringify(team),displayRating=v=>Number.isFinite(v)?Math.round(Math.min(99,30+.7*v)):null;
 const baseline=P.render(parent,cfg),candidate=P.render(parent,{...cfg,displayRating});
 function scores(card){return flatten(card).filter(n=>n.className==='sp-score').map(n=>[n.textContent,n.style.color]);}
 assert.deepEqual(scores(baseline),[['75','#f0d26a'],['85','#80d27b']]);
 assert.deepEqual(scores(candidate),[['83','#80d27b'],['90','#76e4c9']]);
 function statValues(card){return flatten(card).filter(n=>n.attrs['data-stat']).map(n=>[n.attrs['data-stat'],n.childNodes[1].textContent,n.childNodes[1].style.color]);}
 assert.deepEqual(statValues(candidate),statValues(baseline));
 assert.deepEqual(P.analyze({...cfg,displayRating}),P.analyze(cfg));assert.equal(JSON.stringify(team),before);
 const career=require('../career/ui/profile.js');assert.equal(career.analyze(cfg).current,75);assert.equal(career.analyze(cfg).potential.value,85);
 const src=fs.readFileSync(path.join(__dirname,'../manager/ui/app.js'),'utf8');
 assert.match(src,/function displayRating\(raw\).*Math.round\(Math.min\(99,30\+0.7\*raw\)\)/);
 assert.match(src,/function byOvr\(a, b\) \{ return A.ovr\(b\) - A.ovr\(a\); \}/);
 assert.match(src,/x.p.pot-A.ovr\(x.p\)/);assert.match(src,/gap = p.pot - A.ovr\(p\)/);
});
