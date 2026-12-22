#!/usr/bin/env node
// 일부러 깨뜨려 보는 검사. 한 번 고친 문제가 돌아오면 실패한다. smoke가 함께 돌린다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { act, newCareer } from '../core/career/flow.mjs';
import { autoAction } from '../core/career/auto.mjs';
import { emptySave } from '../core/save.mjs';
import { makeRng } from '../core/rng.mjs';
import { FORM, loadPack } from '../tests/helpers.mjs';
import { serve } from './serve.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url)), KEY = `${JSON.parse(fs.readFileSync(`${ROOT}game.config.json`, 'utf8')).id}:save`, pack = loadPack();
/** 원하는 단계까지 진행한 저장값 */
function saveAt(want, seed = 5) {
  let c = newCareer(seed, FORM, pack); const rng = makeRng(3);
  for (let i = 0; i < 3000 && !want(c); i++) { const n = act(c, autoAction(c, pack, rng), pack); c = n === c ? act(c, { type: 'choose', i: 0 }, pack) : n; }
  assert(want(c), '원하는 단계를 못 만들었다'); return { ...emptySave(), taught: true, careers: { five: c } };
}
const until = (p, name) => p.waitForFunction((n) => document.body.dataset.phase === n, name, { timeout: 8000 });
const career = (p) => p.evaluate((k) => JSON.parse(localStorage.getItem(k)).careers.five, KEY);
const phase = (p) => p.evaluate(() => document.body.dataset.phase);
async function twice(p, sel) { const b = await p.locator(sel).boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2; await p.mouse.click(x, y); await p.waitForTimeout(60); await p.mouse.click(x, y); await p.waitForTimeout(150); }
async function released(p) { // 공이 손을 떠날 때까지 슛을 누른다
  await until(p, 'court'); await p.waitForTimeout(100); await p.keyboard.down('Space');
  await p.waitForFunction(() => /flight/.test(document.body.dataset.play), null, { timeout: 8000 }); await p.keyboard.up('Space');
}

