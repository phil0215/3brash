#!/usr/bin/env python3
"""把 src/ 里的分片拼回整文件，压缩，再生成 /home /math /reading 三个入口。

源码按职责拆成 src/js/*.js、src/css/*.css、src/html/*.html，
按文件名排序拼接（所以前缀数字就是顺序）。改哪块就开哪个文件，
不用再在一个九千行的文件里翻。
"""
import os, re, shutil, subprocess

SRC = os.path.dirname(os.path.abspath(__file__)) + "/"
OUT = SRC + "site/"
BUILD = SRC + "build/"
PAGES = ["home", "math", "reading"]
BASE = "https://phil0215.github.io/cuoti"

ESBUILD = shutil.which("esbuild") or "/home/user/.npm-global/bin/esbuild"

def cat(dirpath, ext, out):
    if not os.path.isdir(dirpath):
        raise SystemExit("少了目录：" + dirpath)
    parts = sorted(f for f in os.listdir(dirpath) if f.endswith(ext))
    if not parts:
        raise SystemExit("目录是空的：" + dirpath)
    with open(out, "w", encoding="utf-8") as o:
        for p in parts:
            o.write(open(dirpath + p, encoding="utf-8").read())
    return parts

def minify(path, out, kind):
    cmd = [ESBUILD, path, "--minify", "--outfile=" + OUT + out]
    if kind == "js":
        cmd += ["--target=es2019"]
    subprocess.run(cmd, check=True, capture_output=True)

os.makedirs(OUT, exist_ok=True)
os.makedirs(BUILD, exist_ok=True)

js_parts = cat(SRC + "src/js/", ".js", BUILD + "app.js")
css_parts = cat(SRC + "src/css/", ".css", BUILD + "styles.css")

config_parts = cat(SRC + "src/config/", ".js", BUILD + "config.js")
print_parts = cat(SRC + "src/print/", ".css", BUILD + "print.css")

minify(BUILD + "app.js", "app.min.js", "js")
minify(BUILD + "config.js", "config.min.js", "js")
minify(BUILD + "styles.css", "styles.min.css", "css")
minify(BUILD + "print.css", "print.min.css", "css")

# 页面也拆成几段拼起来
html = ""
hd = SRC + "src/html/"
if os.path.isdir(hd):
    for p in sorted(f for f in os.listdir(hd) if f.endswith(".html")):
        html += open(hd + p, encoding="utf-8").read()
else:
    html = open(SRC + "index.html", encoding="utf-8").read()

html = html.replace('src="app.js', 'src="app.min.js').replace('src="config.js', 'src="config.min.js')
html = html.replace('href="styles.css', 'href="styles.min.css').replace('href="print.css', 'href="print.min.css')

# ?v= 以前是手写在模板里的（CSS 一份、JS 一份，各自冻结在某个版本），
# 升版只改 BUILD 不改它 → 老访客从浏览器缓存里拿旧 CSS / 旧 app.min.js，
# 看起来就像"改了没生效"。这里统一拿 BUILD 覆盖，以后只改一处。
_bm = re.search(r'var BUILD\s*=\s*"([^"]+)"', html)
if _bm:
    html = re.sub(r'\?v=\d+', "?v=" + _bm.group(1), html)
else:
    raise SystemExit("01-head.html 里找不到 var BUILD")

def fix(h, page):
    h = h.replace('href="styles.min.css', 'href="../styles.min.css')
    h = h.replace('href="print.min.css', 'href="../print.min.css')
    h = h.replace('src="config.min.js', 'src="../config.min.js')
    h = h.replace('src="app.min.js', 'src="../app.min.js')
    h = h.replace('<link rel="canonical" href="%s/">' % BASE,
                  '<link rel="canonical" href="%s/%s">' % (BASE, page))
    return h

open(OUT + "index.html", "w", encoding="utf-8").write(html)

for p in PAGES:
    d = OUT + p + "/"
    os.makedirs(d, exist_ok=True)
    open(d + "index.html", "w", encoding="utf-8").write(fix(html, p))

for f in os.listdir(SRC):
    if f in ("site", "build", "src", "build.py", "push.py", "index.html") or f.endswith(".py"):
        continue
    src = SRC + f
    if os.path.isfile(src):
        shutil.copy2(src, OUT + f)

open(OUT + "404.html", "w", encoding="utf-8").write(
    '<!doctype html><meta charset="utf-8"><title>没有这个页面</title>'
    '<script>location.replace("/home")</script>'
)

print("built: %d js + %d css + %d config + %d print → site/  (%s)" % (len(js_parts), len(css_parts), len(config_parts), len(print_parts), ", ".join(PAGES)))
