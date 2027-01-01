/* 선수 키우기 직접 플레이 (본게임 실명판 전용) — 본게임 경기 화면을 그대로 쓴다.
   대타·만루 타석·구원·마무리 같은 플레이 이벤트가 오면 본게임 '경기' 모드(A팀=내 팀, B팀=컴퓨터)로
   실제 구단 선수단을 불러 그 상황(이닝·점수·아웃·주자)을 맞춰 놓고, 내 선수가 타석(또는 마운드)에 선다.
   타자는 그 타석이 끝나면, 투수는 이닝이 끝나거나(만루 구원·한 이닝) 리드를 넘기면(마무리) 결과를 돌려준다.
   경기 기록은 본게임 누적 기록실에 남기지 않는다(드래프트 경기 처리, 이어하기 저장도 지움).
   대신 그 상황에서 내 선수가 낸 기록(타석 결과, 투수 아웃·실점·세이브·홀드·블론)을 onDone(결과 키, 기록)으로 넘겨
   선수키우기 시즌·통산 기록에 더한다(momentLine).
   CareerUI.realPlay.create({ host, clubs, parkIds, homePool, lookRow, base }) → { mount(box, opts) }
   홈구장: parkIds[구단 id](국내 구단, 구장이 있는 해외 구단, 일본 구단별 구장)가 있으면 그것,
   없는 미국 구단은 homePool(게임 속 미국 구장 id 목록) 중 하나를 입단 시즌·이름으로 정해 그 구단에 있는 동안 유지한다(homePark).
   host: 본게임과 잇는 함수 묶음(assets/career.js 묶음이 만든다). 본게임이 없으면 base(가명판 직접 플레이 화면)로 대신한다. */
