'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const C = {};
for (const k of ['rng','create','growth','league','events','records','skills','save','legacy','salary']) C[k] = require('../career/core/'+k);
const tuning = require('../career/data/tuning.json');
const events = require('../career/data/events.json');
const { clubs } = require('../career/data/alias-league.json');
const F = require('../career/ui/flow');
const UI = require('../career/ui/app');

function setup() {
  const calls = [], cache = new Map();
  function makeAdapter(list, year) {
    let count = 0;
    return {
      teams: () => list, strength: (id) => ({bat: 40+clubs.findIndex(t=>t.id===id), pit: 64}),
      storageKey: 'career-fixture', retiredNumbers: () => [],
      skillCatalog: () => [], newSeason: () => { count=0; calls.push(['new',year]); },
      simGame(home,away,ctx) { ++count; calls.push(['game',year,home,away,ctx]); return { hs: 3, as: 2 }; },
      seasonLine() { return {}; }, seasonState() { return { count }; }, restoreSeason(o) { count = o?.count || 0; },
      seasonRanks(o) { return { pickedYear: year, teams: o.teams.slice(), games: o.results.length }; }
    };
  }
  const adapter = makeAdapter(clubs, null);
  const abroad = { jp: makeAdapter(clubs.slice(0,6).map((c,i)=>({...c,id:'jp'+i,league:'CL'})), 'Japan') };
  const timeline = {
    gamesFor: y => y < 2009 ? 126 : y < 2013 ? 133 : y < 2015 ? 128 : 144,
    adapterFor(y,seed) {
      assert(y >= 2008 && y <= 2051);
      assert.match(seed,/^[a-z0-9-]+$/);
      const key=y+'|'+seed;
      if(!cache.has(key)) {
        const count=y<2013?8:y<2015?9:10;
        cache.set(key, makeAdapter(clubs.slice(0,count).map(c=>({...c,name:y+' '+c.name})),y));
      }
      return cache.get(key);
    }
  };
  const f = F.create({core:C, adapter, tuning, events, abroad, timeline, retireAny:true});
  return { f, calls, adapter, timeline };
}
function begin(f, y) {
  const s = f.newCareer({name:'테스트 선수',role:'B', position:'CF', number:88, seed:73, debutYear:y, quickMode:true });
  f.chooseType(s,s.player.recommendedType);
  for(let i=0;i<3;i++) f.quickSeason(s);
  const d=f.runDraft(s); f.enterPro(s);
  assert.equal(s.player.teamId,d.team);
  return s;
}
function games(f,s) {
  const m=Object.create(null);
  f.schedule(s).flat().forEach(g=>{m[g.home]=(m[g.home]||0)+1; m[g.away]=(m[g.away]||0)+1;});
  return Object.values(m);
}
function finish(f,s) { s.season.day=f.schedule(s).length; s.season.phase='end'; s.season.pending=null; return f.finishSeason(s); }

