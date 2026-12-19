/* 错题本 Service Worker —— 只做两件事：
   1) 联网时永远拿最新的（network-first），别让缓存把新版本挡掉；
   2) 断网/地铁里打开时，用上一次的页面和脚本兜底，让「离线也能用」这句承诺成立。
   每次发布改 BUILD；activate 时清掉旧缓存。 */
'use strict';

var BUILD = '2026121909.9.1';
var CACHE = 'cuoti-' + BUILD;
var SHELL = [
  './',
  './index.html',
  './home/',
  './home/index.html',
  './math/',
  './math/index.html',
  './reading/',
  './reading/index.html',
  './404.html',
  './manifest.webmanifest',
  './version.json',
  './assets/app.min.js?v=' + BUILD,
  './assets/styles.min.css?v=' + BUILD,
  './assets/print.min.css?v=' + BUILD,
  './assets/config.points.min.js?v=' + BUILD,
  './assets/config.form.min.js?v=' + BUILD,
  './assets/config.read.min.js?v=' + BUILD,
  './assets/pagesize.js?v=' + BUILD,
  './assets/pdf.min.js?v=' + BUILD,
  './assets/pdf.worker.min.js?v=' + BUILD,
  './icon-192.png',
  './icon-512.png',
  './icon-maskable.png',
  './apple-touch-icon.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      return Promise.all(SHELL.map(function (u) {
        return c.add(new Request(u, { cache: 'reload' })).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        if (k.indexOf('cuoti-') === 0 && k !== CACHE) return caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

function put(req, res) {
  try {
    if (!res || !res.ok) return;
    /* 只收「固定地址」：版本嗅探 version.json?t=时间戳、带 ?id= / ?_r= / ?sh= 的页面地址
       每次都不同，按 URL 写进缓存只会只增不删；页面与脚本本身已在 SHELL 里整份预缓存。 */
    var u;
    try { u = new URL(req.url, self.location.href); } catch (err) { u = null; }
    if (u && u.search) {
      if (/(^|[?&])t=/.test(u.search)) return;
      if (req.mode === 'navigate') return;
    }
    var copy = res.clone();
    caches.open(CACHE).then(function (c) { c.put(req, copy); }).catch(function () {});
  } catch (e) {}
}

function offlinePage() {
  return caches.match('./index.html').then(function (hit) {
    return hit || caches.match('./');
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (!req || req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;
  var scopePath = new URL(self.registration.scope).pathname;
  if (url.pathname.indexOf(scopePath) !== 0) return;

  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(function (res) {
      put(req, res);
      return res;
    }).catch(function () {
      return caches.match(req, { ignoreSearch: true }).then(function (hit) {
        if (hit) return hit;
        return offlinePage();
      }).then(function (hit) {
        return hit || new Response('离线，而且这台设备还没缓存过这一页。 / Offline — this page isn\'t cached on this device yet.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      });
    }));
    return;
  }

  e.respondWith(fetch(req).then(function (res) {
    put(req, res);
    return res;
  }).catch(function () {
    return caches.match(req, { ignoreSearch: true }).then(function (hit) {
      return hit || new Response('', { status: 504 });
    });
  }));
});