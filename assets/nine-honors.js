/* 시그니처 나인 · 기기별 명예 기록. */
// 기존 세이브와 경제 장부를 변경하지 않는다. 통합 이전에 한데 저장된
// 일반전/메이저 누적 기록은 새 모드로 소급 분류하지 않는다.
(function (root) {
  'use strict';
  const modes = ['메이저', '일반전', '선수키우기', '감독모드', '기존 누적'];
  const medals = [
    ['노히트노런', '무결점 에이스', '9이닝 이상 단독 무피안타 무실점', '#89e1cb', '비취'],
    ['완전경기', '완벽주의자', '9이닝 이상 한 명도 출루시키지 않기', '#c1b2ff', '오로라'],
    ['사이클링 히트', '다이아몬드', '한 경기에서 단타·2루타·3루타·홈런', '#ffc287', '선셋'],
    ['30홈런', '거포', '한 선수 30홈런', '#ff9b9b', '루비'],
    ['200탈삼진', '닥터 K', '한 투수 200탈삼진', '#8ed6ff', '빙하'],
    ['우승', '챔피언', '내 팀으로 시리즈 우승', '#ffe080', '골드']
  ];
  const NH = 1, PERFECT = 2, CYCLE = 4, HR = 8, SO = 16, CUP = 32;
  const count = n => Number.isSafeInteger(n) && n >= 0 && n <= 1000000 ? n : 0;
  const list = a => Array.isArray(a) ? a : [];
  function cycle(s) {
    const {h,d2,d3,hr} = s || {};
    return count(d2) && count(d3) && count(hr) && count(h) > d2+d3+hr ? CYCLE : 0;
  }
  function shutout(outs, runners) {
    return count(outs) >= 27 ? NH | (runners === 0 ? PERFECT : 0) : 0;
  }
  function batters(t) {
    return [...new Set([...list(t.lineup), ...list(t.used), ...list(t.bench)])]
      .filter(p => p && p.st && p.pc == null);
  }
  function box(game) {
    if (!game?.over || game.draft || game.careerEvent || game.careerCycle || game.careerPostseason) return 0;
    let flags = 0;
    for (const [team, opp] of [[game.home, game.away], [game.away, game.home]]) {
      for (const b of batters(team)) flags |= cycle(b.st);
      const p = team.pitchLog?.[0]?.st;
      if (team.pitchLog?.length !== 1 || p?.h !== 0 || p.r !== 0) continue;
      const hitters = batters(opp);
      const faced = hitters.reduce((sum,b) => sum+count(b.st.pa), 0);
      const reach = hitters.some(b => b.st.bb || b.st.hbp || b.st.h || b.st.sb || b.st.cs);
      flags |= shutout(p.outs, reach || team.E || p.bb !== 0 ? 1 : faced-p.outs);
    }
    return flags;
  }
  function regular(C) {
    let flags = list(C?.champs).some(c => c?.by === '나' && typeof c.club === 'string' && c.club) ? CUP : 0;
    if (Object.values(C?.bat || {}).some(b => count(b?.HR) >= 30)) flags |= HR;
    if (Object.values(C?.pit || {}).some(p => count(p?.K) >= 200)) flags |= SO;
    return flags;
  }
  function season(b,p) {
    return (count(b?.hr) >= 30 ? HR : 0) | (count(p?.so) >= 200 ? SO : 0);
  }
  function career(state, outcome) {
    let flags = outcome === 'cycle_complete' ? CYCLE :
      outcome === 'perfect' ? PERFECT | NH : outcome === 'nohit' ? NH : 0;
    for (const row of list(state?.records)) {
      flags |= season(row?.bat, row?.pit);
      if (row?.champ === true) flags |= CUP;
      for (const p of [row?.pit,row?.post?.pit]) {
        if (count(p?.nh)) flags |= NH;
        if (count(p?.pg) && p.pg <= count(p.nh)) flags |= PERFECT;
      }
    }
    return flags;
  }
  function club(w) {
    if (!w?.me) return 0;
    let flags = list(w.hist).some(x => x?.res === '우승' && x.c === w.me) ? CUP : 0;
    for (const p of Object.values(w.players || {})) {
      if (p?.club === w.me) flags |= season(p.b,p.q);
      for (const h of list(p?.hist)) if (h?.c === w.me) flags |= season(h,h);
    }
    return flags;
  }
  function managedBox(w,m) {
    if (!m?.done || !w?.me) return 0;
    const side = list(m.t).findIndex(t => t.club === w.me);
    if (side < 0) return 0;
    const t = m.t[side], other = 1-side, q = m.q?.[t.sp];
    let flags = 0;
    for (const id of [...list(t.line).map(x => x.id),...list(t.out).map(x => x[0])]) flags |= cycle(m.b?.[id]);
    if (list(t.arms).length === 1 && m.hits?.[other] === 0 && m.score?.[other] === 0 && q) {
      // 감독 엔진의 로그는 마지막 60타석까지만 남으므로 실책 출루 검사는 전체 로그가 있을 때만 가능하다.
      const error = !Array.isArray(m.log) || m.log.length >= 60 || m.log.some(e => e.res === 'E' && e.h === other);
      flags |= shutout(q.outs, error || q.bb || q.hbp ? 1 : q.tbf-q.outs);
    }
    return flags;
  }
  const empty = () => ({m:[0,0,0,0,0], title:-1, theme:-1});
  const unlocked = (d,i) => Number.isInteger(i) && i>=0 && i<medals.length && d.m.some(v => v & 1<<i);
  function parse(raw) {
    const d = empty();
    if (typeof raw !== 'string' || raw.length > 512) return d;
    try {
      const v = JSON.parse(raw);
      d.m = d.m.map((_,i) => count(v?.m?.[i]) & 63);
      for (const k of ['title','theme']) if (unlocked(d,v?.[k])) d[k] = v[k];
    } catch {}
    return d;
  }
  if (typeof module === 'object' && module.exports) {
    module.exports = {box,regular,career,club,managedBox,parse};
    return;
  }
  function owner() {
    if (typeof ACC === 'undefined') return 'guest';
    if (!ACC.uid) return ACC.auth?.currentUser ? null : 'guest';
    return /^[a-zA-Z0-9_-]{1,128}$/.test(ACC.uid) && accActive(ACC.uid,ACC.epoch) ? 'u_'+ACC.uid : null;
  }
  const epoch = () => typeof ACC === 'undefined' ? 0 : ACC.epoch;
  function session() {
    const who = owner(), at = epoch(), key = 'dny_honors_v1_'+who;
    const active = () => who !== null && who === owner() && at === epoch();
    function get() {
      try { return active() ? parse(localStorage.getItem(key)) : empty(); } catch { return empty(); }
    }
    function save(d) {
      if (!active()) return false;
      try { localStorage.setItem(key,JSON.stringify(d)); return true; } catch { return false; }
    }
    function earn(mode,flags) {
      if (!flags || !active()) return;
      const d = get();
      if ((d.m[mode] & flags) === flags) return;
      d.m[mode] |= flags;
      save(d);
    }
    return {active,get,save,
      regular(C) { earn(0,regular(C)&CUP); earn(4,regular(C)&(HR|SO)); },
      game(g,C) {
        const mode = g.minor ? 1 : 0;
        // 누적 숫자는 두 모드가 공유한다. 기준에 도달한 경기만 출처로 남긴다.
        let flags = box(g);
        for (const team of list(g.teams)) {
          for (const b of batters(team)) {
            const n = count(C?.bat?.[b.name]?.HR);
            if (n >= 30 && n-count(b.st.hr) < 30) flags |= HR;
          }
          for (const p of list(team.pitchLog)) {
            const n = count(C?.pit?.[p.name]?.K);
            if (n >= 200 && n-count(p.st.k) < 200) flags |= SO;
          }
        }
        earn(mode,flags);
      },
      career(state,outcome) { earn(2,career(state,outcome)); },
      manager(w) { earn(3,club(w)); },
      match(w,m) { earn(3,managedBox(w,m)); }
    };
  }
  const matches = new WeakMap();
  function open() {
    const s = session();
    if (!s.active()) return;
    s.regular(loadCareer());
    const d = s.get();
    const choice = (k,label,base,column) => `<label>${label}<select data-pref="${k}"><option value="-1">${base}</option>${medals.map((r,i) =>
      unlocked(d,i) ? `<option value="${i}" ${d[k]===i?'selected':''}>${r[column]}</option>` : '').join('')}</select></label>`;
    const rows = medals.map(([name,title,desc,,theme],i) => {
      const from = modes.filter((_,m) => d.m[m] & 1<<i && !(m===4 && ((d.m[0]|d.m[1]) & 1<<i)));
      return `<li class="${from.length?'earned':''}"><span aria-hidden="true">${from.length?'✓':String(i+1).padStart(2,'0')}</span><div><strong>${name}</strong><small>${from.length?from.join(' · '):desc}</small></div><div>${title}<small>${theme} 테마</small></div></li>`;
    }).join('');
    const n = medals.filter((_,i) => unlocked(d,i)).length;
    modal(`<h3>통합 기록실</h3>
      <section id="nineHonors">
        <header><div><small>시그니처 나인　/　내 프로필</small><strong id="honorTitle"></strong></div>
          <svg viewBox="0 0 72 76" aria-label="기록 ${n}개 달성"><path d="M4 5H68V49L36 71L4 49Z" fill="none" stroke="currentColor" stroke-width="3"/><path d="M24 15H48M24 50H48" stroke="currentColor"/><text x="36" y="41" text-anchor="middle" font-size="23" font-weight="bold" fill="currentColor">${n}/6</text></svg></header>
        <div class="choices">${choice('title','칭호','루키',1)}${choice('theme','프로필 테마','기본',4)}</div>
        <ol>${rows}</ol>
        <p role="status">메이저·일반전은 양 팀 선수의 누적 기록, 선수키우기·감독모드는 소속 선수의 시즌 기록을 사용해요. 해당 모드를 열면 기존 기록도 반영해요.</p>
        <p>칭호와 프로필 장식은 이 기기에만 저장돼요. 재화나 순위에는 영향이 없어요.</p>
        <button type="button" class="btn sm" id="honorsBack">누적 기록 보기</button>
      </section>`, el => {
      const panel = el.querySelector('#nineHonors');
      function refresh() {
        const tint = medals[d.theme]?.[3] || '#f5d176';
        panel.style.setProperty('--honor',tint);
        panel.querySelector('#honorTitle').textContent = medals[d.title]?.[1] || '루키';
      }
      refresh();
      panel.querySelectorAll('select').forEach(select => select.onchange = () => {
        if (!s.active()) return closeModal();
        const k = select.dataset.pref, i = Number(select.value);
        if (!['title','theme'].includes(k) || !(i===-1 || unlocked(d,i))) return;
        d[k] = i;
        refresh();
        const latest = s.get();
        latest[k] = i;
        if (!s.save(latest)) panel.querySelector('p').textContent = '저장 공간을 확인해 주세요. 변경은 이 화면에만 적용돼요.';
      });
      el.querySelector('#honorsBack').onclick = () => careerModal('bat');
    });
  }
  root.NineHonors = Object.freeze({
    session, open,
    begin(g) { matches.set(g, session()); },
    finish(g,C) { matches.get(g)?.game(g,C); },
    logout() {
      const panel = document.querySelector('#nineHonors');
      if (panel) { closeModal(); panel.remove(); }
    }
  });
})(globalThis);
