// Offline režim: mapa, terén a stromy se uloží do telefonu, takže se načtou i v lese bez signálu.
// Kód aplikace se bere nejdřív ze sítě (rychlé aktualizace), data mapy a knihovny z paměti.
const VER = 'jedlice-9';
const CORE = ['./', 'index.html', 'app.js', 'lexikon.js', 'config.js', 'standalone.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
const DATA = ['data/meta.json', 'data/terrain.png', 'data/vectors.json', 'data/trees.png', 'data/map_m.jpg', 'data/orto_m.jpg', 'data/map.jpg', 'data/orto.jpg'];
const LIVE = /firestore\.googleapis|identitytoolkit|securetoken|api\.met\.no|googleapis\.com\/(identity|v1)/;

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(VER);
    await c.addAll(CORE);
    for (const u of DATA) { try { await c.add(u); } catch { } }
    self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VER) await caches.delete(k);
    await self.clients.claim();
  })());
});

const netFirst = async req => {
  const c = await caches.open(VER);
  try {
    const r = await Promise.race([fetch(req), new Promise((_, no) => setTimeout(() => no(new Error('pomalá síť')), 4000))]);
    if (r.ok) c.put(req, r.clone());
    return r;
  } catch { return (await c.match(req, { ignoreSearch: true })) || Response.error(); }
};
const cacheFirst = async req => {
  const c = await caches.open(VER), hit = await c.match(req);
  const upd = fetch(req).then(r => { if (r.ok || r.type === 'opaque') c.put(req, r.clone()); return r; }).catch(() => null);
  return hit || (await upd) || Response.error();
};

self.addEventListener('fetch', e => {
  const req = e.request, u = new URL(req.url);
  if (req.method !== 'GET' || LIVE.test(u.href)) return;
  if (u.origin === location.origin) {
    if (/\/data\/|\/mapa\/b\//.test(u.pathname)) e.respondWith(cacheFirst(req));
    else e.respondWith(netFirst(req));
  } else if (/cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|gstatic\.com|fonts\.googleapis\.com/.test(u.host)) e.respondWith(cacheFirst(req));
});
