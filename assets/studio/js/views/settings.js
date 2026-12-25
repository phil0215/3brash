// 三把刷 · 学习设置（底部滑入的居中设置窗口）
import { escapeHtml, studioExport, isStudioBackup, DEFAULT_SETTINGS, DEFAULT_SHORTCUTS, SHORTCUT_IDS, sanitizeShortcuts, normalizeShortcutKey, shortcutKeyLabel } from '../store.js';
import { icon } from '../icons.js';
import { confirmDialog, downloadText, toast } from '../ui.js';
import { getLang, setLang, translateTree } from '../i18n.js';

const CATS = [
  { id: 'appearance', label: '外观与显示', icon: 'sun' },
  { id: 'practice', label: '训练与答题', icon: 'play' },
  { id: 'overview', label: '首页与统计', icon: 'chart' },
  { id: 'data', label: '数据与备份', icon: 'download' },
  { id: 'shortcuts', label: '快捷键', icon: 'keyboard' },
  { id: 'about', label: '关于三把刷', icon: 'info' }
];

const SHORTCUT_ACTIONS = [
  { id: 'prev', label: '上一题' },
  { id: 'next', label: '下一题' },
  { id: 'submit', label: '提交答案 / 下一题' },
  { id: 'mark', label: '标记 / 取消标记本题' },
  { id: 'scratch', label: '打开草稿板' },
  { id: 'calc', label: '打开计算器' }
];

let sheetLayer = null;
let sheetCtx = null;
let recordingShortcut = null;
let activeCat = 'appearance';
let returnFocus = null;
let closeTimer = null;
let paneAnimTimer = 0;
let keyHandler = null;
let scrollLock = null;
let closing = false;
let dirty = false;
let deepLinkOpen = false;

function reducedMotion() {
  return !!(document.body && document.body.classList.contains('reduce-motion'));
}

function lockPageScroll() {
  if (scrollLock) return;
  const gap = Math.max(0, window.innerWidth - document.documentElement.clientWidth);
  scrollLock = { overflow: document.body.style.overflow, paddingRight: document.body.style.paddingRight };
  document.body.style.overflow = 'hidden';
  if (gap > 0) {
    const cur = parseFloat(window.getComputedStyle(document.body).paddingRight) || 0;
    document.body.style.paddingRight = (cur + gap) + 'px';
  }
}

function unlockPageScroll() {
  if (!scrollLock) return;
  document.body.style.overflow = scrollLock.overflow;
  document.body.style.paddingRight = scrollLock.paddingRight;
  scrollLock = null;
}

function rowHtml(title, desc, control, cls) {
  return '<div class="set-row' + (cls ? ' ' + cls : '') + '"><div class="set-main"><b>' + title + '</b>' + (desc ? '<small>' + desc + '</small>' : '') + '</div>' + control + '</div>';
}

function toggleRow(key, title, desc, on) {
  return '<div class="set-row">' +
    '<div class="set-main"><b>' + title + '</b>' + (desc ? '<small>' + desc + '</small>' : '') + '</div>' +
    '<button class="switch' + (on ? ' on' : '') + '" type="button" role="switch" aria-checked="' + (on ? 'true' : 'false') + '" aria-label="' + title + '" data-toggle="' + key + '" data-focus-key="tog:' + key + '"><i></i></button></div>';
}

function choiceSeg(attr, choiceKey, items, current, focusPrefix, ariaLabel, disabled) {
  return '<div class="seg" role="group" aria-label="' + ariaLabel + '">' +
    items.map(([v, label]) => {
      const on = String(current) === String(v);
      const bind = choiceKey
        ? 'data-choice-key="' + choiceKey + '" data-choice-value="' + v + '"'
        : attr + '="' + v + '"';
      return '<button type="button" class="' + (on ? 'on' : '') + '" aria-pressed="' + (on ? 'true' : 'false') + '" ' +
        (disabled ? 'aria-disabled="true" ' : '') + bind + ' data-focus-key="' + focusPrefix + ':' + v + '">' + label + '</button>';
    }).join('') + '</div>';
}

function selectRow(key, title, ariaLabel, options, current, desc) {
  return '<div class="set-row"><div class="set-main"><b>' + title + '</b>' + (desc ? '<small>' + desc + '</small>' : '') + '</div>' +
    '<select class="input set-select" data-setting-select="' + key + '" aria-label="' + ariaLabel + '" data-focus-key="sel:' + key + '">' +
      options.map(([n, label]) => '<option value="' + n + '"' + (Number(current) === Number(n) ? ' selected' : '') + '>' + label + '</option>').join('') +
    '</select></div>';
}

