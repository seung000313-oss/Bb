'use strict';
/* 감독모드 규칙 검사: 재현성, 경기 기록의 합, 이적 규칙, 부상, 저장값 검증, 여러 시즌 불변 조건 */
const test = require('node:test'), assert = require('node:assert/strict');
const { api: A, save, tuning: T } = require('./sim/manager-load.cjs')(), MX = A.match, clone = (x) => JSON.parse(JSON.stringify(x));
const open = (w) => { while (w.fa.d < T.fa.days) A.coachMarket(w); A.coachMarket(w); assert.equal(A.openSeason(w), ''); return w; };
const BASE = open(A.create('c03', 'unit')), season = () => A.use(clone(BASE));
const reload = (w) => { const r = save.load(JSON.stringify(w), A); assert.ok(r.ok, r.error); return A.use(r.value); };
function sane(w) {
  for (const c of A.ids) {
    const l = A.list(w, c), k = w.clubs[c]; assert.ok(l.length >= T.roster.min && l.length <= T.roster.max, c + ' 인원 ' + l.length); assert.ok(l.filter((p) => p.lv === 1).length <= T.roster.active, c + ' 1군');
    if (w.phase === 'season') { assert.equal(A.S.shortage(T, l.filter((p) => p.lv === 1 || p.inj === undefined)), '', c); assert.equal(new Set(k.rot).size, k.rot.length); for (const id of k.rot.concat(k.su, k.cl || [])) assert.ok(!w.players[id] || w.players[id].isP); }
  }
  for (const p of Object.values(w.players)) { assert.ok(p.fat >= 0 && p.fat <= 100); assert.ok(p.sal >= T.money.min && Number.isFinite(p.sal)); assert.ok(!(p.inj && p.lv === 1), p.name + ' 부상인데 1군'); for (const k of p.isP ? ['control', 'stuff'] : ['contact', 'power', 'speed']) assert.ok(p[k] >= 15 && p[k] <= 99, k); }
}

test('같은 시드는 같은 시즌을 만든다', () => { const a = A.create('c01', 'same'), b = A.create('c01', 'same'); for (const w of [a, b]) { open(w); for (let i = 0; i < 5; i++) A.playDay(w); } assert.deepEqual(a, b); });

test('경기 도중 어디서 저장해도 결과가 같다', () => {
  const w = season(), a = A.openMatch(w); let b = clone(a), n = 0;
  while (!a.done) { MX.coach(a, 0); MX.coach(a, 1); MX.step(a); const r = save.loadMatch(JSON.stringify(b), w, A); assert.ok(r.ok, r.error); b = r.value; MX.coach(b, 0); MX.coach(b, 1); MX.step(b); assert.deepEqual([b.score, b.outs, b.inn, b.n], [a.score, a.outs, a.inn, a.n]); n++; }
  assert.ok(n > 50); assert.deepEqual(b.dec, a.dec); assert.deepEqual(b.q, a.q);
});

test('경기 기록의 합이 맞는다', () => {
  const w = season();
  for (let i = 0; i < 60; i++) {
    const m = A.openMatch(w); m.seed += ':' + i; MX.auto(m); const sum = (o, k, ids) => ids.reduce((s, id) => s + ((o[id] || {})[k] || 0), 0);
    [0, 1].forEach((s) => {
      const bat = m.t[s].line.map((x) => x.id).concat(m.t[s].out.map((x) => x[0])), arm = m.t[1 - s].arms.map((x) => x.id);
      assert.equal(sum(m.b, 'r', bat), m.score[s]); assert.ok(sum(m.q, 'er', arm) <= m.score[s] && (m.err[1 - s] || sum(m.q, 'er', arm) === m.score[s]), '자책점'); assert.equal(m.runs[s].reduce((x, y) => x + y, 0), m.score[s]); assert.equal(sum(m.b, 'h', bat), sum(m.q, 'h', arm)); assert.equal(sum(m.b, 'pa', bat), sum(m.q, 'tbf', arm));
      const outs = sum(m.q, 'outs', arm); assert.ok(outs >= 24 && (outs % 3 === 0 || s === 1), '아웃 ' + outs); assert.equal(new Set(m.t[s].line.map((x) => x.pos)).size, 9); assert.equal(new Set(bat).size, bat.length, '나간 선수는 다시 못 나온다');
    });
    const all = Object.keys(m.q); if (m.score[0] === m.score[1]) { assert.ok(m.dec.tie); assert.equal(m.inn, 9 + T.season.extra); } else { assert.equal(sum(m.q, 'w', all), 1); assert.equal(sum(m.q, 'l', all), 1); assert.ok(sum(m.q, 'sv', all) <= 1); assert.notEqual(m.dec.w, m.dec.sv); }
  }
});

