/* 선수 키우기 화면 (가명판).
   화면: 시작 → 선수 만들기(포지션·희망 보직·도트 외모·등번호) → 성장 방향 → 고교 1~3학년 → 드래프트 → 프로 홈·이벤트·시즌 결산·기록실·순위표
   - 구단·선수 이름은 어댑터에서만 받는다. 기술 이름은 없고 '[선수명] 고유 기술' + 툴팁만 보인다.
   - 화면 글자는 모두 textContent로 넣는다(innerHTML 쓰지 않음).
   - 저장: localStorage(어댑터 storageKey). 읽을 때 flow.load가 모양·범위를 확인한다.
   CareerUI.app.mount(root, { core, adapter, tuning, events, flow, art?, play?, now?, raf?, storage?, defer?, version?, seed? }) */
if (typeof module === 'object' && module.exports && !globalThis.N9CareerStat) require('../core/stat-profile.js');
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CareerUI = root.CareerUI || {}; root.CareerUI.app = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  var STAT = { contact: '컨택', power: '파워', speed: '주력', control: '제구', stuff: '구위', velo: '구속' };
  var STATUS = { fame: '인기', clubTrust: '구단 신뢰', managerTrust: '감독 신뢰', opinion: '여론' };
  var STAGE = { hs: '고교 시즌', regular: '정규시즌', WC: '와일드카드', SPO: '준플레이오프', PO: '플레이오프', KS: '한국시리즈', abroad: '해외 리그',
    WCS: '와일드카드 시리즈', DS: '디비전 시리즈', LCS: '리그 챔피언십 시리즈', WS: '월드시리즈', CS1: '클라이맥스 시리즈 1스테이지', CS2: '클라이맥스 시리즈 2스테이지', JS: '일본시리즈' };
  var ROLE = { B: '타자', P: '투수', TW: '투타 겸업' };
  var THROW_L = [{ id: 'R', label: '우투' }, { id: 'L', label: '좌투' }];
  var BAT_L = [{ id: 'R', label: '우타' }, { id: 'L', label: '좌타' }, { id: 'S', label: '양타' }];
  var ARM_L = [{ id: 'over', label: '오버핸드' }, { id: 'three', label: '스리쿼터' }, { id: 'side', label: '사이드암' }, { id: 'under', label: '언더핸드' }];
  var OUTCOME = {
    runner_out: '주자 아웃으로 이닝 종료 · 타석 미기록', runner_walkoff: '주자 득점으로 경기 종료 · 타석 미기록',
    walkoff_hr: '끝내기 홈런', walkoff_hit: '끝내기 안타', hr: '홈런', xbh: '적시 2·3루타', hit_rbi: '적시타', hit: '안타', walk: '볼넷', out: '범타', gidp: '병살타', sac: '희생타', none: '실책 출루(변화 없음)', sub: '교체되어 물러남(변화 없음)',
    steal_safe:'2루 도루 성공', steal_out:'주루 아웃', runner_advance:'도루 기록 없이 진루', runner_hold:'1루 유지',
    cycle_complete:'사이클링 히트 달성', cycle_missed:'사이클링 히트 미달성',
    defense_success:'수비 성공', defense_partial:'아웃 하나 확보', defense_fail:'수비 실패', defense_hold:'직접 플레이 건너뜀',
    escape: '무실점으로 막았다', one_run: '1점만 내줬다', run: '여러 점을 내줬다', grand_slam: '만루 홈런을 맞았다',
    save: '세이브 성공', blown: '동점·역전 허용',
    perfect: '퍼펙트게임 달성', nohit: '노히트노런 달성', sho: '완봉승', cg: '완투승', pulled: '9회 도중 교체'
  };
  var LOG = { fame: '인기', clubTrust: '구단 신뢰', managerTrust: '감독 신뢰', opinion: '여론', chance: '출전 기회' };
  var LOOK = [['skin', '피부색'], ['hair', '머리 모양'], ['hairColor', '머리색'], ['beard', '수염'], ['eyes', '눈']];

  function mount(rootEl, o) {
    var C = o.core, A = o.adapter, T = o.tuning, F = o.flow, doc = rootEl.ownerDocument || o.document;
    var ART = o.art || (root.CareerUI && root.CareerUI.art) || null;
    var PLAY = o.play || (root.CareerUI && root.CareerUI.play) || null;
    var TRI = o.traits && typeof o.traits.icon === 'function' ? o.traits.icon : null;   // 본게임 특성 아이콘(실명판)
    var SAVE_POP = !!o.savePrompt, asked = null;   // 은퇴 직후 커리어 저장 여부를 팝업으로 묻기(실명판)
    var store = o.storage || null, key = A.storageKey;
    var defer = o.defer || function (fn) { setTimeout(fn, 0); };
    var teams = {}; (typeof F.allTeams === 'function' ? F.allTeams() : A.teams()).forEach(function (t) { teams[t.id] = t; });   // v10 실명판은 해외 구단까지
    var baselineTeams = Object.assign({}, teams), displayedYear = null, displayedState = null;
    var V10 = o.v10 === true;   // v10 실명판: 국내 복귀·트레이드 요청·해외 출발 버튼
    var ask = null;   // 확인을 기다리는 버튼(return | trade)
    // 고유 폼 목록(실명판만): [{ sc, key, label, type: 'p'|'b', arm? }]. 없으면 커스터마이징 버튼을 숨긴다.
    var FORMS = typeof o.forms === 'function' ? o.forms : null;
    function formList(type) {
      var L = []; try { L = FORMS ? FORMS() : []; } catch (e) { L = []; }
      return (Array.isArray(L) ? L : []).filter(function (x) { return x && x.type === type && C.create.cleanFormRef(x); }).slice(0, 60);
    }
    var deleteSelection = null, hallSel = null;   // hallSel: 명예의 전당에서 크게 본 카드(cid 또는 'i'+순번)
    function inHall(x) { return !!(C.legacy && typeof C.legacy.inHall === 'function' && C.legacy.inHall(x, T)); }
    var back = 'home', state = null, view = 'start', make = null, pick = { B: null, P: null }, last = null, busy = false, numberInput = '', live = null;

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
    // 같은 화면을 다시 그릴 때 보고 있던 위치를 유지한다.
    function renderInPlace(){var host=newsScroller(),top=host?host.scrollTop:0;render();if(host&&top)host.scrollTop=top;}
    function clear() { while (rootEl.firstChild) rootEl.removeChild(rootEl.firstChild); }
    function fmt(v, d) { return typeof v === 'number' && Number.isFinite(v) ? (d != null ? v.toFixed(d) : String(v)) : '-'; }
    function cell(k, v) { return C.records.format(k, v); }
    function won(m) { return C.salary.wonText(m); }
    // 내 자산 합계(만원): 현금(사용 가능) + 주식·부동산 평가액.
    function assetSum() {
      var w = C.perks.wallet(state), v = 0;
      try { if (C.stocks && C.stocks.ready()) v = C.stocks.summary(state).value || 0; } catch (e) { v = 0; }
      return { cash: w.balance, stock: Math.floor(v / 10000), property:w.property, total: Math.floor((w.cashWon + v) / 10000)+w.property };
    }
    function offerBreakdown(x) {
      var s=C.salary.breakdown(x);
      if(x.inc) s+=' · 매 시즌 '+C.salary.bonusTerms(x,state.player.role,state.player.prole).map(function(t){return C.salary.targetLabel(t)+' '+won(t.amount);}).join(' / ');
      return s;
    }
    function incentiveProgress(parent,p) {
      var l=C.salary.targetsFor(p.contract,state.seasonNo), ledger=state.contractBonusReceipts||{};
      if(!l.length)return;
      var line=add(parent,el('div',null,'small muted'));
      l.forEach(function(t){add(line,el('p',C.salary.targetLabel(t)+' · '+won(t.amount)+' · '+(ledger['I'+state.seasonNo+'-'+t.metric]?'지급 완료':'미지급'),'small'));});
    }
    function contractNote(p) {
      var c = p.contract;
      if (!c) return '';
      if (c.kind === 'fa') return (c.ext ? ' · 비FA 다년 ' : ' · FA ') + c.years + '년 계약 ' + (state.seasonNo - c.start + 1) + '년차';
      if (c.kind === 'abroad') return ' · 해외 계약' + (c.years > 1 ? ' ' + c.years + '년 ' + (state.seasonNo - c.start + 1) + '년차' : '') + (c.optOut ? ' (옵트아웃)' : '');
      if (c.kind === 'rookie') return ' · 신인 계약';
      return '';
    }
    // 연봉 협상 카드: 매년(구단 제시액·내 요구액) 또는 FA(기간 세 가지). 고르면 바로 계약.
    var DEAL_TEXT = {
      accept: '구단 제시액에 도장을 찍었다.', up: '버틴 끝에 구단이 한발 물러섰다. 중간 금액에 합의.', same: '구단은 끝내 제시액을 고수했다. 그대로 사인.',
      bad: '협상이 길어지며 서로 감정이 상했다. 결국 제시액에 사인.', win: '연봉조정위원회가 내 손을 들어 줬다!', lose: '연봉조정에서 구단 안이 받아들여졌다.'
    };
    function dealCard(parent) {
      var o = state.offer;
      if (!o) {
        var d = state.deal;
        if (d && d.season === state.seasonNo) {
          var c0 = add(parent, el('div', null, 'card deal'));
          c0.setAttribute('data-act', 'deal-done');
          if (d.kind === 'abroad' || d.kind === 'market' || d.kind === 'return' || d.kind === 'trade') { doneMove(c0, d); return; }
          add(c0, el('p', d.kind === 'fa' ? (d.ext ? '비FA 다년계약' : d.ret ? '국내 복귀 계약' : d.moved ? 'FA 이적 계약' : 'FA 계약') + (d.reneg ? ' · 재협상' : '') : '연봉 협상', 'muted small'));
          add(c0, el('h3', d.kind === 'fa' ? teamName(d.team) + ' ' + d.years + '년 총액 ' + won(d.total) + ' (' + offerBreakdown(d) + ')' : '다음 시즌 연봉 ' + won(d.salary)));
          if (d.kind !== 'fa') add(c0, el('p', DEAL_TEXT[d.result] || '', 'small'));
        }
        return;
      }
      var card = add(parent, el('div', null, 'card deal'));
      card.setAttribute('data-act', 'deal-card');
      if (ART && ART.scene) add(card, ART.scene(doc, 'contract', state.player.look, T, { teamId:curTeam(), color: teams[curTeam()] ? teams[curTeam()].color : null }));
      var pickDeal = function (choice) {
        if (busy || state.offer!==o) return;
        try { var r = F.negotiate(state, choice); r.season = state.seasonNo; state.deal = r; persist(); } catch (e) { fail(e); return; }
        render();
      };
      var row = add(card, el('div', null, 'row'));
      if (o.kind === 'abroad' || o.kind === 'market') { moveOffers(card, o, pickDeal); return; }
      if (o.kind === 'fa') {
        if (o.options[0] && o.options[0].team) {   // v10 FA 시장: 원소속팀 포함 3~4개 구단 제안
          var TAG = { low: '헐값', fair: '적정가', over: '오버페이' };
          add(card, el('h3', 'FA 시장 · 구단 제안 ' + o.options.length + '개 중 하나를 고르세요'));
          add(card, el('p', '계약기간이 끝나는 시즌에 다시 FA 자격을 얻어요. 고르지 않고 진행하면 원소속팀과 계약해요.', 'muted small'));
          var col = add(card, el('div', null, 'fa-offers'));
          o.options.forEach(function (x) {
            var line = add(col, el('div', null, 'row fa-offer fa-' + x.tag));
            line.setAttribute('data-deal', x.id);
            add(line, el('p', (x.home ? '원소속팀 ' : '') + teamName(x.team) + ' · ' + x.years + '년 총액 ' + won(x.total) + ' (' + offerBreakdown(x) + ') · ' + (x.reneg ? '재협상' : TAG[x.tag] || ''), 'small'));
            button(line, x.home ? '잔류' : '이적', 'deal-fa-' + x.id, function () { pickDeal(x.id); }, x.home ? 'btn primary' : 'btn');
            if (x.home && !o.reneg && F.renegotiate) button(line, '재협상', 'deal-reneg', function () {   // 원소속팀과 한 번만(사용자 요청 12-18)
              if (busy || state.offer !== o) return;
              try { F.renegotiate(state); persist(); } catch (e) { fail(e); return; }
              render();
            }, 'btn');
          });
          var RG = { small: '소폭 올려 다시 제시했어요', match: '다른 구단 최고 제안에 맞춰 왔어요', beat: '다른 구단 최고 제안보다 더 얹어 왔어요' };
          if (o.reneg) add(card, el('p', '재협상: 원소속팀이 ' + (RG[o.reneg.kind] || RG.small) + ' (' + won(o.reneg.before) + ' → ' + won(o.reneg.after) + ').', 'small')).setAttribute('data-act', 'reneg-result');
          else add(card, el('p', '재협상은 원소속팀과 한 번만 할 수 있어요. 시장가를 보고 총액을 올려 주는데, 얼마나 올릴지는 그때그때 달라요.', 'muted small'));
          return;
        }
        add(card, el('h3', (o.moved ? teamName(o.team) + ' 이적 FA 계약' : teamName(o.team) + ' 잔류 FA 계약') + ' · 기간을 고르세요'));
        add(card, el('p', '계약기간이 끝나는 시즌에 다시 FA 자격을 얻어요.', 'muted small'));
        var NAME = { short: '단기', std: '표준', long: '장기' };
        o.options.forEach(function (x) {
          var line = add(card, el('p', NAME[x.id] + ' ' + x.years + '년 · 총액 ' + won(x.total) + ' (' + offerBreakdown(x) + ')', 'small'));
          line.setAttribute('data-deal', x.id);
          button(row, NAME[x.id] + ' ' + x.years + '년', 'deal-fa-' + x.id, function () { pickDeal(x.id); }, x.id === 'std' ? 'btn primary' : 'btn');
        });
      } else {
        add(card, el('h3', '연봉 협상'));
        add(card, el('p', '올해 연봉 ' + won(o.prev) + ' → 구단 제시 ' + won(o.club) + ' · 내 요구 ' + won(o.ask), 'small'));
        button(row, '도장 찍는다', 'deal-accept', function () { pickDeal('accept'); }, 'btn primary');
        if (o.ask > o.club) button(row, '더 달라고 버틴다', 'deal-hold', function () { pickDeal('hold'); });
        if (o.ask > o.club && o.arb) button(row, '연봉조정 신청', 'deal-arb', function () { pickDeal('arb'); });
        if (o.ask > o.club) add(card, el('p', '버티면 중간 금액을 받을 수도, 구단 신뢰를 잃을 수도 있어요.' + (o.arb ? ' 연봉조정은 이기면 요구액, 지면 제시액이에요.' : ' 연봉조정은 3시즌을 채우면 신청할 수 있어요.'), 'muted small'));
      }
    }
    // v10 해외 제안(진출·만료 뒤 시장) 카드
    function lgName(lg) { return lg === 'kbo' ? '국내' : leagueLabel(lg); }
    function offerLine(x) { return (x.home ? '원소속팀 ' : '') + teamName(x.team) + ' · ' + x.years + '년 총액 ' + won(x.total) + ' (' + offerBreakdown(x) + ')' + (x.optOut ? ' · 옵트아웃' : ''); }
    function moveOffers(card, o, pickDeal) {
      var opts = o.options || [];
      if (o.kind === 'abroad') {
        add(card, el('h3', leagueLabel(o.league) + (o.rookie ? '에서 출발 · ' : ' 진출 · ') + (opts.length ? '구단 제안 ' + opts.length + '개' : '제안한 구단이 없어요')));
        add(card, el('p', opts.length ? '하나를 골라 계약하면 그 팀에서 시즌을 치르고 가을야구까지 갑니다. 옵트아웃이 없는 계약은 중간에 돌아오면 위약금이 있어요(추정).' : '이번에는 국내 구단에 남습니다.', 'muted small'));
      } else {
        add(card, el('h3', '해외 계약 만료 · 한·미·일 구단 제안 ' + opts.length + '개'));
        add(card, el('p', '하나를 골라 주세요. 국내 구단을 고르면 국내로 돌아갑니다.', 'muted small'));
      }
      var col = add(card, el('div', null, 'fa-offers'));
      opts.forEach(function (x) {
        var line = add(col, el('div', null, 'row fa-offer'));
        line.setAttribute('data-deal', x.id);
        add(line, el('p', (o.kind === 'market' ? '[' + lgName(x.lg) + '] ' : '') + offerLine(x), 'small'));
        button(line, '계약', 'deal-move-' + x.id, function () { pickDeal(x.id); }, 'btn');
      });
      if (o.kind === 'abroad' && !opts.length) {
        var r2 = add(card, el('div', null, 'row'));
        button(r2, '계속', 'deal-stay', function () { pickDeal('stay'); }, 'btn primary');
      }
    }
    function doneMove(c0, d) {
      if (d.kind === 'return') {
        add(c0, el('p', '국내 복귀', 'muted small'));
        add(c0, el('h3', teamName(d.team) + '(으)로 돌아왔다'));
        add(c0, el('p', d.penalty ? '남은 계약 ' + d.left + '시즌 위약금 ' + won(d.penalty) + '을 물었다.' : '위약금 없이 돌아왔다.', 'small'));
      } else if (d.kind === 'trade') {
        add(c0, el('p', '트레이드 요청', 'muted small'));
        add(c0, el('h3', d.ok ? '트레이드 성사: ' + teamName(d.team) + '(으)로 이적' : '구단이 트레이드 요청을 받아들이지 않았다'));
        if (!d.ok) add(c0, el('p', '구단·감독 신뢰가 조금 떨어졌다.', 'small'));
      } else if (d.result === 'stay') {
        add(c0, el('p', '해외 제안', 'muted small'));
        add(c0, el('h3', teamName(d.team) + '에 남았다'));
      } else {
        add(c0, el('p', d.lg === 'kbo' ? '국내 복귀 계약' : lgName(d.lg) + ' 계약', 'muted small'));
        add(c0, el('h3', teamName(d.team) + ' ' + d.years + '년 총액 ' + won(d.total) + ' (' + offerBreakdown(d) + ')' + (d.optOut ? ' · 옵트아웃' : '')));
      }
    }
    // v10 시즌 전: 국내 복귀(위약금 미리 보기)·트레이드 요청. 한 번 누르면 확인을 묻는다.
    function moveRow(parent) {
      if (!V10 || state.offer) return;
      var rp = typeof F.returnPreview === 'function' ? F.returnPreview(state) : null;
      var tp = typeof F.tradePreview === 'function' ? F.tradePreview(state) : null;
      if (!rp && !tp) { ask = null; return; }
      var box = add(parent, el('div', null, 'card'));
      box.setAttribute('data-act', 'move-row');
      if (ask === 'return' && rp) {
        add(box, el('p', rp.penalty ? '옵트아웃이 없고 계약이 ' + rp.left + '시즌 남아 위약금 ' + won(rp.penalty) + '을 물어요(추정). 그래도 ' + teamName(rp.home) + '(으)로 돌아갈까요?' : teamName(rp.home) + '(으)로 돌아갈까요? 위약금은 없어요.', 'small'));
        var ra = add(box, el('div', null, 'row'));
        button(ra, '돌아간다', 'return-yes', function () { ask = null; try { F.returnHome(state); if (state.deal) state.deal.season = state.seasonNo; persist(); } catch (e) { fail(e); return; } render(); }, 'btn primary');
        button(ra, '그만두기', 'return-no', function () { ask = null; render(); }, 'btn ghost');
        return;
      }
      if (ask === 'trade' && tp) {
        add(box, el('p', '구단에 트레이드를 요청할까요? 받아들여질 확률은 약 ' + Math.round(tp.chance * 100) + '%예요(추정). 거절되면 구단·감독 신뢰가 떨어져요. 한 시즌에 한 번만 할 수 있어요.', 'small'));
        var rt = add(box, el('div', null, 'row'));
        button(rt, '요청한다', 'trade-yes', function () { ask = null; try { F.tradeRequest(state); if (state.deal) state.deal.season = state.seasonNo; persist(); } catch (e) { fail(e); return; } render(); }, 'btn primary');
        button(rt, '그만두기', 'trade-no', function () { ask = null; render(); }, 'btn ghost');
        return;
      }
      ask = null;
      var r = add(box, el('div', null, 'row'));
      if (rp) button(r, '국내 복귀', 'return-home', function () { ask = 'return'; render(); });
      if (tp) button(r, '트레이드 요청', 'trade-ask', function () { ask = 'trade'; render(); });
      if (rp) add(box, el('p', rp.penalty ? '계약이 ' + rp.left + '시즌 남아 복귀하면 위약금 ' + won(rp.penalty) + '(추정)' : '지금 복귀하면 위약금 없음', 'muted small'));
    }
    // 연도별 연봉 표(기록실·커리어 결산)
    function salaryTable(parent, rows, act) {
      var list = rows.filter(function (r) { return typeof r.salary === 'number'; });
      if (!list.length) return null;
      var tb = add(parent, el('table', null, 'records salary'));
      tb.setAttribute('data-act', act);
      var tr = add(add(tb, el('thead')), el('tr'));
      ['시즌', '나이', '소속', '연봉', '계약'].forEach(function (h) { add(tr, el('th', h)); });
      var body = add(tb, el('tbody')), sum = 0;
      list.forEach(function (r) {
        sum += r.salary;
        var line = add(body, el('tr'));
        [r.year || r.season, r.age, rowTeam(r), won(r.salary), C.salary.contractLabel(r.contract)].forEach(function (c) { add(line, el('td', c)); });
      });
      add(parent, el('p', '통산 연봉 ' + won(sum), 'small'));
      return tb;
    }
    function teamName(id) { return teams[id] ? teams[id].name : ''; }
    function calendarYear() { return state && typeof F.yearOf === 'function' ? F.yearOf(state) : null; }
    function seasonCaption(no, year) { return year != null ? year + '시즌' : no + '번째 시즌'; }
    function calendarStatus() {
      var year = calendarYear();
      if (year == null) return '';
      if (F.leagueOf(state) !== 'kbo' || state.season && state.season.abroad) return '해외 로스터 · 기존 명단 사용';
      return year >= 2027 ? '가상 시즌' : '해당 연도 본게임 명단';
    }
    function syncTeamLabels() {
      var year = calendarYear();
      if (year === displayedYear && state === displayedState) return;
      displayedYear = year; displayedState = state;
      teams = Object.assign({}, baselineTeams);
      if (year != null && typeof F.allTeams === 'function') F.allTeams(state).forEach(function (t) { teams[t.id] = t; });
    }
    function labelOf(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i].label; return id || ''; }
    function posLabel(id) { return labelOf(T.positions, id); }
    function roleLabel(id) { return labelOf(T.pitchRoles, id); }
    function pitchLabel(id) { return labelOf(T.pitches.list, id); }

    const nineHonors = globalThis.NineHonors?.session();
    function persist() {
      if (!store || !state) return;
      try { store.setItem(key, F.save(state)); nineHonors?.career(state); } catch (e) { /* 저장 실패해도 진행은 계속 */ }
    }
    function loadSaved() {
      if (!store) return null;
      try { var s = store.getItem(key); return s ? F.load(s) : null; } catch (e) { return null; }
    }
    // 역대 선수 목록(커리어와 따로 저장). 읽을 때마다 항목을 검증한다.
    var LKEY = key + ':legends', teamIdList = A.teams().map(function (t) { return t.id; });
    function loadLegends() {
      if (!store) return [];
      try { return C.legacy.parseList(store.getItem(LKEY), T, teamIdList); } catch (e) { return []; }
    }
    function saveLegends(list) {
      if (!store) return false;
      try { store.setItem(LKEY, C.legacy.serializeList(list, T)); return true; } catch (e) { return false; }
    }
    // 역대 선수 시즌별 기록: 선수마다 따로(LKEY:rec:cid). 읽을 때 flow가 줄마다 다시 검사한다.
    function recKey(cid) { return LKEY + ':rec:' + cid; }
    function saveLegendRows(cid, role, records) {
      if (!store || !cid) return false;
      try { store.setItem(recKey(cid), C.save.serialize({ v: 2, role: role, rows: (records || []).slice(-T.records.maxSeasons) }, T)); return true; } catch (e) { return false; }
    }
    function loadLegendRows(L) {
      if (!store || !L || !L.cid || typeof F.cleanRows !== 'function') return null;
      try {
        var r = C.save.parse(store.getItem(recKey(L.cid)) || '', T);
        if (!r.ok || !r.value || !Array.isArray(r.value.rows)) return null;
        var rows = F.cleanRows(r.value.rows, L.role);
        return rows.length ? rows : null;
      } catch (e) { return null; }
    }
    function hasLegendRows(L) { try { return !!(store && L && L.cid && store.getItem(recKey(L.cid))); } catch (e) { return false; } }
    // 역대 선수 시즌별 개인 순위표(다른 선수 기록 포함): 선수마다 따로(LKEY:rank:cid). 커서 최근 maxRankBooks명까지만 두고,
    // 저장 공간이 모자라면 오래된 선수의 순위표부터 비운다. 커리어·시즌별 기록 저장에는 영향을 주지 않는다.
    var RANKS = !!(C.playerHistory && typeof C.playerHistory.archive === 'function' && typeof o.playerHistoryNames === 'function');
    function rankKey(cid) { return LKEY + ':rank:' + cid; }
    function rankNames(st) {
      var sig = st.cid + '|' + (st.records || []).length;
      if (!namesCache || namesCache.sig !== sig) namesCache = { sig: sig, names: o.playerHistoryNames(st) };
      return namesCache.names;
    }
    var namesCache = null;
    function rankBook(st) { try { return RANKS && Array.isArray(st.rankHistory) && st.rankHistory.length ? C.playerHistory.archive(st.rankHistory, rankNames(st)) : null; } catch (e) { return null; }
    }
    function hasLegendRanks(L) { try { return !!(RANKS && store && L && L.cid && store.getItem(rankKey(L.cid))); } catch (e) { return false; } }
    function saveLegendRanks(cid, st) {
      if (!RANKS || !store || !cid) return true;
      if (!Array.isArray(st.rankHistory) || !st.rankHistory.length) return true;   // 남길 순위표가 없는 커리어
      var book = followBook(st), str;
      try { str = book && C.save.serialize(book, T); } catch (e) { str = null; }
      if (!str) return false;
      var olds = [];
      try { olds = loadLegends().map(function (x) { return x.cid; }).filter(function (c) { return c && c !== cid && store.getItem(rankKey(c)); }); } catch (e) { return false; }
      try { while (olds.length >= T.legacy.maxRankBooks) store.removeItem(rankKey(olds.shift())); } catch (e) { return false; }
      for (;;) {
        try { store.setItem(rankKey(cid), str); return true; }
        catch (e) { if (!olds.length) return false; try { store.removeItem(rankKey(olds.shift())); } catch (e2) { return false; } }
      }
    }
    function loadLegendRanks(L) {
      if (!hasLegendRanks(L)) return null;
      try { var r = C.save.parse(store.getItem(rankKey(L.cid)) || '', T); return r.ok ? C.playerHistory.openArchive(r.value) : null; } catch (e) { return null; }
    }
    // 기록실·시즌 상세가 보는 대상: 지금 선수 또는 고른 역대 선수
    var legendSel = null, bookCache = null, bookSel = null;   // bookSel: 보고 있는 지난 시즌 순위표 { src, no, summary }
    // 지금 보는 선수의 지난 시즌 순위표 묶음. 진행 중인 선수는 세이브에 있는 기록으로 그때그때 만든다.
    function rankSeasons() {
      if (!RANKS) return [];
      if (legendSel) return legendSel.book ? legendSel.book.seasons : [];
      return (state && Array.isArray(state.rankHistory) ? state.rankHistory : []).map(function (p) { return p[0]; });
    }
    function openBook() {
      if (legendSel) return legendSel.book;
      if (!state) return null;
      if (!bookCache || bookCache.of !== state.rankHistory) bookCache = { of: state.rankHistory, book: C.playerHistory.openArchive(rankBook(state)) };
      return bookCache.book;
    }
    function selectLegend(L, rows, from) { legendSel = { name: L.name, role: L.role, records: rows, from: from, book: loadLegendRanks(L) }; }
    // ---- 관심 선수(★) ---- 뉴스 탭과 같은 목록(state.newsPrefs.players)을 쓴다. 최대 40명.
    function followPrefs() { return C.news.clean(state && state.newsPrefs); }
    function followIds(historyId) { return historyId == null ? [] : [historyId].concat(rankNames(state).keys(historyId)); }
    // 순위표 줄의 선수 번호들. 시즌 중 국내 순위표는 본게임 번호를 그대로, 저장한 지난 시즌은 순위 기록의 번호를 쓴다.
    function rowIds(r) {
      if (bookView()) return followIds(r.historyId);
      if ((previousLeaderView() ? (leaderSummary() || {}).league : F.leagueOf(state)) === 'kbo') return [r.id];
      return [previousLeaderView() ? r.historyId : o.playerHistoryIdentity(state, r.id, r.side || leaderSide)];
    }
    var FOLLOW = !!(RANKS && C.news);
    function canFollow() { return FOLLOW && !!state && !legendSel; }
    function followed(ids, prefs) { return prefs.players.some(function (x) { return ids.indexOf(x[0]) >= 0; }); }
    function toggleFollow(ids, name) {
      var prefs = followPrefs(), on = followed(ids, prefs);
      if (!on && prefs.players.length >= 40) return false;
      prefs.players = on ? prefs.players.filter(function (x) { return ids.indexOf(x[0]) < 0; }) : prefs.players.concat([[ids[ids.length - 1], name]]);
      state.newsPrefs = C.news.clean(prefs); persist();
      if (state.stage === 'retired' && state.saved && state.cid) saveLegendRanks(state.cid, state);   // 저장한 뒤 바꾼 별표도 반영
      return true;
    }
    function starButton(parent, ids, name, act, long) {
      var prefs = followPrefs(), on = followed(ids, prefs);
      var b = button(parent, (on ? '★' : '☆') + (long ? on ? ' 관심 선수' : ' 관심 선수로 등록' : ''), act, function () {
        var wrap = rootEl.querySelector('.career-leader-scroll'), left = wrap && wrap.scrollLeft, host = doc.getElementById && doc.getElementById('careerHost'), top = host && host.scrollTop;
        toggleFollow(ids, name); render();
        wrap = rootEl.querySelector('.career-leader-scroll'); if (wrap && left) wrap.scrollLeft = left; if (host && top) host.scrollTop = top;
        var again = rootEl.querySelectorAll ? Array.prototype.filter.call(rootEl.querySelectorAll('[data-follow]'), function (x) { return x.getAttribute('data-follow') === ids[0]; })[0] : null;
        if (again && again.focus) again.focus({ preventScroll: true });
      }, long ? 'btn ghost' : 'career-star');
      b.setAttribute('data-follow', ids[0]); b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-label', name + (on ? ' 관심 선수 해제' : ' 관심 선수 등록'));
      if (!on && prefs.players.length >= 40) { b.disabled = true; b.setAttribute('title', '관심 선수는 40명까지 고를 수 있어요'); }
      return b;
    }
    // 저장할 묶음: 관심 선수와 내 선수만. 순위는 시즌마다 리그 전체(미국·일본은 소속 리그)에서 매긴 번호를 남긴다.
    function followBook(st) {
      var full = null, src = { name: st.player.name, role: st.player.role, records: st.records }, prefs = C.news.clean(st.newsPrefs), names;
      try {
        full = C.playerHistory.openArchive(rankBook(st)); names = rankNames(st);
        if (!full) return null;
        var picked = new Set(prefs.players.map(function (x) { return x[0]; })), keep = function (id) { return picked.has(id) || names.keys(id).some(function (k) { return picked.has(k); }); };
        return C.playerHistory.followArchive(st.rankHistory, keep, function (no) {
          var sum = rankSummary(no, full, src); if (!sum) return null;
          var out = {}, games = Object.create(null); sum.calendar.forEach(function (c) { games[c.team] = c.g; });
          ['B', 'P'].forEach(function (side) {
            var all = leadersFrom(sum.board, games, side, null, sum.own, sum.season), raw = side === 'P' ? sum.board.pit : sum.board.bat;
            out[side] = all.filter(function (r) { return r.me || keep(r.historyId); }).map(function (r) {
              var lg = sum.teams[r.team].league, pool = all.filter(function (x) { return sum.teams[x.team].league === lg; }), ranks = {};
              leaderCols(pool, side).forEach(function (c) {
                var k = c[0], dir = LEADER_LOW[k] ? 1 : -1, rate = LEADER_RATES[k], v = r.values[k];
                if (!Number.isFinite(v) || rate && !r.eligible) return;
                ranks[k] = 1 + pool.filter(function (x) { return Number.isFinite(x.values[k]) && (!rate || x.eligible) && dir * (x.values[k] - v) < 0; }).length;
              });
              return { id: r.me ? 'me' : r.historyId, name: r.name, stats: raw.find(function (x) { return x.id === r.id; }).stats, ranks: ranks };
            });
          });
          return out;
        });
      } catch (e) { return null; }
    }
    function rankSummary(no, book, src) {
      var row = src.records.filter(function (r) { return r.season === no; })[0],
        lg = book && book.league(no), year = row && row.year || null, summary = null;
      if (book && lg) {
        var meta = Object.create(null), games = F.gamesIn(lg, year);
        (typeof F.allTeams === 'function' ? F.allTeams() : []).forEach(function (t) { if ((t.lg || 'kbo') === lg) meta[t.name] = { name: t.name, league: t.league || '' }; });
        var own = row && (row.teamLabel || (row.team ? teamName(row.team) : '')) || '';
        var board = C.playerHistory.archiveBoard(book, no, { row: row, own: own, games: games, advanced: o.rankAdvanced });
        if (board) {
          Object.keys(board.teams).forEach(function (n) { if (!meta[n]) meta[n] = { name: n, league: '' }; });
          var first = src.records.filter(function (r) { return r.year; })[0], max = src.records.reduce(function (m, r) { return Math.max(m, r.season); }, no);
          summary = { board: board, calendar: Object.keys(board.teams).map(function (n) { return { team: n, g: games }; }), own: own, league: lg, seasonNo: no, year: year,
            season: { full: lg !== 'kbo', abroad: lg === 'kbo' ? null : lg }, teams: meta, book: book,
            // 통산 기록 화면이 쓰는 최소 상태. 저장한 순위표와 시즌 기록만 담는다.
            state: { player: { name: src.name, role: src.role }, records: src.records, rankHistory: book.packets, debutYear: first ? first.year - first.season + 1 : null, seasonNo: max, timelineComplete: true } };
        }
      }
      return summary;
    }
    function openRankSeason(no, from) {
      bookSel = { no: no, from: from, summary: rankSummary(no, openBook(), recSrc()) };
      go('bookRanks');
    }
    function recSrc() { return legendSel || { name: state.player.name, role: state.player.role, records: state.records }; }
    function fail(e) { busy = false; last = { error: String(e && e.message || e) }; go('error'); }
    function go(v) { if (v !== 'hall') hallSel = null; view = v; render(); }

    function portrait(parent, look, size) {
      if (!ART) return null;
      var t = state && teams[state.stage === 'pro' ? curTeam() : state.player.teamId];
      var num = state ? state.player.number : make && make.number;
      return add(parent, ART.portrait(doc, look, T, { size: size || 96, teamId:t&&t.id, color: t ? t.color : '#2f7df6', number: num }));
    }

    // ---- 시작 ----
    function viewStart() {
      add(rootEl, el('h1', '선수 키우기'));
      add(rootEl, el('p', '고1 열여섯 살부터 시작해 고교 성적으로 드래프트를 받고 프로에서 한 시즌씩 성장합니다.', 'muted'));
      var label = add(rootEl, el('label', '선수 이름', 'field'));
      var input = add(label, el('input'));
      input.setAttribute('maxlength', String(F && F.NAME_MAX || 12));
      input.setAttribute('data-act', 'name');
      input.value = make ? make.name : '';
      var nameHint;
      if (V10) {
        input.setAttribute('aria-required', 'true');
        input.setAttribute('aria-describedby', 'career-name-hint');
        nameHint = add(rootEl, el('p', '', 'warn'));
        nameHint.setAttribute('id', 'career-name-hint');
        nameHint.setAttribute('aria-live', 'polite');
        nameHint.hidden = true;
      }
      input.addEventListener('input', function () {
        if (make) make.name = input.value;
        if (nameHint && !nameHint.hidden && F.cleanName(input.value)) {
          nameHint.hidden = true; nameHint.textContent = '';
          input.setAttribute('aria-invalid', 'false');
        }
      });
      add(rootEl, el('p', '어떤 선수로 시작할까요?', 'muted'));
      var row = add(rootEl, el('div', null, 'row'));
      [['B', '타자'], ['P', '투수'], ['TW', '투타 겸업']].forEach(function (r) {
        button(row, r[1], 'role-' + r[0], function () {
          if (!nameHint) return startMake(r[0], input.value);
          var name = F.cleanName(input.value);
          if (!name) {
            nameHint.hidden = false;
            nameHint.textContent = '선수 이름을 입력해 주세요.';
            input.setAttribute('aria-invalid', 'true');
            if (typeof input.focus === 'function') input.focus();
            return;
          }
          startMake(r[0], name);
        });
      });
      var lg = loadLegends();
      if (lg.length) {
        var r2 = add(rootEl, el('div', null, 'row'));
        button(r2, '역대 선수 ' + lg.length + '명', 'legends', function () { back = 'start'; go('legends'); }, 'btn ghost');
        if (lg.some(inHall)) button(r2, '명예의 전당', 'hall', function () { back = 'start'; go('hall'); }, 'btn ghost');
      }
    }

    function startMake(role, name) {
      var look = {};
      LOOK.forEach(function (l) { look[l[0]] = 0; });
      make = {
        name: name || '', role: role, look: look,
        position: role === 'P' ? null : 'SS', prole: role === 'B' ? null : 'SP',
        number: role === 'B' ? 7 : role === 'P' ? 18 : 17,
        throws: 'R', bats: 'R', arm: 'over', form: {}, custom: false, heightBand: 2, buildBand: 1,
        debutYear: F.debutYears ? F.debutYears.initial : null
      };
      numberInput = String(make.number);
      go('make');
    }

    // ---- 투타 방향·투구 폼·고유 폼 ----
    function viewStyle(m) {
      add(rootEl, el('h2', '투타 방향'));
      if (m.role !== 'B') { add(rootEl, el('p', '던지는 손', 'muted small')); choiceRow(rootEl, THROW_L, m.throws, 'throws-', function (id) { m.throws = id; }); }
      if (m.role !== 'P') { add(rootEl, el('p', '타석', 'muted small')); choiceRow(rootEl, BAT_L, m.bats, 'bats-', function (id) { m.bats = id; }); }
      if (m.role !== 'B') {
        add(rootEl, el('h2', '투구 폼'));
        choiceRow(rootEl, ARM_L, m.form.p ? null : m.arm, 'arm-', function (id) { m.arm = id; delete m.form.p; });   // 기본 폼을 고르면 고유 투구폼은 풀린다
      }
      var types = (m.role !== 'B' ? ['p'] : []).concat(m.role !== 'P' ? ['b'] : []);
      var lists = {}, any = false;
      if (FORMS) types.forEach(function (t) { lists[t] = formList(t); if (lists[t].length) any = true; });
      if (FORMS) {
        var r = add(rootEl, el('div', null, 'row'));
        button(r, m.custom ? '커스터마이징 닫기' : '커스터마이징', 'form-custom', function () { m.custom = !m.custom; render(); }, 'btn ghost');
      }
      types.forEach(function (t) {
        var f = m.form[t];
        if (f) add(rootEl, el('p', (t === 'p' ? '투구폼: ' : '타격폼: ') + f.label + ' 고유 폼' + (t === 'p' && f.arm ? ' (' + labelOf(ARM_L, f.arm) + ')' : ''), 'chip'));
      });
      if (!FORMS || !m.custom) return;
      if (!any) { add(rootEl, el('p', '고유 폼을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.', 'muted small')); return; }
      add(rootEl, el('p', '고유 폼이 있는 선수의 폼을 그대로 써요. 던지는 손·타석 방향은 위에서 고른 대로 따라요.', 'muted small'));
      types.forEach(function (t) {
        if (!lists[t].length) return;
        add(rootEl, el('p', t === 'p' ? '고유 투구폼' : '고유 타격폼', 'muted small'));
        var row = add(rootEl, el('div', null, 'row'));
        lists[t].forEach(function (x, i) {
          var on = m.form[t] && m.form[t].sc === x.sc && m.form[t].key === x.key;
          var label = x.label + (t === 'p' && x.arm ? ' · ' + labelOf(ARM_L, x.arm) : '');
          button(row, label, 'form-' + t + '-' + i, function () {
            if (on) delete m.form[t];
            else { m.form[t] = C.create.cleanFormRef(x); if (t === 'p' && m.form[t].arm) m.arm = m.form[t].arm; }
            render();
          }, on ? 'btn primary' : 'btn');
        });
        if (m.form[t]) button(add(rootEl, el('div', null, 'row')), '기본 폼으로', 'form-' + t + '-clear', function () { delete m.form[t]; render(); });
      });
    }
    function styleLine(p) {
      var parts = [];
      if (p.role !== 'B') parts.push(labelOf(THROW_L, p.throws || 'R') + ' ' + labelOf(ARM_L, p.arm || 'over'));
      if (p.role !== 'P') parts.push(labelOf(BAT_L, p.bats || 'R'));
      var f = p.form || {};
      if (f.p) parts.push('투구폼: ' + f.p.label + ' 고유 폼');
      if (f.b) parts.push('타격폼: ' + f.b.label + ' 고유 폼');
      return parts.join(' · ');
    }

    // ---- 선수 만들기 ----
    function choiceRow(parent, list, cur, prefix, onPick, cosmetic) {
      var row = add(parent, el('div', null, 'row'));
      list.forEach(function (x) {
        var b = button(row, x.label, prefix + x.id, function () { onPick(x.id); render(); }, x.id === cur ? 'btn primary' : 'btn');
        if (cosmetic) {
          b.setAttribute('aria-pressed', x.id === cur ? 'true' : 'false');
          b.setAttribute('style', 'min-height:44px' + (x.id === cur ? ';outline:2px solid #e9c46a;outline-offset:-2px;font-weight:800' : ''));
        }
      });
    }
    var HEIGHT_BANDS = ['170cm 미만', '170~179cm', '180~189cm', '190~199cm', '200cm 이상'];
    var BUILD_BANDS = ['마름', '보통', '건장', '뚱뚱'];
    function bodyOptions(labels) { return labels.map(function (label, id) { return { label: label, id: id }; }); }
    function bodyPreview(parent, m) {
      if (typeof doc.createElementNS !== 'function') return;
      var svg = doc.createElementNS('http://www.w3.org/2000/svg','svg');
      add(parent, svg);
      svg.setAttribute('viewBox','0 0 88 124'); svg.setAttribute('width','80'); svg.setAttribute('height','112');
      svg.setAttribute('role','img'); svg.setAttribute('aria-label','체격: ' + HEIGHT_BANDS[m.heightBand] + ' · ' + BUILD_BANDS[m.buildBand]);
      svg.setAttribute('data-act','body-preview');
      var silhouette = add(svg, doc.createElementNS('http://www.w3.org/2000/svg','path'));
      silhouette.setAttribute('d','M36 24a8 8 0 1 1 16 0 8 8 0 0 1-16 0z M39 33h10l9 4 8 24-6 2-8-18 1 14 2 38h-9l-2-29-2 29h-9l2-38 1-14-8 18-6-2 8-24z');
      silhouette.setAttribute('fill','currentColor');
      silhouette.setAttribute('transform','translate(44 97) scale(' + [.90,1,1.09,1.20][m.buildBand] + ' ' + [.93,.97,1,1.08,1.13][m.heightBand] + ') translate(-44 -97)');
    }
    function viewBody(m) {
      add(rootEl, el('h2', '신장과 체형'));
      add(rootEl, el('p', '경기 모델의 외형만 바뀝니다. 능력치에는 영향이 없어요.', 'muted small'));
      add(rootEl, el('p', '신장', 'muted small'));
      choiceRow(rootEl, bodyOptions(HEIGHT_BANDS), m.heightBand, 'height-', function (id) { m.heightBand = id; }, true);
      add(rootEl, el('p', '체형', 'muted small'));
      choiceRow(rootEl, bodyOptions(BUILD_BANDS), m.buildBand, 'build-', function (id) { m.buildBand = id; }, true);
    }
    function viewMake() {
      var m = make;
      add(rootEl, el('h1', (F.cleanName(m.name) || '신인') + ' · ' + ROLE[m.role]));
      var top = add(rootEl, el('div', null, 'head'));
      portrait(top, m.look, 96);
      bodyPreview(top, m);
      if (F.debutYears) {
        var yearLabel = add(rootEl, el('label', '드래프트 참가 연도', 'field'));
        var yearControl = add(yearLabel, el('select'));
        yearControl.setAttribute('data-act', 'debut-year');
        for (var y = F.debutYears.min; y <= F.debutYears.max; y++) {
          var opt = add(yearControl, el('option', y + '년' + (y >= 2027 ? ' · 가상 시즌' : '')));
          opt.value = String(y);
        }
        yearControl.value = String(m.debutYear);
        yearControl.addEventListener('change', function () {
          var y0 = Number(yearControl.value);
          if (Number.isInteger(y0) && y0 >= F.debutYears.min && y0 <= F.debutYears.max) m.debutYear = y0;
        });
        add(rootEl, el('p', '고교 과정을 마친 뒤 선택한 연도에 프로 시즌을 시작해요.', 'muted small'));
      }
      viewBody(m);
      if (m.role !== 'P') {
        add(rootEl, el('h2', '포지션'));
        choiceRow(rootEl, T.positions, m.position, 'pos-', function (id) { m.position = id; });
      }
      if (m.role !== 'B') {
        add(rootEl, el('h2', '희망 보직'));
        add(rootEl, el('p', '팀 사정에 따라 시즌마다 다른 보직을 맡을 수 있어요.', 'muted small'));
        var list = m.role === 'TW' ? T.pitchRoles.filter(function (r) { return r.id === 'SP' || r.id === 'OP'; }) : T.pitchRoles;
        var groups = [];
        list.forEach(function (r) { if (groups.indexOf(r.group) < 0) groups.push(r.group); });
        groups.forEach(function (g) {
          add(rootEl, el('p', g, 'muted small'));
          choiceRow(rootEl, list.filter(function (r) { return r.group === g; }), m.prole, 'prole-', function (id) { m.prole = id; });
        });
      }
      if (V10 && F.quickSeason) {
        var choice = add(rootEl, el('label', null, 'card'));
        choice.style.cssText = 'display:flex;align-items:flex-start;gap:10px;cursor:pointer';
        var check = add(choice, el('input'));
        check.setAttribute('type', 'checkbox'); check.setAttribute('data-act', 'quick-mode');
        check.style.cssText = 'margin:4px 2px 0;inline-size:18px;block-size:18px;flex:none;accent-color:#ffd23f';
        check.checked = m.quickMode === true;
        check.addEventListener('change', function () { m.quickMode = check.checked; });
        var copy = add(choice, el('span'));
        add(copy, el('b', '퀵 모드'));
        add(copy, el('div', '한 번에 다음 시즌으로 넘어갑니다. 우승 결정전에서만 멈춥니다.', 'muted small'));
      }
      viewStyle(m);
      add(rootEl, el('h2', '외모'));
      var looks = add(rootEl, el('div', null, 'looks'));
      LOOK.forEach(function (l) {
        var opts = T.look[l[0]], row = add(looks, el('div', null, 'row look'));
        add(row, el('span', l[1], 'muted'));
        button(row, '◀', 'look-' + l[0] + '-prev', function () { m.look[l[0]] = (m.look[l[0]] + opts.length - 1) % opts.length; render(); }, 'btn mini');
        var cur = opts[m.look[l[0]]];
        add(row, el('b', typeof cur === 'string' ? (m.look[l[0]] + 1) + ' / ' + opts.length : cur.label));
        button(row, '▶', 'look-' + l[0], function () { m.look[l[0]] = (m.look[l[0]] + 1) % opts.length; render(); }, 'btn mini');
      });
      add(rootEl, el('h2', '등번호'));
      var label = add(rootEl, el('label', T.numbers.min + '~' + T.numbers.max + '번 (입단하는 팀의 영구 결번이면 그때 다시 고릅니다)', 'field'));
      var input = add(label, el('input'));
      input.setAttribute('inputmode', 'numeric'); input.setAttribute('maxlength', '2'); input.setAttribute('data-act', 'number');
      input.value = numberInput;
      input.addEventListener('input', function () { numberInput = input.value; });
      var row = add(rootEl, el('div', null, 'row'));
      button(row, '이 선수로 시작', 'make-go', function () {
        numberInput = input.value;
        var n = C.create.cleanNumber(Number(String(numberInput).trim()), T);
        if (n == null || String(numberInput).trim() === '') { last = { warn: '등번호는 ' + T.numbers.min + '~' + T.numbers.max + ' 사이 숫자로 적어 주세요.' }; render(); return; }
        m.number = n;
        state = createDraft(m, o.seed);
        pick = { B: null, P: null }; last = null;
        go('type');
      }, 'btn primary');
      button(row, '처음으로', 'back', function () { make = null; last = null; go('start'); });
      if (last && last.warn) add(rootEl, el('p', last.warn, 'warn'));
    }

    function createDraft(m, seed) {
      return F.newCareer({ name: m.name, debutYear: m.debutYear, quickMode: V10 && m.quickMode === true, role: m.role, position: m.position, prole: m.prole, number: m.number, look: m.look, throws: m.throws, bats: m.bats, arm: m.arm, form: m.form, heightBand: m.heightBand, buildBand: m.buildBand, seed: seed, retired: C.legacy.retiredMap(loadLegends(), teamIdList) });
    }

    // ---- 성장 방향 고르기 ----
    function statList(parent, p) {
      globalThis.N9CareerStat.bars(parent,p,function(k){var v=globalThis.N9CareerStat.value(p,k);return Number.isFinite(v)?C.create.ratingStat(k,v,T):null;});
    }
    function pitchList(parent, p) {
      if (!p.pitches || !p.pitches.length) return;
      var line=add(parent,el('div',null,'row small'));
      C.create.pitchRows(p.pitches,T).forEach(function(x){var grade=x.g||C.create.pitchGrade(x.lv), badge=add(line,el('span',pitchLabel(x.id)+' '+grade+' '+x.u+'%'+(x.off?' (안 씀)':''),'n9-pitch-chip'));badge.style.color=({S:'#b884fa',A:'#ff6269',B:'#f7cd57',C:'#9ca5ae'})[grade];badge.style.fontWeight='700';});
    }
    function typeButtons(parent, side, rec, prefix, onPick, cur) {
      var row = add(parent, el('div', null, 'row col'));
      T.types[side].forEach(function (t) {
        var isRec = t.id === rec, on = t.id === cur;
        var b = button(row, (on ? '✔ ' : '') + t.label + (isRec ? ' (추천)' : ''), prefix + t.id, function () { onPick(t.id); }, on ? 'btn gold on' : 'btn');
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
    function viewType() {
      var p = state.player;
      add(rootEl, el('h1', p.name));
      add(rootEl, el('p', ROLE[p.role] + ' · 종합 ' + F.ovr(state), 'muted'));
      if (V10 && !p.typeFixed) {
        var retry = add(rootEl, el('div', null, 'card'));
        retry.setAttribute('data-act', 'prospect-draw');
        var prospect = add(retry, el('b', p.superProspect === true ? '슈퍼 유망주' : '일반 유망주'));
        prospect.setAttribute('data-act', 'prospect-grade');
        if (p.superProspect === true && state.quickMode !== true) {
          add(retry, el('p', '고교 1학년 첫 일정에서 급성장에 도전할 수 있어요.', 'muted small'));
        }
        if (make) button(retry, '같은 설정으로 다시 뽑기', 'type-new-draw', function () {
          if (state.player.typeFixed) return;
          // 육성 확정 전 후보만 다시 생성. 저장에는 손대지 않고 기존 확률을 그대로 사용한다.
          try { state = createDraft(make, Math.floor(Math.random() * 2147483646) + 1); }
          catch (e) { fail(e); return; }
          pick = { B: null, P: null };
          render();
          if (rootEl.querySelector) {
            var next = rootEl.querySelector('[data-act="type-new-draw"]');
            if (next && typeof next.focus === 'function') next.focus({ preventScroll: true });
          }
        }, 'btn ghost');
      }
      add(rootEl, el('p', styleLine(p), 'muted small style-line'));
      portrait(rootEl, p.look, 80);
      statList(rootEl, p);
      pitchList(rootEl, p);
      // v10 실명판: 주사위로 시작 능력치를 다시 굴린다(횟수 제한 없음, 확정 전까지). 추천 방향도 새 능력치로 다시 계산된다.
      if (V10 && typeof F.rerollStats === 'function' && !p.typeFixed) {
        button(rootEl, '시작 능력치만 다시 굴리기', 'type-dice', function () {
          if (state.player.typeFixed) return;
          try { F.rerollStats(state); } catch (e) { fail(e); return; }
          pick = { B: null, P: null };
          render();
        }, 'btn');
      }
      add(rootEl, el('p', '성장 방향은 한 번 정하면 바꿀 수 없어요. 능력치에 맞는 방향을 추천해 드립니다.', 'muted'));
      // 추천은 표시만 한다. 직접 고르고 '확정'을 눌러야 정해진다(빈 선택으로 추천이 자동 적용되던 문제 수정).
      add(rootEl, el('p', '방향을 고른 뒤 아래 확정 버튼을 눌러 주세요.', 'muted small'));
      var setPick = function (k) { return function (id) { pick[k] = id; render(); }; };
      if (p.role === 'TW') {
        add(rootEl, el('h2', '타격'));
        typeButtons(rootEl, 'B', p.recommendedType, 'type-B-', setPick('B'), pick.B);
        add(rootEl, el('h2', '투구'));
        typeButtons(rootEl, 'P', p.recommendedPtype, 'type-P-', setPick('P'), pick.P);
      } else typeButtons(rootEl, p.role, p.recommendedType, 'type-', setPick('B'), pick.B);
      var ready = p.role === 'TW' ? !!(pick.B && pick.P) : !!pick.B;
      var go1 = button(rootEl, '이 방향으로 확정', 'type-go', function () {
        if (!ready || state.player.typeFixed) return;
        try { F.chooseType(state, p.role === 'TW' ? { B: pick.B, P: pick.P } : pick.B); } catch (e) { fail(e); return; }
        persist(); go('home');
      }, 'btn primary');
      go1.disabled = !ready;
    }

    // ---- 홈 ----
    function curTeam() { return typeof F.myTeam === 'function' ? F.myTeam(state) : state.player.teamId; }
    function myRecord() {
      var me = curTeam(), rows = F.standings(state);
      for (var i = 0; i < rows.length; i++) if (rows[i].team === me) return rows[i];
      return null;
    }
    // 미국 구단의 지구 이름(예: 'AL 동부'). 지구가 없는 리그는 빈 문자열
    var DIV_KO = { E: '동부', C: '중부', W: '서부' };
    function divName(id) { var t = teams[id]; return t && t.league && t.div ? t.league + ' ' + (DIV_KO[t.div] || t.div) : ''; }
    function lgName2(id) { var N = o.leagueNames || {}; return N[id] || (id === 'kbo' ? '국내' : leagueLabel(id)); }
    function leagueLabel(id) { return T.abroad && T.abroad.leagues[id] ? T.abroad.leagues[id].label : ''; }
    function whereOf(p) { return p.abroad ? leagueLabel(p.abroad.league) + (p.abroad.team && teams[p.abroad.team] ? ' ' + teamName(p.abroad.team) : '') : teamName(p.teamId); }
    // 시즌 중 이적이면 'A→B (토탈)'
    function rowTeam(r) {
      if (r.league) return r.teamLabel || (r.team && teams[r.team] ? teamName(r.team) : leagueLabel(r.league));
      var ts = C.records.rowTeams(r);
      var forRow = function (id) {
        var part = (r.parts || []).find(function (q) { return q.team === id && q.teamLabel; });
        return part ? part.teamLabel : id === r.team && r.teamLabel ? r.teamLabel : baselineTeams[id] ? baselineTeams[id].name : '';
      };
      return ts.length > 1 ? ts.map(forRow).join('→') + ' (토탈)' : forRow(ts[0] || r.team);
    }
    function groupOf(prole) { for (var i = 0; i < T.pitchRoles.length; i++) if (T.pitchRoles[i].id === prole) return T.pitchRoles[i].group; return ''; }
    function roleLine(p) {
      var parts = [ROLE[p.role]];
      if (p.role !== 'P' && p.position) parts.push(posLabel(p.position) + ((p.positions || []).length > 1 ? ' (가능: ' + p.positions.map(posLabel).join(', ') + ')' : ''));
      if (p.role !== 'B') parts.push(roleLabel(p.prole) + (p.prefRole && p.prefRole !== p.prole ? ' (희망 ' + roleLabel(p.prefRole) + ')' : ''));
      return parts.join(' · ');
    }
    // 우승: 리그마다 한 줄. 왼쪽에 심벌 하나(국내 🏆·일본 🏅·미국 💍)와 '우승 N회', 오른쪽에 우승 시즌과 그때 소속팀.
    //  list: [{ season, league, team }] (기록실 줄 또는 역대 선수 champList). 목록이 없는 예전 저장은 횟수만 '기록 없음'으로.
    var CUPS = [['kr', '🏆', '국내'], ['jp', '🏅', '일본'], ['us', '💍', '미국']];
    function champsOf(records) {
      return (records || []).filter(function (r) { return r.champ; }).map(function (r) { return { season: r.season, year: r.year, teamLabel: r.teamLabel, league: r.league || null, team: r.team || null }; });
    }
    function trophyRow(t, lg, cup, label, yrs) {
      var row = add(t, el('div', null, 'trophy-row'));
      row.setAttribute('data-league', lg);
      add(row, el('span', cup, 'cup'));
      add(row, el('span', label, 'cnt'));
      add(row, el('span', yrs, 'muted small yrs'));
      return row;
    }
    function trophies(parent, list, n) {
      var t = add(parent, el('div', null, 'trophies'));
      t.setAttribute('data-champs', String(n));
      var known = Array.isArray(list) ? list : [];
      CUPS.forEach(function (c) {
        var mine = known.filter(function (x) { return (x.league || 'kr') === c[0]; });
        if (!mine.length) return;
        trophyRow(t, c[0], c[1], c[2] + ' 우승 ' + mine.length + '회', mine.map(function (x) {
          return seasonCaption(x.season, x.year) + ' ' + (x.teamLabel || teamName(x.team) || (x.league ? leagueLabel(x.league) : '') || '-');
        }).join(' · '));
      });
      if (n > known.length) trophyRow(t, 'old', '🏆', (known.length ? '그 밖의 우승 ' : '우승 ') + (n - known.length) + '회', '기록 없음');
      return t;
    }
    // 통산 합계 표(정규시즌·가을야구 각각). blocks: { bat, pit } 합계
    var TOT_COLS = {
      B: ['avg', 'g', 'pa', 'h', 'hr', 'rbi', 'sb', 'obp', 'slg', 'ops', 'babip', 'wrcPlus', 'war'],
      P: ['era', 'g', 'gs', 'w', 'l', 'sv', 'hld', 'ip', 'so', 'whip', 'k9', 'kbb', 'fip', 'war']
    };
    function totalsTable(parent, role, title, blocks, act) {
      C.records.sides(role).forEach(function (side) {
        var b = side === 'P' ? blocks.pit : blocks.bat, cols = TOT_COLS[side];
        if (!b || !(side === 'P' ? b.g || b.outs : b.pa)) return;
        add(parent, el('h3', title + (role === 'TW' ? (side === 'P' ? ' · 투구' : ' · 타격') : '')));
        var wrap = add(parent, el('div', null, 'scroll'));
        var tb = table(wrap, cols.map(function (k) { return C.records.label(k, side); }), [cols.map(function (k) { return cell(k, k === 'ip' && typeof b.outs === 'number' ? Math.floor(b.outs / 3) + (b.outs % 3) / 10 : b[k]); })]);
        tb.setAttribute('data-act', act + '-' + side);
      });
    }
    // ---- 특성 슬롯(육각형 3+1): 특성 3칸(종합 70·80·85) + 고유 기술 1칸 ----
    var SVGNS = 'http://www.w3.org/2000/svg';
    function hexSvg(size, kind, text) {   // kind: 'empty' | 'trait' | 'unique' | 'uq-empty'
      var s = doc.createElementNS(SVGNS, 'svg');
      s.setAttribute('width', String(size)); s.setAttribute('height', String(Math.round(size * 1.1))); s.setAttribute('viewBox', '0 0 100 110');
      var g = doc.createElementNS(SVGNS, 'polygon');
      g.setAttribute('points', '50,4 94,29 94,81 50,106 6,81 6,29');
      var fill = kind === 'trait' ? '#e2bd5c' : kind === 'unique' ? '#0d0d0f' : 'rgba(0,0,0,.25)';
      var stroke = kind === 'trait' ? '#4d3a10' : kind === 'unique' || kind === 'uq-empty' ? '#e2bd5c' : '#5d8c91';
      g.setAttribute('fill', fill); g.setAttribute('stroke', stroke); g.setAttribute('stroke-width', '5');
      if (kind === 'empty' || kind === 'uq-empty') g.setAttribute('stroke-dasharray', '9 7');
      s.appendChild(g);
      if (text) {
        var t = doc.createElementNS(SVGNS, 'text');
        t.setAttribute('x', '50'); t.setAttribute('y', '66'); t.setAttribute('text-anchor', 'middle');
        t.setAttribute('font-size', text.length > 2 ? '26' : '34'); t.setAttribute('font-weight', '700');
        t.setAttribute('fill', kind === 'trait' ? '#2b2110' : kind === 'unique' || kind === 'uq-empty' ? '#e2bd5c' : '#8fc3c9');
        t.textContent = text;
        s.appendChild(t);
      }
      return s;
    }
    function traitIcon(name, size) {
      var n = null;
      if (TRI) { try { n = TRI(name, size); } catch (e) { n = null; } }
      return n || hexSvg(size, 'trait', name.slice(0, 1));
    }
    function uniqueSkill(p) {
      var cat = A.skillCatalog();
      return (p.skills || []).filter(function (id) { return C.perks ? C.perks.active(C.perks.find(cat,id),p) : cat.some(function (c) { return c.id === id && c.unique; }); })[0] || null;
    }
    function traitSlots(parent, p) {
      var info = F.traitInfo ? F.traitInfo(state) : null;
      if (!info || !info.on) return null;
      var row = add(parent, el('div', null, 'trait-slots'));
      row.setAttribute('data-act', 'trait-slots');
      var tip = el('p', null, 'muted small trait-tip');
      function slot(node, label, text, act) {
        var b = add(row, el('button', null, 'trait-slot'));
        b.setAttribute('type', 'button'); b.setAttribute('data-act', act); b.setAttribute('title', text);
        add(b, node);
        add(b, el('span', label));
        b.addEventListener('click', function () { tip.textContent = text; });
        return b;
      }
      info.thresholds.forEach(function (t, i) {
        var n = info.have[i];
        if (n) slot(traitIcon(n, 34), n, n + ': ' + info.desc(n), 'trait-' + i);
        else slot(hexSvg(34, 'empty', String(t)), '종합 ' + t, '종합 ' + t + '을 처음 넘으면 특성 하나를 고를 수 있어요.', 'trait-' + i);
      });
      add(row, el('i', null, 'trait-gap'));
      var native=typeof F.nativeUnique==='function'?F.nativeUnique(state):null;
      var nativeIcon=function(){var icon=null;try{if(typeof o.nativeSkillIcon==='function')icon=o.nativeSkillIcon(34);}catch(e){}if(icon){icon.removeAttribute('data-t');icon.setAttribute('aria-hidden','true');}return icon||hexSvg(34,'unique','★');};
      var uq = uniqueSkill(p);
      if(native)slot(nativeIcon(),native,'고유 기술 · '+native+': '+(typeof o.nativeSkillDesc==='function'?o.nativeSkillDesc(native):''),'trait-unique');
      else if (uq&&!state.nativeUnique) slot(nativeIcon(), '고유 기술', A.skillLabel(uq, p.name) + ': ' + (C.perks ? C.perks.modsText(C.perks.find(A.skillCatalog(),uq),p) : A.skillTooltip(uq)), 'trait-unique');
      else slot(hexSvg(34, 'uq-empty', '★'), '고유 기술', '시즌 결산에서 최고 종합 90 이상, 또는 최고 종합 85 이상과 우승을 모두 달성하면 기존 선수의 고유 기술 후보 중 하나를 골라요.', 'trait-unique');
      add(parent, tip);
      return info;
    }
    // 고를 특성이 있으면 후보 카드(홈 맨 위)
    function traitPick(parent) {
      var info = F.traitInfo ? F.traitInfo(state) : null;
      if (!info || !info.on || !info.pending || !info.offer.length) return;
      var t = info.thresholds[info.have.length];
      var card = add(parent || rootEl, el('div', null, 'card notice trait-pick'));
      add(card, el('h3', '특성 선택'));
      add(card, el('p', '종합 ' + t + ' 달성! 특성 하나를 골라 주세요.', 'muted small'));
      info.offer.forEach(function (o, i) {
        var b = add(card, el('button', null, 'trait-opt'));
        b.setAttribute('type', 'button'); b.setAttribute('data-act', 'trait-pick-' + i);
        add(b, traitIcon(o.name, 40));
        var tx = add(b, el('span'));
        add(tx, el('b', o.name));
        add(tx, el('small', o.desc));
        b.addEventListener('click', function () {
          if (busy) return;
          if (F.pickTrait(state, o.name)) { persist(); render(); }
        });
      });
    }
    // Profile ratings use the same current OVR formula as the career player.
    // NPC potential is stored only for generated future players; historical-card PA is
    // therefore labelled as a neutral development projection, not as observed scouting data.
    function scoutPlayer(raw,year){
      if(!raw)return null;
      var p=Object.assign({},raw);p.stats=Object.assign({},raw.stats||{});
      ['contact','power','speed','control','stuff','velo','stamina'].forEach(function(k){if(Number.isFinite(raw[k]))p.stats[k]=raw[k];});
      if(!Number.isFinite(p.stats.speed)&&p.isP!==true&&!['P','SP','RP'].includes(p.role)&&Number.isFinite(T.adapter.defaultSpeed))p.stats.speed=T.adapter.defaultSpeed;
      if(!Number.isFinite(p.age)&&Number.isInteger(year)&&Number.isInteger(raw.birthYear))p.age=year-raw.birthYear;
      return p;
    }
    function scoutOvr(p){
      var type=root.SignaturePlayerProfile.side(p), keys=type==='TW'?['contact','power','speed','control','stuff','velo']:type==='P'?['control','stuff','velo']:['contact','power','speed'];
      if(!p.stats||!keys.every(function(k){return Number.isFinite(p.stats[k]);}))return null;
      return C.create.overall(Object.assign({},p,{role:type}),T,true);
    }
    function scoutProjection(p,current){
      var coeff=Number.isFinite(p.potential)&&p.potential<=2?p.potential:0.85;
      var value=root.SignaturePlayerProfile.projectedPeak(current,p.age,coeff,T,C.growth.ageBase,p);
      return Number.isFinite(value)?{value:value,kind:'estimated',label:'예상 정점 OVR (성장계수 '+coeff.toFixed(2)+'×)'}:null;
    }
    function ownPitches(st,no){
      var row=(st.records||[]).find(function(r){return r.season===no;});
      if(no!==st.seasonNo||st.stage==='retired')return row?C.records.pitchMix(row.pitches):[];
      var parts=st.season&&st.season.eng&&st.season.eng.parts||[], tally={};
      parts.forEach(function(pt){Object.keys(pt.pitches||{}).forEach(function(k){var x=pt.pitches[k];if(x&&Number.isFinite(x.n)&&x.n>0&&Number.isFinite(x.v)){if(!tally[k])tally[k]={n:0,v:0};tally[k].n+=x.n;tally[k].v+=x.v;}});});
      return C.records.pitchMix(tally);
    }
    function scoutCard(parent,d){
      if(!root.SignaturePlayerProfile)return;
      var st=leaderState()||state, summary=leaderSummary(), currentYear=state&&F.yearOf?F.yearOf(state):null, year=summary&&summary.year!=null?summary.year:currentYear, historical=!!summary, no=summary&&summary.seasonNo||st&&st.seasonNo, raw=null, pool=[];
      if(!st)return;
      if(historical&&year!=null&&typeof o.newsSnapshots==='function'&&(summary.league==='kbo'||!summary.league)&&(!legendSel||year<=2026)){
        try{var snaps=o.newsSnapshots(!legendSel&&state?state:st,year),snap=snaps&&snaps.current,club=snap&&snap.clubs&&snap.clubs.find(function(c){return c.id===d.team||c.name===d.team;});pool=club&&Array.isArray(snap.players)?snap.players.filter(function(q){return q.club===club.id;}):[];}catch(e){}
      }else if(!historical){
        if(d.team&&typeof F.profileRoster==='function')pool=F.profileRoster(st,d.team)||[];
        else if(d.team&&typeof A.roster==='function')try{pool=A.roster(d.team);}catch(e){}
      }
      if(d.me){
        if(historical){var rec=(st.records||[]).find(function(r){return r.season===no;}),owner=!legendSel&&state?state.player:st.player;if(rec&&rec.stats){raw=Object.assign({},rec,{name:d.name,id:'me',potential:owner&&owner.potential,superProspect:owner&&owner.superProspect});}}
        else raw=Object.assign({},st.player,{id:'me'});
      }else{
        raw=pool.find(function(q){return q.id===d.id&&(!d.side||!!q.isP===(d.side==='P'));});
        if(!raw&&d.historyId&&pool.length){
          var suffix=d.side==='P'?'-p':'-b',hid=d.historyId,ids=!legendSel&&state&&bookView()?rowIds(d):[hid];
          var candidates=pool.filter(function(q){return (!d.side||!!q.isP===(d.side==='P'))&&(ids.includes(q.id)||hid==='future:'+q.id||hid==='local:kbo:'+q.id||[q.officialPlayerId,q.playerId].some(function(n){return n&&/^\d+$/.test(n)&&hid==='k'+n+suffix;}));});
          if(candidates.length===1)raw=candidates[0];
        }
      }
      // Preserve historical record identity. Never substitute a current homonym by name.
      if(!raw){add(parent,el('p','이 시즌의 선수 능력치 원자료는 저장되어 있지 않아요. 아래 확인된 성적은 볼 수 있어요.','muted small'));return;}
      var player=scoutPlayer(raw,year),team=pool.map(function(q){return scoutPlayer(q,year);});
      var ownRec=historical&&(st.records||[]).find(function(r){return r.season===no;}),ownTeam=historical?(ownRec&&ownRec.team):st.stage==='pro'&&typeof F.myTeam==='function'?F.myTeam(st):st.player&&st.player.teamId;
      if(d.team&&ownTeam&&(ownTeam===d.team||historical&&ownRec&&ownRec.teamLabel===d.team)&&!team.some(function(q){return q.id==='me';})){
        var ownRow=historical&&ownRec&&ownRec.stats?Object.assign({},ownRec,{name:st.player.name,potential:st.player.potential,superProspect:st.player.superProspect}):!historical?st.player:null;
        if(ownRow)team.push(scoutPlayer(Object.assign({},ownRow,{id:'me'}),year));
      }
      root.SignaturePlayerProfile.render(parent,{doc:doc,player:player,team:team,teamName:d.team?rankTeamName(d.team):st.stage==='hs'?'고교':'소속 없음',current:scoutOvr(player),ovr:scoutOvr,project:scoutProjection,teamComparable:!!d.team&&pool.length>0,pitchObserved:d.me?ownPitches(st,no):null,firstShare:T.pitches.firstShare,potentialNote:'예측은 저장 성장계수(미기록이면 0.85배), 나이별 기본 성장 및 상위 능력치 둔화만 반영한 중립 성장 예측입니다. 실제 경기 성적·이벤트·부상은 예측하지 않아요.'});
    }
    function viewMyScout(){
      button(rootEl,'‹ 선수 홈','my-scout-back',function(){go('home');},'btn ghost');
      scoutCard(rootEl,{me:true,id:'me',name:state.player.name,team:state.stage==='pro'?curTeam():null,side:state.player.role});
    }
    function profile(p) {
      var box = add(rootEl, el('div', null, 'profile-head'));
      var nameHead=add(box,el('h1'));
      if(root.SignaturePlayerProfile){var link=button(nameHead,p.name+' #'+p.number,'my-player-profile',function(){go('myScout');},'career-player-link');link.style.cssText='font:inherit;color:inherit;padding:0;background:none;border:0;text-align:left;cursor:pointer;';link.setAttribute('aria-label',p.name+' 선수 프로필');}
      else nameHead.textContent=p.name+' #'+p.number;
      var where = state.stage === 'hs' ? '고교 ' + state.hs.grade + '학년' : whereOf(p);
      add(box, el('p', where + ' · ' + p.age + '세 · ' + roleLine(p), 'muted'));
      add(box, el('p', styleLine(p), 'muted small style-line'));
      var physique = [HEIGHT_BANDS[p.heightBand], BUILD_BANDS[p.buildBand]].filter(Boolean);
      if (physique.length) add(box, el('p', physique.join(' · '), 'muted small'));
      traitSlots(box, p);
      var rating = add(box, el('div', null, 'profile-rating'));
      portrait(rating, p.look, 96);
      add(rating, el('p', '종합 ' + F.ovr(state), 'big'));
      var ch = state.records.filter(function (r) { return r.champ; }).length;
      if (ch) trophies(box, champsOf(state.records), ch);
      var life = p.life || {};
      if (life.married || life.children) add(box, el('p', (life.married ? '기혼' : '') + (life.children ? (life.married ? ' · ' : '') + '자녀 ' + life.children + '명' : ''), 'muted small'));
      if (state.stage === 'pro' && typeof p.salary === 'number') {add(box, el('p', '연봉 ' + won(p.salary) + contractNote(p), 'muted small salary')); incentiveProgress(box,p);}
      if (p.moving) add(box, el('p', p.moving.to === 'home' ? '시즌이 끝나면 국내로 복귀' : '시즌이 끝나면 ' + leagueLabel(p.moving.to) + ' 진출', 'warn'));
      statList(rootEl, p);
      pitchList(rootEl, p);
      if (p.skills && p.skills.length) {
        var sk = add(rootEl, el('div', null, 'skills'));
        p.skills.forEach(function (id) {
          var ability=C.perks&&C.perks.find(A.skillCatalog(),id);
          var detail = ability ? (C.perks.active(ability,p) ? C.perks.modsText(ability,p) : '현재 적용 조건을 충족하지 않아요.') : A.skillTooltip(id);
          var chip = add(sk, el('span', A.skillLabel(id, p.name), 'chip'));
          chip.setAttribute('title', detail);
          add(sk, el('p', detail, 'muted small'));
        });
      }
    }
    function statusList() {
      var st = add(rootEl, el('ul', null, 'status'));
      Object.keys(STATUS).forEach(function (k) {
        var li = add(st, el('li'));
        add(li, el('span', STATUS[k]));
        add(li, el('b', fmt(state.status[k])));
      });
    }
    // Career perks: explicit confirmation, one transaction per catalog item and career.
    var perkAsk=null, perkMessage='';
    function savePerkUpdate(before) {
      try {
        if (!store) throw new Error('no storage');
        store.setItem(key,F.save(state)); return true;
      } catch(e) { state=before; perkMessage='저장할 수 없어서 변경을 취소했어요.'; return false; }
    }
    function perkParks() {
      var rows=typeof o.perkParks==='function' ? o.perkParks(state) : [];
      return Array.isArray(rows)?rows.filter(function(p){return p&&typeof p.id==='string'&&typeof p.name==='string';}):[];
    }
    function perkParkLabel(id,rows) {
      var n=rows.filter(function(p){return p.id===id;})[0];
      return n ? n.name+' ('+n.id+')' : id||'미지정';
    }
    var perkPreview=null;
    function placementPreview(parent, park, ids, item, parks, example) {
      var f=add(parent,el('figure',null,'card')), host=doc.defaultView;
      var photo=host&&typeof host.n9CareerAssetSnapshot==='function'?host.n9CareerAssetSnapshot(park,item.id,ids,example):'';
      if(!photo){add(f,el('p','이 구장의 배치 사진을 불러오지 못했어요.','muted small'));return;}
      var img=add(f,el('img')), label=perkParkLabel(park,parks);
      img.setAttribute('src',photo);
      img.setAttribute('alt',label+' · '+item.label+(example?' 배치 예시':' 배치 사진'));
      img.setAttribute('width','672');img.setAttribute('height','384');
      img.style.cssText='display:block;width:100%;height:auto;border-radius:6px';
      add(f,el('figcaption',label+(example?' · 배치 예시':''),'muted small'));
    }
    var compactProperty=false, propertyDetails=null, ownedPropertyOnly=false, assetCategory='house';
    function propertyListing(card,i,loc,parks,stored,price) {
      var area=parks.filter(function(p){return p.id===loc;})[0];
      card.setAttribute('class','card listing-card');
      var body=add(card,el('div',null,'listing-heading'));
      var film=add(body,el('div',null,'listing-thumb '+(C.perks.isHouse(i.id)?'listing-house':'listing-tower')));
      film.setAttribute('aria-hidden','true');
      var content=add(body,el('div',null,'listing-info'));
      add(content,el('p',C.perks.isHouse(i.id)?'주거용 · 주택':'상업용 · 건물','listing-tag'));
      add(content,el('h3',i.label));
      add(content,el('p',loc?(area&&area.city?area.city+' · ':'')+perkParkLabel(loc,parks):stored?'현재 구장에 표시되지 않아요.':'구장 인근 · 매물 위치 선택','muted small'));
      add(content,el('strong',won(price),'listing-price'));
      return content;
    }
    // ---- 가상 주식(자산 탭): 오늘의 5종목·ETF·보유 목록, 종목 상세 차트, 매수·매도(일부 매도 포함) ----
    var stockTab='today', stockSel=null, stockSide='buy', stockQty=1, stockRange=60, stockMsg='';
    function comma(n){var s=String(Math.round(Math.abs(n))),out='';while(s.length>3){out=','+s.slice(-3)+out;s=s.slice(0,-3);}return (n<0?'-':'')+s+out;}
    function wonText(n){return comma(n)+'원';}
    function bigWon(n){var a=Math.round(Math.abs(n)),sg=n<0?'-':'';if(a>=1e8){var e=Math.floor(a/1e8),m=Math.floor((a%1e8)/1e4);return sg+comma(e)+'억'+(m?' '+comma(m)+'만':'')+'원';}if(a>=1e4){var r=a%1e4;return sg+comma(Math.floor(a/1e4))+'만'+(r?' '+comma(r):'')+'원';}return sg+comma(a)+'원';}
    function stockPrice(x,p){if(x.cur!=='USD')return wonText(p);var v=Math.round(p*100);return '$'+comma(Math.floor(v/100))+'.'+String(v%100).padStart(2,'0');}
    function pct(r){return (r>0?'+':'')+(Math.round(r*10000)/100).toFixed(2)+'%';}
    function tone(r){return r>0?' stk-up':r<0?' stk-down':'';}
    function stockChart(parent,pts){
      if(typeof doc.createElementNS!=='function'||pts.length<2){add(parent,el('p','시세가 아직 움직이지 않았어요. 이벤트를 진행하면 차트가 그려져요.','muted small'));return;}
      var W=320,H=150,lo=Math.min.apply(null,pts),hi=Math.max.apply(null,pts),span=hi-lo||1,ns='http://www.w3.org/2000/svg';
      var svg=doc.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 '+W+' '+H);svg.setAttribute('class','stk-chart');svg.setAttribute('role','img');
      svg.setAttribute('aria-label','최근 '+pts.length+'칸 시세 차트');
      var up=pts[pts.length-1]>=pts[0],col=up?'#ff5a5f':'#4d8dff',d='',area='';
      pts.forEach(function(v,i){var x=(i/(pts.length-1))*W,y=8+(1-(v-lo)/span)*(H-16);d+=(i?'L':'M')+x.toFixed(1)+' '+y.toFixed(1);});
      area=d+'L'+W+' '+H+'L0 '+H+'Z';
      [[area,{fill:col,'fill-opacity':'.12',stroke:'none'}],[d,{fill:'none',stroke:col,'stroke-width':'2','stroke-linejoin':'round'}]].forEach(function(z){var p=doc.createElementNS(ns,'path');p.setAttribute('d',z[0]);Object.keys(z[1]).forEach(function(k){p.setAttribute(k,z[1][k]);});svg.appendChild(p);});
      var base=doc.createElementNS(ns,'line'),by=8+(1-(pts[0]-lo)/span)*(H-16);base.setAttribute('x1','0');base.setAttribute('x2',String(W));base.setAttribute('y1',by.toFixed(1));base.setAttribute('y2',by.toFixed(1));base.setAttribute('stroke','currentColor');base.setAttribute('stroke-opacity','.25');base.setAttribute('stroke-dasharray','3 4');svg.appendChild(base);
      add(parent,svg);
      var lab=add(parent,el('div',null,'stk-axis'));add(lab,el('span','최저 '+stockPrice(C.stocks.info(stockSel),lo)));add(lab,el('span','최고 '+stockPrice(C.stocks.info(stockSel),hi)));
    }
    function stockRow(parent,id,h){
      var S=C.stocks,x=S.info(id),p=S.price(state,id),r=S.change(state,id);
      var b=add(parent,el('button',null,'stk-row'));b.setAttribute('type','button');b.setAttribute('data-act','stock-'+id);
      b.addEventListener('click',function(){if(busy)return;stockSel=id;stockSide=h?'sell':'buy';stockQty=1;stockMsg='';render();});
      var left=add(b,el('span',null,'stk-name'));add(left,el('strong',x.name));
      add(left,el('small',h?h.q+'주 · 평균 '+stockPrice(x,h.avg):(x.etf?(x.lev>1?'레버리지 '+x.lev+'배':x.lev<0?'인버스'+(x.lev<-1?' '+(-x.lev)+'배':''):'지수 추종')+' · ETF':(x.mk==='us'?'미국':'국내')+' · '+(SECTOR[x.sec]||x.sec))));
      var right=add(b,el('span',null,'stk-px'));
      if(h){add(right,el('strong',bigWon(h.value)));add(right,el('small',(h.gain>0?'+':'')+bigWon(h.gain)+' ('+pct(h.rate)+')','stk-chg'+tone(h.gain)));}
      else{add(right,el('strong',stockPrice(x,p)));add(right,el('small',pct(r),'stk-chg'+tone(r)));}
    }
    var SECTOR={semi:'반도체',soft:'소프트웨어',net:'인터넷',it:'IT기기',auto:'자동차',staple:'필수소비재',media:'미디어',tel:'통신',bio:'바이오',med:'의료기기',travel:'여행·항공',ind:'산업재',cons:'소비재',sec:'보안',fin:'금융',util:'전력·가스',energy:'에너지',battery:'2차전지',defense:'방산',power:'전력설비',ship:'조선·해운',steel:'철강·소재',ins:'보험',chem:'화학',game:'게임',food:'식품',build:'건설',etf:'ETF'};
    function stocksView(){
      var S=C.stocks,P=C.perks,pro=state.stage==='pro';
      S.ensure(state);
      var w=P.wallet(state),sum=S.summary(state);
      if(stockSel&&!S.info(stockSel))stockSel=null;
      if(stockSel){stockDetail(w,sum);return;}
      button(rootEl,'← 돌아가기','stocks-back',function(){stockSel=null;stockMsg='';go(state.stage==='retired'?'career':'home');},'btn ghost asset-back');
      var tabs0=add(rootEl,el('div',null,'stk-tabs'));
      button(tabs0,'부동산·차량','perk-tab-assets',function(){go('perks');},'btn ghost');
      button(tabs0,'주식','perk-tab-stocks',function(){},'btn primary').setAttribute('aria-pressed','true');
      add(rootEl,el('h1','주식'));
      var top=add(rootEl,el('section',null,'card stk-top'));
      add(top,el('p','총 자산 (현금 + 주식·부동산 평가)','muted small'));
      add(top,el('strong',bigWon(w.cashWon+sum.value+w.property*10000),'stk-big'));
      var grid=add(top,el('div',null,'stk-grid'));
      [['주문 가능',bigWon(w.cashWon),''],['주식 평가',bigWon(sum.value),''],['평가 손익',(sum.unrealized>0?'+':'')+bigWon(sum.unrealized)+' ('+pct(sum.rate)+')',tone(sum.unrealized)],['누적 손익',(sum.total>0?'+':'')+bigWon(sum.total),tone(sum.total)]].forEach(function(c){
        var d=add(grid,el('div'));add(d,el('small',c[0],'muted'));add(d,el('b',c[1],c[2].trim()||null));
      });
      if(stockMsg){var m=add(rootEl,el('p',stockMsg,'notice'));m.setAttribute('role','status');}
      var tabs=add(rootEl,el('div',null,'stk-seg'));
      [['today','오늘의 종목'],['etf','ETF'],['hold','보유 '+sum.rows.length]].forEach(function(t){
        var b=button(tabs,t[1],'stock-tab-'+t[0],function(){stockTab=t[0];stockMsg='';render();},stockTab===t[0]?'btn primary':'btn ghost');b.setAttribute('aria-pressed',String(stockTab===t[0]));
      });
      var box=add(rootEl,el('section',null,'card stk-list'));
      if(stockTab==='today'){
        add(box,el('p',pro?'이벤트를 누를 때마다 시세가 바뀌고, 매수할 수 있는 5종목도 새로 떠요.':'은퇴 뒤에는 시세가 멈춰요. 보유 종목 매도만 할 수 있어요.','muted small'));
        if(pro)S.offers(state).forEach(function(id){stockRow(box,id,null);});
      } else if(stockTab==='etf'){
        add(box,el('p','지수 추종·레버리지·인버스 ETF는 언제든 살 수 있어요. 레버리지는 하루 수익률을 배수로 따라가요.','muted small'));
        S.etfs().forEach(function(x){stockRow(box,x.id,null);});
      } else {
        if(!sum.rows.length)add(box,el('p','보유한 종목이 없어요.','muted small'));
        sum.rows.forEach(function(h){stockRow(box,h.id,h);});
        if(sum.rows.length)add(box,el('p','실현 손익 '+(sum.realized>0?'+':'')+bigWon(sum.realized),'small'+tone(sum.realized)));
      }
      var trades=S.clean(state.stocks).trades.slice(-8).reverse();
      if(trades.length){
        var hist=add(rootEl,el('section',null,'card'));add(hist,el('h3','최근 거래'));
        trades.forEach(function(t){add(hist,el('p',(t.side==='b'?'매수 ':'매도 ')+S.info(t.id).name+' '+t.q+'주 · '+bigWon(t.w),'small'+(t.side==='b'?' stk-up':' stk-down')));});
      }
      add(rootEl,el('p','가상 종목 · 시작 가격: '+(S.basis()||'추정 시세')+' 기준. 미국 종목 환율: $1 = ' +comma(S.fx())+'원 고정.','muted small'));
    }
    function stockDetail(w,sum){
      var S=C.stocks,P=C.perks,x=S.info(stockSel),p=S.price(state,stockSel),r=S.change(state,stockSel),pro=state.stage==='pro';
      var h=sum.rows.filter(function(z){return z.id===stockSel;})[0]||null;
      button(rootEl,'← 목록','stock-close',function(){stockSel=null;stockMsg='';render();},'btn ghost');
      var head=add(rootEl,el('section',null,'card stk-head'));
      add(head,el('p',x.etf?'ETF':(x.mk==='us'?'미국':'국내')+' · '+(SECTOR[x.sec]||x.sec),'muted small'));
      add(head,el('h1',x.name));
      add(head,el('strong',stockPrice(x,p),'stk-big'));
      add(head,el('span',' '+pct(r)+' (직전 이벤트 대비)','stk-chg'+tone(r)));
      if(x.cur==='USD')add(head,el('p','약 '+bigWon(S.priceWon(state,stockSel))+' (1달러=' +comma(S.fx())+'원)','muted small'));
      var ranges=add(head,el('div',null,'stk-seg'));
      [[20,'최근 20'],[60,'최근 60'],[400,'전체']].forEach(function(z){var b=button(ranges,z[1],'stock-range-'+z[0],function(){stockRange=z[0];render();},stockRange===z[0]?'btn primary':'btn ghost');b.setAttribute('aria-pressed',String(stockRange===z[0]));});
      stockChart(head,S.series(state,stockSel,stockRange));
      if(h){
        var mine=add(rootEl,el('section',null,'card'));add(mine,el('h3','내 보유'));
        var g=add(mine,el('div',null,'stk-grid'));
        [['보유 수량',h.q+'주',''],['평균 단가',stockPrice(x,h.avg),''],['평가 금액',bigWon(h.value),''],['수익률',pct(h.rate),tone(h.rate)],['평가 손익',(h.gain>0?'+':'')+bigWon(h.gain),tone(h.gain)],['매수 금액',bigWon(h.cost),'']].forEach(function(c){var d=add(g,el('div'));add(d,el('small',c[0],'muted'));add(d,el('b',c[1],c[2].trim()||null));});
      }
      if(stockMsg){var m=add(rootEl,el('p',stockMsg,'notice'));m.setAttribute('role','status');}
      var canBuy=pro&&S.canBuy(state,stockSel), canSell=!!h;
      if(stockSide==='buy'&&!canBuy)stockSide=canSell?'sell':'buy';
      var order=add(rootEl,el('section',null,'card stk-order'));
      var side=add(order,el('div',null,'stk-seg'));
      var bb=button(side,'매수','stock-side-buy',function(){stockSide='buy';stockQty=1;render();},stockSide==='buy'?'btn stk-buy':'btn ghost');bb.disabled=!canBuy;
      var sb=button(side,'매도','stock-side-sell',function(){stockSide='sell';stockQty=1;render();},stockSide==='sell'?'btn stk-sell':'btn ghost');sb.disabled=!canSell;
      if(!canBuy&&!canSell){add(order,el('p',pro?'오늘의 5종목, ETF, 보유 종목만 살 수 있어요. 이벤트를 진행하면 새 종목이 떠요.':'은퇴 뒤에는 새로 살 수 없어요.','muted small'));}
      else{
        var max=stockSide==='buy'?S.maxBuy(state,stockSel,w.cashWon):h.q;
        stockQty=Math.max(1,Math.min(stockQty,Math.max(1,max)));
        add(order,el('p',stockSide==='buy'?'주문 가능 '+bigWon(w.cashWon)+' · 최대 '+comma(max)+'주':'매도 가능 '+comma(max)+'주','muted small'));
        var step=add(order,el('div',null,'stk-step'));
        button(step,'−','stock-minus',function(){stockQty=Math.max(1,stockQty-1);render();},'btn ghost');
        var inp=add(step,el('input'));inp.setAttribute('type','number');inp.setAttribute('inputmode','numeric');inp.setAttribute('min','1');inp.setAttribute('max',String(Math.max(1,max)));inp.value=String(stockQty);inp.setAttribute('aria-label','주문 수량');inp.setAttribute('data-act','stock-qty');
        add(step,el('span','주','small'));
        button(step,'+','stock-plus',function(){stockQty=Math.min(Math.max(1,max),stockQty+1);render();},'btn ghost');
        var quick=add(order,el('div',null,'stk-quick'));
        [['10%',.1],['25%',.25],['50%',.5],['최대',1]].forEach(function(z){button(quick,z[0],'stock-q-'+z[0],function(){stockQty=Math.max(1,Math.floor(max*z[1]));render();},'btn ghost');});
        var est=add(order,el('p','','small'));
        var show=function(){var q=Math.floor(Number(inp.value));est.textContent=Number.isSafeInteger(q)&&q>0?'예상 '+(stockSide==='buy'?'매수':'매도')+' 금액 '+bigWon(S.priceWon(state,stockSel)*q):'수량을 1 이상으로 입력해 주세요.';};
        inp.addEventListener('input',show);show();
        var ok=button(order,stockSide==='buy'?'매수 주문':'매도 주문','stock-confirm',function(){
          var q=Math.floor(Number(inp.value)),before=Object.assign({},state),res=null;
          if(!Number.isSafeInteger(q)||q<1){stockMsg='수량을 다시 확인해 주세요.';render();return;}
          res=stockSide==='buy'?S.buy(state,stockSel,q,P.wallet(state).cashWon):S.sell(state,stockSel,q);
          perkMessage='';
          if(res&&savePerkUpdate(before)){
            stockMsg=stockSide==='buy'?x.name+' '+comma(q)+'주 매수 · '+bigWon(res.cost):x.name+' '+comma(q)+'주 매도 · '+bigWon(res.got)+' (손익 '+(res.gain>0?'+':'')+bigWon(res.gain)+')';
            if(stockSide==='sell'&&!S.holding(state,stockSel))stockSide='buy';
            stockQty=1;
          } else stockMsg=perkMessage||(stockSide==='buy'?'잔액이 부족하거나 지금은 살 수 없는 종목이에요.':'보유 수량을 확인해 주세요.');
          render();
        },stockSide==='buy'?'btn stk-buy':'btn stk-sell');
        ok.disabled=!store||max<1;
      }
      button(rootEl,'돌아가기','stocks-back',function(){stockSel=null;stockMsg='';go(state.stage==='retired'?'career':'home');});
    }
    function perksView() {
      var P=C.perks;
      var w=P.wallet(state), hidden=P.clean(state.perks).storedHouses||[], parks=perkParks(), parkIds=parks.map(function(p){return p.id;});
      // 돌아가기는 맨 위(목록이 길어 맨 아래까지 내려야 했음, 사용자 요청 2026-12-18)
      button(rootEl,'← 돌아가기','perks-back',function(){perkAsk=null;perkPreview=null;perkMessage='';ownedPropertyOnly=false;assetCategory='house';propertyDetails=null;go(state.stage==='retired'?'career':'home');},'btn ghost asset-back');
      if(C.stocks&&C.stocks.ready()){
        var ptabs=add(rootEl,el('div',null,'stk-tabs'));
        button(ptabs,'부동산·차량','perk-tab-assets',function(){},'btn primary').setAttribute('aria-pressed','true');
        button(ptabs,'주식','perk-tab-stocks',function(){perkAsk=null;perkPreview=null;perkMessage='';stockSel=null;ownedPropertyOnly=false;assetCategory='house';propertyDetails=null;go('stocks');},'btn ghost');
      }
      add(rootEl,el('h1',ownedPropertyOnly?'보유 부동산':'내 자산'));
      var sum0=assetSum();
      var displayStyle=add(rootEl,el('style'));
      displayStyle.textContent='.career-app .asset-overview{word-break:keep-all}.career-app .asset-overview h2{margin:.35rem 0 .6rem}.career-app .asset-overview .asset-hero-title{background:rgba(80,139,179,.18);padding:.65rem .75rem;border-radius:8px}.career-app .asset-readout{display:flex;justify-content:space-between;gap:.5rem;padding:.45rem .1rem;border-bottom:1px solid rgba(129,158,183,.42)}.career-app .asset-readout b{white-space:nowrap;font-variant-numeric:tabular-nums}.career-app .asset-balance-bar{display:flex;gap:3px;margin:.65rem 0 .4rem}.career-app .asset-balance-bar span{height:7px;border-radius:3px}.career-app .asset-categories{display:grid;grid-template-columns:repeat(auto-fit,minmax(5.25rem,1fr));gap:.45rem;margin:.65rem 0}.career-app .asset-categories button{min-height:44px;margin:0}.career-app .asset-categories button:focus-visible{outline:2px solid currentColor;outline-offset:2px}';
      function assetRow(parent,label,value){
        var row=add(parent,el('div',null,'asset-readout'));
        add(row,el('span',label));add(row,el('b',value));
      }
      function showOwned(owned){
        ownedPropertyOnly=owned;if(owned&&assetCategory==='other')assetCategory='house';perkAsk=null;perkPreview=null;propertyDetails=null;perkMessage='';render();
        var next=rootEl.querySelector('[data-act="'+(owned?'perk-all-assets':'perk-owned-properties')+'"]');
        if(next)next.focus();
      }
      var ownedRealty=P.items.filter(function(i){return P.isProperty(i.id)&&w.owned.indexOf(i.id)!==-1;});
      var hero=add(rootEl,el('section',null,'card asset-overview'));
      hero.setAttribute('data-asset','total');
      add(hero,el('h2',(ownedPropertyOnly?'부동산 평가액 ':'총 자산 ')+won(ownedPropertyOnly?sum0.property:sum0.total),'asset-hero-title'));
      if(!ownedPropertyOnly){
        var bars=add(hero,el('div',null,'asset-balance-bar'));bars.setAttribute('aria-hidden','true');
        [sum0.cash,sum0.stock,sum0.property].forEach(function(n,j){if(n>0){var bar=add(bars,el('span'));bar.style.flex=String(n);bar.style.background=['#a8ebee','#85a9cb','#e0b692'][j];}});
        assetRow(hero,'사용 가능 현금',won(w.balance));
        if(w.signing)assetRow(hero,'누적 계약금',won(w.signing));
        if(w.incentive)assetRow(hero,'누적 인센티브',won(w.incentive));
        assetRow(hero,'주식 평가액',won(sum0.stock));
        assetRow(hero,'부동산 평가액',won(sum0.property));
        if(w.rental)assetRow(hero,'누적 임대료',won(w.rental));
        button(hero,'보유 부동산 보기','perk-owned-properties',function(){showOwned(true);},'btn primary');
      }else{
        add(hero,el('p',ownedRealty.length?'보유 '+ownedRealty.length+'건':'보유 부동산 없음','muted small'));
        if(w.rental)assetRow(hero,'누적 임대료',won(w.rental));
        button(hero,'자산 요약으로','perk-all-assets',function(){showOwned(false);},'btn ghost');
      }
      var categories=[['house','주택'],['building','빌딩']];
      if(!ownedPropertyOnly)categories.push(['other','차량·기타']);
      var categoryBar=add(rootEl,el('div',null,'asset-categories'));
      categoryBar.setAttribute('role','group');
      categoryBar.setAttribute('aria-label','자산 분류');
      categories.forEach(function(cat){
        var action='perk-category-'+cat[0], selected=assetCategory===cat[0];
        var tab=button(categoryBar,cat[1],action,function(){
          if(selected)return;
          assetCategory=cat[0];perkAsk=null;perkPreview=null;propertyDetails=null;perkMessage='';render();
          var next=rootEl.querySelector('[data-act="'+action+'"]');
          if(next)next.focus({preventScroll:true});
        },selected?'btn primary':'btn ghost');
        tab.setAttribute('aria-pressed',String(selected));
      });
      var building=assetCategory==='building', other=assetCategory==='other';
      var listed=(ownedPropertyOnly?ownedRealty:P.items).filter(function(i){
        return other?!P.isProperty(i.id):P.isProperty(i.id)&&(building!==P.isHouse(i.id));
      });
      if(!ownedPropertyOnly&&!other)button(rootEl,compactProperty?'매물 카드로 보기':'기존 목록으로 보기','perk-view-toggle',function(){compactProperty=!compactProperty;propertyDetails=null;perkAsk=null;render();},'btn ghost listing-toggle');
      if(!ownedPropertyOnly&&!compactProperty&&!other)add(rootEl,el('h2',building?'구장 주변 빌딩':'구장 주변 주택','listing-title'));
      if(perkMessage) { var msg=add(rootEl,el('p',perkMessage,'notice')); msg.setAttribute('role','status'); }
      var listings=add(rootEl,el('section'));
      listings.setAttribute('aria-label',other?'차량 및 기타 자산':building?'빌딩 목록':'주택 목록');
      if(!listed.length)add(listings,el('p',building?'보유한 빌딩이 없어요.':'보유한 주택이 없어요.','muted small'));
      listed.forEach(function(i){
        var card=add(listings,el('article',null,'card'));
        var have=w.owned.indexOf(i.id)!==-1, stored=hidden.indexOf(i.id)!==-1, askHere=perkAsk===i.id;
        var housePark=typeof o.perkHomePark==='function'?o.perkHomePark(state):null;
        var property=P.isProperty(i.id), follow=property||i.id==='gt', placeable=P.isPlaceable(i.id)&&!follow, loc=property?housePark:i.id==='gt'?(housePark&&housePark!=='gwangju'?housePark:null):P.location(state.perks,i.id), legacy=have&&placeable&&!loc;
        var allowedParks=i.id==='gt'?parks.filter(function(p){return p.id!=='gwangju';}):parks;
        var allowedIds=i.id==='gt'?allowedParks.map(function(p){return p.id;}):parkIds;
        var styled=property&&!compactProperty, price=P.propertyPrice(state,i.id);
        if(styled) propertyListing(card,i,stored?null:loc,parks,stored,price);
        else { add(card,el('h3',i.label+' · '+won(price))); add(card,el('p',i.text,'muted small')); }
        if(styled&&!askHere&&!have&&state.stage==='pro'){
          var details=propertyDetails===i.id;
          button(card,details?'매물 상세 닫기':'매물 상세','perk-details-'+i.id,function(){propertyDetails=details?null:i.id;render();},'btn ghost listing-details');
          if(!details)return;
          add(card,el('p',i.text,'muted small'));
        }
        if(property&&!P.isHouse(i.id))add(card,el('p','다음 시즌부터 시즌 말 시세의 3%를 임대료로 받습니다.','muted small'));
        if(have&&property){
          var lot=(P.clean(state.perks).lots||{})[i.id], basis=lot?lot.cost:i.cost, diff=price-basis;
          if(ownedPropertyOnly){
            assetRow(card,'현재 시세',won(price));assetRow(card,lot?'매입가':'기존 기준가',won(basis));
            assetRow(card,'평가손익',(diff<0?'−':diff>0?'+':'')+won(Math.abs(diff)));
          }
        }
        if(have) add(card,el('p','보유 중'+(stored?' · 수납 중':i.id==='gt'&&!loc?' · 챔필에서는 보이지 않아요':(follow||placeable||i.id==='yacht'||i.id==='car')?' · '+perkParkLabel(loc,parks):''),'chip'));
        if(i.id==='gt'&&!have) add(card,el('p','전시 위치: 현재 홈구장 · 이적하면 새 홈구장으로 옮겨요','muted small'));
        if(have&&(P.isStorable?P.isStorable(i.id):P.isHouse(i.id))){
          var action='perk-storage-'+i.id;
          var toggle=button(card,stored?'구장에 다시 표시':'수납',action,function(){
            var before=Object.assign({},state);
            perkMessage='';
            if(P.storeHouse(state,i.id,!stored)&&savePerkUpdate(before)){
              perkMessage=i.label+(stored?' · 홈구장에 다시 표시합니다.':' · 수납했어요. 보유 상태는 그대로예요.');
              if(!stored&&perkPreview===i.id)perkPreview=null;
            }
            render();
            var next=rootEl.querySelector('[data-act="'+action+'"]');
            if(next)next.focus({preventScroll:true});
          },'btn ghost');
          toggle.disabled=!store;
          toggle.setAttribute('aria-label',i.label+' '+(stored?'구장에 다시 표시':'수납'));
        }
        if(have&&i.id==='car'&&P.clean(state.perks).carPrize)add(card,el('p','챔필 홈런존 증정','chip'));
        if(have&&i.id==='gt'&&P.clean(state.perks).gtPrize)add(card,el('p','홈런존 증정','chip'));
        var previewPark=loc||(!have?(i.id==='car'?'gwangju':i.id==='yacht'?'oracle':null):null);
        var showAsset=!!previewPark&&!stored&&(have||state.stage==='pro');
        var placed=showAsset?P.backdrop(Object.assign({},state,{stage:'pro'}),previewPark,housePark):[];
        if(showAsset&&(!have||placed.indexOf(i.id)>=0)){
          button(card,perkPreview===i.id?'배치 미리보기 닫기':have?'배치 미리보기':'배치 예시','perk-preview-'+i.id,function(){perkPreview=perkPreview===i.id?null:i.id;render();},'btn ghost');
          if(perkPreview===i.id)placementPreview(card,previewPark,have?placed:[i.id],i,parks,!have);
        }
        if(i.id==='car'&&!have) add(card,el('p','전시 위치: '+perkParkLabel(loc||'gwangju',parks)+' 우측 홈런존','muted small'));
        if(i.id==='yacht'&&!have) add(card,el('p','전시 위치: 오라클 파크 (oracle)','muted small'));
        if(have&&!legacy || state.stage!=='pro'&&!legacy) return;
        if(legacy&&!askHere) add(card,el('p','예전 저장에 구장 정보가 없어요. 추가 비용 없이 한 번 설정할 수 있어요.','muted small'));
        if(askHere) {
          var sel=null;
          if(placeable){
            var label=add(card,el('label',null,'field'));
            add(label,el('span',styled?'매물 위치 · 구장 선택':'전시할 구장 (구장 ID)','small'));
            sel=add(label,el('select'));
            sel.setAttribute('data-act','perk-park-'+i.id);
            var empty=add(sel,el('option','구장을 선택하세요'));empty.setAttribute('value','');
            allowedParks.forEach(function(p){var op=add(sel,el('option',perkParkLabel(p.id,parks)));op.setAttribute('value',p.id);});
          }
          var msg=add(card,el('p',legacy?'추가 비용 없이 구장을 지정해요.':won(price)+'을(를) 게임 연봉에서 사용할까요?','small'));
          var confirm=button(card,legacy?'무료 지정 확정':'구매 확정','perk-confirm-'+i.id,function(){
            var before=Object.assign({},state), at=follow?housePark:sel?sel.value:null;
            perkAsk=null;perkMessage='';
            var ok=legacy?P.assign(state,i.id,at,allowedIds):P.purchase(state,i.id,at,allowedIds);
            perkMessage=ok&&savePerkUpdate(before)?i.label+(legacy?' 위치 지정 완료':' 구매 완료')+(at?' · '+perkParkLabel(at,parks):''):(perkMessage||'구장, 잔액 또는 보유 상태를 다시 확인해 주세요.');
            render();
          },'btn primary');
          if(sel){
            confirm.disabled=true;
            sel.addEventListener('change',function(){
              confirm.disabled=allowedIds.indexOf(sel.value)===-1;
              msg.textContent=(legacy?'무료 지정: ':'게임 연봉 '+won(price)+' 사용 · ')+perkParkLabel(sel.value,parks)+' · 확정 후 변경할 수 없어요.';
            });
          }
          button(card,'취소','perk-cancel',function(){perkAsk=null;render();},'btn ghost');
        } else {
          var b=button(card,legacy?'구장 지정':w.balance<price?'연봉 부족':styled?'구매 조건 확인':'구매하기','perk-buy-'+i.id,function(){perkAsk=i.id;perkMessage='';render();});
          b.disabled=(!legacy&&w.balance<price)||!store||(placeable&&!allowedParks.length)||(property&&allowedIds.indexOf(housePark)<0);
        }
      });
    }
    var seasonExtraTab=null, seasonExtraAsk=null, seasonExtraState=null, seasonExtraNo=null;
    // 선택창은 경기 시작 전에 보이되, 시즌을 진행했다고 해서 기존 계약·장비 기능을 막지 않는다.
    function seasonExtras(parent, early, compact) {
      if(!C.perks||!state||state.stage!=='pro'||!state.season)return;
      var owner=state, scheduled=state.season, no=state.seasonNo;
      function isCurrent(){return !busy&&(view==='home'||view==='seasonEnd')&&state===owner&&state.season===scheduled&&state.seasonNo===no;}
      if(seasonExtraState!==owner||seasonExtraNo!==no){
        seasonExtraState=owner;seasonExtraNo=no;seasonExtraTab=null;seasonExtraAsk=null;
      }
      var P=C.perks,w=P.wallet(state),section=add(parent,el('section',null,compact?'card career-season-panel':'card'));
      section.setAttribute('data-act','season-extras');
      var ended=!!(compact&&scheduled.phase==='end');
      var head=compact?add(section,el('div',null,'career-season-head')):section;
      add(head,el('h3',compact?'시즌 관리':early?'새 시즌 준비':'시즌 관리'));
      var waitLeague=state.offer&&(state.offer.kind==='abroad'||state.offer.kind==='market');
      var sponsors=waitLeague&&!w.adNow?[]:P.sponsorOffers(state);
      var actions=add(head,el('div',null,compact?'career-season-toggles':'row'));
      function toggleAction(id,label,done){
        var b=button(actions,label,'season-extra-'+id,function(){
          if(!isCurrent())return;
          seasonExtraTab=seasonExtraTab===id?null:id;
          seasonExtraAsk=null;perkMessage='';renderInPlace();
          var next=rootEl.querySelector('[data-act="season-extra-'+id+'"]');
          if(next&&typeof next.focus==='function')next.focus({preventScroll:true});
        },compact?'btn ghost career-season-toggle':'btn ghost');
        b.setAttribute('aria-expanded',seasonExtraTab===id?'true':'false');
        b.setAttribute('aria-controls','career-season-'+id+'-detail');
        if(compact){
          var mark=add(b,el('span',done?'✓':'×',done?'career-check yes':'career-check'));
          mark.setAttribute('aria-hidden','true');
          b.setAttribute('aria-label',id==='gear'?'시즌 장비 '+(done?'장착 완료':'미장착'):'광고 '+(done?'계약 완료':'미계약'));
        } else b.style.minHeight='44px';
      }
      toggleAction('gear',compact?'장비':'시즌 장비 상점'+(w.gearNow?' · 장착 완료':''),!!w.gearNow);
      toggleAction('ad',compact?'광고':'광고 계약'+(w.adNow?' · 계약 완료':waitLeague?' · 구단 계약 후':sponsors.length?' · 제안 '+sponsors.length+'건':' · 제안 없음'),!!w.adNow);
      if(compact) seasonSnapshot(section,compact);
      if(perkMessage&&seasonExtraTab){var msg=add(section,el('p',perkMessage,'notice'));msg.setAttribute('role','status');}
      if(!seasonExtraTab)return;
      var panel=add(section,el('div'));
      panel.setAttribute('data-act','season-'+seasonExtraTab+'-panel');
      panel.setAttribute('id','career-season-'+seasonExtraTab+'-detail');
      if(ended&&(seasonExtraTab==='gear'?!w.gearNow:!w.adNow)){
        add(panel,el('p','이번 시즌은 종료됐어요. 다음 시즌 준비에서 다시 고를 수 있어요.','muted small'));
        return;
      }
      if(seasonExtraTab==='gear'){
        var storeSection=panel;
        add(storeSection,el('p','매 시즌 네 가지 중 하나만 구매할 수 있어요. 효과는 이번 시즌 경기에서만 적용됩니다.','muted small'));
        P.offers(state).forEach(function(g){
          var card=add(storeSection,el('article',null,'card'));
          add(card,el('h3',g.label));add(card,el('p',({basic:'능력치',judgment:'판정 보정',trade:'장단점'})[g.kind]+' · '+won(g.cost),'chip'));add(card,el('p',P.gearLabel(g),'small'));
          var key='gear-'+g.id;
          if(w.gearNow){if(w.gearNow===g.id)add(card,el('p','이번 시즌 적용 중','chip'));return;}
          if(seasonExtraAsk!==key){
            var chooseGear=button(card,w.balance<g.cost?'게임 머니 부족':'구매 확인','gear-buy-'+g.id,function(){seasonExtraAsk=key;perkMessage='';renderInPlace();});
            chooseGear.disabled=!store||w.balance<g.cost;
            return;
          }
          button(card,'구매 확정','gear-confirm-'+g.id,function(){
            if(!isCurrent()||seasonExtraAsk!==key)return;
            var before=Object.assign({},state), ok=P.buyGear(state,g.id);
            seasonExtraAsk=null;perkMessage='';
            if(ok&&savePerkUpdate(before))perkMessage=g.label+' 구매 완료 · '+P.gearLabel(g);
            else if(!perkMessage)perkMessage='구매할 수 없어요. 이번 시즌 구매 내역과 잔액을 확인해 주세요.';
            seasonExtraState=state;renderInPlace();
          },'btn primary');
          button(card,'취소','gear-cancel',function(){seasonExtraAsk=null;renderInPlace();},'btn ghost');
        });
      }else{
        var adBox=panel;
        var ads=P.sponsorOffers(state);
        add(adBox,el('p','인기 55·70·85·95부터 지역·중견·전국 대형·최상위 광고가 열려요. 여론 62 이상이면 같은 스폰서가 재계약을 제안할 수 있어요.','muted small'));
        if(waitLeague&&!w.adNow){add(adBox,el('p','소속 리그에 따라 제안이 달라져요. 구단 계약 후 광고를 고를 수 있어요.','muted small'));return;}
        if(w.adNow){
          var signed=w.adNow;
          add(adBox,el('p',signed.label+' · '+won(signed.pay)+' 지급 완료','chip'));
          if(signed.sponsor)add(adBox,el('p',signed.sponsor+' · '+signed.size+' · '+signed.market,'muted small'));
        } else if(!ads.length)add(adBox,el('p','이번 시즌 받을 수 있는 제안이 없어요.','muted small'));
        else ads.forEach(function(ad){
          var card=add(adBox,el('article',null,'card'));
          add(card,el('h3',ad.label));
          add(card,el('p',ad.sponsor+' · '+ad.size+' · '+ad.market,'small'));
          add(card,el('p','이번 시즌 1회 '+won(ad.pay)+' (게임 머니)','muted small'));
          var ask='sponsor:'+ad.id;
          if(seasonExtraAsk!==ask)button(card,ad.renew?'재계약 검토':'제안 확인','sponsor-open-'+ad.id,function(){seasonExtraAsk=ask;renderInPlace();});
          else{
            add(card,el('p','확정하면 이번 시즌 다른 광고는 계약할 수 없어요.','muted small'));
            button(card,'계약 확정','sponsor-confirm-'+ad.id,function(){
              if(!isCurrent()||seasonExtraAsk!==ask||state.offer&&(state.offer.kind==='abroad'||state.offer.kind==='market'))return;
              var before=Object.assign({},state), ok=P.signSponsor(state,ad.id);
              seasonExtraAsk=null;perkMessage='';
              if(ok&&savePerkUpdate(before))perkMessage=ad.label+' 계약 완료 · '+won(ad.pay)+' 지급';
              else if(!perkMessage)perkMessage='광고 계약을 갱신할 수 없어요.';
              seasonExtraState=state;renderInPlace();
            },'btn primary').disabled=!store;
            button(card,'취소','sponsor-cancel-'+ad.id,function(){seasonExtraAsk=null;renderInPlace();},'btn ghost');
          }
        });
      }
    }
    function uniquePick(parent) {
      var native=typeof F.nativeChoices==='function'?F.nativeChoices(state):[];
      if(native.length){
        var pickCard=add(parent || rootEl,el('article',null,'card notice trait-pick'));
        add(pickCard,el('h3','고유 기술 선택'));
        add(pickCard,el('p','기존 선수의 고유 기술 후보 '+native.length+'개 중 하나를 골라요.','muted small'));
        native.forEach(function(name,i){
          var b=button(pickCard,'','pick-native-'+i,function(){
            var before=Object.assign({},state);
            perkMessage='';
            if(F.pickNative(state,name))savePerkUpdate(before);
            render();
          },'trait-opt');
          if(typeof o.nativeSkillIcon==='function'){var star=o.nativeSkillIcon(34);if(star){star.removeAttribute('data-t');star.setAttribute('aria-hidden','true');add(b,star);}}
          var detail=add(b,el('span'));
          add(detail,el('b',name));
          add(detail,el('small',typeof o.nativeSkillDesc==='function'?o.nativeSkillDesc(name):''));
        });
        if(perkMessage)add(pickCard,el('p',perkMessage,'warn'));
        return;
      }
      if(!C.perks||!state.skillChoice) return;
      var P=C.perks, cat=A.skillCatalog(), c=P.cleanChoice(state.skillChoice,cat);
      if(!c) return;
      var card=add(parent || rootEl,el('article',null,'card notice'));
      add(card,el('h3',c.replace?'고유 기술 다시 선택':'고유 기술 선택'));
      add(card,el('p',c.replace?'기존 기술의 적용 조건을 더 이상 충족하지 않아요.':'후보 중 하나를 골라 선수의 고유 기술로 장착하세요.','muted small'));
      c.ids.forEach(function(id,i){
        var skill=P.find(cat,id);
        if(!P.active(skill,state.player)) return;
        var b=button(card,'★ '+(i+1)+'번 · '+P.modsText(skill,state.player),'pick-unique-'+id,function(){
          var before=Object.assign({},state,{player:Object.assign({},state.player)});
          perkMessage='';
          if(P.choose(state,id,cat)) savePerkUpdate(before);
          render();
        });
      });
      if(perkMessage) add(card,el('p',perkMessage,'warn'));
    }

    var quickAt = -Infinity;
    function quickScreen(v) {
      go(v);
      var tree = rootEl.getRootNode ? rootEl.getRootNode() : null;
      if (tree && tree.host) tree.host.scrollTop = 0;
    }
    function doneQuick(r, game) {
      quickAt = Date.now();
      busy = false;
      last = r.kind === 'settled' ? { quick: r, title: game || null } : null;
      persist();
      if (r.kind === 'event') { quickScreen('event'); return; }
      if (last && r.res) {
        last.res = r.res;
        last.before = r.before;
        last.name = state.player.name;
        quickScreen('seasonEnd');
        return;
      }
      go('home');
    }
    function playQuick(control) {
      if (view !== 'home' || state.quickMode !== true || Date.now() - quickAt < 500) return;
      busy = true;
      control.disabled = true;
      control.textContent = '시즌 진행 중…';
      defer(function () {
        try { doneQuick(F.quickSeason(state)); }
        catch (e) { fail(e); }
      });
    }

    function quickControl(row) {
      var s = state.season, grade = state.hs.grade, season = state.seasonNo;
      var next = button(row, '다음 시즌으로', 'quick-season', function () {
        if (state.season === s && state.seasonNo === season && state.hs.grade === grade) playQuick(next);
      }, 'btn gold');
    }

    function quickSummary() {
      if (!last || !last.quick) return;
      var box = add(rootEl, el('div', null, 'card quick-season'));
      box.setAttribute('role', 'status');
      if (last && last.quick) {
        var q = last.quick, stats = [];
        add(box, el('p', (q.grade ? '고교 ' + q.grade + '학년' : '프로 ' + seasonCaption(q.season, q.row && q.row.year)) + ' 종료' + (q.row && q.row.champ ? ' · 우승' : ''), 'big'));
        Object.keys(q.growth || {}).forEach(function (k) {
          var d = q.growth[k];
          if (d && STAT[k]) stats.push(STAT[k] + ' ' + (d > 0 ? '+' : '') + d);
        });
        add(box, el('p', '스탯 변화: ' + (stats.length ? stats.join(' · ') : '없음'), 'muted'));
        var moods = Object.keys(q.status || {}).filter(function (k) { return STATUS[k] && q.status[k]; }).map(function (k) { return STATUS[k] + ' ' + (q.status[k] > 0 ? '+' : '') + q.status[k]; });
        if (moods.length) add(box, el('p', '평판 변화: ' + moods.join(' · '), 'muted'));
        if (typeof q.balance === 'number') add(box, el('p', '누적 자산 ' + won(q.balance) + ' · 결산 시 변화 ' + (q.assetGain>=0?'+':'−') + won(Math.abs(q.assetGain)), 'muted'));
        if (q.res && q.res.incentivePaid) add(box,el('p','성과 인센티브 입금 '+won(q.res.incentivePaid),'notice'));
        if (q.res && q.res.rent) add(box, el('p','빌딩 임대료 입금 '+won(q.res.rent),'notice'));
        if (last.title) quickRecap(box, last.title);
      }
    }

    function quickRecap(parent, game) {
      var card = add(parent, el('div', null, 'card quick-result'));
      card.setAttribute('role', 'status');
      var stage = STAGE[game.stage] + ' ' + game.number + '차전';
      var label = game.champion ? '우승' : game.eliminated ? '탈락' : '';
      stage += ' · ' + game.wins + '승 ' + game.losses + '패';
      add(card, el('p', stage + (label ? ' · ' + label : ''), 'muted small'));
      add(card, el('h2', teamName(game.team) + ' ' + game.runs + ' : ' + game.against + ' ' + teamName(game.opponent)));
      var b = game.line && game.line.bat, p = game.line && game.line.pit, stat = [];
      if (b) stat.push((b.ab || 0) + '타수 ' + (b.h || 0) + '안타' + (b.hr ? ' ' + b.hr + '홈런' : '') + ' ' + (b.rbi || 0) + '타점' + (b.bb ? ' ' + b.bb + '볼넷' : ''));
      if (p) stat.push(cell('ip', C.records.pitcherRates(p).ip) + '이닝 ' + (p.so || 0) + '탈삼진 ' + (p.r || 0) + '실점' + (p.sv ? ' 세이브' : p.w ? ' 승리' : ''));
      add(card, el('div', stat.join(' · ') || '출전 기록 없음'));
    }

    function assetButton(row) {
      if (!C.perks) return;
      var amount=won(assetSum().total);
      if (!/원$/.test(amount)) amount+='원';
      var action=button(row,'','perks-open',function(){go('perks');},'btn ghost career-asset-action');
      add(action,el('span','내 자산'));
      var value=add(action,el('strong',amount,'career-asset-amount'));
      if(amount.length>15) value.className+=' compact';
    }

    function seasonActionRow(s, fast, synth) {
      var actions = add(rootEl, el('div', null, 'row career-actions'));
      actions.setAttribute('data-menu', 'season-actions');
      assetButton(actions);
      if (fast) quickControl(actions);
      else if (s.phase === 'end') button(actions, '시즌 결산', 'finish', finish, 'btn primary');
      else if(F.stoveDue&&F.stoveDue(state))button(actions,'스토브리그 진행','play',play,'btn primary');
      else button(actions, synth ? '시즌 진행' : s.phase === 'post' ? '가을야구 진행' : '경기 진행', 'play', play, 'btn primary');
    }

    // 진행 중인 시즌의 실제 누적 기록만 사용한다. 내 선수 이벤트 기록도 기존 시즌 합계에 포함된다.
    function currentLine(which) {
      var sx=state.season||{}, eng=sx.eng||{}, post=which==='post';
      var out={bat:{},pit:{}};
      var src=post?(eng.post?[eng.post]:[]):Array.isArray(eng.parts)?eng.parts:[];
      src.forEach(function(p){
        ['bat','pit'].forEach(function(side){
          var raw=p[side]||{};
          Object.keys(raw).forEach(function(k){
            if(Number.isFinite(raw[k])&&raw[k]>=0) out[side][k]=(out[side][k]||0)+raw[k];
          });
        });
      });
      return out;
    }
    function seasonSnapshot(section, caption) {
      var block=add(section,el('div',null,'career-season-snapshot'));
      block.setAttribute('data-act','career-season-snapshot');
      add(block,el('h4','올 시즌 성적'));
      add(block,el('p',caption,'muted small'));
      var isPost=state.season.phase==='post', line=currentLine('reg');
      function metrics(side, part, title) {
        if(state.player.role!=='TW'&&state.player.role!==side) return false;
        var raw=part[side==='B'?'bat':'pit'];
        if(!raw.g&&!raw.pa&&!raw.outs) return false;
        var values=Object.assign({},raw,side==='B'?C.records.batterRates(raw):C.records.pitcherRates(raw));
        var cols=side==='B'?['g','avg','hr','rbi','sb','ops']:['g','era','w','so','sv','whip'];
        if (title || state.player.role==='TW')add(block,el('h5',(title?title+' · ':'')+(side==='B'?'타격':'투구')));
        var stats=add(block,el('dl',null,'career-season-metrics'));
        cols.forEach(function(k){
          var pair=add(stats,el('div'));
          add(pair,el('dt',C.records.label(k,side)));
          add(pair,el('dd',cell(k,values[k])));
        });
        return true;
      }
      var hasB=metrics('B',line,''),hasP=metrics('P',line,'');
      if(!hasB&&!hasP)add(block,el('p','아직 집계된 출전 기록이 없어요.','muted small'));
      if(isPost||state.season.phase==='end'){
        var late=currentLine('post');
        metrics('B',late,'가을야구');
        metrics('P',late,'가을야구');
      }
    }

    function quietHomeLinks() {
      var r=add(rootEl,el('div',null,'career-home-links'));
      var lg=loadLegends(), count=lg.filter(inHall).length;
      button(r,'내 기록실','records',function(){go('records');},'career-quiet');
      button(r,'역대 선수 기록실'+(lg.length?' '+lg.length+'명':''),'legends',function(){back='home';go('legends');},'career-quiet');
      button(r,'명예의 전당'+(count?' '+count+'명':''),'hall',function(){back='home';go('hall');},'career-quiet');
      button(r,'다시 시작','reset',function(){go('confirmReset');},'career-quiet');
    }
    function viewHome() {
      if (state.stage === 'draft') { go('draft'); return; }
      var fast = state.quickMode === true, p = state.player;
      profile(p);
      if (!fast) { traitPick(); uniquePick(); }
      statusList();
      if (state.stage === 'hs') {
        var hs = state.hs;
        add(rootEl, el('p', '고교 ' + hs.grade + '학년 · 남은 일정 ' + Math.max(0, hs.queue.length - hs.idx) + '개', 'muted'));
        if (calendarYear() != null) add(rootEl, el('p', calendarYear() + '년 드래프트 참가 예정', 'muted small'));
        var r0 = add(rootEl, el('div', null, 'row'));
        if (fast) { quickControl(r0); quickSummary(); }
        else button(r0, '학년 진행', 'play', hsPlay, 'btn primary');
        legacyRow();
        button(r0, '새로 시작', 'reset', function () { go('confirmReset'); }, 'btn ghost');
        return;
      }
      if (state.stage === 'retired') { go('career'); return; }
      var s = state.season, synth = !!(s.abroad && !s.full);
      if (F.canRetire(state).forced) {
        retireRow();
        if (C.perks) assetButton(add(rootEl, el('div', null, 'row')));
        return;
      }
      var total = synth ? 0 : F.schedule(state).length, rec = synth ? null : myRecord();
      var phase = s.phase === 'end' ? '시즌 종료' : synth ? '남은 일정 ' + Math.max(0,s.queue.length-s.idx) + '개' : s.phase === 'post' ? '가을야구 진행 중' : '정규시즌 ' + s.day + '/' + total + '일';
      var eraStatus=calendarStatus();
      var caption=seasonCaption(state.seasonNo,calendarYear())+' · '+(eraStatus?eraStatus+' · ':'')+phase+(rec?' · 팀 '+rec.w+'승 '+rec.d+'무 '+rec.l+'패':'');
      seasonActionRow(s, fast, synth);
      if(C.perks)seasonExtras(rootEl,synth?s.idx===0:s.phase==='regular'&&s.day===0,caption);
      else seasonSnapshot(add(rootEl,el('section',null,'card career-season-panel')),caption);
      if (s.roleNote && s.roleNote.got !== s.roleNote.pref && s.day === 0) add(rootEl, el('p', '이번 시즌은 팀 사정으로 ' + roleLabel(s.roleNote.got) + ' 보직을 맡습니다.', 'warn'));
      if (C.events.unavailable(state.status)) add(rootEl, el('p', state.status.suspend > 0 ? '출전 정지 중' : '부상으로 결장 중', 'warn'));
      if(!synth){
        if(!fast){
          if (state.offer || (state.deal && s.day === 0)) dealCard(rootEl);
          if (s.day === 0 && s.phase === 'regular') moveRow(rootEl);
        }else if (state.offer && (state.offer.kind !== 'yearly' || s.day === 0) || state.deal && s.day === 0) dealCard(rootEl);
      }
      if(fast){
        quickSummary();
        if(!synth){
          var manage = add(rootEl, el('details', null, 'card'));
          manage.setAttribute('data-act', 'quick-manage');
          add(manage, el('summary', '선수 관리 · 특성, 계약, 이적'));
          traitPick(manage);
          uniquePick(manage);
          if (state.offer && state.offer.kind === 'yearly' && s.day !== 0) dealCard(manage);
          if (s.day === 0 && s.phase === 'regular') moveRow(manage);
        }
      }
      retireRow();
      quietHomeLinks();
    }
    // 은퇴 화면과 고교 화면의 기존 메뉴
    function legacyRow() {
      var lg = loadLegends(), r = add(rootEl, el('div', null, 'row legacy-menu'));
      r.setAttribute('data-menu', 'legacy');
      button(r, '역대 선수 기록실' + (lg.length ? ' ' + lg.length + '명' : ''), 'legends', function () { back = 'home'; go('legends'); }, 'btn ghost');
      var n = lg.filter(inHall).length;
      button(r, '명예의 전당' + (n ? ' ' + n + '명' : ''), 'hall', function () { back = 'home'; go('hall'); }, 'btn gold');
    }

    // 은퇴: 강제면 은퇴식만, 고를 수 있으면 홈에 은퇴 버튼을 하나 더 둔다. 강제면 true(다른 버튼 없음)
    function retireRow() {
      var c = F.canRetire(state);
      if (!c.can) return false;
      if (c.forced) {
        add(rootEl, el('p', c.calendar ? '2051년 마지막 시즌을 마쳤어요. 다음 시즌은 열리지 않아요.' : '몸이 더는 따라 주지 않는다. 이제 유니폼을 벗을 때다.', 'warn'));
        var rf = add(rootEl, el('div', null, 'row'));
        button(rf, '은퇴식', 'retire-yes', doRetire, 'btn gold');
        button(rf, '기록실', 'records', function () { go('records'); });
        return true;
      }
      var rr = add(rootEl, el('div', null, 'row'));
      button(rr, '은퇴하기', 'retire-ask', function () { go('retireAsk'); }, 'btn ghost');
      return false;
    }
    function doRetire() {
      try { F.retire(state); } catch (e) { fail(e); return; }
      persist(); go('career');
    }
    function viewRetireAsk() {
      add(rootEl, el('h1', '은퇴할까요?'));
      add(rootEl, el('p', state.player.age + '세, 프로 ' + state.records.length + '시즌. 은퇴하면 더 뛸 수 없고 커리어를 저장할 수 있어요.', 'muted'));
      var row = add(rootEl, el('div', null, 'row'));
      button(row, '은퇴한다', 'retire-yes', doRetire, 'btn gold');
      button(row, '더 뛴다', 'retire-no', function () { go('home'); });
    }
    function legendCard(parent, L) {
      var card = add(parent, el('div', null, 'card legend' + (inHall(L) ? ' hof' : '')));
      card.setAttribute('data-legend', L.cid || '');
      var head = add(card, el('div', null, 'head'));
      if (ART) add(head, ART.portrait(doc, L.look, T, { size: 64, teamId:L.team, color: teams[L.team] ? teams[L.team].color : '#2f7df6', number: L.number }));
      var box = add(head, el('div'));
      add(box, el('h2', L.name + (L.number != null ? ' #' + L.number : '')));
      add(box, el('p', ROLE[L.role] + ' · ' + (L.teams.map(teamName).join(' → ') || '-') + (L.leagues.length ? ' · ' + L.leagues.map(leagueLabel).join('·') : '') + ' · ' + L.seasons + '시즌', 'muted small'));
      add(box, el('p', '통산 WAR ' + cell('war', L.war) + ' · 최고 종합 ' + L.peakOvr, 'small'));
      if(L.perks && C.perks && L.perks.owned.length) add(card,el('p','보유 자산: '+C.perks.items.filter(function(i){return L.perks.owned.indexOf(i.id)!==-1;}).map(function(i){var id=C.perks.isProperty(i.id)?null:C.perks.location(L.perks,i.id);return i.label+(id?' ('+perkParkLabel(id,perkParks())+')':C.perks.isProperty(i.id)?' (은퇴 전 홈구장 표시)':C.perks.isPlaceable(i.id)?' (미지정)':'');}).join(' · '),'muted'));
      legendStocks(card, L.stocks);
      if (L.champs) trophies(card, L.champList, L.champs);
      var bd = add(card, el('p', null, 'badges'));
      if (inHall(L)) add(bd, el('span', '명예의 전당', 'chip gold'));
      if (L.retiredNo) add(bd, el('span', teamName(L.retiredNo.team) + ' 영구 결번 #' + L.retiredNo.number, 'chip red'));
      if (L.oneClub) add(bd, el('span', '원클럽맨', 'chip'));
      return card;
    }
    // 은퇴 시점 주식 포트폴리오(사용자 요청 2026-12-18). 예전 기록은 스냅샷이 없어 '기록 없음'.
    function legendStocks(card, P) {
      var box = add(card, el('div', null, 'legend-stocks'));
      if (!P) { add(box, el('p', '은퇴 시점 주식: 기록 없음', 'muted small')); return; }
      var real = P.r ? ' · 실현 손익 ' + (P.r > 0 ? '+' : '') + bigWon(P.r) : '';
      if (!P.rows.length) { add(box, el('p', '은퇴 시점 주식: 보유 종목 없음' + real, 'muted small')); return; }
      var gain = P.v - P.c, rate = P.c ? gain / P.c : 0;
      var dt = add(box, el('details'));
      var sm = add(dt, el('summary', null, 'small'));
      sm.setAttribute('data-act', 'legend-stocks');
      add(sm, el('span', '은퇴 시점 주식 ' + P.k + '종목 · 평가 ' + bigWon(P.v) + ' · '));
      add(sm, el('b', (gain > 0 ? '+' : '') + bigWon(gain) + ' (' + pct(rate) + ')', tone(gain).trim() || null));
      var wrap = add(dt, el('div', null, 'scroll'));
      var tb = add(wrap, el('table', null, 'records legend-stock-table'));
      var tr = add(add(tb, el('thead')), el('tr'));
      ['종목', '수량', '평가액', '수익률'].forEach(function (h) { add(tr, el('th', h)); });
      var body = add(tb, el('tbody'));
      P.rows.forEach(function (r) {
        var line = add(body, el('tr')), rr = r.c ? (r.v - r.c) / r.c : 0;
        add(line, el('td', r.n)); add(line, el('td', comma(r.q))); add(line, el('td', bigWon(r.v)));
        add(line, el('td', pct(rr), tone(rr).trim() || null));
      });
      var note = '매입 ' + bigWon(P.c) + real + (P.k > P.rows.length ? ' · 평가액 큰 ' + P.rows.length + '종목만 보여요' : '');
      add(dt, el('p', note, 'muted small'));
    }
    var MS_LABEL = { 'bat:h': '통산 안타', 'bat:hr': '통산 홈런', 'pit:w': '통산 승리', 'pit:sv': '통산 세이브', 'pit:hld': '통산 홀드' };
    var bookFilled = null;
    function viewCareer() {
      var L = F.legacy(state);
      add(rootEl, el('h1', '은퇴 · 커리어 결산'));
      if(C.perks) button(rootEl,'내 자산 (보유 내역)','perks-open',function(){go('perks');});
      legendCard(rootEl, L);
      if (L.milestones.length) add(rootEl, el('p', '대기록: ' + L.milestones.map(function (m) { return MS_LABEL[m] || m; }).join(', '), 'small'));
      if (inHall(L)) add(rootEl, el('p', '명예의 전당 헌액!', 'champ-banner'));
      if (L.retiredNo) add(rootEl, el('p', teamName(L.retiredNo.team) + '이(가) ' + L.retiredNo.number + '번을 영구 결번했다. 그 팀은 이 번호를 다시 쓰지 않는다.', 'fall-banner'));
      add(rootEl, el('h2', '통산 기록 합계'));
      totalsTable(rootEl, L.role, '정규시즌', L.reg, 'career-reg');
      totalsTable(rootEl, L.role, '가을야구', L.post, 'career-post');
      if (state.records.some(function (r) { return typeof r.salary === 'number'; })) { add(rootEl, el('h2', '연도별 연봉')); salaryTable(add(rootEl, el('div', null, 'scroll')), state.records, 'career-salary'); }
      var row = add(rootEl, el('div', null, 'row'));
      function saveCareer() {
        var old = loadLegends(), list = C.legacy.addLegend(old, L, T);
        if (L.cid && !saveLegendRows(L.cid, L.role, state.records)) { last = { warn: '시즌별 기록을 저장하지 못했어요. 저장 공간을 확인한 뒤 다시 시도해 주세요.' }; render(); return; }
        if (!saveLegends(list)) { last = { warn: '저장하지 못했어요. 저장 공간을 확인해 주세요.' }; render(); return; }
        var ranksSaved = saveLegendRanks(L.cid, state);
        // 50명을 넘어 빠진 선수의 시즌별 기록도 지운다
        old.forEach(function (x) { if (x.cid && !list.some(function (y) { return y.cid === x.cid; })) { try { store.removeItem(recKey(x.cid)); store.removeItem(rankKey(x.cid)); } catch (e) { /* 무시 */ } } });
        state.saved = true; persist(); last = ranksSaved ? null : { warn: '커리어는 저장했지만 저장 공간이 모자라 시즌별 개인 순위표는 남기지 못했어요.' }; render();
      }
      // 시즌별 기록을 남기기 전에 저장한 커리어: 이 화면에 들어오면 기록을 채운다
      if (state.saved && L.cid && !hasLegendRows(L) && loadLegends().some(function (x) { return x.cid === L.cid; })) saveLegendRows(L.cid, L.role, state.records);
      // 순위표를 남기기 전에 저장한 커리어: 아직 은퇴 화면이면 세이브에 있는 순위 기록으로 채운다(한 번만 시도)
      if (state.saved && L.cid && bookFilled !== L.cid && !hasLegendRanks(L) && loadLegends().some(function (x) { return x.cid === L.cid; })) { bookFilled = L.cid; saveLegendRanks(L.cid, state); }
      // 주식 스냅샷 전에 저장한 커리어: 아직 은퇴 화면이면 지금 보유 내역으로 채운다
      if (state.saved && L.cid && L.stocks) {
        var olds = loadLegends(), hit = olds.filter(function (x) { return x.cid === L.cid && !x.stocks; })[0];
        if (hit) { hit.stocks = L.stocks; saveLegends(olds); }
      }
      var removed=!!(L.cid&&store&&typeof store.isLegendDeleted==='function'&&store.isLegendDeleted(L.cid));
      var sv = button(row, removed?'보관 삭제됨':state.saved?'저장됨':'커리어 저장', 'save-career', saveCareer, state.saved||removed?'btn':'btn primary');
      if (state.saved||removed) sv.disabled = true;
      button(row, '역대 선수', 'legends', function () { back = 'career'; go('legends'); });
      if (inHall(L) || loadLegends().some(inHall)) button(row, '명예의 전당', 'hall', function () { back = 'career'; go('hall'); });
      if (SAVE_POP && !state.saved && !removed && asked !== state) {
        // 저장 여부 팝업: 저장하면 역대 선수에 남고, 안 하면 화면의 '커리어 저장'으로 나중에 저장할 수 있다
        var pop = add(rootEl, el('div', null, 'save-pop'));
        pop.setAttribute('data-pop', 'save-career');
        pop.setAttribute('style', 'position:fixed;left:0;top:0;right:0;bottom:var(--sn-android-nav-bottom, 0px);z-index:20;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.6)');
        var box = add(pop, el('div', null, 'card'));
        box.setAttribute('style', 'max-width:360px;width:100%');
        add(box, el('h2', '커리어를 저장할까요?'));
        add(box, el('p', '저장하면 역대 선수와 명예의 전당에 남아요. ' + (!FOLLOW ? '' : followPrefs().players.length ? '★ 표시한 관심 선수 ' + followPrefs().players.length + '명의 시즌별 기록과 리그 순위도 함께 저장돼요. ' : '다른 선수의 기록은 ★ 표시한 관심 선수만 저장돼요. 지금은 고른 선수가 없어요. ') + '저장하지 않아도 이 화면의 커리어 저장 버튼으로 나중에 저장할 수 있어요.', 'muted small'));
        var pr = add(box, el('div', null, 'row'));
        button(pr, '저장한다', 'save-pop-yes', function () { asked = state; saveCareer(); }, 'btn primary');
        if (FOLLOW && rankSeasons().length) button(pr, '관심 선수 고르기', 'save-pop-follow', function () { openRankSeason(rankSeasons().slice(-1)[0], 'career'); }, 'btn ghost');
        button(pr, '저장 안 함', 'save-pop-no', function () { asked = state; render(); });
      }
      var row2 = add(rootEl, el('div', null, 'row'));
      button(row2, '기록실', 'records', function () { back = 'career'; go('records'); });
      button(row2, '새 선수 만들기', 'new-career', function () {
        try { if (store) store.removeItem(key); } catch (e) { /* 무시 */ }
        state = null; make = null; go('start');
      }, 'btn ghost');
      if (last && last.warn) add(rootEl, el('p', last.warn, 'warn'));
    }
    function viewLegends(hallOnly) {
      var list = loadLegends().map(function (x, index) { return { player: x, index: index }; }).filter(function (x) { return !hallOnly || inHall(x.player); }).reverse();
      add(rootEl, el('h1', hallOnly ? '명예의 전당' : '역대 선수 기록실'));
      if (!list.length) add(rootEl, el('p', hallOnly ? '아직 헌액된 선수가 없어요.' : '저장한 커리어가 없어요. 은퇴 뒤 커리어 저장을 누르면 여기에 남습니다.', 'muted'));
      if (typeof o.cloudNote === 'function') { var note = o.cloudNote(); if (note) add(rootEl, el('p', note, 'muted small')); }
      list.forEach(function (entry) {
        var L = entry.player, card = legendCard(rootEl, L);
        var token = L.cid || 'legacy-' + entry.index;
        card.style.position = 'relative';
        card.style.paddingRight = '58px';
        var trash = button(card, '', 'legend-delete-' + token, function () {
          deleteSelection = { player: L, index: entry.index, from: hallOnly ? 'hall' : 'legends', token: token };
          render();
        }, 'btn ghost legend-trash');
        trash.setAttribute('aria-label', L.name + '의 저장된 커리어 삭제');
        trash.setAttribute('title', '저장된 커리어 삭제');
        trash.setAttribute('style', 'position:absolute;right:8px;top:8px;width:44px;height:44px;display:grid;place-items:center;padding:0;z-index:1;');
        if (doc.createElementNS) {
          var icon = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
          icon.setAttribute('width', '18'); icon.setAttribute('height', '18'); icon.setAttribute('viewBox', '0 0 24 24');
          icon.setAttribute('aria-hidden', 'true'); icon.setAttribute('focusable', 'false');
          var path = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
          path.setAttribute('d', 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7');
          path.setAttribute('fill', 'none'); path.setAttribute('stroke', 'currentColor'); path.setAttribute('stroke-width', '1.75');
          path.setAttribute('stroke-linecap', 'round'); path.setAttribute('stroke-linejoin', 'round'); add(icon, path); add(trash, icon);
        } else { trash.textContent = '삭제'; }

        if (!hasLegendRows(L)) return;
        button(card, '시즌별 기록', 'legend-rec-' + L.cid, function () {
          var rows = loadLegendRows(L);
          if (!rows) { last = { warn: '이 선수의 시즌별 기록을 읽지 못했어요.' }; render(); return; }
          selectLegend(L, rows, hallOnly ? 'hall' : 'legends');
          recMode = 'reg'; go('records');
        }, 'btn ghost');
      });
      if (last && last.warn) { add(rootEl, el('p', last.warn, 'warn')); last = null; }
      button(rootEl, '돌아가기', 'back', function () { deleteSelection = null; go(state ? back : 'start'); });
      if (deleteSelection && deleteSelection.from === (hallOnly ? 'hall' : 'legends')) showDeleteDialog();
    }

    // ---- 명예의 전당: 통산 WAR 100+ 또는 최고 종합 99+ 선수를 카드로. 대표 소속팀(국내에서 가장 오래 뛴 팀, L.team) 유니폼 ----
    function hallLine(L) {
      var b = (L.reg && L.reg.bat) || {}, p = (L.reg && L.reg.pit) || {}, out = [];
      var n = function (v) { return comma(typeof v === 'number' && Number.isFinite(v) ? v : 0); };
      out.push((teamName(L.team) ? teamName(L.team) + ' 중심 ' : '') + L.seasons + '시즌');
      out.push('통산 WAR ' + cell('war', L.war));
      var batLine = n(b.h) + '안타 ' + n(b.hr) + '홈런';
      var pv = (p.sv || 0) > (p.w || 0) ? n(p.sv) + '세이브' : (p.hld || 0) > (p.w || 0) ? n(p.hld) + '홀드' : n(p.w) + '승';
      out.push(L.role === 'P' ? pv : L.role === 'TW' ? n(b.hr) + '홈런·' + pv : batLine);
      if (L.champs) out.push('우승 ' + L.champs + '회');
      if (L.peakOvr >= 99) out.push('최고 종합 ' + L.peakOvr);
      return out.join(' · ');
    }
    function hallToken(L, i) { return L.cid || 'i' + i; }
    var hallObserver = null;
    function hallPhoto(frame, L, size) {
      var t = teams[L.team];
      var relief = ART && ART.hallRelief && ART.hallRelief(doc, L.look, size);
      if (relief) add(frame, relief);
      else if (ART) add(frame, ART.portrait(doc, L.look, T, { size: size, teamId: L.team, color: t ? t.color : '#2f7df6', number: L.number }));
    }
    function viewHall() {
      var all = loadLegends(), list = all.map(function (x, index) { return { player: x, index: index }; }).filter(function (x) { return inHall(x.player); }).reverse();
      button(rootEl, '← 돌아가기', 'back', function () { hallSel = null; go(state ? back : 'start'); }, 'btn ghost');
      add(rootEl, el('h1', '명예의 전당'));
      var hw = (T.legacy && T.legacy.hall) || {};
      add(rootEl, el('p', '통산 WAR ' + (hw.war != null ? hw.war : 100) + ' 이상이거나 최고 종합 ' + (hw.peakOvr != null ? hw.peakOvr : 99) + ' 이상인 역대 선수예요. 카드를 누르면 크게 볼 수 있어요.', 'muted small'));
      if (!list.length) { add(rootEl, el('p', '아직 헌액된 선수가 없어요.', 'muted')); hallSel = null; return; }
      var grid = add(rootEl, el('div', null, 'hall-grid'));
      grid.setAttribute('data-hall', String(list.length));
      // Render long galleries as the cards approach the viewport.
      if (list.length > 6 && typeof root.IntersectionObserver === 'function') {
        hallObserver = new root.IntersectionObserver(function (entries, observer) {
          entries.forEach(function (entry) {
            if (!entry.isIntersecting || observer !== hallObserver) return;
            observer.unobserve(entry.target);
            hallPhoto(entry.target, list[entry.target.dataset.index].player, 112);
          });
        }, { rootMargin: '320px' });
      }
      var picked = null;
      list.forEach(function (entry, i) {
        var L = entry.player, tok = hallToken(L, entry.index);
        var card = add(grid, el('button', null, 'hall-card'));
        card.setAttribute('type', 'button');
        card.setAttribute('data-act', 'hall-card-' + tok);
        card.setAttribute('aria-label', L.name + ' 카드 크게 보기');
        var top = add(card, el('div', null, 'hall-top'));
        add(top, el('span', teamName(L.team) || '-', 'hall-team'));
        if (L.number != null) add(top, el('span', '#' + L.number, 'hall-no'));
        var frame = add(card, el('div', null, 'hall-photo'));
        if (hallObserver) {
          frame.dataset.index = i;
          hallObserver.observe(frame);
        } else hallPhoto(frame, L, 112);
        var plate = add(card, el('div', null, 'hall-plate'));
        add(plate, el('b', L.name, 'hall-name'));
        add(plate, el('span', hallLine(L), 'hall-line'));
        card.addEventListener('click', function () { if (busy) return; hallSel = tok; render(); });
        if (hallSel === tok) picked = entry;
      });
      if (last && last.warn) { add(rootEl, el('p', last.warn, 'warn')); last = null; }
      if (hallSel && !picked) hallSel = null;
      if (picked) hallZoom(picked.player);
    }
    function hallZoom(L) {
      var pop = add(rootEl, el('div', null, 'hall-zoom'));
      pop.setAttribute('data-pop', 'hall-zoom');
      pop.setAttribute('role', 'dialog');
      pop.setAttribute('aria-label', L.name + ' 명예의 전당 카드');
      pop.addEventListener('click', function (e) { if (e.target === pop) { hallSel = null; render(); } });
      var card = add(pop, el('div', null, 'hall-card hall-big'));
      var top = add(card, el('div', null, 'hall-top'));
      add(top, el('span', teamName(L.team) || '-', 'hall-team'));
      if (L.number != null) add(top, el('span', '#' + L.number, 'hall-no'));
      hallPhoto(add(card, el('div', null, 'hall-photo')), L, 240);
      var plate = add(card, el('div', null, 'hall-plate'));
      add(plate, el('b', L.name, 'hall-name'));
      add(plate, el('span', hallLine(L), 'hall-line'));
      add(plate, el('span', ROLE[L.role] + ' · ' + (L.teams.map(teamName).join(' → ') || '-') + (L.leagues.length ? ' · ' + L.leagues.map(leagueLabel).join('·') : '') + (L.peakOvr >= 99 ? '' : ' · 최고 종합 ' + L.peakOvr), 'hall-sub'));
      var bd = add(plate, el('p', null, 'badges'));
      if (L.retiredNo) add(bd, el('span', teamName(L.retiredNo.team) + ' 영구 결번 #' + L.retiredNo.number, 'chip red'));
      if (L.oneClub) add(bd, el('span', '원클럽맨', 'chip'));
      var r = add(pop, el('div', null, 'row hall-zoom-row'));
      if (hasLegendRows(L)) button(r, '시즌별 기록', 'hall-rec', function () {
        var rows = loadLegendRows(L);
        if (!rows) { last = { warn: '이 선수의 시즌별 기록을 읽지 못했어요.' }; hallSel = null; render(); return; }
        selectLegend(L, rows, 'hall');
        hallSel = null; recMode = 'reg'; go('records');
      }, 'btn primary');
      button(r, '닫기', 'hall-close', function () { hallSel = null; render(); });
    }

    function showDeleteDialog() {
      var target = deleteSelection;
      var nativeDialog = el('dialog', null, 'card legend-delete-dialog');
      var supportsModal = typeof nativeDialog.showModal === 'function';
      var popup = add(rootEl, supportsModal ? nativeDialog : el('div', null, 'card legend-delete-dialog'));
      popup.setAttribute('aria-labelledby', 'career-delete-title');
      popup.setAttribute('aria-describedby', 'career-delete-detail');
      popup.setAttribute('style', 'max-width:min(440px,calc(100vw - 36px));box-sizing:border-box;padding:20px;color:inherit;background:#171e2a;');
      if (!supportsModal) {
        popup.setAttribute('role', 'dialog');
        popup.style.position = 'fixed'; popup.style.zIndex = '40';
        popup.style.top = '32%'; popup.style.left = '50%'; popup.style.transform = 'translateX(-50%)';
      }
      var heading = add(popup, el('h2', target.player.name + '의 커리어를 삭제할까요?'));
      heading.id = 'career-delete-title';
      var detail = add(popup, el('p', '저장된 선수 카드와 시즌별 기록' + (hasLegendRanks(target.player) ? ', 개인 순위표가' : '이') + ' 사라집니다. 현재 진행 중인 선수와 다른 선수 기록은 유지됩니다.', 'muted'));
      detail.id = 'career-delete-detail';
      var row = add(popup, el('div', null, 'row'));
      function closeDialog(refocus) {
        if (supportsModal && popup.open) popup.close();
        deleteSelection = null;
        render();
        if (refocus && rootEl.querySelector) {
          var buttonToFocus = rootEl.querySelector('[data-act="legend-delete-' + target.token + '"]');
          if (buttonToFocus && buttonToFocus.focus) buttonToFocus.focus();
        }
      }
      var cancel = button(row, '취소', 'legend-delete-cancel', function () { closeDialog(true); });
      button(row, '이 선수 삭제', 'legend-delete-confirm', function () {
        var list = loadLegends(), L = target.player;
        var match = L.cid ? list.findIndex(function (x) { return x.cid === L.cid; }) : target.index;
        if (match < 0 || !list[match] || (!L.cid && JSON.stringify(list[match]) !== JSON.stringify(L))) {
          last = { warn: '저장 목록이 바뀌었어요. 목록에서 선수를 다시 확인해 주세요.' };
          closeDialog(false); return;
        }
        list.splice(match, 1);
        if (!saveLegends(list)) {
          last = { warn: '삭제하지 못했어요. 브라우저 저장 공간을 확인해 주세요.' };
          closeDialog(true); return;
        }
        if (L.cid && !list.some(function (x) { return x.cid === L.cid; })) {
          try { if (typeof store.markLegendDeleted === 'function') store.markLegendDeleted(L.cid); store.removeItem(recKey(L.cid)); store.removeItem(rankKey(L.cid)); } catch (e) { last = { warn: '저장 목록에서 삭제했지만, 브라우저가 시즌 기록 정리를 허용하지 않았어요.' }; }
        }
        if (state && state.stage === 'retired' && state.saved && L.cid && F.legacy(state).cid === L.cid) {
          state.saved = false; asked = state; persist();
        }
        closeDialog(false);
      }, 'btn danger');
      popup.addEventListener('cancel', function (event) { event.preventDefault(); closeDialog(true); });
      if (supportsModal) popup.showModal();
      if (cancel.focus) cancel.focus();
    }

    function viewConfirmReset() {
      add(rootEl, el('h1', '처음부터 다시 할까요?'));
      add(rootEl, el('p', '지금 선수와 기록실이 지워집니다.', 'muted'));
      var row = add(rootEl, el('div', null, 'row'));
      button(row, '지우고 새로 시작', 'reset-yes', function () {
        try { if (store) store.removeItem(key); } catch (e) { /* 무시 */ }
        state = null; make = null; go('start');
      }, 'btn danger');
      button(row, '돌아가기', 'reset-no', function () { go('home'); });
    }

    // ---- 고교 ----
    function hsPlay() {
      var r;
      try { r = F.step(state); } catch (e) { fail(e); return; }
      persist();
      if (r.kind === 'event') { go('event'); return; }
      if (r.kind === 'hsGrade' || r.kind === 'hsEnd') { last = { grade: r }; go('grade'); return; }
      go('home');
    }
    function viewGrade() {
      var r = last && last.grade, line = r && r.line;
      if (!line) { go('home'); return; }
      add(rootEl, el('h1', '고교 ' + line.grade + '학년 성적'));
      var ul = add(rootEl, el('ul', null, 'stats'));
      var put = function (k, v) { var li = add(ul, el('li')); add(li, el('span', k)); add(li, el('b', v)); };
      if (line.bat) { put('타율', cell('avg', line.bat.avg)); put('홈런', line.bat.hr); put('타석', line.bat.pa); }
      if (line.pit) { put('평균자책', cell('era', line.pit.era)); put('이닝', Math.floor(line.pit.outs / 3)); put('탈삼진', line.pit.so); }
      growthLine(r.applied);
      button(rootEl, r.kind === 'hsEnd' ? '드래프트로' : '다음 학년', 'grade-next', function () { go(state.stage === 'draft' ? 'draft' : 'home'); }, 'btn primary');
    }
    function growthLine(applied) {
      var grow = Object.keys(applied || {}).filter(function (k) { return applied[k]; }).map(function (k) { return (STAT[k] || k) + ' ' + (applied[k] > 0 ? '+' : '') + applied[k]; });
      add(rootEl, el('p', '성장: ' + (grow.length ? grow.join(', ') : '변화 없음'), 'muted'));
    }

    // ---- 드래프트 ----
    function viewDraft() {
      var p = state.player;
      add(rootEl, el('h1', (calendarYear() != null ? calendarYear() + '년 ' : '') + '신인 드래프트'));
      portrait(rootEl, p.look, 80);
      var lines = state.hs.lines;
      if (lines.length) add(rootEl, el('p', '고교 3년 ' + lines.map(function (l) { return l.bat ? '타율 ' + cell('avg', l.bat.avg) : '평균자책 ' + cell('era', l.pit.era); }).join(' / '), 'muted'));
      if (!state.draft) { button(rootEl, '지명 결과 보기', 'draft-go', function () { try { F.runDraft(state); persist(); } catch (e) { fail(e); return; } render(); }, 'btn primary'); return; }
      var d = state.draft;
      add(rootEl, el('p', d.undrafted ? '지명은 받지 못했지만 ' + teamName(d.team) + '에서 육성 선수로 계약을 제안했어요.' : d.round + '라운드 전체 ' + d.pick + '순위로 ' + teamName(d.team) + '에 지명됐어요!', 'big'));
      var retired = F.retiredNumbers(state, d.team);
      add(rootEl, el('p', teamName(d.team) + ' 영구 결번: ' + (retired.length ? retired.join(', ') : '없음'), 'muted small'));
      var input = null;
      if (d.needNumber) {
        add(rootEl, el('p', p.number + '번은 이 팀의 영구 결번이라 쓸 수 없어요. 새 번호를 골라 주세요.', 'warn'));
        var label = add(rootEl, el('label', '새 등번호', 'field'));
        input = add(label, el('input'));
        input.setAttribute('inputmode', 'numeric'); input.setAttribute('maxlength', '2'); input.setAttribute('data-act', 'number');
        input.value = numberInput;
        input.addEventListener('input', function () { numberInput = input.value; });
      }
      // 등번호 확인: 영구 결번이면 새 번호를 받는다. 쓸 수 없으면 false
      var numberOk = function () {
        var n;
        if (d.needNumber) {
          if (input) numberInput = input.value;
          n = C.create.cleanNumber(Number(String(numberInput).trim()), T);
          if (n == null || String(numberInput).trim() === '' || retired.indexOf(n) >= 0) { last = { warn: '쓸 수 있는 번호(' + T.numbers.min + '~' + T.numbers.max + ', 영구 결번 제외)를 적어 주세요.' }; render(); return false; }
        }
        return { n: n };
      };
      var dr = add(rootEl, el('div', null, 'row'));
      button(dr, '입단하기', 'enter', function () {
        var k = numberOk();
        if (!k) return;
        try { F.enterPro(state, k.n); } catch (e) { fail(e); return; }
        last = null; persist(); go('home');
      }, 'btn primary');
      // v10 슈퍼 유망주: 미국·일본 구단에서 커리어 시작(지명 구단은 국내 복귀 때 돌아갈 곳)
      if (V10 && typeof F.abroadStartOk === 'function' && F.abroadStartOk(state)) {
        add(rootEl, el('p', '슈퍼 유망주라 해외 구단도 관심을 보여요. 해외에서 시작하면 제안한 구단 중 하나를 고릅니다.', 'muted small'));
        ['us', 'jp'].forEach(function (lg) {
          if (!F.hasLeague(lg)) return;
          button(dr, leagueLabel(lg) + '에서 시작', 'start-' + lg, function () {
            var k = numberOk();
            if (!k) return;
            try { F.startAbroad(state, lg, k.n); } catch (e) { fail(e); return; }
            last = null; persist(); go('home');
          });
        });
      }
      if (last && last.warn) add(rootEl, el('p', last.warn, 'warn'));
    }

    // ---- 프로 경기 진행: 한 번에 며칠씩 돌리고 화면을 쉬게 한다 ----
    function play() {
      last = null;
      busy = true;
      var guard = 0;
      (function tick() {
        var r;
        try { r = F.step(state, 10); } catch (e) { fail(e); return; }
        persist();
        if (r.kind === 'event') { busy = false; go('event'); return; }
        if (state.season.phase === 'end' || r.kind === 'seasonEnd') { busy = false; go('home'); return; }
        if (++guard > 60) { busy = false; go('home'); return; }
        if (rootEl.setAttribute) rootEl.setAttribute('data-progress', String(state.season.day));
        defer(tick);
      })();
    }

    // ---- 이벤트 카드 ----
    function pendingOf() { var box = state.stage === 'hs' ? state.hs : state.season; return box && box.pending; }
    // 지금 뛰는 구단(해외 구단 포함). 구단 자료가 없는 해외 시즌(가명판)은 리그 이름 + 구단
    function nowTeamText() {
      var p = state.player, id = curTeam();
      if (p.abroad && !(p.abroad.team && p.abroad.team === id && teams[id])) { var lb = leagueLabel(p.abroad.league); return (lb ? lb + ' ' : '') + '구단'; }
      return teamName(id);
    }
    function evText(s) { return String(s || '').split('{team}').join(state.stage === 'hs' ? '학교' : nowTeamText()); }
    function playLabel(ev) {
      if(ev.defenseMode)return '수비에 들어선다';
      if(ev.moment && ev.moment.type === 'baserun')return '주루에 들어선다';
      var side = ev.moment && ev.moment.side || (state.player.role === 'P' ? 'P' : 'B');
      return side === 'P' ? '마운드에 오른다' : '타석에 들어선다';
    }
    var trainingChoicePending = null, pitchChoicePending = null;
    function viewEvent() {
      var pend = pendingOf(), ev = pend && (F.eventOf ? F.eventOf(state, pend.id) : F.eventById(pend.id));
      if (!ev) { go('home'); return; }
      var card = add(rootEl, el('div', null, 'card event ev-' + ev.kind));
      card.setAttribute('data-event', ev.id);
      var context = STAGE[pend.stage] || STAGE[pend.phase] || '';
      if(ev.stove)context='스토브리그 · '+seasonCaption(state.seasonNo,F.yearOf&&F.yearOf(state));
      if (ev.quickTitle) {
        var fixture = C.league.postseasonNext(state.season.ps);
        context += ' ' + fixture.n + '차전 · ' + teamName(curTeam()) + ' vs ' + teamName(F.psOpponent(state));
      }
      if (ev.kind === 'play' && F.eventFixture && o.defenseVenue) {
        var match = F.eventFixture(state);
        if (match) {
          var ground = o.defenseVenue(state), park = ground && root.n9DefensePark && root.n9DefensePark(ground);
          if (!ev.quickTitle) context += ' · ' + teamName(curTeam()) + ' vs ' + teamName(match.opponent);
          context += (match.home === curTeam() ? ' · 홈' : ' · 원정') + (park && park.name ? ' · ' + park.name : '');
        }
      }
      add(card, el('p', context, 'muted small'));
      if (ART && ART.scene) add(card, ART.scene(doc, ART.eventArt(ev, state.player.role), state.player.look, T, { teamId:curTeam(), color: teamColor(), mood: null }));
      add(card, el('h2', ev.title));
      add(card, el('p', evText(ev.text)));
      if (ev.kind === 'choice') {
        var cr = add(card, el('div', null, 'row'));
        // Keep the two original choices prominent; expose the optional detailed
        // attribute drills in their own menu rather than overwhelming the event.
        var targeted=ev.choices.filter(function(c){return /^n9stat_/.test(c.id);});
        var pitchTargets=ev.choices.filter(function(c){return /^n9pitch_/.test(c.id);});
        if(pitchTargets.length&&pitchChoicePending===pend){
          add(cr,el('p','강화할 구종을 선택하세요.','muted small'));
          pitchTargets.forEach(function(c){button(cr,c.label,'choice-'+c.id,function(){pitchChoicePending=null;resolve(c.id);},'btn gray');});
          button(cr,'돌아가기','pitch-menu-back',function(){pitchChoicePending=null;render();},'btn ghost');
        }else if(targeted.length&&trainingChoicePending===pend){
          add(cr,el('p','집중 훈련할 능력치를 선택하세요.','muted small'));
          targeted.forEach(function(c){button(cr,c.label,'choice-'+c.id,function(){trainingChoicePending=null;resolve(c.id);},'btn gray');});
          button(cr,'돌아가기','training-menu-back',function(){trainingChoicePending=null;render();},'btn ghost');
        }else {
          ev.choices.filter(function(c){return !/^n9(?:stat|pitch)_/.test(c.id);}).forEach(function(c,i){button(cr,c.label,'choice-'+c.id,function(){trainingChoicePending=null;resolve(c.id);},i===0?'btn primary':'btn gray');});
          if(pitchTargets.length)button(cr,'구종 강화반','choice-n9-pitch-menu',function(){pitchChoicePending=pend;render();},'btn gray');
          if(targeted.length)button(cr,'세부 능력치 집중 훈련','choice-n9-training-menu',function(){trainingChoicePending=pend;render();},'btn gray');
        }
        return;
      }
      if (ev.kind === 'play' && PLAY && typeof F.liveMoment === 'function') {
        var ctl = add(card, el('div', null, 'ctrl'));
        button(ctl, playLabel(ev), 'event-play', startPlay, 'btn gold');
        button(ctl, ev.defenseMode?'직접 플레이 건너뛰기':'결과만 보기', 'event-go', function () { resolve(); }, 'btn gray');
        return;
      }
      button(card, ev.kind === 'play' ? playLabel(ev) : '확인', 'event-go', function () { resolve(); }, 'btn primary');
    }
    // ---- 직접 플레이(본게임 화면 구성) ----
    function startPlay() {
      if (live || busy) return;
      var p=pendingOf(),ev=p&&F.eventOf(state,p.id);
      if(ev&&ev.defenseMode&&o.defensePractice){live={defenseMode:ev.defenseMode,defenseScenario:ev.defenseScenario,defensePosition:state.player.position,id:ev.id};go('play');return;}
      var lv = null;
      try { lv = F.liveMoment(state); } catch (e) { fail(e); return; }
      if (!lv) { resolve(); return; }
      live = lv; go('play');
    }
    function viewPlay() {
      var pend = pendingOf(), ev = pend && (F.eventOf ? F.eventOf(state, pend.id) : F.eventById(pend.id));
      if (!live || !ev) { live = null; go(ev ? 'event' : 'home'); return; }
      if(live.defenseMode){mountDefenseEvent(rootEl,live);return;}
      var card = add(rootEl, el('div', null, 'card play'));
      add(card, el('h2', ev.title));
      var box = add(card, el('div', null, 'live'));
      var lv = live;
      PLAY.mount(box, {
        doc: doc, live: lv, tuning: T, now: o.now, raf: o.raf,
        onCarPrize: function (at) {
          var got=live===lv&&(C.perks.grantPrize?C.perks.grantPrize(state,at):C.perks.grantCar(state)&&'car');
          if(!got)return false;
          persist();return got;
        },
        // line: 그 상황에서 낸 기록(본게임 경기 화면은 직접 넘기고, 공 하나씩 화면은 진행 객체에서 읽는다) → 시즌·통산 기록에 더함
        onDone: function (outcome, line) {
          if (live !== lv) return;
          live = null; lv.commit();
          var l = line && typeof line === 'object' ? line : (outcome === 'runner_out' || outcome === 'runner_walkoff') ? null : (typeof lv.line === 'function' ? lv.line() : null);
          resolve(outcome, l);
        }
      });
    }
    function mountDefenseEvent(box,lv) {
      var win=doc.defaultView||root;
      var frame=add(box,el('iframe'));
      frame.setAttribute('title','선수 키우기 수비 이벤트');
      frame.setAttribute('style','position:fixed;inset:0;width:100%;height:100%;height:calc(100dvh - var(--sn-android-nav-bottom, 0px));border:0;display:block;z-index:2147483000;background:#10171f');
      var bytes=new Uint32Array(4);win.crypto.getRandomValues(bytes);
      var run=Array.from(bytes,function(x){return x.toString(16).padStart(8,'0');}).join('');
      var current=true,source=null,themeObserver=null;
      var uniforms=o.defenseUniforms?o.defenseUniforms(state):null;
      function close(){if(!current)return;current=false;if(themeObserver)themeObserver.disconnect();win.removeEventListener('message',receive);}
      function sendTheme(type){if(!current||live!==lv||!source){close();return;}var origin=win.location.origin,park=o.defenseVenue?o.defenseVenue(state):null;source.postMessage({type:type,run:run,mode:lv.defenseMode,scenario:lv.defenseScenario,pos:lv.defensePosition,theme:doc.documentElement.dataset.theme,look:{park:win.n9DefensePark&&win.n9DefensePark(park),backdrop:C.perks?.backdrop?.(state,park,o.perkHomePark?o.perkHomePark(state):park),player:state.player.name,home:uniforms?.home||teamName(curTeam())||'소속팀',away:uniforms?.away||'상대팀',fieldKit:teamColor(),uniforms:uniforms,models:uniforms?.models,gear:C.perks?C.perks.gearJudgment(state,'B'):null,statProfile:state.player.statProfile,stats:state.player.stats}},frame.hasAttribute('srcdoc')||origin==='null'?'*':origin);}
      function receive(e){
        if(!current||live!==lv||e.source!==source||!e.data||e.data.run!==run||!['n9-defense-result','n9-defense-close'].includes(e.data.type))return;
        var origin=win.location.origin;
        if(e.origin!==origin&&!(frame.hasAttribute('srcdoc')&&e.origin==='null'))return;
        if(e.data.type==='n9-defense-close'){close();live=null;go('event');return;}
        if(['defense_success','defense_partial','defense_fail'].indexOf(e.data.result)<0)return;
        close();live=null;resolve(e.data.result);
      }
      win.addEventListener('message',receive);
      frame.addEventListener('load',function(){
        if(!current||live!==lv){close();return;}
        source=frame.contentWindow;
        sendTheme('n9-defense-init');
        if(!themeObserver&&win.MutationObserver){themeObserver=new win.MutationObserver(function(){sendTheme('n9-defense-theme');});themeObserver.observe(doc.documentElement,{attributes:true,attributeFilter:['data-theme']});}
        if(typeof frame.focus==='function')frame.focus();
      });
      var target=o.defensePractice(),markup=typeof win.n9OfflineMarkup==='function'?win.n9OfflineMarkup(target):null;
      if(typeof markup==='string'&&markup)frame.setAttribute('srcdoc',markup);
      else frame.setAttribute('src',target);

    }
    function resolve(given, line) {
      busy = true;
      F.resolvePending(state, given, line).then(function (r) {
        nineHonors?.career(state, r?.outcome);
        if (state.quickMode === true && r && r.event.quickTitle) { doneQuick(F.quickSeason(state), r.game); return; }
        busy = false; last = r; persist(); go('eventResult');
      }).catch(fail);
    }
    function teamColor() { var id = curTeam(); return teams[id] && (!state.player.abroad || state.player.abroad.team) ? teams[id].color : null; }
    function logLines(log) {
      var out = [];
      if (log && log.breakout && STAT[log.breakout.stat] && Number.isFinite(log.breakout.gain))
        out.push(STAT[log.breakout.stat] + ' +' + log.breakout.gain + (log.breakout.stat === 'velo' ? 'km/h' : ''));
      if (log && typeof log.grow === 'number' && log.grow) out.push('종합 ' + (log.grow > 0 ? '+' : '') + log.grow);
      if(log&&log.supplemental&&globalThis.N9CareerStat.labels[log.supplemental.stat])out.push(globalThis.N9CareerStat.labels[log.supplemental.stat]+' +'+log.supplemental.gain);
      if (log && log.life === 'marry') out.push('결혼');
      if (log && log.life === 'child') out.push('자녀 탄생');
      if (log && log.posAdd) out.push('가능 포지션 추가: ' + posLabel(log.posAdd));
      if (log && log.posChange) out.push('포지션 변경: ' + posLabel(log.posChange));
      if (log && log.proleChange) out.push('보직 변경: ' + roleLabel(log.proleChange));
      if(log&&log.pitchImprove)out.push(pitchLabel(log.pitchImprove.id)+' '+log.pitchImprove.from+' → '+log.pitchImprove.to+' (+'+log.pitchImprove.gain+')');
      if (log && log.pitchAdd) out.push('새 구종: ' + pitchLabel(log.pitchAdd));
      if (log && log.pitchHurt) out.push(pitchLabel(log.pitchHurt.id) + ' 능력 −' + log.pitchHurt.drop + ', 앞으로 안 던짐');
      if (log && log.abroad) out.push('시즌이 끝나면 ' + leagueLabel(log.abroad) + ' 진출');
      if (log && log.returnHome) out.push('시즌이 끝나면 국내 복귀');
      if (log && log.trade) out.push('트레이드: ' + teamName(log.trade) + '(으)로 이적');
      if (log && log.fa) out.push('시즌이 끝나면 FA 이적');
      if (log && log.faMark) out.push('FA 권리 행사(다음 자격까지 다시 쌓아야 함)');
      Object.keys(LOG).forEach(function (k) { if (log && typeof log[k] === 'number' && log[k]) out.push(LOG[k] + ' ' + (log[k] > 0 ? '+' : '') + log[k]); });
      if (log && log.injury) out.push('부상 ' + log.injury.games + '경기 결장');
      if (log && log.suspend) out.push('출전 정지 ' + log.suspend + '경기');
      return out;
    }
    function resultMood(r) {
      var lg = r.log || {}, sc = (lg.grow || 0) * 3 + (lg.fame || 0) + (lg.opinion || 0) + (lg.managerTrust || 0) + (lg.clubTrust || 0) + (lg.life ? 5 : 0) + (lg.posAdd || lg.pitchAdd ? 4 : 0);
      if (lg.injury || lg.suspend || lg.pitchHurt) sc -= 6;
      return sc > 2 ? 'happy' : sc < -2 ? 'sad' : null;
    }
    function viewEventResult() {
      var r = last || {}, ev = r.event;
      var card = add(rootEl, el('div', null, 'card event-result'));
      if (ev && ART && ART.scene) add(card, ART.scene(doc, ART.eventArt(ev, state.player.role), state.player.look, T, { teamId:curTeam(), color: teamColor(), mood: resultMood(r) }));
      add(card, el('h2', ev ? ev.title : '이벤트'));
      if (r.game) quickRecap(card, r.game);
      if (r.choice) add(card, el('p', '선택: ' + r.choice.label, 'muted'));
      if (r.text) add(card, el('p', r.text, 'big-text'));
      else if (r.outcome) add(card, el('p', '결과: ' + (OUTCOME[r.outcome] || r.outcome), 'big'));
      var lines = logLines(r.log);
      var ul = add(card, el('ul', null, 'log'));
      (lines.length ? lines : ['변화 없음']).forEach(function (x) { add(ul, el('li', x)); });
      var cont = button(card, '계속', 'event-next', function () {
        // 퀵 모드의 계약·이적 이벤트는 결과를 본 뒤 남은 시즌을 이어서 정산한다.
        if (state.quickMode === true && state.stage === 'pro' && ev && !ev.quickTitle && state.season && state.season.phase !== 'end') {
          if (busy) return;
          busy = true; cont.disabled = true; cont.textContent = '시즌 진행 중…';
          defer(function () { try { doneQuick(F.quickSeason(state)); } catch (e) { fail(e); } });
          return;
        }
        go('home');
      }, 'btn primary');
    }

    // ---- 시즌 결산 ----
    function finish() {
      var p0 = state.player;
      var res;
      try { res = F.finishSeason(state); } catch (e) { fail(e); return; }
      last = { res: res, name: p0.name, before: p0 };
      persist();
      go('seasonEnd');
    }
    function statBlock(parent, side, block, keys) {
      var ul = add(parent, el('ul', null, 'stats'));
      keys.forEach(function (k) { var li = add(ul, el('li')); add(li, el('span', C.records.label(k, side))); add(li, el('b', cell(k, block && block[k]))); });
    }
    // 순위별 리액션 컷씬(1~10위). 5위 이내는 가을야구 진출 문구, 우승이면 우승 장면.
    var REACT = [
      null,
      { scene: 'top', mood: 'happy', title: '정규시즌 1위!', line: '마지막 경기가 끝나자 선수단이 그라운드로 뛰쳐나와 서로 얼싸안았다.' },
      { scene: 'top', mood: 'happy', title: '정규시즌 2위!', line: '플레이오프 직행. 더그아웃에 웃음이 끊이지 않는다.' },
      { scene: 'fall', mood: 'happy', title: '정규시즌 3위', line: '준플레이오프 홈 경기를 확보했다. 관중석이 들썩인다.' },
      { scene: 'fall', mood: 'happy', title: '정규시즌 4위', line: '와일드카드 결정전은 홈에서. 1승을 안고 시작한다.' },
      { scene: 'fall', mood: 'happy', title: '정규시즌 5위', line: '마지막 날까지 가슴을 졸이다 막차를 탔다.' },
      { scene: 'mid', mood: null, title: '정규시즌 6위', line: '한 걸음이 모자랐다. 짐을 싸는 손이 무겁다.' },
      { scene: 'mid', mood: null, title: '정규시즌 7위', line: '좋은 날도 있었지만 버티지 못한 시즌이었다.' },
      { scene: 'low', mood: 'sad', title: '정규시즌 8위', line: '팬들 앞에서 고개를 숙였다. 다음 시즌을 다짐한다.' },
      { scene: 'low', mood: 'sad', title: '정규시즌 9위', line: '관중석의 한숨이 길었다. 비시즌 훈련이 길어질 것 같다.' },
      { scene: 'last', mood: 'sad', title: '최하위…', line: '비 내리는 그라운드에 홀로 남아 한참을 서 있었다.' }
    ];
    var POST_CUT = 5;
    function signed(k, d) {
      var digits = C.records.RATE_DIGITS[k] != null ? C.records.RATE_DIGITS[k] : C.records.PENDING_FMT[k];
      var t = C.records.format(k, Math.abs(d));
      return (d > 0 ? '+' : '−') + (digits != null ? t : String(Math.round(Math.abs(d) * 100) / 100));
    }
    // 전년 대비 증감: 부호는 늘면 +(up), 줄면 −(down). 색은 좋아지면 빨강(good), 나빠지면 파랑(bad).
    // ERA·WHIP·FIP처럼 낮을수록 좋은 기록은 줄어야 빨강이다.
    function delta(parent, k, cur, prev, side) {
      if (typeof cur !== 'number' || typeof prev !== 'number' || !Number.isFinite(cur) || !Number.isFinite(prev)) return null;
      var d = k === 'ip' ? C.records.ipOuts(cur) - C.records.ipOuts(prev) : cur - prev;
      if (Math.abs(d) < 1e-9) return add(parent, el('small', '±0', 'same'));
      var txt = k === 'ip' ? (d > 0 ? '+' : '−') + C.records.ipText(Math.abs(d)) : signed(k, d);
      var good = side && C.records.lowerBetter(k, side) ? d < 0 : d > 0;
      return add(parent, el('small', txt, (d > 0 ? 'up' : 'down') + (good ? ' good' : ' bad')));
    }
    function statCompare(parent, side, block, prevBlock, keys) {
      var ul = add(parent, el('ul', null, 'stats'));
      keys.forEach(function (k) {
        var li = add(ul, el('li'));
        add(li, el('span', C.records.label(k, side)));
        add(li, el('b', cell(k, block && block[k])));
        delta(li, k, block && block[k], prevBlock && prevBlock[k], side);
      });
    }
    function growthCompare(parent, applied, before, after) {
      var ul = add(parent, el('ul', null, 'stats grow'));
      Object.keys(after.stats).forEach(function (k) {
        var li = add(ul, el('li'));
        add(li, el('span', STAT[k] || k));
        var value=C.create.ratingStat(k,after.stats[k],T), previous=before&&before.stats?before.stats[k]:after.stats[k]-((applied&&applied[k])||0);
        add(li,el('b',k==='velo'?value+'km/h':value));
        delta(li,'n',value,C.create.ratingStat(k,previous,T));
      });
    }
    function viewSeasonEnd() {
      var r = last && last.res, row = r && r.row;
      if (!row) { go('home'); return; }
      var prev = r.prev, p = state.player, rank = r.rank || row.rank, rc = REACT[rank] || REACT[6];
      if (r.abroad) {
        var war = Math.max(row.bat && row.bat.war || 0, row.pit && row.pit.war || 0);
        rc = war >= 4 ? { scene: 'top', mood: 'happy', title: leagueLabel(r.abroad) + ' 맹활약!', line: '낯선 땅에서 이름을 알렸다. 현지 언론이 연일 기사를 쓴다.' }
          : war >= 1.5 ? { scene: 'mid', mood: null, title: leagueLabel(r.abroad) + ' 시즌 종료', line: '적응하며 제 몫을 해냈다.' }
          : { scene: 'low', mood: 'sad', title: leagueLabel(r.abroad) + ' 시즌 종료', line: '벽이 높았다. 다음 시즌을 다짐한다.' };
        if (row.team && row.rank) rc.line = teamName(row.team) + ' ' + (row.league === 'us' && divName(row.team) ? divName(row.team) + ' ' : '') + row.rank + '위로 시즌을 마쳤다. ' + rc.line;
        rank = 99;
      }
      add(rootEl, el('h1', seasonCaption(row.season, row.year) + ' 결산'));
      if(r.incentivePaid) add(rootEl,el('p','성과 인센티브 입금 '+won(r.incentivePaid),'notice'));
      if(r.rent) add(rootEl,el('p','빌딩 임대료 입금 '+won(r.rent),'notice'));
      // 선수 프로필과 오버롤 크게
      var hero = add(rootEl, el('div', null, 'card hero'));
      portrait(hero, p.look, 128);
      var hb = add(hero, el('div', null, 'hero-info'));
      add(hb, el('h2', last.name + ' #' + p.number));
      add(hb, el('p', rowTeam(row) + ' · ' + row.age + '세' + (row.prole ? ' · ' + roleLabel(row.prole) : ''), 'muted'));
      var ov = add(hb, el('div', null, 'ovr-big'));
      add(ov, el('span', '종합', 'ovr-label'));
      add(ov, el('b', r.ovrAfter != null ? r.ovrAfter : row.ovr));
      delta(ov, 'n', r.ovrAfter, row.ovr);
      // 순위 리액션 컷씬
      var cut = add(rootEl, el('div', null, 'card cut cut-' + (r.champ ? 'champ' : rc.scene)));
      cut.setAttribute('data-rank', r.abroad ? 'abroad' : String(rank));
      if (ART && ART.scene) add(cut, ART.scene(doc, r.champ ? 'champ' : rc.scene, p.look, T, { teamId:row.team||curTeam(), color: teams[row.team] ? teams[row.team].color : null, mood: r.champ ? 'happy' : rc.mood }));
      if (r.moved) add(rootEl, el('p', r.moved.to === 'home' ? '국내 복귀! 다음 시즌부터 ' + teamName(r.moved.team) + ' 유니폼을 입는다.' : r.moved.to === 'fa' ? (r.moved.market ? 'FA 시장에 나왔다! 원소속팀을 포함한 구단 제안을 보고 다음 시즌 팀을 고른다.' : 'FA 이적! 다음 시즌부터 ' + teamName(r.moved.team) + ' 유니폼을 입는다.') : leagueLabel(r.moved.to) + ' 진출! 다음 시즌은 바다 건너에서 뛴다.', 'move-banner'));
      add(cut, el('h2', rc.title));
      add(cut, el('p', rc.line));
      if (rank <= POST_CUT) { var fb = add(rootEl, el('p', '가을야구 진출!!', 'fall-banner')); fb.setAttribute('data-act', 'fall-banner'); }
      if (r.champ) add(rootEl, el('p', r.abroad === 'us' ? '🏆 월드시리즈 우승!' : r.abroad === 'jp' ? '🏆 일본시리즈 우승!' : '🏆 한국시리즈 우승!', 'champ-banner'));
      // 이번 시즌 딴 타이틀(수상 일지에 적힘)
      var wonTitles = (row.titles || []).map(C.records.titleLabel).filter(Boolean);
      var nhs = C.records.rowNote({ pit: row.pit }, 'reg');
      if (wonTitles.length || nhs) { var tl = add(rootEl, el('p', '🎖 ' + wonTitles.concat(nhs ? [nhs] : []).join(' · ') + ' (수상 일지에 기록)', 'title-banner')); tl.setAttribute('data-act', 'title-banner'); }
      var honors = C.records.honorLabels(row);
      if (honors.length) {
        var ap = add(rootEl, el('section', null, 'card notice'));
        ap.setAttribute('data-act', 'season-awards');
        add(ap, el('h2', '시즌 시상'));
        var al = add(ap, el('ul'));
        honors.forEach(function (x) { add(al, el('li', x)); });
        add(ap, el('p', '게임 내 시즌 기록으로 산정한 결과입니다.', 'muted small'));
      }
      if (r.drop < 0) add(rootEl, el('p', leagueLabel(r.abroad) + '의 높은 벽: 성장 점수 ' + r.drop + '(오버롤이 높을수록 줄어듦)', 'muted small'));
      // 시즌 성적(전년 대비)
      C.records.sides(row.role).forEach(function (side) {
        add(rootEl, el('h3', side === 'P' ? '투구' : '타격'));
        statCompare(rootEl, side, side === 'P' ? row.pit : row.bat, prev && (side === 'P' ? prev.pit : prev.bat),
          side === 'P' ? ['g', 'ip', 'w', 'sv', 'hld', 'era', 'so', 'fip', 'war'] : ['g', 'pa', 'avg', 'hr', 'rbi', 'ops', 'babip', 'wrcPlus', 'war']);
      });
      if (!prev) add(rootEl, el('p', '첫 시즌이라 비교할 전년 기록이 없어요.', 'muted small'));
      add(rootEl, el('h3', '능력치 성장'));
      growthCompare(rootEl, r.applied, last.before, p);
      if(r.pitchAdd)add(rootEl,el('p','새 구종: '+pitchLabel(r.pitchAdd),'notice'));
      if(r.pitchTraining)add(rootEl,el('p','구종 성장: '+pitchLabel(r.pitchTraining.id)+' '+r.pitchTraining.from+' → '+r.pitchTraining.to,'muted small'));
      if (last.quick) {
        var q = last.quick;
        add(rootEl, el('p', '누적 자산 ' + C.salary.wonText(q.balance) + ' · 결산 시 변화 ' + (q.assetGain>=0?'+':'−') + C.salary.wonText(Math.abs(q.assetGain)), 'muted'));
        if (last.title) quickRecap(rootEl, last.title);
      }
      if (r.granted) {
        var card = add(rootEl, el('div', null, 'card notice'));
        add(card, el('p', '고유 기술 획득', 'muted small'));
        var nativeGrant=state.nativeUnique===r.granted;
        if(nativeGrant&&typeof o.nativeSkillIcon==='function'){try{var icon=o.nativeSkillIcon(40);if(icon)add(card,icon);}catch(e){}}
        add(card, el('h2', nativeGrant?r.granted:A.skillLabel(r.granted, last.name)));
        add(card, el('p', nativeGrant&&typeof o.nativeSkillDesc==='function'?o.nativeSkillDesc(r.granted):A.skillTooltip(r.granted)));
      }
      var rc2 = r.retire || {};
      if (!(rc2.forced && state.stage === 'pro')) {
        dealCard(rootEl);
        seasonExtras(rootEl, true);
      }
      var row2 = add(rootEl, el('div', null, 'row'));
      if (rc2.forced && state.stage === 'pro') {
        add(rootEl, el('p', rc2.calendar ? '2051년 마지막 시즌을 마쳤어요.' : '몸이 더는 따라 주지 않는다. 이번 시즌을 끝으로 은퇴한다.', 'warn'));
        button(row2, '은퇴식', 'retire-yes', doRetire, 'btn gold');
      } else {
        button(row2, '다음 시즌', 'next-season', function () { if (last.quick) quickScreen('home'); else go('home'); }, 'btn primary');
        if (rc2.can && state.stage === 'pro') button(row2, '은퇴하기', 'retire-ask', function () { go('retireAsk'); }, 'btn ghost');
      }
      button(row2, '기록실', 'records', function () { go('records'); });
      button(row2, '직전 시즌 개인 순위표', 'season-leaders', function () { go('seasonLeaders'); }, 'btn');
    }

    // ---- 순위표 ----
    function table(parent, headers, rows, mark) {
      var tb = add(parent, el('table'));
      var tr = add(add(tb, el('thead')), el('tr'));
      headers.forEach(function (h) { add(tr, el('th', h)).setAttribute('scope','col'); });
      var body = add(tb, el('tbody'));
      rows.forEach(function (r, i) {
        var line = add(body, el('tr', null, mark && mark(i) ? 'me' : ''));
        r.forEach(function (c) { add(line, el('td', c)); });
      });
      return tb;
    }
    // 정렬 화면만 바꾼다. 팀 순위는 이미 진행된 모든 일정의 실제 결과에서 계산한다.
    var leagueTabs={standings:null,leaders:null};
    var leagueNames={AL:'아메리칸 리그',NL:'내셔널 리그',CL:'센트럴 리그',PL:'퍼시픽 리그'};
    function teamLeague(id){return (teams[id]||{}).league||'';}
    function leagueOptions(mode, parent, summary){
      var s=summary?summary.season:state.season, keys=s.full?(s.abroad==='us'?['AL','NL']:s.abroad==='jp'?['CL','PL']:[]):[];
      if(!keys.length)return null;
      var key=leagueTabs[mode], own=summary?rankTeamLeague(summary.own):teamLeague(curTeam());
      if(keys.indexOf(key)<0) key=keys.indexOf(own)>=0?own:keys[0];
      var bar=add(parent,el('div',null,'career-rank-filters'));
      keys.forEach(function(k){
        var b=button(bar,leagueNames[k],'career-'+mode+'-league-'+k,function(){leagueTabs[mode]=k;if(mode==='leaders')leaderPage=0;render();},'btn ghost');
        b.setAttribute('aria-pressed',String(k===key));
      });
      return key;
    }
    function rankingTable(parent, headers, rows, mark, act){
      var frame=add(parent,el('div',null,'scroll career-rank-table'));
      frame.setAttribute('tabindex','0');
      frame.setAttribute('role','region');
      frame.setAttribute('aria-label',act==='team-ranks'?'팀 순위 기록 표':'선수 순위 기록 표');
      var tb=table(frame,headers,rows,mark);
      tb.setAttribute('data-act',act);
      return tb;
    }
    function viewStandings() {
      add(rootEl, el('h1','팀 순위표'));
      var s0=state.season, self=curTeam();
      add(rootEl,el('p',seasonCaption(state.seasonNo,calendarYear())+' · '+(s0.full?leagueLabel(s0.abroad):'국내 리그')+(calendarStatus()?' · '+calendarStatus():''),'muted'));
      if (s0.abroad&&!s0.full){add(rootEl,el('p','간이 해외 시즌에는 팀 순위 기록이 없어요.','muted'));return;}
      var group=leagueOptions('standings',rootEl), rows=F.standings(state);
      if(group) rows=rows.filter(function(r){return teamLeague(r.team)===group;});
      if(!s0.day) add(rootEl,el('p','아직 종료된 정규시즌 경기가 없어요.','muted small'));
      var sections=s0.full&&s0.abroad==='us'?['E','C','W'].map(function(div){return {title:DIV_KO[div]+' 지구',rows:rows.filter(function(r){return r.div===div;})};}):[{rows:rows}];
      sections.forEach(function (part) {
        var top=part.rows[0], prev=null, rank=0;
        if(!top)return;
        if(part.title)add(rootEl,el('h2',part.title));
        rankingTable(rootEl, ['순위','구단','경기','승','무','패','승률','게임차'], part.rows.map(function(r,i){
          if(!prev||prev.pct!==r.pct)rank=i+1;
          prev=r;
          var gb=((top.w-r.w)+(r.l-top.l))/2;
          return [r.g?rank:'–',teamName(r.team),r.g,r.w,r.d,r.l,r.g?cell('pct',r.pct):'–',r.g&&gb?cell('gb',gb):'–'];
        }),function(i){return part.rows[i].team===self;},'team-ranks');
      });
      var s = state.season;
      if (s.ps) {
        add(rootEl, el('h2', '가을야구'));
        s.ps.series.forEach(function (x) {
          if (x.lo == null) return;
          var sid = function (v) { return v && typeof v === 'object' ? v.team : v; };   // 해외 대진은 시드가 {team, lg, seed}
          var hi = sid(s.ps.seeds[x.hi]), lo = sid(s.ps.seeds[x.lo]);
          add(rootEl, el('p', STAGE[x.k] + ': ' + teamName(hi) + ' ' + x.w[0] + ' : ' + x.w[1] + ' ' + teamName(lo) + (x.done ? ' (끝)' : ''), 'muted'));
        });
      }
      if (s.champ) add(rootEl, el('p', '우승: ' + teamName(s.champ), 'big'));
    }
    var leaderSide=null, leaderPage=0, leaderOwner=null, leaderSeason=0, leaderContext=null, leaderQuery='', leaderTeam='', LEADER_PAGE_SIZE=40;
    function previousLeaderView(){return view==='seasonLeaders'||view==='seasonLeaderHistory';}
    function bookView(){return view==='bookRanks'||view==='bookHistory';}
    function leaderSummary(){if(bookView())return bookSel&&bookSel.summary||null;return previousLeaderView()&&last&&last.res&&last.res.rankSummary||null;}
    function rankTeamName(id){var sum=leaderSummary();return sum&&sum.teams[id]?sum.teams[id].name:teamName(id);}
    function rankTeamLeague(id){var sum=leaderSummary();return sum&&sum.teams[id]?sum.teams[id].league:teamLeague(id);}
    function leaderListView(){return bookView()?'bookRanks':previousLeaderView()?'seasonLeaders':'leaders';}
    function defaultLeaderSort(){return {B:['avg',-1],P:['era',1]};}
    var leaderSort=defaultLeaderSort(),leaderDetail=null;
    var LEADER_RATES={avg:1,obp:1,slg:1,ops:1,babip:1,wrcPlus:1,era:1,whip:1,k9:1,kbb:1,fip:1,eraPlus:1,wpct:1};
    var LEADER_LOW={era:1,whip:1,fip:1};
    var LEADER_REQUIRED={B:{war:1,wrcPlus:1,babip:1},P:{eraPlus:1,war:1,w:1,l:1,hld:1,sv:1}};
    // 누적 기록실의 타자·투수 열 순서(타율·ERA가 이름 바로 옆). 상세 집계가 없는 열은 제외한다.
    var LEADER_COLS={
      B:[['avg','타율'],['g','경기'],['pa','타석'],['ab','타수'],['h','안타'],['r','득점'],['rbi','타점'],['hr','홈런'],['sb','도루'],['cs','도루 실패'],['d2','2루타'],['d3','3루타'],['bbhbp','사사구'],['obp','출루율'],['slg','장타율'],['ops','OPS'],['babip','BABIP'],['wrcPlus','wRC+'],['war','WAR']],
      P:[['era','ERA'],['g','경기'],['w','승'],['l','패'],['hld','홀드'],['sv','세이브'],['ip','이닝'],['so','삼진'],['bbhbp','사사구'],['h','피안타'],['hr','피홈런'],['pc','투구 수'],['k9','K/9'],['kbb','K/BB'],['fip','FIP'],['eraPlus','ERA+'],['war','WAR']]
    };
    function leaderSideTabs(parent,side){
      var seg=add(parent,el('div',null,'seg career-leader-side'));
      seg.setAttribute('role','group');
      seg.setAttribute('aria-label','투타 구분');
      ['B','P'].forEach(function(k){
        var id='career-leaders-side-'+k;
        var b=button(seg,k==='B'?'타자':'투수',id,function(){
          leaderSide=k;leaderPage=0;go(leaderListView());
          var next=rootEl.querySelector('[data-act="'+id+'"]');
          if(next&&typeof next.focus==='function')next.focus({preventScroll:true});
        },k===side?'on':'');
        b.className=k===side?'on':'';
        b.setAttribute('aria-pressed',String(k===side));
      });
    }
    function leaderNumbers(stats,side){
      var b=stats||{}, values={};
      function has(k){return Object.prototype.hasOwnProperty.call(b,k)&&Number.isFinite(b[k])&&b[k]>=0;}
      function all(keys){return keys.every(has);}
      function div(k,n,d){if(d>0)values[k]=n/d;}
      function known(k){return Number.isFinite(values[k]);}
      // 빈 원자료는 0으로 채우지 않는다. 새 칸은 원자료가 모두 필요한 경우에만 계산한다.
      (side==='B'?C.records.BAT_RAW:C.records.PIT_RAW).forEach(function(k){if(has(k))values[k]=b[k];});
      (side==='B'?['wrcPlus','war']:['eraPlus','war','fip']).forEach(function(k){if(Number.isFinite(b[k]))values[k]=b[k];});
      if(all(['bb','hbp']))values.bbhbp=b.bb+b.hbp;
      if(side==='B'){
        if(all(['ab','h']))div('avg',b.h,b.ab);
        if(all(['ab','h','bb','hbp','sf']))div('obp',b.h+b.bb+b.hbp,b.ab+b.bb+b.hbp+b.sf);
        if(all(['ab','h','d2','d3','hr']))div('slg',b.h+b.d2+2*b.d3+3*b.hr,b.ab);
        if(known('obp')&&known('slg'))values.ops=values.obp+values.slg;
        if(all(['ab','h','so','hr','sf']))div('babip',b.h-b.hr,b.ab-b.so-b.hr+b.sf);
      }else{
        if(has('outs'))values.ip=Math.floor(b.outs/3)+(b.outs%3)/10;
        if(all(['er','outs']))div('era',27*b.er,b.outs);
        if(all(['bb','h','outs']))div('whip',3*(b.bb+b.h),b.outs);
        if(all(['so','outs']))div('k9',27*b.so,b.outs);
        if(all(['so','bb']))div('kbb',b.so,b.bb);
        if(all(['w','l']))div('wpct',b.w,b.w+b.l);
      }
      return values;
    }
    function leadersFrom(board,games,side,lg,own,season){
      return (side==='P'?board.pit:board.bat).reduce(function(all,row){
        var me=row.id==='me', team=me?own:row.team, raw=row.stats;
        if(!raw||!me&&!row.name||!(board.teams[team]>0)||(lg&&rankTeamLeague(team)!==lg))return all;
        var min=C.records.rankMinimum(games[team],side,season.abroad);
        var eligible=min!=null&&(side==='B'?raw.pa>=min:raw.outs>=min);
        all.push({id:row.id,historyId:row.historyId,ranks:row.ranks,side:side,me:me,team:team,name:me?leaderState().player.name:row.name,eligible:eligible,values:leaderNumbers(raw,side)});
        return all;
      },[]);
    }
    function leaderState(){var sum=leaderSummary();return sum&&sum.state||state;}
    function leaderCols(rows,side){
      // 네이티브 누적 기록실 순서, 해당 시즌 집계에 있는 추가 항목만 뒤에 이어 표시.
      var extra=side==='B'?[['bb','볼넷'],['hbp','몸에 맞는 공'],['sf','희생플라이'],['sh','희생번트'],['so','삼진'],['gidp','병살타']]:
        [['er','자책점'],['bb','볼넷'],['hbp','몸에 맞는 공'],['whip','WHIP'],['gs','선발'],['wpct','승률']];
      return LEADER_COLS[side].concat(extra).filter(function(c){return LEADER_REQUIRED[side][c[0]]||rows.some(function(r){return Number.isFinite(r.values[c[0]]);});});
    }
    function sortedLeaders(rows,k,dir){
      var rate=Object.prototype.hasOwnProperty.call(LEADER_RATES,k);
      // 비율 기록은 규정 미달 선수도 보여 주되, 순위 없이 규정을 채운 선수 뒤에 둔다.
      function ranked(r){if(r.ranks)return r.ranks.has(k);return Number.isFinite(r.values[k])&&(!rate||r.eligible);}
      var out=rows.slice();
      out.sort(function(a,b){
        var x=a.values[k],y=b.values[k],h=Number.isFinite(x),j=Number.isFinite(y);
        if(ranked(a)!==ranked(b))return ranked(a)?-1:1;
        if(h!==j)return h?-1:1;
        return (h?dir*(x-y):0)||a.name.localeCompare(b.name,'ko')||String(a.team).localeCompare(String(b.team))||String(a.id).localeCompare(String(b.id));
      });
      out.forEach(function(r,i){
        var v=r.values[k];r.rank=!ranked(r)?null:r.ranks?r.ranks.get(k):i&&v===out[i-1].values[k]?out[i-1].rank:i+1;
      });
      return out;
    }
    function leaderLedger(page,side,cols,rows,key,dir){
      var total=rows.length, last=Math.max(0,Math.ceil(total/LEADER_PAGE_SIZE)-1);
      leaderPage=Math.max(0,Math.min(last,leaderPage));
      var at=leaderPage*LEADER_PAGE_SIZE, canMine=rows.findIndex(function(r){return r.me;});
      var pageNav=add(page,el('div',null,'career-leader-pages'));
      var frame=add(page,el('div',null,'scroll career-leader-scroll'));
      frame.setAttribute('tabindex','0');
      frame.setAttribute('role','region');
      frame.setAttribute('aria-label',(side==='P'?'투수':'타자')+' 순위표 (가로로 스크롤)');
      var tableEl=add(frame,el('table',null,'pt srt career-leader-ledger'));
      tableEl.setAttribute('data-act','player-ranks');
      function redraw(id,top){
        var left=frame.scrollLeft||0;
        render();
        var next=rootEl.querySelector('[data-act="'+id+'"]');
        var wrap=rootEl.querySelector('.career-leader-scroll');
        if(wrap){wrap.scrollLeft=left;if(top&&wrap.scrollIntoView)wrap.scrollIntoView({block:'start',inline:'nearest'});}
        if(next&&typeof next.focus==='function'&&!next.disabled)next.focus({preventScroll:true});
      }
      var head=add(add(tableEl,el('thead')),el('tr'));
      add(head,el('th','순위','career-leader-rank')).setAttribute('scope','col');
      add(head,el('th',side==='P'?'투수':'타자','l')).setAttribute('scope','col');
      cols.forEach(function(c){
        var k=c[0], selected=k===key, id='career-leaders-metric-'+k;
        var th=add(head,el('th',null,selected?'on':null));
        th.setAttribute('scope','col');
        if(selected)th.setAttribute('aria-sort',dir>0?'ascending':'descending');
        var b=button(th,c[1]+(selected?(dir>0?' ▲':' ▼'):''),id,function(){
          leaderSort[side]=[k,selected?-dir:LEADER_LOW[k]?1:-1];
          leaderPage=0;redraw(id);
        },'career-leader-sort');
        b.setAttribute('aria-label',c[1]+(selected?(dir>0?' 오름차순, 누르면 내림차순':' 내림차순, 누르면 오름차순'):' 정렬'));
      });
      var tbody=add(tableEl,el('tbody'));
      if(!total){
        var empty=add(add(tbody,el('tr')),el('td',(leaderQuery.trim()||leaderTeam)?'검색 결과가 없어요.':'정렬 기준을 충족하는 선수가 없어요.'));
        empty.setAttribute('colspan',cols.length+2);
      }
      rows.slice(at,at+LEADER_PAGE_SIZE).forEach(function(r){
        var tr=add(tbody,el('tr',null,r.me?'now me':null));
        tr.setAttribute('data-player',r.id);
        add(tr,el('td',r.rank==null?'–':r.rank,'career-leader-rank'));
        var starCell=tr.lastChild, first=add(tr,el('td',null,r.me?'l career-leader-own':'l'));
        if(C.playerHistory&&typeof o.playerHistoryIdentity==='function'){
          var nameLink=button(first,r.name,'leader-player-detail',function(){leaderDetail={id:r.id,historyId:r.historyId,side:side,name:r.name,team:r.team,me:r.me};go(bookView()?'bookHistory':previousLeaderView()?'seasonLeaderHistory':'leaderHistory');},'career-player-link');
          nameLink.setAttribute('aria-label',r.name+' 선수 프로필 및 통산 기록');
        }else first.textContent=r.name;
        add(first,el('small',rankTeamName(r.team)+(r.me?' · 내 선수':''),'career-leader-team'));
        if(!r.me&&canFollow())starButton(starCell,rowIds(r),r.name,'leader-star');
        cols.forEach(function(c){
          var k=c[0], v=r.values[k], show=Number.isFinite(v);
          var td=add(tr,el('td',show?cell(k,v):'–'));
          td.setAttribute('data-stat',k);
          if(show&&LEADER_RATES[k]&&!r.eligible)td.setAttribute('aria-label',c[1]+' '+cell(k,v)+', '+(side==='B'?'규정타석':'규정이닝')+' 미달');
        });
      });
      var countText=total?(at+1)+'–'+Math.min(total,at+LEADER_PAGE_SIZE)+' / '+total+'명':'0명';
      var count=add(pageNav,el('span',countText,'muted small'));
      count.setAttribute('role','status');
      function paging(node,bottom){
        var suffix=bottom?'-bottom':'', controls=add(node,el('div',null,'row'));
        var prev=button(controls,'이전','career-leaders-prev'+suffix,function(){if(leaderPage>0){leaderPage--;redraw('career-leaders-prev',bottom);}},'btn sm ghost');
        var next=button(controls,'다음','career-leaders-next'+suffix,function(){if(leaderPage<last){leaderPage++;redraw('career-leaders-next',bottom);}},'btn sm ghost');
        prev.disabled=leaderPage===0;next.disabled=leaderPage===last;
        return controls;
      }
      var controls=paging(pageNav,false);
      if(last>0){
        var footNav=add(page,el('div',null,'career-leader-pages'));
        add(footNav,el('span',countText,'muted small'));
        paging(footNav,true);
      }
      if(canMine>=0)button(controls,'내 선수 찾기','career-leaders-mine',function(){
        leaderPage=Math.floor(canMine/LEADER_PAGE_SIZE);
        redraw('career-leaders-mine');
        var ownRow=rootEl.querySelector('tr[data-player="me"]');
        if(ownRow&&typeof ownRow.scrollIntoView==='function')ownRow.scrollIntoView({block:'nearest',inline:'nearest'});
      },'btn sm ghost');
      var resetId='career-leaders-reset';
      button(controls,'정렬 초기화',resetId,function(){leaderSort[side]=defaultLeaderSort()[side];leaderPage=0;redraw(resetId);},'btn sm ghost');
    }
    function viewLeaderboards(){
      var book=bookView(), previous=previousLeaderView()||book, summary=leaderSummary(), page=add(rootEl,el('section',null,'career-leader-room'));
      if(book){
        button(page,bookSel.from==='season'?'‹ 시즌 상세':bookSel.from==='career'?'‹ 커리어 결산':'‹ 기록실','book-ranks-back',function(){if(bookSel.from==='season')recSeason=bookSel.no;go(bookSel.from);},'btn sm ghost');
      }else if(previous)button(page,'‹ 시즌 결산','season-leaders-back',function(){go('seasonEnd');},'btn sm ghost');
      add(page,el('h1',book?'시즌별 개인 순위표':previous?'직전 시즌 개인 순위표':'개인 순위표'));
      if(book)bookSeasons(page);
      if(previous&&!summary){add(page,el('p','종료된 시즌의 개인 순위 기록이 없어요.','muted'));return;}
      var board=summary?summary.board:F.seasonRanks&&F.seasonRanks(state), s=summary?summary.season:state.season,
        own=summary?summary.own:curTeam(), isUs=s.full&&s.abroad==='us', no=summary?summary.seasonNo:state.seasonNo;
      if(leaderOwner!==state||leaderSeason!==no||leaderContext!==summary){
        var keep=book&&leaderContext&&leaderContext.book===summary.book?leaderSide:null;
        leaderOwner=state;leaderSeason=no;leaderContext=summary;leaderSide=keep||(leaderState().player.role==='P'?'P':'B');
        leaderPage=0;leaderQuery='';leaderTeam='';leaderSort=defaultLeaderSort();leagueTabs.leaders=null;
      }
      var side=leaderSide;
      add(page,el('p',seasonCaption(no,summary?summary.year:calendarYear())+' · '+(s.full?leagueLabel(s.abroad):'국내 리그')+(previous?' · 정규시즌 최종':calendarStatus()?' · '+calendarStatus():''),'muted'));
      if(!previous)button(page,'내 시즌 기록실','records',function(){go('records');},'career-quiet');
      leaderSideTabs(page,side);
      var lg=leagueOptions('leaders',page,summary);
      if(!board||!board.games){
        add(page,el('p',s.teamGames?'이 저장에서 개인 순위에 집계할 수 있는 경기가 없어요.':'아직 집계한 정규시즌 경기가 없어요.','muted'));
        return;
      }
      var calendar=summary?summary.calendar:F.standings(state), games=Object.create(null), played=0, covered=0;
      calendar.forEach(function (r) {
        games[r.team]=r.g;
        played+=r.g;
        covered+=Math.min(r.g,board.teams[r.team]||0);
      });
      played=Math.floor(played/2);covered=Math.floor(covered/2);
      var replay=board.source==='score-replay';
      if(board.follow)add(page,el('p','저장한 관심 선수와 내 선수만 보여요. 순위는 그 시즌 리그 전체 기준이에요.','muted small'));
      if(book)add(page,el('p','저장된 정규시즌 최종 기록 · 팀당 '+summary.board.games+'경기','muted small'));
      else if(played>0&&covered===played)add(page,el('p','리그 정규시즌 '+played+'경기 · 전 구단 집계'+(replay?'':' · 이벤트 기록 제외'),'muted small'));
      else add(page,el('p','부분 집계: '+covered+'/'+played+'경기 · 선수별 기록이 없는 경기'+(replay?' 제외':'와 이벤트 제외'),'muted small'));
      if(replay&&board.reconstructed)add(page,el('p','선수별 기록이 없던 '+board.reconstructed+'경기는 팀 경기 결과를 바탕으로 재현했어요. 내 선수는 저장된 시즌 기록을 사용해요.','muted small'));
      if(isUs&&lg)add(page,el('p','인터리그 경기는 각 선수 소속 리그에 표시해요.','muted small'));
      var myMin=C.records.rankMinimum(games[own],side,s.abroad);
      add(page,el('p',(side==='B'?'규정타석: 소속팀 전체 경기 수 × 3.1('+(s.full?'반올림':'버림')+')':'규정이닝: 소속팀 전체 경기 수 × 1이닝')+
        (myMin==null?'':' · 내 팀 기준 '+(side==='B'?myMin+'타석':myMin/3+'이닝')),'muted small'));
      add(page,el('p','항목을 누르면 정렬할 수 있어요. 타율·ERA 같은 비율 기록은 규정 미달 선수도 표시하지만, 순위에서 제외하고 목록 뒤쪽에 보여 줘요.','muted small'));
      add(page,el('p','WAR·wRC+·ERA+는 게임 내 추정치예요.','muted small'));
      var rows=leadersFrom(board,games,side,lg,own,s), cols=leaderCols(rows,side);
      if(board.follow&&!rows.length){add(page,el('p','이 시즌에 저장한 '+(side==='P'?'투수':'타자')+' 기록이 없어요.','muted'));return;}
      if(!cols.length){add(page,el('p','표시할 선수 기록이 아직 없어요.','muted'));return;}
      var sort=leaderSort[side], key=sort[0], dir=sort[1];
      if(!cols.some(function(c){return c[0]===key;})){key=cols[0][0];dir=LEADER_LOW[key]?1:-1;}
      // 전체 리그 정렬을 먼저 확정하고 검색으로 표시 대상만 제한한다. 순위 번호는 다시 매기지 않는다.
      function searchKey(v){return String(v||'').normalize('NFKC').toLocaleLowerCase().replace(/\s+/g,'');}
      var search=add(page,el('div',null,'career-leader-search'));
      var input=add(search,el('input'));
      input.type='search';input.value=leaderQuery;input.placeholder='선수명 검색';input.maxLength=80;
      input.setAttribute('aria-label','선수명 검색');input.setAttribute('data-act','career-leaders-search');
      var teamRow=add(page,el('div',null,'career-leader-filter'));
      var teamLabel=add(teamRow,el('label','구단'));teamLabel.setAttribute('for','career-leaders-team');
      var select=add(teamRow,el('select'));select.id='career-leaders-team';select.setAttribute('data-act','career-leaders-team');
      select.setAttribute('aria-label','구단 필터');
      var option=add(select,el('option','전체 구단'));option.value='';
      var eligibleTeams=calendar.filter(function(r){return !lg||rankTeamLeague(r.team)===lg;}).map(function(r){return r.team;});
      if(!eligibleTeams.includes(leaderTeam))leaderTeam='';
      eligibleTeams.sort(function(a,b){return rankTeamName(a).localeCompare(rankTeamName(b),'ko');}).forEach(function(t){var opt=add(select,el('option',rankTeamName(t)));opt.value=t;});
      select.value=leaderTeam;
      var target=add(page,el('div',null,'career-leader-results'));
      function drawMatches(){
        var sorted=sortedLeaders(rows,key,dir), q=searchKey(leaderQuery);
        if(q||leaderTeam){
          function match(r){return (!leaderTeam||r.team===leaderTeam)&&(!q||searchKey(r.name).includes(q)||searchKey(rankTeamName(r.team)).includes(q));}
          sorted=sorted.filter(match);
        }
        while(target.firstChild)target.removeChild(target.firstChild);
        leaderLedger(target,side,cols,sorted,key,dir);
      }
      function changed(){leaderQuery=String(input.value||'').slice(0,80);leaderPage=0;drawMatches();}
      var clear=button(search,'지우기','career-leaders-search-clear',function(){input.value='';changed();input.focus();},'btn sm ghost');
      var composing=false;
      input.addEventListener('compositionstart',function(){composing=true;});
      input.addEventListener('compositionend',function(){composing=false;changed();});
      input.addEventListener('input',function(e){if(!composing&&!e.isComposing)changed();});
      select.addEventListener('change',function(){leaderTeam=eligibleTeams.includes(select.value)?select.value:'';leaderPage=0;drawMatches();});
      drawMatches();
    }

    function bookSeasons(page){
      var list=rankSeasons(), src=recSrc(), row=add(page,el('div',null,'career-leader-filter'));
      var label=add(row,el('label','시즌'));label.setAttribute('for','career-book-season');
      var select=add(row,el('select'));select.id='career-book-season';select.setAttribute('data-act','book-season');select.setAttribute('aria-label','시즌 선택');
      list.slice().reverse().forEach(function(no){
        var r=src.records.filter(function(x){return x.season===no;})[0],opt=add(select,el('option',seasonCaption(no,r&&r.year)+(r?' · '+rowTeam(r):'')));opt.value=String(no);
      });
      select.value=String(bookSel.no);
      select.addEventListener('change',function(){var no=Number(select.value);if(list.indexOf(no)>=0)openRankSeason(no,bookSel.from);});
    }
    function viewLeaderHistory(){
      var page=add(rootEl,el('section',null,'career-leader-room career-player-history')), d=leaderDetail;
      button(page,'‹ 개인 순위표','leader-history-back',function(){go(leaderListView());},'btn sm ghost');
      if(!d||!C.playerHistory){add(page,el('p','선수 기록을 확인할 수 없어요.','muted'));return;}
      scoutCard(page,d);
      add(page,el('h1',d.name+' 통산 기록'));
      add(page,el('p',rankTeamName(d.team)+' · '+(d.side==='P'?'투수':'타자')+(d.me?' · 내 선수':''),'muted'));
      var summary=leaderSummary(), board=summary?summary.board:F.seasonRanks(state), raw=board&&(d.side==='P'?board.pit:board.bat).find(function(r){return r.id===d.id;});
      var lg=summary?summary.league:F.leagueOf(state), id=d.me?'me':summary?d.historyId:o.playerHistoryIdentity(state,d.id,d.side);
      var result=C.playerHistory.series({side:d.side,id:id,league:lg,state:leaderState(),me:d.me,current:summary?null:raw&&raw.stats,currentTeam:rankTeamName(d.team),actual:o.actualPlayerHistory,teamName:teamName});
      if(summary&&raw&&raw.stats&&raw.stats.g&&!result.rows.some(function(r){return r.season===summary.seasonNo;})){
        result.rows.push({season:summary.seasonNo,year:summary.year,team:rankTeamName(d.team),stats:raw.stats,source:'virtual',done:true});
      }
      var rows=result.rows, sides=d.side;
      var actualCount=rows.filter(function(r){return r.source==='actual';}).length;
      add(page,el('p','실제 기록 '+actualCount+'시즌 · 게임 기록 '+(rows.length-actualCount)+'시즌','muted'));
      var compactCount=rows.filter(function(r){return r.compact;}).length;
      if(compactCount)add(page,el('p','오래된 가상 기록 '+compactCount+'시즌은 핵심 성적을 보존하고 상세·고급 기록은 –로 표시해요.','muted small'));
      if(result.missing&&!(board&&board.follow))add(page,el('p','저장된 개인 순위표가 없는 과거 가상 시즌 '+result.missing+'개는 제외했어요. 통산 합계는 확인된 기록 기준이에요. 저장 용량에 따라 오래된 게임 기록은 제외될 수 있어요.','muted small'));
      if(!d.me&&lg!=='kbo')add(page,el('p','해외 리그의 실제 연도별 기록은 아직 연결되지 않았어요.','muted small'));
      if(!d.me&&lg==='kbo'&&!actualCount)add(page,el('p','확인 가능한 데뷔 이전 실제 기록이 없어요.','muted small'));
      if(!rows.length){add(page,el('p','표시할 성적이 없어요.','muted'));return;}
      var decorated=rows.map(function(r){return {values:leaderNumbers(r.stats,sides)};});
      var cols=leaderCols(decorated,sides), total=leaderNumbers(C.playerHistory.total(rows,sides,C.records),sides);
      if(!d.me&&canFollow())starButton(page,rowIds(d),d.name,'history-star',true);
      var frame=add(page,el('div',null,'scroll stick career-leader-scroll'));frame.setAttribute('tabindex','0');frame.setAttribute('aria-label','선수 연도별 성적');
      var table=add(frame,el('table',null,'pt career-leader-ledger career-history-ledger'));
      var head=add(add(table,el('thead')),el('tr'));
      ['연도','소속','구분'].concat(cols.map(function(c){return c[1];})).forEach(function(label){add(head,el('th',label)).setAttribute('scope','col');});
      var tbody=add(table,el('tbody'));
      function line(label,team,source,stats,cls){
        var tr=add(tbody,el('tr',null,cls));[label,team,source].forEach(function(v){add(tr,el('td',v,'l'));});
        cols.forEach(function(c){add(tr,el('td',Number.isFinite(stats[c[0]])?cell(c[0],stats[c[0]]):'–'));});
      }
      rows.forEach(function(r,i){line(r.year||seasonCaption(r.season),r.team||'–',r.source==='actual'?'실제 기록':r.done?'가상 · 완료':'가상 · 진행 중',decorated[i].values,r.done?null:'now');});
      line('통산','–','확인 기록',total,'now me');
      add(page,el('p','정규시즌 기준 · 가상 시즌 WAR·wRC+·ERA+는 게임 추정치이며, 원자료가 없거나 통산으로 합치기 어려운 항목은 –로 표시해요.','muted small'));
      if(actualCount)add(page,el('p','실제 기록: KBO 공개 기록 기반 kbo-compare 데이터(이적 시즌 소속은 원자료 기준)','muted small'));
    }

    // ---- 기록실 ----
    // 기록실: 정규시즌·가을야구 분리(리그 기록실처럼 시즌 종류를 골라 본다). 시즌 줄을 누르면 팀별 분할·구종 상세.
    var recMode = 'reg', recSeason = null;
    function recBlock(r, which, side) { var src = which === 'post' ? (r.post || {}) : r; return (src[side === 'P' ? 'pit' : 'bat']) || {}; }
    function recTable(parent, side, rows, which, act, role) {
      var all = C.records.columns(side), lead = all[0], cols = all.slice(1);   // 대표 기록(타율·평균자책)은 고정된 시즌 열 바로 옆
      var keys = side === 'P' ? {} : null;
      var tb = add(parent, el('table', null, 'records'));
      tb.setAttribute('data-act', act);
      var tr = add(add(tb, el('thead')), el('tr'));
      var head = ['시즌', C.records.label(lead, side), '나이', '소속'].concat(side === 'P' ? ['보직'] : ['종합']).concat(cols.map(function (k) { return C.records.label(k, side); })).concat(['비고']);
      head.forEach(function (h) { add(tr, el('th', h)); });
      var body = add(tb, el('tbody'));
      rows.forEach(function (r) {
        var b = recBlock(r, which, side);
        var line = add(body, el('tr', null, 'pick'));
        line.setAttribute('data-act', 'season-' + r.season);
        line.addEventListener('click', function () { if (busy) return; recSeason = r.season; go('season'); });
        if (side === 'P') { keys = {}; C.records.roleKeys(groupOf(r.prole)).forEach(function (k) { keys[k] = true; }); }
        [r.year || r.season, cell(lead, b[lead]), r.age, rowTeam(r), side === 'P' ? (r.prole ? roleLabel(r.prole) : '-') : r.ovr].forEach(function (c) { add(line, el('td', c)); });
        cols.forEach(function (k) { add(line, el('td', cell(k, b[k]), keys && keys[k] ? 'key' : null)); });
        // 비고: 그 시즌 타이틀(정규시즌 표만)과 노히트노런·퍼펙트게임
        add(line, el('td', C.records.rowNote(r, which) || '-', 'note'));
      });
      return tb;
    }
    // 수상 일지: 시즌 | 나이 | 소속 | 타이틀 | 비고. 타이틀은 그 시즌 개인 순위표 1위(순위표가 없는 시즌만 추정값과 비교)
    function awardTable(parent, records) {
      add(parent, el('h2', '수상 일지'));
      var log = C.records.awardLog(records);
      if (!log.length) { var e = add(parent, el('p', '아직 수상 기록이 없어요. 프로 시즌 시상과 기록 타이틀이 여기에 쌓여요.', 'muted')); e.setAttribute('data-act', 'award-empty'); return null; }
      var tb = table(add(parent, el('div', null, 'scroll stick')), ['시즌', '나이', '소속', '수상·기록', '비고'], log.map(function (x) {
        var rec = records.filter(function (r) { return r.season === x.season; })[0] || x;   // 시즌 중 이적이면 'A→B (토탈)'
        return [seasonCaption(x.season, rec && rec.year), x.age + '세', rowTeam(rec), x.title, x.note || '-'];
      }));
      tb.setAttribute('data-act', 'award-log');
      if (records.some(function (r) { return C.records.honorLabels(r).length; }))
        add(parent, el('p', '시즌 시상은 게임 내 성적과 비교 기준으로 산정해요. 수비 전용 골든글러브는 실제 시뮬레이션의 수비 이닝·아웃 전환을, 시리즈 MVP는 최종 시리즈 성적만 봅니다.', 'muted small'));
      if (log.some(function (x) { return x.est; })) add(parent, el('p', '‘지난 기록으로 판정’은 수상 일지가 생기기 전 시즌을 남은 기록으로 다시 판정한 줄이에요.', 'muted small'));
      return tb;
    }
    function viewRecords() {
      var S = recSrc(), p = S;
      add(rootEl, el('h1', p.name + ' 기록실'));
      if (!S.records.length) add(rootEl, el('p', '아직 끝난 프로 시즌이 없어요. 시즌을 마치면 한 줄씩 쌓입니다.', 'muted'));
      else {
        var tabs = add(rootEl, el('div', null, 'row tabs'));
        button(tabs, '정규시즌', 'records-reg', function () { recMode = 'reg'; go('records'); }, recMode === 'reg' ? 'btn primary' : 'btn');
        button(tabs, '가을야구', 'records-post', function () { recMode = 'post'; go('records'); }, recMode === 'post' ? 'btn primary' : 'btn');
        var booked = rankSeasons();
        if (booked.length) button(rootEl, '시즌별 개인 순위표 (' + booked.length + '시즌)', 'records-ranks', function () { openRankSeason(booked[booked.length - 1], 'records'); }, 'btn');
        else if (RANKS && legendSel) add(rootEl, el('p', '이 선수는 저장된 개인 순위표가 없어요. 순위표는 이 기기에 최근 저장한 ' + T.legacy.maxRankBooks + '명, 구글 계정에 최근 ' + T.legacy.cloudRankBooks + '명까지 남아요.', 'muted small'));
        add(rootEl, el('p', '시즌 줄을 누르면 팀별 기록' + (p.role !== 'B' ? '과 구종별 구속·구사율' : '') + '을 볼 수 있어요.' + (p.role !== 'B' ? ' 굵은 글씨는 그 시즌 보직의 핵심 기록이에요.' : ''), 'muted small'));
        C.records.sides(p.role).forEach(function (side, i) {
          var rows = S.records.filter(function (r) { return recMode === 'reg' || C.records.used(recBlock(r, 'post', side), side); });
          if (p.role === 'TW') add(rootEl, el('h2', side === 'P' ? '투구' : '타격'));
          if (!rows.length) { add(rootEl, el('p', '가을야구에 나간 시즌이 아직 없어요.', 'muted')); return; }
          var wrap = add(rootEl, el('div', null, 'scroll stick'));
          recTable(wrap, side, rows, recMode, (recMode === 'post' ? 'records-post-table' : 'records-table') + (i === 0 ? '' : '-' + side));
        });
        if (recMode === 'reg') awardTable(rootEl, S.records);
        if (recMode === 'reg' && S.records.some(function (r) { return typeof r.salary === 'number'; })) { add(rootEl, el('h2', '연도별 연봉')); salaryTable(add(rootEl, el('div', null, 'scroll stick')), S.records, 'salary-table'); }
        add(rootEl, el('h2', '통산 기록 합계'));
        // 정규시즌 통산을 리그별로(국내 → 일본 → 미국). 리그 이름은 묶음이 넘긴 leagueNames(실명판만 리그 약칭), 없으면 '국내'·리그 라벨.
        var lgRecs = {}, lgOrder = ['kbo', 'jp', 'us'];
        S.records.forEach(function (r) { var lg = r.league || 'kbo'; if (lgOrder.indexOf(lg) < 0) lgOrder.push(lg); (lgRecs[lg] = lgRecs[lg] || []).push(r); });
        var lgUsed = lgOrder.filter(function (lg) { return lgRecs[lg]; });
        totalsTable(rootEl, p.role, lgUsed.length > 1 ? '정규시즌 · 전체' : '정규시즌 · ' + lgName2(lgUsed[0]), C.records.totals(S.records), 'totals-reg');
        if (lgUsed.length > 1) lgUsed.forEach(function (lg) { totalsTable(rootEl, p.role, '정규시즌 · ' + lgName2(lg) + ' (' + lgRecs[lg].length + '시즌)', C.records.totals(lgRecs[lg]), 'totals-reg-' + lg); });
        totalsTable(rootEl, p.role, '가을야구', C.records.totals(S.records, 'post'), 'totals-post');
      }
      button(rootEl, '돌아가기', 'back', function () {
        if (legendSel) { var from = legendSel.from; legendSel = null; go(from); return; }
        go(state.stage === 'retired' ? 'career' : 'home');
      });
    }
    function simpleTable(parent, side, labels, rows, act) {
      var cols = C.records.columns(side);
      var tb = table(parent, labels.concat(cols.map(function (k) { return C.records.label(k, side); })), rows.map(function (x) {
        return x.head.concat(cols.map(function (k) { return cell(k, x.b && x.b[k]); }));
      }));
      tb.setAttribute('data-act', act);
      return tb;
    }
    function viewSeason() {
      var r = null;
      recSrc().records.forEach(function (x) { if (x.season === recSeason) r = x; });
      if (!r) { go('records'); return; }
      add(rootEl, el('h1', seasonCaption(r.season, r.year) + ' 상세'));
      if (rankSeasons().indexOf(r.season) >= 0) button(rootEl, '이 시즌 개인 순위표', 'season-ranks', function () { openRankSeason(r.season, 'season'); }, 'btn');
      add(rootEl, el('p', rowTeam(r) + ' · ' + r.age + '세 · 종합 ' + r.ovr + (r.prole ? ' · ' + roleLabel(r.prole) : '') + (r.position && r.role !== 'P' ? ' · ' + posLabel(r.position) : ''), 'muted'));
      C.records.sides(r.role).forEach(function (side) {
        var blk = side === 'P' ? 'pit' : 'bat', tag = r.role === 'TW' ? (side === 'P' ? ' · 투구' : ' · 타격') : '';
        var parts = (r.parts || []).filter(function (pt) { return pt.team && C.records.used(pt[blk], side); });
        add(rootEl, el('h3', '정규시즌 팀별' + tag));
        var rows = (parts.length > 1 ? parts : []).map(function (pt) { return { head: [pt.teamLabel || teamName(pt.team)], b: pt[blk] }; });
        rows.push({ head: [parts.length > 1 ? '토탈' : rowTeam(r)], b: r[blk] });
        simpleTable(add(rootEl, el('div', null, 'scroll stick')), side, ['소속'], rows, 'season-parts-' + side);
        if (C.records.used(r.post && r.post[blk], side)) {
          add(rootEl, el('h3', '가을야구' + tag));
          simpleTable(add(rootEl, el('div', null, 'scroll stick')), side, ['소속'], [{ head: [rowTeam(r)], b: r.post[blk] }], 'season-post-' + side);
        }
      });
      if (r.role !== 'B') {
        add(rootEl, el('h3', '구종별 평균 구속·구사율'));
        var mix = C.records.pitchMix(r.pitches);
        if (!mix.length) add(rootEl, el('p', '이 시즌 투구 기록이 없어요.', 'muted'));
        else {
          var tb = table(add(rootEl, el('div', null, 'scroll')), ['구종', '구사율', '평균 구속', '투구 수'], mix.map(function (m) {
            return [pitchLabel(m.id), m.share.toFixed(1) + '%', m.velo == null ? '-' : m.velo.toFixed(1) + 'km/h', m.n];
          }));
          tb.setAttribute('data-act', 'season-pitches');
        }
      }
      button(rootEl, '기록실로', 'back', function () { go('records'); });
    }

    function viewError() {
      add(rootEl, el('h1', '문제가 생겼어요'));
      add(rootEl, el('p', last && last.error ? last.error : '알 수 없는 오류', 'muted'));
      button(rootEl, '홈으로', 'back', function () { go(state ? 'home' : 'start'); });
    }

    var newsSelect=null, newsCid=null, newsLatest=null, newsFilter='all', newsPage=0, newsCache=null, newsSettings=false, newsQuery='', newsTab='center', newsOpen=null, newsKind='all', newsFeed={main:null,talk:null}, newsReturn=null;
    // 고른 시즌의 명단과 소식 목록. 같은 해를 다시 그릴 때 명단을 새로 만들지 않는다.
    function newsNotices(year){
      if(!newsCache||newsCache.year!==year||newsCache.cid!==state.cid){
        var snapshots=null;
        if(year!=null)try{snapshots=o.newsSnapshots(state,year)}catch(e){snapshots=null;}
        newsCache={year:year,cid:state.cid,snapshots:snapshots};
      }
      var snap=newsCache.snapshots||{};
      return {snap:snap,notices:C.news.build({current:snap.current,previous:snap.previous,year:year,state:state,
        seasonNo:newsSelect,teams:typeof F.allTeams==='function'?F.allTeams(state):A.teams(),records:C.records})};
    }
    // 지난 시즌 부문별 1위와 관심 선수 성적(순위표 기록이 있는 시즌만)
    var LEAD_NEWS=[['B','avg','타율'],['B','hr','홈런'],['B','rbi','타점'],['P','era','평균자책점'],['P','w','다승'],['P','so','탈삼진']];
    function newsLeaders(no,prefs){
      var key=no+'|'+state.cid+'|'+(state.records||[]).length+'|'+prefs.players.map(function(p){return p[0];}).join();
      if(newsCache.leadKey===key)return newsCache.lead;
      newsCache.leadKey=key;newsCache.lead=null;
      var packet=RANKS&&(state.rankHistory||[]).filter(function(p){return p[0]===no;})[0];if(!packet)return null;
      try{
        var book=C.playerHistory.openArchive(C.playerHistory.archive([packet],rankNames(state))),sum=book&&rankSummary(no,book,recSrc());if(!sum)return null;
        var games=Object.create(null),items=[],watch=[],leaguePlayers=[];sum.calendar.forEach(function(c){games[c.team]=c.g;});
        // 미국·일본은 내 팀이 속한 리그만 본다
        var lg=(sum.teams[sum.own]||{}).league||'',rows={};
        ['B','P'].forEach(function(side){rows[side]=leadersFrom(sum.board,games,side,null,sum.own,sum.season).filter(function(r){return (sum.teams[r.team].league||'')===lg;});});
        LEAD_NEWS.forEach(function(m){
          var top=sortedLeaders(rows[m[0]],m[1],LEADER_LOW[m[1]]?1:-1)[0],v=top&&top.values[m[1]];if(!top||top.rank!==1||!Number.isFinite(v)||!top.name)return;
          var text=cell(m[1],v)+({hr:'개',rbi:'개',w:'승',so:'개'}[m[1]]||'');
          items.push({key:m[1],side:m[0],label:m[2],name:top.name,me:top.me,team:rankLabelOf(sum,top.team),text:m[1]==='avg'?text.replace(/^0/,''):text,ids:top.me?[]:followIds(top.historyId)});
        });
        ['B','P'].forEach(function(side){(side==='B'?sum.board.bat:sum.board.pit).forEach(function(r){
          if(r.id==='me'||!r.name||!r.stats)return;
          var line=C.news.season(side,side==='B'?{bat:r.stats}:{pit:r.stats},C.records);
          if(line.games>=10){
            var x={id:r.historyId||r.id,ids:followIds(r.historyId||r.id),name:r.name,team:rankLabelOf(sum,r.team),side:side,games:line.games,wrcPlus:r.stats.wrcPlus,line:line.line,short:line.short,plus:line.plus,year:sum.year,table:line.table};
            leaguePlayers.push(x);if(followed(x.ids,prefs))watch.push(x);
          }
        });});
        newsCache.lead={season:no,year:sum.year,league:(sum.season.abroad?leagueLabel(sum.season.abroad)+(lg?' '+lg:''):'국내 리그')+' 정규시즌',items:items,watch:watch,leaguePlayers:leaguePlayers};
      }catch(e){newsCache.lead=null;}
      return newsCache.lead;
    }
    function rankLabelOf(sum,id){return sum.teams[id]?sum.teams[id].name:teamName(id)||id;}
    function newsContext(year,prefs){
      var got=newsNotices(year),latest=newsSelect===state.seasonNo,done=(state.records||[]).some(function(r){return r.season===newsSelect;});
      var names=Object.create(null),live=null,liveTeamRows=[],s=state.season||{};
      (typeof F.allTeams==='function'?F.allTeams(state):A.teams()).concat(got.snap.previous&&got.snap.previous.clubs||[],got.snap.current&&got.snap.current.clubs||[]).forEach(function(t){names[t.id]=t.name||t.short;});
      if(latest&&!done&&!(s.abroad&&!s.full)){
        live=currentLine('reg');var mine=myRecord(),table=mine?F.standings(state):[],board=null;liveTeamRows=table;
        var day=state.seasonNo+'|'+s.phase+'|'+s.day;
        if(newsCache.day!==day){
          newsCache.day=day;newsCache.plus={};newsCache.liveLeaguePlayers=[];
          try{board=(live.bat.g||live.pit.g||(s.results&&s.results.length))&&F.seasonRanks&&F.seasonRanks(state);}catch(e){board=null;}
          if(board)['B','P'].forEach(function(side){
            ((side==='B'?board.bat:board.pit)||[]).forEach(function(r){
              if(r.id==='me'||!r.name||!r.stats)return;
              var ln=C.news.season(side,side==='B'?{bat:r.stats}:{pit:r.stats},C.records);
              if(ln.games<10)return;
              var id=r.historyId||r.id;if(typeof o.playerHistoryIdentity==='function')try{id=o.playerHistoryIdentity(state,r.id,side)||id;}catch(e){}
              newsCache.liveLeaguePlayers.push({id:id,ids:followIds(id),name:r.name,team:names[r.team]||r.team,teamId:r.team,side:side,games:ln.games,wrcPlus:r.stats.wrcPlus,line:ln.line,short:ln.short,plus:ln.plus,year:year,table:ln.table});
            });
          });
          if(board)[['bat','wrcPlus'],['pit','eraPlus']].forEach(function(k){var me=(board[k[0]]||[]).filter(function(r){return r.id==='me';})[0];if(me&&Number.isFinite(me.stats[k[1]]))newsCache.plus[k[0]]=[k[1],me.stats[k[1]]];});
        }
        ['bat','pit'].forEach(function(k){var x=newsCache.plus[k];if(x)live[k][x[0]]=x[1];});
        // 미국·일본은 소속 리그 안에서 순위를 센다
        if(mine)table=table.filter(function(r){return teamLeague(r.team)===teamLeague(mine.team);});
        if(mine){live.w=mine.w;live.d=mine.d;live.l=mine.l;live.rank=mine.w+mine.l>0?table.findIndex(function(r){return r.team===mine.team;})+1:0;}
      }
      var lead=newsLeaders(done?newsSelect:latest?newsSelect-1:newsSelect,prefs),leaguePlayers=done||!latest?(lead&&lead.leaguePlayers||[]):(newsCache.liveLeaguePlayers||[]);
      return {seasonNo:newsSelect,year:year,latest:latest,cid:state.cid,state:state,notices:got.notices,records:C.records,money:function(m){return won(m).replace(/억$/,'억원');},live:live,leaders:lead,watch:lead?lead.watch:[],
        matchTeam:latest&&F.myTeam?names[F.myTeam(state)]:null,matchResults:latest&&F.recentPublicResults?F.recentPublicResults(state).map(function(r){return Object.assign(r,{home:names[r.homeId],away:names[r.awayId],date:year+'시즌'});}):[],
        snapshot:got.snap.current||null,leaguePlayers:leaguePlayers,liveTeamRows:liveTeamRows.map(function(t,i){return Object.assign({rank:i+1},t);}),clubs:got.snap.current?got.snap.current.clubs||[]:A.teams(),teamName:function(id){return id&&names[id]||'';},
        rng:C.rng.createRng,follow:function(id){return !!id&&prefs.players.some(function(p){return p[0]===id;});}};
    }
    function newsScroller(){return doc.getElementById&&doc.getElementById('careerHost')||doc.scrollingElement||doc.documentElement;}
    function newsScroll(top){var host=newsScroller();if(host)host.scrollTop=Math.max(0,top||0);}
    function newsState(t){return newsFeed[t]||(newsFeed[t]={query:'',board:'all',type:'all',section:'all',team:'all',layout:t==='talk'?'feed':'list',start:0,count:20});}
    function resetNewsFeed(){newsFeed={main:null,talk:null};newsReturn=null;newsOpen=null;newsKind='all';}
    function openStory(id){
      var h=newsScroller();newsReturn={id:id,top:h?h.scrollTop:0};newsOpen=id;render();newsScroll(0);
      var b=rootEl.querySelector('[data-act="news-story-back"]');if(b&&b.focus)b.focus({preventScroll:true});
    }
    function storyData(year,prefs,talk){
      var ctx=newsContext(year,prefs),key=[newsSelect,year,state.seasonNo,(state.season||{}).day,(state.season||{}).phase,(state.records||[]).length,prefs.players.map(function(p){return p[0];}).join('|')].join(':');
      if(!newsCache.story||newsCache.story.key!==key)newsCache.story={key:key};
      var k=talk?'talk':'main';
      if(!newsCache.story[k])newsCache.story[k]=talk?C.news.community(ctx):C.news.articles(ctx);
      return {ctx:ctx,list:newsCache.story[k]};
    }
    function nCount(v){return Number.isFinite(Number(v))?Number(v).toLocaleString('ko-KR'):'0';}
    function countWords(x){return (x.up?(x.board==='sns'?'마음 ':'추천 ')+nCount(x.up)+'   ':'')+'댓글 '+nCount((x.comments||[]).length)+'   조회 '+nCount(x.views);}
    function hasSticker(c){return c&&root.SignatureReactionStickers&&root.SignatureReactionStickers.has(c.sticker);}
    function reaction(parent,c,preview){
      if(hasSticker(c)){
        var img=add(parent,el('img',null,'career-comment-sticker'+(preview?' preview':'')));
        img.setAttribute('src',root.SignatureReactionStickers.src(c.sticker));
        img.setAttribute('alt',root.SignatureReactionStickers.describe(c.sticker));
        img.setAttribute('width',preview?'48':'96');img.setAttribute('height',preview?'48':'96');
        img.setAttribute('data-sticker',c.sticker);
      }else if(c&&typeof c.text==='string'&&c.text.trim())add(parent,el(preview?'span':'p',c.text));
    }
    var THREAD_LABEL={poll:'투표',question:'질문',numbers:'기록',counter:'반론',tactics:'전술',season:'시즌',compare:'비교',watch:'관전',debate:'토론',note:'메모',caution:'주의',summary:'정리',short:'짧은 글',whatif:'가상 토론',fan:'응원',long:'장문'};
    var TALK_LABEL={official:'오피셜',rumor:'찌라시',review:'선수 평가',discussion:'토론',question:'질문',reaction:'반응',analysis:'분석',joke:'잡담',daily:'일상',other:'잡담'};
    function kindLabel(k){return TALK_LABEL[k]||k||'게시글';}
    function verdict(parent,x){if(x.verdict)add(parent,el('span',{open:'확인 안 됨',hit:'사실로 확인',miss:'사실 아님'}[x.verdict]||'미확인','career-verdict '+x.verdict));}
    function articleMeta(meta,x,talk,ctx){
      if(talk){add(meta,el('span',x.threadType&&THREAD_LABEL[x.threadType]||kindLabel(x.type),'career-news-tag '+x.type));add(meta,el('span',x.boardName||C.news.BOARDS[x.board]||''));verdict(meta,x);}
      else{add(meta,el('span',x.section,'career-news-tag'));if(x.date)add(meta,el('span',typeof x.date==='number'?x.date+'년':x.date));}
      if((x.ids||[]).some(ctx.follow))add(meta,el('span','★ 관심 선수','career-story-star'));
    }
    function renderNewsRow(box,x,talk,ctx,feed,i){
      var b=add(box,el('button',null,'career-story'+(talk?(feed?' career-post-feed':' career-post-row'):i===0?' lead':'')));
      b.setAttribute('type','button');b.setAttribute('data-act','news-story');b.setAttribute('data-story',x.id);
      b.addEventListener('click',function(){if(!busy)openStory(x.id);});
      var meta=add(b,el('span',null,'career-story-meta'));
      articleMeta(meta,x,talk,ctx);
      if(talk&&feed)add(meta,el('span',x.author||'','career-post-author'));
      add(b,el('strong',x.title));
      if(talk){
        if(feed){
          add(b,el('span',x.body||'','career-post-preview'));
          var comment=(x.comments||[])[0];
          if(comment&&(hasSticker(comment)||comment.text)){var prev=add(b,el('span',null,'career-post-comment-preview'));add(prev,el('b',comment.author||''));reaction(prev,comment,true);}
        }
        var foot=add(b,el('span',null,'career-post-foot'));if(!feed)add(foot,el('span',x.author||''));add(foot,el('span',countWords(x)));
      }else{
        if(x.sub)add(b,el('span',x.sub,'career-story-deck-short'));
        if(x.paras&&x.paras[0])add(b,el('span',x.paras[0],'career-story-sub'));
      }
    }
    function newsStories(year,prefs){
      var talk=newsTab==='talk',f=newsState(newsTab),data=storyData(year,prefs,talk),ctx=data.ctx,all=data.list;
      var open=newsOpen&&all.find(function(x){return x.id===newsOpen;});
      if(open){
        button(rootEl,talk?'‹ 커뮤니티 목록':'‹ 주요 소식 목록','news-story-back',function(){
          var ret=newsReturn||{id:newsOpen,top:0};newsOpen=null;render();
          var b=Array.prototype.filter.call(rootEl.querySelectorAll('[data-act="news-story"]'),function(x){return x.getAttribute('data-story')===ret.id;})[0];
          if(b&&b.focus)b.focus({preventScroll:true});newsScroll(ret.top);
        },'btn sm ghost career-story-back');
        (talk?postDetail:storyDetail)(open);return;
      }
      newsOpen=null;
      var panel=add(rootEl,el('section',null,'career-feed-panel'));
      var mast=add(panel,el('header',null,'career-feed-mast'));
      add(mast,el('h2',talk?'야구 커뮤니티':'야구 뉴스룸'));
      add(mast,el('span','게임 속 가상 '+(talk?'게시글':'기사'),'career-fiction-tag'));
      var searchRow=add(panel,el('div',null,'career-feed-search-row'));
      var q=add(searchRow,el('input',null,'career-news-search'));q.setAttribute('type','search');q.setAttribute('placeholder','선수, 구단, 검색어');q.setAttribute('aria-label',talk?'커뮤니티 검색':'기사 검색');q.setAttribute('data-act','news-feed-search');q.value=f.query;
      var clearButton=button(searchRow,'지우기','news-feed-clear',function(){q.value='';f.query='';resetResults();q.focus();},'btn ghost');
      var tools=add(panel,el('div',null,'career-feed-tools')),layouts=null;
      function select(parent,label,act,choices,selected,cb){
        var wrap=add(parent,el('label',null,'career-feed-select'));add(wrap,el('span',label));
        var sel=add(wrap,el('select'));sel.setAttribute('data-act',act);sel.setAttribute('aria-label',label);
        choices.forEach(function(t){var opt=add(sel,el('option',t[1]));opt.value=t[0];});
        sel.value=selected;sel.addEventListener('change',function(){if(!busy){cb(sel.value);resetResults();}});return sel;
      }
      var types=Array.from(new Set(all.map(function(x){return talk?x.type:x.section;}).filter(Boolean)));
      if(talk){
        var forms=Array.from(new Set(all.map(function(x){return x.threadType;}).filter(Boolean)));
        var boards=Array.from(new Set(all.map(function(x){return x.board;}).filter(Boolean)));
        if(boards.indexOf(f.board)<0)f.board='all';
        if(types.indexOf(f.type)<0&&forms.indexOf(String(f.type).replace(/^form:/,''))<0)f.type='all';
        select(tools,'게시판','news-board-select',[['all','전체 게시판']].concat(boards.map(function(b){return [b,C.news.BOARDS[b]||b];})),f.board,function(v){f.board=v;});
        select(tools,'분류','news-talk-kind',[['all','전체 분류']].concat(types.map(function(k){return [k,kindLabel(k)];}),forms.map(function(k){return ['form:'+k,THREAD_LABEL[k]||k];})),f.type,function(v){f.type=v;newsKind=v;});
        layouts=el('div',null,'career-feed-layout');layouts.setAttribute('role','group');layouts.setAttribute('aria-label','보기 형식');
        [['feed','피드'],['list','목록']].forEach(function(k){
          var b=button(layouts,k[1],'news-layout-'+k[0],function(){f.layout=k[0];Array.prototype.forEach.call(layouts.children,function(x){x.setAttribute('aria-pressed',String(x.getAttribute('data-act')==='news-layout-'+f.layout));});renderResults();},'btn ghost');b.setAttribute('aria-pressed',String(f.layout===k[0]));
        });
      }else{
        if(types.indexOf(f.section)<0)f.section='all';
        select(tools,'분야','news-section-select',[['all','전체 기사']].concat(types.map(function(k){return [k,k];})),f.section,function(v){f.section=v;});
      }
      var teamChoices=Array.from(new Set(all.reduce(function(a,x){return a.concat(x.teamIds||[]);},[]))).filter(function(id){return id&&ctx.teamName(id);});
      if(teamChoices.length){
        if(teamChoices.indexOf(f.team)<0)f.team='all';
        select(tools,'구단','news-team-select',[['all','전체 구단']].concat(teamChoices.sort(function(a,b){return ctx.teamName(a).localeCompare(ctx.teamName(b));}).map(function(id){return [id,ctx.teamName(id)];})),f.team,function(v){f.team=v;});
      }else f.team='all';
      var countRow=add(panel,el('div',null,'career-feed-count-row')),count=add(countRow,el('p',null,'career-feed-count'));count.setAttribute('aria-live','polite');if(layouts)add(countRow,layouts);
      var box=add(panel,el('div',null,'career-news-list '+(talk?'career-community-list':'career-article-list')));box.setAttribute('data-act',talk?'career-talk-list':'career-story-list');
      var pages=add(panel,el('div',null,'career-feed-pages'));
      function matches(){
        var list=all.filter(function(x){if(f.team!=='all'&&(x.teamIds||[]).indexOf(f.team)<0)return false;return talk?(f.board==='all'||f.board===x.board)&&(f.type==='all'||f.type===x.type||f.type==='form:'+x.threadType):(f.section==='all'||f.section===x.section);});
        if(typeof C.news.search==='function')return C.news.search(list,f.query);
        var terms=String(f.query||'').trim().toLowerCase().split(/\s+/).filter(Boolean);
        return terms.length?list.filter(function(x){var hay=JSON.stringify(x).toLowerCase();return terms.every(function(t){return hay.indexOf(t)>=0;});}):list;
      }
      function resetResults(){f.start=0;f.count=20;renderResults();}
      function renderResults(){
        while(box.firstChild)box.removeChild(box.firstChild);while(pages.firstChild)pages.removeChild(pages.firstChild);
        var list=matches(),total=list.length;
        if(f.start>=total){f.start=0;f.count=20;}
        var end=Math.min(total,f.start+f.count),shown=list.slice(f.start,end);
        count.textContent=(talk?'게시글 ':'기사 ')+nCount(total)+'개'+(total?'  ('+nCount(f.start+1)+'–'+nCount(end)+')':'');
        clearButton.disabled=!f.query;
        if(!shown.length){add(box,el('p',f.query?'검색 결과가 없습니다.':'이 시즌에는 해당 글이 없습니다.','career-feed-empty'));return;}
        shown.forEach(function(x,i){renderNewsRow(box,x,talk,ctx,f.layout==='feed',i);});
        if(f.start>0)button(pages,'이전 글','news-feed-prev',function(){f.start=Math.max(0,f.start-80);f.count=20;renderResults();newsScroll(0);},'btn ghost');
        if(end<total)button(pages,f.count<80?'20개 더 보기':'다음 글','news-feed-more',function(){
          var h=newsScroller(),top=h?h.scrollTop:0,oldEnd=end;
          if(f.count<80){f.count+=20;renderResults();newsScroll(top);var next=box.children[oldEnd-f.start];if(next&&next.focus)next.focus({preventScroll:true});}
          else{f.start=end;f.count=20;renderResults();newsScroll(0);}
        },'btn ghost');
      }
      q.addEventListener('input',function(){f.query=String(q.value||'').slice(0,160);resetResults();});
      q.addEventListener('search',function(){f.query=String(q.value||'').slice(0,160);resetResults();});
      renderResults();
    }
    function storyDetail(x){
      var a=add(rootEl,el('article',null,'career-story-page career-article-page'));
      var meta=add(a,el('p',null,'career-story-meta'));add(meta,el('span',x.section,'career-news-tag'));add(meta,el('span','게임 속 가상 기사','career-fiction-tag'));
      add(a,el('h2',x.title));if(x.sub)add(a,el('p',x.sub,'career-story-deck'));
      add(a,el('p','시그니처 베이스볼'+(x.date?'   '+x.date:''),'small muted career-story-by'));
      (x.paras||[]).forEach(function(t){add(a,el('p',t));});
      if(x.table){
        add(a,el('h3',x.table.title));var dl=add(a,el('dl',null,'career-story-table'));
        x.table.rows.forEach(function(r){var d=add(dl,el('div'));add(d,el('dt',r[0]));add(d,el('dd',r[1]));});
      }
    }
    function postDetail(x){
      var a=add(rootEl,el('article',null,'career-story-page career-talk-'+x.board));
      var meta=add(a,el('p',null,'career-story-meta'));add(meta,el('span',x.threadType&&THREAD_LABEL[x.threadType]||kindLabel(x.type),'career-news-tag '+x.type));add(meta,el('span',x.boardName));verdict(meta,x);add(meta,el('span','게임 속 가상 게시글','career-fiction-tag'));
      add(a,el('h2',x.title));
      var by=add(a,el('p',null,'small muted career-story-by'));add(by,el('span',x.author));add(by,el('span',countWords(x)));
      String(x.body||'').split('\n').forEach(function(t){if(t)add(a,el('p',t));});
      add(a,el('h3','댓글 '+nCount((x.comments||[]).length)));
      var ul=add(a,el('ul',null,'career-comments'));
      (x.comments||[]).forEach(function(c){
        var nested=!!(c.reply||c.parentId||c.depth>0),li=add(ul,el('li',null,nested?'reply':null)),head=add(li,el('p',null,'career-story-meta'));
        if(nested)add(head,el('span','답글','career-reply-label'));
        add(head,el('span',c.author||''));
        if(c.up)add(head,el('span','추천 '+nCount(c.up)));
        if(c.late)add(head,el('span','나중에 달린 댓글'));
        reaction(li,c,false);

      });
    }
    function viewNews() {
      if(!state||state.stage!=='pro'||!C.news||typeof o.newsSnapshots!=='function')return;
      var now=state.seasonNo;
      if(newsCid!==state.cid||newsLatest!==now){
        newsCid=state.cid;newsLatest=now;newsSelect=now;newsFilter='all';newsPage=0;newsCache=null;newsSettings=false;newsQuery='';resetNewsFeed();
      }
      newsSelect=Math.max(1,Math.min(now,newsSelect||now));
      var y=calendarYear(), year=y==null?null:y-(now-newsSelect);
      var prefs=C.news.clean(state.newsPrefs);
      function saveNews(){state.newsPrefs=C.news.clean(prefs);persist();newsPage=0;render();}
      var ownTeam=(state.player.history||[]).filter(function(h){return h.season<=newsSelect;}).slice(-1)[0];
      ownTeam=ownTeam&&ownTeam.team||state.player.teamId;
      add(rootEl,el('h1','뉴스'));
      var tabs=add(rootEl,el('div',null,'seg career-news-tabs'));tabs.setAttribute('role','group');tabs.setAttribute('aria-label','뉴스 종류');
      [['center','이적 센터'],['main','주요 소식'],['talk','커뮤니티']].forEach(function(t){
        var b=button(tabs,t[1],'news-tab-'+t[0],function(){newsTab=t[0];newsOpen=null;newsPage=0;render();var h=doc.getElementById&&doc.getElementById('careerHost');if(h)h.scrollTop=0;var n=rootEl.querySelector('[data-act="news-tab-'+t[0]+'"]');if(n&&n.focus)n.focus({preventScroll:true});},newsTab===t[0]?'on':'');
        b.className=newsTab===t[0]?'on':'';b.setAttribute('aria-pressed',String(newsTab===t[0]));
      });
      if(!newsOpen){
        var panel=add(rootEl,el('div',null,'career-news-year'));
        panel.setAttribute('aria-label','시즌 선택');
        button(panel,'◀','news-prev',function(){newsSelect--;newsPage=0;resetNewsFeed();render();},'btn ghost').disabled=newsSelect<=1;
        add(panel,el('strong',seasonCaption(newsSelect,year)));
        button(panel,'▶','news-next',function(){newsSelect++;newsPage=0;resetNewsFeed();render();},'btn ghost').disabled=newsSelect>=now;
      }
      if(newsTab!=='center'){newsStories(year,prefs);return;}
      var title=add(rootEl,el('div',null,'career-news-heading'));
      add(title,el('p','이적·지명·은퇴 내역이에요.','small muted'));
      var set=button(title,newsSettings?'설정 닫기':'관심 설정','news-settings',function(){newsSettings=!newsSettings;render();},'btn ghost');
      set.setAttribute('aria-expanded',String(newsSettings));
      var modes=add(rootEl,el('div',null,'career-news-modes'));
      [['following','관심 소식'],['all','전체 소식'],['unread','안 읽은 관심 소식']].forEach(function(t){
        var b=button(modes,t[1],'news-mode-'+t[0],function(){prefs.mode=t[0];saveNews();},'btn ghost');
        b.setAttribute('aria-pressed',String(prefs.mode===t[0]));
      });
      var filters=add(rootEl,el('div',null,'career-rank-filters'));
      [['all','전체'],['move','이적'],['player','선수 소식'],['draft','지명'],['own','내 선수']].forEach(function(t){
        var b=button(filters,t[1],'news-filter-'+t[0],function(){newsFilter=t[0];newsPage=0;render();},'btn ghost');
        b.setAttribute('aria-pressed',String(newsFilter===t[0]));
      });
      var got=newsNotices(year), snap=got.snap, notices=got.notices;
      if(newsSettings){
        var options=add(rootEl,el('section',null,'card career-news-settings'));
        add(options,el('h2','관심 설정'));
        add(options,el('p','선택한 구단 또는 선수의 소식 중 원하는 유형만 모아봅니다.','small muted'));
        function toggle(parent,label,act,on,change){
          var b=button(parent,(on?'✓ ':'＋ ')+label,act,function(){change();saveNews();},'btn ghost');
          b.setAttribute('aria-pressed',String(on));return b;
        }
        var auto=add(options,el('div',null,'career-rank-filters'));
        toggle(auto,'내 소속 구단','news-own-team',prefs.ownTeam,function(){prefs.ownTeam=!prefs.ownTeam;});
        toggle(auto,'내 선수','news-own-player',prefs.ownPlayer,function(){prefs.ownPlayer=!prefs.ownPlayer;});
        add(options,el('h3','소식 유형'));
        var cats=add(options,el('div',null,'career-rank-filters'));
        [['move','이적·영입'],['player','은퇴·방출·승격'],['draft','신인 지명'],['own','내 커리어']].forEach(function(t){
          toggle(cats,t[1],'news-interest-category-'+t[0],prefs.categories.includes(t[0]),function(){prefs.categories=prefs.categories.includes(t[0])?prefs.categories.filter(function(c){return c!==t[0];}):prefs.categories.concat(t[0]);});
        });
        add(options,el('h3','관심 구단'));
        var clubBox=add(options,el('div',null,'career-rank-filters'));
        var clubMap=new Map();
        (snap.current?snap.current.clubs||[]:typeof F.allTeams==='function'?F.allTeams(state):A.teams()).forEach(function(t){clubMap.set(t.id,t.name||t.short||t.id);});
        prefs.teams.forEach(function(id){if(!clubMap.has(id))clubMap.set(id,teamName(id)||id);});
        clubMap.forEach(function(label,id){
          toggle(clubBox,label,'news-follow-team-'+id,prefs.teams.includes(id),function(){prefs.teams=prefs.teams.includes(id)?prefs.teams.filter(function(x){return x!==id;}):prefs.teams.concat(id);});
        });
        add(options,el('h3','관심 선수'));
        var chosen=add(options,el('div',null,'career-rank-filters'));
        prefs.players.forEach(function(p){toggle(chosen,p[1],'news-remove-player-'+p[0],true,function(){prefs.players=prefs.players.filter(function(x){return x[0]!==p[0];});});});
        var query=add(options,el('input',null,'career-news-search'));query.setAttribute('type','search');query.setAttribute('placeholder','선수 이름 검색');query.setAttribute('aria-label','관심 선수 검색');query.setAttribute('data-act','news-player-search');query.value=newsQuery;
        var results=add(options,el('div',null,'career-news-search-results'));
        var players=C.news.choices(snap.current,notices);
        function searchPlayers(){
          while(results.firstChild)results.removeChild(results.firstChild);
          newsQuery=query.value||'';var q=newsQuery.trim().toLowerCase();
          if(!q)return;
          var found=players.filter(function(p){return p.name.toLowerCase().includes(q);}).slice(0,15);
          if(!found.length)add(results,el('p','검색 결과가 없습니다.','muted small'));
          found.forEach(function(p){
            var label=p.name+' · '+(clubMap.get(p.club)||teamName(p.club)||'소속 미상');
            var on=prefs.players.some(function(x){return x[0]===p.id;});
            var b=toggle(results,label,'news-follow-player-'+p.id,on,function(){prefs.players=on?prefs.players.filter(function(x){return x[0]!==p.id;}):prefs.players.concat([[p.id,p.name]]);});
            if(!on&&prefs.players.length>=40)b.disabled=true;
          });
        }
        query.addEventListener('input',searchPlayers);searchPlayers();
      }
      var visible=C.news.select(notices,prefs,ownTeam,newsSelect,prefs.mode,newsFilter);
      var unread=C.news.select(notices,prefs,ownTeam,newsSelect,'unread',newsFilter);
      if(prefs.mode!=='all'&&unread.length){
        var readbar=add(rootEl,el('div',null,'career-news-heading'));
        add(readbar,el('span','읽지 않은 관심 소식 '+unread.length+'건','small muted'));
        button(readbar,'표시된 소식 읽음','news-mark-read',function(){
          prefs.read=prefs.read.concat(visible.slice(newsPage*15,(newsPage+1)*15).map(function(n){return C.news.readKey(newsSelect,n);}));saveNews();
        },'btn ghost');
      }
      var source=year==null?'기존 커리어 · 내 선수 기록':snap.current?(year>=2027?'KBO 가상 시나리오 및 내 커리어':'KBO 본게임 연도별 명단 및 내 커리어'):'내 커리어 기록';
      add(rootEl,el('p',source+' · '+visible.length+'건','small muted'));
      if(!visible.length){
        add(rootEl,el('p',prefs.mode==='following'?'관심 조건에 맞는 소식이 없습니다. 관심 설정에서 구단·선수·유형을 변경할 수 있어요.':prefs.mode==='unread'?'읽지 않은 관심 소식이 없습니다.':'표시할 소식이 없습니다.','card muted'));
        return;
      }
      var list=add(rootEl,el('div',null,'career-news-list'));list.setAttribute('data-act','career-news-list');
      var size=15,maxPage=Math.ceil(visible.length/size)-1;
      newsPage=Math.min(maxPage,Math.max(0,newsPage));
      visible.slice(newsPage*size,(newsPage+1)*size).forEach(function(n){
        var a=add(list,el('article',null,'career-news-item'));
        var meta=add(a,el('div',null,'career-news-meta'));
        add(meta,el('span',n.label,'career-news-tag'));add(meta,el('small',n.source,'muted'));
        var readId=C.news.readKey(newsSelect,n),isRead=prefs.read.includes(readId);
        if(!isRead&&C.news.interest(n,prefs,ownTeam))add(meta,el('span','NEW','career-news-unread'));
        add(a,el('h3',n.title));
        if(n.body)add(a,el('p',n.body,'muted small'));
        var actions=add(a,el('div',null,'career-news-actions'));
        if(!isRead)button(actions,'읽음','news-read-'+n.id,function(){prefs.read=prefs.read.concat(readId);saveNews();},'career-quiet');
        if(n.playerId&&n.playerId!=='me'&&n.playerName){
          var on=prefs.players.some(function(x){return x[0]===n.playerId;});
          var b=button(actions,on?'★ 관심 선수':'☆ 선수 팔로우','news-article-follow-'+n.id,function(){prefs.players=on?prefs.players.filter(function(x){return x[0]!==n.playerId;}):prefs.players.concat([[n.playerId,n.playerName]]);saveNews();},'career-quiet');
          b.setAttribute('aria-pressed',String(on));if(!on&&prefs.players.length>=40)b.disabled=true;
        }
      });
      if(maxPage>0){
        var paging=add(rootEl,el('div',null,'career-news-year'));
        button(paging,'이전','news-page-prev',function(){newsPage--;render();},'btn ghost').disabled=newsPage===0;
        add(paging,el('span',(newsPage+1)+' / '+(maxPage+1),'small muted'));
        button(paging,'다음','news-page-next',function(){newsPage++;render();},'btn ghost').disabled=newsPage===maxPage;
      }
    }
    function careerBottomNav(){
      var nav=add(rootEl,el('nav',null,'career-bottom-nav'));
      nav.setAttribute('aria-label','선수키우기 메뉴');
      var tabs=[['home','선수 홈'],['standings','팀 순위표'],['leaders','개인 순위표']];
      if(C.news&&typeof o.newsSnapshots==='function')tabs.push(['news','뉴스']);
      tabs.forEach(function(tab){
        var id='career-tab-'+tab[0], b=button(nav,tab[1],id,function(){
          if(view===tab[0]&&!newsOpen)return;
          newsOpen=null;go(tab[0]);
          var host=doc.getElementById&&doc.getElementById('careerHost');
          if(host)host.scrollTop=0;
          var next=rootEl.querySelector('[data-act="'+id+'"]');
          if(next&&typeof next.focus==='function')next.focus({preventScroll:true});
        },'career-bottom-tab');
        if(view===tab[0])b.setAttribute('aria-current','page');
      });
    }

    var REC_VIEWS = ['records', 'season', 'bookRanks', 'bookHistory'];
    var VIEWS = {
      start: viewStart, make: viewMake, type: viewType, home: viewHome, myScout: viewMyScout, confirmReset: viewConfirmReset, grade: viewGrade, draft: viewDraft,
      event: viewEvent, play: viewPlay, eventResult: viewEventResult, seasonEnd: viewSeasonEnd, seasonLeaders: viewLeaderboards, seasonLeaderHistory: viewLeaderHistory, bookRanks: viewLeaderboards, bookHistory: viewLeaderHistory, standings: viewStandings, leaders: viewLeaderboards, leaderHistory: viewLeaderHistory, news: viewNews, records: viewRecords, season: viewSeason, error: viewError,
      retireAsk: viewRetireAsk, career: viewCareer, perks: perksView, stocks: function(){ if(C.stocks&&C.stocks.ready())stocksView(); else perksView(); }, legends: function () { viewLegends(false); }, hall: viewHall
    };
    function render() {
      if (hallObserver) { hallObserver.disconnect(); hallObserver = null; }
      syncTeamLabels();
      clear();
      if (state && view === 'home' && pendingOf()) view = 'event';
      if (view === 'play' && !live) view = state && pendingOf() ? 'event' : 'home';
      if (state && !state.player.typeFixed && ['type', 'error', 'confirmReset'].indexOf(view) < 0) view = 'type';
      if (state && view === 'home' && state.stage === 'draft') view = 'draft';
      if (legendSel && REC_VIEWS.indexOf(view) < 0) legendSel = null;   // 역대 선수 기록은 기록실·시즌 상세에서만
      if (!state && ['start', 'make', 'error', 'legends', 'hall'].concat(legendSel ? REC_VIEWS : []).indexOf(view) < 0) view = 'start';
      if (state && state.stage === 'retired' && ['career', 'perks', 'stocks', 'records', 'season', 'bookRanks', 'bookHistory', 'legends', 'hall', 'error', 'confirmReset'].indexOf(view) < 0) view = 'career';
      if (rootEl.style) rootEl.style.maxWidth=view==='play'&&live&&live.defenseMode?'1120px':'';
      (VIEWS[view] || viewStart)();
      add(rootEl, el('p', 'v' + (o.version || ''), 'ver'));
      var showCareerNav=state&&state.stage==='pro'&&['home','standings','leaders','news'].indexOf(view)>=0;
      if (rootEl.setAttribute) {rootEl.setAttribute('data-view',view);rootEl.setAttribute('data-career-nav',showCareerNav?'on':'off');}
      if(showCareerNav)careerBottomNav();
      keyHints();
    }

    // ---- 키보드: 스페이스바 = 다음 진행, 숫자 1~9 = 선택지(화면에 선택지가 두 개 이상일 때) ----
    // 버튼의 data-act로 고른다. 선택지가 있는 화면에서는 스페이스바로 건너뛰지 않는다. 지우기·캐릭터 생성 확정은 키로 누르지 않는다.
    var KEY_NEXT = { play: 1, finish: 1, 'quick-season': 1, 'grade-next': 1, 'draft-go': 1, 'event-go': 1, 'event-next': 1, 'next-season': 1, enter: 1, 'deal-stay': 1, 'deal-accept': 1, 'retire-yes': 1 };
    var KEY_PICK = /^(choice-|deal-fa-|deal-move-|deal-(accept|hold|arb)$|return-(yes|no)$|trade-(yes|no)$|retire-(yes|no)$|save-pop-(yes|no)$|event-(play|go)$|enter$|start-(us|jp)$)/;
    function keyUsable(b) {
      if (!b || b.disabled) return false;
      for (var n = b.parentNode; n && n !== rootEl; n = n.parentNode) if (n.tagName && String(n.tagName).toLowerCase() === 'details' && !n.open) return false;
      return true;
    }
    function keyTargets() {
      var box = rootEl.querySelector ? rootEl.querySelector('[data-pop]') : null;   // 저장 팝업이 떠 있으면 팝업 안 버튼만
      var all = Array.prototype.slice.call((box || rootEl).querySelectorAll ? (box || rootEl).querySelectorAll('button[data-act]') : []).filter(keyUsable);
      var picks = all.filter(function (b) { return KEY_PICK.test(b.getAttribute('data-act')); }).slice(0, 9);
      if (picks.length < 2) picks = [];
      var next = null;
      if (!picks.length && !box) {
        if(view==='home')next=all.find(function(b){return /^(deal-stay|deal-accept|retire-yes)$/.test(b.getAttribute('data-act'));})||null;
        for (var i = 0; !next && i < all.length; i++) if (KEY_NEXT[all[i].getAttribute('data-act')]) next=all[i];
      }
      return { picks: picks, next: next };
    }
    function keyHints() {
      if (!rootEl.querySelectorAll) return;
      Array.prototype.forEach.call(rootEl.querySelectorAll('[data-kbd]'), function (b) { b.removeAttribute('data-kbd'); });
      if (view === 'play') return;
      var t = keyTargets();
      t.picks.forEach(function (b, i) { b.setAttribute('data-kbd', String(i + 1)); });
      if (t.next) t.next.setAttribute('data-kbd', 'Space');
    }
    function keyShown() {
      if (view === 'play' || rootEl.isConnected === false) return false;
      if (typeof rootEl.getClientRects === 'function' && !rootEl.getClientRects().length) return false;   // 화면이 닫혀 있음(display:none)
      return true;
    }
    function onKey(e) {
      if (!e || e.repeat || e.altKey || e.ctrlKey || e.metaKey || busy || !keyShown()) return false;
      var path = typeof e.composedPath === 'function' ? e.composedPath() : [], tg = path[0] || e.target;
      var tag = tg && tg.tagName ? String(tg.tagName).toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || (tg && tg.isContentEditable)) return false;
      var code = e.code || '', t, b = null;
      if (code === 'Space' || e.key === ' ') { t = keyTargets(); b = t.next; }
      else if (/^(Digit|Numpad)[1-9]$/.test(code)) { t = keyTargets(); b = t.picks[Number(code.slice(-1)) - 1] || null; }
      if (!b) return false;
      if (e.preventDefault) e.preventDefault();
      if (e.stopPropagation) e.stopPropagation();
      var act = rootEl.getRootNode ? rootEl.getRootNode().activeElement : null;
      if (act && act.blur) act.blur();   // 포커스된 버튼이 스페이스바로 한 번 더 눌리지 않게
      b.click();
      return true;
    }
    if (doc && typeof doc.addEventListener === 'function' && o.keys !== false) doc.addEventListener('keydown', onKey);

    state = loadSaved();
    if (state) nineHonors?.career(state);
    if (state) view = state.stage === 'retired' ? 'career' : state.player.typeFixed ? 'home' : 'type';
    render();
    return { render: render, state: function () { return state; }, view: function () { return view; }, key: onKey };
  }

  return { mount: mount };
});
