/* 선수 키우기 core — 연봉 협상·FA 계약 (DOM·실명 참조 없음)
   단위는 만원. 기준값은 tuning.salary 한곳(리그 공개 분포에 맞춘 추정, 개인 연봉 자료는 쓰지 않음).
   value(t, o)                → 시즌 성적·종합으로 본 시장가(만원). o = { ovr, perf(0~1), service, age }
   yearlyOffer(t, o, prev)    → 매년 협상 { kind:'yearly', club, ask, prev, arb }
   negotiate(t, rng, offer, choice) → { salary, years, trust, result }  (choice: accept | hold | arb)
   faOffers(t, o)             → FA 계약 제안 [{ id, years, perYear, total }] (계약기간이 끝나면 다시 FA)
   faMarket(t, rng, o, m)     → v10 FA 시장: 원소속팀 포함 3~4개 구단 제안 [{ id, team, years, perYear, total, tag(low|fair|over), home }], 금액은 억 단위
   abroadSalary(t, league, o) → 해외 리그 한 해 연봉(추정)
   wonText(m)                 → '3,000만원' / '1억 2,000만원' / '42억' */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CareerCore = root.CareerCore || {}; root.CareerCore.salary = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var CHOICES = ['accept', 'hold', 'arb'];
  var FA_IDS = ['short', 'std', 'long'];
  var MARKET_IDS = ['o1', 'o2', 'o3', 'o4'], FA_TAGS = ['low', 'fair', 'over'];
  var KINDS = ['rookie', 'yearly', 'fa', 'abroad'];

  function num(v, d) { return typeof v === 'number' && Number.isFinite(v) ? v : d; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  // 점 사이 보간. 연봉처럼 배로 커지는 값은 로그 보간(log=true).
  function interp(points, x, log) {
    if (!Array.isArray(points) || !points.length) return 0;
    if (x <= points[0][0]) return points[0][1];
    for (var i = 1; i < points.length; i++) {
      var a = points[i - 1], b = points[i];
      if (x <= b[0]) {
        var f = (x - a[0]) / (b[0] - a[0]);
        return log ? Math.exp(Math.log(a[1]) + (Math.log(b[1]) - Math.log(a[1])) * f) : a[1] + (b[1] - a[1]) * f;
      }
    }
    return points[points.length - 1][1];
  }
  function round(t, v) { var u = t.salary.unit || 100; return Math.round(v / u) * u; }
  function floorMin(t, v) { return clamp(round(t, v), t.salary.min, t.salary.max); }

  function value(t, o) {
    var S = t.salary;
    var base = interp(S.ovrCurve, num(o.ovr, 50), true);
    var perf = clamp(num(o.perf, 0.4), 0, 1);
    return base * (S.perf.base + S.perf.slope * perf);
  }
  // FA·비FA 다년 적정 금액(사용자 요청 2026-12-17 '나이보다 성적 우선'): 오버롤 곡선 × FA 성적 배율(fa.perf, 연봉보다 폭이 넓다) × FA 배율 × 완만한 나이 배율.
  function faValue(t, o, noAge) {
    var F = t.salary.fa, P = F.perf || t.salary.perf;
    var base = interp(t.salary.ovrCurve, num(o.ovr, 50), true);
    return base * (P.base + P.slope * formPerf(t, o)) * formTrend(t, o) * F.mul * (noAge ? 1 : interp(F.ageMul, num(o.age, 30), false));
  }
  // 최근 성적(사용자 요청 2026-12-17 '직전 시즌 성적 등락폭도 고려'): 직전 시즌(perf)과 그 전 시즌(perfPrev)을 섞고,
  //  오른 만큼 더 주고 떨어진 만큼 덜 준다. perfPrev가 없으면(첫 계약 등) 직전 시즌만 본다. 비율은 tuning salary.fa.form(추정).
  function formPerf(t, o) {
    var p = clamp(num(o.perf, 0.4), 0, 1), M = t.salary.fa.form;
    if (!M || typeof o.perfPrev !== 'number') return p;
    var w = num(M.lastW, 0.65);
    return clamp(w * p + (1 - w) * clamp(o.perfPrev, 0, 1), 0, 1);
  }
  function formTrend(t, o) {
    var M = t.salary.fa.form;
    if (!M || typeof o.perfPrev !== 'number') return 1;
    var cap = num(M.cap, 0.5), d = clamp(clamp(num(o.perf, 0.4), 0, 1) - clamp(o.perfPrev, 0, 1), -cap, cap);
    return 1 + num(M.trendK, 0.3) * d;
  }
  // 해외 복귀 계약(사용자 요청 2026-12-17): 36세 이하로 돌아오면 나이 배율을 빼고 복귀 전용 기간을 쓴다.
  //  대형 선수(고유 기술 보유 또는 우승 minChamps회 이상)는 기간 minYears년 이상, 총액 minTotal 이상에서 시작한다. 숫자는 tuning salary.fa.ret.
  function retInfo(t, o, m) {
    var R = t.salary.fa.ret;
    if (!R || !m || !m.ret || num(o.age, 99) > num(R.maxAge, 36)) return null;
    return { R: R, star: !!m.star && !!R.star };
  }
  function termsBy(list, age) {
    for (var i = 0; i < list.length; i++) if (age <= list[i].maxAge) return list[i].terms.slice(0, 3);
    return list[list.length - 1].terms.slice(0, 3);
  }
  // 총액을 minTotal까지 끌어올린다: 계약금·인센티브 비율은 그대로 두고 한 해 연봉을 억 단위로 올린다(국내 한 해 상한 안에서).
  function liftTotal(t, x, minTotal) {
    if (!(minTotal > 0) || x.total >= minTotal) return x;
    var pay = x.perYear * x.years, rs = pay ? x.sign / pay : 0, ri = pay ? x.inc / pay : 0;
    var per = Math.min(Math.floor(t.salary.max / 10000) * 10000, Math.ceil(minTotal / (x.years * (1 + rs + ri)) / 10000) * 10000);
    if (per > x.perYear) {
      x.perYear = per; pay = per * x.years;
      x.sign = bigRound(t, pay * rs); x.inc = bigRound(t, pay * ri);
      x.total = pay + x.sign + x.inc;
    }
    if (x.total < minTotal) { x.sign += minTotal - x.total; x.total = minTotal; }
    return x;
  }
  // 계약금·인센티브(사용자 요청 2026-12-17 '총액이 연도×연봉보다 높아야'): 리그별 비율(연봉 총합 대비, 추정). 1년 계약은 oneYear배.
  //  인센티브는 성적이 낮을수록(보장이 적을수록) 비중이 조금 크다. x.total = 연봉×연수 + 계약금 + 인센티브.
  function bigRound(t, v) { return v >= 10000 ? Math.round(v / 1000) * 1000 : round(t, v); }
  function addBonus(t, rng, x, lg, perf) {
    var B = (t.salary.bonus || {})[lg], pay = x.perYear * x.years;
    if (!B) { x.sign = 0; x.inc = 0; x.total = pay; return x; }
    var one = x.years <= 1 ? num(B.oneYear, 0.5) : 1, p = clamp(num(perf, 0.4), 0, 1);
    var u1 = rng ? rng.next() : 0.5, u2 = rng ? rng.next() : 0.5;
    var sr = (B.sign[0] + u1 * (B.sign[1] - B.sign[0])) * one, ir = (B.inc[0] + (0.5 * u2 + 0.5 * (1 - p)) * (B.inc[1] - B.inc[0])) * one;
    x.sign = bigRound(t, pay * sr); x.inc = bigRound(t, pay * ir);
    if (x.sign + x.inc <= 0) x.sign = t.salary.unit || 100;
    x.total = pay + x.sign + x.inc;
    return x;
  }
  // Incentive pool is split across contract years, then across role-specific targets.
  // All amounts are integer 만원; any division remainder is allocated to the final year.
  var TARGETS = { avg:0.3, hr:30, w:10, sv:25, hld:20 };
  function bonusTerms(x, role, prole) {
    var pool = Math.max(0, Math.floor(num(x.inc, 0)));
    var years = Math.max(1, Math.floor(num(x.years, 1)));
    var keys = role === 'P' ? [] : ['avg','hr'];
    if (role !== 'B') keys.push(prole === 'CL' ? 'sv' : prole === 'SP' || prole === 'OP' ? 'w' : 'hld');
    var annual = Math.floor(pool / years);
    return keys.map(function(k,i){ return {metric:k,target:TARGETS[k],amount:Math.floor(annual/keys.length)+(i===0?annual%keys.length:0)}; });
  }
  function cleanTerms(list, max) {
    var seen = {}, spent = 0;
    return (Array.isArray(list)?list:[]).slice(0,5).filter(function(x){
      if (!x || !Object.prototype.hasOwnProperty.call(TARGETS,x.metric) || seen[x.metric] || x.target!==TARGETS[x.metric] ||
          !Number.isSafeInteger(x.amount)||x.amount<0||spent+x.amount>max) return false;
      seen[x.metric]=true;spent+=x.amount;return true;
    }).map(function(x){return {metric:x.metric,target:x.target,amount:x.amount};});
  }
  function receiptKey(k) { return /^(?:S[1-9][0-9]{0,2}|I[1-9][0-9]{0,2}-(?:avg|hr|w|sv|hld))$/.test(k); }
  function cleanReceipts(raw) {
    var out = {};
    Object.keys(raw && typeof raw==='object' && !Array.isArray(raw)?raw:{}).slice(0,400).forEach(function(k){
      var n=raw[k];if(receiptKey(k)&&Number.isSafeInteger(n)&&n>0&&n<=800000000)out[k]=n;
    });
    return out;
  }
  function receipt(state,k,amount) {
    var ledger=cleanReceipts(state.contractBonusReceipts);
    if (!receiptKey(k)||ledger[k]||!Number.isSafeInteger(amount)||amount<=0||amount>800000000) return 0;
    ledger[k]=amount;state.contractBonusReceipts=ledger;return amount;
  }
  function signBonus(state,offer,start) { return receipt(state,'S'+start,Math.max(0,Math.floor(num(offer.sign,0)))); }
  function attachIncentives(c,offer,player) {
    var pool=Math.max(0,Math.floor(num(offer.inc,0)));
    if(pool>0){c.incentiveTerms=bonusTerms(offer,player.role,player.prole);c.incentiveRemainder=pool%c.years;}
    return c;
  }
  function targetsFor(c,season) {
    if(!c||season<c.start||season>c.end)return [];
    return (c.incentiveTerms||[]).map(function(t,i){return Object.assign({},t,{amount:t.amount+(i===0&&season===c.end?(c.incentiveRemainder||0):0)});});
  }
  function settleIncentives(state,line,games,final) {
    var c=state.player.contract, n=state.seasonNo, receipts=0;
    targetsFor(c,n).forEach(function(t){
      var b=line&&line.bat||{},p=line&&line.pit||{};
      var achieved=t.metric==='avg' ? final&&games>0&&b.pa>=Math.floor(games*3.1+(state.player.abroad?0.5:0))&&b.ab>0&&b.h/b.ab>=t.target :
        (t.metric==='hr'?b.hr:p[t.metric])>=t.target;
      if(achieved)receipts+=receipt(state,'I'+n+'-'+t.metric,t.amount);
    });
    return receipts;
  }
  function targetLabel(t) {return ({avg:'타율 3할(규정타석)',hr:'30홈런',w:'10승',sv:'25세이브',hld:'20홀드'})[t.metric];}
  function breakdown(x, wonFn) {
    var w = wonFn || wonText, out = '연봉 ' + w(x.perYear || x.salary);
    if (x.sign) out += ', 계약금 ' + w(x.sign);
    if (x.inc) out += ', 인센티브 최대 ' + w(x.inc);
    return out;
  }
  // 매년 협상: FA 전에는 보류권 때문에 시장가의 일부(serviceMul)만 받고, 전년 연봉에서 천천히 따라간다(pull).
  function yearlyOffer(t, o, prev) {
    var S = t.salary, Y = S.yearly;
    prev = floorMin(t, num(prev, S.min));
    var target = value(t, o) * interp(S.serviceMul, num(o.service, 1), false);
    var club = prev + (target - prev) * Y.pull;
    club = clamp(club, prev * (1 - Y.maxCut), prev * Y.maxRaise);
    club = floorMin(t, club);
    var ask = floorMin(t, clamp(Math.max(club, target * Y.askMul, prev), prev, prev * Y.maxRaise));
    if (ask < club) ask = club;
    return { kind: 'yearly', club: club, ask: ask, prev: prev, arb: num(o.service, 0) >= S.arbitration.minService };
  }
  function negotiate(t, rng, offer, choice) {
    var S = t.salary;
    if (offer.kind !== 'yearly') throw new Error('yearly only');
    if (CHOICES.indexOf(choice) < 0 || (choice === 'arb' && !offer.arb)) choice = 'accept';
    if (choice === 'accept' || offer.ask <= offer.club) return { salary: offer.club, years: 1, trust: 0, result: 'accept' };
    var r = rng.next();
    if (choice === 'hold') {
      var H = S.holdout;
      if (r < H.up) return { salary: floorMin(t, (offer.club + offer.ask) / 2), years: 1, trust: H.trustUp, result: 'up' };
      if (r < H.up + H.same) return { salary: offer.club, years: 1, trust: 0, result: 'same' };
      return { salary: offer.club, years: 1, trust: H.trustBad, result: 'bad' };
    }
    var A = S.arbitration;
    return r < A.win ? { salary: offer.ask, years: 1, trust: A.trust, result: 'win' } : { salary: offer.club, years: 1, trust: A.trust, result: 'lose' };
  }
  function faYears(t, age) {
    var F = t.salary.fa;
    for (var i = 0; i < F.years.length; i++) if (age <= F.years[i].maxAge) return F.years[i].terms.slice(0, 3);
    return F.years[F.years.length - 1].terms.slice(0, 3);
  }
  // FA: 시장가에 FA 배율·나이 배율을 곱하고, 짧게 하면 한 해 금액이 크고 길게 하면 작다.
  function faOffers(t, o) {
    var F = t.salary.fa, base = faValue(t, o);
    return faYears(t, num(o.age, 30)).map(function (years, i) {
      var id = FA_IDS[i], per = floorMin(t, Math.max(base * F.termMul[id], num(o.prev, 0) * F.keepRatio));
      return addBonus(t, null, { id: id, years: years, perYear: per }, 'kbo', o.perf);
    });
  }
  // v10 FA 시장(사용자 요청): 원소속팀 포함 3~4개 구단이 제안, 선수 가치에 따라 헐값·적정가·오버페이가 섞인다. 한 해 금액은 억 단위(최소 1억).
  //  m = { home(원소속팀 id), others(다른 구단 id 목록), count?(3|4), loyal?(잔류 우선: 원소속팀이 후하게) }
  function eok(t, v) { return clamp(Math.max(1, Math.round(v / 10000)) * 10000, 10000, Math.floor(t.salary.max / 10000) * 10000); }
  function faMarket(t, rng, o, m) {
    var F = t.salary.fa, K = F.market || {}, ri = retInfo(t, o, m), fair = faValue(t, o, !!(ri && ri.R.noAgeMul));
    var terms = ri ? termsBy(ri.star && ri.R.star.years ? ri.R.star.years : ri.R.years, num(o.age, 30)) : faYears(t, num(o.age, 30)), ids = FA_IDS;
    if (ri && ri.star) terms = terms.map(function (y) { return Math.max(y, num(ri.R.star.minYears, 4)); });
    var others = (m.others || []).slice(), n = m.count === 4 || m.count === 3 ? m.count : (rng.chance(num(K.fourChance, 0.5)) ? 4 : 3);
    var teams = [m.home];
    while (teams.length < n && others.length) teams.push(others.splice(rng.int(0, others.length - 1), 1)[0]);
    // 가치가 높을수록 오버페이가, 낮을수록 헐값이 잘 나온다(0~1로 본 시장가 위치)
    var lv = clamp((Math.log(Math.max(fair, 3000)) - Math.log(10000)) / (Math.log(150000) - Math.log(10000)), 0, 1);
    var pf = clamp(num(o.perf, 0.4), 0, 1), OP = K.overPerf || null;   // 시즌 성적이 좋을수록 오버페이가 잦고 크다(사용자 요청 12-14)
    var W = { low: num(K.low, 1) * (1.4 - lv), fair: num(K.fair, 1.2), over: num(K.over, 1) * (0.6 + lv) * (OP ? num(OP.weightBase, 0.6) + num(OP.weightPerf, 1) * pf : 1) };
    var R0 = K.range || { low: [0.6, 0.85], fair: [0.9, 1.1], over: [1.2, 1.55] };
    var R = OP ? { low: R0.low, fair: R0.fair, over: [R0.over[0] + num(OP.lo, 0) * pf, R0.over[1] + num(OP.hi, 0) * pf] } : R0;
    var tags = teams.map(function (tm, i) {
      if (i === 0 && m.loyal) return rng.chance(0.5) ? 'over' : 'fair';
      return FA_TAGS[rng.weighted(FA_TAGS.map(function (k) { return W[k]; }))];
    });
    if (tags.every(function (x) { return x === tags[0]; })) tags[tags.length - 1] = tags[0] === 'fair' ? (rng.chance(0.5) ? 'low' : 'over') : 'fair';   // 같은 종류만 나오지 않게
    return teams.map(function (tm, i) {
      var tag = tags[i], ti = rng.int(0, terms.length - 1), years = terms[ti];
      var r = R[tag][0] + rng.next() * (R[tag][1] - R[tag][0]);
      var per = eok(t, fair * F.termMul[ids[ti]] * r);
      var x = addBonus(t, rng, { id: MARKET_IDS[i], team: tm, years: years, perYear: per, tag: tag, home: i === 0 }, 'kbo', o.perf);
      if (ri && ri.star) {   // 대형 복귀: 헐값 제안도 minTotal, 적정가·오버페이는 그 위로(spread). 원래 금액이 더 크면 그대로.
        var ST = ri.R.star, floor = num(ST.minTotal, 0) * (1 + num(ST.spread, 0) * Math.max(0, r - R.low[0]));
        liftTotal(t, x, Math.round(floor / 10000) * 10000); x.star = true;
      }
      return x;
    });
  }
  // FA 원소속팀 재협상(사용자 요청 2026-12-18): 원소속팀 제안 총액을 시장가(다른 구단 최고 총액)를 보고 한 번 올린다.
  //  결과는 셋 중 하나를 확률로: small(소폭 상승, 최고 제안 아래) · match(최고 제안과 같게) · beat(최고 제안보다 위). 원소속팀이 이미 최고면 small만.
  //  options: faMarket 결과(첫 항목이 원소속팀). 원소속팀 항목을 고친 새 배열과 결과를 돌려준다. 비율·확률은 tuning.salary.fa.renego(추정).
  var RENEGO_KINDS = ['small', 'match', 'beat'];
  function setTotal(t, x, target) {   // 연봉·계약금·인센티브 비율을 유지한 채 총액을 target(천만원 단위)으로. 연봉은 억 단위로 내리고 남는 몫은 계약금.
    var pay = x.perYear * x.years, rs = pay ? x.sign / pay : 0, ri = pay ? x.inc / pay : 0, cap = Math.floor(t.salary.max / 10000) * 10000;
    var per = clamp(Math.floor(target / (x.years * (1 + rs + ri)) / 10000) * 10000, 10000, cap);
    var y = Object.assign({}, x, { perYear: per }); pay = per * x.years;
    y.sign = bigRound(t, pay * rs); y.inc = bigRound(t, pay * ri);
    y.sign = Math.max(0, Math.min(pay, y.sign + target - (pay + y.sign + y.inc)));
    y.total = pay + y.sign + y.inc;
    return y;
  }
  function faRenego(t, rng, options) {
    var R = (t.salary.fa || {}).renego || {}, home = options[0];
    if (!home || !home.home) throw new Error('원소속팀 제안이 없어요');
    var best = options.slice(1).reduce(function (m, x) { return Math.max(m, num(x.total, 0)); }, 0);
    var top = home.total >= best, w = R.w || [0.45, 0.35, 0.2];
    var kind = top ? 'small' : RENEGO_KINDS[rng.weighted(w)];
    var rr = function (a) { return a[0] + rng.next() * (a[1] - a[0]); }, k = function (v) { return Math.round(v / 1000) * 1000; };
    var target;
    if (kind === 'small') {
      target = k(home.total * (1 + rr(R.small || [0.03, 0.08])));
      if (!top) target = Math.max(k(home.total) + 1000, Math.min(target, best - 1000));   // 소폭은 최고 제안 아래
    } else if (kind === 'match') target = best;
    else target = k(best * (1 + rr(R.beat || [0.03, 0.1])));
    var nh = setTotal(t, home, Math.max(target, home.total));
    if (kind === 'match' && nh.total !== best) kind = nh.total > best ? 'beat' : 'small';   // 상한 때문에 못 맞춘 경우
    nh.reneg = kind;
    return { kind: kind, before: home.total, after: nh.total, best: best, options: [nh].concat(options.slice(1)) };
  }
  // 비FA 다년계약(사용자 요청 2026-12-17): 정말 뛰어난 선수에게 원소속팀이 계약 기간 중 내미는 연장 계약.
  //  기간은 나이대 FA 최장 기간 + extraYears(최대 maxYears), 한 해 금액은 적정 FA 표준 금액 × mul. 통상 FA보다 기간·총액이 크다(추정).
  function extOffer(t, rng, o) {
    var F = t.salary.fa, E = F.ext || {}, fair = faValue(t, o);
    var terms = faYears(t, num(o.age, 30)), ex = E.extraYears || [1, 2], m = E.mul || [1.1, 1.3];
    var years = Math.min(num(E.maxYears, 8), terms[terms.length - 1] + rng.int(ex[0], ex[1]));
    var per = eok(t, Math.max(fair * F.termMul.std * (m[0] + rng.next() * (m[1] - m[0])), num(o.prev, 0) * 1.1));
    return addBonus(t, rng, { years: years, perYear: per }, 'ext', o.perf);
  }
  function abroadSalary(t, league, o) {
    var A = t.salary.abroad[league];
    if (!A) return floorMin(t, value(t, o));
    return clamp(round(t, Math.max(A.min, value(t, o) * A.mul)), t.salary.min, t.salary.max);
  }
  // ---- 해외 리그 계약(v10 사용자 요청: FA처럼 0~4개 구단 제안, 계약기간·옵트아웃, 만료 뒤 한·미·일 제안) ----
  // 금액·확률은 추정. o = salaryCtx(ovr, perf, service, age, prev)
  var ABROAD_IDS = ['a1', 'a2', 'a3', 'a4'], MARKET2_IDS = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6'];
  function abroadMax(t) { var A = t.salary.abroad || {}; return Math.max(t.salary.max, num(A.max, t.salary.max)); }
  // 제안 구단 수: 오버롤이 ovr0 아래면 0개 쪽, ovr4 위면 4개 쪽(정규분포 흔들림)
  function abroadCount(t, rng, league, o) {
    var C = (t.abroad.offers || {})[league] || { ovr0: 70, ovr4: 88, sd: 0.8 };
    var x = 4 * clamp((num(o.ovr, 60) - C.ovr0) / Math.max(1, C.ovr4 - C.ovr0), 0, 1) + rng.normal(0, num(C.sd, 0.8));
    return clamp(Math.round(x), 0, 4);
  }
  function abroadYears(t, rng, age) {
    var Y = (t.abroad.contract && t.abroad.contract.years) || [{ maxAge: 99, terms: [1, 2, 3] }];
    for (var i = 0; i < Y.length; i++) if (age <= Y[i].maxAge) return Y[i].terms[rng.int(0, Y[i].terms.length - 1)];
    return 1;
  }
  // 해외 구단 한 해 제시액: 리그별 오버롤 곡선(실제 대형 계약 규모에 맞춘 추정) × 시즌 성적 배율 × 제안 배율(mul). 리그 상한 max.
  function abroadPer(t, league, o, mul) {
    var A = t.salary.abroad[league] || { min: t.salary.min, mul: 1 }, P = t.salary.abroad.perf || { base: 0.75, slope: 0.5 };
    var v = (A.curve ? Math.max(A.min, interp(A.curve, num(o.ovr, 60), true) * (P.base + P.slope * clamp(num(o.perf, 0.4), 0, 1))) : Math.max(A.min, value(t, o) * A.mul)) * mul;
    return clamp(v >= 10000 ? Math.round(v / 1000) * 1000 : round(t, v), t.salary.min, Math.min(abroadMax(t), num(A.max, abroadMax(t))));
  }
  // 제안 하나의 배율: 헐값·적정가·오버페이. 성적(perf)이 좋을수록 오버페이가 잦고 폭도 크다.
  function abroadMul(t, rng, o) {
    var K = t.abroad.contract || {}, O = K.over;
    if (!O) { var lo = num(K.spread && K.spread[0], 0.8), hi = num(K.spread && K.spread[1], 1.25); return lo + rng.next() * (hi - lo); }
    var p = clamp(num(o.perf, 0.4), 0, 1);
    var w = [num(O.wLow, 1) * Math.max(0.1, 1.2 - p), num(O.wFair, 1.2), num(O.wOver, 1) * (num(O.wOverBase, 0.4) + num(O.wOverPerf, 1.2) * p)];
    var tag = FA_TAGS[rng.weighted(w)];
    var r = tag === 'over' ? [O.over[0] + num(O.overLoPerf, 0) * p, O.over[1] + num(O.overHiPerf, 0) * p] : O[tag];
    return r[0] + rng.next() * (r[1] - r[0]);
  }
  // m = { league, teams: [구단 id] | null(구단 자료 없음), count?, rookie?, ids? }
  function abroadOffers(t, rng, o, m) {
    var K = t.abroad.contract || {}, n = typeof m.count === 'number' ? m.count : abroadCount(t, rng, m.league, o);
    var pool = Array.isArray(m.teams) ? m.teams.slice() : null, out = [], ids = m.ids || ABROAD_IDS;
    n = Math.min(n, ids.length, pool ? pool.length : ids.length);
    for (var i = 0; i < n; i++) {
      var team = pool ? pool.splice(rng.int(0, pool.length - 1), 1)[0] : null;
      var L = K.long, star = L && num(o.ovr, 0) >= L.minOvr && num(o.age, 99) <= L.maxAge && rng.chance(num(L.chance, 0.5));   // 젊은 최정상급은 초장기 계약(미국 리그 10년 이상 대형 계약 사례)
      var years = m.rookie ? num(K.rookieYears, 3) : star ? L.terms[rng.int(0, L.terms.length - 1)] : abroadYears(t, rng, num(o.age, 28));
      var per = m.rookie ? (t.salary.abroad[m.league] || {}).min || t.salary.min : abroadPer(t, m.league, o, abroadMul(t, rng, o));
      var opt = !m.rookie && years >= 2 && rng.chance(num(K.optOutChance, 0.35));
      var x = { id: ids[i], lg: m.league, team: team, years: years, perYear: per, optOut: opt };
      if (m.rookie) { x.sign = 0; x.inc = 0; x.total = per * years; } else addBonus(t, rng, x, m.league, o.perf);
      out.push(x);
    }
    return out.sort(function (a, b) { return b.perYear - a.perYear; }).map(function (x, i) { x.id = ids[i]; return x; });
  }
  // 해외 계약 만료: 국내(원소속 구단 포함) 1~2개 + 미국·일본 구단 제안(오버롤에 따라 0~2개씩)
  //  m = { home, dom: [국내 구단], us: [구단]|null, jp: [구단]|null }
  function marketOffers(t, rng, o, m) {
    var out = [], K = t.abroad.market || {};
    var dom = faMarket(t, rng, o, { home: m.home, others: (m.dom || []).filter(function (x) { return x !== m.home; }), count: 3, loyal: true, ret: true, star: !!m.star }).slice(0, rng.chance(num(K.twoKbo, 0.5)) ? 2 : 1);
    dom.forEach(function (x) { out.push({ lg: 'kbo', team: x.team, years: x.years, perYear: x.perYear, sign: x.sign, inc: x.inc, total: x.total, optOut: false, home: x.home, star: !!x.star }); });
    ['us', 'jp'].forEach(function (lg) {
      var n = Math.min(num(K.maxPerLeague, 2), abroadCount(t, rng, lg, o));
      abroadOffers(t, rng, o, { league: lg, teams: m[lg] || null, count: n, ids: ['x1', 'x2'] }).forEach(function (x) { out.push(x); });
    });
    return out.slice(0, MARKET2_IDS.length).map(function (x, i) { x.id = MARKET2_IDS[i]; return x; });
  }
  // 계약 중 복귀 위약금: 옵트아웃 조항이 없고 남은 시즌이 있으면 남은 연봉 × rate(추정)
  function penalty(t, contract, seasonNo) {
    if (!contract || contract.kind !== 'abroad' || contract.optOut) return { amount: 0, left: 0 };
    var left = Math.max(0, num(contract.end, 0) - seasonNo + 1);
    var rate = num(t.abroad.contract && t.abroad.contract.penaltyRate, 0.3);
    return { amount: left ? Math.max(t.salary.unit || 100, round(t, num(contract.salary, 0) * left * rate)) : 0, left: left };
  }

  function wonText(m) {
    m = Math.round(num(m, 0));
    var eok = Math.floor(m / 10000), man = m % 10000;
    var manText = man ? String(man).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '만원' : '';
    if (!eok) return manText || '0원';
    return eok + '억' + (manText ? ' ' + manText : '');
  }
  function contractLabel(kind) { return { rookie: '신인', yearly: '연봉', fa: 'FA', abroad: '해외' }[kind] || '-'; }

  return {
    bonusTerms:bonusTerms, cleanTerms:cleanTerms, cleanReceipts:cleanReceipts, signBonus:signBonus, attachIncentives:attachIncentives, targetsFor:targetsFor, settleIncentives:settleIncentives, targetLabel:targetLabel, value: value, faValue: faValue, addBonus: addBonus, breakdown: breakdown, yearlyOffer: yearlyOffer, negotiate: negotiate, faOffers: faOffers, faMarket: faMarket, MARKET_IDS: MARKET_IDS, FA_TAGS: FA_TAGS, abroadSalary: abroadSalary,
    faRenego: faRenego, RENEGO_KINDS: RENEGO_KINDS, extOffer: extOffer, abroadOffers: abroadOffers, marketOffers: marketOffers, abroadCount: abroadCount, penalty: penalty, abroadMax: abroadMax, ABROAD_IDS: ABROAD_IDS, MARKET2_IDS: MARKET2_IDS,
    wonText: wonText, contractLabel: contractLabel, interp: interp, CHOICES: CHOICES, FA_IDS: FA_IDS, KINDS: KINDS
  };
});
