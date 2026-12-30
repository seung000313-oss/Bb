#!/usr/bin/env node
'use strict';
/* 감독모드 브라우저 검사: node tools/test-manager-ui.cjs
   네 화면 크기에서 구단 선택부터 다음 시즌 개막까지 진행한다. 단계마다 가로 넘침·작은 버튼·콘솔 오류를 확인하고 사진을 남긴다(SHOTS=폴더). */
const fs = require('node:fs'), http = require('node:http'), path = require('node:path'), assert = require('node:assert/strict');
let playwright; try { playwright = require('playwright'); } catch (e) { playwright = require(require('node:child_process').execSync('npm root -g', { encoding: 'utf8' }).trim() + '/playwright'); }
// 자동 검사 서버는 BB_CHROME(명령 이름이나 경로)의 크롬을 쓴다
const CHROME = process.env.BB_CHROME ? require('node:child_process').execFileSync('which', [process.env.BB_CHROME], { encoding: 'utf8' }).trim() : '';
const ROOT = path.resolve(__dirname, '..'), SHOTS = process.env.SHOTS || '', TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
const SIZES = [['phone', 390, 844, true], ['small', 320, 640, true], ['land', 844, 390, true], ['tablet', 768, 1024, true], ['ipadland', 1024, 768, true], ['pc', 1280, 800, false]].filter((s) => !process.env.ONLY || process.env.ONLY === 'size' || process.env.ONLY === s[0]);
const server = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html')); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TYPE[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });

