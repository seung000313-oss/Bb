/* 선수 키우기 화면 (가명판). 화면: 시작 · 홈 · 순위표 · 이벤트 카드 · 기록실 · 시즌 결산(고유 기술 안내 카드)
   - 구단·선수 이름은 어댑터에서만 받는다. 기술 이름은 없고 '[선수명] 고유 기술' + 툴팁만 보인다.
   - 화면 글자는 모두 textContent로 넣는다(innerHTML 쓰지 않음).
   - 저장: localStorage(어댑터 storageKey). 읽을 때 flow.load가 모양·범위를 확인한다.
   CareerUI.app.mount(root, { core, adapter, tuning, events, flow, storage?, defer?, version? }) */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CareerUI = root.CareerUI || {}; root.CareerUI.app = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var STAT = { contact: '컨택', power: '파워', speed: '주루', control: '제구', stuff: '구위', velo: '구속' };
  var STATUS = { fame: '인기', clubTrust: '구단 신뢰', managerTrust: '감독 신뢰', opinion: '여론' };
  var STAGE = { regular: '정규시즌', WC: '와일드카드', SPO: '준플레이오프', PO: '플레이오프', KS: '한국시리즈' };
  var OUTCOME = {
    hr: '홈런', hit: '안타', walk: '볼넷', out: '범타', gidp: '병살타',
    escape: '무실점으로 막았다', one_run: '1점만 내줬다', run: '여러 점을 내줬다', grand_slam: '만루 홈런을 맞았다',
    save: '세이브 성공', blown: '동점·역전 허용'
  };
  var COL = {
    season: '시즌', age: '나이', ovr: '종합', contact: '컨택', power: '파워', speed: '주루', control: '제구', stuff: '구위', velo: '구속',
    g: '경기', pa: '타석', avg: '타율', hr: '홈런', rbi: '타점', sb: '도루', ops: 'OPS', wrcPlus: 'wRC+', war: 'WAR',
    ip: '이닝', w: '승', l: '패', sv: '세', era: 'ERA', so: '삼진', whip: 'WHIP', eraPlus: 'ERA+'
  };
  var LOG = { fame: '인기', clubTrust: '구단 신뢰', managerTrust: '감독 신뢰', opinion: '여론', chance: '출전 기회' };

  function mount(rootEl, o) {
    var C = o.core, A = o.adapter, T = o.tuning, F = o.flow, doc = rootEl.ownerDocument || o.document;
    var store = o.storage || null, key = A.storageKey;
    var defer = o.defer || function (fn) { setTimeout(fn, 0); };
    var teams = {}; A.teams().forEach(function (t) { teams[t.id] = t; });
    var state = null, view = 'start', draft = { role: null, name: '' }, last = null, busy = false;

    function el(tag, text, cls) {
      var e = doc.createElement(tag);
      if (text != null) e.textContent = String(text);
      if (cls) e.className = cls;
      return e;
    }
    function add(parent, child) { parent.appendChild(child); return child; }
    function button(parent, label, act, fn, cls) {
      var b = add(parent, el('button', label, cls || 'btn'));
      b.setAttribute('type', 'button');
      b.setAttribute('data-act', act);
      b.addEventListener('click', function () { if (!busy) fn(); });
      return b;
    }
    function clear() { while (rootEl.firstChild) rootEl.removeChild(rootEl.firstChild); }
    function fmt(v, d) { return typeof v === 'number' && Number.isFinite(v) ? (d != null ? v.toFixed(d) : String(v)) : '-'; }
    function teamName(id) { return teams[id] ? teams[id].name : ''; }

    function persist() {
      if (!store || !state) return;
      try { store.setItem(key, F.save(state)); } catch (e) { /* 저장 실패해도 진행은 계속 */ }
    }
    function loadSaved() {
      if (!store) return null;
      try { var s = store.getItem(key); return s ? F.load(s) : null; } catch (e) { return null; }
    }

    function go(v) { view = v; render(); }

    // ---- 시작 ----
    function viewStart() {
      add(rootEl, el('h1', '선수 키우기'));
      add(rootEl, el('p', '열아홉 살 신인으로 시작해 한 시즌씩 성장합니다. 잘 성장하면 고유 기술을 얻을 수 있어요.', 'muted'));
      var label = add(rootEl, el('label', '선수 이름', 'field'));
      var input = add(label, el('input'));
      input.setAttribute('maxlength', String(F && F.NAME_MAX || 12));
      input.setAttribute('data-act', 'name');
      input.value = draft.name;
      input.addEventListener('input', function () { draft.name = input.value; });
      add(rootEl, el('p', '포지션을 고르세요', 'muted'));
      var row = add(rootEl, el('div', null, 'row'));
      button(row, '타자', 'role-B', function () { begin('B', input.value); });
      button(row, '투수', 'role-P', function () { begin('P', input.value); });
    }

    function begin(role, name) {
      state = F.newCareer({ role: role, name: name, seed: o.seed });
      go('type');
    }

    // ---- 성장 방향 고르기 ----
    function statList(parent, p) {
      var ul = add(parent, el('ul', null, 'stats'));
      Object.keys(p.stats).forEach(function (k) {
        var li = add(ul, el('li'));
        add(li, el('span', STAT[k] || k));
        add(li, el('b', k === 'velo' ? p.stats[k] + 'km/h' : p.stats[k]));
      });
    }
    function viewType() {
      var p = state.player;
      add(rootEl, el('h1', p.name));
      add(rootEl, el('p', teamName(p.teamId) + ' 입단 · ' + (p.role === 'B' ? '타자' : '투수') + ' · 종합 ' + F.ovr(state), 'muted'));
      statList(rootEl, p);
      add(rootEl, el('p', '성장 방향은 한 번 정하면 바꿀 수 없어요. 능력치에 맞는 방향을 추천해 드립니다.', 'muted'));
      var row = add(rootEl, el('div', null, 'row col'));
      T.types[p.role].forEach(function (t) {
        var rec = t.id === p.recommendedType;
        button(row, t.label + (rec ? ' (추천)' : ''), 'type-' + t.id, function () {
          F.chooseType(state, t.id); persist(); go('home');
        }, rec ? 'btn primary' : 'btn');
      });
    }

    // ---- 홈 ----
    function myRecord() {
      var me = state.player.teamId, rows = F.standings(state);
      for (var i = 0; i < rows.length; i++) if (rows[i].team === me) return rows[i];
      return null;
    }
    function viewHome() {
      var p = state.player, s = state.season, t = teams[p.teamId];
      var head = add(rootEl, el('div', null, 'head'));
      var dot = add(head, el('span', null, 'dot'));
      if (t) dot.style.background = t.color;
      add(head, el('h1', p.name));
      add(rootEl, el('p', teamName(p.teamId) + ' · ' + p.age + '세 · ' + (p.role === 'B' ? '타자' : '투수') + ' · 종합 ' + F.ovr(state), 'muted'));
      statList(rootEl, p);
      if (p.skills && p.skills.length) {
        var sk = add(rootEl, el('div', null, 'skills'));
        p.skills.forEach(function (id) {
          var chip = add(sk, el('span', A.skillLabel(id, p.name), 'chip'));
          chip.setAttribute('title', A.skillTooltip(id));
          add(sk, el('p', A.skillTooltip(id), 'muted small'));
        });
      }
      var st = add(rootEl, el('ul', null, 'status'));
      Object.keys(STATUS).forEach(function (k) {
        var li = add(st, el('li'));
        add(li, el('span', STATUS[k]));
        add(li, el('b', fmt(state.status[k])));
      });
      if (C.events.unavailable(state.status)) add(rootEl, el('p', state.status.suspend > 0 ? '출전 정지 중' : '부상으로 결장 중', 'warn'));
      var total = F.schedule(state).length, rec = myRecord();
      var phase = s.phase === 'regular' ? '정규시즌 ' + s.day + '/' + total + '일' : s.phase === 'post' ? '가을야구 진행 중' : '시즌 종료';
      add(rootEl, el('p', state.seasonNo + '번째 시즌 · ' + phase + (rec ? ' · 팀 ' + rec.w + '승 ' + rec.d + '무 ' + rec.l + '패 (' + rec.rank + '위)' : '') + ' · 내 출전 ' + s.starts + '경기', 'muted'));
      var row = add(rootEl, el('div', null, 'row'));
      if (s.phase === 'end') button(row, '시즌 결산', 'finish', finish, 'btn primary');
      else button(row, s.phase === 'post' ? '가을야구 진행' : '경기 진행', 'play', play, 'btn primary');
      button(row, '순위표', 'standings', function () { go('standings'); });
      button(row, '기록실', 'records', function () { go('records'); });
      var row2 = add(rootEl, el('div', null, 'row'));
      button(row2, '새로 시작', 'reset', function () { go('confirmReset'); }, 'btn ghost');
    }

    function viewConfirmReset() {
      add(rootEl, el('h1', '처음부터 다시 할까요?'));
      add(rootEl, el('p', '지금 선수와 기록실이 지워집니다.', 'muted'));
      var row = add(rootEl, el('div', null, 'row'));
      button(row, '지우고 새로 시작', 'reset-yes', function () {
        try { if (store) store.removeItem(key); } catch (e) { /* 무시 */ }
        state = null; draft = { role: null, name: '' }; go('start');
      }, 'btn danger');
      button(row, '돌아가기', 'reset-no', function () { go('home'); });
    }

    // 경기 진행: 한 번에 며칠씩 돌리고 화면을 쉬게 한다
    function play() {
      busy = true;
      var guard = 0;
      (function tick() {
        var r;
        try { r = F.step(state, 10); } catch (e) { busy = false; last = { error: String(e && e.message || e) }; go('error'); return; }
        persist();
        if (r.kind === 'event') { busy = false; go('event'); return; }
        if (state.season.phase === 'end' || r.kind === 'seasonEnd') { busy = false; go('home'); return; }
        if (++guard > 60) { busy = false; go('home'); return; }
        if (rootEl.setAttribute) rootEl.setAttribute('data-progress', String(state.season.day));
        defer(tick);
      })();
    }

    // ---- 이벤트 카드 ----
    function evText(s) { return String(s || '').split('{team}').join(teamName(state.player.teamId)); }
    function viewEvent() {
      var pend = state.season.pending, ev = pend && F.eventById(pend.id);
      if (!ev) { go('home'); return; }
      var card = add(rootEl, el('div', null, 'card'));
      add(card, el('p', STAGE[pend.phase] || '', 'muted small'));
      add(card, el('h2', ev.title));
      add(card, el('p', evText(ev.text)));
      var label = ev.kind === 'play' ? (state.player.role === 'B' ? '타석에 들어선다' : '마운드에 오른다') : '확인';
      button(card, label, 'event-go', function () {
        busy = true;
        F.resolvePending(state).then(function (r) {
          busy = false; last = r; persist(); go('eventResult');
        }, function (e) { busy = false; last = { error: String(e && e.message || e) }; go('error'); });
      }, 'btn primary');
    }
    function logLines(log) {
      var out = [];
      Object.keys(LOG).forEach(function (k) { if (log && typeof log[k] === 'number' && log[k]) out.push(LOG[k] + ' ' + (log[k] > 0 ? '+' : '') + log[k]); });
      if (log && log.injury) out.push('부상 ' + log.injury.games + '경기 결장');
      if (log && log.suspend) out.push('출전 정지 ' + log.suspend + '경기');
      return out;
    }
    function viewEventResult() {
      var r = last || {}, ev = r.event;
      var card = add(rootEl, el('div', null, 'card'));
      add(card, el('h2', ev ? ev.title : '이벤트'));
      if (r.outcome) add(card, el('p', '결과: ' + (OUTCOME[r.outcome] || r.outcome), 'big'));
      var lines = logLines(r.log);
      var ul = add(card, el('ul', null, 'log'));
      (lines.length ? lines : ['변화 없음']).forEach(function (x) { add(ul, el('li', x)); });
      button(card, '계속', 'event-next', function () { go('home'); }, 'btn primary');
    }

    // ---- 시즌 결산 ----
    function finish() {
      var p0 = state.player;
      var res = F.finishSeason(state);
      last = { res: res, name: p0.name, before: p0 };
      persist();
      go('seasonEnd');
    }
    function viewSeasonEnd() {
      var r = last && last.res, row = r && r.row;
      if (!row) { go('home'); return; }
      add(rootEl, el('h1', row.season + '번째 시즌 결산'));
      if (row.award) add(rootEl, el('p', '팀 ' + row.award + '!', 'big'));
      var cols = C.records.columns(row.role).slice(3);
      var ul = add(rootEl, el('ul', null, 'stats'));
      cols.forEach(function (k) { var li = add(ul, el('li')); add(li, el('span', COL[k] || k)); add(li, el('b', fmt(row[k]))); });
      var grow = Object.keys(r.applied || {}).filter(function (k) { return r.applied[k]; }).map(function (k) { return (STAT[k] || k) + ' ' + (r.applied[k] > 0 ? '+' : '') + r.applied[k]; });
      add(rootEl, el('p', '성장: ' + (grow.length ? grow.join(', ') : '변화 없음'), 'muted'));
      if (r.granted) {
        var card = add(rootEl, el('div', null, 'card notice'));
        add(card, el('p', '고유 기술 획득', 'muted small'));
        add(card, el('h2', A.skillLabel(r.granted, last.name)));
        add(card, el('p', A.skillTooltip(r.granted)));
      }
      var row2 = add(rootEl, el('div', null, 'row'));
      button(row2, '다음 시즌', 'next-season', function () { go('home'); }, 'btn primary');
      button(row2, '기록실', 'records', function () { go('records'); });
    }

    // ---- 순위표 ----
    function table(parent, headers, rows, mark) {
      var tb = add(parent, el('table'));
      var tr = add(add(tb, el('thead')), el('tr'));
      headers.forEach(function (h) { add(tr, el('th', h)); });
      var body = add(tb, el('tbody'));
      rows.forEach(function (r, i) {
        var line = add(body, el('tr', null, mark && mark(i) ? 'me' : ''));
        r.forEach(function (c) { add(line, el('td', c)); });
      });
      return tb;
    }
    function viewStandings() {
      add(rootEl, el('h1', state.seasonNo + '번째 시즌 순위표'));
      var rows = F.standings(state), me = state.player.teamId;
      table(rootEl, ['순위', '구단', '경기', '승', '무', '패', '승률', '게임차'], rows.map(function (r) {
        return [r.rank, teamName(r.team), r.g, r.w, r.d, r.l, fmt(r.pct, 3), r.gb ? fmt(r.gb, 1) : '-'];
      }), function (i) { return rows[i].team === me; });
      var s = state.season;
      if (s.ps) {
        add(rootEl, el('h2', '가을야구'));
        s.ps.series.forEach(function (x) {
          if (x.lo == null) return;
          var hi = s.ps.seeds[x.hi], lo = s.ps.seeds[x.lo];
          add(rootEl, el('p', STAGE[x.k] + ': ' + teamName(hi) + ' ' + x.w[0] + ' : ' + x.w[1] + ' ' + teamName(lo) + (x.done ? ' (끝)' : ''), 'muted'));
        });
      }
      if (s.champ) add(rootEl, el('p', '우승: ' + teamName(s.champ), 'big'));
      button(rootEl, '돌아가기', 'back', function () { go('home'); });
    }

    // ---- 기록실 ----
    function viewRecords() {
      add(rootEl, el('h1', state.player.name + ' 기록실'));
      var role = state.player.role, cols = C.records.columns(role);
      if (!state.records.length) add(rootEl, el('p', '아직 끝난 시즌이 없어요. 시즌을 마치면 한 줄씩 쌓입니다.', 'muted'));
      else {
        var wrap = add(rootEl, el('div', null, 'scroll'));
        var tb = table(wrap, cols.map(function (k) { return COL[k] || k; }).concat(['비고']), state.records.map(function (r) {
          return cols.map(function (k) { return fmt(r[k]); }).concat([r.award || '']);
        }));
        tb.setAttribute('data-act', 'records-table');
      }
      button(rootEl, '돌아가기', 'back', function () { go('home'); });
    }

    function viewError() {
      add(rootEl, el('h1', '문제가 생겼어요'));
      add(rootEl, el('p', last && last.error ? last.error : '알 수 없는 오류', 'muted'));
      button(rootEl, '홈으로', 'back', function () { go(state ? 'home' : 'start'); });
    }

    var VIEWS = {
      start: viewStart, type: viewType, home: viewHome, confirmReset: viewConfirmReset, event: viewEvent,
      eventResult: viewEventResult, seasonEnd: viewSeasonEnd, standings: viewStandings, records: viewRecords, error: viewError
    };
    function render() {
      clear();
      if (state && state.season && state.season.pending && view === 'home') view = 'event';
      (VIEWS[view] || viewStart)();
      add(rootEl, el('p', 'v' + (o.version || ''), 'ver'));
      if (rootEl.setAttribute) rootEl.setAttribute('data-view', view);
    }

    state = loadSaved();
    if (state) view = state.player.typeFixed ? 'home' : 'type';
    render();
    return { render: render, state: function () { return state; }, view: function () { return view; } };
  }

  return { mount: mount };
});
