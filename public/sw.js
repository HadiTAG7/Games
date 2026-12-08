'use strict';

// Minimal network-first Service Worker for PWA / Google Play (TWA) installability.
// Live game traffic (Socket.IO, API, OAuth, MCP) is never intercepted or cached;
// only the offline fallback shell is precached so the app handles offline gracefully.

const CACHE = 'alshilla-v3';
const OFFLINE_URL = '/offline.html';
const PRECACHE = [OFFLINE_URL, '/css/style.css', '/icons.svg', '/favicon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (
    url.pathname.startsWith('/api/')
    || url.pathname.startsWith('/socket.io/')
    || url.pathname.startsWith('/oauth/')
    || url.pathname.startsWith('/bank-img/')
    || url.pathname.startsWith('/bank-audio/')
    || url.pathname === '/mcp'
    || url.pathname === '/healthz'
  ) {
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match(OFFLINE_URL)),
    );
    return;
  }

  if (PRECACHE.includes(url.pathname)) {
    event.respondWith(
      fetch(request).catch(() => caches.match(request)),
    );
  }
});