function appearancePane(ctx) {
  const settings = ctx.settings;
  const sidebarMode = typeof ctx.getSidebarMode === 'function' ? ctx.getSidebarMode() : 'expanded';
  return '<div class="st-set-pane" role="tabpanel" id="st-set-panel-appearance" aria-labelledby="st-set-tab-appearance">' +
    '<h3 class="st-set-pane-title">外观与显示</h3>' +
    rowHtml('主题', '',
      choiceSeg('data-theme-set', '', [['light', '浅色'], ['dark', '深色'], ['system', '跟随系统']], settings.theme, 'theme', '主题')) +
    rowHtml('语言', '',
      choiceSeg('data-lang-set', '', [['zh', '简体中文'], ['en', 'English']], getLang(), 'lang', '界面语言')) +
    toggleRow('reduceMotion', '减少动态效果', '', settings.reduceMotion === true) +
    rowHtml('题目字号', '',
      choiceSeg('data-font-scale', '', [[0.9, '小'], [1, '标准'], [1.15, '大'], [1.3, '特大']], Number(settings.fontScale), 'font', '题目字号')) +
    rowHtml('侧栏显示', '',
      choiceSeg('data-sidebar-mode', '', [['expanded', '展开'], ['mini', '仅图标'], ['hidden', '隐藏']], sidebarMode, 'side', '侧栏显示'), 'set-row-side-mode') +
    toggleRow('showNavBadge', '侧栏待复习角标', '', settings.showNavBadge !== false) +
  '</div>';
}

function practicePane(ctx) {
  const settings = ctx.settings;
  const autoNextOn = settings.autoNext === true;
  return '<div class="st-set-pane" role="tabpanel" id="st-set-panel-practice" aria-labelledby="st-set-tab-practice">' +
    '<h3 class="st-set-pane-title">训练与答题</h3>' +
    selectRow('dailyGoal', '每日目标', '每日目标', [5, 10, 15, 20, 30, 40, 60].map((n) => [n, n + ' 题 / 天']), settings.dailyGoal) +
    selectRow('sessionSize', '单次题量', '单次题量', [10, 20, 30, 50, 0].map((n) => [n, n ? n + ' 题' : '全部']), settings.sessionSize, '仅错题训练生效') +
    toggleRow('shuffle', '打乱题目顺序', '阅读、SAT 专项与错题回顾；试卷保持原序', settings.shuffle === true) +
    toggleRow('showTimer', '显示计时器', '', settings.showTimer !== false) +
    toggleRow('autoNext', '答对自动下一题', '仅自动判对的题', autoNextOn) +
    rowHtml('自动切题等待', '开启自动下一题时生效',
      choiceSeg('', 'autoNextDelay', [[300, '0.3 秒'], [500, '0.5 秒'], [1000, '1 秒']], Number(settings.autoNextDelay) || 500, 'delay', '自动切题等待', !autoNextOn),
      autoNextOn ? '' : 'set-row-dependent-off') +
    toggleRow('keyboard', '键盘快捷键', '', settings.keyboard !== false) +
  '</div>';
}

function overviewPane(ctx) {
  const settings = ctx.settings;
  return '<div class="st-set-pane" role="tabpanel" id="st-set-panel-overview" aria-labelledby="st-set-tab-overview">' +
    '<h3 class="st-set-pane-title">首页与统计</h3>' +
    toggleRow('showHomeStreak', '首页显示连续打卡', '', settings.showHomeStreak !== false) +
    toggleRow('showLastResult', '显示上一场成绩', '训练页顶部', settings.showLastResult !== false) +
    rowHtml('错题分析时间范围', '',
      choiceSeg('', 'analyticsRange', [[7, '近 7 天'], [30, '近 30 天'], [90, '近 90 天']], Number(settings.analyticsRange) || 30, 'range', '错题分析时间范围')) +
  '</div>';
}

