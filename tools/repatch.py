#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""产物补丁：作者每次 `python build.py` 之后跑一次，把产物层的修复重新打上。

为什么需要这个：build.py 会整份重写根目录的 index.html 和 assets/*，
任何直接改产物的修复都会在下一次构建时消失。这个脚本负责把它们补回来。

幂等：已经在位的就跳过，重复运行没有副作用。
用法：
    python3 tools/repatch.py          # 打补丁
    python3 tools/repatch.py --check  # 只检查，不改文件
"""
import io
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# 可选：第一个非 -- 开头的参数作为根目录（例如 build.py 传入 site/）
_args = [a for a in sys.argv[1:] if not a.startswith("--")]
if _args:
    ROOT = os.path.abspath(_args[0])
PAGES = ["index.html", "home/index.html", "math/index.html", "reading/index.html"]
CHECK_ONLY = "--check" in sys.argv
changes = []
problems = []
missing = []
skips = []


def read(p):
    return io.open(os.path.join(ROOT, p), encoding="utf-8").read()


def write(p, s):
    if CHECK_ONLY:
        return
    io.open(os.path.join(ROOT, p), "w", encoding="utf-8").write(s)


def rel_of(page):
    return "" if page == "index.html" else "../"


# ---- 1) print.min.css 非阻塞 ------------------------------------------------
PRINT_RE = re.compile(r'(href="(?:\.\./)?assets/print\.min\.css\?v=\d+")>')
for page in PAGES:
    if not os.path.exists(os.path.join(ROOT, page)):
        continue
    src = read(page)
    if 'media="print"' in src:
        continue
    new, n = PRINT_RE.subn(
        lambda m: m.group(1) + ' media="print" onload="this.media=\'all\'">', src
    )
    if n:
        write(page, new)
        changes.append("%s: print 非阻塞 ×%d" % (page, n))
    elif "print.min.css" in src:
        problems.append("%s: 找到了 print 样式但没匹配上正则" % page)

# ---- 2) manifest / apple-touch-icon ----------------------------------------
for asset in ("manifest.webmanifest", "icon-512.png", "icon-maskable.png", "apple-touch-icon.png"):
    if not (
        os.path.exists(os.path.join(ROOT, asset))
        or os.path.exists(os.path.join(ROOT, "icons", asset))
    ):
        missing.append("缺文件: %s（应从 src/icons/ 复制到根目录）" % asset)

for page in PAGES:
    if not os.path.exists(os.path.join(ROOT, page)):
        continue
    src = read(page)
    rel = rel_of(page)
    add = ""
    if 'rel="manifest"' not in src:
        add += '<link rel="manifest" href="%smanifest.webmanifest">' % rel
    if 'rel="apple-touch-icon"' not in src:
        add += '<link rel="apple-touch-icon" href="%sapple-touch-icon.png">' % rel
    if add:
        write(page, src.replace("</head>", add + "</head>", 1))
        changes.append("%s: 补 manifest/图标 link" % page)

# ---- 3) 文案：死因 → 错因 --------------------------------------------------
# 只动标签值和用户可见句，保留「死不认」「死磕」这类正常词与别名数组
TEXT_RULES = [
    ('reason:"\\u6B7B\\u56E0"', 'reason:"\\u9519\\u56E0"'),
    ('reason: "\\u6B7B\\u56E0"', 'reason: "\\u9519\\u56E0"'),
    ('reason:"死因"', 'reason:"错因"'),
    ('"\\u6B7B\\u56E0 "', '"\\u9519\\u56E0 "'),
]
for js in ("assets/app.min.js", "assets/config.form.min.js"):
    path = os.path.join(ROOT, js)
    if not os.path.exists(path):
        missing.append("缺文件: %s" % js)
        continue
    src = io.open(path, encoding="utf-8").read()
    total = 0
    for old, new in TEXT_RULES:
        c = src.count(old)
        if c:
            src = src.replace(old, new)
            total += c
    if total:
        write(js, src)
        changes.append("%s: 死因→错因 ×%d" % (js, total))
    # 剩下明文「死因」只在教程/按钮句里，逐个报告
    left = src.count("死因")
    if left:
        problems.append("%s: 仍有 %d 处「死因」（需人工判断是否为正常词）" % (js, left))


# ---- 5) 【已撤】错因库小屏缩放 -----------------------------------------------
# 曾追加 @media (max-height:800px){.cm,.cause-papers{scale(.82)}}，
# 140 轮线上 1024×768 实测 .cm 的 transform 为 none：规则被作者新样式覆盖；
# 且作者已把 .cause-detail 从固定 710px 改成内容撑开（4458px），六类全可见。
# 留一条永不生效的规则就是死代码，整条撤掉。

# ---- 6) 错因备注：对象型 notes 渲染成 [object Object] -----------------------
# 早期迁移分支写的是 {q, at} 对象，输入分支写字符串。渲染与导出都直接 String(v)，
# 对象一律变 "[object Object]"（113 轮实测、134 轮反解线上 1428 源码确认）。
# 只改两处：Ke() 里的备注框、Be() 里导出 markdown 的那一行。
NOTE_TAG = "/*zz:note-obj*/"
NOTE_HEAD = '(function(){"use strict";'
NOTE_HELPER = (NOTE_HEAD + "function __zzNote(v){" + NOTE_TAG +
               'return v&&typeof v=="object"?(v.q||v.text||v.note||""):(v==null?"":v)}')
