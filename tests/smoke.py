#!/usr/bin/env python3
"""
错题本冒烟测试：把每次改完必须人工点一遍的东西写成脚本。
用法： 先起本地服务（site/ 根，8433），再 python3 tests/smoke.py
只依赖 playwright + chromium，失败不阻塞，只报哪一条挂了。
"""
import asyncio, os, os, sys

BASE = os.environ.get("CUOTI_BASE", "http://127.0.0.1:8433")
CHROME = "/usr/local/bin/chromium"
results = []


def ok(name, cond, extra=""):
    results.append((name, bool(cond), extra))
    print(("PASS  " if cond else "FAIL  ") + name + (("  ← " + str(extra)) if (extra and not cond) else ""))


async def new_page(browser, w=1440, h=900, mobile=False):
    ctx = await browser.new_context(
        viewport={"width": w, "height": h}, locale="zh-CN",
        is_mobile=mobile, has_touch=mobile, accept_downloads=True)
    pg = await ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
    await pg.goto(BASE + "/home/", wait_until="networkidle")
    # 线上是 GitHub Pages，首次拉 CDN 常常比本地慢一拍；
    # CUOTI_SLOW=1 时把固定等待拉长，别把网络慢当成产品 bug。
    await pg.wait_for_timeout(1600 if os.environ.get("CUOTI_SLOW") else 700)
    return ctx, pg, errs


async def make_card(pg, title):
    # 空态时右下角那颗"＋"是藏起来的（中间已经有一个"新建一道"，两个入口
    # 干同一件事）。所以先看空态按钮在不在，没有再用右下角那颗。
    empty = pg.locator(".m2-empty-btn")
    if await empty.count() and await empty.first.is_visible():
        await empty.first.click()
    else:
        await pg.wait_for_selector("#newBtn", state="visible", timeout=20000)
        await pg.click("#newBtn")
    await pg.wait_for_timeout(350)
    await pg.fill("#newTitle", title)
    await pg.click("#newOk")
    await pg.wait_for_timeout(1100)