function dataPane(ctx) {
  const { data, progress, history } = ctx;
  const active = ctx.peekSession();
  const progCards = Object.keys(progress.cards || {}).length;
  const bytesOf = (key) => { try { return (localStorage.getItem(key) || '').length; } catch (e) { return 0; } };
  const lsUsage = ['cuoti:studio:progress:v1', 'cuoti:studio:history:v1', 'cuoti:studio:settings:v1', 'cuoti:studio:session:v1', 'cuoti:studio:result:v1'].reduce((a, k) => a + bytesOf(k), 0);
  return '<div class="st-set-pane" role="tabpanel" id="st-set-panel-data" aria-labelledby="st-set-tab-data">' +
    '<h3 class="st-set-pane-title">数据与备份</h3>' +
    '<div class="data-stats">' +
      '<div class="ds-item"><span>错题卡</span><b>' + (data.cards ? data.cards.length : 0) + '</b><small>' + (data.docs ? data.docs.length : 0) + ' 个文档</small></div>' +
      '<div class="ds-item"><span>已产生进度</span><b>' + progCards + '</b><small>张卡片</small></div>' +
      '<div class="ds-item"><span>历史场次</span><b>' + history.length + '</b><small>条记录</small></div>' +
      '<div class="ds-item"><span>练习数据体积</span><b>' + (lsUsage > 1024 ? (lsUsage / 1024).toFixed(1) + ' KB' : lsUsage + ' B') + '</b><small>localStorage</small></div>' +
      '<div class="ds-item"><span>断点练习</span><b>' + (active ? active.questionIds.length : 0) + '</b><small>' + (active ? '道待继续' : '没有断点') + '</small></div>' +
    '</div>' +
    '<div class="data-actions">' +
      '<button class="btn primary" type="button" data-export-studio data-focus-key="act:export">' + icon('download', 'sm') + '<span>导出 Studio 备份</span></button>' +
      '<label class="btn" for="importStudioFile">' + icon('upload', 'sm') + '<span>导入 Studio 备份</span>' +
        '<input id="importStudioFile" type="file" accept="application/json,.json" hidden></label>' +
      '<button class="btn" type="button" data-reset-session data-focus-key="act:session"' + (active ? '' : ' disabled') + '>' + icon('refresh', 'sm') + '<span>清除断点练习</span></button>' +
      '<button class="btn danger" type="button" data-clear-history data-focus-key="act:history">' + icon('trash', 'sm') + '<span>清空练习记录</span></button>' +
      '<button class="btn danger" type="button" data-reset-progress data-focus-key="act:progress">' + icon('trash', 'sm') + '<span>重置全部复习进度</span></button>' +
      '<button class="btn" type="button" data-restore-defaults data-focus-key="act:defaults">' + icon('refresh', 'sm') + '<span>恢复默认设置</span></button>' +
    '</div>' +
    '<div class="banner info set-data-note">' + icon('info') +
      '<div>备份不含错题本题目与图片。</div></div>' +
  '</div>';
}

function shortcutLabelOf(id) {
  const row = SHORTCUT_ACTIONS.find((a) => a.id === id);
  return row ? row.label : '';
}

function shortcutRowHtml(action, shortcuts) {
  const cur = shortcuts[action.id] || DEFAULT_SHORTCUTS[action.id];
  const isDefault = cur === DEFAULT_SHORTCUTS[action.id];
  const isRec = recordingShortcut === action.id;
  const aria = isRec ? '按下新按键，Esc 取消' : '修改快捷键';
  return '<div class="sc-row">' +
    '<span class="sc-name">' + action.label + '</span>' +
    '<div class="sc-ctrl">' +
      '<button class="sc-key-btn' + (isRec ? ' is-recording' : '') + '" type="button" data-shortcut-edit="' + action.id + '" data-focus-key="sc:' + action.id + '" aria-label="' + aria + '" title="' + aria + '" aria-pressed="' + (isRec ? 'true' : 'false') + '">' +
        (isRec ? '<span class="sc-rec-label">按下新键…</span>' : '<kbd>' + escapeHtml(shortcutKeyLabel(cur)) + '</kbd>') +
      '</button>' +
      '<button class="icon-btn sc-reset-btn" type="button" data-shortcut-reset="' + action.id + '" data-focus-key="sc-reset:' + action.id + '" aria-label="恢复默认快捷键" title="恢复默认快捷键"' + (isDefault || isRec ? ' disabled' : '') + '>' + icon('refresh', 'sm') + '</button>' +
    '</div></div>';
}

function shortcutsPane(ctx) {
  const shortcuts = sanitizeShortcuts(ctx && ctx.settings && ctx.settings.shortcuts);
  const allDefault = SHORTCUT_IDS.every((id) => shortcuts[id] === DEFAULT_SHORTCUTS[id]);
  const rows = SHORTCUT_ACTIONS.map((a) => shortcutRowHtml(a, shortcuts)).join('');
  return '<div class="st-set-pane" role="tabpanel" id="st-set-panel-shortcuts" aria-labelledby="st-set-tab-shortcuts">' +
    '<h3 class="st-set-pane-title">快捷键</h3>' +
    '<div class="sc-editor">' +
      '<div class="sc-head">' +
        '<span class="small muted">' + (recordingShortcut ? '按 Esc 取消' : '点击按键修改') + '</span>' +
        '<button class="btn sm" type="button" data-shortcut-reset-all data-focus-key="sc:reset-all"' + (allDefault || recordingShortcut ? ' disabled' : '') + '>全部恢复默认</button>' +
      '</div>' +
      '<div class="sc-list">' + rows + '</div>' +
      '<div class="shortcut-list sc-fixed">' +
        '<div><kbd>1</kbd>–<kbd>8</kbd> 或 <kbd>A</kbd>–<kbd>H</kbd><span>选择选项</span></div>' +
        '<div><kbd>Esc</kbd><span>关闭当前浮层</span></div>' +
      '</div>' +
    '</div>' +
  '</div>';
}

