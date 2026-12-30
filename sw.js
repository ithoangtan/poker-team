const CACHE = 'poker-dd4a5a0bb2c7';
const FILES = [
  "./",
  "app.webmanifest",
  "css/style.css",
  "icon.svg",
  "img/ban-choi.jpg",
  "img/icon-180.png",
  "img/icon-512.png",
  "index.html",
  "js/engine/cards.js",
  "js/engine/coach.js",
  "js/engine/game.js",
  "js/net/client.js",
  "js/net/crypto.js",
  "js/net/host.js",
  "js/net/relay.js",
  "js/net/rtc.js",
  "js/net/table.js",
  "js/ui/actions.js",
  "js/ui/app.js",
  "js/ui/coach-panel.js",
  "js/ui/guide.js",
  "js/ui/history.js",
  "js/ui/near.js",
  "js/ui/parts.js",
  "js/ui/scan.js",
  "js/ui/sound.js",
  "js/ui/table.js",
  "vendor/fonts/be-vietnam-pro-latin-400-normal.woff2",
  "vendor/fonts/be-vietnam-pro-latin-600-normal.woff2",
  "vendor/fonts/be-vietnam-pro-latin-700-normal.woff2",
  "vendor/fonts/be-vietnam-pro-latin-800-normal.woff2",
  "vendor/fonts/be-vietnam-pro-latin-ext-400-normal.woff2",
  "vendor/fonts/be-vietnam-pro-latin-ext-600-normal.woff2",
  "vendor/fonts/be-vietnam-pro-latin-ext-700-normal.woff2",
  "vendor/fonts/be-vietnam-pro-latin-ext-800-normal.woff2",
  "vendor/fonts/be-vietnam-pro-vietnamese-400-normal.woff2",
  "vendor/fonts/be-vietnam-pro-vietnamese-600-normal.woff2",
  "vendor/fonts/be-vietnam-pro-vietnamese-700-normal.woff2",
  "vendor/fonts/be-vietnam-pro-vietnamese-800-normal.woff2",
  "vendor/mqtt.min.js",
  "vendor/qr/jsQR.js",
  "vendor/qr/qrcode.mjs"
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((names) => Promise.all(names.filter((n) => n.startsWith('poker-') && n !== CACHE).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  event.respondWith(caches.open(CACHE).then((cache) => cache.match(request, { ignoreSearch: true })).then((hit) => hit ?? fetch(request)));
});
