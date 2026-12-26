// Horizon Rush – Offline-Speicher (Service Worker)
// Alle Dateien des Spiels liegen nach dem ersten Besuch im Speicher des Browsers. Ohne Internet startet das Spiel
// daraus (Singleplayer und freies Rennen gehen ganz offline). Mit Internet kommt immer die neueste Fassung:
// erst wird das Netz gefragt, und nur wenn es nicht schnell genug antwortet, nimmt er die gespeicherte Datei.
'use strict';
const CACHE = 'horizon-rush-v3';
const PEERJS = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
const FILES = [
  './', 'index.html', 'style.css', 'style-neon.css', 'manifest.webmanifest', 'icon.svg', 'icon-180.png', 'icon-512.png',
  'fonts/chakra-petch-700.woff2', 'fonts/chakra-petch-500.woff2', 'fonts/barlow-500.woff2', 'fonts/barlow-600.woff2',
  'js/qrcode.js', 'js/core.js', 'js/audio.js', 'js/music.js', 'js/input.js', 'js/render.js', 'js/race.js', 'js/net.js', 'js/netlog.js',
  'js/main.js', 'js/party.js', 'js/stats.js', 'js/katalog.js', 'js/howto.js', 'js/extras.js', 'js/replay.js', 'js/partyrace.js', 'js/arena.js', 'js/style.js', 'js/showcase.js',
  'js/neon/style.js', 'js/neon/render.js', 'js/neon/core-patch.js', 'js/neon/partyrace-patch.js', 'js/neon/arena-patch.js', 'js/neon/games-patch.js',
  'js/games/lightcycle.js', 'js/games/tanks.js', 'js/games/sumo.js', 'js/games/minirace.js', 'js/games/clouds.js', 'js/games/tunnel.js',
  'js/games/pong.js', 'js/games/crossing.js', 'js/games/floor.js', 'js/games/laser.js', 'js/games/crates.js', 'js/games/crown.js',
  'js/games/snow.js', 'js/games/memory.js', 'js/games/redlight.js', 'js/games/treasure.js', 'js/games/quickdraw.js', 'js/games/balloon.js',
  'js/games/dark.js', 'js/games/coins.js', 'js/games/parkour.js', 'js/games/autos.js', 'js/games/duelle.js', 'js/bots2.js',
];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    // einzeln laden: fehlt eine Datei, klappt der Rest trotzdem
    await Promise.all(FILES.concat([PEERJS]).map(f => c.add(new Request(f, { cache: 'reload' })).catch(() => {})));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const own = url.origin === self.location.origin;
  if (!own && req.url !== PEERJS) return;   // Verbindungsserver usw. nie aus dem Speicher
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    // Seitenaufrufe (auch mit ?party=1234) sind immer index.html
    const key = req.mode === 'navigate' ? new URL('./', self.location).href : req;
    const net = fetch(req).then(r => { if (r && r.ok) c.put(key, r.clone()).catch(() => {}); return r; });
    const cached = await c.match(key, { ignoreSearch: req.mode === 'navigate' });
    if (!cached) return net;
    // Netz zuerst, aber nicht ewig warten: nach 3 Sekunden (oder bei Fehler) die gespeicherte Datei
    return new Promise(res => {
      let done = false;
      const t = setTimeout(() => { if (!done) { done = true; res(cached); } }, 3000);
      net.then(r => { if (!done) { done = true; clearTimeout(t); res(r && r.ok ? r : cached); } },
        () => { if (!done) { done = true; clearTimeout(t); res(cached); } });
    });
  })());
});