function aboutPane(ctx) {
  const version = ctx.version || '—';
  return '<div class="st-set-pane" role="tabpanel" id="st-set-panel-about" aria-labelledby="st-set-tab-about">' +
    '<h3 class="st-set-pane-title">关于三把刷</h3>' +
    '<div class="about-box">' +
      '<div class="about-brand"><span class="st-brand-mark">刷</span><div><b>三把刷</b><small>错题 · 刷题 · 测试 · XiaoLi Studio</small></div></div>' +
      '<div class="about-meta"><span>版本 <b class="mono">' + escapeHtml(version) + '</b></span><span>存储 <b>IndexedDB（只读）+ localStorage</b></span></div>' +
      '<div class="row wrap set-about-links">' +
        '<a class="btn sm" href="#/notebook">打开错题本 ' + icon('edit', 'sm') + '</a>' +
        '<a class="btn sm" href="#/sat">SAT 数学</a>' +
        '<a class="btn sm" href="#/drill">训练中心</a>' +
        '<a class="btn sm" href="#/plan">复习计划</a>' +
      '</div>' +
    '</div>' +
  '</div>';
}

// 手机端设置分类条是横向滚动：让当前激活的分类标签始终完整露出来。
// scrollIntoView 在横向滚动容器里实测不会带动外层 nav 滚动，这里按几何位置直接算目标 scrollLeft。
function revealNavTab(nav, tab) {
  if (!nav || !tab) return;
  const max = nav.scrollWidth - nav.clientWidth;
  if (max <= 2) return;
  const nr = nav.getBoundingClientRect();
  const tr = tab.getBoundingClientRect();
  if (!nr.width || !tr.width) return;
  const pad = 10;
  if (tr.left >= nr.left + pad && tr.right <= nr.right - pad) return;
  const target = Math.max(0, Math.min(max, nav.scrollLeft + (tr.left - nr.left) - (nr.width - tr.width) / 2));
  if (Math.abs(target - nav.scrollLeft) < 1) return;
  try { nav.scrollTo({ left: target, behavior: reducedMotion() ? 'auto' : 'smooth' }); }
  catch (e) { nav.scrollLeft = target; }
}

function renderSheet(opts) {
  if (!sheetLayer || !sheetCtx) return;
  const o = opts || {};
  const layer = sheetLayer;
  const ctx = sheetCtx;
  const prevFocus = document.activeElement && layer.contains(document.activeElement) ? document.activeElement.getAttribute('data-focus-key') : null;
  const contentEl0 = layer.querySelector('[data-set-content]');
  const prevScroll = contentEl0 ? contentEl0.scrollTop : 0;
  const navEl = layer.querySelector('[data-set-nav]');
  // 重绘分类条会重置 scrollLeft：保留原位，避免在「快捷键/关于」改一个开关就被弹回最左边
  const prevNavScroll = navEl ? navEl.scrollLeft : 0;
  const navHtml = CATS.map((c) =>
    '<button type="button" class="st-set-tab" role="tab" id="st-set-tab-' + c.id + '" aria-selected="' + (activeCat === c.id ? 'true' : 'false') + '" aria-controls="st-set-panel-' + c.id + '" tabindex="' + (activeCat === c.id ? '0' : '-1') + '" data-set-cat="' + c.id + '" data-focus-key="tab:' + c.id + '">' +
      icon(c.icon) + '<span>' + c.label + '</span></button>').join('');
  const paneHtml =
    activeCat === 'appearance' ? appearancePane(ctx) :
    activeCat === 'practice' ? practicePane(ctx) :
    activeCat === 'overview' ? overviewPane(ctx) :
    activeCat === 'data' ? dataPane(ctx) :
    activeCat === 'shortcuts' ? shortcutsPane(ctx) :
    aboutPane(ctx);
  if (navEl) {
    navEl.innerHTML = navHtml;
    navEl.scrollLeft = prevNavScroll;
  }
  const contentEl = layer.querySelector('[data-set-content]');
  contentEl.innerHTML = paneHtml;
  contentEl.scrollTop = o.resetScroll ? 0 : prevScroll;
  if (o.animate) {
    contentEl.classList.add('pane-in');
    clearTimeout(paneAnimTimer);
    // 动画 260ms + 各级错峰延迟 64ms；等整段收尾后再移除，避免切页太快把动效拦腰截断
    paneAnimTimer = setTimeout(() => {
      if (contentEl) contentEl.classList.remove('pane-in');
      paneAnimTimer = 0;
    }, 360);
  }
  const focusKey = o.focusKey !== undefined ? o.focusKey : prevFocus;
  if (focusKey) {
    const target = Array.from(layer.querySelectorAll('[data-focus-key]')).find((el) => el.getAttribute('data-focus-key') === focusKey);
    // 搜索或跳转目标可能被禁用/已移出当前面板：焦点回退到当前分类标签，避免掉到 body 丢失键盘位置
    const focusTarget = target && !target.disabled ? target : layer.querySelector('.st-set-tab[aria-selected="true"]');
    if (focusTarget) {
      try { focusTarget.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
      const isNavTab = !!focusTarget.getAttribute('data-set-cat');
      if (o.scrollToFocus && focusTarget === target && !isNavTab) {
        try { focusTarget.scrollIntoView({ block: 'center', inline: 'nearest' }); } catch (e) { /* ignore */ }
      }
    }
  }
  // 当前激活分类始终滚进可视区：搜索直达「关于/快捷键」、点分类、重绘后都不会藏在屏幕外
  revealNavTab(navEl, layer.querySelector('.st-set-tab[aria-selected="true"]'));
  if (getLang() === 'en') translateTree(layer);
}

// 供跨标签页设置/语言同步后刷新当前已打开的设置窗口（控件高亮与文案跟随最新状态）
// 外部变更同样标记 dirty：关闭设置窗时让底层页面按最新设置重绘
export function refreshSettingsSheet() {
  if (!sheetLayer || closing) return;
  dirty = true;
  renderSheet({ keepScroll: true, focusKey: 'tab:' + activeCat });
}

function applyPatch(patch, focusKey) {
  if (!sheetCtx) return;
  dirty = true;
  sheetCtx.applySettings(patch);
  renderSheet({ keepScroll: true, focusKey });
}

async function onImportFile(input) {
  const ctx = sheetCtx;
  const f = input.files && input.files[0];
  if (!f || !ctx) return;
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const obj = JSON.parse(String(reader.result || ''));
      if (!isStudioBackup(obj)) throw new Error('bad');
      const ok = await confirmDialog({ title: '导入 Studio 备份？', message: '导入会覆盖当前的练习进度、历史记录与设置，并清除当前未完成的断点练习；不会改动错题本里的题目。', confirmText: '导入并覆盖' });
      if (!ok) { input.value = ''; return; }
      ctx.importStudio(obj);
      toast('备份已导入');
      dirty = false;
      renderSheet({ keepScroll: true, focusKey: 'act:export' });
    } catch (e) {
      toast(e && e.message === 'storage-full'
        ? '导入失败：本机存储空间不足，原有数据未改动'
        : '导入失败：这不是有效的 Studio 备份文件');
    }
    input.value = '';
  };
  reader.onerror = () => {
    toast('导入失败：无法读取这个文件，请重试');
    input.value = '';
  };
  reader.readAsText(f);
}