if (typeof module === 'object' && module.exports && !globalThis.N9CareerStat) require('../core/stat-profile.js');
if (typeof module === 'object' && module.exports && !globalThis.N9PitchGrade) require('../../assets/pitch-grade.js');
var __N9CareerCreate = typeof module === 'object' && module.exports ? require('../core/create.js') : null;
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CareerUI = root.CareerUI || {}; root.CareerUI.realPlay = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  var PITCH_NAME = { '너클': '너클볼' };

  function pickW(rand, list) {
    var sum = 0, i; for (i = 0; i < list.length; i++) sum += list[i][1];
    var x = rand() * sum; for (i = 0; i < list.length; i++) { x -= list[i][1]; if (x < 0) return list[i][0]; }
    return list[list.length - 1][0];
  }
  function intIn(rand, lo, hi) { return lo + Math.min(hi - lo, Math.floor(rand() * (hi - lo + 1))); }
  // 한 이닝 득점 분포(대략 국내 리그 이닝당 0.5점 안팎): 0점이 대부분, 가끔 빅이닝
  var INNING_RUNS = [[0, 70], [1, 16], [2, 8], [3, 4], [4, 2]];
  // 점수판 만들기. 이벤트에 적힌 점수 차(마무리 1점 차, 대타 1점 뒤짐)는 그대로 지키고,
  // 그 밖에는 접전(-3~+3점) 안에서 이닝·점수 차·이닝별 득점·안타 수를 무작위로 만든다.
  //  o: { side: 'B'|'P', m: 이벤트 moment, lead: 투수 쪽 리드, untilLead: 리드를 넘기면 끝나는 상황인지 }
  //  → { inning, half, home: [이닝별 득점], away: [...], hits: [원정, 홈] }  (isAway이면 내 팀이 선공)
  function board(rand, o) {
    var m = o.m || {}, side = o.side === 'P' ? 'P' : 'B', half = (side === 'B' ? 1 : 0) ^ (o.isAway ? 1 : 0), pre = side === 'P' && o.pre ? o.pre : null;
    var fixed = typeof m.scoreDiff === 'number' || !!pre;   // 선발 상황(6회 위기·9회 완투 도전)은 그 회 그대로
    var inning;
    if (typeof m.inning === 'number') inning = fixed ? m.inning : intIn(rand, m.inning, Math.max(m.inning, 9));   // '7회 이후' 같은 상황은 그 회부터 9회까지
    else inning = intIn(rand, 6, 9);
    inning = Math.max(2, Math.min(9, inning));
    var diff;   // 내 팀 - 상대
    if (side === 'B') {
      if (fixed) diff = m.scoreDiff;
      else diff = pickW(rand, [[-3, 1], [-2, 2], [-1, 3], [0, 3], [1, 2], [2, 1]]);
      if (inning >= 9 && half) diff = Math.min(diff, 0);   // 9회말에 앞서 있으면 경기가 이미 끝났다
    } else if (pre) diff = Math.max(-(pre.r | 0), o.lead | 0);   // 선발 상황: 엔진이 정한 리드 그대로(상대 점수 = 앞 이닝 내 실점)
    else if (o.untilLead) diff = Math.max(1, o.lead || 1);
    else diff = pickW(rand, [[-1, 1], [0, 2], [1, 3], [2, 2], [3, 1]]);
    if (side === 'P' && half && inning >= 9) diff = Math.max(diff, 0);  // 원정 수비: 홈 팀 리드라면 9회말은 없다.
    // 각 팀이 이미 끝낸 공격 이닝 수. 진행 중인 타격 이닝만 마지막 0점을 덧붙인다.
    var theirSlots = inning - 1 + (o.isAway ? 0 : half), ourSlots = inning - 1 + (o.isAway ? half : 0), i;
    var theirs = [], ours = [];
    for (i = 0; i < theirSlots + (side === 'P' ? 1 : 0); i++) theirs.push(i < theirSlots && !pre ? pickW(rand, INNING_RUNS) : 0);
    if (pre && theirSlots > 0) for (i = 0; i < (pre.r | 0); i++) theirs[intIn(rand, 0, theirSlots - 1)]++;   // 내가 내준 점수를 앞 이닝에 나눠 둔다
    for (i = 0; i < ourSlots + (side === 'B' ? 1 : 0); i++) ours.push(i < ourSlots ? pickW(rand, INNING_RUNS) : 0);
    var sum = function (a) { return a.reduce(function (x, y) { return x + y; }, 0); };
    var nonzero = function (a, n) { var r = []; for (var k = 0; k < n; k++) if (a[k] > 0) r.push(k); return r; };
    // 선발 상황: 상대 점수(앞 이닝 내 실점)는 그대로 두고 내 팀 점수를 '실점 + 리드'로 맞춘다
    if (pre) {
      for (i = 0; i < ours.length; i++) ours[i] = 0;
      for (i = 0; i < sum(theirs) + diff && ourSlots > 0; i++) ours[intIn(rand, 0, ourSlots - 1)]++;
    }
    // 점수 차 맞추기: 한 점씩 앞선 쪽을 빼거나 뒤진 쪽에 더한다
    for (var guard = pre ? 80 : 0; guard < 80; guard++) {
      var delta = diff - (sum(ours) - sum(theirs));
      if (!delta) break;
      var up = delta > 0 ? ours : theirs, upN = delta > 0 ? ourSlots : theirSlots;
      var dn = delta > 0 ? theirs : ours, dnN = delta > 0 ? theirSlots : ourSlots;
      var cut = nonzero(dn, dnN), canAdd = upN > 0;
      if (!canAdd && !cut.length) break;
      if (cut.length && (!canAdd || rand() < 0.5)) dn[cut[intIn(rand, 0, cut.length - 1)]]--;
      else up[intIn(rand, 0, upN - 1)]++;
    }
    // 앞 타석에 홈런을 친 도전은 0–0에서 시작할 수 없다. 정해진 동점 상황은 유지한다.
    if (o.cycleHomeRun && sum(ours) === 0 && sum(theirs) === 0) { ours[0] = 1; theirs[0] = 1; }
    var hitsOf = function (runs, n) { return Math.max(runs, Math.round(runs * 0.9 + n * 0.5 + rand() * 2.5)); };
    var hits = [pre ? Math.max(pre.h | 0, 0) : hitsOf(sum(theirs), theirSlots), hitsOf(sum(ours), ourSlots)];
    return { inning: inning, half: half, away: o.isAway ? ours : theirs,
      home: o.isAway ? theirs : ours, hits: o.isAway ? hits.reverse() : hits };
  }

  // 리드를 넘기면 끝나는 상황인지(마무리·완투 도전). 만루 구원·한 이닝·6회 선발 위기는 실점 수로 정한다(엔진 untilLead와 같은 규칙)
  function untilLeadOf(type, loaded) { return !(type === 'relief' && loaded) && type !== 'inning' && type !== 'start_jam'; }
  // 선발 상황 결과 키(엔진 startLine과 같은 규칙). pre: 앞 이닝 기록, inn: 이번 이닝 { outs, h, bb, hbp }, runs: 이번 이닝 실점, err: 실책 출루
  function startOutcome(c, inn, runs, err) {
    var pre = c.pre || {};
    if (c.type === 'start_jam') return c.loaded && c.slam ? 'grand_slam' : runs === 0 ? 'escape' : runs === 1 ? 'one_run' : 'run';
    if (runs >= c.lead) return 'blown';
    if ((inn.outs | 0) + (c.outs0 | 0) < 3) return 'pulled';
    var h = (pre.h | 0) + (inn.h | 0), r = (pre.r | 0) + runs, on = (pre.bb | 0) + (pre.hbp | 0) + (inn.bb | 0) + (inn.hbp | 0);
    if (h === 0 && r === 0) return on === 0 && !err && (pre.tbf | 0) <= (pre.outs | 0) ? 'perfect' : 'nohit';
    return r === 0 ? 'sho' : 'cg';
  }
  var FINISHED = { perfect: 1, nohit: 1, sho: 1, cg: 1 };

  // 내 선수를 본게임 선수 행으로(고른 특성은 traitSlots: 본게임 traitsOf가 역할·구종·포지션 조건으로 다시 거른다)
  //  extra(선택): { stats(p) → 고유 기술 보정까지 더한 능력치, skill(p) → { label, tip, icon } 상시 표시용 }
  //  careerLock: 본게임 자동 채우기·수동 장착이 이 선수 칸을 건드리지 않게(특성은 70/80/85 슬롯에서만 얻는다)
  function rowOf(state, side, tuning, extra) {
    var p = state.player, x = extra || {};
    var effective = typeof x.withGear === 'function' ? x.withGear(state) : p;
    var s = (typeof x.stats === 'function' ? x.stats(effective) : null) || effective.stats || {};
    var native = typeof x.native === 'function' ? x.native(state,side) : null;
    var sk = !state.nativeUnique && typeof x.skill === 'function' ? x.skill(p) : null;
    var cr=__N9CareerCreate||root.CareerCore&&root.CareerCore.create;
    var ratings=cr&&cr.matchRatings?cr.matchRatings(p.stats||{},s,tuning):s;
    if(side==='P'&&Number.isFinite(p.stamina)&&!Number.isFinite(ratings.stamina))ratings=Object.assign({},ratings,{stamina:p.stamina});
    var row = side === 'B' ? batRow(p, ratings) : pitRow(p, ratings, tuning);
    row.statProfile={v:1,stats:{}};globalThis.N9CareerStat.keys.forEach(function(k){row.statProfile.stats[k]=globalThis.N9CareerStat.value(p,k);});row.statProfile.source=Object.assign({},p.statProfile&&p.statProfile.source||{});
    if(side==='B'&&Number.isFinite(ratings.speed))row.careerSpeed=Math.round(ratings.speed);
    row.careerLock = true;
    if(native)row.careerUnique=native;
    var gear=typeof x.gearJudgment==='function'?x.gearJudgment(state,side):null;
    if(gear&&Object.keys(gear).length)row.careerGear=gear;
    if(side==='B'&&effective.careerGearSpeed)row.careerGearSpeed=effective.careerGearSpeed;
    // Main-game n9Body applies these only to the drawing transform.
    if (Number.isInteger(p.heightBand) && p.heightBand >= 0 && p.heightBand < 5) row.heightBand = p.heightBand;
    if (Number.isInteger(p.buildBand) && p.buildBand >= 0 && p.buildBand < 4) row.buildBand = p.buildBand;
    var f = p.form && p.form[side === 'B' ? 'b' : 'p'];   // 고유 폼: 본게임 fmPick이 data/forms.json에서 이 칸을 찾아 쓴다
    if (f && (f.sc === 'card' || f.sc === 'name') && typeof f.key === 'string') { row.careerForm = {}; row.careerForm[side === 'B' ? 'b' : 'p'] = { sc: f.sc, key: f.key }; }
    if (sk && typeof sk.label === 'string') row.careerSkill = { label: sk.label, tip: String(sk.tip || ''), icon: sk.icon | 0 };
    return row;
  }
  function batRow(p, s) {
    var pos = p.position || 'DH';
    var hand = p.bats === 'L' || p.bats === 'S' ? p.bats : 'R';
    return { name: p.name, pos: pos, hand: hand, traitSlots: (p.traits || []).slice(), contact: Math.round(s.contact || 50), power: Math.round(s.power || 50), nat: (p.positions && p.positions.length ? p.positions : [pos]).slice() };
  }
  function pitRow(p, s, tuning) {
    var list = (tuning.pitches && tuning.pitches.list) || [], velo = Math.round(s.velo || 140);
    var cr=__N9CareerCreate||root.CareerCore&&root.CareerCore.create;
    var selected = cr&&cr.pitchRows?cr.pitchRows(p.pitches,tuning):(p.pitches||[]);
    var ars = selected.filter(function (x) { return x && !x.off; }).map(function (x) {
      var info = list.filter(function (q) { return q.id === x.id; })[0];
      if (!info) return null;
      return { n: PITCH_NAME[info.label] || info.label, v: Math.max(80, velo + (info.dv || 0)), u: Number.isFinite(x.u)?x.u:Math.max(1,Math.round(x.lv||50)), g:x.g||'B',source:'game-trained' };
    }).filter(Boolean);
    if (!ars.length) ars = [{ n: '포심', v: velo, u: 100,g:'B',source:'game-trained' }];
    var hand = p.throws === 'L' ? 'L' : 'R', arm = ['over', 'three', 'side', 'under'].indexOf(p.arm) >= 0 ? p.arm : 'over';
    return { name: p.name, hand: hand, traitSlots: (p.traits || []).slice(), arm: arm, velo: velo, control: Math.round(s.control || 50), stuff: Math.round(s.stuff || 50), stamina: Math.round(s.stamina || 70), role: p.prole === 'SP' ? 'SP' : 'RP', arsenal: ars, pitchRepertoire:ars.map(function(q){return Object.assign({},q);}) };
  }
  // ---- 그 상황 기록(선수키우기 시즌 기록에 더할 한 줄) ----
  function n0(v) { return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0; }
  function snap(st) { var out = {}; Object.keys(st || {}).forEach(function (k) { if (typeof st[k] === 'number') out[k] = st[k]; }); return out; }
  function delta(st, st0, k) { return Math.max(0, n0(st && st[k]) - n0(st0 && st0[k])); }
  // 세이브 상황(리드 1~3점, 또는 동점 주자가 누상·타석·대기 타석)에서 리드를 지키고 아웃 1개 이상:
  //  9회 이후 경기를 끝내면 세이브, 아니면 홀드. 리드를 잃으면 블론(세이브 기회 포함). 엔진(sim.js decide)과 같은 규칙.
  function decide(line, lead, on, runs, outs, endGame) {
    if (!(lead > 0 && (lead <= 3 || lead <= on + 2))) return line;
    if (runs >= lead) { line.bs = 1; line.svo = 1; }
    else if (outs >= 1) { if (endGame) { line.sv = 1; line.svo = 1; } else line.hld = 1; }
    return line;
  }
  //  c: 진행 정보 { side, me, st0, pc0, outs0, runs0, lead0, on0, inh: [{ b, r0 }], inning }, k: 결과 키, runsNow: 지금 상대 득점
  var CYCLE_CODES = ['1B', '2B', '3B', 'HR'], CYCLE_LABELS = ['단타', '2루타', '3루타', '홈런'];
  function cycleInitial(m) {
    var provided = m && Array.isArray(m.cyclePre) ? m.cyclePre : [];
    var valid = CYCLE_CODES.filter(function (hit) { return provided.indexOf(hit) >= 0; });
    return valid.length === 2 || valid.length === 3 ? valid : CYCLE_CODES.slice(0, 2);
  }
  function cycleTypes(st, st0, pre) {
    var d2 = delta(st, st0, 'd2'), d3 = delta(st, st0, 'd3'), hr = delta(st, st0, 'hr');
    var have = [delta(st, st0, 'h') > d2 + d3 + hr, d2, d3, hr];
    return CYCLE_LABELS.filter(function (_, i) { return have[i] || (pre || []).indexOf(CYCLE_CODES[i]) >= 0; });
  }
  function cycleHeader(pa, found) {
    var missing = CYCLE_LABELS.filter(function (label) { return found.indexOf(label) < 0; });
    return '사이클링 도전 · ' + pa + '/4타석 · 남은 안타: ' + (missing.join(' · ') || '없음');
  }
  function momentLine(c, k, runsNow) {
    var st = (c.me && c.me.st) || {}, st0 = c.st0 || {};
    if (c.type === 'baserun') {
      var labels = { steal_safe: '2루 도루 성공', steal_out: '주루 아웃', runner_advance: '도루 기록 없이 진루', runner_hold: '1루 유지' };
      if (c.runnerBase === 2) { labels.steal_safe += ' · 3루까지 진루'; labels.runner_advance = '도루 기록 없이 3루까지 진루'; }
      return { side: 'B', runner: true, bat: { sb: delta(st, st0, 'sb'), cs: delta(st, st0, 'cs'), r: delta(st, st0, 'r') }, batLabel: labels[k] || '주루 종료' };
    }
    if (c.side === 'B') {
      var b = { g: 1, pa: delta(st, st0, 'pa'), ab: delta(st, st0, 'ab'), h: delta(st, st0, 'h'), d2: delta(st, st0, 'd2'), d3: delta(st, st0, 'd3'), hr: delta(st, st0, 'hr'),
        rbi: delta(st, st0, 'rbi'), r: delta(st, st0, 'r'), sb: delta(st, st0, 'sb'), cs: delta(st, st0, 'cs'), bb: delta(st, st0, 'bb'), hbp: delta(st, st0, 'hbp'),
        sf: delta(st, st0, 'sf'), sh: delta(st, st0, 'sh'), so: delta(st, st0, 'k'), gidp: k === 'gidp' ? 1 : 0 };
      if (!b.pa) return null;   // 타석을 마치지 못했으면(건너뛰기) 기록하지 않는다
      var line = { side: 'B', bat: b };
      if (c.type === 'cycle') line.batLabel = (k === 'cycle_complete' ? '사이클링 히트 달성' : '사이클링 히트 미달성') + ' · ' + cycleTypes(st, st0, c.cyclePre).join(' · ');
      else if (b.h && c.hitLabel) line.batLabel = c.hitLabel;
      else if (c.retouch) line.batLabel = c.retouch.label;
      else if (c.ground) line.batLabel = c.ground.label;
      else if (c.bunt) line.batLabel = c.bunt.label;
      else if (b.so) line.batLabel = c.dropped ? '낫아웃 출루' : '삼진';
      return line;
    }
    var inhRuns = (c.inh || []).filter(function (x) { return x.b && x.b.st && n0(x.b.st.r) > x.r0; }).length;   // 이미 나가 있던 주자 득점은 앞 투수 몫
    var outs = delta(st, st0, 'outs'), h = delta(st, st0, 'h'), bb = delta(st, st0, 'bb'), hbp = delta(st, st0, 'hbp');
    var r = Math.max(0, delta(st, st0, 'r') - inhRuns), er = Math.min(r, Math.max(0, delta(st, st0, 'er') - inhRuns));
    var p = { g: 1, outs: outs, h: h, hr: delta(st, st0, 'hr'), so: delta(st, st0, 'k'), bb: bb, hbp: hbp, r: r, er: er,
      pc: Math.max(0, n0(c.me && c.me.pc) - n0(c.pc0)), tbf: 0, sv: 0, hld: 0, bs: 0, svo: 0 };
    p.tbf = outs + h + bb + hbp;
    if (!p.tbf) return null;
    var runs = Math.max(0, n0(runsNow) - n0(c.runs0));
    if (c.pre) {   // 선발 상황: 앞 이닝 기록을 더하고 선발 1, 끝까지 던졌으면 완투·승(완봉·노히트노런·퍼펙트는 결과대로)
      ['outs', 'h', 'hr', 'so', 'bb', 'hbp', 'r', 'er', 'pc', 'tbf'].forEach(function (key) { p[key] += n0(c.pre[key]); });
      p.gs = 1;
      if (FINISHED[k]) { p.cg = 1; p.w = 1; if (p.r === 0) p.sho = 1; if (k === 'nohit' || k === 'perfect') p.nh = 1; if (k === 'perfect') p.pg = 1; }
      return { side: 'P', pit: p };
    }
    decide(p, c.lead0, c.on0, runs, outs, c.inning >= 9 && c.outs0 + outs >= 3);
    return { side: 'P', pit: p };
  }

  // Copy only the replayed, game-local fields. Season totals are updated later by momentLine's delta.
  function applyHistory(g, h, half) {
    var teams = [g.away, g.home], balls = new Map(), arms = new Map();
    if (h.swap) {
      var lineup=teams[half].lineup, a=lineup.findIndex(function (b) { return b.id===h.swap[0]; });
      var b=lineup.findIndex(function (p) { return p.id===h.swap[1]; });
      if(a>=0&&b>=0) { var x=lineup[a];lineup[a]=lineup[b];lineup[b]=x;teams[half].startNames=lineup.map(function (q) { return q.name; }); }
    }
    teams.forEach(function (t, i) {
      t.lineup.forEach(function (b) {
        balls.set(b.id, b);
        var s = h.batting[b.id];
        if (!s) return;
        b.st = b.st || {};
        ['pa','ab','h','hr','rbi','bb','hbp','d2','d3','sf','sh','sb','cs','r'].forEach(function (k) { b.st[k] = n0(s[k]); });
        b.st.k = s.so;
        b.st.log = (h.log[b.id] || []).slice();
        b.st.lp = snap(b.st);
      });
      var staff = [t.pitcher].concat(t.bullpen || []);
      staff.forEach(function (p) { arms.set(p.id, p); });
      var data = h.teams[i], used = new Set(), usedPitchers = [];
      data.used.forEach(function (q) {
        var p = arms.get(q.id), s = q.stats;
        if (!p || !s) return;
        used.add(p); usedPitchers.push(p);
        p.pc = q.pc;
        ['outs','h','r','er','hr','hbp'].forEach(function (k) { p.st[k] = s[k] || 0; });
        p.st.k = s.so;
        p.st.bb = s.bb + s.hbp;
        p.entryLead = 0;
        p.blown = false;
      });
      t.pitcher = arms.get(data.pitcher) || t.pitcher;
      t.pitchLog = usedPitchers.length ? usedPitchers : [t.pitcher];
      t.used = usedPitchers.filter(function (p) { return p !== t.pitcher; }).concat((t.used || []).filter(function (p) { return !used.has(p); }));
      t.bullpen = staff.filter(function (p) { return !used.has(p) && p !== t.pitcher; });
      t.ls = data.ls.slice(); t.hits = data.hits; t.idx = data.idx;
    });
    g.outs = h.outs;
    g.bases = h.bases.map(function (r) {
      var b = r && balls.get(r.id);
      return b ? { b:b, p:arms.get(r.pitcher) || teams[1 - half].pitcher } : null;
    });
  }

  // v10 해외 구단 홈구장: 구장이 있으면 그것, 미국 구단인데 없으면 homePool 중 하나.
  // 무작위지만 같은 구단에 있는 동안은 같은 구장(입단 시즌·선수 이름·구단 id로 정한다). 저장값은 늘리지 않는다.
  function joinSeason(player, teamId) {
    var h = (player && player.history) || [];
    for (var i = h.length - 1; i >= 0; i--) if (h[i] && h[i].team === teamId) return typeof h[i].season === 'number' ? h[i].season : 0;
    return 0;
  }
  function homePark(club, player, parkIds, pool) {
    if (!club) return null;
    var own = typeof club.parkId === 'string' && /^[a-z][a-z0-9_-]{0,31}$/.test(club.parkId) ? club.parkId :
      parkIds && Object.prototype.hasOwnProperty.call(parkIds, club.id) ? parkIds[club.id] : null;
    if (own) return own;
    if (club.lg !== 'us' || !Array.isArray(pool) || !pool.length) return null;
    var key = club.id + '|' + joinSeason(player, club.id) + '|' + String((player && player.name) || '');
    var n = 7;
    for (var i = 0; i < key.length; i++) n = (n * 31 + key.charCodeAt(i)) % 1000003;
    return pool[n % pool.length];
  }

  function create(o) {
    var H = o.host, clubs = o.clubs || [], parkIds = o.parkIds || {}, pool = o.homePool || [], defaultRand = o.random || Math.random;
    var cur = null, tearing = false, hooked = false, seasonRosterUnavailable = false;

    function clubOf(id, list) { return list.find(function (c) { return c && c.id === id; }) || null; }
    function keyOf(c) { return c ? (typeof c.key === 'string' && c.key ? c.key : c.short) : null; }   // 본게임 CLUB_ROWS 키(해외 구단은 key)
    function copyRoster(r) {
      return { lineup: r.lineup.slice(0, 9).map(function (x) { return Object.assign({}, x); }), bench: (r.bench || []).map(function (x) { return Object.assign({}, x); }), pitchers: (r.pitchers || []).map(function (x) { return Object.assign({}, x); }) };
    }
    function okRoster(r) { return r && Array.isArray(r.lineup) && r.lineup.filter(Boolean).length >= 9 && Array.isArray(r.pitchers) && r.pitchers.length >= 1; }
    function okSeasonRoster(r) {
      var valid = function (p) { return p && typeof p.name === 'string' && p.name.trim() && !p.blk; };
      return !!(okRoster(r) && r.lineup.length === 9 && Array.isArray(r.bench) && Array.from(r.lineup).every(valid) && Array.from(r.bench).every(valid) && Array.from(r.pitchers).every(valid));
    }
    function noSeasonRoster() { seasonRosterUnavailable = true; return false; }
    function validOutcome(ev, k) {
      var has = function (x) { return ev && ev.outcomes && Object.prototype.hasOwnProperty.call(ev.outcomes, x); };
      if (k && has(k)) return k;
      if (k === 'runner_out' || k === 'runner_walkoff') return k;
      if (k === 'none') return 'none';   // v10 실책 출루: 효과 없음
      if (k === 'sub') return 'sub';     // 결과를 내기 전에 교체되어 물러남: 효과 없음
      if ((k === 'gidp' || k === 'sac') && has('out')) return 'out';
      if (k === 'grand_slam' && has('run')) return 'run';
      var down = { walkoff_hr: 'hr', walkoff_hit: 'hit_rbi', xbh: 'hit_rbi', hit_rbi: 'hit', perfect: 'nohit', nohit: 'sho', sho: 'cg' };   // 이벤트에 없는 단계는 한 단계씩 내린다
      while (down[k]) { k = down[k]; if (has(k)) return k; }
      return undefined;   // 없으면 자동 결과
    }

    function cycleProgress() {
      var st = cur.me.st || {}, found = cycleTypes(st, cur.st0, cur.cyclePre), played = delta(st, cur.st0, 'pa');
      return { pa: cur.cyclePre.length + played, played: played, found: found, outcome: found.length === 4 ? 'cycle_complete' : 'cycle_missed' };
    }

    function cycleNext(orig, args, self) {
      var track = cycleProgress(), g = H.getG();
      if (track.pa >= 4) { conclude(track.outcome); return; }
      var slot = cur.mine.idx;
      var r = orig.apply(self, args);
      cur.mine.idx = slot;
      cur.me.curHand = H.decideHand(cur.me);
      g.inning = Math.min(8, 2 + track.pa * 2);
      g.outs = 0; g.eo = 0; g.bases = [null, null, null]; g.stealReq = 0;
      [g.away, g.home].forEach(function (t) { while (t.ls.length < g.inning) t.ls.push(0); });
      cur.outs0 = 0; cur.eo0 = 0;
      if (cur.bar && cur.bar.firstChild) cur.bar.firstChild.textContent = cycleHeader(track.pa, track.found);
      return r;
    }

    function outcomeB() {
      var b = cur.me, s = (b && b.st) || {}, g = H.getG();
      if (cur.type === 'cycle') return cycleProgress().outcome;
      if (cur.type === 'baserun') {
        var to = (g && g.bases || []).findIndex(function (r) { return r && r.b === b; });
        cur.runnerBase = to;
        if (delta(s, cur.st0, 'sb')) return 'steal_safe';
        if (delta(s, cur.st0, 'cs')) return 'steal_out';
        if (to > 0 || delta(s, cur.st0, 'r')) return 'runner_advance';
        return to === 0 ? 'runner_hold' : 'steal_out';
      }
      var wo = !!(g && g.walkoff);   // v10 안타 반응 단계: 안타 < 적시타 < 적시 2·3루타 < 홈런 < 끝내기 안타 < 끝내기 홈런
      // 타석이 끝나기 전에 주자만 아웃되거나 끝내기 득점한 경우에는 타격 결과가 없다.
      if (typeof s.pa === 'number' && !delta(s, cur.st0, 'pa')) return wo ? 'runner_walkoff' : 'runner_out';
      if (delta(s, cur.st0, 'k')) {
        cur.dropped = !!(g && g.bases && g.bases[0] && g.bases[0].b === b);
        return 'out';
      }
      if (cur.retouch) return 'out'; // 직선타 포구·귀루사에 GIDP를 적립하지 않는다.
      if (cur.groundChase && !(wo && delta(s, cur.st0, 'rbi'))) return 'out';
      var outsAtContact = cur.bipOuts0 == null ? cur.outs0 : cur.bipOuts0;
      if (cur.bunt && cur.bunt.kind === 'fc') return 'out';
      if (delta(s, cur.st0, 'hr')) return wo ? 'walkoff_hr' : 'hr';
      if (delta(s, cur.st0, 'h')) return wo ? 'walkoff_hit' : delta(s, cur.st0, 'd2') + delta(s, cur.st0, 'd3') > 0 ? 'xbh' : delta(s, cur.st0, 'rbi') > 0 ? 'hit_rbi' : 'hit';
      // v10 안타가 아니어도 경기를 끝낸 타점(끝내기 밀어내기·희생플라이·땅볼 타점)은 적시타와 같은 반응. 병살 타점·실책(타점 없음)은 제외
      if (wo && delta(s, cur.st0, 'rbi') > 0 && !(g && g.outs - outsAtContact >= 2)) return 'hit_rbi';
      if (delta(s, cur.st0, 'bb') + delta(s, cur.st0, 'hbp') > 0) return 'walk';
      if (g && g.outs - outsAtContact >= 2) return 'gidp';
      if (delta(s, cur.st0, 'sf') + delta(s, cur.st0, 'sh') + delta(s, cur.st0, 'rbi') > 0) return 'sac';   // 희생플라이·희생번트·스퀴즈, 타점 난 범타는 희생타(병살 타점만 제외)
      if (g && (g.eo || 0) > cur.eo0 && g.outs === outsAtContact) return H.tot(cur.mine) > cur.our0 ? 'sac' : 'none';   // v10 실책 출루: 점수 안 나면 변화 없음   // 희생플라이·희생번트·스퀴즈, 타점 난 범타는 희생타(병살 타점만 제외)
      return 'out';
    }
    function innNow() {
      var st = (cur.me && cur.me.st) || {}, st0 = cur.st0 || {};
      return { outs: delta(st, st0, 'outs'), h: delta(st, st0, 'h'), bb: delta(st, st0, 'bb'), hbp: delta(st, st0, 'hbp') };
    }
    function errNow() { var g = H.getG(); return !!cur.err || !!(g && (g.eo || 0) > cur.eo0); }
    function outcomeP() {
      var runs = H.tot(cur.opp) - cur.runs0;
      if (cur.pre) return startOutcome(cur, innNow(), runs, errNow());
      var untilLead = untilLeadOf(cur.type, cur.loaded);
      if (!untilLead) {
        if (cur.loaded && cur.slam) return 'grand_slam';
        return runs === 0 ? 'escape' : runs === 1 ? 'one_run' : 'run';
      }
      return runs >= cur.lead ? 'blown' : 'save';
    }
    // 사용자가(또는 본게임 작전 AI가) 내 선수를 교체했는지: 타자는 타순에서 빠졌는지, 투수는 마운드를 넘겼는지
    function replaced() {
      var g = H.getG();
      if (!cur || cur.done || !g || !cur.mine) return false;
      return cur.side === 'B' ? (cur.mine.lineup || []).indexOf(cur.me) < 0 : cur.mine.pitcher !== cur.me;
    }
    // 교체되면 그 자리에서 이벤트를 끝내고 그때까지 낸 결과로 반응한다. 아무 결과도 없으면 'sub'(변화 없음)
    function subOutcome() {
      var st = (cur.me && cur.me.st) || {}, st0 = cur.st0 || {};
      if (cur.side === 'B') return delta(st, st0, 'pa') > 0 ? outcomeB() : 'sub';
      var outs = delta(st, st0, 'outs'), faced = outs + delta(st, st0, 'h') + delta(st, st0, 'bb') + delta(st, st0, 'hbp');
      var runs = H.tot(cur.opp) - cur.runs0;
      var untilLead = untilLeadOf(cur.type, cur.loaded);
      if (cur.pre && untilLead) return runs >= cur.lead ? 'blown' : faced ? 'pulled' : 'sub';   // 완투 도전 중 교체
      if (untilLead) return runs >= cur.lead ? 'blown' : outs >= 1 ? 'save' : 'sub';   // 리드를 지키고 아웃을 잡았으면 지킨 것으로
      if (!faced || (runs <= 0 && !outs)) return 'sub';
      return outcomeP();
    }
    function conclude(k) {
      if (!cur || cur.done) return;
      cur.done = true; cur.result = k;
      try { cur.line = momentLine(cur, k, H.tot(cur.opp)); } catch (e) { cur.line = null; }   // 기록 계산 실패는 결과 반영을 막지 않는다
      if (cur.pinch && cur.me) cur.me.pinchPA = false;   // 다음 타석 대신 커리어 결과로 돌아가는 경우에도 특성을 해제
      var g = H.getG();
      if (g && cur.ev && cur.ev.quickTitle) {
        cur.line = cur.line || {};
        cur.line.titleScore = { us: H.tot(cur.mine), them: H.tot(cur.opp) };
      }
      if (g) g.halt = true;
      var played = cur, delay = played.type === 'baserun' && H.runnerDelay ? H.runnerDelay() : 1800;
      H.later(function () { if (cur === played) finish(k); }, delay);   // 결과 장면을 잠깐 보여 준 뒤 돌아간다
    }
    function finish(k) {
      if (!cur) return;
      var c = cur; cur = null;
      if (c.pinch && c.me) c.me.pinchPA = false;   // 타석 도중 취소
      tearing = true;
      try {
        if (c.bar && c.bar.parentNode) c.bar.parentNode.removeChild(c.bar);
        if (H.clearBars) H.clearBars();
        var g = H.getG(); if (g) { delete g.careerBackdrop; delete g.careerBaseRunning; if(H.carReward)H.carReward(g,null); g.over = true; g.halt = true; }
        if (c.type !== 'cycle') H.clearLive();
        H.looks(c.look, false);
        H.setMode(c.prevMode);
        H.showStart();
      } catch (e) { /* 화면 정리 실패는 결과 반영을 막지 않는다 */ }
      tearing = false;
      H.showCareer(true);
      c.onDone(k == null ? undefined : validOutcome(c.ev, k), k == null ? null : c.line || null);
    }
    function hook() {
      if (hooked) return;
      hooked = true;
      // 도루사 등 타격 이전의 주루 결과는 타자의 병살·타점으로 계산하지 않는다.
      H.hook('applyHit', function (orig) {
        return function () {
          if (cur && !cur.done && cur.side === 'B') {
            cur.bipOuts0 = H.getG().outs;
            cur.our0 = H.tot(cur.mine);
          }
          return orig.apply(this, arguments);
        };
      });
      H.hook('applyGroundPlay', function (orig) {
        return function (h) {
          if (cur && !cur.done && cur.side === 'B' && h && h.force && h.force.result && !h.te) {
            cur.ground = h.force.result;
            cur.groundChase = !!h.force.n9GroundChase;
          }
          return orig.apply(this, arguments);
        };
      });
      H.hook('applyRetouch', function (orig) {
        return function (h) {
          if (cur && !cur.done && cur.side === 'B') cur.retouch = h && h.n9Retouch;
          return orig.apply(this, arguments);
        };
      });
      H.hook('applyBunt', function (orig) {
        return function (h) {
          if (cur && !cur.done && cur.side === 'B') cur.bunt = h && h.force && h.force.result;
          return orig.apply(this, arguments);
        };
      });
      H.hook('finishPitch', function (orig) {
        return function (txt, cls, paEnd) {
          if (cur && !cur.done && cur.side === 'B' && paEnd) {
            var label = String(txt || '').replace(/!+$/, '');
            cur.hitLabel = /^(?:끝내기 )?(?:안타|내야안타|번트 안타|스퀴즈 번트 안타|2루타|3루타|솔로 홈런|투런 홈런|쓰리런 홈런|그랜드슬램|그라운드 홈런)$/.test(label) ? label : null;
          }
          var result = orig.apply(this, arguments);
          if (cur && !cur.done && cur.type === 'baserun') conclude(outcomeB());
          return result;
        };
      });
      H.hook('nextBatter', function (orig) {
        return function () {
          if (!cur || cur.done) return orig.apply(this, arguments);
          if (cur.type === 'cycle' && cur.side === 'B') return cycleNext(orig, arguments, this);
          if (cur.side === 'B') { conclude(outcomeB()); return; }
          var r = orig.apply(this, arguments), now = H.tot(cur.opp);
          if (now - cur.last >= 4) cur.slam = true;
          cur.last = now;
          var gg = H.getG(); if (gg && (gg.eo || 0) > cur.eo0) cur.err = true;   // 실책 출루가 있으면 퍼펙트가 아니다
          var untilLead = untilLeadOf(cur.type, cur.loaded);
          if (untilLead && now - cur.runs0 >= cur.lead) conclude('blown');
          return r;
        };
      });
      H.hook('subDo', function (orig) {
        return function () {
          var r = orig.apply(this, arguments);
          if (r && cur && !cur.done && replaced()) conclude(subOutcome());
          return r;
        };
      });
      H.hook('endHalf', function (orig) {
        return function () { if (!cur) return orig.apply(this, arguments); if (!cur.done) conclude(cur.side === 'B' ? outcomeB() : outcomeP()); };
      });
      H.hook('endGame', function (orig) {
        return function () { if (!cur) return orig.apply(this, arguments); if (!cur.done) conclude(cur.side === 'B' ? outcomeB() : outcomeP()); };
      });
      H.hook('showStart', function (orig) {
        return function () { if (cur && !tearing) { finish(null); return; } return orig.apply(this, arguments); };
      });
    }

    function launch(opts) {
      var state = opts.state, ev = opts.event, lv = opts.live, T = opts.tuning, m = (ev && ev.moment) || {};
      var rand = typeof o.historyRng === 'function' ? o.historyRng(state,ev).next : defaultRand;
      var side = lv.side === 'P' ? 'P' : 'B', p = state.player, hs = state.stage === 'hs';
      // New domestic careers get the same immutable season selection as their simulation.
      // High school, overseas and saves without a calendar retain their existing entry point.
      var seasonClubs = null;
      try { if (!hs && !p.abroad && typeof o.seasonClubs === 'function') seasonClubs = o.seasonClubs(state); }
      catch (e) { return noSeasonRoster(); }
      var calendar = seasonClubs != null, selected = calendar ? seasonClubs : clubs;
      if (!Array.isArray(selected)) return noSeasonRoster();
      var teamId = hs ? null : p.abroad ? (p.abroad.team || null) : p.teamId, mine = clubOf(teamId, selected);
      var fixture = !hs && typeof o.fixtureOf === 'function' ? o.fixtureOf(state) : null;
      var isAway = !!fixture && fixture.away === teamId;
      var myShort = keyOf(mine), rival = null;
      if (myShort) {
        var fixed = fixture ? fixture.opponent : typeof o.oppOf === 'function' ? o.oppOf(state) : null;
        rival = fixed ? clubOf(fixed, selected) : null;
        if (rival && calendar && (rival.id === teamId || (rival.lg || null) !== (mine.lg || null))) return noSeasonRoster();
        if (!keyOf(rival)) {
          if (fixed && calendar) return noSeasonRoster();
          var others = selected.filter(function (c) { return c && c.id !== teamId && (c.lg || null) === (mine.lg || null) && keyOf(c); });
          rival = others.length ? others[Math.floor(rand() * others.length)] : null;
        }
      }
      var oppShort = keyOf(rival), myR, opR, names;
      if (calendar) {
        if (!myShort || !oppShort || typeof o.seasonRoster !== 'function') return noSeasonRoster();
        try {
          myR = o.seasonRoster(state, mine.id);
          opR = o.seasonRoster(state, rival.id);
        } catch (e) { return noSeasonRoster(); }
        if (!okSeasonRoster(myR) || !okSeasonRoster(opR)) return noSeasonRoster();
      } else {
        myR = myShort ? H.roster(myShort) : null;
        opR = oppShort ? H.roster(oppShort) : null;
        if (!okRoster(myR)) myR = H.gen(11 + Math.floor(rand() * 900));
        if (!okRoster(opR)) opR = H.gen(13 + Math.floor(rand() * 900));
      }
      names = hs ? ['내 학교','상대 학교'] : [mine && mine.name || myShort || '소속 구단', rival && rival.name || oppShort || '상대 구단'];
      myR = copyRoster(myR); opR = copyRoster(opR);
      var meRow = rowOf(state, side, T, o.extra), slot = Math.floor(rand() * 9);
      if(!hs&&typeof o.decorateSeasonCards==='function'){
        try{o.decorateSeasonCards(state,teamId,myR,rival&&rival.id,opR,meRow,side);}
        catch(e){ /* Missing season data must not prevent gameplay or reuse real-world card records. */ }
      }
      var wantsHistory = typeof o.history === 'function';
      var pinch = side === 'B' && m.type === 'pinch_hit' && !ev.asStarter;
      var relief = side === 'P' && !lv.pre;
      if (side === 'B') {
        if (wantsHistory && pinch) myR.bench.unshift(meRow);
        else {
          if (calendar) {
            var positionSlot = myR.lineup.findIndex(function (row) { return row.pos === meRow.pos; });
            if (positionSlot >= 0) slot = positionSlot;
          }
          myR.lineup[slot] = meRow;
        }
      } else if (wantsHistory && relief) {
        myR.pitchers = myR.pitchers.filter(function (x) { return x.name !== meRow.name; }).concat([meRow]);
      } else myR.pitchers = [meRow].concat(myR.pitchers.filter(function (x) { return x.name !== meRow.name; }));
      var myParkId = myShort ? homePark(mine, p, parkIds, pool) : null;
      var parkId = isAway ? homePark(clubOf(fixture.home, selected), p, parkIds, []) : myParkId;
      var look = o.lookRow ? o.lookRow(p.name, names[0], p.look) : null;

      var c = { side: side, type: lv.type || m.type || null, lead: Math.max(1, lv.lead || 1), ev: ev, onDone: opts.onDone, prevMode: H.getMode(), look: look, done: false, slam: false };
      if (c.type === 'cycle') {
        c.cyclePre = cycleInitial(m);
        m = Object.assign({}, m, { inning: 2 + c.cyclePre.length * 2 });
      }
      c.pinch = side === 'B' && m.type === 'pinch_hit' && c.type === 'pinch_hit' && !ev.asStarter;
      if (side === 'P' && lv.pre && typeof lv.pre === 'object') { c.pre = lv.pre; c.lead = typeof lv.lead === 'number' ? lv.lead : c.lead; }   // 선발 상황: 앞 이닝 기록(엔진이 만든 값)
      var bases = typeof lv.bases === 'function' ? lv.bases() : [false, false, false];
      c.loaded = bases[0] && bases[1] && bases[2];
      hook();
      H.setMode('game');
      H.looks(look, true, isAway);
      var draft = { names: names, rosters: [myR, opR], game: { first: isAway ? 0 : 1, innings: 9, park: parkId || undefined }, synchronized: true };
      var ok = false;
      try { H.closeModal(); ok = H.startGame(draft, lv.post === true && !hs, c.type === 'cycle'); } catch (e) { ok = false; }
      var g = H.getG();
      if (!ok || !g) { H.looks(look, false); H.setMode(c.prevMode); return false; }

      if (o.extra && typeof o.extra.backdrop === 'function') g.careerBackdrop=o.extra.backdrop(state,parkId,myParkId);

      // 상황 맞추기: 내 팀은 항상 A팀. 홈·원정에 맞게 초·말과 공격·수비를 맞춘다. 점수판은 접전 안에서 매번 다르게 만든다.
      var sb = board(rand, { side: side, isAway: isAway, m: m, lead: c.lead, untilLead: untilLeadOf(c.type, c.loaded), pre: c.pre || null, cycleHomeRun: !!(c.cyclePre && c.cyclePre.indexOf('HR') >= 0) });
      var inning = sb.inning, half = sb.half;
      g.inning = inning; g.half = half; g.outs = Math.max(0, Math.min(2, lv.outs || 0)); g.balls = 0; g.strikes = 0;
      c.mine = isAway ? g.away : g.home;
      c.opp = isAway ? g.home : g.away;
      var bt = side === 'B' ? c.mine : c.opp, ft = side === 'B' ? c.opp : c.mine;
      var running = c.type === 'baserun' && side === 'B';
      var incoming = wantsHistory && relief && c.mine.bullpen.find(function (p) { return p.careerLock; });
      var history = wantsHistory && o.history({
        state: state, event: ev, park: parkId, teams: [g.away,g.home], inning: inning, half: half, mine: isAway ? 0 : 1,
        side: side, pinch: pinch, running: running, outs: g.outs, bases: bases,
        actorId: !pinch && side === 'B' ? bt.lineup[slot].id : null,
        incomingId: incoming ? incoming.id : null, keepStarter: !!c.pre,
        bid: m.bid || null, cyclePre: c.cyclePre || [],
        targetBoard: [sb.away,sb.home],
        scoreDiff: typeof m.scoreDiff === 'number' ? m.scoreDiff : side === 'P' && (c.pre || untilLeadOf(c.type,c.loaded)) ? H.tot(isAway ? {ls:sb.away} : {ls:sb.home}) - H.tot(isAway ? {ls:sb.home} : {ls:sb.away}) : null
      });
      if (history && c.cyclePre && !history.cycleReady) history = null;
      if (history) applyHistory(g, history, half);
      else {
        g.away.ls = sb.away; g.home.ls = sb.home; g.away.hits = sb.hits[0]; g.home.hits = sb.hits[1];
        if (c.cyclePre) c.mine.hits = Math.max(c.mine.hits || 0, c.cyclePre.length);
        bt.idx = side === 'B' ? (running ? (slot + 1) % bt.lineup.length : slot) : Math.floor(rand() * 9);
        var n = bt.lineup.length;
        g.bases = [0,1,2].map(function (k) { return bases[k] ? { b:bt.lineup[(bt.idx-3+k+n*2)%n], p:ft.pitcher } : null; });
      }
      if (pinch && wantsHistory) {
        var atBench = bt.bench.findIndex(function (b) { return b.careerLock; });
        if (atBench >= 0) {
          var hitter = bt.lineup[bt.idx];
          bt.used = (bt.used || []).concat(hitter);
          bt.lineup[bt.idx] = bt.bench.splice(atBench,1)[0];
          bt.lineup[bt.idx].appeared = true;
        }
      }
      if (incoming) {
        var previous = c.mine.pitcher;
        c.mine.pitcher = incoming;
        c.mine.bullpen = c.mine.bullpen.filter(function (p) { return p !== incoming; });
        c.mine.pitchLog.push(incoming);
        c.mine.used.push(previous);
        incoming.entryLead = H.tot(c.mine) - H.tot(c.opp);
        incoming.blown = false;
      }
      var batter = bt.lineup[bt.idx];
      if (running) {
        c.me = bt.lineup.find(function (b) { return b.careerLock; }) || bt.lineup[slot];
        g.careerBaseRunning = true;
        var preP = g.bases[0] && g.bases[0].p || ft.pitcher;
        g.bases = [{ b:c.me, p:preP, lead:0 }, null, null];
      } else c.me = side === 'B' ? batter : c.mine.pitcher;
      try { batter.curHand = H.decideHand(batter); } catch (e) { }
      if (c.pinch && batter) { batter.pinchPA = true; batter.entryInning = g.inning; }
      if (history && c.pre && c.me && c.me.st) {
        var ps = c.me.st;
        c.pre = { outs:n0(ps.outs), h:n0(ps.h), hr:n0(ps.hr), so:n0(ps.k), bb:Math.max(0,n0(ps.bb)-n0(ps.hbp)), hbp:n0(ps.hbp),
          r:n0(ps.r), er:n0(ps.er), pc:n0(c.me.pc), tbf:n0(ps.outs)+n0(ps.h)+n0(ps.bb) };
        c.lead = H.tot(c.mine) - H.tot(c.opp);
        if(c.type==='complete')c.lead=Math.max(1,c.lead);
      }
      // 홈런존(챔필 스포츠카, 외야 넓은 구장 그랜드투어러) 홈런: 받은 차 id를 돌려준다
      if(side==='B'&&!running&&H.carReward&&opts.onCarPrize&&!(ev&&ev.practice))H.carReward(g,function(b,at){
        if(cur!==c||c.done||b!==c.me)return false;
        var got=opts.onCarPrize(at);
        if(!got)return false;
        g.careerBackdrop=o.extra.backdrop(state,at||'gwangju',myParkId);return got;
      });
      c.eo0 = g.eo || 0; c.our0 = H.tot(c.mine); c.outs0 = g.outs; c.runs0 = H.tot(c.opp); c.last = c.runs0;
      // 기록 출발점: 내 선수 기록·투구 수, 들어설 때 리드·주자 수, 이미 나가 있던 주자의 득점 수
      c.st0 = snap(c.me && c.me.st); c.pc0 = c.me ? c.me.pc : 0; c.inning = inning;
      c.lead0 = c.our0 - c.runs0; c.on0 = g.bases.filter(Boolean).length;
      // Native score() already charges restored runners to their original pitcher.
      // Only subtract a fallback placeholder if the current pitcher can be charged.
      c.inh = side === 'P' && !c.pre ? g.bases.filter(function (e) { return e && (!history || e.p === c.me); }).map(function (e) { return { b: e.b, r0: n0(e.b && e.b.st && e.b.st.r) }; }) : [];
      H.refresh();
      c.bar = H.bar(c.cyclePre ? cycleHeader(c.cyclePre.length, cycleTypes({}, {}, c.cyclePre)) : ev ? ev.title : '선수키우기', function () {
        if (cur !== c || c.done) return;
        if (cur.type === 'cycle' && cycleProgress().played) { conclude(outcomeB()); return; }
        cur.done = true; finish(null);
      });
      cur = c;
      H.showCareer(false);
      return true;
    }

    function mount(box, opts) {
      var doc = opts.doc;
      var fallback = function () { if (opts.event && opts.event.moment && ['baserun', 'cycle'].indexOf(opts.event.moment.type) >= 0) return opts.onDone(undefined); if (o.base) o.base.mount(box, opts); else opts.onDone(undefined); };
      // 화면 재렌더·회전·앱 복귀 중 같은 이벤트를 다시 마운트해도 경기와 완료 핸들러는 그대로 둔다.
      if (cur) {
        if (H.clearBars) H.clearBars(cur.bar);
        H.showCareer(false);
        return;
      }
      if (!H || !H.ready() || !opts.state || !opts.live) return fallback();
      var card = doc.createElement('p'); card.className = 'muted'; card.textContent = '본게임 경기 화면에서 진행 중이에요.';
      box.appendChild(card);
      seasonRosterUnavailable = false;
      if (!launch(opts)) {
        while (box.firstChild) box.removeChild(box.firstChild);
        if (seasonRosterUnavailable) {
          var notice = doc.createElement('p'); notice.className = 'muted';
          notice.textContent = '이 시즌 명단을 불러올 수 없어 직접 경기를 열지 못했어요.';
          box.appendChild(notice);
        }
        fallback();
      }
    }

    return { mount: mount, active: function () { return !!cur; }, finish: finish };
  }

  return { create: create, board: board, rowOf: rowOf, momentLine: momentLine, homePark: homePark, startOutcome: startOutcome };
});
