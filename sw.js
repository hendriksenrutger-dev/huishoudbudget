'use strict';
// Eerst het netwerk, de cache is alleen reserve voor offline.
// Andere apps delen dit adres: raak alleen caches met de eigen prefix aan.
const PREFIX = 'huishoudbudget-';
const CACHE = PREFIX + 'v1';
const BESTANDEN = ['index.html', 'manifest.json', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png']
  .map(b => new URL(b, self.registration.scope).href);
const WACHT_MS = 6000;

const haal = url => fetch(url, { cache: 'no-cache' });
async function vulAan() { // zet ontbrekende bestanden (terug) in de cache
  const cache = await caches.open(CACHE);
  await Promise.all(BESTANDEN.map(async url => { if (!await cache.match(url)) await cache.add(new Request(url, { cache: 'no-cache' })); }));
}

self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(vulAan()); });
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const naam of await caches.keys()) if (naam.startsWith(PREFIX) && naam !== CACHE) await caches.delete(naam);
  await self.clients.claim();
})()));

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  url.search = ''; url.hash = '';
  if (url.href === self.registration.scope) url.pathname += 'index.html';
  if (e.request.method !== 'GET' || !BESTANDEN.includes(url.href)) return;
  const net = haal(url.href).then(async r => {
    if (r.ok) { const kopie = r.clone(); await caches.open(CACHE).then(c => c.put(url.href, kopie)).catch(() => {}); }
    return r;
  });
  e.waitUntil(net.then(() => vulAan()).catch(() => {}));
  e.respondWith((async () => {
    const r = await Promise.race([net.catch(() => null), new Promise(k => setTimeout(k, WACHT_MS, null))]);
    if (r?.ok) return r;
    const reserve = await (await caches.open(CACHE)).match(url.href);
    return reserve || r || net;
  })());
});
