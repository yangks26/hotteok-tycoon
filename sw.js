// 달콤 바삭 호떡 타이쿤 서비스워커 (설치형 앱 + 오프라인 셸) — v23: 캐시 혼합 방지
// · 모든 같은-출처 GET(HTML·아이콘·src/** ES 모듈·vendor·assets)은 **network-first** 로 받는다.
//   'no-cache' = 서버에 바뀌었는지 물어보고, 안 바뀐 파일은 다시 받지 않는다(304).
//   성공하면 지금 CACHE_VERSION 캐시에 덮어 넣고(교체), 실패(오프라인)할 때만 캐시로 연다.
//   → 새 빌드 배포 직후 HTML 은 새 버전인데 ES 모듈 JS 는 예전 cache-first 캐시가 섞여 나오는
//     "버전 칩 v14 · 20261227-1747 + CSS 는 20261227-1922" 같은 혼합 빌드 현상을 없앤다.
// · 설치 때 ASSETS 전체를 서버에 확인한 최신본으로(cache:'no-cache') 미리 받아 두어, 새 CACHE_VERSION 이
//   곧바로 오프라인 셸 역할을 한다. skipWaiting + clients.claim 으로 새 워커가 즉시 제어를 넘겨받는다.
// · activate 때 이전 버전 캐시(다른 이름의 캐시 전부)를 지운다. 버전이 섞이지 않게 구버전 캐시는 완전히 삭제.
// · /api/** (대기실)는 절대 캐시하지 않고 항상 네트워크로 보낸다. 목록만 여기 남겨 둔다.
// · CACHE_VERSION 은 빌드마다 올라간다.
// ASSETS / API_FILES 목록은 tests/build_manifest.py 가 src/**·api/** 를 훑어 자동으로 채운다(빠짐없이 포함 검증).
const CACHE_VERSION = 'hotteok-tycoon-20270101-1143';

// <assets:begin>
// (tests/build_manifest.py 가 자동 생성 — src/**, api/** 를 빠짐없이 포함)
const ASSETS = [
  'index.html', 'sw.js', 'manifest.webmanifest', 'icon-192.png',
  'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png', 'favicon.ico',
  'og-image.png', 'version.json', './vendor/BufferGeometryUtils.js', './vendor/GLTFLoader.js',
  './vendor/SkeletonUtils.js', './vendor/meshopt_decoder.module.js', './vendor/peerjs.min.js', './vendor/three.module.min.js',
  './assets/models/chef_male.glb', './assets/models/suit_female.glb', './assets/models/suit_male.glb', './src/audio/bgm.js',
  './src/audio/sfx.js', './src/clock.js', './src/config.js', './src/game/bot.js',
  './src/game/engine.js', './src/game/extras.js', './src/main.js', './src/net/lobby.js',
  './src/net/relay.js', './src/net/room.js', './src/state.js', './src/ui/custLooks.js',
  './src/ui/dalia.js', './src/ui/extrasUi.js', './src/ui/fx.js', './src/ui/haptics.js',
  './src/ui/lobbyUi.js', './src/ui/orient.js', './src/ui/overUi.js', './src/ui/overfx.js',
  './src/ui/pwaUi.js', './src/ui/render.js', './src/ui/tutorial.js', './src/ui/ui.js',
  './src/ui/walkers.js', './src/ui/world3d.js'
];
const API_FILES = [
  './api/_lib/lobby-store.js', './api/lobby.js'
];
// <assets:end>

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    try {
      const cache = await caches.open(CACHE_VERSION);
      // 서버에 재검증해 현재 배포본을 그대로 받아 새 캐시에 채운다(한 파일 실패가 전체를 막지 않게 개별 처리)
      await Promise.all(ASSETS.map(async (u) => {
        try {
          const res = await fetch(new Request(u, { cache: 'no-cache' }));
          if (res && res.ok) await cache.put(u, res);
        } catch (err) {}
      }));
    } catch (err) {}
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => e.waitUntil((async () => {
  try {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k)));
  } catch (err) {}
  await self.clients.claim();
})()));

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;        // 대기실 API 는 항상 네트워크 (캐시 금지)
  const isNav = req.mode === 'navigate';
  const key = isNav ? './index.html' : req;
  e.respondWith((async () => {
    try {
      // network-first — 캐시에 기대지 않고 항상 최신 빌드를 받는다(서버에 재검증)
      const fresh = await fetch(new Request(url.href, { cache: isNav ? 'no-store' : 'no-cache', credentials: 'same-origin' }));
      if (fresh && fresh.ok) {
        try { const cache = await caches.open(CACHE_VERSION); await cache.put(key, fresh.clone()); } catch (err) {}
      }
      return fresh;
    } catch (err) {
      // 오프라인 등 네트워크 실패 시에만 캐시로 연다
      try {
        const hit = await caches.match(key);
        if (hit) return hit;
        if (isNav) { const idx = await caches.match('./index.html'); if (idx) return idx; }
      } catch (e2) {}
      return Response.error();
    }
  })());
});
