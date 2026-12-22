#!/usr/bin/env node
// 빌드본을 실제 브라우저로 끝까지 플레이한다. 화면 사진은 .shots/에 남는다.
// playwright-core가 이 컴퓨터에 설치된 Chrome 또는 Edge를 쓴다. 브라우저를 따로 내려받지 않는다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { breaks } from './breaks.mjs';
import { serve } from './serve.mjs';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const ROOT = fileURLToPath(new URL('../', import.meta.url)), SHOTS = path.join(ROOT, '.shots');
const id = JSON.parse(fs.readFileSync(path.join(ROOT, 'game.config.json'), 'utf8')).id;
fs.rmSync(SHOTS, { recursive: true, force: true }); fs.mkdirSync(SHOTS);
const site = await serve(path.join(ROOT, 'dist'));
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const SIZES = [['phone', 390, 844, true], ['small', 320, 568, true], ['landscape', 844, 390, true], ['desktop', 1280, 800, false]];
const phase = (p) => p.evaluate(() => document.body.dataset.phase);
const until = (p, names, timeout = 15000) => p.waitForFunction((n) => n.includes(document.body.dataset.phase), names, { timeout });

async function fits(page, label) { // 버튼이 44px보다 작거나, 화면 밖으로 나가거나, 글자가 잘리면 실패
  const bad = await page.evaluate(() => {
    const out = [], seen = (e) => { const r = e.getBoundingClientRect(); return r.width && r.height ? r : null; };
    if (document.documentElement.scrollWidth > innerWidth) out.push('가로로 넘침');
    for (const e of document.querySelectorAll('button, a.sport')) { const r = seen(e); if (!r) continue; if (r.height < 43.5) out.push('작은 버튼: ' + e.textContent); if (r.left < -1 || r.right > innerWidth + 1) out.push('옆으로 나감: ' + e.textContent); if (e.scrollWidth > e.clientWidth + 1) out.push('버튼 글자 넘침: ' + e.textContent); }
    for (const e of document.querySelectorAll('.foot .btn.main, #pad button, #pauseBtn')) { const r = seen(e); if (r && (r.top < 0 || r.bottom > innerHeight + 1)) out.push('주요 버튼이 화면 밖: ' + e.textContent); }
    for (const e of document.querySelectorAll('#screen h1, #screen p, #screen b, #screen span')) { const r = seen(e); if (r && !e.closest('.bigno, .scroll, .sr') && (r.right > innerWidth + 1 || r.left < -1)) out.push('글자가 화면 밖: ' + e.textContent.slice(0, 20)); }
    const hit = (p, q) => { const a = document.querySelector(p), b = document.querySelector(q), m = a && seen(a), n = b && seen(b); return m && n && m.left < n.right - 1 && n.left < m.right - 1 && m.top < n.bottom - 1 && n.top < m.bottom - 1; };
    for (const [p, q] of [['#hint', '#pad'], ['#board', '#banner'], ['#hint', '#banner']]) if (hit(p, q)) out.push(p + '와 ' + q + '가 겹침');
    return out;
  });
  assert.deepEqual(bad, [], label);
}
const PACE = 4, KEY = `${id}:save`, career = (p) => p.evaluate((k) => JSON.parse(localStorage.getItem(k))?.careers.five ?? null, KEY);
async function court(page, w, h) { // 코트에서 한 동작. 공격은 끌고 나서 슛, 수비는 막다가 점프
  const play = await page.evaluate(() => document.body.dataset.play || ''), hold = async (sel, ms) => { const b = await page.locator(sel).boundingBox(); if (!b) return; await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.waitForTimeout(ms); await page.mouse.up(); };
  if (play.startsWith('off')) { await page.mouse.move(w * 0.3, h * 0.6); await page.mouse.down(); await page.mouse.move(w * 0.3 + 30, h * 0.6 - 60, { steps: 3 }); await page.waitForTimeout(160); await page.mouse.up(); await hold('[data-pad=b]', 20); await hold('[data-pad=a]', 500 / PACE); } else if (play.startsWith('def')) { await page.mouse.move(w * 0.3, h * 0.6); await page.mouse.down(); await page.mouse.move(w * 0.3, h * 0.6 + 20); await page.waitForTimeout(80); await page.mouse.up(); if (play === 'def-gather') await hold('[data-pad=a]', 20); }
  await page.waitForTimeout(40); return play;
}
async function step(page, o) { // 한 단계 진행. 화면을 더하면 여기에도 더한다.
  const p = await phase(page), hit = (act) => page.click(`[data-act=${act}]`, { timeout: 4000 }), { width: w, height: h } = page.viewportSize();
  if (p === 'home') await hit(o.fast ? 'skip' : 'go'); else if (p === 'event') { if (await page.locator('[data-act=next]').count()) await hit('next'); else await hit('choice-0'); } else if (p === 'clutch') await hit(o.hand > 0 ? 'play' : 'auto');
  else if (p === 'court') return `court:${await court(page, w, h)}`; else if (p === 'trait' || p === 'sig') await page.locator('[data-act^=pick-]').first().click(); else if (p === 'offers') await hit('offer-0');
  else if (p === 'retire') { if (o.stay && await page.locator('[data-act=stay]').count()) { o.stay = false; await hit('stay'); } else await hit('leave'); } else if (p === 'done') return p; else await hit('next');
  return p;
}

