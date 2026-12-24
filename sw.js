const CACHE_NAME = 'rakuraku-einou-pwa-v65';
// 航空写真タイル専用キャッシュ（上限件数を超えたら古い順に削除して肥大化を防ぐ）
const TILE_CACHE_NAME = 'rakuraku-einou-tiles-v1';
const TILE_CACHE_MAX_ENTRIES = 600;
const TILE_HOST = 'cyberjapandata.gsi.go.jp';

// 同一オリジンの必須ファイル（1つでも失敗したらインストール失敗にする）
const LOCAL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './vendor/leaflet/leaflet.css',
  './vendor/leaflet/leaflet.js',
  './vendor/leaflet/images/marker-icon.png',
  './vendor/leaflet/images/marker-icon-2x.png',
  './vendor/leaflet/images/marker-shadow.png',
  './vendor/leaflet/images/layers.png',
  './vendor/leaflet/images/layers-2x.png',
  './css/tailwind.compiled.css',
  './css/styles.css',
  './js/constants.js',
  './js/utils.js',
  './js/storage.js',
  './js/ui/chartHelpers.js',
  './js/ui/jpDatePicker.js',
  './js/domain/calculations.js',
  './js/domain/pesticideSafety.js',
  './js/domain/resourceAnalytics.js',
  './js/domain/tasteParser.js',
  './js/domain/voiceParser.js',
  './js/domain/gisHelpers.js',
  './js/tasteOcr.js',
  './js/features/workInput.js',
  './js/features/diaryTimeline.js',
  './js/features/gisMap.js',
  './js/features/gisKarte.js',
  './js/features/photoGps.js',
  './js/features/seedlingOps.js',
  './js/features/resources.js',
  './js/features/materialOps.js',
  './js/features/fieldManager.js',
  './js/features/reports.js',
  './js/features/exportEngine.js',
  './js/features/regressionAnalytics.js',
  './js/features/portfolioAnalytics.js',
  './js/features/paretoAnalytics.js',
  './js/features/weatherAdvisory.js',
  './js/features/aiAdvisor.js',
  './js/features/voiceInput.js',
  './js/features/barcodeScanner.js',
  './js/features/famicSync.js',
  './js/features/teamDispatch.js',
  './js/features/syncAndMigration.js',
  './js/features/externalMigration.js',
  './js/app.js'
];
// 外部CDN（すべてローカル同梱済みのため空）
const CDN_ASSETS = [];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.addAll(LOCAL_ASSETS);
      await Promise.all(
        CDN_ASSETS.map((url) =>
          fetch(url, { mode: 'no-cors' })
            .then((res) => cache.put(url, res))
            .catch(() => {})
        )
      );
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  const keep = new Set([CACHE_NAME, TILE_CACHE_NAME]);
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.map((key) => (keep.has(key) ? null : caches.delete(key))))
    )
  );
  self.clients.claim();
});

async function trimTileCache_() {
  const cache = await caches.open(TILE_CACHE_NAME);
  const keys = await cache.keys();
  const overflow = keys.length - TILE_CACHE_MAX_ENTRIES;
  for (let i = 0; i < overflow; i++) {
    await cache.delete(keys[i]); // keys() は追加順のため先頭が最も古い
  }
}

// 航空写真タイル：ネットワーク優先・失敗時（圏外）はキャッシュから表示
async function handleTileRequest_(request) {
  const cache = await caches.open(TILE_CACHE_NAME);
  try {
    const res = await fetch(request);
    if (res && res.ok) {
      await cache.put(request, res.clone());
      trimTileCache_();
    }
    return res;
  } catch (e) {
    const cached = await cache.match(request);
    return cached || Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  // GAS への POST 同期などはキャッシュ対象外
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.hostname === 'api.open-meteo.com' || url.hostname === 'geocoding-api.open-meteo.com' || url.hostname === 'script.google.com') {
    return; // 動的APIはアプリ側キャッシュ・直接通信に委ねる
  }
  if (url.hostname === TILE_HOST) {
    event.respondWith(handleTileRequest_(event.request));
    return;
  }

// 弱電波（パケ詰まり）時のタイムアウト付き fetch（指定ms超過で即座にキャッシュへフォールバック）
function fetchWithTimeout_(request, timeoutMs = 2500) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  return fetch(request, controller ? { signal: controller.signal } : undefined)
    .finally(() => { if (timer) clearTimeout(timer); });
}

  // 同一オリジン（HTML/CSS/JS）は 2.5秒タイムアウト付き Network-First（弱電波ハング防止）
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetchWithTimeout_(event.request, 2500)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return networkResponse;
        })
        .catch(() => caches.match(event.request))
    );
    return;
  }

  // 外部CDNアセットは Cache-First（オフライン耐性・高速表示を優先）
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      return (
        cachedResponse ||
        fetch(event.request)
          .then((networkResponse) => {
            if (networkResponse && (networkResponse.status === 200 || networkResponse.type === 'opaque')) {
              const clone = networkResponse.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
            }
            return networkResponse;
          })
          .catch(() => cachedResponse)
      );
    })
  );
});
