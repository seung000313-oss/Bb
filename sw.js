/* 시그니처 나인 서비스 워커: 오프라인 실행 + 새 버전 자동 반영 */
const CACHE='dny-v14.5-stat-r4-news-r1-run-r1-holo-r2-pitch-grade-r2-bat-r7-wall-r1';
const CORE=["assets/nine-batting.js?v=7","assets/nine-batting.css?v=6","assets/nine-honors.js?v=1","assets/nine-honors.css?v=1","assets/pitch-grade.js?v=1","assets/pitch-grade-registry.js?v=1","assets/pitch-grade-chips.css?v=1","assets/n9-pitch-theme.css?v=1","assets/n9-ui-audit.css?v=1","assets/stat-profile.js?v=3","assets/stat-profile-registry.js?v=3","assets/stat-profile-ui.js?v=1","assets/stat-profile.css?v=1","assets/umpire-voice.js?v=1","assets/player-db-editor.css?v=14.2-first-theme-pitch-r1","data/player-db.json","data/player-db-schema.json","index.html","stadium.webp","stadium-portrait.webp","assets/gacha.css?v=10.1","Banner/index.json","Banner/kujaouk27/card.jpg","manifest.json","icons/apple-touch-icon.png?v=d817a9a87","icons/icon-192.png?v=d817a9a87","icons/icon-512.png?v=d817a9a87","icons/icon-512-mask.png?v=d817a9a87","icons/icon.svg?v=d817a9a87","icons/icon-32.png?v=d817a9a87","assets/inapp.js?v=10.3","assets/share.js?v=10.3","assets/player-db-runtime.js?v=14.2-stat-r1-pitch-r1","assets/allstar-pitch-v2.js?v=1","assets/motion.js?v=10.3","assets/stadium-2026.js?v=10.3","assets/stadium-detail.js?v=10.3","assets/stadium-architecture.js?v=14.3","assets/stadium-pilot-parks.js?v=10.4","assets/stadium-full-mlb.js?v=10.3","assets/stadium-architecture-jp.js?v=10.3","assets/stadium-architecture-legacy-kbo.js?v=10.3","assets/stadium-architecture-legacy-kbo-batch2.js?v=10.3","assets/stadium-architecture-legacy-overseas.js?v=10.3","assets/stadium-architecture-legacy-landmarks.js?v=10.3","assets/stadium-architecture-wiz-photo.js?v=10.3","assets/stadium-concept-cheongna.js?v=10.3","assets/stadium-concept-neon-hangar.js?v=10.3","assets/stadium-concept-infinity-castle.js?v=14.0","assets/stadium-concept-specials.js?v=14.3","assets/ground-physics.js?v=14.5","assets/defense-pose.js?v=14.0","assets/close-mesh.js?v=13.5","assets/traits.js?v=12.6","assets/draft.js?v=10.3&draft=11","assets/draft-ui.js?v=14.2-first-theme&draft=11","assets/postseason.js?v=14.2-first-theme-r1","assets/pixface.js?v=10.3&career-kit=1&widget=1","assets/card-looks.js?v=10.5","assets/gacha.js?v=14.5","assets/nine-career-widget.js?v=2","assets/career.js?v=14.5-stat-r4-news-r1-run-r1-pitch-r2","assets/manager.js?v=14.5-stat-r4-news-r1-run-r1-pitch-r2","assets/progress-sync.js?v=14.2-progress-r2","defense-preview/career/index.html","defense-preview/career/mobile/index.html"];
const SCOPE=new URL(self.registration.scope);
const GAME_ALIASES=new Map(['','index.html','defense-preview/career/','defense-preview/career/index.html','defense-preview/career/mobile/','defense-preview/career/mobile/index.html'].map(path=>[new URL(path,SCOPE).pathname,new URL(path.endsWith('/')||!path?path+'index.html':path,SCOPE).href]));
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll([...CORE.map(f=>new Request(f,{cache:'reload'})),new Request('engine/pc-three.js?v=14.5-wall-r1',{cache:'reload'}),new Request('engine/pc-players.js?v=14.5',{cache:'reload'}),new Request('engine/hologram-view.js',{cache:'reload'}),new Request('assets/hologram-bridge.js',{cache:'reload'})])).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE&&k.startsWith('dny-v')).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const r=e.request;if(r.method!=='GET')return;
  const u=new URL(r.url), same=u.origin===SCOPE.origin;
  // Never persist authenticated responses or cross-origin account requests.
  if(r.headers.has('Authorization')||r.cache==='no-store')return;
  if(same&&(!u.pathname.startsWith(SCOPE.pathname)||u.pathname.startsWith(new URL('sports/',SCOPE).pathname)))return;
  if(!same&&!/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname))return;
  if(same&&(/(?:^|\/)api\//.test(u.pathname)||/\/Banner\/.*\.json$/i.test(u.pathname)))return;
  const entry=same?GAME_ALIASES.get(u.pathname):null;
  const key=entry||r;
  const cache=caches.open(CACHE);
  const lookup=()=>cache.then(c=>c.match(key));
  const network=fetch(r);
  // Cache only a successful response. HTML 404/5xx must not overwrite an offline copy.
  e.waitUntil(network.then(res=>{
    if(res.ok||(!same&&res.type==='opaque')){const copy=res.clone();return cache.then(c=>c.put(key,copy));}
  }).catch(()=>{}));
  if(r.mode==='navigate'||entry||(same&&/player-db|\.html?$|\/$|\/assets\/manager\.js$|\/assets\/career\.js$/.test(u.pathname))){
    e.respondWith(network.catch(()=>lookup()));return;
  }
  e.respondWith(lookup().catch(()=>null).then(hit=>hit||network));
});
