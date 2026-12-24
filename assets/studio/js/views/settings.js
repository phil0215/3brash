// 三把刷 · 学习设置
import {
  escapeHtml, studioExport, isStudioBackup
} from '../store.js';
import { icon } from '../icons.js';
import { confirmDialog, downloadText, toast } from '../ui.js';
import { getLang, localizeNow } from '../i18n.js';

function toggleRow(key, title, desc, on, tag) {
  return '<div class="set-row"><div class="set-main"><b id="set-lbl-' + key + '">' + title + (tag ? '<span class="set-restart-tag">' + tag + '</span>' : '') + '</b><small>' + desc + '</small></div>' +
    '<button class="switch' + (on ? ' on' : '') + '" type="button" role="switch" aria-checked="' + (on ? 'true' : 'false') + '" aria-labelledby="set-lbl-' + key + '" data-toggle="' + key + '"><i></i></button></div>';
}

export function renderSettings(root, ctx) {
  const { settings, data, progress, history } = ctx;
  const active = ctx.peekSession();
  const progCards = Object.keys(progress.cards || {}).length;
  const bytesOf = (key) => { try { return (localStorage.getItem(key) || '').length; } catch (e) { return 0; } };
  const lsUsage = ['cuoti:studio:progress:v1', 'cuoti:studio:history:v1', 'cuoti:studio:settings:v1', 'cuoti:studio:session:v1', 'cuoti:studio:result:v1'].reduce((a, k) => a + bytesOf(k), 0);
  const version = ctx.version || '—';
  const pending = ctx.getPendingUI ? ctx.getPendingUI() : {};
  const shownTheme = pending.theme || settings.theme;
  const shownLang = pending.lang || getLang();
  const shownReduce = typeof pending.reduceMotion === 'boolean' ? pending.reduceMotion : settings.reduceMotion;
  const hasPending = !!(pending.theme || pending.lang || typeof pending.reduceMotion === 'boolean');
  const reopenBanner = hasPending
    ? '<div class="banner info set-reopen-banner" data-restart-banner>' + icon('info') +
        '<div class="set-reopen-copy"><b>外观设置已保存：将在重新打开网页后生效。</b><span>当前页面不会立即切换，避免界面卡顿。</span></div>' +
        '<button class="btn primary sm" type="button" data-restart-page>' + icon('refresh', 'sm') + '<span>立即重新打开</span></button></div>'
    : '';

  root.innerHTML =
    '<section class="page settings-view narrow">' +
      '<div class="page-head">' +
        '<div><div class="eyebrow">PREFERENCES</div><h1>学习设置</h1>' +
          '<p class="lede">调整训练节奏和界面外观；外观类改动在重新打开网页后生效，避免卡顿，数据只保存在本机。</p></div>' +
      '</div>' +
      reopenBanner +

      '<div class="settings-grid">' +
        '<section class="panel set-section">' +
          '<div class="panel-head"><div><h2>外观与主题</h2><span class="hint">外观改动保存后需重新打开网页生效</span></div></div>' +
          '<div class="panel-body">' +
            '<div class="set-row"><div class="set-main"><b>界面主题<span class="set-restart-tag">重开网页生效</span></b><small>浅色纸张 / 深色夜间 / 跟随系统，保存后重新打开网页生效，避免切换时卡顿</small></div>' +
              '<div class="seg" role="group" aria-label="主题">' +
                [['light', '浅色'], ['dark', '深色'], ['system', '跟随系统']].map(([v, l]) => '<button type="button" class="' + (shownTheme === v ? 'on' : '') + '" aria-pressed="' + (shownTheme === v ? 'true' : 'false') + '" data-theme-set="' + v + '">' + l + '</button>').join('') +
              '</div></div>' +
            '<div class="set-row"><div class="set-main"><b>界面语言<span class="set-restart-tag">重开网页生效</span></b><small>保存后重新打开网页生效，避免切换时卡顿</small></div>' +
              '<div class="seg" role="group" aria-label="界面语言">' +
                [['zh', '简体中文'], ['en', 'English']].map(([v, l]) => '<button type="button" class="' + (shownLang === v ? 'on' : '') + '" aria-pressed="' + (shownLang === v ? 'true' : 'false') + '" data-lang-set="' + v + '">' + l + '</button>').join('') +
              '</div></div>' +
            toggleRow('reduceMotion', '减少动态效果', '关闭界面过渡与动画，适合低性能设备或晕动敏感；保存后重新打开网页生效。', shownReduce, '重开网页生效') +
            '<div class="set-row"><div class="set-main"><b>题目字号</b><small>答题页题干的显示大小</small></div>' +
              '<div class="seg" role="group" aria-label="题目字号">' +
                [[0.9, '小'], [1, '标准'], [1.15, '大'], [1.3, '特大']].map(([v, l]) => '<button type="button" class="' + (Number(settings.fontScale) === v ? 'on' : '') + '" aria-pressed="' + (Number(settings.fontScale) === v ? 'true' : 'false') + '" data-font-scale="' + v + '">' + l + '</button>').join('') +
              '</div></div>' +
          '</div>' +
        '</section>' +

        '<section class="panel set-section">' +
          '<div class="panel-head"><div><h2>训练与计划</h2><span class="hint">即时生效，进行中的练习也会同步</span></div></div>' +
          '<div class="panel-body">' +
            '<div class="set-row"><div class="set-main"><b>每日目标题量</b><small>用于工作台今日进度、热力图和复习计划</small></div>' +
              '<select class="input set-select" data-setting-select="dailyGoal" aria-label="每日目标题量">' +
                [5, 10, 15, 20, 30, 40, 60].map((n) => '<option value="' + n + '"' + (Number(settings.dailyGoal) === n ? ' selected' : '') + '>' + n + ' 题 / 天</option>').join('') +
              '</select></div>' +
            '<div class="set-row"><div class="set-main"><b>单次练习题量</b><small>板块练习默认抽取的数量，可选「全部」</small></div>' +
              '<select class="input set-select" data-setting-select="sessionSize" aria-label="单次练习题量">' +
                [10, 20, 30, 50, 0].map((n) => '<option value="' + n + '"' + (Number(settings.sessionSize) === n ? ' selected' : '') + '>' + (n ? n + ' 题' : '全部') + '</option>').join('') +
              '</select></div>' +
            toggleRow('shuffle', '随机打乱题目顺序', '关闭时按板块原有顺序出题（最近收录在前）。', settings.shuffle) +
            toggleRow('showTimer', '显示练习计时器', '做题时在右上角显示本场用时。', settings.showTimer) +
            toggleRow('autoNext', '答对后自动进入下一题', '仅对自动判定为正确的题生效，答错或待自评时停留查看解析。', settings.autoNext) +
            toggleRow('keyboard', '启用键盘快捷键', '← → 切题，Enter 提交，M 标记，S 草稿板，C 计算器，Esc 关闭浮层。', settings.keyboard) +
          '</div>' +
        '</section>' +

        '<section class="panel set-section span2">' +
          '<div class="panel-head"><div><h2>数据与备份</h2><span class="hint">只保存在本机 · 不含账号与云同步</span></div></div>' +
          '<div class="panel-body">' +
            '<div class="data-stats">' +
              '<div class="ds-item"><span>错题卡</span><b>' + (data.cards ? data.cards.length : 0) + '</b><small>' + (data.docs ? data.docs.length : 0) + ' 个文档</small></div>' +
              '<div class="ds-item"><span>已产生进度</span><b>' + progCards + '</b><small>张卡片</small></div>' +
              '<div class="ds-item"><span>历史场次</span><b>' + history.length + '</b><small>条记录</small></div>' +
              '<div class="ds-item"><span>练习数据体积</span><b>' + (lsUsage > 1024 ? (lsUsage / 1024).toFixed(1) + ' KB' : lsUsage + ' B') + '</b><small>localStorage</small></div>' +
              '<div class="ds-item"><span>断点练习</span><b>' + (active ? active.questionIds.length : 0) + '</b><small>' + (active ? '道待继续' : '没有断点') + '</small></div>' +
            '</div>' +
            '<div class="data-actions">' +
              '<button class="btn primary" type="button" data-export-studio>' + icon('download', 'sm') + '<span>导出 Studio 备份</span></button>' +
              '<label class="btn" for="importStudioFile">' + icon('upload', 'sm') + '<span>导入 Studio 备份</span>' +
                '<input id="importStudioFile" type="file" accept="application/json,.json" hidden></label>' +
              '<button class="btn" type="button" data-reset-session' + (active ? '' : ' disabled') + '>' + icon('refresh', 'sm') + '<span>清除断点练习</span></button>' +
              '<button class="btn danger" type="button" data-clear-history>' + icon('trash', 'sm') + '<span>清空练习记录</span></button>' +
              '<button class="btn danger" type="button" data-reset-progress>' + icon('trash', 'sm') + '<span>重置全部复习进度</span></button>' +
            '</div>' +
            '<div class="banner info" style="margin-top:14px">' + icon('info') +
              '<div>这里的进度和备份只包含练习记录、设置与历史，不会改动错题本里的题目和图片；要备份错题本体，请在「错题本」里导出完整备份。</div></div>' +
          '</div>' +
        '</section>' +

        '<section class="panel set-section">' +
          '<div class="panel-head"><div><h2>快捷键</h2><span class="hint">答题页生效</span></div></div>' +
          '<div class="panel-body shortcut-list">' +
            '<div><kbd>←</kbd><kbd>→</kbd><span>上一题 / 下一题</span></div>' +
            '<div><kbd>Enter</kbd><span>提交答案 / 进入下一题</span></div>' +
            '<div><kbd>1</kbd>–<kbd>8</kbd> 或 <kbd>A</kbd>–<kbd>H</kbd><span>选择选项</span></div>' +
            '<div><kbd>M</kbd><span>标记 / 取消标记本题</span></div>' +
            '<div><kbd>S</kbd><span>打开草稿板（Esc 关闭）</span></div>' +
            '<div><kbd>C</kbd><span>打开计算器（Enter 或 = 结算，C 清空）</span></div>' +
            '<div><kbd>Esc</kbd><span>关闭当前浮层</span></div>' +
          '</div>' +
        '</section>' +

        '<section class="panel set-section">' +
          '<div class="panel-head"><div><h2>关于三把刷</h2><span class="hint">本机离线可用</span></div></div>' +
          '<div class="panel-body about-box">' +
            '<div class="about-brand"><span class="st-brand-mark">刷</span><div><b>三把刷</b><small>错题 · 刷题 · 测试 · XiaoLi Studio</small></div></div>' +
            '<p class="small muted">错题本、错题训练、专项训练、SAT 数学题库、错题分析、复习计划与资料库都在同一套界面里。错题录入与编辑在「错题本」，原有题目、图片和回收站都会保留。</p>' +
            '<div class="about-meta"><span>版本 <b class="mono">' + escapeHtml(version) + '</b></span><span>存储 <b>IndexedDB（只读）+ localStorage</b></span></div>' +
            '<div class="row wrap" style="margin-top:12px">' +
              '<a class="btn sm" href="#/notebook">打开错题本 ' + icon('edit', 'sm') + '</a>' +
              '<a class="btn sm" href="#/sat">SAT 数学</a>' +
              '<a class="btn sm" href="#/drill">训练中心</a>' +
              '<a class="btn sm" href="#/plan">复习计划</a>' +
            '</div>' +
          '</div>' +
        '</section>' +
      '</div>' +
    '</section>';

  const rerender = () => renderSettings(root, ctx);
  const restartBtn = root.querySelector('[data-restart-page]');
  if (restartBtn) restartBtn.addEventListener('click', () => ctx.restartPage());
  root.querySelectorAll('[data-theme-set]').forEach((b) => b.addEventListener('click', () => {
    // 整体界面设置：只排队保存，重开网页后才应用，当前页面不整页重绘
    ctx.queueUI({ theme: b.getAttribute('data-theme-set') });
    rerender();
    localizeNow();
  }));
  root.querySelectorAll('[data-lang-set]').forEach((b) => b.addEventListener('click', () => {
    ctx.queueUI({ lang: b.getAttribute('data-lang-set') });
    rerender();
    localizeNow();
  }));
  root.querySelectorAll('[data-font-scale]').forEach((b) => b.addEventListener('click', () => {
    ctx.applySettings({ fontScale: Number(b.getAttribute('data-font-scale')) });
    rerender();
  }));
  root.querySelectorAll('[data-toggle]').forEach((b) => b.addEventListener('click', () => {
    const key = b.getAttribute('data-toggle');
    if (key === 'reduceMotion') {
      ctx.queueUI({ reduceMotion: !shownReduce });
      rerender();
      localizeNow();
      return;
    }
    const patch = {};
    patch[key] = !ctx.settings[key];
    ctx.applySettings(patch);
    rerender();
  }));
  root.querySelectorAll('[data-setting-select]').forEach((sel) => sel.addEventListener('change', () => {
    const key = sel.getAttribute('data-setting-select');
    const patch = {};
    patch[key] = Number(sel.value);
    ctx.applySettings(patch);
    toast(key === 'dailyGoal' ? '每日目标已设为 ' + sel.value + ' 题' : '单次题量已更新');
  }));
  const exp = root.querySelector('[data-export-studio]');
  if (exp) exp.addEventListener('click', () => {
    const rec = studioExport();
    downloadText('cuoti-studio-backup-' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify(rec, null, 2), 'application/json');
    toast('Studio 备份已导出');
  });
  const imp = root.querySelector('#importStudioFile');
  if (imp) imp.addEventListener('change', () => {
    const f = imp.files && imp.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const obj = JSON.parse(String(reader.result || ''));
        if (!isStudioBackup(obj)) throw new Error('bad');
        const ok = await confirmDialog({ title: '导入 Studio 备份？', message: '导入会覆盖当前的练习进度、历史记录与设置，并清除当前未完成的断点练习；不会改动错题本里的题目。', confirmText: '导入并覆盖' });
        if (!ok) { imp.value = ''; return; }
        ctx.importStudio(obj);
        toast('备份已导入');
      } catch (e) {
        toast(e && e.message === 'storage-full'
          ? '导入失败：本机存储空间不足，原有数据未改动'
          : '导入失败：这不是有效的 Studio 备份文件');
      }
      imp.value = '';
    };
    reader.onerror = () => {
      toast('导入失败：无法读取这个文件，请重试');
      imp.value = '';
    };
    reader.readAsText(f);
  });
  const clearSess = root.querySelector('[data-reset-session]');
  if (clearSess) clearSess.addEventListener('click', async () => {
    const ok = await confirmDialog({ title: '清除断点练习？', message: '未提交的这次练习会被丢弃，已经完成的练习记录不受影响。', confirmText: '清除断点', danger: true });
    if (ok) { ctx.dropActiveSession(); rerender(); toast('断点练习已清除'); }
  });
  const clearHist = root.querySelector('[data-clear-history]');
  if (clearHist) clearHist.addEventListener('click', async () => {
    const ok = await confirmDialog({ title: '清空练习记录？', message: '会删除全部历史练习记录与上一场结果，但保留每道题的掌握进度。', confirmText: '清空记录', danger: true });
    if (ok && ctx.clearHistory()) { rerender(); toast('练习记录已清空'); }
  });
  const reset = root.querySelector('[data-reset-progress]');
  if (reset) reset.addEventListener('click', async () => {
    const ok = await confirmDialog({ title: '重置全部复习进度？', message: '会清空所有题目的掌握状态、复习间隔、历史记录和断点练习，错题本里的题目本身不受影响。此操作不可恢复。', confirmText: '确认重置', danger: true });
    if (ok && ctx.resetProgress()) { rerender(); toast('复习进度已全部重置'); }
  });
}