/* 감독모드 core — 타석 단위 경기 진행. 상태(m)는 JSON 그대로 저장할 수 있다.
   타석 판정과 주자 이동은 engine.plateAppearance / engine.advance(career/engine/sim.js)가 하고, 여기서는 교체·기록·승패만 다룬다.
   난수는 타석 번호마다 새로 만들므로 저장하고 다시 열어도 결과가 바뀌지 않는다. */
(function (root, factory) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./players.js') : root.ManagerCore.players, node ? require('./squad.js') : root.ManagerCore.squad);
  if (node) module.exports = api; else root.ManagerCore.match = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (P, S) {
  'use strict';
  const { clamp } = P;
  const inc = (o, k, n) => { if (n) o[k] = (o[k] || 0) + n; };
  const isHit = (r) => r === '1B' || r === '2B' || r === '3B' || r === 'HR';

  // teams: [{club, line, sp, cl, su, bench:[ids], pen:[ids]}] 원정, 홈 순서
  function create(o) {
    return { v: 1, seed: o.seed, n: 0, post: !!o.post, inn: 1, half: 0, outs: 0, bases: [null, null, null], score: [0, 0], runs: [[], []], hits: [0, 0], err: [0, 0], eo: 0, done: false, wc: null, lc: null,
      t: o.teams.map((t) => ({ club: t.club, line: t.line.map((x) => ({ id: x.id, pos: x.pos })), i: 0, p: t.sp, sp: t.sp, cl: t.cl, su: t.su.slice(), bench: t.bench.slice(), out: [], pen: t.pen.slice(), arms: [{ id: t.sp, lead: 0, inn: 1 }], pc: { [t.sp]: 0 }, spR: 0, tired: null })),
      b: {}, q: {}, last: null, log: [] };
  }
  function make(cx) {   // cx: {T, get(id), engine, rng, park(clubId)}
    const { T, get, engine } = cx, PN = cx.pitches || {};
    const box = (o, id) => o[id] || (o[id] = {});
    const lead = (m, s) => m.score[s] - m.score[1 - s];
    function arsenal(p) { const l = (p.ars || []).filter((x) => P.pitchName(x) && (PN[x] || !cx.pitches)); return (l.length ? l : ['ff', 'sl']).map((id) => ({ id, lv: p.stuff })); }
    // 리그 주전 평균에서 떨어진 정도를 넓혀, 선수 능력 차이가 한 시즌 승수에 드러나게 한다
    const wide = (k, v) => clamp(T.gap[k] + (v - T.gap[k]) * ((k==='control'||k==='stuff')&&v<T.gap[k]?(T.gap.pitchBelow??T.gap.k):T.gap.k) + (k === 'contact' || k === 'power' ? T.gap.bat : 0), 12, 112);
    // The DB evidence floor is supplemental movement, not legacy OVR.
    // Retain speed gains/aging relative to the stock value and apply the
    // same fatigue/early-return deduction as ordinary movement.
    function runnerSpeed(p,e=S.eff(T,p)){
      return globalThis.SignatureStatProfile?.movementSpeed(p,e.speed)||e.speed;
    }
    function batter(id) { const p = get(id), e = S.eff(T, p); return { id, contact: wide('contact', e.contact), power: wide('power', e.power), speed: runnerSpeed(p,e),statProfile:p.statProfile }; }
    function pitcher(m, t) {
      const p = get(t.p), e = S.eff(T, p), sp = t.p === t.sp, pc = t.pc[t.p] || 0, over = Math.max(0, pc - S.pitchLimit(T, p, sp)), k = over * T.limit.tired * (1-(P.statProfile.value(p,'tempo')-70)*.003), pressure=m.inn>=7&&Math.abs(m.score[0]-m.score[1])<=2&&m.bases.some(Boolean)?(P.statProfile.value(p,'mental')-70)*.04:0;
      return { id: t.p, control: Math.max(12, wide('control', e.control) - k + pressure), stuff: Math.max(12, wide('stuff', e.stuff) - k), velo: clamp(e.velo - over * 0.04, 110, 170), pc: 40 + over, outs: 0, pitches: arsenal(p),stamina:p.stamina,statProfile:p.statProfile };
    }
    const over = (m, s) => { const t = m.t[s], p = get(t.p); return (t.pc[t.p] || 0) - S.pitchLimit(T, p, t.p === t.sp); };
    const freshPen = (t) => t.pen.filter((id) => get(id).fat < T.fatigue.pit.rpReady && !get(id).pain);

    function swapPitcher(m, s, id) {
      const t = m.t[s], i = t.pen.indexOf(id);
      if (m.done || i < 0) return false;
      t.pen.splice(i, 1); t.p = id; t.pc[id] = 0; t.arms.push({ id, lead: lead(m, s), inn: m.inn, on: m.bases.filter(Boolean).length });
      m.log.push({ i: m.inn, h: m.half, k: 'sub', s, x: 'P', id }); if(m.log.length>60)m.log.splice(0,m.log.length-60); return true;
    }
    // 타순 slot의 선수를 벤치 선수로 바꾼다. 주자로 나가 있으면 대주자가 된다.
    function swapBat(m, s, slot, id) {
      const t = m.t[s], i = t.bench.indexOf(id), x = t.line[slot];
      if (m.done || i < 0 || !x) return false;
      const run = m.half === s ? m.bases.findIndex((b) => b && b.id === x.id) : -1, up = m.half === s && t.i % 9 === slot;
      t.bench.splice(i, 1); t.out.push([x.id, x.pos]); m.log.push({ i: m.inn, h: m.half, k: 'sub', s, x: run >= 0 ? 'R' : up ? 'H' : 'F', id, o: x.id }); if(m.log.length>60)m.log.splice(0,m.log.length-60);
      if (run >= 0) m.bases[run] = Object.assign({}, m.bases[run], { id, speed: runnerSpeed(get(id)) });
      t.line[slot] = { id, pos: x.pos };
      // 공격 중 교체된 선수는 다음 수비 이닝 전까지 수비 미출장 상태다.
      if (m.half === s) t.line[slot].offField = true;
      return true;
    }
    function movePos(m, s, a, b) { const l = m.t[s].line; if (m.done || !l[a] || !l[b]) return false; [l[a].pos, l[b].pos] = [l[b].pos, l[a].pos]; return true; }

    // 경기 중 변경안: 타순은 잠금, 수비 위치만 교환한다. 원본은 검증 성공까지 변경하지 않는다.
    function previewPlan(m, s, plan) {
      if (!m || m.done || (s !== 0 && s !== 1) || m.half === s || !plan || !Array.isArray(plan.line)) return { ok: false, error: '수비 교체가 가능한 타석 사이에 다시 시도하세요.' };
      const t = m.t[s], line = plan.line, positions = t.line.map(x => x.pos);
      if (line.length !== t.line.length || line.some(x => !x || typeof x.id !== 'string' || typeof x.pos !== 'string') || new Set(line.map(x => x.id)).size !== line.length || new Set(line.map(x => x.pos)).size !== line.length || line.some(x => !positions.includes(x.pos))) return { ok: false, error: '선수와 수비 위치는 중복될 수 없어요.' };
      if (line.some((x, i) => x.id !== t.line[i].id && (!t.bench.includes(x.id) || !get(x.id) || get(x.id).isP || get(x.id).inj))) return { ok: false, error: '교체된 선수는 다시 출전할 수 없어요.' };
      const p = plan.pitcher;
      if (p !== t.p && (!t.pen.includes(p) || !get(p) || !get(p).isP || get(p).inj)) return { ok: false, error: '현재 불펜에서 교체 가능한 투수를 고르세요.' };
      const next = JSON.parse(JSON.stringify(m));
      if (p !== t.p && !swapPitcher(next, s, p)) return { ok: false, error: '투수 교체를 진행할 수 없어요.' };
      for (let i = 0; i < line.length; i++) {
        if (line[i].id !== t.line[i].id && !swapBat(next, s, i, line[i].id)) return { ok: false, error: '야수 교체를 진행할 수 없어요.' };
        next.t[s].line[i].pos = line[i].pos;
      }
      // 포지션만 바꾼 것은 타순이나 방출 기록에 영향을 주지 않는다.
      return { ok: true, value: next };
    }
    function applyPlan(m, s, plan) {
      const r = previewPlan(m, s, plan);
      if (r.ok) Object.assign(m, r.value);
      return r;
    }

    // 지금 상황에서 코치가 권하는 구원 투수
    function relief(m, s) {
      const t = m.t[s], L = lead(m, s), pool = freshPen(t), all = pool.length ? pool : t.pen.slice().sort((a, b) => get(a).fat - get(b).fat).slice(0, 2);
      if (!all.length) return null;
      const sc = (id) => S.armScore(T, get(id)) - get(id).fat * 0.12, best = (l) => l.slice().sort((a, b) => sc(b) - sc(a))[0], has = (id) => all.includes(id);
      if (m.inn >= 9 && L >= 0 && L <= 3 && has(t.cl)) return t.cl;
      const mid = all.filter((id) => id !== t.cl), rest = mid.filter((id) => !t.su.includes(id));
      if (!mid.length) return all[0];
      if (m.inn >= 7 && L >= 0 && L <= 3) { const su = t.su.filter(has); if (su.length) return best(su); return best(mid); }
      if (!rest.length) return best(mid);
      if (Math.abs(L) >= 5 || m.inn <= 5) return rest.slice().sort((a, b) => get(b).stamina - get(a).stamina || sc(a) - sc(b))[0];
      return best(rest);
    }
    // 바꿔야 하는 이유(없으면 '')
    function hookReason(m, s) {
      const t = m.t[s], p = get(t.p), pc = t.pc[t.p] || 0, sp = t.p === t.sp, clean = m.outs === 0 && !m.bases.some(Boolean), L = lead(m, s);
      if (!t.pen.length) return '';
      if (p.pain && pc > 0) return '통증';
      if (sp) {
        if (t.spR >= T.limit.runs) return '실점이 많음';
        if (pc >= Math.min(T.limit.hook + 8, S.pitchLimit(T, p, true) + 12)) return '투구 수가 많음';
        if (clean && pc >= Math.min(T.limit.hook - 8, S.pitchLimit(T, p, true) - 2) && m.inn >= 6) return '투구 수가 많음';
        if (m.inn >= 9 && clean && L >= 1 && L <= 3 && pc > 70 && t.pen.includes(t.cl) && get(t.cl).fat < T.fatigue.pit.rpReady) return '마무리 상황';
        return '';
      }
      const me = t.arms[t.arms.length - 1], q = m.q[t.p] || {};
      if (over(m, s) >= 6) return '한계 투구 수를 넘김';
      if (clean && m.inn >= 9 && L >= 1 && L <= 3 && t.p !== t.cl && t.pen.includes(t.cl) && get(t.cl).fat < T.fatigue.pit.rpReady) return '마무리 상황';
      if (clean && (q.outs || 0) >= 3 && me.inn < m.inn && m.inn >= 6 && Math.abs(L) <= 4 && t.p !== t.cl) return '맡은 이닝을 마침';
      if (over(m, s) >= -3 && clean) return '투구 수가 많음';
      return '';
    }
    // 코치의 대타 추천: 7회 이후 지고 있거나 동점일 때
    function pinch(m, s) {
      const t = m.t[s], slot = t.i % 9, x = t.line[slot];
      if (m.inn < 7 || lead(m, s) > 0 || lead(m, s) < -4 || !t.bench.length) return null;
      const opp = get(m.t[1 - s].p), sc = (id) => S.slotScore(T, get(id), 'DH', true) + plat(get(id), opp);
      // 대타의 당장 타격 능력에는 아직 서지 않은 수비 위치를 감점하지 않는다.
      const c = t.bench.filter((id) => !get(id).pain).sort((a, b) => sc(b) - sc(a) || P.misfit(T,get(a),x.pos)-P.misfit(T,get(b),x.pos))[0];
      return c && sc(c) > sc(x.id) + 5 ? c : null;
    }
    function plat(b, p) { const L = T.platoon; return b.hand === 'S' ? L.switch : b.hand === p.hand ? L.same : L.opp; }
    function coach(m, s) {   // 컴퓨터 감독(위임 포함)이 타석 전에 하는 일
      const def = m.half === s ? null : hookReason(m, s);
      if (def) { const r = relief(m, s); if (r) swapPitcher(m, s, r); }
      if (m.half === s) { const h = pinch(m, s); if (h) swapBat(m, s, m.t[s].i % 9, h); }
    }
    function defense(m, s) {   // 수비 구멍: 자리에 맞지 않는 정도의 합
      return m.t[s].line.reduce((a, x) => a + P.misfit(T,get(x.id),x.pos)*T.defense.weight[x.pos],0);
    }

    function checkLead(m, before, s) {
      const now = Math.sign(m.score[s] - m.score[1 - s]);
      if (now === before) return;
      if (now > 0) { m.wc = { s, id: m.t[s].p }; m.lc = { s: 1 - s, id: m.last && m.last.charge || m.t[1 - s].p }; }
      else if (now === 0) { m.wc = null; m.lc = null; }
    }
    // 아웃이 될 타구를 놓칠 확률: 타구 종류와 그 야수의 수비 자리 어긋남으로 정한다
    function errChance(m, d, r) {
      const X = T.error, x = r.fielder === 'P' ? null : m.t[d].line.find((l) => l.pos === r.fielder);
      const p=x?get(x.id):get(m.t[d].p), handling=x?P.statProfile.value(p,'catching'):70;
      return !r.fielder || r.great ? 0 : Math.min(X.max, (r.how === 'GO' ? X.ground : X.air) * (1 + (x ? P.misfit(T, p, x.pos) * X.misfit : 0))*(1-(handling-70)*.007));
    }
    // 수비수가 기본 위치에서 타구까지 움직인 거리 ÷ 제때 갈 수 있는 거리. 1을 넘으면 몸을 던져야 닿는 공
    function reach(h) {
      const W = T.watch, f = W.spot[h.fielder]; if (!f || !h.T) return 0; const a = h.th * Math.PI / 180;
      if (h.type === 'gb') return Math.abs(Math.sin(a - Math.atan2(f[0], f[1]))) * Math.hypot(f[0], f[1]) / W.side;
      return Math.hypot(Math.sin(a) * h.dist - f[0], Math.cos(a) * h.dist - f[1]) / Math.max(1, (W.spot[h.fielder][1] > 50 ? W.runOut : W.runIn) * (h.T - 0.3));
    }
    // 보여 줄 만한 장면인가: crit(승부처) · key(득점, 실책, 호수비, 병살, 도루 실패) · ''
    function highlight(b, ev, m) {
      const H = T.watch, s = ev.h, was = b.score[s] - b.score[1 - s], now = m.score[s] - m.score[1 - s], turn = Math.sign(was) !== Math.sign(now), risp = !!(b.bases[1] || b.bases[2]);
      if (ev.walk || ev.runs && turn && (ev.i >= H.turnFrom || ev.runs >= H.bigRuns)) return 'crit';
      if (ev.i >= H.lateFrom && Math.abs(was) <= H.close && (ev.runs || risp && ev.end || ev.end && ev.dp || ev.res === 'E' && risp)) return 'crit';
      return ev.steal?.double || ev.runs || ev.res === 'E' || ev.great || ev.dp || ev.tp || ev.steal && !ev.steal.ok ? 'key' : '';
    }
    // 한 타석. order: null | 'bunt' | 'walk' | 'doubleSteal13'. 돌려주는 값은 화면이 그대로 보여 준다.
    // out(빈 객체)을 주면 인게임 화면이 그대로 재생할 자료를 담는다: 타석 전 상태, 공 목록, 타석 뒤 주자
    function step(m, order, out) {
      if (m.done) return null;
      const s = m.half, d = 1 - s, off = m.t[s], def = m.t[d], rng = cx.rng(m.seed + ':' + (m.n++));
      engine.park(m.t[1].club);
      const slot = off.i % 9, id = off.line[slot].id, bp = get(id), pp = get(def.p), before = Math.sign(m.score[s] - m.score[d]);
      const ev = { i: m.inn, h: s, k: 'pa', id, p: def.p, res: '', how: '', f: '', runs: 0, outs0: m.outs, on: m.bases.map((b) => (b ? b.id : null)) };
      const was = { inn: m.inn, half: s, outs: m.outs, bases: m.bases.slice(), score: m.score.slice() }, trace = []; if (out) Object.assign(out, { was, trace, ev, pc: def.pc[def.p] || 0 });
      // 도루
      const r1 = m.bases[0], St = T.steal;
      if (order === 'doubleSteal13' && r1 && !m.bases[1] && m.bases[2] && m.outs < 3) {
        // 1루 주자는 2루로, 포수의 2루 송구를 이용해 3루 주자가 홈 쇄도.
        // 홈 송구와 태그에서 승부가 나며, 독립적인 도루·득점 기록은 PA와 분리한다.
        const r3 = m.bases[2], safe = rng.chance(clamp(.36 + (r3.speed - 50) * .006 + (r1.speed - 50) * .002, .12, .78));
        m.bases = [null, r1, null]; inc(box(m.b,r1.id),'sb',1);
        ev.steal = { id:r1.id, ok:true, homeId:r3.id, homeOk:safe, double:true };
        if (safe) {
          inc(box(m.b,r3.id),'sb',1); inc(box(m.b,r3.id),'r',1);
          const charge=r3.pid||def.p;
          if(!r3.ue && m.outs+(m.eo||0)<3)inc(box(m.q,charge),'er',1);
          if(charge===def.sp)def.spR++;
          m.score[s]++; m.runs[s][m.inn-1]=(m.runs[s][m.inn-1]||0)+1; m.last={charge}; checkLead(m,before,s);
          if(s===1&&m.inn>=9&&m.score[1]>m.score[0]){def.pc[def.p]=(def.pc[def.p]||0)+1;ev.res='DS';ev.by=[];ev.sc=m.score.slice();if(out)out.bases=m.bases.slice();return close(m,ev,was);}
        } else {
          inc(box(m.b,r3.id),'cs',1);m.outs++;inc(box(m.q,def.p),'outs',1);
          if(m.outs>=3){def.pc[def.p]=(def.pc[def.p]||0)+1;ev.res='CS';ev.by=[];if(out)out.bases=m.bases.slice();return close(m,ev,was);}
        }
      } else if (!order && r1 && !m.bases[1] && m.outs < 2 && rng.chance(clamp((St.floor + Math.pow(Math.max(0, r1.speed - St.from) / 50, St.curve) * St.tryPer)*(1+(P.statProfile.value(get(r1.id),'acceleration')-70)*.008)*(get(r1.id).runningModel?.attempt||1), 0, St.maxTry))) {
        const catcher=def.line.find(v=>v.pos==='C'), arm=catcher?P.statProfile.value(get(catcher.id),'throwPower'):70;
        const good = rng.chance(clamp(St.base + (r1.speed - St.from) * St.per + (P.statProfile.value(get(r1.id),'acceleration')-70)*.0016-(P.statProfile.value(pp,'pickoff')-70)*.0012-(arm-70)*.0014+(get(r1.id).runningModel?.bonus||0), 0.5, St.maxSafe));
        inc(box(m.b, r1.id), good ? 'sb' : 'cs', 1); ev.steal = { id: r1.id, ok: good };
        if (good) { m.bases[1] = r1; m.bases[0] = null; }
        else { m.bases[0] = null; m.outs++; inc(box(m.q, def.p), 'outs', 1); if (m.outs >= 3) { ev.res = 'CS'; if (out) out.bases = m.bases.slice(); return close(m, ev, was); } }
      }
      const st = { outs: m.outs, bases:m.bases.map(b=>b?Object.assign({},b,{statProfile:get(b.id).statProfile}):null) }, bat = batter(id), pit = pitcher(m, def), pc0 = pit.pc; pit.trace = trace;
      let r, adv;
      const mod = plat(bp, pp) + (s === 1 ? T.homeEdge / 2 : -T.homeEdge / 2);
      bat.contact += mod; bat.power += mod; bat.pid = def.p;
      if (order === 'walk') { r = { res: 'BB', ibb: true }; pit.pc++; adv = engine.advance(rng, st, r, bat); }
      else if (order === 'bunt' && m.outs < 2 && m.bases.some(Boolean)) {
        pit.pc += rng.int(1, 3); const u = rng.next(), hit = clamp(T.bunt.hit + Math.max(0, bat.speed - 60) * T.bunt.speed + (P.statProfile.value(bp,'acceleration')-70)*.0006,0,T.bunt.ok);
        if (u < hit) { r = { res: '1B', how: 'BUNT', type: 'gb', fielder: '3B' }; adv = engine.advance(rng, st, { res: 'BB' }, bat); }
        else if (u < T.bunt.ok) {
          r = { res: 'SH', how: 'BUNT', type: 'gb', fielder: 'P' }; const B = st.bases, runs = B[2] ? [B[2]] : [];
          st.bases = [null, B[0], B[1]]; adv = { runs, outs: 1 };
        } else { r = { res: 'OUT', how: 'BUNTX', type: 'gb', fielder: 'C' }; const i = st.bases[2] ? 2 : st.bases[1] ? 1 : 0; st.bases[i] = null; for (let k = i; k > 0; k--) if (!st.bases[k]) { st.bases[k] = st.bases[k - 1]; st.bases[k - 1] = null; } st.bases[0] = bat; adv = { runs: [], outs: 1 }; }
      } else { r = engine.plateAppearance(rng, bat, pit, defense(m, d) * T.defense.k + dayForm(m, s),{pitcher:pp,lineup:def.line.filter(x=>x.pos!=='DH').map(x=>Object.assign({},get(x.id),{pos:x.pos}))}); const hit = trace.length ? trace[trace.length - 1].h : null; if (hit && r.res === 'OUT' && (hit.great || reach(hit) > T.watch.dive)) r.great = true;
        if (r.res === 'OUT' && rng.chance(errChance(m, d, r))) {   // 실책: 타자는 1루, 주자는 한 베이스씩
          r = Object.assign({}, r, { res: 'E' }); const B = st.bases; adv = { runs: B[2] ? [B[2]] : [], outs: 0 }; bat.ue = true; st.bases = [bat, B[0], B[1]]; m.err[d]++;
        } else adv = engine.advance(rng, st, r, bat); }
      off.i++; def.pc[def.p] = (def.pc[def.p] || 0) + Math.max(1, pit.pc - pc0);
      // 진루 함수가 돌려준 주자 객체에서 필요한 값만 남긴다
      m.bases = st.bases.map((b) => (b ? Object.assign({ id: b.id, speed: b.speed, pid: b.pid }, b.ue ? { ue: true } : null) : null));
      const L = box(m.b, id), Q = box(m.q, def.p), runs = adv.runs.length;
      inc(L, 'pa', 1); inc(Q, 'tbf', 1); inc(Q, 'outs', adv.outs);
      if (r.res === 'BB') { inc(L, 'bb', 1); inc(Q, 'bb', 1); } else if (r.res === 'HBP') { inc(L, 'hbp', 1); inc(Q, 'hbp', 1); }
      else if (adv.sf) inc(L, 'sf', 1); else if (r.res === 'SH') inc(L, 'sh', 1);
      else { inc(L, 'ab', 1); if (r.res === 'K') { inc(L, 'so', 1); inc(Q, 'so', 1); } if (isHit(r.res)) { inc(L, 'h', 1); inc(Q, 'h', 1); m.hits[s]++; } inc(L, 'd2', +(r.res === '2B')); inc(L, 'd3', +(r.res === '3B')); if (r.res === 'HR') { inc(L, 'hr', 1); inc(Q, 'hr', 1); } }
      if (adv.dp) inc(L, 'gidp', 1); else if (r.res !== 'E') inc(L, 'rbi', runs);
      const lost = m.outs + (m.eo || 0) >= 3; if (r.res === 'E') m.eo = (m.eo || 0) + 1;   // 실책이 없었으면 이미 끝났을 이닝이면 비자책
      let charge = def.p, goAheadCharge=null; const leadBeforeRuns=m.score[s]-m.score[d];
      adv.runs.forEach((x,i) => { inc(box(m.b, x.id), 'r', 1); const o = x.pid || def.p; if (!x.ue && !lost && r.res !== 'E') inc(box(m.q, o), 'er', 1); if (o === def.sp) def.spR++; charge = o; if(leadBeforeRuns<=0&&leadBeforeRuns+i+1===1)goAheadCharge=o; });
      m.outs += adv.outs; m.score[s] += runs; m.runs[s][m.inn - 1] = (m.runs[s][m.inn - 1] || 0) + runs;
      m.last = { charge:goAheadCharge||charge }; checkLead(m, ev.steal?.double && ev.steal.homeOk ? Math.sign(m.score[s] - runs - m.score[d]) : before, s);
      if(trace.length){const last=trace.at(-1);if(P.pitchName(last.id)){ev.pitch=last.id;ev.pitchVelo=last.v;}}
      Object.assign(ev, { looking: r.res === 'K' && (r.looking===true || trace.at(-1)?.k === 'S'), so: Q.so || 0, res: r.res, how: r.how || '', f: r.fielder || '', dist: Math.round(r.dist || 0), type: r.type || '', runs, dp: !!adv.dp, tp: !!adv.tp, sf: !!adv.sf, ibb: !!r.ibb, by: adv.runs.map((x) => x.id), sc: m.score.slice(), great: !!r.great }); if (out) out.bases = m.bases.slice();
      return close(m, ev, was);
    }
    // 경기마다 타선이 잘 맞는 날과 막히는 날(표준점수)
    function dayForm(m, s) { let u = 0; for (let q = 0; q < 6; q++) u += P.hash('day' + q + ':' + m.seed + ':' + s); return (u - 3) * Math.SQRT2 * T.clutch; }
    function close(m, ev, was) {
      if (m.runs[m.half][m.inn - 1] === undefined) m.runs[m.half][m.inn - 1] = 0;
      const max = m.post ? T.season.postMax : 9 + T.season.extra;
      if (m.half === 1 && m.inn >= 9 && m.score[1] > m.score[0]) { m.done = true; ev.walk = true; }
      else if (m.outs >= 3) {
        ev.end = true; m.outs = 0; m.eo = 0; m.bases = [null, null, null];
        if (m.half === 0) { if (m.inn >= 9 && m.score[1] > m.score[0]) m.done = true; else m.half = 1; }
        else if (m.inn >= 9 && m.score[0] !== m.score[1] || m.inn >= max) m.done = true;
        else { m.half = 0; m.inn++; }
      }
      // 새 수비 이닝이 실제 시작되면 그 팀의 대타·대주자 면제를 해제한다.
      if (!m.done && m.half !== was.half) m.t[1 - m.half].line.forEach(x => { delete x.offField; });
      ev.done = m.done; ev.hl = highlight(was, ev, m); m.log.push(ev);
      if (m.log.length > 60) m.log.splice(0, m.log.length - 60);
      if (m.done) decide(m);
      return ev;
    }
    function decide(m) {
      const w = m.score[1] > m.score[0] ? 1 : m.score[0] > m.score[1] ? 0 : -1;
      m.t.forEach((t) => { inc(box(m.q, t.sp), 'gs', 1); t.arms.forEach((a) => inc(box(m.q, a.id), 'g', 1)); });
      if (w < 0) { m.dec = { tie: true }; return; }
      const t = m.t[w], out = (id) => (m.q[id] || {}).outs || 0; let win = m.wc && m.wc.s === w ? m.wc.id : t.p;
      if (win === t.sp && out(t.sp) < 15 && t.arms.length > 1) win = t.arms.slice(1).sort((a, b) => out(b.id) - out(a.id))[0].id;
      const loss = m.lc && m.lc.s === 1 - w ? m.lc.id : m.t[1 - w].p, dec = { w: win, l: loss };
      const last = t.arms[t.arms.length - 1];
      if (last.id !== win && t.arms.length > 1 && last.lead > 0 && (last.lead <= 3 && out(last.id) >= 3 || last.lead <= (last.on || 0) + 2 || out(last.id) >= 9)) dec.sv = last.id;
      dec.hld = t.arms.slice(1, -1).filter((a, i) => a.id !== win && a.lead > 0 && a.lead <= 3 && out(a.id) > 0 && t.arms[i + 2].lead > 0).map((a) => a.id);
      inc(box(m.q, win), 'w', 1); inc(box(m.q, loss), 'l', 1); if (dec.sv) inc(box(m.q, dec.sv), 'sv', 1); dec.hld.forEach((id) => inc(box(m.q, id), 'hld', 1));
      m.dec = dec;
    }
    // 중계를 멈출 만한 상황인가(사용자 팀 s 기준)
    function moment(m, s) {
      if (m.done) return '';
      const L = m.score[s] - m.score[1 - s], risp = !!(m.bases[1] || m.bases[2]);
      if (m.half !== s) {
        const h = hookReason(m, s); if (h) return '투수 교체를 생각할 때: ' + h;
        if (m.inn >= 7 && Math.abs(L) <= 2 && risp) return '실점 위기';
      } else {
        const h = pinch(m, s); if (h) return '대타를 낼 만한 상황';
        if (m.inn >= 7 && L <= 0 && L >= -3 && risp) return '득점 기회';
      }
      return '';
    }
    function auto(m, side) { let g = 0; while (!m.done && g++ < 2000) { coach(m, 0); coach(m, 1); step(m); } return m; }
    return { step, coach, auto, runnerSpeed, swapPitcher, swapBat, movePos, previewPlan, applyPlan, relief, hookReason, pinch, plat, defense, moment, over, freshPen };
  }
  return { create, make, isHit };
});
