/* 三把刷 Service Worker —— 只做两件事：
   1) 联网时永远拿最新的（network-first），别让缓存把新版本挡掉；
   2) 断网/地铁里打开时，用上一次的页面和脚本兜底，让「离线也能用」这句承诺成立。
   每次发布改 BUILD；activate 时清掉旧缓存。 */
'use strict';

var BUILD = '1.0.5.39.9.9.9.1.3.29.9.1';
var CACHE = 'cuoti-' + BUILD;
var SHELL = [
  './',
  './index.html',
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
  './assets/folders.js?v=' + BUILD,
  './assets/pdf.min.js?v=' + BUILD,
  './assets/pdf.worker.min.js?v=' + BUILD,
  './assets/xmind-import.js?v=' + BUILD,
  './studio/',
  './studio/index.html',
  './assets/studio/css/base.css?v=' + BUILD,
  './assets/studio/css/views.css?v=' + BUILD,
  './assets/studio/css/session.css?v=' + BUILD,
  './assets/studio/css/theme.css?v=' + BUILD,
  './assets/studio/css/cloud.css?v=' + BUILD,
  './assets/studio/css/gate.css?v=' + BUILD,
  './assets/studio/css/vocab.css?v=' + BUILD,
  './assets/studio/css/notifications.css?v=' + BUILD,
  './assets/studio/js/app.js?v=' + BUILD,
  './assets/studio/js/cloud-ui.js?v=' + BUILD,
  './assets/studio/js/gate.js?v=' + BUILD,
  './assets/studio/js/quota.js?v=' + BUILD,
  './assets/studio/js/i18n.js',
  './assets/studio/js/i18n-dict.js',
  './assets/studio/js/locales/zh-hant-map.js',
  './assets/studio/js/store.js',
  './assets/studio/js/points.js',
  './assets/studio/js/boards.js',
  './assets/studio/js/session.js',
  './assets/studio/js/icons.js',
  './assets/studio/js/notifications.js?v=' + BUILD,
  './assets/studio/js/ui.js',
  './assets/studio/js/boardcard.js',
  './assets/studio/js/cache.js',
  './assets/studio/js/cloud.js',
  './assets/studio/js/updater.js',
  './assets/studio/js/views/home.js',
  './assets/studio/js/views/drill.js',
  './assets/studio/js/views/special.js',
  './assets/studio/js/views/analytics.js',
  './assets/studio/js/views/plan.js',
  './assets/studio/js/views/library.js',
  './assets/studio/js/views/settings.js',
  './assets/studio/js/views/question.js',
  './assets/studio/js/views/review.js',
  './assets/studio/js/views/cardmodal.js',
  './assets/studio/js/views/notebook.js',
  './assets/studio/js/views/sat.js',
  './assets/studio/js/views/account.js',
  './assets/studio/js/views/security.js',
  './assets/studio/js/views/search.js',
  './assets/studio/js/mathcauses.js',
  './assets/studio/js/insights.js',
  './assets/studio/js/reading.js',
  './assets/studio/js/readingBank.js',
  './assets/studio/js/views/reading.js',
  './assets/studio/js/views/recorder.js',
  './assets/studio/js/views/vocab.js',
  './assets/vendor/workbuddy-cloud-sdk.global.js?v=' + BUILD,
  './assets/sat/data.js',
  './assets/vocab/data.js',
  './assets/reading/bank.json',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable.png',
  './apple-touch-icon.png'
];

function delay(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

/* 单个资源最多试 3 次；全都失败时让安装失败（不跳过等待），旧版完整缓存继续兜底，
   绝不把「缺一半文件的新缓存」推成新版本。 */
function cacheOne(c, u, tries) {
  return c.add(new Request(u, { cache: 'reload' })).catch(function (err) {
    if (tries <= 1) throw err;
    return delay(350 + Math.random() * 250).then(function () { return cacheOne(c, u, tries - 1); });
  });
}

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      return Promise.all(SHELL.map(function (u) { return cacheOne(c, u, 3); }));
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
    /* 只收「固定地址」：版本嗅探 version.json?t= / ?_t= 时间戳、更新重载 ?_upd=、
       带 ?id= / ?_r= / ?sh= 的页面地址每次都不同，按 URL 写进缓存只会只增不删；
       页面与脚本本身已在 SHELL 里整份预缓存。 */
    var u;
    try { u = new URL(req.url, self.location.href); } catch (err) { u = null; }
    if (u && u.search) {
      if (/(^|[?&])_?(?:t|upd)=/.test(u.search)) return;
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

/* 502/503/504、500、408、429 等「暂时性失败」虽然能让 fetch 正常 resolve，却拿不到可用资源；
   若直接返回错误页，会把缓存里完全可用的上一版挡住。只有暂时性失败才回退缓存，404 等确定性结果照常返回。 */
function transient(res) {
  return !res || res.status === 408 || res.status === 429 || res.status >= 500;
}

function offlineText() {
  return new Response('离线，而且这台设备还没缓存过这一页。 / Offline — this page isn\'t cached on this device yet.', {
    status: 503,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' }
  });
}

function navFallback(req) {
  return caches.match(req, { ignoreSearch: true }).then(function (hit) {
    if (hit) return hit;
    return offlinePage();
  }).then(function (hit) {
    return hit || offlineText();
  });
}

/* 网络暂时失败（GitHub Pages 偶发 503 / upstream timeout）先自己重试两次，再谈回退缓存；
   避免一瞬抖动就把旧缓存页面/旧模块塞进新版本里，拼出双导航、双层外壳。 */
function fetchFresh(req, tries) {
  return fetch(req, { cache: 'no-cache' }).then(function (res) {
    if (!transient(res) || tries <= 1) return res;
    return delay(300 + Math.random() * 250).then(function () { return fetchFresh(req, tries - 1); });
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
    e.respondWith(fetchFresh(req, 3).then(function (res) {
      if (!transient(res)) { put(req, res); return res; }
      return navFallback(req).then(function (hit) {
        return hit || res || offlineText();
      });
    }).catch(function () {
      return navFallback(req);
    }));
    return;
  }

  // 脚本/CSS 也带 no-cache 再验证：GitHub Pages 默认 max-age=600，只写 network-first 仍可能拿到 10 分钟前的旧模块，
// 新旧模块混用时 ES Module 会因导出对不上整页白屏；条件请求命中 304 时仍走 HTTP 缓存，不增加流量。
  e.respondWith(fetchFresh(req, 3).then(function (res) {
    if (!transient(res)) { put(req, res); return res; }
    return caches.match(req, { ignoreSearch: true }).then(function (hit) {
      return hit || res || new Response('', { status: 504 });
    });
  }).catch(function () {
    return caches.match(req, { ignoreSearch: true }).then(function (hit) {
      return hit || new Response('', { status: 504 });
    });
  }));
});
/* build 1.0.5.39.9.9.9.1.3.29.9.1 */