test('번트·고의4구·교체', () => {
  const w = season(), m = A.openMatch(w); const e = MX.step(m, 'walk'); assert.equal(e.res, 'BB'); assert.ok(e.ibb && m.bases[0]); const s = m.half, slot = m.t[s].line.findIndex((x) => x.id === m.bases[0].id), pr = m.t[s].bench[0];
  assert.ok(MX.swapBat(m, s, slot, pr)); assert.equal(m.bases[0].id, pr); assert.ok(!MX.swapBat(m, s, slot, pr), '이미 나온 선수'); const b = MX.step(m, 'bunt'); assert.ok(['SH', 'OUT', '1B'].includes(b.res)); assert.ok(m.outs <= 1);
  const p = m.t[1].pen[0], old = m.t[1].p; assert.ok(MX.swapPitcher(m, 1, p)); assert.equal(m.t[1].p, p); assert.ok(!MX.swapPitcher(m, 1, old), '내려간 투수는 다시 못 올라온다');
});

test('승부처는 모두 경기 안에서 끝난다', () => { const w = season(); w.pn = 0; for (let i = 0; i < 30; i++) { const m = A.openMatch(w); m.post = true; m.seed += 'p' + i; MX.auto(m); assert.ok(m.done); assert.notEqual(m.score[0], m.score[1]); } });

test('FA: 예산·인원·기간을 지키고 답은 하루 뒤에 온다', () => {
  const w = A.create('c05', 'fa'), p = A.pool(w).find((x) => A.market(x) < A.room(w, w.me)); assert.ok(A.bid(w, p.id, 1, 1e9)); assert.ok(A.bid(w, p.id, 9, A.market(p))); assert.ok(A.bid(w, p.id, 1.5, A.market(p))); assert.ok(A.bid(w, p.id, 1, NaN)); const r = A.room(w, w.me);
  const s = Math.min(r, A.market(p) * 2); assert.equal(A.bid(w, p.id, A.maxYears(p), s), ''); assert.ok(A.room(w, w.me) < r); assert.equal(w.players[p.id].club, ''); A.unbid(w, p.id); assert.equal(A.room(w, w.me), r);
  let got = 0; for (let i = 0; i < 12; i++) { const v = A.create('c05', 'fa' + i), q = A.pool(v).filter((x) => A.market(x) * 1.6 < A.room(v, v.me))[0]; if (!q) continue; A.bid(v, q.id, A.maxYears(q), A.market(q) * 1.6); A.marketDay(v); if (v.players[q.id].club === v.me) got++; } assert.ok(got >= 6, '시장가의 1.6배면 대부분 온다: ' + got);
});

test('트레이드: 불공정한 제안과 규칙 위반을 막고, 성사되면 양쪽이 바뀐다', () => {
  const w = season(), by = (c) => A.list(w, c).filter((p) => !p.inj&&!A.isForeign(p)).sort((a, b) => A.value(b) - A.value(a)), mine = by('c03'), their = by('c01'); assert.ok(!A.propose(w, 'c01', [mine.at(-1).id], [their[0].id]).ok); assert.ok(A.tradeCheck(w, 'c03', [mine[0].id], [mine[1].id])); assert.ok(A.tradeCheck(w, 'c01', [mine[0].id, mine[0].id], [their[0].id])); assert.ok(A.tradeCheck(w, 'c01', mine.slice(0, 4).map((p) => p.id), [their[0].id]));
  const pair = mine.flatMap(g=>their.map(p=>[g,p])).find(([g,p])=>A.tradeCheck(w,'c01',[g.id],[p.id])===''&&((v)=>v.in>=v.out)(A.tradeValue(w,'c01',[g.id],[p.id]))); assert.ok(pair); const give=pair[0].id,get=pair[1]; assert.ok(A.propose(w, 'c01', [give], [get.id]).ok); assert.equal(w.players[give].club, 'c01'); assert.equal(get.club, 'c03'); sane(w); reload(w);
  w.day = 125; assert.ok(!A.canTrade(w)); assert.ok(A.propose(w, 'c01', [get.id], [give]).rule);
});

