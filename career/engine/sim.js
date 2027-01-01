/* 선수 키우기 경기 엔진 연결 (DOM·실명 참조 없음)
   실명판 엔진 함수(타구 판정 bipJudge·기록 계산 bVals/pVals/lgOf)는 이 파일에 복사하지 않는다.
   빌드 때 tools/alias_engine.py가 index.html에서 꺼내 real 객체로 넘긴다.
   이 파일은 그 함수에 투구·스윙·주자 진루·경기 진행을 이어 붙인다.
   투구·스윙 식은 실명판 컴퓨터 투구(aimSD)·컴퓨터 타격(aiPlan)·스윙 판정(doSwing)을 따랐다.
   특성(고유 기술 이름) 처리는 하지 않는다. 키우기 선수 기술은 어댑터가 능력치 보정으로 넘긴다.

   만들기: CareerEngine.create({ real, tuning, league, parkFor? })
     parkFor: 선택. 구장 자료가 없는 구단의 홈구장(구단 id, 내 선수) → 구장 자료 또는 null(실명판 해외 구단)
     real   : { BAL, bipJudge, bVals, pVals, lgOf, enginePark, setLG, LG_KBO }
     tuning : tuning.json (engine·pitches·twoWay 절의 숫자를 쓴다)
     league : alias-league.json (구단·선수 능력치·구장 크기)
   돌려주는 것:
     simGame(home, away, ctx)  내 선수 팀 경기면 한 경기를 끝까지 돌린 결과, 아니면 null(어댑터가 간이 계산)
     playMoment(ctx)           이벤트 상황 하나를 자동으로 돌려 결과 키
     live(ctx)                 이벤트 상황 하나를 공 하나씩 직접 플레이하는 진행 객체(화면 play.js가 쓴다)
     newSeason()               시즌 누적(리그 환경·내 선수 팀별 정규시즌·가을야구) 초기화
     seasonLine()              내 선수 시즌 기록 { bat, pit, pitches, post, parts } (+ wRC+·WAR·ERA+·FIP)
     addMoment(line, opts)     이벤트 상황(직접 플레이·자동 결과)의 기록 한 줄을 시즌 기록에 더한다(opts: post, team, maxG)
     exportSeason()/importSeason(obj)  시즌 중간 저장·복원(복원 값은 숫자만 골라 확인)
   ctx: { rng, player?, playerStats?, playerTeam?, playing?, gameNo?, post?, rest?, hs?, event? }
   내 선수 보직(player.prole)은 tuning.engine.roles의 등판 조건을 따른다(선발 순번, 불펜 이닝·점수 차). */
