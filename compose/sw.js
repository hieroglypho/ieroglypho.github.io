/*
 * sw.js — lets the phone composer open without a connection.
 *
 * Its scope is /compose/ only: it never controls the editor or any other page
 * of the site. Network first, so a connected phone always gets the newest
 * files (as the editor does); the cache is used only when offline.
 */
const CACHE = 'compose-v1';

self.addEventListener('install', () => self.skipWaiting());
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
    const ours = url.origin === location.origin;
    const shared = /^https:\/\/(cdnjs\.cloudflare\.com|fonts\.googleapis\.com|fonts\.gstatic\.com)$/.test(url.origin);
    if (!ours && !shared) return;
    e.respondWith((async () => {
        try {
            const res = await fetch(req);
            if (res && (res.ok || res.type === 'opaque')) {
                const copy = res.clone();
                caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
            }
            return res;
        } catch (err) {
            const hit = await caches.match(req, { ignoreSearch: url.pathname.endsWith('/') || url.pathname.endsWith('.html') });
            if (hit) return hit;
            throw err;
        }
    })());
});
