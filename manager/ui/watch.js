/* 감독모드 관전: 본게임 경기 화면을 빌려 타석 하나를 그대로 재생한다.
   결과는 manager/core가 이미 정했다. 여기서는 새로 판정하지 않고, 공 목록과 타구(out)를 본게임 연출 함수에 넘긴다.
   본게임 함수는 재생하는 동안(on)만 바꿔 끼우고, 끝나면 모드와 이어하기 저장을 그대로 돌려놓는다. */
var Watch = (function () {
  'use strict';
  function pg() { return globalThis.N9PitchGrade; }
  function pitchName(c) { return pg().label(c.id || c.label || 'ff'); }
  var COVER = { 1: ['1B', 'P', '2B'], 2: ['2B', 'SS'], 3: ['3B', 'SS'], 4: ['C', 'P'] };
  var on = false, hooked = false, keep = null, seed = '', S = null, ids = {}, speed = 1, last = 0, X = null, bar = null, style = null, mix = null, mixKey = '';
  function ready() { try { return typeof startGame === 'function' && typeof startPitch === 'function' && typeof startHit === 'function' && typeof PITCHES !== 'undefined' && !NET.on; } catch (e) { return false; } }
  function hook(n, f) { var old = page[n]; if (typeof old !== 'function') throw Error('본게임 함수 없음: ' + n); page[n] = function () { return on ? f.call(this, old, arguments) : old.apply(this, arguments); }; }
  function hooks() {
    if (hooked) return; hooked = true;
    hook('update', tick); hook('runPlan', function (o, a) { return plan(a[0]); }); hook('buildPlay', build); hook('mkThrow', function (o, a) { return legs(a[0]); });
    hook('errRoll', function () { return S && S.out.ev.res === 'E'; }); hook('iffOK', function () { return false; }); hook('n9PlanRetouch', function () { return null; }); hook('bobble', function () { return false; });
    // 감독모드는 2027년부터라 이름 앞의 카드 연도를 떼고 보여 준다
    ['n9LineupName', 'n9HudName'].forEach(function (n) { hook(n, function (o, a) { return typeof a[0] === 'string' ? a[0] : a[0] ? a[0].name : ''; }); }); hook('n9TeamName', function (o, a) { return String(a[0] == null ? '' : a[0]); });
    // The base-game HUD is reused here, but opponent scouting must not reveal values
    // via its inline card, hover titles, or More Details dialog. Engine objects stay intact.
    hook('n9CardItems', function(o,a){var items=scoutItems(a[0]);return items===null?o.apply(this,a):items;});
    hook('n9CardInline', function(o,a){var items=scoutItems(a[0]);if(items===null)return o.apply(this,a);return '<div class="n9-card-fields">'+items.join('')+'</div>';});
    hook('n9PitchChips',function(o,a){return scoutItems(a[0])===null?o.apply(this,a):'<p>구종 정보 비공개</p>';});
    hook('traitsOf', function () { return []; }); ['saveLive', 'tacticModal', 'n9TacKey', 'cleaningReload'].forEach(function (n) { hook(n, function () { }); });
  }

  function scoutItems(obj){
    if(!X||!X.scouting)return null;
    var id=Object.keys(ids).find(function(k){return ids[k]===obj;});
    // During the initial legacy startGame HUD render, IDs are not linked yet.
    // Do not expose transient raw stats until the actual manager player is resolved.
    if(!id)return ['<span>선수 정보 확인 중</span>'];
    var view=X.scouting(X.get(id));if(!view)return null;
    var labels={contact:'컨택',power:'파워',speed:'주력',control:'제구',stuff:'구위',velo:'구속',stamina:'체력',acceleration:'순발력',fieldReaction:'수비 반응',catching:'포구력',throwPower:'송구력',fieldRange:'수비 범위',tempo:'완급조절',pickoff:'견제',mental:'멘탈',potential:'잠재 능력'};
    return ['<span>종합 <b>'+String(view.current??'–')+'</b></span>'].concat(view.rows.map(function(x){return '<span>'+labels[x.id]+' <b'+(x.color?' style="color:'+x.color+'"':'')+'>'+x.text+'</b></span>';}));
  }

  // 관전 중에는 본게임 단축키(타격·투구·작전 창)를 막는다. 하단 바 버튼은 그대로 쓴다
  window.addEventListener('keydown', function (e) { if (on && !(e.target && e.target.closest && e.target.closest('#mgWatch,#managerHost'))) { if (e.key !== 'Tab') e.stopImmediatePropagation(); } }, true);

  // ---- 들어가고 나오기 ----
  function natural(p) { return [...new Set([p.pos].concat(p.positions || [], p.trainedPositions || [], p.nat || []))]; }
  // The manager simulation owns pitch usage/quality. Watch objects receive a
  // copy of its active repertoire, not a fresh name-based native DB lookup.
  function activeMix(p) {
    var rows=globalThis.ManagerCore.players.activePitches(p);
    return rows.map(function(q){var e=pg().effective(p,q.n,{rows:rows});return {n:q.n,v:q.v,u:q.u,g:e.grade,grade:e.grade,source:q.source};});
  }
  function syncPitch(p,o) {
    var rows=activeMix(p);
    o.arsenal=rows.map(function(q){return Object.assign({},q);});
    o.pitchRepertoire=rows.map(function(q){return Object.assign({},q);});
    // Existing unique and chosen traits were already applied by the sim.
    o.pitchOwnedTraits=[];o.dbTraits=[];o.cardTraits=[];o.traitSlots=[];o.traits=[];
    delete o.careerUnique;
  }
  function row(p) { globalThis.ManagerCore.players.statProfile.ensure(p);var r=p.isP ? { statProfile:p.statProfile,isP:true,name:p.name,hand:p.hand==='L'?'L':'R',arm:['over','three','side','under'].includes(p.arm)?p.arm:'over',velo:p.velo,control:p.control,stuff:p.stuff,stamina:p.stamina,role:p.role==='SP'?'SP':'RP',traitSlots:[],dbId:'manager-watch:'+String(p.id||p.name),sourceKind:'manager-watch' } : { statProfile:p.statProfile,isP:false,name:p.name,pos:p.pos,hand:p.hand,contact:p.contact,power:p.power,speed:p.speed,nat:natural(p),traitSlots:[] };if(p.isP)syncPitch(p,r);return r; }
  function obj(id, club) { var p=X.get(id),o=ids[id];if(!o){o=ids[id]=p.isP?mkP(row(p)):mkH(row(p));o.team=club;if(!p.isP)o.speed0=p.speed;}o.statProfile=p.statProfile;if(p.isP)syncPitch(p,o);else if(X.runnerSpeed)o.managerGameSpeed=X.runnerSpeed(p);return o; }
  function renderWatchMix(pit,current) {
    if(!mix || !pit)return;
    if(scoutItems(pit)!==null){if(mixKey!=='masked'){mixKey='masked';mix.replaceChildren();var masked=document.createElement('span');masked.textContent='구종 정보 비공개';mix.appendChild(masked);}return;}
    var rows=pit.pitchRepertoire||pit.arsenal||[],key=JSON.stringify([pit.name,rows,current||'']);
    if(key===mixKey)return;mixKey=key;mix.replaceChildren();
    var title=document.createElement('b');title.textContent='구종 구성';mix.appendChild(title);
    rows.forEach(function(q){var chip=document.createElement('span'),gr=pg().grade(q.g||q.grade);chip.className='mgw-pitch-chip';chip.dataset.grade=gr;chip.style.setProperty('--pitch-ink',pg().colors[gr]);chip.setAttribute('aria-label',q.n+' '+gr+'등급 '+q.u+'%');chip.title=q.n+' '+gr+'등급 / '+q.u+'%';if(q.n===current)chip.setAttribute('aria-current','true');var badge=document.createElement('strong');badge.setAttribute('aria-hidden','true');chip.appendChild(badge);var label=document.createElement('span');label.textContent=q.n+' '+q.u+'%';chip.appendChild(label);mix.appendChild(chip);});
  }
  function enter(m, ctx) {
    X = ctx; hooks(); if (on && seed === m.seed) return;
    if (!on) keep = { mode: MODE, cycle: n9KeepCycleResume, park: PARK && PARK.id, theme: 0 };
    on = true; seed = m.seed; ids = {}; S = null; MODE = 'cpu'; N9_PAUSE = null; N9_TAC = false; last = 0;
    // The manager's text screen can cover a leftover main-game dialog.
    // Close it before exposing the replay, as synchronized start closes the overlay.
    if(document.querySelector('#modal')?.classList.contains('on'))closeModal();
    var side = function (t) { return { lineup: t.line.map(function (x) { return Object.assign(row(X.get(x.id)), { pos: x.pos }); }), bench: [], pitchers: [row(X.get(t.p))] }; };
    // careerCycle은 본게임 이어하기 저장을 지우지 않게 하는 값이다. 만든 뒤에는 끄고, 보는 동안에는
    // n9KeepCycleResume으로 저장을 막는다(pagehide는 바꿔 끼운 saveLive가 아니라 원래 함수를 부른다)
    startGame({ names: m.t.map(function (t) { return X.club(t.club).short; }), rosters: m.t.map(side), game: { first: 0, innings: 9, park: X.club(m.t[1].club).pid }, synchronized: true }, { careerCycle: true });
    n9KeepCycleResume = true; G.careerCycle = false; G.manager = true; st.mode = 'ready';
    [0, 1].forEach(function (s) { var g = s ? G.home : G.away, t = m.t[s], c = X.club(t.club).short; t.line.forEach(function (x, i) { var o = g.lineup[i]; o.team = c; o.speed0 = X.get(x.id).speed; if(X.runnerSpeed)o.managerGameSpeed=X.runnerSpeed(X.get(x.id));o.statProfile=X.get(x.id).statProfile;ids[x.id] = o; }); g.pitcher.team = c;g.pitcher.statProfile=X.get(t.p).statProfile; ids[t.p] = g.pitcher; g._m = s; });
    dress(true); put(m, { inn: m.inn, half: m.half, outs: m.outs, bases: m.bases });
  }
  function leave() {
    if (!on) return; stop(); on = false; seed = ''; ids = {}; N9_PAUSE = null; last = 0; dress(false);
    st.tA = st.tA2 = st.cut = st.cutNext = st.wpRun = st.hit = st.pitch = null; st.buntNext = false; st.hudHold = 0; st.mode = 'idle'; G = null;
    n9KeepCycleResume = keep.cycle; if (keep.park) setPark(keep.park); MODE = keep.mode; showStart();
  }
  function stop() { S = null; }
  function dress(v) {
    document.body.classList.toggle('mgw', v); if (v) document.documentElement.setAttribute('data-n9-landscape', ''); else n9ApplyLandscape();   // 누운 휴대폰에서는 가로 배치로 본다
    if (!style) { style = document.createElement('style'); style.textContent = WATCH_CSS; document.head.appendChild(style); }
    if (v && !bar) { bar = document.createElement('div'); bar.id = 'mgWatch'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', '감독모드 관전'); }
    if(v){if(!mix){mix=document.createElement('div');mix.id='mgWatchPitch';mix.setAttribute('role','group');mix.setAttribute('aria-label','투수 구종 등급과 구사율');}var ctrl=document.querySelector('#app > .ctrl');ctrl.appendChild(mix);ctrl.appendChild(bar);}
    else {if(bar)bar.remove();if(mix)mix.remove();mixKey='';}
  }
  // 본게임의 점수판·선수·주자를 감독모드 상태에 맞춘다
  function put(m, at) {
    var g = [G.away, G.home];
    G.inning = at.inn; G.half = at.half; G.outs = at.outs;
    [0, 1].forEach(function (s) {
      var t = m.t[s], c = X.club(t.club).short, b = g[s]; b.lineup = t.line.map(function (x) { var o = obj(x.id, c); o.pos = x.pos; o.nat = natural(X.get(x.id)); var pending = x.offField || (m.half !== at.half && S && S.pre.t[s].line.some(function(v){return v.id===x.id && v.offField;})); if (at.half === s && pending) o.offField = true; else delete o.offField; bat(o, m.b[x.id]); return o; }); b.pitcher = obj(t.p, c); b.idx = t.i % 9; b.hits = m.hits[s]; b.E = (m.err || [0, 0])[s]; b.ls = m.runs[s].slice(0, at.inn).map(function (v) { return v || 0; });
      if (at.half >= s) b.ls[at.inn - 1] = b.ls[at.inn - 1] || 0; else b.ls.length = Math.min(b.ls.length, at.inn - 1);
      b.pitchLog = t.arms.map(function (a) { var o = obj(a.id, c), q = m.q[a.id] || {}; o.pc = t.pc[a.id] || 0; Object.assign(o.st, { outs: q.outs || 0, h: q.h || 0, r: q.er || 0, er: q.er || 0, k: q.so || 0, bb: (q.bb || 0) + (q.hbp || 0), hr: q.hr || 0 }); return o; });
    });
    var c = X.club(m.t[at.half].club).short, d = X.club(m.t[1 - at.half].club).short;
    G.bases = [0, 1, 2].map(function (i) { var b = at.bases[i]; return b ? { b: obj(b.id, c), p: obj(b.pid || m.t[1 - at.half].p, d) } : null; });
    var now = curBatter(); if (now) now.curHand = decideHand(now);renderWatchMix(fieldTeam().pitcher);
  }
  function bat(o, l) { l = l || {}; Object.assign(o.st, { pa: l.pa || 0, ab: l.ab || 0, h: l.h || 0, hr: l.hr || 0, rbi: l.rbi || 0, bb: l.bb || 0, hbp: l.hbp || 0, k: l.so || 0, d2: l.d2 || 0, d3: l.d3 || 0, sf: l.sf || 0, sh: l.sh || 0, sb: l.sb || 0, cs: l.cs || 0, r: l.r || 0 }); }

  // ---- 한 타석 재생 ----
  // o: { pre 타석 전 상태, post 타석 뒤 상태, out 재생 자료, last 보여 줄 마지막 공 수(0이면 전부), title, text:{t,sub} }
  function play(o, done, failed) {
    var ev = o.out.ev, was = o.out.was; put(o.pre, was); G.halt = false; G.over = false; G.paP = []; G.balls = G.strikes = 0; var who = curBatter(), s = who.st; if (!s.lp) s.lp = Object.assign({}, s, { log: 0, lp: 0 });
    S = { out: o.out, pre: o.pre, post: o.post, text: o.text, list: pitches(o), i: 0, at: NOW + 0.6, done: done, failed: failed, over: false, stole: !ev.steal, call: null, g: G };
    if (o.last && !ev.steal) while (S.i < S.list.length - o.last) count(S.list[S.i++]);
    st.tA = st.tA2 = st.cut = st.cutNext = st.wpRun = st.hit = st.pitch = null; st.n9ManagerEarlyResult=null; st.wpNote = ''; st.hudHold = 0; st.buntNext = false; st.swung = st.whiff = false; st.mode = 'ready'; st.camMode = 'pitch'; st.ballAnim = null;
    renderPList(); updateHUD(); 
  }
  // 엔진이 공을 남기지 않는 경우(번트·몸에 맞는 공·도루 실패로 끝난 이닝)는 결과에 맞는 공 하나를 만든다
  function pitches(o) {
    var ev=o.out.ev,l=o.out.trace.slice(),p=X.get(ev.p),mix=activeMix(p),q=mix.slice().sort(function(a,b){return b.u-a.u;})[0]||{n:'포심',g:'B',u:100,v:null},v=q.v||Math.round((p.velo||140)*(PITCHES.find(function(a){return a.n===q.n;})?.s||1)),side=curH(curBatter())==='R'?-1:1,one=function(k,x,y,h){return {id:pg().id(q.n),label:q.n,grade:q.g,u:q.u,x:x,y:y,v:v,k:k,dt:0,h:h||null};};
    if (ev.ibb) return []; if (ev.res === 'CS' || ev.res === 'DS') return [one('Q', 0.42, 1.1)]; if (ev.res === 'HBP') return l.concat(one('H', side * 0.55, 0.95));
    if (/^BUNT/.test(ev.how)) { var f = ev.how === 'BUNTX' ? 'C' : ev.f || 'P', th = f === 'C' ? 6 : f === '3B' ? -24 : 5, dist = f === 'C' ? 4 : 10; return [one('X', 0.02, 0.7, { type: 'gb', th: th, dist: dist, res: ev.res === '1B' ? '1B' : 'OUT', how: ev.res === '1B' ? 'IFH' : 'GO', fielder: f, h: 0.25, ev: 45, la: -20, bunt: true })]; }
    var z = l[l.length - 1]; if (!/^(K|BB)$/.test(ev.res) && !(z && z.k === 'X')) l.push(one('X', 0.05, 0.7, { type: 'gb', th: -14, dist: 34, res: 'OUT', how: 'GO', fielder: 'SS', T: 1.5, h: 0.8, ev: 110, la: 2 }));
    return l;
  }
  function count(c) {   // 볼카운트와 투구 기록에 한 공을 더한다
    var foul = c.k === 'F', k = c.k === 'B' || c.k === 'H' ? 'B' : c.k === 'X' ? 'X' : 'S', L = { B: '볼', H: '몸에 맞는 공', S: '스트라이크', W: '헛스윙', F: '파울', X: '타격' };
    if (k === 'B' && c.k === 'B') G.balls++; else if (k === 'S' && !(foul && G.strikes >= 2)) G.strikes++;
    var at = spot(c, n9CurrentZone()); G.paP.push({ x: at.x, y: at.y, k: k, lbl: L[c.k], v: c.v, n: pitchName(c), grade: pg().grade(c.grade||c.g), g: pg().grade(c.grade||c.g), u: c.u, cnt: G.balls + '-' + G.strikes }); renderPList();
  }
  // 엔진 존과 화면 존(타자 키에 따라 다름)의 경계를 맞춘다
  function spot(c, z) { var E = DATA.engine.engine, r = 0.037; return { x: c.x / E.zoneX * (z.w + r), y: Math.max(0.05, z.lo - r + (c.y - E.zoneLow) / (E.zoneHigh - E.zoneLow) * (z.hi - z.lo + 2 * r)) }; }
  function pitch(c) {
    st.buntNext = !!(c.h && c.h.bunt); startPitch({ name: pitchName(c), aim: { x: c.x, y: c.y } }); var p = st.pitch, z = spot(c, p.sz || n9CurrentZone());
    Object.assign(p, { grade: pg().grade(c.grade||c.g), g: pg().grade(c.grade||c.g), u:c.u, tx: z.x, ty: z.y, velo: c.v, D: 17.2 / (c.v / 3.6) * SLOW, zone: /[SX]/.test(c.k), calledZone: c.k === 'S', hbp: c.k === 'H', wp: false, steal: 0 }); if (st.buntNext) st.buntAt = NOW;
    renderWatchMix(fieldTeam().pitcher,pitchName(c));
    S.cur = c; S.d = c.k === 'X' ? clamp(c.dt || 0, -0.04, 0.04) : clamp(c.dt || 0, -0.12, 0.09);
  }
  // Use bounded active frame time, not time spent in text mode or a hidden tab.
  // A slow visible renderer must still advance the game; 0.05s for every
  // >0.5s frame could stretch the title/first pitch to tens of seconds.
  function clockStep(r, prev, rate) {
    if (!prev) return 0;
    var d=Math.max(0,r-prev), advance=Math.min(d,0.5)*rate;
    return d-advance;
  }
  function tick() {
    var r=performance.now()/1000, d=last?Math.max(0,r-last):0, correction=clockStep(r,last,speed); last=r;
    N9_POFF+=correction;
    // Keep the established ordinary-frame replay cadence; only a genuinely
    // long frame needs its current NOW corrected immediately.
    if(d>0.5)NOW-=correction;
    if (!S || S.g !== G || document.hidden || anyOpen()) return;
    try {
      if (!Number.isFinite(NOW)||st.mode==='ready'&&!Number.isFinite(S.at)||st.mode!=='ready'&&!Number.isFinite(st.until)||st.mode==='flight'&&(!st.pitch||!Number.isFinite(st.pitch.D)||st.pitch.D<=0))throw Error('관전 시간 정보 오류');
      stepFrame();
    } catch(err) {
      // The authoritative PA was committed before replay. Do not simulate it twice.
      var old=S; S=null; last=0; console.warn('감독모드 장면 재생 오류',err);
      if(old&&typeof old.failed==='function')old.failed(err);
      else if(old&&typeof old.done==='function')old.done();
    }
  }
  function stepFrame() {
    if (st.tA2 && NOW >= st.tA2.t0) { st.tA=st.tA2; st.tA2=null; }
    if (S.stealFirstAt && NOW >= S.stealFirstAt) { S.stealFirstAt=0; G.bases=[null,S.stealFirst,G.bases[2]]; updateHUD(); }
    if (S.call && NOW >= S.call.at) { var f = S.call.fn; S.call = null; f(); }
    var c = S.cur, arr = st.mode === 'flight' ? st.fs + st.pitch.D : 0;
    if (st.mode === 'ready') { if (NOW >= S.at) next(); }
    else if (st.mode === 'windup') { if (NOW >= st.until) { st.mode = 'flight'; st.fs = NOW; sfxWhoosh('pitch'); } }
    else if (st.mode === 'flight') {
      if (/[WFX]/.test(c.k) && !st.swung && NOW >= arr + S.d) { st.swung = true; st.swingAt = NOW; if (c.k === 'X') return hit(c); sfxWhoosh('swing'); if (c.k === 'F') return foul(c); st.whiff = true; }
      if (NOW >= st.fs + st.pitch.D * 1.12 && (st.whiff || !/[WFX]/.test(c.k))) take(c);
    } else if (st.mode === 'inplay') { if (NOW >= st.until) { n9PlayOutHUD(); land(); } }
    else if (st.mode === 'post' && NOW >= st.until && !S.call) {
      if (S.over) { var done = S.done; S = null; st.mode = 'ready'; st.camMode = 'pitch'; st.ballAnim = null; done(); return; }
      st.mode = 'ready'; st.camMode = 'pitch'; st.ballAnim = null; st.tA = null; st.hudHold = 0; S.at = NOW + 0.35; updateHUD();
    }
  }
  function next() {
    var c = S.list[S.i], ev = S.out.ev;
    if (!S.stole && !(c && /[BSWQ]/.test(c.k))) return steal();
    if (!c) return end(); S.i++; pitch(c);
  }
  function lastOne() { return S.i >= S.list.length; }
  function take(c) {
    var ev = S.out.ev; if (c.k === 'H') sfxThud(); else sfxMitt(c.v);
    if (c.k !== 'Q') count(c); if (!S.stole) { if(/[BSW]/.test(c.k)&&!lastOne())showBanner(c.k==='B'?'볼':c.k==='S'?'스트라이크':'헛스윙',c.k==='B'?'ball':'strike','');return steal(); }
    if (lastOne() && /^(K|BB|HBP)$/.test(ev.res)) return end();
    finishPitch(c.k === 'B' ? '볼' : c.k === 'S' ? '스트라이크' : '헛스윙', c.k === 'B' ? 'ball' : 'strike', false, '');
  }
  function foul(c) { sfxBat('foul'); count(c); st.ballAnim = 'foul'; st.foulT0 = NOW; st.foulDir = c.x >= 0 ? 1 : -1; finishPitch('파울', 'foul', false, ''); }
  function steal() {
    var ev=S.out.ev, e=ev.steal, r=G.bases[0], r3=G.bases[2]; S.stole=true;
    stealAnim(0,1,e.ok,r.b); st.mode='post'; st.paEnd=false; var t=st.tA.dur;
    if(e.double&&r3){
      homeDash(e.homeOk,r3.b); S.stealFirst=r; S.stealFirstAt=NOW+t; t=st.tA2.t0+st.tA2.dur-NOW;
    }
    st.until=NOW+t+1.3;
    S.call={at:NOW+t,fn:function(){
      st.hudHold=0;
      if(e.double){
        G.bases=[null,r,null];
        if(e.homeOk){var bt=batTeam();bt.ls[G.inning-1]=(bt.ls[G.inning-1]||0)+1;SND.pend++;}
        else G.outs++;
      }else{G.bases=[null,e.ok?r:null,G.bases[2]];if(!e.ok)G.outs++;}
      S.over=ev.res==='CS'||ev.res==='DS';if(S.over)put(S.post,after());
      var label=e.double?(e.homeOk?'더블스틸 성공':'홈스틸 실패'):e.ok?'도루 성공':'도루 아웃';
      if(ev.res==='DS'&&ev.walk)label='끝내기 '+label;
      showBanner(label,(e.double?e.homeOk:e.ok)?'hit':'out',e.double&&e.homeOk?'+1점':'');updateHUD();
    }};
  }
  function hit(c) {
    var h = Object.assign({}, c.h), ev = S.out.ev; delete h.ipr; delete h.trait; h.great = !!ev.great; h.err = ev.res === 'E'; h.iff = false; st.buntNext = false; if(ev.res==='OUT'||ev.res==='SH')h.n9ManagerResult={text:S.text.t,sub:S.text.sub};
    if (h.bunt) { var f = FP[h.fielder], L = P(h.dist, h.th); h.land = L; h.T = 0.75 + Math.hypot(L[0] - f[0], L[2] - f[2]) / 6.4; }
    if (h.res === 'OUT' && !FP[h.fielder]) h.fielder = 'SS'; startHit(h);
  }
  // 타석이 끝난 순간의 상태. 이닝이 바뀌었어도 화면은 끝난 이닝에 머문다
  function after() { var w = S.out.was, ev = S.out.ev; return { inn: w.inn, half: w.half, outs: ev.end ? 3 : S.post.outs, bases: S.out.bases }; }
  function land() {
    var h = st.hit, ev = S.out.ev, before = G.bases.slice(), b = curBatter(), sc = ev.by.map(function (id) { return { b: obj(id, b.team) }; });
    st.n9ManagerEarlyResult=h.n9EarlyResult||null; if (ev.res === 'HR') cutHR(h, b, before); else if (sc.length) cutHome(h, sc); end();
  }
  function end() {
    var ev = S.out.ev, i = batTeam().idx, a = after(); SND.pend += ev.runs; put(S.post, a); batTeam().idx = i;
    S.over = true; finishPitch(S.text.t, ev.res === 'HR' ? 'hr' : /^([123]B|E)$/.test(ev.res) ? 'hit' : ev.res === 'K' ? 'k' : /^(BB|HBP)$/.test(ev.res) ? 'ball' : 'out', true, S.text.sub);
  }
  function skip() { if (!S) return; var done = S.done, a = after(); st.cut = st.tA = st.tA2 = st.hit = null; st.hudHold = 0; st.ballAnim = null; st.camMode = 'pitch'; st.mode = 'ready'; put(S.post, a); S = null; updateHUD(); done(); }

  // ---- 엔진 결과를 본게임 주루·송구 연출로 옮기기 ----
  // 주자 i(타자는 -1)가 간 곳: 0~2 베이스, 3 득점, null 아웃
  function dest(i) { var ev = S.out.ev, id = i < 0 ? ev.id : S.now[i], q; if (ev.by.indexOf(id) >= 0) return 3; q = S.out.bases.findIndex(function (b) { return b && b.id === id; }); return q < 0 ? null : q; }
  function see() { S.now = G.bases.map(function (r) { if (!r) return null; for (var k in ids) if (ids[k] === r.b) return k; return null; }); }
  function plan(h) {
    see(); var B = G.bases, ev = S.out.ev, to = B.map(function (r, i) { return r ? dest(i) : null; }), me = dest(-1), ball = B.map(function (r) { return r ? r.b.id : null; });
    if (h.force) return null; to = to.map(function (d, i) { return B[i] && d == null ? i : d; });
    var o = { kind: ev.res === 'E' ? 'err' : ev.res === 'HR' ? 'hr' : /^[123]B$/.test(ev.res) ? 'hit' : /^(LF|CF|RF)$/.test(h.fielder) ? 'fo' : 'out', n: { '1B': 1, '2B': 2, '3B': 3, HR: 4 }[ev.res] || 0, to: to, bat: me == null ? -1 : me, nb: [], sc: [], sf: !!ev.sf, outs: G.outs, run: [], ids: ball, out: null };
    return o;
  }
  // 본게임은 송구가 빠르면 주자를 새로 아웃시킨다. 결과가 바뀌지 않게 야수가 공을 늦게 줍는 것으로 맞춘다
  function build(old, a) {
    var h = a[0], pl = a[1], p = null, q, i; if (!pl) return null;
    for (i = 0; i < 14; i++) { q = Object.assign({}, pl, { to: pl.to.slice(), nb: [], sc: [], out: null }); p = old(h, q); if (!q.out || !h.pick) break; h.pick = Object.assign({}, h.pick, { t: h.pick.t + 0.25 }); }
    if (h.pick && st.hit === h) st.until = Math.max(st.until, st.hitT0 + h.pick.t + 0.8); return p;
  }
  // 땅볼: 실제로 아웃된 주자 순서대로 송구를 만든다
  function legs(o) {
    if (o.res !== 'OUT' || o.how !== 'GO' || !o.land) return 0; see();
    var B = G.bases, gone = [2, 1, 0, -1].filter(function (i) { return (i < 0 || B[i]) && dest(i) == null; }), out = S.out.ev.tp ? 3 : S.out.ev.dp ? 2 : 1, F = { legs: [], move: {}, reach: [0.2 + 27.4 / (6.8 + 0.7 * spK(curBatter()))].concat(B.map(function (r) { return r ? 0.15 + 26.4 / (6.5 + 0.7 * spK(r.b)) : Infinity; })), adv: [] };
    if (gone.length > out) gone = gone.slice(0, out - 1).concat(gone[gone.length - 1]);
    var pos = o.land, at = o.T, by = o.fielder, where = {}; where[by] = o.land;
    gone.forEach(function (g) {
      var n = g < 0 ? 1 : g + 2, bag = n === 4 ? [0, 0, 0] : BASES[n - 1], near = Math.hypot(pos[0] - bag[0], pos[2] - bag[2]), k = COVER[n].filter(function (x) { return x !== by; })[0], L;
      if (n === 2) k = by === '2B' || by === '1B' ? 'SS' : '2B';
      if (near < (COVER[n][0] === by ? 6 : 1.5)) L = { from: pos, to: bag, cov: null, by: by, t0: at + 0.08, t1: at + 0.08 + near / 6.8 };
      else { var a = where[k] || FP[k], run = Math.hypot(a[0] - bag[0], a[2] - bag[2]) / 6.8, fly = near / 30 + 0.06, t0 = Math.max(at + 0.3, 0.16 + run - fly); L = { from: pos, to: [bag[0], 1.25, bag[2]], cov: k, by: by, t0: t0, t1: t0 + fly }; F.move[k] = [{ from: a, to: L.to, start: 0.16, end: 0.16 + run, catchAt: L.t1, tag: false }]; where[k] = bag; by = k; }
      L.base = g + 1; L.out = true; L.callAt = L.t1; L.tag = n > 1 && !B.slice(0, g).every(Boolean); F.reach[g + 1] = Math.max(F.reach[g + 1], L.t1 + 0.14); F.legs.push(L); pos = bag; at = L.t1;
    });
    var end = at + 0.4, routes = [2, 1, 0, -1].filter(function (i) { return i < 0 || B[i]; }).map(function (i) {
      var d = dest(i), leg = F.legs.filter(function (l) { return l.base === i + 1; })[0], id = i < 0 ? curBatter().id : B[i].b.id, t = F.reach[i + 1];
      if (leg) return { id: id, from: i, to: i + 1, reach: t, finish: t, stop: leg.t1, out: true };
      if (d === i || d == null) return { id: id, from: i, to: i, reach: Infinity, finish: 0, stop: 0, out: false };   // 그 자리에 머문 주자
      F.adv.push(i); end = Math.max(end, t + 0.1); return { id: id, from: i, to: d, reach: t, finish: t, stop: null, out: false };
    });
    F.result = { kind: 'out', label: '', retired: gone, nb: [], sc: [], routes: routes };
    o.force = F; o.dp = gone.length > 1; o.thr = F.legs[0]; o.thr2 = F.legs[1]; o.thr3 = F.legs[2] || null; o.te = null; return end - o.T;
  }

  return { ready: ready, enter: enter, leave: leave, play: play, skip: skip, put: put, bar: function () { return bar; },
    pause: function (v) { if (!on) return; if (v) { if (N9_PAUSE == null) N9_PAUSE = NOW; } else if (N9_PAUSE != null) { N9_PAUSE = null; last=0; } }, speed: function (v) { speed = v; }, on: function () { return on; }, busy: function () { return !!S; },
    hud: function () { updateHUD(); }, banner: function (t, s) { showBanner(t, 'strike', s || ''); } };
})();
