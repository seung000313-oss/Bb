/* 선수 키우기 진행 흐름 (DOM 없음) — 화면(app.js)과 검사가 같이 쓴다.
   선수 만들기 → 고교 1~3학년(학년마다 이벤트 1~2개 + 직접 플레이 1회) → 신인 드래프트(고교 성적으로 팀 결정)
   → 정규시즌(경기·이벤트) → 가을야구 → 시즌 결산(기록실 한 줄·성장·고유 기술) → 다음 시즌.
   상태는 그대로 저장할 수 있는 순수 객체 하나(state)다. 저장 값을 다시 읽을 때는 restore()가 모양·범위를 확인한다.

   만들기: CareerUI.flow.create({ core, adapter, tuning, events })
   주요 함수:
     newCareer({ name, role, position, prole, number, look, seed }) → state(stage 'hs', 유형 고르기 전)
     chooseType(state, type)                 type: 'contact' 등, 투타 겸업은 { B, P }
     step(state, maxDays) → { kind: 'event'|'progress'|'hsGrade'|'hsEnd'|'seasonEnd', ... }
     quickSeason(state) → 퀵 모드에서 다음 학년/시즌까지 정산. 우승 결정전 1회만 중간에 멈춘다.
     resolvePending(state, outcome?, line?) → Promise<{ event, outcome, log }>  플레이 이벤트는 outcome(직접 플레이 결과)을 넘기면 그걸 쓴다.
       line은 그 상황 기록 { bat?, pit? }(자동 결과면 엔진 기록). 프로 시즌이면 시즌·통산 기록에 더한다
     liveMoment(state) → 직접 플레이 진행 객체(엔진 live) 또는 null
     runDraft(state) → { pick, round, team, undrafted, needNumber }
     enterPro(state, number?)                드래프트 팀에 입단(영구 결번과 겹치면 새 번호 필요)
     finishSeason(state) → { row, prev, applied, granted, rank, champ }
     save(state) / load(str) */
