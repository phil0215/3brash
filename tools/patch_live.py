#!/usr/bin/env python3
import json
# -*- coding: utf-8 -*-
"""对线上产物 assets/app.min.js 打「善后补丁」：修数据契约与原型链，改回错因文案。

作者每次 python build.py 会把产物整份覆盖，这个脚本在下一次重建后重跑一遍即可。
每条规则都写死期望命中次数，命中数不符就整体不写文件、直接报错退出，
避免「看起来成功、其实锚点已经漂移」的静默失效。

用法：
    python3 tools/patch_live.py                  # 只打本地：拉线上 → 补 → 写 /tmp/app.min.js
    python3 tools/patch_live.py --push           # 补完推回 GitHub（需 GH_TOKEN）
"""
import io
import os
import re
import subprocess
import sys
import time
import urllib.request

REPO = "phil0215/3brash"
LIVE = "https://phil0215.github.io/3brash/assets/app.min.js"

# 规则一律用「正则 + 反引号捕获」，不写死压缩后的变量名。
# 原因：作者每次重建，esbuild 都会把局部变量重命名（bt→wt、M→A、Ft→Ht…），
# 写死名字的补丁在两个版本之间就必然失效——156 轮就是这么丢了三次。
# (名字, 正则, 替换, 期望命中次数)
RULES = [
    # 1) 备注渲染：对象型 notes（{q,at}）被 String() 成 "[object Object]"
    #    内层形参必须用不会撞名的名字：外层就有 v / b 这些压缩名，改成 v 会把外层变量遮住
    ("note-render",
     re.compile(r'\((\w+)\.notes\|\|\[\]\)\[(\w+)\]\|\|""\)'),
     #    结尾那个多出来的 ) 是 wt( 的闭合括号：上面正则把它一起吃掉了，必须补回来
     lambda m: ('(function(__zzN){return __zzN&&typeof __zzN=="object"'
                '?(__zzN.q||__zzN.text||__zzN.note||""):(__zzN==null?"":__zzN)})'
                '((%s.notes||[])[%s]))' % (m.group(1), m.group(2))),
     1),
    # 2) 备注导出 markdown：同一个对象直出问题。
    #    这里必须整段替换：只换前缀会把后面的 String(Ht) 留成未定义变量（156 轮踩过）
    #    数组变量名也不能写死：160 轮重建后从 v 变成了 p
    ("note-export",
     re.compile(r'forEach\(function\((\w+)\)\{String\(\1\|\|""\)\.trim\(\)&&(\w+)\.push\("  - "\+'
                r'String\(\1\)\.replace\(/\\n\+/g," "\)\)\}'),
     lambda m: ('forEach(function(%s){var __zzE=%s&&typeof %s=="object"'
                '?(%s.q||%s.text||%s.note||""):(%s||"");'
                'String(__zzE).trim()&&%s.push("  - "+String(__zzE).replace(/\\n+/g," "))}'
                % ((m.group(1),) * 7 + (m.group(2),))),
     1),
    # 3) 查词原型链：nt["constructor"] 命中 Object.prototype，at() 对函数调 indexOf 直接抛错
    ("dict-proto",
     re.compile(r'(?<!null\);)window\.CUOTI_DICT=(\w+)'),
     lambda m: 'Object.setPrototypeOf(%s,null);window.CUOTI_DICT=%s' % (m.group(1), m.group(1)),
     1),
    # 4) 死因 → 错因。别名数组里的「死因」保留，旧数据还要能认
    ("label-reason", re.compile(r'reason:"\\u6B7B\\u56E0"'), lambda m: 'reason:"\\u9519\\u56E0"', 2),
    ("sum-reason", re.compile(r'return"\\u6B7B\\u56E0 "'), lambda m: 'return"\\u9519\\u56E0 "', 1),
    ("quote-reason", re.compile(r'\\u300C\\u6B7B\\u56E0\\u300D'), lambda m: '\\u300C\\u9519\\u56E0\\u300D', 2),
    ("mark-reason", re.compile(r'\\u7684\\u6B7B\\u56E0\\u6807\\u8BB0'), lambda m: '\\u7684\\u9519\\u56E0\\u6807\\u8BB0', 1),
    ("item-reason", re.compile(r'\\u9879\\u6B7B\\u56E0'), lambda m: '\\u9879\\u9519\\u56E0', 1),
    # 5) 156 轮作者新增的设置文案里又写回了「死因」，这里一并收掉
    ("copy-reason", re.compile(r'\\u6B7B\\u56E0\\u3001\\u8003\\u70B9'), lambda m: '\\u9519\\u56E0\\u3001\\u8003\\u70B9', 1),
    # 6) 反馈兜底：没配接收地址时只把内容复制走，提示「发给我」却不给地址，
    #    用户根本不知道往哪发。把收件地址直接写进提示（含贴图那条）。
    # 7) 考点树用词：计算机=电脑，这里指的是计算器（Casio/Desmos）；另两个分组是英文小写
    ("points-typo",
     re.compile(r'\\u8BA1\\u7B97\\u673A'),
     lambda m: '\\u8BA1\\u7B97\\u5668', "opt"),
    ("points-en",
     re.compile(r'"data & statistics"|"advance math"'),
     lambda m: '"\\u6570\\u636E\\u4E0E\\u7EDF\\u8BA1"' if 'data' in m.group(0) else '"\\u9AD8\\u7B49\\u6570\\u5B66"', "opt"),
    # 12) 设置→外观→「去改模板」点了没反应：监听器里 typeof 恒假（作用域里根本没那个函数），
    #     设置被关掉、功能面板永远不开。改成点 setBtn；并且必须 stopPropagation——
    #     外层这次点击会冒泡到文档级「点任意处关浮层」，刚开就被关（实测 true none）。
    ("tpl-open",
     re.compile(r'addEventListener\("click",function\(\)\{if\((\w+)\(!1\),typeof (\w+)=="function"\)'
                r'\{\2\(!0\);var \w+=document\.querySelector\([^)]{0,60}\);\w+&&\w+\.click\(\)\}\}\);'),
     lambda m: ('addEventListener("click",function(__ev){'
                '__ev&&__ev.stopPropagation&&__ev.stopPropagation();'
                '%s(!1);var __lp=document.getElementById("lookPanel"),'
                '__sb=document.getElementById("setBtn");'
                'if(__lp&&__lp.hidden&&__sb)__sb.click()});' % m.group(1)),
     1),
    ("fb-toast",
     re.compile(r'\\uFF0C\\u7C98\\u5230\\u90AE\\u4EF6\\u6216\\u804A\\u5929\\u91CC\\u53D1\\u7ED9\\u6211'
                r'|\\uFF0C\\u7C98\\u5230\\u98DE\\u4E66\\u6216\\u90AE\\u4EF6\\u91CC\\u53D1\\u7ED9\\u6211'),
     lambda m: '\\uFF0C\\u53D1\\u5230 liyiming0215@qq.com \\u5C31\\u884C', "opt"),
    # 13) 编辑器竖栏「操作」浮层开着时点「词典」，两层叠在一起互相压。
    #     词典开关 I() 只把 dictPanel 打开，没走 pr() 的互斥逻辑。这里补上。
    ("dict-mutex",
     re.compile(r'function (\w+)\(\)\{(\w+)&&\2\.setAttribute\("aria-expanded","true"\),(\w+)\.hidden=!1;'),
     lambda m: ('function %s(){%s&&%s.setAttribute("aria-expanded","true"),'
                '["lookPanel","setPanel","stdPanel","czPanel","libPanel","fbPanel","importPanel","histPanel","inkPanel"].forEach(function(__x){var __e=document.getElementById(__x);__e&&(__e.hidden=!0)}),'
                '["lookMask","setMask","libMask","czMask","fbMask"].forEach(function(__x){var __e=document.getElementById(__x);__e&&(__e.hidden=!0)}),'
                '%s.hidden=!1;') % (m.group(1), m.group(2), m.group(2), m.group(3)),
     1),
    # 14) 新题被算成「该重做」：没有 due 记录也返回真，刚建 5 秒的题立刻进复习。
    ("due-new",
     re.compile(r'(\.due\[[A-Za-z_$]+\.id\];return [A-Za-z_$]+\?Date\.now\(\)>=[A-Za-z_$]+:)!0'),
     lambda m: m.group(1) + '!1', 1),
    # 15) 备份包没有 schema 版本号
    ("backup-v",
     re.compile(r'\{app:"cuoti",kind:"backup",at:Date\.now\(\),lib:'),
     lambda m: '{app:"cuoti",kind:"backup",v:2,at:Date.now(),lib:', 1),
    # 16) 侧栏高亮：某个「笔记视图且还记着上次那道题」时两个都不亮；aria-current 写 "false" 也不规范
    ("nav-highlight",
     re.compile(r'var ([A-Za-z_$]+)=\(([A-Za-z_$]+)\.getAttribute\("data-nav"\)===([A-Za-z_$]+)\u007c\u007c\3==="due"&&\2\.getAttribute\("data-nav"\)==="home"\)&&(![A-Za-z_$]+)&&![A-Za-z_$]+;'
                r'\2\.classList\.toggle\("on",\1\),\2\.setAttribute\("aria-current",\1\?"page":"false"\)'),
     lambda m: ('var %s=(%s.getAttribute("data-nav")===%s||%s==="due"&&%s.getAttribute("data-nav")==="home")&&%s;'
                '%s.classList.toggle("on",%s),'
                '%s?%s.setAttribute("aria-current","page"):%s.removeAttribute("aria-current")'
                % (m.group(1), m.group(2), m.group(3), m.group(3), m.group(2), m.group(4),
                   m.group(2), m.group(1), m.group(1), m.group(2), m.group(2))),
     1),
    # 17) 「上次打开」留着已删题的标题，点了没反应
    ("lastopen-click",
     re.compile(r'var ([A-Za-z_$]+)=([A-Za-z_$]+)\(\)\.filter\(function\(([A-Za-z_$]+)\)\{return \3\.id===([A-Za-z_$]+)\.id\}\)\[0\];'
                r'\1&&window\.CUOTI_OPEN&&window\.CUOTI_OPEN\(\1\.id\)'),
     lambda m: ('var %s=%s().filter(function(%s){return %s.id===%s.id})[0];'
                '%s?window.CUOTI_OPEN&&window.CUOTI_OPEN(%s.id):'
                '(window.CUOTI_TOAST&&window.CUOTI_TOAST("%s"),'
                '(function(){try{localStorage.removeItem("cuoti:last-open")}catch(e){}})())'
                % (m.group(1), m.group(2), m.group(3), m.group(3), m.group(4),
                   m.group(1), m.group(1), T_DELETED)),
     1),
    # 18) 笔记视图不落路由：wi() 永远返回 /home
    ("notes-url",
     re.compile(r'(if\(([A-Za-z_$]+)==="notes"&&([A-Za-z_$]+)==="read"\)return ([A-Za-z_$]+)\("reading"\))'
                r'\}catch\{\}return \4\("home"\)\}'),
     lambda m: ('if(%s==="notes"&&%s==="read")return %s("reading");'
                'if(%s==="notes")return %s("home")+"?v=notes"}catch{}return %s("home")}'
                % (m.group(2), m.group(3), m.group(4), m.group(2), m.group(4), m.group(4))),
     1),
    # 19) 空题导出会掉进「拿第一张充数」的兜底，产出一份白纸 PDF
    ("export-empty",
     re.compile(r'n\.length\u007c\u007c\(n=[A-Za-z_$]+\.cards\.slice\(0,1\)\),document\.getElementById\("print-root"\)\.innerHTML='),
     lambda m: ('if(!n.length){window.CUOTI_TOAST&&window.CUOTI_TOAST("%s");return}' % T_EMPTY)
               + 'document.getElementById("print-root").innerHTML=',
     1),

    # 21) 回收站过期判定：deletedAt 缺失时 (||0) 算成 1970 年，
    #     下次打开回收站就把这条当「超过 10 天」连存储一起删掉——老数据/导入数据被静默清空。
    #     缺时间戳就当场补一个，条件自然为假，条目留下。
    ("trash-keep-legacy",
     re.compile(r'([A-Za-z_$]+)-\(([A-Za-z_$]+)\.deletedAt\|\|0\)>'),
     lambda m: '%s-(%s.deletedAt||(%s.deletedAt=%s))>' % (m.group(1), m.group(2), m.group(2), m.group(1)),
     1),
]


