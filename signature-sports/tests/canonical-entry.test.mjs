import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LINKS } from '../app/config.mjs';

const hub = readFileSync(new URL('../app/screens/hub.mjs', import.meta.url), 'utf8');
test('sports village and main game cards navigate to the canonical standalone URL', () => {
  const base = 'https://seung000313-oss.github.io/Bb/sports/';
  for (const id of ['five','eleven']) {
    assert.equal(new URL(LINKS[id], base).href, base + id + '/');
    assert.ok(hub.includes(`href:LINKS.${id},class:'btn tag','data-act':'go-${id}'`));
  }
  assert.ok(hub.includes("href:LINKS[id],class:'enter','data-act':`enter-${id}`"));
});
test('existing unified careers, manager and match still have explicit entry points', () => {
  assert.ok(hub.includes("card('career','통합 선수키우기'"));
  assert.ok(hub.includes("card('manager','통합 감독모드'"));
  assert.ok(hub.includes("button(`play-${id}`,'통합 경기',()=>app.openSport(id)"));
});
