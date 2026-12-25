#!/usr/bin/env python3
"""CSS 结构体检：逐份解析线上会真正被浏览器加载的 CSS，检查花括号是否配对、
有没有 at-rule 被误嵌进普通样式规则里。

为什么需要它：源码按文件名切成 60 多个分片，历史上被机械地拆过几次，
出现过"一条规则的头在 A 文件末尾、尾巴在 B 文件开头"。这种碎片单看每个
文件都像对的，甚至 esbuild 也照样压缩成功，但浏览器会把后面整片样式
当成前面某个块的内容吞掉 —— 2026-12-13 就是这样让 47~74 共 28 个分片
全部失效（手机上面板头被撑成 158px 的大箭头，且没人报错）。

重要修订：旧版只读 build/styles.css，而 build.py 早已冻结、线上改的是
assets/，导致这条"改完必跑"的铁律长期空转、从未保护过线上文件。
现在直接检查线上 assets/ 下所有 CSS（Studio 分片 + 旧版产物），逐份独立校验。

用法：python3 tests/csscheck.py   失败返回 1
"""
import sys, os, glob

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIVE = os.path.join(ROOT, "assets")


def check(path):
    s = open(path, encoding="utf-8").read()
    i, n = 0, len(s)
    stack, buf, line, issues = [], "", 1, []
    while i < n:
        ch = s[i]
        if ch == "\n":
            line += 1
        if s.startswith("/*", i):
            j = s.find("*/", i + 2)
            line += s[i:j].count("\n")
            i = j + 2 if j > 0 else n
            continue
        if ch in "\"'":
            q, j = ch, i + 1
            while j < n and s[j] != q:
                j += 2 if s[j] == "\\" else 1
            buf += s[i:j + 1]
            i = j + 1
            continue
        if ch == "{":
            pre = buf.strip()[-90:]
            buf = ""
            stack.append({"line": line, "pre": pre, "at": pre.startswith("@")})
            if pre.startswith("@"):
                parent = [x for x in stack[:-1] if not x["at"]]
                if parent:
                    issues.append("第 %d 行：%s 被嵌进了第 %d 行的样式规则里"
                                  % (line, pre[:40], parent[-1]["line"]))
            i += 1
            continue
        if ch == "}":
            if stack:
                stack.pop()
            else:
                issues.append("第 %d 行：多出来一个 }" % line)
            buf = ""
            i += 1
            continue
        buf += ch
        i += 1
    for x in stack:
        issues.append("第 %d 行开始的块没有闭合：%s" % (x["line"], x["pre"][:50]))
    return issues


paths = sorted(glob.glob(os.path.join(LIVE, "**", "*.css"), recursive=True))
if not paths:
    sys.exit("没有找到线上 CSS：" + LIVE)

all_issues = []
for p in paths:
    for issue in check(p):
        all_issues.append(os.path.relpath(p, ROOT) + " · " + issue)

if all_issues:
    print("CSS 结构有问题（%d 处）：" % len(all_issues))
    for x in all_issues[:30]:
        print("  ·", x)
    sys.exit(1)
print("CSS 结构 OK：%d 份线上 CSS 全部花括号配对，没有 at-rule 被误嵌" % len(paths))
