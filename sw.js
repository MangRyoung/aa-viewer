/* 한 번 열어 둔 뒤에는 인터넷이 없어도 열리게 한다.
 * 열람기 파일은 늘 새것을 먼저 받고(안 되면 지난번 것), 글꼴은 한 번 받은 것을 계속 쓴다 */
const CACHE = 'aa-viewer-1';
const FONT_HOSTS = ['fonts.gstatic.com', 'fonts.googleapis.com', 'cdn.jsdelivr.net'];

async function keep(request, response) {
  if (response.ok || response.type === 'opaque') {
    const cache = await caches.open(CACHE);
    await cache.put(request, response.clone());
  }
  return response;
}

async function freshFirst(request) {
  try {
    return await keep(request, await fetch(request));
  } catch (e) {
    const cached = await caches.match(request, { ignoreSearch: true });
    if (cached) return cached;
    throw e;
  }
}

async function cachedFirst(request) {
  const cached = await caches.match(request);
  return cached || keep(request, await fetch(request));
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET') return;
  const ownFont = url.origin === self.location.origin && url.pathname.includes('/fonts/');
  if (ownFont || FONT_HOSTS.includes(url.hostname)) event.respondWith(cachedFirst(event.request));
  else if (url.origin === self.location.origin) event.respondWith(freshFirst(event.request));
});
