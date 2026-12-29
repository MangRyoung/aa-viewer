/* 한 번 열어 둔 뒤에는 인터넷이 없어도 열리게 한다.
 * 열람기 파일은 늘 새것을 먼저 받고(안 되면 지난번 것), 글꼴은 한 번 받은 것을 계속 쓴다 */
const CACHE = 'aa-viewer-1';
const FONT_HOSTS = ['fonts.gstatic.com', 'fonts.googleapis.com', 'cdn.jsdelivr.net'];

/* 12-25: 처음 연 날에도 바로 오프라인이 되게, 깔릴 때 열람기 파일을 미리 받아 둔다.
 * (처음 열 때는 이 일꾼이 아직 없어서 지나간 파일을 하나도 못 받아 두었다 — 라이브에서 확인) js 파일을 더하면 여기도 더한다 */
const SHELL = [
  './',
  'index.html',
  'css/app.css',
  'manifest.webmanifest',
  'fonts/Saitamaar-Regular.woff2',
  'js/app.js',
  'js/csp.js',
  'js/drag.js',
  'js/home.js',
  'js/icons.js',
  'js/import.js',
  'js/library.js',
  'js/list.js',
  'js/menu.js',
  'js/organize.js',
  'js/pack.js',
  'js/pinch.js',
  'js/remote.js',
  'js/reader.js',
  'js/samples.js',
  'js/search.js',
  'js/settings.js',
  'js/shelf.js',
  'js/state.js',
  'js/store.js',
  'js/sync.js',
  'js/text.js',
  'js/chapters.js',
  'js/util.js',
  'js/view.js'
];

async function precache() {
  const cache = await caches.open(CACHE);
  await cache.addAll(SHELL);
}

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

self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(precache());
});
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET') return;
  const ownFont = url.origin === self.location.origin && url.pathname.includes('/fonts/');
  if (ownFont || FONT_HOSTS.includes(url.hostname)) event.respondWith(cachedFirst(event.request));
  else if (url.origin === self.location.origin) event.respondWith(freshFirst(event.request));
});
