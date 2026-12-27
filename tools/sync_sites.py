#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""三把刷 · GitHub ↔ 托管站 同步工具（GitHub 为唯一源）。

日常只需要改 GitHub（phil0215/3brash main），然后跑一条命令把最新代码拉到
本目录（本目录就是托管云同步版的部署源），再部署本目录即可两站一致：

    python3 tools/sync_sites.py              # 拉 GitHub 最新 → 本目录 → 跑体检
    python3 tools/sync_sites.py --check      # 只比对 GitHub / 本地 / GitHub Pages / 托管站版本
    python3 tools/sync_sites.py --push       # 本目录有改动时按差异原子提交推到 GitHub
    python3 tools/sync_sites.py --bump 1 --feature check-update   # 8 处版本号末段 +1

安全红线：
- 只同步静态站点文件，绝不删除本地多出的文件，绝不触碰浏览器 IndexedDB / localStorage 的用户数据。
- 推送凭据只从环境变量或本机已有凭据文件读取，不写进脚本、不落盘打印。
- --push 使用非强制更新（force:false），远端有新提交时直接拒绝，避免覆盖别人的改动。
"""
import argparse
import base64
import hashlib
import json
import os
import re
import subprocess
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
API = 'https://api.github.com/repos/phil0215/3brash'
PAGES = 'https://phil0215.github.io/3brash/version.json'
HOSTED = 'https://sanbashua-study.app.workbuddy.host/version.json?sharecode=G3U6I3T4ZG&_t='
CURL = '/usr/bin/curl' if os.path.isfile('/usr/bin/curl') else 'curl'
VERSION_FILES = [
    'version.json', 'index.html', 'studio/index.html', 'math/index.html',
    'reading/index.html', 'src/html/01-head.html', 'sw.js', 'README.md'
]
# 本地嵌套的 3brash/ 是历史副本，不属于 GitHub 仓库根，绝不推送上去
SKIP_DIRS = {'.git', '.workbuddy', '__pycache__', 'node_modules', '3brash'}
SKIP_EXT = {'.pyc', '.pyo', '.DS_Store'}


def token():
    for p in [os.environ.get('GH_TOKEN') or os.environ.get('GITHUB_TOKEN'),
              '/tmp/.gh_tok',
              os.path.expanduser('~/.config/doubao/github_token'),
              '/storage/Users/currentUser/.config/doubao/github_token']:
        if p and os.path.isfile(p):
            t = open(p, encoding='utf-8').read().strip()
            if t:
                return t
    return ''


def api(method, path, body=None, tries=3):
    tok = token()
    if not tok:
        raise RuntimeError('找不到 GitHub 凭据（GH_TOKEN / /tmp/.gh_tok / ~/.config/doubao/github_token）')
    cmd = [CURL, '-sS', '-w', '\n%{http_code}', '--max-time', '35', '-X', method, API + path,
           '-H', 'Authorization: Bearer ' + tok,
           '-H', 'Accept: application/vnd.github+json',
           '-H', 'Content-Type: application/json',
           '-H', 'User-Agent: sanbashua-sync']
    payload = json.dumps(body).encode('utf-8') if body is not None else None
    if payload is not None:
        cmd += ['--data-binary', '@-']
    last = None
    for i in range(tries):
        try:
            p = subprocess.run(cmd, input=payload, capture_output=True)
            out = p.stdout.decode('utf-8', 'replace')
            raw, _, code = out.rpartition('\n')
            if code.isdigit() and 200 <= int(code) < 300:
                return json.loads(raw)
            last = 'HTTP %s %s' % (code, raw[:300])
        except Exception as e:
            last = str(e)
        if i + 1 < tries:
            time.sleep(1.5 * (i + 1))
    raise RuntimeError('GitHub API 失败 %s %s：%s' % (method, path, last))


def url_json(url, timeout=20):
    for i in range(3):
        u = url + (str(int(time.time())) if url.endswith('_t=') else ('&_t=' + str(int(time.time())) if '?' in url else '?_t=' + str(int(time.time()))))
        p = subprocess.run([CURL, '-sS', '--max-time', str(timeout), '-w', '\n%{http_code}', u], capture_output=True)
        raw, _, code = p.stdout.decode('utf-8', 'replace').rpartition('\n')
        if code == '200':
            try:
                return json.loads(raw)
            except Exception:
                return None
        time.sleep(1)
    return None


def git_blob_sha(data):
    h = hashlib.sha1()
    h.update(('blob ' + str(len(data)) + '\0').encode('ascii'))
    h.update(data)
    return h.hexdigest()


def local_files():
    out = {}
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS]
        for fn in filenames:
            if fn in SKIP_EXT:
                continue
            full = os.path.join(dirpath, fn)
            rel = os.path.relpath(full, ROOT).replace(os.sep, '/')
            try:
                out[rel] = open(full, 'rb').read()
            except OSError:
                pass
    return out


def remote_tree():
    t = api('GET', '/git/trees/main?recursive=1')
    if t.get('truncated'):
        raise RuntimeError('GitHub 树被截断，拒绝同步（避免漏文件）')
    return {e['path']: e['sha'] for e in t.get('tree', []) if e.get('type') == 'blob'}


def read_version():
    try:
        return json.loads(open(os.path.join(ROOT, 'version.json'), encoding='utf-8').read()).get('v', '')
    except Exception:
        return ''


def bump_version(step, feature):
    old = read_version()
    m = re.match(r'^(.*?)(\d+)$', old)
    if not m:
        raise RuntimeError('无法解析版本号：' + old)
    new = m.group(1) + str(int(m.group(2)) + int(step))
    for rel in VERSION_FILES:
        p = os.path.join(ROOT, rel)
        if not os.path.isfile(p):
            continue
        s = open(p, encoding='utf-8').read()
        if rel == 'version.json':
            s = re.sub(r'"v"\s*:\s*"[^"]+"', '"v": "%s"' % new, s, count=1)
            if feature:
                s = re.sub(r'"feature"\s*:\s*"[^"]*"', '"feature": "%s"' % feature, s, count=1)
        else:
            s = s.replace(old, new)
        open(p, 'w', encoding='utf-8').write(s)
    print('版本 %s -> %s%s' % (old, new, ('（feature=%s）' % feature) if feature else ''))
    return new


def do_check(remote):
    rv = None
    try:
        rv = (url_json(PAGES) or {}).get('v')
    except Exception:
        pass
    hv = None
    try:
        hv = (url_json(HOSTED) or {}).get('v')
    except Exception:
        pass
    lv = read_version()
    gv = ''
    if remote.get('version.json'):
        try:
            gv = json.loads(_decode_blob(remote['version.json'])).get('v', '')
        except Exception:
            pass
    print('GitHub 树版本 : %s' % (gv or '—'))
    print('本地镜像版本  : %s' % lv)
    print('GitHub Pages  : %s' % (rv or '—'))
    print('托管云同步版  : %s' % (hv or '—'))


def _decode_blob(sha):
    try:
        d = api('GET', '/git/blobs/' + sha)
        return base64.b64decode(d['content']).decode('utf-8').strip()
    except Exception:
        return ''


def mirror_nested(loc):
    """托管站入口通过 /3brash/... 加载静态资源，而部署目录里的嵌套 3brash/ 会优先被命中。
    把根目录静态文件同步覆盖到嵌套副本（只覆盖、不删除），保证托管站与 GitHub 完全一致。"""
    nested = os.path.join(ROOT, '3brash')
    if not os.path.isdir(nested):
        return 0
    n = 0
    for rel, data in sorted(loc.items()):
        dst = os.path.join(nested, rel)
        try:
            if os.path.isfile(dst) and open(dst, 'rb').read() == data:
                continue
        except OSError:
            pass
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        open(dst, 'wb').write(data)
        n += 1
    return n


def do_pull(remote):
    loc = local_files()
    changed = []
    for rel, sha in sorted(remote.items()):
        data = loc.get(rel)
        if data is not None and git_blob_sha(data) == sha:
            continue
        blob = api('GET', '/git/blobs/' + sha)
        raw = base64.b64decode(blob['content'])
        full = os.path.join(ROOT, rel)
        os.makedirs(os.path.dirname(full), exist_ok=True)
        open(full, 'wb').write(raw)
        changed.append(rel)
    extra = sorted(set(loc) - set(remote))
    mirrored = mirror_nested(local_files())
    print('从 GitHub 同步完成：更新 %d 个文件，镜像到嵌套 3brash/ %d 个，版本 %s' % (len(changed), mirrored, read_version()))
    for rel in changed[:40]:
        print('  +', rel)
    if len(changed) > 40:
        print('  ... 其余 %d 个' % (len(changed) - 40))
    if extra:
        print('本地多出 %d 个文件（按安全红线未删除）：%s' % (len(extra), ', '.join(extra[:10])))
    r = subprocess.run([sys.executable, 'tests/audit_live.py'], cwd=ROOT, capture_output=True, text=True)
    print(r.stdout.strip().splitlines()[-1] if r.stdout.strip() else r.stderr.strip())
    if r.returncode != 0:
        print('体检未通过，请查看 tests/audit_live.py 输出')
        sys.exit(1)
    print('下一步：把本目录部署到托管云同步版（appId wbapp_4JbAnms9TN1lBczR0EMS44），两站即一致。')


def do_push(remote):
    loc = local_files()
    ref = api('GET', '/git/ref/heads/main')
    base_sha = ref['object']['sha']
    entries = []
    for rel, data in sorted(loc.items()):
        sha = git_blob_sha(data)
        if remote.get(rel) == sha:
            continue
        blob = api('POST', '/git/blobs', {'content': base64.b64encode(data).decode('ascii'), 'encoding': 'base64'})
        entries.append({'path': rel, 'mode': '100644', 'type': 'blob', 'sha': blob['sha']})
    if not entries:
        print('本目录与 GitHub 完全一致，无需推送。')
        return
    tree = api('POST', '/git/trees', {'base_tree': api('GET', '/git/commits/' + base_sha)['tree']['sha'], 'tree': entries})
    c = api('POST', '/git/commits', {
        'message': 'chore: 同步 %s（%d 个文件，版本 %s）' % ('检查更新功能' if len(entries) < 20 else '站点更新', len(entries), read_version()),
        'tree': tree['sha'], 'parents': [base_sha]
    })
    api('PATCH', '/git/refs/heads/main', {'sha': c['sha'], 'force': False})
    print('已推送 %d 个文件到 GitHub：commit %s，版本 %s' % (len(entries), c['sha'][:8], read_version()))


def main():
    ap = argparse.ArgumentParser(description='三把刷 GitHub ↔ 托管站同步（GitHub 为唯一源）')
    ap.add_argument('--check', action='store_true', help='仅比对版本，不写文件')
    ap.add_argument('--push', action='store_true', help='把本目录差异推送到 GitHub')
    ap.add_argument('--bump', type=int, metavar='N', help='版本号末段 +N（默认先改本地）')
    ap.add_argument('--feature', metavar='NAME', help='写进 version.json 的 feature 字段')
    args = ap.parse_args()
    if args.bump is not None:
        bump_version(args.bump, args.feature or '')
        return
    remote = remote_tree()
    if args.check:
        do_check(remote)
    elif args.push:
        do_push(remote)
    else:
        do_pull(remote)


if __name__ == '__main__':
    main()
