#!/usr/bin/env python3
"""线上产物全量静态体检。

回应 REQUIREMENTS.md E1「每轮全面重查、不拿上轮当已验收」：把每轮都要过一遍的
静态地基检查固化成一条命令，覆盖 JS 语法、CSS 结构、模块导入导出、资源引用、
版本号一致性、入口页结构一致性、明文凭据、重复 ID、数据迁移红线、内联脚本语法、悬停不许位移十一项。不依赖浏览器，可在
任何环境先跑一遍挡住低级回归，再做浏览器端交互验收。

用法：python3 tests/audit_live.py   失败返回 1
"""
import sys, os, re, glob, collections, subprocess, shutil

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)
NODE = shutil.which("node")
issues = []


def fail(msg):
    issues.append(msg)


def read(p):
    try:
        return open(p, encoding="utf-8").read()
    except Exception:
        return ""


# 1. JS 语法（逐份 node --check）
js_files = sorted(glob.glob("assets/**/*.js", recursive=True) + ["sw.js"])
for p in js_files:
    if not NODE:
        fail("找不到 node，无法校验 JS 语法")
        break
    try:
        r = subprocess.run([NODE, "--check", p], capture_output=True, text=True)
        if r.returncode != 0:
            fail("JS 语法错误 %s: %s" % (p, (r.stderr or "").strip().splitlines()[0:1]))
    except FileNotFoundError:
        fail("找不到 node，无法校验 JS 语法")
        break
print("[1/14] JS 语法：%d 份" % len(js_files))

# 2. CSS 结构（调用 csscheck 的同一套解析器）
r = subprocess.run([sys.executable, "tests/csscheck.py"], capture_output=True, text=True)
if r.returncode != 0:
    fail("CSS 结构：\n" + (r.stdout + r.stderr).strip())
print("[2/14] CSS 结构：%s" % (r.stdout.strip().splitlines()[-1] if r.stdout.strip() else "见问题"))

# 3. ES 模块导入导出一致性
mods = sorted(glob.glob("assets/studio/js/**/*.js", recursive=True))
exports, imports = {}, []
for p in mods:
    s = read(p)
    ex = set()
    for m in re.finditer(r"\bexport\s+(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z_$][\w$]*)", s):
        ex.add(m.group(1))
    for m in re.finditer(r"\bexport\s*\{([^}]+)\}", s):
        for part in m.group(1).split(","):
            part = part.strip()
            if part:
                ex.add(part.split(" as ")[-1].strip())
    exports[os.path.normpath(p)] = ex
    for m in re.finditer(r"\bimport\s+([^;]+?)\s+from\s+[\"']([^\"']+)[\"']", s):
        if m.group(2).startswith("."):
            imports.append((p, os.path.normpath(os.path.join(os.path.dirname(p), m.group(2))), m.group(1)))
for p, t, clause in imports:
    if t not in exports:
        fail("模块导入目标缺失 %s -> %s" % (p, t))
        continue
    m = re.search(r"\{([^}]+)\}", clause)
    if m:
        for part in m.group(1).split(","):
            name = part.strip().split(" as ")[0].strip()
            if name and name not in exports[t]:
                fail("模块未导出 %s: %s（从 %s 导入）" % (t, name, p))
print("[3/14] ES 模块导入导出：%d 份 / %d 条 import" % (len(mods), len(imports)))

# 4. 资源引用存在性（忽略 hash 路由）
refs = set()
for p in glob.glob("*.html") + glob.glob("*/index.html") + ["sw.js"]:
    s = read(p)
    for m in re.findall(r"(?:href|src|url)\s*[=:]\s*[\"']([^\"']+)[\"']", s):
        if m.startswith("#/"):
            continue
        if m.startswith("/3brash/") or m.startswith("assets/"):
            clean = re.sub(r"\?v=.*$", "", m)
            if clean.startswith("/3brash/"):
                clean = clean[len("/3brash/"):]
            if clean and not clean.startswith("#"):
                refs.add(clean)
    for m in re.findall(r"[\"'](/3brash/assets/[^\"']+)[\"']", s):
        refs.add(re.sub(r"\?v=.*$", "", m).replace("/3brash/", "", 1))
for r in sorted(refs):
    if r.startswith("#"):
        continue
    if not os.path.exists(r):
        fail("资源引用不存在：%s" % r)
print("[4/14] 资源引用：%d 条" % len(refs))

# 5. 版本号一致性（README 规定的 8 处 + importmap）
version = read("version.json")
m = re.search(r'"v"\s*:\s*"([^"]+)"', version)
ver = m.group(1) if m else None
if not ver:
    fail("version.json 缺少版本号")
else:
    for p in ["index.html", "studio/index.html", "math/index.html", "reading/index.html", "src/html/01-head.html", "sw.js", "README.md"]:
        s = read(p)
        if ver not in s:
            fail("版本号 %s 未同步到 %s" % (ver, p))
    old = set()
    for p in ["index.html", "studio/index.html"]:
        old |= set(re.findall(r"\?v=([0-9]+(?:\.[0-9]+)+)", read(p)))
    for v in old:
        if v != ver:
            fail("入口页仍残留旧 ?v=%s（当前 %s）" % (v, ver))
