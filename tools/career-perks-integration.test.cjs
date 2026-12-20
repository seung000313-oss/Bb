'use strict';
// 본게임(실명판) 세 번째 모드 '선수키우기' 검사: node --test tools/career-real.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const bundle = read('assets/career.js');
const db = JSON.parse(read('data/player-db.json'));

function fakeDom() {
  const listeners = new WeakMap();
  function node(tag) {
    const n = {
      tag, children: [], style: {}, attrs: {}, className: '', value: '', _text: '', parent: null,
      get firstChild() { return this.children[0] || null; },
      get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); },
      set textContent(v) { this._text = String(v); this.children = []; },
      appendChild(c) { c.parent = this; this.children.push(c); return c; },
      removeChild(c) { this.children = this.children.filter((x) => x !== c); return c; },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
      addEventListener(type, fn) { const m = listeners.get(this) || {}; (m[type] = m[type] || []).push(fn); listeners.set(this, m); },
      fire(type) { ((listeners.get(this) || {})[type] || []).forEach((f) => f({ target: this })); },
      attachShadow() { const s = node('#shadow'); s.host = this; s.ownerDocument = document; this.shadowRoot = s; return s; },
      querySelector(sel) { const cls = sel.replace(/^\./, ''); return find(this, (x) => x !== this && String(x.className).split(' ').includes(cls)); }
    };
    n.ownerDocument = document;
    return n;
  }
  const find = (n, pred) => {
    if (pred(n)) return n;
    for (const c of n.children.concat(n.shadowRoot ? [n.shadowRoot] : [])) { const f = find(c, pred); if (f) return f; }
    return null;
  };
  const document = { createElement: (t) => node(t), createElementNS: (ns, t) => node(t) };
  const body = node('body');
  const ver = node('span'); ver.className = 'ver'; ver.textContent = 'v10.0'; body.appendChild(ver);
  document.body = body;
  document.querySelector = (sel) => body.querySelector(sel);
  return { document, body, find };
}

