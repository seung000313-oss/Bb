/* 감독모드 화면. 규칙과 판정은 manager/core가 하고 여기서는 보여 주고 누른 것을 전한다.
   화면 글자는 모두 textContent로 넣는다(innerHTML 쓰지 않음). 저장: dny-manager:save(리그), dny-manager:live(진행 중 경기), dny-manager:view(관전 방식). */
(function () {
  'use strict';
  var C = globalThis.ManagerCore, SAVE = 'dny-manager:save', LIVE = 'dny-manager:live', TAB = 'dny-manager:tab', VIEWKEY = 'dny-manager:view', doc = document;
  var real = (0, eval)(ENGINE_REAL), create = globalThis.CareerCore.rng.createRng, parks = {}, club = {};
  DATA.league.clubs.forEach(function (c) { parks[c.id] = c.park; club[c.id] = c; });
  if(typeof window!=='undefined'&&window.SignatureStatProfile?.lookup)DATA.league.players.forEach(function(p){var c=club[p.club],team=c&&c.short;if(!team)return;var matched=window.SignatureStatProfile.lookup(p,{year:2026,team:team,role:p.isP?'P':'B'});p.statProfile=matched||window.SignatureStatProfile.initial(p,{year:2026,team:team,role:p.isP?'P':'B'});});
  var engine = globalThis.CareerEngine.create({ real: real, tuning: DATA.engine, league: DATA.league });
  var A = C.world.make({ tuning: DATA.tuning, league: globalThis.CareerCore.league, rng: create, engine: engine, data: DATA.league, park: function (id) { return real.enginePark(parks[id]); } });
  var T = A.T, MX = A.match, STAGE = A.STAGE;
  var POSK = { P: '투수', C: '포수', '1B': '1루수', '2B': '2루수', '3B': '3루수', SS: '유격수', LF: '좌익수', CF: '중견수', RF: '우익수', DH: '지명타자' };
  var HAND = { L: '좌', R: '우', S: '양' }, TABS = [['home', '홈'], ['roster', '선수단'], ['community', '커뮤니티'], ['market', '이적시장'], ['league', '리그']];
  var host = null, shell = null, main = null, nav = null, barContext = null, settingsButton = null, sheet = null, w = null, m = null, run = 0, tabId = '', locked = false, lastFocus = null;
  // 관전 방식: 전체(모든 타석을 경기 화면으로) · 주요(득점·실점·실책·호수비) · 핵심(승부처) · 문자중계
  var MODES = [['full', '전체'], ['key', '주요'], ['crit', '핵심'], ['text', '문자중계']], HELP = { full: '모든 타석을 경기 화면으로 봐요. 작전은 아래 버튼으로 내려요.', key: '득점, 실점, 실책, 호수비 같은 장면만 경기 화면으로 봐요. 나머지는 문자중계로 이어져요.', crit: '승부가 갈리는 타석만 경기 화면으로 봐요. 나머지는 문자중계로 이어져요.', text: '한 타석씩 글로만 봐요.' };
  var VW = { mode: 'key', speed: 1, stop: false }, timer = 0, held = false, want = '', order = '', note = '';
  try { var vw0 = JSON.parse(window.localStorage.getItem(VIEWKEY) || '{}') || {}; if (HELP.hasOwnProperty(vw0.mode)) VW.mode = vw0.mode; if (T.watch.speeds.indexOf(vw0.speed) >= 0) VW.speed = vw0.speed; VW.stop = vw0.stop === true; } catch (e) { }
  var V = fresh();
  function fresh() { return { tab: 'home', sub: {}, msg: '', give: [], get: [], tc: '', result: null, ev: null, stop: '', seen: '', confirm: '', reply: null, tool: '', busy: '', pre: null, pos: '', auto: false, scene: false, sceneWas: null }; }

  // ---- DOM 도우미 ----
  function el(tag, text, cls) { var e = doc.createElement(tag); if (text != null) e.textContent = String(text); if (cls) e.className = cls; return e; }
  function add(p, c) { p.appendChild(c); return c; }
  function box(p, tag, cls) { return add(p, el(tag || 'div', null, cls)); }
  function btn(p, label, act, fn, cls) {
    var b = add(p, el('button', label, cls || 'btn')); b.type = 'button'; b.setAttribute('data-act', act);
    b.addEventListener('click', function () { if (locked && act !== 'take' && act !== 'exit') return; lastFocus = act; fn(b); }); return b;
  }
  function empty(e) { while (e.firstChild) e.removeChild(e.firstChild); }
  function card(p, title) { var c = box(p, 'section', 'card'); if (title) add(c, el('h2', title)); return c; }
  function para(p, text, cls) { return add(p, el('p', text, cls || 'muted')); }
  function chips(p, key, items, cur, set) { var r = box(p, 'div', 'mg-chips'); r.setAttribute('role', 'group'); items.forEach(function (x) { var b = btn(r, x[1], key + ':' + x[0], function () { set(x[0]); render(); }, 'btn mg-chip' + (cur === x[0] ? ' on' : '')); b.setAttribute('aria-pressed', cur === x[0] ? 'true' : 'false'); }); return r; }
  function select(p, act, label, items, cur, fn) { var s = doc.createElement('select'); s.className = 'mg-select'; s.setAttribute('data-act', act); s.setAttribute('aria-label', label); items.forEach(function (x) { var o = doc.createElement('option'); o.value = x[0]; o.textContent = x[1]; if(typeof x[2]==='boolean')markPositionFit(o,x[2]); if (x[0] === cur) o.selected = true; s.appendChild(o); }); function selectedFit(){var item=items.find(function(q){return q[0]===s.value;});if(item&&typeof item[2]==='boolean')markPositionFit(s,item[2]);}selectedFit();s.addEventListener('change', function () { selectedFit();lastFocus = act; fn(s.value); }); return add(p, s); }
  function toggle(p, act, label, on, fn) { var l = box(p, 'label', 'mg-toggle'), i = doc.createElement('input'); i.type = 'checkbox'; i.checked = on; i.setAttribute('data-act', act); i.addEventListener('change', function () { lastFocus = act; fn(i.checked); }); l.appendChild(i); add(l, el('span', label)); return l; }
  function table(p, head, rows, me, cls, rowPlayerIds, rowClubIds, clubCol) {
    var s = box(p, 'div', 'scroll'), t = box(s, 'table', cls), r = box(box(t, 'thead'), 'tr'); head.forEach(function (h) { add(r, el('th', h)).scope = 'col'; });
    var b = box(t, 'tbody'); rows.forEach(function (x, i) { var tr = box(b, 'tr', me && me(i) ? 'me' : ''); x.forEach(function (v, j) { var pl=rowPlayerIds&&j===1&&rowPlayerIds[i],cl=rowClubIds&&j===clubCol&&club[rowClubIds[i]],td = add(tr, el(j === 0 && cls === 'mg-names' ? 'th' : 'td', pl||cl?'':v)); if(pl)btn(td,String(v),'profile:'+pl,function(){playerSheet(pl);},'mg-link'); else if(cl)teamLink(td,rowClubIds[i],String(v)); if (td.tagName === 'TH') td.scope = 'row'; }); }); return t;
  }
  function meter(p, label, v, max, tone) { var d = box(p, 'div', 'mg-meter ' + (tone || '')); add(d, el('span', label)); var b = box(d, 'div', 'mg-bar'), f = box(b, 'i'); f.style.width = Math.max(0, Math.min(100, v / max * 100)) + '%'; add(d, el('b', Math.round(v))); return d; }

  // ---- 글자 ----
  function won(v) { v = Math.round(v); if (v < 0) return '-' + won(-v); if (v < 10000) return v.toLocaleString('ko-KR') + '만원'; var a = Math.floor(v / 10000), r = v % 10000; return a.toLocaleString('ko-KR') + '억' + (r ? ' ' + r.toLocaleString('ko-KR') + '만' : '') + '원'; }
  function eok(v) { return (v / 10000).toFixed(1) + '억'; }
  function rate(v) { return v >= 1 ? v.toFixed(3) : v.toFixed(3).replace(/^0/, ''); }
  function ip(o) { return Math.floor(o / 3) + (o % 3 ? ' ' + (o % 3) + '/3' : ''); }
  function name(id) { return w.players[id] ? w.players[id].name : '-'; }
  function verifiedPositions(p) { return [...new Set([p.pos].concat(p.positions||[],p.trainedPositions||[]).map(function(x){return typeof x==='string'?x:x&&x.pos;}).filter(function(x){return POSK[x];}))]; }
  function positionText(p, detailed) { return verifiedPositions(p).map(function (x) { var g=p.fieldGames&&p.fieldGames[x], source=p.positionSources&&p.positionSources[x]; return (detailed?POSK[x]:x)+(detailed&&g&&(Number.isFinite(g.games)||Number.isFinite(g.outs))?(Number.isFinite(g.games)?' '+g.games+'G':'')+(Number.isFinite(g.outs)?' '+ip(g.outs)+'IP':''):detailed&&source&&source.indexOf('과거')===0?' (시즌 카드)':''); }).join(' / ') || POSK[p.pos]; }
  function where(p) { return p.isP ? (p.role === 'SP' ? '선발' : '불펜') : POSK[p.pos] + (verifiedPositions(p).length>1?' ('+verifiedPositions(p).filter(function(x){return x!==p.pos;}).join('/')+')':''); }
  function brief(p) { return (p.draftYear===2027?'2027 지명 · ':p.generatedReserve?'가상 육성선수 · ':'')+where(p) + ' · ' + p.age + '세 · ' + HAND[p.hand] + (p.isP ? '투' : '타'); }
  function statText(p) { if (p.isP) { var q = p.q; return q && q.outs ? 'ERA ' + A.ERA(q).toFixed(2) + ' · ' + (q.w || 0) + '승 ' + (q.l || 0) + '패' + (q.sv ? ' ' + q.sv + '세' : '') + (q.hld ? ' ' + q.hld + '홀' : '') + ' · ' + ip(q.outs) + '이닝' : '기록 없음'; } var b = p.b; return b && b.pa ? rate(A.AVG(b)) + ' · ' + (b.hr || 0) + '홈런 · ' + (b.rbi || 0) + '타점 · OPS ' + rate(A.OPS(b)) : '기록 없음'; }
  function tired(p) { var f = p.fat, F = T.fatigue; return p.isP ? (f < F.pit.ready ? ['등판 가능', 'ok'] : f < F.pit.rpReady ? [p.role === 'SP' ? '회복 중' : '등판 가능', p.role === 'SP' ? 'mid' : 'ok'] : ['지침', 'bad']) : (f < F.bat.free ? ['가뿐함', 'ok'] : f < F.bat.free + 25 ? ['지침', 'mid'] : ['많이 지침', 'bad']); }
  function status(p) { return p.inj ? [p.inj.n + ' ' + p.inj.d + '일', 'bad'] : p.pain ? ['통증 ' + p.pain + '일', 'bad'] : p.lock > 0 && p.lv === 2 ? ['등록 불가 ' + p.lock + '일', 'mid'] : tired(p); }
  function cname(id) { return club[id] ? club[id].short : ''; }
  function rec(c) { return c.w + '승 ' + c.l + '패' + (c.d ? ' ' + c.d + '무' : ''); }
  function sound(f, a) { try { if (typeof page[f] === 'function') page[f](a); } catch (e) { } }
  function word(e) {   // 경기 판정 자막: 승인된 단일 문구, 기록과 별개
    var t = { BB:'볼넷',HBP:'몸에 맞는 공','1B':'안타','2B':'2루타','3B':'3루타',E:'실책 출루',SH:'희생번트 성공',CS:'도루 아웃',DS:'더블스틸 성공',SB:'도루 성공',HS:'홈스틸 성공',HX:'홈스틸 실패',WP:'폭투 득점',RUNDOWN:'런다운 아웃' }[e.res];
    if(e.res==='K') t=e.looking?'루킹 삼진':'헛스윙 삼진';
    else if(e.res==='HR')t=e.ipr?'그라운드 홈런':(['솔로 홈런','투런 홈런','쓰리런 홈런','그랜드슬램'][Math.max(0,Math.min(3,e.runs-1))]);
    else if(e.res==='OUT')t=e.tp===true?'삼중살':e.dp===true?'병살타':e.how==='BUNTX'?'희생번트 실패':e.sf?'희생타':(e.how==='GO'||e.how==='GB'||e.type==='gb')?'땅볼 아웃':'뜬공 아웃';
    else if(e.res==='1B'&&(e.how==='IFH'||e.how==='BUNT'))t='내야안타';
    else if(e.res==='CS'&&e.steal?.double)t='홈스틸 실패';
    return (e.walk?'끝내기 ':'')+(t||'');
  }
  function evText(e) {
    if (e.k === 'sub') return e.x === 'P' ? '투수 교체: ' + name(e.id) : (e.x === 'R' ? '대주자 ' : e.x === 'H' ? '대타 ' : '선수 교체 ') + name(e.id) + (e.o ? ' (' + name(e.o) + ' 자리)' : '');
    var t = word(e);
    return (e.steal && !['DS','CS'].includes(e.res) ? name(e.steal.id) + (e.steal.double ? (e.steal.homeOk ? ' 더블스틸 성공, ' : ' 2루 도루 성공 / 홈스틸 실패, ') : e.steal.ok ? ' 도루 성공, ' : ' 도루 아웃, ') : '') + (e.res === 'CS' || e.res === 'DS' ? name(e.steal?.homeId || e.steal?.id) + ' ' + t : name(e.id) + ' ' + t) + (e.great ? ' (호수비)' : '') + (e.runs && e.res !== 'HR' ? ', ' + e.runs + '점' : '');
  }

  // ---- 저장 ----
  function ls() { try { return window.localStorage; } catch (e) { return null; } }
  function owner() { var s = ls(); try { return !s || !s.getItem(TAB) || s.getItem(TAB) === tabId; } catch (e) { return true; } }
  function write(k, v) { var s = ls(); if (!owner()) { lock(); return false; } try { if (v == null) s.removeItem(k); else s.setItem(k, JSON.stringify(v)); V.bad = ''; return true; } catch (e) { V.bad = '저장하지 못했어요. 기기의 저장 공간을 확인해 주세요. 지금 창을 닫으면 마지막 저장 뒤의 진행이 사라져요.'; return false; } }
  var nineHonors;
  function save() { var ok = write(SAVE, w); if (ok) nineHonors?.manager(w); return ok; }
  function saveLive() { return write(LIVE, m); }
  function read() {
    var s = ls(), t = null, r; w = null; m = null; try { t = s && s.getItem(SAVE); } catch (e) { } if (!t) return;
    r = C.save.load(t, A); if (!r.ok) { V.broken = true; return; }
    w = A.use(r.value); nineHonors?.manager(w); var l = null; try { l = s.getItem(LIVE); } catch (e) { }
    if (!l) return; var g = A.mine(w); r = g ? C.save.loadMatch(l, w, A) : { ok: false };
    if (r.ok && r.value.seed === A.matchSeed(w, g.h, w.phase === 'post')) { m = r.value; if (m.done) finish(); } else write(LIVE, null);
  }
  function claim() { nineHonors = globalThis.NineHonors?.session(); var s = ls(); tabId = Date.now().toString(36) + Math.random().toString(36).slice(2, 8); locked = false; try { s.setItem(TAB, tabId); } catch (e) { } }
  function lock() { if (locked) return; locked = true; run++; quiet(); V.busy = ''; closeSheet(); render(); }

  // ---- 진행 ----
  function act(fn) { var r = fn(); if (typeof r === 'string') V.msg = r; save(); render(); return r; }
  function startGame() { if (m || !A.mine(w)) return; m = A.openMatch(w); V.ev = null; V.seen = ''; V.tool = ''; V.stop = ''; V.auto = VW.mode !== 'text'; save(); saveLive(); render(true); loop(900); }
  function mySide() { return m.t[0].club === w.me ? 0 : 1; }
  function finish() { quiet(); var res = m, out = A.playDay(w, m); nineHonors?.match(w, out.mine); m = null; V.result = { m: res, hurt: out.hurt || [], day: A.dateText(w), post: res.post }; V.tool = ''; V.stop = ''; if (save()) write(LIVE, null); sound('sfxJingle', res.score[1] !== res.score[0] && res.t[res.score[1] > res.score[0] ? 1 : 0].club === w.me ? 'end' : 'organ'); }
  function pa(order, both) { var s = mySide(); MX.coach(m, 1 - s); if (both) MX.coach(m, s); return MX.step(m, order || null); }
  function after(e, quiet) { V.ev = e; V.tool = ''; if (e && !quiet) { if (e.res === 'K' || e.res === 'BB') sound('sfxMitt', 146); else sound('sfxBat', e.res); if (e.res === 'HR') sound('sfxFanfare'); } if (m.done) finish(); else saveLive(); render(); loop(); }
  function stepOne(o) { if (!m || m.done || V.scene) return; V.stop = ''; if (VW.mode === 'text') return after(pa(o)); order = o || ''; turn(true); }
  function untilHalf() { if (!m) return; var h = m.half, i = m.inn, e; do { e = pa(); } while (!m.done && m.half === h && m.inn === i); V.stop = ''; after(e, true); }
  // 승부처까지: 한 번 보고 지나친 같은 이유로는 다시 멈추지 않는다
  function untilMoment() { if (!m) return; var s = mySide(), e, why = '', k = ''; do { e = pa(); why = m.done ? '' : MX.moment(m, s); k = why + ':' + m.inn + ':' + m.t[s].p + ':' + (m.half === s ? m.t[s].i : ''); } while (!m.done && (!why || k === V.seen)); V.seen = k; V.stop = why; after(e, true); }
  function toEnd() { if (!m) return; quiet(); while (!m.done) pa(null, true); after(null, true); }
  // ---- 관전 ----
  // 자동 진행: 한 타석을 정하고 바로 저장한 뒤, 보기로 한 장면이면 경기 화면으로 재생하고 아니면 문자로 보여 준다
  function vsave() { write(VIEWKEY, VW); }
  function loop(ms) { clearTimeout(timer); if (V.auto && m && !m.done && VW.mode !== 'text' && !V.scene) timer = setTimeout(turn, ms != null ? ms / VW.speed : (VW.mode === 'full' ? 500 : T.watch.wait * 1000) / VW.speed); }
  function quiet() { clearTimeout(timer); V.auto = false; V.scene = false; V.sceneWas = null; held = false; want = order = note = ''; Watch.leave(); over(false); }
  function over(v) { if (!host) return; if (v) host.setAttribute('data-over', '1'); else host.removeAttribute('data-over'); host.style.visibility = v || !(V.scene || Watch.on() && VW.mode === 'full' && m && !m.done) ? '' : 'hidden'; }
  function idle() { return locked || !host || host.style.display === 'none' || !m || m.done; }
  function turn(force) {
    clearTimeout(timer); if (idle() || V.scene || force !== true && !V.auto) return; if (sheet) { held = true; return; }
    if (doc.hidden && force !== true) { held = true; return; }
    var s = mySide(), why = MX.moment(m, s), k = why + ':' + m.inn + ':' + m.t[s].p + ':' + (m.half === s ? m.t[s].i : ''), o = order, out = {}; order = '';
    if (why && k !== V.seen) { V.seen = k; note = '코치: ' + why; if (VW.stop && force !== true) { order=o; V.auto = false; V.stop = why; Watch.pause(true); hud(); render(); return; } } else if (!why) note = '';
    if (o === 'doubleSteal13' && (m.half !== s || !m.bases[0] || m.bases[1] || !m.bases[2]) || o === 'walk' && m.half === s || o === 'bunt' && (m.half !== s || m.outs > 1 || !m.bases.some(Boolean))) { note = o === 'doubleSteal13' ? '주자 상황이 바뀌어 동시 도루를 취소했어요' : o === 'walk' ? '수비가 끝나 고의4구를 취소했어요' : m.half !== s ? '공격이 끝나 번트를 취소했어요' : m.outs > 1 ? '2아웃이라 번트를 취소했어요' : '주자가 없어 번트를 취소했어요'; o = ''; }
    MX.coach(m, 1 - s); var pre = JSON.parse(JSON.stringify(m)), e = MX.step(m, o || null, out); saveLive();
    if (VW.mode !== 'full' && !(e.hl === 'crit' || e.hl && VW.mode === 'key') || !scene(pre, out, e)) { V.stop = ''; after(e); }
  }
  function scene(pre, out, e) {
    if (!Watch.ready()) { V.stop = '경기 화면을 열 수 없어 문자중계로 보여 줘요'; VW.mode = 'text'; V.auto = false; over(false); return false; }
    var full = VW.mode === 'full', was = out.was, B = was.bases.map(function (b, i) { return b ? i + 1 : 0; }).filter(Boolean);
    try {
      Watch.enter(pre, { get: function (id) { return w.players[id]; }, club: function (id) { return club[id]; }, runnerSpeed: function(p){return MX.runnerSpeed(p);},scouting:function(p){var level=scoutLevel(p);return level==='full'?null:globalThis.ManagerPlayerProfile.scoutView({player:p,current:A.ovr(p),potential:p.pot,ovr:A.ovr,displayRating:displayRating,scoutLevel:level});} }); V.sceneWas = was; V.scene = true; Watch.speed(VW.speed); Watch.pause(false); over(false); hud();
      Watch.play({ pre: pre, post: JSON.parse(JSON.stringify(m)), out: out, last: full ? 0 : T.watch.last[e.hl], text: { t: word(e), sub: (e.res==='K' ? (e.so || 1)+'K' : '') + (e.runs ? (e.res==='K'?' ':'')+'+'+e.runs+'점' : '') }, title: null }, function () { shown(e); }, function () {
        // The text result and match save already exist; a visual failure cannot
        // trap the manager on a frozen stadium or advance the same PA twice.
        V.scene=false; V.sceneWas=null; V.auto=false; held=false; want=order=''; VW.mode='text'; vsave(); Watch.leave(); over(false); V.stop='경기 화면 재생에 실패해 문자중계로 이어갑니다'; after(e,true);
      });
    } catch (err) { console.error(err); V.scene = false; V.sceneWas = null; Watch.leave(); VW.mode = 'text'; V.auto = false; over(false); V.stop = '경기 화면을 열 수 없어 문자중계로 보여 줘요'; return false; }
    return true;
  }
  function shown(e) {
    if (idle() && !(m && m.done)) return; V.scene = false; V.sceneWas = null; V.stop = ''; if (m.done) { quiet(); after(e, true); return; }
    if (VW.mode !== 'full') Watch.pause(true); over(false); after(e, true); var f = want; want = ''; hud(); if (f) ask(f);
  }
  // 경기 화면에서 누른 작전: 타석이 끝난 뒤 창을 열고, 창을 닫으면 이어 간다
  function ask(f) {
    if (V.scene) { want = want === f ? '' : f; hud(); if (want && (f === 'tp' || f === 'def') && !V.auto) Watch.skip(); return; }
    var s = mySide(), off = m.half === s; if ((f === 'ph' || f === 'pr') && !off || (f === 'tp' || f === 'def') && off || f === 'pr' && !m.bases.some(Boolean)) { note = (f === 'tp' || f === 'def') ? '수비가 끝나 취소했어요' : off ? '주자가 없어 취소했어요' : '공격이 끝나 취소했어요'; hud(); return; }
    clearTimeout(timer); Watch.pause(true); if (VW.mode === 'full') over(true);
    if (f === 'tp') penSheet(s); else if (f === 'def') defSheet(s); else if (f === 'ph') benchSheet(s, m.t[s].i % 9, '대타'); else if (f === 'pr') runSheet(s); else if (f === 'view') viewSheet(); if (sheet) held = V.auto;
  }
  function resume() { if (sheet || V.scene) return; over(false); if (Watch.on() && VW.mode === 'full') { if (V.auto) Watch.pause(false); hud(); } if (held) { held = false; loop(300); } }
  function play(v) { V.auto = v; V.stop = ''; held = false; if (Watch.on()) Watch.pause(!v); if (v && !V.scene) loop(200); else if (!v) clearTimeout(timer); hud(); if (!V.scene) render(); }
  function setMode(k) {
    if (VW.mode === k) return; VW.mode = k; vsave(); if (!m) return; order = ''; if (k === 'text') { V.auto = false; if (!V.scene) quiet(); } else V.auto = true;
    if (!V.scene) { over(false); hud(); loop(300); }
  }
  function speedUp() { var l = T.watch.speeds; VW.speed = l[(l.indexOf(VW.speed) + 1) % l.length]; vsave(); Watch.speed(VW.speed); hud(); if (!V.scene) { render(); loop(); } }
  // 경기 화면 하단 바
  function hud() {
    var b = Watch.bar(); if (!Watch.on() || !b || !m) return; empty(b); var s = mySide(), phase = V.scene && V.sceneWas ? V.sceneWas : m, off = phase.half === s, f = doc.activeElement && doc.activeElement.getAttribute('data-act');
    var p = add(b, el('p', V.bad ? '저장하지 못했어요. 기기의 저장 공간을 확인해 주세요' : want ? '이 타석이 끝나면 열려요' : order === 'doubleSteal13' ? '다음 투구에 1·3루 동시 도루' : order === 'bunt' ? '다음 타석에 번트를 대요' : order === 'walk' ? '다음 타자를 고의4구로 내보내요' : note, 'w-note')); p.setAttribute('role', 'status');
    var r = box(b, 'div', 'w-row'), q = function (l, act, fn, cls, on, dis) { var x = btn(r, l, act, fn, 'btn ' + (cls || 'gray')); if (on != null) x.setAttribute('aria-pressed', on ? 'true' : 'false'); if (dis) x.disabled = true; return x; };
    q(V.auto ? '일시정지' : '이어 보기', 'w:play', function () { play(!V.auto); }, 'primary'); q(VW.speed + '배속', 'w:speed', speedUp); if (V.scene) q('장면 넘기기', 'w:skip', function () { Watch.pause(false); Watch.skip(); }); q('보기 방식', 'w:view', function () { ask('view'); }, 'gray', V.scene ? want === 'view' : null);
    r = box(b, 'div', 'w-row'); var o = function (k) { return function () { order = order === k ? '' : k; hud(); }; };
    if (off) { q('대타', 'w:ph', function () { ask('ph'); }, 'gold', want === 'ph', !m.t[s].bench.length); q('대주자', 'w:pr', function () { ask('pr'); }, 'gray', want === 'pr', !m.t[s].bench.length || !phase.bases.some(Boolean)); q('번트', 'w:bunt', o('bunt'), 'gray', order === 'bunt', phase.outs > 1 || !phase.bases.some(Boolean)); q('1·3루 동시 도루','w:doubleSteal13',o('doubleSteal13'),'gray',order==='doubleSteal13',m.half!==s||!m.bases[0]||!!m.bases[1]||!m.bases[2]); }
    else { q('투수 교체', 'w:tp', function () { ask('tp'); }, 'gold', want === 'tp'); q('고의4구', 'w:walk', o('walk'), 'gray', order === 'walk'); q('전술 지시판', 'w:def', function () { ask('def'); }, 'gray', want === 'def'); }
    if (f) { var again = [].find.call(b.querySelectorAll('[data-act]'), function (x) { return x.getAttribute('data-act') === f; }); if (again) again.focus({ preventScroll: true }); }
  }
  function runSheet(s) {
    var t = m.t[s], l = m.bases.map(function (b) { return b && t.line.findIndex(function (x) { return x.id === b.id; }); }).filter(function (v) { return v != null && v >= 0; }); if (!l.length) return;
    if (l.length === 1) benchSheet(s, l[0], '대주자'); else pickSheet('바꿀 주자 고르기', l.map(function (v) { return w.players[t.line[v].id]; }), function (id) { benchSheet(s, t.line.findIndex(function (x) { return x.id === id; }), '대주자'); }, function (p) { return '주력 ' + Math.round(MX.runnerSpeed(p)); });
  }
  function viewSheet() { openSheet('보기 방식', function (b) { viewPick(b); var r = box(b, 'div', 'mg-row'); btn(r, '끝까지 맡기기', 'vend', function () { closeSheet(); toEnd(); }, 'btn gray'); btn(r, '시작 화면으로', 'vexit', close, 'btn gray'); para(b, '나가도 지금 타석까지 저장돼요. 감독모드를 다시 열면 이어서 할 수 있어요.', 'muted small'); }); }
  function viewPick(p) {   // 관전 방식 고르기(홈·경기·관전 창에서 함께 쓴다)
    chips(p, 'view', MODES, VW.mode, function (k) { setMode(k); if (sheet) closeSheet(); }); para(p, HELP[VW.mode], 'muted small');
    if (VW.mode !== 'text') toggle(p, 'vstop', '승부처에서 멈추기', VW.stop, function (v) { VW.stop = v; vsave(); });
  }

  // 여러 날 위임: 하루씩 나눠 화면이 멈추지 않게 한다
  function days(n, label) {
    var id = ++run, top = w.mail.length ? w.mail[0].id : 0, phase = w.phase, left = n, training={sessions:0,cycles:0,gains:0,blocked:0}; V.busy = label; V.msg = ''; V.result = null; closeSheet(); render();
    (function next() {
      if (id !== run || locked) return; var result=A.playDay(w);nineHonors?.match(w,result.mine);if(result.training)Object.keys(training).forEach(function(k){training[k]+=result.training[k]||0;});left--;
      var news = w.mail.filter(function (x) { return x.id > top; }), stop = w.phase !== phase || n === 999 && news.some(function (x) { return ['hurt', 'pain', 'offer', 'dead', 'back'].indexOf(x.k) >= 0; });
      if (left > 0 && !stop && (w.phase === 'season' || w.phase === 'post')) { if (w.day % 6 === 0) save(); progress(); setTimeout(next, 0); return; }
      V.busy = ''; save(); V.msg = label + ' 진행했어요' + (news.length ? '. 새 소식 ' + news.length + '건' : '')+(training.sessions?' · 훈련 '+training.sessions+'회'+(training.cycles?' / 능력치 판정 '+training.cycles+'회 (성장 '+training.gains+'회)':''):'')+(!training.sessions&&training.blocked?' · 훈련 일시 중지(부상·피로)':''); render(true);
    })();
  }
  function halt() { if (!V.busy) return; run++; V.busy = ''; save(); render(); }
  function progress() { var p = main && main.querySelector('.mg-run'); if (p) p.textContent = A.dateText(w) + ' · ' + rec(w.clubs[w.me]); }

  // ---- 그리기 ----
  function render(top) {
    if (!main) return; var y = host.scrollTop; empty(main); var wide = w && !locked;
    if (V.bad) para(card(main), V.bad, 'warn').setAttribute('role', 'alert');
    if (locked) lockView(); else if (!w) startView(); else if (V.busy) busyView(); else if (m) matchView(); else if (V.result) resultView();
    else if (w.phase === 'review') reviewView(); else if (w.phase === 'fired') firedView(); else { if (V.msg) { var p = para(main, V.msg, 'mg-msg'); p.setAttribute('role', 'status'); } VIEW[V.tab](); }
    var show = wide && !m && !V.result && !V.busy && ['review', 'fired'].indexOf(w.phase) < 0;
    nav.style.display = show ? '' : 'none'; shell.classList.toggle('mg-with-nav', !!show); main.classList.toggle('mg-live', !!m);
    main.setAttribute('data-view', show ? V.tab : 'stage');
    main.classList.toggle('mg-choose-club', !w && !locked);
    shell.classList.toggle('mg-first-menu', !!(show || (!w && !locked)));
    if (barContext) barContext.textContent = w && !locked ? club[w.me].short + ' · ' + w.year + ' 시즌' : '';
    if(settingsButton)settingsButton.hidden=!w||locked||!!m||!!V.busy;
    [].forEach.call(nav.children, function (b, i) { var on = TABS[i][0] === V.tab; b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    host.scrollTop = top ? 0 : y; V.msg = '';
    if (lastFocus) { var f = [].find.call(main.querySelectorAll('[data-act]'), function (e) { return e.getAttribute('data-act') === lastFocus; }); if (f && !f.disabled) f.focus({ preventScroll: true }); }
  }
  function go(tab) { V.tab = tab; V.confirm = ''; render(true); }
  function lockView() { var c = card(main, '다른 창에서 진행 중이에요'); para(c, '같은 저장을 두 창에서 함께 바꾸면 기록이 덮어써져요. 여기서 이어 하면 다른 창은 멈춰요.'); btn(c, '여기서 이어 하기', 'take', function () { claim(); V = fresh(); read(); render(true); }, 'btn primary mg-main'); }

  function startView() {
    var c = card(main, V.broken ? '저장을 열 수 없어요' : '맡을 구단을 고르세요');
    if (V.broken) para(c, '저장된 내용이 손상됐어요. 새로 시작하면 이전 저장은 지워져요.', 'warn');
    para(c, '선수단과 전술을 관리해 우승에 도전합니다.');
    para(c, '연봉, 계약 기간, 잠재력, 부상은 실제 값이 아니라 게임이 만든 값이에요. 이 기기에만 저장돼요.', 'muted small');
    if (!V.pre) V.pre = A.create('c01', Date.now().toString(36) + Math.random().toString(36).slice(2, 8));
    var order = A.powerRank(V.pre), g = box(main, 'div', 'mg-grid');
    order.forEach(function (id, i) {
      var b = btn(g, '', 'pick:' + id, function () { w = A.create(id, V.pre.seed); m = null; V = fresh(); save(); write(LIVE, null); render(true); }, 'btn mg-club'); b.style.borderLeftColor = club[id].color;b.style.setProperty("--n9-team",club[id].color);
      var label = box(b, 'span', 'mg-club-head'), mark = add(label, el('span', club[id].short, 'mg-club-mark')); mark.setAttribute('aria-hidden','true');
      var color = club[id].color || '#23463b', rgb = /^#[0-9a-f]{6}$/i.test(color) ? parseInt(color.slice(1),16) : 0;
      b.style.setProperty('--n9-team-ink', ((rgb>>16)*.299+((rgb>>8)&255)*.587+(rgb&255)*.114)>160 ? '#16231e' : '#fff5d7');
      add(label, el('b', club[id].name)); var figures = box(b, 'span', 'mg-team-figures'); add(figures, el('span', '전력 ' + (i + 1) + '위 ('+displayRating(A.power(V.pre,id))+')')); add(figures, el('span', '연봉 예산 ' + eok(V.pre.clubs[id].budget))); add(figures, el('span', '남는 돈 ' + eok(A.room(V.pre, id))));
    });
  }
  function busyView() { var c = card(main, V.busy + ' 진행 중'); add(c, el('p', A.dateText(w) + ' · ' + rec(w.clubs[w.me]), 'mg-run')).setAttribute('role', 'status'); btn(c, '여기서 멈추기', 'halt', halt, 'btn mg-main'); }

  var VIEW = {};
  function headCard(p) {
    var c = card(p), h = box(c, 'div', 'mg-head'), t = A.table(w), me = t.find(function (x) { return x.id === w.me; }), k = w.clubs[w.me]; c.style.borderTop = '4px solid ' + club[w.me].color;
    var l = box(h, 'div'); add(l, el('h1', club[w.me].name)); para(l, w.year + ' ' + A.dateText(w) + (w.phase === 'season' ? ' · ' + (w.day + 1) + '/144경기째' : ''));
    if (w.phase !== 'market' && w.phase !== 'draft') { var r = box(h, 'div', 'mg-rank'); add(r, el('b', k.w + k.l + k.d ? me.rank + '위' : '개막 전')); add(r, el('span', rec(k))); }
    var s = box(c, 'div', 'mg-stats'); [['구단 신뢰', w.trust, w.trust < 25 ? 'bad' : ''], ['연봉 여유', eok(A.room(w, w.me)), A.room(w, w.me) < 0 ? 'bad' : ''], ['전력', (A.powerRank(w).indexOf(w.me) + 1) + '위 ('+displayRating(A.power(w,w.me))+')', '']].concat(w.phase === 'season' || w.phase === 'post' ? [['목표', w.goal + '위 이상', '']] : []).forEach(function (x) { var d = box(s, 'div'); add(d, el('span', x[0])); add(d, el('b', x[1], x[2])); }); return c;
  }
  // Show the same authoritative fixtures used by the simulation, not a second independent calendar.
  function managerUpcomingSeries(c){
    var calendar=A.sched(w),d=add(c,el('details','','mg-series')),summary=add(d,el('summary','다가오는 일정'));
    function date(i){var x=new Date(A.seasonDateAt(w,i));return (x.getUTCMonth()+1)+'/'+x.getUTCDate();}
    for(var i=w.day,n=0;i<calendar.length&&n<5;n++){
      var at=i,g=calendar[i].find(function(x){return x.includes(w.me);}),info=A.seriesInfo(w,i);
      if(!g){i++;continue;}
      var len=info.seriesLength?Math.min(calendar.length-i,info.seriesLength-info.seriesGame+1):1,home=g[0]===w.me,other=home?g[1]:g[0];
      // A makeup day remains its own game. Legacy saves have no series fields.
      var dates=date(i)+(len>1?' ~ '+date(i+len-1):''),part=info.seriesMakeup?'잔여 경기':info.seriesLength?info.seriesLength+'연전'+(info.seriesGame>1?' '+info.seriesGame+'차전부터':''):'경기';
      var r=box(d,'div','mg-series-row');add(r,el('span',dates));var label=add(r,el('b',home?'홈 ':'원정 '));teamLink(label,other,club[other].short);add(r,el('small',part));i=at+len;
    }
  }
  VIEW.home = function () {
    var cols = box(main, 'div', 'mg-cols'), L = box(cols, 'div'), R = box(cols, 'div'), c = headCard(L);
    if (w.phase === 'draft') { draftView(L); }
    else if (w.phase === 'market') marketHome(c);
    else {
      var g = A.mine(w);
      if (g) {
        var sp = A.starter(w, w.me), os = A.starter(w, g.opp), n = box(c, 'div', 'mg-next'); var matchup=add(n,el('b',(g.k ? STAGE[g.k] + ' ' + g.n + '차전 · ' : g.seriesMakeup ? '잔여 경기 · ' : g.seriesLength ? g.seriesLength+'연전 '+g.seriesGame+'차전 · ' : '') + (g.home ? '홈' : '원정') + ' '));teamLink(matchup,g.opp,club[g.opp].name);add(matchup,el('span','전')); add(n, el('span', '선발 ' + name(sp) + ' vs ' + name(os) + ' · ' + parks[g.h].name));
        btn(c, '경기 지휘하기', 'play', startGame, 'btn primary mg-main'); viewPick(c); if(w.phase==='season') managerUpcomingSeries(c);
      } else para(c, w.phase === 'post' ? '우리 경기는 끝났어요. 남은 가을야구 결과를 확인하세요.' : '오늘은 경기가 없어요.');
      var r = box(c, 'div', 'mg-row'); if (w.phase === 'season') { btn(r, '1경기 맡기기', 'd1', function () { days(1, '1경기'); }, 'btn gray'); btn(r, '일주일', 'd6', function () { days(6, '일주일'); }, 'btn gray'); btn(r, '일이 생길 때까지', 'dn', function () { days(999, '일이 생길 때까지'); }, 'btn gray'); btn(r, '시즌 끝까지', 'dall', function () { if (V.confirm !== 'all') { V.confirm = 'all'; V.msg = '정규시즌 남은 경기를 모두 코치에게 맡겨요. 한 번 더 누르면 진행해요.'; render(); return; } V.confirm = ''; days(200, '시즌 끝까지'); }, 'btn gray'); }
      else { btn(r, g ? '1경기 맡기기' : '다음 경기 보기', 'd1', function () { days(1, '1경기'); }, 'btn gray'); btn(r, '가을야구 끝까지', 'dall', function () { days(99, '가을야구'); }, 'btn gray'); }
      if (w.offers.length) btn(c, '트레이드 제안 ' + w.offers.length + '건 보기', 'offers', function () { V.sub.market = 'offer'; go('market'); }, 'btn gray mg-wide mg-offers-link');
    }
    var hurt = A.list(w, w.me).filter(function (p) { return p.inj || p.pain; }); if (hurt.length && w.phase !== 'draft') btn(c, '부상·통증 선수 ' + hurt.length + '명 관리', 'hurt', function () { V.sub.roster = 'hurt'; go('roster'); }, 'btn gray mg-wide');
    if (w.phase === 'post') postCard(R);
    tacticalPanel(R);
    btn(R,'감독모드 설정','manager-settings-home',managerSettingsSheet,'btn gray mg-wide');

  };
  function marketHome(c) {
    var F = T.fa, left = F.days - w.fa.d;
    if (left > 0) {
      btn(c, '외국인 계약 관리', 'foreign-home', function () { V.sub.market='foreign'; go('market'); }, 'btn gold mg-wide');
      para(c, '협상 ' + (w.fa.d + 1) + '일차 (전체 ' + F.days + '일). 날이 갈수록 선수들의 눈높이가 낮아지지만 경쟁 구단이 먼저 데려갈 수 있어요.');
      var mine = Object.keys(w.fa.mine); if (mine.length) para(c, '보낸 제안: ' + mine.map(function (id) { return name(id) + ' ' + w.fa.mine[id].y + '년 연 ' + eok(w.fa.mine[id].s); }).join(', '));
      btn(c, 'FA 시장 보기', 'fa', function () { V.sub.market = 'fa'; go('market'); }, 'btn gold mg-wide');
      btn(c, '하루 넘기기', 'day', function () { act(function () { return faResult(A.marketDay(w)); }); }, 'btn primary mg-main');
      btn(c, '오늘 협상은 코치에게 맡기기', 'cday', function () { act(function () { return faResult(A.coachMarket(w)); }); }, 'btn gray mg-wide');
    } else {
      btn(c, '외국인 계약 관리', 'foreign-home', function () { V.sub.market='foreign'; go('market'); }, 'btn gold mg-wide');
      para(c, '협상 기간이 끝났어요. 남은 미계약 선수는 싼값에 데려올 수 있고, 개막하면 시즌이 시작돼요.');
      btn(c, w.year + ' 시즌 개막', 'open', function () { act(function () { var why = A.openSeason(w); V.stuck = !!why; return why || '시즌이 열렸어요'; }); }, 'btn primary mg-main');
      btn(c, '부족한 자리 코치에게 맡기기', 'fill', function () { act(function () { var n = A.list(w, w.me).length; A.coachMarket(w); V.stuck = false; n = A.list(w, w.me).length - n; return n > 0 ? '선수 ' + n + '명을 채웠어요' : '더 채울 자리가 없어요'; }); }, 'btn ' + (V.stuck ? 'gold' : 'gray') + ' mg-wide');
    }
  }
  function faResult(l) { var a = l.filter(function (x) { return x.c === w.me; }), b = l.filter(function (x) { return x.lost; }), c = l.filter(function (x) { return x.wait; }); return [a.length ? '영입: ' + a.map(function (x) { return x.n; }).join(', ') : '', b.length ? '다른 구단으로 간 선수: ' + b.map(function (x) { return x.n + '(' + cname(x.c) + ')'; }).join(', ') : '', c.length ? '고민 중: ' + c.map(function (x) { return x.n; }).join(', ') : ''].filter(Boolean).join(' · ') || '하루가 지났어요'; }
  function postCard(p) { var c = card(p, '가을야구'); w.post.series.forEach(function (s) { if (s.hi == null || s.lo == null) return; para(c, STAGE[s.k] + ' · ' + cname(w.post.seeds[s.hi]) + ' ' + s.w[0] + ' : ' + s.w[1] + ' ' + cname(w.post.seeds[s.lo]) + (s.k === 'WC' ? ' (상위팀 1승 안고 시작)' : ''), 'mg-line'); }); }
  function draftView(p) {
    var D = w.draft, c = card(p, '신인 지명 ' + (Math.floor(D.at / 10) + 1) + '라운드'); para(c, '예상 잠재력은 스카우트가 본 범위예요. 실제와 다를 수 있어요.');
    btn(c, '남은 지명 코치에게 맡기기', 'dauto', function () { act(function () { A.draftAuto(w); return '신인 지명을 마쳤어요. 스토브리그가 시작돼요.'; }); }, 'btn gray mg-wide');
    A.board(w).slice(0, T.draft.show).forEach(function (x) { var r = box(c, 'div', 'mg-prow'), i = box(r, 'div', 'mg-info'); add(i, el('b', x.p.name)); add(i, el('span', brief(x.p) + ' · 지금 ' + displayOvr(x.p) + ' · 예상 ' + displayRating(x.lo) + '~' + displayRating(x.hi), 'muted small')); btn(r, '지명', 'pickp:' + x.p.id, function () { act(function () { return A.draftPick(w, x.p.id) ? x.p.name + ' 지명' + (w.phase === 'market' ? '. 스토브리그가 시작돼요.' : '') : '이미 지명된 선수예요'; }); }, 'btn mg-small'); });
    if (D.picks.length) para(c, '최근 지명: ' + D.picks.slice(-9).map(function (x) { return cname(x.c) + ' ' + x.n; }).join(', '), 'muted small');
  }

  // ---- 선수단 ----
  function prow(p, x, right, act2, fn, on) {
    var r = btn(p, '', act2 || 'pl:' + x.id, fn || function () { playerSheet(x.id); }, 'mg-prow mg-tap' + (on ? ' on' : '')), i = box(r, 'span', 'mg-info'), st = status(x), t = box(i, 'span', 'mg-name'); add(t, el('b', x.name)); if (x.club === w.me && !right) add(t, el('i', x.lv === 1 ? '1군' : '2군', 'mg-tag' + (x.lv === 1 ? ' on' : '')));
    add(i, el('span', brief(x) + ' · ' + (right || statText(x)), 'muted small')); if (on != null) r.setAttribute('aria-pressed', on ? 'true' : 'false');
    var o = box(r, 'span', 'mg-ovr'), cur=displayOvr(x), score=add(o,el('b',cur));if(typeof window!=='undefined'&&window.SignatureStatProfile)score.style.color=window.SignatureStatProfile.color(cur);
    if(x.club===w.me&&!right&&Number.isFinite(x.pot)){var pr=box(o,'span','small'),val=displayRating(x.pot);add(pr,el('span','잠재 '));var pot=add(pr,el('b',val));pot.style.fontSize='13px';if(typeof window!=='undefined'&&window.SignatureStatProfile)pot.style.color=window.SignatureStatProfile.color(val);}
    add(o, el('span', st[0], 'small ' + st[1])); return r;
  }
  function byOvr(a, b) { return A.ovr(b) - A.ovr(a); }
  // Presentation scale only: engine, selectors, growth, contract and save use raw ratings.
  function displayRating(raw) { return Number.isFinite(raw) ? Math.round(Math.min(99,30+0.7*raw)) : null; }
  function displayOvr(p) { return displayRating(A.ovr(p)); }
  // 선수단 추천 전력도: 포지션을 실제로 소화할 수 있는 야수만 배정한다.
  // 9개의 자리 bitmask를 쓰는 전역 매칭. 자리별 최고 선수를 단순 반복
  // 선택할 때 유틸리티 야수 하나가 여러 자리를 차지하는 문제를 막는다.
  function depthBats(all) {
    var positions = A.P.POS, bats = all.filter(function (p) { return !p.isP; }), N = 1 << positions.length;
    var ready = bats.filter(function(p) { return !p.inj && (p.lv === 1 || !(p.lock > 0)); }).slice().sort(function(a,b){return String(a.id).localeCompare(String(b.id));});
    var eligible = function (p,pos) { return pos === 'DH' || A.P.familiar(p,pos); };
    var score = function(p,pos) { var q=A.S.slotScore(T,p,pos); return (Number.isFinite(q)?q:0) - (p.pain ? 12 : 0); };
    var dp = Array(N); dp[0] = { value:0, count:0, picks:Array(positions.length).fill(null) };
    ready.forEach(function(p) {
      var next=dp.slice();
      for(var mask=0; mask<N; mask++) if(dp[mask]) positions.forEach(function(pos,i) {
        if(mask & (1<<i) || !eligible(p,pos)) return;
        var now=dp[mask], there=mask | (1<<i), gain=score(p,pos)+(p.lv===1?1000:0), value=now.value+gain;
        if(!next[there] || value>next[there].value+1e-7) {
          var picks=now.picks.slice(); picks[i]=p; next[there]={value:value,count:now.count+1,picks:picks};
        }
      });
      dp=next;
    });
    var best=dp.filter(Boolean).sort(function(a,b){return b.count-a.count || b.value-a.value;})[0], assigned={};
    best.picks.forEach(function(p,i){if(p)assigned[p.id]=positions[i];});
    return positions.map(function(pos,i){
      var first=best.picks[i], alternatives=bats.filter(function(p){return eligible(p,pos)&&(!first||p.id!==first.id);});
      // 건강한 1군, 건강한 2군, 통증/부상 등 가용성까지 함께 본다.
      var availability=function(p){return p.inj?3:p.lv===1?0:p.lock>0?2:1;};
      alternatives.sort(function(a,b){return availability(a)-availability(b) || score(b,pos)-score(a,pos) || String(a.id).localeCompare(String(b.id));});
      return { pos:pos, first:first, backs:alternatives.slice(0,2).map(function(p){return {p:p, assigned:assigned[p.id]||''};}), total:alternatives.length+(first?1:0) };
    });
  }
  function depthStaff(all,k) {
    var ps=all.filter(function(p){return p.isP;}), starters=[], setup=[], closer=[], pen=[], farm=[], rot=k.rot||[], su=k.su||[];
    ps.forEach(function(p) {
      if(p.lv!==1) farm.push(p);
      else if(rot.indexOf(p.id)>=0) starters.push(p);
      else if(k.cl===p.id) closer.push(p);
      else if(su.indexOf(p.id)>=0) setup.push(p);
      else pen.push(p);
    });
    starters.sort(function(a,b){return rot.indexOf(a.id)-rot.indexOf(b.id);});
    setup.sort(function(a,b){return su.indexOf(a.id)-su.indexOf(b.id);});
    pen.sort(byOvr); farm.sort(function(a,b){return (b.role==='SP')-(a.role==='SP')||byOvr(a,b);});
    return [['선발 로테이션','SP',starters],['셋업(필승조)','SU',setup],['마무리','CL',closer],['중간계투·대기','RP',pen],['2군 투수진','2G',farm]];
  }
  function rankRow(p, player, pos, action, assigned) {
    var r=btn(p,'',action,function(){playerSheet(player.id);},'mg-depth-player'), st=status(player), l=box(r,'span','mg-depth-ident'), n=box(l,'span','mg-depth-name');
    add(n,el('b',player.name)); add(n,el('i',player.lv===1?'1군':'2군','mg-tag'+(player.lv===1?' on':'')));
    var fit=pos==='DH'?'지명타자':player.pos===pos?'주포지션':'가능 포지션';
    add(l,el('small', fit+(assigned?' · '+POSK[assigned]+' 주전':'')));
    var k=box(r,'span','mg-depth-stat'); var depthScore=displayOvr(player),depthRating=add(k,el('b',depthScore));if(typeof window!=='undefined'&&window.SignatureStatProfile)depthRating.style.color=window.SignatureStatProfile.color(depthScore); add(k,el('small',player.soft&&!player.inj&&!player.pain?'조기 복귀':st[0],st[1]));
    return r;
  }
  function depthField(c,l) {
    var title=box(c,'div','mg-depth-head'); add(title,el('h3','포지션별 베스트 나인')); add(title,el('span',l.filter(function(x){return x.first;}).length+'/9자리','muted small'));
    para(c,'1군 우선 · 포지션 적합도와 현재 컨디션 기준. 비어 있는 자리는 건강한 등록 가능 2군도 추천해요. 실제 타순은 바뀌지 않아요.','muted small');
    var field=box(c,'div','mg-depth-field'); field.setAttribute('aria-label','추천 베스트 나인 야구장');
    var bg=svg(field,'svg',{viewBox:'0 0 360 360','aria-hidden':'true',class:'mg-depth-diamond',preserveAspectRatio:'none'});
    svg(bg,'path',{d:'M180 328 L14 136 Q180 -42 346 136 Z',fill:'#356c55',stroke:'#a8c7b4','stroke-width':2});
    svg(bg,'path',{d:'M180 328 L14 136 Q180 -42 346 136 Z',fill:'none',stroke:'#99c7a2','stroke-opacity':.45,'stroke-width':7});
    svg(bg,'path',{d:'M180 315 L80 218 L180 121 L280 218 Z',fill:'#b79465'});
    svg(bg,'path',{d:'M180 293 L104 218 L180 143 L256 218 Z',fill:'#4b8764'});
    svg(bg,'path',{d:'M180 315 L14 136 M180 315 L346 136 M180 121 L80 218 L180 315 L280 218 Z',stroke:'#e6efd9','stroke-width':2,fill:'none'});
    [[180,315],[80,218],[180,121],[280,218]].forEach(function(q){svg(bg,'rect',{x:q[0]-5,y:q[1]-5,width:10,height:10,fill:'#f4eddc',transform:'rotate(45 '+q[0]+' '+q[1]+')'});});
    svg(bg,'circle',{cx:180,cy:218,r:13,fill:'#b79465'});svg(bg,'rect',{x:175,y:216,width:10,height:3,fill:'#f3ebd9'});
    var coords={LF:[17,14],CF:[50,11],RF:[83,14],SS:[29,35],'2B':[71,35],'3B':[17,57],'1B':[83,57],C:[37,83],DH:[75,83]};
    // DOM 순서도 외야 → 내야 → 포수/DH, 스크린리더에서도 필드와 일치한다.
    Object.keys(coords).forEach(function(pos){
      var x=l.find(function(q){return q.pos===pos;}), p=x.first, at=coords[pos];
      var b=btn(field,'','depth:'+pos,function(){if(p)playerSheet(p.id);},'mg-depth-slot'+(p&&p.lv!==1?' farm':'')+(p&&(p.pain||p.soft)?' caution':'')+(p?'':' vacant'));
      b.style.left=at[0]+'%'; b.style.top=at[1]+'%'; b.disabled=!p;
      b.setAttribute('aria-label',POSK[pos]+' '+(p?p.name+', 종합 '+displayOvr(p)+', '+(p.lv===1?'1군':'2군')+', '+status(p)[0]:'추천 선수 없음'));
      add(b,el('span',pos+' · '+POSK[pos])); add(b,el('b',p?p.name:'공석'));
      add(b,el('small',p?'종합 '+displayOvr(p)+' · '+(p.lv===1?'1군':'2군')+(p.pain?' · 통증':p.soft?' · 복귀':''):'등록 필요'));
    });
    add(c,el('h3','포지션별 뎁스'));
    para(c,'포지션마다 주전과 백업 최대 2명. 여러 자리를 뛸 수 있는 선수는 백업에 중복 표시하고, 다른 자리 주전이면 해당 위치도 알려줘요.','muted small');
    var grid=box(c,'div','mg-depth-grid');
    l.forEach(function(x){
      var section=box(grid,'section','mg-depth-group'), heading=box(section,'div','mg-depth-group-title'); add(heading,el('b',POSK[x.pos]+' ('+x.pos+')')); add(heading,el('small','가능 '+x.total+'명'));
      var first=box(section,'div','mg-depth-first'); add(first,el('span','주전','mg-depth-kind'));
      if(x.first)rankRow(first,x.first,x.pos,'depth-first:'+x.pos);else para(first,'추천 선수 없음','muted small');
      var back=box(section,'div','mg-depth-bench'); add(back,el('span','백업','mg-depth-kind'));
      if(!x.backs.length)para(back,'백업 선수 없음','muted small');
      x.backs.forEach(function(q,i){rankRow(back,q.p,x.pos,'depth-back:'+x.pos+':'+i,q.assigned);});
    });
  }
  // Rotation cards reflect the assigned five slots, never recompute or change the manager's staff.
  // Candidate lists use existing active roles and readiness; all pitcher identities remain accessible.
  function pitchRole(p,k) {
    var i=(k.rot||[]).indexOf(p.id);
    if(p.lv===1 && i>=0)return '선발 '+(i+1);
    if(p.lv===1 && k.cl===p.id)return '마무리';
    if(p.lv===1 && (k.su||[]).indexOf(p.id)>=0)return '필승조 '+((k.su||[]).indexOf(p.id)+1);
    if(p.lv===1)return '중간계투';
    return p.role==='SP'?'2군 선발 후보':'2군 구원 후보';
  }
  function rosterPitchChips(parent,p) {
    if(!p||!p.isP)return;
    var G=C.players.pitchGrade(),rows=C.players.pitchRows(p),wrap=box(parent,'span','mg-pitch-roster-chips');
    wrap.setAttribute('aria-label','구종별 등급');
    rows.forEach(function(x){
      var q=G.effective(p,x.n,{rows:rows}),chip=box(wrap,'span','n9-pitch-chip'+(x.off?' is-disabled':''));
      chip.setAttribute('data-pitch-grade',q.grade);chip.style.setProperty('--pitch-ink',q.color);
      chip.title=x.n+' '+q.grade+'등급 / '+x.u+'%'+(x.off?' / 사용 불가':'');
      if(x.off)chip.setAttribute('aria-disabled','true');
      add(chip,el('b',q.grade));add(chip,el('span',x.n));
    });
  }
  function pitchDepthRow(parent,p,k,act) {
    var row=btn(parent,'',act,function(){playerSheet(p.id);},'mg-depth-player'), ident=box(row,'span','mg-depth-ident'), n=box(ident,'span','mg-depth-name'), st=status(p);
    add(n,el('b',p.name));add(n,el('i',p.lv===1?'1군':'2군','mg-tag'+(p.lv===1?' on':'')));
    add(ident,el('small',pitchRole(p,k)+' / 피로 '+Math.round(p.fat||0)+'%'));rosterPitchChips(ident,p);
    var stat=box(row,'span','mg-depth-stat'),score=displayOvr(p),r=add(stat,el('b',score));
    if(typeof window!=='undefined'&&window.SignatureStatProfile)r.style.color=window.SignatureStatProfile.color(score);
    add(stat,el('small',st[0],st[1]));
    return row;
  }
  function pitcherDepth(c,all,k,next) {
    var groups=depthStaff(all,k),ps=all.filter(function(p){return p.isP;}),by=Object.fromEntries(ps.map(function(p){return [p.id,p];}));
    var rot=(k.rot||[]).slice(0,5).map(function(id){return by[id]||null;});
    while(rot.length<5)rot.push(null);
    var title=box(c,'div','mg-depth-head'); add(title,el('h3','선발 로테이션')); add(title,el('span',rot.filter(Boolean).length+'/5자리','muted small'));
    var board=box(c,'div','mg-pitch-board');board.setAttribute('aria-label','현재 1~5선발 로테이션');
    rot.forEach(function(p,i){
      var ready=p&&p.lv===1&&!p.inj&&!p.pain&&!p.foreignReturnDay&&!(p.fat>=T.fatigue.pit.ready);
      var st=p?status(p):['미지정','muted'], nextUp=!!p&&p.id===next;
      var b=btn(board,'','pit-rot:'+i,function(){if(p)playerSheet(p.id);},'mg-pitch-rotation'+(nextUp?' next':'')+(!ready&&p?' caution':'')+(p?'':' vacant'));
      b.disabled=!p;b.setAttribute('aria-label',(i+1)+'선발 '+(p?p.name+', 종합 '+displayOvr(p)+', '+st[0]+(nextUp?', 다음 선발':''):'미지정'));
      var no=box(b,'span','mg-pitch-num');add(no,el('strong',i+1));add(no,el('small','선발'));
      var id=box(b,'span','mg-pitch-ident');add(id,el('b',p?p.name:'미지정'));add(id,el('small',p?(p.lv===1?'1군':'2군')+' / '+(p.role==='SP'?'선발형':'구원형'):'전술에서 배정'));
      var badge=box(b,'span','mg-pitch-meta'),rating=add(badge,el('b',p?String(displayOvr(p)):'—'));if(p&&typeof window!=='undefined'&&window.SignatureStatProfile)rating.style.color=window.SignatureStatProfile.color(displayOvr(p));
      add(badge,el('small',nextUp?'다음 선발':st[0],(nextUp?'mg-pitch-next':st[1])));
      if(p){var fat=box(id,'span','mg-pitch-fat');add(fat,el('small','피로 '+Math.round(p.fat||0)+'%'));var bar=box(fat,'span','mg-pitch-fat-bar');var fill=box(bar,'i');fill.style.width=Math.min(100,Math.max(0,+p.fat||0))+'%';rosterPitchChips(id,p);}
    });
    if(next&&!rot.some(function(p){return p&&p.id===next;})&&by[next])para(c,'다음 경기 임시 선발: '+by[next].name,'warn small');
    var row=box(c,'div','mg-depth-head');add(row,el('h3','보직별 투수 뎁스'));
    add(row,el('span',ps.length+'명','muted small'));
    var overview=box(c,'div','mg-depth-summary'); groups.forEach(function(g){var x=box(overview,'div');add(x,el('b',g[2].length));add(x,el('span',g[1]==='SP'?'선발':g[1]==='SU'?'셋업':g[1]==='CL'?'마무리':g[1]==='RP'?'중간계투':'2군'));});
    var reserves=groups[4][2],depthGroups=groups.slice(0,4).concat([['2군 선발 후보','2G-SP',reserves.filter(function(p){return p.role==='SP';})],['2군 구원 후보','2G-RP',reserves.filter(function(p){return p.role!=='SP';})]]);
    var grid=box(c,'div','mg-depth-grid mg-pitch-depth-grid');
    depthGroups.forEach(function(g){
      var section=box(grid,'section','mg-depth-group mg-pitch-group'), h=box(section,'div','mg-depth-group-title');add(h,el('b',g[0]));add(h,el('small',g[2].length+'명'));
      if(!g[2].length){para(section,'배정된 투수가 없어요.','muted small');return;}
      g[2].forEach(function(p,i){pitchDepthRow(section,p,k,'pit-depth:'+g[1]+':'+i);});
    });
  }
  VIEW.roster = function () {
    var all = A.list(w, w.me), s = V.sub.roster || 'bat', c = card(main, '선수단'), hurt = all.filter(function (p) { return p.inj || p.pain || p.soft; }), n1 = all.filter(function (p) { return p.lv === 1; }).length;
    para(c, '보유 ' + all.length + '/' + T.roster.max + '명 · 1군 ' + n1 + '/' + T.roster.active + '명 · 연봉 ' + eok(A.payroll(w, w.me)) + ' / 예산 ' + eok(w.clubs[w.me].budget));
    toggle(c, 'autor', '1군 등록과 말소를 코치에게 맡기기', w.auto.roster, function (v) { act(function () { w.auto.roster = v; if (v && w.phase === 'season') { A.arrange(w, w.me); A.fixStaff(w, w.me); } }); });
    chips(c, 'ros', [['bat', '야수'], ['pit', '투수'], ['hurt', '부상·통증 ' + hurt.length], ['rookies','신인 ' + all.filter(function(p){return p.draftYear===2027;}).length], ['training', '개별 훈련']], s, function (v) { V.sub.roster = v; });
    if (s === 'training') { trainingRoster(c,all); return; }
    if(s==='rookies'){var rs=all.filter(function(p){return p.draftYear===2027;}).sort(function(a,b){return a.draftPick-b.draftPick;});var r=box(c,'div','mg-list');rs.forEach(function(p){prow(r,p,p.draftRound+'R · 전체 '+p.draftPick+'순위 · '+p.draftSchool+' · '+(p.lv===1?'1군':'2군')+(p.returningPro?' · 복귀 선수':''),'pl:'+p.id,function(){playerSheet(p.id);});});if(!rs.length)para(c,'2027 지명 선수 없음');return;}

    if(s==='pit') {
      var k=w.clubs[w.me],work=box(c,'div','mg-roster-workspace mg-pitch-workspace'),depth=box(work,'div','mg-roster-depth'),allList=box(work,'div','mg-roster-list');
      var next=null;
      if(w.phase==='season'||w.phase==='post'){try{next=A.starter(w,w.me);}catch(e){next=null;}}
      if(w.phase==='season'||w.phase==='post'){var edit=box(depth,'details','mg-roster-edit');edit.open=!!V.sub.staffEdit;edit.addEventListener('toggle',function(){V.sub.staffEdit=edit.open;});add(edit,el('summary','선발 및 보직 이동'));staffView(edit);}
      pitcherDepth(depth,all,k,next);
      var pitchers=all.filter(function(p){return p.isP;}).sort(function(a,b){return a.lv-b.lv||byOvr(a,b)||String(a.id).localeCompare(String(b.id));});
      var listTitle=add(allList,el('h3','전체 투수 / '+pitchers.length+'명'));
      var search=add(allList,el('input',null,'mg-select mg-pitch-search'));search.type='search';search.placeholder='선수명 또는 보직';search.setAttribute('aria-label','투수 검색');
      var list=box(allList,'div','mg-list mg-roster-players'),empty=add(allList,el('p','검색 결과가 없습니다.','muted small'));empty.hidden=!!pitchers.length;
      var entries=pitchers.map(function(p){var r=prow(list,p);var n=r.querySelector('.mg-name');add(n,el('i',pitchRole(p,k),'mg-tag'));rosterPitchChips(n,p);return {p:p,row:r};});
      function filter(){var q=search.value.trim().toLowerCase().replace(/\s/g,''),count=0;entries.forEach(function(v){var hay=(v.p.name+' '+pitchRole(v.p,k)+' '+(v.p.role==='SP'?'선발 SP':'구원 RP')).toLowerCase().replace(/\s/g,'');v.row.hidden=!!q&&hay.indexOf(q)<0;if(!v.row.hidden)count++;});listTitle.textContent=q?'전체 투수 / '+count+'명 (총 '+pitchers.length+'명)':'전체 투수 / '+pitchers.length+'명';empty.hidden=count>0;}
      search.addEventListener('input',filter);
      return;
    }
    var l = s === 'hurt' ? hurt.sort(function (a, b) { return (a.inj ? a.inj.d : 0) - (b.inj ? b.inj.d : 0); }) : all.filter(function (p) { return !p.isP; }).sort(function (a, b) { return a.lv - b.lv || byOvr(a, b); });
    if(s==='bat') {
      var work = box(c,'div','mg-roster-workspace'), depth=box(work,'div','mg-roster-depth'), allList=box(work,'div','mg-roster-list');
      if(w.phase==='season'||w.phase==='post'){var edit=box(depth,'details','mg-roster-edit');edit.open=!!V.sub.lineEdit;edit.addEventListener('toggle',function(){V.sub.lineEdit=edit.open;});add(edit,el('summary','실제 타순 및 선수 이동'));lineView(edit);}
      depthField(depth,depthBats(all));
      add(allList,el('h3','전체 야수 · '+l.length+'명'));
      c = allList;
    }
    if (!l.length) para(c, s==='hurt'?'다친 선수가 없어요.':'보유 야수가 없어요.');
    var g = box(c, 'div', 'mg-list mg-roster-players'); l.forEach(function (p) { prow(g, p); });
  };

  // ---- 감독모드 커뮤니티: 공개 경기 기록으로만 선수와 팀을 평가 ----
  var managerNews = globalThis.CareerCore && globalThis.CareerCore.news, communityCache = null;
  function communityNum(n) { return Number.isFinite(+n)?Math.max(0,Math.floor(+n)):0; }
  function communityText(t) {
    return String(t == null?'':t).replace(/[\uFFFD\u0000-\u0008\u000B\u000C\u000E-\u001F\u200B-\u200F\uFEFF]/g,'').replace(/\s*[·・•｜]\s*/g,', ').replace(/→/g,' / ').replace(/[‐‑‒–—―]/g,'-').replace(/ +,/g,',').trim();
  }
  function managerPublicPlayer(p) {
    var b=p.b||{},q=p.q||{},age=Number.isFinite(p.age)?p.age:null,band=age!==null&&age<=23?'young':age!==null&&age>=35?'vet':'prime',
      role=p.isP?(p.role==='SP'?'선발투수':p.role==='RP'?'구원투수':'투수'):(POSK[p.pos]||'야수'), games=communityNum((p.isP?q:b).g),pa=communityNum(b.pa),ab=communityNum(b.ab),outs=communityNum(q.outs),hr=communityNum(b.hr),so=communityNum(q.so),
      has=p.isP?(games>0||outs>0||communityNum(q.pc)>0):pa>0,
      sample=p.isP?outs>=(p.role==='SP'?60:30):pa>=60,
      avg=ab?rate(A.AVG(b)):null,ops=ab?rate(A.OPS(b)):null,era=outs?A.ERA(q).toFixed(2):null,
      line=p.isP?[games+'경기',ip(outs)+'이닝',era===null?'평균자책점 미산정':'평균자책점 '+era,communityNum(q.w)+'승 '+communityNum(q.l)+'패',so+'탈삼진',communityNum(q.hld)+'홀드',communityNum(q.sv)+'세이브'].join(', '):
        [games+'경기',pa+'타석',avg===null?'타율 미산정':'타율 '+avg,hr+'홈런',communityNum(b.rbi)+'타점',ops===null?'OPS 미산정':'OPS '+ops].join(', '),
      form=!has?'none':!sample?'few':p.isP?(+era<=3.2?'good':+era>=5.0?'poor':'mid'):(+ops>=.85?'good':+ops<.62?'poor':'mid');
    return {id:p.id,name:p.name,teamId:p.club,team:club[p.club].name,side:p.isP?'P':'B',foreign:A.isForeign(p),wrcPlus:Number.isFinite(b.wrcPlus)?b.wrcPlus:null,age:age,band:band,role:role,lv:p.lv,games:games,has:has,sample:sample,form:form,line:has?line:'아직 올해 1군 경기 기록 없음',measure:p.isP?(ip(outs)+'이닝'):(pa+'타석'),primary:p.isP?(era===null?'평균자책점 미산정':'평균자책점 '+era):(avg===null?'타율 미산정':'타율 '+avg),secondary:p.isP?so+'탈삼진':hr+'홈런'};
  }
  function managerNewsContext() {
    var roster=Object.values(w.players).filter(function(p){return p.club&&club[p.club];}),notices=[];
    // Public contract facts only. Internal medical and tactical details stay in the club inbox.
    (w.mail||[]).forEach(function(x){
      if(x.k!=='fa'||!x.fa)return;
      x.fa.forEach(function(f,i){var p=roster.find(function(q){return q.name===f.n&&q.club===f.c;});if(p)notices.push({id:'fa-'+x.id+'-'+i,category:'move',label:'FA 이적',title:f.n+' FA 계약',body:f.y+'년 계약',priority:155,playerId:p.id,playerName:p.name,teamIds:[f.c],source:'감독모드 FA 계약 기록'});});
    });
    (w.moves||[]).forEach(function(x,i){
      var hit=String(x.t||'').match(/^(외국인 계약|부상 대체 외국인): ([^ ]+) \(.+, ([^,]+), \$/);
      if(!hit||!club[hit[3]])return;
      var p=roster.find(function(q){return q.name===hit[2]&&q.club===hit[3]&&A.isForeign(q);});
      if(p)notices.push({id:'foreign-'+x.y+'-'+i,category:'move',label:p.foreignCategory==='asia'?'아시아쿼터 영입':'외국인 영입',title:p.name+' 계약',body:club[p.club].name,priority:150,playerId:p.id,playerName:p.name,teamIds:[p.club],source:'감독모드 외국인 계약 기록'});
    });
    // The shared feed generator must never receive internal ratings or potential.
    var projection=function(p){return {id:p.id,name:p.name,club:p.club,age:p.age,isP:!!p.isP,role:p.role,pos:p.pos,foreignCategory:p.foreignCategory};},facts=Object.create(null);
    roster.forEach(function(p){facts[p.id]=managerPublicPlayer(p);});
    var seasonStats=Object.values(facts).filter(function(p){return p.has;});
    var labels={avg:'타율',hr:'홈런',rbi:'타점',sb:'도루',era:'평균자책점',w:'다승',so:'탈삼진',sv:'세이브'};
    var leaders=Object.keys(labels).map(function(k){var a=A.leaders(w,k,1)[0],p=a&&w.players[a.id];return p&&club[p.club]?{key:k,name:p.name,team:club[p.club].name,label:labels[k],text:k==='avg'?rate(a.v):k==='era'?a.v.toFixed(2):String(a.v),ids:[p.id]}:null;}).filter(Boolean);
    var completed=w.clubs[w.me],count=communityNum(completed.w)+communityNum(completed.l)+communityNum(completed.d),stage=w.phase==='season'?(count?count+'경기 종료':'개막 전'):w.phase==='post'?'가을야구':w.phase==='review'?'정규시즌 종료':A.dateText(w);
    return {state:{player:{name:club[w.me].name,history:[{season:w.year,team:w.me}]},records:[]},seasonNo:w.year,year:w.year,cid:w.seed+'|manager|'+w.me,rng:create,latest:true,teamName:function(id){return club[id]&&club[id].name||'';},clubs:DATA.league.clubs,notices:notices,snapshot:{players:roster.filter(function(p){return p.lv===1;}).map(projection),prospects:roster.filter(function(p){return p.lv!==1;}).map(projection)},leaguePlayers:seasonStats,leaders:{items:leaders},liveTeamRows:A.table(w),follow:function(){return false;},playerFacts:facts,managerStage:w.year+'시즌 '+stage,results:(w.phase==='season'&&count>0||w.phase==='post'||w.phase==='review')?(w.res||[]).slice():[],managerDay:count,postRound:communityNum(w.pn)};
  }
  function managerAgeLine(f,formal) {
    if(f.band==='young')return formal?'아직 '+f.age+'세인 만큼 성적을 단정하기보다 실전 경험과 역할에 맞는 기회를 지켜볼 만하다.':f.age+'살인데 성적부터 재촉할 필요는 없지. 기회 주면서 경험 쌓게 하면 좋겠음';
    if(f.band==='vet')return formal?f.age+'세 베테랑에게는 추가적인 성장보다 체력 관리와 현재 기량의 유지가 관건이다.':f.age+'살이면 성장을 바랄 시기는 아니지. 체력 안배하면서 지금 기량을 유지해주는 게 중요함';
    return formal?'기록의 흐름과 현재 포지션 경쟁을 함께 살펴볼 필요가 있다.':'지금 기록이랑 그 자리 경쟁을 같이 봐야 할듯';
  }
  function managerFormLine(f,formal) {
    if(!f.has)return formal?'아직 올해 1군 성적이 없어 경기력 평가는 유보한다.':'올해 1군 기록 없는데 아직 경기력 판단 못하지';
    if(f.form==='few')return formal?f.measure+'의 기록으로 장기적인 실력을 단정하기는 이르다.':f.measure+'뿐인데 이걸로 시즌 평가하기엔 너무 이르지';
    if(f.band==='young')return formal?(f.form==='good'?'지금까지 좋은 기록을 냈지만 긴 시즌의 기복은 더 지켜봐야 한다.':'성적이 뜻대로 나오지 않더라도 경험 축적과 적응 과정이 중요하다.'):(f.form==='good'?'지금까지 잘하고 있네. 신인급 선수니까 길게 보자':'이 나이면 적응할 시간이 필요하지');
    if(f.band==='vet')return formal?(f.form==='good'?'현재 성적은 고무적이며 출전 간격과 체력 안배가 중요하다.':f.form==='poor'?'최근 기록의 개선 여부와 휴식 또는 역할 조정을 함께 살펴볼 만하다.':'지금 기록을 유지할 수 있도록 출전 시간을 조절할 필요가 있다.'):(f.form==='good'?'이 나이에 지금 성적이면 괜찮네. 너무 무리시키지만 말자':f.form==='poor'?'반등 가능한지 보되 휴식도 필요해 보임':'체력 안배해 주면서 이 정도만 유지해도 좋겠음');
    return formal?(f.form==='good'?'현재 기록은 좋은 편이어서 역할을 유지해 볼 만하다.':f.form==='poor'?'성적이 아쉬운 만큼 반등 여부와 대체 자원 경쟁이 관건이다.':'현재 기록은 남은 경기 추이를 비교할 필요가 있다.'):(f.form==='good'?'지금 페이스 좋네. 이 역할 계속 줘도 되지 않나':f.form==='poor'?'지금 기록은 좀 아쉽긴 함. 반등하는지 보자':'남은 경기까지 기록이 어떻게 바뀌나 봐야지');
  }
  function managerPlayerStory(x,f,talk) {
    var i=parseInt(String(x.id).split('-').pop(),10)||0,formal=x.board==='forum',tag=f.team.split(' ')[0],n=f.name,at=f.lv===1?'1군':'2군',ageTag=f.age===null?'':f.age+'세 ',isNotice=String(x.factKey||x.id).includes('notice-'),leader=x.templateType==='leader';
    // Official notices retain their proven transaction (no simulated quotes).
    // Other player stories are rebuilt from current season results, not ratings.
    if(!isNotice&&!leader){
      if(talk){
        var titles=f.has?(f.form==='few'?[n+' 아직 '+f.measure+' 기록이네',n+' '+f.primary+'인데 표본 좀 더 보자',n+' '+f.secondary+' 기록 어떻게 봄?']:[n+' '+f.primary+'인데 어떻게 봄?',n+' 지금 '+f.secondary+'까지 왔네',f.band==='young'?ageTag+n+' 올해 적응하는 거 어떰':f.band==='vet'?ageTag+n+' 체력 안배 어떻게 하는 게 좋을까':n+' 시즌 성적 보고 기용 생각해봤는데']):[n+' 아직 올해 1군 기록 없네',n+' '+at+' 명단에 있던데',f.band==='young'?ageTag+n+' 기회 좀 줘볼 만할까':f.band==='vet'?ageTag+n+' 지금 역할 어떻게 할까':n+' 시즌 기용 어떻게 봄?'];
        x.title=(x.board==='fan'?tag+') ':'')+titles[i%3]+(formal&&!/[?？]$/.test(titles[i%3])?'':'');
        if(formal){x.title=x.title.replace(/어떻게 봄\?$/,'어떻게 보시나요?').replace(/왔네$/,'기록했네요').replace(/기록이네$/,'기록이네요').replace(/없네$/,'없네요').replace(/적응하는 거 어떰$/,'적응 과정은 어떤가요?');}
        x.body=(f.has?f.line:at+' 등록, '+f.line)+'\n'+managerFormLine(f,formal);
      }else{
        x.title=leader?x.title:n+(f.has?(i%2?', '+f.primary+' 성적표':'의 시즌 '+(f.side==='P'?'투구':'타격')+' 성적'):(i%2?', '+at+' 명단의 '+f.role:n===f.name?'의 현재 등록 상황':'의 현재 등록 상황'));
        x.paras=[n+' 선수는 '+f.team+'의 '+ageTag+f.role+'로 현재 '+at+'에 있다. '+(f.has?'올해 정규시즌 기록은 '+f.line+'이다.':'올해 1군 경기 기록은 아직 없다.'),managerFormLine(f,true),managerAgeLine(f,true)];
      }
      x.section='리그'; x.evidence=(f.has?f.line:at+' 등록, '+f.line);x.source='감독모드 정규시즌 경기 기록 및 등록 명단'; x.templateType=f.has?(f.side==='P'?'statPitch':'statBat'):'registeredPlayer';
    }else if(leader&&f.has){
      if(talk)x.body=communityText(x.body)+'\n'+f.line;
      else x.paras=(x.paras||[]).concat([f.line+'이다.',managerAgeLine(f,true)]);
    }
    if(talk){
      // Keep image-only stickers and existing virtual authors; rewrite all
      // textual replies so age, role, performance and sample size agree.
      var counts=0,role=f.side==='P'?(formal?'선발과 구원은 표본 기준이 달라 이닝을 함께 봐야 합니다.':'투수는 이닝도 같이 봐야지'):(formal?'타석 수와 출루, 장타를 함께 비교할 필요가 있습니다.':'타율만 보지 말고 타석수랑 장타도 보자');
      var list=[managerAgeLine(f,formal),managerFormLine(f,formal),f.has?(formal?f.measure+'에서 '+f.primary+'를 기록했군요.':f.measure+'에 '+f.primary+'였구나'):(formal?'실제 출전 뒤 기록을 확인하겠습니다.':'실제 경기 나오면 기록 보자'),role, f.band==='vet'?(formal?'무리한 연속 출전보다 컨디션을 보고 기용했으면 합니다.':'연속 출전 너무 무리하지 않았으면'):f.band==='young'?(formal?'한두 경기 결과로 기회를 줄일 필요는 없다고 봅니다.':'한두 경기 못했다고 바로 빼지는 말자'):(formal?'기록 변화에 따라 기용을 판단할 만합니다.':'남은 경기에서 어떻게 되는지 보자')];
      x.comments=(x.comments||[]).map(function(c){
        if(c.sticker)return Object.assign({},c,{text:'',replyTo:null,reply:false});
        var ix=(i+counts++)%list.length;
        return Object.assign({},c,{text:list[ix],replyTo:null,reply:false,stance:'analysis',reaction:'topic'});
      }).filter(function(c,j,a){return !!c.sticker||c.text!==managerFormLine(f,formal)&&a.findIndex(function(q){return q.text===c.text;})===j;});
      if(!x.comments.some(function(c){return c.text;}))x.comments.unshift({id:x.id+'-record',author:formal?'야구한팬':'ㅇㅇ',text:managerAgeLine(f,formal),virtual:true});
    }
    return x;
  }
  function managerRecentStories(ctx,talk) {
    return managerNews.matchStories(Object.assign({},ctx,{matchTeam:club[w.me].name,matchResults:ctx.results.map(function(g,i){return {id:ctx.year+'-'+ctx.managerDay+'-'+ctx.postRound+'-'+g.a+'-'+g.h+'-'+i,homeId:g.h,awayId:g.a,home:club[g.h]&&club[g.h].name,away:club[g.a]&&club[g.a].name,hs:g.hs,as:g.as,date:ctx.managerStage};})}),talk);
  }

  function managerCleanStory(x) {
    ['title','body','sub','evidence','source','author','subject','date'].forEach(function(k){if(typeof x[k]==='string')x[k]=communityText(x[k]);});
    if(x.paras)x.paras=x.paras.map(communityText);
    if(x.comments)x.comments.forEach(function(c){c.text=c.sticker?'':communityText(c.text);c.author=communityText(c.author);});
    delete x.searchText; // metadata/search must reflect rewritten public text.
    return x;
  }
  function getManagerFeed(talk) {
    // Cache only identical public season state; updates survive reload, roster moves,
    // same-day changes, and subsequent games without exposing any hidden attribute.
    var k=[w.seed,w.me,w.year,w.day,w.phase,w.pn,w.nid,JSON.stringify(w.moves||[]),JSON.stringify(w.res||[]),JSON.stringify(Object.values(w.clubs).map(function(c){return [c.id,c.w,c.l,c.d,c.rs,c.ra,c.form];})),JSON.stringify(Object.values(w.players).map(function(p){return [p.id,p.name,p.club,p.age,p.lv,p.pos,p.role,p.b,p.q];}))].join('|');
    if(!communityCache||communityCache.key!==k)communityCache={key:k,ctx:managerNewsContext()};
    var tile=talk?'talk':'article';
    if(!communityCache[tile]){
      var ctx=communityCache.ctx,facts=ctx.playerFacts,feed=managerNews.managerFeed(ctx,talk);
      feed=feed.filter(function(x){var f=x.ids&&facts[x.ids[0]],roster=['hitter','pitcher','prospect'].includes(x.templateType);return !roster||!f||!f.has;}).map(function(x){
        var f=x.ids&&facts[x.ids[0]],playerTopic=['hitter','pitcher','prospect','statBat','statPitch','leader'].includes(x.templateType),notice=String(x.factKey||x.id).includes('notice-');
        if(f&&(playerTopic||notice)&&!(talk&&x.fanVoice))managerPlayerStory(x,f,talk);if(!notice)x.date=ctx.managerStage;
        return managerCleanStory(x);
      });
      // The existing forum register remains, but current form/standings now
      // precede static roster speculation whenever games have been completed.
      var fresh=feed.filter(function(x){return ['statBat','statPitch','leader','standings'].includes(x.templateType);}),seen=new Set(),top=[];
      if(ctx.managerDay>0){
        var own=fresh.filter(function(x){return x.teamIds&&x.teamIds.includes(w.me);}),others=fresh.filter(function(x){return !x.teamIds||!x.teamIds.includes(w.me);}),mix=[];
        for(var i=0;i<Math.max(own.length,others.length)&&mix.length<100;i++){if(own[i])mix.push(own[i]);if(others[i])mix.push(others[i]);}
        mix.forEach(function(x){var id=(x.ids&&x.ids[0])||x.subject;if(top.length<16&&!seen.has(id)){top.push(x);seen.add(id);}});
      }
      var ids=new Set(top.map(function(x){return x.id;}));
      var recent=managerRecentStories(ctx,talk).map(managerCleanStory), rest=top.concat(feed.filter(function(x){return !ids.has(x.id);}));
      if(talk){var interleaved=[];while(recent.length||rest.length){if(recent.length)interleaved.push(recent.shift());interleaved.push.apply(interleaved,rest.splice(0,5));}communityCache[tile]=interleaved;}else communityCache[tile]=recent.concat(rest);
    }
    return communityCache[tile];
  }
  function managerMail(parent) {
    var n2 = card(parent, '구단 소식'); if (!w.mail.length) para(n2, '아직 소식이 없어요.'); w.mail.slice(0, V.sub.mail ? 40 : 6).forEach(function (x) { var d = box(n2, 'div', 'mg-mail'); add(d, el('b', x.t)); add(d, el('span', x.y + ' ' + x.d, 'muted small')); para(d, x.b); if (x.a && x.b2) para(d, cname(x.a) + ' ↔ ' + cname(x.b2), 'muted small'); if (x.fa) para(d, x.fa.map(function (f) { return f.n + ' → ' + cname(f.c) + ' ' + f.y + '년 연 ' + eok(f.s); }).join(' / '), 'muted small'); if (x.p && w.players[x.p] && w.players[x.p].club === w.me) btn(d, '선수 보기', 'mail:' + x.id, function () { playerSheet(x.p); }, 'mg-link'); });
    if (w.mail.length > 6) btn(n2, V.sub.mail ? '접기' : '소식 더 보기', 'mail', function () { V.sub.mail = !V.sub.mail; render(); }, 'mg-link');
  }
  function showReaction(parent,c) {
    var stickers=page.SignatureReactionStickers;
    if(c.sticker&&stickers&&stickers.has(c.sticker)){var img=add(parent,el('img',null,'mg-comment-sticker'));img.src=stickers.src(c.sticker);img.alt=stickers.describe(c.sticker);img.width=96;img.height=96;img.loading='lazy';}
    else if(c.text)para(parent,c.text,'mg-community-body');
  }
  function openCommunityStory(x,talk) {
    openSheet(x.title,function(d){
      para(d,talk?x.boardName+' / '+x.author+' / '+x.date:x.section+' / '+x.date,'muted small');
      if(talk){para(d,x.body,'mg-community-body');add(d,el('h3','댓글 '+x.comments.length));x.comments.forEach(function(c){var row=box(d,'div','mg-comment'+(c.replyTo?' reply':''));add(row,el('b',c.author,'muted small'));showReaction(row,c);});}
      else (x.paras||[]).forEach(function(t){para(d,t,'mg-community-body');});
      para(d,'게임 기록 기반 가상 콘텐츠','muted small');
    });
  }
  VIEW.community = function () {
    var c=card(main,'커뮤니티'),f=V.sub.community||(V.sub.community={mode:'talk',query:'',board:'all',team:'all',count:20});
    chips(c,'com-mode',[['talk','게시판'],['article','기사'],['mail','구단 소식']],f.mode,function(v){f.mode=v;f.count=20;});
    if(f.mode==='mail'){managerMail(c);return;}
    var opts=[['all','전체 구단']].concat(DATA.league.clubs.map(function(q){return [q.id,q.name];}));
    var toolbar=box(c,'div','mg-row mg-community-filter');
    select(toolbar,'com-team','구단',opts,f.team,function(v){f.team=v;f.count=20;render();});
    if(f.mode==='talk')select(toolbar,'com-board','게시판',[['all','전체 게시판']].concat(Object.keys(managerNews.BOARDS).map(function(k){return [k,managerNews.BOARDS[k]];})),f.board,function(v){f.board=v;f.count=20;render();});
    var sr=box(c,'form','mg-row'),inp=add(sr,el('input',null,'mg-select mg-community-search'));inp.type='search';inp.placeholder='선수, 구단, 검색어';inp.value=f.query;inp.setAttribute('aria-label','커뮤니티 검색');
    var find=btn(sr,'검색','com-search',function(){f.query=inp.value;f.count=20;render();},'btn gray');sr.addEventListener('submit',function(e){e.preventDefault();find.click();});
    var talk=f.mode==='talk',items=managerNews.search(getManagerFeed(talk),f.query).filter(function(x){return (f.team==='all'||x.teamIds.includes(f.team))&&(!talk||f.board==='all'||x.board===f.board);});
    para(c,items.length+'건 / 게임 속 가상 '+(talk?'게시글':'기사'),'muted small');
    items.slice(0,f.count).forEach(function(x){var b=btn(c,'','com-story:'+x.id,function(){openCommunityStory(x,talk);},'mg-community-post');add(b,el('span',talk?x.boardName+' / '+x.author+' / '+x.date:x.section+' / '+x.date,'muted small'));add(b,el('strong',x.title));if(talk){add(b,el('span',x.body,'mg-post-preview'));add(b,el('span','댓글 '+x.comments.length+'   조회 '+x.views,'muted small'));}else if(x.paras&&x.paras[0])add(b,el('span',x.paras[0],'mg-post-preview'));});
    if(!items.length)para(c,'검색 결과가 없습니다.');
    if(items.length>f.count)btn(c,'더 보기','com-more',function(){f.count+=20;render();},'btn gray mg-wide');
  };

  // ---- 전술 ----
  function swapAt(l, i, j) { var t = l[i]; l[i] = l[j]; l[j] = t; }
  function swapMoveLine(line,arms,a,b){
    var ia=Number(a),ib=Number(b),ab=Number.isInteger(ia),bb=Number.isInteger(ib),draft=line.map(function(x){return {id:x.id,pos:x.pos};});
    if(!ab&&!bb)return {error:'선발과 후보를 한 명씩 선택하세요.'};
    if(ab&&bb){if(!draft[ia]||!draft[ib])return {error:'타순이 바뀌었어요.'};swapAt(draft,ia,ib);return {line:draft};}
    var i=ab?ia:ib,id=String(ab?b:a).slice(6);
    if(!draft[i]||!arms.some(function(p){return p.id===id&&!p.isP&&!p.inj&&p.lv===1&&!p.foreignReturnDay;})||draft.some(function(q){return q.id===id;}))return {error:'출전 가능한 1군 후보를 선택하세요.'};
    draft[i].id=id;return {line:draft};
  }
  function swapMoveStaff(k,arms,a,b){
    var role={};k.rot.forEach(function(id,i){role['rot:'+i]=id;});role.cl=k.cl;role['su:0']=k.su[0];role['su:1']=k.su[1];
    var ar=Object.hasOwn(role,a),br=Object.hasOwn(role,b);if(!ar&&!br)return {error:'보직과 후보를 한 명씩 선택하세요.'};
    var av=ar?role[a]:a.slice(6),bv=br?role[b]:b.slice(6),good=function(id){return !id||arms.some(function(p){return p.id===id&&p.isP&&!p.inj&&p.lv===1&&!p.foreignReturnDay;});};
    if(!good(av)||!good(bv))return {error:'등판 가능한 1군 투수만 교환할 수 있어요.'};
    if(ar)role[a]=bv;if(br)role[b]=av;
    return {rot:k.rot.map(function(_,i){return role['rot:'+i];}).filter(Boolean),cl:role.cl||null,su:[role['su:0'],role['su:1']].filter(Boolean)};
  }
  // Every compatible slot uses the same white treatment, whether original
  // or trained. DH is legal for any batter; pitchers are kept out of this solver.
  function positionFits(p,pos){return !!p&&!p.isP&&(pos==='DH'||A.P.familiar(p,pos));}
  function markPositionFit(el,ok){el.setAttribute('data-position-fit',ok?'yes':'no');el.style.setProperty('color',ok?'#ffffff':'#ff7479','important');}
  function positionOptions(p){return A.P.POS.map(function(pos){return [pos,POSK[pos],positionFits(p,pos)];});}
  // Deterministic exact assignment by bitmask. Pin the user's chosen player
  // first, then minimize incompatible assignments, then changed positions.
  // Keep batting order (and every player identity) intact even if a three-way
  // or longer permutation is necessary; unfamiliar fielding still uses the
  // existing runtime penalty, never gets granted proficiency here.
  function autoFieldPositions(line,slot,pos,players,locks){
    if(!Array.isArray(line)||!line[slot]||!A.P.POS.includes(pos)||line.length>A.P.POS.length)return null;
    var positions=line.map(function(x){return x.pos;}),old=positions[slot];
    if(new Set(positions).size!==positions.length||new Set(line.map(function(x){return x.id;})).size!==line.length||positions.some(function(q){return !A.P.POS.includes(q);}))return null;
    if(!positions.includes(pos))positions[slot]=pos; // incomplete roster: no new duplicate/slot loss
    var target=positions.indexOf(pos),n=line.length,full=(1<<n)-1,dp=Array(1<<n);dp[0]={cost:0,picks:[]};
    var pinned=Object.assign({},locks||{}),id=line[slot].id;
    Object.keys(pinned).forEach(function(k){if(k===id||pinned[k]===pos||!positions.includes(pinned[k]))delete pinned[k];});pinned[id]=pos;
    for(var i=0;i<n;i++){
      var next=Array(1<<n),x=line[i],p=players[x.id],want=pinned[x.id];
      if(!p||p.isP)return null;
      for(var mask=0;mask<=full;mask++){var cur=dp[mask];if(!cur)continue;for(var j=0;j<n;j++){
        if(mask&(1<<j))continue;var q=positions[j];if(want&&want!==q)continue;
        var score=cur.cost+(positionFits(p,q)?0:100)+(q===x.pos?0:1),k=mask|(1<<j);
        if(!next[k]||score<next[k].cost)next[k]={cost:score,picks:cur.picks.concat(q)};
      }}dp=next;
    }
    if(!dp[full])return null;
    return line.map(function(x,i){return Object.assign({},x,{pos:dp[full].picks[i]});});
  }
  function swapMoveDefense(line,a,b,players,locks){
    if(a==='P'||b==='P')return '투수는 불펜에서 교체하세요.';
    var i=line.findIndex(function(x){return x.pos===a;}),j=line.findIndex(function(x){return x.pos===b;});if(i<0||j<0)return '수비 자리를 다시 선택하세요.';
    var placed=autoFieldPositions(line,i,b,players,locks);if(!placed)return '수비 자리를 배정할 수 없어요.';
    placed.forEach(function(x,k){line[k].pos=x.pos;});return '';
  }
  // Only dedicated move controls start a move. Ordinary names retain profile
  // access, and swiping the rest of a row scrolls naturally on touch screens.
  function moveGroup(parent,label,commit) {
    var source=null, drag=null, frame=0, suppress=false, entries=[], status=para(parent,'선수 이동 버튼을 두 번 누르거나 길게 끌어 교환하세요.','mg-move-status muted small');
    status.setAttribute('role','status');
    function refresh(){entries.forEach(function(e){var on=source===e.key;e.handle.setAttribute('aria-pressed',on?'true':'false');e.row.classList.toggle('mg-move-selected',on);});var found=entries.find(function(e){return e.key===source;});status.textContent=found?found.name+' 선택 / 다른 이동 버튼을 누르세요.':'선수 이동 버튼을 두 번 누르거나 길게 끌어 교환하세요.';}
    function select(key){if(source===null){source=key;refresh();return;}var from=source;source=null;refresh();if(from!==key){var error=commit(from,key);if(error)status.textContent=error;}}
    function at(x,y){return entries.find(function(e){var r=e.row.getBoundingClientRect();return e.row.isConnected&&r.width>0&&r.height>0&&x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom;});}
    function scrollAt(x,y){var root=parent.getRootNode(),el=root.elementFromPoint?root.elementFromPoint(x,y):null;for(var node=el;node&&node!==root;node=node.parentElement){if(node.scrollHeight>node.clientHeight+2&&/auto|scroll/.test(getComputedStyle(node).overflowY))return node;}return host;}
    function tick(){if(!drag||!drag.moving)return;if(!parent.isConnected){stop();return;}var scroll=scrollAt(drag.x,drag.y);if(scroll){var r=scroll.getBoundingClientRect(),v=drag.y<r.top+55?-12:drag.y>r.bottom-55?12:0;if(v)scroll.scrollTop+=v;}frame=requestAnimationFrame(tick);}
    function stop(){if(frame)cancelAnimationFrame(frame);frame=0;entries.forEach(function(e){e.row.classList.remove('mg-move-target');});drag=null;}
    return function addMove(row,key,name,container){var b=btn(container||row,'⇄','move:'+label+':'+key,function(){if(!suppress&&row.isConnected)select(key);},'mg-move-handle');b.setAttribute('aria-label',name+' 이동');b.title=name+' 이동';b.setAttribute('aria-pressed','false');entries.push({key:key,name:name,row:row,handle:b});
      b.addEventListener('keydown',function(e){if(e.key==='Escape'){source=null;refresh();e.stopPropagation();}});
      b.addEventListener('pointerdown',function(e){if(e.button!==0||locked)return;drag={key:key,pointer:e.pointerId,x:e.clientX,y:e.clientY,x0:e.clientX,y0:e.clientY,moving:false};try{b.setPointerCapture(e.pointerId);}catch(_){}});
      b.addEventListener('pointermove',function(e){if(!drag||drag.pointer!==e.pointerId)return;drag.x=e.clientX;drag.y=e.clientY;if(!drag.moving&&Math.hypot(drag.x-drag.x0,drag.y-drag.y0)>7){drag.moving=true;source=key;refresh();frame=requestAnimationFrame(tick);}if(drag.moving){var target=at(drag.x,drag.y);entries.forEach(function(x){x.row.classList.toggle('mg-move-target',!!target&&x.key===target.key&&x.key!==key);});}});
      b.addEventListener('pointerup',function(e){if(!drag||drag.pointer!==e.pointerId)return;var moving=drag.moving,target=at(e.clientX,e.clientY);stop();if(moving){suppress=true;setTimeout(function(){suppress=false;},0);if(target&&target.key!==key)select(target.key);else{source=null;refresh();}}});
      b.addEventListener('pointercancel',function(){stop();source=null;refresh();});
      return b;
    };
  }
  function tacticalPanel(parent) {
    if (w.phase === 'draft' || w.phase === 'market') { var x = card(parent, '전술'); para(x, '시즌 개막 후 타순과 투수진을 설정할 수 있어요.'); return; }
    var s = V.sub.tactic || 'line', c = card(parent, '전술'); chips(c, 'tac', [['line', '타순'], ['staff', '투수진']], s, function (v) { V.sub.tactic = v; }); if (s === 'line') lineView(c); else staffView(c);
  }
  VIEW.tactic = function () { tacticalPanel(main); };

  function lineView(c) {
    var k = w.clubs[w.me], line = A.lineFor(w, w.me).map(function (x) { return { id: x.id, pos: x.pos }; });
    toggle(c, 'autol', '타순과 휴식을 매 경기 코치에게 맡기기', w.auto.line, function (v) { act(function () { k.line = line; w.auto.line = v; }); });
    para(c, w.auto.line ? '코치가 수비 포지션과 피로도를 함께 고려해 짠 다음 경기 타순입니다. 직접 수정하면 수동 타순으로 전환됩니다.' : '직접 지정한 타순입니다. 출전할 수 없는 선수의 자리만 코치가 채웁니다.', 'muted small');
    function put(fn) { act(function () { fn(); k.line = line; w.auto.line = false; }); }
    var moving=moveGroup(c,'line',function(a,b){var r=swapMoveLine(line,A.bats(w,w.me),a,b);if(r.error)return r.error;var slot=r.line.findIndex(function(x){return !line.some(function(y){return y.id===x.id;});});if(slot>=0){var assigned=autoFieldPositions(r.line,slot,r.line[slot].pos,w.players);if(!assigned)return '수비 자리를 배정할 수 없어요.';r.line=assigned;}put(function(){line=r.line;});});
    var o = box(c, 'ol', 'mg-order'); line.forEach(function (x, i) {
      var p = w.players[x.id], r = box(o, 'li'), mis = A.P.misfit(T, p, x.pos), st = status(p); add(r, el('span', i + 1, 'mg-no'));
      select(r, 'pos:' + i, (i + 1) + '번 수비 자리', positionOptions(p), x.pos, function (q) { var assigned=autoFieldPositions(line,i,q,w.players);if(!assigned){V.msg='수비 자리를 배정할 수 없어요.';render();return;}put(function(){line=assigned;}); });
      var b = btn(r, '', 'who:' + i, function () { playerSheet(p.id); }, 'mg-who'); var change=btn(r,'교체','choose-who:'+i,function () { pickSheet((i + 1) + '번 ' + POSK[x.pos] + ' 고르기', A.bats(w, w.me).sort(function (a, b) { return A.S.slotScore(T, b, x.pos) - A.S.slotScore(T, a, x.pos); }), function (id) { put(function () { var draft=line.map(function(y){return Object.assign({},y);}),j=draft.findIndex(function(y){return y.id===id;});if(j>=0)draft[j].id=x.id;draft[i].id=id;line=autoFieldPositions(draft,i,x.pos,w.players)||draft; }); }, function (q) { var f = A.P.misfit(T, q, x.pos); return status(q)[0]+' / '+positionText(q,false)+(line.some(function(y){return y.id===q.id;})?' / 선발 출전':''); },function(q){return positionFits(q,x.pos);}); }, 'btn mg-small gray mg-move-replace'); add(b, el('b', p.name)); add(b, el('span', '종합 ' + displayOvr(p) + ' · ' + (mis > 1 ? (mis > 2.5 ? '낯선 자리' : '서툰 자리') + ' · ' : '') + st[0], 'small ' + (mis > 1 ? 'mid' : st[1])));
      moving(r,String(i),p.name);
    });
    add(c,el('h3','출전 후보'));var reserves=box(c,'div','mg-move-reserves');A.bats(w,w.me).filter(function(p){return !line.some(function(x){return x.id===p.id;});}).sort(byOvr).forEach(function(p){var rr=box(reserves,'div','mg-slot'),b=btn(rr,p.name,'reserve-profile:'+p.id,function(){playerSheet(p.id);},'mg-who');add(b,el('small',positionText(p,false)+' / 종합 '+displayOvr(p)));moving(rr,'bench:'+p.id,p.name);});
    btn(c, '코치 추천으로 채우기', 'reco', function () { act(function () { k.line = A.autoLine(w, w.me); w.auto.line = false; return '코치 추천 타순으로 채웠어요'; }); }, 'btn primary mg-main');
  }
  function staffView(c) {
    var k = w.clubs[w.me]; A.fixStaff(w, w.me); var next = A.starter(w, w.me), arms = A.arms(w, w.me);
    para(c, '선발은 순서대로 나가요. 회복이 덜 된 투수의 차례는 다음 투수가 대신해요.', 'muted small'); add(c, el('h3', '선발 로테이션'));
    function choose(title, cur, put) { pickSheet(title, arms.slice().sort(byOvr), function (id) { act(function () { put(id); A.fixStaff(w, w.me); }); }, function (q) { return k.rot.indexOf(q.id) >= 0 ? '선발 ' + (k.rot.indexOf(q.id) + 1) + '번' : q.id === k.cl ? '마무리' : k.su.indexOf(q.id) >= 0 ? '필승조' : '불펜'; }); }
    function free(id) { k.rot = k.rot.filter(function (x) { return x !== id; }); k.su = k.su.filter(function (x) { return x !== id; }); if (k.cl === id) k.cl = null; }
    var moving=moveGroup(c,'staff',function(a,b){var r=swapMoveStaff(k,A.arms(w,w.me),a,b);if(r.error)return r.error;act(function(){k.rot=r.rot;k.cl=r.cl;k.su=r.su;A.fixStaff(w,w.me);});});
    var o = box(c, 'ol', 'mg-order'); k.rot.forEach(function (id, i) {
      var p = w.players[id], r = box(o, 'li'), st = status(p); add(r, el('span', i + 1, 'mg-no'));
      var b = btn(r, '', 'rot:' + i, function () { playerSheet(id); }, 'mg-who'); btn(r,'교체','choose-rot:'+i,function () { choose('선발 ' + (i + 1) + '번 고르기', id, function (n) { var j = k.rot.indexOf(n); if (j >= 0) swapAt(k.rot, i, j); else { free(n); k.rot[i] = n; } }); }, 'btn mg-small gray mg-move-replace'); add(b, el('b', p.name)); add(b, el('span', '종합 ' + displayOvr(p) + ' · 피로 ' + Math.round(p.fat) + ' · ' + st[0], 'small ' + st[1]));
      if (next === id) add(r, el('i', '다음 선발', 'mg-tag on')); else btn(r, '다음에 내기', 'next:' + i, function () { act(function () { k.next = id; return p.name + ' 선수를 다음 경기 선발로 정했어요'; }); }, 'btn mg-small gray');
      moving(r,'rot:'+i,p.name);
    });
    if (k.rot.indexOf(next) < 0) para(c, '다음 경기는 ' + name(next) + ' 선수가 임시 선발로 나가요.', 'warn');
    add(c, el('h3', '불펜')); [['마무리', k.cl, function (n) { var i = k.rot.indexOf(n), old = k.cl; free(n); if (i >= 0 && old) k.rot.splice(i, 0, old); k.cl = n; }], ['필승조 1', k.su[0], function (n) { var o2 = k.su[1]; free(n); k.su = [n].concat(o2 && o2 !== n ? [o2] : []); }], ['필승조 2', k.su[1], function (n) { var o1 = k.su[0]; free(n); k.su = (o1 && o1 !== n ? [o1] : []).concat([n]); }]].forEach(function (x, i) { var r = box(c, 'div', 'mg-slot'), p = w.players[x[1]]; add(r, el('span', x[0], 'mg-role')); var b = btn(r, '', 'pen:' + i, function () { if(p)playerSheet(p.id);else choose(x[0]+' 고르기',x[1],x[2]); }, 'mg-who'); btn(r,'교체','choose-pen:'+i,function(){choose(x[0]+' 고르기',x[1],x[2]);},'btn mg-small gray mg-move-replace');add(b, el('b', p ? p.name : '비어 있음')); if (p) add(b, el('span', '종합 ' + displayOvr(p) + ' · ' + status(p)[0], 'small ' + status(p)[1]));moving(r,i===0?'cl':'su:'+(i-1),p?p.name:x[0]); });
    add(c,el('h3','나머지 불펜'));var rest=arms.filter(function(p){return !k.rot.includes(p.id)&&p.id!==k.cl&&!k.su.includes(p.id);});if(!rest.length)para(c,'없음','muted small');rest.sort(byOvr).forEach(function(p){var r=box(c,'div','mg-slot'),b=btn(r,p.name,'reserve-pit:'+p.id,function(){playerSheet(p.id);},'mg-who');add(b,el('small','피로 '+Math.round(p.fat)+'% / 종합 '+displayOvr(p)));moving(r,'bench:'+p.id,p.name);});
    btn(c, '코치 추천으로 채우기', 'reco', function () { act(function () { A.staff(w, w.me); A.fixStaff(w, w.me); return '코치 추천 투수진으로 채웠어요'; }); }, 'btn primary mg-main');
  }

  // ---- 이적시장 ----
  var GROUPS = [['', '모든 자리'], ['SP', '선발'], ['RP', '불펜'], ['C', '포수'], ['IF', '내야수'], ['OF', '외야수']];
  VIEW.market = function () {
    if (w.phase === 'draft') { para(card(main, '이적시장'), '신인 지명이 끝나면 이적시장이 열려요.'); return; }
    var s = V.sub.market || (w.phase === 'market' ? 'fa' : 'trade'), c = card(main, '이적시장'), info=A.capInfo(w,w.me);
    var capBox=box(c,'div','mg-cap-summary'); add(capBox,el('span','국내 연봉 상위 '+info.count+'/40인','muted small'));add(capBox,el('b',eok(info.total)+' / '+eok(info.budget)));meter(capBox,'상한 사용',info.total,info.budget,'hi').lastChild.textContent=Math.round(info.total/Math.max(1,info.budget)*100)+'%';para(capBox,'여유 '+eok(info.room)+(A.reserved(w)?' · 제안 반영 '+eok(info.projected):'')+' · 보유 '+A.list(w,w.me).length+'/'+T.roster.max+'명','small');btn(capBox,'상한 산정 내역','cap-ledger',function(){capSheet();},'btn gray mg-small');
    chips(c, 'mk', [['fa', w.phase === 'market' && w.fa.d < T.fa.days ? 'FA' : '미계약'], ['foreign','외국인 계약'], ['trade', '트레이드'], ['offer', '제안함 ' + w.offers.length], ['log', '이적 기록']], s, function (v) { V.sub.market = v; }); ({ fa: faView, foreign: foreignView, trade: tradeView, offer: offerView, log: logView })[s](c);
  };
  function usd(v) { return '$'+Math.round(v||0).toLocaleString('en-US'); }
  function marketRefreshSetting(c) {
    toggle(c,'foreign-refresh-limit','이적시장 새로고침 제한 5회',w.foreignRefreshLimit===true,function(v){if(locked||!owner()){lock();return;}act(function(){A.setForeignRefreshLimit(w,v);});showCounts();});
    para(c,'일반 외국인과 아시아쿼터는 각 5회입니다. 다음 스토브리그에 초기화되며, 끄면 횟수 제한 없이 볼 수 있어요. 기존 조회 횟수는 유지합니다.','muted small');
    var counts=para(c,'','muted small');
    function showCounts(){var a=A.foreignRefreshInfo(w,w.me,'ordinary'),b=A.foreignRefreshInfo(w,w.me,'asia');counts.textContent='일반 '+a.used+'회 사용'+(a.limited?' (남은 '+a.remaining+'회)':'')+' / 아시아 '+b.used+'회 사용'+(b.limited?' (남은 '+b.remaining+'회)':'');}
    showCounts();
  }
  function foreignView(c) {
    var q=A.foreignQuota(w,w.me), all=A.list(w,w.me).filter(A.isForeign), can=['market','season'].indexOf(w.phase)>=0;
    add(c,el('h3','외국인 계약 현황'));
    para(c,'일반 '+q.ordinary+'/3명 (투수 '+q.pitchers+' / 타자 '+q.batters+')  |  아시아쿼터 '+q.asia+'/1명');
    meter(c,'일반 계약 총액',q.used,q.cap,'hi').lastChild.textContent=usd(q.used);para(c,'일반 한도 '+usd(q.cap)+' · 아시아 '+usd(q.asiaUSD)+' (별도)','muted small');
    if(w.phase==='season')para(c,'시즌 교체 일반 '+q.ordinaryChanges+'/2회 · 아시아 '+q.asiaChanges+'/1회 · 임시 대체 '+q.temporary+'명','muted small');
    if(!all.length)para(c,'계약 선수가 없어요.');
    all.forEach(function(p){
      var r=box(c,'div','mg-prow'),info=box(r,'div','mg-info'),actions=box(r,'div','mg-chips');
      btn(info,p.name,'foreign-profile:'+p.id,function(){playerSheet(p.id);},'mg-link');
      add(info,el('span',(p.foreignCategory==='asia'?'아시아쿼터':'일반')+' · '+brief(p)+' · '+usd(p.foreignUSD)+(p.foreignTempFor?' / 부상 대체':p.foreignReturnDay?' / 재활':p.yr===0?' / 계약만료':' / 계약완료'),'muted small'));
      if(w.phase==='market'&&!p.foreignTempFor&&p.yr===0)btn(actions,'재계약','renew:'+p.id,function(){foreignContractSheet(p,true);},'btn mg-small gold');
      if(can&&!p.foreignTempFor&&!p.foreignReturnDay)btn(actions,'계약 해지','foreign-cut:'+p.id,function(){openSheet(p.name+' 계약 해지',function(b){para(b,'선수 등록을 해제합니다. 시즌 중 기존 계약 지급액은 일반 외국인 총액에 남아요.');btn(b,'계약 해지 확인','confirm-foreign-cut',function(){closeSheet();act(function(){return A.foreignCut(w,w.me,p.id)||p.name+' 계약 해지';});},'btn danger');});},'btn mg-small gray');
    });
    if(!can)return;
    add(c,el('h3','신규 영입 후보'));
    para(c,'신규 일반 100만 달러, 아시아 20만 달러 한도. 아시아는 해당/직전 연도 아시아 리그 경력. 시즌 중 월 한도 및 교체 횟수를 적용합니다.','muted small');
    if(w.phase==='market')btn(c,'외국인 협상 코치에게 맡기기','foreign-auto',function(){act(function(){var a=A.foreignCoach(w,w.me,globalThis.CareerCore.rng.createRng(w.seed+'|ui-foreign|'+w.year+'|'+w.fa.d));return a.length?'외국인 영입: '+a.join(', '):'외국인 계약을 정리했어요';});},'btn gray mg-wide');
    var kind=V.sub.foreignKind||'ordinary';chips(c,'fk',[['ordinary','일반 외국인'],['asia','아시아쿼터']],kind,function(v){V.sub.foreignKind=v;});
    var g=box(c,'div','mg-list');A.foreignCandidates(w,w.me).filter(function(p){return p.foreignCategory===kind;}).sort(byOvr).forEach(function(p){prow(g,p,p.fullName+' · '+(p.asiaLeague||p.foreignNation)+' · 희망 '+usd(p.foreignUSD),'foreign-sign:'+p.id,function(){foreignContractSheet(p,false);});});
    var refresh=A.foreignRefreshInfo(w,w.me,kind);
    para(c,refresh.limited?'새로고침 '+refresh.used+'회 사용 · 남은 횟수 '+refresh.remaining+'/'+refresh.max:'새로고침 '+refresh.used+'회 사용 · 제한 없음','muted small');
    btn(c,'후보군 다시 보기'+(refresh.limited?' ('+refresh.remaining+'/'+refresh.max+')':''),'foreign-refresh',function(){act(function(){return A.foreignRefresh(w,w.me,kind)||'새 후보군을 확인해요';});},'btn gray mg-wide').disabled=!refresh.allowed;
  }
  function foreignContractSheet(p,renew) {
    openSheet(p.name+(renew?' 재계약':' 신규 계약'),function(b){
      if(p.fullName)para(b,p.fullName+' / '+(p.foreignNation||'')+(p.asiaLeague?' / '+p.asiaLeague:''));
      if(globalThis.ManagerPlayerProfile)globalThis.ManagerPlayerProfile.render(b,{player:p,scoutLevel:scoutLevel(p),teamComparable:!!p.club,team:p.club?A.list(w,p.club):[],current:A.ovr(p),potential:p.pot,ovr:A.ovr,displayRating:displayRating,firstShare:DATA.engine.pitches.firstShare,teamName:p.club&&club[p.club]?club[p.club].name:'가상 영입 후보',doc:doc});else abil(b,p);var val=renew?Math.round(Math.min(p.foreignCategory==='asia'?200000+100000*(p.foreignYears||1):5000000,p.foreignUSD*1.05)/10000)*10000:p.foreignUSD,target='',temp=false;
      if(!renew){
        var own=A.list(w,w.me).filter(function(x){return A.isForeign(x)&&x.foreignCategory===p.foreignCategory&&!x.foreignTempFor&&!x.foreignReturnDay;});
        select(b,'foreign-replace','교체 선수',[['','빈 자리 계약']].concat(own.map(function(x){return [x.id,x.name+' 교체'];})),target,function(v){target=v;refresh();});
        if(w.phase==='season'&&p.foreignCategory==='ordinary')toggle(b,'foreign-temp','6주 이상 부상자 임시 대체',temp,function(v){temp=v;refresh();});
      }
      var field=doc.createElement('input');field.type='number';field.min='10000';field.step='10000';field.value=String(val);field.className='mg-select';field.setAttribute('aria-label','계약 총액 USD');field.setAttribute('data-act','foreign-usd');add(b,field);
      var capLine=para(b,'','muted small'),err=para(b,'','warn');err.setAttribute('role','alert');
      function refresh(){var months=Math.max(1,Math.ceil((T.season.games-w.day)/14)),max=renew?(p.foreignCategory==='asia'?200000+100000*(p.foreignYears||1):5000000):w.phase==='season'?(p.foreignCategory==='asia'?20000:100000)*months:p.foreignCategory==='asia'?200000:1000000;field.max=String(max);capLine.textContent='총액 상한 '+usd(max)+' · 연봉/계약금/이적료/옵션 포함';}
      refresh();
      btn(b,renew?'재계약 확정':'계약 확정','foreign-confirm',function(){var n=Number(field.value),why=renew?A.foreignRenew(w,w.me,p.id,n):A.foreignSign(w,w.me,p.id,n,target||null,temp);if(why){err.textContent=why;return;}closeSheet();act(function(){return p.name+' 계약 완료';});},'btn primary mg-main');
    });
  }
  function logView(c) { var k=w.clubs[w.me];para(c,'시즌 이적 보상·양도금 지출 '+won(k.marketPaid||0)+' / 수입 '+won(k.marketReceived||0)+' / 이적예산 잔액 '+won(A.marketFunds(w,w.me)),'muted small'); if (!w.moves.length) para(c, '아직 이적 기록이 없어요.'); w.moves.forEach(function (x) { para(c, x.y + ' ' + x.d + ' · ' + x.t, 'mg-line'); }); }
  function capSheet(){
    var info=A.capInfo(w,w.me);openSheet('국내 연봉 상한',function(b){
      para(b,'상위 '+info.count+'명 합계 '+won(info.total)+' / 구단 상한 '+won(info.budget));
      para(b,'리그 상한 '+won(info.leagueCap)+' · 전체 국내 연봉 '+won(info.domestic)+' · 방출선수 연봉 부담 '+won(info.dead),'muted small');
      para(b,'외국인·아시아쿼터 및 당해 신인 제외. 제안 반영 합계 '+won(info.projected)+'. 게임 내 연봉 기준.','muted small');
      var rows=info.players.map(function(id){return w.players[id];});
      table(b,['순위','선수','연봉'],rows.map(function(p,i){return [i+1,p.name,won(p.sal)];}));
    });
  }
  function faProtectionSheet(grade){
    var terms=A.faProtection(w,w.me,grade), selected=new Set(terms.selected), max=Math.min(terms.count,terms.eligible.length);
    openSheet(grade+'등급 보호선수 '+terms.count+'인',function(b){
      para(b,'자동 제외: 외국인·당해 신인·당해 FA 및 보상 이적·2차 드래프트 선수','muted small');
      var count=para(b,'','mg-bid'), ls=box(b,'div','mg-list'), err=para(b,'','warn');err.setAttribute('role','alert');
      var inputs=[];terms.eligible.forEach(function(p){var line=box(ls,'label','mg-fa-protect'),ch=doc.createElement('input');ch.type='checkbox';ch.setAttribute('data-act','fa-protect-player:'+p.id);ch.checked=selected.has(p.id);add(line,ch);add(line,el('span',p.name+' · '+p.pos+' · OVR '+displayOvr(p)));inputs.push([p.id,ch]);ch.addEventListener('change',function(){if(ch.checked){if(selected.size>=max){ch.checked=false;err.textContent='기존 보호선수를 먼저 해제하세요.';return;}selected.add(p.id);}else selected.delete(p.id);mark();});});
      var r=box(b,'div','mg-row');btn(r,'코치 추천','fa-protect-auto',function(){selected=new Set(terms.eligible.slice(0,max).map(function(p){return p.id;}));inputs.forEach(function(row){row[1].checked=selected.has(row[0]);});mark();},'btn gray');
      var saveBtn=btn(r,'보호명단 확정','fa-protect-save',function(){var why=A.setFaProtection(w,grade,Array.from(selected));if(why){err.textContent=why;return;}closeSheet();act(function(){return grade+'등급 보호명단을 저장했어요';});},'btn primary');
      function mark(){count.textContent='선택 '+selected.size+' / '+max+'명';saveBtn.disabled=selected.size!==max;err.textContent='';}mark();
    });
  }
  function faCompText(f){if(!f)return '';if(!f.external)return '원소속 구단 재계약 · 보상 없음';return f.count?f.count+'인 보호 · 선수 1명 + '+won(f.withPlayer)+' 또는 현금 '+won(f.cash):'현금 '+won(f.cash)+' · 보상선수 없음';}
  function faView(c) {
    var nego=w.phase==='market'&&w.fa.d<T.fa.days, all=A.pool(w), grade=V.sub.faGrade||'all', cnt=function(g){return all.filter(function(p){return g==='none'?!p.fa:p.fa&&p.faGrade===g;}).length;}, k=w.clubs[w.me];
    var limit=w.fa?.limit||k.faLimit||3;para(c,'타 구단 FA 영입 '+(k.faExternal||0)+'/'+limit+'명 · 보상금 예산 '+won(A.marketFunds(w,w.me)),'mg-fa-quota');
    var rules=box(c,'div','mg-fa-rules');[['A','20인 보호','200% + 선수 / 300%'],['B','25인 보호','100% + 선수 / 200%'],['C','선수 보상 없음','150%']].forEach(function(x){var r=box(rules,'div');add(r,el('b',x[0]+'등급','mg-fa-grade grade-'+x[0]));add(r,el('span',x[1]));add(r,el('small',x[2]));});
    if(w.phase==='market'){var pr=box(c,'div','mg-row');btn(pr,'A등급 보호명단','fa-protect-A',function(){faProtectionSheet('A');},'btn gray mg-small');btn(pr,'B등급 보호명단','fa-protect-B',function(){faProtectionSheet('B');},'btn gray mg-small');}
    chips(c,'fa-grade',[['all','전체 FA '+(cnt('A')+cnt('B')+cnt('C'))],['A','A '+cnt('A')],['B','B '+cnt('B')],['C','C '+cnt('C')],['none','미계약 '+cnt('none')]],grade,function(v){V.sub.faGrade=v;});
    select(c,'fpos','자리 고르기',GROUPS,V.pos,function(v){V.pos=v;render();});
    var l=all.filter(function(p){return (grade==='none'?!p.fa:!!p.fa&&(grade==='all'||p.faGrade===grade))&&(!V.pos||A.groupOf(p)===V.pos);});
    if(!l.length)para(c,'조건에 맞는 선수가 없어요.');
    var g=box(c,'div','mg-list');l.forEach(function(p){
      var my=nego&&w.fa.mine[p.id],r=nego?A.rivals(w,p):{n:0},f=A.faTerms(w,p,w.me);
      var row=prow(g,p,(nego?'희망 ':'연봉 ')+eok(nego?A.market(p):A.signCost(w,p))+(p.from?' · '+cname(p.from):'')+(r.n?' · 경쟁 '+r.n+'팀':'')+(my?' · 제안 중':''),'fa:'+p.id,function(){if(nego)bidSheet(p.id);else playerSheet(p.id);},my?true:null);
      if(f){var badge=el('i',f.grade,'mg-fa-grade grade-'+f.grade);row.querySelector('.mg-name').appendChild(badge);add(row.querySelector('.mg-info'),el('span',faCompText(f),'mg-fa-cost small'));}
    });
    if(nego)btn(c,'하루 넘기기','day',function(){act(function(){return faResult(A.marketDay(w));});},'btn primary mg-main');
  }
  function odds(v) { return v >= 0.75 ? ['받아들일 가능성이 높아요', 'ok'] : v >= 0.45 ? ['반반이에요', 'mid'] : v >= 0.2 ? ['가능성이 낮아요', 'bad'] : ['거의 받아들이지 않을 조건이에요', 'bad']; }
  function bidSheet(id) {
    var p = w.players[id], mk = A.market(p), my = w.fa.mine[id], y = my ? my.y : A.maxYears(p), s = my ? my.s : mk, r = A.rivals(w, p);
    openSheet(p.name + (p.fa?' FA 제안':' 미계약 제안'), function (b) {
      if(globalThis.ManagerPlayerProfile)globalThis.ManagerPlayerProfile.render(b,{player:p,scoutLevel:scoutLevel(p),teamComparable:false,team:[],current:A.ovr(p),potential:p.pot,ovr:A.ovr,displayRating:displayRating,firstShare:DATA.engine.pitches.firstShare,teamName:'FA',doc:doc});else abil(b,p); var fainfo=A.faTerms(w,p,w.me);if(fainfo)para(b,'FA '+fainfo.grade+'등급 · '+fainfo.number+'번째 FA · 직전 연봉 '+won(fainfo.salary)+' / '+faCompText(fainfo),'mg-fa-quota'); para(b, '희망 연봉 ' + won(mk) + ' · 최대 ' + A.maxYears(p) + '년' + (r.n ? ' · 경쟁 ' + r.n + '팀, 연 ' + eok(r.lo) + '~' + eok(r.hi) + ' 정도로 알려짐' : ' · 아직 경쟁 구단 없음'));
      var f = box(b, 'div', 'mg-form'); add(f, el('span', '계약 기간')); var ys = box(f, 'div', 'mg-chips'); for (var i = 1; i <= A.maxYears(p); i++) (function (n) { btn(ys, n + '년', 'by:' + n, function () { y = n; mark(); }, 'btn mg-chip'); })(i);
      var lb = el('label', '연봉'), rg = doc.createElement('input'); rg.type = 'range'; rg.min = Math.max(T.money.min, Math.round(mk * 0.6 / 100) * 100); rg.max = Math.max(T.money.min + 3000, Math.round(mk * 1.6 / 100) * 100); rg.step = 100; rg.value = s; rg.setAttribute('data-act', 'bs'); rg.className = 'mg-range'; lb.appendChild(rg); f.appendChild(lb);
      var st = box(f, 'div', 'mg-row'); [-10000, -1000, 1000, 10000].forEach(function (d) { btn(st, (d > 0 ? '+' : '-') + (Math.abs(d) === 10000 ? '1억' : '1천만'), 'bd:' + d, function () { rg.value = +rg.value + d; mark(); }, 'btn mg-small gray'); });
      var out = add(b, el('p', '', 'mg-bid')), od = add(b, el('p', '')), err = add(b, el('p', '', 'warn')); err.setAttribute('role', 'alert'); rg.addEventListener('input', mark);
      function mark() { s = +rg.value; var why=A.faExternalReason(w,p,w.me), o = why?[why,'bad']:!A.bidFits(w,p,s)?['국내 상위 40인 상한을 초과해요','bad']:odds(A.chance(w, id, y, s)); out.textContent = y + '년, 해마다 ' + won(s) + ' (총 ' + won(s * y) + ') · 상한 반영 증가 '+won(A.bidDelta(w,p,s)); od.textContent = o[0]; od.className = o[1]; [].forEach.call(ys.children, function (q, i) { q.classList.toggle('on', i + 1 === y); q.setAttribute('aria-pressed', i + 1 === y ? 'true' : 'false'); }); } mark();
      btn(b, my ? '제안 고치기' : '제안 보내기', 'bid', function () { var why = A.bid(w, id, y, s); if (why) { err.textContent = why; return; } closeSheet(); act(function () { return p.name + ' 선수에게 제안했어요. 하루를 넘기면 답이 와요.'; }); }, 'btn primary mg-main'); if (my) btn(b, '제안 거두기', 'unbid', function () { closeSheet(); act(function () { A.unbid(w, id); return '제안을 거뒀어요'; }); }, 'btn gray mg-wide');
    });
  }
  function tradeView(c) {
    if (!A.canTrade(w)) { para(c, w.phase === 'season' ? '7월 31일이 지나 올해 트레이드는 끝났어요. 시즌이 끝나면 다시 열려요.' : '지금은 트레이드할 수 없어요.'); return; }
    if (!club[V.tc] || V.tc === w.me) V.tc = A.ids.find(function (x) { return x !== w.me; });
    V.give = V.give.filter(function (id) { return w.players[id] && w.players[id].club === w.me; }); V.get = V.get.filter(function (id) { return w.players[id] && w.players[id].club === V.tc; });
    var f = box(c, 'div', 'mg-row'); select(f, 'tc', '상대 구단', A.ids.filter(function (x) { return x !== w.me; }).map(function (x) { return [x, club[x].name]; }), V.tc, function (v) { V.tc = v; V.get = []; V.reply = null; render(); }); select(f, 'tpos', '자리 고르기', GROUPS, V.pos, function (v) { V.pos = v; render(); });
    var sum = function (l) { return l.reduce(function (s, id) { return s + w.players[id].sal; }, 0); }, d = box(c, 'div', 'mg-deal'); [['주는 선수', V.give], ['받는 선수', V.get]].forEach(function (x) { var q = box(d, 'div'); add(q, el('b', x[0] + ' ' + x[1].length + '/' + T.trade.max)); add(q, el('span', x[1].map(name).join(', ') || '아래에서 고르세요')); add(q, el('span', '연봉 ' + eok(sum(x[1])), 'muted small')); });
    if (V.reply) { var rp = para(c, V.reply.msg, V.reply.ok ? 'ok' : 'warn'); rp.setAttribute('role', 'status'); if (V.reply.add && w.players[V.reply.add] && V.give.length < T.trade.max) btn(c, name(V.reply.add) + ' 추가해서 다시 제안', 'addgive', function () { V.give.push(V.reply.add); send(); }, 'btn gold mg-wide'); }
    var sb = btn(c, '제안 보내기', 'propose', send, 'btn primary mg-main'); sb.disabled = !V.give.length || !V.get.length;
    function send() { var ok = false; act(function () { V.reply = A.propose(w, V.tc, V.give, V.get); ok = V.reply.ok; if (ok) { V.give = []; V.get = []; } }); if (ok) sound('sfxTick'); }
    var cols = box(c, 'div', 'mg-two'); [[w.me, 'give', '우리 선수'], [V.tc, 'get', cname(V.tc) + ' 선수']].forEach(function (x) {
      var b = box(cols, 'div'); add(b, el('h3', x[2])); var g = box(b, 'div', 'mg-list'); A.list(w, x[0]).filter(function (p) { return !A.isForeign(p)&&(!V.pos || A.groupOf(p) === V.pos); }).sort(byOvr).forEach(function (p) { var on = V[x[1]].indexOf(p.id) >= 0; prow(g, p, eok(p.sal) + ' · ' + p.yr + '년', 'tr:' + p.id, function () { var l = V[x[1]], i = l.indexOf(p.id); if (i >= 0) l.splice(i, 1); else if (l.length < T.trade.max) l.push(p.id); else V.msg = '한 번에 ' + T.trade.max + '명까지예요'; V.reply = null; render(); }, on); });
    });
  }
  function offerView(c) {
    if (!w.offers.length) para(c, '들어온 제안이 없어요. 트레이드 기간에는 다른 구단이 먼저 연락하기도 해요.');
    w.offers.forEach(function (x) { var b = box(c, 'div', 'mg-offer'); add(b, el('h3', club[x.c].name + ' (' + (x.until - w.day) + '일 남음)')); [['받는 선수', x.give], ['주는 선수', x.get]].forEach(function (q) { add(b, el('p', q[0], 'muted small')); q[1].forEach(function (id) { prow(b, w.players[id], eok(w.players[id].sal) + ' · ' + w.players[id].yr + '년', 'of:' + x.id + id); }); }); var r = box(b, 'div', 'mg-row'); btn(r, '받아들이기', 'yes:' + x.id, function () { act(function () { return A.answer(w, x.id, true) || '트레이드가 성사됐어요'; }); }, 'btn primary'); btn(r, '거절하기', 'no:' + x.id, function () { act(function () { return A.answer(w, x.id, false) || '제안을 거절했어요'; }); }, 'btn gray'); });
  }

  // ---- 리그 ----
  VIEW.league = function () {
    var s = V.sub.league || 'table', c = card(main, '리그'); chips(c, 'lg', [['table', '순위'], ['lead', '개인 기록'], ['res', '지난 경기'], ['hist', '역대']], s, function (v) { V.sub.league = v; });
    if (s === 'table') { var t = A.table(w); table(c, ['순위', '구단', '승', '패', '무', '승률', '차', '득실', '최근'], t.map(function (r) { return [r.rank, cname(r.id), r.w, r.l, r.d, r.pct.toFixed(3), r.rank === 1 ? '-' : r.gb.toFixed(1), (r.rs - r.ra > 0 ? '+' : '') + (r.rs - r.ra), r.form.slice(-5).map(function (f) { return f === 'W' ? '승' : f === 'L' ? '패' : '무'; }).join('')]; }), function (i) { return t[i].id === w.me; },null,null,t.map(function(x){return x.id;}),1); para(c, '5위까지 가을야구에 나가요.', 'muted small'); }
    else if (s === 'lead') { var g = box(c, 'div', 'mg-leads'); [['avg', '타율', rate], ['hr', '홈런'], ['rbi', '타점'], ['sb', '도루'], ['ops', 'OPS', rate], ['era', '평균자책', function (v) { return v.toFixed(2); }], ['w', '다승'], ['so', '탈삼진'], ['sv', '세이브'], ['hld', '홀드']].forEach(function (k) { var l = A.leaders(w, k[0], 5), b = box(g, 'div'); add(b, el('h3', k[1])); if (!l.length) para(b, '기록 없음'); else table(b, ['', '선수', '구단', '기록'], l.map(function (x, i) { return [i + 1, name(x.id), cname(w.players[x.id].club), k[2] ? k[2](x.v) : x.v]; }), function (i) { return w.players[l[i].id].club === w.me; },null,l.map(function(x){return x.id;}),l.map(function(x){return w.players[x.id].club;}),2); }); }
    else if (s === 'res') { if (!w.res || !w.res.length) para(c, '아직 치른 경기가 없어요.'); (w.res || []).forEach(function (r) { var line=para(c,r.k?STAGE[r.k]+' '+r.n+'차전 ':null,'mg-line'+(r.h===w.me||r.a===w.me?' warn':''));teamLink(line,r.a,cname(r.a));add(line,el('span',' '+r.as+' : '+r.hs+' '));teamLink(line,r.h,cname(r.h));if(r.inn>9)add(line,el('span',' (연장 '+r.inn+'회)')); }); }
    else { if (!w.hist.length) para(c, '첫 시즌을 마치면 기록이 남아요.'); else table(c, ['연도', '구단', '순위', '성적', '결과', '우승'], w.hist.slice().reverse().map(function (h) { var ch = w.champs.find(function (x) { return x.y === h.y; }); return [h.y, cname(h.c), h.rank + '위', rec(h), h.res, ch ? cname(ch.c) : '']; })); }
    if (!V.sub.wipe) btn(c, '처음부터 다시 시작', 'wipe', function () { V.sub.wipe = true; render(); }, 'mg-link'); else { para(c, w.year + '년까지의 진행이 모두 지워져요. 되돌릴 수 없어요.', 'warn'); var r2 = box(c, 'div', 'mg-row'); btn(r2, '지우고 새로 시작', 'wipe2', function () { write(LIVE, null); if (write(SAVE, null)) { w = null; m = null; V = fresh(); render(true); } }, 'btn danger'); btn(r2, '취소', 'wipe3', function () { V.sub.wipe = false; render(); }, 'btn gray'); }
  };

  // ---- 개별 훈련 ----
  function trainStatus(info) { return info.status === 'active' ? '진행 중' : info.status === 'paused' ? '일시 중지' : info.status === 'complete' ? '완료' : '미지정'; }
  function trainingTargetLabel(info) {
    return (info.kind === 'position' ? '포지션 / ' + (POSK[info.target] || info.target || '') : info.kind === 'stat' ? '능력치 / ' + (info.label || info.target || '') : info.kind==='pitch-add'?'구종 추가 / '+C.players.pitchGrade().label(info.target):info.kind==='pitch-up'?'구종 강화 / '+C.players.pitchGrade().label(info.target):'훈련 미지정');
  }
  function trainingGroupRoster(c,all) {
    var b=card(c,'훈련반 편성'),groups=A.trainingGroups(w),key=V.sub.trainingGroup||groups[0].id;
    var g=groups.find(function(x){return x.id===key;})||groups[0];
    select(b,'train-group','훈련반 선택',groups.map(function(x){return [x.id,x.label+' 훈련반 / '+x.members.length+'명'];}),g.id,function(v){V.sub.trainingGroup=v;render();});
    var pk=g.kind==='stat'?'stats':g.kind==='pitch-add'?'pitchAdd':'pitchUpgrade',selected=new Set(g.members),leader=g.leader||'', eligible=all.filter(function(p){return selected.has(p.id)||A.trainingOptions(w,p.id)[pk].some(function(x){return x.id===g.target&&x.available!==false;});}).sort(byOvr);
    if(w.phase!=='season'){para(b,'정규시즌에 훈련반을 편성할 수 있어요.','muted small');return;}
    var status=para(b,'','muted small'),row=box(b,'div','mg-row'),leaderBox=box(b,'div','mg-training-group'),list=box(b,'div','mg-list mg-training-members'),msg=para(b,'','warn small');
    function draw(){
      status.textContent='선택 '+selected.size+'명';
      var scroll=list.scrollTop;list.replaceChildren();leaderBox.replaceChildren();
      if(!eligible.length)para(list,'현재 이 훈련반에 배정할 수 있는 선수가 없습니다.','muted small');
      eligible.forEach(function(p){
        var item=box(list,'label','mg-training-summary'),input=doc.createElement('input');input.type='checkbox';input.checked=selected.has(p.id);input.setAttribute('aria-label',p.name+' 훈련반 편성');input.setAttribute('data-act','train-group-member:'+p.id);add(item,input);
        var label=box(item,'div');add(label,el('b',p.name));var td=A.trainingInfo(w,p.id),prev=g.kind==='stat'?td.stat:td.pitch,drawn=g.kind==='stat'?Math.round((C.players.statProfile.legal(p,g.target)?C.players.statProfile.value(p,g.target):p[g.target])*10)/10+(g.target==='velo'?'km/h':''):g.kind==='pitch-add'?C.players.pitchRows(p).length+'/'+C.players.pitchCapacity(T,p)+'구종':(C.players.pitchRows(p).find(function(x){return C.players.pitchGrade().id(x.n)===g.target;})||{}).g+'등급';
        para(label,(p.lv===1?'1군':'2군')+' / '+drawn+(prev&&(prev.target!==g.target||prev.kind!==g.kind)?' / 현재 '+prev.label:'')+(g.leader===p.id?' / 반장':''),'muted small');
        input.addEventListener('change',function(){if(input.checked)selected.add(p.id);else{selected.delete(p.id);if(leader===p.id)leader='';}draw();});
      });
      list.scrollTop=scroll;add(leaderBox,el('h4','훈련반장'));select(leaderBox,'train-group-leader','훈련반장',[['','미지정']].concat(eligible.filter(function(p){return selected.has(p.id);}).map(function(p){return [p.id,p.name];})),leader,function(v){leader=v;});
      para(leaderBox,'반장 성공 확률 +5%p. 기존 성장 상한 유지.','muted small');
    }
    btn(row,'전원 선택','train-group-all',function(){eligible.forEach(function(p){selected.add(p.id);});draw();},'btn gray');
    btn(row,'선택 해제','train-group-clear',function(){selected.clear();leader='';draw();},'btn gray');
    draw();
    var apply=btn(b,'훈련반 적용','train-group-apply',function(){if(m||locked)return;var why=A.setTrainingGroup(w,g.id,Array.from(selected),leader||null);if(why){msg.textContent=why;return;}act(function(){return g.label+' 훈련반 편성 완료';});},'btn primary mg-wide');b.insertBefore(apply,list);
  }
  function trainingRoster(c, all) {
    var work=box(c,'div','mg-training-workspace'), left=box(work,'div'), right=box(work,'div');
    trainingGroupRoster(left,all);
    var p = card(right, '개별 훈련 계획'), active = all.map(function (x) { return { p:x, i:A.trainingInfo(w,x.id) }; });
    var n = active.filter(function (x) { return [x.i.stat,x.i.position,x.i.pitch].some(function(t){return t&&(t.status==='active'||t.status==='paused');}); }).length;
    var h = box(p, 'div', 'mg-training-overview');
    [['훈련 배정', n + '명'], ['시즌 성장', active.reduce(function (v,x) { return v + (x.i.seasonGain || 0); },0)+'회'], ['포지션 습득',active.reduce(function(v,x){return v+(x.i.learned||[]).length;},0)+'개'], ['구종 훈련',active.filter(function(x){return !!x.i.pitch;}).length+'명']].forEach(function (v) { var e=box(h,'div'); add(e,el('span',v[0])); add(e,el('b',v[1])); });
    para(p, '선수를 눌러 능력치 훈련과 야수 포지션 또는 투수 구종 훈련을 함께 지정하세요. 훈련은 경기일마다 진행됩니다.', 'muted small');
    var f=V.sub.training || 'all'; chips(p,'training-filter',[['all','전체'],['assigned','배정'],['bat','야수'],['pit','투수'],['young','유망주']],f,function(v){V.sub.training=v;});
    var g=box(p,'div','mg-list');
    active.filter(function(x){return f==='all'||f==='assigned'&&x.i.kind!=='none'||f==='bat'&&!x.p.isP||f==='pit'&&x.p.isP||f==='young'&&x.p.age<=T.training.passiveAge&&(x.p.pot-A.ovr(x.p))>=T.training.passiveGap;}).sort(function(a,b){return (b.i.kind!=='none')-(a.i.kind!=='none')||a.p.lv-b.p.lv||byOvr(a.p,b.p);}).forEach(function (x) {
      var plans=[x.i.stat,x.i.position,x.i.pitch].filter(Boolean), line=(x.p.lv===1?'1군':'2군')+' · '+(plans.length?plans.map(function(t){return trainingTargetLabel(t)+(t.leader?' (반장)':'')+' '+trainStatus(t)+(t.reason?'('+t.reason+')':'')+' '+Math.round(t.progress||0)+'% / 누적 '+t.sessions+'회';}).join(' / '):'훈련 미지정')+(x.i.seasonGain?' · 성장 '+x.i.seasonGain+'회':'');
      prow(g,x.p,line,'training:'+x.p.id,function(){trainingSheet(x.p.id);});
    });
    if(!g.children.length)para(g,'해당하는 선수가 없어요.');
  }
  function trainingSheet(id) {
    var p=w.players[id];if(!p||p.club!==w.me)return;
    openSheet(p.name+' · 개별 훈련',function(b){para(b,brief(p)+' · '+(p.lv===1?'1군':'2군'));abil(b,p);trainingPanel(b,p,trainingSheet);btn(b,'선수 상세 기록','train-profile',function(){playerSheet(id);},'btn gray mg-wide');});
  }
  function trainingPanel(b,p,reopen) {
    if (p.club !== w.me) return;
    var i=A.trainingInfo(w,p.id), opts=A.trainingOptions(w,p.id), q=box(b,'section','mg-training-panel'); add(q,el('h3','개별 훈련'));
    [i.stat,i.position,i.pitch].filter(Boolean).forEach(function(t){
      var h=box(q,'div','mg-training-summary');add(h,el('b',trainingTargetLabel(t)+(t.leader?' · 반장':'')));add(h,el('span',trainStatus(t),'mg-tag'+(t.status==='active'?' on':'')));
      meter(q,t.kind==='stat'?'다음 판정':'진척도',Math.round(t.progress||0),100,'hi');if(t.due>0)para(q,'예상 남은 경기일 '+t.due+'일','muted small');para(q,'누적 훈련 '+t.sessions+'회'+(t.kind==='stat'?' · 성장 판정 '+t.cycles+'회':'')+(t.reason?' · '+t.reason+'으로 일시 중지':''),'muted small');
    });
    if(!i.stat&&!i.position&&!i.pitch)para(q,'개별 훈련 미지정','muted small');
    if(i.seasonGain)para(q,'이번 시즌 성장 '+i.seasonGain+'회','ok');
    if(i.learned&&i.learned.length)para(q,'훈련으로 익힌 포지션: '+i.learned.map(function(x){return POSK[x]||x;}).join(' / '),'ok');
    if(i.last)para(q,i.last,'muted small');
    if(p.isP){para(q,'보유 구종 '+C.players.pitchRows(p).length+'개 / 현재 성장 한도 '+C.players.pitchCapacity(T,p)+'개','muted small');if(i.pitchInjury)para(q,i.pitchInjury.n+' 사용 불가 / 재활 '+i.pitchInjury.d+'일 남음','warn');}
    if (m || !opts.allowed) {para(q,m?'경기 종료 후 훈련을 설정할 수 있어요.':(opts.reason||'현재 훈련을 시작할 수 없어요.'),'muted small');return;}
    var msg=para(q,'','warn small');msg.setAttribute('role','alert');
    function set(kind,target) {
      if(m||locked)return; var why=A.setTraining(w,p.id,kind,target);
      if(why){msg.textContent=why;return;}
      closeSheet();act(function(){return target===null?p.name+' 훈련 해제':p.name+' 개별 훈련 배정';});(reopen||playerSheet)(p.id);
    }
    function group(label,kind,entries,help) {
      if(!Array.isArray(entries)||!entries.length)return; entries=entries.filter(function(x){return x.available!==false;});if(!entries.length){para(q,label+' · 현재 더 올릴 수 있는 능력치가 없어요.','muted small');return;}
      var d=box(q,'div','mg-training-group');add(d,el('h4',label));para(d,help,'muted small');var r=box(d,'div','mg-training-controls');
      var current=i[kind]||((kind==='pitch-add'||kind==='pitch-up')&&i.pitch), value=current&&current.kind===kind&&entries.some(function(x){return x.id===current.target;})?current.target:entries[0].id, items=entries.map(function(x){return [x.id,x.label+(kind!=='stat'&&x.days?' / 약 '+x.days+'경기일':'')];});
      select(r,'train-target:'+kind,label+' 대상',items,value,function(v){value=v;});btn(r,'지정','train-assign:'+kind,function(){set(kind,value);},'btn primary');
    }
    group('능력치 훈련','stat',opts.stats,'선택한 세부 능력치의 점진적·확률적 성장을 노립니다.');
    if(!p.isP)group('포지션 훈련','position',opts.positions,'목표 수비 자리를 익혀 실제 기용 가능한 포지션을 늘립니다.');
    else {group('구종 추가반','pitch-add',opts.pitchAdd,'새 구종은 C등급부터 시작합니다. 좋은 선발은 연차와 잠재력에 따라 최대 6개.');group('구종 강화반','pitch-up',opts.pitchUpgrade,'선택한 보유 구종을 한 등급 올립니다. 잠재력과 부상 상태에 따라 제한됩니다.');if(!opts.pitchAdd.length)para(q,'새 구종 추가는 현재 연차 / 잠재력 / 연령 한도에 도달했습니다.','muted small');if(!opts.pitchUpgrade.length)para(q,'강화 가능한 구종이 없습니다.','muted small');}
    [i.stat,i.position,i.pitch].filter(Boolean).forEach(function(t){btn(q,(t.kind==='stat'?'능력치':t.kind==='position'?'포지션':t.kind==='pitch-add'?'구종 추가':'구종 강화')+' 훈련 해제','train-cancel:'+t.kind,function(){set(t.kind,null);},'btn gray mg-wide');});
  }

  var SCOUT_LEVELS=[['full','완전 공개'],['partial','일부 공개'],['mostly','대부분 비공개'],['hidden','전면 비공개']];
  var SCOUT_HELP={full:'우리 팀과 동일한 정보를 보여 줍니다.',partial:'종합 능력과 주요 능력치 2개, 나머지 능력치와 잠재력은 5폭의 범위로 공개합니다.',mostly:'종합 능력과 10폭의 능력치 범위만 공개하며 잠재력은 가립니다.',hidden:'종합 능력 외에는 색상이 없는 추정 범위 1~3개만 공개합니다.'};
  function scoutLevel(p){return p&&p.club===w.me?'full':SCOUT_HELP[w.scoutLevel]?w.scoutLevel:'full';}
  function managerSettingsSheet(){
    if(!w||locked)return;
    openSheet('감독모드 설정',function(b){
      add(b,el('h3','상대선수 정보 공개 정도'));
      var current=scoutLevel(null),help;
      select(b,'scout-level','상대선수 정보 공개 정도',SCOUT_LEVELS,current,function(v){if(!SCOUT_HELP[v])return;w.scoutLevel=v;save();help.textContent=SCOUT_HELP[v];render();});
      help=para(b,SCOUT_HELP[current]);para(b,'우리 팀 선수의 정보는 항상 완전 공개됩니다.','small muted');
      if(typeof marketRefreshSetting==='function')marketRefreshSetting(b);
    });
  }
  function teamLink(parent,id,label){if(!club[id])return add(parent,el('span',label||''));var link=btn(parent,label||club[id].name,'team:'+id,function(){teamRosterSheet(id);},'mg-link mg-team-link');link.style.textDecoration='underline';link.setAttribute('aria-label',club[id].name+' 선수 명단');return link;}
  function teamRosterSheet(id,state){
    if(!w||!club[id])return;state=state||{q:'',role:'all',level:'all'};
    openSheet(club[id].name+' 선수 명단',function(b){
      var all=A.list(w,id).slice().sort(function(x,y){return x.lv-y.lv||byOvr(x,y)||x.name.localeCompare(y.name,'ko');});
      var input=add(b,el('input',null,'mg-select mg-team-search'));input.type='search';input.placeholder='선수 이름 검색';input.setAttribute('aria-label','선수 이름 검색');input.setAttribute('data-act','team-search');input.value=state.q;
      select(b,'team-role','포지션 구분',[['all','전체 선수'],['bat','야수'],['pit','투수']],state.role,function(v){state.role=v;draw();});
      select(b,'team-level','등록 구분',[['all','전체 명단'],['1','1군'],['2','2군']],state.level,function(v){state.level=v;draw();});
      var count=para(b,''),list=box(b,'div','mg-list');
      function draw(){empty(list);var q=state.q.trim().toLocaleLowerCase('ko'),players=all.filter(function(p){return (!q||(p.name+' '+(p.fullName||'')).toLocaleLowerCase('ko').indexOf(q)>=0)&&(state.role==='all'||(state.role==='pit')===!!p.isP)&&(state.level==='all'||String(p.lv)===state.level);});count.textContent=players.length+' / '+all.length+'명';players.forEach(function(p){prow(list,p,(p.lv===1?'1군':'2군')+' / '+statText(p),'team-player:'+p.id,function(){playerSheet(p.id,function(){teamRosterSheet(id,state);});});});if(!players.length)para(list,'해당 선수가 없어요.');}
      input.addEventListener('input',function(){state.q=input.value;draw();});draw();
    });
  }
  // ---- 선수 상세 ----
  function abil(b,p){C.players.statProfile.ensure(p);if(globalThis.ManagerPlayerProfile){globalThis.ManagerPlayerProfile.render(b,{player:p,scoutLevel:scoutLevel(p),teamComparable:!!p.club,team:p.club?A.list(w,p.club):[],current:A.ovr(p),potential:p.pot,ovr:A.ovr,displayRating:displayRating,teamName:p.club&&club[p.club]?club[p.club].name:'소속 없음',firstShare:DATA.engine.pitches.firstShare,doc:doc});}}
  function playerSheet(id,backToTeam) {
    var p = w.players[id]; if (!p) return; var mine = p.club === w.me, sure = '';
    openSheet(p.name, function (b) {
      if(backToTeam)btn(b,"← 선수 명단","back-team",backToTeam,"mg-link");else if(p.club&&club[p.club])teamLink(b,p.club,club[p.club].name+" 선수 명단");
      para(b, (p.club ? club[p.club].name : '소속 없음') + ' · ' + brief(p)); if(p.draftYear===2027)para(b,'2027 '+p.draftRound+'라운드 전체 '+p.draftPick+'순위 · '+cname(p.draftClub)+' 지명 · '+p.draftSchool+(p.returningPro?' · 복귀 선수':'')+' / 능력치는 게임 추정','muted small'); if(!p.isP)para(b,'포지션 및 근거: '+positionText(p,true),'muted small'); if(globalThis.ManagerPlayerProfile)globalThis.ManagerPlayerProfile.render(b,{player:p,scoutLevel:scoutLevel(p),teamComparable:!!p.club,team:p.club?A.list(w,p.club):[],current:A.ovr(p),potential:p.pot,ovr:A.ovr,displayRating:displayRating,firstShare:DATA.engine.pitches.firstShare,teamName:p.club&&club[p.club]?club[p.club].name:'소속 없음',doc:doc});else abil(b,p); var gap = p.pot - A.ovr(p); para(b, (p.club ? '연봉 ' + won(p.sal) + ' · 계약 ' + p.yr + '년 남음' : '시장가 ' + won(A.market(p))) + (scoutLevel(p)==='full'?' · '+(gap >= 12 ? '성장 가능성이 커요' : gap >= 5 ? '더 성장할 수 있어요' : p.age >= 33 ? '기량이 떨어질 나이예요' : '기량이 거의 다 찼어요'):''));
      para(b, '올해: ' + statText(p)); if (!p.inj) meter(b, '피로', p.fat, 100, tired(p)[1] === 'ok' ? '' : 'bad');
      if (p.inj) { para(b, p.inj.n + ' · 회복까지 ' + p.inj.d + '일 (전체 ' + p.inj.m + '일)', 'warn'); }
      if (p.pain) para(b, '통증이 있어요. 뛰게 하면 다칠 확률이 ' + T.injury.painMul + '배예요. ' + p.pain + '일 쉬면 가라앉아요.', 'warn'); if (p.soft) para(b, '일찍 복귀해 몸이 덜 풀렸어요. ' + p.soft + '일 동안 능력이 ' + T.injury.early.loss + ' 낮고 다시 다치기 쉬워요.', 'warn');
      var msg = add(b, el('p', '', 'warn')); msg.setAttribute('role', 'alert'); function tryIt(f, ok) { var why = f(); if (why) { msg.textContent = why; return; } closeSheet(); act(function () { return ok; }); }
      function twice(k, text, f) { if (sure !== k) { sure = k; msg.textContent = text; return; } f(); }
      if (mine && ['season', 'post', 'market'].indexOf(w.phase) >= 0) {
        var r = box(b, 'div', 'mg-row');
        if (w.phase !== 'market') btn(r, p.lv === 1 ? '2군으로 보내기' : '1군으로 올리기', 'lv', function () { var to = p.lv === 1 ? 2 : 1, f = function () { tryIt(function () { return A.level(w, id, to); }, p.name + (to === 1 ? ' 1군 등록' : ' 2군행')); }; if (to === 2 && w.phase === 'season') twice('lv', '2군으로 보내면 ' + T.roster.recall + '일 동안 다시 올릴 수 없어요. 한 번 더 누르면 보내요.', f); else f(); }, 'btn');
        if (p.inj && A.S.canEarly(T, p)) btn(r, '일찍 복귀시키기', 'early', function () { twice('early', '한동안 능력이 떨어지고 다시 다칠 확률이 ' + T.injury.earlyMul + '배예요. 한 번 더 누르면 복귀해요.', function () { tryIt(function () { return A.early(w, id); }, p.name + ' 조기 복귀. 1군으로 올리면 뛸 수 있어요.'); }); }, 'btn gold');
        if (A.canTrade(w) && w.phase !== 'post' && !A.isForeign(p)) btn(r, '트레이드에 넣기', 'tradeit', function () { if (V.give.indexOf(id) < 0) { if (V.give.length >= T.trade.max) V.give.shift(); V.give.push(id); } V.reply = null; V.sub.market = 'trade'; closeSheet(); go('market'); }, 'btn gray');
        if (w.phase !== 'post') btn(r, '방출하기', 'cut', function () { twice('cut', '올해 연봉 ' + won(p.sal) + '은 예산에 그대로 남아요. 한 번 더 누르면 방출해요.', function () { tryIt(function () { return A.release(w, id); }, p.name + ' 방출'); }); }, 'btn danger');
      } else if (!p.club && !A.isForeign(p) && A.canSign(w)) {var f0=A.faTerms(w,p,w.me);if(f0)para(b,'FA '+f0.grade+'등급 · '+faCompText(f0),'mg-fa-quota');btn(b, '연봉 ' + won(A.signCost(w, p)) + '에 데려오기', 'sign', function () { tryIt(function () { return A.sign(w, id); }, p.name + ' 영입. 선수단에서 1군으로 올려 주세요.'); }, 'btn primary mg-main');}
      if (mine) trainingPanel(b,p);
      if (p.hist && p.hist.length) { add(b, el('h3', '지난 시즌')); table(b, p.isP ? ['연도', '구단', '경기', '이닝', '승', '패', '세', '홀', 'ERA', '종합'] : ['연도', '구단', '경기', '타율', '홈런', '타점', '도루', 'OPS', '종합'], p.hist.slice().reverse().map(function (h) { return p.isP ? [h.y, cname(h.c), h.g, ip(h.outs), h.w, h.l, h.sv, h.hld, (h.er * 27 / Math.max(1, h.outs)).toFixed(2), scoutLevel(p)==='full'?h.o:'–'] : [h.y, cname(h.c), h.g, rate(h.avg), h.hr, h.rbi, h.sb, rate(h.ops), scoutLevel(p)==='full'?h.o:'–']; })); }
    });
  }
  function pickSheet(title, list, fn, note, fit) { openSheet(title, function (b) { if (!list.length) para(b, '고를 수 있는 선수가 없어요.'); var g = box(b, 'div', 'mg-list'); list.forEach(function (p) { var r=prow(g, p, note(p), 'ch:' + p.id, function () { closeSheet(); fn(p.id); }); if(fit){var n=r.querySelector('.mg-name b');if(n)markPositionFit(n,fit(p));} }); }); }
  function openSheet(title, body) {
    closeSheet(); if (Watch.on() && VW.mode === 'full') { Watch.pause(true); over(true); } var back = shell.getRootNode().activeElement; sheet = box(shell, 'div', 'mg-back'); var d = box(sheet, 'div', 'mg-sheet card'); d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', title); var h = box(d, 'div', 'mg-shead'); add(h, el('h2', title)); var x = btn(h, '닫기', 'close', closeSheet, 'btn gray mg-small'); body(d); sheet.back = back; main.inert = true; nav.inert = true;
    sheet.addEventListener('click', function (e) { if (e.target === sheet) closeSheet(); }); x.focus({ preventScroll: true });
  }
  function closeSheet() { if (!sheet) return; var b = sheet.back; sheet.remove(); sheet = null; setTimeout(resume, 0); main.inert = false; nav.inert = false; if (b && b.isConnected) b.focus({ preventScroll: true }); }

  // ---- 경기 ----
  var FIELD_XY = { P: [150, 128], C: [150, 178], '1B': [196, 118], '2B': [172, 98], SS: [128, 98], '3B': [104, 118], LF: [74, 62], CF: [150, 40], RF: [226, 62] };
  function svg(p, tag, at, text) { var e = doc.createElementNS('http://www.w3.org/2000/svg', tag); Object.keys(at || {}).forEach(function (k) { e.setAttribute(k, at[k]); }); if (text != null) e.textContent = text; p.appendChild(e); return e; }
  function field(p) {
    var s = svg(p, 'svg', { viewBox: '0 0 300 196', class: 'mg-field', role: 'img' }), on = m.bases, e = V.ev; s.setAttribute('aria-label', '주자 ' + (on.map(function (b, i) { return b ? (i + 1) + '루 ' + name(b.id) : ''; }).filter(Boolean).join(', ') || '없음'));
    svg(s, 'path', { d: 'M150 184 L22 72 Q150 -44 278 72 Z', class: 'g' }); svg(s, 'path', { d: 'M150 176 L92 122 Q150 62 208 122 Z', class: 'd' }); svg(s, 'path', { d: 'M150 164 L108 124 L150 86 L192 124 Z', class: 'g' }); svg(s, 'path', { d: 'M150 176 L22 72 M150 176 L278 72', class: 'l' });
    [[196, 124], [150, 82], [104, 124]].forEach(function (c, i) { svg(s, 'rect', { x: c[0] - 7, y: c[1] - 7, width: 14, height: 14, transform: 'rotate(45 ' + c[0] + ' ' + c[1] + ')', class: on[i] ? 'b on' : 'b' }); if (on[i]) svg(s, 'text', { x: c[0], y: c[1] + (i === 1 ? -13 : 24), class: 't' }, name(on[i].id)); });
    if (e && e.k !== 'sub' && e.type) { var h = A.P.hash(e.id + m.n) - 0.5, q = e.res === 'HR' ? [150 + h * 210, 8 + Math.abs(h) * 60] : FIELD_XY[e.f] || (e.type === 'gb' ? [150 + h * 90, 112] : [150 + h * 150, 62]), b = svg(s, 'path', { d: 'M150 172 Q' + (150 + q[0]) / 2 + ' ' + (e.type === 'gb' ? (172 + q[1]) / 2 : Math.min(150, q[1]) * 0.45) + ' ' + q[0] + ' ' + q[1], class: 'ball' + (/^([123]B|HR)$/.test(e.res) ? ' hit' : ''), pathLength: 1 }); svg(s, 'circle', { cx: q[0], cy: q[1], r: 5, class: 'dot' }); void b; }
  }
  function matchView() {
    var s = mySide(), off = m.half, cols = box(main, 'div', 'mg-cols'), L = box(cols, 'div'), R = box(cols, 'div'), c = card(L), n = Math.max(9, m.inn), head = ['']; for (var i = Math.max(1, n - 11); i <= n; i++) head.push(i); head = head.concat(['점', '안', '실']);
    var t = table(c, head, [0, 1].map(function (q) { var r = [cname(m.t[q].club)]; for (var i = Math.max(1, n - 11); i <= n; i++) r.push(m.runs[q][i - 1] == null ? '' : m.runs[q][i - 1]); return r.concat([m.score[q], m.hits[q], m.err[q]]); }), function (q) { return q === s; }, 'mg-names',null,m.t.map(function(x){return x.club;}),0); t.classList.add('mg-score');
    var st = box(c, 'div', 'mg-count'); add(st, el('b', m.inn + '회' + (m.half ? '말' : '초') + ' ' + (off === s ? '공격' : '수비'))); add(st, el('span', m.outs + '아웃')); add(st, el('b', cname(m.t[0].club) + ' ' + m.score[0] + ' : ' + m.score[1] + ' ' + cname(m.t[1].club)));
    var lx = add(c, el('p', V.ev ? evText(V.ev) : m.n ? '이어서 진행해요' : '경기를 시작해요', 'mg-ev')); lx.setAttribute('role', 'status'); if (V.stop) para(c, V.stop, 'mg-stop').setAttribute('role', 'status'); field(c);
    var d = m.t[1 - off], o = m.t[off], bat = w.players[o.line[o.i % 9].id], pit = w.players[d.p], lim = Math.round(A.S.pitchLimit(T, pit, d.p === d.sp)), pc = d.pc[d.p] || 0, over = pc > lim, u = box(c, 'div', 'mg-duel'), bl = m.b[bat.id] || {}, ql = m.q[pit.id] || {};
    var x1 = box(u, 'div'); add(x1, el('span', '타자 ' + (o.i % 9 + 1) + '번', 'muted small')); btn(x1,bat.name,'profile:'+bat.id,function(){playerSheet(bat.id);},'mg-link'); add(x1, el('span', '종합 ' + displayOvr(bat) + ' · ' + HAND[bat.hand] + '타 · 오늘 ' + (bl.ab || 0) + '타수 ' + (bl.h || 0) + '안타', 'small'));
    var x2 = box(u, 'div'); add(x2, el('span', '투수', 'muted small')); btn(x2,pit.name,'profile:'+pit.id,function(){playerSheet(pit.id);},'mg-link'); add(x2, el('span', '종합 ' + displayOvr(pit) + ' · ' + HAND[pit.hand] + '투 · ' + ip(ql.outs || 0) + '이닝 ' + (ql.er || 0) + '실점', 'small')); if(scoutLevel(pit)!=='full')para(x2,pc+'구','small');else meter(x2, pc + '구', pc, lim * 1.25, over ? 'bad' : pc > lim * 0.8 ? 'mid' : '').lastChild.textContent = over ? '지침' : '한계 ' + lim;
    var pad = card(R); pad.classList.add('mg-pad'); var r;
    if (VW.mode === 'text') btn(pad, '다음 타석', 'pa', function () { stepOne(); }, 'btn primary mg-main');
    else { r = box(pad, 'div', 'mg-row'); btn(r, V.auto ? '일시정지' : '이어 보기', 'auto', function () { play(!V.auto); }, 'btn primary'); btn(r, '다음 타석', 'pa', function () { stepOne(); }, 'btn gray'); btn(r, VW.speed + '배속', 'speed', speedUp, 'btn gray'); }
    r = box(pad, 'div', 'mg-row'); btn(r, '승부처까지', 'mom', untilMoment, 'btn'); btn(r, '이닝 끝까지', 'half', untilHalf, 'btn gray'); btn(r, '끝까지 맡기기', 'end', toEnd, 'btn gray');
    var me = m.t[s], r2 = box(pad, 'div', 'mg-row'); if (off !== s) { btn(r2, '투수 교체', 'tp', function () { ask('tp'); }, 'btn gold'); btn(r2, '고의4구', 'ibb', function () { stepOne('walk'); }, 'btn gray'); btn(r2, '전술 지시판', 'def', function () { ask('def'); }, 'btn gray'); }
    else { btn(r2, '대타', 'ph', function () { benchSheet(s, me.i % 9, '대타'); }, 'btn gold').disabled = !me.bench.length; btn(r2, '대주자', 'pr', function () { runSheet(s); }, 'btn gray').disabled = !m.bases.some(Boolean) || !me.bench.length; btn(r2, '번트', 'bunt', function () { stepOne('bunt'); }, 'btn gray').disabled = m.outs > 1 || !m.bases.some(Boolean); if(m.bases[0]&&!m.bases[1]&&m.bases[2])btn(r2,'1·3루 동시 도루','doubleSteal13',function(){stepOne('doubleSteal13');},'btn gray'); }
    viewPick(card(R, '보기 방식')); var g = card(R, '중계'); m.log.slice(-14).reverse().forEach(function (e) { para(g, e.i + '회' + (e.h ? '말' : '초') + ' · ' + evText(e), 'mg-line' + (e.runs ? ' warn' : '')); }); if (!m.log.length) para(g, '첫 타석을 기다리고 있어요.');
    var h = card(R, '우리 타순'); table(h, ['', '선수', '자리', '타수', '안타', '타점', '피로'], me.line.map(function (x, i) { var b = m.b[x.id] || {}; return [i + 1, name(x.id), POSK[x.pos] + (x.offField ? ' (수비 전)' : ''), b.ab || 0, b.h || 0, b.rbi || 0, Math.round(w.players[x.id].fat)]; }), function (i) { return off === s && i === me.i % 9; });
  }
  function sub(fn) { fn(); V.stop = ''; saveLive(); render(); }
  function penSheet(s) { tacticsSheet(s, 'P'); }
  function benchSheet(s, slot, what) { var t = m.t[s], x = t.line[slot], hint = what === '대타' ? MX.pinch(m, s) : null, l = t.bench.map(function (id) { return w.players[id]; }).sort(function (a, b) { return (b.id === hint) - (a.id === hint) || (what === '대주자' ? MX.runnerSpeed(b) - MX.runnerSpeed(a) : A.S.slotScore(T,b,'DH',true) - A.S.slotScore(T,a,'DH',true)); }); pickSheet(what + ': ' + name(x.id) + ' 자리', l, function (id) { sub(function () { MX.swapBat(m, s, slot, id); }); }, function (p) { var f = A.P.misfit(T, p, x.pos); return (p.id === hint ? '코치 추천 · ' : '') + '주력 ' + Math.round(MX.runnerSpeed(p)) + ' / 다음 수비 ' + POSK[x.pos] + (f > 2.5 ? '(낯선 자리)' : f > 1 ? '(서툰 자리)' : ''); }); }
  function defSheet(s) { tacticsSheet(s, 'C'); }
  function tacticsSheet(s, first) {
    if (!m || m.done || m.half === s || locked || V.scene) return;
    var base = m, startN = m.n, orig = m.t[s], initial = function () { return { pitcher: orig.p, line: orig.line.map(function (x) { return { id: x.id, pos: x.pos }; }) }; }, draft = initial(), selected = first, content, message = '', positionLocks={};
    function evidence(p) { return positionText(p,true) || '등록 포지션'; }
    function currentSlot() { return draft.line.findIndex(function (x) { return x.pos === selected; }); }
    function changeCount() { return (draft.pitcher !== orig.p ? 1 : 0) + draft.line.reduce(function (n, x, i) { return n + (x.id !== orig.line[i].id || x.pos !== orig.line[i].pos ? 1 : 0); }, 0); }
    function choose(pos) { selected = pos; message = ''; paint(); }
    function pin(next,idx,pos){var id=next.line[idx].id,locks=Object.assign({},positionLocks),ids=next.line.map(function(x){return x.id;});Object.keys(locks).forEach(function(k){if(k===id||locks[k]===pos||!ids.includes(k))delete locks[k];});locks[id]=pos;var assigned=autoFieldPositions(next.line,idx,pos,w.players,locks);if(!assigned)return null;next.line=assigned;return locks;}
    function applyDraft(next,idx,pos){var locks=positionLocks;if(Number.isInteger(idx)){locks=pin(next,idx,pos);if(!locks)return '수비 자리를 배정할 수 없어요.';}var check=MX.previewPlan(m,s,next);if(!check.ok)return check.error;draft=next;positionLocks=locks;message='';paint();return '';}
    function paint() {
      empty(content);
      var head = box(content, 'div', 'mg-tac-status'); add(head, el('b', '일시정지 · ' + m.inn + '회' + (m.half ? '말' : '초') + ' ' + m.outs + '아웃')); add(head, el('span', '예약 ' + changeCount() + '개 · ' + m.score[s] + ' : ' + m.score[1 - s]));
      para(content, '위치 카드를 선택하고 선수를 지정하세요. 투수와 야수 변경을 모아서 적용합니다.', 'muted small');
      var moving=moveGroup(content,'tactic',function(a,b){
        var next=JSON.parse(JSON.stringify(draft)),pitA=a.startsWith('pit:'),pitB=b.startsWith('pit:'),batA=a.startsWith('bench:'),batB=b.startsWith('bench:'),idx=null,pos=null;
        if(pitA||pitB){if(pitA&&pitB||(!pitA&&a!=='P')||(!pitB&&b!=='P'))return '투수와 불펜 후보를 선택하세요.';next.pitcher=(pitA?a:b).slice(4);}
        else if(batA||batB){if(batA&&batB)return '수비 자리와 벤치 선수를 선택하세요.';pos=batA?b:a;idx=next.line.findIndex(function(x){return x.pos===pos;});if(idx<0)return '야수 수비 자리를 선택하세요.';next.line[idx].id=(batA?a:b).slice(6);}
        else {if(a==='P'||b==='P')return '투수는 불펜에서 교체하세요.';idx=next.line.findIndex(function(x){return x.pos===a;});pos=b;if(idx<0||!next.line.some(function(x){return x.pos===pos;}))return '수비 자리를 다시 선택하세요.';}
        return applyDraft(next,idx,pos);
      });
      var grid = box(content, 'div', 'mg-tac-grid'), diamond = box(grid, 'div', 'mg-tac-field');
      var pitch = svg(diamond, 'svg', { viewBox: '0 0 360 340', 'aria-hidden': 'true', class: 'mg-tac-diamond' });
      svg(pitch, 'path', { d:'M180 310 L8 135 Q180 -30 352 135 Z', fill:'#275e50',stroke:'#b4e1cd','stroke-width':2 });
      svg(pitch, 'path', { d:'M180 294 L103 215 L180 136 L257 215 Z', fill:'#b48961' });
      svg(pitch, 'path', { d:'M180 272 L127 215 L180 158 L233 215 Z', fill:'#3c7862' });
      svg(pitch, 'path', { d:'M180 294 L8 135 M180 294 L352 135',stroke:'#d3f0de','stroke-width':2,fill:'none' });
      [[180,294],[103,215],[180,136],[257,215]].forEach(function(q){svg(pitch,'rect',{x:q[0]-6,y:q[1]-6,width:12,height:12,fill:'#eee6d6',transform:'rotate(45 '+q[0]+' '+q[1]+')'});});
      var coords = {LF:[20,18],CF:[50,9],RF:[80,18],SS:[29,36],'2B':[71,36],'3B':[15,57],'1B':[85,57],P:[50,58],C:[50,83],DH:[87,86]};
      Object.keys(coords).forEach(function (pos) { var i = draft.line.findIndex(function (x) { return x.pos === pos; }), id = pos === 'P' ? draft.pitcher : i >= 0 && draft.line[i].id; if (!id || !w.players[id]) return; var p = w.players[id], at = coords[pos], changed = pos === 'P' ? id !== orig.p : orig.line[i].id !== id || orig.line[i].pos !== pos;
        var slot=box(diamond,'div','mg-tac-pos-wrap');slot.style.left=at[0]+'%';slot.style.top=at[1]+'%';var b = btn(slot, '', 'tac-pos:' + pos, function () { choose(pos); }, 'mg-tac-pos' + (selected === pos ? ' selected' : '') + (changed ? ' pending' : '')); b.setAttribute('aria-pressed',selected === pos); b.setAttribute('aria-label',POSK[pos]+' '+p.name+' · '+evidence(p)); var position=add(b,el('span',pos + (changed ? ' / 변경' : '')));if(pos!=='P')markPositionFit(position,positionFits(p,pos)); add(b,el('b',p.name)); add(b,el('small',displayOvr(p) + ' · ' + Math.round(p.fat) + '%'));moving(slot,pos,p.name,slot);
      });
      var list = box(grid, 'div', 'mg-tac-choices'); add(list, el('h3', POSK[selected] + ' 선택')); var idx = currentSlot();
      if (selected === 'P') {
        var rel = MX.relief(m, s), ids = [orig.p].concat(orig.pen.filter(function(id){return w.players[id] && !w.players[id].inj;}));
        ids.forEach(function (id) { var p = w.players[id], row=box(list,'div','mg-tac-choice-row'),b = btn(row,'','tac-pit:'+id,function(){draft.pitcher=id;message='';paint();},'mg-tac-choice'+(draft.pitcher===id?' selected':'')); b.setAttribute('aria-pressed',draft.pitcher===id); add(b,el('b',p.name)); add(b,el('span',(id===orig.p?'현재 등판':id===rel?'코치 추천':'불펜')+' · 피로 '+Math.round(p.fat)+' · 종합 '+displayOvr(p)));moving(row,'pit:'+id,p.name); });
      } else if (idx >= 0) {
        add(list,el('p','타순 '+(idx+1)+'번은 유지 · 현재 '+name(draft.line[idx].id),'muted small'));
        var original = orig.line[idx].id, used = new Set(draft.line.map(function(x){return x.id;})), picks = [{ id: original, restore:true }].concat(draft.line.map(function(x,j){return {id:x.id,slot:j};}).filter(function(x){return x.slot!==idx;}), orig.bench.filter(function(id){return !used.has(id)&&w.players[id]&&!w.players[id].inj;}).map(function(id){return {id:id};}));
        picks.sort(function(a,b){return (a.restore?-1:b.restore?1:0)|| A.P.misfit(T,w.players[a.id],selected)-A.P.misfit(T,w.players[b.id],selected);});
        picks.forEach(function(x){var p=w.players[x.id], f=A.P.misfit(T,p,selected), isSwap=Number.isInteger(x.slot),row=box(list,'div','mg-tac-choice-row'),b=btn(row,'','tac-bat:'+x.id+':'+(isSwap?x.slot:'bench'),function(){var next=JSON.parse(JSON.stringify(draft)),at=isSwap?x.slot:idx;if(!isSwap)next.line[idx].id=x.id;var error=applyDraft(next,at,selected);if(error){message=error;paint();}},'mg-tac-choice'); markPositionFit(add(b,el('b',p.name)),positionFits(p,selected));add(b,el('span',(x.restore?'원래 타순 선수':isSwap?draft.line[x.slot].pos+' 위치 이동':'벤치 투입')+' / '+positionText(p,false)));if(!isSwap&&!x.restore)moving(row,'bench:'+x.id,p.name);});
      }
      var check = box(content,'div','mg-tac-review'); add(check,el('h3','예약 변경 사항')); if (!changeCount()) para(check,'아직 예약한 변경이 없어요.','muted'); if (draft.pitcher !== orig.p) para(check,'투수: '+name(orig.p)+' → '+name(draft.pitcher));
      draft.line.forEach(function(x,i){var o=orig.line[i];if(x.id!==o.id||x.pos!==o.pos)para(check,(i+1)+'번 '+name(o.id)+' '+o.pos+' → '+name(x.id)+' '+x.pos);});
      var feedback=para(content,message,'bad small');feedback.setAttribute('role','status');var foot=box(content,'div','mg-row mg-tac-actions');btn(foot,'초기화','tac-reset',function(){draft=initial();positionLocks={};message='';paint();},'btn gray');btn(foot,'취소','tac-cancel',closeSheet,'btn gray');var apply=btn(foot,'변경 적용 ('+changeCount()+')','tac-apply',function(){
        if (locked||m!==base||m.n!==startN||m.done||m.half===s||!owner()) { message='경기 상황이 바뀌었거나 다른 창이 열렸어요. 전술판을 다시 열어 주세요.';paint();return; }
        var r=MX.applyPlan(m,s,draft);if(!r.ok){message=r.error;paint();return;} V.stop='';note='전술 변경을 적용했어요';saveLive();closeSheet();render();hud();
      },'btn primary');apply.disabled=!changeCount();
    }
    openSheet('전술 지시판',function(d){d.classList.add('mg-tactics');content=box(d,'div','mg-tac-content');paint();});
  }
  function resultView() {
    var r = V.result, g = r.m, s = g.t[0].club === w.me ? 0 : 1, d = g.score[s] - g.score[1 - s], cols = box(main, 'div', 'mg-cols'), L = box(cols, 'div'), R = box(cols, 'div'), c = card(L); add(c, el('h1', d > 0 ? '승리' : d < 0 ? '패배' : '무승부', d > 0 ? 'ok' : d < 0 ? 'bad' : ''));
    var resultLine=add(c,el('p',null,'mg-final'));teamLink(resultLine,g.t[0].club,cname(g.t[0].club));add(resultLine,el('span',' '+g.score[0]+' : '+g.score[1]+' '));teamLink(resultLine,g.t[1].club,cname(g.t[1].club));if(g.inn>9)add(resultLine,el('span',' (연장 '+g.inn+'회)')); var q = g.dec || {}; if (!q.tie) para(c, '승 ' + name(q.w) + ' · 패 ' + name(q.l) + (q.sv ? ' · 세 ' + name(q.sv) : ''));
    if (r.hurt.length) para(c, '부상: ' + r.hurt.filter(function (id) { return w.players[id]; }).map(function (id) { return name(id) + '(' + cname(w.players[id].club) + ')'; }).join(', '), 'warn'); btn(c, '계속', 'next', function () { V.result = null; V.ev = null; V.tab = 'home'; render(true); }, 'btn primary mg-main');
    var a = g.t[s], b = card(R, '우리 타자'); table(b, ['선수', '타수', '안타', '홈런', '타점', '볼넷', '삼진'], a.line.map(function (x) { return x.id; }).concat(a.out.map(function (x) { return x[0]; })).map(function (id) { var l = g.b[id] || {}; return [name(id), l.ab || 0, l.h || 0, l.hr || 0, l.rbi || 0, l.bb || 0, l.so || 0]; }), null, 'mg-names');
    var p = card(R, '우리 투수'); table(p, ['선수', '이닝', '투구', '안타', '실점', '삼진', '볼넷'], a.arms.map(function (x) { var l = g.q[x.id] || {}; return [name(x.id), ip(l.outs || 0), a.pc[x.id] || 0, l.h || 0, l.er || 0, l.so || 0, l.bb || 0]; }), null, 'mg-names');
  }
  function reviewView() {
    var r = w.review, cols = box(main, 'div', 'mg-cols'), L = box(cols, 'div'), R = box(cols, 'div'), c = card(L, w.year + ' 시즌 결산'); add(c, el('h1', r.res)); para(c, club[w.me].name + ' 정규시즌 ' + r.rank + '위 · ' + rec(w.clubs[w.me]) + ' · 목표 ' + r.goal + '위 이상'); para(c, '우승: ' + club[r.champ].name); meter(c, '구단 신뢰', r.trust, 100, r.trust < 25 ? 'bad' : ''); para(c, '시즌 전 ' + r.was + '에서 ' + r.trust + (r.trust <= T.board.fire ? '이 됐어요. 구단이 감독을 바꾸기로 했어요.' : '이 됐어요.'));
    btn(c, r.trust <= T.board.fire ? '결과 받아들이기' : '다음 시즌 준비하기', 'close', function () { act(function () { A.closeYear(w); V.tab = 'home'; V.sub = {}; }); host.scrollTop = 0; }, 'btn primary mg-main');
    var t = card(R, '개인 타이틀'); table(t, ['부문', '선수', '구단', '기록'], r.titles.map(function (x) { return [x.t, x.n, cname(x.c), x.k === 'avg' ? rate(x.v) : x.k === 'era' ? x.v.toFixed(2) : x.v]; }), function (i) { return r.titles[i].c === w.me; },null,r.titles.map(function(x){var p=A.list(w,x.c).find(function(p){return p.name===x.n;});return p&&p.id;}),r.titles.map(function(x){return x.c;}),2);
    var g = card(R, '우리 선수 성적'); r.mine.map(function (id) { return w.players[id]; }).filter(Boolean).sort(byOvr).forEach(function (p) { prow(g, p); });
  }
  function firedView() { var c = card(main, '감독 해임'); para(c, '구단 신뢰가 0이 됐어요. 새 감독을 찾는 구단이 있어요. 지금까지의 리그는 그대로 이어져요.'); A.jobs(w).forEach(function (id) { btn(c, club[id].name + ' 맡기', 'job:' + id, function () { act(function () { A.takeJob(w, id); V.tab = 'home'; return club[id].name + ' 감독이 됐어요'; }); }, 'btn primary mg-wide'); }); }

  // ---- 열고 닫기 ----
  function build() {
    host = doc.createElement('div'); host.id = 'managerHost'; host.setAttribute('style', 'position:fixed;left:0;top:0;right:0;bottom:var(--sn-android-nav-bottom, 0px);z-index:9500;overflow-y:auto;-webkit-overflow-scrolling:touch');
    var sr = host.attachShadow({ mode: 'open' }), st = doc.createElement('style'); st.textContent = CSS + "\n/* Existing manager layout, with more legible club/trust/budget information. */\n.mg-choose-club .mg-grid{gap:10px}\n.mg-choose-club .mg-club{min-height:100px;justify-content:center;padding:12px 10px;line-height:1.3;box-sizing:border-box}\n.mg-choose-club .mg-club b{font-size:clamp(15px,4vw,19px);line-height:1.2;margin-bottom:5px;word-break:keep-all}\n.mg-choose-club .mg-club span{font-size:12px;opacity:1;text-align:left;line-height:1.35}\n.mg-choose-club .mg-club:focus-visible{outline:2px solid var(--k-title);outline-offset:2px}\n.mg-choose-club .mg-club:active{transform:translateY(1px)}\n.mg-shell .mg-stats b{font-variant-numeric:tabular-nums;font-weight:700}\n.mg-shell .mg-next b{font-weight:700}\n.mg-shell [data-view=\"home\"] .mg-row .btn{min-height:44px;word-break:keep-all}\n@media(max-width:359px){.mg-choose-club .mg-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}.mg-choose-club .mg-club{padding:9px 6px}.mg-choose-club .mg-club span{font-size:11px}}\n" + "\n/* First proposal palette, existing career/manager screens and functions. */\n:host(:not([data-theme=excel])) .career-shell{background:#081719;color:#fff5d7}\n:host(:not([data-theme=excel])) .career-bar{background:#081719!important;border:0!important;color:#fff5d7;padding-top:13px;padding-bottom:13px}\n:host(:not([data-theme=excel])) .career-bar .btn{border:0!important;box-shadow:none!important;background:none!important;color:#c0cec5!important}\n:host(:not([data-theme=excel])) .career-app:is([data-view=start],[data-view=make],[data-view=type],.mg-choose-club){background:linear-gradient(180deg,#081719de,#081719f5 65%),var(--n9-first-portrait,none) center top/100% auto no-repeat #081719;color:#fff5d7}\n:host(:not([data-theme=excel])) .career-app:is([data-view=start],[data-view=make],[data-view=type],.mg-choose-club) h1{font-weight:900!important;font-size:clamp(27px,6vw,40px)!important;color:#fff5d7!important;letter-spacing:-.04em;text-align:left}\n:host(:not([data-theme=excel])) .career-app:is([data-view=start],[data-view=make],[data-view=type],.mg-choose-club) h2{color:#f6cf68!important;font-weight:700!important}\n:host(:not([data-theme=excel])) .career-app:is([data-view=start],[data-view=make],[data-view=type],.mg-choose-club) .muted{color:#b7c9c0!important}\n:host(:not([data-theme=excel])) .career-app[data-view=start] .row:has([data-act^=role-]){display:flex!important;flex-direction:column}\n:host(:not([data-theme=excel])) .career-app[data-view=start] [data-act^=role-]{width:100%;text-align:left;background:none!important;border:0!important;border-radius:0!important;box-shadow:none!important;color:#fff5d7!important;font-weight:800;font-size:26px!important;padding:14px 8px!important;min-height:56px}\n:host(:not([data-theme=excel])) .career-app[data-view=start] [data-act^=role-]:hover{color:#f6cf68!important}\n:host(:not([data-theme=excel])) .career-app[data-view=make] .career-setup-choice{background:#18312e!important;color:#fff5d7!important;border:0!important;border-radius:0!important;box-shadow:none!important}\n:host(:not([data-theme=excel])) .career-app[data-view=make] .career-setup-choice[aria-pressed=true]{background:#e9c46a!important;color:#17202a!important}\n:host(:not([data-theme=excel])) .career-app[data-view=make] .career-setup-value{background:#18312e!important;color:#fff5d7!important;border:0!important;border-radius:0!important}\n:host(:not([data-theme=excel])) .career-app:is([data-view=start],[data-view=make]) input:not([type=checkbox]){background:#18312e!important;color:#fff5d7!important;border:0!important;border-radius:0!important}\n:host(:not([data-theme=excel])) .career-app[data-view=make] .head{background:#18312e99;padding:15px 0}\n:host(:not([data-theme=excel])) .mg-choose-club>.card{background:none!important;border:0!important;box-shadow:none!important;padding:5px 0 12px!important}\n:host(:not([data-theme=excel])) .mg-choose-club .mg-club{background:#19352fa0!important;border:0!important;border-left:4px solid var(--n9-team,#456558)!important;border-radius:0!important;color:#fff5d7!important;box-shadow:none!important}\n:host(:not([data-theme=excel])) .mg-choose-club .mg-club b{font-size:18px!important;font-weight:800}\n:host(:not([data-theme=excel])) .mg-choose-club .mg-club span{color:#b7c9c0;font-size:12px}\n:host(:not([data-theme=excel])) .career-app[data-view=home]{background:#0b201e}\n:host(:not([data-theme=excel])) .career-app[data-view=home] .card{background:#142b28!important;border-color:#2e4640!important;box-shadow:none!important}\n:host(:not([data-theme=excel])) .career-app[data-view=home] .btn{box-shadow:none!important;border-radius:2px!important}\n:host(:not([data-theme=excel])) .career-app[data-view=home] .btn.gold{background:#f6cf68!important;color:#10201c!important;text-shadow:none!important}\n:host(:not([data-theme=excel])) .career-bottom-nav{background:#081719!important}\n:host(:not([data-theme=excel])) .career-bottom-tab.on{color:#f6cf68!important}\n" + "/* Signature Nine first proposal · management and league pages only. The live match and Excel theme keep their own presentation. */\n:host(:not([data-theme=excel])) .mg-first-menu{\n --k-bg:#081719;--k-fg:#fff5d7;--k-app:#0a1b1b;--k-title:#f6cf68;--k-muted:#bacbc3;--k-panel:#132927;--k-tbl:#102522;--k-line:#29423c;--k-th:#adbfba;--k-hi:#f6cf68;--k-accent:#f6cf68;--k-input:#18312e;--k-bar:#081719;--k-pick:#f6cf6815;--k-stroke:transparent;--k-same:#b8c7c0;\n background:#081719!important;color:#fff5d7;font-family:'Noto Sans KR',system-ui,'Apple SD Gothic Neo','Malgun Gothic',sans-serif!important;\n}\n:host(:not([data-theme=excel])) .mg-first-menu .career-bar{min-height:64px;background:#081719!important;border:0!important;box-shadow:none!important;padding:12px 20px;gap:10px}\n:host(:not([data-theme=excel])) .mg-first-menu .career-bar .btn{font-size:13px!important;color:var(--k-muted)!important;border:0!important;background:none!important;box-shadow:none!important;text-shadow:none!important;padding:6px 0!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-bar b{font-size:22px!important;font-weight:850!important;color:#fff5d7!important;letter-spacing:-.06em!important;text-shadow:none!important}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-bar-context{font-size:12px;color:var(--k-muted)}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app{background:linear-gradient(180deg,#081719dc 0px,#081719e6 180px,#081719 385px),var(--n9-first-portrait,none) center top /100% auto no-repeat #081719!important;padding:18px 22px calc(28px + env(safe-area-inset-bottom,0px));color:var(--k-fg)}\n:host(:not([data-theme=excel])) .mg-first-menu.mg-with-nav .career-app{padding-bottom:82px}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .card,\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-depth-group{--k-fg:#fff5d7;--k-muted:#bacbc3;--k-title:#f6cf68;--k-hi:#f6cf68;--k-stroke:transparent;background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important;color:var(--k-fg)!important;padding:12px 0 18px!important;margin:0 0 16px}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .card+.card{border-top:1px solid #bacbc32b!important;padding-top:20px!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app h1{align-self:start;font-size:clamp(27px,6vw,39px)!important;color:#fff5d7!important;font-weight:850!important;line-height:1.12;letter-spacing:-.055em;text-shadow:none!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app h2{font-size:clamp(22px,5.5vw,30px)!important;font-weight:850!important;line-height:1.25;color:#fff5d7!important;letter-spacing:-.045em;margin:0 0 16px;text-shadow:none!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app h3,\n:host(:not([data-theme=excel])) .mg-first-menu .career-app h4{font-size:16px!important;line-height:1.4;font-weight:750!important;color:#f6cf68!important;margin:18px 0 8px;letter-spacing:-.025em;text-shadow:none!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .muted{color:var(--k-muted)!important;line-height:1.55}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .warn{color:#f6cf68!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .ok{color:#99d4ab!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mid{color:#f6cf68!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .bad{color:#ff9183!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .btn,\n:host(:not([data-theme=excel])) .mg-first-menu .mg-with-nav .btn{border:0!important;border-radius:0!important;box-shadow:none!important;text-shadow:none!important;-webkit-text-stroke:0!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .btn{background:transparent!important;color:var(--k-fg)!important;font-weight:650!important;padding:9px 6px;min-height:44px;text-align:left;font-size:14px}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .btn.gold,\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .btn.primary{color:#f6cf68!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .btn.gold{background:none!important;color:#f6cf68!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .btn.gray,\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .btn.ghost{color:var(--k-muted)!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .btn.danger{color:#ff9183!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .btn:disabled{opacity:.45;filter:none}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app :is(.btn,.mg-tap,.mg-community-post,.mg-link):not(:disabled):hover{color:#f6cf68!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app :is(.btn,.mg-tap,.mg-community-post,.mg-link):focus-visible,:host(:not([data-theme=excel])) .mg-first-menu .mg-nav button:focus-visible{outline:2px solid #f6cf68!important;outline-offset:2px!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-main{font-size:clamp(20px,5.5vw,28px)!important;letter-spacing:-.04em;font-weight:850!important;position:relative;padding:6px 27px 6px 0!important;text-align:right;margin:16px 0!important;min-height:56px!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-main:after{content:'→';position:absolute;right:0;top:50%;transform:translateY(-50%);font-size:.82em}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-wide:not(.mg-main){border-bottom:1px solid #bacbc32b!important;padding:8px 22px 8px 0!important;margin:5px 0 9px!important;position:relative}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-wide:not(.mg-main):after{content:'→';position:absolute;right:2px;top:50%;transform:translateY(-50%);color:inherit}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-row{gap:4px}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-row .btn:not(.mg-main){text-align:center}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-chips{gap:0 18px;border-bottom:1px solid #bacbc329; margin:14px 0 18px}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-chip{opacity:1!important;color:var(--k-muted)!important;text-align:center;min-height:46px;padding:7px 0!important;outline:0!important;white-space:nowrap!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-chip[aria-pressed=true]{color:#f6cf68!important;font-weight:850!important;position:relative}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-chip[aria-pressed=true]:after{content:'';position:absolute;bottom:3px;width:15px;height:2px;background:#f6cf68;left:calc(50% - 7.5px)}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-chip:focus-visible{outline:2px solid #f6cf68!important;outline-offset:2px!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-select{border:0!important;border-radius:0!important;background:#18312eaa!important;color:#fff5d7!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-select option{background:#18312e;color:#fff5d7}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-toggle input,\n:host(:not([data-theme=excel])) .mg-first-menu .career-app input[type=checkbox],\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-range{accent-color:#f6cf68}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-stats{gap:5px 18px;margin:19px 0 24px}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-stats div{border-top:1px solid #bacbc335;padding-top:10px}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-stats b{font-size:22px;font-weight:750;font-variant-numeric:tabular-nums;color:#fff5d7}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-stats b.bad{color:#ff9183!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-rank b{font-size:30px;font-weight:800;color:#f6cf68}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-next{margin-top:18px}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-next b{font-size:19px;font-weight:800}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-prow{border-top-color:#bacbc32b;padding:10px 2px}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-prow .mg-name b{font-weight:700}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-prow[aria-pressed=true]{color:#f6cf68!important;background:#f6cf680c!important;box-shadow:inset 3px 0 #f6cf68!important;padding-left:10px}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-tag{background:transparent;border:0;border-radius:0;color:var(--k-muted);padding:1px 2px;font-weight:600}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-tag.on{color:#f6cf68}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-ovr b{font-weight:750;font-variant-numeric:tabular-nums}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-depth-field{border:0;border-radius:0;background:radial-gradient(ellipse at 50% 30%,#2c5b46,#16382c 73%)}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-depth-slot{box-shadow:none;border-radius:0;border:0;border-bottom:2px solid #658470;background:#0c2723d9;color:#fff5d7}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-depth-slot.farm{border-bottom:2px dashed #c7bb7a}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-depth-slot.caution{border-bottom-color:#f6cf68}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-depth-group{margin-bottom:0!important;padding:5px 0 12px!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-depth-summary>div,\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-training-overview>div,\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-fa-rules>div,\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-cap-summary,\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-deal div{border:0;border-radius:0;background:transparent;border-top:1px solid #bacbc333;padding-top:10px}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-fa-quota{border-radius:0;background:#17312a;color:#fff5d7}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-training-summary{border-radius:0;background:#17312a}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-community-post{padding:15px 0;gap:5px;border-bottom:1px solid #bacbc332}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-community-post strong{font-size:16px;font-weight:750;color:#fff5d7}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-post-preview{color:var(--k-muted);opacity:1}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .scroll table{background:#08171966!important;color:#fff5d7!important;border:0!important;border-radius:0!important;box-shadow:none!important;font-variant-numeric:tabular-nums}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .scroll th{background:#18312e!important;color:#bacbc3!important;font-weight:650!important;border:0!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .scroll tr td{background:transparent!important;color:#fff5d7!important;border-color:#bacbc31f}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .scroll tr.me td{color:#f6cf68!important;font-weight:800!important;background:#f6cf6812!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-training-members label{border-bottom:1px solid #bacbc31c}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-msg{border:0;border-radius:0;background:#f6cf6812;color:#f6cf68}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-nav{background:#081719!important;border-color:#bacbc32b!important;padding-top:2px;gap:0}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-nav .career-bottom-tab{background:none!important;box-shadow:none!important;border:0!important;border-radius:0!important;color:#bacbc3!important;font-size:clamp(11px,3.2vw,14px)!important;font-weight:650;position:relative}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-nav .career-bottom-tab.on{color:#f6cf68!important;font-weight:850!important}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-nav .career-bottom-tab.on:before{content:'';width:15px;height:2px;position:absolute;top:0;left:calc(50% - 7.5px);background:#f6cf68}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-back{background:#0009}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-sheet{background:#0d2421!important;border:0!important;border-radius:0!important;box-shadow:none!important;color:#fff5d7!important;--k-fg:#fff5d7;--k-title:#f6cf68;--k-muted:#bacbc3}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-sheet h2{font-weight:800!important;color:#fff5d7!important;text-shadow:none!important}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-sheet .btn{background:transparent!important;border:0!important;border-radius:0!important;color:#fff5d7!important;box-shadow:none!important;text-shadow:none!important}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-sheet .btn:is(.primary,.gold,.on){color:#f6cf68!important}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-sheet .btn.danger{color:#ff9183!important}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-sheet .mg-select{background:#18312e!important;border:0!important;border-radius:0!important;color:#fff5d7!important}\n\n/* Team choice: first-proposal team identity, rank and figures in flat rows. */\n:host(:not([data-theme=excel])) .mg-first-menu .mg-choose-club .mg-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 22px;margin-top:6px}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-choose-club .mg-club{background:transparent!important;border:0!important;border-bottom:1px solid #bacbc32b!important;padding:12px 0!important;min-height:124px;gap:5px}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-choose-club .mg-club .mg-club-mark{display:grid;place-items:center;width:37px;height:37px;min-width:37px;border-radius:50%;background:var(--n9-team,#375d51);color:var(--n9-team-ink,#fff5d7)!important;font-size:11px;font-weight:800;text-align:center}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-choose-club .mg-club .mg-club-head{display:flex;align-items:center;width:100%;gap:8px}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-choose-club .mg-club b{font-size:15px!important;font-weight:800!important;line-height:1.25;margin:0;word-break:keep-all}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-choose-club .mg-club .mg-team-figures{display:grid;grid-template-columns:1fr;gap:2px;margin-top:2px;width:100%}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-choose-club .mg-club .mg-team-figures span{font-size:12px;line-height:1.35;color:var(--k-muted)!important}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-choose-club .mg-club .mg-team-figures span:first-child{color:#f6cf68!important;font-weight:750}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-choose-club .mg-club:active{transform:translateY(1px)}\n@media(min-width:720px) and (min-height:481px){\n :host(:not([data-theme=excel])) .mg-first-menu .career-bar{padding-inline:32px;min-height:64px}\n :host(:not([data-theme=excel])) .mg-first-menu .career-app{padding:32px 35px 35px;background:linear-gradient(100deg,#081719f7,#081719df 45%,#081719c9),var(--n9-first-bg,none) center top /cover no-repeat #081719!important}\n :host(:not([data-theme=excel])) .mg-first-menu.mg-with-nav{grid-template-columns:clamp(145px,17vw,210px) minmax(0,1fr)}\n :host(:not([data-theme=excel])) .mg-first-menu .mg-nav{top:64px;height:calc(100dvh - 64px - var(--sn-android-nav-bottom,0px));padding:24px 0 24px 20px}\n :host(:not([data-theme=excel])) .mg-first-menu .mg-nav .career-bottom-tab{font-size:17px!important;padding:12px 0 12px 22px;min-height:54px;text-align:left}\n :host(:not([data-theme=excel])) .mg-first-menu .mg-nav .career-bottom-tab.on:before{content:'/';left:4px;top:calc(50% - 11px);width:auto;height:auto;background:none;color:#f6cf68;font-size:20px;font-weight:900}\n :host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-cols{gap:35px}\n :host(:not([data-theme=excel])) .mg-first-menu .career-app .card+.card{padding-top:24px!important}\n :host(:not([data-theme=excel])) .mg-first-menu .mg-choose-club .mg-grid{grid-template-columns:repeat(4,minmax(0,1fr));gap:14px 30px;max-width:1100px}\n :host(:not([data-theme=excel])) .mg-first-menu .mg-choose-club .mg-club{min-height:124px}\n :host(:not([data-theme=excel])) .mg-first-menu .mg-choose-club .mg-club b{font-size:18px!important}\n}\n@media(max-width:360px){\n :host(:not([data-theme=excel])) .mg-first-menu .career-app{padding-inline:14px}\n :host(:not([data-theme=excel])) .mg-first-menu .mg-choose-club .mg-grid{gap:10px 14px}\n :host(:not([data-theme=excel])) .mg-first-menu .mg-choose-club .mg-club .mg-club-mark{width:32px;height:32px;min-width:32px;font-size:10px}\n :host(:not([data-theme=excel])) .mg-first-menu .mg-choose-club .mg-club b{font-size:13px!important}\n}\n\n:host([data-theme=excel]) .mg-club-head,:host([data-theme=excel]) .mg-team-figures{display:contents}:host([data-theme=excel]) .mg-club-mark{display:none}\n\n/* Preserve all compact dashboard values on one line at narrow screen widths. */\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-stats b{white-space:nowrap}\n@media(max-width:570px){\n :host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-stats{column-gap:10px}\n :host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-stats div{min-width:0}\n :host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-stats b{font-size:clamp(15px,4.65vw,20px);letter-spacing:-.035em}\n}\n"; st.textContent += "\n:host(:not([data-theme=excel])) .mg-shell,:host(:not([data-theme=excel])) .mg-shell :is(button,a,input,select,textarea,h1,h2,h3,h4,b,small,span,p,td,th,label,summary){font-family:var(--n9-korean-font,'Noto Sans KR','Apple SD Gothic Neo','Malgun Gothic','Noto Sans CJK KR',system-ui,sans-serif)!important;-webkit-text-stroke:0!important}\n:host(:not([data-theme=excel])) .mg-shell :is(.mg-line,.mg-ev,.mg-community-post,.mg-sheet p){overflow-wrap:anywhere;word-break:keep-all}\n:host(:not([data-theme=excel])) .mg-shell :is(.mg-community-post,.mg-line,.mg-ev){line-height:1.5}\n"; st.textContent += "\n.mg-series{margin:12px 0 0;padding:6px 0 0;border-top:1px solid #839c8b44}\n.mg-series summary{display:flex;align-items:center;min-height:44px;cursor:pointer;font-weight:700;color:var(--k-title);list-style:none}\n.mg-series summary::after{content:'+';margin-left:auto;color:inherit}\n.mg-series[open] summary::after{content:'−'}\n.mg-series-row{display:grid;grid-template-columns:minmax(78px,1fr) minmax(54px,.9fr) minmax(64px,1fr);align-items:center;gap:6px;min-height:36px;font-size:12px}\n.mg-series-row small{text-align:right;opacity:.78}\n"; sr.appendChild(st); shell = box(sr, 'div', 'career-shell mg-shell'); var bar = box(shell, 'div', 'career-bar'); btn(bar, '← 시작 화면', 'exit', close, 'btn gray'); add(bar, el('b', '감독모드')); barContext=add(bar,el('span','','mg-bar-context')); settingsButton=btn(bar,'설정','manager-settings',managerSettingsSheet,'btn gray mg-small');
    main = box(shell, 'main', 'career-app'); nav = box(shell, 'nav', 'career-bottom-nav mg-nav'); nav.setAttribute('aria-label', '감독모드 메뉴'); TABS.forEach(function (t) { btn(nav, t[1], 'tab:' + t[0], function () { go(t[0]); }, 'career-bottom-tab'); });
    shell.addEventListener('keydown', function (e) { if (e.key === 'Escape' && sheet) { e.stopPropagation(); closeSheet(); } }); doc.body.appendChild(host);
    doc.addEventListener('visibilitychange', function () { if (!doc.hidden && !idle()) resume(); });
    window.addEventListener('storage', function (e) { if (host.style.display !== 'none' && e.key === TAB && e.newValue && e.newValue !== tabId) lock(); });
    var de = doc.documentElement, sync = function () { var t = de.getAttribute('data-theme') || ''; host.setAttribute('data-theme', /^(classic|v4|mc|night|excel)$/.test(t) ? t : 'v4'); }; sync(); new MutationObserver(sync).observe(de, { attributes: true, attributeFilter: ['data-theme'] });
  }
  function open() { if (!host) build(); else if (host.style.display !== 'none') return host; host.style.display = 'block'; claim(); V = fresh(); read(); render(true); main.setAttribute('data-ready', '1'); return host; }
  function close() { if (!host) return; if (V.busy) halt(); closeSheet(); quiet(); host.style.display = 'none'; }
  window.ManagerMode = { open: open, close: close };
  window.ManagerMode.validateProgress = function(values){var r=C.save.load(values[0],A);if(!r.ok)return false;if(values[1]===null)return true;var g=A.mine(r.value),live=g?C.save.loadMatch(values[1],r.value,A):{ok:false};return live.ok&&live.value.seed===A.matchSeed(r.value,g.h,r.value.phase==='post');};
})();
