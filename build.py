#!/usr/bin/env python3
"""把 src/ 里的分片拼回整文件，压缩，再生成 /home /math /reading 三个入口。

源码按职责拆成 src/js/*.js、src/css/*.css、src/html/*.html，
按文件名排序拼接（所以前缀数字就是顺序）。改哪块就开哪个文件，
不用再在一个九千行的文件里翻。
"""
import os, re, json, shutil, subprocess, sys

# 2026-12-17：src 分片/旧模板与线上 assets 已长期分叉，线上页面和 bundle 都是直接维护的。
# 旧构建会把缺补丁的 site/ 生成出来，误发布等于把最近几十轮修复全部回滚。默认冻结。
if os.environ.get("CUOTI_LEGACY_BUILD") != "1":
    raise SystemExit("build.py 已冻结：不要再跑旧构建。线上直接维护根目录 assets/、index.html、home/math/reading/index.html 与 version.json；确需历史构建请显式设置 CUOTI_LEGACY_BUILD=1。")

SRC = os.path.dirname(os.path.abspath(__file__)) + "/"
OUT = SRC + "site/"
BUILD = SRC + "build/"
PAGES = ["home", "math", "reading"]
BASE = "https://phil0215.github.io/3brash"

def _find_esbuild():
    """PATH 优先，其次常见全局安装位置；都没有就明确报错，别留一个 /tmp 的软链坑。"""
    p = shutil.which("esbuild")
    if p:
        return p
    for c in ("/home/user/.npm-global/bin/esbuild", "/usr/local/bin/esbuild",
              "/opt/homebrew/bin/esbuild", os.path.expanduser("~/.local/bin/esbuild")):
        if os.path.isfile(c) and os.access(c, os.X_OK):
            return c
    raise SystemExit("没找到 esbuild。装一下：npm i -g esbuild（或放进 PATH），再跑本脚本。")

ESBUILD = _find_esbuild()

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

def warn_dup_globals(parts):
    """同一个 window.xxx 被两个以上分片赋值时，只有排序最后的那个生效。
    这种覆盖在编辑器里看不出来，只能在这里喊一声。"""
    own = {}
    for p in parts:
        s = open(SRC + "src/js/" + p, encoding="utf-8").read()
        for m in re.finditer(r'window\.([A-Za-z_$][\w$]*)\s*=', s):
            own.setdefault(m.group(1), [])
            if p not in own[m.group(1)]:
                own[m.group(1)].append(p)
    dup = {k: v for k, v in own.items() if len(v) > 1}
    if dup:
        print("  ! 同名 window 全局 %d 处（排序靠后的覆盖靠前的）:" % len(dup))
        for k in sorted(dup):
            print("    %-18s %s  => 生效: %s" % (k, " / ".join(dup[k]), dup[k][-1]))
    return len(dup)

js_parts = cat(SRC + "src/js/", ".js", BUILD + "app.js")
warn_dup_globals(js_parts)
css_parts = cat(SRC + "src/css/", ".css", BUILD + "styles.css")

config_parts = cat(SRC + "src/config/", ".js", BUILD + "config.js")
print_parts = cat(SRC + "src/print/", ".css", BUILD + "print.css")

os.makedirs(OUT + "assets", exist_ok=True)

# 产物统一进 assets/，根目录只留 index / 404 / version 三样
minify(BUILD + "app.js", "assets/app.min.js", "js")
minify(BUILD + "styles.css", "assets/styles.min.css", "css")
minify(BUILD + "print.css", "assets/print.min.css", "css")

# 配置拆成三份：考点库三百多条，改一条不用重新下载整包
CONFIG_PARTS = [("00-points", "points"), ("10-form", "form"), ("20-read", "read")]
for src_name, out_name in CONFIG_PARTS:
    minify(SRC + "src/config/" + src_name + ".js", "assets/config." + out_name + ".min.js", "js")

# 页面也拆成几段拼起来
html = ""
hd = SRC + "src/html/"
if os.path.isdir(hd):
    for p in sorted(f for f in os.listdir(hd) if f.endswith(".html")):
        html += open(hd + p, encoding="utf-8").read()
else:
    html = open(SRC + "index.html", encoding="utf-8").read()

html = html.replace('src="app.js', 'src="assets/app.min.js')
html = html.replace('href="styles.css', 'href="assets/styles.min.css')
html = html.replace('href="print.css', 'href="assets/print.min.css')
for _n in ("points", "form", "read"):
    html = html.replace('src="config.%s.js' % _n, 'src="assets/config.%s.min.js' % _n)

# 资源一律走站点绝对路径：路由把 /3brash/math/ 改成 /3brash/math 后，相对 ../assets 会解析到域名根，刷新或重试样式就丢
_SITE_PATH = "/" + BASE.split("/", 3)[3] + "/"
html = html.replace('href="assets/', 'href="' + _SITE_PATH + 'assets/')
html = html.replace('src="assets/', 'src="' + _SITE_PATH + 'assets/')

# ?v= 以前是手写在模板里的（CSS 一份、JS 一份，各自冻结在某个版本），
# 升版只改 BUILD 不改它 → 老访客从浏览器缓存里拿旧 CSS / 旧 app.min.js，
# 看起来就像"改了没生效"。这里统一拿 BUILD 覆盖，以后只改一处。
_bm = re.search(r'var BUILD\s*=\s*"([^"]+)"', html)
if _bm:
    html = re.sub(r'\?v=\d+', "?v=" + _bm.group(1), html)
