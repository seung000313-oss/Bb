/* 선수키우기 가상 주식: 가명 종목·ETF·레버리지. 시세는 이벤트를 누를 때마다 한 칸(tick) 움직인다.
   가격은 커리어 씨앗·종목·칸 번호로 정해지는 의사 난수라 다시 열어도 같다. 실제 시세·네트워크·결제는 없다. */
(function (root, factory) {
  var a = factory();
  if (typeof module === 'object' && module.exports) module.exports = a;
  else { root.CareerCore = root.CareerCore || {}; root.CareerCore.stocks = a; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  var MAX_TICK = 4000, MAX_Q = 1e7, MAX_HOLD = 120, MAX_TRADES = 40, OFFERS = 5;
  var list = [], etfs = [], byId = Object.create(null), FX = 1400, BASIS = '';
  var groups = { us: [], kr: [], semi: [] }, cache = Object.create(null);

  function load(data) {
    if (!data || !Array.isArray(data.stocks)) return false;
    list = []; etfs = []; byId = Object.create(null); groups = { us: [], kr: [], semi: [] }; cache = Object.create(null);
    FX = Number.isFinite(data.fx) && data.fx > 0 ? data.fx : 1400;
    BASIS = typeof data.basis === 'string' ? data.basis : '';
    data.stocks.forEach(function (s) {
      if (!s || typeof s.id !== 'string' || byId[s.id] || !(s.p0 > 0)) return;
      var x = Object.freeze({ id: s.id, name: String(s.name), mk: s.mk === 'us' ? 'us' : 'kr', sec: String(s.sec || ''), cur: s.cur === 'USD' ? 'USD' : 'KRW', p0: s.p0, vol: +s.vol || .02, beta: +s.beta || 1 });
      list.push(x); byId[x.id] = x; groups[x.mk].push(x.id); if (x.sec === 'semi') groups.semi.push(x.id);
    });
    (data.etfs || []).forEach(function (e) {
      if (!e || typeof e.id !== 'string' || byId[e.id] || !groups[e.idx] || !Number.isFinite(e.lev)) return;
      var x = Object.freeze({ id: e.id, name: String(e.name), mk: e.mk === 'us' ? 'us' : 'kr', sec: 'etf', cur: 'KRW', p0: e.p0 > 0 ? e.p0 : 10000, idx: e.idx, lev: e.lev, etf: true });
      etfs.push(x); byId[x.id] = x;
    });
    return true;
  }

  // ---- 의사 난수(문자열 해시 → mulberry32) ----
  function hash(str) { var h = 2166136261 >>> 0; for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h >>> 0; }
  function uni(seed, key, t) {
    var a = hash(seed + '|' + key + '|' + t);
    a = (a + 0x6D2B79F5) >>> 0; var x = Math.imul(a ^ (a >>> 15), 1 | a); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return (((x ^ (x >>> 14)) >>> 0) + 0.5) / 4294967297;
  }
  function gauss(seed, key, t) { var u = uni(seed, key, t), v = uni(seed, key + '~', t); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  function clampR(r) { return Math.max(-0.3, Math.min(0.3, r)); }

  // 시장 흐름: 평소엔 완만한 상승, 가끔 급락·급등이 섞인다.
  function marketR(seed, mk, t) {
    var r = 0.0011 + 0.011 * gauss(seed, 'mkt:' + mk, t), shock = uni(seed, 'shock:' + mk, t);
    if (shock < 0.012) r -= 0.05 + 0.05 * uni(seed, 'crash:' + mk, t);
    else if (shock > 0.99) r += 0.03 + 0.03 * uni(seed, 'boom:' + mk, t);
    return r;
  }
  function stockR(seed, s, t) {
    return clampR(s.beta * marketR(seed, s.mk, t) + 0.008 * gauss(seed, 'sec:' + s.mk + ':' + s.sec, t) + s.vol * gauss(seed, 'id:' + s.id, t) - 0.00015);
  }
  function returns(seed, id, upto) {
    var k = seed + ':' + id, c = cache[k] || (cache[k] = [0]), s = byId[id];
    while (c.length <= upto) {
      var t = c.length, r;
      if (s.etf) { var g = groups[s.idx], sum = 0; g.forEach(function (x) { sum += stockR(seed, byId[x], t); }); r = Math.max(-0.95, s.lev * (sum / Math.max(1, g.length)) - 0.0001 * Math.abs(s.lev)); }
      else r = stockR(seed, s, t);
      c.push(r);
    }
    return c;
  }
  function pathOf(seed, id, upto) {
    var k = 'p:' + seed + ':' + id, c = cache[k], s = byId[id], r = returns(seed, id, upto);
    if (!c) c = cache[k] = [s.p0];
    while (c.length <= upto) { var last = c[c.length - 1]; c.push(Math.max(s.cur === 'USD' ? 0.01 : 5, last * (1 + r[c.length]))); }
    return c;
  }
  function round(s, p) { return s.cur === 'USD' ? Math.round(p * 100) / 100 : Math.max(5, Math.round(p / 5) * 5); }

  // ---- 저장 값 ----
  function int(v, lo, hi, d) { return typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? Math.floor(v) : d; }
  function seedOf(s) {
    var pl = (s && s.player) || {}, txt = String(pl.name || '') + '|' + String(pl.role || '') + '|' + JSON.stringify(pl.stats || {}) + '|' + String(s && s.seasonNo);
    return hash(txt) % 2147483646 + 1;
  }
  function clean(raw) {
    var o = { seed: int(raw && raw.seed, 1, 2147483646, 0), tick: int(raw && raw.tick, 0, MAX_TICK, 0), flow: int(raw && raw.flow, -9e15, 9e15, 0), realized: int(raw && raw.realized, -9e15, 9e15, 0), hold: [], trades: [] };
    var seen = Object.create(null);
    (raw && Array.isArray(raw.hold) ? raw.hold : []).forEach(function (h) {
      if (!h || typeof h.id !== 'string' || !byId[h.id] || seen[h.id] || o.hold.length >= MAX_HOLD) return;
      var q = int(h.q, 1, MAX_Q, 0), c = int(h.c, 0, 9e15, -1); if (!q || c < 0) return;
      seen[h.id] = true; o.hold.push({ id: h.id, q: q, c: c });
    });
    (raw && Array.isArray(raw.trades) ? raw.trades : []).slice(-MAX_TRADES).forEach(function (x) {
      if (!x || typeof x.id !== 'string' || !byId[x.id] || (x.side !== 'b' && x.side !== 's')) return;
      var q = int(x.q, 1, MAX_Q, 0), w = int(x.w, 0, 9e15, -1), t = int(x.t, 0, MAX_TICK, 0); if (!q || w < 0) return;
      o.trades.push({ t: t, id: x.id, side: x.side, q: q, w: w });
    });
    return o;
  }
  function ensure(s) {
    if (!s) return null;
    var o = clean(s.stocks);
    if (!o.seed) o.seed = seedOf(s);
    s.stocks = o; return o;
  }

  // ---- 조회 ----
  function ready() { return list.length > 0; }
  function info(id) { return byId[id] || null; }
  function price(s, id, at) {
    var x = byId[id]; if (!x) return 0;
    var o = s && s.stocks ? clean(s.stocks) : { seed: 0, tick: 0 }, seed = o.seed || seedOf(s), t = at == null ? o.tick : Math.max(0, Math.min(o.tick, at));
    return round(x, pathOf(seed, id, t)[t]);
  }
  function won(x, p) { return Math.round(x.cur === 'USD' ? p * FX : p); }
  function priceWon(s, id) { var x = byId[id]; return x ? won(x, price(s, id)) : 0; }
  function series(s, id, n) {
    var x = byId[id]; if (!x) return [];
    var o = s && s.stocks ? clean(s.stocks) : { tick: 0 }, seed = o.seed || seedOf(s), p = pathOf(seed, id, o.tick), from = Math.max(0, o.tick - (n || 60));
    return p.slice(from, o.tick + 1).map(function (v) { return round(x, v); });
  }
  function change(s, id) {
    var o = s && s.stocks ? clean(s.stocks) : { tick: 0 };
    if (!o.tick) return 0;
    var a = price(s, id, o.tick - 1), b = price(s, id, o.tick);
    return a ? (b - a) / a : 0;
  }
  function offers(s) {
    if (!list.length) return [];
    var o = s && s.stocks ? clean(s.stocks) : { tick: 0 }, seed = o.seed || seedOf(s), picked = [], guard = 0;
    while (picked.length < Math.min(OFFERS, list.length) && guard < 200) {
      var id = list[Math.floor(uni(seed, 'offer:' + guard, o.tick) * list.length)].id;
      if (picked.indexOf(id) < 0) picked.push(id);
      guard++;
    }
    return picked;
  }
  function holding(s, id) { return clean(s && s.stocks).hold.filter(function (h) { return h.id === id; })[0] || null; }
  function canBuy(s, id) { return byId[id] && (byId[id].etf || offers(s).indexOf(id) >= 0 || !!holding(s, id)); }
  function summary(s) {
    var o = clean(s && s.stocks), cost = 0, value = 0;
    var rows = o.hold.map(function (h) {
      var x = byId[h.id], p = price(s, h.id), v = won(x, p) * h.q;
      cost += h.c; value += v;
      return { id: h.id, name: x.name, q: h.q, cost: h.c, value: v, avg: x.cur === 'USD' ? h.c / h.q / FX : h.c / h.q, price: p, cur: x.cur, gain: v - h.c, rate: h.c ? (v - h.c) / h.c : 0 };
    });
    return { rows: rows, cost: cost, value: value, unrealized: value - cost, realized: o.realized, total: o.realized + value - cost, rate: cost ? (value - cost) / cost : 0, flow: o.flow, tick: o.tick };
  }

  // ---- 변경 ----
  function tick(s) {
    if (!ready() || !s || s.stage !== 'pro') return false;
    var o = ensure(s);
    if (o.tick >= MAX_TICK) return false;
    o.tick++; return true;
  }
  function log(o, t) { o.trades.push(t); if (o.trades.length > MAX_TRADES) o.trades = o.trades.slice(-MAX_TRADES); }
  // cash: 지금 쓸 수 있는 돈(원). 주문 금액이 넘으면 거절한다.
  function buy(s, id, q, cash) {
    if (!s || s.stage !== 'pro' || !canBuy(s, id) || !Number.isSafeInteger(q) || q < 1 || q > MAX_Q) return false;
    var o = ensure(s), cost = priceWon(s, id) * q;
    if (!(cost > 0) || !Number.isFinite(cash) || cost > cash) return false;
    var h = o.hold.filter(function (x) { return x.id === id; })[0];
    if (!h) { if (o.hold.length >= MAX_HOLD) return false; h = { id: id, q: 0, c: 0 }; o.hold.push(h); }
    if (h.q + q > MAX_Q) return false;
    h.q += q; h.c += cost; o.flow -= cost;
    log(o, { t: o.tick, id: id, side: 'b', q: q, w: cost });
    return { cost: cost, q: q };
  }
  function sell(s, id, q) {
    if (!s || ['pro', 'retired'].indexOf(s.stage) < 0 || !byId[id] || !Number.isSafeInteger(q) || q < 1) return false;
    var o = ensure(s), h = o.hold.filter(function (x) { return x.id === id; })[0];
    if (!h || q > h.q) return false;
    var got = priceWon(s, id) * q, basis = Math.round(h.c * q / h.q);
    h.q -= q; h.c -= basis; o.flow += got; o.realized += got - basis;
    if (!h.q) o.hold = o.hold.filter(function (x) { return x !== h; });
    log(o, { t: o.tick, id: id, side: 's', q: q, w: got });
    return { got: got, gain: got - basis, q: q };
  }
  function maxBuy(s, id, cash) { var p = priceWon(s, id); return p > 0 && cash > 0 ? Math.min(MAX_Q, Math.floor(cash / p)) : 0; }

  return { load: load, ready: ready, info: info, list: function () { return list; }, etfs: function () { return etfs; },
    fx: function () { return FX; }, basis: function () { return BASIS; }, clean: clean, ensure: ensure, price: price, priceWon: priceWon,
    series: series, change: change, offers: offers, holding: holding, canBuy: canBuy, summary: summary, tick: tick, buy: buy, sell: sell, maxBuy: maxBuy };
});