function load() {
  const dom = fakeDom();
  const queue = [], store = new Map(), errors = [];
  const ctx = {
    document: dom.document, navigator: {}, location: { protocol: 'file:' },
    console: { log() {}, warn: (...a) => errors.push(a.join(' ')), error: (...a) => errors.push(a.join(' ')) },
    setTimeout: (fn) => { queue.push(fn); return queue.length; },
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    Date, Math, JSON, TextEncoder, Promise
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(bundle, ctx);
  return { ctx, dom, queue, store, errors };
}

test('mounted bundle: career purchase confirmation, stale click, reload, unique selection',async()=>{
 const {ctx,dom,store}=load();
 ctx.CareerReal.open();
 const {flow,adapter}=ctx.CareerReal,C=ctx.CareerCore;
 let st=flow.newCareer({name:'테스트',role:'B',position:'SS',number:7,seed:11});
 flow.chooseType(st,st.player.recommendedType);
 for(let i=0;st.stage==='hs';i++){assert.ok(i<60);if(flow.step(st).kind==='event')await flow.resolvePending(st);}
 flow.runDraft(st);flow.enterPro(st,7);
 for(let i=0;i<400;i++){const ret=flow.step(st,25);if(ret.kind==='event')await flow.resolvePending(st);if(ret.kind==='seasonEnd')break;}
 flow.finishSeason(st);assert.equal(st.records.length,1);
 st.records[0].salary=120000;st.player.ovrPeak=95;
 const key=adapter.storageKey;store.set(key,flow.save(st));
 const restored=flow.load(store.get(key));
 assert.equal(C.perks.wallet(restored).balance,120000);assert.equal(restored.skillChoice.ids.length,3);
 const root=dom.document.createElement('main');
 const app=ctx.CareerUI.app.mount(root,{core:C,adapter,tuning:JSON.parse(bundle.match(/^var DATA = (.+);$/m)[1]).tuning,flow,storage:ctx.localStorage,defer:()=>{},perkParks:()=>[{id:'oracle',name:'오라클 파크'}]});
 const click=a=>{const el=dom.find(root,n=>n.attrs['data-act']===a);assert.ok(el,a);el.fire('click');return el};
 click('pick-unique-'+restored.skillChoice.ids[0]);assert.equal(flow.load(store.get(key)).player.skills.length,1);
 click('perks-open');click('perk-view-toggle');click('perk-buy-house');assert.equal(C.perks.wallet(app.state()).balance,120000);
 click('perk-cancel');click('perk-buy-house');
 const select=dom.find(root,n=>n.attrs['data-act']==='perk-park-house');
 const confirm=dom.find(root,n=>n.attrs['data-act']==='perk-confirm-house');
 assert.ok(confirm.disabled);select.value='oracle';select.fire('change');assert.equal(confirm.disabled,false);
 const stale=click('perk-confirm-house');stale.fire('click');
 assert.equal(C.perks.wallet(app.state()).balance,85000);assert.equal(flow.load(store.get(key)).perks.owned.join(','),'house');
 assert.equal(C.perks.location(flow.load(store.get(key)).perks,'house'),'oracle');
 assert.equal(C.perks.merge({owned:['car']},{owned:['car','house']}).owned.join(','),'house,car');
});

test('mounted bundle: property valuation and rental are visible on the real career asset screen',()=>{
 const {ctx,dom,store}=load();
 ctx.CareerReal.open();
 const {flow,adapter}=ctx.CareerReal,C=ctx.CareerCore;
 const st=flow.newCareer({name:'임대 테스트',role:'B',position:'SS',number:7,seed:19,quickMode:true});
 flow.chooseType(st,st.player.recommendedType);
 for(let n=0;n<3;n++)flow.quickSeason(st);
 flow.runDraft(st);flow.enterPro(st,7);
 assert.equal(flow.quickSeason(st).kind,'settled');st.records[0].salary=300000;
 st.perks={owned:['tower','house'],rents:{1:5300}};
 store.set(adapter.storageKey,flow.save(st));
 const root=dom.document.createElement('main');
 const app=ctx.CareerUI.app.mount(root,{core:C,adapter,tuning:JSON.parse(bundle.match(/^var DATA = (.+);$/m)[1]).tuning,flow,storage:ctx.localStorage,defer:()=>{},perkParks:()=>[{id:'jamsil',name:'잠실'}],perkHomePark:()=> 'jamsil'});
 const click=(id)=>{const n=dom.find(root,n=>n.attrs['data-act']===id);assert.ok(n,id);n.fire('click');};
 click('perks-open');
 const wallet=C.perks.wallet(app.state()), label=dom.find(root,n=>n.attrs['data-asset']==='total');
 assert.match(label.textContent,/부동산 평가/);
 assert.ok(label.textContent.includes(C.salary.wonText(wallet.property)));
 assert.match(root.textContent,/누적 임대료/);
 assert.doesNotMatch(label.textContent,/평가손익/);
 click('perk-owned-properties');
 assert.match(root.textContent,/보유 부동산/);
 assert.match(root.textContent,/평가손익/);
 assert.match(root.textContent,/3%/);
 assert.ok(!dom.find(root,n=>n.attrs['data-act']==='perk-buy-house_modern'));
 click('perk-all-assets');
 assert.match(root.textContent,/총 자산/);
 const quote=C.perks.propertyPrice(app.state(),'house_modern');
 click('perk-view-toggle');click('perk-buy-house_modern');
 assert.equal(C.perks.wallet(app.state()).cashWon,wallet.cashWon);
 click('perk-confirm-house_modern');
 const purchased=C.perks.wallet(app.state());
 assert.equal(purchased.cashWon,wallet.cashWon-quote*10000);
 assert.equal(purchased.property,wallet.property+quote);
 assert.equal(flow.load(store.get(adapter.storageKey)).perks.lots.house_modern.cost,quote);
 click('perk-tab-stocks');assert.match(root.textContent,/주식·부동산 평가/);
});