if (typeof module === 'object' && module.exports && !globalThis.N9CareerStat) require('../core/stat-profile.js');
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CareerUI = root.CareerUI || {}; root.CareerUI.flow = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var has = function (o, k) { return o != null && Object.prototype.hasOwnProperty.call(o, k); };
  var NAME_MAX = 12, STAGES = ['hs', 'draft', 'pro', 'retired'];

  // 이름: 글자·숫자·공백만, 12자까지. 화면에는 textContent로만 넣는다.
  function cleanName(v) {
    var s = typeof v === 'string' ? v.replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim() : '';
    return s.slice(0, NAME_MAX);
  }
  function int(v, lo, hi, d) { return typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? Math.floor(v) : d; }
  function fnum(v, lo, hi, d) { return typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : d; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  function create(opts) {
    var C = opts.core, DOM = opts.adapter, A = DOM, T = opts.tuning, EV = opts.events;
    var TR = opts.traits && typeof opts.traits.pool === 'function' ? opts.traits : null;   // 특성 슬롯(실명판만)
    var RETIRE_ANY = !!opts.retireAny;   // 은퇴를 매 시즌 끝에 고를 수 있게(실명판만)
    if (!C || !A || !T || !EV) throw new TypeError('flow: options');
    var TL = opts.timeline && typeof opts.timeline.adapterFor === 'function' ? opts.timeline : null;
    var YEAR_MIN = 2008, DEBUT_MAX = 2027, YEAR_MAX = 2051;
    var domIds = DOM.teams().map(function (t) { return t.id; });
    var teamIds = domIds;
    var catalog = A.skillCatalog();
    var P = C.perks || (typeof module === 'object' && module.exports ? require('../core/perks.js') : null);
    var GAMES = T.league.games;
    // ---- v10 해외 리그(실명판): opts.abroad = { us: 어댑터, jp: 어댑터 }. 없으면(가명판) 예전처럼 간이 기록 ----
    // 해외 구단에서 뛰는 동안은 A·teamIds·GAMES를 그 리그 것으로 바꿔 쓴다(sync). 국내 구단 id(domIds)는 복귀·결번·드래프트용으로 따로 둔다.
    var LGS = { kbo: { key: 'kbo', A: DOM, ids: domIds, games: T.league.games, meta: null } };
    C.events.LEAGUES.forEach(function (lg) {
      var a = opts.abroad && opts.abroad[lg];
      if (!a || typeof a.teams !== 'function' || !T.abroad.leagues[lg]) return;
      var list = a.teams(), meta = {};
      list.forEach(function (t) { meta[t.id] = { league: t.league, div: t.div || '' }; });
      LGS[lg] = { key: lg, A: a, ids: list.map(function (t) { return t.id; }), games: T.abroad.leagues[lg].games, meta: meta };
    });
    var SMAX = C.salary.abroadMax ? C.salary.abroadMax(T) : T.salary.max;
    var longTerms = T.abroad.contract && T.abroad.contract.long && T.abroad.contract.long.terms;
    var AMAX_YEARS = (Array.isArray(longTerms) ? longTerms : []).reduce(function (max, term) {
      return Math.max(max, int(term, 1, 30, 0));
    }, 6);
    function full(lg) { return lg !== 'kbo' && !!LGS[lg]; }
    function idsOf(lg) { return LGS[lg] ? LGS[lg].ids : []; }
    function fullAbroad(pl) { return !!(pl && pl.abroad && pl.abroad.team && full(pl.abroad.league)); }
    function leagueOf(state) { var pl = state && state.player; return fullAbroad(pl) ? pl.abroad.league : 'kbo'; }
    function cleanDebut(y) { return TL && Number.isInteger(y) && y >= YEAR_MIN && y <= DEBUT_MAX ? y : null; }
    function yearOf(state) {
      var start = state && cleanDebut(state.debutYear), no = state && state.seasonNo;
      return start && Number.isInteger(no) && no > 0 && start + no - 1 <= YEAR_MAX ? start + no - 1 : null;
    }
    function calendarAdapter(state) {
      var year = yearOf(state);
      return year == null ? null : TL.adapterFor(year, state.timelineSeed || state.cid);
    }
    function domIdsFor(state) {
      var cal = calendarAdapter(state);
      return cal ? cal.teams().map(function (t) { return t.id; }) : domIds;
    }
    function use(lg, state) {
      var L = LGS[lg] || LGS.kbo;
      var cal = L.key === 'kbo' ? calendarAdapter(state) : null;
      A = cal || L.A;
      teamIds = cal ? cal.teams().map(function (t) { return t.id; }) : L.ids;
      var year = cal && yearOf(state), games = year && typeof TL.gamesFor === 'function' ? TL.gamesFor(year) : null;
      GAMES = Number.isInteger(games) && games > 0 ? games : L.games;
    }
    function sync(state) { use(leagueOf(state), state); }
    function adapterOf(id, state) {
      var cal = calendarAdapter(state);
      if (cal && cal.teams().some(function (t) { return t.id === id; })) return cal;
      var keys = Object.keys(LGS);
      for (var i = 0; i < keys.length; i++) if (LGS[keys[i]].ids.indexOf(id) >= 0) return LGS[keys[i]].A;
      return DOM;
    }
    function leagueOfTeam(id) {
      var keys = Object.keys(LGS);
      for (var i = 0; i < keys.length; i++) if (LGS[keys[i]].ids.indexOf(id) >= 0) return keys[i];
      return null;
    }
    // 화면용: 모든 리그 구단(국내 + 해외). 해외 구단은 lg('us'|'jp')를 더 가진다.
    function allTeams(state) {
      var out = [], cal = calendarAdapter(state), active = cal ? cal.teams() : [];
      Object.keys(LGS).forEach(function (k) {
        LGS[k].A.teams().forEach(function (t) {
          var x = Object.assign({}, k === 'kbo' ? active.find(function (a) { return a.id === t.id; }) || t : t);
          if (k !== 'kbo') x.lg = k;
          out.push(x);
        });
      });
      return out;
    }
    var CHO = ['accept', 'hold', 'arb'];
    // 퀵 모드에서도 뜨는 계약·이적 이벤트(사용자 요청 12-17). 일반 모드와 같은 추첨에서 이 이벤트가 뽑힐 때만 멈춘다.
    var QUICK_DEALS = ['fa_market', 'nonfa_ext', 'abroad_us', 'abroad_jp'];
    function quickDeal(id) { return QUICK_DEALS.indexOf(id) >= 0; }
    // 일반 이벤트 추첨표에 넣지 않는다. 원래 경기의 보상·판정을 사용하되 별도 ID로 시즌 중복을 막는다.
    var titleCards = Object.create(null);
    function titleCard(id, base, text, changes) {
      var source = EV.events.filter(function (ev) { return ev.id === base; })[0];
      if (source) titleCards[id] = Object.assign({}, source, {
        id: id, phases: ['KS'], title: '특별 경기 · 우승 결정전', text: text,
        quickTitle: true, moment: Object.assign({}, source.moment, changes)
      });
    }
    titleCard('quick_title_bat', 'bases_loaded_at_bat', '9회 동점, 2사 만루. 한 명만 불러들이면 우승이다.',
      { inning: 9, scoreDiff: 0, outs: 2, side: 'B' });
    titleCard('quick_title_rp', 'closing_save', '9회 한 점 차 리드, 2사 2루. 아웃 하나면 우승이다.',
      { outs: 2, bases: 'second', side: 'P' });
    titleCard('quick_title_sp', 'sp_cg_bid', '8회까지 리드를 지켰다. 마지막 이닝을 막으면 완투승으로 우승이다.', {});
    // 스토브리그: 정규 추첨과 분리해 연봉 협상 이후 매년 정확히 한 번만 발생한다.
    var stoveCards = Object.create(null);
    function stoveCard(id,title,text,a,b) {
      function choice(key,label,line,effects){return {id:key,label:label,results:[{w:1,text:line,effects:effects}]};}
      stoveCards[id]={id:id,kind:'choice',stove:true,phases:['regular','abroad'],title:title,text:text,art:id==='stove_fans'?'fans':'train',
        defaultChoice:'a',choices:[choice('a',a[0],a[1],a[2]),choice('b',b[0],b[1],b[2])]};
    }
    stoveCard('stove_camp','스프링캠프 준비','구단에서 비시즌 훈련 계획을 요청했다.',
      ['개인 맞춤 훈련','시즌을 위한 개인 훈련을 마쳤다.',{grow:[1,2]}],
      ['팀 합동 훈련','동료들과 호흡을 맞췄다.',{managerTrust:3,clubTrust:2}]);
    stoveCard('stove_fans','팬들과의 만남','구단이 시즌 전 팬 행사에 초대했다.',
      ['팬 행사 참석','팬들과 교류하며 새 시즌을 약속했다.',{fame:3,opinion:3}],
      ['훈련에 집중','개막 준비에 집중했다.',{grow:1,managerTrust:1}]);
    stoveCard('stove_recovery','비시즌 컨디션 관리','긴 시즌을 대비해 몸 상태와 훈련량을 점검한다.',
      ['회복과 기본기 훈련','몸을 회복하며 기본기를 다졌다.',{grow:1}],
      ['코칭스태프와 점검','새 시즌 훈련 목표를 코칭스태프와 정했다.',{managerTrust:3,clubTrust:1}]);
    stoveCard('stove_video','전력 분석 미팅','지난 시즌 영상을 보며 새 시즌의 과제를 정하자는 제안이 왔다.',
      ['개별 영상 분석','지난 시즌의 문제점을 확인하고 수정했다.',{grow:[1,2]}],
      ['팀 전력 분석','코칭스태프와 동료의 전술을 공유했다.',{clubTrust:2,managerTrust:2}]);
    function stoveId(state) {
      var ids=Object.keys(stoveCards), r=C.rng.createRng(['stove',state.cid,state.seasonNo].join('|'));
      return ids[r.int(0,ids.length-1)];
    }
    function stoveEligible(state) {
      var s=state.season;
      return !!(state.stage==='pro'&&state.quickMode!==true&&!state.timelineComplete&&s&&s.day===0&&
        (s.phase==='regular'||s.phase==='abroad'&&s.idx===0)&&
        (state.records||[]).some(function(r){return r.season===state.seasonNo-1;}));
    }
    function stoveDue(state) {
      return stoveEligible(state)&&state.stove&&state.stove.season===state.seasonNo&&!state.stove.done;
    }
    function prepareStove(state) {
      if(stoveEligible(state))state.stove={season:state.seasonNo,id:stoveId(state),done:false};
      else delete state.stove;
    }
    var resolving = new WeakMap();  // UI의 중복 클릭은 같은 결과 Promise를 받는다.
    function cleanEventSeen(ids) {
      return (Array.isArray(ids) ? ids : []).filter(function (id, i, a) {
        return typeof id === 'string' && a.indexOf(id) === i && !!eventById(id);
      }).slice(0, EV.events.length + Object.keys(titleCards).length + Object.keys(stoveCards).length + 1);
    }
    function eventMemory(box, legacy) {
      var current = cleanEventSeen(box.eventSeen);
      if (!Array.isArray(box.eventSeen) && legacy) current = cleanEventSeen(legacy);
      box.eventSeen = current;
      box.playDone = current.some(function (id) { return eventById(id).kind === 'play'; });
      return current;
    }
    function seen(box) { return box.eventSeen || eventMemory(box); }

    function rngOf(state) { return C.rng.fromState(state.rng); }
    function keep(state, rng) { state.rng = rng.state(); markPeak(state); }
    // 최고 종합 기록(특성 칸 계산용)
    function markPeak(state) {
      var p = state && state.player;
      if (!p || !p.stats) return;
      var o = C.create.overall(p, T);
      if (!(typeof p.ovrPeak === 'number' && p.ovrPeak >= o)) p.ovrPeak = o;
    }

    // ---- 특성 슬롯 ----
    function traitPool(state) {
      if (!TR) return [];
      var list = TR.pool(state.player) || [];
      return list.filter(function (t) { return t && typeof t.name === 'string'; });
    }
    // 화면용: { on, thresholds, have: [이름], pending, offer: [{ name, desc }] }. 고를 칸이 있으면 후보를 만들어 둔다(다시 열어도 같은 후보).
    function traitInfo(state) {
      if (!TR || !state || !state.player) return { on: false, thresholds: [], have: [], pending: 0, offer: [] };
      markPeak(state);
      var p = state.player, pool = traitPool(state), byName = Object.create(null);
      pool.forEach(function (t) { byName[t.name] = t; });
      p.traits = (p.traits || []).filter(function (n) { return byName[n]; });
      var pending = C.skills.traitsPending(p, T), offer = [];
      if (pending > 0) {
        offer = (p.traitOffer || []).filter(function (n) { return byName[n] && p.traits.indexOf(n) < 0; });
        if (!offer.length) {
          var rng = rngOf(state);
          offer = C.skills.traitOffer(rng, pool, p, T);
          p.traitOffer = offer.slice();
          keep(state, rng);
        }
      } else if (p.traitOffer) delete p.traitOffer;
      return {
        on: true, thresholds: C.skills.traitThresholds(T), have: p.traits.slice(), pending: pending,
        offer: offer.map(function (n) { return { name: n, desc: byName[n].desc || '' }; }),
        desc: function (n) { return byName[n] ? byName[n].desc || '' : ''; }
      };
    }
    function pickTrait(state, name) {
      var info = traitInfo(state);
      if (!info.pending || !info.offer.some(function (t) { return t.name === name; })) return false;
      state.player.traits = state.player.traits.concat([name]);
      delete state.player.traitOffer;
      return true;
    }
    function ovr(state) { return C.create.overall(state.player, T); }
    function nativeUnique(state) {
      return TR&&typeof TR.uniquePool==='function'&&typeof state.nativeUnique==='string'&&TR.uniquePool(state.player).indexOf(state.nativeUnique)!==-1?state.nativeUnique:null;
    }
    function nativePool(player) {
      return TR&&typeof TR.uniquePool==='function'?Array.from(new Set(TR.uniquePool(player))):[];
    }
    function nativeChoices(state) {
      if(!state||state.stage!=='pro'||nativeUnique(state)||!Array.isArray(state.nativeChoice))return [];
      var pool=nativePool(state.player);
      return Array.from(new Set(state.nativeChoice)).filter(function(n){return pool.indexOf(n)!==-1;}).slice(0,3);
    }
    function drawNativeChoices(player, keepNames, rng) {
      var pool=nativePool(player), out=Array.from(new Set(keepNames||[])).filter(function(n){return pool.indexOf(n)!==-1;}).slice(0,3);
      var rest=pool.filter(function(n){return out.indexOf(n)===-1;});
      while(out.length<3&&rest.length)out.push(rest.splice(rng.int(0,rest.length-1),1)[0]);
      return out;
    }
    function pickNative(state,name) {
      if(nativeChoices(state).indexOf(name)===-1)return false;
      state.nativeUnique=name;
      state.nativeUniqueChosen=true;
      state.nativeChoice=null;
      state.skillChoice=null;
      var skills=(state.player.skills||[]).filter(function(id){var skill=P&&P.find(catalog,id);return !skill||!skill.unique;});
      state.player=Object.assign({},state.player,{skills:skills});
      delete state.obsoleteSkill;
      return true;
    }
    function playerForSim(state) {
      var pl=P?P.playerWithGear(state):state.player, name=nativeUnique(state);
      var stats=C.create.matchRatings(state.player.stats,pl.stats,T);
      var m=name&&typeof TR.uniqueMods==='function'?TR.uniqueMods(name)||{}:{};
      Object.keys(m).forEach(function(k){if(Number.isFinite(stats[k])&&Number.isFinite(m[k]))stats[k]+=m[k];});
      return Object.assign({},pl,{stats:stats,careerUnique:name||null});
    }
    function myTeam(state) { var pl = state.player; return fullAbroad(pl) ? pl.abroad.team : pl.teamId; }
    function homeTeam(pl) { return pl.abroad && domIds.indexOf(pl.abroad.from) >= 0 ? pl.abroad.from : pl.teamId; }

    function retiredNumbers(state, teamId) {
      var ad = adapterOf(teamId, state), base = typeof ad.retiredNumbers === 'function' ? ad.retiredNumbers(teamId) : [];
      var extra = (state.retired && state.retired[teamId]) || [];
      return base.concat(extra).filter(function (n, i, a) { return a.indexOf(n) === i; }).sort(function (a, b) { return a - b; });
    }

    // ---- 보직 배정: 희망 보직은 확률로 받고, 아니면 한 단계 아래 보직 ----
    function assignRole(state, rng) {
      var pl = state.player;
      if (pl.role !== 'P') return null;
      var R = T.roleAssign, pref = pl.prefRole || 'SP';
      if (pl.roleMode === 'auto' || pl.roleMode === 'manual') {
        var chosen = pl.prole || pref;
        return { pref: pref, got: chosen };
      }
      // 기존 커리어는 옛 희망 보직/신뢰도 규칙을 그대로 쓴다.
      var p = clamp(R.base + (ovr(state) - R.pivot) * R.perOvr + (state.status.managerTrust - 50) * R.perTrust, R.min, R.max);
      var got = rng.chance(p) ? pref : (R.fallback[pref] || pref);
      pl.prole = got;
      return { pref: pref, got: got };
    }

    function newSeason(state, rng) {
      sync(state);
      if (state.player.abroad && !full(state.player.abroad.league)) return newAbroadSeason(state, rng);
      var s = {
        no: state.seasonNo, seed: rng.int(1, 2147483646), day: 0, phase: 'regular',
        results: [], evPos: C.events.planEvents(rng, T, 'regular'), evIdx: 0,
        pending: null, teamGames: 0, starts: 0, rest: 0, ps: null, psLog: [], psStage: null, psEv: [], psEvIdx: 0, psMyGames: 0,
        champ: null, eng: null, roleNote: null, eventSeen: [], playDone: false
      };
      if (fullAbroad(state.player)) { s.abroad = state.player.abroad.league; s.full = true; }   // 해외 구단 시즌: 해외 구단과 계약이 확정됐을 때만(제안만 받은 상태는 국내 시즌)
      state.season = s;
      s.roleNote = assignRole(state, rng);
      A.newSeason();
      return s;
    }

    // ---- 고교 ----
    function kindTable(kind) { return { events: EV.events.filter(function (e) { return kind === 'play' ? e.kind === 'play' : e.kind !== 'play'; }) }; }
    function positionEvent(id) { return id==='position_add'||id==='position_change'; }
    function exitEvent(id) { return id==='abroad_us'||id==='abroad_jp'; }
    function positionAllowed(state) {
      var p=state.player, box=state.stage==='hs'?state.hs:state.season;
      if(box&&seen(box).some(positionEvent))return false;
      return !Number.isInteger(p.lastPositionAge)||p.age-p.lastPositionAge>=4;
    }
    function exitAllowed(state) {
      var p=state.player;
      return !p.outboundDecision&&!p.abroad&&!(p.moving&&C.events.LEAGUES.indexOf(p.moving.to)>=0)&&
        !(p.history||[]).some(function(h){return h&&h.how==='abroad';})&&
        !(state.season&&seen(state.season).some(exitEvent));
    }
    function facts(state) {
      var pl = state.player, life = pl.life || {};
      var dom = (state.records || []).filter(function (r) { return !r.league; }).length;
      return {
        positionAllowed: positionAllowed(state), exitAllowed: exitAllowed(state),
        proSeasons: state.stage === 'pro' ? dom : 0, ovr: ovr(state), married: !!life.married, children: life.children || 0,
        pitches: pl.role === 'B' ? 0 : C.events.activePitches(pl).length, positions: pl.role === 'P' ? 0 : (pl.positions || []).length,
        abroad: !!pl.abroad, abroadSeasons: pl.abroad ? (state.records || []).filter(function (r) { return r.league; }).length - (pl.abroad.startRows || 0) : 0,
        moving: !!pl.moving, sp: pl.role === 'P' && pl.prole === 'SP', grade: state.stage === 'hs' && state.hs ? state.hs.grade : 0,
        // FA: 첫 자격은 국내 정규시즌 fa.first시즌(리그 규정 공개 자료). 다시 얻는 건 FA 계약기간이 끝나는 시즌(사용자 결정).
        // 마지막 시즌 중에 묻고 시즌 끝나고 계약. 계약기간을 모를 때(해외 복귀 뒤 등)만 fa.again 예비값.
        // 해외 진출에 도전했다가 제안 없이(무응찰) 국내에 남으면 이듬해부터 FA 계약을 맺을 때까지 매년 FA 자격(사용자 요청 12-17).
        faReady: faReady(state, dom),
        extReady: extReady(state, dom)
      };
    }
    function faReady(state, dom) {
      var pl = state.player;
      return state.stage === 'pro' && !pl.abroad && (pl.faFree === true || (pl.contract && pl.contract.kind === 'fa'
          ? state.seasonNo >= pl.contract.end
          : dom + 1 - (pl.faAt || 0) >= (pl.faAt ? T.fa.again : T.fa.first)));
    }
    // 비FA 다년계약 제안(실명판, 사용자 요청 12-17): 정말 뛰어난 국내 선수에게 계약 기간 중 원소속팀이 연장 계약을 내민다.
    function extReady(state, dom) {
      var pl = state.player, E = (T.salary.fa || {}).ext;
      if (!TR || !E || state.stage !== 'pro' || pl.abroad || pl.moving || pl.ext || fullAbroad(pl)) return false;
      if (pl.contract && pl.contract.ext) return false;
      if (dom < E.minService || pl.age > E.maxAge) return false;
      // 종합 minOvr 이상, 또는 능력치와 상관없이 지금 팀에서 우승 minChamps회 이상(사용자 요청 12-18). 제안은 원소속팀(지금 팀)만 한다.
      if (ovr(state) < E.minOvr && teamChamps(state, pl.teamId) < (E.minChamps || 2)) return false;
      return !faReady(state, dom);
    }
    function teamChamps(state, team) { return (state.records || []).filter(function (r) { return r && r.champ === true && !r.league && r.team === team; }).length; }
    function extTerms(state) {
      var rng = C.rng.createRng(String(state.cid) + ':ext:' + state.seasonNo);
      return C.salary.extOffer(T, rng, salaryCtx(state, null));   // 직전 두 시즌 성적(예전 0.6 고정)
    }
    function eventCtx(state, phase) { return { phase: phase, role: state.player.role, age: state.player.age, status: state.status, injuryMax: T.events.injury ? T.events.injury.seasonMax : undefined, facts: facts(state), pitchFocus: state.quickMode !== true,
      pitchStarter: state.player.role !== 'B' && state.player.prole === 'SP' }; }

    function startGrade(state, rng) {
      var n = C.events.planEvents(rng, T, 'hs').length, queue = [], ctx = eventCtx(state, 'hs');
      ctx.used = queue;
      state.hs.eventSeen = []; state.hs.playDone = false;
      for (var i = 0; i < n; i++) {
        var ev = C.events.pickEvent(rng, kindTable('fixed'), ctx);
        if (ev && queue.indexOf(ev.id) < 0) queue.push(ev.id);
      }
      var pv = C.events.pickEvent(rng, kindTable('play'), ctx);
      if (pv) queue.splice(rng.int(0, queue.length), 0, pv.id);
      state.hs.queue = queue; state.hs.idx = 0; state.hs.pending = null;
    }

    function newCareer(o) {
      o = o || {};
      var name = cleanName(o.name) || '신인';
      var rng = C.rng.createRng(typeof o.seed === 'number' ? o.seed : Date.now() % 2147483647);
      var player = C.create.createPlayer(rng, T, { role: o.role, position: o.position, prole: o.prole, number: o.number, look: o.look, throws: o.throws, bats: o.bats, arm: o.arm, form: o.form, heightBand: o.heightBand, buildBand: o.buildBand });
      player.name = name;
      var state = {
        v: 2, stage: 'hs', rng: null, player: player, status: C.events.initialStatus(T), records: [], seasonNo: 1, season: null, notice: null,
        hs: { grade: 1, queue: [], idx: 0, pending: null, lines: [] }, draft: null, retired: cleanRetired(o.retired),
        cid: 'c' + rng.int(1, 2147483646).toString(36) + '-' + rng.int(1, 2147483646).toString(36), saved: false
      };
      var debut = cleanDebut(o.debutYear);
      if (debut != null) { state.debutYear = debut; state.timelineSeed = state.cid; }
      if (o.quickMode === true) state.quickMode = true;
      startGrade(state, rng);
      keep(state, rng);
      return state;
    }

    function chooseType(state, type) { C.create.chooseType(state.player, type, T); return state; }
    // 시작 능력치 주사위: 성장 방향 확정 전에만. 진행용 난수(state.rng)와 따로 굴려 이후 진행을 흔들지 않는다.
    function rerollStats(state, seed) {
      var s = typeof seed === 'number' ? seed : (Math.floor(Math.random() * 2147483646) + 1);
      C.create.rerollStats(state.player, C.rng.createRng(s), T);
      return state;
    }

    // 고교 한 시즌 성적(공식으로 계산, 직접 플레이 결과는 perfBoost로 더한다)
    function hsLine(rng, state) {
      var H = T.hs, pl = state.player, line = { grade: state.hs.grade, age: pl.age, ovr: ovr(state) }, perf = [];
      var boost = state.hs.boost || 0;
      if (pl.role !== 'P') {
        var o = C.create.sideOverall('B', pl.stats, T, true), B = H.bat;
        var pa = Math.round(H.games * B.paPerGame), bb = Math.round(pa * B.bbRate), ab = pa - bb;
        var avg = clamp(B.avgBase + B.avgPerOvr * o + rng.normal(0, 0.025) + boost * 0.02, 0.12, 0.52);
        var h = Math.round(ab * avg), hr = Math.max(0, Math.round(pa * Math.max(0, B.hrBase + B.hrPerOvr * (o - 40)) + rng.normal(0, 1)));
        var so = Math.max(0, Math.round(pa * clamp(B.soBase + B.soPerOvr * (o - 40), 0.05, 0.4)));
        line.bat = { g: H.games, pa: pa, ab: ab, h: h, hr: Math.min(hr, h), bb: bb, so: so, avg: Math.round(h / ab * 1000) / 1000 };
        perf.push(clamp((line.bat.avg - 0.25) / 0.2, 0, 1));
      }
      if (pl.role !== 'B') {
        var op = C.create.sideOverall('P', pl.stats, T, true), P = H.pit;
        var g = Math.round(H.games * P.appear), outs = Math.round(g * P.ipPerGame * 3);
        var era = clamp(P.eraBase + P.eraPerOvr * op + rng.normal(0, 0.5) - boost * 0.3, 0.3, 12);
        var ip = outs / 3;
        line.pit = {
          g: g, outs: outs, era: Math.round(era * 100) / 100, er: Math.round(era * ip / 9),
          so: Math.round(ip * clamp(P.soPer9Base + P.soPer9PerOvr * (op - 40), 2, 16) / 9), bb: Math.round(ip * P.bbPer9 / 9)
        };
        perf.push(clamp((5 - line.pit.era) / 4, 0, 1));
      }
      line.perf = Math.round(Math.max.apply(null, perf) * 1000) / 1000;
      return line;
    }

    function finishGrade(state, rng) {
      var line = hsLine(rng, state), hs = state.hs;
      hs.lines.push(line);
      var grown = C.growth.seasonEnd(rng, state.player, T, line.perf);
      var name = state.player.name;
      state.player = grown.player; state.player.name = name;
      state.status = Object.assign({}, state.status, { injury: null, suspend: 0, injCount: 0 });
      hs.boost = 0;
      hs.grade++;
      if (hs.grade > T.hs.grades) { state.stage = 'draft'; hs.queue = []; hs.idx = 0; return { kind: 'hsEnd', line: line, applied: grown.applied }; }
      startGrade(state, rng);
      return { kind: 'hsGrade', line: line, applied: grown.applied };
    }

    function hsStep(state, rng, skipSeasonEvents) {
      var hs = state.hs;
      if (skipSeasonEvents) { hs.pending = null; return finishGrade(state, rng); }
      if (hs.pending) return { kind: 'event', pending: hs.pending };
      var breakout = state.player.role === 'P' ? 'hs_breakout_p' : 'hs_breakout_b';
      if (state.player.superProspect === true && state.quickMode !== true && hs.grade === 1 &&
          hs.idx === 0 && seen(hs).indexOf(breakout) < 0 && eventById(breakout)) {
        // Replace this grade's scheduled play, rather than adding two games.
        hs.queue = [breakout].concat(hs.queue.filter(function (id) { var e = eventById(id); return e && e.kind !== 'play'; })).slice(0, 6);
      }
      while (hs.idx < hs.queue.length) {
        var id = hs.queue[hs.idx++];
        if (seen(hs).indexOf(id) < 0) { hs.pending = { id: id, phase: 'hs' }; return { kind: 'event', pending: hs.pending }; }
      }
      if (!hs.playDone) {
        var ctx = eventCtx(state, 'hs'); ctx.used = seen(hs); ctx.kind = 'play';
        var ev = C.events.pickEvent(rng, EV, ctx);
        if (ev) { hs.queue.push(ev.id); hs.idx++; hs.pending = { id: ev.id, phase: 'hs' }; return { kind: 'event', pending: hs.pending }; }
      }
      return finishGrade(state, rng);
    }

    // ---- 드래프트: 고교 성적·인지도·종합으로 순번, 약한 팀부터 지명 ----
    function runDraft(state) {
      if (state.stage !== 'draft') throw new Error('not draft');
      if (state.draft) return state.draft;
      var rng = rngOf(state), D = T.draft, lines = state.hs.lines;
      var perf = lines.length ? lines.reduce(function (s, l, i) { return s + l.perf * (i + 1); }, 0) / lines.reduce(function (s, l, i) { return s + i + 1; }, 0) : 0.3;
      var score = ovr(state) + perf * D.perfK + state.status.fame * D.fameK + rng.normal(0, D.noiseSd);
      var pick = Math.max(1, Math.round((D.topScore - score) * D.pickPerPoint) + 1), undrafted = pick > D.undrafted;
      var order = teamIds.slice().sort(function (a, b) { var x = A.strength(a), y = A.strength(b); return (x.bat + x.pit) - (y.bat + y.pit); });
      var team = undrafted ? teamIds[rng.int(0, teamIds.length - 1)] : order[(pick - 1) % order.length];
      var d = {
        pick: undrafted ? 0 : pick, round: undrafted ? 0 : Math.ceil(pick / order.length), team: team, undrafted: undrafted,
        score: Math.round(score * 10) / 10, needNumber: retiredNumbers(state, team).indexOf(state.player.number) >= 0
      };
      state.draft = d;
      keep(state, rng);
      return d;
    }

    function enterPro(state, number) {
      if (state.stage !== 'draft' || !state.draft) throw new Error('draft first');
      var team = state.draft.team, retired = retiredNumbers(state, team);
      if (number !== undefined) {
        var n = C.create.cleanNumber(number, T);
        if (n == null) throw new RangeError('number');
        state.player.number = n;
      }
      if (retired.indexOf(state.player.number) >= 0) throw new RangeError('retired number');
      var rng = rngOf(state);
      state.player.teamId = team;
      state.player.draft = { pick: state.draft.pick, round: state.draft.round, undrafted: state.draft.undrafted };
      state.player.history = [{ team: team, season: 1, how: 'draft' }];
      state.player.salary = T.salary.min;
      state.player.contract = { kind: 'rookie', years: 1, start: 1, end: 1, salary: T.salary.min };
      state.offer = null;
      state.stage = 'pro';
      state.seasonNo = 1;
      state.status = Object.assign({}, state.status, { clubTrust: T.events.statusInit.clubTrust, managerTrust: T.events.statusInit.managerTrust });
      state.player.trustAt = team;
      newSeason(state, rng);
      keep(state, rng);
      return state;
    }

    // ---- 프로 정규시즌·가을야구 ----
    function schedule(state) {
      var games = GAMES;
      // 홀수 구단은 매 라운드 한 팀 휴식. 완전 라운드로빈 시즌은 실제 팀당 경기 수를 보장한다.
      if (leagueOf(state) === 'kbo' && yearOf(state) != null && teamIds.length % 2 === 1 && GAMES % (teamIds.length - 1) === 0) {
        games = GAMES / (teamIds.length - 1) * teamIds.length;
      }
      return C.league.makeSchedule(C.rng.createRng(state.season.seed), teamIds, games);
    }

    // 경기 이벤트는 일정의 대진을 그대로 사용한다. 일정이 없는 경우에만
    // 해당 장면 전용 난수를 사용한다. 다시 열거나 테마를 바꿔도 경기·육성 난수는 변하지 않는다.
    function eventFixture(state) {
      var s = state && state.season;
      if (!s || state.stage !== 'pro' || !s.pending || s.pending.practice) return null;
      var me = myTeam(state), ev = eventById(s.pending.id);
      if (!ev || ev.kind !== 'play' || teamIds.indexOf(me) < 0) return null;
      var g = null;
      if (s.phase === 'post' && s.ps) g = C.league.postseasonNext(s.ps);
      else if (s.phase === 'regular' && Number.isInteger(s.day) && s.seed != null) {
        g = (schedule(state)[s.day] || []).find(function (f) { return f.home === me || f.away === me; });
      }
      if (g && (g.home === me || g.away === me))
        return { home: g.home, away: g.away, opponent: g.home === me ? g.away : g.home, scheduled: true };
      // 퀵의 결정전은 실제 최종 시리즈에서만 열리며 다른 대진을 만들지 않는다.
      if (state.quickMode || s.phase !== 'regular') return null;
      var rivals = teamIds.filter(function (id) { return id !== me; });
      if (!rivals.length) return null;
      var rng = C.rng.createRng(['venue', s.seed, s.no, s.day, s.evIdx, me, ev.id].join('|'));
      var rival = rng.pick(rivals), away = rng.chance(0.5);
      return { home: away ? rival : me, away: away ? me : rival, opponent: rival, scheduled: false };
    }

    function playingToday(state, rng) {
      var st = state.status;
      if (C.events.unavailable(st)) return false;
      var diff = state.season && state.season.full ? T.abroad.leagues[state.season.abroad].diff : 0;   // 해외 리그는 오버롤을 diff만큼 깎아 출전 기회 계산
      return rng.chance(C.league.startChance(ovr(state) - diff, st.managerTrust, st.chanceMod, T));
    }

    function addFinal(s, stage, line) {
      if (['KS','JS','WS'].indexOf(stage) >= 0 && line) s.awardFinal = C.records.addAwardFinal(s.awardFinal, line);
    }
    function addField(s, field) {
      if (!field) return;
      var dst = s.awardField || (s.awardField = {});
      field = C.records.awardFields(field);
      Object.keys(field).forEach(function (k) {
        var a = dst[k] || (dst[k] = { inn: 0, n: 0, out: 0 });
        a.inn += field[k].inn; a.n += field[k].n; a.out += field[k].out;
      });
    }
    // 한국시리즈의 정규시즌 1위 보정(휴식·선발 순서): 기준과 세기는 tuning.league.ksTop
    function titleEdge(s, stage) {
      return stage === 'KS' && s.ps && !s.ps.fmt && T.league.ksTop ? { team: s.ps.seeds[0], sim: T.league.ksTop.sim, engine: T.league.ksTop.engine } : null;
    }
    function playGame(state, rng, home, away, post, stage) {
      var s = state.season, me = myTeam(state), mine = home === me || away === me;
      var ctx = { rng: rng, sim: null, post: !!post, edge: post ? titleEdge(s, stage) : null, seasonKey: String(s.seed) };
      if (mine) {
        ctx.player = playerForSim(state); ctx.playerTeam = me;
        ctx.playing = playingToday(state, rng);
        ctx.gameNo = post ? s.psMyGames : s.teamGames;
        ctx.rest = s.rest;
        var opp = teamIds.indexOf(home === me ? away : home);   // 상대 팀이 지금까지 치른 경기 수(선발 순번)
        if (!post) ctx.oppGameNo = s.results.filter(function (x) { return x[0] === opp || x[1] === opp; }).length;
      }
      var r = A.simGame(home, away, ctx);
      if (mine) {
        if (r.me && post) addFinal(s, stage, r.me);
        if (r.me && !post) addField(s, r.me.field);
        if (post) s.psMyGames++; else s.teamGames++;
        if (ctx.playing) s.starts++;
        s.rest = r.me && r.me.pitched && state.player.role === 'P' ? s.rest + 1 : 0;
        state.status = C.events.tickGame(state.status);
        if (!post && s.teamGames % 10 === 0) state.player = C.growth.trainingTick(rng, state.player, T).player;
      }
      return { hs: r.hs, as: r.as };
    }

    // stage: 해외 가을야구 단계 키(DS 등). 이벤트 표는 국내 단계(WC·SPO·PO·KS)로 고른다.
    // 해외 구단 정규시즌은 정규시즌 이벤트에 해외 이벤트를 eventAbroadShare만큼 섞는다.
    function seasonDefenseEvent(state,phase,s,onlyPlay,practice,rng) {
      if(!opts.defenseEvents||!onlyPlay||practice||state.stage!=='pro'||phase!=='regular'||C.events.unavailable(state.status)||s.playDone)return null;
      if(seen(s).some(function(id){return /^career_field_/.test(id);}))return null;
      var pos=state.player.position;
      var id=['LF','CF','RF'].indexOf(pos)>=0?'of':['1B','2B','3B','SS'].indexOf(pos)>=0?'if':pos==='C'?'c':null;
      if(id==='if'&&rng&&state.quickMode!==true&&rng.chance(.28))return eventById('career_field_liner_dp');
      return id&&eventById('career_field_'+id);
    }
    // 퀵 모드: 일반 이벤트 칸마다 일반 모드와 같은 방식으로 한 장 뽑고, 계약·이적 이벤트일 때만 멈춘다(빈도 동일).
    function quickDealPending(state, rng) {
      var s = state.season;
      if (state.quickMode !== true || s.full) return false;
      var ctx = eventCtx(state, 'regular'); ctx.used = seen(s);
      if (C.events.unavailable(state.status)) ctx.noPlay = true;
      var ev = C.events.pickEvent(rng, EV, ctx);
      if (!ev || (exitEvent(ev.id) && !exitAllowed(state))) return false;
      if (!quickDeal(ev.id)) { quickSilent(state, rng, ev); return false; }
      s.pending = { id: ev.id, phase: 'regular' };
      return true;
    }
    // 퀵 모드의 나머지 일반 이벤트는 화면 없이 자동으로 처리한다(선택은 기본값, 플레이는 엔진 자동 결과).
    //  일반 모드와 감독 신뢰·출전 기회·성장이 비슷하게 쌓여 우승 확률이 맞도록(사용자 요청 12-17). 이적·해외·FA 효과는 쓰지 않는다.
    function quickSilentPick(state, rng, phase, onlyPlay) {
      var ctx = eventCtx(state, phase); ctx.used = seen(state.season);
      if (onlyPlay) ctx.kind = 'play';
      if (C.events.unavailable(state.status)) ctx.noPlay = true;
      var ev = C.events.pickEvent(rng, EV, ctx);
      if (ev && !quickDeal(ev.id) && !exitEvent(ev.id) && !has(titleCards, ev.id)) quickSilent(state, rng, ev, phase);
      else if (onlyPlay) state.season.playDone = true;
    }
    var QUICK_SKIP = ['abroad', 'returnHome', 'trade', 'fa', 'faMark', 'posChange', 'proleChange', 'life'];
    function quickSilent(state, rng, ev, phase) {
      phase = phase || 'regular';
      var s = state.season;
      if (ev.kind === 'play' && (C.events.unavailable(state.status) || typeof A.playMomentNow !== 'function')) return;
      var outcome = null, line = null;
      if (ev.kind === 'play') {
        var mctx = momentCtx(state, rng, ev, phase);
        mctx.onLine = function (l) { line = l; };
        outcome = A.playMomentNow(mctx);
        recordMoment(state, line);
      }
      var r = C.events.resolveEvent(rng, ev, state.status, T, outcome, eventCtx(state, phase));
      state.status = r.status;
      var eff = {};
      Object.keys(r.effects || {}).forEach(function (k) { if (QUICK_SKIP.indexOf(k) < 0) eff[k] = r.effects[k]; });
      var dom = (state.records || []).filter(function (x) { return !x.league; }).length;
      var pr = C.events.applyPlayer(rng, state.player, eff, T, { seasonNo: state.seasonNo, teamIds: teamIds, domSeasons: dom });
      var keepName = state.player.name;
      state.player = pr.player; state.player.name = keepName;
      seen(s).push(ev.id);
      if (ev.kind === 'play') s.playDone = true;
      if (C.stocks) C.stocks.tick(state);
    }
    function roleTarget(state,pending) {
      var p=state.player,s=state.season;
      var roles=C.create.roleIds(T).filter(function(x){return x!==p.prole&&(p.role!=='TW'||x==='SP'||x==='OP');});
      if(p.role==='B'||!roles.length)return null;
      if(pending&&roles.indexOf(pending.targetRole)>=0)return pending.targetRole;
      // 제안 자체를 시즌·진행 위치에 고정해 확인하거나 다시 접속해도 재추첨하지 않는다.
      return C.create.rollPitchRole(C.rng.createRng(['role-offer',state.cid,s.seed,s.no,s.day,s.evIdx,p.prole].join('|')),T,roles);
    }
    function roleName(id){var r=T.pitchRoles.find(function(x){return x.id===id;});return r?r.label:id;}
    function setPending(state, rng, phase, stage, onlyPlay, practice) {
      var s = state.season, ph = phase;
      if (!onlyPlay && s.full && phase === 'regular') {
        var abroadRoll = rng.chance(typeof T.abroad.eventAbroadShare === 'number' ? T.abroad.eventAbroadShare : 0.3);
        if (s.evIdx === 1 || abroadRoll) ph = 'abroad';   // 첫 일반 이벤트는 해외 맥락 1회 보장, 나머지는 기존 혼합
      }
      var pick = function (usePhase) {
        var ctx = eventCtx(state, usePhase); ctx.used = seen(s);
        if (onlyPlay) ctx.kind = 'play';
        if (opts.defenseEvents && state.quickMode !== true && state.stage === 'pro' && phase === 'regular' && !onlyPlay && !practice) {
          ctx.standardRegular = true;
          ctx.playWeight = T.events.regular.playWeight;
        }
        if (!practice && C.events.unavailable(state.status)) ctx.noPlay = true;
        if (practice) ctx.status = Object.assign({}, ctx.status, { injury: null, suspend: 0 });
        return C.events.pickEvent(rng, EV, ctx);
      };
      var ev = seasonDefenseEvent(state,ph,s,onlyPlay,practice,rng)||pick(ph);
      if (!ev && ph !== phase) { ph = phase; ev = pick(ph); }
      if (!ev && onlyPlay && phase === 'abroad') ev = pick('regular');
      if(ev&&ev.kind==='play'&&!ev.defenseMode&&ev.id!=='cycle_challenge'&&phase==='regular'){var def=seasonDefenseEvent(state,phase,s,true,practice,rng);if(def){ev=def;ph=phase;}}
      if (!ev) return false;
      s.pending = { id: ev.id, phase: ph };
      if(ev.id==='role_change')s.pending.targetRole=roleTarget(state,s.pending);
      if (practice) s.pending.practice = true;
      if (stage && stage !== ph) s.pending.stage = stage;
      return true;
    }

    // 대진은 정규시즌 순위에서 다시 만들 수 있다. 저장에는 가을야구 경기 점수(psLog)만 둔다.
    function buildPs(state) {
      var ss = state.season;
      if (ss.full && LGS[ss.abroad] && LGS[ss.abroad].ids.indexOf(myTeam(state)) >= 0) return C.league.bracketBuild(ss.abroad === 'us' ? 'mlb' : 'npb', standings(state), LGS[ss.abroad].meta);
      var seeds = standings(state).slice(0, T.league.postseasonTeams).map(function (r) { return r.team; });
      return C.league.postseasonBuild(seeds);
    }
    function recordPs(s, r) { C.league.postseasonRecord(s.ps, r); s.psLog.push([r.hs, r.as]); }

    function startPostseason(state, rng) {
      var s = state.season;
      s.ps = buildPs(state); s.psLog = [];
      s.phase = 'post';
      if (C.league.postseasonTeams(s.ps).indexOf(myTeam(state)) < 0) {
        var g;
        while ((g = C.league.postseasonNext(s.ps))) recordPs(s, playGame(state, rng, g.home, g.away, true, g.k));
        s.champ = s.ps.champ;
        s.phase = 'end';
      }
    }

    // ---- 해외 리그 시즌: 경기 대신 이벤트 몇 개 + 오버롤로 만든 간이 기록 ----
    function newAbroadSeason(state, rng) {
      var ctx = eventCtx(state, 'abroad'), n = C.events.planEvents(rng, T, 'abroad').length, queue = [];
      ctx.used = queue;
      for (var i = 0; i < n; i++) {
        var ev = C.events.pickEvent(rng, kindTable('fixed'), ctx);
        if (ev && queue.indexOf(ev.id) < 0) queue.push(ev.id);
      }
      var s = { no: state.seasonNo, seed: rng.int(1, 2147483646), abroad: state.player.abroad.league, phase: 'abroad', queue: queue, idx: 0, pending: null, starts: 0, champ: null, eng: null, roleNote: null, day: 0, results: [], eventSeen: [], playDone: false };
      state.season = s;
      return s;
    }
    function abroadStep(state, rng) {
      var s = state.season;
      if (s.pending) return { kind: 'event', pending: s.pending };
      while (s.idx < s.queue.length) {
        var id = s.queue[s.idx++];
        if (seen(s).indexOf(id) < 0) { s.pending = { id: id, phase: 'abroad' }; return { kind: 'event', pending: s.pending }; }
      }
      if (!s.playDone && setPending(state, rng, 'abroad', null, true, true)) return { kind: 'event', pending: s.pending };
      s.phase = 'end';
      return { kind: 'progress' };
    }
    function isSpRole(pl) { var r = (T.pitchRoles || []).filter(function (x) { return x.id === pl.prole; })[0]; return !r || r.group === '선발' || pl.prole === 'SWING'; }
    function abroadLine(rng, state) {
      var pl = playerForSim(state), AB = T.abroad, L = AB.leagues[pl.abroad.league], st = state.status;
      var share = C.league.startChance(ovr(state) - L.diff, st.managerTrust, st.chanceMod, T), G = L.games, line = {};
      if (pl.role !== 'P') {
        var B = AB.bat, o = C.create.sideOverall('B', pl.stats, T, true, true) - L.diff;
        var pa = Math.round(G * B.paPerGame * share), bb = Math.round(pa * clamp(B.bbBase + B.bbPerOvr * (o - 60), 0.03, 0.18)), hbp = Math.round(pa * 0.01), sf = Math.round(pa * 0.007);
        var ab = Math.max(0, pa - bb - hbp - sf), avg = clamp(B.avgBase + B.avgPerOvr * (o - 60) + rng.normal(0, 0.02), 0.15, 0.38), h = Math.round(ab * avg);
        var hr = Math.min(h, Math.max(0, Math.round(pa * clamp(B.hrBase + B.hrPerOvr * (o - 60), 0.003, 0.09) + rng.normal(0, 1.5))));
        var spd = pl.stats.speed || 50, sb = Math.round(G * share * clamp((spd - 50) * 0.004, 0, 0.3));
        var bat = { g: Math.round(G * Math.min(1, share * 1.05)), pa: pa, ab: ab, h: h, d2: Math.round((h - hr) * 0.22), d3: Math.round((h - hr) * 0.02 * spd / 60), hr: hr, bb: bb, hbp: hbp, sf: sf,
          so: Math.round(pa * clamp(B.soBase + B.soPerOvr * (o - 60), 0.07, 0.36)), sb: sb, cs: Math.round(sb * 0.3), gidp: Math.round(pa * 0.015) };
        var stealN = Math.min(bat.cs,Math.round((bat.sb+bat.cs)*(pl.careerGear&&pl.careerGear.steal||0)));
        bat.sb+=stealN;bat.cs-=stealN;
        bat.r = Math.round(pa * 0.11 + hr * 0.4); bat.rbi = Math.round(h * 0.38 + hr * 0.8);
        var rt = C.records.batBlock(bat);
        bat.wrcPlus = Math.round(clamp(100 + (rt.ops - AB.lg.ops) * B.wrcPerOps, -50, 300));
        bat.war = Math.round(((bat.wrcPlus - 100) / 100 * pa / 600 * 5 + pa / 600 * 2) * 100) / 100;
        line.bat = bat;
      }
      if (pl.role !== 'B') {
        var PT = AB.pit, op = C.create.sideOverall('P', pl.stats, T, true, true) - L.diff, sp = isSpRole(pl), scale = G / 144;
        var plan=C.create.pitchRows(pl.pitches,T).filter(function(q){return !q.off;});
        var pg=globalThis.N9PitchGrade, pgDelta=pg&&pg.delta||{S:{control:7,stuff:9},A:{control:3,stuff:4},B:{control:0,stuff:0},C:{control:-2,stuff:-3}};
        op += plan.reduce(function(total,q){
          var d=pg?pg.effective(pl,q.id,{rows:pg.repertoire(pl,{list:plan,custom:true})}):pgDelta[q.g];
          return total+q.u/100*(d.control*(T.overall.P.control||0)+d.stuff*(T.overall.P.stuff||0));
        },0);
        var gs = sp ? Math.round(PT.spStarts * share * scale) : 0, g = sp ? gs : Math.round(PT.rpGames * share * scale);
        var outs = sp ? Math.round(gs * clamp(PT.spIp + PT.spIpPerOvr * (op - 60), 3.5, 7.5) * 3) : Math.round(g * (pl.prole === 'LONG' ? 1.6 : 1) * 3);
        var ip = outs / 3, era = clamp(PT.eraBase + PT.eraPerOvr * (op - 60) + rng.normal(0, 0.45), 0.8, 9);
        var pit = { g: g, gs: gs, outs: outs, er: Math.round(era * ip / 9), h: Math.round(ip * clamp(0.95 - 0.006 * (op - 60), 0.6, 1.3)), hr: Math.round(ip * clamp(1.1 - 0.012 * (op - 60), 0.3, 2) / 9),
          bb: Math.round(ip * clamp(PT.bb9Base + PT.bb9PerOvr * (op - 60), 1, 6) / 9), hbp: Math.round(ip * 0.35 / 9), so: Math.round(ip * clamp(PT.k9Base + PT.k9PerOvr * (op - 60), 4, 14) / 9) };
        pit.r = pit.er + Math.round(pit.er * 0.08); pit.tbf = outs + pit.h + pit.bb + pit.hbp; pit.pc = Math.round(pit.tbf * 3.9);
        var good = clamp(0.5 + (AB.lg.era - era) * 0.08, 0.15, 0.85);
        if (sp) { pit.w = Math.round(gs * good * 0.75); pit.l = Math.round(gs * (1 - good) * 0.6); }
        else {
          pit.w = Math.round(g * 0.06); pit.l = Math.round(g * 0.05);
          if (pl.prole === 'CL') { pit.svo = Math.round(g * 0.6); pit.sv = Math.round(pit.svo * good * 1.1); pit.bs = Math.max(0, pit.svo - pit.sv); }
          else if (['SETUP', 'WIN'].indexOf(pl.prole) >= 0) pit.hld = Math.round(g * 0.4 * good * 1.4);
        }
        pit.eraPlus = Math.round(100 * AB.lg.era / Math.max(0.5, ip ? pit.er * 9 / ip : era));
        pit.fip = ip ? Math.round(((13 * pit.hr + 3 * (pit.bb + pit.hbp) - 2 * pit.so) / ip + AB.lg.fipC) * 100) / 100 : null;
        pit.war = Math.round(((AB.lg.era * 1.2 - era) / 9 * ip / 10) * 100) / 100;
        line.pit = pit;
        var mix = {}, list = plan, w = list.map(function(x){return x.u;}), tw = w.reduce(function (a, b) { return a + b; }, 0) || 1;
        list.forEach(function (x, i) {
          var info = C.create.pitchInfo(x.id, T) || { dv: 0 }, n = Math.round(pit.pc * w[i] / tw);
          if (n > 0) mix[x.id] = { n: n, v: Math.round(n * ((pl.stats.velo || 140) + info.dv + rng.normal(0, 0.6))) };
        });
        line.pitches = mix;
      }
      line.post = {};
      line.parts = [];
      return line;
    }

    // A home run can settle this clause on its own; AVG and pitcher wins
    // still use the ordinary season/decision rules, not scripted outcomes.
    function incentiveAtBat(state, days) {
      var s = state.season, c = state.player.contract, me = myTeam(state);
      if (state.quickMode || s.phase !== 'regular' || state.player.role === 'P' ||
          s.day < Math.floor(days.length * 0.65) || seen(s).indexOf('incentive_hr') >= 0 ||
          !c || s.no < c.start || s.no > c.end || !Array.isArray(c.incentiveTerms) ||
          C.events.unavailable(state.status) || !isStarter(state) ||
          !(days[s.day] || []).some(function (g) { return g.home === me || g.away === me; })) return null;
      var goal = c.incentiveTerms.find(function (t) {
        return t && t.metric === 'hr' && Number.isInteger(t.target) && t.target > 0 && t.amount > 0;
      });
      if (!goal || (state.contractBonusReceipts || {})['I' + s.no + '-hr']) return null;
      var line = A.seasonLine(state.player.role);
      return line && line.bat && line.bat.hr === goal.target - 1 ? goal : null;
    }

    function proStep(state, rng, limit, skipSeasonEvents) {
      var s = state.season, out = { kind: 'progress' };
      if (s.pending) return { kind: 'event', pending: s.pending };
      if (!skipSeasonEvents && !s.playDone && s.phase === 'end' && setPending(state, rng, s.abroad && !s.full ? 'abroad' : 'regular', null, true, true)) return { kind: 'event', pending: s.pending };
      if (s.abroad && !s.full) {   // 구단 자료 없는 해외 시즌(가명판): 이벤트 몇 개 + 간이 기록
        if (!skipSeasonEvents && s.phase !== 'end') return abroadStep(state, rng);
        if (skipSeasonEvents) s.phase = 'end';
        return { kind: 'seasonEnd' };
      }
      if (s.phase === 'regular') {
        var days = schedule(state), total = days.length;
        for (var n = 0; n < limit && s.day < total; n++) {
          if (!skipSeasonEvents && incentiveAtBat(state, days)) {
            s.pending = { id: 'incentive_hr', phase: 'regular' };
            return { kind: 'event', pending: s.pending };
          }
          var guarantee = typeof T.events.guaranteedAt === 'number' ? T.events.guaranteedAt : 0.33;
          if (!skipSeasonEvents && !s.playDone && s.day >= Math.floor(total * guarantee) && !C.events.unavailable(state.status) && setPending(state, rng, 'regular', null, true)) return { kind: 'event', pending: s.pending };
          if (skipSeasonEvents && state.quickMode === true && !s.full && !s.playDone && s.day >= Math.floor(total * guarantee) && !C.events.unavailable(state.status)) quickSilentPick(state, rng, 'regular', true);
          var oldCatcher = state.player.role !== 'P' && state.player.position === 'C' &&
            state.player.age >= (((T.events || {}).positionEvolution || {}).catcherAge || 30);
          if (!skipSeasonEvents && oldCatcher && s.day >= Math.floor(total / 2) && seen(s).indexOf('position_change') < 0) {
            var moveEvent = eventById('position_change');
            if (moveEvent && C.events.eligible(moveEvent, eventCtx(state, 'regular'))) {
              s.pending = { id: moveEvent.id, phase: 'regular' };
              return { kind: 'event', pending: s.pending };
            }
          }
          if (s.evIdx < s.evPos.length && s.evPos[s.evIdx] * total <= s.day) {
            s.evIdx++;
            if (!skipSeasonEvents && setPending(state, rng, 'regular')) return { kind: 'event', pending: s.pending };
            if (skipSeasonEvents && quickDealPending(state, rng)) return { kind: 'event', pending: s.pending };
          }
          days[s.day].forEach(function (g) {
            var r = playGame(state, rng, g.home, g.away, false);
            s.results.push([teamIds.indexOf(g.home), teamIds.indexOf(g.away), r.hs, r.as]);
          });
          s.day++;
          payIncentives(state,false);
        }
        if (s.day >= total) {
          if (!skipSeasonEvents && !s.playDone && (setPending(state, rng, 'regular', null, true) || setPending(state, rng, 'regular', null, true, true))) return { kind: 'event', pending: s.pending };
          startPostseason(state, rng);
        }
        return out;
      }
      if (s.phase === 'post') {
        var me = myTeam(state);
        for (var k = 0; k < limit; k++) {
          var g = C.league.postseasonNext(s.ps);
          if (!g) { s.champ = s.ps.champ; s.phase = 'end'; break; }
          var cur = C.league.postseasonCurrent(s.ps), mine = g.home === me || g.away === me;
          if (mine && s.psStage !== cur.k) {
            s.psStage = cur.k; s.psEvIdx = 0; s.psEv = C.events.planEvents(rng, T, C.league.eventStage(cur.k)).slice(0, C.league.PS_FORMAT[cur.k].need.max);
          }
          if (mine && s.psEvIdx < s.psEv.length && s.psEv[s.psEvIdx] * C.league.PS_FORMAT[cur.k].need.max <= cur.games.length) {
            s.psEvIdx++;
            if (!skipSeasonEvents && setPending(state, rng, C.league.eventStage(cur.k), cur.k)) return { kind: 'event', pending: s.pending };
          }
          // 일반 모드도 우승을 결정짓는 경기에서 가끔 우승 직전 장면이 뜬다(사용자 요청 12-17). 매번 오지 않게 경기마다 한 번 굴린다(추정 확률).
          if (!skipSeasonEvents && mine && s.titleRoll !== s.psLog.length) {
            var tid = quickTitleId(state);
            if (tid) {
              s.titleRoll = s.psLog.length;
              var tm = (T.events && T.events.titleMoment) || {};
              if (rng.chance(typeof tm.chance === 'number' ? tm.chance : 0.4)) {
                s.pending = { id: tid, phase: 'KS' };
                if (cur.k !== 'KS') s.pending.stage = cur.k;
                return { kind: 'event', pending: s.pending };
              }
            }
          }
          if (skipSeasonEvents && mine) {
            var id = quickTitleId(state);
            if (id) {
              s.pending = { id: id, phase: 'KS' };
              if (cur.k !== 'KS') s.pending.stage = cur.k;
              return { kind: 'event', pending: s.pending };
            }
          }
          recordPs(s, playGame(state, rng, g.home, g.away, true, g.k));
        }
        if (!C.league.postseasonNext(s.ps)) { s.champ = s.ps.champ; s.phase = 'end'; }
        return out;
      }
      return { kind: 'seasonEnd' };
    }

    // 진행. 고교는 이벤트 하나 또는 학년 마감, 프로는 maxDays 경기일만큼 돌리거나 이벤트가 생기면 멈춘다.
    function step(state, maxDays, skipSeasonEvents) {
      // 성장 방향을 직접 고르기 전에는 진행하지 않는다(추천이 그대로 적용되던 문제 방지)
      if (!state.player.typeFixed) throw new Error('성장 방향을 먼저 골라 주세요');
      if (state.stage === 'pro' && state.offer) {
        if (skipSeasonEvents) quickContract(state); else negotiate(state);
      }   // 협상을 고르지 않고 진행하면 구단 제시액(FA는 표준 기간, 해외 제안은 첫 제안)으로 계약
      if(!skipSeasonEvents&&stoveDue(state)){
        if(state.offer)return {kind:'progress'};
        var ss=state.season;
        if(!ss.pending)ss.pending={id:state.stove.id,phase:ss.abroad&&!ss.full?'abroad':'regular'};
        return {kind:'event',pending:ss.pending};
      }
      sync(state);
      var rng = rngOf(state), limit = typeof maxDays === 'number' ? maxDays : 20;
      try {
        if (state.stage === 'hs') return hsStep(state, rng, skipSeasonEvents);
        if (state.stage === 'draft') return { kind: 'draft' };
        if (state.stage !== 'pro') return { kind: 'retired' };
        return proStep(state, rng, limit, skipSeasonEvents);
      } finally {
        if (state.season) state.season.eng = A.seasonState();
        keep(state, rng);
      }
    }

    // 우리 팀이 이기면 이 경기에서 우승하는가? 상대만 3승한 경기나 리그 챔피언십은 제외.
    function quickTitleId(state) {
      var s = state.season;
      if (s.phase !== 'post' || !psOpponent(state) || C.events.unavailable(state.status) ||
          seen(s).some(function (id) { return has(titleCards, id); })) return null;
      var cur = C.league.postseasonCurrent(s.ps);
      if (!cur || ['KS', 'WS', 'JS'].indexOf(cur.k) < 0) return null;
      var seed = s.ps.seeds[cur.hi], hi = (s.ps.fmt ? seed.team : seed) === myTeam(state);
      var need = C.league.PS_FORMAT[cur.k].need;
      if (cur.w[hi ? 0 : 1] + 1 !== (hi ? need.hi : need.lo)) return null;
      var pl = state.player;
      return pl.role !== 'P' ? 'quick_title_bat' : pl.prole === 'SP' ? 'quick_title_sp' : 'quick_title_rp';
    }

    // 결산 직후 새 시즌 상태를 저장한다. 한국시리즈 등에서 일시 중단하면 성장 기준도 세이브에 남긴다.
    function quickSeason(state) {
      if (!state || state.quickMode !== true || !state.player.typeFixed) throw new Error('퀵 모드 선수가 아닙니다.');
      if (state.stage === 'hs') {
        var grade = state.hs.grade, h = step(state, 1, true);
        return { kind: 'settled', grade: grade, growth: h.applied, status: quickStatus(state, 'hs', 'hs' + grade) };
      }
      if (state.stage !== 'pro' || canRetire(state).forced) throw new Error('진행할 시즌이 없습니다.');
      if (state.offer) quickContract(state);
      var s = state.season, before = s.quickBase || Object.assign({}, state.player.stats);
      s.quickBase = before;
      if (s.pending && !has(titleCards, s.pending.id) && !quickDeal(s.pending.id)) s.pending = null;
      while (s.phase !== 'end') {
        // 일반 경기 진행 버튼과 같은 10일 묶음으로 RNG 경계를 맞춘다.
        var r = step(state, 10, true);
        if (r.kind === 'event') return r;
      }
      var assets = P ? P.totalAssets(state,C.stocks) : 0;
      var settled = finishSeason(state);
      var changes = {};
      Object.keys(before).forEach(function (k) {
        var delta = state.player.stats[k] - before[k];
        if (delta) changes[k] = delta;
      });
      var balance = P ? P.totalAssets(state,C.stocks) : assets;
      var statusGain = quickStatus(state, 'pro', 'pro' + s.no);
      return { kind: 'settled', season: s.no, row: settled.row, growth: changes, balance: balance, assetGain: balance - assets,
        status: statusGain, res: settled, before: { stats: before } };
    }
    // 퀵 모드는 이벤트 화면이 없어 인기·여론이 거의 안 오른다(사용자 요청 12-17). 학년·시즌이 끝날 때마다
    //  tuning events.quickStatus 범위에서 무작위로 올린다. 별도 흐름(fork)이라 기존 시드 결과는 그대로다.
    function quickStatus(state, kind, label) {
      var Q = (T.events.quickStatus || {})[kind];
      if (!Q || !state.status) return {};
      var r = C.events.applyEffects(rngOf(state).fork('quickStatus:' + label), state.status, Q, T);
      state.status = Object.assign({}, state.status, r.status);
      var log = {};
      Object.keys(r.log || {}).forEach(function (k) { if (r.log[k]) log[k] = r.log[k]; });
      return log;
    }

    function quickContract(state) {
      var offer = state.offer;
      if (!offer) return;
      if (offer.kind === 'abroad' || offer.kind === 'market') {
        var first = offer.options[0];
        var same = offer.options.filter(function (v) { return v.team === myTeam(state); })[0];
        var selected = same || first;
        if (!selected && offer.kind === 'market') { state.offer = null; return; }
        negotiate(state, selected ? selected.id : 'stay');
        if (state.offer && state.offer.kind === 'yearly') negotiate(state, 'accept');
      } else negotiate(state, 'accept');
    }

    // 특별 경기의 9회 결과를 그대로 대진표에 넣는다. 경기 전체를 다시 돌려 기록을 두 번 더하지 않는다.
    function closeTitleGame(state, rng, line, outcome) {
      var s = state.season, g = C.league.postseasonNext(s.ps), home = myTeam(state) === g.home;
      var score = line && line.titleScore;
      var us = int(score && score.us, 0, 99, 2), them = int(score && score.them, 0, 99, 2);
      if (!score && ['save', 'cg', 'sho', 'perfect', 'nohit', 'walkoff_hit', 'walkoff_hr', 'hit_rbi', 'hr'].indexOf(outcome) >= 0) us++;
      var r = { hs: home ? us : them, as: home ? them : us, me: line };
      if (us === them) {
        // 동점일 때만 남은 승부를 팀 전력으로 계산한다(내 기록 중복 누적 없음).
        var extra = A.simGame(g.home, g.away, { rng: rng, post: true, sim: { innings: 1 }, edge: titleEdge(s, g.k) });
        r.hs += extra.hs; r.as += extra.as;
      }
      s.psMyGames++;
      if (line && (line.pit || line.bat)) {
        s.starts++;
        // 이벤트 bridge 입력은 시즌 집계에서와 같이 검증된 숫자만 채택한다.
        addFinal(s, g.k, { bat: C.records.batBlock(line.bat), pit: C.records.pitBlock(line.pit) });
      }
      s.rest = line && line.pit ? s.rest + 1 : 0;
      state.status = C.events.tickGame(state.status);
      var cur = C.league.postseasonCurrent(s.ps), seed = s.ps.seeds[cur.hi], me = myTeam(state);
      var hi = (s.ps.fmt ? seed.team : seed) === me;
      recordPs(s, r);
      return { stage: g.k, number: g.n, team: me, opponent: home ? g.away : g.home,
        runs: home ? r.hs : r.as, against: home ? r.as : r.hs, line: line || null,
        wins: cur.w[hi ? 0 : 1], losses: cur.w[hi ? 1 : 0], champion: s.ps.champ === me, eliminated: cur.done && s.ps.champ !== me };
    }

    function eventById(id) {
      if (has(titleCards, id)) return titleCards[id];
      if (has(stoveCards,id)) return stoveCards[id];
      if (id === 'incentive_hr') {
        var base = eventById('bases_loaded_at_bat');
        return Object.assign({}, base, {
          id: id, title: '홈런 인센티브까지 하나', phases: ['regular'],
          moment: Object.assign({}, base.moment, { inning: 7, bases: 'none', outs: 1 }),
          outcomes: { out: {}, hit: {}, hit_rbi: {}, xbh: {}, hr: {} }
        });
      }
      var side = id === 'hs_breakout_b' ? 'B' : id === 'hs_breakout_p' ? 'P' : '';
      var baseId = side === 'B' ? 'hs_big_at_bat' : 'hs_big_inning';
      for (var i = 0; i < EV.events.length; i++) {
        var e = EV.events[i];
        if (e.id === id) return e;
        if (side && e.id === baseId) return Object.assign({}, e, {
          id: id, title: '슈퍼 유망주 · 고교 급성장',
          text: side === 'B' ? '안타를 치면 타격 능력치 하나가 오릅니다.' : '실점 없이 이닝을 마치면 투구 능력치 하나가 오릅니다.'
        });
      }
      return null;
    }
    // v10 주전이면(선발 출장 확률 playing.starterLine 이상) 대타 이벤트를 선발 출장 타석으로 보여 준다(starterView: 제목·글·상황만 바뀌고 결과 효과는 같음)
    function isStarter(state) {
      if (!state || state.stage !== 'pro' || !state.status) return false;
      var st = state.status;
      return C.league.startChance(ovr(state), st.managerTrust, st.chanceMod, T) >= (T.playing && typeof T.playing.starterLine === 'number' ? T.playing.starterLine : 0.5);
    }
    function eventOf(state, id) {
      var ev = eventById(id), v = ev && ev.starterView;
      var box = pendingBox(state), pending = box && box.pending;
      if(ev&&['train_hard','hs_coach'].includes(id)&&pending&&pending.id===id&&!pending.practice&&state.player){
        var skill=globalThis.N9CareerStat,p=state.player,keys=(p.role==='P'?skill.list(p,'P'):p.role==='TW'?[...new Set(skill.list(p,'B').concat(skill.list(p,'P')))]:skill.list(p,'B')).filter(function(k){return skill.keys.includes(k)&&skill.value(p,k)<99;});
        var choices=keys.map(function(k){return {id:'n9stat_'+k,label:skill.labels[k]+' 집중 훈련',results:[{w:6,text:skill.labels[k]+' 기본기 훈련에 성과가 있었다.',effects:{managerTrust:1,n9statTrain:k}},{w:4,text:'새 동작은 익혔지만 아직 실력으로 이어지지 않았다.',effects:{managerTrust:1}}]};});
        if(p.role!=='B')choices=choices.concat((p.pitches||[]).filter(function(q){return !q.off&&q.lv<T.pitches.lvCap;}).map(function(q){var info=T.pitches.list.find(function(x){return x.id===q.id;});var name=info?info.label:q.id;return {id:'n9pitch_'+q.id,label:name+' 강화 ('+C.create.pitchGrade(q.lv)+')',results:[{w:7,text:name+' 강화 훈련에 성과가 있었다.',effects:{managerTrust:1,pitchImprove:{id:q.id,range:[4,9]}}},{w:3,text:'훈련 성과가 아직 나타나지 않았다.',effects:{managerTrust:1}}]};}));
        if(choices.length)ev=Object.assign({},ev,{choices:ev.choices.concat(choices)});
      }
      if(has(stoveCards,id)&&(!stoveDue(state)||state.offer||state.stove.id!==id||!pending||pending.id!==id))return null;
      if(ev&&id==='role_change'&&pending&&pending.id===id){
        var target=roleTarget(state,pending);if(!target)return null;
        return Object.assign({},ev,{targetRole:target,text:'현재 보직: '+roleName(state.player.prole)+' · 제안 보직: '+roleName(target)+'. 감독이 새 보직을 맡아 보라고 한다.',
          choices:ev.choices.map(function(ch){
            if(ch.id!=='yes')return ch;
            return Object.assign({},ch,{label:roleName(target)+' 맡기',results:ch.results.map(function(r){return Object.assign({},r,{effects:Object.assign({},r.effects,{proleChange:target})});})});
          })});
      }
      if (id === 'incentive_hr') {
        var goal = state && state.stage === 'pro' && box && incentiveAtBat(state, schedule(state));
        if (!goal || !pending || pending.id !== id || pending.practice) return null;
        return Object.assign({}, ev, {
          text: '시즌 ' + goal.target + '홈런까지 하나. 이 타석에서 홈런을 치면 인센티브 ' +
            C.salary.wonText(goal.amount) + '을 받습니다.'
        });
      }
      if ((id === 'hs_breakout_b' || id === 'hs_breakout_p') &&
          (!state || state.stage !== 'hs' || state.quickMode === true || !state.player.superProspect ||
           !state.hs || state.hs.grade !== 1 || id !== (state.player.role === 'P' ? 'hs_breakout_p' : 'hs_breakout_b'))) return null;
      if (ev && pending && pending.id === id && pending.practice) {
        return Object.assign({}, ev, { title: '가상 훈련 · ' + ev.title, text: '경기 출전이 아닌 가상 상황 훈련입니다. 결과는 시즌 기록이나 상태에 반영되지 않습니다.', starterView: null, practice: true });
      }
      if (ev && id === 'cycle_challenge' && box) {
        // 경기 상황은 시즌·일자·이벤트 번호에 고정한다. 재접속/미리보기로 추첨 결과가 바뀌지 않는다.
        var crng = C.rng.createRng(['cycle', box.seed, box.no, box.day, box.evIdx].join('|'));
        var labels = ['단타', '2루타', '3루타', '홈런'], available = ['1B', '2B', '3B', 'HR'];
        var count = crng.int(2, 3), picked = [];
        while (picked.length < count) picked.push(available.splice(crng.int(0, available.length - 1), 1)[0]);
        var order = ['1B', '2B', '3B', 'HR'];
        var complete = order.filter(function (hit) { return picked.indexOf(hit) >= 0; }).map(function (hit) { return labels[order.indexOf(hit)]; });
        var need = order.filter(function (hit) { return picked.indexOf(hit) < 0; }).map(function (hit) { return labels[order.indexOf(hit)]; });
        return Object.assign({}, ev, {
          text: '기록한 안타: ' + complete.join(' · ') + '. 남은 ' + (4 - count) + '타석에서 ' + need.join(' · ') + ' 기록이 필요해요.',
          moment: Object.assign({}, ev.moment, { cyclePre: picked, inning: 2 + count * 2 })
        });
      }
      if (ev && id === 'position_change') {
        var player = state.player, pos = player.position;
        if (pos === 'C' && player.age >= (((T.events || {}).positionEvolution || {}).catcherAge || 30))
          return Object.assign({}, ev, { title: '포수에서 1루로', text: '포수 수비 부담을 줄이고 더 오래 뛰도록 주 포지션을 1루로 옮기자는 제안입니다. 포수 적성은 남습니다.' });
        if (pos === '3B')
          return Object.assign({}, ev, { title: '3루 수비 부담을 덜 기회', text: '지속적인 3루 수비 부담을 줄이기 위해 외야를 새 주 포지션으로 맡자는 제안입니다. 3루 적성은 남습니다.' });
      }
      if (ev && id === 'nonfa_ext' && state.stage === 'pro') {
        var et = extTerms(state);
        return Object.assign({}, ev, { text: ev.text + ' 제시 조건: ' + et.years + '년 총액 ' + C.salary.wonText(et.total) + ' (' + C.salary.breakdown(et) + ' · 시즌별 ' + C.salary.bonusTerms(et,state.player.role,state.player.prole).map(function(t){return C.salary.targetLabel(t)+' '+C.salary.wonText(t.amount);}).join(' / ') + '). 받아들이면 다음 시즌부터 이 계약이 시작되고, 계약이 끝나는 시즌에 FA 자격을 얻어요.' });
      }
      if (!v || !isStarter(state)) return ev;
      return Object.assign({}, ev, { title: v.title || ev.title, text: v.text || ev.text, moment: Object.assign({}, ev.moment, v.moment || {}), starterView: null, asStarter: true });
    }
    function pendingBox(state) { return state.stage === 'hs' ? state.hs : state.season; }
    function momentCtx(state, rng, ev, phase) {
      var hs = state.stage === 'hs';
      var ctx = { rng: rng, player: playerForSim(state), playerTeam: hs ? teamIds[0] : myTeam(state), event: ev, phase: phase, hs: hs };
      if (!hs) ctx.fixture = eventFixture(state);
      ctx.post = !hs && state.stage === 'pro' && !!state.season && state.season.phase === 'post';
      if (ev.quickTitle) ctx.quickOpponent = psOpponent(state);
      return ctx;
    }

    // 직접 플레이 진행 객체(화면용). 엔진이 없으면 null(자동 결과로 해결).
    function liveMoment(state) {
      var box = pendingBox(state), p = box && box.pending, ev = p && eventOf(state, p.id);
      if (!ev || ev.kind !== 'play' || typeof A.live !== 'function') return null;
      var rng = rngOf(state), lv = A.live(momentCtx(state, rng, ev, p.phase));
      if (lv) lv.commit = function () { keep(state, rng); };
      return lv;
    }

    // 이벤트 카드 해결. 플레이 이벤트는 outcome이 오면(직접 플레이) 그걸 쓰고, 없으면 엔진으로 그 상황 하나를 자동으로 돌린다.
    //  line(선택): 직접 플레이 화면이 넘긴 그 상황의 기록 { bat?, pit? }. 자동 결과면 엔진이 만든 기록을 쓴다.
    function resolvePending(state, given, line) {
      var box = pendingBox(state), p = box && box.pending, ev = p && eventOf(state, p.id);
      if (!ev || seen(box).indexOf(ev.id) >= 0 || (positionEvent(ev.id)&&!positionAllowed(state)) ||
          (exitEvent(ev.id)&&!exitAllowed(state))) { if (box) box.pending = null; return Promise.resolve(null); }
      if((positionEvent(ev.id)||exitEvent(ev.id))&&ev.kind==='choice'&&!ev.choices.some(function(c){return c.id===given;}))return Promise.resolve(null);
      if (resolving.has(box)) return resolving.get(box);
      if (ev.quickTitle && quickTitleId(state) !== p.id) return Promise.reject(new Error('우승 결정전 대진을 확인해 주세요.'));
      var rng = rngOf(state), auto = null;
      var direct = !!(given && (has(ev.outcomes, given) || given === 'none' || given === 'sub' || given === 'runner_out' || given === 'runner_walkoff'));
      var mctx = momentCtx(state, rng, ev, p.phase);
      mctx.onLine = function (l) { auto = l; };
      var go = ev.kind === 'play'
        ? (direct ? Promise.resolve(given) : ev.defenseMode ? Promise.resolve('defense_hold') : A.playMoment(mctx))
        : Promise.resolve(ev.kind === 'choice' && typeof given === 'string' ? given : null);
      var task = go.then(function (outcome) {
        if (box.pending !== p || seen(box).indexOf(ev.id) >= 0) return null;
        if (ev.kind === 'play' && !p.practice) {
          var statLine = direct ? line : auto;
          if (ev.id === 'incentive_hr' && statLine && statLine.bat) {
            // The scheduled game itself is counted by ordinary progression.
            statLine = { bat: Object.assign({}, statLine.bat, { g: 0 }) };
          }
          recordMoment(state, statLine);
        }
        var r = p.practice
          ? { status: state.status, log: {}, effects: {}, outcome: outcome }
          : C.events.resolveEvent(rng, ev, state.status, T, outcome, eventCtx(state, p.phase));
        state.status = r.status;
        var dom = (state.records || []).filter(function (x) { return !x.league; }).length;
        var pr = C.events.applyPlayer(rng, state.player, r.effects, T, { seasonNo: state.seasonNo, teamIds: teamIds, domSeasons: dom });
        var keepName = state.player.name;
        state.player = pr.player; state.player.name = keepName;
        var breakoutB = ev.id === 'hs_breakout_b', breakoutP = ev.id === 'hs_breakout_p';
        if (direct && !p.practice && (breakoutB && ['hit', 'hit_rbi', 'xbh', 'hr', 'walkoff_hit', 'walkoff_hr'].indexOf(r.outcome) >= 0 ||
            breakoutP && r.outcome === 'escape')) {
          var before = ovr(state), boost = C.growth.highSchoolBreakout(rng, state.player, T, breakoutB ? 'B' : 'P');
          if (boost) {
            state.player = boost.player;
            r.log.breakout = { stat: boost.stat, gain: boost.gain };
            r.log.grow = ovr(state) - before;
          }
        }
        Object.keys(pr.log).forEach(function (k) { r.log[k] = pr.log[k]; });
        // Only the existing coaching event's explicit successful targeted choice can award this.
        var supp=r.effects&&r.effects.n9statTrain, n9=globalThis.N9CareerStat;
        if(!p.practice&&['train_hard','hs_coach'].includes(ev.id)&&r.choice&&r.choice.id==='n9stat_'+supp&&n9.keys.includes(supp)){
          var own=state.player, oldProfile=own.statProfile;
          n9.ensure(own,oldProfile);
          var oldValue=own.statProfile.stats[supp],nextValue=Math.min(99,Math.round((oldValue+1)*10)/10);
          if(nextValue>oldValue){own.statProfile.stats[supp]=nextValue;own.statProfile.source[supp]='trained';r.log.supplemental={stat:supp,gain:Math.round((nextValue-oldValue)*10)/10};}
        }
        if(positionEvent(ev.id))state.player.lastPositionAge=state.player.age;
        if(exitEvent(ev.id))state.player.outboundDecision=given==='no'?'stay':ev.id==='abroad_us'?'us':'jp';
        if (ev.id === 'nonfa_ext' && r.choice && r.choice.id === 'yes' && state.stage === 'pro') { var et = extTerms(state); state.player.ext = { years: et.years, perYear: et.perYear, sign: et.sign || 0, inc: et.inc || 0, season: state.seasonNo }; C.salary.signBonus(state,et,state.seasonNo+1); }
        if (pr.log.trade) joined(state, pr.log.trade);
        if (state.stage === 'hs' && ev.kind === 'play') state.hs.boost = (state.hs.boost || 0) + (ev.hsBoost && has(ev.hsBoost, r.outcome) ? ev.hsBoost[r.outcome] : 0);
        var game = ev.quickTitle ? closeTitleGame(state, rng, direct ? line : auto, r.outcome) : null;
        seen(box).push(ev.id);
        if(ev.stove&&state.stove&&state.stove.season===state.seasonNo)state.stove.done=true;
        if (ev.kind === 'play') box.playDone = true;
        box.pending = null;
        if (C.stocks) C.stocks.tick(state);   // 이벤트를 누를 때마다 가상 주식 시세가 한 칸 움직인다
        keep(state, rng);
        var result = { event: ev, outcome: r.outcome, log: r.log, text: r.text, choice: r.choice || null };
        if (direct && line && line.batLabel) result.text = '결과: ' + line.batLabel;
        if (game) result.game = game;
        return result;
      });
      resolving.set(box, task);
      task.then(function () { resolving.delete(box); }, function () { resolving.delete(box); });
      return task;
    }

    // v10 이벤트 상황(직접 플레이·자동 결과)에서 낸 기록을 그 시즌 기록(정규시즌 소속 팀 칸 / 가을야구)에 더한다.
    //  전에는 결과 키만 이벤트 효과에 쓰고 기록은 버려서, 직접 친 홈런·세이브·홀드가 시즌·통산 기록에 빠졌다.
    //  고교(공식 계산 + 결과 보너스)와 구단 자료 없는 해외 시즌(간이 기록)은 그대로 둔다.
    function recordMoment(state, line) {
      var s = state.season;
      if (!line || state.stage !== 'pro' || !s || (s.abroad && !s.full) || typeof A.addMoment !== 'function') return false;
      var post = s.phase === 'post';
      var maxG = post ? s.psMyGames + 1 : GAMES;
      var ok = false;
      try { ok = A.addMoment(line, { post: post, team: myTeam(state), maxG: maxG }); } catch (e) { ok = false; }
      if (ok) { s.eng = A.seasonState(); if (!post) payIncentives(state,false); }
      return ok;
    }

    function payIncentives(state,final,line) {
      if(state.stage!=='pro'||!state.player.contract||!state.player.contract.incentiveTerms) return 0;
      return C.salary.settleIncentives(state,line||A.seasonLine(state.player.role)||{}, (state.season && state.season.abroad && !state.season.full && T.abroad.leagues[state.season.abroad] ? T.abroad.leagues[state.season.abroad].games : GAMES), final);
    }
    function perfOf(role, line) {
      var vals = [];
      if (role !== 'P' && line.bat && typeof line.bat.wrcPlus === 'number') vals.push((line.bat.wrcPlus - 60) / 100);
      if (role !== 'B' && line.pit && typeof line.pit.eraPlus === 'number') vals.push((line.pit.eraPlus - 60) / 100);
      if (!vals.length) return 0.3;
      return clamp(Math.max.apply(null, vals), 0, 1);
    }

    // 시즌 결산: 기록실 한 줄 → 성장 → 잘 성장했으면 고유 기술 후보 제안 → 다음 시즌
    function finishSeason(state) {
      var s = state.season;
      if (state.stage !== 'pro' || !s || s.phase !== 'end' || s.pending || state.timelineComplete) throw new Error('season not finished');
      var calendarYear = yearOf(state);
      var rng = rngOf(state), pl = state.player, abroad = s.abroad || null, synth = !!abroad && !s.full;
      var line = synth ? abroadLine(rng, state) : (A.seasonLine(pl.role) || {});
      var table = synth ? [] : rankTable(state), at = table.map(function (r) { return r.team; }).indexOf(myTeam(state));
      // 순위는 같은 묶음(미국은 지구, 그 밖은 리그 전체) 안의 자리. 미국은 최하 5위
      var rank = synth ? null : at < 0 ? 0 : 1 + table.slice(0, at).filter(function (r) { return r.league === table[at].league && r.div === table[at].div; }).length;
      var champ = !synth && s.champ === myTeam(state);
      var o = ovr(state), prev = state.records.length ? state.records[state.records.length - 1] : null;
      var row = C.records.seasonRow(s.no, pl, o, line, synth ? {} : { team: myTeam(state), rank: rank, champ: champ, award: champ ? '우승' : '' });
      if (abroad) { row.team = synth ? null : myTeam(state); row.league = abroad; }
      if (calendarYear != null) {
        row.year = calendarYear;
        var club = row.team && A.teams().find(function (x) { return x.id === row.team; });
        if (club) row.teamLabel = club.name;
        (row.parts || []).forEach(function (pt) {
          var tc = A.teams().find(function (x) { return x.id === pt.team; });
          if (tc) pt.teamLabel = tc.name;
        });
      }
      // 수상 일지: 개인 순위표 1위면 타이틀. 순위표가 없는 시즌만 리그 1위 추정값과 비교한다(엔진 rng 흐름은 건드리지 않게 갈라진 흐름으로)
      var board=null;
      if (!synth) try { board=rankBoard(state); } catch (boardError) { board=null; }
      var rankGames=Object.create(null), rankLeague=Object.create(null);
      table.forEach(function(r){rankGames[r.team]=r.g;});
      A.teams().forEach(function(t){rankLeague[t.id]=t.league||'';});
      var estimate = C.records.judgeTitles(row, { rng: rng.fork('titles:' + s.no), tuning: T.titles, league: abroad || 'kbo', games: synth ? (T.abroad.leagues[abroad] ? T.abroad.leagues[abroad].games : GAMES) : GAMES, env: synth || typeof A.envTotals !== 'function' ? null : A.envTotals() });
      row.titles = board && C.records.rankTitles(board, { games: rankGames, own: myTeam(state), league: abroad || 'kbo', leagueOf: abroad ? function(id){return rankLeague[id]||'';} : null, tuning: T.titles, estimate: estimate }) || estimate;
      if (!synth) {
        var meta = abroad && LGS[abroad] && LGS[abroad].meta[myTeam(state)];
        row.honors = C.records.judgeHonors(row, { games: GAMES, scope: meta && meta.league, field: s.awardField, finals: s.awardFinal, history: state.records });
      }
      if (typeof pl.salary === 'number') { row.salary = pl.salary; row.contract = pl.contract ? pl.contract.kind : 'yearly'; }
      var incentivePaid=payIncentives(state,true,line);
      // 결산 화면은 이미 다음 시즌이 시작된 뒤 열리므로, 종료된 시즌의 순위표와 구단 정보를 미리 고정한다.
      // 결과 객체에서만 보관하고 세이브에는 기존 압축 기록만 저장한다.
      var rankSummary=null;
      if (!synth) {
        try {
          var metaById=Object.create(null), lg=leagueOf(state);
          A.teams().forEach(function(t){metaById[t.id]={name:t.name,league:t.league||''};});
          if(board&&board.games){
            rankSummary={board:board,calendar:table,own:myTeam(state),league:lg,seasonNo:s.no,year:calendarYear,
              season:{full:!!s.full,abroad:abroad},teams:metaById};
            if(typeof opts.historyIdentity==='function'){
              ['B','P'].forEach(function(side){
                (side==='P'?board.pit:board.bat).forEach(function(r){
                  if(r.id!=='me')r.historyId=opts.historyIdentity(state,r.id,side);
                });
              });
              if(C.playerHistory){
                var packet=C.playerHistory.snapshot(board,s.no,lg,function(id,side){
                  var item=(side==='P'?board.pit:board.bat).find(function(r){return r.id===id;});
                  return item&&item.historyId;
                },function(id){return metaById[id]?metaById[id].name:id;});
                if(packet)state.rankHistory=C.playerHistory.clean((state.rankHistory||[]).concat([packet]),s.no);
              }
            }
          }
        } catch (archiveError) { /* Existing season settlement takes priority. */ }
      }
      state.records = C.records.appendSeason(state.records, row, T);
      var rent=P?P.settleRent(state,s.no):0;
      var drop = abroad ? abroadDrop(abroad, o) : 0;   // v10 해외 리그 하락 배율(오버롤이 아주 높으면 0)
      var grown = C.growth.seasonEnd(rng, pl, T, perfOf(pl.role, line), { extra: drop, ageRelief: P ? P.ageRelief(state) : 0, proSeason: s.no });
      var after = grown.player;
      var ovrAfter = C.create.overall(after, T);
      if (TR) after.ovrPeak = Math.max(typeof after.ovrPeak === 'number' ? after.ovrPeak : 0, ovrAfter);
      var uniqueCtx = { ovr: ovrAfter, award: champ, traitsOn: !!TR, peak: after.ovrPeak, everChamp: state.records.some(function (r) { return r.champ === true; }) };
      var g = TR && P ? {player:after,granted:null} : C.skills.grantRandom(rng, catalog, after, T, uniqueCtx);
      if(TR && typeof TR.uniquePool==='function'){
        state.skillChoice=null;
        var existing=Object.assign({},state,{player:after});
        if(!nativeUnique(existing)&&(Array.isArray(state.nativeChoice)&&state.nativeChoice.length||state.nativeUnique||
          C.skills.canGrant(ovrAfter,champ,T,uniqueCtx))){
          var names=Array.isArray(state.nativeChoice)?state.nativeChoice:[state.nativeUnique];
          var candidates=drawNativeChoices(after,names,rng.fork('unique:'+s.no));
          if(candidates.length)state.nativeChoice=candidates;
        }
      }else if(TR && P)state.skillChoice=P.offer(Object.assign({},state,{player:after}),catalog,C.skills,T,uniqueCtx,rng.fork('unique:'+s.no));
      state.player = g.player;
      state.player.name = pl.name;
      state.notice = g.granted ? { skill: g.granted, season: s.no } : null;
      state.status = Object.assign({}, state.status, { injury: null, suspend: 0, injCount: 0 });
      var moved = null;
      if (calendarYear === YEAR_MAX) {
        state.timelineComplete = true;
        state.offer = null;
        state.deal = null;
      } else {
        moved = move(state, rng, perfOf(pl.role, line));
        state.seasonNo = s.no + 1;
        contractStep(state, perfOf(pl.role, line), moved, rng);
        newSeason(state, rng);
        prepareStove(state);
      }
      keep(state, rng);
      return { row: row, rankSummary:rankSummary, rent:rent, incentivePaid:incentivePaid, prev: prev, titles: row.titles.slice(), applied: grown.applied, pitchTraining:grown.pitchTraining||null,pitchAdd:grown.pitchAdd||null, granted: g.granted, rank: rank, champ: champ, ovrAfter: C.create.overall(state.player, T), abroad: abroad, drop: drop, moved: moved, retire: canRetire(state), offer: state.offer };
    }

    // ---- 연봉·계약: 시즌이 끝나면 다음 시즌 연봉을 정한다 ----
    // FA를 선언한 시즌(faAt == 지금까지 국내 시즌 수)이면 FA 계약 제안, FA 계약 중이면 그대로, 해외면 해외 연봉, 그 밖엔 매년 협상.
    function domCount(state) { return (state.records || []).filter(function (r) { return !r.league; }).length; }
    // 최근 성적(사용자 요청 2026-12-17 '직전 시즌 성적 등락폭'): 기록실 마지막 줄(직전 시즌)과 그 앞줄의 성적. 기록이 없으면 null.
    function rowPerf(r) { return r && (r.bat || r.pit) ? perfOf(r.role, r) : null; }
    function salaryCtx(state, perf) {
      var pl = state.player, rs = state.records || [], last = rowPerf(rs[rs.length - 1]), before = rowPerf(rs[rs.length - 2]);
      var o = { ovr: ovr(state), perf: typeof perf === 'number' ? perf : last != null ? last : 0.4, service: domCount(state), age: pl.age, prev: pl.salary };
      if (before != null) o.perfPrev = before;
      return o;
    }
    // 대형 선수(사용자 정의 2026-12-17): 고유 기술이 있거나 우승 3회 이상(tuning salary.fa.ret.star.minChamps). 해외 복귀 계약에 쓴다.
    function bigStar(state) {
      var R = T.salary.fa.ret && T.salary.fa.ret.star, champs = (state.records || []).filter(function (r) { return r.champ === true; }).length;
      return !!(nativeUnique(state) || C.skills.uniqueCount(state.player, catalog) > 0 || (R && champs >= (R.minChamps || 3)));
    }
    function contractStep(state, perf, moved, rng) {
      var pl = state.player, S = C.salary, o = salaryCtx(state, perf), next = state.seasonNo;
      state.offer = null;
      var ex = pl.ext; delete pl.ext;   // 비FA 다년계약은 받아들인 시즌 끝에만 쓴다
      if (typeof pl.salary !== 'number') pl.salary = T.salary.min;
      // v10 해외 구단(실명판): 진출하면 그 리그 구단 0~4곳 제안, 계약이 끝나면 한·미·일 구단 제안
      if (moved && moved.offers && full(moved.to)) {
        var list = S.abroadOffers(T, rng || rngOf(state), o, { league: moved.to, teams: idsOf(moved.to) });
        state.offer = { kind: 'abroad', league: moved.to, rookie: false, options: list };
        return;
      }
      if (fullAbroad(pl)) {
        var c = pl.contract;
        if (c && c.kind === 'abroad' && next <= c.end) { pl.salary = c.salary; return; }
        state.offer = { kind: 'market', options: marketFor(state, rng || rngOf(state), o) };
        return;
      }
      if (pl.abroad) {
        var amt = S.abroadSalary(T, pl.abroad.league, o);
        pl.salary = amt; pl.contract = { kind: 'abroad', years: 1, start: next, end: next, salary: amt };
        return;
      }
      if (moved && moved.to === 'home') {   // 국내 복귀: 원소속 구단 포함 국내 구단 제안 중에서 고른다
        state.offer = { kind: 'fa', team: pl.teamId, moved: true, ret: true, options: S.faMarket(T, rng || rngOf(state), o, { home: pl.teamId, others: domIdsFor(state).filter(function (t) { return t !== pl.teamId; }), ret: true, star: bigStar(state) }) };
        return;
      }
      if (ex && !moved && ex.season === next - 1) {   // 비FA 다년계약을 받아들인 시즌이 끝났다: 다음 시즌부터 시작(이동했으면 없던 일)
        pl.salary = ex.perYear;
        pl.contract = C.salary.attachIncentives({ kind: 'fa', years: ex.years, start: next, end: next + ex.years - 1, salary: ex.perYear, ext: true },ex,pl);
        state.deal = { kind: 'fa', ext: true, team: pl.teamId, salary: ex.perYear, years: ex.years, sign: ex.sign || 0, inc: ex.inc || 0, total: ex.perYear * ex.years + (ex.sign || 0) + (ex.inc || 0), result: 'fa', season: next };
        return;
      }
      var faNow = (moved && moved.to === 'fa') || (pl.faAt && pl.faAt === o.service);
      if (faNow) {
        // v10 FA 시장: 원소속팀 포함 3~4개 구단 제안 중에서 고른다(시장에 나가면 3~4개, 잔류 우선이면 3개에 원소속팀이 후하게)
        var market = !!(moved && moved.to === 'fa'), home = pl.teamId;
        var opts = S.faMarket(T, rng || rngOf(state), o, { home: home, others: domIdsFor(state).filter(function (t) { return t !== home; }), count: market ? undefined : 3, loyal: !market });
        state.offer = { kind: 'fa', team: home, moved: market, options: opts };
        return;
      }
      if (pl.contract && pl.contract.kind === 'fa' && next <= pl.contract.end) { pl.salary = pl.contract.salary; return; }
      state.offer = S.yearlyOffer(T, o, pl.salary);
    }
    function marketFor(state, rng, o) {
      var pl = state.player, home = homeTeam(pl);
      return C.salary.marketOffers(T, rng, o, { home: home, star: bigStar(state), dom: domIdsFor(state), us: LGS.us ? idsOf('us') : null, jp: LGS.jp ? idsOf('jp') : null })
        .filter(function (x) { return x.lg === 'kbo' || LGS[x.lg]; });
    }
    // 해외 구단 입단(제안 하나 고름). rookie: 슈퍼 유망주가 해외에서 시작
    function signAbroad(state, pick, how) {
      var pl = state.player, next = state.seasonNo, prev = pl.abroad;
      var from = prev && domIds.indexOf(prev.from) >= 0 ? prev.from : pl.teamId;
      var rows = prev && prev.startRows != null ? prev.startRows : state.records.filter(function (r) { return r.league; }).length;
      pl.abroad = { league: pick.lg, from: from, team: pick.team, startRows: rows };
      pl.history = (pl.history || []).concat([{ league: pick.lg, team: pick.team, season: next, how: how || 'abroad' }]);
      pl.salary = pick.perYear;
      pl.contract = { kind: 'abroad', years: pick.years, start: next, end: next + pick.years - 1, salary: pick.perYear, optOut: !!pick.optOut };
      use(pick.lg, state); joined(state, pick.team);
    }
    // 국내 구단 입단(해외 계약 만료 뒤 국내 제안을 고르거나 복귀)
    function signHome(state, pick, how) {
      var pl = state.player, next = state.seasonNo;
      delete pl.abroad;
      use('kbo', state);
      var to = domIdsFor(state).indexOf(pick.team) >= 0 ? pick.team : pl.teamId;
      pl.teamId = to;
      pl.history = (pl.history || []).concat([{ team: to, season: next, how: how || 'return' }]);
      pl.salary = pick.perYear;
      pl.contract = { kind: 'fa', years: pick.years, start: next, end: next + pick.years - 1, salary: pick.perYear };
      joined(state, to);
    }
    // FA 원소속팀 재협상 1회(사용자 요청 12-18): 원소속팀 제안 총액을 다른 구단 최고 총액을 보고 올린다(소폭·맞춤·그 이상 중 하나, 확률).
    function renegotiate(state) {
      var offer = state.offer;
      if (!offer || state.stage !== 'pro' || offer.kind !== 'fa' || !offer.options[0] || !offer.options[0].home) throw new Error('재협상할 원소속팀 제안이 없어요');
      if (offer.reneg) throw new Error('재협상은 한 번만 할 수 있어요');
      var rng = rngOf(state), r = C.salary.faRenego(T, rng, offer.options);
      keep(state, rng);
      offer.options = r.options;
      offer.reneg = { kind: r.kind, before: r.before, after: r.after, best: r.best };
      return offer.reneg;
    }
    // 협상 결과를 연봉·계약에 반영. choice: accept | hold | arb (매년), short | std | long·o1.. (FA), a1.. (해외 제안), m1.. (만료 뒤 제안), stay(해외 제안 거절)
    function negotiate(state, choice) {
      var offer = state.offer, pl = state.player;
      if (!offer || state.stage !== 'pro') throw new Error('협상할 계약이 없어요');
      var next = state.seasonNo, out, fresh = seasonFresh(state.season), lgBefore = leagueOf(state);
      if (offer.kind === 'abroad' || offer.kind === 'market') {
        var op = offer.options.filter(function (x) { return x.id === choice; })[0];
        if (!op && (offer.kind!=='abroad'||offer.options.length||choice!=='stay')) throw new Error('제안을 하나 골라 주세요');
        if (offer.kind==='abroad') pl.outboundDecision=offer.league;
        if (!op) {   // 실제 제안이 없으면 기존 국내 계약 절차로 이어간다.
          state.offer = null;
          delete pl.abroad; use('kbo', state);
          if (offer.rookie) {
            pl.salary = T.salary.min; pl.contract = { kind: 'rookie', years: 1, start: next, end: next, salary: T.salary.min };
            out = { kind: 'abroad', result: 'stay', team: pl.teamId, salary: pl.salary, years: 1 };
          } else {
            state.offer = C.salary.yearlyOffer(T, salaryCtx(state, 0.4), pl.salary);
            pl.faFree = true;   // 무응찰로 남았으면 이듬해부터 FA 계약을 맺을 때까지 매년 FA 자격
            out = { kind: 'abroad', result: 'stay', team: pl.teamId };
          }
          state.deal = out;
          if (fresh && (lgBefore !== leagueOf(state) || (state.season && state.season.full))) newSeason(state, rngOf(state));
          return out;
        }
        delete pl.faFree;
        if (op.lg === 'kbo') signHome(state, op, 'return');
        else signAbroad(state, op, offer.kind === 'market' && pl.abroad && pl.abroad.league === op.lg ? 'abroad' : 'abroad');
        out = { kind: offer.kind, result: 'signed', lg: op.lg, team: op.team, salary: op.perYear, years: op.years, sign: op.sign || 0, inc: op.inc || 0, total: op.total, optOut: !!op.optOut, id: op.id };
        C.salary.attachIncentives(pl.contract,op,pl); C.salary.signBonus(state,op,next);
        state.offer = null; state.deal = out;
        if (fresh) { var rr = rngOf(state); newSeason(state, rr); keep(state, rr); }
        return out;
      }
      if (offer.kind === 'fa') {
        // 고르지 않고 진행하면 원소속팀 제안(첫 번째)
        var pick = offer.options.filter(function (x) { return x.id === choice; })[0] || offer.options.filter(function (x) { return x.id === 'std'; })[0] || offer.options[0];
        var to = pick.team && domIdsFor(state).indexOf(pick.team) >= 0 ? pick.team : pl.teamId, moveTo = to !== pl.teamId;
        var lastH = (pl.history || [])[(pl.history || []).length - 1];
        if (moveTo && offer.ret && lastH && lastH.how === 'return' && lastH.season === next) {   // 복귀하면서 다른 국내 구단을 고름
          pl.teamId = to; pl.history = pl.history.slice(0, -1).concat([{ team: to, season: next, how: 'return' }]); joined(state, to);
        } else if (moveTo) {
          pl.teamId = to;
          pl.history = (pl.history || []).concat([{ team: to, season: next, how: 'fa' }]);
          joined(state, to);
        }
        pl.salary = pick.perYear;
        pl.contract = { kind: 'fa', years: pick.years, start: next, end: next + pick.years - 1, salary: pick.perYear };
        delete pl.faFree;
        out = { kind: 'fa', salary: pick.perYear, years: pick.years, sign: pick.sign || 0, inc: pick.inc || 0, total: pick.total, id: pick.id, team: pl.teamId, tag: pick.tag || null, moved: moveTo, result: 'fa', ret: !!offer.ret };
        C.salary.attachIncentives(pl.contract,pick,pl); C.salary.signBonus(state,pick,next);
        if (pick.reneg) out.reneg = pick.reneg;
      } else {
        var rng = rngOf(state), r = C.salary.negotiate(T, rng, offer, choice);
        keep(state, rng);
        pl.salary = r.salary;
        pl.contract = { kind: 'yearly', years: 1, start: next, end: next, salary: r.salary };
        if (r.trust) state.status = Object.assign({}, state.status, { clubTrust: clamp(state.status.clubTrust + r.trust, T.events.status.min, T.events.status.max) });
        if (r.trust < 0) { var tt = myTeam(state); pl.troubles = Object.assign({}, pl.troubles); pl.troubles[tt] = Math.min(99, (pl.troubles[tt] || 0) + 1); }
        out = { kind: 'yearly', salary: r.salary, prev: offer.prev, club: offer.club, ask: offer.ask, years: 1, result: r.result, choice: CHO.indexOf(choice) >= 0 ? choice : 'accept' };
      }
      state.offer = null;
      state.deal = out;
      return out;
    }

    function trustTeam(id) { return typeof id === 'string' && (domIds.indexOf(id) >= 0 || !!leagueOfTeam(id)); }
    // 새 팀 합류: 그 팀 영구 결번과 겹치면 번호를 바꾸고, 신뢰는 처음 값으로.
    // 예전에 뛰던 팀으로 돌아가면 떠날 때의 감독·구단 신뢰를 되살린다(그 팀과 연봉 협상 마찰 2회 이상이면 구단 신뢰만 처음 값).
    function joined(state, team) {
      var pl = state.player, taken = retiredNumbers(state, team), st = state.status || {}, init = T.events.statusInit;
      if (taken.indexOf(pl.number) >= 0) { for (var n = T.numbers.min; n <= T.numbers.max; n++) if (taken.indexOf(n) < 0) { pl.number = n; break; } }
      var prev = trustTeam(pl.trustAt) ? pl.trustAt : null;
      if (!prev) {   // 예전 저장: 기록에서 직전 팀을 찾는다
        var h = (pl.history || []).filter(function (x) { return x && trustTeam(x.team); }), last = h[h.length - 1];
        prev = last && last.team === team ? (h[h.length - 2] || {}).team || null : last ? last.team : null;
      }
      var by = Object.assign({}, pl.trustBy);
      if (prev && prev !== team && Number.isFinite(st.clubTrust) && Number.isFinite(st.managerTrust)) by[prev] = { club: st.clubTrust, manager: st.managerTrust };
      var back = prev !== team ? by[team] : null, trouble = (pl.troubles && pl.troubles[team]) || 0;
      state.status = Object.assign({}, state.status, {
        clubTrust: back && trouble < 2 ? back.club : init.clubTrust,
        managerTrust: back ? back.manager : init.managerTrust
      });
      if (Object.keys(by).length) pl.trustBy = by;
      pl.trustAt = team;
    }
    // v10 해외 리그 하락 배율: 오버롤이 safeOvr 아래일수록 성장 점수를 깎는다(아주 좋으면 0)
    function abroadDrop(lg, o) {
      var G = T.abroad.growth && T.abroad.growth[lg];
      if (!G) return 0;
      return -Math.round(G.maxPenalty * clamp((G.safeOvr - o) / Math.max(1, G.span), 0, 1) * 100) / 100 || 0;
    }
    // 국내 복귀 위약금(옵트아웃 없고 계약이 남았을 때). seasonNo: 복귀하는 시즌 번호
    function returnPreview(state) {
      var pl = state.player;
      if (state.stage !== 'pro' || !pl.abroad || !seasonFresh(state.season) || state.offer) return null;
      var pen = C.salary.penalty(T, pl.contract, state.seasonNo);
      return { league: pl.abroad.league, team: pl.abroad.team || null, home: homeTeam(pl), penalty: pen.amount, left: pen.left, optOut: !!(pl.contract && pl.contract.optOut) };
    }
    function goHome(state, seasonNo) {
      var pl = state.player, pen = C.salary.penalty(T, pl.contract, seasonNo), back = homeTeam(pl);
      delete pl.abroad;
      use('kbo', state);
      pl.teamId = back;
      pl.history = (pl.history || []).concat([{ team: back, season: seasonNo, how: 'return' }]);
      if (pen.amount) pl.penalty = Math.min(SMAX * 10, (typeof pl.penalty === 'number' ? pl.penalty : 0) + pen.amount);
      joined(state, back);
      return { to: 'home', team: back, penalty: pen.amount, left: pen.left };
    }
    // 시즌 뒤 '국내 복귀' 버튼(이벤트 없이도). 위약금이 있으면 물고, 국내 구단 제안을 받는다.
    function returnHome(state) {
      var pv = returnPreview(state);
      if (!pv) throw new Error('지금은 국내로 돌아올 수 없어요');
      var rng = rngOf(state), r = goHome(state, state.seasonNo);
      if (r.penalty) state.status = Object.assign({}, state.status, { opinion: clamp(state.status.opinion - 3, T.events.status.min, T.events.status.max) });
      contractStep(state, null, r, rng);   // 성적은 기록실 마지막 두 시즌으로(예전 0.4 고정)
      newSeason(state, rng);
      state.deal = { kind: 'return', team: r.team, penalty: r.penalty, left: r.left };
      keep(state, rng);
      return state.deal;
    }
    // v10 트레이드 요청: 시즌과 시즌 사이에 한 번. 성공하면 같은 리그 다른 구단으로.
    function tradePreview(state) {
      var pl = state.player, TQ = T.tradeRequest;
      if (!TQ || state.stage !== 'pro' || !seasonFresh(state.season) || state.offer) return null;
      if (pl.abroad && !fullAbroad(pl)) return null;
      if (pl.tradeAsk === state.seasonNo) return null;
      var st = state.status, p = TQ.base + TQ.perOvr * (ovr(state) - TQ.pivot) + TQ.perTrust * (50 - st.clubTrust);
      return { chance: Math.round(clamp(p, TQ.min, TQ.max) * 100) / 100 };
    }
    function tradeRequest(state) {
      sync(state);
      var pv = tradePreview(state);
      if (!pv) throw new Error('지금은 트레이드를 요청할 수 없어요');
      var rng = rngOf(state), pl = state.player, TQ = T.tradeRequest, me = myTeam(state), out;
      pl.tradeAsk = state.seasonNo;
      if (rng.chance(pv.chance)) {
        var others = teamIds.filter(function (t) { return t !== me; }), to = others[rng.int(0, others.length - 1)];
        if (fullAbroad(pl)) { pl.abroad.team = to; pl.history = (pl.history || []).concat([{ league: pl.abroad.league, team: to, season: state.seasonNo, how: 'trade' }]); }
        else { pl.teamId = to; pl.history = (pl.history || []).concat([{ team: to, season: state.seasonNo, how: 'trade' }]); }
        joined(state, to);
        newSeason(state, rng);
        out = { ok: true, team: to, chance: pv.chance };
      } else {
        var M = T.events.status;
        state.status = Object.assign({}, state.status, { clubTrust: clamp(state.status.clubTrust + TQ.failClub, M.min, M.max), managerTrust: clamp(state.status.managerTrust + TQ.failManager, M.min, M.max) });
        out = { ok: false, chance: pv.chance };
      }
      state.deal = Object.assign({ kind: 'trade' }, out);
      keep(state, rng);
      return out;
    }
    // v10 슈퍼 유망주는 드래프트 뒤 미국·일본 구단에서 시작할 수 있다(지명 구단은 보류권, 국내 복귀 때 돌아갈 곳)
    function abroadStartOk(state) { return state.stage === 'draft' && !!state.draft && state.player.superProspect === true && (!!LGS.us || !!LGS.jp); }
    function startAbroad(state, lg, number) {
      if (!abroadStartOk(state) || !full(lg)) throw new Error('해외에서 시작할 수 없어요');
      enterPro(state, number);
      var rng = rngOf(state), pl = state.player, o = salaryCtx(state, 0.4);
      var list = C.salary.abroadOffers(T, rng, o, { league: lg, teams: idsOf(lg), count: rng.int(1, 3), rookie: true });
      pl.outboundDecision=lg;
      state.offer = { kind: 'abroad', league: lg, rookie: true, options: list };   // 참가 리그는 계약을 고를 때 정해진다
      keep(state, rng);
      return state.offer;
    }
    // 시즌 끝 이동: 해외 진출(이벤트로 정해 둔 moving) 또는 국내 복귀
    function move(state, rng) {
      var pl = state.player, m = pl.moving;
      if (!m) return null;
      delete pl.moving;
      pl.history = (pl.history || []).slice();
      if ((m.to === 'us' || m.to === 'jp') && full(m.to)) {
        if (pl.abroad) return null;
        return { to: m.to, offers: true };   // 구단은 시즌 뒤 제안에서 고른다(contractStep). 참가 리그는 계약을 고를 때(signAbroad) 정해진다
      }
      if (m.to === 'us' || m.to === 'jp') {
        pl.abroad = { league: m.to, from: pl.teamId, startRows: state.records.filter(function (r) { return r.league; }).length };
        pl.history.push({ league: m.to, season: state.seasonNo + 1, how: 'abroad' });
        return { to: m.to };
      }
      if (m.to === 'fa' && !pl.abroad) return { to: 'fa', team: pl.teamId, market: true };   // v10: 팀은 시즌 뒤 FA 제안에서 직접 고른다
      if (m.to === 'home' && pl.abroad) return goHome(state, state.seasonNo + 1);
      return null;
    }

    // 역대 선수의 영구 결번(팀별 번호) → 새 커리어에 넘긴다. 팀·번호를 하나씩 확인.
    function cleanRetired(v) {
      var out = {};
      if (v && typeof v === 'object') domIds.forEach(function (t) {
        if (Object.prototype.hasOwnProperty.call(v, t) && Array.isArray(v[t])) out[t] = v[t].map(function (n) { return C.create.cleanNumber(n, T); }).filter(function (n, i, a) { return n != null && a.indexOf(n) === i; }).slice(0, 20);
      });
      return out;
    }

    // ---- 은퇴 ----
    // 시즌과 시즌 사이(새 시즌을 아직 시작하지 않았을 때)에만 고를 수 있다.
    function seasonFresh(s) { return !!s && !s.pending && (s.abroad && !s.full ? s.idx === 0 && s.phase === 'abroad' : s.day === 0 && s.phase === 'regular' && !(s.results && s.results.length)); }
    function canRetire(state) {
      if (state.stage === 'pro' && state.timelineComplete) return { can: true, forced: true, calendar: true };
      if (state.stage !== 'pro' || !seasonFresh(state.season)) return { can: false, forced: false };
      var c = C.legacy.retireCheck(state.player, state.records, T);
      if (RETIRE_ANY && (state.records || []).length >= 1) c.can = true;   // 실명판: 나이와 상관없이 매 시즌 끝나면 고를 수 있다
      return c;
    }
    function retire(state) {
      var c = canRetire(state);
      if (!c.can) throw new Error('지금은 은퇴할 수 없어요');
      state.stage = 'retired'; state.season = null; state.notice = null; state.offer = null;
      return legacy(state);
    }
    function legacy(state) { return C.legacy.summary(state, T, domIds); }

    function standings(state) {
      return C.league.standings(teamIds, state.season.results.map(function (r) {
        return { home: teamIds[r[0]], away: teamIds[r[1]], hs: r[2], as: r[3] };
      }));
    }
    // 화면·결산 순위: 미국 리그는 지구별(AL·NL 동·중·서, 최하 5위), 나머지는 전체 순위 그대로
    // 가을야구 지금 경기의 상대 팀(내 팀 경기가 아니면 null)
    function psOpponent(state) {
      var s = state && state.season;
      if (!s || state.stage !== 'pro' || s.phase !== 'post' || !s.ps) return null;
      var g = C.league.postseasonNext(s.ps), me = myTeam(state);
      if (!g) return null;
      return g.home === me ? g.away : g.away === me ? g.home : null;
    }
    function rankTable(state) {
      var rows = standings(state), s = state.season;
      return s && s.full && s.abroad === 'us' && LGS.us && LGS.us.meta ? C.league.divisionStandings(rows, LGS.us.meta) : rows;
    }

    function save(state) {
      var copy=state, eng=state&&state.season&&state.season.eng, history=Array.isArray(state.rankHistory)?state.rankHistory.slice():[];
      try { return C.save.serialize(copy, T); }
      catch (e) {
        if(!e||e.message!=='too large')throw e;
        if(eng&&eng.ranks){var lite=Object.assign({},eng);delete lite.ranks;copy=Object.assign({},state,{season:Object.assign({},state.season,{eng:lite})});}
        else if(!history.length)throw e;
        for(;;){
          try{return C.save.serialize(copy,T);}
          catch(next){
            if(!next||next.message!=='too large'||!history.length)throw next;
            if(C.playerHistory){
              var bytes=history.reduce(function(n,p){return n+(Array.isArray(p)&&Array.isArray(p[3])?p[3].join('').length+100:0);},0);
              history=C.playerHistory.clean(history,state.seasonNo,Math.max(0,bytes-10000));
            }else history.shift();
            copy=Object.assign({},copy,{rankHistory:history.slice()});
          }
        }
      }
    }

    // 저장 문자열 → state. 모양·범위가 어긋나면 null(새로 시작).
    function load(str) {
      var r = C.save.parse(str, T);
      if (!r.ok) return null;
      try { return restore(r.value); } catch (e) { return null; }
    }

    // ---- 저장 값 복원(값을 하나씩 골라 범위 확인) ----
    function restorePlayer(p, stage) {
      if (!p || ['B', 'P', 'TW'].indexOf(p.role) < 0) return null;
      var role = p.role, sides = C.create.sides(role), stats = {}, bad = false;
      sides.forEach(function (side) {
        C.records.STAT_KEYS[side].forEach(function (k) { stats[k] = int(p.stats && p.stats[k], 1, T.statCap.soft&&T.statCap.soft[k]?Number.MAX_SAFE_INTEGER:200, null); if (stats[k] == null) bad = true; });
      });
      if (bad) return null;
      var pro = stage === 'pro' || stage === 'retired';
      if (pro && domIds.indexOf(p.teamId) < 0) return null;
      var player = {
        v: 2, role: role, age: int(p.age, 14, 60, T.start.age), stats: stats, teamId: pro ? p.teamId : null,
        name: cleanName(p.name) || '신인', number: C.create.cleanNumber(p.number, T), look: C.create.cleanLook(p.look, T, null),
        potential: fnum(p.potential, 0.3, 1.5, 0.8), typeFixed: p.typeFixed === true, superProspect: p.superProspect === true,
        skills: Array.isArray(p.skills) ? p.skills.filter(function (id, i, a) { return a.indexOf(id) === i && catalog.some(function (c) { return c.id === id; }); }).slice(0, 10) : []
      };
      if (player.number == null) player.number = 0;
      if(Number.isInteger(p.lastPositionAge)&&p.lastPositionAge>=14&&p.lastPositionAge<=player.age)player.lastPositionAge=p.lastPositionAge;
      if(['us','jp','stay'].indexOf(p.outboundDecision)>=0)player.outboundDecision=p.outboundDecision;
      var bTypes = C.create.typeIds('B', T), pTypes = C.create.typeIds('P', T);
      var pickT = function (list, v) { return list.indexOf(v) >= 0 ? v : list[0]; };
      if (role === 'P') { player.recommendedType = pickT(pTypes, p.recommendedType); player.type = pickT(pTypes, p.type); }
      else { player.recommendedType = pickT(bTypes, p.recommendedType); player.type = pickT(bTypes, p.type); }
      if (role === 'TW') { player.recommendedPtype = pickT(pTypes, p.recommendedPtype); player.ptype = pickT(pTypes, p.ptype); }
      var positions = C.create.positionIds(T), roles = C.create.roleIds(T);
      if (role !== 'P') {
        player.position = positions.indexOf(p.position) >= 0 ? p.position : positions[0];
        player.positions = (Array.isArray(p.positions) ? p.positions : []).filter(function (x, i, a) { return positions.indexOf(x) >= 0 && a.indexOf(x) === i; }).slice(0, positions.length);
        if (player.positions.indexOf(player.position) < 0) player.positions.unshift(player.position);
      }
      if (role !== 'B') {
        player.prefRole = roles.indexOf(p.prefRole) >= 0 ? p.prefRole : 'SP';
        player.prole = roles.indexOf(p.prole) >= 0 ? p.prole : player.prefRole;
        if (role === 'P' && (p.roleMode === 'auto' || p.roleMode === 'manual')) player.roleMode = p.roleMode;
        if (role === 'TW' && player.prole !== 'SP' && player.prole !== 'OP') player.prole = 'SP';
        var seen = Object.create(null);
        player.pitches = (Array.isArray(p.pitches) ? p.pitches : []).filter(function (x) {
          if (!x || typeof x.id !== 'string' || !C.create.pitchInfo(x.id, T) || seen[x.id]) return false;
          seen[x.id] = true; return true;
        }).slice(0, T.pitches.max).map(function (x) { return { id: x.id, lv: int(x.lv, 1, T.pitches.lvCap, T.pitches.lvMin), off: x.off === true }; });
        if (!player.pitches.length) return null;
        player.pitches = C.create.pitchRows(player.pitches, T);
      }
      C.create.applyBody(player, p);
      C.create.applyStyle(player, p);   // 투타 방향·투구 폼·고유 폼(예전 저장은 우투우타·오버핸드)
      if (typeof p.ovrPeak === 'number') player.ovrPeak = int(p.ovrPeak, 0, 120, 0);
      if (TR && Array.isArray(p.traits)) {
        var tmax = C.skills.traitThresholds(T).length, okName = function (n) { return typeof n === 'string' && n.length > 0 && n.length <= 20; };
        var nowName = function (n) { return okName(n) && typeof TR.rename === 'function' ? TR.rename(n) : n; };   // 폐기·통합된 특성은 새 이름으로 불러온다
        player.traits = p.traits.map(nowName).filter(function (n, i, a) { return okName(n) && a.indexOf(n) === i; }).slice(0, tmax);
        if (Array.isArray(p.traitOffer)) player.traitOffer = p.traitOffer.map(nowName).filter(function (n, i, a) { return okName(n) && a.indexOf(n) === i; }).slice(0, 5);
      }
      if (p.life && typeof p.life === 'object') player.life = { married: p.life.married === true, children: int(p.life.children, 0, 5, 0) };
      if (p.abroad && typeof p.abroad === 'object' && C.events.LEAGUES.indexOf(p.abroad.league) >= 0) {
        player.abroad = { league: p.abroad.league, from: domIds.indexOf(p.abroad.from) >= 0 ? p.abroad.from : null, startRows: int(p.abroad.startRows, 0, 99, 0) };
        if (full(p.abroad.league)) player.abroad.team = idsOf(p.abroad.league).indexOf(p.abroad.team) >= 0 ? p.abroad.team : null;
      }
      if (pro && typeof p.tradeAsk === 'number') player.tradeAsk = int(p.tradeAsk, 1, 999, 0);
      if (pro && typeof p.penalty === 'number') player.penalty = int(p.penalty, 0, SMAX * 10, 0);
      if (p.moving && typeof p.moving === 'object' && (C.events.LEAGUES.indexOf(p.moving.to) >= 0 || p.moving.to === 'home' || p.moving.to === 'fa')) player.moving = { to: p.moving.to, season: int(p.moving.season, 0, 999, 0) };
      if (typeof p.faAt === 'number') player.faAt = int(p.faAt, 0, 60, 0);
      if (pro && trustTeam(p.trustAt)) player.trustAt = p.trustAt;
      if (pro && p.trustBy && typeof p.trustBy === 'object') {
        var tb = {}, M = T.events.status;
        Object.keys(p.trustBy).filter(trustTeam).slice(0, 80).forEach(function (k) { var v = p.trustBy[k]; if (v && typeof v === 'object') tb[k] = { club: int(v.club, M.min, M.max, T.events.statusInit.clubTrust), manager: int(v.manager, M.min, M.max, T.events.statusInit.managerTrust) }; });
        if (Object.keys(tb).length) player.trustBy = tb;
      }
      if (pro && p.troubles && typeof p.troubles === 'object') {
        var tr = {};
        Object.keys(p.troubles).filter(trustTeam).slice(0, 80).forEach(function (k) { var c = int(p.troubles[k], 0, 99, 0); if (c) tr[k] = c; });
        if (Object.keys(tr).length) player.troubles = tr;
      }
      if (pro && p.faFree === true) player.faFree = true;
      if (pro && p.ext && typeof p.ext === 'object') {
        var ey = int(p.ext.years, 1, 8, null), ep = int(p.ext.perYear, 10000, T.salary.max, null);
        if (ey && ep) player.ext = { years: ey, perYear: ep, sign: int(p.ext.sign, 0, ey * ep, 0), inc: int(p.ext.inc, 0, ey * ep, 0), season: int(p.ext.season, 1, 999, 1) };
      }
      var smax = player.abroad && full(player.abroad.league) ? SMAX : T.salary.max;
      if (pro && typeof p.salary === 'number') player.salary = int(p.salary, T.salary.min, smax, T.salary.min);
      if (pro && p.contract && typeof p.contract === 'object' && C.salary.KINDS.indexOf(p.contract.kind) >= 0) {
        var cext = p.contract.kind === 'fa' && p.contract.ext === true;
        var cy = int(p.contract.years, 1, p.contract.kind === 'abroad' ? AMAX_YEARS : cext ? 8 : 6, 1), cs = int(p.contract.start, 1, 999, 1);
        player.contract = { kind: p.contract.kind, years: cy, start: cs, end: cs + cy - 1, salary: int(p.contract.salary, T.salary.min, smax, player.salary || T.salary.min) };
        if (p.contract.kind === 'abroad' && p.contract.optOut === true) player.contract.optOut = true;
        if (cext) player.contract.ext = true;
        var terms=C.salary.cleanTerms(p.contract.incentiveTerms,player.contract.salary);
        if(terms.length){player.contract.incentiveTerms=terms;player.contract.incentiveRemainder=int(p.contract.incentiveRemainder,0,cy-1,0);}
      }
      if (p.draft && typeof p.draft === 'object') player.draft = { pick: int(p.draft.pick, 0, 500, 0), round: int(p.draft.round, 0, 60, 0), undrafted: p.draft.undrafted === true };
      if (Array.isArray(p.history)) {
        player.history = p.history.slice(0, 30).filter(function (h) { return h && (domIds.indexOf(h.team) >= 0 || (C.events.LEAGUES.indexOf(h.league) >= 0 && (h.how === 'abroad' || h.how === 'trade'))); }).map(function (h) {
          if (C.events.LEAGUES.indexOf(h.league) >= 0) {
            var x = { league: h.league, season: int(h.season, 1, 999, 1), how: h.how === 'trade' ? 'trade' : 'abroad' };
            if (idsOf(h.league).indexOf(h.team) >= 0) x.team = h.team;
            return x;
          }
          return { team: h.team, season: int(h.season, 1, 999, 1), how: ['draft', 'fa', 'trade', 'return'].indexOf(h.how) >= 0 ? h.how : 'draft' };
        });
      }
      if(Number.isFinite(p.stamina))player.stamina=p.stamina;
      return globalThis.N9CareerStat.ensure(player,p.statProfile);
    }

    function cleanTeamLabel(v) {
      return typeof v === 'string' ? v.replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 60) : '';
    }
    function restoreRow(r, role) {
      if (!r || typeof r !== 'object') return null;
      var row = {
        season: int(r.season, 1, 999, null), age: int(r.age, 14, 60, null), ovr: int(r.ovr, 0, 999, 0), role: role,
        team: domIds.indexOf(r.team) >= 0 ? r.team : null, stats: {},
        bat: C.records.batBlock(r.bat), pit: C.records.pitBlock(r.pit), pitches: C.records.pitchBlock(r.pitches, T.pitches.list.map(function (x) { return x.id; })),
        post: { bat: C.records.batBlock(r.post && r.post.bat), pit: C.records.pitBlock(r.post && r.post.pit), pitches: C.records.pitchBlock(r.post && r.post.pitches, T.pitches.list.map(function (x) { return x.id; })) },
        parts: (Array.isArray(r.parts) ? r.parts.slice(0, 6) : []).filter(function (pt) { return pt && (domIds.indexOf(pt.team) >= 0 || leagueOfTeam(pt.team)); })
          .map(function (pt) {
            var part = { team: pt.team, bat: C.records.batBlock(pt.bat), pit: C.records.pitBlock(pt.pit) };
            var label = TL && cleanTeamLabel(pt.teamLabel); if (label) part.teamLabel = label;
            return part;
          })
      };
      if (row.season == null || row.age == null) return null;
      if (TL && Number.isInteger(r.year) && r.year >= YEAR_MIN && r.year <= YEAR_MAX) {
        row.year = r.year;
        if (cleanTeamLabel(r.teamLabel)) row.teamLabel = cleanTeamLabel(r.teamLabel);
      }
      C.records.sides(role).forEach(function (side) { C.records.STAT_KEYS[side].forEach(function (k) { row.stats[k] = int(r.stats && r.stats[k], 0, T.statCap.soft&&T.statCap.soft[k]?Number.MAX_SAFE_INTEGER:200, 0); }); });
      ['bat', 'pit'].forEach(function (b) { ['wrcPlus', 'war', 'eraPlus', 'fip'].forEach(function (k) { if (has(r[b], k) && typeof r[b][k] === 'number' && Number.isFinite(r[b][k]) && Math.abs(r[b][k]) < 1e4) row[b][k] = r[b][k]; }); });
      if (C.create.roleIds(T).indexOf(r.prole) >= 0) row.prole = r.prole;
      if (C.create.positionIds(T).indexOf(r.position) >= 0) row.position = r.position;
      if (typeof r.award === 'string') row.award = cleanName(r.award);
      if (typeof r.rank === 'number') row.rank = int(r.rank, 1, C.events.LEAGUES.indexOf(r.league) >= 0 && LGS[r.league] ? LGS[r.league].ids.length : domIds.length, null);
      if (r.champ === true) row.champ = true;
      if (typeof r.salary === 'number') { row.salary = int(r.salary, T.salary.min, SMAX, T.salary.min); row.contract = C.salary.KINDS.indexOf(r.contract) >= 0 ? r.contract : 'yearly'; }
      if (C.events.LEAGUES.indexOf(r.league) >= 0) { row.league = r.league; row.team = idsOf(r.league).indexOf(r.team) >= 0 ? r.team : null; }
      // 수상 일지: 저장된 타이틀 id만 남긴다. 타이틀 칸이 없던 예전 저장은 남은 기록으로 한 번 판정(추정, 시즌마다 같은 결과)
      var tids = C.records.titleIds();
      if (Array.isArray(r.titles)) {
        row.titles = r.titles.filter(function (id, i, a) { return typeof id === 'string' && tids.indexOf(id) >= 0 && a.indexOf(id) === i; });
        if (r.titlesEst === true) row.titlesEst = true;
      } else {
        var lg = row.league || 'kbo';
        row.titles = C.records.judgeTitles(row, { rng: C.rng.createRng('titles:' + row.season + ':' + row.age), tuning: T.titles, league: lg, games: lg === 'kbo' ? T.league.games : (T.abroad.leagues[lg] ? T.abroad.leagues[lg].games : T.league.games), env: null });
        if (row.titles.length) row.titlesEst = true;
      }
      if (Array.isArray(r.honors)) row.honors = C.records.cleanHonors(r.honors, row.league, row.year || C.records.awardYear(row.season));
      if(Number.isFinite(r.stamina))row.stamina=r.stamina;
      return globalThis.N9CareerStat.ensure(row,r.statProfile);
    }

    function restoreHs(h, stage) {
      var o = { grade: 1, queue: [], idx: 0, pending: null, lines: [], boost: 0 };
      if (!h || typeof h !== 'object') return o;
      o.grade = int(h.grade, 1, T.hs.grades + 1, 1);
      o.queue = (Array.isArray(h.queue) ? h.queue : []).filter(function (id) { var e = typeof id === 'string' && eventById(id); return e && e.phases.indexOf('hs') >= 0; }).slice(0, 6);
      o.idx = int(h.idx, 0, o.queue.length, 0);
      o.boost = int(h.boost, -10, 10, 0);
      if (h.pending && typeof h.pending.id === 'string' && o.queue.indexOf(h.pending.id) >= 0 && stage === 'hs') o.pending = { id: h.pending.id, phase: 'hs' };
      if (Array.isArray(h.eventSeen)) o.eventSeen = cleanEventSeen(h.eventSeen);
      eventMemory(o, o.queue.slice(0, o.idx - (o.pending ? 1 : 0)));
      if (o.pending && seen(o).indexOf(o.pending.id) >= 0) o.pending = null;
      o.lines = (Array.isArray(h.lines) ? h.lines : []).slice(0, T.hs.grades).map(function (l) {
        var x = { grade: int(l && l.grade, 1, T.hs.grades, 1), age: int(l && l.age, 14, 30, 16), ovr: int(l && l.ovr, 0, 99, 0), perf: fnum(l && l.perf, 0, 1, 0.3) };
        if (l && l.bat) x.bat = { g: int(l.bat.g, 0, 200, 0), pa: int(l.bat.pa, 0, 2000, 0), ab: int(l.bat.ab, 0, 2000, 0), h: int(l.bat.h, 0, 2000, 0), hr: int(l.bat.hr, 0, 500, 0), bb: int(l.bat.bb, 0, 2000, 0), so: int(l.bat.so, 0, 2000, 0), avg: fnum(l.bat.avg, 0, 1, 0) };
        if (l && l.pit) x.pit = { g: int(l.pit.g, 0, 200, 0), outs: int(l.pit.outs, 0, 3000, 0), era: fnum(l.pit.era, 0, 99, 0), er: int(l.pit.er, 0, 2000, 0), so: int(l.pit.so, 0, 2000, 0), bb: int(l.pit.bb, 0, 2000, 0) };
        return x;
      });
      return o;
    }

    function restore(v) {
      var stage = STAGES.indexOf(v.stage) >= 0 ? v.stage : null;
      if (!stage) return null;
      use('kbo');
      var player = restorePlayer(v.player, stage);
      if (!player) return null;
      var st = C.events.initialStatus(T), vs = v.status || {};
      C.events.STATUS_KEYS.forEach(function (k) { st[k] = int(vs[k], T.events.status.min, T.events.status.max, st[k]); });
      st.chanceMod = int(vs.chanceMod, T.events.chanceMod.min, T.events.chanceMod.max, 0);
      st.suspend = int(vs.suspend, 0, 200, 0);
      st.injCount = int(vs.injCount, 0, 50, 0);
      st.injury = vs.injury && typeof vs.injury === 'object' ? { games: int(vs.injury.games, 0, 200, 0), drop: int(vs.injury.drop, 0, 50, 0) } : null;
      var rs = v.rng && typeof v.rng.s === 'number' && Number.isFinite(v.rng.s) ? { s: v.rng.s >>> 0 } : null;
      if (!rs) return null;
      var records = (Array.isArray(v.records) ? v.records : []).slice(-T.records.maxSeasons).map(function (r) { return restoreRow(r, player.role); }).filter(Boolean);
      var retired = {};
      if (v.retired && typeof v.retired === 'object') domIds.forEach(function (t) {
        if (Array.isArray(v.retired[t])) retired[t] = v.retired[t].map(function (n) { return C.create.cleanNumber(n, T); }).filter(function (n) { return n != null; }).slice(0, 20);
      });
      var state = {
        v: 2, stage: stage, rng: rs, player: player, status: st, records: records, seasonNo: int(v.seasonNo, 1, 999, 1), season: null, notice: null,
        hs: restoreHs(v.hs, stage), draft: null, retired: retired,
        cid: typeof v.cid === 'string' && /^[a-z0-9-]{1,32}$/.test(v.cid) ? v.cid : 'old-' + (rs.s >>> 0).toString(36), saved: v.saved === true
      };
      var debut = cleanDebut(v.debutYear);
      if (debut != null) {
        state.debutYear = debut;
        state.seasonNo = int(v.seasonNo, 1, YEAR_MAX - debut + 1, 1);
        state.timelineSeed = typeof v.timelineSeed === 'string' && /^[a-z0-9-]{1,32}$/.test(v.timelineSeed) ? v.timelineSeed : state.cid;
        state.records = state.records.filter(function (r) { return r.season <= YEAR_MAX - debut + 1; });
        state.records.forEach(function (r) { r.year = debut + r.season - 1; });
        if (v.timelineComplete === true && yearOf(state) === YEAR_MAX && state.records.some(function (r) { return r.season === state.seasonNo; })) state.timelineComplete = true;
      }
      if(C.playerHistory&&Array.isArray(v.rankHistory))state.rankHistory=C.playerHistory.clean(v.rankHistory,state.timelineComplete?state.seasonNo:state.seasonNo-1);
      if(C.news&&v.newsPrefs)state.newsPrefs=C.news.clean(v.newsPrefs);
      state.contractBonusReceipts=C.salary.cleanReceipts(v.contractBonusReceipts);
      if (v.quickMode === true) state.quickMode = true;
      if (P) {
        state.perks=P.clean(v.perks);
        if (C.stocks && C.stocks.ready() && v.stocks && typeof v.stocks === 'object') state.stocks = C.stocks.clean(v.stocks);
        state.skillChoice=P.cleanChoice(v.skillChoice,catalog);
        var lost=(Array.isArray(v.player && v.player.skills)?v.player.skills:[]).filter(function(id){
          return typeof id==='string'&&/^sk[0-9]{2,6}$/.test(id)&&!P.find(catalog,id);
        })[0] || v.obsoleteSkill;
        if(typeof lost==='string'&&/^sk[0-9]{2,6}$/.test(lost)&&!P.find(catalog,lost)) state.obsoleteSkill=lost;
        if(TR&&typeof TR.uniquePool==='function'){
          var priorNative=typeof v.nativeUnique==='string'&&TR.uniqueNames().indexOf(v.nativeUnique)!==-1?v.nativeUnique:null;
          if(priorNative&&(v.nativeUniqueChosen===true||stage!=='pro')){
            state.nativeUnique=priorNative;
            if(v.nativeUniqueChosen===true)state.nativeUniqueChosen=true;
          }
          var hadLegacy=(player.skills||[]).some(function(id){var item=P.find(catalog,id);return !!(item&&item.unique);});
          var pending=Array.isArray(v.nativeChoice)?v.nativeChoice.slice(0,3):[];
          if(stage==='pro'&&!nativeUnique(state)&&(pending.length||priorNative||state.skillChoice||hadLegacy||state.obsoleteSkill)){
            var keepNames=pending.concat(priorNative?[priorNative]:[]);
            var migrated=drawNativeChoices(player,keepNames,rngOf(state).fork('unique-choice:'+state.seasonNo));
            if(migrated.length)state.nativeChoice=migrated;
          }
          state.skillChoice=null;
        }else if(stage==='pro'&&TR) {
          var champ=records.some(function(r){return r.champ===true;});
          var curOvr=C.create.overall(player,T);
          state.skillChoice=P.offer(state,catalog,C.skills,T,{ovr:curOvr,peak:player.ovrPeak,everChamp:champ,traitsOn:true},rngOf(state).fork('unique:'+state.seasonNo));
        }
      }
      if (v.draft && typeof v.draft === 'object' && domIds.indexOf(v.draft.team) >= 0) {
        state.draft = { pick: int(v.draft.pick, 0, 500, 0), round: int(v.draft.round, 0, 60, 0), team: v.draft.team, undrafted: v.draft.undrafted === true, score: fnum(v.draft.score, -999, 999, 0) };
        state.draft.needNumber = retiredNumbers(state, state.draft.team).indexOf(player.number) >= 0;
      }
      if (v.notice && typeof v.notice.skill === 'string' && catalog.some(function (c) { return c.id === v.notice.skill; })) {
        state.notice = { skill: v.notice.skill, season: int(v.notice.season, 1, 999, 1) };
      }
      if (stage === 'hs' && !state.hs.queue.length) { var r0 = rngOf(state); startGrade(state, r0); keep(state, r0); }
      // 예전 저장: 해외 구단과 계약하기 전(제안만 받은 상태)에 해외 소속으로 적혀 있으면 국내 소속으로 되돌린다. 참가 리그는 계약을 고를 때 정해진다.
      if (stage === 'pro' && player.abroad && full(player.abroad.league) && !player.abroad.team) { delete player.abroad; use('kbo'); }
      if (stage === 'pro') { sync(state); state.season = restoreSeason(v.season, state); }
      if (stage === 'pro' && !state.timelineComplete) state.offer = restoreOffer(v.offer, state);
      // 기존 시즌 중인 저장은 건드리지 않고, 개막 전 저장만 스토브리그 대상으로 복원한다.
      if(stoveEligible(state)){
        var expectedStove=stoveId(state), existingStove=v.stove;
        state.stove={season:state.seasonNo,id:expectedStove,done:!!(existingStove&&existingStove.season===state.seasonNo&&existingStove.id===expectedStove&&existingStove.done===true)||seen(state.season).some(function(id){return has(stoveCards,id);})};
      }
      if(state.season&&state.season.pending&&has(stoveCards,state.season.pending.id)&&
          (!stoveDue(state)||state.offer||state.season.pending.id!==state.stove.id))state.season.pending=null;

      var box=stage==='hs'?state.hs:state.season;
      if(box&&seen(box).some(positionEvent)&&!Number.isInteger(player.lastPositionAge))player.lastPositionAge=player.age;
      if(!player.outboundDecision){
        if(state.offer?.kind==='abroad')player.outboundDecision=state.offer.league;
        else if(player.moving&&C.events.LEAGUES.indexOf(player.moving.to)>=0)player.outboundDecision=player.moving.to;
        else if(player.abroad)player.outboundDecision=player.abroad.league;
        else if(box&&seen(box).some(exitEvent))player.outboundDecision='stay';
      }
      // 예전 저장(12-17 이전): 해외 도전 뒤 제안 없이 국내에 남아 FA를 건너뛴 선수 → 이듬해부터 매년 FA 자격으로 되돌린다.
      //  해외에 간 적 없고, 진출을 정했고(us·jp), 그 뒤 FA 계약을 맺지 않았으며, 해외 진출 이벤트가 뜰 만큼 국내 시즌을 치른 경우.
      if (stage === 'pro' && !player.faFree && !player.abroad && (player.outboundDecision === 'us' || player.outboundDecision === 'jp') && !player.moving &&
          !(player.history || []).some(function (h) { return h && h.how === 'abroad'; }) && !(player.contract && player.contract.kind === 'fa') &&
          records.filter(function (r) { return !r.league; }).length >= T.fa.first && !(state.offer && state.offer.kind === 'abroad')) player.faFree = true;
      if (state.quickMode === true && box && box.pending && !has(titleCards, box.pending.id) && !quickDeal(box.pending.id)) box.pending = null;
      if(box&&box.pending&&((positionEvent(box.pending.id)&&!positionAllowed(state))||
          (exitEvent(box.pending.id)&&!exitAllowed(state))))box.pending=null;
      sync(state);
      return state;
    }

    // 저장된 협상 제안: 금액은 믿지 않고 범위를 확인한다. FA 제안은 기간·금액 세 개, 매년 제안은 제시액 ≤ 요구액.
    function restoreOffer(o, state) {
      if (!o || typeof o !== 'object' || !state.season || !seasonFresh(state.season)) return null;
      var M = T.salary;
      if ((o.kind === 'abroad' || o.kind === 'market') && Array.isArray(o.options)) {   // v10 해외 구단 제안 / 해외 계약 만료 뒤 한·미·일 제안
        var ids = o.kind === 'abroad' ? C.salary.ABROAD_IDS : C.salary.MARKET2_IDS, taken = {};
        if (o.kind === 'abroad' && !full(o.league)) return null;
        var ls = o.options.slice(0, ids.length).map(function (x, i) {
          if (!x || x.id !== ids[i]) return null;
          var lg = x.lg === 'kbo' ? 'kbo' : (full(x.lg) ? x.lg : null);
          if (!lg || (o.kind === 'abroad' && lg !== o.league)) return null;
          var pool = lg === 'kbo' ? domIdsFor(state) : idsOf(lg);
          if (pool.indexOf(x.team) < 0 || taken[x.team]) return null;
          taken[x.team] = 1;
          var y = int(x.years, 1, lg === 'kbo' ? 6 : AMAX_YEARS, null), per = int(x.perYear, M.min, SMAX, null);
          if (!y || !per) return null;
          var sg = int(x.sign, 0, per * y, 0), ic = int(x.inc, 0, per * y, 0);   // 계약금·인센티브(없던 예전 저장은 0)
          return { id: x.id, lg: lg, team: x.team, years: y, perYear: per, sign: sg, inc: ic, total: per * y + sg + ic, optOut: lg !== 'kbo' && x.optOut === true, home: lg === 'kbo' && x.home === true };
        });
        if (ls.indexOf(null) >= 0 || (o.kind === 'market' && !ls.length)) return null;
        return o.kind === 'abroad' ? { kind: 'abroad', league: o.league, rookie: o.rookie === true, options: ls } : { kind: 'market', options: ls };
      }
      if (o.kind === 'fa' && Array.isArray(o.options) && o.options[0] && o.options[0].id === 'o1') {   // v10 FA 시장 제안
        var home = state.player.teamId, seen = {};
        var mk = o.options.slice(0, 4).map(function (x, i) {
          if (!x || x.id !== C.salary.MARKET_IDS[i] || domIdsFor(state).indexOf(x.team) < 0 || seen[x.team]) return null;
          seen[x.team] = 1;
          var y = int(x.years, 1, 6, null), per = int(x.perYear, 10000, M.max, null);
          if (!y || !per || per % 10000) return null;
          var sg = int(x.sign, 0, per * y, 0), ic = int(x.inc, 0, per * y, 0);
          var z = { id: x.id, team: x.team, years: y, perYear: per, sign: sg, inc: ic, total: per * y + sg + ic, tag: C.salary.FA_TAGS.indexOf(x.tag) >= 0 ? x.tag : 'fair', home: x.team === home };
          if (i === 0 && o.reneg && C.salary.RENEGO_KINDS.indexOf(x.reneg) >= 0) z.reneg = x.reneg;
          return z;
        });
        if (mk.length < 3 || mk.indexOf(null) >= 0 || mk[0].team !== home) return null;
        var out = { kind: 'fa', team: home, moved: o.moved === true, ret: o.ret === true, options: mk };
        var rg = o.reneg;   // 재협상을 이미 했으면 다시 못 하게 남긴다
        if (rg && typeof rg === 'object') out.reneg = { kind: C.salary.RENEGO_KINDS.indexOf(rg.kind) >= 0 ? rg.kind : 'small', before: int(rg.before, 0, SMAX * 10, 0), after: mk[0].total, best: int(rg.best, 0, SMAX * 10, 0) };
        return out;
      }
      if (o.kind === 'fa' && Array.isArray(o.options)) {
        var opts = o.options.slice(0, 3).map(function (x, i) {
          if (!x || x.id !== C.salary.FA_IDS[i]) return null;
          var y = int(x.years, 1, 6, null), per = int(x.perYear, M.min, M.max, null);
          if (!y || !per) return null;
          var sg = int(x.sign, 0, per * y, 0), ic = int(x.inc, 0, per * y, 0);
          return { id: x.id, years: y, perYear: per, sign: sg, inc: ic, total: per * y + sg + ic };
        });
        if (opts.length !== 3 || opts.indexOf(null) >= 0) return null;
        return { kind: 'fa', team: state.player.teamId, moved: o.moved === true, options: opts };
      }
      if (o.kind === 'yearly') {
        var club = int(o.club, M.min, M.max, null), ask = int(o.ask, M.min, M.max, null), prev = int(o.prev, M.min, M.max, null);
        if (club == null || ask == null || prev == null || ask < club) return null;
        return { kind: 'yearly', club: club, ask: ask, prev: prev, arb: o.arb === true && domCount(state) >= M.arbitration.minService };
      }
      return null;
    }

    // 시즌 중간 상태 복원. 의심스러우면 그 시즌을 처음부터 다시 한다.
    function restoreSeason(s, state) {
      var fresh = function () { var rng = rngOf(state); var x = newSeason(state, rng); keep(state, rng); return x; };
      var pa = state.player.abroad;
      if (pa && !full(pa.league)) {
        if (!s || s.abroad !== state.player.abroad.league || int(s.seed, 1, 2147483646, null) == null) return fresh();
        var q = (Array.isArray(s.queue) ? s.queue : []).filter(function (id) { var e = typeof id === 'string' && eventById(id); return e && e.phases.indexOf('abroad') >= 0; }).slice(0, 6);
        var ab = { no: state.seasonNo, seed: s.seed, abroad: s.abroad, phase: s.phase === 'end' ? 'end' : 'abroad', queue: q, idx: int(s.idx, 0, q.length, 0), pending: null, starts: 0, champ: null, eng: null, roleNote: null, day: 0, results: [] };
        if (s.pending && typeof s.pending.id === 'string') {
          var ae = eventById(s.pending.id);
          if (ae && s.pending.practice === true && ae.kind === 'play' && ae.phases.indexOf('regular') >= 0) ab.pending = { id: ae.id, phase: 'abroad', practice: true };
          else if (q.indexOf(s.pending.id) >= 0 || has(stoveCards,s.pending.id)) ab.pending = { id: s.pending.id, phase: 'abroad' };
        }
        if (Array.isArray(s.eventSeen)) ab.eventSeen = cleanEventSeen(s.eventSeen);
        eventMemory(ab, q.slice(0, ab.idx - (ab.pending && !ab.pending.practice ? 1 : 0)));
        if (ab.pending && seen(ab).indexOf(ab.pending.id) >= 0) ab.pending = null;
        state.season = ab;
        return ab;
      }
      var lgNow = fullAbroad(state.player) ? pa.league : null;
      // 예전 저장: 해외 제안만 받고(계약 전) 국내 시즌을 치렀는데 시즌에 해외 표시가 남은 경우 → 국내 시즌으로 이어 간다
      if (s && typeof s === 'object' && s.full && !lgNow) { s = Object.assign({}, s); delete s.abroad; delete s.full; }
      if (s && (s.abroad || null) !== lgNow) return fresh();
      if (!s || typeof s !== 'object' || int(s.seed, 1, 2147483646, null) == null) return fresh();
      var total = schedule(Object.assign({}, state, { season: { seed: s.seed } })).length;
      var day = int(s.day, 0, total, null), phase = s.phase;
      if (day == null || ['regular', 'post', 'end'].indexOf(phase) < 0) return fresh();
      var results = Array.isArray(s.results) ? s.results : [];
      var okRes = results.every(function (r) {
        return Array.isArray(r) && r.length === 4 && int(r[0], 0, teamIds.length - 1, -1) >= 0 && int(r[1], 0, teamIds.length - 1, -1) >= 0 &&
          int(r[2], 0, 99, -1) >= 0 && int(r[3], 0, 99, -1) >= 0;
      });
      if (!okRes || results.length > GAMES * teamIds.length) return fresh();
      if (phase !== 'regular' && day !== total) return fresh();
      var ended = phase === 'end';
      var evPos = (Array.isArray(s.evPos) ? s.evPos : []).filter(function (x) { return typeof x === 'number' && x >= 0 && x < 1; }).slice(0, 20);
      var pPhase = s.pending && C.events.PHASES.indexOf(s.pending.phase) >= 0 && s.pending.phase !== 'hs' && (s.pending.phase !== 'abroad' || lgNow) ? s.pending.phase : null;
      var regLike = pPhase === 'regular' || pPhase === 'abroad';
      var pe = pPhase && typeof s.pending.id === 'string' && eventById(s.pending.id);
      var practice = pe && pe.kind === 'play' && s.pending.practice === true && pPhase === 'regular';
      var pend = pe && (regLike === (phase === 'regular') || (phase === 'end' && practice)) ? { id: pe.id, phase: pPhase } : null;
      if (pend && practice) pend.practice = true;
      if(pend&&pend.id==='role_change'&&C.create.roleIds(T).indexOf(s.pending.targetRole)>=0)pend.targetRole=s.pending.targetRole;
      if (pend && !regLike && C.league.EXTRA_STAGES.indexOf(s.pending.stage) >= 0 && C.league.eventStage(s.pending.stage) === pPhase) pend.stage = s.pending.stage;
      var note = s.roleNote && typeof s.roleNote === 'object' && C.create.roleIds(T).indexOf(s.roleNote.pref) >= 0 && C.create.roleIds(T).indexOf(s.roleNote.got) >= 0 ? { pref: s.roleNote.pref, got: s.roleNote.got } : null;
      var out = {
        no: state.seasonNo, seed: s.seed, day: day, phase: ended ? 'end' : 'regular',
        results: results.map(function (r) { return [r[0], r[1], r[2], r[3]]; }),
        evPos: evPos, evIdx: int(s.evIdx, 0, evPos.length, 0), pending: pend,
        teamGames: int(s.teamGames, 0, GAMES, 0), starts: int(s.starts, 0, GAMES, 0), rest: int(s.rest, 0, 10, 0),
        ps: null, psLog: [], psStage: null, psEv: [], psEvIdx: 0, psMyGames: 0,
        champ: ended && teamIds.indexOf(s.champ) >= 0 ? s.champ : null, eng: null, roleNote: note
      };
      if (lgNow) { out.abroad = lgNow; out.full = true; }
      if (s.awardField && typeof s.awardField === 'object') out.awardField = C.records.awardFields(s.awardField);
      if (phase !== 'regular' && s.awardFinal && typeof s.awardFinal === 'object') out.awardFinal = C.records.awardFinal(s.awardFinal);
      if (state.quickMode === true && s.quickBase && typeof s.quickBase === 'object') {
        out.quickBase = {};
        Object.keys(state.player.stats).forEach(function (k) {
          out.quickBase[k] = int(s.quickBase[k], 1, Number.MAX_SAFE_INTEGER, state.player.stats[k]);
        });
      }
      out.eventSeen = cleanEventSeen(s.eventSeen);
      eventMemory(out);
      if (out.pending && seen(out).indexOf(out.pending.id) >= 0) out.pending = null;
      state.season = out;
      if (phase === 'post') {
        // 정규시즌 순위로 대진을 다시 만들고 저장된 점수만 차례로 넣는다
        out.phase = 'post'; out.ps = buildPs(state);
        var log = Array.isArray(s.psLog) ? s.psLog.slice(0, 80) : [];
        for (var i = 0; i < log.length && C.league.postseasonNext(out.ps); i++) {
          var r = log[i];
          if (!Array.isArray(r) || int(r[0], 0, 99, -1) < 0 || int(r[1], 0, 99, -1) < 0) break;
          recordPs(out, { hs: r[0], as: r[1] });
        }
        out.psStage = C.league.PS_STAGES.concat(C.league.EXTRA_STAGES).indexOf(s.psStage) >= 0 ? s.psStage : null;
        out.psEv = (Array.isArray(s.psEv) ? s.psEv : []).filter(function (x) { return typeof x === 'number' && x >= 0 && x < 1; }).slice(0, 7);
        out.psEvIdx = int(s.psEvIdx, 0, out.psEv.length, 0);
        out.psMyGames = int(s.psMyGames, 0, 40, 0);
        if (typeof s.titleRoll === 'number') out.titleRoll = int(s.titleRoll, 0, 80, 0);
        if (!C.league.postseasonNext(out.ps)) { out.champ = out.ps.champ; out.phase = 'end'; out.pending = null; }
      }
      A.newSeason();
      if (out.pending && has(titleCards, out.pending.id)) {
        var next = out.ps && C.league.postseasonNext(out.ps);
        if (!next || quickTitleId(state) !== out.pending.id || out.pending.phase !== 'KS' ||
            (out.pending.stage || 'KS') !== next.k) out.pending = null;
      }
      A.restoreSeason(s.eng);
      out.eng = A.seasonState();
      return out;
    }

    function rankBoard(state) {
        var s=state.season;
        if(state.stage!=='pro'||!s||s.abroad&&!s.full||!A.seasonRanks)return null;
        var own=myTeam(state), stableOwn=!(state.player.history||[]).some(function(h){
          return h && h.season===state.seasonNo && (h.how==='trade'||h.team && h.team!==own);
        });
        return A.seasonRanks({seed:s.seed,teams:teamIds,results:s.results,own:own,stableOwn:stableOwn});
    }

    // 바깥에서 부를 때는 먼저 그 선수가 뛰는 리그(국내·미국·일본)로 맞춘다
    function W(f) { return function (state) { if (state && state.player) sync(state); return f.apply(null, arguments); }; }
    return {
      newCareer: newCareer, chooseType: chooseType, rerollStats: rerollStats, step: W(function (state, maxDays) { return step(state, maxDays, false); }), quickSeason: W(quickSeason), resolvePending: W(resolvePending), liveMoment: W(liveMoment),
      runDraft: W(runDraft), enterPro: W(enterPro), retiredNumbers: W(retiredNumbers), assignRole: W(assignRole),
      stoveDue: stoveDue, finishSeason: W(finishSeason), negotiate: W(negotiate), renegotiate: W(renegotiate), standings: W(rankTable), psOpponent: W(psOpponent), eventFixture: W(eventFixture), cleanRows: function (list, role) { return (Array.isArray(list) ? list : []).slice(-T.records.maxSeasons).map(function (r) { return restoreRow(r, ['B', 'P', 'TW'].indexOf(role) >= 0 ? role : 'B'); }).filter(Boolean); }, save: W(save), load: load, restore: restore,
      canRetire: W(canRetire), retire: W(retire), legacy: W(legacy),
      // v10 해외 리그·계약·복귀·트레이드 요청·슈퍼 유망주 해외 시작
      allTeams: allTeams, yearOf: yearOf, calendarAdapter: calendarAdapter,
      debutYears: TL ? { min: YEAR_MIN, max: DEBUT_MAX, initial: 2026 } : null, myTeam: W(myTeam), leagueOf: leagueOf, leagueOfTeam: leagueOfTeam, hasLeague: full,
      returnPreview: W(returnPreview), returnHome: W(returnHome), tradePreview: W(tradePreview), tradeRequest: W(tradeRequest),
      abroadStartOk: abroadStartOk, startAbroad: W(startAbroad),
      seasonRanks: W(rankBoard),
      recentPublicResults: W(function(state){
        var s=state.season;
        if(state.stage!=='pro'||!s||s.abroad&&!s.full)return [];
        return (s.results||[]).slice(-60).map(function(r,i,a){return {id:state.seasonNo+'-'+(s.results.length-a.length+i),homeId:teamIds[r[0]],awayId:teamIds[r[1]],hs:r[2],as:r[3]};});
      }),
      profileRoster: function(state,id){try{var adapter=adapterOf(id,state);return adapter&&typeof adapter.roster==='function'?adapter.roster(id):[];}catch(e){return [];}},
      gamesIn: function (lg, year) { var g = lg === 'kbo' && year != null && TL && typeof TL.gamesFor === 'function' ? TL.gamesFor(year) : null; return g || (LGS[lg] || LGS.kbo).games; },
      widgetLine: W(function (state) {
        if (state.stage !== 'pro' && state.stage !== 'retired') return null;
        var rows = state.records || [];
        for (var i = rows.length - 1; i >= 0; i--) {
          var row = rows[i];
          if (row && Number.isInteger(row.season) && (state.stage === 'retired' || row.season < state.seasonNo)) return row;
        }
        return null;
      }),
      eventById: eventById, eventOf: W(eventOf), isStarter: W(isStarter), facts: W(facts), ovr: ovr, cleanName: cleanName, schedule: W(schedule), nativeUnique:nativeUnique, nativeChoices:nativeChoices, pickNative:W(pickNative), traitInfo: W(traitInfo), pickTrait: W(pickTrait)
    };
  }

  return { create: create, NAME_MAX: NAME_MAX, STAGES: STAGES };
});