// ---- 관전 검사 ----
// 화면 시계를 직접 돌려 한 경기를 끝까지 재생하고, 연출이 엔진 결과(dny-manager:live)와 같은지 타석마다 비교한다
const CLOCK = () => {
  let now = 1000, id = 1, Q = [], R = []; performance.now = () => now; window.requestAnimationFrame = (f) => (R.push([id, f]), id++); window.cancelAnimationFrame = (i) => { R = R.filter((x) => x[0] !== i); };
  window.setTimeout = (f, d, ...a) => { if (typeof f !== 'function') return 0; Q.push([id, now + (d || 0), f, a]); return id++; }; window.clearTimeout = (i) => { Q = Q.filter((x) => x[0] !== i); };
  window.RUN = (ms) => { const end = now + ms; while (now < end) { now += 33; for (let k; (k = Q.findIndex((x) => x[1] <= now)) >= 0;) { const x = Q.splice(k, 1)[0]; x[2](...x[3]); } const r = R; R = []; r.forEach((x) => x[1](now)); } };
};
const SPY = () => {   // 타석이 끝날 때마다 화면 상태와 저장된 경기 상태를 비교한다
  const host = document.querySelector('#managerHost'), root = host.shadowRoot, names = {}, T = window.SPYED = { shown: [], bad: [], legs: 0, max: 0, t: performance.now() }, live = () => JSON.parse(localStorage.getItem('dny-manager:live'));
  window.q = (a) => root.querySelector(`[data-act="${a}"]`); window.bar = (a) => document.querySelector(`#mgWatch [data-act="${a}"]`); window.live = live; window.render = () => {}; window.nameOf = names;
  const fin = window.finishPitch; window.finishPitch = function (a, b, end) {
    const was = G.bases.length, x = fin.apply(this, arguments); void was; if (!end) return x;
    const m = live(), e = m.log.filter((z) => z.k !== 'sub').pop(), h = st.hit, sum = (t) => t.ls.reduce((u, v) => u + (v || 0), 0), no = (k, ...v) => T.bad.push([k, e, ...v]);
    T.shown.push([m.n, e.res, e.hl, e.how]); T.max = Math.max(T.max, performance.now() - T.t); T.t = performance.now();
    if (host.style.visibility !== 'hidden') no('경기 화면이 가려짐'); if (sum(G.away) !== m.score[0] || sum(G.home) !== m.score[1]) no('점수', sum(G.away), sum(G.home), m.score);
    if (G.outs !== (e.end ? 3 : m.outs) && !e.walk) no('아웃', G.outs, m.outs); if (!e.end && !e.walk && G.bases.map((z) => !!z).join() !== m.bases.map((z) => !!z).join()) no('주자', m.bases);
    if (h && /^[123]B$|^E$/.test(e.res) && h.play && (h.play.R.some((r) => r && r.out) || h.play.bat && h.play.bat.out)) no('안타에 주자가 아웃되는 연출');
    if (h && h.force) { T.legs++; if (h.force.result.retired.length !== (e.tp ? 3 : e.dp ? 2 : 1)) no('땅볼 아웃 수', h.force.result.retired); } else if (h && e.res === 'OUT' && e.how === 'GO') no('땅볼 송구 없음');
    return x;
  };
};
async function watch(browser, base, mode, seed) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' }); await ctx.route((u) => u.hostname !== '127.0.0.1', (r) => r.abort());
  const page = await ctx.newPage(), errors = []; page.on('pageerror', (e) => errors.push(String(e.stack || e))); page.on('console', (x) => { if (x.type() === 'error' && !/ERR_FAILED|404/.test(x.text())) errors.push(x.text()); }); await page.addInitScript(CLOCK);
  // The real player database and registry load asynchronously; a synthetic second
  // is not a guarantee that the first menu is mounted on a cold browser/cache.
  async function readyFor(selector, shadow=false) {
    for (let i=0;i<120;i++) {
      if (await page.evaluate(({selector,shadow}) => { RUN(100); const root=shadow?document.querySelector('#managerHost')?.shadowRoot:document; return !!root?.querySelector(selector); }, {selector,shadow})) return;
      await page.waitForTimeout(100);
    }
    assert.fail('화면 준비 시간 초과: '+selector);
  }
  const boot = async (resume=false) => { await page.goto(base + '/index.html?engine=2d', { waitUntil: 'load' }); await readyFor('#stMg'); await page.evaluate((s) => { RUN(1000); const r = Math.random, d = Date.now; Math.random = () => 0.5; Date.now = () => s; try { document.querySelector('#stMg').click(); } finally { Math.random = r; Date.now = d; } }, seed); await readyFor(resume?'[data-act="auto"]':'[data-act^="pick:"]',true); await page.evaluate(SPY); };
  await boot(); await page.evaluate((k) => {
    localStorage.setItem('dny_live_v1', '{"keep":1}'); document.querySelector('#managerHost').shadowRoot.querySelector('[data-act^="pick:"]').click(); while (q('cday')) q('cday').click(); q('fill').click(); q('open').click(); q('view:' + k).click(); q('play').click();
  }, mode);
  const end = () => page.evaluate(() => !!q('next')), run = (ms) => page.evaluate((t) => RUN(t), ms), n = () => page.evaluate(() => live().n);
  if (mode === 'full') {
    await run(4000); assert.equal(await page.evaluate(() => !!bar('w:tp') || !!bar('w:ph')), true, '하단 바');
    // 멈추면 1분이 지나도 그대로, 이어 보면 이어진다
    await page.evaluate(() => bar('w:play').click()); const a = await n(), s0 = await page.evaluate(() => NOW); await run(60000); assert.equal(await n(), a); assert.ok(await page.evaluate((t) => NOW - t < 0.1, s0), '멈춘 시계'); await page.evaluate(() => bar('w:play').click()); await run(1500); assert.ok(await page.evaluate((t) => NOW - t > 1 && NOW - t < 2.5, s0), '이어 본 시계');
    // 작전은 타석이 끝난 뒤 열리고, 고르면 이어진다
    let kind = await page.evaluate(() => { const k = bar('w:tp') ? 'tp' : 'ph'; bar('w:' + k).click(); return k; }); assert.equal(await page.evaluate(() => !!q('close')), false, '타석 중에는 열리지 않는다');
    // 타석 종료 시 공수가 바뀌어 예약이 취소될 수 있으므로 새 공수에서 다시 요청한다.
    for (let i = 0; i < 60 && !await page.evaluate(() => !!q('close')); i++) {
      await run(1000);
      const retry = await page.evaluate(() => { if(q('close'))return ''; const k=bar('w:tp')?'tp':'ph', b=bar('w:'+k);if(b && b.getAttribute('aria-pressed')!=='true' && !b.disabled){b.click();return k;}return ''; });
      if(retry) kind=retry;
    } assert.ok(await page.evaluate(() => !!q('close')), '타석 뒤에 열린다'); assert.equal(await page.evaluate(() => document.querySelector('#managerHost').style.visibility), ''); const b = await n(); await run(20000); assert.equal(await n(), b, '고르는 동안 멈춘다');
    if (kind === 'tp') {
      const before = await page.evaluate(() => JSON.stringify(live()));
      await page.evaluate(() => { const r=document.querySelector('#managerHost').shadowRoot; r.querySelectorAll('[data-act^="tac-pit:"]')[1].click(); q('tac-pos:C').click(); Array.from(r.querySelectorAll('[data-act^="tac-bat:"][data-act$=":bench"]')).at(-1).click(); });
      assert.equal(await page.evaluate(() => JSON.stringify(live())),before,'예약 중 원본 경기 상태 불변');
      await page.evaluate(() => q('tac-cancel').click()); assert.equal(await page.evaluate(() => JSON.stringify(live())),before,'취소 시 원본 경기 상태 불변');
      await page.evaluate(() => { bar('w:tp').click(); const r=document.querySelector('#managerHost').shadowRoot; r.querySelectorAll('[data-act^="tac-pit:"]')[1].click(); q('tac-pos:C').click(); Array.from(r.querySelectorAll('[data-act^="tac-bat:"][data-act$=":bench"]')).at(-1).click(); q('tac-apply').click(); });
    } else await page.evaluate(() => document.querySelector('#managerHost').shadowRoot.querySelector('[data-act^="ch:"]').click());
    assert.equal(await page.evaluate(() => live().log.some((e) => e.k === 'sub')), true, kind); await run(40000); assert.ok(await n() > b, '고른 뒤 이어진다');
    // 장면 도중 새로고침: 정해진 결과가 남고 이어서 볼 수 있다
    const c = await page.evaluate(() => localStorage.getItem('dny-manager:live')); await boot(true); assert.equal(await page.evaluate(() => localStorage.getItem('dny-manager:live')), c); assert.equal(await page.evaluate(() => localStorage.getItem('dny_live_v1')), '{"keep":1}', '관전 중 새로고침해도 본게임 저장은 그대로'); await page.evaluate(() => { q('auto').click(); RUN(3000); for (let i = 0; i < 3 && VWSPEED() !== '4배속'; i++) bar('w:speed').click(); function VWSPEED() { return bar('w:speed').textContent; } });
    // 번트와 고의4구를 틈나는 대로 낸다
    await page.evaluate(() => { let k = 0; const go = () => { if (q('next')) return; k++; const b = bar('w:bunt') || k % 40 === 0 && bar('w:walk'); if (b && live() && b.getAttribute('aria-pressed') !== 'true') b.click(); setTimeout(go, 700); }; go(); });
  }
  for (let i = 0; i < 200 && !await end(); i++) await run(20000); assert.ok(await end(), '경기가 끝난다 ' + JSON.stringify(await page.evaluate(() => ({ md: st.mode, p: N9_PAUSE, n: live() && live().n, inn: live() && live().inn, bar: document.querySelector('#mgWatch')?.innerText, vis: document.querySelector('#managerHost').style.visibility, open: anyOpen(), sheet: !!q('close'), txt: document.querySelector('#managerHost').shadowRoot.querySelector('main').innerText.slice(0, 150) }))) + errors[0]);
  const r = await page.evaluate(() => ({ ...SPYED, saved: localStorage.getItem('dny_live_v1'), left: document.body.classList.contains('mgw') || document.querySelector('#mgWatch') !== null || G !== null || N9_PAUSE !== null || MODE === 'cpu' || document.documentElement.hasAttribute('data-n9-landscape'), vis: document.querySelector('#managerHost').style.visibility, min: performance.now() / 60000 }));
  assert.deepEqual(r.bad, [], mode); assert.deepEqual(errors, [], mode); assert.equal(r.saved, '{"keep":1}', '본게임 이어하기 저장'); assert.equal(r.left, false, '본게임 상태를 돌려놓는다'); assert.equal(r.vis, '');
  if (mode === 'full') assert.ok(r.shown.length > 40 && r.shown.some((x) => /BUNT/.test(x[3])), '번트 장면'); else assert.ok(r.shown.length && r.shown.every((x) => mode === 'key' ? x[2] : x[2] === 'crit'), JSON.stringify(r.shown));
  await ctx.close(); return `${r.shown.length}장면 · 송구 ${r.legs} · 한 장면 최대 ${(r.max / 1000).toFixed(0)}초 · 화면 시간 ${r.min.toFixed(0)}분 · 번트 ${r.shown.filter((x) => /BUNT/.test(x[3])).length}`;
}