test('거절이 쌓이면 구단이 협상을 멈춘다', () => { const w = season(), g = [A.list(w, 'c03').sort((a, b) => A.value(a) - A.value(b))[0].id], t = [A.list(w, 'c02').sort((a, b) => A.value(b) - A.value(a))[0].id]; const r = []; for (let i = 0; i < 4; i++) r.push(A.propose(w, 'c02', g, t)); if (r.every((x) => !x.rule)) assert.ok(r[3].stop); });

test('방출·1·2군·조기 복귀', () => {
  const w = season(), l = A.list(w, 'c03'), p = l.filter((x) => x.lv === 1 && !x.isP && x.pos !== 'C').sort((a, b) => A.ovr(a) - A.ovr(b))[0]; assert.equal(A.level(w, p.id, 2), ''); assert.match(A.level(w, p.id, 1), /10일/); assert.equal(w.auto.roster, false);
  const pay = A.payroll(w, 'c03'); assert.equal(A.release(w, p.id), ''); assert.equal(A.payroll(w, 'c03'), pay, '방출해도 올해 연봉은 남는다'); assert.ok(A.release(w, A.list(w, 'c01')[0].id));
  const q = A.list(w, 'c03').find((x) => x.lv === 1 && !x.isP); q.inj = { n: '허리 염좌', d: 12, m: 20 }; q.lv = 2; assert.ok(A.early(w, q.id)); q.inj.d = 5; assert.equal(A.early(w, q.id), ''); assert.ok(q.soft > 0 && !q.inj); const e = A.S.eff(T, q); assert.ok(e.contact < q.contact); reload(w);
});

test('포수나 투수가 모자라도 육성선수로 개막할 수 있다', () => {
  const w = A.create('c04', 'short'); while (w.fa.d < T.fa.days) A.marketDay(w); A.list(w, 'c04').forEach((p) => { if (p.pos === 'C' || p.role === 'SP') p.club = ''; }); assert.match(A.openSeason(w), /포수|투수|선수/); assert.ok(A.emergency(w).length); assert.equal(A.openSeason(w), ''); A.playDay(w); sane(w);
});

test('시작할 때 모든 구단에 쓸 돈이 있다', () => { for (const s of ['a', 'b', 'c']) { const w = A.create('c01', s); A.ids.forEach((c) => assert.ok(A.room(w, c) > 0, c + ' ' + A.room(w, c))); } });

test('세 시즌 동안 규칙이 깨지지 않고, 단계마다 저장이 이어진다', () => {
  let w = A.create('c10', 'long');
  for (let y = 0; y < 3; y++) {
    w = reload(w); open(w); w = reload(w); assert.equal(w.seriesSchedule,1); while (w.phase === 'season') { A.playDay(w); if (w.day % 24 === 0) { sane(w); w = reload(w); } }
    const g = Object.values(w.clubs); assert.ok(g.every((c) => c.w + c.l + c.d === 144)); assert.equal(g.reduce((s, c) => s + c.w - c.l, 0), 0); while (w.phase === 'post') { A.playDay(w); w = reload(w); } assert.equal(w.phase, 'review'); assert.ok(w.review.titles.length >= 7);
    A.closeYear(w); w = reload(w); if (w.phase === 'fired') { assert.ok(!A.takeJob(w, w.me)); assert.ok(A.takeJob(w, A.jobs(w)[0])); w = reload(w); } assert.equal(w.phase, 'draft'); while (w.phase === 'draft') { assert.ok(A.draftPick(w, A.board(w)[0].p.id)); w = reload(w); } assert.equal(w.year, T.startYear + y + 1);
  }
  assert.ok(JSON.stringify(w).length < 1e6);
});