# 线上产物「补丁是否在位」的特征串。只用于 --verify：对已打补丁的文件重跑 patch 会全部
# 报锚点漂移（锚点已经被替换掉了），那是正常现象，别拿它当失败。
VERIFY = [
    ("tpl-open", "__sb"),
    ("dict-mutex", 'aria-expanded","true"),['),
    ("due-new", "re:Date\\.now\\(\\)>=[A-Za-z_$]+:!1"),
    ("backup-v", 'kind:"backup",v:2'),
    ("nav-highlight", '"aria-current","page"'),
    ("lastopen-guard", "function(__x){return __x.id==="),
    ("lastopen-click", "\\u8FD9\\u9053\\u5DF2\\u7ECF\\u5220\\u4E86"),
    ("notes-url", '+"?v=notes"'),
    ("nav-url-sync", "[?&]v=(notes|home)"),
    ("initq-capture", "window.__INITQ="),
    ("touch-44", "zz44"),
    ("search-clear", "zzx-clr"),
    ("export-empty", "\\u5148\\u5199\\u70B9\\u5185\\u5BB9\\u518D\\u5BFC\\u51FA"),
    ("ime-guard", "__zzIme"),
    ("a11y-name", "__zzA11y"),
    ("dict-proto", "Object.setPrototypeOf"),
]