if (typeof module === 'object' && module.exports && !globalThis.N9CareerStat) require('../core/stat-profile.js');
if (typeof module === 'object' && module.exports && !globalThis.SignatureStatProfile) { require('../../assets/stat-profile.js'); require('../../assets/stat-profile-registry.js'); }
if (typeof module === 'object' && module.exports && !globalThis.N9PitchGrade) { require('../../assets/pitch-grade.js'); require('../../assets/pitch-grade-registry.js'); }
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CareerEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var has = function (o, k) { return o != null && Object.prototype.hasOwnProperty.call(o, k); };
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function num(v, d) { return typeof v === 'number' && Number.isFinite(v) ? v : d; }

  var BAT_KEYS = ['g', 'pa', 'ab', 'h', 'd2', 'd3', 'hr', 'rbi', 'r', 'sb', 'cs', 'bb', 'hbp', 'sf', 'sh', 'so', 'gidp'];
  var PIT_KEYS = ['g', 'gs', 'outs', 'w', 'l', 'sv', 'hld', 'bs', 'svo', 'er', 'r', 'so', 'bb', 'hbp', 'h', 'hr', 'pc', 'tbf', 'cg', 'sho', 'nh', 'pg'];
  function zero(keys) { var o = {}; keys.forEach(function (k) { o[k] = 0; }); return o; }
  function emptyBat() { return zero(BAT_KEYS); }
  function emptyPit() { return zero(PIT_KEYS); }
  function addInto(dst, src) { Object.keys(src).forEach(function (k) { if (typeof src[k] === 'number') dst[k] = (dst[k] || 0) + src[k]; }); }
  function addPitches(dst, src) {
    Object.keys(src || {}).forEach(function (id) {
      var d = dst[id] || (dst[id] = { n: 0, v: 0 });
      d.n += src[id].n; d.v += src[id].v;
    });
  }
  function hashStr(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

  function create(opts) {
    opts = opts || {};
    var real = opts.real, tuning = opts.tuning, league = opts.league;
    if (!real || typeof real.bipJudge !== 'function' || !real.BAL) throw new TypeError('engine: real');
    if (!tuning || !tuning.engine) throw new TypeError('engine: tuning.engine');
    if (!league || !Array.isArray(league.clubs)) throw new TypeError('engine: league');
    var E = tuning.engine, BAL = real.BAL, defSpeed = num(tuning.adapter && tuning.adapter.defaultSpeed, 50);
    var PT = tuning.pitches || { list: [{ id: 'ff', label: '포심', dv: 0 }], firstShare: 1.6, stuffPerLv: 0 };
    var PINFO = Object.create(null);
    PT.list.forEach(function (x) { PINFO[x.id] = x; });

    var parkById = Object.create(null), rosterById = Object.create(null), playerById = Object.create(null);
    league.clubs.forEach(function (c) { parkById[c.id] = c.park || null; rosterById[c.id] = []; });
    // v10 구장이 없는 구단의 홈구장(실명판 해외 구단): opts.parkFor(구단 id, 내 선수) → 구장 자료 또는 null
    function parkOf(id, ctx) {
      if (parkById[id]) return parkById[id];
      if (typeof opts.parkFor !== 'function' || !ctx || !ctx.player) return null;
      try { return opts.parkFor(id, ctx.player) || null; } catch (e) { return null; }
    }
    league.players.forEach(function (p) { if (has(rosterById, p.club)) { rosterById[p.club].push(p); playerById[p.id] = p; } });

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
      var arms = r.filter(function (p) { return p.isP && p.role !== 'SP'; }).sort(byDesc(pitVal));
      staff[c.id] = { bats: bats, sp: sp, rp: rp, arms: arms.length ? arms : rp,
        bench: r.filter(function (p) { return !p.isP; }).sort(byDesc(batVal)).slice(E.lineup, 16),
        // 임시 선발: 6번째 이후 선발 자원. 모자라면 9번째 이후 구원투수를 쓴다.
        spare: r.filter(function (p) { return p.isP && p.role === 'SP' && sp.indexOf(p) < 0; }).sort(byDesc(pitVal)).slice(0, 4) };
      // 임시 선발을 맡는 구원투수는 불펜에서 빼서 두 보직의 이닝이 한 명에게 겹치지 않게 한다.
      if (staff[c.id].spare.length < 4 && arms.length > 8) staff[c.id].spare = staff[c.id].spare.concat(arms.splice(8, 4 - staff[c.id].spare.length));
    });
    // 리그 선수의 부상·2군 공백: 시즌 씨앗과 선수 id로 정해지는 한 번의 결장 기간. 난수 흐름은 건드리지 않는다.
    //  실제 규정타석 타자는 시즌마다 평균 52명, 규정이닝 투수는 20명뿐이라 주전이 전 경기를 뛰면 최다 기록이 부풀려진다.
    var rotOf = Object.create(null), closerOf = Object.create(null);
    Object.keys(staff).forEach(function (id) { staff[id].sp.forEach(function (p, i) { rotOf[p.id] = i; }); if (staff[id].arms[0].role !== 'SP') closerOf[staff[id].arms[0].id] = true; });
    function absent(p, key, gameNo) {
      var A = E.absence; if (!A || key == null) return false;
      // 선발은 순번이 뒤로 갈수록 부상·2군행이 잦고 길다(rotShare·rotLen, 1선발부터)
      var rot = p.isP && A.rotShare ? num(rotOf[p.id], -1) : -1;
      var share = rot >= 0 ? A.rotShare[rot] : closerOf[p.id] ? num(A.closerShare, A.pitShare) : p.isP ? A.pitShare : A.batShare, h = hashStr('out:' + key + ':' + p.id);
      if ((h % 1000) / 1000 >= share) return false;
      var from = hashStr('from:' + key + ':' + p.id) % 130, len = (A.min + hashStr('len:' + key + ':' + p.id) % (A.max - A.min + 1)) * (rot >= 0 ? A.rotLen[rot] : 1);
      return gameNo >= from && gameNo < from + len;
    }
    function fit(list, key, gameNo, need) {
      var ok = list.filter(function (p) { return !absent(p, key, gameNo); });
      return ok.length >= need ? ok : list;
    }
    // 정규시즌 투수 분업: 구원투수를 능력 순으로 마무리·셋업·필승조·추격조·롱릴리프·패전조에 배치한다.
    //  자리를 비운 투수의 보직은 다음 투수가 이어받고, 연투를 피하려고 하루 avail 비율만 대기한다(난수 흐름은 건드리지 않음).
    var PEN = E.pen || { size: 8, avail: 1, reliefOuts: 3, longOuts: 6, order: {} };
    function penFor(box, key, gameNo, starter) {
      if (key == null) return box.rp.map(function (p) { return { p: p, slot: null }; });
      var on = box.arms.filter(function (p) { return p !== starter && !absent(p, key, gameNo); });
      if (on.length < 7) on = box.arms.filter(function (p) { return p !== starter; });   // 명단이 얇은 구단(해외 등)은 결장 없이 나눠 맡아 한 명에게 몰리지 않게
      on = on.slice(0, PEN.size);
      var thin = on.length < PEN.size && on.length > 3;   // 투수가 모자란 구단은 추격조 이하 보직을 날마다 돌려 맡는다
      var pen = on.map(function (p, i) {
        return { p: p, slot: thin && i >= 3 ? 3 + (i - 3 + gameNo) % (on.length - 3) : i === 3 || i === 4 ? 3 + (i - 3 + gameNo) % 2 : i,   // 추격조 둘은 번갈아 먼저 나간다
          tired: hashStr('pen:' + key + ':' + p.id + ':' + gameNo) % 100 >= (i === 0 ? num(PEN.closerAvail, PEN.avail) : i <= 2 ? num(PEN.setupAvail, PEN.avail) : PEN.avail) * 100 };
      });
      // 2군을 오가는 마지막 투수: 가끔 올라와 점수 차가 큰 경기를 맡는다(보직 8)
      [2, 3].forEach(function (k) {
        var up = box.spare[k];
        if (up && up !== starter && !absent(up, key, gameNo) && hashStr('up:' + key + ':' + up.id + ':' + gameNo) % 100 < num(PEN.callUp, 0) * 100) pen.push({ p: up, slot: 8, tired: false });
      });
      return pen;
    }
    // 상황(이닝, 수비 팀 리드)에 맞는 보직 순서
    function penSpot(inning, lead) {
      if (lead >= 1 && lead <= 3) return inning >= E.innings ? 'save' : inning >= 8 ? 'setup' : inning >= 6 ? 'win' : 'long';
      if (inning >= E.innings && lead === 0) return 'tie';
      if (inning <= 5) return 'long';
      return lead >= -3 && lead <= 0 ? 'chase' : 'mop';
    }
    // 대기 투수 중에서 하나를 골라 목록에서 뺀다. 보직이 없는 목록(가을야구·이벤트)은 앞에서부터 쓴다.
    function pickArm(pen, inning, lead) {
      if (!pen.length) return null;
      if (pen[0].slot == null) return pen.shift();
      var order = PEN.order[penSpot(inning, lead)] || [], best = 0, bestAt = Infinity;
      pen.forEach(function (x, i) {
        var at = order.indexOf(x.slot); if (at < 0) at = 50 + x.slot;
        if (x.tired) at += 100;
        if (at < bestAt) { bestAt = at; best = i; }
      });
      return pen.splice(best, 1)[0];
    }
    function closerReady(pen, inning, lead) {
      return inning >= E.innings && lead >= 1 && lead <= 3 && pen.some(function (x) { return x.slot === 0 && !x.tired; });
    }
    // 등판 하나의 아웃 수: 5회 이전에 나온 투수만 길게 던진다.
    function reliefOuts(inning, lead) { return inning <= 5 ? PEN.longOuts : lead != null && Math.abs(lead) > 3 ? num(PEN.mopOuts, PEN.reliefOuts) : PEN.reliefOuts; }
    // 선발 순번별 가감(1선발은 더 길게, 5선발은 짧게)
    function byRot(list, p) { return list && p && rotOf[p.id] != null ? num(list[rotOf[p.id]], 0) : 0; }
    // mineEvery: 내 선수가 선발 순번을 맡는 간격. 그 차례를 뺀 나머지 경기를 팀 선발이 차례로 나눈다(1선발이 한 번도 못 나오던 문제).
    function starterFor(box, key, gameNo, mineEvery) {
      var g = gameNo || 0, sp = box.sp, own = mineEvery > 1 ? g % mineEvery === 0 : false;
      if (key == null) return sp[g % sp.length];
      if (mineEvery > 1) {
        if (own) return box.spare[Math.floor(g / mineEvery) % Math.max(1, Math.min(3, box.spare.length))] || sp[sp.length - 1];   // 내 선수가 쉬는 날의 임시 선발
        g -= Math.floor(g / mineEvery) + 1;
        if (mineEvery === sp.length) sp = sp.slice(0, -1);
      }
      var p = sp[g % sp.length];
      if (!absent(p, key, gameNo || 0)) return p;
      // 빠진 선발마다 서로 다른 임시 선발이 그 자리를 맡는다. 임시 선발이 모자라면 결장 없이 던진다(한 명에게 이닝이 몰리지 않게).
      var out = sp.filter(function (x) { return absent(x, key, gameNo || 0); }).indexOf(p);
      if (!box.spare[out]) return p;
      var turn = Math.min(2, box.spare.length);
      return out >= turn ? box.spare[out] : box.spare[(out + Math.floor((gameNo || 0) / 30)) % turn];   // 한 달마다 임시 선발 순서를 바꿔 나눠 맡는다
    }

    // 리그 선수 구종: 기본 구종 + 구위에 따라 몇 개 더(선수 id로 고정)
    function leaguePitches(p) {
      var L = E.leaguePitches || { base: ['ff'], extra: [], per: 99 };
      var st = num(p.stuff, 50), out = L.base.filter(function (id) { return PINFO[id]; }).map(function (id) { return { id: id, lv: st }; });
      var extra = Math.min(L.extra.length, Math.floor(st / L.per)), h = hashStr(String(p.id));
      for (var i = 0; i < extra; i++) {
        var id = L.extra[(h + i * 7) % L.extra.length];
        if (PINFO[id] && !out.some(function (x) { return x.id === id; })) out.push({ id: id, lv: st - 5 });
      }
      return out;
    }

    function batterOf(p, me) {
      var shared=globalThis.SignatureStatProfile, model=!me&&shared?.careerRunningOf(p), legacy=num(p.speed,defSpeed);
      var exact=model?Object.assign({},p,{dbId:p.rankCardKey||p.dbId}):p;
      var out={ id: p.id, pos:p.pos||p.position||'DH', me: !!me, contact: num(p.contact, 40), power: num(p.power, 40), speed:model?shared.movementSpeed(p,legacy,model):legacy, statProfile:p.statProfile||{v:1,stats:globalThis.N9CareerStat.derive(exact)} };
      if(model)out.runningModel=model;
      return out;
    }
    var PITCH_GRADES=globalThis.N9PitchGrade&&globalThis.N9PitchGrade.delta||{C:{control:-2,stuff:-3},B:{control:0,stuff:0},A:{control:3,stuff:4},S:{control:7,stuff:9}};
    function legacyPitchGrade(lv) { return !Number.isFinite(lv)?'B':lv>=90?'S':lv>=75?'A':lv>=45?'B':'C'; }
    function pitchList(p, me, pitches) {
      var pg=globalThis.N9PitchGrade, raw=pitches||p.pitchRepertoire||p.pitches||p.arsenal||p.ars;
      if(!raw||!raw.length)raw=leaguePitches(p).map(function(q){return Object.assign({},q,{g:'B',source:'game-estimate'});});
      // Explicit incoming manager rows already carry the effective grade; do not grant traits twice.
      var supplied=!me&&Array.isArray(raw)&&raw.some(function(q){return q&&q.grade&&PITCH_GRADES[q.grade];});
      raw=raw.map(function(q){if(typeof q==='string')return {id:q};var a=Object.assign({},q);if(me&&!a.g&&!a.grade)a.g=legacyPitchGrade(a.lv);return a;});
      var rows=pg?pg.repertoire(p,{list:raw,custom:me||supplied||!!p.pitchRepertoire}):raw.map(function(q){return Object.assign({},q,{id:q.id||Object.keys(PINFO).find(function(k){return PINFO[k].label===q.n||k==='kn'&&q.n==='너클볼';}),g:q.g||q.grade||(me?legacyPitchGrade(q.lv):'B')});});
      var list=rows.filter(function(q,i,a){return q&&q.id&&!q.off&&PINFO[q.id]&&a.findIndex(function(x){return x&&x.id===q.id;})===i;}).slice(0,6);
      if(pg&&list.length&&list.every(function(q){return Number.isFinite(q.u);}))list=pg.normalize(list);
      return list.map(function(q){
        var base=q.g||q.grade||(me?legacyPitchGrade(q.lv):'B');
        var e=pg&&!supplied?pg.effective(p,q.n||q.id,{rows:list}):{grade:base};
        var grade=PITCH_GRADES[e.grade]?e.grade:'B';
        return {id:q.id,lv:num(q.lv,60),grade:grade,g:base,u:q.u,v:q.v,source:q.source};
      });
    }
    function pitcherOf(p, me, pitches) {
      var list = pitchList(p,me,pitches);
      if (!list.length) list = [{ id: PT.list[0].id, lv: num(p.stuff, 50), grade:'B',u:100 }];
      return { id: p.id, me: !!me, control: num(p.control, 40), stuff: num(p.stuff, 40), velo: clamp(num(p.velo, 140), 110, 170), stamina:num(p.stamina,70),pc: 0, outs: 0, pitches: list, log: Object.create(null), statProfile:p.statProfile||{v:1,stats:globalThis.N9CareerStat.derive(p)} };
    }
    function meBatter(s, player) {
      var b=batterOf({ id: 'me', contact: s.contact, power: s.power, speed: s.speed,pos:player&&player.position,statProfile:player&&player.statProfile },true);
      b.gearSteal=clamp(num(player&&player.careerGear&&player.careerGear.steal,0),0,.10);
      return b;
    }
    function mePitcher(s, player) { return pitcherOf(Object.assign({},player||{},{ id: 'me', control: s.control, stuff: s.stuff, velo: s.velo,stamina:Number.isFinite(s.stamina)?s.stamina:player&&player.stamina,statProfile:player&&player.statProfile }), true, player && player.pitches); }

    // ---- 공 하나 (컴퓨터·직접 플레이 공통) ----
    function gauss(rng) { return rng.normal(0, 1); }
    function inZone(x, y) { return Math.abs(x) <= E.zoneX && y >= E.zoneLow && y <= E.zoneHigh; }
    function nearZone(x, y) { return Math.abs(x) <= 0.38 && y >= 0.29 && y <= 1.21; }
    function aimSd(pit,control) {
      var fat = Math.max(0, pit.pc - E.fatigueFrom) / 100*(1-(num(pit.stamina,70)-70)*.003);
      var tempo=globalThis.N9CareerStat.value(pit,'tempo');
      return 0.03 + Math.max(0, 100 - num(control,pit.control)) * 0.0021 + fat * 0.05*(1-(tempo-70)*.002);
    }
    function timingWindow(c, S) { return BAL.win * (0.10 + c * 0.0012) * Math.max(0.2, 1.1 - S * 0.002); }

    // 구종 고르기: 포심 가중치 firstShare, 구종 능력(lv)이 높을수록 자주, 2스트라이크면 변화구를 조금 더
    function selectPitch(rng, pit, strikes) {
      var w = pit.pitches.map(function (x) {
        var info = PINFO[x.id], v = Number.isFinite(x.u)?Math.max(0,x.u):(x.id === 'ff' ? num(PT.firstShare, 1.5) : 1) * Math.pow(Math.max(20, num(x.lv, 50)) / 60, 2);
        if (strikes >= 2 && info.brk) v *= 1.3;
        return v;
      });
      return pit.pitches[rng.weighted(w)];
    }

    // 조준점(컴퓨터): 볼카운트에 따라 존 안/밖
    function aiAim(rng, balls, strikes, around) {
      var zoneAim = clamp(E.zoneAim + E.zoneAimBall * balls - E.zoneAimStrike * strikes - (around || 0), 0.2, 0.95);
      if (rng.chance(zoneAim)) return { x: (rng.next() * 2 - 1) * E.zoneX * 0.85, y: E.zoneLow + rng.next() * (E.zoneHigh - E.zoneLow) };
      var side = rng.chance(0.5) ? 1 : -1;
      return { x: side * (E.zoneX + rng.next() * 0.16), y: 0.3 + rng.next() * 0.95 };
    }

    // 실제 공: 조준점 + 제구 흩어짐, 구종 구속·변화구 여부·구위 보정
    function throwPitch(rng, pit, pick, aim) {
      pit.pc++;
      var fat = Math.max(0, pit.pc - E.fatigueFrom) / 100*(1-(num(pit.stamina,70)-70)*.003), d=PITCH_GRADES[pick.grade]||PITCH_GRADES.B, sd = aimSd(pit,pit.control+d.control), info = PINFO[pick.id];
      var x = aim.x + gauss(rng) * sd, y = aim.y + gauss(rng) * sd;
      var velo = Math.round((Number.isFinite(pick.v)&&pick.v>0?pick.v:pit.velo+num(info.dv,0)) - fat * 3);
      var S = clamp(pit.stuff + d.stuff, 1, 120);
      if (pit.me) { var l = pit.log[pick.id] || (pit.log[pick.id] = { n: 0, v: 0 }); l.n++; l.v += velo; }
      return { id: pick.id, label: info.label, grade:pick.grade||'B', control:pit.control+d.control,u:pick.u, v:pick.v, x: x, y: y, ax: aim.x, ay: aim.y, velo: velo, brk: !!info.brk, S: S, zone: inZone(x, y), near: nearZone(x, y), D: 17.2 / (velo / 3.6) };
    }

    // 자동으로 진행하는 타석에서만 쓰는 타자 능력치. knee를 넘는 몫은 keep만큼, low에 못 미치는 몫은 keepLow만큼만 반영해
    //  최고 능력치도 실제 최고 기록 부근에 머물고, 하위 타선도 실제 리그 평균만큼 친다.
    //  직접 플레이(live)는 원래 능력치를 그대로 쓴다.
    var AU = E.auto || {};
    function bend(v, k) { return !k ? v : k.top && v > k.top ? Math.min(num(k.max, 999), bend(k.top, k) + (v - k.top) * k.keepTop) : v > k.knee ? k.knee + (v - k.knee) * k.keep : v < k.low ? k.low - (k.low - v) * k.keepLow : v; }
    // 구위: 좋은 투수(from 이상)는 맞혀 잡는 힘을 gain만큼 더 쳐 준다.
    function stuffGain(v) { var k = AU.stuff; return k && k.from ? Math.min(num(k.gainMax, 0), Math.max(0, v - k.from) * num(k.gain, 0)) : 0; }
    function autoStuff(v) { return bend(v, AU.stuff) + stuffGain(v) - Math.max(0, v - 95) * num(AU.stuff && AU.stuff.taper, 0); }
    function autoBat(bat) {
      return Object.assign({}, bat, { contact: bend(clamp(bat.contact, 1, 140), AU.contact), power: bend(bat.power, AU.power) });
    }
    // 강타자와는 승부를 피하고(볼넷 증가), 제구가 아주 좋은 투수는 존을 더 자주 노린다.
    function autoAim(rng, bat, pit, balls, strikes) {
      return aiAim(rng, balls, strikes, Math.max(0, bat.power - num(AU.aroundFrom, 999)) * num(AU.around, 0) - Math.min(num(AU.zoneMax, 1), Math.max(0, pit.control - num(AU.zoneFrom, 999)) * num(AU.zone, 0)));
    }
    // 컴퓨터 타자의 스윙 여부
    function aiSwings(rng, bat, p, balls, strikes) {
      var three = balls >= 3 && strikes < 2;
      var ps = p.zone ? (0.8 + 0.08 * strikes - (three ? 0.22 : 0) - (balls === 0 && strikes === 0 ? 0.05 : 0))
        : p.near ? (0.34 + 0.16 * strikes - clamp(bat.contact, 1, 120) * 0.001) : 0.08;
      return rng.chance(clamp(ps, 0, 0.97));
    }
    // 컴퓨터 타자의 타이밍 오차(초, +는 늦음)
    function aiTiming(rng, bat, p) {
      var c = clamp(bat.contact, 1, 120), w = timingWindow(c, p.S);
      return gauss(rng) * w * (E.aiSd + (p.S - c) * E.aiSdK) * (1 + (p.velo - 140) * 0.006);
    }

    // 스윙 결과: dt(초). 반환 { kind: 'inplay'|'foul'|'whiff', res, how, type, q }
    function swingAt(rng, bat, p, dt, auto) {
      var c = clamp(bat.contact, 1, 120), w = timingWindow(c, p.S), ad = Math.abs(dt), wF = w * BAL.wF;
      if (dt <= 0.2 && ad < w && (p.zone || (p.near && rng.chance(0.7)))) {
        var q = 1 - ad / w;
        if (!p.zone) q *= 0.7;
        if (rng.chance(0.05 - q * 0.08)) return { kind: 'foul', q: q };
        var K = Object.assign({}, BAL, { pv: p.velo, carry: 1, spK: (bat.speed - 55 + (globalThis.N9CareerStat.value(bat,'acceleration')-70)*.10) / 45, ifQ: {}, gcCF: 0, gcLF: 0, gcRF: 0 });
        if (auto) { var rg = num(AU.range, 1) * Math.exp(-num(AU.day, 0) * num(auto.form, 0)); K.rangeIF = BAL.rangeIF * rg; K.ofRangeLD = BAL.ofRangeLD * rg; K.ofRangeFB = BAL.ofRangeFB * rg; }
        if(auto&&auto.def){
          var defenders=auto.def.lineup||[], ns=globalThis.N9CareerStat, at=function(k){return k==='P'?auto.def.pitcher:defenders.find(function(x){return x.pos===k;});};
          function v(k,key){var row=at(k);return row?ns.value(row,key):70;}
          K.fRate=function(k){return 1+(v(k,'fieldRange')-70)*.0018+(v(k,'fieldReaction')-70)*.0012+(v(k,'acceleration')-70)*.001;};
          K.armAt=function(k,base){return base*(1+(v(k,'throwPower')-70)*.002);};
          K.reactionAt=function(k,base){return Math.max(.02,base*(1-(v(k,'fieldReaction')-70)*.003));};
          K.catchAt=function(k,margin){return margin+(v(k,'catching')-70)*.025;};
        }
        var h = real.bipJudge(q, num(bat.power, 40) / 100, c / 100, (auto ? autoStuff(p.S) : p.S) / 100, K, function () { return rng.next(); }, function () { return gauss(rng); });
        return { kind: 'inplay', res: h.res, how: h.how, type: h.type, fielder: h.fielder, q: q, h: h };
      }
      if (dt <= 0.2 && ad < wF && p.near) {
        var x = (ad - w) / (wF - w);
        var pf = clamp(BAL.fcB - BAL.fcX * x + (c - 60) * BAL.fcC - (p.S - 60) * BAL.fcS - (p.brk ? BAL.fcBrk : 0), 0.05, 0.95);
        if (rng.chance(auto ? pf * num(AU.foul, 1) : pf)) return { kind: 'foul' };
      }
      return { kind: 'whiff' };
    }

    // 한 타석(컴퓨터끼리). 직접 플레이는 live()가 같은 함수를 공 하나씩 부른다.
    //  pit.trace(배열)를 주면 공마다 { id, x, y, v, k(B 볼·S 루킹·W 헛스윙·F 파울·X 타격·H 사구), dt, h(타구) }를 남긴다. 난수와 결과는 달라지지 않는다.
    function plateAppearance(rng, bat, pit, form, def) {
      var balls = 0, strikes = 0, tr = pit.trace;
      function note(p, k, dt, h) { if (tr) tr.push({ id: p.id, x: p.x, y: p.y, v: p.velo, grade:p.grade, u:p.u, control:p.control, stuff:p.S, k: k, dt: dt || 0, h: h || null }); }
      bat = autoBat(bat);
      if (form) { bat.contact = Math.max(20, bat.contact + form * num(AU.dayContact, 0)); bat.power = Math.max(20, bat.power + form * num(AU.dayPower, 0)); }
      var hbpP = E.hbpBase + Math.max(0, 70 - pit.control) * E.hbpPerCtl;
      if (rng.chance(hbpP)) { pit.pc += 1 + rng.int(0, 3); return { res: 'HBP' }; }
      for (var n = 0; n < 20; n++) {
        var p = throwPitch(rng, pit, selectPitch(rng, pit, strikes), autoAim(rng, bat, pit, balls, strikes));
        if (!aiSwings(rng, bat, p, balls, strikes)) {
          note(p, p.zone ? 'S' : 'B');
          if (p.zone) { strikes++; if (strikes >= 3) return { res: 'K', looking: true }; }
          else { balls++; if (balls >= 4) return { res: 'BB' }; }
          continue;
        }
        var dt = aiTiming(rng, bat, p) * num(AU.sd, 1) * (1 + stuffGain(p.S) * num(AU.sdGain, 0)), r = swingAt(rng, bat, p, dt, { form: form || 0,def:def });
        note(p, r.kind === 'inplay' ? 'X' : r.kind === 'foul' ? 'F' : 'W', dt, r.h);
        if (r.kind === 'inplay') return { res: r.res, how: r.how, type: r.type, fielder: r.fielder };
        if (r.kind === 'foul') { if (strikes < 2) strikes++; continue; }
        strikes++;
        if (strikes >= 3) return { res: 'K' };
      }
      return { res: 'OUT', how: 'GO', type: 'gb' };
    }

    // ---- 주자 진루 (밸런스 숫자는 tuning.engine.run) ----
    function advance(rng, st, ev, batter) {
      var R = E.run, B = st.bases, runs = [], outs = 0, dp = false, tp = false, sf = false;
      var spd = function (r) { return r ? (r.speed - 55 + (globalThis.N9CareerStat.value(r,'acceleration')-70)*.10) / 45 : 0; };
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
          // v10 수비 판정: 만루면 홈 포스부터(되면 포수 1루 송구 병살), 1·2루 병살은 3루를 직접 찍고 2루·1루로도 던짐,
          //  무사 1·2루 이상 병살은 내야 사령관이 있다고 보고 R.triple(0.33%)로 삼중살
          var hf = R.homeForce == null ? 0.8 : R.homeForce, tri = R.triple == null ? 0.0033 : R.triple;
          if (B[0] && B[1] && B[2] && st.outs < 2 && rng.chance(hf)) {
            outs = 1; B[2] = B[1]; B[1] = B[0]; B[0] = batter;
            if (rng.chance(clamp((R.homeDP == null ? 0.45 : R.homeDP) - spd(batter) * R.speedK, 0.05, 0.9))) {
              dp = true; outs = 2; B[0] = null;
              if (st.outs === 0 && rng.chance(tri)) { outs = 3; tp = true; B[0] = B[1] = B[2] = null; }
            }
          } else if (B[0] && st.outs < 2 && rng.chance(clamp(R.dp - spd(batter) * R.speedK, 0.05, 0.9))) {
            dp = true; outs = 2;
            if (st.outs === 0 && B[1] && rng.chance(tri)) { outs = 3; tp = true; B[0] = B[1] = B[2] = null; }
            else if (B[1] && !B[2] && rng.chance(R.thirdDP == null ? 0.25 : R.thirdDP)) {   // 3루를 찍고 2루(타자 1루) 또는 1루(1루 주자 2루)
              if (rng.chance(0.65)) { B[1] = null; B[0] = batter; } else { B[1] = B[0]; B[0] = null; }
            } else {
              B[0] = null;
              if (st.outs === 0) { if (B[2]) score(B[2]); B[2] = B[1]; B[1] = null; }
            }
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
      return { runs: runs, outs: outs, dp: dp, tp: tp, sf: sf };
    }

    // ---- 기록 ----
    var season = null;
    function emptyPart(team) { return { team: team || null, bat: emptyBat(), pit: emptyPit(), pitches: {} }; }
    // 몇몇 로스터 ID는 버전마다 재사용될 수 있으므로 다른 선수에게 예전 기록을 붙이지 않는다.
    var rankRoster = hashStr(JSON.stringify(Object.keys(playerById).sort().map(function (id) {
      var p = playerById[id]; return [id, p.club, p.name, p.isP];
    })));
    var RANK_BAT_V1 = ['g','pa','ab','h','d2','d3','hr','rbi','sb','bb','hbp','sf'];
    var RANK_PIT_V1 = ['g','outs','er','h','bb','so'];
    var RANK_BAT = RANK_BAT_V1.concat('so');
    var RANK_PIT = RANK_PIT_V1.concat('r','w','l','hld','sv');
    // 순위표 전용 등판 기록. 승패와 세이브 판정에만 쓰고 경기·내 선수 기록은 바꾸지 않는다.
    function rankTrack(g, side, pitcher, bases) {
      var m=g.rankMeta||(g.rankMeta={stints:[[],[]],win:[null,null],loss:[null,null]});
      var list=m.stints[side], last=list[list.length-1], lead=g.score[side]-g.score[1-side];
      if(last&&last.id===pitcher.id)return;
      if(last)last.exit=lead;
      var occupied=(bases[0]?1:0)+(bases[1]?1:0)+(bases[2]?1:0);
      list.push({id:pitcher.id,save:!!last&&lead>0&&(lead<=3||lead<=occupied+2),tight:lead<=occupied+2,lost:false,exit:null});
    }
    function rankSwing(g,before,off,charge) {
      var m=g.rankMeta;
      if(!m)return;
      var def=1-off, seen=m.stints[def], cur=seen[seen.length-1];
      if(cur&&g.score[off]>=g.score[def])cur.lost=true;
      if(before===off||leader(g)!==off)return;
      var can=m.stints[off], last=can[can.length-1], tm=g.teams[off];
      m.win[off]=last?last.id:(tm.starter||tm.start).id;
      m.loss[def]=charge||(cur&&cur.id);
    }
    function rankDecisions(g) {
      var out=Object.create(null), side=leader(g), m=g.rankMeta;
      if(side<0||!m)return out;
      function give(id,k) { if(id&&g.plines[id])(out[id]||(out[id]={}))[k]=1; }
      var pen=m.stints[side], first=pen[0], last=pen[pen.length-1], win=m.win[side];
      if(first&&first.id===win&&g.plines[win].outs<E.winOuts&&pen.length>1) {
        var best=pen.slice(1).filter(function(x){return g.plines[x.id]&&g.plines[x.id].outs>0;});
        best.sort(function(a,b){
          var A=g.plines[a.id], B=g.plines[b.id];
          return (B.outs-3*B.er)-(A.outs-3*A.er);
        });
        win=(best[0]||pen[1]).id;
      }
      give(win,'w');give(m.loss[1-side],'l');
      pen.slice(1).forEach(function(x) {
        var line=g.plines[x.id];
        if(!line||!line.outs||x.id===win||x.lost)return;
        if(x===last&&(x.save&&(x.tight||line.outs>=3)||line.outs>=9))   // 3점 차 세이브는 1이닝 이상 던져야 한다
         give(x.id,'sv');
        else if(x!==last&&x.save&&x.exit>0)give(x.id,'hld');
      });
      return out;
    }
    function emptyRanking() { return { games: 0, teams: Object.create(null), bat: Object.create(null), pit: Object.create(null) }; }
    var ranking = null;
    function newSeason() { season = { env: { bat: emptyBat(), pit: emptyPit() }, parts: [], post: emptyPart(null) }; ranking = emptyRanking(); }
    // 상세 시뮬의 통계와 점수 전용 경기 재현은 서로 다른 저장소에 기록한다.
    function rankCollect(home, away, g) { collectRankBox(ranking,home,away,g); }
    function collectRankBox(dst,home,away,g) {
      dst.games++;
      [home,away].forEach(function (k) { dst.teams[k]=(dst.teams[k]||0)+1; });
      var decisions=rankDecisions(g);
      function take(lines, dst, keys, pitch) {
        Object.keys(lines).forEach(function (id) {
          if (id !== 'me' && !has(playerById, id)) return;
          var raw = lines[id], row = dst[id] || (dst[id] = zero(keys));
          keys.forEach(function (k) { if(dst===ranking&&ranking.legacy&&!(pitch?RANK_PIT_V1:RANK_BAT_V1).includes(k))return; row[k] += k === 'g' ? 1 : pitch&&['w','l','hld','sv'].includes(k) ? num(decisions[id]&&decisions[id][k],0) : num(raw[k], 0); });
        });
      }
      take(g.lines,dst.bat,RANK_BAT);
      take(g.plines,dst.pit,RANK_PIT,true);
    }
    // Reconstruct box scores for the *recorded* regular-season scoreboards only.
    // This has its own RNG, ledger, and score-constrained inning transitions;
    // nothing here can reroll a winner or add to a career save.
    var rankLineup = Object.create(null), rankReplay = null;
    // Replayed NPC lines only. League baselines reflect the 2024–26 official stat tables,
    // not the current season score generator or stored real-game records.
    var RANK_ENV = {
      dom: { contact:.136, hr:.0445, power:.00130, powerElite:.0017, walk:.060, k:.183, stuff:75, control:72, steal:2.75 },
      jp:  { contact:.105, hr:.028, power:.00072, powerElite:.00090, walk:.050, k:.198, stuff:85, control:82, steal:3 },
      us:  { contact:.106, hr:.046, power:.00126, powerElite:.00155, walk:.055, k:.222, stuff:85, control:82, steal:2.7 }
    };
    function rankEnv(id) { return id.charAt(0)==='j'?RANK_ENV.jp:id.charAt(0)==='u'?RANK_ENV.us:RANK_ENV.dom; }
    var rankBatters=Object.create(null);
    function rankRunner(p) {
      if(Number.isFinite(p.speed))return batterOf(p);
      // Legacy domestic cards omit run speed. Estimate only inside replay, using role,
      // body of known player ratings and stable spread, not inventing roster attributes.
      var pos=p.pos||'', spread=(hashStr('run:'+p.id)%25)-12;
      var score=/^(CF|SS|2B)$/.test(pos)?70:/^(LF|RF|OF|3B)$/.test(pos)?60:48;
      return batterOf(Object.assign({},p,{speed:clamp(score+spread+(score>=70&&p.power<48?4:0),34,90)}));
    }
    league.clubs.forEach(function (c) {
      rankLineup[c.id] = rosterById[c.id].filter(function (p) { return !p.isP; }).sort(byDesc(batVal)).slice(0, 16);
    });
    league.players.forEach(function(p) { if(!p.isP)rankBatters[p.id]=rankRunner(p); });
    function rankRng(seed) {
      var n = hashStr(seed);
      function next() {
        n = n + 0x6d2b79f5 | 0;
        var t = Math.imul(n ^ n >>> 15, n | 1);
        t ^= t + Math.imul(t ^ t >>> 7, t | 61);
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
      }
      return {next:next,chance:function (v) { return next()<v; }, int:function(a,b) { return a+Math.floor(next()*(b-a+1)); }};
    }
    function rankTeam(id, games, rng, key) {
      var RK=E.rank||{};
      var ranked = fit(rankLineup[id] || [], key, games, 9), box = staff[id];
      if (ranked.length < 9 || !box || !box.sp.length) return null;
      var lineup=ranked.slice(0,9), bench=ranked.slice(9), vac=[];
      for (var i=0;i<lineup.length;i++) {
        if (bench.length && rng.chance(i<5 ? .02 + (hashStr('rest:'+lineup[i].id)%8)*num(RK.restSpread,.011) : .12 + (hashStr('rest:'+lineup[i].id)%10)*.013)) vac.push(i);
      }
      if (vac.length>2) vac.length=2;
      var shelf=bench.slice();
      for (var j=0;j<vac.length&&shelf.length;j++) {
        // Give the best reserve most of the starts without making starters play 144/144.
        var get=Math.min(shelf.length-1,Math.floor(rng.next()*rng.next()*shelf.length));
        lineup[vac[j]]=shelf.splice(get,1)[0];
      }
      var rotation=box.sp, start=starterFor(box,key,games);
      var pen=penFor(box,key,games,start);
      var env=rankEnv(id);
      return { lineup:lineup.map(function(p){return rankBatters[p.id];}), idx:0, start:start, current:start, pen:pen, env:env,
        startLimit: clamp(Math.round(num(RK.startBase,16)+(pitVal(start)-env.stuff)*num(RK.startPer,.22)+(num(start.stamina,66)-66)*num(RK.startStamina,.10)+byRot(RK.startByRot,start)+rng.int(-5,4)),10,num(RK.startMax,23)), reliefLimit:3,
        nPitch:0, nOuts:0, nRuns:0 };
    }
    function splitRankRuns(rng, runs, frames, def) {
      var a=Array(frames).fill(0), last=-1, weights=[], total=0;
      // The scoreboard remains fixed. Choose which pitching workloads contain those runs:
      // top starters sustain scoreless innings more often; weaker staffs absorb more rallies.
      var bend=clamp((pitVal(def.start)-def.env.stuff)*.052,-.47,.53);
      var predicted=Math.round(def.startLimit/3);
      for(var j=0;j<frames;j++) {
        var w=j<predicted ? 1-bend+Math.max(0,j-3)*.08 : 1+bend*1.6;
        total+=w;weights.push(total);
      }
      for (var i=0;i<runs;i++) {
        var slot=last;
        if(!(last>=0&&a[last]<5&&rng.chance(.47))) {
          var x=rng.next()*total;slot=0;while(slot+1<frames&&x>=weights[slot])slot++;
        }
        a[slot]++; last=slot;
      }
      return a;
    }
    function rankPA(rng, b, p, wear, env, room, occupied) {
      var x=rng.next(), c=b.contact-66, pow=b.power-65, ctl=num(p.control,env.control)-env.control, stuff=num(p.stuff,env.stuff)-env.stuff;
      var bb=clamp(env.walk+c*.00035-ctl*.001+wear*.001, .033,.135);
      var one=clamp(env.contact+c*(c>0?num((E.rank||{}).highContact,.00181):.00181)-Math.max(0,pow-10)*num((E.rank||{}).sluggerSingles,0)-stuff*.00070+wear*.0012,.065,.266);
      var two=clamp(.047+pow*.00056+c*.00032,.018,.096);
      var three=clamp(.003+(b.speed-52)*.00013,.001,.011);
      var hr=clamp(env.hr+pow*env.power+Math.max(0,b.power-82)*env.powerElite-stuff*.00040+wear*.0008,.003,.163);
      if(room>occupied)hr*=occupied?1.42:1.87;
      var k=clamp(env.k-c*.00145+stuff*.0045+Math.max(0,stuff-7)*.0013-wear*.0011,.080,.365);
      if((x-=bb)<0)return {res:'BB'};
      if((x-=.008)<0)return {res:'HBP'};
      if((x-=one)<0)return {res:'1B'};
      if((x-=two)<0)return {res:'2B'};
      if((x-=three)<0)return {res:'3B'};
      if((x-=hr)<0)return {res:'HR'};
      if((x-=k)<0)return {res:'K'};
      return rng.chance(.59)?{res:'OUT',how:'GO',type:'gb'}:{res:'OUT',how:'FO',type:'fb'};
    }
    function rankFallback(rng, st, b, remaining) {
      // Only used when bounded random sampling cannot enter a legal score state.
      // A baseball sequence, not manufactured walk/strikeout totals.
      if(remaining<=0)return rng.chance(.23)?{res:'K'}:{res:'OUT',how:'IF',type:'fb'};
      if(st.bases[2])return {res:remaining===1&&st.bases[1]?'BB':'1B'};
      if(st.bases[1]&&!st.bases[0])return rng.chance(.68)?{res:'2B'}:{res:'BB'};
      if(!st.bases.some(Boolean)&&b.power>=72&&rng.chance(.60))return {res:'HR'};
      return {res:'BB'};
    }
    function rankHalf(rng, g, side, target, walkoff, inning) {
      var off=g.teams[side], def=g.teams[1-side];
      function relieve() {
        def.current=pickArm(def.pen,inning,g.score[1-side]-g.score[side]).p;
        def.nPitch=0;def.nOuts=0;def.nRuns=0;def.reliefLimit=reliefOuts(inning,g.score[1-side]-g.score[side]);
      }
      if(def.current!==def.start&&def.pen.length&&def.nOuts>=def.reliefLimit||closerReady(def.pen,inning,g.score[1-side]-g.score[side]))relieve();
      var st={outs:0,bases:[null,null,null]}, runs=0, took=0;
      while(st.outs<3 && !(walkoff && runs>=target)) {
        var p=def.current, first=p===def.start;
        // Rotate eligible starters and relievers; earlier arms keep their plate outcomes.
        if(def.pen.length && (first ? def.nOuts>=def.startLimit || def.nPitch>=101 || def.nRuns>=6 : def.nOuts>=def.reliefLimit || def.nPitch>=32)) {
          relieve();p=def.current;
        }
        rankTrack(g,1-side,p,st.bases);
        var remaining=target-runs, b=off.lineup[off.idx%9], ev, a, trial, tries=0;
        took++;
        // Follow rating-weighted PAs where legal. Never exceed the published team total,
        // and never permit the third out to erase an already-recorded run.
        var occupied=Number(!!st.bases[0])+Number(!!st.bases[1])+Number(!!st.bases[2]);
        for(;tries<8 && took<=22;tries++) {
          ev=rankPA(rng,b,p,Math.max(0,(def.nPitch-65)/5),off.env,remaining,occupied);
          trial={outs:st.outs,bases:st.bases.slice()};a=advance(rng,trial,ev,b);
          if(a.runs.length>remaining || st.outs+a.outs>=3 && a.runs.length!==remaining)continue;
          if(remaining>0 && st.outs===2 && !a.runs.length && st.bases.some(Boolean) &&
             rng.chance(ev.res==='BB'||ev.res==='HBP'?.72:.40))continue;
          break;
        }
        if(tries===8||took>22) {
          ev=rankFallback(rng,st,b,remaining);
          trial={outs:st.outs,bases:st.bases.slice()};a=advance(rng,trial,ev,b);
        }
        off.idx++;st.bases=trial.bases;st.outs+=a.outs;
        var bl=g.lines[b.id]||(g.lines[b.id]=emptyBat()), pl=g.plines[p.id]||(g.plines[p.id]=emptyPit());
        recBat(bl,ev,a);recPit(pl,ev,a);
        a.runs.forEach(function(r) {
          var owner=g.lines[r.id]||(g.lines[r.id]=emptyBat());owner.r++;
          var pitcher=r.id!==b.id && st.onCharge && st.onCharge[r.id];
          if(pitcher&&pitcher!==p.id) {
            var inherited=g.plines[pitcher];if(inherited){inherited.r++;inherited.er++;pl.r--;pl.er--;}
          }
        });
        if(st.bases.indexOf(b)>=0) { if(!st.onCharge)st.onCharge=Object.create(null); st.onCharge[b.id]=p.id; }
        if(!a.outs && st.bases[0] && !st.bases[1] && st.outs<2 &&
           rng.chance(Math.min(.8,stealRateFor(st.bases[0])*off.env.steal))) {
          var r0=st.bases[0], line=g.lines[r0.id];
          if(rng.chance(stealSafeFor(r0,p,def))) {
            line.sb++; st.bases[1]=r0;st.bases[0]=null;
          } else if(st.outs<2) {
            line.cs++;st.bases[0]=null;st.outs++;pl.outs++;def.nOuts++;
          }
        }
        a.runs.forEach(function(r) {
          var before=leader(g);g.score[side]++;
          var charge=(r.id!==b.id&&st.onCharge&&st.onCharge[r.id])||p.id;
          rankSwing(g,before,side,charge);
        });
        runs+=a.runs.length;def.nRuns+=a.runs.length;def.nOuts+=a.outs;
        def.nPitch+=ev.res==='BB'||ev.res==='K' ? rng.int(4,6) : rng.int(1,5);
      }
      return runs;
    }
    function rankBox(home,away,hs,as,seq,counts,seed) {
      var rng=rankRng(seed+'|'+seq+'|'+home+'|'+away+'|'+hs+'|'+as);
      var at=rankTeam(away,counts[away]||0,rng,seed), ht=rankTeam(home,counts[home]||0,rng,seed);
      if(!at||!ht) return null;
      var g={teams:[at,ht],lines:Object.create(null),plines:Object.create(null),score:[0,0]};
      var frames=hs>as ? 8 : 9;
      var road=splitRankRuns(rng,as,9,ht), host=splitRankRuns(rng,hs,frames,at);
      var walkoff=hs===as+1 && rng.chance(num((E.rank||{}).walkoff,.20));
      if(walkoff) {
        var last=7;while(last>0&&!host[last])last--;
        if(host[last]>0){host[last]--;host[8]=1;frames=9;}
        else walkoff=false;
      }
      var earned=[0,0];
      for(var i=0;i<9;i++) {
        earned[0]+=rankHalf(rng,g,0,road[i],false,i+1);
        if(i<frames)earned[1]+=rankHalf(rng,g,1,host[i]||0,walkoff&&i===8,i+1);
      }
      return earned[0]===as&&earned[1]===hs ? g : null;
    }
    function validRankResult(row, teams) {
      return Array.isArray(row)&&row.length===4&&row.every(Number.isInteger)&&row[0]!==row[1]&&
        row[2]>=0&&row[2]<=99&&row[3]>=0&&row[3]<=99&&has(staff,teams[row[0]])&&has(staff,teams[row[1]]);
    }
    function detailedOwn(o) {
      if(!o.stableOwn||!ranking.games||ranking.legacy||!has(staff,o.own))return null;
      var want=Object.create(null), played=0, teams=o.teams, own=o.own;
      o.results.forEach(function(row) {
        if(!validRankResult(row,teams))return;
        var h=teams[row[0]],a=teams[row[1]];
        if(h!==own&&a!==own)return;
        played++; want[h]=(want[h]||0)+1;want[a]=(want[a]||0)+1;
      });
      if(played!==ranking.games||teams.some(function(k){return (want[k]||0)!==(ranking.teams[k]||0);}))return null;
      // Coverage counters alone aren't sufficient if old rows were dropped on import.
      var bx=Object.create(null),px=Object.create(null);
      Object.keys(ranking.bat).forEach(function(k){var p=playerById[k];if(p)bx[p.club]=(bx[p.club]||0)+ranking.bat[k].g;});
      Object.keys(ranking.pit).forEach(function(k){var p=playerById[k];if(p)px[p.club]=(px[p.club]||0)+ranking.pit[k].g;});
      bx[own]=(bx[own]||0)+(ranking.bat.me?ranking.bat.me.g:0);
      px[own]=(px[own]||0)+(ranking.pit.me?ranking.pit.me.g:0);
      if(teams.some(function(k){var n=want[k]||0;return n&&((bx[k]||0)<n*9||(px[k]||0)<n);}))return null;
      return own;
    }
    function replayRanks(o, detailOwn) {
      var list=o.results, teams=o.teams, seed=String(o.seed), key=seed+'|'+teams.join('|')+'|'+(detailOwn||'');
      var r=rankReplay;
      if(!r || r.key!==key || list.length<r.keys.length || r.keys.some(function(row,i) { return row!==JSON.stringify(list[i]); }))
        r=rankReplay={key:key,keys:[],counts:Object.create(null),data:emptyRanking()};
      var dst=r.data;
      for(var i=r.keys.length;i<list.length;i++) {
        var row=list[i];r.keys.push(JSON.stringify(row));
        if(!validRankResult(row,teams))continue;
        var h=teams[row[0]],a=teams[row[1]];
        if(h!==detailOwn&&a!==detailOwn){
          var g=rankBox(h,a,row[2],row[3],i,r.counts,seed);
          if(g)collectRankBox(dst,h,a,g);
        }
        [h,a].forEach(function(k){r.counts[k]=(r.counts[k]||0)+1;});
      }
      return dst;
    }
    function joinRankTables(full,partial) {
      var out=emptyRanking();
      out.games=full.games+partial.games;
      [full,partial].forEach(function(src){
        Object.keys(src.teams).forEach(function(k){out.teams[k]=(out.teams[k]||0)+src.teams[k];});
        ['bat','pit'].forEach(function(type){
          Object.keys(src[type]).forEach(function(id){
            if(id==='me')return;
            var dest=out[type][id]||(out[type][id]={});
            addInto(dest,src[type][id]);
          });
        });
      });
      return out;
    }
    function seasonRanks(o) {
      var reconstruct = o && Array.isArray(o.results) && Array.isArray(o.teams);
      var detailOwn=reconstruct?detailedOwn(o):null;
      var replay=reconstruct?replayRanks(o,detailOwn):null;
      var from = reconstruct ? (detailOwn?joinRankTables(replay,ranking):replay) : ranking;
      function rows(src,keys,type) {
        var output=Object.keys(src).map(function (id) {
          var p=playerById[id];
          return { id:id, name:p?p.name:null, team:p?p.club:null, stats:Object.assign({},src[id]) };
        });
        if (reconstruct) {
          var me=zero(keys);
          season.parts.forEach(function (part) { keys.forEach(function (key) { me[key]+=num(part[type][key],0); }); });
          if(me.g)output.push({id:'me',name:null,team:o.own,stats:me});
        }
        return output;
      }
      var out={ games:from.games, teams:Object.assign({},from.teams),
        bat:rows(from.bat,RANK_BAT,'bat'), pit:rows(from.pit,RANK_PIT,'pit') };
      if(reconstruct){out.source='score-replay';out.reconstructed=replay.games;out.detailed=detailOwn?ranking.games:0;}
      return rankAdvanced(out,true);
    }
    // 순위표의 wRC+·WAR·ERA+. 내 선수를 뺀 리그 합계로 환경을 잡으므로 저장한 지난 시즌 순위표에서도 같은 값이 나온다.
    // withMe가 아니면 내 선수 줄은 저장된 값을 그대로 둔다.
    function rankAdvanced(out,withMe) {
      var bat=emptyBat(),pit=emptyPit();
      out.bat.forEach(function(row){if(row.id!=='me')addInto(bat,row.stats);});
      out.pit.forEach(function(row){if(row.id!=='me')addInto(pit,row.stats);});
      if(!withMe&&!pit.r)pit.r=pit.er;   // 압축해 둔 순위표에는 실점이 없다. 순위표 집계에서는 실점과 자책점이 같다
      var ab=upperBat(bat),ap=Object.assign(upperPit(pit),{K:pit.so});
      var env=real.lgOf({bat:{all:ab},pit:{all:ap}});
      // 내 선수의 기존 시즌 기록과 같은 기준을 유지한다. 나머지는 순위표에 집계된 리그 환경을 사용한다.
      var mine=real.lgOf({bat:{all:upperBat(season.env.bat)},pit:{all:upperPit(season.env.pit)}});
      out.bat.forEach(function(row) {
        if(row.id==='me'&&!withMe)return;
        var b=row.stats,w=real.wobaOf(upperBat(b)),ref=row.id==='me'?mine:env;
        if(b.pa>0&&Number.isFinite(w)) {
          var raa=(w-ref.woba)/1.2;
          row.stats.wrcPlus=finite((raa/ref.rpa+1)*100,0);
          row.stats.war=finite((raa*b.pa+20*b.pa/600)/10,2);
        }
      });
      out.pit.forEach(function(row) {
        if(row.id==='me'&&!withMe)return;
        var p=row.stats,ref=row.id==='me'?mine:env;
        if(p.outs>0) {
          var era=p.er*27/p.outs;
          p.eraPlus=finite(era>0?Math.min(999,ref.era/era*100):999,0);
          p.war=finite((ref.era*1.25-era)*p.outs/270,2);
        }
      });
      return out;
    }
    newSeason();
    function partFor(team) {
      var last = season.parts[season.parts.length - 1];
      if (!last || last.team !== team) { last = emptyPart(team); season.parts.push(last); }
      return last;
    }

    function isHit(res) { return res === '1B' || res === '2B' || res === '3B' || res === 'HR'; }
    function recBat(line, ev, adv) {
      line.pa++;
      if (ev.res === 'BB') line.bb++;
      else if (ev.res === 'HBP') line.hbp++;
      else if (adv.sf) line.sf++;
      else {
        line.ab++;
        if (ev.res === 'K') line.so++;
        if (isHit(ev.res)) line.h++;
        if (ev.res === '2B') line.d2++;
        if (ev.res === '3B') line.d3++;
        if (ev.res === 'HR') line.hr++;
      }
      if (adv.dp) line.gidp++;
      line.rbi += adv.dp ? 0 : adv.runs.length;
    }
    function recPit(line, ev, adv) {
      line.tbf++;
      // 이벤트 상황에서 이미 나가 있던 주자(inh)의 득점은 앞 투수 몫이라 이 투수 실점에 넣지 않는다(일반 경기 주자는 inh가 없다)
      var own = adv.runs.filter(function (x) { return !(x && x.inh); }).length;
      line.outs += adv.outs; line.r += own; line.er += own;
      if (ev.res === 'K') line.so++;
      if (ev.res === 'BB') line.bb++;
      if (ev.res === 'HBP') line.hbp++;
      if (isHit(ev.res)) line.h++;
      if (ev.res === 'HR') line.hr++;
    }

    // ---- 내 선수 불펜 등판 ----
    function inRange(v, r) { return Array.isArray(r) && v >= r[0] && v <= r[1]; }
    function reliefReady(g, def, side) {
      var mr = def.meRelief;
      if (!mr || mr.used || def.pitcher.me) return false;
      var spec = mr.spec, lead = g.score[side] - g.score[1 - side];
      if (spec.afterShelled && def.pitcher === def.starter && def.starterRuns >= E.starterHook && g.inning <= 6) return true;
      return inRange(g.inning, spec.inn) && inRange(lead, spec.lead);
    }
    function bringIn(g, def, side, p) {
      def.pitcher = p; p.pc = 0; p.outs = 0; def.cameIn = g.inning;
      def.used.push(p);
      if (p.me && def.meRelief) { def.meRelief.used = true; g.meIn = { side: side, lead: g.score[side] - g.score[1 - side], blown: false }; }
    }
    function nextPen(g, def, side) {
      var x = pickArm(def.pen, g.inning || 1, g.score ? g.score[side] - g.score[1 - side] : 0);
      return x && x.p;
    }
    function maybeChangePitcher(rng, g, def, defSide, st, opts) {
      if (opts.noChange) return;
      var p = def.pitcher;
      // 내 선수 불펜 등판: 이닝 시작(아웃 0, 주자 없음)에 보직 조건이 맞으면
      if (g.score && st.outs === 0 && !st.bases[0] && !st.bases[1] && !st.bases[2] && reliefReady(g, def, defSide)) {
        bringIn(g, def, defSide, def.meRelief.pit); return;
      }
      if (p.me && p.limit) {
        if (p.outs >= p.limit.outs || p.pc >= p.limit.pc) { var n = nextPen(g, def, defSide); if (n) bringIn(g, def, defSide, n); }
        return;
      }
      // 보직이 있는 정규시즌: 이닝이 시작될 때 구원투수를 바꾸고, 세이브 상황에는 마무리를 올린다.
      if (def.staffed && g.score && !p.me && st.outs === 0 && !st.bases.some(Boolean) &&
          (p !== def.starter && (p.outs >= reliefOuts(def.cameIn, g.score[0] - g.score[1]) || def.cameIn > 5 && p.outs >= (Math.abs(g.score[0] - g.score[1]) > 3 ? num(PEN.mopOuts, 2) : num(PEN.freshOuts, 2))) || closerReady(def.pen, g.inning, g.score[defSide] - g.score[1 - defSide]))) {
        var fresh = nextPen(g, def, defSide); if (fresh) bringIn(g, def, defSide, fresh);
        return;
      }
      if (p === def.starter) {
        var tired = p.pc >= (p.me ? E.starterPitches + E.mePitchBonus : def.staffed ? num(AU.starterPitches, E.starterPitches) + num(p.rotAdj, 0) : E.starterPitches);
        var shelled = def.starterRuns >= E.starterHook;
        if (tired || shelled) { var nx = nextPen(g, def, defSide); if (nx) bringIn(g, def, defSide, nx); }
      } else if (p.pc >= (def.staffed ? num(PEN.pitches, E.relieverPitches) : E.relieverPitches)) { var nr = nextPen(g, def, defSide); if (nr) bringIn(g, def, defSide, nr); }
    }

    // 승·패 후보: 리드가 바뀌는 순간 앞선 팀의 현재 투수가 승 후보, 상대 투수가 패 후보
    function leader(g) { return g.score[0] > g.score[1] ? 0 : g.score[1] > g.score[0] ? 1 : -1; }
    function checkLead(g, before, offSide) {
      var now = leader(g);
      if (now === before) return;
      if (now === offSide) { g.winCand[offSide] = g.teams[offSide].pitcher; g.lossCand[1 - offSide] = g.teams[1 - offSide].pitcher; }
      var mi = g.meIn;
      if (mi && mi.side === 1 - offSide && g.teams[1 - offSide].pitcher.me && mi.lead > 0 && g.score[mi.side] <= g.score[offSide]) mi.blown = true;
    }

    // 기록 전용: 기존 타구/주루 결과와 난수 흐름에는 영향을 주지 않는다.
    var AWARD_FIELDERS = ['P','C','1B','2B','3B','SS','LF','CF','RF'];
    function ownField(g, def, k) {
      if (!g.field || !AWARD_FIELDERS.includes(k)) return null;
      if (k === 'P' ? !def.pitcher.me : def.myPosition !== k) return null;
      return g.field[k] || (g.field[k] = { inn: 0, n: 0, out: 0 });
    }
    // ---- 한 이닝 절반 ----
    function halfInning(rng, g, side, opts) {
      opts = opts || {};
      var off = g.teams[side], def = g.teams[1 - side];
      var st = { outs: opts.outs || 0, bases: (opts.bases || [null, null, null]).slice() };
      var runs = 0, guard = 0, events = [], entered = [];
      while (st.outs < 3 && guard++ < 40) {
        if (opts.walkoffNeed != null && runs >= opts.walkoffNeed) break;
        maybeChangePitcher(rng, g, def, 1 - side, st, opts);
        if (g.field && def.myPosition && !entered.includes(def.myPosition)) {
          var fPos = ownField(g, def, def.myPosition);
          if (fPos) { fPos.inn++; entered.push(def.myPosition); }
        }
        if (g.field && !entered.includes('P') && def.pitcher.me) { ownField(g, def, 'P').inn++; entered.push('P'); }
        var pit = def.pitcher, bat = off.lineup[off.idx % off.lineup.length];
        off.idx++;
        if(g.trackRanks)rankTrack(g,1-side,pit,st.bases);
        stealTry(rng, st, def, g);
        if (st.outs >= 3) break;
        var before = g.score ? leader(g) : 0;
        // 9회 이후 1~3점 차를 지키는 리그 투수의 부담: 실제 블론세이브만큼 뒤집히게 타선 기복에 더한다(내 투수 제외).
        var hold = def.staffed && g.score && !pit.me && g.inning >= E.innings && inRange(g.score[1 - side] - g.score[side], [1, 3]);
        var highPressure=g.score&&g.inning>=7&&Math.abs(g.score[0]-g.score[1])<=3&&(st.bases[1]||st.bases[2]);
        var pitForPA=highPressure?Object.assign({},pit,{control:pit.control+(globalThis.N9CareerStat.value(pit,'mental')-70)*.04}):pit;
        // Preserve mutable pitch/record counters in the real pitcher object.
        var origCtl=pit.control;if(highPressure)pit.control=pitForPA.control;
        var ev;try{ev=plateAppearance(rng, bat, pit, num(off.form, 0) + (hold ? num(AU.clutch, 0) : 0),def);}finally{pit.control=origCtl;}
        var adv = advance(rng, st, ev, bat);
        if (g.field && ['GO','IF','FO','LO','IFH','OFHIT'].includes(ev.how)) {
          var field = ownField(g, def, ev.fielder);
          if (field) { field.n++; if (adv.outs > 0 && ev.res === 'OUT') field.out++; }
        }
        st.outs += adv.outs; pit.outs += adv.outs;
        runs += adv.runs.length;
        events.push({ res: ev.res, dp: adv.dp, runs: adv.runs.length });
        var bl = g.lines[bat.id] || (g.lines[bat.id] = emptyBat());
        recBat(bl, ev, adv);
        adv.runs.forEach(function (r) { var rl = g.lines[r.id] || (g.lines[r.id] = emptyBat()); rl.r++; });
        var pl = g.plines[pit.id] || (g.plines[pit.id] = emptyPit());
        recPit(pl, ev, adv);
        def.allowed += adv.runs.length;
        if (pit === def.starter) def.starterRuns += adv.runs.length;
        if (g.score) { g.score[side] += adv.runs.length; checkLead(g, before, side); if(g.trackRanks)rankSwing(g,before,side,pit.id); }
      }
      return { runs: runs, events: events, outs: st.outs };
    }

    // 도루 시도와 성공: 주력에 따라 완만하게 늘고 아주 빠른 선수는 상한(maxTry·maxSafe) 부근에 머문다.
    function stealRate(v) { var S = E.steal; return clamp(S.floor + Math.pow(Math.max(0, v - S.from) / 50, S.curve) * S.tryPer, 0, S.maxTry); }
    function stealSafe(v) { var S = E.steal; return clamp(S.base + (v - S.from) * S.per, 0.5, S.maxSafe); }
    function stealRateFor(r){var a=globalThis.N9CareerStat.value(r,'acceleration');return clamp(stealRate(r.speed)*(1+((Number.isFinite(a)?a:70)-70)*.008)*(r.runningModel?.attempt||1),0,E.steal.maxTry);}
    function stealSafeFor(r,p,def){var ns=globalThis.N9CareerStat,catcher=(def&&def.lineup||[]).find(function(x){return x.pos==='C'}),a=num(ns.value(r,'acceleration'),70),pick=num(ns.value(p,'pickoff'),70),arm=num(ns.value(catcher,'throwPower'),70);return clamp(stealSafe(r.speed)+(r.gearSteal||0)+(a-70)*.0016-(pick-70)*.0012-(arm-70)*.0014+(r.runningModel?.bonus||0),.3,r.gearSteal?.98:.95);}
    function stealTry(rng, st, def, g) {
      var B = st.bases, r = B[0];
      if (!r || B[1] || st.outs >= 2 || !rng.chance(stealRateFor(r))) return;
      var rl = g.lines[r.id] || (g.lines[r.id] = emptyBat());
      var catcher = ownField(g, def, 'C');
      if (catcher) catcher.n++;
      if (rng.chance(stealSafeFor(r,def.pitcher,def))) { rl.sb++; B[1] = r; B[0] = null; }
      else {
        if (catcher) catcher.out++;
        rl.cs++; B[0] = null; st.outs++; def.pitcher.outs++;
        var pl = g.plines[def.pitcher.id] || (g.plines[def.pitcher.id] = emptyPit()); pl.outs++;
      }
    }

    // ---- 팀 구성 (내 선수 넣기) ----
    // 오늘 내 선수가 하는 일: bat(타석), start(선발), relief(불펜 대기 보직)
    function todayJob(ctx) {
      var pl = ctx.player, role = pl.role, gameNo = num(ctx.gameNo, 0), job = { bat: false, start: false, relief: null, spec: null };
      if (role === 'B' || role === 'TW') job.bat = true;
      if (role === 'TW') { job.start = gameNo % num(tuning.twoWay && tuning.twoWay.startEvery, 6) === 0; return job; }
      if (role !== 'P') return job;
      var spec = (E.roles && E.roles[pl.prole]) || (E.roles && E.roles.SP) || { start: true, every: 5 };
      if (spec.start && gameNo % Math.max(1, ctx.post ? spec.every - 1 : spec.every) === 0) { job.start = true; job.spec = spec; return job; }
      if (spec.inn && num(ctx.rest, 0) < num(E.maxStraight, 3)) job.relief = spec;
      return job;
    }
    function startEvery(pl) {
      if (pl.role === 'TW') return num(tuning.twoWay && tuning.twoWay.startEvery, 6);
      var spec = pl.role === 'P' && E.roles && (E.roles[pl.prole] || E.roles.SP);
      return spec && spec.start ? num(spec.every, 5) : 0;
    }
    function today(ctx) { return ctx && ctx.player && ctx.playing ? todayJob(ctx) : null; }

    function teamFor(id, ctx, gameNo) {
      var s = staff[id], meHere = ctx && ctx.player && ctx.playerTeam === id && ctx.playing;
      var mine = meHere ? (ctx.playerStats || ctx.player.stats || {}) : null, job = meHere ? todayJob(ctx) : {};
      var key = ctx && !ctx.post ? ctx.seasonKey : null;
      var lineup = fit(s.bats.concat(s.bench), key, gameNo || 0, E.lineup).slice(0, E.lineup).map(function (p) { return key == null ? batterOf(p) : rankRunner(p); });
      if (job.bat) {
        lineup.sort(function (a, b) { return batVal(b) - batVal(a); });
        lineup.pop();
        var me = meBatter(mine,ctx.player);
        var at = 0; while (at < lineup.length && batVal(lineup[at]) > batVal(me)) at++;
        lineup.splice(Math.min(at, E.lineup - 1), 0, me);
      }
      var every = ctx && ctx.player && ctx.playerTeam === id ? startEvery(ctx.player) : 0;
      var start = job.start ? null : starterFor(s, key, gameNo, every);
      var starter = job.start ? mePitcher(mine, ctx.player) : pitcherOf(start);
      // 내 선수가 선발진에 들어가면 동료 선발의 순번이 한 칸씩 밀린다
      if (start && AU.starterByRot) starter.rotAdj = every === s.sp.length && rotOf[start.id] != null ? num(AU.starterByRot[Math.min(4, rotOf[start.id] + 1)], 0) : byRot(AU.starterByRot, start);
      if (job.start && job.spec && job.spec.outs) starter.limit = { outs: job.spec.outs, pc: job.spec.pc || 99 };
      var t = { id: id, lineup: lineup, idx: 0, starter: starter, pitcher: starter, pen: penFor(s, key, gameNo || 0, start).map(function (x) { return { p: pitcherOf(x.p), slot: x.slot, tired: x.tired }; }), staffed: key != null, allowed: 0, starterRuns: 0, used: [starter], meRelief: null };
      // 정규시즌 경기별 타선 기복: 안타가 몰리는 날과 막히는 날(표준점수). 컨택·파워와 수비 범위에 반영한다. 시즌 씨앗으로 정해지고 난수 흐름은 건드리지 않는다.
      if (key != null && AU.day) { var u = 0; for (var q = 0; q < 6; q++) u += hashStr('day' + q + ':' + key + ':' + id + ':' + (gameNo || 0)) % 1000 / 1000; t.form = (u - 3) * Math.SQRT2; }
      // 한국시리즈 1위 보정: 내 선수를 뺀 동료·상대 능력치만 옮긴다(내 능력치는 그대로)
      if (ctx && ctx.edge && ctx.edge.engine) {
        var shift = ctx.edge.team === id ? ctx.edge.engine : -ctx.edge.engine;
        t.lineup.forEach(function (b) { if (!b.me) { b.contact += shift; b.power += shift; } });
        [starter].concat(t.pen.map(function (x) { return x.p; })).forEach(function (p) { if (!p.me) { p.control += shift; p.stuff += shift; } });
      }
      if (job.bat && ctx.player.position !== 'P' && AWARD_FIELDERS.includes(ctx.player.position)) t.myPosition = ctx.player.position;
      if (job.relief) {
        var mp = mePitcher(mine, ctx.player);
        mp.limit = { outs: job.relief.outs || 3, pc: job.relief.pc || 35 };
        t.meRelief = { pit: mp, spec: job.relief, used: false };
      }
      return t;
    }

    // ---- 한 경기 ----
    function playGame(rng, home, away, ctx) {
      real.enginePark(parkOf(home, ctx));
      var gameNo = num(ctx && ctx.gameNo, 0);
      var g = {
        teams: ctx && ctx.seasonKey != null && !ctx.post
          ? [teamFor(away, ctx, home === ctx.playerTeam ? num(ctx.oppGameNo, gameNo + 2) : gameNo), teamFor(home, ctx, home === ctx.playerTeam ? gameNo : num(ctx.oppGameNo, gameNo + 2))]   // 두 팀 모두 자기 팀 경기 순번으로 선발을 정한다
          : [teamFor(away, ctx, gameNo), teamFor(home, ctx, gameNo + 2)], lines: Object.create(null), plines: Object.create(null),
        trackRanks: !(ctx && ctx.post), score: [0, 0], inning: 1, winCand: [null, null], lossCand: [null, null], meIn: null, field: ctx && ctx.playing && !ctx.post ? Object.create(null) : null
      };
      g.winCand = [g.teams[0].starter, g.teams[1].starter];
      var maxInn = E.innings + E.extraInnings, inning = 1;
      for (; inning <= maxInn; inning++) {
        g.inning = inning;
        halfInning(rng, g, 0);
        if (inning >= E.innings && g.score[1] > g.score[0]) break;
        var need = inning >= E.innings ? g.score[0] - g.score[1] + 1 : null;
        halfInning(rng, g, 1, { walkoffNeed: need });
        if (inning >= E.innings && g.score[0] !== g.score[1]) break;
      }
      var score = g.score, res = { hs: score[1], as: score[0], innings: Math.min(inning, maxInn) };
      if (!(ctx && ctx.post)) {
        rankCollect(home, away, g);
        // 리그 환경 누적(두 팀 모두 같은 엔진으로 뛴 정규시즌 경기)
        Object.keys(g.lines).forEach(function (k) { addInto(season.env.bat, g.lines[k]); });
        Object.keys(g.plines).forEach(function (k) { addInto(season.env.pit, g.plines[k]); });
      }
      if (!(ctx && ctx.playing && ctx.playerTeam)) return res;
      var mySide = ctx.playerTeam === home ? 1 : 0, myTeam = g.teams[mySide];
      var won = score[mySide] > score[1 - mySide], lost = score[mySide] < score[1 - mySide];
      var dst = ctx.post ? season.post : partFor(ctx.playerTeam);
      res.me = { pitched: false };
      if (g.field && Object.keys(g.field).length) res.me.field = g.field;
      if (g.lines.me) { var bl = g.lines.me; bl.g = 1; addInto(dst.bat, bl); res.me.bat = bl; }
      if (g.plines.me) {
        var pl = g.plines.me, mp = myTeam.used.filter(function (p) { return p.me; })[0];
        pl.g = 1; res.me.pitched = true;
        if (myTeam.starter.me) { pl.gs = 1; if (myTeam.used.length === 1) { pl.cg = 1; if (score[1 - mySide] === 0) pl.sho = 1; } }
        // 노히트노런: 혼자 9이닝 이상 던지고 안타·실점 0 / 퍼펙트게임: 거기에 볼넷·몸에 맞는 공·실책 출루도 0(상대 타자 수 = 잡은 아웃 수)
        if (pl.cg && pl.outs >= 27 && pl.h === 0 && pl.r === 0) { pl.nh = 1; if (pl.bb + pl.hbp === 0 && pl.tbf <= pl.outs) pl.pg = 1; }
        // 승: 마지막으로 앞서기 시작한 순간 투수(선발이 아웃 15개를 못 채웠으면 다음 투수), 패: 그때 상대 쪽 투수
        var wc = g.winCand[mySide];
        if (won && wc && wc === myTeam.starter && wc.outs < E.winOuts) wc = myTeam.used[1] || null;
        if (won && wc && wc.me) pl.w = 1;
        if (lost && g.lossCand[mySide] && g.lossCand[mySide].me) pl.l = 1;
        if (g.meIn) {
          var lead0 = g.meIn.lead, finished = myTeam.pitcher.me, save = lead0 >= 1 && lead0 <= 3;
          if (save) pl.svo = 1;
          if (save && g.meIn.blown) pl.bs = 1;
          else if (save && finished && won) pl.sv = 1;
          else if (save && !finished && mp.outs >= 1) pl.hld = 1;
        }
        pl.pc = mp ? mp.pc : 0;
        addInto(dst.pit, pl);
        if (mp) addPitches(dst.pitches, mp.log);
        res.me.pit = pl;
      }
      return res;
    }

    function simGame(home, away, ctx) {
      if (!ctx || !ctx.rng) throw new TypeError('engine: ctx.rng');
      var t = ctx.playerTeam;
      if (!t || (t !== home && t !== away) || !has(staff, home) || !has(staff, away)) return null;
      return playGame(ctx.rng, home, away, ctx);
    }

    // ---- 이벤트 상황 ----
    // Event prelude. Replay a bounded number of real plate appearances using the same
    // pitch/advance rules as the season sim, but never touch its season accumulator.
    // Teams supplied by the caller are the actual native-game lineup and pitching staff.
    function eventHistory(rng, source, o) {
      var innings = clamp(o.inning | 0, 2, 9), half = o.half ? 1 : 0;
      var mine = o.mine === 1 ? 1 : 0, batting = o.side === 'B', actor = o.actorId;
      var preKinds = Array.isArray(o.cyclePre) ? o.cyclePre.slice(0, 3) : [];
      var pByName = Object.create(null);
      PT.list.forEach(function (p) { pByName[p.label === '너클' ? '너클볼' : p.label] = p.id; });
      if (!rng || !Array.isArray(source) || source.length !== 2 || source.some(function (t) { return !t || t.lineup.length !== 9 || !t.pitcher; })) return null;
      var frameCount = (innings - 1) * 2 + half;
      var endBoards = (o.targetBoard || []);
      var exactDiff = Number.isFinite(o.scoreDiff);
      var want = o.bases.map(Boolean).map(Number).join('');
      var partial = { '000': [], '100': ['1B'], '010': ['2B'], '001': ['3B'], '110': ['1B','BB'], '101': ['3B','BB'], '011': ['1B','2B'], '111': ['1B','BB','BB'] }[want];
      var toPlay = Array.from({ length: clamp(o.outs | 0, 0, 2) }, function () { return 'K'; }).concat(partial);
      function startData() {
        var teams = source.map(function (t) {
          var all = [t.pitcher].concat(t.bullpen || []);
          var arms = all.filter(function (p) { return !o.incomingId || p.id !== o.incomingId; }).map(function (p) {
            var data = pitcherOf(p, false);
            data.role = p.role; data.stamina = num(p.stamina, 60);
            return data;
          });
          if (!arms.length) return null;
          // Use bullpen arms before another rotation starter.
          var pen = arms.slice(1).sort(function (a, b) { return (a.role === 'SP') - (b.role === 'SP'); });
          return { lineup: t.lineup.map(function (b) { return batterOf(Object.assign({}, b, { speed: num(b.careerSpeed, num(b.speed, num(b.speed0, 50))) })); }),
            starter: arms[0], pitcher: arms[0], pen: pen, used: [arms[0]], idx: 0, ls: [], hits: 0, starterRuns: 0 };
        });
        if (teams.some(function (t) { return !t; })) return null;
        return { teams: teams, score: [0, 0], bats: Object.create(null), pits: Object.create(null), paLog: Object.create(null), frames:[] };
      }
      var LABELS = { 'K':'삼진', 'BB':'볼넷', 'HBP':'사구', '1B':'안타', '2B':'2루타', '3B':'3루타', 'HR':'홈런' };
      function one(g, off, state, forced, guardPerfect, wantedBases, noExtras) {
        var t = g.teams[off], d = g.teams[1 - off];
        var p = d.pitcher, b = t.lineup[t.idx % 9], code = forced;
        // In a no-hit attempt, no prior PA may turn into a hit. Perfect bids may not allow a runner either.
        var ev, before = p.pc;
        if (code) {
          // These preconditioned PAs model the set piece (e.g. inherited loaded bases).
          // Simulate their pitch workload without repeatedly running batted-ball physics.
          var low = code==='K' ? 3 : code==='BB' ? 4 : 1;
          var count = low + rng.int(0,code==='K'||code==='BB' ? 3 : 5);
          for (var pn=0;pn<count;pn++) {
            var strikes=Math.min(2,pn), balls=Math.min(3,Math.max(0,pn-2));
            throwPitch(rng,p,selectPitch(rng,p,strikes),aiAim(rng,balls,strikes));
          }
          ev={res:code,how:code==='OUT' ? (noExtras ? 'IF' : 'FO') : null,type:code==='OUT' ? 'fb' : null};
        } else {
          for (var tries = 0; tries < (guardPerfect ? 3 : 1); tries++) {
            p.pc = before;
            ev = plateAppearance(rng,b,p);
            if (!guardPerfect || !isHit(ev.res) && (guardPerfect!=='perfect' || ev.res==='OUT' || ev.res==='K')) break;
          }
        }
        if (guardPerfect && (isHit(ev.res) || guardPerfect === 'perfect' && ev.res !== 'K' && ev.res !== 'OUT'))
          ev = { res: 'OUT', how: 'FO', type: 'fb' };
        var b0 = state.bases.slice(), adv = advance(rng, state, ev, b), tries2;
        if (noExtras && adv.runs.length && ev.res === 'OUT') {
          state.bases = b0.slice();
          ev = {res:'OUT',how:'IF',type:'fb'};
          adv = advance(rng,state,ev,b);
        }
        if (wantedBases) {
          for (tries2 = 0; tries2 < 5 && state.bases.map(Boolean).map(Number).join('') !== wantedBases; tries2++) {
            state.bases = b0.slice(); adv = advance(rng, state, ev, b);
          }
          // Double into the alley: a first-base runner stops at third for this set piece.
          if (state.bases.map(Boolean).map(Number).join('') !== wantedBases && wantedBases === '011' && b0[0]) {
            state.bases = [null,b,b0[0]]; adv = { runs: [], outs: 0, dp:false, tp:false,sf:false };
          }
        }
        t.idx++;
        state.outs += adv.outs; p.outs += adv.outs;
        var bl = g.bats[b.id] || (g.bats[b.id] = emptyBat());
        var pl = g.pits[p.id] || (g.pits[p.id] = emptyPit());
        bl.g = 1;
        recBat(bl, ev, adv); recPit(pl, ev, adv);
        // Keep responsibility for inherited runners when a pitcher changes mid-frame.
        pl.r -= adv.runs.length; pl.er -= adv.runs.length;
        adv.runs.forEach(function (r) {
          var own = state.origins[r.id] || p, prev = g.pits[own.id] || (g.pits[own.id] = emptyPit());
          prev.r++; prev.er++;
          var rr = g.bats[r.id] || (g.bats[r.id] = emptyBat()); rr.r++;
          delete state.origins[r.id];
        });
        if (state.bases.indexOf(b) >= 0) state.origins[b.id] = p;
        if (isHit(ev.res)) t.hits++;
        g.score[off] += adv.runs.length;
        t.ls[t.ls.length - 1] += adv.runs.length;
        if (p === d.starter) d.starterRuns += adv.runs.length;
        var lang = LABELS[ev.res] || (adv.dp ? '병살' : adv.sf ? '희생플라이' : ev.how === 'GO' ? '땅볼' : '뜬공');
        (g.paLog[b.id] || (g.paLog[b.id] = [])).push(lang);
      }
      function pitching(g, defense, state) {
        var d = g.teams[defense], p = d.pitcher, start = p === d.starter;
        if (!d.pen.length || o.keepStarter && defense === mine) return;
        var threshold = start ? clamp(Math.round(E.starterPitches * (0.74 + p.stamina / 220)), 68, 125) : E.relieverPitches;
        // Permit a stranding-the-runners swap in the middle of an inning; prefer a fresh inning.
        if (p.pc >= threshold && (state.outs === 0 && !state.bases.some(Boolean) || p.pc >= threshold + 9) || start && d.starterRuns >= E.starterHook) {
          d.pitcher = d.pen.shift(); d.used.push(d.pitcher);
        }
      }
      function cyclePlan(slot) {
        // Conditioning the lineup through 6/8 is easier and faster than searching for
        // an exact tie, batting-order position and 2/3 unique hits all at once.
        var total = preKinds.length * 9 + slot, frames = innings - 1;
        var extra = total - frames * 3, at = 0, done = 0, result = [];
        for (var j=0;j<frames;j++) {
          var reach = Math.ceil(extra / (frames-j)), len = 3+reach;
          var own = Array.from({length:len}, function (_,i) { return (at+i)%9===slot ? i : -1; }).filter(function (i) { return i>=0; });
          if (!reach && own.length) { reach=1; len++; }
          var tags = Array.from({length:len}, function () { return null; });
          if (own.length) { tags[own[0]]=preKinds[done++]; reach--; }
          var filled=0;
          for(var i=0;i<len&&filled<reach;i++)if(tags[i]===null){tags[i]='BB';filled++;}
          at+=len; extra-=len-3;
          result.push(tags.map(function (x) { return x || (rng.chance(.42)?'K':'OUT'); }));
        }
        return at===total && done===preKinds.length ? result : null;
      }
      function play(scripted, cycleScript) {
        var g = startData(); if (!g) return null;
        var ownLine = g.teams[mine].lineup, pinchSide = batting && !o.pinch && !!actor;
        var actorSlot = ownLine.findIndex(function (b) { return b.id === actor; });
        var plan = cycleScript && cyclePlan(actorSlot);
        if (cycleScript && !plan) return null;
        var priorKinds = preKinds.slice(), state;
        for (var frame = 0; frame <= frameCount; frame++) {
          var side = frame % 2, defense = 1 - side, t = g.teams[side], last = frame === frameCount;
          state = { outs: 0, bases: [null, null, null], origins: Object.create(null) };
          t.ls.push(0);
          if (last) {
            toPlay.forEach(function (res, i) {
              one(g, side, state, res, null, i === toPlay.length - 1 ? want : null);
            });
            break;
          }
          if (plan && side === mine) {
            plan[t.ls.length-1].forEach(function (res) {
              pitching(g, defense, state);
              if (t.lineup[t.idx%9].id===actor && isHit(res)) priorKinds.shift();
              one(g,side,state,res,null,null);
            });
          }
          var cap = 0, protect = defense === mine && o.keepStarter ? o.bid : null;
          var finishScript = scripted;
          var need = finishScript && typeof endBoards[side]?.[t.ls.length - 1] === 'number' ? endBoards[side][t.ls.length - 1] : null;
          if (plan && side !== mine) need = frame===frameCount-1 ? Math.max(0,g.score[mine]-g.score[side]-(o.scoreDiff||0)) : 0;
          while (state.outs < 3 && cap++ < 33) {
            pitching(g, defense, state);
            var b = t.lineup[t.idx % 9];
            var wanted = null;
            if (need !== null) {
              // Fallback maintains exact inning scores only by recording scoring PAs.
              if (t.ls[t.ls.length - 1] < need) wanted = 'HR';
              else if (state.outs === 0 && !state.bases.some(Boolean) && rng.chance(.63)) wanted = 'BB';
              else wanted = rng.chance(.35) ? 'K' : 'OUT';
            }
            if (side === mine && b.id === actor && priorKinds.length) {
              // In a constrained score replay, a possible prior HR needs one scoring run.
              if (need === null || priorKinds[0] !== 'HR' || t.ls[t.ls.length - 1] < need) wanted = priorKinds.shift();
            } else if (side === mine && b.id === actor && preKinds.length) {
              wanted = rng.chance(.45) ? 'K' : 'OUT';
            }
            if (protect === 'nohit' && !g.score[side] && frame === (defense === 1 ? 0 : 1) && cap === 1) wanted = 'BB';
            if (protect === 'cg' && (need===null || need===0) && frame === (defense === 1 ? 0 : 1) && cap === 1) wanted = '1B';
            one(g, side, state, wanted, protect === 'nohit' || protect === 'perfect' ? protect : null, null, need!==null && t.ls[t.ls.length-1]>=need);
          }
          g.frames.push({ n:1+Math.floor(frame/2),side:side,r:t.ls[t.ls.length-1],h:t.hits,
            bb:t.lineup.reduce(function (v,b) { var line=g.bats[b.id];return v+(line ? line.bb+line.hbp : 0); },0) });
        }
        var cur = g.teams[half].idx % 9, meUp = pinchSide && !o.running ? cur === actorSlot : !pinchSide || state.bases[0]?.id === actor;
        g.match = meUp && !priorKinds.length;
        g.actorSlot = actorSlot;
        g.cur = cur; g.state = state;
        return g;
      }
      // Two histories at most: one natural replay and a conditioned replay only
      // when the score needs to match a scripted situation. Cycle is conditioned once.
      var best = preKinds.length ? play(true,true) : play(false,false);
      if (!best) return null;
      if (!preKinds.length && (exactDiff && best.score[mine] - best.score[1 - mine] !== o.scoreDiff ||
          half && innings===9 && best.score[1]>best.score[0])) {
        var scriptedBest = play(true,false);
        if (scriptedBest && (!exactDiff || scriptedBest.score[mine] - scriptedBest.score[1-mine]===o.scoreDiff)) best=scriptedBest;
      }
      var matchTeam = best.teams[half];
      function exchange(idA, idB) {
        if (idA === idB || idA == null || idB == null) return;
        [best.bats,best.paLog,best.state.origins].forEach(function (x) { var v=x[idA]; x[idA]=x[idB]; x[idB]=v; });
        best.state.bases = best.state.bases.map(function (b) {
          return !b ? null : b.id===idA ? matchTeam.lineup.find(function (p) { return p.id===idB; }) : b.id===idB ? matchTeam.lineup.find(function (p) { return p.id===idA; }) : b;
        });
      }
      if (batting && !o.pinch && !best.match && !preKinds.length && matchTeam.lineup.some(function (b) { return b.id === actor; })) {
        var target = o.running ? best.state.bases[0] : matchTeam.lineup[best.cur];
        if (target) { exchange(target.id, actor); best.swap = [target.id, actor]; }
      }
      var who = best.teams.map(function (t) {
        return { ls: t.ls, hits:t.hits, idx:t.idx % 9, pitcher:t.pitcher.id,
          used:t.used.map(function (p) { var st=best.pits[p.id] || emptyPit(); return { id:p.id, pc:p.pc, stats:st }; }) };
      });
      return { teams:who, batting:best.bats, log:best.paLog, frames:best.frames, outs:best.state.outs,
        bases:best.state.bases.map(function (b) { return b ? { id:b.id, pitcher:best.state.origins[b.id]?.id || best.teams[1 - half].pitcher.id } : null; }),
        cycleReady: !preKinds.length || best.match, swap:best.swap||null };
    }

    function opponentOf(ctx) {
      var ids = Object.keys(staff).filter(function (id) { return id !== ctx.playerTeam; });
      return ids[ctx.rng.int(0, ids.length - 1)];
    }
    function momentSide(ctx) {
      var role = ctx.player && ctx.player.role, m = (ctx.event && ctx.event.moment) || {};
      if (role === 'TW') return m.side === 'P' || m.side === 'B' ? m.side : (m.type === 'relief' || m.type === 'save' || m.type === 'strikeout' ? 'P' : 'B');
      return role === 'P' ? 'P' : 'B';
    }
    // 주자 배치: 'none'·'first'·'second'·'third'·'first_second'·'first_third'·'second_third'·'loaded', 'any'(8가지 중 무작위), 또는 그 이름들의 배열(하나를 고름)
    var BASES = { none: [0, 0, 0], first: [1, 0, 0], second: [0, 1, 0], third: [0, 0, 1], first_second: [1, 1, 0], first_third: [1, 0, 1], second_third: [0, 1, 1], loaded: [1, 1, 1] };
    var ANY = ['none', 'none', 'first', 'first', 'second', 'third', 'first_second', 'first_third', 'second_third', 'loaded'];
    function basesOf(rng, spec) {
      var k = spec === 'any' ? ANY[rng.int(0, ANY.length - 1)] : Array.isArray(spec) && spec.length ? spec[rng.int(0, spec.length - 1)] : spec;
      if (k === 'any') k = ANY[rng.int(0, ANY.length - 1)];
      var b = has(BASES, k) ? BASES[k] : BASES.none;
      return [!!b[0], !!b[1], !!b[2]];
    }
    // 상황 준비: 직접 플레이와 자동 플레이가 같은 출발점을 쓴다
    function setupMoment(ctx) {
      var rng = ctx.rng, m = (ctx.event && ctx.event.moment) || {}, me = ctx.playerStats || (ctx.player && ctx.player.stats) || {};
      var opp = ctx.quickOpponent && has(staff, ctx.quickOpponent) ? ctx.quickOpponent : opponentOf(ctx);
      // 기존 상대 추첨까지의 난수 순서는 유지하고, 실제 경기와 같은 대진·구장을 사용한다.
      var fixture = ctx.fixture && has(staff, ctx.fixture.opponent) ? ctx.fixture : null;
      if (fixture) opp = fixture.opponent;
      real.enginePark(ctx.playerTeam ? parkOf(fixture ? fixture.home : ctx.playerTeam, ctx) : null);
      var scale = ctx.hs ? num(tuning.hs && tuning.hs.oppScale, 0.8) : 1;
      var outs = Array.isArray(m.outs) ? rng.int(m.outs[0], m.outs[1]) : num(m.outs, 0);
      var starter = isStart(m) && momentSide(ctx) === 'P';
      // 선발 상황(6회 위기·9회 완투 도전)의 주자는 내 선수가 내보낸 주자라 실점이 내 몫(inh 없음)
      var dummy = function (sp) { var d = batterOf({ id: 'r', contact: 50, power: 50, speed: sp }); d.inh = !starter; return d; };
      var side = momentSide(ctx), on = basesOf(rng, m.bases);
      var bases = on.map(function (x, i) { return x ? dummy(i === 0 ? 50 : 55) : null; }), loaded = on[0] && on[1] && on[2];
      var o = { m: m, side: side, isAway: !!fixture && fixture.away === ctx.playerTeam, loaded: loaded, opp: opp, lead: Math.max(1, num(m.scoreDiff, 1)), on: on.filter(Boolean).length, outs0: outs };
      if (starter) {
        o.starter = true;
        o.lead = m.type === 'complete' ? rng.int(1, 4) : rng.int(0, 3);   // 내 팀 리드(완투 도전은 앞선 상황, 6회 위기는 동점~3점 차)
        o.pre = preStart(rng, me, m, on);
      }
      if (side === 'B') {
        var rp = staff[opp].rp;
        o.pit = pitcherOf(rp[rng.int(0, rp.length - 1)]);
        o.pit.control *= scale; o.pit.stuff *= scale;
        o.bat = meBatter(me,ctx.player);
      } else {
        o.lineup = staff[opp].bats.map(function (p) { var b = batterOf(p); b.contact *= scale; b.power *= scale; return b; });
        o.idx = rng.int(0, 8);
        o.pit = mePitcher(me, ctx.player);
        if (o.pre) o.pit.pc = o.pre.pc;   // 앞 이닝 투구 수만큼 지친 상태로
      }
      o.st = { outs: outs, bases: bases };
      return o;
    }
    // v10 안타 반응 단계: 안타 < 적시타 < 적시 2·3루타 < 홈런 < 끝내기 안타 < 끝내기 홈런
    //  끝내기: 9회 이후 상황(이벤트 inning ≥ 9, scoreDiff = 내 팀 점수 차)에서 이번 타석 득점으로 앞서면
    function batOutcome(r, adv, o) {
      var m = (o && o.m) || {}, n = adv && adv.runs ? adv.runs.length : 0;
      var wo = !(o && o.isAway) && num(m.inning, 0) >= 9 && typeof m.scoreDiff === 'number' && m.scoreDiff + n > 0;
      if (r.res === 'HR') return wo ? 'walkoff_hr' : 'hr';
      if (isHit(r.res)) return wo ? 'walkoff_hit' : (r.res === '2B' || r.res === '3B') ? 'xbh' : n > 0 ? 'hit_rbi' : 'hit';
      // v10 안타가 아니어도 경기를 끝낸 타점(끝내기 밀어내기·희생플라이·땅볼 타점)은 적시타와 같은 반응. 병살 타점은 제외
      if (wo && n > 0 && !(adv && adv.dp)) return 'hit_rbi';
      if (r.res === 'BB' || r.res === 'HBP') return 'walk';
      if (adv && adv.dp) return 'gidp';
      if (adv && (adv.sf || (adv.runs && adv.runs.length))) return 'sac';   // 희생플라이·타점 난 범타는 희생타(병살 타점만 제외)
      return 'out';
    }
    // ---- 선발 투수 상황(보직 '클래식 선발') ----
    //  start_jam: 6회 주자 있는 위기(앞 5이닝은 내가 던진 것으로 만든다), complete: 9회 완투 도전(앞 8이닝, 도전 종류 bid:
    //  'cg' 완투·완봉, 'nohit' 8회까지 노히트, 'perfect' 8회까지 퍼펙트). 앞 이닝 기록은 능력치로 만든 추정 줄(pre).
    function isStart(m) { return !!m && (m.type === 'start_jam' || m.type === 'complete'); }
    function preStart(rng, me, m, onBase) {
      var ctl = num(me.control, 50), stf = num(me.stuff, 50), q = (ctl + stf) / 2;
      var inn = m.type === 'complete' ? 8 : 5, bid = m.type === 'complete' ? (m.bid || 'cg') : null;
      var pre = emptyPit(), pois = function (l) { return rng.poisson(Math.max(0.02, l)); };
      pre.outs = inn * 3;
      if (bid !== 'perfect') {
        pre.bb = Math.min(bid === 'nohit' ? 3 : 6, pois(inn * (0.42 - (ctl - 50) * 0.004)));
        pre.hbp = rng.chance(0.12) ? 1 : 0;
      }
      if (!bid || bid === 'cg') {
        pre.h = pois(inn * (1.0 - (q - 50) * 0.008));
        pre.hr = Math.min(pre.h, pois(inn * (0.11 - (stf - 50) * 0.0012)));
        pre.r = Math.min(pre.h + pre.bb + pre.hbp, Math.max(pre.hr, pois(inn * (0.42 - (q - 50) * 0.005))));
        if (bid === 'cg') pre.r = Math.min(pre.r, rng.chance(0.5) ? 0 : 2);   // 완투 도전은 8회까지 0~2실점
        pre.er = pre.r;
      }
      if (bid === 'cg') pre.h = Math.max(1, pre.h);   // 완투 도전은 안타를 맞은 경기(노히트는 따로 도전)
      if (bid === 'nohit' && pre.bb + pre.hbp === 0) pre.bb = 1;   // 노히트 도전은 주자를 내보낸 경기(퍼펙트는 따로 도전)
      pre.so = pois(inn * (0.55 + (stf - 50) * 0.012));
      // 6회 위기: 지금 나가 있는 주자도 내가 내보낸 주자(안타 60%, 그 밖엔 볼넷)
      for (var i = 0; i < onBase.length; i++) if (onBase[i]) { if (rng.chance(0.6)) pre.h++; else pre.bb++; }
      pre.tbf = pre.outs + pre.h + pre.bb + pre.hbp;
      pre.pc = Math.round(pre.outs * 2.8 + (pre.h + pre.bb + pre.hbp) * 3.2 + pre.so * 1.0 + rng.normal(0, 4));
      pre.so = Math.min(pre.so, pre.outs);
      return pre;
    }
    // 앞 이닝(pre)과 이번 이닝 기록을 합친 선발 한 줄과 결과 키
    function startLine(o, inn, runs, slam) {
      var t = emptyPit();
      addInto(t, o.pre); addInto(t, inn || {});
      t.g = 1; t.gs = 1;
      var k;
      if (o.m.type === 'start_jam') k = o.loaded && slam ? 'grand_slam' : runs === 0 ? 'escape' : runs === 1 ? 'one_run' : 'run';
      else if (runs >= o.lead) k = 'blown';
      else if (num(inn && inn.outs, 0) + o.outs0 < 3) k = 'pulled';
      else {
        t.cg = 1; t.w = 1;
        if (t.r === 0) t.sho = 1;
        if (t.h === 0 && t.r === 0 && t.outs >= 27) { t.nh = 1; if (t.bb + t.hbp === 0 && t.tbf <= t.outs) t.pg = 1; }
        k = t.pg ? 'perfect' : t.nh ? 'nohit' : t.sho ? 'sho' : 'cg';
      }
      return { line: t, outcome: k };
    }
    // 만루 구원·한 이닝 막기·6회 위기는 실점 수로, 리드 지키기(마무리·완투 도전)는 리드를 넘겼는지로 결과 키를 정한다
    function untilLead(o) { return !(o.m.type === 'relief' && o.loaded) && o.m.type !== 'inning' && o.m.type !== 'start_jam'; }
    function pitOutcome(o, runs, slam, inn) {
      if (o.starter) return startLine(o, inn, runs, slam).outcome;
      if (!untilLead(o)) {
        if (o.loaded && slam) return 'grand_slam';
        return runs === 0 ? 'escape' : runs === 1 ? 'one_run' : 'run';
      }
      return runs >= o.lead ? 'blown' : 'save';
    }
    // ---- 이벤트 상황 기록(직접 플레이·자동 결과 모두): 시즌 기록에 더할 한 줄 ----
    //  타자: 그 타석 한 번(타석·타수·안타·2루타·3루타·홈런·타점·득점·볼넷·삼진·병살…)
    //  투수: 등판 1경기 + 아웃·피안타·실점(이미 나가 있던 주자 득점 제외)·탈삼진·투구 수 + 세이브·홀드·블론
    //  세이브 상황: 리드 1~3점, 또는 동점 주자가 누상·타석·대기 타석. 리드를 지키고 아웃 1개 이상이면
    //  9회 이후 경기를 끝냈을 때 세이브, 그 밖엔 홀드. 리드를 잃으면 블론(세이브 기회 포함). 승·패는 경기 결과가 없어 넣지 않는다.
    function momentBat(r, adv, bat) {
      var line = emptyBat();
      recBat(line, r, adv);
      if (adv.runs.indexOf(bat) >= 0) line.r++;
      line.g = 1;
      return line;
    }
    function decide(line, lead, on, runs, outs, endGame) {
      if (!(lead > 0 && (lead <= 3 || lead <= on + 2))) return line;
      if (runs >= lead) { line.bs = 1; line.svo = 1; }
      else if (outs >= 1) { if (endGame) { line.sv = 1; line.svo = 1; } else line.hld = 1; }
      return line;
    }
    function momentPit(o, src, pit, runs, outs, slam) {
      if (o.starter) {
        var sl = startLine(o, src, runs, slam).line;
        sl.pc = num(pit && pit.pc, 0);   // 앞 이닝 투구 수에서 이어 센 값
        sl.pitches = copyLog(pit && pit.log);
        return sl;
      }
      var line = emptyPit();
      addInto(line, src || {});
      line.g = 1; line.pc = num(pit && pit.pc, 0);
      // 9회 이후 리드를 지키고 3아웃을 채우면 경기 끝(마무리)
      var endGame = num(o.m.inning, 0) >= 9 && o.outs0 + outs >= 3;
      decide(line, o.lead, o.on, runs, outs, endGame);
      line.pitches = copyLog(pit && pit.log);
      return line;
    }
    function copyLog(log) { var out = {}; Object.keys(log || {}).forEach(function (id) { out[id] = { n: log[id].n, v: log[id].v }; }); return out; }
    function emit(ctx, line) { if (ctx && typeof ctx.onLine === 'function') { try { ctx.onLine(line); } catch (e) { /* 기록 실패가 결과를 막지 않는다 */ } } }

    function titleLine(ctx, o, line, runs) {
      if (ctx.event && ctx.event.quickTitle) {
        var other = o.pre ? o.pre.r : 2;
        line.titleScore = o.side === 'B'
          ? { us: other + runs, them: other }
          : { us: other + o.lead, them: other + runs };
      }
      return line;
    }

    function playMoment(ctx) {
      var rng = ctx.rng, o = setupMoment(ctx);
      if (o.m.type === 'baserun' && o.side === 'B') {
        // 자동 결과도 주루만. 기존 2루 도루 기본식과 같이 주력이 높을수록 성공한다.
        var sp = clamp(num(o.bat.speed, 50), 1, 120);
        var chance = clamp(0.60 + 0.20 * (sp - 55) / 45, 0.30, 0.90);
        var safe = rng.next() < chance;
        emit(ctx, { side: 'B', runner: true, bat: { sb: safe ? 1 : 0, cs: safe ? 0 : 1 } });
        return safe ? 'steal_safe' : 'steal_out';
      }
      if (o.m.type === 'cycle' && o.side === 'B') {
        var line = emptyBat(), hits = Object.create(null);
        var kinds = ['1B', '2B', '3B', 'HR'], provided = Array.isArray(o.m.cyclePre) ? o.m.cyclePre : [];
        var pre = kinds.filter(function (hit) { return provided.indexOf(hit) >= 0; });
        if (pre.length !== 2 && pre.length !== 3) pre = kinds.slice(0, 2);
        pre.forEach(function (hit) { hits[hit] = true; });
        // 이전 안타는 이벤트 시작 조건이며 시즌 기록에는 이번에 진행한 타석만 적립한다.
        for (var i = pre.length; i < 4; i++) {
          var pa = plateAppearance(rng, o.bat, o.pit), a = advance(rng, { outs: 0, bases: [null, null, null] }, pa, o.bat);
          recBat(line, pa, a);
          if (a.runs.indexOf(o.bat) >= 0) line.r++;
          if (isHit(pa.res)) hits[pa.res] = true;
        }
        line.g = 1;
        emit(ctx, { side: 'B', bat: line });
        return Object.keys(hits).length === 4 ? 'cycle_complete' : 'cycle_missed';
      }
      if (o.side === 'B') {
        var r = plateAppearance(rng, o.bat, o.pit), adv = advance(rng, o.st, r, o.bat);
        emit(ctx, titleLine(ctx, o, { side: 'B', bat: momentBat(r, adv, o.bat) }, adv.runs.length));
        return batOutcome(r, adv, o);
      }
      var g = {
        teams: [{ lineup: o.lineup, idx: o.idx }, { pitcher: o.pit, pen: [], starter: null, used: [o.pit], allowed: 0, starterRuns: 0 }],
        lines: Object.create(null), plines: Object.create(null), score: null
      };
      var half = halfInning(rng, g, 0, { outs: o.st.outs, bases: o.st.bases, noChange: true });
      var slam = half.events.some(function (e) { return e.res === 'HR' && e.runs === 4; });
      emit(ctx, titleLine(ctx, o, { side: 'P', pit: momentPit(o, g.plines[o.pit.id], o.pit, half.runs, half.outs - o.outs0, slam) }, half.runs));
      return pitOutcome(o, half.runs, slam, g.plines[o.pit.id]);
    }

    // 직접 플레이 진행 객체.
    //  타자: next()로 컴퓨터 투수의 공을 받고 swing(dt초, +는 늦음) 또는 take().
    //  투수: pitch(구종 id, {x, y} 조준점)를 부르면 컴퓨터 타자가 대응한다.
    //  끝나면 done=true, outcome에 이벤트 결과 키. auto()는 남은 부분을 자동으로 끝낸다(화면 없을 때·건너뛰기).
    function live(ctx) {
      var rng = ctx.rng, o = setupMoment(ctx), cur = null, mb = emptyBat(), mpl = emptyPit();
      var S = { side: o.side, balls: 0, strikes: 0, outs: o.st.outs, runs: 0, slam: false, done: false, outcome: null, last: null, log: [], lead: o.lead, type: o.m.type || null, post: ctx.post === true };
      if (o.pre) { S.pre = JSON.parse(JSON.stringify(o.pre)); S.bid = o.m.type === 'complete' ? (o.m.bid || 'cg') : null; }
      S.bases = function () { return o.st.bases.map(function (b) { return !!b; }); };
      S.pitches = o.pit.pitches.map(function (x) { return { id: x.id, label: PINFO[x.id].label, dv: num(PINFO[x.id].dv, 0), brk: !!PINFO[x.id].brk, grade:x.grade||'B',u:x.u,v:x.v }; });
      S.velo = o.pit.velo;
      S.batter = function () { return o.side === 'P' ? o.lineup[o.idx % o.lineup.length] : o.bat; };
      S.zone = { x: E.zoneX, low: E.zoneLow, high: E.zoneHigh };
      S.window = function (p) { return timingWindow(clamp(o.bat ? o.bat.contact : 50, 1, 120), p.S); };
      S.foulWindow = function (p) { return S.window(p) * BAL.wF; };
      S.aimSd = function (pitchId) { var q=o.pit.pitches.find(function(x){return x.id===pitchId;});return aimSd(o.pit,o.pit.control+(PITCH_GRADES[q&&q.grade]||PITCH_GRADES.B).control); };
      function finishPA(r) {
        var adv = advance(rng, o.st, r, S.batter());
        o.st.outs += adv.outs; S.outs = o.st.outs;
        S.runs += adv.runs.length;
        if (r.res === 'HR' && adv.runs.length === 4) S.slam = true;
        S.log.push({ res: r.res, runs: adv.runs.length, dp: adv.dp, tp: adv.tp });
        if (adv.tp) S.tp = true;   // v10 삼중살(결과 키는 gidp 그대로, 문구만 바꿈)
        if (o.side === 'B') { recBat(mb, r, adv); if (adv.runs.indexOf(o.bat) >= 0) mb.r++; }
        else recPit(mpl, r, adv);
        S.balls = 0; S.strikes = 0;
        if (o.side === 'B') { S.done = true; S.outcome = batOutcome(r, adv, o); return; }
        o.idx++;
        if (o.st.outs >= 3 || (untilLead(o) && S.runs >= o.lead)) { S.done = true; S.outcome = pitOutcome(o, S.runs, S.slam, mpl); }
      }
      function counted(kind) {
        var p = cur; cur = null;
        if (kind === 'ball') { S.balls++; if (S.balls >= 4) finishPA({ res: 'BB' }); }
        else if (kind === 'strike' || kind === 'whiff') { S.strikes++; if (S.strikes >= 3) finishPA({ res: 'K' }); }
        else if (kind === 'foul') { if (S.strikes < 2) S.strikes++; }
        S.last = { kind: kind, pitch: p, res: S.log.length ? S.log[S.log.length - 1].res : null, pa: S.balls === 0 && S.strikes === 0 };
        return S.last;
      }
      function inplay(r) { var p = cur; cur = null; finishPA({ res: r.res, how: r.how, type: r.type }); S.last = { kind: 'inplay', res: r.res, pitch: p, q: r.q, pa: true }; return S.last; }
      S.next = function () {
        if (S.done || o.side !== 'B') return null;
        cur = throwPitch(rng, o.pit, selectPitch(rng, o.pit, S.strikes), aiAim(rng, S.balls, S.strikes));
        return cur;
      };
      S.take = function () { return cur ? counted(cur.zone ? 'strike' : 'ball') : null; };
      S.swing = function (dt) {
        if (!cur) return null;
        var r = swingAt(rng, o.bat, cur, num(dt, 1));
        return r.kind === 'inplay' ? inplay(r) : counted(r.kind);
      };
      S.pitch = function (pitchId, aim) {
        if (S.done || o.side !== 'P') return null;
        var pick = o.pit.pitches.filter(function (x) { return x.id === pitchId; })[0] || o.pit.pitches[0];
        var a = aim && typeof aim.x === 'number' && typeof aim.y === 'number' && Number.isFinite(aim.x) && Number.isFinite(aim.y)
          ? { x: clamp(aim.x, -0.6, 0.6), y: clamp(aim.y, 0.1, 1.4) } : aiAim(rng, S.balls, S.strikes);
        cur = throwPitch(rng, o.pit, pick, a);
        var bat = S.batter();
        if (!aiSwings(rng, bat, cur, S.balls, S.strikes)) return counted(cur.zone ? 'strike' : 'ball');
        var r = swingAt(rng, bat, cur, aiTiming(rng, bat, cur));
        return r.kind === 'inplay' ? inplay(r) : counted(r.kind);
      };
      // 이 상황에서 낸 기록(시즌 기록에 더할 한 줄). 끝나기 전이면 null
      S.line = function () {
        if (!S.done) return null;
        if (o.side === 'B') { var b = Object.assign({}, mb); b.g = 1; return titleLine(ctx, o, { side: 'B', bat: b }, S.runs); }
        return titleLine(ctx, o, { side: 'P', pit: momentPit(o, mpl, o.pit, S.runs, S.outs - o.outs0, S.slam) }, S.runs);
      };
      S.auto = function () {
        var guard = 0;
        while (!S.done && guard++ < 300) {
          if (o.side === 'B') {
            var p = S.next(); if (!p) break;
            if (aiSwings(rng, o.bat, p, S.balls, S.strikes)) S.swing(aiTiming(rng, o.bat, p)); else S.take();
          } else S.pitch(selectPitch(rng, o.pit, S.strikes).id, null);
        }
        if (!S.done) { S.done = true; S.outcome = o.side === 'B' ? 'out' : pitOutcome(o, S.runs, S.slam, mpl); }
        return S.outcome;
      };
      return S;
    }

    // ---- 시즌 성적 (기록실 계산 함수 그대로) ----
    function upperBat(l) {
      return { PA: l.pa, AB: l.ab, H: l.h, D2: l.d2, D3: l.d3, HR: l.hr, BB: l.bb, HBP: l.hbp, SF: l.sf, R: l.r, SB: l.sb, CS: l.cs, RBI: l.rbi, SO: l.so };
    }
    function upperPit(l) { return { OUT: l.outs, ER: l.er, R: l.r, H: l.h, BB: l.bb, SO: l.so, HR: l.hr, HBP: l.hbp, W: l.w, L: l.l, SV: l.sv, G: l.g, GS: l.gs }; }
    function finite(v, d) { return typeof v === 'number' && Number.isFinite(v) ? Math.round(v * Math.pow(10, d)) / Math.pow(10, d) : null; }

    // FIP = (13HR + 3(BB+HBP) − 2K) / IP + 상수, 상수 = 리그 ERA − 리그 (13HR + 3(BB+HBP) − 2K) / IP
    function fipConst(env) {
      var ip = env.outs / 3;
      if (!ip) return 3.1;
      return env.er * 9 / ip - (13 * env.hr + 3 * (env.bb + env.hbp) - 2 * env.so) / ip;
    }
    function batAdv(b) {
      var out = Object.assign({}, b);
      if (b.pa > 0) { var v = real.bVals(upperBat(b)); out.wrcPlus = finite(v.WRCP, 0); out.war = finite(v.WAR, 2); }
      return out;
    }
    function pitAdv(p, cst) {
      var o = Object.assign({}, p);
      if (p.outs > 0) {
        var pv = real.pVals(upperPit(p)), ip = p.outs / 3;
        o.eraPlus = finite(pv.ERAP, 0); o.war = finite(pv.WAR, 2);
        o.fip = finite((13 * p.hr + 3 * (p.bb + p.hbp) - 2 * p.so) / ip + cst, 2);
      }
      return o;
    }
    function copyPitches(src) { return JSON.parse(JSON.stringify(src || {})); }

    function seasonLine() {
      var env = { bat: { all: upperBat(season.env.bat) }, pit: { all: upperPit(season.env.pit) } };
      real.setLG(real.lgOf(env));
      var cst = fipConst(season.env.pit);
      var bat = emptyBat(), pit = emptyPit(), pitches = {};
      season.parts.forEach(function (pt) { addInto(bat, pt.bat); addInto(pit, pt.pit); addPitches(pitches, pt.pitches); });
      return {
        bat: batAdv(bat), pit: pitAdv(pit, cst), pitches: pitches, fipConst: finite(cst, 2),
        post: { bat: batAdv(season.post.bat), pit: pitAdv(season.post.pit, cst), pitches: copyPitches(season.post.pitches) },
        parts: season.parts.map(function (pt) { return { team: pt.team, bat: batAdv(pt.bat), pit: pitAdv(pt.pit, cst), pitches: copyPitches(pt.pitches) }; })
      };
    }

    function envTotals() { return JSON.parse(JSON.stringify(season.env)); }

    // 이벤트 상황 기록을 시즌 기록에 더한다(정규시즌은 소속 팀 칸, 가을야구는 post).
    //  line: { bat?, pit?(pitches 포함 가능) } — 화면(본게임 경기 화면)에서 온 값일 수 있으므로 숫자 칸만 골라 범위를 확인한다.
    //  opts: { post, team, maxG } — 경기 수(g)는 그 시즌 팀 경기 수(maxG)를 넘지 않게 더한다.
    var MOMENT_MAX = 60;
    function momentNums(src, tmpl) {
      var out = {};
      Object.keys(tmpl).forEach(function (k) {
        var v = src && typeof src === 'object' && has(src, k) ? src[k] : 0;
        out[k] = typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(MOMENT_MAX * (k === 'pc' || k === 'tbf' ? 5 : 1), Math.floor(v)) : 0;
      });
      return out;
    }
    function addMoment(line, opts) {
      if (!line || typeof line !== 'object' || !season) return false;
      opts = opts || {};
      var dst = opts.post ? season.post : (typeof opts.team === 'string' && has(staff, opts.team) ? partFor(opts.team) : null);
      if (!dst) return false;
      var maxG = typeof opts.maxG === 'number' && Number.isFinite(opts.maxG) ? opts.maxG : Infinity;
      function gOf(side) {
        var list = opts.post ? [season.post] : season.parts;
        return list.reduce(function (s, pt) { return s + num(pt[side].g, 0); }, 0);
      }
      var done = false;
      if (line.bat && typeof line.bat === 'object') {
        var b = momentNums(line.bat, emptyBat());
        if (line.runner === true && !b.pa) {
          // 이미 진행 중인 경기의 주루. 타석·타수·출장 경기 수는 올리지 않는다.
          ['sb', 'cs', 'r'].forEach(function (k) { var v = Math.min(1, b[k]); if (v) { dst.bat[k] += v; done = true; } });
        } else if (b.pa > 0) {
          b.g = b.g > 0 && gOf('bat') < maxG ? 1 : 0;
          addInto(dst.bat, b); done = true;
        }
      }
      if (line.pit && typeof line.pit === 'object') {
        var p = momentNums(line.pit, emptyPit());
        if (p.tbf > 0 || p.outs > 0) {
          p.g = gOf('pit') < maxG ? 1 : 0;
          // 선발 상황(6회 위기·완투 도전)만 선발·완투·완봉·노히트노런·퍼펙트·승을 1까지(서로 맞게), 패는 넣지 않는다
          ['gs', 'cg', 'sho', 'nh', 'pg', 'w', 'sv', 'hld', 'bs', 'svo'].forEach(function (k) { p[k] = Math.min(1, p[k]); });
          p.l = 0;
          if (p.outs < 15) p.gs = 0;   // 선발 줄은 앞 5이닝 이상을 담는다(구원 상황 값에 선발이 섞이지 않게)
          if (!p.gs || p.outs < 27) { p.cg = 0; }
          if (!p.cg) { p.sho = 0; p.nh = 0; p.w = p.gs ? 0 : p.w; }
          if (p.gs) { p.w = p.cg; p.sv = 0; p.hld = 0; p.bs = 0; p.svo = 0; } else p.w = 0;
          if (p.sho && p.r > 0) p.sho = 0;
          if (p.nh && (p.h > 0 || p.r > 0)) p.nh = 0;
          if (!p.nh || p.bb + p.hbp > 0 || p.tbf > p.outs) p.pg = 0;
          addInto(dst.pit, p);
          addPitches(dst.pitches, pickPitches(line.pit.pitches));
          done = true;
        }
      }
      return done;
    }

    // 시즌 중간 저장·복원. 복원 값은 저장소에서 온 것이므로 숫자 칸만 골라 범위를 확인한다.
    function exportSeason() {
      var snapshot = JSON.parse(JSON.stringify(season));
      if (ranking.games) {
        function packed(src, keys) {
          return Object.keys(src).map(function (id) { return [id].concat(keys.map(function (k) { return src[id][k]; })); });
        }
        snapshot.ranks = { v: ranking.legacy?1:2, roster: rankRoster, games: ranking.games, teams: Object.assign({}, ranking.teams),
          bat: packed(ranking.bat,ranking.legacy?RANK_BAT_V1:RANK_BAT), pit: packed(ranking.pit,ranking.legacy?RANK_PIT_V1:RANK_PIT) };
      }
      return snapshot;
    }
    function importRanks(snapshot) {
      ranking = emptyRanking();
      if (!snapshot || (snapshot.v !== 1 && snapshot.v !== 2) || snapshot.roster !== rankRoster || !Number.isInteger(snapshot.games) || snapshot.games < 1 || snapshot.games > 1000) return;
      ranking.games = snapshot.games;ranking.legacy=snapshot.v===1;
      Object.keys(staff).forEach(function (id) {
        var n = snapshot.teams && snapshot.teams[id];
        if (Number.isInteger(n) && n >= 1 && n <= ranking.games) ranking.teams[id] = n;
      });
      function unpack(rows, target, keys, pitcher) {
        if (!Array.isArray(rows)) return;
        rows.slice(0, league.players.length + 1).forEach(function (row) {
          if (!Array.isArray(row) || row.length !== keys.length + 1) return;
          var id = row[0], p = playerById[id];
          if (typeof id !== 'string' || !(id === 'me' || p && p.isP === pitcher) || has(target, id)) return;
          if (!Number.isInteger(row[1]) || row[1] < 1 || row[1] > (id === 'me' ? ranking.games : ranking.teams[p.club] || 0)) return;
          if (row.slice(2).some(function (v) { return !Number.isInteger(v) || v < 0 || v > row[1] * 180; })) return;
          var b = {};
          keys.forEach(function (k, i) { b[k] = row[i + 1]; });
          target[id] = b;
        });
      }
      unpack(snapshot.bat, ranking.bat, ranking.legacy?RANK_BAT_V1:RANK_BAT, false);
      unpack(snapshot.pit, ranking.pit, ranking.legacy?RANK_PIT_V1:RANK_PIT, true);
    }
    function pickNums(src, tmpl) {
      var out = {};
      Object.keys(tmpl).forEach(function (k) {
        var v = src && typeof src === 'object' && has(src, k) ? src[k] : 0;
        out[k] = typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1e7 ? Math.floor(v) : 0;
      });
      return out;
    }
    function pickPitches(src) {
      var out = {};
      if (!src || typeof src !== 'object' || Array.isArray(src)) return out;
      Object.keys(src).slice(0, 12).forEach(function (id) {
        if (PINFO[id] && src[id] && typeof src[id] === 'object') out[id] = pickNums(src[id], { n: 0, v: 0 });
      });
      return out;
    }
    function pickPart(src, team) {
      var s = src && typeof src === 'object' ? src : {};
      return { team: team, bat: pickNums(s.bat, emptyBat()), pit: pickNums(s.pit, emptyPit()), pitches: pickPitches(s.pitches) };
    }
    function importSeason(obj) {
      var o = obj && typeof obj === 'object' ? obj : {}, env = o.env && typeof o.env === 'object' ? o.env : {};
      var parts = (Array.isArray(o.parts) ? o.parts.slice(0, 6) : [])
        .filter(function (p) { return p && typeof p.team === 'string' && has(staff, p.team); })
        .map(function (p) { return pickPart(p, p.team); });
      season = { env: { bat: pickNums(env.bat, emptyBat()), pit: pickNums(env.pit, emptyPit()) }, parts: parts, post: pickPart(o.post, null) };
      importRanks(o.ranks);
    }

    return {
      simGame: simGame, eventHistory: eventHistory, playMoment: playMoment, live: live, today: today, newSeason: newSeason, seasonLine: seasonLine, seasonRanks: seasonRanks, rankAdvanced: function(board){return rankAdvanced(board,false);}, envTotals: envTotals, addMoment: addMoment,
      exportSeason: exportSeason, importSeason: importSeason, plateAppearance: plateAppearance, advance: advance
    };
  }

  return { create: create, BAT_KEYS: BAT_KEYS, PIT_KEYS: PIT_KEYS };
});