test('손상되거나 조작된 저장을 거부하거나 안전한 값으로 바꾼다', () => {
  const s = JSON.stringify(BASE), bad = (f) => { const x = clone(BASE); f(x); return save.load(JSON.stringify(x), A); };
  for (const t of ['', 'null', '[]', '{}', '{"v":1}', s.slice(0, -9), s.replace('"v":1', '"v":9'), 'x'.repeat(T.save.maxBytes + 1), s.replace('"v":1', '"__proto__":{"a":1},"v":1'), s.replace('"v":1', '"constructor":{},"v":1')]) assert.equal(save.load(t, A).ok, false, t.slice(0, 40)); assert.equal({}.a, undefined);
  assert.equal(bad((x) => { x.me = 'zz'; }).ok, false); assert.equal(bad((x) => { x.phase = 'hack'; }).ok, false); assert.equal(bad((x) => { x.day = 144; }).ok, false); assert.equal(bad((x) => { delete x.clubs.c02; }).ok, false); assert.equal(bad((x) => { Object.values(x.players).forEach((p) => { p.club = 'c01'; }); }).ok, false);
  const id = Object.keys(BASE.players)[0]; assert.equal(bad((x) => { x.players[id].age = 'abc'; }).ok, false); const r = bad((x) => { x.players[id].sal = -5e9; x.players[id].evil = '<img src=x onerror=1>'; x.trust = 1e9; x.clubs.c03.budget = -1; x.clubs.c03.rot = ['nope', id]; x.mail = [{ id: 1, y: 2027, k: 'x', t: '<b>', b: 5, onclick: 'x' }]; }); assert.ok(r.ok, r.error); assert.equal(r.value.players[id].sal, 0); assert.equal(r.value.players[id].evil, undefined); assert.equal(r.value.trust, 100); assert.equal(r.value.mail[0].onclick, undefined);
  const w = season(), m = A.openMatch(w), mb = (f) => { const x = clone(m); f(x); return save.loadMatch(JSON.stringify(x), w, A).ok; }; assert.ok(mb(() => {})); assert.ok(!mb((x) => { x.t[0].line[0].id = 'no'; })); assert.ok(!mb((x) => { x.t[0].line[1].pos = x.t[0].line[0].pos; })); assert.ok(!mb((x) => { x.t[0].p = x.t[0].line[0].id; })); assert.ok(!mb((x) => { x.t[0].club = 'c09'; x.t[1].club = 'c09'; }));
  for (let i = 0; i < 9; i++) MX.step(m); const y = clone(m); y.err = ['<b>', -3]; y.eo = 1e9; y.log.forEach((e) => { e.hl = '<img src=x>'; e.great = 'yes'; e.evil = 1; }); const g = save.loadMatch(JSON.stringify(y), w, A); if (g.ok) { assert.ok(g.value.err.every((v) => Number.isInteger(v) && v >= 0) && g.value.eo <= 30); g.value.log.forEach((e) => { assert.ok([undefined, '', 'key', 'crit'].includes(e.hl) && [undefined, false, true].includes(e.great) && !('evil' in e)); }); } else assert.match(g.error, /./);
});

test('코치는 포수가 있으면 포수 자리에 다른 선수를 세우지 않는다', () => { for (const s of ['x1', 'x2', 'x3']) { const w = open(A.create('c10', s)); for (const c of A.ids) { const l = A.autoLine(w, c), p = w.players[l.find((x) => x.pos === 'C').id]; assert.equal(p.pos, 'C', c + ' ' + p.name); } } });

