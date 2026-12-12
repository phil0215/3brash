#!/usr/bin/env python3
"""造一组混合数据（一张带图、两张不带）并截图，供本轮视觉复核反复使用。"""
import asyncio, sys
from playwright.async_api import async_playwright

BASE = "http://127.0.0.1:8433"
IMG = "/tmp/q.png"


async def seed(pg, titles):
    for i, t in enumerate(titles):
        await pg.goto(BASE + "/home/?n=%d" % i, wait_until="networkidle")
        await pg.wait_for_timeout(700)
        loc = pg.locator(".m2-empty-btn")
        if await loc.count() and await loc.first.is_visible():
            await loc.first.click()
        else:
            await pg.wait_for_selector("#newBtn", state="visible", timeout=15000)
            await pg.click("#newBtn")
        await pg.wait_for_timeout(420)
        await pg.fill("#newTitle", t)
        await pg.click("#newOk")
        await pg.wait_for_timeout(850)
        if i == 0:
            await pg.locator(".sheet .c-draft .slot").first.click()
            await pg.wait_for_timeout(320)
            await pg.locator("#fileInput").set_input_files(IMG)
            await pg.wait_for_timeout(2100)
            for _ in range(3):
                if await pg.locator("#askMask:not([hidden])").count():
                    await pg.click("#askYes")
                    await pg.wait_for_timeout(560)
                else:
                    break
            await pg.evaluate("()=>document.getElementById('saveBtn').click()")
            await pg.wait_for_timeout(1700)
    await pg.goto(BASE + "/home/?final=1", wait_until="networkidle")
    await pg.wait_for_timeout(1700)


async def main():
    w = int(sys.argv[1]) if len(sys.argv) > 1 else 1440
    h = int(sys.argv[2]) if len(sys.argv) > 2 else 900
    out = sys.argv[3] if len(sys.argv) > 3 else "q10/seed.png"
    mobile = w <= 620
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/local/bin/chromium", args=["--no-sandbox"])
        c = await b.new_context(viewport={"width": w, "height": h}, locale="zh-CN",
                                is_mobile=mobile, has_touch=mobile, device_scale_factor=2 if mobile else 1)
        pg = await c.new_page()
        await seed(pg, ["2025年12月 亚洲A卷 Q3", "2025年10月 北美B卷 Q7", "2025年8月 亚太卷 Q11"])
        print(await pg.evaluate("""()=>[...document.querySelectorAll('.mitem')].map(r=>({
            t:r.querySelector('b').textContent, img:!!r.querySelector('img.mthumb'),
            h:Math.round(r.getBoundingClientRect().height),
            x:Math.round(r.querySelector('b').getBoundingClientRect().x)}))"""))
        await pg.screenshot(path=out)
        await b.close()

asyncio.run(main())