function activateCat(id, opts) {
  if (!id || !CATS.some((c) => c.id === id)) return;
  const o = opts || {};
  if (id === activeCat) {
    if (o.focus && sheetLayer) {
      const btn = sheetLayer.querySelector('[data-set-cat="' + id + '"]');
      if (btn) { try { btn.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    }
    return;
  }
  recordingShortcut = null;
  activeCat = id;
  renderSheet({ resetScroll: o.resetScroll !== false, focusKey: 'tab:' + id, animate: o.animate !== false });
}

function onLayerClick(e) {
  const t = e.target;
  if (!t || !t.closest) return;
  const ctx = sheetCtx;
  if (!ctx || closing) return;
  if (t.closest('[data-set-close]')) { closeSettingsSheet(ctx); return; }
  const item = t.closest('a[href^="#/"]');
  if (item) {
    e.preventDefault();
    const href = item.getAttribute('href');
    closeSettingsSheet(ctx, { after: () => { window.location.hash = href; } });
    return;
  }
  const tab = t.closest('[data-set-cat]');
  if (tab) {
    const id = tab.getAttribute('data-set-cat');
    activateCat(id, { resetScroll: true, animate: true });
    return;
  }
  const scEdit = t.closest('[data-shortcut-edit]');
  if (scEdit) {
    const id = scEdit.getAttribute('data-shortcut-edit');
    if (SHORTCUT_IDS.indexOf(id) >= 0) {
      recordingShortcut = recordingShortcut === id ? null : id;
      renderSheet({ keepScroll: true, focusKey: 'sc:' + id });
    }
    return;
  }
  const scResetAll = t.closest('[data-shortcut-reset-all]');
  if (scResetAll) {
    if (scResetAll.disabled) return;
    recordingShortcut = null;
    applyPatch({ shortcuts: Object.assign({}, DEFAULT_SHORTCUTS) }, 'sc:prev');
    toast('快捷键已恢复默认');
    return;
  }
  const scReset = t.closest('[data-shortcut-reset]');
  if (scReset) {
    if (scReset.disabled) return;
    const id = scReset.getAttribute('data-shortcut-reset');
    const shortcuts = sanitizeShortcuts(ctx.settings && ctx.settings.shortcuts);
    const def = DEFAULT_SHORTCUTS[id];
    if (!def || shortcuts[id] === def) return;
    recordingShortcut = null;
    const used = SHORTCUT_IDS.find((k) => k !== id && shortcuts[k] === def);
    if (used) {
      toast('该按键已被「' + shortcutLabelOf(used) + '」占用');
      return;
    }
    applyPatch({ shortcuts: Object.assign({}, shortcuts, { [id]: def }) }, 'sc:' + id);
    toast('快捷键已更新');
    return;
  }
  // 点击设置窗里的其他控件时退出按键录制，避免录制态残留
  if (recordingShortcut) {
    recordingShortcut = null;
    renderSheet({ keepScroll: true });
  }
  const themeBtn = t.closest('[data-theme-set]');
  if (themeBtn) {
    const v = themeBtn.getAttribute('data-theme-set');
    if (v !== ctx.settings.theme) applyPatch({ theme: v }, 'theme:' + v);
    return;
  }
  const langBtn = t.closest('[data-lang-set]');
  if (langBtn) {
    const v = langBtn.getAttribute('data-lang-set');
    if (v === getLang()) return;
    dirty = true;
    setLang(v);
    renderSheet({ keepScroll: true, focusKey: 'lang:' + v });
    return;
  }
  const fontBtn = t.closest('[data-font-scale]');
  if (fontBtn) {
    const v = Number(fontBtn.getAttribute('data-font-scale'));
    applyPatch({ fontScale: v }, 'font:' + v);
    return;
  }
  const sideBtn = t.closest('[data-sidebar-mode]');
  if (sideBtn) {
    const v = sideBtn.getAttribute('data-sidebar-mode');
    if (typeof ctx.setSidebarMode === 'function') ctx.setSidebarMode(v);
    renderSheet({ keepScroll: true, focusKey: 'side:' + v });
    return;
  }
  const choice = t.closest('[data-choice-key]');
  if (choice) {
    const key = choice.getAttribute('data-choice-key');
    const raw = choice.getAttribute('data-choice-value');
    const v = key === 'autoNextDelay' || key === 'analyticsRange' ? Number(raw) : raw;
    if (key === 'autoNextDelay') {
      if (!ctx.settings || ctx.settings.autoNext !== true) {
        toast('先开启「答对自动下一题」');
        return;
      }
      applyPatch({ autoNextDelay: v }, 'delay:' + raw);
    }
    else if (key === 'analyticsRange') applyPatch({ analyticsRange: v }, 'range:' + raw);
    return;
  }
  const tog = t.closest('[data-toggle]');
  if (tog) {
    const key = tog.getAttribute('data-toggle');
    const patch = {};
    patch[key] = !(ctx.settings[key] === true);
    applyPatch(patch, 'tog:' + key);
    return;
  }
  if (t.closest('[data-export-studio]')) {
    const rec = studioExport();
    downloadText('cuoti-studio-backup-' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify(rec, null, 2), 'application/json');
    toast('Studio 备份已导出');
    return;
  }
  const clearSess = t.closest('[data-reset-session]');
  if (clearSess) {
    confirmDialog({ title: '清除断点练习？', message: '未提交的这次练习会被丢弃，已经完成的练习记录不受影响。', confirmText: '清除断点', danger: true }).then((ok) => {
      if (!ok || !sheetCtx) return;
      sheetCtx.dropActiveSession();
      dirty = true;
      renderSheet({ keepScroll: true, focusKey: 'act:session' });
      toast('断点练习已清除');
    });
    return;
  }
  const clearHist = t.closest('[data-clear-history]');
  if (clearHist) {
    confirmDialog({ title: '清空练习记录？', message: '会删除全部历史练习记录与上一场结果，但保留每道题的掌握进度。', confirmText: '清空记录', danger: true }).then((ok) => {
      if (!ok || !sheetCtx) return;
      if (sheetCtx.clearHistory()) {
        dirty = true;
        renderSheet({ keepScroll: true, focusKey: 'act:history' });
        toast('练习记录已清空');
      }
    });
    return;
  }
  const resetProg = t.closest('[data-reset-progress]');
  if (resetProg) {
    confirmDialog({ title: '重置全部复习进度？', message: '会清空所有题目的掌握状态、复习间隔、历史记录和断点练习，错题本里的题目本身不受影响。此操作不可恢复。', confirmText: '确认重置', danger: true }).then((ok) => {
      if (!ok || !sheetCtx) return;
      if (sheetCtx.resetProgress()) {
        dirty = true;
        renderSheet({ keepScroll: true, focusKey: 'act:progress' });
        toast('复习进度已全部重置');
      }
    });
    return;
  }
  const restore = t.closest('[data-restore-defaults]');
  if (restore) {
    confirmDialog({ title: '恢复默认设置？', message: '会把外观、快捷键、训练与统计偏好恢复为默认值，不会删除错题和练习记录。', confirmText: '恢复默认' }).then((ok) => {
      if (!ok || !sheetCtx) return;
      const c = sheetCtx;
      recordingShortcut = null;
      applyPatch({
        dailyGoal: DEFAULT_SETTINGS.dailyGoal,
        sessionSize: DEFAULT_SETTINGS.sessionSize,
        shuffle: DEFAULT_SETTINGS.shuffle,
        showTimer: DEFAULT_SETTINGS.showTimer,
        autoNext: DEFAULT_SETTINGS.autoNext,
        autoNextDelay: DEFAULT_SETTINGS.autoNextDelay,
        fontScale: DEFAULT_SETTINGS.fontScale,
        keyboard: DEFAULT_SETTINGS.keyboard,
        shortcuts: Object.assign({}, DEFAULT_SHORTCUTS),
        theme: DEFAULT_SETTINGS.theme,
        reduceMotion: DEFAULT_SETTINGS.reduceMotion,
        showNavBadge: DEFAULT_SETTINGS.showNavBadge,
        showHomeStreak: DEFAULT_SETTINGS.showHomeStreak,
        showLastResult: DEFAULT_SETTINGS.showLastResult,
        analyticsRange: DEFAULT_SETTINGS.analyticsRange
      }, null);
      if (getLang() !== 'zh') setLang('zh');
      if (typeof c.setSidebarMode === 'function') c.setSidebarMode('expanded');
      renderSheet({ keepScroll: true, focusKey: 'act:defaults' });
      toast('已恢复默认设置');
    });
  }
}

function onLayerChange(e) {
  const ctx = sheetCtx;
  if (!ctx) return;
  const t = e.target;
  if (t && t.id === 'importStudioFile') { onImportFile(t); return; }
  const sel = t && t.closest ? t.closest('[data-setting-select]') : null;
  if (sel) {
    const key = sel.getAttribute('data-setting-select');
    const patch = {};
    patch[key] = Number(sel.value);
    applyPatch(patch, 'sel:' + key);
    toast(key === 'dailyGoal' ? '每日目标已设为 ' + sel.value + ' 题' : '单次题量已更新');
  }
}

function onKeyDown(e) {
  if (!sheetLayer || closing) return;
  // 确认框等模态层打开时，把键盘交给它自己处理
  if (document.querySelector('.st-modal-layer')) return;
  if (recordingShortcut) {
    const id = recordingShortcut;
    if (e.key === 'Tab') {
      e.preventDefault();
      recordingShortcut = null;
      renderSheet({ keepScroll: true, focusKey: 'sc:' + id });
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      recordingShortcut = null;
      renderSheet({ keepScroll: true, focusKey: 'sc:' + id });
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Shift' || e.key === 'Control' || e.key === 'Alt' || e.key === 'Meta' || e.key === 'CapsLock') return;
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat) return;
    const key = normalizeShortcutKey(e.key);
    if (!key) {
      toast('这个按键不能设为快捷键');
      return;
    }
    const shortcuts = sanitizeShortcuts(sheetCtx && sheetCtx.settings && sheetCtx.settings.shortcuts);
    const conflict = SHORTCUT_IDS.find((k) => k !== id && shortcuts[k] === key);
    if (conflict) {
      toast('该按键已被「' + shortcutLabelOf(conflict) + '」占用');
      return;
    }
    recordingShortcut = null;
    if (shortcuts[id] === key) {
      renderSheet({ keepScroll: true, focusKey: 'sc:' + id });
      return;
    }
    applyPatch({ shortcuts: Object.assign({}, shortcuts, { [id]: key }) }, 'sc:' + id);
    toast('快捷键已更新');
    return;
  }
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    closeSettingsSheet(sheetCtx);
    return;
  }
  const activeTab = document.activeElement && document.activeElement.closest ? document.activeElement.closest('[data-set-cat]') : null;
  if (activeTab && sheetLayer.contains(activeTab)) {
    const curIdx = CATS.findIndex((c) => c.id === activeTab.getAttribute('data-set-cat'));
    let nextIdx = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') nextIdx = (curIdx + 1) % CATS.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') nextIdx = (curIdx - 1 + CATS.length) % CATS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = CATS.length - 1;
    if (nextIdx >= 0) {
      e.preventDefault();
      e.stopPropagation();
      activateCat(CATS[nextIdx].id, { resetScroll: true, animate: true, focus: true });
      return;
    }
  }
  if (e.key !== 'Tab') return;
  const modal = sheetLayer.querySelector('.st-set-sheet');
  const list = Array.from(sheetLayer.querySelectorAll('button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])'))
    .filter((el) => !el.disabled && el.getAttribute('aria-hidden') !== 'true' && el.getClientRects().length > 0);
  if (!list.length) { e.preventDefault(); return; }
  const first = list[0];
  const last = list[list.length - 1];
  const active = document.activeElement;
  if (!sheetLayer.contains(active) || active === modal) {
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
  } else if (e.shiftKey && active === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && active === last) {
    e.preventDefault();
    first.focus();
  }
}

