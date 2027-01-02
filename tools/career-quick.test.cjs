'use strict';
// node --test tools/career-quick.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const C = {};
for (const k of ['rng', 'create', 'growth', 'league', 'events', 'records', 'skills', 'save', 'legacy', 'salary']) {
  C[k] = require('../career/core/' + k);
}
const tuning = require('../career/data/tuning.json');
const events = require('../career/data/events.json');
const F = require('../career/ui/flow');
const clubs = require('../career/data/alias-league.json').clubs;

async function career({ seed = 101, league, player, outcomes = [], qualify = true, quickMode = true, stayHS = false } = {}) {
  let n = 0, my = '', plays = 0, regularGames = 0, mineAfter = [];
  const adapter = (lg) => ({
    teams: () => lg ? Array.from({ length: lg === 'us' ? 30 : 12 }, (_, i) => ({
      ...clubs[i % 10], id: lg + i, league: i < (lg === 'us' ? 15 : 6) ? 'A' : 'B', div: String(Math.floor(i / 5) % 3)
    })) : clubs,
    strength: () => ({ bat: 50, pit: 50 }), skillCatalog: () => [],
    simGame(home, away, ctx) {
      const mine = my === home || my === away;
      if (mine && !ctx.post) regularGames++;
      if (mine && ctx.post) mineAfter.push({home,away});
      const win = mine && (ctx.post ? outcomes.shift() ?? true : qualify);
      const h = mine ? (my === home) === win : true;
      return { hs: h ? 3 : 2, as: h ? 2 : 3 };
    },
    newSeason() { n = 0; }, seasonState: () => ({ n }), restoreSeason(x) { n = x?.n || 0; }, seasonLine: () => ({}),
    playMoment(x) {
      if (x.event.quickTitle) {
        plays++;
        assert(x.quickOpponent && x.quickOpponent !== my);
        x.onLine({ bat: { g: 1, pa: 1, h: 1 }, titleScore: { us: 5, them: 4 } });
        return Promise.resolve('walkoff_hit');
      }
      return Promise.resolve(x.event.defaultOutcome);
    },
    addMoment() { n++; return true; }
  });
  const f = F.create({ core: C, tuning, events, adapter: adapter(), abroad: league && { [league]: adapter(league) } });
  let s = f.newCareer({ name: '하늘', number: 88, seed, quickMode, ...(player || { role: 'B', position: 'CF' }) });
  f.chooseType(s, s.player.recommendedType);
  if (stayHS) return { f, s };
  if (quickMode) {
    for (let i = 0; i < 3; i++) f.quickSeason(s);
    assert.equal(s.stage, 'draft');
  } else for (let i = 0; i < 30 && s.stage === 'hs'; ++i) {
    const x = f.step(s);
    if (x.kind === 'event') await f.resolvePending(s, f.eventOf(s, x.pending.id).choices?.[0]?.id);
  }
  f.runDraft(s); f.enterPro(s);
  my = s.player.teamId;
  if (league) {
    my = league + '0';
    s.player.abroad = { league, from: s.player.teamId, team: my, startRows: 0 };
    s.season = null;
    s = f.load(f.save(s));
    assert(s.season.full);
  }
  return { f, s, my, plays: () => plays, regularGames: () => regularGames, mineAfter };
}


test('퀵: 커스텀 선택이 저장되고, 고교 이벤트 없이 진급→기존 드래프트·입단', async () => {
  let { f, s } = await career({ stayHS: true });
  assert.equal(s.quickMode, true);
  assert.equal(s.hs.grade, 1);
  assert.equal(f.quickSeason(s).grade, 1);
  s = f.load(f.save(s)); assert.equal(s.quickMode,true); assert.equal(s.hs.grade,2); assert.equal(s.hs.pending,null);
  assert.equal(f.quickSeason(s).grade,2);
  assert.equal(f.quickSeason(s).grade,3);
  assert.equal(s.stage,'draft'); assert.equal(s.seasonNo,1); assert.equal(s.records.length,0);
  s=f.load(f.save(s)); assert.equal(s.quickMode,true); assert.equal(s.stage,'draft');
  f.runDraft(s); f.enterPro(s); assert.equal(s.stage,'pro');
});

