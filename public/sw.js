// เปิดแอพได้แม้เน็ตสะดุด: ใช้ของใหม่จากเน็ตก่อนเสมอ ถ้าไม่ได้ค่อยใช้ที่เก็บไว้
const C = 'jon-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || /^\/(api|media)\//.test(u.pathname)) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); caches.open(C).then(c => c.put(e.request, k)); } return r; }).catch(async () => (await caches.match(e.request)) || Response.error()));
});