test('실책·호수비·장면 등급: 양이 맞고, 재생 자료가 결과와 맞는다', () => {
  const w = season(), N = 200, n = { err: 0, key: 0, crit: 0, great: 0 }; w.pn = 0;
  for (let i = 0; i < N; i++) {
    const m = A.openMatch(w), plain = clone(m); m.seed = plain.seed = 'watch' + i;
    while (!m.done) {
      MX.coach(m, 0); MX.coach(m, 1); MX.coach(plain, 0); MX.coach(plain, 1); const out = {}, e = MX.step(m, null, out); assert.deepEqual(MX.step(plain), e, '재생 자료를 받아도 결과가 같다');
      if (e.hl) n[e.hl]++; if (e.great) { n.great++; assert.notEqual(e.res, 'E'); } if (e.res === 'CS') { assert.equal(out.trace.length, 0); continue; }
      const last = out.trace[out.trace.length - 1], k = out.trace.map((x) => x.k), end = { K: /[SW]/, BB: /B/ }[e.res]; if (e.res !== 'HBP' && last) assert.match(last.k, end || /X/); if (last && last.h) assert.equal(last.h.res, e.res === 'E' ? 'OUT' : e.res);
      let b = 0, s = 0; k.slice(0, -1).forEach((c) => { if (c === 'B') b++; else if (c !== 'F' || s < 2) s++; assert.ok(b < 4 && s < 3, k.join('')); });
      const steal = e.steal ? 1 : 0, was = out.was.bases.filter(Boolean).length, now = out.bases.filter(Boolean).length, outs = was + 1 - now - e.runs; assert.ok(outs >= 0 && outs <= 3 + steal, '주자 수');
    }
    n.err += m.err[0] + m.err[1];
  }
  const per = n.err / N / 2 * 144; assert.ok(per >= 80 && per <= 130, '팀 실책 ' + per); assert.ok((n.key + n.crit) / N >= 8 && (n.key + n.crit) / N <= 16, '주요 장면 ' + (n.key + n.crit) / N); assert.ok(n.crit / N >= 1 && n.crit / N <= 4, '핵심 장면 ' + n.crit / N);
  if (process.env.SHOW) console.log(per, (n.key + n.crit) / N, n.crit / N, n.great / N);
});

test('KBO 일정: 개막 2연전, 3연전 43회, 후반기 4연전, 잔여 9경기', () => {
  const {makeSeriesSchedule,seriesCalendar}=require('../manager/core/world.js'),{createRng}=require('../career/core/rng.js');
  const HOME27=new Set(['c02','c06','c07','c08','c10']), day=86400000;
  assert.equal(new Date(seriesCalendar(2027).dates[0]).toISOString().slice(0,10),'2027-03-20');
  assert.equal(new Date(seriesCalendar(2027).dates[134]).toISOString().slice(0,10),'2027-08-29');
  for(let i=0;i<16;i++){
    const y=2027+i, rng=createRng('series-'+i),f=makeSeriesSchedule(rng,A.ids,y),totals={},home={};
    assert.equal(f.days.length,144);assert.equal(f.dates.length,144);assert.equal(f.meta.length,144);
    assert.deepEqual(f.meta.filter(m=>!m.makeup&&m.game===1).map(m=>m.length).sort(),[2,...Array(43).fill(3),4]);
    assert.equal(f.meta.filter(m=>m.makeup).length,9);
    const breakAt=f.meta.findIndex(m=>m.length===4&&m.game===1);assert.equal(f.dates[breakAt]-f.dates[breakAt-1],7*day);
    for(let d=0;d<144;d++){
      const slate=f.days[d];assert.equal(slate.length,5);assert.equal(new Set(slate.flat()).size,10);
      assert.equal(new Date(f.dates[d]).getUTCDay()===1,false,'Monday rest');
      assert.equal(slate.filter(([h])=>h==='c01'||h==='c02').length,1,'잠실 중복 없음');
      if(f.meta[d].game>1){assert.deepEqual(slate,f.days[d-1]);assert.equal(f.dates[d]-f.dates[d-1],day);}
      for(const [h,a] of slate){const k=[h,a].sort().join(':');totals[k]=(totals[k]||0)+1;home[h]=(home[h]||0)+1;}
    }
    assert.equal(Object.keys(totals).length,45);assert.ok(Object.values(totals).every(n=>n===16));
    for(const id of A.ids)assert.equal(home[id],HOME27.has(id)===(y%2===1)?73:71);
    assert.deepEqual(f,makeSeriesSchedule(createRng('series-'+i),A.ids,y));
  }
});
test('기존 시즌 일정과 저장된 경기 유지, 새 시즌부터 3연전 도입',()=>{
  const L=require('../career/core/league.js'),{createRng}=require('../career/core/rng.js');
  const legacy=season();delete legacy.seriesSchedule;legacy.day=37;
  const expected=L.makeSchedule(createRng('sched'+legacy.seed+':'+legacy.year),A.ids,T.season.games).map(d=>d.map(g=>[g.home,g.away]));
  assert.deepEqual(A.sched(legacy),expected);
  const oldDate=A.dateAt(legacy.year,legacy.day),before=A.mine(legacy),m=A.openMatch(legacy);
  MX.step(m);const saved=reload(legacy),match=save.loadMatch(JSON.stringify(m),saved,A);
  assert.ok(match.ok,match.error);assert.deepEqual(A.sched(saved),expected);assert.deepEqual(A.mine(saved),before);assert.equal(A.seasonDateAt(saved,saved.day),oldDate);assert.equal(saved.seriesSchedule,undefined);
  // Even a day-0 live match must preserve its old opponent and park.
  legacy.day=0;const openingMatch=A.openMatch(legacy),loaded=reload(legacy);assert.ok(save.loadMatch(JSON.stringify(openingMatch),loaded,A).ok);assert.deepEqual(A.mine(loaded),A.mine(legacy));assert.equal(loaded.seriesSchedule,undefined);
  const next=reload(A.create('c03','series-new'));open(next);assert.equal(next.seriesSchedule,1);assert.equal(A.mine(next).seriesLength,2);assert.equal(A.mine(next).seriesGame,1);
  next.day=1;const round=reload(next);assert.deepEqual(A.mine(round),A.mine(next));assert.equal(round.seriesSchedule,1);assert.equal(A.mine(round).seriesGame,2);
  // Old market can be resumed safely because openSeason has not yet fixed any game.
  const older=A.create('c03','series-upgrade');delete older.seriesSchedule;const updated=open(reload(older));assert.equal(updated.seriesSchedule,1);assert.equal(A.mine(updated).seriesLength,2);
});