NOTE_RULES = [
    ('W((g.notes||[])[C]||"")', 'W(__zzNote((g.notes||[])[C]))'),
    ('String(Zt||"").trim()&&p.push("  - "+String(Zt).replace(/\\n+/g," "))',
     'String(__zzNote(Zt)).trim()&&p.push("  - "+String(__zzNote(Zt)).replace(/\\n+/g," "))'),
]
for js in ("assets/app.min.js",):
    path = os.path.join(ROOT, js)
    if not os.path.exists(path):
        continue
    src = io.open(path, encoding="utf-8").read()
    n = 0
    hits = sum(src.count(o) for o, _ in NOTE_RULES)
    if hits and NOTE_TAG not in src and NOTE_HEAD in src:
        src = src.replace(NOTE_HEAD, NOTE_HELPER, 1)
        n += 1
    for old, new in NOTE_RULES:
        c = src.count(old)
        if c:
            src = src.replace(old, new)
            n += c
    if n:
        write(js, src)
        changes.append("%s: 备注对象兜底 ×%d" % (js, n))
    elif NOTE_TAG in src:
        # 已修好时旧串必然归 0，不能当成「没找到入口」；只有 helper 在场却无人调用才算死代码
        calls = src.count("__zzNote(") - 1
        if calls <= 0:
            problems.append("%s: 有 __zzNote 但无调用点（死代码，应删）" % js)
    else:
        # 另一套 UI（本地错因库是列表版），两个替换串都不在，属正常，只记录不报警
        skips.append("%s: 未找到导图版备注入口（另一套实现）" % js)

# ---- 输出 ------------------------------------------------------------------
if changes:
    head = "缺失 %d 项（--check 未改动文件）：" % len(changes) if CHECK_ONLY else "已补 %d 项：" % len(changes)
    print(head)
    for c in changes:
        print("  ✓ " + c)
else:
    print("无需补丁（全部已在位）")

if skips:
    print("\n跳过 %d 项（不适用此产物，不算待补）：" % len(skips))
    for x in skips:
        print("  · " + x)

if missing:
    print("\n环境不完整 %d 项（不影响补丁结果）：" % len(missing))
    for p in missing:
        print("  - " + p)

if problems:
    print("\n需注意 %d 项：" % len(problems))
    for p in problems:
        print("  ! " + p)

if CHECK_ONLY and changes:
    sys.exit(1)