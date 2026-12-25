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
// bar는 주소창이 보이는 휴대폰이다. 앱으로 설치한 화면만 보면 아래쪽 버튼이 잘리는 것을 놓친다
const SIZES = [['phone', 390, 844, true], ['bar', 390, 664, true], ['small', 320, 568, true], ['landscape', 844, 390, true], ['desktop', 1280, 800, false]];
const phase = (p) => p.evaluate(() => document.body.dataset.phase);
const until = (p, names, timeout = 15000) => p.waitForFunction((n) => n.includes(document.body.dataset.phase), names, { timeout });

// 화면마다 꼭 있어야 하는 버튼(data-act). 화면을 고칠 때 버튼이 빠지거나 가려지면 실패한다. 버튼을 더하면 여기에도 적는다.
const NEED = { title: ['opp0', 'settings'], settings: ['sound', 'calm', 'back'], result: ['home'] };
async function fits(page, label, need) { // 버튼이 작거나, 화면 밖이거나, 글자가 넘치거나, 빠졌으면 실패
  const bad = await page.evaluate((need) => {
    const out = [];
    if (document.documentElement.scrollWidth > innerWidth) out.push('가로로 넘침');
    const box = document.querySelector('#panel').getBoundingClientRect();
    if (box.width && (box.left < 0 || box.right > innerWidth || box.top < 0 || box.bottom > innerHeight)) out.push('창이 화면 밖');
    for (const b of document.querySelectorAll('button')) { const r = b.getBoundingClientRect(); if (r.width && r.height < 44) out.push('작은 버튼: ' + b.textContent); if (r.width && (b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1)) out.push('버튼 글자 넘침: ' + b.textContent); }
    // 창 안의 칸은 서로 겹치지 않고 내용이 칸을 넘지 않는다. 낮은 가로 화면에서 칸이 눌리면 여기서 걸린다. 떠 있는 장식과 스크롤되는 칸은 뺀다
    const rows = [...document.querySelectorAll('#panel>*')].filter((e) => e.getClientRects().length && getComputedStyle(e).position !== 'absolute').map((e) => [e, e.getBoundingClientRect()]), nm = (e) => e.className || e.tagName;
    rows.forEach(([e, r], i) => {
      if (getComputedStyle(e).overflowY === 'visible' && [...e.children].some((c) => getComputedStyle(c).position !== 'absolute' && c.getBoundingClientRect().bottom > r.bottom + 3)) out.push('창의 칸이 넘침: ' + nm(e));
      for (const [f, o] of rows.slice(i + 1)) if (r.left < o.right - 1 && o.left < r.right - 1 && r.top < o.bottom - 1 && o.top < r.bottom - 1) out.push(`창의 칸이 겹침: ${nm(e)} ${nm(f)}`);
    });
    const ids = [...document.querySelectorAll('[id]')].map((e) => e.id); for (const i of new Set(ids)) if (ids.indexOf(i) !== ids.lastIndexOf(i)) out.push('같은 id: ' + i);
    for (const act of need) {
      const b = document.querySelector(`[data-act="${act}"]`); if (!b) { out.push('없는 버튼: ' + act); continue; }
      b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(), top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      if (!r.width || !b.contains(top)) out.push('가려진 버튼: ' + act);
    }
    return out;
  }, NEED[need]);
  assert.deepEqual(bad, [], label);
}
// 화면 위 글자(점수판, 안내, 게이지, 판정)가 서로 겹치거나 화면 밖으로 나가면 실패한다. 글자 요소를 더하면 여기에도 적는다. 캔버스에 그린 글자는 사진으로 본다.
const TEXTS = ['#hud', '#hint', '#gauge', '#call.on'];
async function apart(page, label) {
  const bad = await page.evaluate((list) => {
    const out = [], boxes = [];
    for (const q of list) {
      const el = document.querySelector(q); if (!el || el.hidden || (!el.children.length && !el.textContent.trim())) continue;
      const g = document.createRange(); g.selectNodeContents(el); const r = el.children.length ? el.getBoundingClientRect() : g.getBoundingClientRect(); // 글만 든 요소는 글자가 차지한 자리만 잰다
      if (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight) out.push('화면 밖: ' + q);
      for (const [p, o] of boxes) if (r.left < o.right && o.left < r.right && r.top < o.bottom && o.top < r.bottom) out.push(`겹침: ${p} ${q}`);
      boxes.push([q, r]);
    }
    return out;
  }, TEXTS);
  assert.deepEqual(bad, [], label);
}
// 버튼은 화면이 바뀐 직후의 누름을 받지 않으므로 사람처럼 잠깐 기다렸다가 누른다
const act = async (page, name) => { await page.waitForTimeout(120); await page.click(`[data-act=${name}]`); };
// 그 단계가 화면에 나온 순간 새로고침한다. 배속에서도 놓치지 않게 페이지 안에서 기다린다.
async function leaveAt(page, name) {
  await page.evaluate((n) => { const f = () => { if (document.body.dataset.phase !== n) return requestAnimationFrame(f); sessionStorage.setItem('left', n); location.reload(); }; f(); }, name);
  const end = Date.now() + 15000;
  for (;;) {
    assert(Date.now() < end, `${name} 단계에서 나가지 못했다`);
    try { if (await page.evaluate((n) => sessionStorage.getItem('left') === n && document.body.dataset.phase === 'title', name)) return; await step(page); } catch (e) { if (!/context was destroyed|navigation/i.test(e.message)) throw e; }
  }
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
  await until(page, ['title']); await fits(page, `${name} 첫 화면`, 'title'); await shot('1-title');

  await act(page, 'settings'); await fits(page, `${name} 설정`, 'settings'); await act(page, 'back');
  // 다른 모드·게임의 저장은 건드리지 않아야 한다. 모드를 더하면 그 모드의 저장 키를 여기에 적는다.
  const OTHER = { 'other-mode:save': '{"keep":1}' };
  await page.evaluate((o) => { for (const k in o) localStorage.setItem(k, o[k]); }, OTHER);
  const others = () => page.evaluate((ks) => Object.fromEntries(ks.map((k) => [k, localStorage.getItem(k)])), Object.keys(OTHER));
  const read = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)).match, `${id}:save`);
  // 결과가 보이기 직전에 나갔다 와도 무를 수 없어야 한다. 결과를 정하는 행동을 더하면 그 단계도 여기에 적는다.
  await act(page, 'opp0');
  for (const [at, me, cpu] of [['fly', 1, 0], ['defend', 1, 1]]) {
    await leaveAt(page, at); const m = await read();
    assert.deepEqual([m.me.length, m.cpu.length], [me, cpu], `${name}: ${at}에서 나가면 결과를 무를 수 있다`); await act(page, 'resume');
  }
  await page.reload(); await until(page, ['title']); await page.evaluate((k) => localStorage.removeItem(k), `${id}:save`); await page.reload(); await until(page, ['title']);
  await act(page, 'opp0'); await until(page, ['aim']); await page.waitForTimeout(120);
  // 연타: 두 번째 누름이 다음 단계의 입력으로 들어가면 안 된다
  const twice = await page.evaluate(() => { for (let i = 0; i < 2; i++) document.querySelector('#stage').dispatchEvent(new PointerEvent('pointerdown', { isPrimary: true, clientX: innerWidth / 2, clientY: innerHeight * 0.42 })); return document.body.dataset.phase; });
  assert.equal(twice, 'gauge', `${name}: 연타가 다음 단계까지 눌렀다`);
  const seen = new Set(['aim']);
  // 중간에 새로고침해도 이어져야 한다
  const end = Date.now() + 90000;
  while (!seen.has('defend') && Date.now() < end) { if (!seen.has('gauge') && await phase(page) === 'gauge') await shot('2-gauge'); const p = await step(page); await apart(page, `${name} ${p}`); if (p === 'defend') await shot('3-defend'); seen.add(p); }
  const before = await read();
  assert(before && before.me.length >= 1, `${name}: 경기 중 저장이 없다`);
  await page.reload(); await until(page, ['title']); assert.deepEqual(await others(), OTHER, `${name}: 경기 중 새로고침이 다른 저장을 바꿨다`); await act(page, 'resume');
  await until(page, ['aim', 'ready']);
  const after = await read();
  assert(after.me.length >= before.me.length && after.seed === before.seed, `${name}: 이어하기가 기록을 잃었다`);
  while (await phase(page) !== 'result' && Date.now() < end) { const p = await step(page); await apart(page, `${name} ${p}`); seen.add(p); }
  await until(page, ['result'], 1000); await fits(page, `${name} 결과`, 'result'); await shot('4-result');
  for (const s of ['aim', 'gauge', 'fly', 'ready', 'defend']) assert(seen.has(s), `${name}: ${s} 단계를 못 봤다`);
  await page.waitForTimeout(120);
  const after2 = await page.evaluate(() => { document.querySelector('[data-act=home]').click(); for (const b of [...document.querySelectorAll('button')]) b.click(); return document.body.dataset.phase + (document.querySelector('[data-act=back]') ? ' 설정' : ''); });
  assert.equal(after2, 'title', `${name}: 연타가 다음 화면의 버튼까지 눌렀다`);
  // 나가면 앞 경기의 상태가 화면에 남지 않는다
  const left = await page.evaluate(() => ({ hud: document.querySelector('#hud').hidden, gauge: document.querySelector('#gauge').hidden, hint: document.querySelector('#hint').textContent, resume: !!document.querySelector('[data-act=resume]') }));
  assert.deepEqual(left, { hud: true, gauge: true, hint: '', resume: false }, `${name}: 나간 뒤 경기 상태가 남았다`); assert.deepEqual(await others(), OTHER, `${name}: 다른 저장을 바꿨다`);
  const total = await page.evaluate((k) => { const s = JSON.parse(localStorage.getItem(k)); return s.wins + s.losses + s.draws; }, `${id}:save`);
  assert.equal(total, 1, `${name}: 전적이 한 번만 쌓여야 한다`);

  // 망가진 저장값으로도 첫 화면이 떠야 한다
  await page.evaluate((k) => localStorage.setItem(k, '{"match":{"me":["<img src=x>"]},"wins":-5,"__proto__":{"a":1}}'), `${id}:save`);
  await page.reload(); await until(page, ['title']);
  // 오프라인 실행
  await page.evaluate(() => navigator.serviceWorker.ready); await page.reload(); await until(page, ['title']);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await ctx.setOffline(true); await page.reload(); await until(page, ['title']);
  await act(page, 'opp0'); await until(page, ['aim']);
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
