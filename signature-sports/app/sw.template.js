// tools/build.mjs가 버전과 파일 목록을 채운다. 손으로 고치지 않는다.
const ID = '__ID__', CACHE = `${ID}-__HASH__`, FILES = __FILES__;
self.addEventListener('install', (e) => e.waitUntil(
  caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))),
));
self.addEventListener('message', (e) => { if (e.data === 'activate') self.skipWaiting(); });
self.addEventListener('activate', (e) => e.waitUntil(
  // 같은 도메인의 다른 게임 캐시는 지우지 않는다.
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith(`${ID}-`) && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url), scope = new URL(self.registration.scope);
  if (e.request.method !== 'GET' || u.origin !== scope.origin || !u.pathname.startsWith(scope.pathname)) return;
  const path = u.pathname.slice(scope.pathname.length) || 'index.html';
  if (!FILES.includes(path)) return; // 목록에 없는 요청(로그인 응답 등)은 저장하지 않는다
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request, { cache: 'no-cache' }).catch(() => caches.open(CACHE).then(c => c.match(path))));
    return;
  }
  e.respondWith(caches.open(CACHE).then((c) => c.match(path)).then((r) => r || fetch(e.request)));
});