print("[5/14] 版本号一致性：%s" % ver)

# 6. 两个入口页结构一致性
a = sorted(read("index.html").splitlines())
b = sorted(read("studio/index.html").splitlines())
if a != b:
    fail("index.html 与 studio/index.html 内容不一致")
print("[6/14] 入口页结构一致性")

# 7. 明文凭据扫描
secret_pats = [
    (r"ghp_[A-Za-z0-9]{20,}", "GitHub classic PAT"),
    (r"github_pat_[A-Za-z0-9_]{20,}", "GitHub fine-grained PAT"),
    (r"AIza[A-Za-z0-9_-]{30,}", "Google API key"),
]
for p in glob.glob("**/*", recursive=True):
    if os.path.isdir(p) or p.endswith((".png", ".zip", ".jpg", ".woff", ".woff2")):
        continue
    s = read(p)
    for pat, label in secret_pats:
        mm = re.search(pat, s)
        if mm:
            fail("疑似明文凭据 %s 出现在 %s（%s…）" % (label, p, mm.group(0)[:16]))
print("[7/14] 明文凭据扫描")

# 8. 重复 id（静态 HTML 模板中）
ids = collections.defaultdict(set)
for p in sorted(glob.glob("assets/studio/js/**/*.js", recursive=True)):
    s = read(p)
    for mm in re.finditer(r"\bid=\"([A-Za-z][\w:-]*)\"", s):
        ids[mm.group(1)].add(p)
for k, v in ids.items():
    if len(v) > 1:
        fail("同一 id 定义于多个模块：%s -> %s" % (k, ", ".join(sorted(v))))
print("[8/14] 重复 ID 检查")

# 9. 数据迁移红线（DATA_SAFETY.md）：入口页不得有跨域名自动跳转；必须保留老站「搬到云同步版」迁移条
idx_html = read("index.html")
if re.search(r"location\.(?:replace|assign)\s*\(\s*['\"]https?://", idx_html) or re.search(r"location\.href\s*=\s*['\"]https?://", idx_html):
    fail("数据安全红线：index.html 出现跨域名自动跳转（会把老用户的 IndexedDB 错题本留在旧域名看不见）")
if "cuotiMigrateBar" not in idx_html:
    fail("数据安全红线：index.html 缺少老站「搬到云同步版」迁移条（cuotiMigrateBar）")
print("[9/14] 数据迁移红线（禁跨域名自动跳转 / 迁移条在）")

# 10. 入口页/中间页内联脚本语法（node --check，按 type=module 用 .mjs）——防「顶层 return」这类整页脚本静默挂掉
import tempfile
for p in ["index.html", "studio/index.html", "migrate.html", "math/index.html", "reading/index.html"]:
    s = read(p)
    if not s:
        continue
    for k, mm in enumerate(re.finditer(r"<script([^>]*)>(.*?)</script>", s, re.S)):
        attrs, code = mm.group(1), mm.group(2)
        if "src=" in attrs or "importmap" in attrs or "application/json" in attrs or not code.strip():
            continue
        ext = ".mjs" if "module" in attrs else ".js"
        tf = tempfile.NamedTemporaryFile("w", suffix=ext, delete=False)
        tf.write(code); tf.close()
        r = subprocess.run([NODE, "--check", tf.name], capture_output=True, text=True) if NODE else None
        os.unlink(tf.name)
        if r is not None and r.returncode != 0:
            first = ((r.stderr or "").strip().splitlines() or [""])[0:3]
            fail("内联脚本语法错误 %s 第%d段: %s" % (p, k + 1, " / ".join(first)[:220]))
print("[10/14] 内联脚本语法（入口/中间页）")

# 11. 悬停不许位移/缩放（用户红线：鼠标放上去模块不许往上/往旁边动）
def _hover_motion_violations(css):
    bad = []
    for mm in re.finditer(r"([^{}]*:hover[^{}]*)\{([^{}]*)\}", css):
        sel, body = mm.group(1), mm.group(2)
        for t in re.finditer(r"transform\s*:\s*([^;}]+)", body):
            v = t.group(1).strip()
            if v == "none" or v.startswith("translateX(-50%)") or v.startswith("translate(-50%)"):
                continue
            if re.search(r"translateY|translate3d|scale|translateX|translate\(|rotate", v):
                bad.append(sel.strip()[-60:] + " -> " + v[:50])
    return bad
for p in ["assets/styles.min.css"] + sorted(glob.glob("assets/studio/css/*.css")) + sorted(glob.glob("src/css/*.css")):
    for b in _hover_motion_violations(read(p)):
        fail("悬停位移/缩放未清 %s: %s" % (p, b))
print("[11/14] 悬停不许位移/缩放")

