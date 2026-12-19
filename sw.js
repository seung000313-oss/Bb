/* 시그니처 나인 서비스 워커: 오프라인 실행 + 새 버전 자동 반영 */
const CACHE='dny-v10.9-career-estate2-pinch1';
const CORE=["assets/player-db-editor.css?v=1","data/player-db.json","data/player-db-schema.json","./","index.html","assets/gacha.css?v=10.1","Banner/index.json","Banner/kujaouk27/card.jpg","manifest.json","icons/apple-touch-icon.png?v=d817a9a87","icons/icon-192.png?v=d817a9a87","icons/icon-512.png?v=d817a9a87","icons/icon-512-mask.png?v=d817a9a87","icons/icon.svg?v=d817a9a87","icons/icon-32.png?v=d817a9a87","assets/inapp.js?v=10.3","assets/share.js?v=10.3","assets/player-db-runtime.js?v=10.5","assets/allstar-pitch-v2.js?v=1","assets/motion.js?v=10.3","assets/stadium-2026.js?v=10.3","assets/stadium-detail.js?v=10.3","assets/stadium-architecture.js?v=10.6","assets/stadium-pilot-parks.js?v=10.3","assets/stadium-full-mlb.js?v=10.3","assets/stadium-architecture-jp.js?v=10.3","assets/stadium-architecture-legacy-kbo.js?v=10.3","assets/stadium-architecture-legacy-kbo-batch2.js?v=10.3","assets/stadium-architecture-legacy-overseas.js?v=10.3","assets/stadium-architecture-legacy-landmarks.js?v=10.3","assets/stadium-architecture-wiz-photo.js?v=10.3","assets/stadium-concept-cheongna.js?v=10.3","assets/stadium-concept-neon-hangar.js?v=10.3","assets/ground-physics.js?v=10.3","assets/defense-pose.js?v=10.3","assets/close-mesh.js?v=10.4.2","assets/traits.js?v=10.3","assets/draft.js?v=10.3&draft=11","assets/draft-ui.js?v=10.5.3&draft=11","assets/postseason.js?v=10.3","assets/pixface.js?v=10.3&career-kit=1&widget=1","assets/card-looks.js?v=10.5","assets/gacha.js?v=10.5.3","assets/nine-career-widget.js?v=2","assets/career.js?v=10.9&career-assets=11&widget=3&settlement=1&pinch=1","defense-preview/career/index.html","defense-preview/career/mobile/index.html","defense-preview/career/","defense-preview/career/mobile/"];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET')return;const u=new URL(r.url);
  // Never persist authenticated responses or cross-origin account requests.
  if(r.headers.has('Authorization')||r.cache==='no-store')return;
  if(u.origin!==location.origin&&!/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname))return;
  // Editor API must always reach the server, including authenticated session checks.
  if(u.origin===location.origin&&u.pathname.startsWith('/api/'))return;
  if(u.origin===location.origin&&/player-db/.test(u.pathname)){e.respondWith(fetch(r).then(res=>{if(res.ok){const cp=res.clone();caches.open(CACHE).then(c=>c.put(r,cp))}return res}).catch(()=>caches.match(r)));return}
  if(u.origin===location.origin&&/\/Banner\/.*\.json$/i.test(u.pathname))return;
  // 게임 화면(HTML): 인터넷이 되면 항상 최신, 안 되면 저장본
  if(r.mode==='navigate'||(u.origin===location.origin&&/\.html?$|\/$/.test(u.pathname))){
    e.respondWith(fetch(r).then(res=>{const cp=res.clone();caches.open(CACHE).then(c=>c.put(r,cp));return res}).catch(()=>caches.match(r).then(m=>m||caches.match('index.html'))));return}
  // 같은 사이트 파일·글꼴: 저장본을 먼저 쓰고 뒤에서 갱신
  if(u.origin===location.origin||/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)){
    e.respondWith(caches.match(r).then(m=>{const net=fetch(r).then(res=>{if(res&&(res.ok||res.type==='opaque')){const cp=res.clone();caches.open(CACHE).then(c=>c.put(r,cp))}return res}).catch(()=>m);return m||net}))}});
