#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""产物补丁：`python build.py` 收尾时自动跑一遍，把「源码层改不了」的修复补回产物。

为什么需要这个：build.py 每次都会整份重写 assets/app.min.js 和四个页面，
任何直接改产物的修复都会在下一次构建时消失。

设计（174 轮重写）：
  · 不再写死压缩后的变量名。旧版把锚点写成 `W((g.notes||[])[C]||"")`，
    作者一重建、esbuild 把 W 改成 bt，规则就全部静默失效——最坏的失败方式：
    看着"跑过了"，其实一个字节都没改。现在统一复用 tools/patch_live.py 里
    「捕获组 + 反向引用」的通用规则，锚点漂移会明确报出来，不静默跳过。
  · 页面层：build.py 从 src/html 生成页面，页面修复优先在 src 里做；
    这里只兜底一条——内联脚本 replaceState 时放行 ?v=notes，
    否则笔记视图一刷新就掉回首页。

用法：
    python3 tools/repatch.py            # 仓库根目录
    python3 tools/repatch.py site/      # build.py 传入产物目录
    python3 tools/repatch.py --check    # 只检查，不改文件
"""
import io
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
_args = [a for a in sys.argv[1:] if not a.startswith("--")]
if _args:
    ROOT = os.path.abspath(_args[0])
CHECK_ONLY = "--check" in sys.argv

APP = os.path.join(ROOT, "assets", "app.min.js")
PATCHER = os.path.join(HERE, "patch_live.py")
PAGES = ["index.html", "home/index.html", "math/index.html", "reading/index.html"]

changed, skipped, problems = [], [], []


# ---------- 1. 主程序：复用 patch_live 的通用规则 ----------

def patch_app():
    if not os.path.isfile(APP):
        problems.append("找不到 %s" % APP)
        return
    before = io.open(APP, "rb").read()
    src = before.decode("utf-8", "replace")
    if "__INITQ" in src and "zz44" in src and ".zzx-clr" in src:
        skipped.append("app.min.js 已是最新（补丁一条不缺）")
        return
    if CHECK_ONLY:
        problems.append("app.min.js 缺补丁（去掉 --check 跑一次即可）")
        return
    tmp = APP + ".zz.tmp"
    r = subprocess.run([sys.executable, PATCHER, "--from", APP, "--out", tmp],
                       capture_output=True, text=True)
    out = ((r.stdout or "") + (r.stderr or "")).strip()
    if r.returncode != 0 or not os.path.isfile(tmp):
        problems.append("patch_live 失败（exit %s）：%s" % (r.returncode, out[-400:]))
        if os.path.isfile(tmp):
            os.remove(tmp)
        return
    after = io.open(tmp, "rb").read()
    if after != before:
        io.open(APP, "wb").write(after)
        changed.append("app.min.js %d → %d 字节" % (len(before), len(after)))
    else:
        skipped.append("app.min.js 无需改动")
    os.remove(tmp)


# ---------- 2. 页面：放行 ?v=notes ----------

OLD = '(mid ? "?id=" + mid[1] : "")'
NEW = ('(mid ? "?id=" + mid[1] : (/[?&]v=notes\\b/.test(location.search)'
       ' ? "?v=notes" : ""))')


def patch_pages():
    for rel in PAGES:
        p = os.path.join(ROOT, rel)
        if not os.path.isfile(p):
            continue
        s = io.open(p, encoding="utf-8").read()
        if "?v=notes" in s:
            continue
        if OLD not in s:
            skipped.append("%s 没有可识别的 replaceState（跳过）" % rel)
            continue
        if CHECK_ONLY:
            problems.append("%s 未放行 ?v=notes" % rel)
            continue
        io.open(p, "w", encoding="utf-8").write(s.replace(OLD, NEW))
        changed.append("%s 放行 ?v=notes" % rel)


# ---------- 3. 死代码体检（只报不改） ----------

def check_dead():
    if not os.path.isfile(APP):
        return
    s = io.open(APP, encoding="utf-8", errors="replace").read()
    for pat in ("console.log(", "debugger"):
        n = s.count(pat)
        if n:
            problems.append("app.min.js 还有 %d 处 %s（线上脚本不该带）" % (n, pat))


if os.path.isfile(PATCHER):
    patch_app()
else:
    problems.append("缺少 tools/patch_live.py，主程序补丁跳过")

patch_pages()
check_dead()

print("--- repatch (%s) ---" % ROOT)
for c in changed:
    print("  改 " + c)
for s in skipped:
    print("  ·  " + s)
for p in problems:
    print("  !  " + p)
print("repatch: %d 处改动，%d 提示，%d 问题" % (len(changed), len(skipped), len(problems)))
sys.exit(1 if (problems and CHECK_ONLY) else 0)