export function isSettingsOpen() {
  return !!sheetLayer && !closing;
}

export function openSettingsSheet(ctx, opts) {
  const o = opts || {};
  const hasCat = !!(o.cat && CATS.some((c) => c.id === o.cat));
  const hasFocus = typeof o.focusKey === 'string' && o.focusKey.length > 0;
  if (sheetLayer) {
    if (!closing) {
      sheetCtx = ctx;
      if (hasCat) activeCat = o.cat;
      renderSheet({ keepScroll: !hasFocus, focusKey: hasFocus ? o.focusKey : null, scrollToFocus: hasFocus, animate: false });
      return;
    }
    recordingShortcut = null;
    clearTimeout(closeTimer);
    closeTimer = null;
    if (keyHandler) { document.removeEventListener('keydown', keyHandler, true); keyHandler = null; }
    sheetLayer.remove();
    sheetLayer = null;
    closing = false;
    dirty = false;
    deepLinkOpen = false;
    unlockPageScroll();
    document.body.classList.remove('st-set-open');
  }
  sheetCtx = ctx;
  if (hasCat) activeCat = o.cat;
  deepLinkOpen = !!(opts && opts.deepLink);
  dirty = false;
  closing = false;
  recordingShortcut = null;
  returnFocus = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
  lockPageScroll();
  const layer = document.createElement('div');
  layer.className = 'st-set-layer';
  layer.innerHTML =
    '<div class="st-set-backdrop" data-set-close></div>' +
    '<div class="st-set-sheet" role="dialog" aria-modal="true" aria-labelledby="stSetTitle" tabindex="-1">' +
      '<header class="st-set-head">' +
        '<div class="st-set-title">' + icon('settings') + '<h2 id="stSetTitle">学习设置</h2></div>' +
        '<button class="icon-btn st-set-close" type="button" data-set-close aria-label="关闭设置" title="关闭设置" data-focus-key="close">' + icon('close') + '</button>' +
      '</header>' +
      '<div class="st-set-body">' +
        '<nav class="st-set-nav" role="tablist" aria-label="设置分类" data-set-nav></nav>' +
        '<div class="st-set-main"><div class="st-set-content" data-set-content></div></div>' +
      '</div>' +
    '</div>';
  document.body.appendChild(layer);
  document.body.classList.add('st-set-open');
  sheetLayer = layer;
  layer.addEventListener('click', onLayerClick);
  layer.addEventListener('change', onLayerChange);
  keyHandler = onKeyDown;
  document.addEventListener('keydown', keyHandler, true);
  renderSheet({ resetScroll: !hasFocus, focusKey: hasFocus ? o.focusKey : null, scrollToFocus: hasFocus, animate: false });
  const sheet = layer.querySelector('.st-set-sheet');
  if (sheet && !hasFocus) { try { sheet.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  // 先让浏览器画出底部初始帧，再加 is-open 触发滑入，避免首帧直接跳到位
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if (sheetLayer === layer && !closing) layer.classList.add('is-open');
    });
  });
}

