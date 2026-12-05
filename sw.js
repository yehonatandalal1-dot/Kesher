/* קשר – Service Worker
   מעטפת האפליקציה נשמרת במטמון כדי שתיפתח מיד, גם בחיבור חלש.
   כשמעדכנים קבצים: מעלים את מספר הגרסה ב-CACHE. */
const CACHE = 'kesher-v8';
const SHELL = ['./', './index.html', './style.css', './config.js', './data.js', './storage.js', './engine.js', './app.js',
  './manifest.json', './icons/icon-192.png', './icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// קבצי האפליקציה: קודם רשת (כדי לקבל עדכונים), ואם אין רשת, מהמטמון.
// בקשות לשרתים אחרים (Supabase, גופנים) לא נשמרות במטמון.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then(res => { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return res; })
      .catch(() => caches.match(e.request).then(r => r || caches.match('./index.html')))
  );
});
