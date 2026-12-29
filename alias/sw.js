/* 시그니처 나인 배포판 서비스 워커: 범위는 alias/ 안쪽만, 실명판 캐시와 따로 둔다 */
const CACHE='sig-alias-v2.3-market-community-r3';
const PREFIX='sig-alias-';
const CORE=['./','index.html','manifest.webmanifest','icon.svg'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith(PREFIX)&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET')return;
  if(r.headers.has('Authorization')||r.cache==='no-store')return;
  const u=new URL(r.url),scope=new URL(self.registration.scope);
  if(u.origin!==scope.origin||!u.pathname.startsWith(scope.pathname))return;
  const put=res=>{if(res&&res.ok){const cp=res.clone();caches.open(CACHE).then(c=>c.put(r,cp))}return res};
  if(r.mode==='navigate'||/\.html?$|\/$/.test(u.pathname)){
    e.respondWith(fetch(r).then(put).catch(()=>caches.match(r).then(m=>m||caches.match('index.html'))));return}
  e.respondWith(caches.match(r).then(m=>{const net=fetch(r).then(put).catch(()=>m);return m||net}))});
