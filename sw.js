// sw.js: অ্যাপের কোনো ফাইল বদলালে VERSION বাড়ান
const PREFIX = 'bongo-mart-';
const VERSION = PREFIX + 'v1';

const REQUIRED = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './js/app.js',
  './js/db.js',
  './js/auth.js',
  './js/billing.js',
  './js/baki.js',
  './js/format.js'
];
// কোনো লোগো না থাকলেও ইনস্টল আটকাবে না
const OPTIONAL = ['./logo.png', './1000045536.png'];

const fresh = url => new Request(url, { cache: 'reload' });

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await cache.addAll(REQUIRED.map(fresh));
    await Promise.allSettled(OPTIONAL.map(url => cache.add(fresh(url))));
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter(k => k.startsWith(PREFIX) && k !== VERSION)
        .map(k => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    try {
      return await fetch(request);
    } catch (err) {
      if (request.mode === 'navigate') {
        const page = await cache.match('./index.html');
        if (page) return page;
      }
      throw err;
    }
  })());
});
