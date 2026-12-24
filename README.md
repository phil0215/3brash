# 三把刷

错题 · 刷题 · 测试。XiaoLi Studio 出品。

纯静态网页：没有后端、没有账号、不联网，错题、练习记录与设置都存在你自己浏览器的本机存储里。

> 原「错题思 / Cuoti」已升级为「三把刷」：保留数学 / 阅读错题本与训练工作台，新增 SAT 数学题库（27 个专项、4 套单元卷、44 题全真模考）。旧 `/cuoti/home/` 地址会自动回到工作台。

线上地址：<https://phil0215.github.io/cuoti/>

---

## 一件什么事

刷完一套卷子，错的那几道如果只抄个正确答案，下次遇到同类型照样栽。

这个工具把每道错题做成一张卡：题目原图、当时错在哪、正确解法、下次怎么改，全在同一页上。写完导出 A4 PDF，打印出来夹进本子，手写复盘。

数学和阅读错题分开两本，互不影响；错题本里新增「录错题」——把题目放上画布，用触控笔 / 手指 / 鼠标边写边讲，题目、笔迹和麦克风一起录成视频，自动缓存在本机，可随时回看或下载。工作台里还提供训练中心、专项训练、学习报告、复习计划与错题资料库，以及独立的 SAT 数学模块（三把刷）。

---

## 工作台怎么排（v .8 起）

主入口 `#/home` 按「阅读 → 数学 → 错题训练 → 错题分布」四段编排，顶部保留每日目标环与四个锚点：

1. **01 阅读**：略读训练、语法训练、专项训练（略读 / 语法 / 词汇 / 细节 / 综合弹窗）、阅读训练，下接阅读错题列表（沿用原本错题模板）。
2. **02 数学**：数学错题本（概览 + 最近错题）与数学专属错因库（5 类 15 项 + 6 个卡片快捷错因，支持自定义与 XMind 导入）；点任意已标注错因即可只用对应数学错题开练；下方接 SAT 数学题库入口。
3. **03 错题训练**：数学、阅读两张分科面板，各自提供今日待重做 / 又错了 / 从未练习 / 全部 / 专项入口；`#/drill?mode=math|read` 可直接打开对应分科。
4. **04 错题分布**：阅读 / 数学题量与掌握状态比例、近 14 天阅读每日错题曲线（SVG 折线 + 日均虚线 + 四项统计）、阅读题型与数学题型分布、仅统计数学错题的错因分布。

`#/analytics` 错题分析页在原有正确率 / 考点掌握度 / 练习记录之外，增加同一套错题分布区（曲线天数随 7 / 30 / 90 天范围切换），导出报告同步增加 `readingDailyWrong`、`readingDailyAvg`、`questionTypes`、`mathCauses` 字段。错题本新增「数学错因库」按钮与 `#/notebook?mode=math&causes=1` 直达；错题资料库支持 `#/library?mode=read|math` 筛选。

---

## 错因库 · XMind 导入（v .9 起）

数学错因库支持直接导入 `.xmind` 文件，支持 XMind 8（`content.xml`）与 XMind 2020 及以上版本（`content.json`），多画布会自动合并；根节点 → 大类 → 分组 → 条目逐层映射，更深层级用「·」拼接，只有两级时自动归入「常见错因」。

- **入口**：工作台首页「数学错因库」卡片的「导入 XMind」；旧版编辑器错因库面板顶栏的「导入」；也可以把单个 `.xmind` 文件直接拖进错因库面板。
- **流程**：选文件 → 预览解析出的大类 / 分组 / 条目 → 选择「合并导入」或「替换现有」→ 确认。替换前会自动备份当前错因树，可在控制台调用 `CUOTI_XMIND.restoreBackup()` 恢复；非法或损坏的文件会用中文弹窗说明原因，不会动到现有数据。
- **生效范围**：导入只修改错因分类树，不删除错题本里的题目或历史错因次数；工作台首页、错题分析、旧版错因库面板与「点错因开练」都会立刻读取新树，并标记「XMind 导入」；条目 ≤70 时旧面板自动展开全部分组。
- **上限**：文件 ≤48MB；最多 80 个大类、每类 80 个分组、每组 200 条、总计 2000 条，单条 ≤80 字符；超出会在预览里提示并按上限截断。

---

## 仓库结构

上线用的只有下面列出来的这些，其余都是源码和工具。

```
/
├── index.html            三把刷主入口（工作台，hash 路由）
├── math/index.html       数学错题本
├── reading/index.html    阅读错题本
├── studio/index.html     三把刷工作台同步入口（与 index.html 保持一致）
├── 404.html              找不到页面时回首页
├── version.json          线上版本号，页面靠它判断有没有新版
│
├── assets/               所有会被浏览器加载的东西
│   ├── studio/          三把刷工作台的 CSS / JS（store、boards、session、视图模块）
│   ├── sat/             SAT 数学离线题库数据（data.js，按需加载）
│   ├── app.min.js             主程序（由 src/js 拼成）
│   ├── styles.min.css         样式（由 src/css 拼成）
│   ├── print.min.css          打印/导出用（由 src/print 拼成）
│   ├── config.points.min.js   考点库，三百多条，改它不用重下整包
│   ├── config.form.min.js     表单文案、死因选项
│   ├── config.read.min.js     阅读错题本的配置
│   ├── pdf.min.js             PDF 解析（导入 PDF 题目时用）
│   └── pdf.worker.min.js      PDF 解析的 worker
│
├── src/                  源码，按职责拆成一个个小文件
│   ├── js/      77 个（历史分片，供查阅；线上以 assets/ 为准）
│   ├── css/     110 个，同上
│   ├── html/    5 个（旧模板，已停止拼接）
│   ├── config/  3 个（考点 / 表单 / 阅读）
│   └── print/   5 个（历史打印分片；线上补丁已并入 assets/print.min.css）
│
├── tests/                自动检查
│   ├── smoke.py     38 条主流程冒烟
│   ├── keyboard.py  键盘可达性
│   ├── csscheck.py  CSS 结构体检（花括号配对、at-rule 没被嵌进样式规则）
│   └── seed_shot.py 造几张卡并截图
│
├── build.py              拼源码、压缩、生成四个页面
├── cleanup.py            删线上不再使用的文件
└── push.py               往 GitHub 推文件
```

