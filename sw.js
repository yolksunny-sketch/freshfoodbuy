// ===== 鮮選食材網 Service Worker =====
const CACHE_VERSION = 'v1';
const APP_SHELL_CACHE = `fresh-grocery-shell-${CACHE_VERSION}`;
const RUNTIME_CACHE = `fresh-grocery-runtime-${CACHE_VERSION}`;

// 需要預先快取的核心檔案（App Shell）
const APP_SHELL_FILES = [
  './',
  './index.html',
  './offline.html',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];

// 安裝階段：預先快取 App Shell
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(APP_SHELL_CACHE)
      .then((cache) => cache.addAll(APP_SHELL_FILES))
      .then(() => self.skipWaiting())
  );
});

// 啟用階段：清除舊版本快取
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== APP_SHELL_CACHE && key !== RUNTIME_CACHE)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

// 判斷是否為不應被快取（需即時性）的請求，例如 Supabase API 或 GA4
function isNetworkOnlyRequest(url) {
  return (
    url.hostname.includes('supabase.co') ||
    url.hostname.includes('google-analytics.com') ||
    url.hostname.includes('googletagmanager.com') ||
    url.hostname.includes('analytics.google.com')
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return; // 只處理 GET 請求

  const url = new URL(request.url);

  // 交易/追蹤類請求一律走網路，不快取，避免資料過期或訂單遺漏
  if (isNetworkOnlyRequest(url)) {
    event.respondWith(
      fetch(request).catch(() => new Response(null, { status: 503, statusText: 'Offline' }))
    );
    return;
  }

  // 頁面導覽請求：Network First，離線時回退到快取或離線頁
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const clone = response.clone();
          caches.open(APP_SHELL_CACHE).then((cache) => cache.put(request, clone));
          return response;
        })
        .catch(() =>
          caches.match(request).then((cached) => cached || caches.match('./offline.html'))
        )
    );
    return;
  }

  // 其他靜態資源（CSS/JS/字型/圖片/CDN）：Stale-While-Revalidate
  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, clone));
          }
          return response;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});
