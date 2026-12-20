// Service worker: aplikacija se može instalirati i otvara se i bez interneta (zadnja verzija ekrana).
// Kod (HTML/JS/CSS) se uvijek prvo traži sa servera — ažuriranja stižu odmah; keš je samo rezerva.
const CACHE = 'delic-v12';
const SHELL = ['/', '/index.html', '/app.css', '/js/app.js', '/js/lib.js', '/fonts.css', '/fonts/barlow-latin-400-normal.woff2', '/fonts/barlow-latin-600-normal.woff2', '/noimg.svg', '/favicon.svg', '/manifest.webmanifest',
  '/icons/icon-192.png', '/icons/icon-512.png',
  ...['dashboard', 'parts', 'vehicles', 'rims', 'tires', 'whs', 'req', 'users', 'admin', 'analytics', 'pricing', 'bulk', 'calc', 'demand', 'sales', 'share'].map(m => `/js/modules/${m}.js`)];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== 'delic-img').map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  // API: samo mreža; bez interneta jasna poruka
  if (url.pathname.startsWith('/api/')) {
    e.respondWith(fetch(req).catch(() => new Response(JSON.stringify({ error: 'Nema interneta — provjerite vezu' }), { status: 503, headers: { 'Content-Type': 'application/json' } })));
    return;
  }
  // Slike: keš prvo (ne mijenjaju se)
  if (url.pathname.startsWith('/img/')) {
    e.respondWith(caches.open('delic-img').then(async c => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) c.put(req, res.clone());
      return res;
    }).catch(() => caches.match('/noimg.svg')));
    return;
  }
  // Stranica (index.html): mreža prvo (mala je), keš kad nema interneta
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(res => { if (res.ok) { const c = res.clone(); caches.open(CACHE).then(x => x.put('/index.html', c)); } return res; })
      .catch(async () => (await caches.match('/index.html')) || Response.error()));
    return;
  }
  // JS/CSS/ikone: odmah iz keša (brzo otvaranje), a u pozadini provjeri ima li novije verzije
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(req);
    const net = fetch(req, { cache: 'no-cache' }).then(async res => {
      if (res.ok) {
        if (hit && hit.headers.get('last-modified') !== res.headers.get('last-modified')) notifyUpdate();
        await c.put(req, res.clone());
      }
      return res;
    }).catch(() => hit || Response.error());
    if (hit) { e.waitUntil(net); return hit; }
    return net;
  }));
});

let notified = false;
function notifyUpdate() {
  if (notified) return; notified = true;
  self.clients.matchAll().then(cs => cs.forEach(c => c.postMessage({ type: 'update' })));
}