else:
    raise SystemExit("01-head.html 里找不到 var BUILD")

def fix(h, page):
    h = h.replace('href="assets/', 'href="/%s/assets/' % BASE.split("/", 3)[3])
    h = h.replace('src="assets/', 'src="/%s/assets/' % BASE.split("/", 3)[3])
    # 子页面在 /3brash/home/ 下面，清单文件要往上跳一级才找得到
    site_path = "/" + BASE.split("/", 3)[3] + "/"
    h = h.replace('href="manifest.webmanifest"', 'href="%smanifest.webmanifest"' % site_path)
    h = h.replace('href="apple-touch-icon.png"', 'href="%sapple-touch-icon.png"' % site_path)
    h = h.replace('<link rel="canonical" href="%s/">' % BASE,
                  '<link rel="canonical" href="%s/%s">' % (BASE, page))
    return h

open(OUT + "index.html", "w", encoding="utf-8").write(html)

for p in PAGES:
    d = OUT + p + "/"
    os.makedirs(d, exist_ok=True)
    open(d + "index.html", "w", encoding="utf-8").write(fix(html, p))

# 只搬运行时真的要的两个大件；其余中间产物不再往站点根目录扔
for f in ("src/pagesize.js", "pdf.min.js", "pdf.worker.min.js"):
    if os.path.isfile(SRC + f):
        shutil.copy2(SRC + f, OUT + "assets/" + os.path.basename(f))

# 版本号留在根：页面靠 /version.json 判断有没有新版
shutil.copy2(SRC + "version.json", OUT + "version.json")

# 404 必须跳回本项目的 /<repo>/home，不能写死 "/home"：
# 这是 project site（挂在 /3brash/ 下），"/home" 会落到域名根目录 → 再 404 一次。
_SITE_PATH = "/" + BASE.split("/", 3)[3]          # /3brash
open(OUT + "404.html", "w", encoding="utf-8").write(
    '<!doctype html><meta charset="utf-8"><title>没有这个页面</title>'
    '<meta name="viewport" content="width=device-width,initial-scale=1">'
    '<script>(function(){var s=location.pathname.split("/").filter(Boolean);'
    'location.replace((s.length?"/"+s[0]:"")+"/home");})();</script>'
    '<p style="font:15px/1.7 -apple-system,\'HarmonyOS Sans SC\',sans-serif;padding:40px">'
    '这个地址没有东西，<a href="' + _SITE_PATH + '/">回错题卡首页</a>。</p>'
)

# 清单文件：没有它就"添加到主屏幕"用不了；分享出去也只是一条裸链接。
# 图标用 SVG（Chrome/Edge 认，Safari 会退化成截图），别再为一张 PNG 卡住流程。
_ICON = (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">'
    '<rect width="512" height="512" rx="112" fill="#f5f2ea"/>'
    '<rect x="88" y="70" width="336" height="372" rx="20" fill="#fff" '
    'stroke="#ddd6c6" stroke-width="6"/>'
    '<text x="256" y="330" font-size="210" font-family="serif" text-anchor="middle" '
    'fill="#1a1a1a">错</text>'
    '</svg>'
)
open(OUT + "icon.svg", "w", encoding="utf-8").write(_ICON)
os.makedirs(OUT + "icons", exist_ok=True)
for _f in ("icon-192.png", "icon-512.png", "icon-maskable.png", "apple-touch-icon.png"):
    if os.path.isfile(SRC + "src/icons/" + _f):
        shutil.copy2(SRC + "src/icons/" + _f, OUT + ("icons/" if _f.startswith("icon-") else "") + _f)
json.dump({
    "name": "错题本",
    "short_name": "错题本",
    "description": "一道题一页纸。错题存在本机，打开就能看。",
    "lang": "zh-CN",
    "start_url": "./",
    "scope": "./",
    "display": "standalone",
    "background_color": "#f5f2ea",
    "theme_color": "#f5f2ea",
    "icons": [
        {"src": "icons/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any"},
        {"src": "icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any"},
        {"src": "icons/icon-maskable.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"},
        {"src": "icon.svg", "sizes": "any", "type": "image/svg+xml"}
    ]
}, open(OUT + "manifest.webmanifest", "w", encoding="utf-8"), ensure_ascii=False, indent=2)

print("built: %d js + %d css + %d config + %d print → site/  (%s)" % (len(js_parts), len(css_parts), len(config_parts), len(print_parts), ", ".join(PAGES)))

# 产物补丁：有些修复没法在 src 层表达（譬如 print 样式非阻塞、标签收敛），
# 打完直接作用于 site/，随产物一起发布，不用每次人工重打。
_rp = SRC + "tools/repatch.py"
if os.path.isfile(_rp):
    import subprocess as _sp
    _r = _sp.run([sys.executable, _rp, OUT], capture_output=True, text=True)
    print("--- repatch ---")
    print((_r.stdout or "").strip() or "(no output)")
    if _r.returncode != 0:
        print("repatch exit:", _r.returncode)
