# 错题卡 · Cuoti

一道错题，一页纸。XiaoLi Studio 出品。

纯静态网页：没有后端、没有账号、不联网，所有内容都存在你自己浏览器的 IndexedDB 里。

线上地址：<https://phil0215.github.io/cuoti/>

---

## 一件什么事

刷完一套卷子，错的那几道如果只抄个正确答案，下次遇到同类型照样栽。

这个工具把每道错题做成一张卡：题目原图、当时错在哪、正确解法、下次怎么改，全在同一页上。写完导出 A4 PDF，打印出来夹进本子，手写复盘。

数学和阅读分开两本，互不影响。

---

## 仓库结构

上线用的只有下面列出来的这些，其余都是源码和工具。

```
/
├── index.html            入口（直接打开就是首页）
├── home/index.html       首页路由
├── math/index.html       数学错题本
├── reading/index.html    阅读错题本
├── 404.html              找不到页面时回首页
├── version.json          线上版本号，页面靠它判断有没有新版
│
├── assets/               所有会被浏览器加载的东西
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
│   ├── js/      66 个，按文件名排序拼接
│   ├── css/     87 个，同上
│   ├── html/    5 个（head / home / editor / 中间 / tail）
│   ├── config/  3 个（考点 / 表单 / 阅读）
│   └── print/   3 个（数学卷 / 阅读卷 / 微调）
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
| 错因库 | localStorage | `cuoti:causes:v1` |
| 外观 / 排版 / 上次打开 | localStorage | `cuoti:look:v1` 等 |

`本机` 这两个字是账户时代留下的命名空间。账户功能已经删了，但它是 key 前缀，**改它等于让所有已存的错题读不到**，所以保留原值。

---

## 改完怎么发

```bash
python3 build.py          # 拼源码 → site/
python3 tests/csscheck.py # CSS 结构必须 0 处错误
python3 tests/smoke.py    # 38 条
```

改版本号要同步两处：`src/html/01-head.html` 里的 `var BUILD`，和根目录 `version.json` 的 `v`。`build.py` 会把所有 `?v=` 统一换成 BUILD，不用再手改模板。

然后推：

```bash
python3 push.py site/assets/*.js site/assets/*.css
python3 push.py site/index.html:index.html \
                site/home/index.html:home/index.html \
                site/math/index.html:math/index.html \
                site/reading/index.html:reading/index.html \
                site/404.html:404.html site/version.json:version.json
```

先推 `assets/` 再推页面，避免中间那几秒页面指向还不存在的文件。

---

## 几条改代码时的规矩

- **不要为拆而拆**。`src/css/45-patch-06.css` 末尾的 `.bar{...` 没有闭合，下一行在 `46-patch-07.css` 开头——两半必须一起看。曾经有人按文件补括号，结果整段样式静默失效。
- **改完必跑 `csscheck`**。CSS 少一个 `}` 不会报错，浏览器会把后面所有规则当成嵌套吞掉，页面只是"变丑了"。
- **`!important` 同权重才看顺序**。`66-doc-fold`、`59-calm`、`75-dark-rail`、`51-rail` 里都埋了 `!important`，覆盖要用同权重，或者 `#stage > .rail` 这种高一级的选择器。
- **深色只染界面，纸永远是白的**，纸里的字也永远是浅色墨。

---

## 许可

见 `LICENSE`。
