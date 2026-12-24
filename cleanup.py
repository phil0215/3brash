#!/usr/bin/env python3
"""删掉仓库里已经没人用的东西：根目录那几个旧产物、账户遗留目录。

push.py 只会 PUT，删不了；这里直接用 Contents API 的 DELETE。
"""
import json, re, urllib.parse, urllib.request

TOKEN = re.search(r"ghp_[A-Za-z0-9]+", open("push.py", encoding="utf-8").read()).group(0)
API = "https://api.github.com/repos/phil0215/3brash/contents/"
DEAD = [
    "app.min.js", "config.js", "config.min.js", "print.css", "print.min.css",
    "styles.min.css", "pdf.min.js", "pdf.worker.min.js",
    "accounts/小李/data.json",
]

def req(url, method="GET", body=None):
    r = urllib.request.Request(url, method=method, data=json.dumps(body).encode() if body else None)
    r.add_header("Authorization", "token " + TOKEN)
    r.add_header("Accept", "application/vnd.github+json")
    if body:
        r.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(r) as resp:
            return resp.status, json.loads(resp.read() or b"{}")
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")

for path in DEAD:
    q = urllib.parse.quote(path)
    st, info = req(API + q + "?ref=main")
    if st != 200:
        print("skip", path, st)
        continue
    st2, info2 = req(API + q, "DELETE", {"message": "删掉不再使用的旧产物：" + path, "sha": info["sha"], "branch": "main"})
    print(("del " if st2 in (200, 201) else "FAIL ") + path, st2)