async function run(size) {
  const errors = [];
  let crash; const crashed = new Promise((_, no) => { crash = no; });
  crashed.catch(() => {});
  return Promise.race([play(size, errors, crash), crashed]); // 화면 오류가 나면 기다리지 않고 바로 실패한다
}
async function play([name, width, height, touch], errors, crash) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { errors.push(String(e)); crash(Error(`${name} 화면 오류: ${e.stack || e}`)); });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const shots = new Set(), shot = async (s) => { if (shots.has(s)) return; shots.add(s); await page.screenshot({ path: path.join(SHOTS, `${name}-${s}.png`) }); };
  await page.goto(site.url + `?pace=${PACE}&seed=7`); await until(page, ['hub']); await fits(page, `${name} 첫 화면`); await shot('hub');
  await page.click('[data-act=settings]'); await fits(page, `${name} 설정`); await shot('settings'); await page.click('[data-act=back]');
  await page.click('[data-act=hall]'); await fits(page, `${name} 전당`); await page.click('[data-act=back]');
  await page.click('[data-act=new]'); await fits(page, `${name} 선수 만들기`); await shot('create');
  await page.fill('#pname', '<b>김수한무</b>'); await page.click('[data-act=pos-PF]'); await page.click('[data-act=start]'); await until(page, ['home']);
  assert.equal((await career(page)).p.name, 'b김수한무/b', `${name}: 이름에서 꺾쇠를 지운다`);
  for (const t of ['player', 'records', 'league', 'home']) { await page.click(`[data-act=tab-${t}]`); await fits(page, `${name} ${t}`); }
  const seen = new Set(), end = Date.now() + 100000, o = { fast: false, hand: 1, stay: true };
  let checked = false, last = '';
  while (Date.now() < end) {
    const p = await phase(page); if (p === 'done') break;
    if (p !== last && p !== 'court') { await fits(page, `${name} ${p}`); await shot(p); } last = p;
    const did = await step(page, o); seen.add(did.split('-')[0] === 'court:off' ? 'off' : did.split('-')[0] === 'court:def' ? 'def' : did);
    if (did.startsWith('court')) { if (!shots.has('court')) { await fits(page, `${name} 코트`); await shot('court'); } if (did.includes('def')) await shot('court-def'); if (did.includes('after')) await shot('court-after'); }
    if (!checked && did.startsWith('court')) { // 승부처 도중에 새로고침해도 끝난 공격권은 남는다
      const c = await career(page); if (c.phase === 'clutch' && c.card.game.log.length >= 1) { checked = true; await page.reload(); await until(page, ['hub']); await page.click('[data-act=resume]'); await until(page, ['clutch']); const n = await career(page); assert.deepEqual(n.card.game.log, c.card.game.log, `${name}: 이어하기가 기록을 잃었다`); }
    }
    if (p === 'clutchEnd') { o.hand = 0; if ((await career(page)).pro >= 1) o.fast = true; }
  }
  await until(page, ['done'], 1000); await fits(page, `${name} 은퇴`); await shot('done');
  assert(checked, `${name}: 이어하기를 확인하지 못했다`);
  for (const s of ['off', 'def', 'event', 'clutchEnd', 'summary', 'draft', 'offers', 'retire']) assert(seen.has(s), `${name}: ${s} 단계를 못 봤다`);
  await page.waitForTimeout(320 / PACE); await page.click('[data-act=keep]'); await until(page, ['hub']); const row = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  assert.equal(row.hall.length, 1, `${name}: 전당에 한 번만 남아야 한다`); assert(!row.careers.five); await page.click('[data-act=hall]'); await fits(page, `${name} 전당 기록`); await shot('hall'); await page.click('[data-act=back]');
  // 연습 한 판을 멈췄다가 나갈 수 있다
  await page.click('[data-act=quick]'); await until(page, ['court']); await page.click('#pauseBtn'); await fits(page, `${name} 멈춤`); await shot('pause'); await page.click('#pauseOut'); await until(page, ['hub']);
  // 망가진 저장값으로도 첫 화면이 뜨고 원본은 남는다
  await page.evaluate((k) => localStorage.setItem(k, '{"careers":{"five":{"p":{"name":"<img src=x>"}}},"__proto__":{"a":1}}'), KEY);
  await page.reload(); await until(page, ['hub']); assert(await page.evaluate((k) => localStorage.getItem(k), `${id}:broken`), `${name}: 손상된 원본 보관`);
  // 오프라인 실행
  await page.evaluate(() => navigator.serviceWorker.ready); await page.reload(); await until(page, ['hub']);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await ctx.setOffline(true); await page.reload(); await until(page, ['hub']); await page.click('[data-act=quick]'); await until(page, ['court']);
  assert.deepEqual(errors, [], `${name} 콘솔 오류`);
  await ctx.close();
  return name;
}
/** 코트 한 장을 계산하는 시간. CPU를 4배 느리게 하고 잰다. 창 없는 브라우저는 30프레임에 묶여 있어 프레임 간격 대신 계산 시간을 본다. */
async function frames() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }), page = await ctx.newPage(), cdp = await ctx.newCDPSession(page);
  await page.addInitScript(() => { const raf = window.requestAnimationFrame.bind(window); window.__js = []; window.requestAnimationFrame = (f) => raf((t) => { const a = performance.now(); f(t); window.__js.push(performance.now() - a); }); });
  await page.goto(site.url + '?debug&seed=7'); await until(page, ['hub']); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 }); await page.click('[data-act=quick]'); await page.keyboard.down('ArrowUp'); await page.waitForTimeout(6000);
  const r = await page.evaluate(() => { const f = window.__js.slice(20).sort((a, b) => a - b); return { 수: f.length, 중앙: f[f.length >> 1], 상위5: f[Math.floor(f.length * 0.95)] }; });
  await ctx.close(); return r;
}
const [done, broke] = await Promise.all([Promise.allSettled(SIZES.map(run)), breaks(browser, site.url)]);
const perf = process.argv.includes('--fps') || done.every((d) => d.status === 'fulfilled') ? await frames() : null;
await browser.close(); site.close();
const bad = done.filter((d) => d.status === 'rejected');
bad.forEach((d) => console.error(d.reason));
broke.filter((b) => !b.ok).forEach((b) => console.error(`깨뜨리기 실패: ${b.name} ${b.why}`));
if (bad.length || broke.some((b) => !b.ok)) process.exit(1);
console.log(`브라우저 검사 통과: ${done.map((d) => d.value).join(', ')} (사진은 .shots/), 깨뜨리기 ${broke.length}개`);
console.log(`CPU 4배 감속, 한 장 계산: 중앙 ${perf.중앙.toFixed(1)}ms, 상위 5% ${perf.상위5.toFixed(1)}ms (${perf.수}장)`);
if (perf.중앙 > 16.7) { console.error('60프레임을 지킬 수 없다'); process.exit(1); }
