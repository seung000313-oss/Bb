'use strict';
const test=require('node:test'), assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(require('node:path').join(__dirname,'../sw.js'),'utf8');
const base='https://example.test/Bb/';
function load(){
  let network=async r=>new Response('live:'+r.url), writes=[], manifest, removed=[];
  const cachesByKey=new Map([['dny-v10.9',new Map()],['dny-v11.1',new Map()],['sig-alias-v1.9',new Map()],['other-game',new Map()]]);
  const norm=k=>new URL(typeof k==='string'?k:k.url,base).href;
  const handlers={};
  vm.runInNewContext(source,{URL,Request:class {constructor(url,opts){this.url=new URL(url,base).href;this.cache=opts.cache}},location:new URL(base),fetch:r=>network(r),self:{registration:{scope:base},addEventListener:(n,f)=>handlers[n]=f,skipWaiting:()=>{},clients:{claim:()=>{}}},caches:{
    keys:async()=>[...cachesByKey.keys()],
    delete:async k=>{removed.push(k);return cachesByKey.delete(k);},
    open:async k=>{
      if(!cachesByKey.has(k))cachesByKey.set(k,new Map());
      const map=cachesByKey.get(k);
      return {
        addAll:async paths=>{manifest=paths.map(p=>typeof p==='string'?p:p.url.slice(base.length));for(const path of manifest)map.set(norm(path),new Response('installed:'+path));},
        match:async path=>map.get(norm(path))?.clone(),
        put:async(path,res)=>{writes.push(norm(path));map.set(norm(path),res.clone());}
      };
    }
  }});
  async function trigger(name,request){
    let response;const jobs=[];
    handlers[name]({request,waitUntil:p=>jobs.push(p),respondWith:p=>{response=p;}});
    const r=await response;
    await Promise.all(jobs);
    return r;
  }
  const req=(path,options={})=>({url:norm(path),method:'GET',mode:'navigate',cache:'default',headers:new Headers(),...options});
  return {trigger,req,writes,removed,manifest:()=>manifest,network:f=>{network=f;}};
}
test('offline main and both defense URLs use one cache entry per canonical page',async()=>{
  const x=load();await x.trigger('install');
  assert.equal(new Set(x.manifest()).size,x.manifest().length);
  const page=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
  const career=page.match(/<script src="(assets\/career\.js\?[^"]+)"><\/script>/);
  assert(career && x.manifest().includes(career[1]),'offline cache must include the exact Career box the main page loads');
  assert(!x.manifest().some(s=>['./','defense-preview/career/','defense-preview/career/mobile/'].includes(s)));
  x.network(async()=>{throw Error('offline');});
  for(const [alias,canonical] of [
    ['./?pc=1','index.html'],['index.html','index.html'],
    ['defense-preview/career/?scene=1','defense-preview/career/index.html'],
    ['defense-preview/career/mobile/','defense-preview/career/mobile/index.html']
  ])assert.equal(await (await x.trigger('fetch',x.req(alias))).text(),'installed:'+canonical);
});
test('update removes only old Nine caches; unsuccessful HTTP cannot replace cached game',async()=>{
  const x=load();await x.trigger('install');await x.trigger('activate');
  assert.deepEqual(x.removed,['dny-v10.9','dny-v11.1']);
  assert.equal((await x.trigger('fetch',x.req('./?pc=1'))).status,200);
  assert.deepEqual(x.writes,[base+'index.html']);
  x.network(async()=>new Response('try later',{status:503}));
  assert.equal((await x.trigger('fetch',x.req('./'))).status,503);
  assert.equal(x.writes.length,1);
  x.network(async()=>{throw Error('offline');});
  assert.equal(await (await x.trigger('fetch',x.req('./'))).text(),'live:'+base+'?pc=1');
});
test('existing account and editor requests stay outside the game cache',async()=>{
  const x=load();await x.trigger('install');
  assert.equal(await x.trigger('fetch',x.req('api/player-db')),undefined);
  assert.equal(await x.trigger('fetch',x.req('index.html',{headers:new Headers({Authorization:'synthetic'})})),undefined);
  assert.equal(await x.trigger('fetch',x.req('index.html',{cache:'no-store'})),undefined);
  assert.equal(await x.trigger('fetch',x.req('https://example.org/account')),undefined);
  assert.equal(x.writes.length,0);
});
test('menu background video always goes to the network, never to the cache',async()=>{
  const x=load();assert.equal(await x.trigger('fetch',x.req('assets/bg/infinity-castle-wide.mp4')),undefined);
  assert.equal(await x.trigger('fetch',x.req('assets/x.js',{headers:new Headers({Range:'bytes=0-1'})})),undefined);assert.equal(x.writes.length,0);
});
test('offline list uses the same asset tags as the page, so an old file is never served beside a new page',()=>{
  const read=f=>fs.readFileSync(require('node:path').join(__dirname,'..',f),'utf8').replace(/&amp;/g,'&');
  const tags=s=>new Map([...s.matchAll(/["'](assets\/[\w./-]+\.(?:js|css))\?([^"']+)["']/g)].map(m=>[m[1],m[2]]));
  const page=tags(read('index.html')),list=tags(read('sw.js'));let n=0;
  for(const [f,v] of list)if(page.has(f)){n++;assert.equal(v,page.get(f),f)}
  assert.ok(n>20);
});

