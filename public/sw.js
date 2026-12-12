/* Xiaochen004hao blog service worker. BUILD_ID is replaced during production build. */
const BUILD_ID = '__XC_BUILD_ID__';
const VERSION = `xc-blog-${BUILD_ID}`;
const CORE = ['/', '/offline.html', '/xc-logo.svg', '/xc-avatar.png', '/manifest.webmanifest'];
const PAGE_CACHE = `${VERSION}-pages`;
const ASSET_CACHE = `${VERSION}-assets`;
const RUNTIME_CACHE = `${VERSION}-runtime`;
const ALL_CACHES = [PAGE_CACHE, ASSET_CACHE, RUNTIME_CACHE];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(ASSET_CACHE).then((cache) => cache.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => (key.startsWith('xc-blog-') && !ALL_CACHES.includes(key)) || key.startsWith('xc-wenkai-')).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

async function networkWithTimeout(request, milliseconds = 5000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), milliseconds);
  try {
    return await fetch(request, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function matchPage(request) {
  const direct = await caches.match(request, { ignoreSearch: true });
  if (direct) return direct;
  const url = new URL(request.url);
  if (!url.pathname.endsWith('/')) {
    const slashUrl = new URL(url);
    slashUrl.pathname += '/';
    return caches.match(new Request(slashUrl, { method: 'GET' }), { ignoreSearch: true });
  }
  if (url.pathname !== '/') {
    const bareUrl = new URL(url);
    bareUrl.pathname = url.pathname.replace(/\/+$/, '');
    return caches.match(new Request(bareUrl, { method: 'GET' }), { ignoreSearch: true });
  }
  return undefined;
}

async function cachePut(cacheName, request, response) {
  if (response && response.ok && response.type === 'basic') {
    const cache = await caches.open(cacheName);
    await cache.put(request, response.clone());
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await networkWithTimeout(request);
        if (response.ok) {
          await cachePut(PAGE_CACHE, request, response);
          if (url.pathname === '/tags' || url.pathname === '/tags/') {
            const canonical = new Request(new URL('/tags/', url.origin), { method: 'GET' });
            await cachePut(PAGE_CACHE, canonical, response.clone());
          }
        }
        if (response.status === 404 && (url.pathname === '/tags' || url.pathname === '/tags/')) {
          const cachedTags = await matchPage(new Request(new URL('/tags/', url.origin), { method: 'GET' }));
          if (cachedTags) return cachedTags;
        }
        return response;
      } catch {
        const cached = await matchPage(request);
        if (cached) return cached;
        const shell = await caches.match('/offline.html');
        return shell || Response.error();
      }
    })());
    return;
  }

  if (url.pathname.startsWith('/_astro/')) {
    event.respondWith((async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        return await cachePut(ASSET_CACHE, request, response);
      } catch {
        return cached || Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cached = await caches.match(request);
    const network = fetch(request).then((response) => cachePut(RUNTIME_CACHE, request, response)).catch(() => null);
    if (cached) {
      event.waitUntil(network);
      return cached;
    }
    const response = await network;
    if (response) return response;
    if (request.destination === 'image') {
      const fallback = await caches.match('/xc-logo.svg');
      if (fallback) return fallback;
    }
    return Response.error();
  })());
});
