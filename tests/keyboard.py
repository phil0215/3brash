# -*- coding: utf-8 -*-
"""模拟手机软键盘：把 visualViewport 高度假装成 460，
   看考点联想弹层是不是还留在"看得见的那块"里。
   无头环境没有真键盘，只能这样验；真机还得再点一次。"""
import asyncio, os, sys
from playwright.async_api import async_playwright

BASE = os.environ.get("CUOTI_BASE", "http://127.0.0.1:8433")
KB_H = 460

MOCK = """
(() => {
  const fake = {
    height: %d, width: 390, offsetTop: 0, offsetLeft: 0, scale: 1,
    addEventListener(){}, removeEventListener(){}
  };
  Object.defineProperty(window, "visualViewport", { value: fake, configurable: true });
})();
""" % KB_H


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/local/bin/chromium", args=["--no-sandbox"])
        c = await b.new_context(viewport={"width": 390, "height": 844},
                                is_mobile=True, has_touch=True, locale="zh-CN")
        await c.add_init_script(MOCK)
        pg = await c.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:120]))
        await pg.goto(BASE + "/math/", wait_until="networkidle")
        await pg.wait_for_timeout(1100)

        inp = pg.locator('input[data-text$=":point"]').first
        # 真机上键盘一弹，浏览器会把输入框滚进可视区；无头不会，这里手动还原那一步
        await inp.evaluate("e => e.scrollIntoView({block:'center'})")
        await pg.wait_for_timeout(250)
        await inp.click()
        await inp.type("斜", delay=40)
        await pg.wait_for_timeout(450)

        n = await pg.locator(".pt-pop .pt-it").count()
        box = await pg.evaluate("""() => {
          const p = document.querySelector('.pt-pop');
          if (!p || p.hidden) return null;
          const r = p.getBoundingClientRect();
          return {top: Math.round(r.top), bottom: Math.round(r.bottom)};
        }""")
        ok1 = n > 0
        ok2 = bool(box) and box["bottom"] <= KB_H + 6 and box["top"] >= 0
        print(("PASS" if ok1 else "FAIL"), " 键盘弹起时联想还能出来（%d 条）" % n)
        print(("PASS" if ok2 else "FAIL"), " 弹层留在可视区里", box, "可视高", KB_H)
        print(("PASS" if not errs else "FAIL"), " 没有 JS 错", errs[:1])
        await b.close()
        return 0 if (ok1 and ok2 and not errs) else 1


sys.exit(asyncio.run(main()))
