# 阅读题库数据说明

阅读题库只改一个文件：`assets/reading/bank.json`。网页按 `assets/studio/js/readingBank.js` 的规则自动读取、分类、计时、判分与记错。

## 套题结构

```json
{
  "version": 1,
  "updatedAt": "2026-12-25",
  "sets": [
    {
      "id": "rw-2026-set-01",
      "title": "阅读训练 01",
      "subtitle": "结构与主旨 · 证据定位",
      "source": "PDF 文件名或试卷来源",
      "kind": "drill",
      "category": "mixed",
      "minutes": 0,
      "tags": ["略读", "证据"],
      "passages": [
        {
          "id": "p1",
          "label": "Passage 1",
          "title": "",
          "html": "<p>English passage text...</p>"
        }
      ],
      "questions": [
        {
          "id": "rw-2026-set-01-q1",
          "no": 1,
          "passageIds": ["p1"],
          "category": "skim",
          "skill": "Main idea",
          "stem": "Which choice best states the main idea of the text?",
          "options": ["A text", "B text", "C text", "D text"],
          "answer": "B",
          "explanation": "Why B is right and the others are wrong.",
          "vocab": [
            { "w": "abundant", "pos": "adj.", "zh": "丰富的" }
          ]
        }
      ]
    }
  ]
}
```

## 字段规则

- `kind`：`drill` 表示逐题提交、立即判分；`paper` 表示整套作答、答完或计时到点后交卷（有 `minutes` 时倒计时，否则正计时）。
- `category`（题目）：`skim` 略读结构与主旨、`grammar` 语法句子结构、`vocab` 词汇语境词义、`evidence` 细节与证据、`other` 综合。支持别名 `reading/grammar/writing/vocab/words/evidence/details/inference/main/structure`。
- 套题 `category` 可为 `mixed` 或上述任一分类。
- `options` 可写成四个字符串（自动标 A–D），也可写成 `[{ "key": "A", "text": "..." }]`；`answer` 必须是选项字母（`A`–`D` 等）。
- `passageIds`：普通题写一个；交叉文本或对比篇章写两个；不写时默认使用套题第一篇。
- `passage.html`：允许安全排版标签（`<p>`, `<b>`, `<i>`, `<u>`, `<br>`, `<blockquote>`, `<table>` 等）；题目、选项、解析按纯文本渲染，换行用 `\n`。
- `image`（可选）：篇章或题目配图路径，例如 `/3brash/assets/reading/images/rw-01-p1.png`。
- `minutes`（可选，仅 `paper`）：正整数倒计时分钟数。
- 题号 `no` 不写时按数组顺序自动编号；所有 `set.id`、`passage.id`、`question.id` 必须全局唯一。

## 录入流程

1. 先逐页读取 PDF，核对原文、题号、选项与答案，不凭印象补题。
2. 有图表或版式无法用文字表达的，导出为 PNG 放进 `assets/reading/images/`，用 `image` 字段引用。
3. 写入 `bank.json` 后运行校验：`python3 tools/reading_validate.py`，有错误先修完。
4. 按项目版本规则升版并推送，线上清网验收首页、阅读页、练习页、结果页与搜索。