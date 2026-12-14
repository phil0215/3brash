#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
verify.py —— 不是冒烟，是验收。

smoke.py 那 48 条测的是「元素在不在」：
有个 #exportBtn、有个 .sheet、点一下不报错。全绿，但软件可以到处是错的。

这个文件测的是「出来对不对」：
A4 是不是真 A4、300dpi 是不是真 300、写在里面的字有没有被裁掉、
首页写的大小是不是硬盘上的大小。每一条都是这十几轮里真实错过的。

跑法：python3 tests/verify.py
"""
import gzip, json, os, re, subprocess, sys, tempfile
from playwright.sync_api import sync_playwright

BASE = "http://127.0.0.1:8433"
CHROME = "/usr/local/bin/chromium"
TMP = tempfile.mkdtemp(prefix="cuoti-verify-")
ok, fail = [], []


def check(name, cond, detail=""):
    (ok if cond else fail).append((name, detail))
    print(("  OK   " if cond else "  FAIL ") + name + (("  " + detail) if detail and not cond else ""))


def pdfinfo(path):
    if not os.path.exists(path):
        return {}
    out = subprocess.run(["pdfinfo", path], capture_output=True, text=True).stdout
    d = {}
    m = re.search(r"Pages:\s+(\d+)", out)
    if m: d["pages"] = int(m.group(1))
    m = re.search(r"Page size:\s+([\d.]+) x ([\d.]+)", out)
    if m: d["w"], d["h"] = float(m.group(1)), float(m.group(2))
    return d


def pdftext(path):
    if not os.path.exists(path):
        return ""
    return subprocess.run(["pdftotext", path, "-"], capture_output=True, text=True).stdout


def pdfimg(path):
    if not os.path.exists(path):
        return []
    out = subprocess.run(["pdfimages", "-list", path], capture_output=True, text=True).stdout
    return [l.split() for l in out.splitlines() if re.match(r"^\s+\d+\s+\d+\s+image", l)]


def newpage(b, w=1440, h=900):
    ctx = b.new_context(viewport={"width": w, "height": h}, accept_downloads=True)
    pg = ctx.new_page()
    return ctx, pg


def exp_pdf(pg, path, mode="pdf"):
    with pg.expect_download(timeout=30000) as d:
        pg.click("#exportBtn")
        pg.wait_for_timeout(450)
        pg.click("[data-mode='%s']" % mode)
    d.value.save_as(path)


def main():
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])

        # ---- 1. 单卡导出：真 A4、够 300dpi、空值不印
        print("[1] 单卡导出 PDF")
        ctx, pg = newpage(b)
        pg.goto(BASE + "/math", wait_until="load"); pg.wait_for_timeout(1400)
        pg.locator(".sheet [contenteditable]").nth(1).click()
        pg.keyboard.insert_text("顶点公式记成 -b/2a 的相反数，符号全反。")
        pg.wait_for_timeout(700)
        f1 = TMP + "/one.pdf"
        exp_pdf(pg, f1)
        i1 = pdfinfo(f1)
        check("页盒是 A4（595.28 x 841.89）", abs(i1.get("w", 0) - 595.28) < 1 and abs(i1.get("h", 0) - 841.89) < 1,
              str(i1))
        imgs = pdfimg(f1)
        wpx = int(imgs[0][3]) if imgs else 0
        check("整页图 >= 2400px 宽（≥290dpi）", wpx >= 2400, "w=%d" % wpx)
        t1 = pdftext(f1)
        check("页头没把空值印成破折号", "—" not in t1.replace("-\u00a0", ""), repr(t1[:60]))
        check("写进去的字在纸上", "相反数" in t1, repr(t1[:80]))
        ctx.close()

        # ---- 2. 一次加 4 张只写 1 张：只导 1 页
        print("[2] 空卡不导出")
        ctx, pg = newpage(b)
        pg.goto(BASE + "/math", wait_until="load"); pg.wait_for_timeout(1400)
        pg.click("#addBtn"); pg.click("#addBtn"); pg.click("#addBtn"); pg.wait_for_timeout(900)
        pg.locator(".sheet [contenteditable]").nth(0).click()
        pg.keyboard.insert_text("只有第一张写了字")
        pg.wait_for_timeout(800)
        f2 = TMP + "/blank.pdf"
        exp_pdf(pg, f2)
        check("4 张卡只写 1 张 → 1 页", pdfinfo(f2).get("pages") == 1, str(pdfinfo(f2)))
        ctx.close()

        # ---- 3. 超长文本：切页不丢字
        print("[3] 超页切片不丢内容")
        ctx, pg = newpage(b)
        pg.goto(BASE + "/math", wait_until="load"); pg.wait_for_timeout(1400)
        LONG = "这道题我一开始把顶点公式记成了 -b/2a 的相反数，代进去算出 x=2 但符号搞反，导致整个图像平移方向全错。" * 28
        pg.locator(".sheet [contenteditable]").nth(1).click()
        pg.keyboard.insert_text(LONG)
        pg.wait_for_timeout(1100)
        f3 = TMP + "/long.pdf"
        exp_pdf(pg, f3)
        i3 = pdfinfo(f3)
        t3 = pdftext(f3)
        keep = len(re.findall(r"[相反数符号搞导致整图平移方向全错代进去算出但]", t3))
        check("长文本会分页（>=2 页）", i3.get("pages", 0) >= 2, str(i3))
        check("文字层没丢（提取 >= 80% 输入）", len(t3) >= len(LONG) * 0.8, "%d/%d" % (len(t3), len(LONG)))
        check("每页都还是 A4", abs(i3.get("w", 0) - 595.28) < 1 and abs(i3.get("h", 0) - 841.89) < 1, str(i3))
        ctx.close()

        # ---- 4. 首页大小是真字节
        print("[4] 大小按真字节")
        ctx, pg = newpage(b)
        pg.goto(BASE + "/math", wait_until="load"); pg.wait_for_timeout(1400)
        pg.locator(".sheet [contenteditable]").nth(0).click()
        pg.keyboard.insert_text("测试中文大小，这一段全是汉字，用来对比字符数和真字节。")
        pg.wait_for_timeout(1700)
        r = pg.evaluate("""()=>{
          const it=(window.CUOTI_LIB.items||[])[0]; if(!it) return null;
          const s=JSON.stringify(it.data||{});
          return {bytes:it.bytes, blob:new Blob([s]).size, chars:s.length};
        }""")
        check("bytes == Blob.size", bool(r) and r["bytes"] == r["blob"], str(r))
        check("bytes 不是字符数", bool(r) and r["bytes"] != r["chars"], str(r))
        ctx.close()

        # ---- 5. 回收站保留创建日期与大小
        print("[5] 回收站保留元信息")
        ctx, pg = newpage(b)
        pg.goto(BASE + "/math", wait_until="load"); pg.wait_for_timeout(1400)
        pg.locator(".sheet [contenteditable]").nth(0).click()
        pg.keyboard.insert_text("回收站要记住这条多大、什么时候建的")
        pg.wait_for_timeout(1700)
        before = pg.evaluate("()=>{const i=(window.CUOTI_LIB.items||[])[0]||{};return {id:i.id,created:i.created,bytes:i.bytes}}")
        pg.evaluate("()=>{window.CUOTI_DEL(window.CUOTI_LIB.items[0].id);return 1}")
        pg.wait_for_timeout(600)
        try:
            pg.wait_for_selector("#askYes", timeout=4000)
            pg.click("#askYes")
        except Exception as e:
            print("    (ask 没弹出来:", e, ")")
        pg.wait_for_timeout(900)
        t = pg.evaluate("()=>{const x=(window.CUOTI_LIB.trash||[])[0]||{};return {created:x.created,bytes:x.bytes}}")
        check("回收站里有 created", bool(t.get("created")), str(t))
        check("回收站里有 bytes", bool(t.get("bytes")), str(t))
        ctx.close()

        # ---- 6. 820 侧栏不截断
        print("[6] 820 侧栏文字完整")
        ctx, pg = newpage(b, 820, 1180)
        pg.goto(BASE + "/home", wait_until="load"); pg.wait_for_timeout(1300)
        r = pg.evaluate("""()=>{
          const el=[...document.querySelectorAll('.fitem b, .fitem span')].find(e=>e.textContent.includes('数学错题本'));
          if(!el) return null;
          return {sw:el.scrollWidth, cw:el.clientWidth, t:el.textContent.trim()};
        }""")
        check("「数学错题本」没被截（sw<=cw）", bool(r) and r["sw"] <= r["cw"] + 1, str(r))
        ctx.close()

        # ---- 7. 空值下拉框说人话
        print("[7] 空选项显示「不限」")
        ctx, pg = newpage(b)
        pg.goto(BASE + "/math", wait_until="load"); pg.wait_for_timeout(1400)
        r = pg.evaluate("""()=>{
          const s=[...document.querySelectorAll('.doc-sel')];
          const empty=s.filter(e=>e.value==='').map(e=>e.options[0].textContent.trim());
          return {n:s.length, empty:empty};
        }""")
        check("没有空选项写着「—」", bool(r) and all(x != "—" for x in r["empty"]), str(r))
        check("空选项都是「不限」", bool(r) and all(x == "不限" for x in r["empty"]), str(r))
        ctx.close()

        # ---- 8. A5 页盒
        print("[8] A5 纸型页盒")
        ctx, pg = newpage(b)
        pg.goto(BASE + "/math", wait_until="load"); pg.wait_for_timeout(900)
        pg.evaluate("""()=>{var k='cuoti:look:v1';var L=JSON.parse(localStorage.getItem(k)||'{}');L.paper='A5';localStorage.setItem(k,JSON.stringify(L));}""")
        pg.reload(wait_until="load"); pg.wait_for_timeout(1400)
        pg.locator(".sheet [contenteditable]").nth(0).click()
        pg.keyboard.insert_text("A5")
        pg.wait_for_timeout(600)
        f8 = TMP + "/a5.pdf"
        exp_pdf(pg, f8)
        i8 = pdfinfo(f8)
        check("A5 页盒 419.53 x 595.28", abs(i8.get("w", 0) - 419.53) < 1 and abs(i8.get("h", 0) - 595.28) < 1, str(i8))
        imgs8 = pdfimg(f8)
        w8 = int(imgs8[0][3]) if imgs8 else 0
        check("A5 图也 >= 1700px（≈300dpi）", w8 >= 1700, "w=%d" % w8)
        ctx.close()

        # ---- 9. 备份不是一个空壳
        print("[9] 备份带全字段")
        ctx, pg = newpage(b)
        pg.goto(BASE + "/home/", wait_until="load"); pg.wait_for_timeout(1200)
        pg.evaluate("""()=>{
          const L=window.CUOTI_LIB;
          L.items=[{id:"b1",mode:"math",title:"备份测试",created:1700000000000,updated:1734000000000,
            opened:1734000000000,bytes:4096,peek:"先配方",thumb:"",folder:"fA",rs:0,next:0,tag:"真题模考",pc:1,
            fp:[{n:2,w:18}],
            data:{cards:[{text:{draft:"配方"},images:{},reasons:["计算错误"]}]}}];
          localStorage.setItem("cuoti:folders:v1",JSON.stringify([{id:"fA",name:"力学",color:"#8fa8c8"}]));
          window.CUOTI_SAVE(); window.CUOTI_RENDER();
        }""")
        pg.wait_for_timeout(500)
        pg.click("#fabSet"); pg.wait_for_timeout(400)
        pg.click('button[data-setnav="data"]'); pg.wait_for_timeout(500)
        f9 = TMP + "/bk.json"
        with pg.expect_download() as dl9:
            pg.click("#bkUp")
        dl9.value.save_as(f9)
        raw9 = open(f9, "rb").read()
        if raw9[:2] == b"\x1f\x8b":
            raw9 = gzip.decompress(raw9)
        o9 = json.loads(raw9)
        lib9 = o9.get("lib", {})
        it9 = (lib9.get("items") or [{}])[0]
        check("备份里有创建日期", it9.get("created") == 1700000000000, str(it9.get("created")))
        check("备份里有文件夹归属", it9.get("folder") == "fA", str(it9.get("folder")))
        check("备份里有真字节大小", it9.get("bytes") == 4096, str(it9.get("bytes")))
        check("备份里有版式指纹", bool(it9.get("fp")), str(it9.get("fp")))
        check("备份里有文件夹定义", len(lib9.get("folders") or []) == 1, str(lib9.get("folders")))
        ctx.close()

        # ---- 10. 恢复不是把题捡回来就算
        print("[10] 恢复保住创建日期和文件夹")
        ctx, pg = newpage(b)
        pg.goto(BASE + "/home/", wait_until="load"); pg.wait_for_timeout(1200)
        pg.click("#fabSet"); pg.wait_for_timeout(400)
        pg.click('button[data-setnav="data"]'); pg.wait_for_timeout(500)
        pg.set_input_files("#bkFile", f9)
        pg.wait_for_timeout(2600)
        r10 = pg.evaluate("""()=>{const it=window.CUOTI_LIB.items[0];if(!it)return null;
          const f=[...document.querySelectorAll('#sideFolders .fitem')].map(e=>e.innerText.replace(/\\n/g,' '));
          return {created:it.created, folder:it.folder, bytes:it.bytes, folders:f};}""")
        check("恢复后创建日期还在", bool(r10) and r10.get("created") == 1700000000000, str(r10))
        check("恢复后文件夹归属还在", bool(r10) and r10.get("folder") == "fA", str(r10))
        check("恢复后「力学」出现在侧栏", bool(r10) and any("力学" in x for x in (r10.get("folders") or [])), str(r10))
        ctx.close()

        # ---- 11. 错因库导图：卷子牵线 → 六大类 → 分组 → 条目，能写能存
        print("[11] 错因库导图")
        ctx, pg = newpage(b)
        pg.goto(BASE + "/home/", wait_until="load"); pg.wait_for_timeout(1200)
        pg.evaluate("()=>window.openCausePanel(true)"); pg.wait_for_timeout(600)
        pg.click("#cpAdd"); pg.wait_for_timeout(350)
        pg.fill("#cpNew", "2025年3月北美A卷"); pg.keyboard.press("Enter"); pg.wait_for_timeout(900)
        cats = pg.evaluate("()=>document.querySelectorAll('.cm-cat').length")
        check("导图分叉出六个大类", cats == 6, str(cats))
        wires = pg.evaluate("()=>document.querySelectorAll('svg.cm-wires path').length")
        check("导图画了连线", wires >= 7, str(wires))          # 1 主干 + 6 分支
        root = pg.evaluate("()=>document.querySelector('.cm-root').textContent")
        check("根节点是那套卷子", "2025年3月北美A卷" in (root or ""), str(root))
        # 展开到条目并记一条
        pg.evaluate("()=>{const g=document.querySelector('.cm-g'); if(g) g.click();}")
        pg.wait_for_timeout(500)
        pg.evaluate("()=>{const it=document.querySelector('.cm-item'); if(it) it.click();}")
        pg.wait_for_timeout(600)
        nEdit = pg.evaluate("()=>document.querySelectorAll('.cm-edit').length")
        check("点条目能展开编辑卡", nEdit == 1, str(nEdit))
        pg.evaluate("""()=>{const t=document.querySelector('.cm-edit .cd-note');
          if(t){t.value='Q7 看图漏条件';t.dispatchEvent(new Event('input',{bubbles:true}));}}""")
        pg.wait_for_timeout(700)
        got = pg.evaluate("()=>{try{var b=JSON.parse(localStorage.getItem('cuoti:causes:v1'));var p=b['p:2025年3月北美A卷'];if(!p)return '';var k=Object.keys(p)[0];return (p[k].notes||[]).join('|');}catch(e){return 'ERR'}}")
        check("写的备注存下来了", "Q7" in (got or ""), str(got))
        # 刷新后还在
        pg.reload(wait_until="load"); pg.wait_for_timeout(1300)
        pg.evaluate("()=>window.openCausePanel(false)"); pg.wait_for_timeout(700)
        root2 = pg.evaluate("()=>{const r=document.querySelector('.cm-root'); return r?r.textContent:''}")
        check("刷新后还记得选的是哪套", "2025年3月北美A卷" in (root2 or ""), str(root2))
        ctx.close()

        # ---- 12. 缩放瞄准鼠标 + 放大后能左右滑到纸边
        print("[12] 缩放瞄准与横向平移")
        ctx, pg = newpage(b)
        pg.goto(BASE + "/home/", wait_until="load"); pg.wait_for_timeout(1200)
        pg.evaluate("()=>document.getElementById('newBtn').click()"); pg.wait_for_timeout(700)
        pg.fill("#newTitle", "缩放瞄准"); pg.evaluate("()=>document.getElementById('newOk').click()")
        pg.wait_for_timeout(1500)
        pg.evaluate("()=>window.scrollTo(0,0)"); pg.wait_for_timeout(300)
        r12 = pg.evaluate("""()=>{
          const el = document.elementFromPoint(1000, 430);
          if (!el) return {err:'no el'};
          const r0 = el.getBoundingClientRect();
          const ax = (1000 - r0.left) / r0.width, ay = (430 - r0.top) / r0.height;
          window.ZOOMTOOL.set(1.4, {x:1000, y:430});
          const r1 = el.getBoundingClientRect();
          return {dx: +(r1.left + r1.width*ax - 1000).toFixed(1),
                  dy: +(r1.top + r1.height*ay - 430).toFixed(1),
                  sx: window.scrollX, sw: document.documentElement.scrollWidth, iw: innerWidth};
        }""")
        check("放大到140%后鼠标那点没跑", abs(r12.get("dx", 99)) <= 3 and abs(r12.get("dy", 99)) <= 3, str(r12))
        check("放大后文档比屏幕宽（能左右滑）", r12.get("sw", 0) > r12.get("iw", 0) + 200, str(r12))
        edge = pg.evaluate("""()=>{window.scrollTo(0, window.scrollY);
          const s = document.querySelector('#pages > .sheet').getBoundingClientRect();
          return {left: +s.left.toFixed(1), sx: window.scrollX};}""")
        check("滑到最左能看到纸的左边缘", edge.get("left", 999) < 220 and edge.get("sx", 9) == 0, str(edge))
        pg.evaluate("()=>window.ZOOMTOOL.set(1)"); pg.wait_for_timeout(400)
        back = pg.evaluate("()=>[document.documentElement.scrollWidth, window.scrollX]")
        check("回到100%横向收回去", back[0] <= back[1] + 1440, str(back))
        ctx.close()

        b.close()

    print("\n%d 通过 / %d 失败" % (len(ok), len(fail)))
    if fail:
        for n, d in fail:
            print("  FAIL:", n, d)
        sys.exit(1)


if __name__ == "__main__":
    main()