function finishClose(ctx, opts) {
  if (!sheetLayer) return;
  if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
  if (keyHandler) { document.removeEventListener('keydown', keyHandler, true); keyHandler = null; }
  const layer = sheetLayer;
  const c = ctx || sheetCtx;
  const info = { deepLink: deepLinkOpen, dirty, navigate: !!((opts && opts.after) || (opts && opts.navigate)) };
  const prev = returnFocus;
  sheetLayer = null;
  closing = false;
  dirty = false;
  deepLinkOpen = false;
  recordingShortcut = null;
  returnFocus = null;
  layer.remove();
  document.body.classList.remove('st-set-open');
  unlockPageScroll();
  sheetCtx = null;
  if (!(opts && opts.silent) && c && typeof c.onSettingsClosed === 'function') {
    try { c.onSettingsClosed(info); } catch (e) { /* ignore */ }
  }
  if (prev && document.contains(prev) && typeof prev.focus === 'function') {
    try { prev.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }
  if (opts && typeof opts.after === 'function') {
    try { opts.after(); } catch (e) { /* ignore */ }
  }
}

export function closeSettingsSheet(ctx, opts) {
  if (!sheetLayer || closing) return;
  closing = true;
  sheetLayer.classList.remove('is-open');
  sheetLayer.classList.add('is-closing');
  sheetLayer.setAttribute('aria-hidden', 'true');
  sheetLayer.style.pointerEvents = 'none';
  const wait = reducedMotion() ? 20 : 380;
  closeTimer = setTimeout(() => finishClose(ctx || sheetCtx, opts), wait);
}

export function closeSettingsSheetImmediate(ctx, opts) {
  if (!sheetLayer) return;
  finishClose(ctx || sheetCtx, opts);
}