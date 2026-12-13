/* 선수 키우기 core — 저장값 직렬화·검증 (DOM·실명 참조 없음)
   localStorage 등에서 읽은 값은 믿지 않는다: 크기·깊이·배열 길이·문자열 길이 상한,
   __proto__/constructor/prototype 키 거부, 프로토타입 없는 객체(Object.create(null))로 다시 만든다. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CareerCore = root.CareerCore || {}; root.CareerCore.save = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var BAD_KEYS = ['__proto__', 'constructor', 'prototype'];
  function isBadKey(k) { return BAD_KEYS.indexOf(k) >= 0; }

  function byteLength(str) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str).length;
    return unescape(encodeURIComponent(str)).length;
  }

  // 값을 상한 안에서 깨끗하게 복사. 위반하면 throw.
  function clean(value, lim, depth) {
    if (depth > lim.maxDepth) throw new Error('too deep');
    if (value === null || typeof value === 'boolean') return value;
    if (typeof value === 'number') { if (!Number.isFinite(value)) throw new Error('bad number'); return value; }
    if (typeof value === 'string') { if (value.length > lim.maxString) throw new Error('string too long'); return value; }
    if (Array.isArray(value)) {
      if (value.length > lim.maxArray) throw new Error('array too long');
      return value.map(function (v) { return clean(v, lim, depth + 1); });
    }
    if (typeof value === 'object') {
      var keys = Object.keys(value);
      if (keys.length > lim.maxKeys) throw new Error('too many keys');
      var out = Object.create(null);
      keys.forEach(function (k) {
        if (isBadKey(k)) throw new Error('forbidden key');
        if (k.length > 64) throw new Error('key too long');
        out[k] = clean(value[k], lim, depth + 1);
      });
      return out;
    }
    throw new Error('bad type');
  }

  // 저장 문자열 → { ok, value | error }
  function parse(str, tuning) {
    var lim = tuning.save;
    try {
      if (typeof str !== 'string') throw new Error('not a string');
      if (byteLength(str) > lim.maxBytes) throw new Error('too large');
      var raw = JSON.parse(str, function (k, v) { if (isBadKey(k)) throw new Error('forbidden key'); return v; });
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('not an object');
      var value = clean(raw, lim, 0);
      if (value.v !== 2) throw new Error('unsupported version'); // v1(1단계 저장)은 새로 시작
      return { ok: true, value: value };
    } catch (e) {
      return { ok: false, error: String(e && e.message || e) };
    }
  }

  // 저장 객체 → 문자열. 같은 검사를 거쳐 상한을 넘으면 throw.
  function serialize(obj, tuning) {
    var value = clean(obj, tuning.save, 0);
    var str = JSON.stringify(value);
    if (byteLength(str) > tuning.save.maxBytes) throw new Error('too large');
    return str;
  }

  return { parse: parse, serialize: serialize, clean: clean, BAD_KEYS: BAD_KEYS.slice() };
});