**根目录为什么这么空**：以前 `app.min.js`、`styles.min.css`、`config.js`、`print.css` 全堆在根上，一眼分不出哪些是产物、哪些是人写的。现在产物一律进 `assets/`，根目录只剩入口和版本号。

---

## 数据存在哪

| 内容 | 位置 | 键 |
| --- | --- | --- |
| 错题索引（标题、更新时间、缩略图） | IndexedDB | `lib:本机` |
| 每道题的正文 | IndexedDB | `item:<id>` |
| 错因库历史统计（次数 / 排行） | localStorage | `cuoti:causes:v1` |
| 错因分类树（含 XMind 导入） | localStorage | `cuoti:ctree:v2`（来源 `cuoti:ctree:source:v1`；替换前备份 `cuoti:ctree:backup:v1`） |
| 外观 / 排版 / 上次打开 | localStorage | `cuoti:look:v1` 等 |

`本机` 这两个字是账户时代留下的命名空间。账户功能已经删了，但它是 key 前缀，**改它等于让所有已存的错题读不到**，所以保留原值。

---

## 三把刷工作台

入口：<https://phil0215.github.io/cuoti/>（`/cuoti/studio/` 与主入口内容一致）。原独立错题首页 `/cuoti/home/` 已删除，旧书签会由 404 页面自动跳回工作台；`/cuoti/math/` 与 `/cuoti/reading/` 继续保留，用于错题录入与编辑。

三把刷是纯静态多模块应用（`assets/studio/js/*`），包含工作台、SAT 数学、错题本（含录错题画布）、训练中心、专项训练、答题会话（草稿板 / 公式参考 / 科学计算器 / 做题轨迹 / 答题卡）、检查与结果、学习报告、复习计划、错题资料库和学习设置。

- SAT 数学由 `assets/studio/js/views/sat.js` 与按需加载的 `assets/sat/data.js` 组成：1,245 道题、27 个专项、4 套单元卷（来自原题库 paper 字段）和 44 题两模块全真模考（固定配比、非自适应）；练习记录、断点与 SAT 错题回顾保存在本机 `localStorage` 的 `cuoti:sat:*` 命名空间。

- 对旧数据只读：读取旧版 IndexedDB `cuoti` 的 `idx:本机` / `lib:本机` 与 `item:<id>`，不写旧库；旧版编辑器继续负责新建、修改、图片和回收站。
- 「录错题」由 `assets/studio/js/views/recorder.js` 实现：画布 + 笔迹 + 麦克风用 `MediaRecorder` 录成视频（Chrome/Edge/Firefox 为 WebM，Safari 为 MP4），视频 Blob 存在独立的本机 IndexedDB `sanbashua_recorder`（`videos` 仓库），不写旧 `cuoti` 库；支持本机回看、下载和删除，`navigator.storage.persist()` 降低被系统自动清理的概率。
- Studio 自己的间隔复习进度、历史、会话、设置存在 `localStorage` 的 `cuoti:studio:*` 命名空间里，不引入账号与云同步。
- 专项训练按错因、学科模块、考点、题源、掌握度自动拆分板块；间隔复习为做对延长（1/3/7/14/30/60/120 天）、做错或不会回到次日队列。
- `sw.js` 的 `SHELL` 已包含 Studio 入口、CSS 与全部 JS 模块，断网也可用。

---

## 改完怎么发

**旧构建脚本已冻结**：`src/` 分片和线上 `assets/` 已经分叉，直接跑 `python3 build.py` 会生成缺补丁的 `site/`，不要使用。线上发布直接维护根目录的 `assets/`、四个 `index.html` 和 `version.json`。

改版本号要同步以下位置：`version.json` 的 `v`，`index.html`、`studio/index.html`、`math/index.html`、`reading/index.html` 里的 `?v=`，`sw.js` 的 `BUILD`，以及 `src/html/01-head.html` 的 `var BUILD`（避免以后参考时对不上）。

发布顺序：先推 `assets/` 与 `version.json`，再推四个入口页，避免中间几秒页面指向还不存在的资源。线上核验 `version.json`、资源哈希和页面无 JS 报错后再结束。

---

## 几条改代码时的规矩

- **不要为拆而拆**。`src/css/45-patch-06.css` 末尾的 `.bar{...` 没有闭合，下一行在 `46-patch-07.css` 开头——两半必须一起看。曾经有人按文件补括号，结果整段样式静默失效。
- **改完必跑 `csscheck`**。CSS 少一个 `}` 不会报错，浏览器会把后面所有规则当成嵌套吞掉，页面只是"变丑了"。
- **`!important` 同权重才看顺序**。`66-doc-fold`、`59-calm`、`75-dark-rail`、`51-rail` 里都埋了 `!important`，覆盖要用同权重，或者 `#stage > .rail` 这种高一级的选择器。
- **深色只染界面，纸永远是白的**，纸里的字也永远是浅色墨。

---

## 许可

见 `LICENSE`。
