#!/usr/bin/env node
// 빌드본을 실제 브라우저로 끝까지 플레이한다. 화면 사진은 .shots/에 남는다.
// Playwright가 필요하다: 전역 설치본을 쓰거나 npm i -D playwright
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = fileURLToPath(new URL('../', import.meta.url)), SHOTS = path.join(ROOT, '.shots');
const id = JSON.parse(fs.readFileSync(path.join(ROOT, 'game.config.json'), 'utf8')).id;
fs.rmSync(SHOTS, { recursive: true, force: true }); fs.mkdirSync(SHOTS);
const site = await serve(path.join(ROOT, 'dist'));
const browser = await chromium.launch();
const SIZES = [['phone', 390, 844, true], ['small', 320, 568, true], ['landscape', 844, 390, true], ['desktop', 1280, 800, false]];
const phase = (p) => p.evaluate(() => document.body.dataset.phase);
const until = (p, names, timeout = 15000) => p.waitForFunction((n) => n.includes(document.body.dataset.phase), names, { timeout });

async function fits(page, label) { // 버튼이 44px보다 작거나 화면 밖으로 나가면 실패
  const bad = await page.evaluate(() => {
    const out = [];
    if (document.documentElement.scrollWidth > innerWidth) out.push('가로로 넘침');
    const box = document.querySelector('#panel').getBoundingClientRect();
    if (box.width && (box.left < 0 || box.right > innerWidth || box.top < 0 || box.bottom > innerHeight)) out.push('창이 화면 밖');
    for (const b of document.querySelectorAll('button')) { const r = b.getBoundingClientRect(); if (r.width && r.height < 44) out.push('작은 버튼: ' + b.textContent); }
    return out;
  });
  assert.deepEqual(bad, [], label);
}
async function step(page) { // 한 단계 진행. 게임을 바꾸면 이 함수와 끝 조건을 바꾼다.
  const p = await phase(page), { width: w, height: h } = page.viewportSize();
  if (p === 'aim' || p === 'gauge' || p === 'defend') await page.mouse.click(w * (0.3 + Math.random() * 0.4), h * 0.42);
  await page.waitForTimeout(60);
  return p;
}

async function run(size) {
  const errors = [];
  let crash; const crashed = new Promise((_, no) => { crash = no; });
  crashed.catch(() => {});
  return Promise.race([play(size, errors, crash), crashed]); // 화면 오류가 나면 기다리지 않고 바로 실패한다
}
async function play([name, width, height, touch], errors, crash) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { errors.push(String(e)); crash(Error(`${name} 화면 오류: ${e.stack || e}`)); });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const shot = (s) => page.screenshot({ path: path.join(SHOTS, `${name}-${s}.png`) });
  await page.goto(site.url + '?pace=4&seed=7');
  await until(page, ['title']); await fits(page, `${name} 첫 화면`); await shot('1-title');

  await page.click('[data-act=settings]'); await fits(page, `${name} 설정`); await page.click('[data-act=back]');
  await page.click('[data-act=opp0]');
  const seen = new Set();
  // 중간에 새로고침해도 이어져야 한다
  const end = Date.now() + 90000;
  while (!seen.has('defend') && Date.now() < end) { if (!seen.has('gauge') && await phase(page) === 'gauge') await shot('2-gauge'); const p = await step(page); if (p === 'defend') await shot('3-defend'); seen.add(p); }
  const read = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)).match, `${id}:save`);
  const before = await read();
  assert(before && before.me.length >= 1, `${name}: 경기 중 저장이 없다`);
  await page.reload(); await until(page, ['title']); await page.click('[data-act=resume]');
  await until(page, ['aim', 'ready']);
  const after = await read();
  assert(after.me.length >= before.me.length && after.seed === before.seed, `${name}: 이어하기가 기록을 잃었다`);
  while (await phase(page) !== 'result' && Date.now() < end) seen.add(await step(page));
  await until(page, ['result'], 1000); await fits(page, `${name} 결과`); await shot('4-result');
  for (const s of ['aim', 'gauge', 'fly', 'ready', 'defend']) assert(seen.has(s), `${name}: ${s} 단계를 못 봤다`);
  await page.click('[data-act=home]'); await until(page, ['title']);
  const total = await page.evaluate((k) => { const s = JSON.parse(localStorage.getItem(k)); return s.wins + s.losses + s.draws; }, `${id}:save`);
  assert.equal(total, 1, `${name}: 전적이 한 번만 쌓여야 한다`);

  // 망가진 저장값으로도 첫 화면이 떠야 한다
  await page.evaluate((k) => localStorage.setItem(k, '{"match":{"me":["<img src=x>"]},"wins":-5,"__proto__":{"a":1}}'), `${id}:save`);
  await page.reload(); await until(page, ['title']);
  // 오프라인 실행
  await page.evaluate(() => navigator.serviceWorker.ready); await page.reload(); await until(page, ['title']);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await ctx.setOffline(true); await page.reload(); await until(page, ['title']);
  await page.click('[data-act=opp0]'); await until(page, ['aim']);
  assert.deepEqual(errors, [], `${name} 콘솔 오류`);
  await ctx.close();
  return name;
}
const done = await Promise.allSettled(SIZES.map(run));
await browser.close(); site.close();
const bad = done.filter((d) => d.status === 'rejected');
bad.forEach((d) => console.error(d.reason));
if (bad.length) process.exit(1);
console.log(`브라우저 검사 통과: ${done.map((d) => d.value).join(', ')} (사진은 .shots/)`);
