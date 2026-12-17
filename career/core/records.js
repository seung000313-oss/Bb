/* 선수 키우기 core — 시즌 결산·누적 기록실 (DOM·실명 참조 없음)
   한 시즌 = 한 줄. 줄 안에 나이·종합·능력치, 정규시즌(bat·pit), 가을야구(post), 팀별 기록(parts), 구종(pitches)을 둔다.
   wRC+·WAR·ERA+·FIP처럼 리그 환경이 필요한 값은 엔진(기존 기록실 계산 함수)이 넘긴다.
   기록 칸은 리그 기록실 양식(타자: 경기·타석·타수·득점·안타…, 투수: 경기·승·패·세이브·홀드·이닝…)을 따른다. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CareerCore = root.CareerCore || {}; root.CareerCore.records = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var STAT_KEYS = { P: ['control', 'stuff', 'velo'], B: ['contact', 'power', 'speed'] };
  // 저장하는 누적 값(엔진 기록 칸)
  var BAT_RAW = ['g', 'pa', 'ab', 'h', 'd2', 'd3', 'hr', 'rbi', 'r', 'sb', 'cs', 'bb', 'hbp', 'sf', 'sh', 'so', 'gidp'];
  var PIT_RAW = ['g', 'gs', 'outs', 'w', 'l', 'sv', 'hld', 'bs', 'svo', 'er', 'r', 'so', 'bb', 'hbp', 'h', 'hr', 'pc', 'tbf', 'cg', 'sho', 'nh', 'pg'];
  var BAT_ADV = ['wrcPlus', 'war'], PIT_ADV = ['eraPlus', 'war', 'fip'];
  // 화면 기록 칸(순서대로). 앞쪽은 리그 공식 기록실 기본기록 순서(타자: 타율·경기·타석·타수·득점·안타·2루타·3루타·홈런·루타·타점,
  //   투수: 평균자책·경기·승·패·세이브·홀드·승률·이닝·피안타·피홈런·사사구·탈삼진·WHIP), 뒤쪽은 세부·추가 항목.
  var BAT_COLS = ['avg', 'g', 'pa', 'ab', 'r', 'h', 'd2', 'd3', 'hr', 'tb', 'rbi', 'sb', 'bb', 'so', 'obp', 'slg', 'ops', 'babip', 'wrcPlus', 'war'];
  var PIT_COLS = ['era', 'g', 'w', 'l', 'sv', 'hld', 'wpct', 'ip', 'h', 'hr', 'bbhbp', 'so', 'whip', 'gs', 'k9', 'kbb', 'fip', 'eraPlus', 'war'];
  // 보직 묶음별로 눈여겨볼 칸(선발: 선발 등판·승·패·이닝 / 중간계투: 홀드 / 마무리: 세이브)
  var ROLE_KEYS = { '선발': ['gs', 'w', 'l', 'ip'], '중간계투': ['hld'], '마무리': ['sv'] };
  var LABELS = {
    season: '시즌', age: '나이', ovr: '종합', team: '소속',
    g: '경기', pa: '타석', ab: '타수', r: '득점', h: '안타', d2: '2루타', d3: '3루타', hr: '홈런', rbi: '타점', sb: '도루', bb: '볼넷', so: '삼진',
    tb: '루타', avg: '타율', obp: '출루율', slg: '장타율', ops: 'OPS', babip: 'BABIP', wrcPlus: 'wRC+', war: 'WAR',
    gs: '선발', w: '승', l: '패', wpct: '승률', sv: '세이브', hld: '홀드', ip: '이닝', era: '평균자책', bbhbp: '사사구', k9: 'K/9', kbb: 'K/BB', whip: 'WHIP', fip: 'FIP', eraPlus: 'ERA+'
  };
  var PIT_LABEL = { h: '피안타', hr: '피홈런', so: '탈삼진' };

  function num(v) { return typeof v === 'number' && Number.isFinite(v) ? v : 0; }
  function round(v, d) { var m = Math.pow(10, d); return Math.round(v * m) / m; }
  function sides(role) { return role === 'TW' ? ['B', 'P'] : [role === 'P' ? 'P' : 'B']; }
  function label(key, side) { return (side === 'P' && PIT_LABEL[key]) || LABELS[key] || key; }
  function columns(side) { return (side === 'P' ? PIT_COLS : BAT_COLS).slice(); }
  function roleKeys(group) { return (ROLE_KEYS[group] || []).slice(); }

  // 타자 누적 → 비율 (BABIP = (안타−홈런) / (타수−삼진−홈런+희생플라이))
  function batterRates(line) {
    var ab = num(line.ab), h = num(line.h), bb = num(line.bb), hbp = num(line.hbp), sf = num(line.sf), hr = num(line.hr), so = num(line.so);
    var tb = h + num(line.d2) + 2 * num(line.d3) + 3 * hr;
    var obpDen = ab + bb + hbp + sf, babipDen = ab - so - hr + sf;
    var avg = ab ? h / ab : 0, obp = obpDen ? (h + bb + hbp) / obpDen : 0, slg = ab ? tb / ab : 0;
    return {
      tb: tb, avg: round(avg, 3), obp: round(obp, 3), slg: round(slg, 3), ops: round(obp + slg, 3),
      babip: babipDen > 0 ? round((h - hr) / babipDen, 3) : null
    };
  }

  // 투수 누적 → 비율. 이닝은 아웃카운트로 받는다.
  function pitcherRates(line) {
    var outs = num(line.outs), ip = outs / 3, bb = num(line.bb), so = num(line.so), dec = num(line.w) + num(line.l);
    return {
      ip: Math.floor(outs / 3) + (outs % 3) / 10, // 표기용 6.2 = 6⅔
      era: ip ? round(num(line.er) * 9 / ip, 2) : null,
      whip: ip ? round((bb + num(line.h)) / ip, 2) : null,
      k9: ip ? round(so * 9 / ip, 2) : null,
      kbb: bb ? round(so / bb, 2) : null,
      wpct: dec ? round(num(line.w) / dec, 3) : null,
      bbhbp: bb + num(line.hbp)
    };
  }

  function pickRaw(src, keys, adv) {
    var o = {};
    keys.forEach(function (k) { o[k] = Math.max(0, Math.floor(num(src && src[k]))); });
    adv.forEach(function (k) { o[k] = src && typeof src[k] === 'number' && Number.isFinite(src[k]) ? src[k] : null; });
    return o;
  }
  function batBlock(src) { var b = pickRaw(src, BAT_RAW, BAT_ADV); return Object.assign(b, batterRates(b)); }
  function pitBlock(src) { var p = pickRaw(src, PIT_RAW, PIT_ADV); return Object.assign(p, pitcherRates(p)); }
  function pitchBlock(src, ids) {
    var out = {};
    if (!src || typeof src !== 'object' || Array.isArray(src)) return out;
    Object.keys(src).slice(0, 12).forEach(function (id) {
      var x = src[id];
      if (ids && ids.indexOf(id) < 0) return;
      if (!x || typeof x !== 'object' || !(num(x.n) > 0)) return;
      out[id] = { n: Math.floor(num(x.n)), v: Math.floor(num(x.v)) };
    });
    return out;
  }
  // 구종별 평균 구속·구사율(많이 던진 순)
  function pitchMix(pitches) {
    var total = 0, keys = Object.keys(pitches || {});
    keys.forEach(function (id) { total += num(pitches[id].n); });
    return keys.map(function (id) {
      var x = pitches[id];
      return { id: id, n: x.n, share: total ? round(x.n / total * 100, 1) : 0, velo: x.n ? round(x.v / x.n, 1) : null };
    }).sort(function (a, b) { return b.n - a.n; });
  }

  function used(block, side) { return side === 'P' ? num(block && block.g) > 0 : num(block && block.pa) > 0; }

  // 시즌 한 줄 만들기. player는 결산 직전(그 시즌 나이·능력치), ovr은 create.overall 값.
  // line: 엔진 seasonLine() 결과 { bat, pit, pitches, post: { bat, pit, pitches }, parts: [{ team, bat, pit }] }
  function seasonRow(season, player, ovr, line, extra) {
    line = line || {}; extra = extra || {};
    var role = player.role, s = player.stats || {};
    var row = { season: season, age: player.age, ovr: ovr, role: role, team: extra.team || player.teamId || null, stats: {} };
    sides(role).forEach(function (side) { STAT_KEYS[side].forEach(function (k) { row.stats[k] = num(s[k]); }); });
    if (player.prole) row.prole = player.prole;
    if (player.position) row.position = player.position;
    row.bat = batBlock(line.bat);
    row.pit = pitBlock(line.pit);
    row.pitches = pitchBlock(line.pitches);
    var post = line.post || {};
    row.post = { bat: batBlock(post.bat), pit: pitBlock(post.pit), pitches: pitchBlock(post.pitches) };
    row.parts = (Array.isArray(line.parts) ? line.parts : []).slice(0, 6).map(function (pt) {
      return { team: typeof pt.team === 'string' ? pt.team : null, bat: batBlock(pt.bat), pit: pitBlock(pt.pit) };
    });
    if (extra.award) row.award = String(extra.award).slice(0, 40);
    if (typeof extra.rank === 'number') row.rank = extra.rank;
    if (extra.champ) row.champ = true;
    return row;
  }

  // 기록실에 한 줄 추가(새 배열). 같은 시즌이 이미 있으면 바꾼다. 오래된 줄은 상한에서 자른다.
  function appendSeason(records, row, tuning) {
    var out = (records || []).filter(function (r) { return r.season !== row.season; });
    out.push(row);
    out.sort(function (a, b) { return a.season - b.season; });
    var max = tuning.records.maxSeasons;
    return out.length > max ? out.slice(out.length - max) : out;
  }

  // 통산 합계(정규시즌 / which='post'면 가을야구). wRC+·ERA+·FIP는 타석·아웃 가중 평균, WAR는 합.
  function totals(records, which) {
    var bat = {}, pit = {}, pitches = {}, wPa = 0, wrc = 0, wOut = 0, erap = 0, fipW = 0, fOut = 0, warB = 0, warP = 0;
    BAT_RAW.forEach(function (k) { bat[k] = 0; });
    PIT_RAW.forEach(function (k) { pit[k] = 0; });
    (records || []).forEach(function (r) {
      var src = which === 'post' ? (r.post || {}) : r;
      var b = src.bat || {}, p = src.pit || {};
      BAT_RAW.forEach(function (k) { bat[k] += num(b[k]); });
      PIT_RAW.forEach(function (k) { pit[k] += num(p[k]); });
      if (typeof b.wrcPlus === 'number') { wrc += b.wrcPlus * num(b.pa); wPa += num(b.pa); }
      if (typeof p.eraPlus === 'number') { erap += p.eraPlus * num(p.outs); wOut += num(p.outs); }
      if (typeof p.fip === 'number') { fipW += p.fip * num(p.outs); fOut += num(p.outs); }
      warB += num(b.war); warP += num(p.war);
      Object.keys(src.pitches || {}).forEach(function (id) {
        var d = pitches[id] || (pitches[id] = { n: 0, v: 0 });
        d.n += num(src.pitches[id].n); d.v += num(src.pitches[id].v);
      });
    });
    var B = Object.assign(bat, batterRates(bat), { wrcPlus: wPa ? Math.round(wrc / wPa) : null, war: round(warB, 2) });
    var P = Object.assign(pit, pitcherRates(pit), { eraPlus: wOut ? Math.round(erap / wOut) : null, fip: fOut ? round(fipW / fOut, 2) : null, war: round(warP, 2) });
    return { bat: B, pit: P, pitches: pitches, seasons: (records || []).length };
  }

  // 화면 표시용 숫자 서식은 이 함수 하나로 모은다. 비율 스탯은 관례 자릿수를 끝자리 0까지 유지한다(0.650, 2.30).
  //   셋째 자리: 타율·출루율·장타율·OPS·BABIP·승률 / 둘째 자리: 평균자책·WHIP·FIP·K/9·K/BB / 첫째 자리: 경기차
  //   WAR(둘째 자리)·wRC+·ERA+(정수)·구사율·구속(첫째 자리)은 사용자 확인으로 지금 표시 유지(PENDING_FMT).
  var RATE_DIGITS = { avg: 3, obp: 3, slg: 3, ops: 3, babip: 3, pct: 3, wpct: 3, era: 2, whip: 2, fip: 2, k9: 2, kbb: 2, gb: 1 };
  //   이닝은 '6 2/3' 형식(사용자 확인). 저장값은 6.2 표기(정수 이닝 + 아웃 수/10).
  var PENDING_FMT = { war: 2 };
  // 낮을수록 좋은 기록(증감 색 반전: 빨강은 늘 '좋아짐'). 투수와 타자가 같은 키를 쓰므로 쪽별로 나눈다.
  var LOWER_BETTER = { P: { era: 1, whip: 1, fip: 1, l: 1, h: 1, hr: 1, bbhbp: 1, bb: 1, er: 1, r: 1 }, B: { so: 1, cs: 1, gidp: 1 } };
  function lowerBetter(key, side) { var m = LOWER_BETTER[side === 'P' ? 'P' : 'B']; return Object.prototype.hasOwnProperty.call(m, key); }
  function ipOuts(v) { var w = Math.floor(v + 1e-9); return w * 3 + Math.round((v - w) * 10); }
  function ipText(outs) {
    var w = Math.floor(outs / 3), f = outs % 3;
    return f ? (w ? w + ' ' : '') + f + '/3' : String(w);
  }
  function format(key, v) {
    if (typeof v !== 'number' || !Number.isFinite(v)) return '-';
    if (key === 'ip') return ipText(ipOuts(Math.abs(v)));
    var d = Object.prototype.hasOwnProperty.call(RATE_DIGITS, key) ? RATE_DIGITS[key]
      : Object.prototype.hasOwnProperty.call(PENDING_FMT, key) ? PENDING_FMT[key] : null;
    return d == null ? String(v) : v.toFixed(d);
  }

  // 한 시즌의 소속 팀 목록(시즌 중 이적이면 여러 팀, 순서대로)
  function rowTeams(row) {
    var out = [];
    (row && Array.isArray(row.parts) ? row.parts : []).forEach(function (pt) { if (pt.team && out.indexOf(pt.team) < 0) out.push(pt.team); });
    if (!out.length && row && row.team) out.push(row.team);
    return out;
  }

  // ---- 타이틀(수상 일지) ----
  //  리그 1위 기록은 엔진이 다른 선수 시즌 순위를 따로 두지 않으므로 '그 시즌 리그 1위 추정값'과 비교한다.
  //  비율·누적 기록은 그 시즌 리그 환경(엔진이 돌린 내 팀 경기 양 팀 누적)에 실제 리그 1위/평균 배율을 곱하고,
  //  다승·세이브·홀드·도루·승률은 리그별 고정 추정값을 경기 수로 맞춘다. 숫자는 tuning.titles(모두 추정).
  var TITLES = [
    { id: 'avg', label: '타격왕', side: 'B', kind: 'rate' },
    { id: 'hr', label: '홈런왕', side: 'B', kind: 'count', per: 'hrPa' },
    { id: 'rbi', label: '타점왕', side: 'B', kind: 'count', per: 'rbiPa' },
    { id: 'r', label: '득점왕', side: 'B', kind: 'count', per: 'rPa' },
    { id: 'h', label: '최다안타', side: 'B', kind: 'count', per: 'hPa' },
    { id: 'sb', label: '도루왕', side: 'B', kind: 'fixed' },
    { id: 'obp', label: '출루율왕', side: 'B', kind: 'rate' },
    { id: 'slg', label: '장타율왕', side: 'B', kind: 'rate' },
    { id: 'w', label: '다승왕', side: 'P', kind: 'fixed' },
    { id: 'era', label: '평균자책점왕', side: 'P', kind: 'rate', low: true },
    { id: 'so', label: '탈삼진왕', side: 'P', kind: 'count', per: 'kTbf' },
    { id: 'sv', label: '세이브왕', side: 'P', kind: 'fixed' },
    { id: 'hld', label: '홀드왕', side: 'P', kind: 'fixed' },
    { id: 'wpct', label: '승률왕', side: 'P', kind: 'fixed' }
  ];
  var TITLE_BY = {};
  TITLES.forEach(function (t) { TITLE_BY[t.id] = t; });
  function titleLabel(id) { return TITLE_BY[id] ? TITLE_BY[id].label : ''; }
  function titleIds() { return TITLES.map(function (t) { return t.id; }); }

  // 리그 환경 비율(엔진 누적이 적으면 기본값)
  function envRates(env, TT) {
    var d = TT.envDefault, b = env && env.bat, p = env && env.pit, out = Object.assign({}, d);
    if (b && num(b.pa) >= TT.minEnvPa) {
      var r = batterRates(b), pa = num(b.pa);
      out.avg = r.avg; out.obp = r.obp; out.slg = r.slg;
      out.hrPa = num(b.hr) / pa; out.rbiPa = num(b.rbi) / pa; out.rPa = num(b.r) / pa; out.hPa = num(b.h) / pa;
    }
    if (p && num(p.outs) >= TT.minEnvOuts && num(p.tbf) > 0) { out.era = num(p.er) * 27 / num(p.outs); out.kTbf = num(p.so) / num(p.tbf); }
    return out;
  }
  // 그 시즌 리그 1위 추정값 { id: 값 }. 리그에 없는 타이틀(예: 미국 홀드·승률)은 빠진다.
  function titleLeaders(rng, TT, o) {
    var lg = o.league || 'kbo', games = num(o.games) || TT.baseGames, env = envRates(o.env, TT), out = {};
    var fixed = TT.fixed[lg] || TT.fixed.kbo, std = num(TT.std[lg]) || TT.baseGames;
    TITLES.forEach(function (t) {
      var z = Math.max(-2, Math.min(2, rng.normal(0, 1))), wob = 1 + TT.spread * z;
      if (t.kind === 'rate') out[t.id] = env[t.id] * TT.rate[t.id] * wob;
      else if (t.kind === 'count') { var c = TT.count[t.id]; out[t.id] = env[t.per] * c[0] * c[1] * games / TT.baseGames * wob; }
      else if (fixed[t.id]) { var f = fixed[t.id]; out[t.id] = t.id === 'wpct' ? f[0] + f[1] * z : f[0] * games / std + f[1] * z; }
    });
    return out;
  }
  // 한 시즌 줄(정규시즌 기록)로 딴 타이틀 id 목록. o: { rng, tuning(tuning.titles), league, games, env }
  function judgeTitles(row, o) {
    var TT = o.tuning, games = num(o.games) || TT.baseGames, lead = titleLeaders(o.rng, TT, o), won = [];
    var b = row.bat || {}, p = row.pit || {}, mine = sides(row.role);
    TITLES.forEach(function (t) {
      if (mine.indexOf(t.side) < 0 || !(t.id in lead)) return;
      var blk = t.side === 'P' ? p : b, v = blk[t.id], L = lead[t.id];
      if (typeof v !== 'number' || !Number.isFinite(v)) return;
      if (t.kind === 'rate') {
        var qual = t.side === 'P' ? num(p.outs) >= TT.qualOuts * games : num(b.pa) >= TT.qualPa * games;
        if (!qual) return;
        if (t.low ? v <= L : v >= L) won.push(t.id);
        return;
      }
      if (t.id === 'wpct' && num(p.w) < TT.wpctMinW) return;
      if (v > 0 && v >= L) won.push(t.id);
    });
    return won;
  }

  // 그 시즌 줄의 마일스톤(비고에 붙는 대기록). 타이틀 id별로 돌려준다.
  function seasonMarks(row, ids) {
    var b = row.bat || {}, p = row.pit || {}, m = {};
    function put(id, txt) { if (ids.indexOf(id) >= 0) (m[id] = m[id] || []).push(txt); }
    if (num(b.hr) >= 40) put('hr', Math.floor(num(b.hr) / 10) * 10 + '홈런');
    if (num(b.h) >= 200) put('h', '200안타');
    if (num(b.avg) >= 0.4) put('avg', '4할 타율');
    if (num(b.sb) >= 50) put('sb', '50도루');
    if (num(b.rbi) >= 130) put('rbi', Math.floor(num(b.rbi) / 10) * 10 + '타점');
    if (num(p.w) >= 20) put('w', '20승');
    if (typeof p.era === 'number' && p.era < 2) put('era', p.era < 1 ? '0점대 평균자책점' : '1점대 평균자책점');
    if (num(p.so) >= 200) put('so', Math.floor(num(p.so) / 100) * 100 + '탈삼진');
    if (num(p.sv) >= 40) put('sv', '40세이브');
    if (num(p.hld) >= 30) put('hld', '30홀드');
    if (['avg', 'hr', 'rbi'].every(function (k) { return ids.indexOf(k) >= 0; })) ['avg', 'hr', 'rbi'].forEach(function (k) { put(k, '타격 3관왕'); });
    if (['w', 'era', 'so'].every(function (k) { return ids.indexOf(k) >= 0; })) ['w', 'era', 'so'].forEach(function (k) { put(k, '투수 3관왕'); });
    return m;
  }
  function nth(n, what) { return (n === 1 ? '첫 ' : n + '번째 ') + what; }

  // 수상 일지: 기록실 줄 순서대로 [{ season, age, team, league, title, note, est }].
  //  타이틀(row.titles)과 노히트노런·퍼펙트게임(정규시즌·가을야구 각각). 횟수는 통산 누적.
  function awardLog(records) {
    var cnt = {}, out = [];
    function bump(k) { cnt[k] = (cnt[k] || 0) + 1; return cnt[k]; }
    (records || []).forEach(function (r) {
      var ids = Array.isArray(r.titles) ? r.titles.filter(function (id) { return TITLE_BY[id]; }) : [];
      var marks = seasonMarks(r, ids);
      function push(title, notes) { out.push({ season: r.season, age: r.age, team: r.team || null, league: r.league || null, title: title, note: notes.join(' · '), est: !!r.titlesEst }); }
      ids.forEach(function (id) {
        var notes = [nth(bump('t:' + id), TITLE_BY[id].label)].concat(marks[id] || []);
        if (r.titlesEst) notes.push('지난 기록으로 판정');
        push(TITLE_BY[id].label, notes);
      });
      [['pit', ''], ['post', ' (가을야구)']].forEach(function (src) {
        var p = src[0] === 'post' ? (r.post && r.post.pit) || {} : r.pit || {};
        var pg = Math.min(num(p.pg), num(p.nh)), nh = num(p.nh) - pg;
        for (var i = 0; i < nh; i++) push('노히트노런', [nth(bump('nh'), '노히트노런') + src[1]]);
        for (var j = 0; j < pg; j++) push('퍼펙트게임', [nth(bump('pg'), '퍼펙트게임') + src[1]]);
      });
    });
    return out;
  }
  // 기록실 시즌 줄 비고: 그 시즌 타이틀과 노히트노런·퍼펙트게임(which: 'reg' | 'post')
  function rowNote(row, which) {
    var parts = [];
    var p = which === 'post' ? (row.post && row.post.pit) || {} : row.pit || {};
    if (which !== 'post' && Array.isArray(row.titles)) row.titles.forEach(function (id) { if (TITLE_BY[id]) parts.push(TITLE_BY[id].label); });
    var pg = Math.min(num(p.pg), num(p.nh)), nh = num(p.nh) - pg;
    if (nh) parts.push('노히트노런' + (nh > 1 ? ' ' + nh + '회' : ''));
    if (pg) parts.push('퍼펙트게임' + (pg > 1 ? ' ' + pg + '회' : ''));
    return parts.join(' · ');
  }

  return {
    format: format, lowerBetter: lowerBetter, ipOuts: ipOuts, ipText: ipText, RATE_DIGITS: RATE_DIGITS, PENDING_FMT: PENDING_FMT,
    columns: columns, roleKeys: roleKeys, label: label, sides: sides, batterRates: batterRates, pitcherRates: pitcherRates, pitchMix: pitchMix,
    rowTeams: rowTeams, seasonRow: seasonRow, appendSeason: appendSeason, totals: totals, used: used,
    batBlock: batBlock, pitBlock: pitBlock, pitchBlock: pitchBlock,
    BAT_RAW: BAT_RAW, PIT_RAW: PIT_RAW, STAT_KEYS: STAT_KEYS,
    TITLES: TITLES, titleLabel: titleLabel, titleIds: titleIds, titleLeaders: titleLeaders, judgeTitles: judgeTitles, awardLog: awardLog, rowNote: rowNote, envRates: envRates
  };
});
