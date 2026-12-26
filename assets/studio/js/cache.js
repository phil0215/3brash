// 三把刷 · 可安全清理的浏览器静态缓存
// 只操作 Cache Storage 中本应用的缓存（sw.js 的 'cuoti-' + BUILD 静态资源缓存），
// 绝不触碰 IndexedDB 的错题库、图片、进度、历史与 localStorage 的用户数据。
// 清缓存释放的是本机磁盘空间，不会减少云端备份体积，也不影响任何学习数据。

const CACHE_PREFIX = 'cuoti-';

export function cacheSupported() {
  return typeof caches !== 'undefined' && typeof caches.keys === 'function';
}

// 统计本应用静态缓存的条目数（不逐条读响应体，避免拖慢设置页）
export async function browserCacheInfo() {
  if (!cacheSupported()) return { supported: false, names: [], count: 0 };
  try {
    const names = (await caches.keys()).filter((k) => k.indexOf(CACHE_PREFIX) === 0);
    let count = 0;
    for (const name of names) {
      try {
        const c = await caches.open(name);
        const keys = await c.keys();
        count += keys.length;
      } catch (e) { /* 单个缓存读取失败不影响统计 */ }
    }
    return { supported: true, names, count };
  } catch (e) {
    return { supported: false, names: [], count: 0 };
  }
}

// 清理本应用静态缓存；返回清理掉的缓存名与条目数。用户的错题/图片/进度/历史完全不受影响。
export async function clearBrowserCache() {
  if (!cacheSupported()) return { ok: false, names: [], count: 0 };
  try {
    const before = await browserCacheInfo();
    let removed = 0;
    for (const name of before.names) {
      try { if (await caches.delete(name)) removed++; } catch (e) { /* 单个删除失败继续 */ }
    }
    return { ok: true, names: before.names.slice(0, removed), count: before.count };
  } catch (e) {
    return { ok: false, names: [], count: 0 };
  }
}
