// 三把刷 · 检查更新（纯加法式静态资源刷新，绝不触碰用户数据）
// 版本源：本站 version.json（GitHub 与托管站由 tools/sync_sites.py 保持同步），
// 另以 GitHub API 的 version.json 作为上游兜底，方便「只改 GitHub」后立刻检测到新版本。
// 用户点「更新」只清本应用静态缓存并同域重载，绝不跨域名跳转，也不动 IndexedDB / localStorage。
import { clearBrowserCache } from './cache.js';

const GITHUB_VERSION_API = 'https://api.github.com/repos/phil0215/3brash/contents/version.json';

export function localVersion() {
  return String((typeof window !== 'undefined' && window.__STUDIO_BUILD) || '');
}

// 逐段数值比较，兼容 1.0.5.39.9.9.9.1.3.11 这种多段版本串
export function compareVersions(a, b) {
  const sa = String(a || '').trim();
  const sb = String(b || '').trim();
  if (!sa || !sb) return sa === sb ? 0 : (sa ? 1 : -1);
  const pa = sa.split('.');
  const pb = sb.split('.');
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const xa = parseInt(pa[i], 10);
    const xb = parseInt(pb[i], 10);
    const na = Number.isFinite(xa) ? xa : 0;
    const nb = Number.isFinite(xb) ? xb : 0;
    if (na !== nb) return na > nb ? 1 : -1;
  }
  return 0;
}

function fetchJson(url, opts, ms) {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), ms || 7000) : null;
  const init = Object.assign({ cache: 'no-store', credentials: 'omit' }, opts || {});
  if (ctrl) init.signal = ctrl.signal;
  return fetch(url, init).then((r) => {
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }).finally(() => { if (timer) clearTimeout(timer); });
}

function decodeGithubContent(data) {
  const b64 = data && data.content ? String(data.content).replace(/\s+/g, '') : '';
  if (!b64) return null;
  try {
    const bin = atob(b64);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder('utf-8').decode(bytes));
  } catch (e) {
    return null;
  }
}

// 本站 version.json：保留托管站必需的 sharecode 等查询参数，并加时间戳绕开缓存
function sameOriginVersionUrl() {
  const u = new URL('version.json', window.location.href);
  try {
    const sp = new URLSearchParams(window.location.search || '');
    sp.forEach((v, k) => {
      if (k !== '_t' && k !== '_upd') u.searchParams.set(k, v);
    });
  } catch (e) { /* 忽略查询参数解析异常 */ }
  u.searchParams.set('_t', String(Date.now()));
  return u.toString();
}

async function readLocalManifest() {
  try {
    const j = await fetchJson(sameOriginVersionUrl(), {}, 7000);
    if (j && typeof j.v === 'string' && j.v) return { version: j.v, feature: j.feature || '', source: 'local' };
  } catch (e) { /* 本站读取失败时继续尝试上游 */ }
  return null;
}

async function readGithubManifest() {
  try {
    const j = await fetchJson(GITHUB_VERSION_API, {
      headers: { Accept: 'application/vnd.github+json' }
    }, 6000);
    const parsed = decodeGithubContent(j);
    if (parsed && typeof parsed.v === 'string' && parsed.v) {
      return { version: parsed.v, feature: parsed.feature || '', source: 'github' };
    }
  } catch (e) { /* 上游不可达（离线/网络受限）时静默降级 */ }
  return null;
}

// 返回 { status: 'update'|'latest'|'offline', current, remote, feature, sources }
export async function checkForUpdate() {
  const current = localVersion();
  const results = await Promise.all([readLocalManifest(), readGithubManifest()]);
  const list = results.filter(Boolean);
  if (!list.length) return { status: 'offline', current, remote: '', feature: '', sources: [] };
  // 取两个来源里更高的版本，避免托管站短暂滞后漏报
  list.sort((a, b) => compareVersions(a.version, b.version));
  const best = list[list.length - 1];
  const status = compareVersions(best.version, current) > 0 ? 'update' : 'latest';
  return {
    status,
    current,
    remote: best.version,
    feature: best.feature || '',
    sources: list.map((x) => x.source)
  };
}

// 只清本应用静态缓存 + 同域重载，保住 hash 路由与托管站 sharecode。
// 数据安全红线：不写任何 IndexedDB/localStorage，不跳转任何外部域名。
export async function applyUpdate() {
  try { await clearBrowserCache(); } catch (e) { /* 清缓存失败不阻断刷新 */ }
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      // 只注销本站作用域内的 SW，绝不碰同域其它应用的注册
      const scope = new URL('./', window.location.href).href;
      await Promise.all(regs.filter((r) => {
        try { return new URL(r.scope).href.indexOf(scope) === 0; } catch (e) { return false; }
      }).map((r) => r.unregister().catch(() => {})));
    }
  } catch (e) { /* 旧浏览器忽略 */ }
  const u = new URL(window.location.href);
  u.searchParams.set('_upd', String(Date.now()));
  const target = u.pathname + u.search + u.hash;
  window.location.replace(target);
  return target;
}
