#!/usr/bin/env python3
"""找出「只定义、没人调用」的函数，以及同名 window 全局的覆盖关系。

用法：python3 tools/deadcode.py
只读，不改任何文件。删不删由人决定——有些函数是给本机那 14 个未进仓库的
分片调用的，仓库里搜不到不等于线上没在用。
"""
import glob, re, os, collections

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JS = sorted(glob.glob(ROOT + "/src/js/*.js"))
CFG = sorted(glob.glob(ROOT + "/src/config/*.js"))
HTML = sorted(glob.glob(ROOT + "/src/html/*.html"))

def read(p):
    return open(p, encoding="utf-8").read()

src = {p: read(p) for p in JS + CFG}
whole = "\n".join(src.values()) + "\n".join(read(p) for p in HTML)

def short(p):
    return p.split("/")[-1]

print("== 只定义、零引用的函数（可能是死代码，也可能被本机未提交的分片调用）")
defs = collections.defaultdict(list)
for p, s in src.items():
    for m in re.finditer(r"function\s+([A-Za-z_$][\w$]*)\s*\(", s):
        defs[m.group(1)].append(short(p))
dead = 0
for name, files in sorted(defs.items()):
    hits = len(re.findall(r"\b" + re.escape(name) + r"\b", whole))
    if hits <= len(files):
        dead += 1
        print("   %-22s %-24s 全文出现 %d 次" % (name, files[0], hits))
print("   共 %d 个" % dead)

print("\n== 同名 window 全局（排序靠后的覆盖靠前的）")
own = {}
for p in JS:
    for m in re.finditer(r"window\.([A-Za-z_$][\w$]*)\s*=", src[p]):
        k = m.group(1)
        own.setdefault(k, [])
        if short(p) not in own[k]:
            own[k].append(short(p))
n = 0
for k in sorted(own):
    v = own[k]
    if len(v) > 1:
        n += 1
        used = len(re.findall(r"\b" + re.escape(k) + r"\b", whole)) - len(v)
        print("   %-18s %s  => 生效 %s  （被读 %d 处）" % (k, " / ".join(v), v[-1], used))
print("   共 %d 处" % n)