test('대타·대주자의 수비 대기는 저장 후 유지되고 다음 수비 이닝 시작에만 해제된다', () => {
  const w = season(), m = A.openMatch(w), s = m.half, t = m.t[s];
  const slot = t.line.findIndex(x => x.pos !== 'DH' && t.bench.some(id=>!A.P.familiar(w.players[id],x.pos)));
  assert.ok(slot >= 0);
  t.i=slot;const p=t.bench.find(id=>!A.P.familiar(w.players[id],t.line[slot].pos));
  assert.ok(MX.swapBat(m,s,slot,p)); assert.equal(t.line[slot].offField,true);
  assert.equal(m.log.at(-1).x,'H');
  const loaded=save.loadMatch(JSON.stringify(m),w,A); assert.ok(loaded.ok,loaded.error);assert.equal(loaded.value.t[s].line[slot].offField,true);
  const legacy=clone(m);delete legacy.t[s].line[slot].offField;
  const migrated=save.loadMatch(JSON.stringify(legacy),w,A);assert.ok(migrated.ok);assert.equal(migrated.value.t[s].line[slot].offField,true);
  MX.step(m,'walk');assert.equal(m.half,s);assert.equal(t.line[slot].offField,true);
  const b=m.bases[0],runner=t.bench[0];assert.equal(b.id,p);
  assert.ok(MX.swapBat(m,s,slot,runner));assert.equal(t.line[slot].offField,true);assert.equal(m.log.at(-1).x,'R');
  for(let n=0;m.half===s&&n<70;n++)MX.step(m);assert.notEqual(m.half,s);assert.equal(t.line[slot].offField,undefined);
  const use=save.loadMatch(JSON.stringify(m),w,A);assert.ok(use.ok);assert.equal(use.value.t[s].line[slot].offField,undefined);
  const def=MX.defense(m,s);const player=w.players[runner],pos=t.line[slot].pos;
  if(A.P.misfit(T,player,pos)>0){player.trainedPositions=[...(player.trainedPositions||[]),pos];assert.ok(MX.defense(m,s)<def);}
});
