// 托管站接收「从老网址找回错题」：只合并导入，绝不清除本机或云端数据。
(function () {
  if (location.hostname !== 'sanbashua-study.app.workbuddy.host') return;
  const OLD = 'https://phil0215.github.io';
  const VER = window.__STUDIO_BUILD || '1.0.5.12';
  const QS = /[?&]sharecode=/.test(location.search) ? '&sharecode=' + (new URLSearchParams(location.search).get('sharecode') || 'G3U6I3T4ZG') : '';
  const STORE = '/3brash/assets/studio/js/store.js?v=' + encodeURIComponent(VER) + QS;

  function toast(msg) {
    try {
      if (typeof window.__studioToast === 'function') { window.__studioToast(msg); return; }
      const el = document.createElement('div');
      el.setAttribute('data-no-i18n', '');
      el.textContent = msg;
      el.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483647;' +
        'background:#1F2733;color:#fff;padding:12px 20px;border-radius:10px;font:14px/1.5 sans-serif;box-shadow:0 8px 28px rgba(0,0,0,.22)';
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 6000);
    } catch (e) {}
  }

  window.addEventListener('message', async (ev) => {
    if (ev.origin !== OLD) return;
    const d = ev.data;
    if (!d || d.type !== 'cuoti:migrate-push' || !d.payload) return;
    try {
      const store = await import(STORE);
      const r = await store.studioImportBackup(d.payload);
      const n = r.added || 0, skip = r.skipped || 0;
      toast('已从老网址找回错题：新增 ' + n + ' 道' + (skip ? '，已存在 ' + skip + ' 道自动跳过' : '') + '，原有数据未改动');
      // 让门禁 / 软件重新读取本机数据；稍等片刻以便用户看到提示
      setTimeout(() => location.reload(), 1600);
    } catch (e) {
      toast('从老网址导入失败（' + String(e && e.message || e) + '），老网址数据仍在，可改用设置里的备份导出/导入');
    }
  });
})();