async function play(browser, base, [size, width, height, mobile]) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: mobile, isMobile: mobile, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block' });
  await ctx.route((u) => u.hostname !== '127.0.0.1', (r) => r.abort());
  const page = await ctx.newPage(), errors = []; page.setDefaultTimeout(process.env.CI ? 30000 : 8000); page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(base + '/index.html?engine=2d', { waitUntil: 'domcontentloaded' }); await page.waitForFunction(() => window.ManagerMode && document.querySelector('#stMg'));
  const open = () => page.evaluate((seed) => { const r = Math.random, d = Date.now; Math.random = () => 0.5; Date.now = () => seed; try { document.querySelector('#stMg').click(); } finally { Math.random = r; Date.now = d; } }, 1000 + width);   // 리그 시드를 고정해 같은 경기를 다시 본다
  let n = 0;
  const look = async (label) => {
    const bad = await page.evaluate(() => {
      const h = document.querySelector('#managerHost'), out = []; if (h.scrollWidth > h.clientWidth + 1) out.push('가로 넘침 ' + h.scrollWidth + '>' + h.clientWidth);
      for (const b of h.shadowRoot.querySelectorAll('button,select,input[type=range]')) { const r = b.getBoundingClientRect(); if (!r.width) continue; if (r.height < 40) out.push('낮은 버튼 ' + b.dataset.act + ' ' + r.height); if (r.left < -1 || r.right > innerWidth + 1) out.push('화면 밖 ' + b.dataset.act); }
      return out.slice(0, 5);
    });
    assert.deepEqual(bad, [], size + ' ' + label); assert.deepEqual(errors, [], size + ' ' + label);
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.waitForTimeout(500); await page.screenshot({ path: path.join(SHOTS, `${size}-${String(++n).padStart(2, '0')}-${label}.png`) }); }
  };
  const $ = (act) => page.locator(`#managerHost [data-act="${act}"]`).first(), tap = (act) => $(act).click(), has = (act) => $(act).count();
  const first = async (prefix) => page.locator(`#managerHost [data-act^="${prefix}"]`).first().click();
  const idle = async () => page.waitForFunction(() => !document.querySelector('#managerHost').shadowRoot.querySelector('[data-act=halt]'), null, { timeout: 120000 });
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('dny-manager:save')));

  await page.locator('#stMg').scrollIntoViewIfNeeded(); await open(); await look('구단선택');
  await first('pick:'); await look('스토브리그');
  await tap('fa'); await look('FA목록'); for (let i = 0; i < 40; i++) { await page.locator('#managerHost [data-act^="fa:"]').nth(i).click(); if (!i) await look('FA제안'); await tap('bid'); if (!await has('bid')) break; await tap('close'); } assert.equal(Object.keys((await saved()).fa.mine).length, 1); await tap('tab:home'); await tap('day'); await look('FA결과');
  await tap('tab:market'); await tap('mk:trade'); const T = page.locator('#managerHost .mg-two > div'); await T.nth(0).locator('button').nth(2).click(); await T.nth(1).locator('button').nth(3).click(); await tap('propose'); await look('트레이드');
  await tap('tab:roster'); await look('선수단'); await first('pl:'); await look('선수상세'); await tap('close');
  await tap('tab:home'); while (await has('cday')) await tap('cday'); await tap('fill'); await tap('open'); assert.equal((await saved()).phase, 'season'); await look('홈');
  assert.equal(await has('tab:tactic'),0); assert.equal(await page.locator('#managerHost .mg-nav button').count(),5); assert.equal(await has('tac:line'),1); await look('홈 전술 및 타순'); await tap('dn:0'); assert.equal((await saved()).auto.line, false); await tap('who:3'); await look('타자교체'); await first('ch:'); await tap('tac:staff'); await look('투수진'); await first('next:');
  // Actual group assignment and simultaneous stat/position training from the manager UI.
  await tap('tab:roster'); await tap('ros:training'); await $('train-group').selectOption('contact');
  const groupRows=page.locator('#managerHost [data-act^="train-group-member:"]');
  assert.ok(await groupRows.count()>=2);
  const leaders=[await groupRows.nth(0).getAttribute('data-act'),await groupRows.nth(1).getAttribute('data-act')].map(x=>x.split(':')[1]);
  for(const id of leaders) await $('train-group-member:'+id).check();
  await $('train-group-leader').selectOption(leaders[0]); await tap('train-group-apply');
  assert.equal((await saved()).players[leaders[0]].train.leader,true);
  assert.equal((await saved()).players[leaders[1]].train.target,'contact');
  await look('훈련반'); await tap('training:'+leaders[0]); await $('train-target:position').selectOption({index:0}); await tap('train-assign:position');
  assert.equal((await saved()).players[leaders[0]].train.target,'contact'); assert.ok((await saved()).players[leaders[0]].positionTrain); await look('동시훈련');
  await tap('train-cancel:position'); assert.equal((await saved()).players[leaders[0]].positionTrain,undefined); assert.ok((await saved()).players[leaders[0]].train.leader);
  await tap('close');
  // Community is read-only, uses real manager-save facts, and keeps the old club notices.
  var beforeCommunity=JSON.stringify(await saved()); await tap('tab:community'); await look('커뮤니티');
  assert.ok(await page.locator('#managerHost .mg-community-post').count()); await first('com-story:'); await look('커뮤니티댓글'); await tap('close');
  await page.locator('#managerHost .mg-community-search').fill('검색결과없음123'); await tap('com-search'); assert.equal(await page.locator('#managerHost .mg-community-post').count(),0);
  await page.locator('#managerHost .mg-community-search').fill(''); await tap('com-search'); await tap('com-mode:article'); assert.ok(await page.locator('#managerHost .mg-community-post').count());
  await tap('com-mode:mail'); assert.ok(await page.locator('#managerHost .mg-mail').count()); assert.equal(JSON.stringify(await saved()),beforeCommunity,'커뮤니티 조회가 세이브를 바꾸지 않음');
  await tap('tab:league'); await look('순위');
  // 직접 지휘: 경기 중 새로고침해도 이어진다
  await tap('tab:home'); await look('경기전'); await tap('view:text'); await tap('play'); await look('경기'); for (let i = 0; i < 6; i++) await tap('pa'); const live = await page.evaluate(() => localStorage.getItem('dny-manager:live'));
  await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForFunction(() => window.ManagerMode && document.querySelector('#stMg')); await open(); assert.equal(await page.evaluate(() => localStorage.getItem('dny-manager:live')), live, '새로고침 뒤 경기가 이어진다'); assert.ok(await has('pa'));
  let changed = false, moments = 0; for (let i = 0; i < 200 && await has('pa'); i++) { if (!changed && await has('tp')) { await tap('tp'); await look('투수교체'); const before=await page.evaluate(()=>JSON.stringify(JSON.parse(localStorage.getItem('dny-manager:live'))));
      await page.locator('#managerHost [data-act^="tac-pit:"]').nth(1).click(); await tap('tac-pos:C');
      await page.locator('#managerHost [data-act^="tac-bat:"][data-act$=":bench"]').last().click();
      assert.equal(await page.evaluate(()=>JSON.stringify(JSON.parse(localStorage.getItem('dny-manager:live')))),before,'예약 중 저장 불변'); await tap('tac-cancel');
      assert.equal(await page.evaluate(()=>JSON.stringify(JSON.parse(localStorage.getItem('dny-manager:live')))),before,'취소 시 저장 불변');
      await tap('tp'); await page.locator('#managerHost [data-act^="tac-pit:"]').nth(1).click(); await tap('tac-pos:C'); await page.locator('#managerHost [data-act^="tac-bat:"][data-act$=":bench"]').last().click(); await tap('tac-apply'); changed = true; } await tap(i % 3 ? 'mom' : 'half'); if (await page.locator('#managerHost .mg-stop').count() && !moments++) await look('승부처'); }
  assert.ok(changed, '투수를 바꿀 수 있다'); await look('경기결과'); assert.equal((await saved()).day, 1); await tap('next');
  await tap('d6'); await idle(); await tap('dn'); await idle(); await look('위임뒤홈'); await tap('tab:league'); await tap('lg:lead'); await look('개인기록'); await tap('tab:roster'); await tap('ros:hurt'); await look('부상'); await tap('tab:home');
  await tap('dall'); await tap('dall'); await idle(); assert.equal((await saved()).phase, 'post'); await look('가을야구'); await tap('dall'); await idle(); assert.equal((await saved()).phase, 'review'); await look('결산');
  await tap('close'); let s = await saved(); if (s.phase === 'fired') { await look('해임'); await first('job:'); s = await saved(); } assert.equal(s.phase, 'draft'); await look('신인지명'); await first('pickp:'); if (await has('dauto')) await tap('dauto');
  while (await has('cday')) await tap('cday'); await tap('fill'); await tap('open'); s = await saved(); assert.equal(s.phase, 'season'); assert.equal(s.year, 2028); await look('둘째시즌'); await tap('exit');
  assert.deepEqual(errors, []); await ctx.close(); return n;
}
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const browser = await playwright.chromium.launch(CHROME ? { executablePath: CHROME } : {}), base = 'http://127.0.0.1:' + server.address().port; let fail = 0;
  const one = async (l, f) => { const t = Date.now(); try { console.log('통과', l, await f(), ((Date.now() - t) / 1000).toFixed(1) + '초'); } catch (e) { fail++; console.error('실패', l, e && e.stack || e); } };
  try { if (process.env.ONLY !== 'size') await Promise.all([['full', 1395], ['key', 1392], ['crit', 1390]].filter((x) => !process.env.ONLY || process.env.ONLY === x[0]).map((x) => one('관전 ' + x[0], () => watch(browser, base, x[0], +process.env.SEED || x[1]))));
    for (const s of SIZES) { const t = Date.now(); try { await play(browser, base, s); console.log('통과', s[0], s[1] + 'x' + s[2], ((Date.now() - t) / 1000).toFixed(1) + '초'); } catch (e) { fail++; console.error('실패', s[0], e && e.stack || e); } } } finally { await browser.close(); server.close(); }
  process.exit(fail ? 1 : 0);
})();
