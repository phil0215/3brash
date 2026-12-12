# 错题卡 · Cuoti

一道错题，一页纸。

XiaoLi Studio 出品。纯静态网页，没有后端、没有账号、不联网，所有内容存在你自己浏览器里。

线上地址：https://phil0215.github.io/cuoti/

---

## 它解决什么事

刷完一套卷子，错的那几道如果只抄个正确答案，下次遇到同类型的题照样栽。

这个工具就是把每道错题做成一张卡：题目原图、当时错在哪、正确解法、下次怎么改，全放在同一页上。写完导出 A4 PDF，打印出来夹进本子，手写复盘。

## 一张卡上有什么

**数学**

- 草稿 —— 贴你当时写的推算过程
- 空题 —— 贴干净的题目截图
- 死因 —— 读题漏信息、没思路、粗心、计算错误、知识点不清、时间不够，六选
- 怎么做错的 —— 一两句，当时卡在哪
- 如何改进 —— 下次怎么避免
- 考点 —— 275 条 SAT 数学考点，中英双语，打字母就能联想
- 答案
- 解法 —— 左右两栏，可以写两种思路，各自支持打字、贴图、手写

**阅读**

原题、正确解法、空题、COD、改进方法、考点翻译、正确选项、错选项、生词，九个格，和数学那套完全分开存。

## 错因库

按套卷记：这套卷错哪一类、错了几题、当时怎么想的。

套卷是真卷子（`2026年12月美国A卷` 这种），2023 年以来的美国和国内版、A/B 卷都在里面，也能自己加。最后出一张排行，看看你的错到底集中在哪。

## 数据在哪

全部在浏览器本地（IndexedDB + localStorage）。

- 没有服务器，我们看不到你写了什么
- 没有账号，换设备内容不跟走
- 清浏览器数据会连错题一起没，重要的自己导出 PDF 或 JSON 备份

会联网的只有两处：点「反馈」时你写的那段话发到 ntfy.sh；点「Desmos」时加载 Desmos 官方页面。

详细条款见站内「关于」（首页左下角版权那行）。

## 本地跑

```bash
python3 -m http.server 8433 --directory site
```

改源码用 `python3 build.py` 打包，产物在 `site/`。

## 源码怎么放

不再是三个大文件。`src/` 下面按职责拆开了，`build.py` 按文件名排序拼回去，再压一次。

```
src/
  html/
    01-head.html        文档头、meta、内联的版本检查与路由前缀
    02-home.html        首页：左边文件夹栏 + 右边错题列表
    03-editor.html      编辑器：左竖栏（首页/功能/操作）+ 纸张
    04-panels.html      各种面板：放大写、新建、错题列表、错因库、仓库、回收站、关于
    05-tail.html        脚本引用

  js/                   50 个片段，顺序就是文件名前缀
    00-header.js        主 IIFE 的开头与总说明
    10-core-utils.js    小工具函数
    11-rich-text.js     富文本清洗、只留自己的节点
    12-caret.js         光标操作
    13-math-atoms.js    数学原子（根号、分数这类）
    14-input-rewrite.js 输入时把 sqrt 变根号
    15-state.js         卡片状态、默认值
    16-account.js       本机账户
    17-idb.js           IndexedDB 封装
    18-library.js       错题仓库（多份、增删改）
    19-history.js       历史版本与撤回
    20-trash.js         回收站，10 天自动清
    21-panel-lock.js    面板打开时锁滚动
    22-image.js         图片处理
    23-lightbox.js      看大图
    24-crop.js          裁切
    25-sheet-build.js   一张卡的整体装配
    26-doc-head.js      表头：来源/年月份/卷型/单元
    27-layout.js        每栏放什么、多大
    28-read-card.js     阅读卡
    29-big-canvas.js    放大写
    30-solution-ink.js  解法手写
    31-export.js        导出
    32-pdf.js           自己写的 PDF 生成，不弹打印
    33-toolbar.js       工具条
    34-events.js        全局事件
    35-drag-layout.js   拖拽换位置、拉高矮
    36-resume.js        继续上次的草稿
    37-router.js        地址路由 /home /math /reading
    38-mode.js          数学 / 阅读切换
    39-look.js          模板、字体、字号
    40-theme.js         深浅色、页面底色
    41-settings.js      设置面板
    42-undo.js          撤回 / 历史
    43-desmos.js        Desmos 分屏
    44-png.js           出图：单页 PNG、长图
    45-import.js        截图/PDF 导入
    46-feedback.js      反馈
    47-cause-panel.js   错因库入口
    48-causes.js        死因 6 项
    49-matrix.js        错因矩阵：卷子 × 错因
    50-read-standard.js 阅读标准
    51-account-stub.js  账户占位
    52-storage.js       容量、备份文件
    53-boot.js          启动（主 IIFE 收尾）
    60-causes-v2.js     错因库 v2：真卷子 × 六大类
    61-points.js        考点联想（275 条中英）
    62-home2.js         首页 v2：文件夹 + 列表
    63-rail.js          编辑页左侧竖栏
    64-about.js         关于 / 条款 / 隐私

  css/                  51 个片段，同样按前缀排序
    01-base ... 36-settings-window   基础、纸张、卡片、底栏、各面板
    40-...-47           历年迭代的覆盖层，按顺序叠
    48-...-53           考点下拉、新建面板、首页 v2、竖栏、错因列表、朴素化
    54-math-layout.css  数学卡版式
```

改完不用管顺序，`python3 build.py` 会拼好、压缩、生成三个入口。

## 许可

MIT，见 [LICENSE](LICENSE)。© 2026 XiaoLi Studio。

## 安全

详见 [SECURITY.md](SECURITY.md)。简单说：没有服务端，不存在拖库这回事。