const CASES = {
  async '연타: 구간 진행을 두 번 눌러도 한 구간만 간다'(open) {
    for (let seed = 5; seed < 9; seed++) {
      const s = saveAt((c) => c.phase === 'block' && c.stage === 'pro' && c.season.block === 1, seed), { p, ctx } = await open(s); await p.click('[data-act=resume]'); await until(p, 'home'); await p.waitForTimeout(350);
      await twice(p, '[data-act=go]'); const c = await career(p); assert.equal(c.season.block, 2); assert(!(c.phase === 'event' && c.card.pick != null), '이벤트까지 골라 버렸다'); await ctx.close();
    }
  },
  async '연타: 커리어 지우기는 확인을 따로 눌러야 한다'(open) {
    const { p } = await open(saveAt((c) => c.season.block === 1)); await p.click('[data-act=settings]'); await twice(p, '[data-act=drop]'); await twice(p, '[data-act=yes]').catch(() => {});
    const { p: q } = await open(saveAt((c) => c.season.block === 1)); await q.click('[data-act=settings]'); await q.click('[data-act=drop]'); await q.evaluate(() => document.querySelector('[data-act=yes]').click()); assert(await career(q), '누르자마자 지워졌다');
  },
  async '결과가 정해진 슛은 나갔다 와도 되돌릴 수 없다'(open) {
    const s = saveAt((c) => c.phase === 'clutch'), { p } = await open(s); await p.click('[data-act=resume]'); await until(p, 'clutch'); await p.waitForTimeout(350); await p.click('[data-act=play]'); await released(p);
    assert.equal((await career(p)).card.game.log.length, 1, '공이 손을 떠난 순간 저장되지 않았다'); await p.click('#pauseBtn'); await p.click('#pauseOut'); await until(p, 'clutch'); assert.equal((await career(p)).card.game.log.length, 1);
    await p.waitForTimeout(350); await p.click('[data-act=play]'); await until(p, 'court'); assert.match(await p.evaluate(() => document.body.dataset.play), /^def/);
  },
  async '연습판에서 나가면 커리어가 아니라 첫 화면이다'(open) {
    const { p } = await open(saveAt((c) => c.phase === 'clutch')); await p.click('[data-act=quick]'); await until(p, 'court'); await p.click('#pauseBtn'); await p.click('#pauseOut'); await p.waitForTimeout(100); assert.equal(await phase(p), 'hub');
  },
  async '멈춤 창은 스페이스로도 닫힌다'(open) {
    const { p } = await open(emptySave()); await p.click('[data-act=quick]'); await until(p, 'court'); await p.keyboard.press('Escape'); assert(await p.isVisible('#pause')); await p.keyboard.press('Space'); assert(!(await p.isVisible('#pause')));
  },
  async '다른 앱에 다녀오면 멈춰 있다'(open) {
    const { p } = await open(emptySave()); await p.click('[data-act=quick]'); await until(p, 'court');
    await p.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }); assert(await p.isVisible('#pause'));
    const t = await p.textContent('#clock'); await p.waitForTimeout(1200); assert.equal(await p.textContent('#clock'), t);
  },
  async '두 창: 나중 창이 저장하면 먼저 창은 덮어쓰지 않는다'(open) {
    const { p, ctx } = await open(saveAt((c) => c.phase === 'block' && c.season.block === 1)), q = await ctx.newPage(); await q.goto(p.url()); await until(q, 'hub');
    await p.click('[data-act=resume]'); await q.click('[data-act=resume]'); await q.waitForTimeout(350); await q.click('[data-act=go]'); await q.waitForTimeout(200); const now = JSON.stringify(await career(q));
    await p.waitForTimeout(200); await p.click('[data-act=go]'); await p.waitForTimeout(200); assert.equal(JSON.stringify(await career(q)), now); assert(await p.isVisible('#toast'));
  },
  async '저장 공간이 없어도 계속 할 수 있고 알려 준다'(open) {
    const { p } = await open(emptySave()); await p.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
    await p.click('[data-act=new]'); await p.click('[data-act=start]'); await until(p, 'home'); assert.match(await p.textContent('#toast'), /저장할 수 없습니다/);
  },
  async '경기 중에 돌려도 버튼이 화면 안에 있다'(open) {
    const { p } = await open(emptySave()); await p.click('[data-act=quick]'); await until(p, 'court');
    for (const [width, height] of [[844, 390], [390, 844], [320, 568], [568, 320]]) { await p.setViewportSize({ width, height }); await p.waitForTimeout(80); assert(await p.evaluate(() => [...document.querySelectorAll('#pad button, #pauseBtn, #board')].every((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; })), `${width}x${height}`); }
  },
  async '파일을 받지 못하면 다시 시도할 수 있다'(open, url, browser) {
    const ctx = await browser.newContext(), p = await ctx.newPage(); let cut = true; await p.route('**/events.json', (r) => (cut ? r.abort() : r.continue())); await p.goto(url); await p.waitForSelector('[data-act=retry]', { timeout: 5000 }); cut = false; await p.click('[data-act=retry]'); await until(p, 'hub'); await ctx.close();
  },
  async '망가진 파일은 지금 기록을 바꾸지 않는다'(open) {
    const s = saveAt((c) => c.season.block === 1), { p } = await open(s); await p.click('[data-act=settings]'); const was = JSON.stringify(await career(p));
    for (const body of ['', '{', '{"kind":"signature-sports","careers":{"five":{"p":1}}}', 'x'.repeat(500000)]) { await p.setInputFiles('#file', { name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(body) }); await p.waitForTimeout(80); assert(!(await p.locator('[data-act=yes]').count())); }
    assert.equal(JSON.stringify(await career(p)), was);
  },
};
export async function breaks(browser, url) {
  const open = async (save) => { const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }), p = await ctx.newPage(); p.setDefaultTimeout(8000); await p.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, [KEY, JSON.stringify(save)]); await p.goto(`${url}?seed=7`); await until(p, 'hub'); return { p, ctx }; };
  const names = Object.keys(CASES), out = await Promise.allSettled(names.map((n) => CASES[n](open, url, browser)));
  return names.map((n, i) => ({ name: n, ok: out[i].status === 'fulfilled', why: String(out[i].reason?.message || '').split('\n').slice(0, 6).join(' ') }));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { chromium } = createRequire(import.meta.url)('playwright-core'), site = await serve(`${ROOT}dist`), b = await chromium.launch({ channel: 'chrome' });
  const r = await breaks(b, site.url); await b.close(); site.close(); for (const x of r) console.log(x.ok ? '통과' : '실패', x.name, x.why.slice(0, 260)); process.exit(r.every((x) => x.ok) ? 0 : 1);
}