test('calendar debut, historical labels, stable custom player, and symmetric game totals around 8→9→10-team transitions',()=>{
  const {f}=setup();
  let s=begin(f,2008); assert.equal(f.yearOf(s),2008); assert.equal(s.seasonNo,1);
  assert.deepEqual(games(f,s),Array(8).fill(126));
  assert.equal(s.player.name,'테스트 선수'); assert.match(f.allTeams(s).find(x=>x.id===s.player.teamId).name,/^2008 /);
  const startId=s.player.teamId;
  for(let y=2008;y<2015;y++) {
    const r=finish(f,s); assert.equal(r.row.year,y); assert.equal(r.row.season,y-2007);
    assert.match(r.row.teamLabel,new RegExp('^'+y+' '));
    if(s.offer)f.negotiate(s,'accept');
    s=f.load(f.save(s)); assert(s);
    assert.equal(f.yearOf(s),y+1);
    assert.equal(s.player.teamId,startId);
    if(y+1===2013 || y+1===2014)assert.deepEqual(games(f,s),Array(9).fill(128));
  }
  assert.deepEqual(games(f,s),Array(10).fill(144));
});
test('9-team postseason and day index restore after the longer bye schedule',()=>{
  const {f}=setup();
  let s=begin(f,2013);
  assert.equal(f.schedule(s).length,144);
  s.season.day=144; s.season.phase='end'; s.season.pending=null; s.season.results=[[0,1,4,3]];
  s=f.load(f.save(s)); assert(s);
  assert.equal(s.season.day,144);
  assert.equal(s.season.phase,'end');
  assert.deepEqual(s.season.results,[[0,1,4,3]]);
});
test('league simulation and ranks both route through current adapter, and 2026→2027 reload retains version and seed',()=>{
  const { f, calls } = setup();
  let s=begin(f,2026), seed=s.timelineSeed;
  f.step(s,2);
  assert(calls.some(c=>c[0]==='game'&&c[1]===2026));
  const rank=f.seasonRanks(s);
  assert.equal(rank.pickedYear,2026);
  assert.equal(rank.teams.length,10);
  finish(f,s); assert.equal(f.yearOf(s),2027);
  if(s.offer)f.negotiate(s,'accept');
  s=f.load(f.save(s)); assert(s); assert.equal(s.timelineSeed,seed);
  assert.equal(f.seasonRanks(s).pickedYear,2027); assert.equal(s.records[0].year,2026);
  f.step(s,2);
  assert(calls.some(c=>c[0]==='game'&&c[1]===2027));
});
test('legacy career stays unchanged and overseas season uses same year without a historical NPB adapter',()=>{
  const { f, adapter } = setup();
  const legacy=begin(f); assert.equal(f.yearOf(legacy),null); assert.equal(f.calendarAdapter(legacy),null);
  assert.equal(f.allTeams(legacy)[0].name,adapter.teams()[0].name);
  const oldRow=finish(f,legacy).row; assert(!('year' in oldRow));
  let s=begin(f,2016);
  s.player.abroad={league:'jp',from:s.player.teamId,team:'jp0',startRows:0};
  s.season=null;
  s=f.load(f.save(s)); assert(s?.season.full); assert.equal(f.yearOf(s),2016);
  assert.equal(f.seasonRanks(s).pickedYear,'Japan');
  assert.match(f.calendarAdapter(s).teams()[0].name,/^2016 /);
  finish(f,s); assert.equal(s.records[0].year,2016); assert.equal(s.records[0].league,'jp'); assert.equal(f.yearOf(s),2017);
});
test('2051 is recorded once, forced retirement persists, 2052 schedule never generated',()=>{
  const {f,calls}=setup();
  let s=begin(f,2027);
  s.seasonNo=25;s.season.no=25;
  const x=finish(f,s);
  assert.equal(x.row.year,2051); assert.equal(x.offer,null); assert.equal(x.retire.calendar,true);
  assert.equal(f.yearOf(s),2051); assert.equal(s.seasonNo,25);
  assert.throws(()=>f.finishSeason(s),/season not finished/);
  assert(!calls.some(a=>a[1]===2052));
  s=f.load(f.save(s)); assert.equal(s.timelineComplete,true); assert.equal(f.canRetire(s).forced,true);
  f.retire(s); assert.equal(s.stage,'retired'); assert.equal(f.yearOf(s),2051);
});

test('player customization UI offers 2008–2027 and saves a selected 2016 debut',()=>{
  function el(tag) {
    const h={};
    return { tag, attrs:{}, children:[], value:'', style:{},
      get firstChild(){return this.children[0]||null;},
      appendChild(n){this.children.push(n);return n;},
      removeChild(n){this.children=this.children.filter(x=>x!==n);},
      setAttribute(k,v){this.attrs[k]=String(v);},
      addEventListener(k,fn){h[k]=fn;}, fire(k){h[k]?.({target:this});}
    };
  }
  const {f,adapter}=setup(), root=el('main'); root.ownerDocument={createElement:el};
  const find=(n,id)=>n.attrs['data-act']===id?n:n.children.map(c=>find(c,id)).find(Boolean);
  const app=UI.mount(root,{core:C,adapter,tuning,events,flow:f,v10:true,seed:77});
  find(root,'name').value='연도 선택 선수';
  find(root,'role-B').fire('click'); assert.equal(app.view(),'make');
  const control=find(root,'debut-year');
  assert.equal(control.value,'2026'); assert.equal(control.children.length,20);
  assert.equal(control.children[0].value,'2008'); assert.equal(control.children.at(-1).value,'2027');
  control.value='2016'; control.fire('change');
  find(root,'make-go').fire('click');
  assert.equal(app.view(),'type'); assert.equal(f.yearOf(app.state()),2016);
  assert.equal(f.yearOf(f.load(f.save(app.state()))),2016);
});

test('한국시리즈 1위 보정: 국내 한국시리즈 경기에만 정규시즌 1위 기준으로 넘긴다',()=>{
  const {f,calls}=setup();
  const s=begin(f,2026), days=f.schedule(s).length;
  s.season.day=days; s.season.results=[]; s.season.playDone=true; s.season.pending=null;
  calls.length=0;
  for(let i=0;i<60&&s.season.phase!=='end';i++){ if(f.step(s,5,true).kind==='event')s.season.pending=null; if(i>40)break; }
  const post=calls.filter(c=>c[0]==='game'&&c[4]&&c[4].post), ks=post.filter(c=>c[4].edge);
  const top=s.season.ps.seeds[0], hosts=new Set(ks.flatMap(c=>[c[2],c[3]]));
  assert.ok(post.length>ks.length&&ks.length>=4,'앞 단계에는 보정이 없다');
  assert.equal(hosts.size,2); assert.ok(hosts.has(top));
  for(const c of ks)assert.deepEqual(c[4].edge,{team:top,sim:tuning.league.ksTop.sim,engine:tuning.league.ksTop.engine});
});