async def main():
    from playwright.async_api import async_playwright
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])

        # ---------- 1. 首页 / 新建 / 表头折叠 ----------
        ctx, pg, errs = await new_page(b)
        await pg.locator(".fitem[data-folder='math']").first.click()
        await pg.wait_for_timeout(400)
        ok("首页空态有引导", "这里还空着" in await pg.inner_text(".m2-empty"))

        await make_card(pg, "2025 年 12 月 亚洲 A 卷 M1")
        ok("新卡表头默认展开", "open" in await pg.get_attribute(".doc-head", "class"))
        await pg.locator('[data-pick="srcType"]').first.select_option("td")
        await pg.wait_for_timeout(450)
        ok("换题目类型后表头仍展开", "open" in await pg.get_attribute(".doc-head", "class"))
        ok("换类型后字段跟着换", await pg.locator('[data-pick="unitNo"]').count() == 1)

        await pg.click(".doc-fold-x")
        await pg.wait_for_timeout(400)
        ok("收起后给缺项提示", "还差" in await pg.inner_text(".doc-miss"))
        await pg.fill(".c-point input", "对称轴 x=-b/2a")
        await pg.wait_for_timeout(900)

        # ---------- 2. 首页列表摘要 ----------
        await pg.goto(BASE + "/home/", wait_until="networkidle")
        await pg.wait_for_timeout(800)
        await pg.locator(".fitem[data-folder='math']").first.click()
        await pg.wait_for_timeout(500)
        snip = await pg.inner_text(".msnip") if await pg.locator(".msnip").count() else ""
        ok("列表第二行显示考点", "对称轴" in snip, snip)

        # ---------- 3. 拖拽进文件夹 ----------
        await pg.click("#sideAdd")
        await pg.wait_for_timeout(350)
        await pg.keyboard.type("专项夹")
        await pg.keyboard.press("Enter")
        await pg.wait_for_timeout(400)
        await pg.locator(".fitem[data-folder='math']").first.click()
        await pg.wait_for_timeout(400)
        row = pg.locator(".mitem").first
        rb = await row.bounding_box()
        fb = await pg.locator(".fitem", has_text="专项夹").first.bounding_box()
        await pg.mouse.move(rb["x"] + rb["width"] * 0.4, rb["y"] + 16)
        await pg.mouse.down()
        await pg.mouse.move(rb["x"] + 40, rb["y"] + 20, steps=4)
        await pg.mouse.move(fb["x"] + fb["width"] / 2, fb["y"] + fb["height"] / 2, steps=10)
        await pg.mouse.up()
        await pg.wait_for_timeout(700)
        await pg.locator(".fitem", has_text="专项夹").first.click()
        await pg.wait_for_timeout(500)
        ok("拖进文件夹", await pg.locator(".mitem").count() == 1)
        ok("没报 JS 错", not errs, errs)
        await ctx.close()

        # ---------- 4. 手机：底栏 / 竖栏 / 空槽 ----------
        ctx, pg, errs = await new_page(b, 390, 844, True)
        await make_card(pg, "手机冒烟")
        bar = await pg.evaluate("()=>{const b=document.querySelector('.bar');const r=b.getBoundingClientRect();"
                                "return {y:Math.round(r.y),dir:getComputedStyle(b).flexDirection,h:Math.round(r.height)}}")
        ok("手机底栏横排贴在底部", bar["dir"] == "row" and bar["y"] > 700 and bar["h"] >= 50, bar)
        rail_w = await pg.evaluate("()=>Math.round(document.querySelector('.rail').getBoundingClientRect().width)")
        ok("手机竖栏瘦到 52", rail_w <= 56, rail_w)
        slot_h = await pg.evaluate("()=>Math.round(document.querySelector('.slot').getBoundingClientRect().height)")
        ok("手机空槽不超过 130", slot_h <= 130, slot_h)
        two = await pg.evaluate("""()=>{const it=document.querySelector('.mitem');
            if(!it) return true;
            const i=it.querySelector('.mmain > i'), s=it.querySelector('.msnip');
            if(!i||!s) return true;
            return Math.abs(i.getBoundingClientRect().top - s.getBoundingClientRect().top) < 6;}""")
        ok("手机列表第二行合成一行", two)
        await pg.click("#rail .bar .expwrap .btn")
        await pg.wait_for_timeout(400)
        mvis = await pg.evaluate("""()=>{const m=document.querySelector('#rail .bar .menu');const r=m.getBoundingClientRect();
            return m.hidden?false:(document.elementFromPoint(r.x+30,r.y+20)||{}).closest?m.contains(document.elementFromPoint(r.x+30,r.y+20)):false}""")
        ok("手机导出菜单不被裁", mvis)
        ok("手机没报 JS 错", not errs, errs)
        await ctx.close()

        # ---------- 5. 错因库 ----------
        ctx, pg, errs = await new_page(b)
        await pg.click("#czBtn")
        await pg.wait_for_timeout(600)
        ok("错因库冷启动有引导", "还没记过错因" in await pg.inner_text("#causeDetail"))
        await pg.fill("#cpQ", "2024年3月亚洲")
        await pg.wait_for_timeout(500)
        n = await pg.locator("#causePapers .cp-item").count()
        ok("错因库搜得到亚洲卷", n >= 2, n)
        await pg.locator("#causePapers .cp-item").first.click()
        await pg.wait_for_timeout(400)
        await pg.fill("#cpQ", "")
        await pg.wait_for_timeout(500)
        ok("选中后卷子留在列表", await pg.locator("#causePapers .cp-item").count() >= 1)
        # 最近打开：分组存在，且同一套卷子不重复出现
        await pg.evaluate("""()=>{
          localStorage.setItem('cuoti:causes:v1', JSON.stringify({
            'p:2025年12月亚洲A卷':{'粗心问题|读题|题目信息遗漏/看错':{n:2,notes:[]}}}));
          localStorage.setItem('cuoti:paper-last:v1',
            JSON.stringify({'2025年12月亚洲A卷':1700000003000}));}""")
        await pg.reload(wait_until="networkidle")
        await pg.wait_for_timeout(600)
        await pg.click("#czBtn")
        await pg.wait_for_timeout(500)
        txt = await pg.locator("#causePapers").inner_text()
        ok("最近打开分组会出现", "最近打开" in txt)
        ok("卷子在左列只出现一次", txt.count("2025年12月亚洲A卷") == 1, txt.count("2025年12月亚洲A卷"))
        ok("错因库没报 JS 错", not errs, errs)
        await ctx.close()

        # ---------- 5b. 手机错因库：一屏一栏、能走到明细 ----------
        ctx, pg, errs = await new_page(b, 390, 844, True)
        await pg.evaluate("""()=>{localStorage.setItem('cuoti:causes:v1', JSON.stringify(
            {'p:2025年12月亚洲A卷':{'粗心问题|读题|题目信息遗漏/看错':{n:2,notes:[]}}}))}""")
        await pg.reload(wait_until="networkidle")
        await pg.wait_for_timeout(600)
        await pg.evaluate("()=>window.openCausePanel(true)")
        await pg.wait_for_timeout(700)
        h = await pg.evaluate("()=>Math.round(document.getElementById('causePanel').getBoundingClientRect().height)")
        ok("手机错因库铺满屏", h >= 700, h)
        print("DBG", pg.url, await pg.evaluate("()=>document.getElementById('causePanel').dataset.step"),
              await pg.evaluate("()=>document.querySelectorAll('#causePapers .cp-item').length"),
              (await pg.evaluate("()=>document.getElementById('causePapers').innerText"))[:60])
        await pg.locator("#causePapers .cp-item").first.click()
        await pg.wait_for_timeout(450)
        await pg.locator("#causeCats .cc-item").first.click()
        await pg.wait_for_timeout(450)
        step = await pg.evaluate("()=>document.getElementById('causePanel').dataset.step")
        ok("手机错因库能走到明细", step == "detail", step)
        w = await pg.evaluate("()=>Math.round(document.querySelector('#causePanel .cd-item').getBoundingClientRect().width)")
        ok("手机明细占满宽度", w > 300, w)
        ok("手机明细有卷名面包屑", "2025年12月亚洲A卷" in await pg.inner_text("#causeDetail"))
        await pg.click("#causeBack")
        await pg.wait_for_timeout(350)
        ok("返回是退一步不是退出", await pg.evaluate("()=>!document.getElementById('causePanel').hidden"))
        ok("手机错因库没报 JS 错", not errs, errs)
        await ctx.close()

        # ---------- 5c. 错因库：导出、最近时间、深色纸内文字 ----------
        ctx, pg, errs = await new_page(b)
        await pg.evaluate("""()=>{const now=Date.now();
          localStorage.setItem('cuoti:causes:v1', JSON.stringify({
            'p:2025年12月亚洲A卷':{'粗心问题|读题|题目信息遗漏/看错':{n:2,notes:['第1题漏单位'],t:now-86400000*2}}}));}""")
        await pg.reload(wait_until="networkidle")
        await pg.wait_for_timeout(600)
        await pg.click("#czBtn")
        await pg.wait_for_timeout(500)
        await pg.click("#causeRank")
        await pg.wait_for_timeout(400)
        rk = await pg.inner_text(".rk-row")
        ok("排行写了最近一次", "最近" in rk, rk[:40])
        try:
            async with pg.expect_download(timeout=15000) as dl:
                await pg.evaluate("()=>window.CUOTI_EXPORT_CAUSE()")
            dd = await dl.value
            pth = "/tmp/3brash_cause.md"
            await dd.save_as(pth)
            body = open(pth, encoding="utf-8").read()
            ok("错因库能导出 Markdown", body.startswith("# 错因库") and "题目信息遗漏" in body)
        except Exception as e:
            ok("错因库能导出 Markdown", False, str(e)[:60])
        # 一键复制（手机在下载目录里翻 .md 太费劲）
        await pg.evaluate("()=>{window.__cp='';try{navigator.clipboard.writeText=function(t){window.__cp=t;return Promise.resolve()}}catch(e){}}")
        await pg.click(".co-copy")
        await pg.wait_for_timeout(300)
        cp = await pg.evaluate("()=>window.__cp")
        ok("错因库能一键复制", cp.startswith("# 错因库"))
        # 加卷子：手机上不能弹 prompt（各家内置浏览器会直接吞掉）
        # 排行模式下左列是藏起来的，先退出来重新进一次
        await pg.reload(wait_until="networkidle"); await pg.wait_for_timeout(900)
        await pg.evaluate("()=>window.openCausePanel(true)"); await pg.wait_for_timeout(500)
        await pg.click("#cpAdd")
        await pg.wait_for_timeout(350)
        ok("加卷子是原地输入框", await pg.locator("#cpNew").count() == 1)
        await pg.fill("#cpNew", "2026年3月国际A卷")
        await pg.keyboard.press("Enter")
        await pg.wait_for_timeout(500)
        left = await pg.inner_text("#causePapers")
        ok("新卷子进得了左列", "2026年3月国际A卷" in left)
        await pg.click("#cpAdd"); await pg.wait_for_timeout(300)
        await pg.fill("#cpNew", "2026年3月国际A卷")
        await pg.keyboard.press("Enter"); await pg.wait_for_timeout(400)
        left2 = await pg.inner_text("#causePapers")
        ok("同一套加两次不会重复", left2.count("2026年3月国际A卷") == 1)

        await ctx.close()

        # 深色：纸是白的，纸里的字必须是深的
        ctx, pg, errs = await new_page(b)
        await pg.evaluate("()=>localStorage.setItem('cuoti:look:v1', JSON.stringify({theme:'dark'}))")
        await pg.goto(BASE + "/math/", wait_until="networkidle")
        await pg.wait_for_timeout(900)
        lum = await pg.evaluate("""()=>{const e=document.querySelector('.c-draft .c-h > span');
          if(!e) return 999; const m=getComputedStyle(e).color.match(/\d+/g);
          return (parseInt(m[0])*0.299 + parseInt(m[1])*0.587 + parseInt(m[2])*0.114);}""")
        ok("深色下白纸里是深字", lum < 130, round(lum))
        await ctx.close()

        # 手机阅读模式下「标准」不能被竖栏精简藏掉（那是评分标准唯一入口）
        ctx, pg, errs = await new_page(b, mobile=True)
        await pg.goto(BASE + "/reading/", wait_until="networkidle")
        await pg.wait_for_timeout(1500)
        std_vis = await pg.evaluate("""() => {
          const b = document.querySelector('#rail .rail-fn-std') || document.querySelector('#stdBtn');
          return !!b && b.offsetParent !== null;
        }""")
        ok("手机阅读模式还能打开「标准」", std_vis)
        await ctx.close()

        # ---------- 5d. 编辑页里直接到回收站 / 设置 ----------
        ctx, pg, errs = await new_page(b)
        await pg.goto(BASE + "/math/", wait_until="networkidle")
        await pg.wait_for_timeout(900)
        await pg.evaluate("()=>document.getElementById('topTrash').click()")
        await pg.wait_for_timeout(450)
        opened = await pg.evaluate("()=>!document.getElementById('libPanel').hidden")
        ok("编辑页能直接开回收站", opened)
        await pg.evaluate("()=>document.getElementById('libClose').click()")
        await pg.wait_for_timeout(300)
        await pg.evaluate("()=>document.getElementById('topSet').click()")
        await pg.wait_for_timeout(450)
        set_open = await pg.evaluate("()=>{const p=document.getElementById('setPanel');return p&&!p.hidden}")
        ok("编辑页能直接开设置", set_open)
        ok("编辑页没报 JS 错", not errs, (errs[:1] or [""])[0])
        await ctx.close()

        # ---------- 5.5 切模板，题型要跟着换 ----------
        # 这一条是补的：前面 38 条只验「能建卡 / 能存 / 能导出」，
        # 没有任何一条问过「切到阅读以后列表里还有没有 TD」。
        ctx, pg, errs = await new_page(b)
        await pg.evaluate("()=>{const b=document.getElementById('newBtn');if(b)b.click()}")
        await pg.wait_for_timeout(700)
        math_types = await pg.evaluate("()=>[...document.querySelectorAll('#newDoc .pp-c')].map(b=>b.textContent.trim())")
        ok("数学模板有 TD 没有语法", ("TD" in math_types) and ("语法" not in math_types), math_types)
        await pg.click('#npTplRow .ntpl[data-tpl="read"]')
        await pg.wait_for_timeout(450)
        read_types = await pg.evaluate("()=>[...document.querySelectorAll('#newDoc .pp-c')].map(b=>b.textContent.trim())")
        ok("阅读模板没有 TD", ("TD" not in read_types) and ("训练" in read_types), read_types)
        hint = await pg.evaluate("()=>document.getElementById('newPaperHint').textContent")
        ok("切阅读后说明文字跟着换", "阅读：" in hint, hint[:30])

        # 阅读卡里不该混进数学的词（这轮修的是「草稿纸」「TD」这类）
        await pg.fill("#newTitle", "阅读词检查")
        await pg.click("#newOk")
        await pg.wait_for_timeout(1600)
        heads = await pg.evaluate("()=>[...document.querySelectorAll('.c-h')].map(e=>e.textContent.replace(/\\s+/g,'')).join('|')")
        ok("阅读卡上没有「草稿纸」", "草稿纸" not in heads, heads[:60])
        ok("阅读卡上没有 TD 分组", "TD" not in heads, heads[:60])
        body_txt = await pg.evaluate("()=>document.body.innerText")
        ok("阅读页不出现 Desmos", "Desmos" not in body_txt, "")
        await ctx.close()

        # ---------- 6. 导出 PDF ----------
        ctx, pg, errs = await new_page(b)
        await make_card(pg, "导出冒烟 2025 年 12 月 亚洲 A 卷")
        await pg.fill(".c-point input", "曲线与方程")
        await pg.wait_for_timeout(800)
        await pg.click("#rail .bar .expwrap .btn")
        await pg.wait_for_timeout(400)
        try:
            async with pg.expect_download(timeout=60000) as dl:
                await pg.locator("#rail .bar .menu .mi, #rail .bar .menu button").first.click()
            d = await dl.value
            path = "/tmp/3brash_smoke.pdf"
            await d.save_as(path)
            ok("导出 PDF", os.path.getsize(path) > 20000, os.path.getsize(path))
        except Exception as e:
            ok("导出 PDF", False, str(e)[:80])
        await ctx.close()
        await b.close()

    bad = [r for r in results if not r[1]]
    print("\n%d 条，%d 挂" % (len(results), len(bad)))
    sys.exit(1 if bad else 0)


asyncio.run(main())
