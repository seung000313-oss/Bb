// Independent eleven scope; no parent or sibling cache entries.
const CACHE = 'signature-eleven-standalone-v2';
const scope = new URL(self.registration.scope);
const sharedBase=new URL('../',scope);
const shared=['app/','core/','data/','assets/','shared/'].map(p=>new URL(p,sharedBase).pathname);
self.addEventListener('install', e => e.waitUntil(self.skipWaiting()));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('signature-eleven-standalone-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  const r=e.request,u=new URL(r.url);
  if(r.method!=='GET'||u.origin!==scope.origin||!(u.pathname.startsWith(scope.pathname)||shared.some(p=>u.pathname.startsWith(p)))||r.headers.has('Authorization')||r.cache==='no-store')return;
  if(!/\.(?:html|js|mjs|css|webp|png|svg|json|webmanifest|woff2?)$/i.test(u.pathname)&&!u.pathname.endsWith('/'))return;
  let key=r.mode==='navigate'&&u.pathname.startsWith(scope.pathname)&&u.pathname.endsWith('/')?new URL(u.pathname+'index.html',scope).href:r;
  const task=fetch(r,{cache:'no-cache'}).then(async res=>{if(res.ok){const copy=res.clone();try{await (await caches.open(CACHE)).put(key,copy)}catch{}}return res;});
  e.respondWith(task.catch(async err=>{const hit=await (await caches.open(CACHE)).match(key);if(hit)return hit;throw err;}));
});
