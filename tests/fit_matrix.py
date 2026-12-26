#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""全尺寸多内核适配矩阵测试（1.0.5.22 起）。
覆盖所有电脑 / 平板尺寸（横竖屏、高 DPI 缩放后的有效视口、超宽屏）；按产品要求不含手机尺寸。
对主界面断言：零横向溢出、零脚本报错。
用法：python3 tests/fit_matrix.py （需要 playwright；可用 CHROMIUM 环境变量指定内核路径）
"""
import functools, http.server, os, socket, socketserver, sys, threading, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VIEWPORTS = [
    (768, 1024), (810, 1080), (820, 1180), (834, 1194), (1024, 1366),
    (1024, 768), (1080, 810), (1180, 820), (1194, 834), (1366, 1024),
    (1280, 720), (1280, 800), (1366, 768), (1440, 900), (1536, 864), (1600, 900),
    (1920, 1080), (1920, 1200), (2240, 1400), (2560, 1440), (2560, 1600), (3840, 2160), (3440, 1440),
    (853, 533), (911, 600), (1024, 600), (1093, 614), (1180, 640), (1707, 960),
]

def card(cid):
    return {"id": cid, "doc": {}, "images": {"draft": [], "blank": [], "solution": [], "solution2": [], "board": []},
            "reasons": ["\u6ca1\u601d\u8def"], "solMode": "image", "sol2Mode": "image", "solMigrated": 1, "ink": {"p1": "", "p2": ""},
            "text": {"point": "\u4e8c\u6b21\u51fd\u6570", "solution": "\u5148\u6c42\u5bf9\u79f0\u8f74\uff0c\u518d\u4ee3\u5165\u6c42\u9876\u70b9", "solution2": "",
                     "improve": "\u591a\u7ec3", "answer": "C", "wrong": "\u6284\u9519\u7b26\u53f7", "reasonOther": ""}}

def seed_lib():
    data = {"grade": "Grade 11", "unit": "Unit 3", "srcType": "real", "year": "2024", "month": "5",
            "paper": "\u4e9a\u6d32 A \u5377", "cards": [card("c1"), card("c2")]}
    return {"items": [{"id": "doc1", "mode": "math", "title": "\u4e8c\u6b21\u51fd\u6570\u9519\u9898\u672c",
                        "updated": int(time.time() * 1000), "tag": "\u9519\u56e0 \u6ca1\u601d\u8def", "pc": 2,
                        "peek": "\u4e8c\u6b21\u51fd\u6570", "folder": "", "thumb": "", "data": data}], "causes": None}

SEED = """async (lib)=>{ await new Promise((res,rej)=>{ const r=indexedDB.open('cuoti',1); r.onupgradeneeded=()=>{ if(!r.result.objectStoreNames.contains('kv')) r.result.createObjectStore('kv'); }; r.onsuccess=()=>{ const db=r.result; const tx=db.transaction('kv','readwrite'); const st=tx.objectStore('kv'); st.put(lib,'lib:local'); st.put(lib.items[0].data,'item:doc1'); tx.oncomplete=()=>res(); tx.onerror=()=>rej(tx.error); }; r.onerror=()=>rej(r.error); }); }"""
OVER = "()=>{const iw=innerWidth,de=document.documentElement;return {sw:de.scrollWidth,bs:document.body?document.body.scrollWidth:0,iw};}"

def main():
    with socket.socket() as s0:
        s0.bind(("127.0.0.1", 0)); port = s0.getsockname()[1]
    parent = os.path.dirname(ROOT); base = os.path.basename(ROOT)
    class H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    class S(socketserver.ThreadingTCPServer):
        allow_reuse_address = True; daemon_threads = True
    httpd = S(("127.0.0.1", port), functools.partial(H, directory=parent))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    pre = "/3brash" if base == "3brash" else "/" + base
    setups = [("legacy-home", pre + "/index.html", None),
              ("math-edit", pre + "/math/index.html?embed=1", "open"),
              ("reading-edit", pre + "/reading/index.html?embed=1", "open"),
              ("studio-home", pre + "/studio/index.html", "guest"),
              ("studio-notebook", pre + "/studio/index.html#/notebook?mode=math", "guest"),
              ("studio-settings", pre + "/studio/index.html#/settings", "guest")]
    bad, errs = [], []
    with sync_playwright() as p:
        exe = os.environ.get("CHROMIUM") or ("/usr/local/bin/chromium" if os.path.exists("/usr/local/bin/chromium") else None)
        b = p.chromium.launch(args=["--no-sandbox"], executable_path=exe) if exe else p.chromium.launch(args=["--no-sandbox"])
        ctx = b.new_context(viewport={"width": 1280, "height": 800}); pg = ctx.new_page()
        pg.on("pageerror", lambda e: errs.append(str(e)[:120]))
        pg.goto("http://127.0.0.1:%d%s" % (port, pre + "/math/index.html?embed=1"))
        pg.evaluate(SEED, seed_lib())
        for name, url, act in setups:
            pg.set_viewport_size({"width": 1280, "height": 800})
            pg.goto("http://127.0.0.1:%d%s" % (port, url)); pg.wait_for_timeout(600)
            if act == "open":
                pg.evaluate("()=>{const x=document.querySelector('[data-open]'); if(x) x.click();}"); pg.wait_for_timeout(450)
            elif act == "guest":
                pg.evaluate("()=>{const x=document.querySelector('[data-gate-guest]'); if(x) x.click();}"); pg.wait_for_timeout(450)
            for w, h in VIEWPORTS:
                pg.set_viewport_size({"width": w, "height": h}); pg.wait_for_timeout(180)
                r = pg.evaluate(OVER)
                if r["sw"] > r["iw"] + 2 or r["bs"] > r["iw"] + 2:
                    bad.append("%s @%dx%d: sw=%s body=%s / iw=%d" % (name, w, h, r["sw"], r["bs"], r["iw"]))
        b.close()
    httpd.shutdown()
    print("视口矩阵：%d 个尺寸 × %d 个主界面；横向溢出 %d 处，脚本报错 %d 条" % (len(VIEWPORTS), len(setups), len(bad), len(errs)))
    for x in bad[:30]: print("  ·", x)
    for x in errs[:10]: print("  !", x)
    if bad or errs: sys.exit(1)
    print("全尺寸适配矩阵通过")

if __name__ == "__main__":
    main()