# 12. 手指也能画（错题本手写画布：触摸兜底 + 防手掌误触不封死手指 + studio 画布 touch-action）
if "__cuotiFingerInk" not in read("assets/app.min.js"):
    fail("手写画布缺少触摸兜底补丁（assets/app.min.js 的 __cuotiFingerInk）")
if "-webkit-touch-callout:none" not in read("assets/styles.min.css"):
    fail("手写画布缺少触摸手套 CSS（assets/styles.min.css 的 -webkit-touch-callout:none）")
if "lastPenAt < 700" in read("assets/studio/js/views/recorder.js"):
    fail("录错题画布仍把手指锁在笔后 0.7 秒（recorder.js）")
for p in ("assets/studio/js/views/recorder.js", "assets/studio/js/views/question.js", "assets/studio/js/views/sat.js"):
    t = read(p)
    if "touchstart" not in t or "passive: false" not in t:
        fail("画布触摸兜底缺失：" + p)
if "#scratchCanvas,.sat-scratch-canvas,.rec-canvas" not in read("assets/studio/css/session.css"):
    fail("studio 画布触摸手套 CSS 缺失（session.css）")
print("[12/14] 手指也能画（错题本手写画布）")

# 13. 苹果（macOS/iPadOS Safari）与 Windows 11 兼容：-webkit 前缀补齐、平台字体、触摸与回弹兜底
leg = read("assets/styles.min.css")
if len(re.findall(r"-webkit-backdrop-filter\s*:", leg)) < 50:
    fail("旧版 CSS 缺 -webkit-backdrop-filter 前缀（iPadOS/macOS Safari 玻璃底会失效）")
if "-webkit-appearance" not in leg or "-webkit-user-select" not in leg:
    fail("旧版 CSS 缺 -webkit-appearance / -webkit-user-select 前缀")
if "touch-action:manipulation" not in leg or "overscroll-behavior-y:none" not in leg:
    fail("旧版 CSS 缺苹果 / Windows 11 触摸兜底（touch-action:manipulation / overscroll-behavior-y）")
dupe = re.compile(r"(-webkit-(?:backdrop-filter|appearance|user-select)\s*:[^;}]+)(?:\s*;\s*\1)+")
if dupe.search(leg):
    fail("旧版 CSS 存在重复的 -webkit 前缀声明")
for p in ["assets/studio/css/base.css", "assets/studio/css/gate.css", "assets/studio/css/session.css", "assets/studio/css/theme.css", "assets/studio/css/views.css"]:
    t = read(p)
    if t and dupe.search(t):
        fail("studio CSS 存在重复 -webkit 前缀：" + p)
if '"Microsoft YaHei UI"' not in read("assets/studio/css/base.css"):
    fail("studio 字体栈缺 Microsoft YaHei UI（Windows 11）")
if "touch-action:manipulation" not in read("assets/studio/css/gate.css"):
    fail("studio 缺 touch-action:manipulation 兜底（gate.css）")

# 14. 全端适配守卫（所有电脑/平板尺寸 + 华为浏览器 / Safari / Edge / Chrome / 百度浏览器内核兜底）
for p in ("index.html", "studio/index.html", "math/index.html", "reading/index.html"):
    if "viewport-fit=cover" not in read(p):
        fail("入口缺 viewport-fit=cover（平板安全区）：" + p)
_bc = read("assets/studio/css/base.css")
if "--dvh:" not in _bc or "not (height: 100dvh)" not in _bc:
    fail("studio 缺 dvh 回退变量 --dvh / @supports not（旧 Safari / 旧 Chromium 内核）")
bare = re.compile(r"(?<![\w-])\d+(?:\.\d+)?dvh\b")
for p in ["assets/studio/css/base.css", "assets/studio/css/gate.css", "assets/studio/css/session.css", "assets/studio/css/theme.css", "assets/studio/css/views.css", "assets/studio/css/cloud.css"]:
    for ln, line in enumerate(read(p).split("\n"), 1):
        ls = line.lstrip()
        if "@supports" in line or ls.startswith("/*") or ls.startswith("*") or "--dvh:" in line:
            continue
        if bare.search(line) and "var(--dvh)" not in line:
            fail("studio CSS 残留裸 dvh（%s:%d）" % (p, ln))
if "__cuotiVhFit" not in read("assets/app.min.js"):
    fail("旧版缺 --vh100 实时可视高度补丁（app.min.js __cuotiVhFit）")
if "text-size-adjust: 100%" not in _bc or "-webkit-text-size-adjust:100%" not in read("assets/styles.min.css"):
    fail("缺 text-size-adjust 兜底（Safari iPadOS 横屏字号膨胀 / 百度浏览器）")
if not glob.glob("tests/fit_matrix.py"):
    fail("缺全尺寸多内核矩阵测试 tests/fit_matrix.py")

if issues:
    print("\n体检发现 %d 处问题：" % len(issues))
    for x in issues:
        print("  ·", x)
    sys.exit(1)
print("\n线上产物全量静态体检通过：14 项全绿")