test('hotfix pre-caches the exact PC renderer and uses a distinct cache revision',async()=>{const x=load();await x.trigger('install');assert(x.manifest().includes('engine/pc-three.js?v=14.2'));assert.match(source,/dny-v14\.3-bg/);});
const modeTags=()=>['career','manager'].map(n=>{const page=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');const m=page.match(new RegExp('assets/'+n+'\\.js\\?v=[^\\"\\s]+'));assert.ok(m,n+' bundle tag');return m[0];});
test('first theme stadium stills and mode scripts are available offline',async()=>{const x=load();await x.trigger('install');for(const path of ['stadium.webp','stadium-portrait.webp',...modeTags(),'assets/stat-profile.js?v=3','assets/stat-profile-registry.js?v=3','assets/stat-profile-ui.js?v=1','assets/stat-profile.css?v=1','assets/player-db-runtime.js?v=14.2-stat-r1','assets/ground-physics.js?v=14.2-stat-r1','assets/postseason.js?v=14.2-first-theme-r1'])assert(x.manifest().includes(path),path);});

test('Nine never intercepts sibling sports pages or assets',async()=>{const x=load();await x.trigger('install');for(const path of ['sports/','sports/five/index.html','sports/eleven/r17/view.js','sports/shared/broadcast-desk.js','/unrelated-site/index.html'])assert.equal(await x.trigger('fetch',x.req(path)),undefined,path);assert.equal(x.writes.length,0);});
test('cleaning time never navigates, truncates records or replaces the game, including manager compatibility hook',()=>{
  const page=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
  const block=page.slice(page.indexOf('function memClean(){'),page.indexOf('function update(){'));
  assert.ok(block.includes('function cleaningCheck()')&&block.includes('function cleaningReload()'));
  for(const mode of ['game','bat','pitch','cpu','pvp']){
    const G={inning:1,over:false,log:Array.from({length:300},(_,i)=>i),outs:0,bases:[null,null,null]};
    const ctx={G,MODE:mode,NET:{on:mode==='pvp'},pvHold:false,PHY_C:new Map(Array.from({length:1300},(_,i)=>[i,i])),LOOKC:new Map([['x',1]]),PF_CACHE:new Map(Array.from({length:130},(_,i)=>[i,i])),SPR:{stale:{t:0},recent:{t:9}},NOW:10,bgKey:'cached',st:{},window:{},console,showBanner(...a){ctx.banners.push(a)},banners:[],setTimeout(){throw Error('cleaning must not schedule navigation')},location:{reload(){throw Error('cleaning must not reload')}}};
    vm.createContext(ctx);vm.runInContext(block,ctx);
    const before=G.log.slice();
    for(let i=1;i<=10;i++){G.inning=i;ctx.cleaningCheck();ctx.cleaningCheck()}
    assert.strictEqual(ctx.G,G);assert.equal(ctx.banners.length,3);assert.deepEqual(ctx.banners.map(a=>a[3]),[true,true,true]);
    assert.deepEqual(G.log,before);assert.equal(ctx.LOOKC.size,0);assert.equal(ctx.PF_CACHE.size,0);
    assert.equal(ctx.PHY_C.size,mode==='pvp'?1300:0);assert.equal(ctx.SPR.stale,undefined);
    ctx.cleaningReload();assert.deepEqual(G.log,before);
    G.over=true;G.inning=13;ctx.cleaningCheck();assert.equal(ctx.banners.length,3);
  }
});
test('career and manager upgrades use current successful network bundles and preserve offline fallback',async()=>{
  const x=load();await x.trigger('install');
  for(const f of modeTags()){
    x.network(async r=>new Response('latest:'+r.url));
    const req=x.req(f,{mode:'cors'});
    assert.equal(await (await x.trigger('fetch',req)).text(),'latest:'+base+f);
    x.network(async()=>{throw Error('offline')});
    assert.equal(await (await x.trigger('fetch',req)).text(),'latest:'+base+f);
  }
});