test('퀵: 한 번에 144경기와 결산. 미진출 시즌 이벤트·특성 선택 0건, 누적연봉 1회', async () => {
  const c = await career({qualify:false});
  let { f, s } = c;
  const from = s.player.stats; const salary = s.player.salary;
  const r=f.quickSeason(s);
  assert.equal(r.kind,'settled'); assert.equal(c.regularGames(),144);
  assert.equal(r.assetGain, salary); assert.equal(r.balance, salary);
  assert.equal(s.seasonNo,2); assert.equal(s.records.length,1);
  assert.equal(s.season.day,0); assert.equal(s.offer.kind,'yearly');
  for(const k of Object.keys(from)) assert.equal(s.player.stats[k]-from[k],r.growth[k]||0);
  s=f.load(f.save(s)); assert(s); assert.equal(s.seasonNo,2); assert.equal(s.records[0].salary,salary);
  assert.equal(s.season.pending,null); assert.equal(s.quickMode,true);
  const later=f.quickSeason(s); assert.equal(later.season,2); assert.equal(later.balance,r.balance+later.assetGain);
  assert.equal(s.records.length,2);
});

test('퀵: 상대만 우승 가능한 0:3은 이벤트 없이 시즌 종료', async () => {
  const { f, s, mineAfter } = await career({ outcomes: [false, false, false, false] });
  assert.equal(f.quickSeason(s).kind,'settled');
  assert.equal(mineAfter.length,4);
  assert(!s.records[0].champ);
  assert.equal(s.season.pending,null);
});

test('퀵: 결승 3:2에서만 중단, 저장 재개·중복 선택 방지, 6차전 패배 후 7차전까지 자동 정산', async () => {
  let { f, s, plays } = await career({ outcomes: [true,false,true,false,true] });
  const actual=f.quickSeason(s);
  assert.equal(actual.pending.id,'quick_title_bat');
  assert.equal(C.league.postseasonNext(s.season.ps).n,6);
  assert.equal(s.seasonNo,1); assert.equal(s.records.length,0);
  const before = s.season.psLog.length;
  s = f.load(f.save(s));
  assert.equal(f.quickSeason(s).pending.id,actual.pending.id);
  const p = f.resolvePending(s,'out',{bat:{g:1,pa:1,ab:1},titleScore:{us:2,them:3}});
  assert.equal(f.resolvePending(s),p);
  assert.equal((await p).game.losses,3);
  assert.equal(s.season.psLog.length,before+1);
  assert.equal(plays(),0);
  assert.equal(await f.resolvePending(s),null);
  s=f.load(f.save(s));
  const r=f.quickSeason(s);
  assert(r.row.champ);
  assert.equal(s.seasonNo,2); assert.equal(s.records.length,1); assert.equal(s.season.pending,null);
});

test('퀵: 3:3부터 우승 가능하면 7차전에 첫 이벤트, 결과만 보기로 우승',async()=>{
  let {f,s,plays}=await career({outcomes:[false,false,false,true,true,true]});
  const e=f.quickSeason(s); assert.equal(e.kind,'event');
  assert.equal(C.league.postseasonNext(s.season.ps).n,7);
  const p=f.resolvePending(s); assert.equal(f.resolvePending(s),p);
  assert((await p).game.champion);
  assert.equal(plays(),1);
  assert.equal(s.season.eng.n,1);
  assert(f.quickSeason(s).row.champ);
  assert.equal(s.seasonNo,2); assert.equal(s.records.length,1);
});

for(const [league,key,pre] of [['us','WS','LCS'],['jp','JS','CS2']]){
  test('퀵: '+league+' 중간 라운드는 자동, 최종 시리즈에서만 선택',async()=>{
    let {f,s,my}=await career({league});
    const r=f.quickSeason(s);
    assert.equal(r.pending.stage,key);
    assert(C.league.postseasonCurrent(s.season.ps).games.length===3);
    assert(s.season.ps.series.some(x=>x.k===pre&&x.done));
    s=f.load(f.save(s)); assert.equal(s.season.pending.stage,key);
    assert.equal((await f.resolvePending(s)).game.team,my);
    assert(f.quickSeason(s).row.champ);
  });
}

// The original seed now receives injury_major and is still unavailable in the final series.
test('퀵: 부상 중인 선발은 우승 결정전에 강제 등판하지 않는다',async()=>{
  const {f,s}=await career({seed:101,player:{role:'P',prole:'SP'}});
  const r=f.quickSeason(s);
  assert.equal(r.kind,'settled');
  assert.equal(r.pending,undefined);
  assert.ok(r.row.champ);
});
for(const role of ['SP','CL']){
  test('퀵: '+role+' 옵션은 우승 결정전 9회 투구',async()=>{
    let {f,s}=await career({seed:role==='SP'?102:101,player:{role:'P',prole:role}});
    const r=f.quickSeason(s);
    const ev=f.eventOf(s,r.pending.id);
    assert.equal(ev.id,s.player.prole==='SP'?'quick_title_sp':'quick_title_rp');
    assert.equal(ev.moment.inning,9);
    await f.resolvePending(s,s.player.prole==='SP'?'cg':'save',{pit:{g:1,outs:3},titleScore:{us:4,them:3}});
    assert(f.quickSeason(s).row.champ);
  });
}

