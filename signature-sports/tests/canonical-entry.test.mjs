import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LINKS, clubLink } from '../app/config.mjs';

const hub = readFileSync(new URL('../app/screens/hub.mjs', import.meta.url), 'utf8');
test('sports village and main game cards navigate to the canonical standalone URL', () => {
  const base = 'https://seung000313-oss.github.io/Bb/sports/';
  for (const id of ['five','eleven']) {
    assert.equal(new URL(LINKS[id], base).href, base + id + '/');
    assert.ok(hub.includes(`href:LINKS.${id},class:'btn tag','data-act':'go-${id}'`));
  }
  assert.ok(hub.includes("href:LINKS[id],class:'enter','data-act':`enter-${id}`"));
});
test('portal routes saved season modes to the canonical individual games', () => {
  assert.ok(hub.includes('clubLink(id,mode)'));
  assert.ok(!hub.includes('통합 경기'));
  assert.ok(hub.includes("tile('play','경기'"));
});

test('per-game season center routes and standalone storage stay separate', async () => {
  const {standaloneCareerStatus,STANDALONE_KEYS}=await import('../app/sport-status.mjs');
  const db=new Map([[STANDALONE_KEYS[0],JSON.stringify({'mypath:Bob':{games:5,bio:{name:'Bob'}}})],[STANDALONE_KEYS[2],JSON.stringify({v:1,preferred:'p123',profiles:[{id:'p123',name:'Kim',year:2,ledger:[{}]}]})]]);
  const storage={getItem:k=>db.get(k),setItem(){throw Error('read only')}};
  assert.equal(standaloneCareerStatus('five',storage).headline,'Bob');
  assert.equal(standaloneCareerStatus('eleven',storage).headline,'Kim');
  assert.equal(clubLink('five','manager'),'/Bb/sports/five/?mode=manager');
  assert.equal(clubLink('eleven','career'),'/Bb/sports/eleven/?mode=career');
});
test('canonical deployed game pages boot the current shared match engine, not the old standalone', () => {
  for(const id of ['five','eleven']){
    const root=new URL('../../sports/'+id+'/',import.meta.url);
    const live=readFileSync(new URL('index.html',root),'utf8');
    const old=readFileSync(new URL('legacy.html',root),'utf8');
    const alias=readFileSync(new URL('club/index.html',root),'utf8');
    assert.ok(live.includes('data-sport="'+id+'"'));
    assert.match(live,/<script type="module" src="\.\.\/app\/main\.mjs">/);
    assert.match(live,/canonical-theme\.css/);
    assert.match(alias,/<script type="module" src="\.\.\/\.\.\/app\/main\.mjs">/);
    assert.doesNotMatch(live,/r42\/ui\.mjs|r17\/view\.js/);
    assert.match(old,id==='five'?/r42\/ui\.mjs/:/r17\/view\.js/);
  }
});
