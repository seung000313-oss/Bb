/* 선수 키우기 경기 엔진 연결 (DOM·실명 참조 없음)
   실명판 엔진 함수(타구 판정 bipJudge·기록 계산 bVals/pVals/lgOf)는 이 파일에 복사하지 않는다.
   빌드 때 tools/alias_engine.py가 index.html에서 꺼내 real 객체로 넘긴다.
   이 파일은 그 함수에 투구·스윙·주자 진루·경기 진행을 이어 붙인다.
   투구·스윙 식은 실명판 컴퓨터 투구(aimSD)·컴퓨터 타격(aiPlan)·스윙 판정(doSwing)을 따랐다.
   특성(고유 기술 이름) 처리는 하지 않는다. 키우기 선수 기술은 어댑터가 능력치 보정으로 넘긴다.

   만들기: CareerEngine.create({ real, tuning, league })
     real   : { BAL, bipJudge, bVals, pVals, lgOf, enginePark, setLG, LG_KBO }
     tuning : tuning.json (engine 절의 숫자만 쓴다)
     league : alias-league.json (구단·선수 능력치·구장 크기)
   돌려주는 것:
     simGame(home, away, ctx)  내 선수 팀 경기면 한 경기를 끝까지 돌린 결과, 아니면 null(어댑터가 간이 계산)
     playMoment(ctx)           이벤트 상황 하나를 돌려 결과 키(hr·hit·walk·out·gidp / escape·one_run·run·grand_slam / save·blown)
     newSeason()               시즌 누적(리그 환경·내 선수 기록) 초기화
     seasonLine(role)          내 선수 시즌 기록 + wRC+·WAR(타자) / ERA+·WAR(투수)
     exportSeason()/importSeason(obj)  시즌 중간 저장·복원(복원 값은 숫자만 골라 확인) */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CareerEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var has = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function num(v, d) { return typeof v === 'number' && Number.isFinite(v) ? v : d; }

  function emptyBat() { return { g: 0, pa: 0, ab: 0, h: 0, d2: 0, d3: 0, hr: 0, rbi: 0, r: 0, sb: 0, cs: 0, bb: 0, hbp: 0, sf: 0, so: 0, gidp: 0 }; }
  function emptyPit() { return { g: 0, gs: 0, outs: 0, w: 0, l: 0, sv: 0, er: 0, r: 0, so: 0, bb: 0, hbp: 0, h: 0, hr: 0, pc: 0 }; }
  function addInto(dst, src) { Object.keys(src).forEach(function (k) { dst[k] = (dst[k] || 0) + src[k]; }); }

  function create(opts) {
    opts = opts || {};
    var real = opts.real, tuning = opts.tuning, league = opts.league;
    if (!real || typeof real.bipJudge !== 'function' || !real.BAL) throw new TypeError('engine: real');
    if (!tuning || !tuning.engine) throw new TypeError('engine: tuning.engine');
    if (!league || !Array.isArray(league.clubs)) throw new TypeError('engine: league');
    var E = tuning.engine, BAL = real.BAL, defSpeed = num(tuning.adapter && tuning.adapter.defaultSpeed, 50);

    var parkById = Object.create(null), rosterById = Object.create(null);
    league.clubs.forEach(function (c) { parkById[c.id] = c.park || null; rosterById[c.id] = []; });
    league.players.forEach(function (p) { if (has(rosterById, p.club)) rosterById[p.club].push(p); });

    function batVal(p) { return num(p.contact, 40) * 0.45 + num(p.power, 40) * 0.4 + num(p.speed, defSpeed) * 0.15; }
    function pitVal(p) { return num(p.control, 40) * 0.5 + num(p.stuff, 40) * 0.5; }
    function byDesc(fn) { return function (a, b) { return fn(b) - fn(a); }; }

    // 구단 기본 라인업·투수진(같은 구단은 매번 같은 구성)
    var staff = Object.create(null);
    league.clubs.forEach(function (c) {
      var r = rosterById[c.id];
      var bats = r.filter(function (p) { return !p.isP; }).sort(byDesc(batVal)).slice(0, E.lineup);
      var sp = r.filter(function (p) { return p.isP && p.role === 'SP'; }).sort(byDesc(pitVal)).slice(0, E.rotation);
      var rp = r.filter(function (p) { return p.isP && p.role !== 'SP'; }).sort(byDesc(pitVal)).slice(0, E.bullpen);
      if (!sp.length) sp = r.filter(function (p) { return p.isP; }).slice(0, E.rotation);
      if (!rp.length) rp = sp.slice();
      staff[c.id] = { bats: bats, sp: sp, rp: rp };
    });

    function batterOf(p, me) {
      return { id: p.id, me: !!me, contact: num(p.contact, 40), power: num(p.power, 40), speed: num(p.speed, defSpeed) };
    }
    function pitcherOf(p, me) {
      return { id: p.id, me: !!me, control: num(p.control, 40), stuff: num(p.stuff, 40), velo: clamp(num(p.velo, 140), 110, 170), pc: 0 };
    }

    // ---- 한 타석 ----
    function gauss(rng) { return rng.normal(0, 1); }
    function inZone(x, y) { return Math.abs(x) <= E.zoneX && y >= E.zoneLow && y <= E.zoneHigh; }
    function nearZone(x, y) { return Math.abs(x) <= 0.38 && y >= 0.29 && y <= 1.21; }

    function plateAppearance(rng, bat, pit) {
      var balls = 0, strikes = 0;
      var c = clamp(bat.contact, 1, 120), S = clamp(pit.stuff, 1, 120);
      var K = Object.assign({}, BAL, { pv: pit.velo, carry: 1, spK: (bat.speed - 55) / 45, ifQ: {}, gcCF: 0, gcLF: 0, gcRF: 0 });
      var hbpP = E.hbpBase + Math.max(0, 70 - pit.control) * E.hbpPerCtl;
      if (rng.chance(hbpP)) { pit.pc += 1 + rng.int(0, 3); return { res: 'HBP' }; }
      for (var n = 0; n < 20; n++) {
        pit.pc++;
        var fat = Math.max(0, pit.pc - E.fatigueFrom) / 100;
        var zoneAim = clamp(E.zoneAim + E.zoneAimBall * balls - E.zoneAimStrike * strikes, 0.2, 0.95);
        var ax, ay;
        if (rng.chance(zoneAim)) { ax = (rng.next() * 2 - 1) * E.zoneX * 0.85; ay = E.zoneLow + rng.next() * (E.zoneHigh - E.zoneLow); }
        else {
          var side = rng.chance(0.5) ? 1 : -1;
          ax = side * (E.zoneX + rng.next() * 0.16); ay = 0.3 + rng.next() * 0.95;
        }
        var sd = 0.03 + Math.max(0, 100 - pit.control) * 0.0021 + fat * 0.05;
        var tx = ax + gauss(rng) * sd, ty = ay + gauss(rng) * sd;
        var zone = inZone(tx, ty), near = nearZone(tx, ty);
        var breaking = rng.chance(E.breakingShare);
        var velo = breaking ? pit.velo - 12 : pit.velo - fat * 3;
        var three = balls >= 3 && strikes < 2;
        var ps = zone ? (0.8 + 0.08 * strikes - (three ? 0.22 : 0) - (balls === 0 && strikes === 0 ? 0.05 : 0))
          : near ? (0.34 + 0.16 * strikes - c * 0.001) : 0.08;
        if (!rng.chance(clamp(ps, 0, 0.97))) {
          if (zone) { strikes++; if (strikes >= 3) return { res: 'K', looking: true }; }
          else { balls++; if (balls >= 4) return { res: 'BB' }; }
          continue;
        }
        var w = BAL.win * (0.10 + c * 0.0012) * Math.max(0.2, 1.1 - S * 0.002);
        var sdT = w * (E.aiSd + (S - c) * E.aiSdK) * (1 + (velo - 140) * 0.006);
        var dt = gauss(rng) * sdT, ad = Math.abs(dt), wF = w * BAL.wF;
        if (dt <= 0.2 && ad < w && (zone || (near && rng.chance(0.7)))) {
          var q = 1 - ad / w;
          if (!zone) q *= 0.7;
          if (rng.chance(0.05 - q * 0.08)) { if (strikes < 2) strikes++; continue; }
          var h = real.bipJudge(q, num(bat.power, 40) / 100, c / 100, S / 100, K, function () { return rng.next(); }, function () { return gauss(rng); });
          return { res: h.res, how: h.how, type: h.type };
        }
        if (dt <= 0.2 && ad < wF && near) {
          var x = (ad - w) / (wF - w);
          var pf = clamp(BAL.fcB - BAL.fcX * x + (c - 60) * BAL.fcC - (S - 60) * BAL.fcS - (breaking ? BAL.fcBrk : 0), 0.05, 0.95);
          if (rng.chance(pf)) { if (strikes < 2) strikes++; continue; }
        }
        strikes++;
        if (strikes >= 3) return { res: 'K' };
      }
      return { res: 'OUT', how: 'GO', type: 'gb' };
    }

    // ---- 주자 진루 (밸런스 숫자는 tuning.engine.run) ----
    function advance(rng, st, ev, batter) {
      var R = E.run, B = st.bases, runs = [], outs = 0, dp = false, sf = false;
      var spd = function (r) { return r ? (r.speed - 55) / 45 : 0; };
      function score(r) { if (r) runs.push(r); }
      var res = ev.res;
      if (res === 'BB' || res === 'HBP') {
        if (B[0]) { if (B[1]) { if (B[2]) score(B[2]); B[2] = B[1]; } B[1] = B[0]; }
        B[0] = batter;
      } else if (res === 'HR') {
        score(B[2]); score(B[1]); score(B[0]); score(batter); B[0] = B[1] = B[2] = null;
      } else if (res === '3B') {
        score(B[2]); score(B[1]); score(B[0]); B[0] = B[1] = null; B[2] = batter;
      } else if (res === '2B') {
        score(B[2]); score(B[1]); var r1 = B[0]; B[0] = B[1] = B[2] = null;
        if (r1) { if (rng.chance(clamp(R.firstHomeOn2B + spd(r1) * R.speedK, 0.05, 0.95))) score(r1); else B[2] = r1; }
        B[1] = batter;
      } else if (res === '1B') {
        score(B[2]); var a2 = B[1], a1 = B[0]; B[0] = B[1] = B[2] = null;
        if (a2) { if (rng.chance(clamp(R.secondHomeOn1B + spd(a2) * R.speedK, 0.05, 0.95))) score(a2); else B[2] = a2; }
        if (a1) { if (!B[2] && rng.chance(clamp(R.firstThirdOn1B + spd(a1) * R.speedK, 0.02, 0.9))) B[2] = a1; else B[1] = a1; }
        B[0] = batter;
      } else if (res === 'K') {
        outs = 1;
      } else {
        outs = 1;
        var ground = ev.type === 'gb' || ev.how === 'GO' || ev.how === 'GB';
        if (ground) {
          if (B[0] && st.outs < 2 && rng.chance(clamp(R.dp - spd(batter) * R.speedK, 0.05, 0.9))) {
            dp = true; outs = 2; B[0] = null;
            if (st.outs === 0) { if (B[2]) score(B[2]); B[2] = B[1]; B[1] = null; }
          } else if (st.outs < 2) {
            if (B[2] && rng.chance(R.thirdHomeOnGround)) { score(B[2]); B[2] = null; }
            if (B[1] && !B[2]) { B[2] = B[1]; B[1] = null; }
            if (B[0] && !B[1]) { B[1] = B[0]; B[0] = null; }
          }
        } else if (ev.how !== 'IF' && st.outs < 2) {
          if (B[2] && rng.chance(clamp(R.sacFly + spd(B[2]) * R.speedK, 0.05, 0.95))) { score(B[2]); B[2] = null; sf = true; }
          if (B[1] && !B[2] && rng.chance(R.tagSecond)) { B[2] = B[1]; B[1] = null; }
        }
      }
      return { runs: runs, outs: outs, dp: dp, sf: sf };
    }

    // ---- 기록 ----
    var season = null;
    function newSeason() {
      season = { env: { bat: emptyBat(), pit: emptyPit() }, meBat: emptyBat(), mePit: emptyPit() };
    }
    newSeason();

    function recBat(line, ev, adv) {
      line.pa++;
      if (ev.res === 'BB') line.bb++;
      else if (ev.res === 'HBP') line.hbp++;
      else if (adv.sf) line.sf++;
      else {
        line.ab++;
        if (ev.res === 'K') line.so++;
        if (ev.res === '1B' || ev.res === '2B' || ev.res === '3B' || ev.res === 'HR') line.h++;
        if (ev.res === '2B') line.d2++;
        if (ev.res === '3B') line.d3++;
        if (ev.res === 'HR') line.hr++;
      }
      if (adv.dp) line.gidp++;
      line.rbi += adv.dp ? 0 : adv.runs.length;
    }
    function recPit(line, ev, adv) {
      line.outs += adv.outs; line.r += adv.runs.length; line.er += adv.runs.length;
      if (ev.res === 'K') line.so++;
      if (ev.res === 'BB') line.bb++;
      if (ev.res === 'HBP') line.hbp++;
      if (ev.res === '1B' || ev.res === '2B' || ev.res === '3B' || ev.res === 'HR') line.h++;
      if (ev.res === 'HR') line.hr++;
    }

    // ---- 한 이닝 절반 ----
    function halfInning(rng, g, side, opts) {
      opts = opts || {};
      var off = g.teams[side], def = g.teams[1 - side];
      var st = { outs: opts.outs || 0, bases: (opts.bases || [null, null, null]).slice() };
      var runs = 0, guard = 0, events = [];
      while (st.outs < 3 && guard++ < 40) {
        if (opts.walkoffNeed != null && runs >= opts.walkoffNeed) break;
        maybeChangePitcher(rng, g, def, opts);
        var pit = def.pitcher, bat = off.lineup[off.idx % off.lineup.length];
        off.idx++;
        stealTry(rng, st, off, def, g);
        if (st.outs >= 3) break;
        var ev = plateAppearance(rng, bat, pit);
        var adv = advance(rng, st, ev, bat);
        st.outs += adv.outs;
        runs += adv.runs.length;
        events.push({ res: ev.res, dp: adv.dp, runs: adv.runs.length });
        var bl = g.lines[bat.id] || (g.lines[bat.id] = emptyBat());
        recBat(bl, ev, adv);
        adv.runs.forEach(function (r) { var rl = g.lines[r.id] || (g.lines[r.id] = emptyBat()); rl.r++; });
        var pl = g.plines[pit.id] || (g.plines[pit.id] = emptyPit());
        recPit(pl, ev, adv);
        def.allowed += adv.runs.length;
        if (pit === def.starter) def.starterRuns += adv.runs.length;
      }
      return { runs: runs, events: events, outs: st.outs };
    }

    function stealTry(rng, st, off, def, g) {
      var B = st.bases, r = B[0];
      if (!r || B[1] || st.outs >= 2 || r.speed < E.steal.minSpeed) return;
      if (!rng.chance((r.speed - E.steal.minSpeed) * E.steal.tryPer)) return;
      var rl = g.lines[r.id] || (g.lines[r.id] = emptyBat());
      if (rng.chance(clamp(E.steal.base + (r.speed - E.steal.minSpeed) * E.steal.per, 0.3, 0.95))) { rl.sb++; B[1] = r; B[0] = null; }
      else { rl.cs++; B[0] = null; st.outs++; var pl = g.plines[def.pitcher.id] || (g.plines[def.pitcher.id] = emptyPit()); pl.outs++; }
    }

    function maybeChangePitcher(rng, g, def, opts) {
      if (opts.noChange) return;
      var p = def.pitcher;
      if (p === def.starter) {
        var tired = p.pc >= E.starterPitches + (p.me ? E.mePitchBonus : 0);
        var shelled = def.starterRuns >= E.starterHook;
        if ((tired || shelled) && def.pen.length) { def.pitcher = def.pen.shift(); def.pitcher.pc = 0; }
      } else if (p.pc >= E.relieverPitches && def.pen.length) { def.pitcher = def.pen.shift(); def.pitcher.pc = 0; }
    }

    // ---- 팀 구성 (내 선수 넣기) ----
    function teamFor(id, ctx, gameNo) {
      var s = staff[id], meHere = ctx && ctx.player && ctx.playerTeam === id && ctx.playing;
      var role = meHere ? ctx.player.role : null, mine = meHere ? (ctx.playerStats || ctx.player.stats || {}) : null;
      var lineup = s.bats.map(function (p) { return batterOf(p); });
      if (role === 'B') {
        lineup.sort(function (a, b) { return batVal(b) - batVal(a); });
        lineup.pop();
        var me = batterOf({ id: 'me', contact: mine.contact, power: mine.power, speed: mine.speed }, true);
        var at = 0; while (at < lineup.length && batVal(lineup[at]) > batVal(me)) at++;
        lineup.splice(Math.min(at, E.lineup - 1), 0, me);
      }
      var rot = s.sp[(gameNo || 0) % s.sp.length];
      var starter = role === 'P' ? pitcherOf({ id: 'me', control: mine.control, stuff: mine.stuff, velo: mine.velo }, true) : pitcherOf(rot);
      var pen = s.rp.map(function (p) { return pitcherOf(p); });
      return { id: id, lineup: lineup, idx: 0, starter: starter, pitcher: starter, pen: pen, allowed: 0, starterRuns: 0 };
    }

    // ---- 한 경기 ----
    function playGame(rng, home, away, ctx) {
      real.enginePark(parkById[home]);
      var gameNo = num(ctx && ctx.gameNo, 0);
      var g = { teams: [teamFor(away, ctx, gameNo), teamFor(home, ctx, gameNo + 2)], lines: Object.create(null), plines: Object.create(null) };
      var score = [0, 0], inning = 1, maxInn = E.innings + E.extraInnings;
      for (; inning <= maxInn; inning++) {
        score[0] += halfInning(rng, g, 0).runs;
        if (inning >= E.innings && score[1] > score[0]) break;
        var need = inning >= E.innings ? score[0] - score[1] + 1 : null;
        score[1] += halfInning(rng, g, 1, { walkoffNeed: need }).runs;
        if (inning >= E.innings && score[0] !== score[1]) break;
      }
      var res = { hs: score[1], as: score[0], innings: Math.min(inning, maxInn) };
      if (ctx && ctx.post) return res; // 가을야구 경기는 정규시즌 기록에 넣지 않는다
      // 리그 환경 누적(두 팀 모두 같은 엔진으로 뛴 경기)
      Object.keys(g.lines).forEach(function (k) { addInto(season.env.bat, g.lines[k]); });
      Object.keys(g.plines).forEach(function (k) { addInto(season.env.pit, g.plines[k]); });
      // 내 선수 기록
      if (ctx && ctx.playing) {
        if (g.lines.me) { var bl = g.lines.me; bl.g = 1; addInto(season.meBat, bl); res.me = bl; }
        if (g.plines.me) {
          var pl = g.plines.me, mySide = ctx.playerTeam === home ? 1 : 0, myTeam = g.teams[mySide];
          pl.g = 1; pl.gs = 1;
          var won = score[mySide] > score[1 - mySide], lost = score[mySide] < score[1 - mySide];
          var qual = pl.outs >= E.winOuts;
          if (won && qual) pl.w = 1;
          else if (lost && myTeam.starterRuns > score[mySide]) pl.l = 1;
          pl.pc = myTeam.starter.pc;
          addInto(season.mePit, pl); res.me = pl;
        }
      }
      return res;
    }

    function simGame(home, away, ctx) {
      if (!ctx || !ctx.rng) throw new TypeError('engine: ctx.rng');
      var t = ctx.playerTeam;
      if (!t || (t !== home && t !== away) || !has(staff, home) || !has(staff, away)) return null;
      return playGame(ctx.rng, home, away, ctx);
    }

    // ---- 이벤트 상황 하나 ----
    function opponentOf(ctx) {
      var ids = Object.keys(staff).filter(function (id) { return id !== ctx.playerTeam; });
      return ids[ctx.rng.int(0, ids.length - 1)];
    }
    function playMoment(ctx) {
      var rng = ctx.rng, ev = ctx.event || {}, m = ev.moment || {}, me = ctx.playerStats || (ctx.player && ctx.player.stats) || {};
      var opp = opponentOf(ctx), park = ctx.playerTeam && parkById[ctx.playerTeam];
      real.enginePark(park);
      var outs = Array.isArray(m.outs) ? rng.int(m.outs[0], m.outs[1]) : num(m.outs, 0);
      var dummy = function (sp) { return batterOf({ id: 'r', contact: 50, power: 50, speed: sp }); };
      var loaded = m.bases === 'loaded';
      if (ctx.player && ctx.player.role === 'B') {
        var oppPit = pitcherOf(staff[opp].rp[rng.int(0, staff[opp].rp.length - 1)]);
        var bat = batterOf({ id: 'me', contact: me.contact, power: me.power, speed: me.speed }, true);
        var bases = loaded ? [dummy(50), dummy(50), dummy(50)] : (m.type === 'pinch_hit' ? [null, rng.chance(0.5) ? dummy(55) : null, null] : [null, null, null]);
        if (m.type === 'pinch_hit' && !bases[1]) bases[0] = dummy(50);
        var st = { outs: outs, bases: bases };
        var r = plateAppearance(rng, bat, oppPit);
        var adv = advance(rng, st, r, bat);
        if (r.res === 'HR') return 'hr';
        if (r.res === '1B' || r.res === '2B' || r.res === '3B') return 'hit';
        if (r.res === 'BB' || r.res === 'HBP') return 'walk';
        if (adv.dp) return 'gidp';
        return 'out';
      }
      // 투수: 그 이닝을 끝까지 막는다
      var off = staff[opp], g = {
        teams: [
          { lineup: off.bats.map(function (p) { return batterOf(p); }), idx: rng.int(0, 8), allowed: 0, starterRuns: 0 },
          { pitcher: pitcherOf({ id: 'me', control: me.control, stuff: me.stuff, velo: me.velo }, true), pen: [], allowed: 0, starterRuns: 0 }
        ],
        lines: Object.create(null), plines: Object.create(null)
      };
      g.teams[1].starter = null;
      var startBases = loaded ? [dummy(50), dummy(50), dummy(50)] : [null, null, null];
      var half = halfInning(rng, g, 0, { outs: outs, bases: startBases, noChange: true });
      var runs = half.runs, slam = half.events.some(function (e) { return e.res === 'HR' && e.runs === 4; });
      if (m.type === 'relief' && loaded) {
        if (slam) return 'grand_slam';
        if (runs === 0) return 'escape';
        if (runs === 1) return 'one_run';
        return 'run';
      }
      var lead = Math.max(1, num(m.scoreDiff, 1));
      return runs >= lead ? 'blown' : 'save';
    }

    // ---- 시즌 성적 (기록실 계산 함수 그대로) ----
    function upperBat(l) {
      return { PA: l.pa, AB: l.ab, H: l.h, D2: l.d2, D3: l.d3, HR: l.hr, BB: l.bb, HBP: l.hbp, SF: l.sf, R: l.r, SB: l.sb, CS: l.cs, RBI: l.rbi, SO: l.so };
    }
    function upperPit(l) { return { OUT: l.outs, ER: l.er, R: l.r, H: l.h, BB: l.bb, SO: l.so, HR: l.hr, HBP: l.hbp, W: l.w, L: l.l, SV: l.sv, G: l.g, GS: l.gs }; }
    function finite(v, d) { return typeof v === 'number' && Number.isFinite(v) ? Math.round(v * Math.pow(10, d)) / Math.pow(10, d) : null; }

    function seasonLine(role) {
      var env = { bat: { all: upperBat(season.env.bat) }, pit: { all: upperPit(season.env.pit) } };
      real.setLG(real.lgOf(env));
      if (role === 'B') {
        var b = season.meBat, out = Object.assign({}, b);
        if (b.pa > 0) { var v = real.bVals(upperBat(b)); out.wrcPlus = finite(v.WRCP, 0); out.war = finite(v.WAR, 2); }
        return out;
      }
      var p = season.mePit, o = Object.assign({}, p);
      if (p.outs > 0) { var pv = real.pVals(upperPit(p)); o.eraPlus = finite(pv.ERAP, 0); o.war = finite(pv.WAR, 2); }
      return o;
    }

    function envTotals() { return JSON.parse(JSON.stringify(season.env)); }

    // 시즌 중간 저장·복원. 복원 값은 저장소에서 온 것이므로 숫자 칸만 골라 범위를 확인한다.
    function exportSeason() { return JSON.parse(JSON.stringify(season)); }
    function pickNums(src, tmpl) {
      var out = {};
      Object.keys(tmpl).forEach(function (k) {
        var v = src && Object.prototype.hasOwnProperty.call(src, k) ? src[k] : 0;
        out[k] = typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1e7 ? Math.floor(v) : 0;
      });
      return out;
    }
    function importSeason(obj) {
      var o = obj && typeof obj === 'object' ? obj : {}, env = o.env && typeof o.env === 'object' ? o.env : {};
      season = { env: { bat: pickNums(env.bat, emptyBat()), pit: pickNums(env.pit, emptyPit()) }, meBat: pickNums(o.meBat, emptyBat()), mePit: pickNums(o.mePit, emptyPit()) };
    }

    return { simGame: simGame, playMoment: playMoment, newSeason: newSeason, seasonLine: seasonLine, envTotals: envTotals, exportSeason: exportSeason, importSeason: importSeason, plateAppearance: plateAppearance };
  }

  return { create: create };
});
