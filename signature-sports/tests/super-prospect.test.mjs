import test from 'node:test';import assert from 'node:assert/strict';
import {loadPack,loadEleven,FORM,FORM11} from './helpers.mjs';
import {makeRng} from '../core/rng.mjs';
import {newCareer,act,quickSeason,mustRetire} from '../core/career/flow.mjs';
import {autoAction} from '../core/career/auto.mjs';
import {overall,prospectBreakout,seasonGrowth,createPlayer} from '../core/career/player.mjs';
import {parseSave,emptySave} from '../core/save.mjs';
import {autoPossession as auto5} from '../core/five/clutch.mjs';
import {autoPossession as auto11} from '../core/eleven/clutch.mjs';
import {squadOf as squad5} from '../core/five/pack.mjs';
import {squadOf as squad11} from '../core/eleven/pack.mjs';
import {BOTS as bots5} from '../core/five/bot.mjs';
import {BOTS as bots11} from '../core/eleven/bot.mjs';
const packs={five:loadPack(),eleven:loadEleven()};
const fixture=(pack,form)=>{for(let seed=1;seed<1000;seed++){const c=newCareer(seed,form,pack);if(c.p.sup)return c;}throw Error('no super seed');};
const roundtrip=c=>{const r=parseSave(JSON.stringify({...emptySave(),careers:{[c.sport]:c}}),packs);assert(!r.broken);assert.deepEqual(r.save.careers[c.sport],c);};
test('new prospect draw near 5%, existing saved flags and identity are never rerolled',()=>{
 for(const [p,f]of [[packs.five,FORM],[packs.eleven,FORM11]]){
  let n=0;for(let i=1;i<=3000;i++)n+=Number(createPlayer(makeRng(i),f,p).sup);assert(n>100&&n<200,n);const c=fixture(p,f);assert.equal(c.p.prospect.hs,'pending');assert.equal(c.season.plan[0],'clutch');delete c.p.prospect;roundtrip(c);
  const next=act(c,{type:'train',id:'rest'},p);assert(next.p.sup);assert.equal(next.p.name,c.p.name);roundtrip(next);
 }
});
test('first high-school direct engine result rewards one skill +10–14 only once; auto/quick retains player and skips reward',()=>{
 for(const [p,f,auto,squad,bots]of [[packs.five,FORM,auto5,squad5,bots5],[packs.eleven,FORM11,auto11,squad11,bots11],[packs.eleven,{...FORM11,pos:'GK',type:'stopper',h:190},auto11,squad11,bots11]]){
  let c0=fixture(p,f),won=false;
  // Find a deterministic real scenario in which manual-result submission meets the direct success requirement.
  for(let seed=c0.seed;seed<c0.seed+500&&!won;seed++){
   let c=newCareer(seed,f,p);if(!c.p.sup)continue;c=act(c,{type:'train',id:'rest'},p);assert.equal(c.phase,'clutch');assert(c.card.breakout);roundtrip(c);const original=c.p.pos==='GK'?{...c.p.gk}:{...c.p.st};
   while(c.phase==='clutch'){const out=auto(c.card.game,squad(c,p),p.data,bots.expert,makeRng(seed+c.card.game.log.length));c=act(c,{type:'possession',out},p);roundtrip(c);}
   if(c.p.prospect.hs==='earned'){won=true;const a=c.p.prospect.hsAward,stats=c.p.pos==='GK'?c.p.gk:c.p.st;assert(a.gain>=10&&a.gain<=14);assert.equal(Math.round((stats[a.stat]-original[a.stat])*10)/10,a.gain);
    assert.equal(Object.keys(original).filter(k=>original[k]!==stats[k]).length,1);assert(c.p.prospect.pro.length===0);assert(c.card.breakout);}
  }
  assert(won,p.id+' '+f.pos);
  let c=act(c0,{type:'train',id:'rest'},p);c=act(c,{type:'auto'},p);assert.equal(c.p.prospect.hs,'skipped');assert(!c.p.prospect.hsAward);roundtrip(c);
  const q=quickSeason(c0,p,'rest');assert(q.p.prospect.hs==='skipped');assert(!q.p.prospect.hsAward);roundtrip(q);
 }
});
test('professional breakout uses independent 14% seed draw, combined stat growth bounded, repeated season and late age refused',()=>{
 for(const [p,f] of [[packs.five,FORM],[packs.eleven,FORM11],[packs.eleven,{...FORM11,pos:'GK',type:'stopper',h:190}]]){
  const sample=fixture(p,f).p,player={...sample,age:19,prospect:{v:1,hs:'skipped',pro:[]}};let count=0;
  for(let i=1;i<=1000;i++){const b=prospectBreakout(player,p,i,'pro',1,player);if(!b)continue;count++;assert(b.award.gain>=10&&b.award.gain<=14);assert.equal(prospectBreakout(b.player,p,i,'pro',1,player),null);assert.equal(prospectBreakout(player,p,i,'pro',4,player),null);}
  assert(count>100&&count<180,count);
  assert.equal(prospectBreakout({...player,age:23},p,1,'pro',1,{...player,age:23}),null);
 }
});
test('quick and normal season paths share professional breakout and persistence, not high-school manual bonus',()=>{
 for(const [p,f]of [[packs.five,FORM],[packs.eleven,FORM11]]){
  let seed=fixture(p,f).seed,c=newCareer(seed,f,p),rng=makeRng(99);
  for(let i=0;i<80&&!(c.stage==='pro'&&c.phase==='block');i++){c=c.phase==='block'?quickSeason(c,p,'rest'):act(c,autoAction(c,p,rng),p);}
  assert(c.stage==='pro'&&c.phase==='block');assert(c.p.prospect.hs==='skipped');
  // Select a seed yielding an early pro burst without changing the saved creation flag.
  while(!prospectBreakout(c.p,p,seed,'pro',1,c.p))seed++;c.seed=seed;
  let q=quickSeason(c,p,'rest'),n=c;
  for(let i=0;i<60&&n.phase!=='summary';i++){n=n.phase==='block'?act(n,{type:'train',id:'rest'},p):act(n,autoAction(n,p,rng),p);}
  for(let i=0;i<50&&q.phase!=='summary';i++)q=act(q,autoAction(q,p,makeRng(i+1)),p);
  assert(q.phase==='summary'&&n.phase==='summary');assert(q.p.prospect.pro.some(x=>x.season===1));assert(n.p.prospect.pro.some(x=>x.season===1));assert(q.card.breakout&&n.card.breakout);roundtrip(q);roundtrip(n);
 }
});
test('sport-specific final season ceilings and original normal retirement, actual weighted OVR capped',()=>{
 for(const [p,f,max]of [[packs.five,FORM,42],[packs.eleven,FORM11,42],[packs.eleven,{...FORM11,pos:'GK',type:'stopper',h:190},44]]){
  let c=fixture(p,f);c.p.st=Object.fromEntries(Object.keys(c.p.st).map(k=>[k,99]));if(c.p.gk)c.p.gk=Object.fromEntries(Object.keys(c.p.gk).map(k=>[k,99]));
  assert.equal(overall(c.p.st,c.p.pos,p,c.p.gk),99);c.p.age=max;assert(!mustRetire(c,p));c.p.age=max+1;assert(mustRetire(c,p));c.p.sup=false;c.p.age=40;assert(mustRetire(c,p));
 }
});
