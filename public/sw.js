const CACHE_VERSION = 'fpt-v9-__RP_SW_VERSION__';
const STATIC_CACHE = `reading-passport-static-${CACHE_VERSION}`;
const RUNTIME_CACHE = `reading-passport-runtime-${CACHE_VERSION}`;

const PRECACHE_URLS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) =>
        Promise.allSettled(
          PRECACHE_URLS.map((url) =>
            fetch(url, { cache: 'reload' }).then((response) => {
              if (response && response.ok) {
                return cache.put(url, response);
              }
              return undefined;
            })
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) =>
        Promise.all(
          cacheNames.map((name) => {
            if (name !== STATIC_CACHE && name !== RUNTIME_CACHE) {
              return caches.delete(name);
            }
            return Promise.resolve(false);
          })
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

function isDevModuleRequest(url) {
  const path = url.pathname;
  return (
    path.startsWith('/@vite') ||
    path.startsWith('/@react-refresh') ||
    path.startsWith('/@id/') ||
    path.startsWith('/node_modules/') ||
    (path.startsWith('/src/') && /\.(tsx?|jsx?|css)(\?.*)?$/.test(path))
  );
}

function isBrandOrIconAsset(url) {
  const path = url.pathname;
  return (
    path.startsWith('/assets/aistudio/') ||
    path === '/manifest.json' ||
    path === '/icon.svg' ||
    path === '/apple-touch-icon.png' ||
    path.startsWith('/pwa-')
  );
}

function isCacheableStaticRequest(url, request) {
  if (url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com') {
    return true;
  }
  if (url.origin !== self.location.origin) {
    return false;
  }
  if (
    request.destination === 'style' ||
    request.destination === 'script' ||
    request.destination === 'image' ||
    request.destination === 'font' ||
    request.destination === 'manifest'
  ) {
    return true;
  }
  return /\.(?:js|css|png|jpg|jpeg|webp|svg|ico|woff2?|json)$/i.test(url.pathname);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // Never cache API calls, Service Worker file itself, or Vite dev source modules
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname === '/sw.js' ||
    isDevModuleRequest(url)
  ) {
    return;
  }

  // 1. Navigation requests (HTML shell): Network-First so new deploys & shared copies load immediately
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request, { cache: 'no-cache' })
        .then((networkResponse) => {
          if (networkResponse && networkResponse.ok && networkResponse.type === 'basic') {
            const copy = networkResponse.clone();
            caches.open(STATIC_CACHE).then((cache) => {
              cache.put('/index.html', copy);
            });
          }
          return networkResponse;
        })
        .catch(async () => {
          const cached =
            (await caches.match(request)) ||
            (await caches.match('/index.html')) ||
            (await caches.match('/'));
          if (cached) return cached;
          return new Response(
            '<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Đang ngoại tuyến</title><body style="font-family:system-ui,sans-serif;background:#E8F4FD;color:#0B224C;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center"><div><h1 style="font-size:20px;margin-bottom:8px">Kết nối mạng đang tạm gián đoạn</h1><p style="font-size:14px;opacity:.85">Vui lòng kiểm tra Wi-Fi hoặc dữ liệu di động rồi tải lại trang.</p></div></body></html>',
            { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
          );
        })
    );
    return;
  }

  // 2. Brand logos, manifest & PWA icons: Network-First so updated branding never lingers behind old caches
  if (url.origin === self.location.origin && isBrandOrIconAsset(url)) {
    event.respondWith(
      fetch(request, { cache: 'no-cache' })
        .then((networkResponse) => {
          if (networkResponse && networkResponse.ok && networkResponse.type === 'basic') {
            const copy = networkResponse.clone();
            caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, copy));
          }
          return networkResponse;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  // 3. Immutable hashed Vite build bundles (/assets/*.js, *.css): Cache-First for instant repeat loads
  if (url.origin === self.location.origin && url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((networkResponse) => {
          if (networkResponse && networkResponse.ok && networkResponse.type === 'basic') {
            const copy = networkResponse.clone();
            caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, copy));
          }
          return networkResponse;
        });
      })
    );
    return;
  }

  // 4. Other static assets (local images, fonts): Stale-While-Revalidate
  if (isCacheableStaticRequest(url, request)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkPromise = fetch(request)
          .then((networkResponse) => {
            if (
              networkResponse &&
              (networkResponse.ok || networkResponse.type === 'opaque')
            ) {
              const copy = networkResponse.clone();
              caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, copy));
            }
            return networkResponse;
          })
          .catch(() => cached);

        return cached || networkPromise;
      })
    );
  }
});