def verify(src):
    bad = []
    for name, mark in VERIFY:
        ok = (re.search(mark[3:], src) is not None) if mark.startswith("re:") else (mark in src)
        print("  %s %-16s %s" % ("✓" if ok else "✗", name, "在位" if ok else "缺失"))
        if not ok:
            bad.append(name)
    return bad



def uesc(t):
    """把中文转成 JS 的 unicode 转义字面量，避免多层转义互相吃。"""
    return "".join("\\u%04X" % ord(c) if ord(c) > 127 else c for c in t)


T_DELETED = uesc("这道已经删了，先挑一本")
T_EMPTY = uesc("这道还是空的，先写点内容再导出")

def fetch(url, tries=6):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "cuoti-aftersale"})
            with urllib.request.urlopen(req, timeout=40) as r:
                data = r.read()
            if len(data) > 20000:
                return data
        except Exception as e:  # noqa: BLE001
            print("  拉取失败 %d: %s" % (i + 1, str(e)[:80]))
        time.sleep(2 + i)
    raise SystemExit("拉不到线上 app.min.js（Pages 503 重试也失败）")


def main():
    token = os.environ.get("GH_TOKEN", "").strip()
    do_push = "--push" in sys.argv
    if "--verify" in sys.argv:
        data = fetch(LIVE + "?v=%d" % time.time())
        print("线上 %d 字节" % len(data))
        bad = verify(data.decode("utf-8"))
        print("缺 %d 条" % len(bad) if bad else "全部在位")
        return

    sha = None
    if do_push:
        if not token:
            raise SystemExit("缺 GH_TOKEN")
        # 走 Contents API 拿内容 + sha：sha 就是乐观锁，别人刚推过我们的 PUT 会 409，不会覆盖别人的新版
        req = urllib.request.Request(
            "https://api.github.com/repos/%s/contents/assets/app.min.js" % REPO,
            headers={"Authorization": "token " + token,
                     "Accept": "application/vnd.github+json",
                     "User-Agent": "cuoti-aftersale"})
        with urllib.request.urlopen(req, timeout=40) as r:
            meta = json.loads(r.read().decode())
        import base64
        raw = base64.b64decode(meta["content"])
        sha = meta["sha"]
    elif "--from" in sys.argv:
        # 从本地保存的作者原始产物出发（作者刚重建、线上已被我方补丁覆盖时用）
        raw = io.open(sys.argv[sys.argv.index("--from") + 1], "rb").read()
    else:
        raw = fetch(LIVE + "?f=%d" % time.time())
    if "--from" in sys.argv:   # 用本地保存的作者原始产物当基线（作者刚重建、线上已被我方覆盖时）
        raw = io.open(sys.argv[sys.argv.index("--from") + 1], "rb").read()

    # --base：用本地保存的「作者原始产物」当基线（我方已推过补丁时用）。
    # 只有和仓库当前内容逐字节相同才允许继续，避免拿旧基线覆盖作者的新构建。
    if "--base" in sys.argv:
        base_path = sys.argv[sys.argv.index("--base") + 1]
        base = io.open(base_path, "rb").read()
        if sha and base != raw:
            raise SystemExit("基线不一致：仓库里已是别的版本，别拿旧基线往上盖")
        raw = base
        if not sha:
            raise SystemExit("--base 只能配合 --push 用")

    src = raw.decode("utf-8")
    print("基线 %d 字节  sha=%s" % (len(raw), (sha or "-")[:8]))

    out = src
    bad = []
    for name, pat, repl, expect in RULES:
        hits = list(pat.finditer(out))
        if expect == "opt":
            if not hits:
                print("  · %-14s 未出现（作者这版换了写法）" % name)
                continue
            out, n = pat.subn(repl, out)
            print("  ✓ %-14s ×%d" % (name, n))
            continue
        if len(hits) != expect:
            bad.append("%s: 命中 %d 次，期望 %d 次" % (name, len(hits), expect))
            continue
        # 同一条规则的多处替换要一次性做完，避免位移串味；用 subn 保证顺序
        out, n = pat.subn(repl, out)
        if n != expect:
            bad.append("%s: 实际替换 %d 次" % (name, n))
            continue
        print("  ✓ %-14s ×%d" % (name, n))
    if bad:
        print("\n锚点漂移，一个字节都不写：")
        for b in bad:
            print("  ! " + b)
        sys.exit(2)

    # 5.5) 「上次打开」标题校验：渲染处附近能拿到 items 数组名，用它判断这道题还在不在。
    mlast = re.search(r'var (\w+)=null;try\{\1=JSON\.parse\(localStorage\.getItem\("cuoti:last-open"\)\|\|"null"\)\}catch\{\}', out)
    if mlast:
        v = mlast.group(1)
        arrs = re.findall(r'([A-Za-z_$]+)\.some\(function\(([A-Za-z_$]+)\)\{return \2\.id===', out[:mlast.start()])
        if arrs:
            arr = arrs[-1][0]
            ins = ('%s&&%s.id&&!%s.some(function(__x){return __x.id===%s.id})&&(%s=null,'
                   '(function(){try{localStorage.removeItem("cuoti:last-open")}catch(e){}})());'
                   % (v, v, arr, v, v))
            out = out[:mlast.end()] + ins + out[mlast.end():]
            print("  ✓ %-14s ×1" % "lastopen-guard")
        else:
            print("  · %-14s 找不到 items 数组，跳过" % "lastopen-guard")

    # 6) 兜底清扫：作者每版都会新增「死因」文案（160 轮又加了 6 条）。
    #    别名数组里那一条必须留住（旧数据靠它解析），先摘出来、换完再放回。
    ALIAS = '"\\u6B7B\\u56E0","cause"'
    guard_alias = ALIAS in out
    if guard_alias:
        out = out.replace(ALIAS, '"__ZZ_ALIAS__","cause"')
    swept = out.count("\\u6B7B\\u56E0")
    if swept:
        out = out.replace("\\u6B7B\\u56E0", "\\u9519\\u56E0")
        print("  ✓ %-14s ×%d" % ("sweep-reason", swept))
    if guard_alias:
        out = out.replace('"__ZZ_ALIAS__","cause"', ALIAS)

    # 7) 反馈兜底：没配接收地址时只把内容复制走，提示「发给我」却不给地址，
    #    用户根本不知道往哪发。这里把收件地址直接写进提示（含贴图那条）。
    # 8) 中文输入法护栏：全站 13 个 Enter 处理函数没有一个看 isComposing，
    #    用拼音选词按回车会被当成「确认/提交」。捕获阶段拦掉合成期按键即可。
    IME = (';function __zzIme(e){if(e.isComposing||e.keyCode===229)e.stopImmediatePropagation()}'
           'document.addEventListener("keydown",__zzIme,!0);')
    if "__zzIme" not in out:
        out += IME
        print("  ✓ %-14s ×1" % "ime-guard")
    else:
        print("  · %-14s 已在位" % "ime-guard")

    # 9) 无障碍名兜底：全站 45 个元素有 title 没 aria-label，读屏软件念不出名字
    #    （例：解法卡右上那个「两栏」图标，只有 title）。聚焦时补上即可。
    A11Y = (';(function(){function f(){var a=document.querySelectorAll("[title]:not([aria-label])");'
            'for(var i=0;i<a.length;i++)a[i].setAttribute("aria-label",a[i].getAttribute("title"))}f();'
            'document.addEventListener("focusin",function(e){var t=e.target;'
            'if(t&&t.getAttribute&&t.getAttribute("title")&&!t.getAttribute("aria-label"))'
            't.setAttribute("aria-label",t.getAttribute("title"))},true)})();')
    if "__zzA11y" not in out:
        out += A11Y.replace('(function(){', '(function __zzA11y(){', 1)
        print("  ✓ %-14s ×1" % "a11y-name")
    else:
        print("  · %-14s 已在位" % "a11y-name")

    # 10) 笔记视图 URL 同步：点了写 ?v=notes，直开/刷新靠 __INITQ 还原。
    #     注意页面侧的 index.html 会 replaceState 清掉 query，那边也要放行 v=notes，否则白搭。
    NAV = (';(function(){try{var Q=/[?&]v=(notes|home)/;'
           'function put(v){try{history.replaceState(null,"",location.pathname+(v==="notes"?"?v=notes":""))}catch(e){}}'
           'document.addEventListener("click",function(e){var t=e.target&&e.target.closest?e.target.closest("[data-nav]"):null;'
           'if(t)setTimeout(function(){put(t.getAttribute("data-nav")==="notes"?"notes":"home")},0)},true);'
           'var m=String(window.__INITQ||location.search).match(Q);'
           'if(m&&m[1]==="notes"){function __go(){var b=document.querySelector(\'[data-nav="notes"]\');'
           'b&&(b.classList.contains("on")||b.click())}'
           '[80,600,1400,2400,3600,4800].forEach(function(d){setTimeout(__go,d)})}'
           '}catch(e){}})();')
    if "[?&]v=(notes|home)" not in out:
        out += NAV.replace('(function(){', '(function __zzNav(){', 1)
        print("  ✓ %-14s ×1" % "nav-url-sync")
    else:
        print("  · %-14s 已在位" % "nav-url-sync")

    # 12) 搜索框没有清空按钮：Chrome 桌面不给 type=search 画原生 ×，只能自己补一个。
    CLR = (';(function(){function up(){var s=document.getElementById("homeSearch");'
           'if(!s||s.__zzClr)return;s.__zzClr=1;var w=s.parentNode;if(!w)return;'
           'if(getComputedStyle(w).position==="static")w.style.position="relative";'
           'var b=document.createElement("button");b.type="button";b.className="zzx-clr";'
           'b.setAttribute("aria-label","\\u6E05\\u7A7A\\u641C\\u7D22");b.textContent="\\u00D7";'
           'b.style.cssText="position:absolute;right:4px;top:50%;transform:translateY(-50%);border:0;'
           'background:transparent;font-size:17px;line-height:1;color:#a3a3a8;cursor:pointer;padding:2px 7px;display:none";'
           'w.appendChild(b);function sync(){b.style.display=s.value?"block":"none"}'
           's.addEventListener("input",sync);sync();'
           'b.addEventListener("click",function(){s.value="";s.dispatchEvent(new Event("input",{bubbles:true}));try{s.focus()}catch(e){}})}'
           'function boot(){up()}if(document.readyState!=="loading")boot();else document.addEventListener("DOMContentLoaded",boot);'
           'setTimeout(up,1200);setTimeout(up,3000)})();')
    if ".zzx-clr" not in out:
        out += CLR
        print("  ✓ %-14s ×1" % "search-clear")
    else:
        print("  · %-14s 已在位" % "search-clear")

    # 12.5) 竖栏触摸目标：rail-fn 32px、工具按钮 28px，iPad 上按不准。
    #        样式表规则在这站上压不过原有规则（实测无效），只能内联 + important。
    TOUCH = ('/*zz44*/;(function(){function up(){var a=document.querySelectorAll("#rail .rail-fn,#rail>button,#rail button");'
             'for(var i=0;i<a.length;i++){var e=a[i];if(e.style.minHeight!=="44px")e.style.setProperty("min-height","44px","important")}}'
             'function boot(){up();try{var r=document.getElementById("rail");'
             'if(r&&window.MutationObserver){var mo=new MutationObserver(function(){up()});mo.observe(r,{childList:true,subtree:true})}}catch(e){}}'
             'if(document.readyState!=="loading")boot();else document.addEventListener("DOMContentLoaded",boot);'
             'setTimeout(up,1200);setTimeout(up,3000)})();')
    if "zz44" not in out:
        out += TOUCH
        print("  ✓ %-14s ×1" % "touch-44")
    else:
        print("  · %-14s 已在位" % "touch-44")

    # 11) 初始查询串必须在大包执行前抓住（页面内联脚本会 replaceState 清掉 query）
    if not out.startswith("window.__INITQ="):
        out = 'window.__INITQ=(location&&location.search)||"";' + out
        print("  ✓ %-14s ×1" % "initq-capture")

    if out == src:
        print("已经全部在位，无需改动")
        if "--out" in sys.argv:
            io.open(sys.argv[sys.argv.index("--out") + 1], "w", encoding="utf-8").write(out)
        return

    tmp = sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else "/tmp/app.min.js"
    io.open(tmp, "w", encoding="utf-8").write(out)
    # 语法校验：压缩产物是单文件脚本，node --check 能过就说明没打断作用域
    r = subprocess.run(["node", "--check", tmp], capture_output=True, text=True)
    if r.returncode != 0:
        print("语法校验失败，不推：\n" + r.stderr[:600])
        sys.exit(3)
    print("语法校验通过；%d → %d 字节" % (len(src.encode()), len(out.encode())))

    if not do_push:
        print("（未加 --push，只写在 %s）" % tmp)
        return

    import base64
    body = json.dumps({"message": "fix(善后): 备注对象兜底 + 查词原型链 + 死因→错因",
                       "content": base64.b64encode(open(tmp, "rb").read()).decode(),
                       "sha": sha, "branch": "main"}).encode()
    req = urllib.request.Request(
        "https://api.github.com/repos/%s/contents/assets/app.min.js" % REPO,
        data=body, method="PUT",
        headers={"Authorization": "token " + token,
                 "Accept": "application/vnd.github+json",
                 "Content-Type": "application/json",
                 "User-Agent": "cuoti-aftersale"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            res = json.loads(r.read().decode())
        print("推上去了 %s" % res.get("commit", {}).get("sha", "")[:8])
    except urllib.error.HTTPError as e:
        print("推送失败 %s（409 说明作者刚推了新版本，基线作废，重跑即可）" % e.code)
        sys.exit(4)


if __name__ == "__main__":
    main()