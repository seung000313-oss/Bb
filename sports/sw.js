// tools/build.mjs가 버전과 파일 목록을 채운다. 손으로 고치지 않는다.
const ID = 'signature-sports', CACHE = `${ID}-985fb5a319`, FILES = ["app/audio.mjs","app/config.mjs","app/court.css","app/court/arena.mjs","app/court/camera.mjs","app/court/game.mjs","app/court/people.mjs","app/court/scene.mjs","app/face.mjs","app/games.mjs","app/main.mjs","app/pitch/camera.mjs","app/pitch/field.mjs","app/pitch/game.mjs","app/pitch/scene.mjs","app/play/input.mjs","app/play/kits.mjs","app/play/stage.mjs","app/screens/cards.mjs","app/screens/common.mjs","app/screens/home.mjs","app/screens/hub.mjs","app/screens/match.mjs","app/screens/rules.mjs","app/screens/settings.mjs","app/store.mjs","app/style.css","app/ui.mjs","app/words.mjs","assets/fonts/BlackHanSans-Regular.woff2","assets/fonts/blackhansans-OFL.txt","assets/icons/icon-180.png","assets/icons/icon-192.png","assets/icons/icon-512.png","core/career/auto.mjs","core/career/deals.mjs","core/career/events.mjs","core/career/flow.mjs","core/career/league.mjs","core/career/pack.mjs","core/career/player.mjs","core/career/season.mjs","core/eleven/ai.mjs","core/eleven/ball.mjs","core/eleven/bot.mjs","core/eleven/clutch.mjs","core/eleven/game.mjs","core/eleven/line.mjs","core/eleven/match.mjs","core/eleven/pack.mjs","core/eleven/pitch.mjs","core/five/bot.mjs","core/five/clutch.mjs","core/five/game.mjs","core/five/line.mjs","core/five/pack.mjs","core/five/play.mjs","core/five/shot.mjs","core/play/cup.mjs","core/play/record.mjs","core/rng.mjs","core/save.mjs","data/career.json","data/eleven/career.json","data/eleven/events.json","data/eleven/league.json","data/eleven/moments.json","data/eleven/traits.json","data/eleven/tuning.json","data/events.json","data/five/league.json","data/five/moments.json","data/five/traits.json","data/five/tuning.json","data/names.json","icon.svg","index.html","manifest.json","sources.html"];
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
  e.respondWith(caches.open(CACHE).then((c) => c.match(path)).then((r) => r || fetch(e.request)));
});