test('예전 일반 저장은 시즌 건너뛰기 없이 기존 이벤트를 그대로 진행',async()=>{
  let {f,s}=await career({quickMode:false});
  delete s.season.eventSeen;
  s=f.load(f.save(s));
  assert.equal(s.quickMode,undefined);
  assert.throws(()=>f.quickSeason(s));
  const r=f.step(s,150); assert.equal(r.kind,'event'); assert(!r.pending.id.startsWith('quick_'));
  s=f.load(f.save(s)); assert.equal(s.season.pending.id,r.pending.id);
  s.season.pending={id:'quick_title_bat',phase:'regular'};
  assert.equal(f.load(f.save(s)).season.pending,null);
});

test('경기 장소: 실제 일정을 우선하고, 일정 없는 정규 이벤트만 홈·원정 선택', async () => {
  const { f, s, my } = await career({ quickMode: false });
  assert.equal(f.eventFixture(s), null);
  s.season.pending = { id: 'bases_loaded_at_bat', phase: 'regular' };
  const schedule = f.schedule(s);
  for (const side of ['home', 'away']) {
    const day = schedule.findIndex(games => games.some(g => g[side] === my));
    assert(day >= 0); s.season.day = day;
    const { home, away } = schedule[day].find(g => g[side] === my);
    const prev = f.save(s), fixture = f.eventFixture(s);
    assert.deepEqual(fixture, { home, away, scheduled: true, opponent: home === my ? away : home });
    assert.equal(f.save(s), prev);
    assert.deepEqual(f.eventFixture(f.load(prev)), fixture);
  }
  s.season.day = schedule.length;
  let away = 0;
  for (let i = 0; i < 512; ++i) {
    s.season.seed = i;
    const g = f.eventFixture(s);
    assert.equal(g.scheduled, false);
    assert.deepEqual(f.eventFixture(s), g);
    assert.notEqual(my,g.opponent);
    assert.deepEqual([g.home,g.away].sort(),[my,g.opponent].sort());
    if (g.away === my) away++;
  }
  assert(away > 205 && away < 307);
  s.season.pending.practice = true;
  assert.equal(f.eventFixture(s), null);
});

test('퀵 우승 결정전은 재개해도 실제 포스트시즌 경기장과 선후공을 유지', async () => {
  for (const league of [undefined, 'us', 'jp']) {
    const { f, s, my } = await career({ league });
    assert.equal(f.quickSeason(s).kind, 'event');
    const { home, away } = C.league.postseasonNext(s.season.ps);
    const expected = { home, away, scheduled: true, opponent: my === home ? away : home };
    assert.deepEqual(f.eventFixture(s), expected);
    assert.deepEqual(f.eventFixture(f.load(f.save(s))), expected);
    s.season.ps = null;
    assert.equal(f.eventFixture(s), null);
  }
});

test('전광판: 홈·원정 타자/투수의 초말과 선발 사전 기록을 일치시킨다', () => {
  const { board } = require('../career/ui/real-play');
  const sum = arr => arr.reduce((a,b)=>a+b,0);
  for (const isAway of [true,false]) for (const side of ['P','B']) {
    const game = board(() => .51, { isAway, side, m: { inning: 9, scoreDiff: -1 }, lead: 2, pre: {r:3,h:5} });
    const half = +(side === 'B' ? !isAway : isAway);
    assert.equal(game.half, half);
    assert.equal(game.home.length, 8 + half);
    assert.equal(game.away.length, 9);
    assert.equal((half ? game.home : game.away).at(-1), 0);
    const them = isAway ? game.home : game.away;
    assert.equal(sum(isAway ? game.away : game.home) - sum(them), side === 'P' ? 2 : -1);
    if (side === 'P') {
      assert.equal(sum(them),3);
      assert.equal(game.hits[isAway ? 1 : 0],5);
    }
  }
});

test('퀵: 보유 빌딩 임대료는 공통 결산에서 입금되고 저장 후 한 번만 남는다', async () => {
  let {f,s}=await career({qualify:false});
  const P=require('../career/core/perks');
  s.perks={owned:['tower','house']};
  const r=f.quickSeason(s);
  assert.equal(r.kind,'settled');
  assert.ok(r.res.rent>0);
  s=f.load(f.save(s));
  assert.equal(P.wallet(s).rental,r.res.rent);
  assert.equal(P.totalAssets(s),P.wallet(s).balance+P.wallet(s).property);
});
