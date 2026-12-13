/* 선수 키우기 core — 연봉 협상·FA 계약 (DOM·실명 참조 없음)
   단위는 만원. 기준값은 tuning.salary 한곳(리그 공개 분포에 맞춘 추정, 개인 연봉 자료는 쓰지 않음).
   value(t, o)                → 시즌 성적·종합으로 본 시장가(만원). o = { ovr, perf(0~1), service, age }
   yearlyOffer(t, o, prev)    → 매년 협상 { kind:'yearly', club, ask, prev, arb }
   negotiate(t, rng, offer, choice) → { salary, years, trust, result }  (choice: accept | hold | arb)
   faOffers(t, o)             → FA 계약 제안 [{ id, years, perYear, total }] (계약기간이 끝나면 다시 FA)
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
    var F = t.salary.fa, base = value(t, o) * F.mul * interp(F.ageMul, num(o.age, 30), false);
    return faYears(t, num(o.age, 30)).map(function (years, i) {
      var id = FA_IDS[i], per = floorMin(t, Math.max(base * F.termMul[id], num(o.prev, 0) * F.keepRatio));
      return { id: id, years: years, perYear: per, total: per * years };
    });
  }
  function abroadSalary(t, league, o) {
    var A = t.salary.abroad[league];
    if (!A) return floorMin(t, value(t, o));
    return clamp(round(t, Math.max(A.min, value(t, o) * A.mul)), t.salary.min, t.salary.max);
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
    value: value, yearlyOffer: yearlyOffer, negotiate: negotiate, faOffers: faOffers, abroadSalary: abroadSalary,
    wonText: wonText, contractLabel: contractLabel, interp: interp, CHOICES: CHOICES, FA_IDS: FA_IDS, KINDS: KINDS
  };
});
