#!/usr/bin/env node
'use strict';
/* 감독모드 브라우저 검사: node tools/test-manager-ui.cjs
   네 화면 크기에서 구단 선택부터 다음 시즌 개막까지 진행한다. 단계마다 가로 넘침·작은 버튼·콘솔 오류를 확인하고 사진을 남긴다(SHOTS=폴더). */
const fs = require('node:fs'), http = require('node:http'), path = require('node:path'), assert = require('node:assert/strict');
let playwright; try { playwright = require('playwright'); } catch (e) { playwright = require(require('node:child_process').execSync('npm root -g', { encoding: 'utf8' }).trim() + '/playwright'); }
const ROOT = path.resolve(__dirname, '..'), SHOTS = process.env.SHOTS || '', TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
const SIZES = [['phone', 390, 844, true], ['small', 320, 640, true], ['land', 844, 390, true], ['pc', 1280, 800, false]].filter((s) => !process.env.ONLY || process.env.ONLY === s[0]);
const server = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html')); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TYPE[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });

async function play(browser, base, [size, width, height, mobile]) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: mobile, isMobile: mobile, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block' });
  await ctx.route((u) => u.hostname !== '127.0.0.1', (r) => r.abort());
  const page = await ctx.newPage(), errors = []; page.setDefaultTimeout(8000); page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(base + '/index.html', { waitUntil: 'domcontentloaded' }); await page.waitForFunction(() => window.ManagerMode && document.querySelector('#stMg'));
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
  await tap('tab:tactic'); await look('타순'); await tap('dn:0'); assert.equal((await saved()).auto.line, false); await tap('who:3'); await look('타자교체'); await first('ch:'); await tap('tac:staff'); await look('투수진'); await first('next:'); await tap('tab:league'); await look('순위');
  // 직접 지휘: 경기 중 새로고침해도 이어진다
  await tap('tab:home'); await tap('play'); await look('경기'); for (let i = 0; i < 6; i++) await tap('pa'); const live = await page.evaluate(() => localStorage.getItem('dny-manager:live'));
  await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForFunction(() => window.ManagerMode && document.querySelector('#stMg')); await open(); assert.equal(await page.evaluate(() => localStorage.getItem('dny-manager:live')), live, '새로고침 뒤 경기가 이어진다'); assert.ok(await has('pa'));
  let changed = false, moments = 0; for (let i = 0; i < 200 && await has('pa'); i++) { if (!changed && await has('tp')) { await tap('tp'); await look('투수교체'); await first('ch:'); changed = true; } await tap(i % 3 ? 'mom' : 'half'); if (await page.locator('#managerHost .mg-stop').count() && !moments++) await look('승부처'); }
  assert.ok(changed, '투수를 바꿀 수 있다'); await look('경기결과'); assert.equal((await saved()).day, 1); await tap('next');
  await tap('d6'); await idle(); await tap('dn'); await idle(); await look('위임뒤홈'); await tap('tab:league'); await tap('lg:lead'); await look('개인기록'); await tap('tab:roster'); await tap('ros:hurt'); await look('부상'); await tap('tab:home');
  await tap('dall'); await tap('dall'); await idle(); assert.equal((await saved()).phase, 'post'); await look('가을야구'); await tap('dall'); await idle(); assert.equal((await saved()).phase, 'review'); await look('결산');
  await tap('close'); let s = await saved(); if (s.phase === 'fired') { await look('해임'); await first('job:'); s = await saved(); } assert.equal(s.phase, 'draft'); await look('신인지명'); await first('pickp:'); if (await has('dauto')) await tap('dauto');
  while (await has('cday')) await tap('cday'); await tap('fill'); await tap('open'); s = await saved(); assert.equal(s.phase, 'season'); assert.equal(s.year, 2028); await look('둘째시즌'); await tap('exit');
  assert.deepEqual(errors, []); await ctx.close(); return n;
}
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const browser = await playwright.chromium.launch(), base = 'http://127.0.0.1:' + server.address().port; let fail = 0;
  try { await Promise.all(SIZES.map(async (s) => { const t = Date.now(); try { await play(browser, base, s); console.log('통과', s[0], s[1] + 'x' + s[2], ((Date.now() - t) / 1000).toFixed(1) + '초'); } catch (e) { fail++; console.error('실패', s[0], e && e.stack || e); } })); } finally { await browser.close(); server.close(); }
  process.exit(fail ? 1 : 0);
})();
