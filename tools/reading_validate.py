#!/usr/bin/env python3
"""校验三把刷阅读题库 assets/reading/bank.json。用法：python3 tools/reading_validate.py [path]"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT = os.path.join(ROOT, "assets", "reading", "bank.json")
CATS = {"skim", "grammar", "vocab", "evidence", "other"}
ALIASES = {
    "reading": "skim", "main": "skim", "main-idea": "skim", "structure": "skim", "purpose": "skim",
    "writing": "grammar", "syntax": "grammar", "words": "vocab", "word": "vocab", "word-in-context": "vocab",
    "details": "evidence", "detail": "evidence", "inference": "evidence", "inferences": "evidence",
    "mixed": "mixed", "all": "mixed", "special": "other", "integrated": "other", "synthesis": "other",
}


def norm_cat(v, allow_mixed=False):
    s = str(v or "").strip().lower()
    s = ALIASES.get(s, s)
    allowed = set(CATS) | ({"mixed"} if allow_mixed else set())
    return s if s in allowed else None


def as_list(v):
    return v if isinstance(v, list) else []


def validate(path):
    errors, warnings = [], []
    try:
        with open(path, "r", encoding="utf-8") as f:
            raw = json.load(f)
    except Exception as e:
        return [f"无法读取 JSON：{e}"], []
    if not isinstance(raw, dict):
        return ["顶层必须是对象"], []
    sets = raw.get("sets")
    if not isinstance(sets, list):
        return ["顶层缺少 sets 数组"], []
    set_ids, q_ids = set(), set()
    total_q = 0
    for si, st in enumerate(sets):
        where = f"sets[{si}]"
        if not isinstance(st, dict):
            errors.append(f"{where} 不是对象")
            continue
        sid = str(st.get("id") or "").strip()
        if not sid:
            errors.append(f"{where} 缺少 id")
        elif sid in set_ids:
            errors.append(f"{where} 套题 id 重复：{sid}")
        else:
            set_ids.add(sid)
            where = f"套题 {sid}"
        if not str(st.get("title") or "").strip():
            errors.append(f"{where} 缺少 title")
        kind = str(st.get("kind") or "drill").strip().lower()
        if kind not in ("drill", "paper"):
            errors.append(f"{where} kind 必须是 drill 或 paper，当前为 {kind!r}")
        if st.get("category") is not None and norm_cat(st.get("category"), allow_mixed=True) is None:
            errors.append(f"{where} category 无效：{st.get('category')!r}")
        if kind == "paper" and "minutes" in st and st.get("minutes") is not None:
            m = st.get("minutes")
            if not isinstance(m, int) or isinstance(m, bool) or m <= 0:
                errors.append(f"{where} minutes 必须是正整数")
        if "images" in st and not isinstance(st.get("images"), list):
            errors.append(f"{where} images 必须是数组")
        passages = as_list(st.get("passages"))
        ps_ids = {}
        for pi, ps in enumerate(passages):
            pw = f"{where} passages[{pi}]"
            if not isinstance(ps, dict):
                errors.append(f"{pw} 不是对象")
                continue
            pid = str(ps.get("id") or "").strip()
            if not pid:
                errors.append(f"{pw} 缺少 id")
            elif pid in ps_ids:
                errors.append(f"{pw} 篇章 id 重复：{pid}")
            else:
                ps_ids[pid] = pw
            html = str(ps.get("html") or "").strip()
            if not html and not ps.get("image"):
                errors.append(f"{pw} 缺少 html 或 image")
            if not str(ps.get("label") or "").strip():
                warnings.append(f"{pw} 未写 label（将自动显示 Passage {pi + 1}）")
        qs = as_list(st.get("questions"))
        if not qs:
            errors.append(f"{where} questions 为空")
        for qi, q in enumerate(qs):
            qw = f"{where} questions[{qi}]"
            if not isinstance(q, dict):
                errors.append(f"{qw} 不是对象")
                continue
            qid = str(q.get("id") or "").strip()
            if not qid:
                errors.append(f"{qw} 缺少 id")
            elif qid in q_ids:
                errors.append(f"{qw} 题目 id 全局重复：{qid}")
            else:
                q_ids.add(qid)
                qw = f"题目 {qid}"
            total_q += 1
            cat = norm_cat(q.get("category") or st.get("category") or "other")
            if cat is None or cat == "mixed":
                errors.append(f"{qw} category 无效（应为 skim/grammar/vocab/evidence/other）：{q.get('category')!r}")
            if not str(q.get("stem") or "").strip():
                errors.append(f"{qw} 缺少 stem")
            opts = q.get("options")
            keys = []
            if isinstance(opts, dict):
                keys = [str(k).strip().upper() for k, v in opts.items() if str(v or "").strip()]
            elif isinstance(opts, list):
                for oi, o in enumerate(opts):
                    if isinstance(o, dict):
                        if not str(o.get("text") or "").strip():
                            errors.append(f"{qw} options[{oi}] 文本为空")
                        keys.append(str(o.get("key") or chr(65 + oi)).strip().upper())
                    elif str(o or "").strip():
                        keys.append(chr(65 + oi))
                    else:
                        errors.append(f"{qw} options[{oi}] 文本为空")
            else:
                errors.append(f"{qw} 缺少 options")
            if len(keys) < 2:
                errors.append(f"{qw} 选项少于 2 个")
            if len(set(keys)) != len(keys):
                errors.append(f"{qw} 选项字母重复：{keys}")
            ans = str(q.get("answer") or "").strip().upper()
            if not ans:
                errors.append(f"{qw} 缺少 answer")
            elif keys and ans not in keys:
                errors.append(f"{qw} answer {ans!r} 不在选项 {keys} 中")
            pids = q.get("passageIds")
            if pids is None and q.get("passageId") is not None:
                pids = [q.get("passageId")]
            if pids is not None:
                if not isinstance(pids, list) or not pids:
                    errors.append(f"{qw} passageIds 必须是非空数组")
                else:
                    for pid in pids:
                        if str(pid) not in ps_ids:
                            errors.append(f"{qw} 引用了不存在的篇章 {pid!r}")
            elif not passages:
                errors.append(f"{qw} 没有可用的篇章")
            if not str(q.get("explanation") or "").strip():
                warnings.append(f"{qw} 未写解析 explanation")
            vocab = q.get("vocab")
            if vocab is not None and not isinstance(vocab, (list, str)):
                errors.append(f"{qw} vocab 必须是数组或字符串")
            if q.get("no") is not None and (not isinstance(q.get("no"), int) or q.get("no") <= 0):
                errors.append(f"{qw} no 必须是正整数")
    return errors, warnings, len(sets), total_q


def main():
    path = sys.argv[1] if len(sys.argv) > 1 else DEFAULT
    res = validate(path)
    if len(res) == 2:
        errors, warnings = res
        sets = total = 0
    else:
        errors, warnings, sets, total = res
    for w in warnings:
        print("WARN:", w)
    for e in errors:
        print("ERROR:", e)
    if errors:
        print(f"FAIL: {len(errors)} 处错误，{sets} 套题，{total} 道题")
        return 1
    print(f"OK: {sets} 套题，{total} 道题" + (f"，{len(warnings)} 条提醒" if warnings else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())