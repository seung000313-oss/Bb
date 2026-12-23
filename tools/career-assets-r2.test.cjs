'use strict'
const test=require('node:test'), assert=require('node:assert/strict');
const P=require('../career/core/perks.js');
const R=require('../career/ui/real-play.js');
function fixture(role='B'){
 const p={name:'검증',role,position:'SS',prole:'SP',stats:{contact:70,power:76,control:78,stuff:77,velo:147,stamina:75},pitches:[{id:'four',lv:55}]};
 return {cid:'test-01',stage:'pro',seasonNo:4,status:{fame:55,opinion:43},player:p,records:[{season:1,salary:1_000_000}],perks:{owned:['house','tower'],locations:{house:'oracle',tower:'oracle'}}};
}
test('legacy purchases plus multiple houses and towers retain established placement',()=>{
 const s=fixture(), parks=['oracle','jamsil','daejeon'];
 assert.equal(P.wallet(s).spent,215000);
 for(const [id,park] of [['house_villa','jamsil'],['house_modern','jamsil'],['tower_brick','oracle'],['tower_glass','daejeon']]){
   assert.equal(P.purchase(s,id,park,parks),true);
   assert.equal(P.purchase(s,id,park,parks),false);
 }
 assert.deepEqual(P.backdrop(s,'oracle','jamsil'),[]);
 const all=['house','house_villa','house_modern','tower','tower_brick','tower_glass'];
 assert.deepEqual(P.backdrop(s,'jamsil','jamsil'),all);
 s.perks=P.clean(JSON.parse(JSON.stringify(s.perks)));
 assert.deepEqual(P.backdrop(s,'daejeon','daejeon'),all);
 assert.deepEqual(P.backdrop(s,'jamsil','daejeon'),[]);
 assert.equal(P.wallet(s).owned.length,6);
});
test('four reproducible options, one item per season, compatible real stats, no compounding',()=>{
 for(const role of ['B','P','TW']){
   const s=fixture(role), g=P.offers(s), balance=P.wallet(s).balance;
   assert.equal(g.length,4);assert.equal(new Set(g.map(x=>x.id)).size,4);
   assert.deepEqual(P.offers(JSON.parse(JSON.stringify(s))),g);
   assert.equal(P.buyGear(s,'unknown'),false);assert.equal(P.buyGear(s,g[0].id),true);
   assert.equal(P.buyGear(s,g[1].id),false);assert.equal(P.wallet(s).balance,balance-g[0].cost);
   const got=P.playerWithGear(s);assert.equal(got.stats[g[0].stat],s.player.stats[g[0].stat]+g[0].delta);
   const side=g[0].id.startsWith('bat-')?'B':'P';
   const row=R.rowOf(s,side,{pitches:{list:[]}},{withGear:P.playerWithGear});assert.equal(row[g[0].stat], got.stats[g[0].stat]);
   s.perks=P.clean(JSON.parse(JSON.stringify(s.perks)));s.seasonNo++;
   assert.notDeepEqual(P.offers(s).map(x=>x.id).sort(),g.map(x=>x.id).sort());
   assert.equal(P.playerWithGear(s),s.player);assert.equal(P.wallet(s).balance,balance-g[0].cost);
 }
});
test('sponsor once per season; opinion decides renewal, and no career stat edits',()=>{
 const s=fixture(), a=P.sponsorOffer(s), base=P.wallet(s).balance;
 assert.equal(a.renew,false);assert.equal(P.signSponsor(s,a.id),true);assert.equal(P.signSponsor(s,a.id),false);
 assert.equal(P.wallet(s).balance,base+a.pay);
 s.perks=P.clean(JSON.parse(JSON.stringify(s.perks)));assert.equal(P.sponsorOffer(s),null);
 s.seasonNo++;assert.ok(P.sponsorOffers(s).every(x=>!x.renew&&x.id!==a.id),'여론이 낮으면 재계약 제안 없음');s.status.opinion=62;
 const again=P.sponsorOffer(s);assert.equal(again.id,a.id);assert.equal(again.renew,true);assert.ok(again.pay>=a.pay,'재계약은 이전 금액보다 낮지 않다');
 assert.equal(P.signSponsor(s,a.id),true);assert.equal(P.wallet(s).balance,base+a.pay+again.pay);
});
test('native skill appears in the direct game row, not its old flat bonus',()=>{
 const s=fixture(); s.nativeUnique='슈퍼스타';
 const row=R.rowOf(s,'B',{pitches:{list:[]}},{native:()=>s.nativeUnique,skill:()=>({label:'이전 보정'})});
 assert.equal(row.careerUnique,'슈퍼스타');assert.equal(row.careerSkill,undefined);
 assert.equal(row.traitSlots.length,0);assert.equal(row.contact,70);
});
test('native skill restored deterministically from a pending legacy choice; retained on repeat load',()=>{
 const core={};for(const n of ['rng','create','growth','league','events','records','skills','save','legacy','salary','perks'])core[n]=require('../career/core/'+n+'.js');
 const tuning=require('../career/data/tuning.json'),league=require('../career/data/alias-league.json');
 const adapter=require('../career/adapters/alias.js').create({league,tuning,skills:require('../career/data/skills.json'),core});
 const F=require('../career/ui/flow.js').create({core,adapter,tuning,events:require('../career/data/events.json'),traits:{pool:()=>[],uniqueNames:()=>['슈퍼스타','소년장사'],uniquePool:()=>['슈퍼스타','소년장사'],uniqueMods:()=>({})}});
 const s=F.newCareer({name:'테스트',role:'B',number:8,position:'SS',seed:6});s.stage='draft';F.runDraft(s);F.enterPro(s,8);
 s.skillChoice={ids:['sk01'],replace:null};s.status.fame=66;
 const a=F.load(F.save(s));assert.equal(a.nativeUnique,undefined);assert.equal(a.skillChoice,null);
 const picks=F.nativeChoices(a);assert.deepEqual([...picks].sort(),['소년장사','슈퍼스타']);
 assert.deepEqual(F.nativeChoices(F.load(F.save(s))),picks,'같은 저장이면 후보도 같음');
 assert.equal(F.pickNative(a,'없는 기술'),false);assert.equal(F.pickNative(a,picks[0]),true);
 assert.equal(F.load(F.save(a)).nativeUnique,picks[0]);
 const before=JSON.stringify(s.player.stats);
 s.perks={gear:{1:P.offers(s)[0].id}};P.signSponsor(s,P.sponsorOffer(s).id);
 const b=F.load(F.save(s));assert.equal(JSON.stringify(b.player.stats),before);assert.equal(P.wallet(b).gearNow,s.perks.gear[1]);assert.equal(P.wallet(b).adNow.id,s.perks.ads[1].id);assert.equal(P.wallet(b).adNow.pay,s.perks.ads[1].pay);
});
test('game treats a native award as the original named trait and uses the original star renderer',()=>{
 const fs=require('node:fs'), vm=require('node:vm'), html=fs.readFileSync(require('path').join(__dirname,'../index.html'),'utf8');
 const src=html.slice(html.indexOf('function traitsOf('),html.indexOf('const TCAP='));
 const card=html.slice(html.indexOf('function cardTraitEntries('),html.indexOf('const tHexes='));
 const ctx={MINOR:false, PlayerDB:{matches:()=>false}, baseOf:()=>[], playerTraitSlots:o=>o.traitSlots||[], NO_PICK:['슈퍼스타'], UNIQUE_T:['슈퍼스타'],SYN_T:[], MAXT:3,nonU:x=>x,TRAIT_ENGINE:{'변칙 템포':{}},roleFit:()=>true,pitchOK:()=>true,restrictOK:()=>true,esc:x=>x,tInd:()=>true,traitLabel:n=>n,hexIcon:(n,w,on,shape)=>'원본아이콘:'+n+'('+w+')'+shape};
 vm.createContext(ctx);vm.runInContext(src+card,ctx);
 assert.equal(vm.runInContext("traitsOf({careerLock:true,careerUnique:'슈퍼스타',traitSlots:['변칙 템포']}).join(',')",ctx),'변칙 템포,슈퍼스타');
 assert.equal(vm.runInContext("traitsOf({careerLock:false,careerUnique:'슈퍼스타'}).length",ctx),0);
 ctx.TDESC=n=>'원본 효과';
 const [item]=vm.runInContext("cardTraitEntries({careerLock:true,careerUnique:'슈퍼스타'})",ctx);
 assert.equal(item.name,'슈퍼스타');assert.equal(item.star,true);assert.equal(item.tip,'원본 효과');
 ctx.item=item;assert.match(vm.runInContext("cardTraitIcon(item)",ctx),/^원본아이콘:슈퍼스타\(40\)슈퍼스타$/);
});
