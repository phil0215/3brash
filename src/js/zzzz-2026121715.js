/* ===================================================================
   2026121715：补全 English 界面（之前只翻了首页和半个编辑器）
   只改「显示文字」，不动业务数据和存储键；动态渲染由观察器补翻。
   =================================================================== */
(function () {
  "use strict";
  function isEN() {
    try {
      if (typeof window.CUOTI_LANG === "function") return window.CUOTI_LANG() === "en";
      return localStorage.getItem("cuoti:lang") === "en";
    } catch (e) { return false; }
  }
  var HAN = /[\u4e00-\u9fff]/;

  var TXT = {
    /* ---- 通用 / 导航 / 空态 ---- */
    "首页": "Home", "笔记": "Notes", "上次打开": "Last opened", "还没有": "None yet",
    "回收站": "Trash", "错因库": "Error log", "文件夹": "Folders", "反馈": "Feedback",
    "新建": "New", "设置": "Settings", "搜索": "Search", "关闭": "Close",
    "主页": "Home", "‹ 首页": "‹ Home", "‹ 返回": "‹ Back", "返回": "Back",
    "‹ 错因库": "‹ Error log", "‹ 全部笔记": "‹ All notes", "‹ 回收站": "‹ Trash",
    "收起": "Fold", "展开": "Expand", "保存": "Save", "导出": "Export", "导入": "Import",
    "添加": "Add", "画图": "Graph", "清空": "Clear", "复制": "Copy", "打开": "Open",
    /* ---- 新建错题面板 ---- */
    "新建错题": "New mistake", "模板": "Template", "数学": "Math", "阅读": "Reading",
    "内页纸色": "Paper color", "封面颜色": "Cover color",
    "模板只决定格子怎么摆，建好之后在左边「外观 / 排版」里随时能换，不用重新建。":
      "Template sets the layout. You can switch it anytime under Look / Layout — no need to start over.",
    "错题名": "Title", "创建日期": "Created", "卷子名称": "Paper name",
    "题目": "Question", "卷子": "Paper", "年": "Year", "月": "Month", "卷型": "Form",
    "专训题": "Drill", "高频题": "High-freq", "训练": "Drills", "语法": "Grammar",
    "清空": "Clear", "取消": "Cancel", "创建": "Create",
    "数学：真题模考按「年 / 月 / 卷型」，专训题按 Topic，TD 按单元。":
      "Math: Real tests use Year / Month / Form; drills use Topic; TD uses Unit.",
    "阅读：训练按题型 + 难度；真题模考按「年 / 月 / 卷型」；语法没有子项。":
      "Reading: drills use type + level; real tests use Year / Month / Form; grammar has no sub-items.",
    "亚洲 A 卷": "Asia A", "亚洲 B 卷": "Asia B", "北美 A 卷": "N. America A", "北美 B 卷": "N. America B",
    "国际 A 卷": "Intl A", "国际 B 卷": "Intl B", "美国 A 卷": "US A", "美国 B 卷": "US B",
    "2027 年": "2027", "2026 年": "2026", "2025 年": "2025", "2024 年": "2024", "2023 年": "2023",
    "2022 年": "2022", "2021 年": "2021", "2020 年": "2020", "2019 年": "2019", "2018 年": "2018",
    "2017 年": "2017", "2016 年": "2016", "2015 年": "2015",
    "1 月": "Jan", "2 月": "Feb", "3 月": "Mar", "4 月": "Apr", "5 月": "May", "6 月": "Jun",
    "7 月": "Jul", "8 月": "Aug", "9 月": "Sep", "10 月": "Oct", "11 月": "Nov", "12 月": "Dec",
    /* ---- 编辑器纸张内静态标题 ---- */
    "套用全部": "Apply to all", "收起": "Fold", "不限": "Any", "年数": "Year", "月份": "Month",
    "草稿": "Draft", "错因": "Cause", "怎么做错": "What went wrong", "怎么做错的": "What went wrong",
    "怎么改进": "How to improve", "如何改进": "How to improve", "空题": "Blank",
    "考点": "Topics", "解法": "Solution", "答案": "Answer",
    "读题/漏信息": "Misread", "计算错误": "Calc error", "没思路": "No idea",
    "知识点不清": "Concept gap", "粗心": "Careless", "时间不够": "Too slow",
    "原题": "Original", "题目 + 选项截图": "Question + choices", "正确解法": "Solution",
    "标红 / 圈画": "Marked / circled", "干净题": "Clean copy", "留着重做的那份": "For a retry",
    "改进方法": "How to improve", "考点翻译": "Topic in plain words",
    "正确选项": "Correct choice", "错误选项": "Wrong choices", "生词": "Vocabulary",
    "上传原题 + 选项的截图（带 Question ID 那一块）": "Upload the question + choices screenshot (with the Question ID)",
    "上传没做过、没标记的干净一份，隔几天重做用": "Upload a clean, unmarked copy for a later retry",
    "点击上传 / 拖进来 / Ctrl+V 粘贴": "Upload, drop, or Ctrl+V",
    "贴标红 / 圈画的解析图，也可以直接打字": "Paste your marked / circled explanation, or type",
    "上传原题 + 选项的截图（带 Question ID 那一块）· 最多 3 张":
      "Upload the question + choices screenshot (with the Question ID) · up to 3",
    "上传没做过、没标记的干净一份，隔几天重做用 · 最多 3 张":
      "Upload a clean, unmarked copy for a later retry · up to 3",
    "打字": "Type", "贴图": "Image", "白纸": "Blank paper", "草稿纸": "Scratch",
    "点一下选图，或长按粘贴": "Tap to pick, or long-press to paste",
    "点一下选图，或长按粘贴 · 最多 3 张": "Tap to pick, or long-press to paste · up to 3",
    "点一下选图，或长按粘贴 · 最多3张": "Tap to pick, or long-press to paste · up to 3",
    "点击上传 / 拖进来 / Ctrl+V 粘贴 · 这格最多 3 张": "Upload, drop, or Ctrl+V · up to 3",
    "一句话：这题到底在问什么": "In one line: what is this question really asking?",
    "下次怎么避免？": "How to avoid it next time?",
    "把考点翻成一句中文": "Translate the topic into one plain line",
    "正确项字母 + 中文理由，如 D：在 SA 最北": "Correct letter + why, e.g. D: northernmost in SA",
    "错误项字母 + 为什么错，如 A：早于已知最早": "Wrong letter + why it's wrong, e.g. A: earlier than earliest known",
    "不认识的词 + 释义，一行一个": "Unfamiliar words + meaning, one per line",
    "贴标红 / 圈画的解析图，也可以直接打字 · 最多 3 张": "Paste your marked / circled explanation, or type · up to 3",
    /* ---- 功能面板 ---- */
    "外观": "Look", "排版": "Layout", "操作": "Tools", "词典": "Dict", "标准": "Std",
    "通用": "General", "书写": "Writing", "数据与备份": "Data & backup", "关于": "About",
    "最近操作": "Recent", "这一页": "This page", "去哪": "Go to",
    "按住标题拖动换位置，按住底边上下拉调高矮。": "Drag a heading to reorder; drag its bottom edge to resize.",
    "恢复默认排版": "Reset layout", "撤回上一步": "Undo", "重做": "Redo", "历史版本": "History",
    "删题、清空都能撤回来，电脑上按 Ctrl+Z 也行。": "Deleting or clearing can be undone — press Ctrl+Z on desktop.",
    "清空这道题": "Clear this card",
    "手机上底栏太挤，清空挪到这里：一样会先问一句，清完还能撤回。":
      "Moved here on phones to save space in the bottom bar. It still asks first and can be undone.",
    "错因库、回收站、设置和反馈在首页也有；导入错题只在编辑页里。":
      "Error log, Trash, Settings and Feedback are also on Home; Import is editor-only.",
    "不联网也能用：所有内容只存在这台设备的浏览器里。换设备靠「设置 → 备份」带走。":
      "Works offline. Everything stays in this browser; use Settings → Data & backup to move devices.",
    "页面大小": "Page size", "固定大小": "Fixed size", "纸张尺寸": "Paper size",
    "所有页统一尺寸，图片不会把纸撑大": "One size for every page; images won't stretch the sheet",
    "自定义页面大小": "Custom page size", "已关闭": "off", "宽": "W", "高": "H",
    "高度随内容": "Auto height",
    "固定大小：选 A4 / B5 / A5 后，每一页都是同一张纸的尺寸，图片会自动缩进格子里，不再把这一页撑大。关掉固定大小后，可以自己填页面宽高，或让高度随内容长。":
      "Fixed size: pick A4 / B5 / A5 and every page keeps one paper size; images shrink to fit instead of stretching the page. Turn it off to set width and height yourself, or let height follow content.",
    "字体": "Font", "字号": "Size", "字体颜色": "Ink", "默认": "Default", "黑体": "Heiti", "宋体": "Songti",
    "楷体": "Kaiti", "仿宋": "Fangsong", "等宽": "Mono", "素白": "Ivory", "纯白": "White",
    "奶油": "Cream", "淡青": "Mist", "浅蓝": "Sky", "浅绿": "Leaf", "浅粉": "Rose", "暖灰": "Warm grey",
    "自定义": "Custom", "错因库": "Error log", "全部笔记": "All notes", "导入错题": "Import",
    "查词典": "Dictionary", "反馈": "Feedback", "设置": "Settings",
    /* ---- 导出菜单 ---- */
    "页码": "Pages", "PDF": "PDF", "直接下载文件，一页一张 A4": "Download a PDF — one A4 per page",
    "单张图片": "PNG per page", "每页导出一张 PNG": "One PNG for each page",
    "长图": "Long image", "所有页拼成一张长图": "Stitch all pages into one tall image",
    "空白模板": "Blank template", "下载空白 A4，打印手写": "Download a blank A4 for handwriting",
    /* ---- 导入面板 ---- */
    "拖图片 / PDF / .ntb 笔记包进来，或者点这里选":
      "Drop images, PDFs or .ntb note packs here, or click to choose",
    "图片会整页放进「空题」，多出来的点一下图、右下角「裁」掉。PDF 按草稿、解法、空题这些标题自动分格，认不出就整页放。":
      "Images go into Blank as full pages; tap an image and trim extras with Crop. PDFs are split by Draft / Solution / Blank headings — if none are found, each page is imported whole.",
    "也可以直接 Ctrl+V 粘贴截图": "You can also paste a screenshot with Ctrl+V",
    "只导第": "From page", "页 到第": "to page", "不填 = 到最后一页": "Leave blank for the last page",
    "大文件按页读，不会撑爆内存。别人的模板也认，标题对得上就行；实在找不到标题，就按中间白缝切掉右半。":
      "Large files are read page by page to keep memory low. Other templates work too if headings match; if none are found, the right half is trimmed at the centre gutter.",
    "或者把题目文字粘进来": "Or paste the question text", "拆开填进去": "Split & fill",
    "数学本没有选项格：文字导入只认「答案：…」。识别到 A/B/C/D 选项会拒绝导入并保留原文，带选项的题请用截图或 PDF 导入。":
      "Math cards have no choice slots: text import only reads an “Answer: …” line. If A/B/C/D choices are found, nothing is imported and your text stays as is — use a screenshot or PDF for questions with choices.",
    "认出 Answer 就按它把选项分到「正确选项 / 错误选项」；没认出就四个都放「错误选项」，答案你自己点。题干正文不会保存，题干请用截图放进「空题 / 原题」格。":
      "If an Answer line is found, choices go into Correct / Wrong choices; otherwise all four go to Wrong choices and you mark the answer. Question text itself isn't saved — put the question in the Blank / Original slot as a screenshot.",
    "导入后就是普通卡片，每一格都能改。图片只留在你这台设备上，不上传服务器。":
      "After import it's a normal card — every field stays editable. Images never leave this device.",
    /* ---- 历史版本 ---- */
    "最近的记录": "Recent snapshots", "恢复": "Restore",
    "手动点「保存」每次都留一份，自动保存 45 秒合成一份，最多留 8 份。点「恢复」就换回那一刻的内容；换之前会先把现在这份存下来，恢复这件事本身也能再撤回。":
      "Each manual save keeps a copy; auto-saves are grouped every 45 seconds, up to 8 snapshots. Restore switches back to that moment — the current version is saved first, so a restore can be undone too.",
    /* ---- 回收站 / 列表 ---- */
    "删掉的错题先放这儿，最多留 30 条，10 天后自动清掉":
      "Deleted mistakes land here — up to 30 items, auto-cleared after 10 days.",
    "回收站是空的": "Trash is empty",
    "删掉的东西会在这儿躺 10 天，点「恢复」就能放回原处。":
      "Deleted items stay here for 10 days. Restore puts them back.",
    "全选": "Select all", "全部还原": "Restore all", "清空回收站": "Empty trash",
    "彻底删除": "Delete permanently", "恢复这条": "Restore", "预览": "Preview",
    "全部笔记": "All notes", "数学错题本": "Math", "阅读错题本": "Reading",
    /* ---- 反馈 ---- */
    "哪里不对": "Something's broken", "想要的功能": "Feature request", "其他": "Other",
    "贴图": "Attach",
    "点「复制」，把文字和截图复制下来，再发给 XiaoLi Studio。":
      "Tap Copy to copy the text and screenshots, then send them to XiaoLi Studio.",
    "我提过的": "My feedback", "复制": "Copy",
    /* ---- 关于 ---- */
    "关于错题卡": "About Cuoti", "XiaoLi Studio 出品 · 2026": "by XiaoLi Studio · 2026",
    "这是什么": "What is this", 
    "一道错题一页纸。题目截图、错在哪、怎么改、正确解法，写在同一张卡上，导出 A4 PDF 打印出来，夹进本子手写复盘。":
      "One mistake, one page. Screenshot, cause, fix and worked solution live on the same card. Export an A4 PDF, print it, and review it by hand.",
    "没有账号，没有服务器，你的错题从头到尾只存在这台设备的浏览器里。":
      "No account, no server — your mistakes stay in this browser on this device from start to finish.",
    "服务条款": "Terms of service",
    "免费使用，不用注册，不用付费。": "Free to use. No sign-up, no payment.",
    "按「现状」提供。写错了、导出的 PDF 少了一页，我们不承担赔偿责任，导出前自己翻一遍。":
      "Provided as-is. If something is wrong or a PDF is missing a page, we're not liable — check exports before you rely on them.",
    "数据在你本地。清缓存、换浏览器、换电脑，内容不会跟着走，也不会有人帮你找回。重要的自己导出留档。":
      "Your data is local. Clearing browser data or switching browsers or devices won't bring it along, and nobody can recover it for you — export backups of anything important.",
    "别拿它干违法的事。": "Don't use it for anything illegal.",
    "条款改了会在这里更新，继续用就算接受新版本。":
      "If these terms change, they'll be updated here; continuing to use the app means you accept the new version.",
    "隐私政策": "Privacy",
    "我们没有服务器，不收集、不上传、不分析你的任何错题内容。":
      "We have no server and don't collect, upload or analyse any of your mistake content.",
    "没有账号系统，没有 Cookie 追踪，没有第三方统计脚本。":
      "No accounts, no cookie tracking, no third-party analytics scripts.",
    "文字、图片、笔迹全部写进浏览器本地存储（IndexedDB / localStorage），只在这台设备上。":
      "Text, images and ink are stored in local browser storage (IndexedDB / localStorage) on this device only.",
    "会联网的只有一处：点「Desmos」时加载 Desmos 官方页面。反馈不会往外发 —— 点「复制」只是把文字和截图放进剪贴板。":
      "The only network request is loading the official Desmos page when you tap Desmos. Feedback is never sent anywhere — Copy just places text and screenshots on your clipboard.",
    "清理浏览器数据会连错题一起清掉，这个我们没法替你恢复。":
      "Clearing browser data deletes your mistakes too; we can't recover them for you.",
    "联系": "Contact",
    "XiaoLi Studio。问题、建议、想加的功能，走左上角「反馈」，或者首页左下角的「反馈」。":
      "XiaoLi Studio. For questions, ideas or features, use Feedback at the top left or at the bottom of the sidebar.",
    "数据格式 v1": "Data format v1",
    /* ---- 词典界面 ---- */
    "是不是想查：": "Did you mean:",
    "这里只收 SAT 常考词，不是通用词典 —— 查不到不代表这个词不重要，只是它还没进这份表。":
      "This covers SAT vocabulary only, not general English — a missing word doesn't mean it's unimportant, just that it isn't in this list yet.",
    /* ---- 阅读标准 ---- */
    "阅读错题本标准": "Reading mistake standards", "满分 25": "25 pts",
    "遮蔽文章、选项废话": "Mask the passage and filler choices",
    "文章遮蔽 2 分 · 选项废话 4 分": "Passage masking 2 pts · choice filler 4 pts",
    "重复 phrases 用字母代替": "Replace repeated phrases with letters",
    "代替一个加 1 分（附加）": "+1 pt per replacement (bonus)",
    "错误答案的错因标注": "Mark why wrong answers are wrong",
    "一个 1 分，一共 3 分": "1 pt each, 3 pts total",
    "正确答案拉丝": "Connect clues to the right answer",
    "拉 2 条，2 分": "2 lines = 2 pts",
    "COD 深挖原因 + 解决办法": "COD: root cause + fix",
    "必须深挖原因 3 分 · 明确且有效的解决方法 3 分": "Root cause 3 pts · clear, effective fix 3 pts",
    "考点逻辑转图文": "Turn topic logic into a diagram",
    "把考点逻辑拉出来，转成图": "Map the topic logic as a diagram",
    "其他复杂部分转图文": "Diagram other complex parts", "附加分": "Bonus",
    "正确答案翻译成人话": "Translate the right answer into plain words",
    "10 字以内 5 分 · 10–15 字 3 分 · 15 字以上 0 分": "≤10 chars 5 pts · 11–15 chars 3 pts · >15 chars 0 pts",
    "记一个加 1 分（附加）": "+1 pt per word (bonus)", "整洁": "Neatness",
    "卷面干净（附加）": "Clean page (bonus)", "满分 25 分": "25 points total",
    "给分写法：23+3": "Score format: 23+3", "22 分及以上": "22+", "20 分及以上": "20+",
    /* ---- 错因库（内置分类；只改显示，存储键不变） ---- */
    "统计": "Stats", "还没有记过错因": "No causes recorded yet",
    "先在右边点开分类，再点最里层的条目就能加一条": "Open a group, then tap the innermost item to add one.",
    "错因统计": "Cause stats", "还没记": "None yet", "导出 Markdown": "Export Markdown",
    "粗心问题": "Careless errors", "读题问题": "Reading the question", "知识点问题": "Knowledge gaps",
    "思路问题": "Approach", "流程问题": "Process", "时间不够": "Time pressure",
    "读题": "Reading", "转图文": "Translate to math", "计算": "Calculation", "计算器": "Calculator",
    "没读懂": "Didn't understand", "代数": "Algebra", "数据与统计": "Data & stats",
    "高等数学": "Advanced math", "几何": "Geometry", "被题目吓到": "Intimidated",
    "没识别出考点": "Missed the topic", "没用上题目信息": "Ignored given info",
    "对题目有预设": "Assumed too early", "细致读题": "Read carefully", "落笔核查": "Check while writing",
    "简单核查": "Quick check", "跳题和时间管理": "Skipping & timing", "速度": "Speed",
    "题目信息遗漏/看错": "Missed / misread info", "求的东西错": "Solved for wrong thing",
    "信息抄错": "Copied info wrong", "写得不清楚": "Unclear writing", "压根没转": "Didn't translate at all",
    "运算出错": "Arithmetic slip", "跳步没列式": "Skipped steps", "没简化": "Didn't simplify",
    "输入错": "Typed it wrong", "点错选项": "Clicked wrong choice",
    "心急被绕进去，看不懂题": "Rushed, lost the thread", "题目理解错，概念用错": "Misread / misused concept",
    "基础运算/公式记错": "Misremembered formula", "比例关系理解错": "Misunderstood ratios",
    "指数函数": "Exponentials", "多项式": "Polynomials", "三角形": "Triangles", "圆": "Circles", "体积": "Volume",
    "语言怪，一眼没思路": "Strange wording, no idea", "马甲换了就不认识": "Didn't recognize the disguise",
    "条件摆着没使": "Didn't use the conditions", "先入为主，算偏了": "Assumed too early",
    "转图文": "Translate to math", "关键坑点": "Key trap", "所求": "What's asked",
    "落笔不心算": "Write, don't do mental math", "核查：题目→草稿纸": "Check: question→scratch",
    "核查：草稿纸→计算器": "Check: scratch→calculator", "核查：计算器→答案框": "Check: calculator→answer box",
    "答案回代/量级": "Substitute back / check scale", "卡住没跳，后面没时间": "Stuck too long, ran out of time",
    "整体来不及": "Too slow overall",
    "改进": "Improve", "翻译": "Plain words", "正确项": "Correct", "错项": "Wrong",
    "错因排行": "Cause ranking", "还没记过任何错因": "No causes recorded yet",
    "手动保存": "Manual save", "点一下，输页码": "Click to enter page number",
    "刚才那一步没走完，写的东西已经存下了": "That last step didn't finish, but your changes are saved.",
    "这边出了点小状况，已经记下来了。换个页面或者刷新一下就好。": "Something went wrong — it's logged. Try switching pages or refreshing.",
    "知道了": "Got it",
    "真题模考": "Real test", "排行": "Ranking", "功能": "Tools",
    "错题卡 · Cuoti": "Cuoti",
    "还没有错题": "No mistakes yet",
    "点右下角的 ＋ 新建一道，模板会帮你把格子摆好":
      "Tap ＋ to add your first mistake — the template lays out the blocks for you.",
    "点这里选图片 / PDF": "Choose image / PDF",
    "也可以长按输入框，粘贴刚截的图": "Or long-press the text box to paste a screenshot",
    "也可以粘贴截图": "Or paste a screenshot",
    "粘贴": "Paste"
  };

  var ATTR = {
    "新建错题": "New mistake", "回到首页": "Back to home", "一次添加几张": "Pages to add",
    "关闭": "Close", "展开侧栏": "Open sidebar", "收起侧栏": "Collapse sidebar",
    "新建文件夹": "New folder", "搜索错题": "Search mistakes", "搜索设置项": "Search settings",
    "查词": "Look up a word", "导出页码": "Page range", "贴图": "Attach image",
    "阅读错题本标准": "Reading standards", "选择错题截图": "Choose mistake screenshot",
    "功能分区": "Tools", "回收站": "Trash", "设置": "Settings",
    "关于错题卡": "About Cuoti", "更多": "More", "导出": "Export", "导入": "Import",
    "画图": "Graph", "清空": "Clear", "保存": "Save", "添加": "Add",
    "黑白": "Ink", "黑笔": "Black pen", "蓝笔": "Blue pen", "红笔": "Red pen",
    "细笔": "Thin pen", "中笔": "Medium pen", "粗笔": "Thick pen", "橡皮擦": "Eraser",
    "撤销": "Undo", "重做": "Redo", "没有可以重做的": "Nothing to redo", "笔": "Pen",
    "细": "Thin", "中": "Medium", "粗": "Thick", "拖动或按方向键调比例": "Drag or use arrow keys to resize",
    "Desmos 图形计算器": "Desmos graphing calculator", "Desmos 画图": "Desmos graph",
    "一格一道": "Grid view", "一行一道": "List view", "怎么摆": "View",
    "导图全部展开 / 收起": "Expand / collapse all", "展开": "Expand", "收起": "Collapse",
    "导出成 Markdown": "Export as Markdown", "拿笔在这写": "Write with a pen",
    "换成上下两块": "Switch to stacked", "换成左右两块": "Switch to side by side",
    "裁掉多余的部分": "Trim the extra part", "查看大图": "View image", "删除": "Delete",
    "换成上下": "Stacked", "换成左右": "Side by side", "添加图片": "Add image", "手写": "Handwrite",
    "米色": "Cream", "沙色": "Sand", "薄荷": "Mint", "天蓝": "Sky", "浅粉": "Rose",
    "米白": "Ivory", "墨黑": "Ink", "陶土": "Clay", "靛青": "Indigo", "橄榄": "Olive",
    "石板": "Slate", "灰粉": "Dusty rose", "字号": "Font size",
    "外观、排版、操作": "Look, layout and tools", "数学错因库": "Math error log",
    "自己挑一个纸色": "Pick a custom paper color", "自定义纸色": "Custom paper color",
    "自定义颜色": "Custom color", "自定义背景色": "Custom background color",
    "藏蓝": "Navy", "深棕": "Dark brown", "石墨": "Graphite", "墨绿": "Forest green",
    "青瓷": "Celadon", "靛蓝": "Indigo", "樱粉": "Cherry pink", "暖白": "Warm white",
    "暖沙": "Warm sand", "雾蓝": "Mist blue", "淡紫": "Lavender", "夜色": "Night",
    "粘贴题目文字或导入码": "Paste question text or import code", "题名": "Title",
    "把这一页的题源信息套到这份文档的每一页": "Apply this page's source info to every page",
    "上传图片": "Upload image", "图片操作": "Image actions", "再加一张": "Add another",
    "在图上手写": "Write on image", "手写标注": "Handwritten note",
    "调整错题本与图形计算器的分屏比例": "Resize the split between the card and Desmos",
    "第一页": "First page", "跳到第几页": "Go to page", "最后一页": "Last page",
    "缩小": "Zoom out", "恢复 100%": "Reset to 100%", "放大": "Zoom in",
    "清空搜索": "Clear search", "打开": "Open",
    "点一下，输页码": "Click to enter page number",
    "Alt+↑/↓ 换位置 · Alt+Shift+↑/↓ 调高度": "Alt+↑/↓ move · Alt+Shift+↑/↓ resize",
    "没有可以撤回的": "Nothing to undo", "导出选项": "Export options"
  };

  var DP = {
    "贴标红 / 圈画的解析图，也可以直接打字 · 最多 3 张": "Paste your marked / circled explanation, or type · up to 3",
    "一句话：这题到底在问什么": "In one line: what is this question really asking?",
    "下次怎么避免？": "How to avoid it next time?",
    "把考点翻成一句中文": "Translate the topic into one plain line",
    "正确项字母 + 中文理由，如 D：在 SA 最北": "Correct letter + why, e.g. D: northernmost in SA",
    "错误项字母 + 为什么错，如 A：早于已知最早": "Wrong letter + why it's wrong, e.g. A: earlier than earliest known",
    "不认识的词 + 释义，一行一个": "Unfamiliar words + meaning, one per line"
  };

  var PH = {
    "搜索": "Search", "搜索设置项": "Search settings",
    "查一个词 · ambiguous / concede": "Look up a word · ambiguous / concede",
    "比如 亚太 A 卷 M1 函数": "e.g. Asia A · M1 Functions",
    "比如 亚太 A 卷 M1 词汇": "e.g. Asia A · M1 Vocabulary",
    "下面选完会自动填进来，也可以自己写": "Auto-filled from below, or type your own",
    "这道题叫什么": "Name this mistake",
    "具体是哪一页、哪一格？写清楚一点，改起来才快。":
      "Which page or field? The more detail, the faster it gets fixed.",
    "末页": "Last", "起始页": "From", "结束页": "To", "全部 · 3,7-9": "All · 3,7-9",
    "第 1 题：为什么错（看到什么、漏了什么）": "Q1: why did it go wrong? (what did you miss?)",
    "新大类": "New group", "第一项": "First item", "比如：抄错符号": "e.g. Copied a sign wrong",
    "2026年5月 美国A卷": "May 2026 · US Form A"
  };

  /* ===== 2026121717：补动态菜单/弹窗/设置页/图片查看，修用户内容被翻译与旧补丁 400ms 覆盖打架 ===== */
  Object.assign(TXT, {
    "改个名字": "Rename", "重命名": "Rename", "移到": "Move to", "颜色": "Color",
    "删除文件夹": "Delete folder", "文件夹颜色": "Folder color",
    "没有可移到的自建文件夹": "No custom folders yet",
    "点侧栏「文件夹」旁的 ＋ 新建一个，就能搬进去":
      "Tap ＋ next to Folders in the sidebar to create one, then move cards into it.",
    "删除这道题": "Delete this card", "确定": "Confirm", "删除": "Delete", "取消": "Cancel",
    "撤回": "Undo", "已复制": "Copied", "已复制，去贴吧": "Copied — go paste it",
    "文字复制好了": "Text copied", "存好了": "Saved", "已保存": "Saved",
    "已恢复默认排版": "Layout reset to default", "已回到恢复之前的样子": "Back to before the restore",
    "没有可以撤回的操作": "Nothing to undo", "没有可以重做的操作": "Nothing to redo",
    "没有可重做的": "Nothing to redo", "到头了": "Reached the end", "裁好了": "Trimmed",
    "记下了，这题不再催你": "Noted — won't remind you about this one",
    "这条的数据已经不在了": "This item's data is gone",
    "这条的数据读不出来，先别恢复": "Couldn't read this item's data — don't restore it yet",
    "正在导出，等一下": "Exporting — one moment", "正在拆笔记包…": "Unpacking note pack…",
    "库还没完全读出来，这次先不动，稍后再点一次": "Library isn't fully loaded yet — try again in a moment",
    "清理失败，刷新一次再试": "Cleanup failed — refresh and try again",
    "已经很干净了，没有可清的残留": "Already clean — no leftover data to clear",
    "自动复制没成功，文字还在框里，长按选中复制一下":
      "Auto-copy failed — text is still in the box; long-press to select and copy",
    "先写两句吧，空白复制不出东西。": "Write something first — nothing to copy yet.",
    "这道还是空的，先写点内容再导出": "This card is still empty — add something before exporting",
    "这道题已经不在了": "This card is gone", "还没打开过，先点一本": "Nothing opened yet — pick a book first",
    "错题卡上还没勾过错因": "No causes ticked on cards yet",
    "有张图读不出来，换一张试试": "Couldn't read that image — try another one",
    "正在读取…": "Loading…", "这条的数据已经不在了，只能丢掉了。": "This item's data is gone — it can only be discarded.",
    "还没提过。": "Nothing submitted yet.", "正在清理…": "Cleaning…", "没有匹配的设置项": "No matching settings",
    "常规": "General", "数据": "Data", "本机": "This device",
    "按钮、链接、右下角入口跟着换。错题卡自己的纸色在「外观 → 模板」里调。":
      "Buttons, links and corner shortcuts follow this theme. The card's own paper color lives under Look → Template.",
    "去改模板": "Open templates", "默认笔": "Default pen",
    "新打开的格子用这支笔。格子里右上角还能临时换。":
      "New slots open with this pen. You can switch anytime from a slot's top-right.",
    "圆珠笔": "Ballpoint", "钢笔": "Fountain pen", "马克笔": "Marker", "默认颜色": "Default color",
    "只有黑、蓝、红三支，够用了。": "Just black, blue and red — all you need.",
    "默认粗细": "Default thickness", "细的适合写过程，粗的适合圈重点。":
      "Thin for working out steps, thick for circling key points.",
    "放大写": "Zoom writing",
    "格子里空间小，点右上角那颗箭头，会把这一格原比例铺满整屏，带橡皮、撤销、重做。":
      "Slots are small. Tap the arrow in the top-right to fill the screen with the slot at its original scale, with eraser, undo and redo.",
    "本机占用": "Storage used", "清理缓存": "Clear cache", "备份到文件": "Back up to file",
    "图片已生成": "Image ready", "长图已生成": "Long image ready",
    "PDF 已生成": "PDF ready", "已生成": "Ready", "准备中…": "Preparing…",
    "保存到「文件」": "Save to Files", "先不存": "Not now",
    "在新页面里点「分享」→「存储到文件」": "On the new page, tap Share → Save to Files",
    "在新页面里长按文件，选「存储到文件」": "On the new page, long-press the file and choose Save to Files",
    "刷新一下页面再试，或者改用「PDF」导出。": "Refresh and try again, or export as PDF.",
    "刷新一下页面再试，或者先用「单张图片」。": "Refresh and try again, or try Single image first.",
    "PDF 没生成出来：没有内容 刷新一下页面再试，或者先用「单张图片」。": "Couldn't create the PDF: nothing to export. Refresh and try again, or try Single image first.",
    "还没备份过。手机清一次浏览器数据，题就全没了。": "Never backed up yet. Clearing browser data on your phone wipes every card.",
    "把错题、手写、错因库打包成一个文件，放网盘或拷到另一台设备。": "Packs cards, handwriting and the error log into one file — keep it in cloud storage or copy it to another device.",
    "开始备份": "Start backup", "从备份恢复": "Restore from backup",
    "合并恢复，重复的题自动跳过，不会覆盖现在的东西。":
      "Merge restore: duplicate cards are skipped automatically; nothing current is overwritten.",
    "选文件": "Choose file",
    "删掉的题先放这儿，最多留 30 条，10 天内都能找回。":
      "Deleted cards land here — up to 30 kept, restorable for 10 days.",
    "去看看": "Open trash", "版本": "Version",
    "每次更新都会自动检查，不会打断正在写的东西。":
      "Updates are checked automatically without interrupting what you're writing.",
    "数据位置": "Data location",
    "只存在这台设备的浏览器里，不联网也能用。": "Stored only in this browser on this device — works offline.",
    "哪里不对、想要什么功能，写清楚是哪一页哪一格，改起来最快。":
      "Tell us what's broken or what you need — name the page and slot so it's fastest to fix.",
    "提一条": "Send feedback", "快捷操作": "Shortcuts", "粘贴截图": "Paste screenshot",
    "点格子里贴的图，铺满屏幕看细节。": "Tap an image in a slot to view it full screen.", "点一下": "Tap",
    "新窗口打开": "Open in new window", "写完了": "Done",
    "看大图": "View image", "点一下看大图": "Tap to view image", "裁切这张图": "Crop this image",
    "删除这张图": "Delete this image", "适应屏幕": "Fit to screen", "大图查看": "Image viewer",
    "关闭大图": "Close image viewer", "图片缩放控制": "Image zoom controls",
    "滚轮或双指缩放，拖动平移，双击放大":
      "Scroll or pinch to zoom, drag to pan, double-tap to zoom in",
    "放大的图片": "Enlarged image", "拖框选要留下的部分": "Drag a box around the part to keep",
    "裁成这样": "Crop to this", "裁切图片": "Crop image",
    "裁切框：方向键移动，Shift+方向键改大小，回车确认":
      "Crop box: arrow keys move, Shift+arrows resize, Enter confirms",
    "已放进回收站，10 天内可找回": "Moved to Trash — restorable for 10 days",
    "重命名文件夹": "Rename folder"
  });

  Object.assign(ATTR, {
    "重命名文件夹": "Rename folder", "文件夹颜色": "Folder color",
    "砖红色": "Terracotta", "雾蓝色": "Slate blue", "灰绿色": "Sage green",
    "土黄色": "Ochre", "灰紫色": "Mauve", "暖灰色": "Warm grey",
    "写完了": "Done", "放大写": "Zoom writing", "裁切这张图": "Crop this image",
    "删除这张图": "Delete this image", "看大图": "View image", "点一下看大图": "Tap to view image",
    "大图查看": "Image viewer", "关闭大图": "Close image viewer",
    "图片缩放控制": "Image zoom controls", "裁切图片": "Crop image",
    "裁切框：方向键移动，Shift+方向键改大小，回车确认":
      "Crop box: arrow keys move, Shift+arrows resize, Enter confirms",
    "适应屏幕": "Fit to screen", "新窗口打开": "Open in new window",
    "滚轮或双指缩放，拖动平移，双击放大":
      "Scroll or pinch to zoom, drag to pan, double-tap to zoom in",
    "放大的图片": "Enlarged image"
  });

  Object.assign(TXT, {
    "解法一": "Solution 1", "解法二": "Solution 2", "读取失败。": "Couldn't load.", "未命名": "Untitled",
    "回收站是空的": "Trash is empty",
    "删掉的东西会在这儿躺 10 天，点「恢复」就能放回原处。":
      "Deleted cards stay here for 10 days — tap Restore to put one back.",
    "这道题还没保存过，先点「保存」，之后每改一次就会留一份记录。":
      "No saves yet — hit Save, and every change from then on keeps a snapshot.",
    "还没有历史记录。点「保存」几次之后这里就有了。":
      "No history yet. Hit Save a few times and it'll show up here.",
    "回收站空了": "Trash is empty", "已全部放回原处": "All restored",
    "新文件夹名称": "New folder name",
    "已经有同名文件夹了，换个名字": "A folder with that name already exists — pick another name",
    "新分组叫什么": "New group name", "新条目叫什么": "New item name",
    "选择背景色": "Choose background color", "选择纸色": "Choose paper color",
    "错题本": "Cuoti", "选择或拖入错题图片、PDF 或 .ntb 笔记包":
      "Choose or drop mistake images, a PDF or an .ntb note pack",
    "这个文件里的题都读不出来": "Couldn't read any cards in this file",
    "这个文件里没有能恢复的题：要么都是只填了标题、还没写内容的空题，要么文件坏了或者不是错题本的备份。":
      "No cards to restore in this file: they're all empty shells with only a title, or the file is damaged or not a Cuoti backup.",
    "文件内容不是合法的备份格式": "This file isn't a valid backup",
    "这个文件读不出来：": "Couldn't read this file: ",
    "。换一个 .ntb 备份试试。": ". Try another .ntb backup.",
    "这个文件读不出来，可能已经损坏。": "Couldn't read this file — it may be damaged.",
    "已清空，可以点「撤回上一步」，或按 Ctrl+Z 找回":
      "Cleared — tap Undo or press Ctrl+Z to get it back",
    "撤回：": "Undo: ",
    "撤回：<上一步>": "Undo: <previous step>",
    "还没打开过，先点一本": "Nothing opened yet — pick a book first",
    "主题": "Theme", "跟随系统": "System", "浅色": "Light", "深色": "Dark",
    "深色模式会把界面和错题卡纸面一起调暗；导出的 PDF 保持白底，方便打印。":
      "Dark mode dims both the UI and the card paper; exported PDFs stay white for printing.",
    "离线可用": "Works offline",
    "不需要。所有内容只在这台设备的浏览器里，断网照样写、照样导出。":
      "Not needed. Everything stays in this browser on this device — writing and exporting work offline.",
    "强调色": "Accent color", "页面背景": "Page background", "只改最外面这一层底色。":
      "Only changes the outer page background.",
    "错题卡模板": "Card template", "纸色、字体、字号、排版都在「外观」「排版」里改。":
      "Paper color, font, and size live under Look; layout lives under Layout.",
    "只换界面上的字。题目、错因、考点这些你自己写的内容不会被翻译。":
      "Only UI labels change. Your titles, causes and notes are never translated.",
    "输入一个词就能查。": "Type a word to look it up.",
    "词表是 SAT 阅读/语法里真正会考的那些词，释义只给考试里用到的那一层意思。":
      "Built from words that actually show up in SAT Reading & Writing — only the sense the test uses.",
    "是不是想查：": "Did you mean:",
    "这里只收 SAT 常考词，不是通用词典 —— 查不到不代表这个词不重要，只是它还没进这份表。":
      "Only common SAT words are included, not a general dictionary — missing here doesn't mean unimportant, just not in this list yet.",
    "换成左右两栏": "Switch to two columns", "换成上下两块": "Switch to stacked",
    "直接在这写": "Draw right here", "（未贴图）": "(no image)",
    "两种都行，上面先写，下面换个思路": "Either works — top first, bottom for another try",
    "两种都行，左边先写，右边换个思路": "Either works — left first, right for another try",
    "这份文档只有这一页，没有别的要改": "This document has only one page — nothing else to change",
    "自己挑一个纸色": "Pick your own paper tint", "有新版本": "Update available", "更新": "Update",
    "页面渲染失败": "Page failed to render", "导出中…": "Exporting…", "准备中…": "Preparing…",
    "图片已生成": "Image ready", "长图已生成": "Long image ready",
    "保存到「文件」": "Save to Files",
    "在新页面里长按图片 →「存储到照片」": "Long-press the image in the new tab → “Save to Photos”",
    "出图失败了：": "Export failed: ", "出图失败": "Export failed", "没有内容": "Nothing to export",
    "样式内容异常": "Styles failed to load", "pdf.js 没起来": "PDF engine didn't start",
    "pdf.min.js 下载失败": "Couldn't download pdf.min.js",
    "这份 PDF 结构特殊，浏览器没法只读需要的那几页": "This PDF is unusual — the browser can't read only the pages you picked",
    "文件读不出来": "Couldn't read the file",
    "错题分析": "Cause analysis", "错因分析": "Cause analysis", "死因": "Why it died",
    "一页都没渲染出来": "No pages rendered",
    "页面渲染失败": "Page failed to render",
    "题源": "Source", "年数": "Year", "月份": "Month", "卷型": "Form",
    "题型": "Skill", "难度": "Difficulty", "单元": "Unit",
    "沿用上一题": "Copy previous", "这份是上一题用过的，点一下重新套用；不想要就点「清空」": "From your previous card — tap to reuse it, or tap Clear to drop it", "套用全部": "Apply to all", "收起": "Fold",
    "清空": "Clear", "重命名": "Rename", "删除文件夹": "Delete folder",
    "主题设置": "Theme settings", "错题卡上标的（没落到具体卷子）": "Ticked on cards (no specific paper)",
    "清空错题卡上的错因标记": "Clear cause ticks on cards",
    "只清「卡片上勾的那些」，手填的卷子数据一张不动。清完上面的数就归零。":
      "Only clears ticks on cards; paper data you filled in stays. The counts above will reset after clearing.",
    "合计": "Total", "只看填过的": "Only filled rows", "＋ 卷子": "＋ Paper",
    "格子直接填题数，填完自动存。列就是卡片上那 6 项错因，两边一起算进合计。":
      "Type counts directly in cells — they save as you go. Columns are the six causes, and both sides add into the total.",
    "还没有数": "No data yet", "还没有记录过错因": "No causes recorded yet",
    "先在右边点开分类，再点最里层的条目就能加一条":
      "Open a group on the right, then tap a leaf item to add one",
    "错了几题": "How many wrong", "错了几题（1 到 20）": "How many wrong (1–20)",
    "错因排行": "Cause ranking", "还没记过任何错因": "No causes recorded yet",
    "导出 Markdown": "Export Markdown", "按大类": "By group", "最近记的": "Recently logged",
    "本来就干净": "Already clean",
    "还没提过。": "Nothing submitted yet.",
    "回全部错题": "Back to all mistakes", "再做一次 →": "Try again →", "打开 →": "Open →",
    "这一轮做完了": "All done this round",
    "今天没有要重做的了。做对的题不会再冒出来，又错的会留在队里。":
      "Nothing left to redo today. Correct ones won't come back; ones you miss stay in the queue.",
    "做对的题不会再冒出来，又错的会留在队里等你。":
      "Correct ones won't come back; ones you miss wait in the queue.",
    "做对了": "Got it", "又错": "Missed", "这里还空着": "Nothing here yet",
    "道错题": "mistakes", "本周动过": "this week", "类错因": "cause types",
    "有个配置文件没加载下来（网络抖动），刷新一下就好。":
      "One config file didn't load (network hiccup) — refresh and it'll be fine.",
    "本机存储写不进去了，刚改的内容可能没保存。 先到设置里「备份到文件」，再删掉几道旧的。":
      "Local storage is full — your latest change may not be saved. Back up to file in Settings, then delete a few old cards.",
    "图没读出来，换一张截图再试": "Couldn't read the image — try another screenshot",
    "橡皮擦：划哪儿擦哪儿": "Eraser: rub where you want to erase",
    "回到笔": "Back to pen",
    "这个浏览器不支持解压，换 Chrome/Edge 再试": "This browser can't unpack files — try Chrome/Edge",
    "这个 .ntb 里没找到 PDF": "No PDF found inside this .ntb",
    "没认出选项或答案，再粘一次？": "Couldn't find choices or an answer — paste again?",
    "这些都加过了。": "All of those were already added.",
    "至少留一套。": "Keep at least one paper.",
    "这一项已经有了。": "That item already exists.",
    "加卷子，名字写全（比如「2026年5月 美国A卷」）。 一次加很多也行：一行一个，或者用逗号隔开。":
      "Name the paper in full (e.g. “May 2026 · US Form A”). Add several at once if you like: one per line, or separated by commas.",
    "重置缩放": "Reset zoom", "稍后": "Later", "最近一份": "latest",
    "内容不是一份笔记": "This isn't a Cuoti note backup",
    "撤回加卡": "Before undo add", "清空前": "Before clear", "恢复前": "Before restore",
  });
  Object.assign(ATTR, {
    "恢复 100%": "Reset to 100%", "缩小": "Zoom out", "放大": "Zoom in",
    "点一下，输页码": "Tap to type a page number", "页码": "Page number",
    "选择背景色": "Choose background color", "选择纸色": "Choose paper color",
    "图片操作": "Image actions", "新版本": "New version",
    "查看图片": "View image", "关闭": "Close", "新名字": "New name", "清空搜索": "Clear search",
    "新分组叫什么": "New group name", "新条目叫什么": "New item name",
    "新文件夹名称": "New folder name", "加一个分组": "Add group", "加一个条目": "Add item"
  });

  /* 题源/卷子下拉只翻内置选项，用户自己填的卷名（哪怕叫「改进」「数学」）一律原样保留 */
  var SRC_MAP = {
    "专训题": "Drill", "高频题": "High-freq", "真题模考": "Real test",
    "训练": "Drills", "语法": "Grammar", "不限": "Any", "年": "Year", "月": "Month", "卷型": "Form",
    "亚洲 A 卷": "Asia A", "亚洲 B 卷": "Asia B", "北美 A 卷": "N. America A", "北美 B 卷": "N. America B",
    "国际 A 卷": "Intl A", "国际 B 卷": "Intl B", "美国 A 卷": "US A", "美国 B 卷": "US B"
  };
  var COLOR_HEX = {
    "#b0603f": "Terracotta", "#54748f": "Slate blue", "#5d7d5d": "Sage green",
    "#a8813f": "Ochre", "#7d6b91": "Mauve", "#77736c": "Warm grey"
  };
  var CN_MON = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  var SKIP = "[contenteditable],textarea,script,style,noscript,.pv-t,.mmain>b,.dh-t,.mf,.pane-text,.doc-title,[data-noi18n],.pane-text .mf,.lib-nm,#trPrevTitle,.tp-head,.tp-row span,.fb-his p,.dr-t,.ra-note,.fold-menu [data-move],.dw-def";
  var META_SEL = ".dh-m,.mmeta,.dbk span,.m2Count,.hist-meta,.hist-when,.hist-w .hist-when";
  var MON = CN_MON;
  for (var _sm = 1; _sm <= 12; _sm++) SRC_MAP[_sm + " 月"] = MON[_sm - 1];
  for (var _sy = 2015; _sy <= 2027; _sy++) SRC_MAP[_sy + " 年"] = String(_sy);
  var ATTR_NAMES = ["placeholder", "title", "aria-label", "aria-placeholder", "data-ph", "data-name", "alt"];

  function norm(s) { return String(s == null ? "" : s).replace(/\s+/g, " ").trim(); }
  function plural(n, one, many) { return n + " " + (Math.abs(n) === 1 ? one : many); }
  function dateEN(y, m, d) {
    var mi = parseInt(m, 10) - 1;
    if (mi < 0 || mi > 11) return y + "." + m + "." + d;
    return MON[mi] + " " + parseInt(d, 10) + ", " + y;
  }
  function shortDate(raw) {
    var m = /^(\d{1,2})\s*月\s*(\d{1,2})\s*日$/.exec(norm(raw));
    if (!m) return raw;
    var mi = parseInt(m[1], 10) - 1;
    return (mi >= 0 && mi < 12 ? MON[mi] : m[1]) + " " + parseInt(m[2], 10);
  }
  function altDefault(s) {
    if (s === "数学错题本") return "Math";
    if (s === "阅读错题本") return "Reading";
    return null;
  }

  function enFileName(v) {
    try {
      if (!isEN() || typeof v !== "string" || !HAN.test(v)) return v;
      var s = v;
      s = s.replace(/^错题本备份-/, "cuoti-backup-");
      s = s.replace(/^错因库 /, "Cause library ");
      s = s.replace(/^错因库-/, "cause-library-");
      s = s.replace(/^数学错题本-/, "Math notebook-");
      s = s.replace(/^阅读错题本-/, "Reading notebook-");
      s = s.replace(/^错题本-/, "Cuoti-");
      s = s.replace(/-空白(\.|$)/g, "-blank$1");
      s = s.replace(/-长图(\.|$)/g, "-long$1");
      return s;
    } catch (e) { return v; }
  }
  function patchDownloadNames() {
    try {
      if (window.__zEnDl || !window.HTMLAnchorElement) return;
      window.__zEnDl = 1;
      try {
        var OF = window.File;
        if (OF && !window.__zEnFile) {
          window.__zEnFile = 1;
          var NF = function (parts, name, opt) { return new OF(parts, enFileName(name), opt); };
          NF.prototype = OF.prototype;
          window.File = NF;
        }
      } catch (e) {}
      try {
        var __zSh = navigator.share;
        if (__zSh && !navigator.__zEnShare) {
          var __zShW = function (d) {
            try {
              if (isEN() && d && typeof d === "object" && typeof d.title === "string") {
                var tt = translate(norm(d.title));
                if (tt) {
                  var nd = { files: d.files, title: tt };
                  if (d.text !== undefined) nd.text = d.text;
                  if (d.url !== undefined) nd.url = d.url;
                  d = nd;
                }
              }
            } catch (e) {}
            return __zSh.call(navigator, d);
          };
          try {
            Object.defineProperty(navigator, "share", { configurable: true, writable: true, value: __zShW });
            navigator.__zEnShare = 1;
          } catch (e2) {
            try {
              var pr = Object.getPrototypeOf(navigator), ds = Object.getOwnPropertyDescriptor(pr, "share");
              if (ds && ds.configurable) { ds.value = __zShW; Object.defineProperty(pr, "share", ds); navigator.__zEnShare = 1; }
            } catch (e3) {}
          }
        }
      } catch (e) {}
      var d = Object.getOwnPropertyDescriptor(HTMLAnchorElement.prototype, "download");
      if (d && d.set && d.get) {
        Object.defineProperty(HTMLAnchorElement.prototype, "download", {
          configurable: true, enumerable: d.enumerable,
          get: function () { return d.get.call(this); },
          set: function (v) { try { if (isEN()) v = enFileName(v); } catch (e) {} d.set.call(this, v); }
        });
      }
    } catch (e) {}
  }

  function dynamic(s) {
    var m;
    if ((m = /^(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日$/.exec(s))) return dateEN(m[1], m[2], m[3]);
    if ((m = /^(\d+)\s*道$/.exec(s))) return plural(+m[1], "item", "items");
    if ((m = /^(\d+)\s*道错题$/.exec(s))) return plural(+m[1], "mistake", "mistakes");
    if ((m = /^(\d+)\s*张$/.exec(s))) return plural(+m[1], "page", "pages");
    if ((m = /^(\d+)\s*张空白$/.exec(s))) return +m[1] + " blank";
    if ((m = /^(\d+)\s*类错因$/.exec(s))) return +m[1] + " cause types";
    if ((m = /^(\d+)\s*分钟前$/.exec(s))) return +m[1] + " min ago";
    if ((m = /^(\d+)\s*小时前$/.exec(s))) return +m[1] + " hr ago";
    if ((m = /^(\d+)\s*天前$/.exec(s))) return plural(+m[1], "day", "days") + " ago";
    if ((m = /^还能再放\s*(\d+)\s*条$/.exec(s))) return m[1] + " slots left";
    if ((m = /^没搜到「([\s\S]+)」$/.exec(s))) return "No matches for “" + m[1] + "”";
    if ((m = /^最多留\s*(\d+)\s*条$/.exec(s))) return "Up to " + m[1] + " items";
    if ((m = /^保存\s*·\s*(\d+)\s*张\s*·\s*(\d+)\s*张空白$/.exec(s)))
      return "Saved · " + plural(+m[1], "page", "pages") + " · " + m[2] + " blank";
    if ((m = /^导入\s*(\d+)\s*页，每一格都能改$/.exec(s)))
      return "Imported " + plural(+m[1], "page", "pages") + " — every slot is editable";
    if ((m = /^词表里没有[「“"](.+)[」”"]$/.exec(s))) return "No entry for “" + m[1] + "”";
    if ((m = /^所有套卷加起来，共\s*(\d+)\s*次$/.exec(s))) return "Across all cards, " + m[1] + " total";
    if ((m = /^已用\s*(.+)$/.exec(s))) return m[1] + " used";
    if ((m = /^上限\s*(.+?)（(.+)）$/.exec(s))) return "Limit " + m[1] + " (" + m[2] + ")";
    if ((m = /^还没写题。按一张题图加手写算，还能放大约\s*(\d+)\s*道。额度由浏览器分配（Chrome 一般几个 G，Safari 少得多），快满了先下载备份再清。$/.exec(s)))
      return "Nothing written yet. At one image plus handwriting per card, about " + m[1] +
        " cards fit. Quota is set by the browser (usually several GB on Chrome, much less on Safari) — back up before clearing if it fills up.";
    if ((m = /^全部\s*(\d+)\s*道\s*→$/.exec(s))) return "All " + m[1] + " items →";
    if ((m = /^(\d+)\s*条$/.exec(s))) return plural(+m[1], "item", "items");
    if ((m = /^(\d+)\s*次$/.exec(s))) return plural(+m[1], "time", "times");
    if ((m = /^(\d{1,2})\s*月\s*(\d{1,2})\s*日\s+(\d{1,2}:\d{2})$/.exec(s))) { var _mt = +m[1] - 1; if (_mt >= 0 && _mt < 12) return MON[_mt] + " " + +m[2] + ", " + m[3]; }
    if ((m = /^(\d+)\s*月\s*(\d+)\s*日$/.exec(s))) { var _mi = +m[1] - 1; if (_mi >= 0 && _mi < 12) return MON[_mi] + " " + +m[2]; }
    if ((m = /^上一步：(.+?)（点撤回就能还原）$/.exec(s))) return "Previous step: " + actionText(m[1]) + " (tap Undo to restore)";
    if ((m = /^(\d+)\s*项残留$/.exec(s))) return m[1] + " leftovers";
    if ((m = /^找到\s*(\d+)\s*项设置$/.exec(s))) return m[1] + " settings found";
    if ((m = /^有\s*(\d+)\s*道该重做了$/.exec(s))) return m[1] + " due for review";
    if ((m = /^(\d+)\s*页\s*·\s*(.+)$/.exec(s))) return plural(+m[1], "page", "pages") + " · " + enFileName(m[2]);
    if ((m = /^生成\s*(\d+)\/(\d+)$/.exec(s))) return "Generating " + m[1] + "/" + m[2];
    if ((m = /^图片已生成\s*·\s*(\d+)\s*张$/.exec(s))) return "Image ready · " + plural(+m[1], "image", "images");
    if ((m = /^已选\s*(\d+)\s*个$/.exec(s))) return m[1] + " selected";
    if ((m = /^全部还原$/.exec(s))) return "Restore all";
    if ((m = /^还原选中\s*(\d+)$/.exec(s))) return "Restore (" + m[1] + ")";
    if ((m = /^删除选中\s*(\d+)$/.exec(s))) return "Delete (" + m[1] + ")";
    if ((m = /^已保存\s*(\d+)\s*张图片$/.exec(s))) return "Saved " + plural(+m[1], "image", "images");
    if ((m = /^(.+?)\s*等\s*(\d+)\s*个文件\s*·\s*PNG$/.exec(s))) {
      var _fn = enFileName(m[1]), _more = +m[2] - 1;
      return _fn + (_more > 0 ? " + " + _more + (_more === 1 ? " more file" : " more files") : "") + " · PNG";
    }
    if ((m = /^出图失败了：(.+)$/.exec(s))) {
      var _em = norm(m[1]).replace(/\s*刷新一下页面再试，或者改用「PDF」导出。$/, "");
      var _eh = norm(m[1]).indexOf("刷新一下页面再试") >= 0;
      var _et = translate(norm(_em)) || _em;
      return "Couldn't create the image: " + _et + (_eh ? ". Refresh and try again, or export as PDF." : "");
    }
    if ((m = /^PDF 没生成出来：(.+)$/.exec(s))) {
      var _pm = norm(m[1]).replace(/\s*刷新一下页面再试，或者先用「单张图片」。$/, "");
      var _ph = norm(m[1]).indexOf("刷新一下页面再试") >= 0;
      var _pt = translate(norm(_pm)) || _pm;
      return "Couldn't create the PDF: " + _pt + (_ph ? ". Refresh and try again, or try Single image first." : "");
    }
    if ((m = /^备份已下载：(.+)$/.exec(s))) return "Backup downloaded: " + enFileName(m[1]);
    if ((m = /^备份已下载，但有\s*(\d+)\s*道题的正文没读出来，那几道在文件里是空的。刷新一次页面再备份，别拿这份去换设备。$/.exec(s)))
      return "Backup downloaded, but the body of " + plural(+m[1], "card", "cards") +
        " couldn't be read — those cards are empty in the file. Refresh the page and back up again before switching devices.";
    if ((m = /^每道题平均约 (.+?)，按这个体积还能放大约 (\d+) 道。额度由浏览器分配（Chrome 一般几个 G，Safari 少得多），快满了先下载备份再清。$/.exec(s)))
      return "About " + m[1] + " per card, so about " + m[2] + " cards fit at this size. Quota is set by the browser (usually several GB on Chrome, much less on Safari) — back up before clearing if it fills up.";
    if ((m = /^上次备份：(.+?)。放网盘或拷到另一台设备，换手机时选这个文件就能回来。$/.exec(s))) {
      var _bd = m[1];
      if (_bd === "今天") _bd = "Today";
      else if (_bd === "昨天") _bd = "Yesterday";
      else _bd = _bd.replace(/^(\d+)\s*天前$/, "$1 days ago");
      return "Last backup: " + _bd + ". Keep it in cloud storage or copy it to another device — pick this file when switching phones.";
    }
    if ((m = /^其他：(.+)$/.exec(s))) return "Other: " + m[1];
    if ((m = /^刚刚$/.exec(s))) return "Just now";
    if ((m = /^今天$/.exec(s))) return "Today";
    if ((m = /^昨天$/.exec(s))) return "Yesterday";
    if ((m = /^前天$/.exec(s))) return "2 days ago";
    return null;
  }

  function translate(raw) {
    var s = norm(raw);
    if (!s || !HAN.test(s)) return null;
    if (TXT.hasOwnProperty(s)) return TXT[s];
    var d = dynamic(s);
    if (d != null) return d;
    return null;
  }

  function metaText(raw) {
    var s = norm(raw);
    if (!s || !HAN.test(s)) return null;
    var d = dynamic(s);
    if (d != null) return d;
    var parts = s.split(/\s*·\s*/), ch = false;
    parts = parts.map(function (p) {
      var t = norm(p), q = translate(t);
      if (q == null && t === "张") q = "pg";
      if (q == null && t === "次") q = "times";
      if (q != null) { ch = true; return q; }
      return p;
    });
    return ch ? parts.join(" · ") : null;
  }

  /* 历史快照摘要：前缀是固定词就翻，后面的笔记摘要是用户内容，原样保留 */
  function histMeta(raw) {
    var s = norm(raw);
    if (!s || !HAN.test(s)) return null;
    if (s === "空白") return "blank";
    var parts = s.split(/\s*·\s*/), ch = false;
    parts = parts.map(function (p) {
      var t = norm(p), q = null, m;
      if (t === "手动保存") q = "Manual save";
      else if (t === "自动保存") q = "Auto-save";
      else if (t === "撤回加卡") q = "Before undo add";
      else if (t === "清空前") q = "Before clear";
      else if (t === "恢复前") q = "Before restore";
      else if (t === "保存") q = "Saved";
      else if (t === "空白") q = "blank";
      else if ((m = /^(\d+)\s*张空白$/.exec(t))) q = m[1] + " blank";
      else if ((m = /^(\d+)\s*张$/.exec(t))) q = plural(+m[1], "page", "pages");
      if (q != null) { ch = true; return q; }
      return p;
    });
    return ch ? parts.join(" · ") : null;
  }

  function trashSub(raw) {
    var s = norm(raw), m = /^(数学|阅读)\s*·\s*(\d+)\s*张\s*·\s*还剩\s*(\d+)\s*天$/.exec(s);
    if (!m) return null;
    var d = +m[3];
    return (m[1] === "阅读" ? "Reading" : "Math") + " · " + plural(+m[2], "page", "pages") +
      " · " + d + (d === 1 ? " day left" : " days left");
  }
  function trashPrevMeta(raw) {
    var s = norm(raw), m = /^(数学|阅读)\s*·\s*(\d+)\s*张\s*·\s*删除于\s*(.+)$/.exec(s);
    if (!m) return null;
    return (m[1] === "阅读" ? "Reading" : "Math") + " · " + plural(+m[2], "page", "pages") +
      " · Deleted " + shortDate(m[3]);
  }
  function libMeta(raw) {
    var s = norm(raw);
    if (!s || !HAN.test(s)) return null;
    var parts = s.split(/\s*·\s*/), ch = false;
    parts = parts.map(function (p) {
      var t = norm(p), q = null, m;
      if ((m = /^(\d+)\s*张$/.exec(t))) q = plural(+m[1], "page", "pages");
      else if ((m = /^(\d+)\s*年$/.exec(t))) q = m[1];
      else if ((m = /^(\d{1,2})\s*月$/.exec(t))) { var mi = +m[1] - 1; if (mi >= 0 && mi < 12) q = MON[mi]; }
      else if (t === "空题") q = "Blank";
      if (q != null) { ch = true; return q; }
      return p;
    });
    return ch ? parts.join(" · ") : null;
  }

  function storeText(s) {
    var m;
    if ((m = /^已用\s*(.+)$/.exec(s))) return m[1] + " used";
    if ((m = /^上限\s*(.+?)（(.+)）$/.exec(s))) return "Limit " + m[1] + " (" + m[2] + ")";
    if ((m = /^还没写题。按一张题图加手写算，还能放大约\s*(\d+)\s*道。额度由浏览器分配（Chrome 一般几个 G，Safari 少得多），快满了先下载备份再清。$/.exec(s)))
      return "Nothing written yet. At one image plus handwriting per card, about " + m[1] +
        " cards fit. Quota is set by the browser (usually several GB on Chrome, much less on Safari) — back up before clearing if it fills up.";
    if (s === "正在清理…") return "Cleaning…";
    return translate(s);
  }

  var CAUSE_MAP = {
    "粗心问题": "Careless errors", "读题": "Reading", "转图文": "Translate to math", "计算": "Calculation",
    "计算器": "Calculator", "其他": "Other", "读题问题": "Reading the question", "没读懂": "Didn't understand",
    "知识点问题": "Knowledge gaps", "代数": "Algebra", "数据与统计": "Data & stats", "高等数学": "Advanced math",
    "几何": "Geometry", "思路问题": "Approach", "被题目吓到": "Intimidated", "没识别出考点": "Missed the topic",
    "没用上题目信息": "Ignored given info", "对题目有预设": "Assumed too early", "流程问题": "Process",
    "细致读题": "Read carefully", "落笔核查": "Check while writing", "简单核查": "Quick check",
    "跳题和时间管理": "Skipping & timing", "时间不够": "Time pressure", "速度": "Speed"
  };
  function causeMeta(raw) {
    var s = norm(raw), m;
    if (!s || !HAN.test(s)) return null;
    if ((m = /^7 天里\s*(\d+)\s*次$/.exec(s))) return m[1] + (m[1] === "1" ? " time" : " times") + " in 7 days";
    var parts = s.split(/\s*·\s*/), ch = false;
    parts = parts.map(function (p) {
      var t = norm(p), q = null;
      if (CAUSE_MAP.hasOwnProperty(t)) { q = CAUSE_MAP[t]; ch = true; }
      else if ((m = /^最近\s*(.+)$/.exec(t))) {
        var dt = dynamic(norm(m[1])) || m[1];
        q = "Latest " + dt; ch = true;
      } else if (t === "今天") { q = "Today"; ch = true; }
      else if (t === "昨天") { q = "Yesterday"; ch = true; }
      return q != null ? q : p;
    });
    return ch ? parts.join(" · ") : null;
  }

  function restoreMsg(s) {
    if (!/^(恢复完成：|没新增题目|这个文件里的题都读不出来)/.test(s)) return null;
    var out = "", m;
    if ((m = /^恢复完成：新增\s*(\d+)\s*道/.exec(s))) out = "Restore complete: " + plural(+m[1], "new card", "new cards");
    else if (/^没新增题目/.test(s)) out = "No new cards";
    else if (/^这个文件里的题都读不出来/.test(s))
      return "None of the cards in this file could be read — it may be damaged or not a Cuoti backup.";
    else return null;
    if ((m = /，已有\s*(\d+)\s*道跳过/.exec(s))) out += ", " + m[1] + " already existed (skipped)";
    if ((m = /，(\d+)\s*条读不出来已忽略/.exec(s))) out += ", " + plural(+m[1], "unreadable item", "unreadable items") + " ignored";
    var extras = [];
    if ((m = /文件夹\s*(\d+)\s*个/.exec(s))) extras.push(plural(+m[1], "folder", "folders"));
    if (/错因库/.test(s)) extras.push("cause library");
    if (/错因表/.test(s)) extras.push("cause table");
    if ((m = /回收站\s*(\d+)\s*条/.exec(s))) extras.push(plural(+m[1], "trash item", "trash items"));
    if (extras.length) out += ". Also restored: " + extras.join(", ") + ".";
    else out += ".";
    return out;
  }

  /* 撤回/重做按钮 tooltip 与 #undoTip 里的动作名（内部固定模板，不是用户正文） */
  function actionText(raw) {
    var s = norm(raw), m;
    if (!s) return s;
    var t = translate(s);
    if (t != null) return t;
    if ((m = /^删掉「(.+?)」$/.exec(s))) return "Delete “" + (m[1] === "未命名" ? "Untitled" : m[1]) + "”";
    if ((m = /^加了\s*(\d+)\s*张空题$/.exec(s))) return "Added " + plural(+m[1], "blank card", "blank cards");
    if ((m = /^再加\s*(\d+)\s*张$/.exec(s))) return "Add " + plural(+m[1], "more page", "more pages");
    if (s === "清空这道题") return "Clear this card";
    if (s === "再清空一次") return "Clear again";
    if (s === "再换回去") return "Restore again";
    if (s === "重做") return "Redo";
    if ((m = /^恢复到\s*(.+)$/.exec(s))) return "Restore to " + (translate(norm(m[1])) || m[1]);
    return s;
  }

  function askText(s) {
    var m;
    if ((m = /^删掉「(.+?)」？\s*会先进回收站，10 天内都能找回。$/.exec(s)))
      return "Delete “" + m[1] + "”? It goes to Trash first — you can restore it for 10 days.";
    if ((m = /^彻底删掉「(.+?)」？\s*这一步找不回来了。$/.exec(s)))
      return "Delete “" + m[1] + "” permanently? This can't be undone.";
    if ((m = /^把「(.+?)」这套卷子连同填过的数一起删掉？$/.exec(s)))
      return "Delete the “" + m[1] + "” paper and the counts you filled in?";
    if ((m = /^删除选中的\s*(\d+)\s*个？\s*删了就找不回来。$/.exec(s)))
      return "Delete " + plural(+m[1], "selected item", "selected items") + "? This can't be undone.";
    if ((m = /^删除选中的\s*(\d+)\s*个？…?$/.exec(s)))
      return "Delete " + plural(+m[1], "selected item", "selected items") + "?";
    if ((m = /^删除这一张错题卡？\s*删了可以按 Ctrl\+Z 撤回。$/.exec(s)))
      return "Delete this mistake card? Press Ctrl+Z to undo.";
    if ((m = /^清空所有内容？\s*清完可以点「撤回」，或者按 Ctrl\+Z 找回来。$/.exec(s)))
      return "Clear everything? Tap Undo afterward, or press Ctrl+Z to get it back.";
    if ((m = /^把每块的位置和高度都恢复成默认？$/.exec(s)))
      return "Reset every block's position and height to default?";
    if ((m = /^清理缓存？\s*只扫没人引用的残留：删掉的题留下的正文、图片、手写和旧快照。\s*错题、回收站里的东西、文件夹和所有设置，一项都不动。$/.exec(s)))
      return "Clear cache? It only removes unreferenced leftovers: bodies, images, ink and old snapshots from deleted cards. Cards, Trash, folders and all settings stay untouched.";
    if ((m = /^把这道题换回这个时间点的内容？\s*换完还能再撤回。$/.exec(s)))
      return "Switch this card back to this snapshot? You can undo afterward.";
    if ((m = /^把每道数学错题卡上勾的「错因」全清掉？\s*手填的卷子数据不受影响，清了撤不回来。$/.exec(s)))
      return "Clear every cause ticked on all math cards? Paper data you filled in stays; clearing can't be undone.";
    if ((m = /^这份 PDF 有\s*(\d+)MB，浏览器一边读一边转图会慢，扫描件更慢。\s*只导页范围里的那几页，继续？$/.exec(s)))
      return "This PDF is " + m[1] + " MB — converting pages in the browser is slow, especially for scans. Import only the pages in your range and continue?";
    var rm = restoreMsg(s);
    if (rm) return rm;
    if ((m = /^这个文件里没有错题。\s*选的是「错题本备份-日期\.json(\.gz)?」吗？$/.exec(s)))
      return "No cards in this file. Did you pick a “Cuoti-backup-date.json" + (m[1] || "") + "” file?";
    if ((m = /^这个文件读不开。\s*是不是选了被压过的 \.gz 但浏览器不支持解压？换成 Chrome 内核的浏览器试试。$/.exec(s)))
      return "Can't open this file. Picked a gzipped .gz file this browser can't unpack? Try a Chromium-based browser.";
    if ((m = /^清空回收站？这\s*(\d+)\s*个就彻底没了，找不回来。$/.exec(s)))
      return "Empty Trash? " + plural(+m[1], "item", "items") + " will be gone for good.";
    if ((m = /^删掉选中的\s*(\d+)\s*个？删了就找不回来。$/.exec(s)))
      return "Delete " + plural(+m[1], "selected item", "selected items") + "? This can't be undone.";
    if ((m = /^把这一页的题源「(.+?)」套到其余\s*(\d+)\s*页？这些页原来的题源会被替换。$/.exec(s)))
      return "Apply this page's source “" + m[1] + "” to the other " + plural(+m[2], "page", "pages") + "? Their current sources will be replaced.";
    if ((m = /^删掉「(.+?)」这一组（(\d+)\s*项）？$/.exec(s)))
      return "Delete the “" + m[1] + "” group (" + plural(+m[2], "item", "items") + ")?";
    if (s === "这个大类已经有了。") return "That group already exists.";
    if ((m = /^新大类的名字（比如「审题」「验算」）：$/.exec(s)))
      return "New group name (e.g. “Format”, “Check”):";
    if ((m = /^「(.+?)」下面的第一项叫什么？$/.exec(s)))
      return "What's the first item under “" + m[1] + "”?";
    if (s === "有张图读不出来，换一张试试") return "Couldn't read that image — try another one";
    if (s === "这一格已经有图了，要换图先点 × 删掉原来的") return "This slot already has an image — tap × to remove it first";
    if (s === "一次只能贴一张图，已放第一张") return "One image per slot — added the first one";
    if (s === "先点一下空白图框，再粘贴图片") return "Tap an empty image slot first, then paste";
    if (s === "先打开一道题，点一下空白图框再粘贴") return "Open a card, tap an empty image slot, then paste";
    if ((m = /^这个 \.ntb 没拆开：(.+)$/.exec(s))) return "Couldn't unpack this .ntb: " + (translate(norm(m[1])) || m[1]);
    if ((m = /^这一格最多贴\s*(\d+)\s*张图$/.exec(s))) return "This slot holds up to " + m[1] + " images";
    if ((m = /^往「(.+?)」里加一项，写错因：$/.exec(s))) return "Add an item under “" + m[1] + "” — what went wrong?";
    if ((m = /^这个 PDF 没读出来：(.+?)\s*可以改小页码范围再试，或者先用截图导。$/.exec(s)))
      return "Couldn't read this PDF: " + (translate(norm(m[1])) || m[1]).replace(/[.。!！?？\s]+$/, "") + ". Try a smaller page range, or use screenshots first.";
    var d = translate(s);
    return d;
  }

  function dictFrom(s) {
    var m = /^你查的是(.+?)，(.+?)是它的原形$/.exec(s);
    if (!m) return null;
    return "You searched “" + m[1] + "” — “" + m[2] + "” is its base form";
  }
  function dictLead(s) {
    var m = /^以「(.+?)」开头 · (\d+)\s*个词(?: \/ 还有\s*(\d+))?$/.exec(s);
    if (!m) return null;
    return "Starting with “" + m[1] + "” · " + m[2] + (m[3] ? " shown (+" + m[3] + " more)" : " words");
  }

  function toastText(s) {
    var m;
    if (s === "已放进回收站，10 天内可找回") return "Moved to Trash — restorable for 10 days";
    if ((m = /^数学本没有选项格，识别到\s*(\d+)\s*个选项，没有导入；文字还在框里，带选项的题请用截图或 PDF 导入。$/.exec(s)))
      return "Math cards have no choice slots — found " + m[1] +
        " choices, so nothing was imported. Your text is still in the box; use a screenshot or PDF for questions with choices.";
    if ((m = /^回收站只留\s*(\d+)\s*条，最老的\s*(\d+)\s*条已清掉$/.exec(s)))
      return "Trash keeps " + m[1] + " items — oldest " + m[2] + " cleared";
    if ((m = /^已彻底删除「(.+?)」$/.exec(s))) return "Permanently deleted “" + m[1] + "”";
    if ((m = /^已放回\s*(\d+)\s*个$/.exec(s))) return "Restored " + plural(+m[1], "item", "items");
    if ((m = /^已放回\s*(.+)$/.exec(s))) return "Restored " + m[1];
    if ((m = /^删掉了\s*(\d+)\s*个$/.exec(s))) return "Deleted " + plural(+m[1], "item", "items");
    if ((m = /^删掉了\s*(.+)$/.exec(s))) return "Deleted " + m[1];
    if ((m = /^撤回：\s*(.+)$/.exec(s))) return "Undo: " + actionText(m[1]);
    if ((m = /^这个文件读不出来：(.+?)。换一个 \.ntb 备份试试。$/.exec(s)))
      return "Couldn't read this file: " + (translate(norm(m[1])) || m[1]) + ". Try another .ntb backup.";
    if ((m = /^清掉了\s*(\d+)\s*处标记$/.exec(s))) return "Cleared " + m[1] + " ticks";
    if ((m = /^图片已生成\s*·\s*(\d+)\s*张$/.exec(s))) return "Image ready · " + plural(+m[1], "image", "images");
    if ((m = /^图片已生成\s*·\s*(.+)$/.exec(s))) return "Image ready · " + (translate(norm(m[1])) || m[1]);
    if ((m = /^长图已生成\s*·\s*(.+)$/.exec(s))) return "Long image ready · " + (translate(norm(m[1])) || m[1]);
    if ((m = /^其余\s*(\d+)\s*页都改成这份题源了$/.exec(s))) return "Other " + m[1] + " pages switched to this source";
    if ((m = /^有\s*(\d+)\s*项残留$/.exec(s))) return m[1] + " leftovers";
    if ((m = /^(\d+)\s*张图都复制好了$/.exec(s))) return m[1] + " images copied";
    if ((m = /^这个 PDF 没读出来：(.+?)\s*可以改小页码范围再试，或者先用截图导。$/.exec(s)))
      return "Couldn't read this PDF: " + (translate(norm(m[1])) || m[1]).replace(/[.。!！?？\s]+$/, "") + ". Try a smaller page range, or use screenshots first.";
    if ((m = /^这个 PDF 没读出来：(.+)$/.exec(s))) return "Couldn't read this PDF: " + (translate(norm(m[1])) || m[1]);
    if ((m = /^已找回「(.+?)」$/.exec(s))) return "Restored “" + (m[1] === "未命名" ? "Untitled" : m[1]) + "”";
    if ((m = /^已移到「(.+?)」$/.exec(s))) return "Moved to “" + m[1] + "”";
    if ((m = /^图放进「(原题|空题)」格了 · 多余的点图右下角「裁」切掉$/.exec(s)))
      return "Image added to “" + (m[1] === "原题" ? "Original" : "Blank") + "” · tap the image and Crop to trim extras";
    if ((m = /^图放进「(.+?)」$/.exec(s))) return "Image added to “" + (m[1] === "原题" ? "Original" : m[1] === "空题" ? "Blank" : m[1]) + "”";
    if ((m = /^已恢复到\s*(.+?)\s+(\d{1,2}:\d{2})$/.exec(s)))
      return "Restored to " + (translate(norm(m[1])) || m[1]) + ", " + m[2];
    if ((m = /^已恢复到\s*(.+)$/.exec(s))) return "Restored to " + (translate(norm(m[1])) || m[1]);
    if ((m = /^已撤回，删掉刚加的\s*(.+)$/.exec(s))) return "Undone — removed " + (translate(norm(m[1])) || m[1]);
    if ((m = /^已重做：又加了\s*(.+)$/.exec(s))) return "Redone — added " + (translate(norm(m[1])) || m[1]) + " again";
    if ((m = /^已重做：又删掉一次$/.exec(s))) return "Redone — deleted again";
    if ((m = /^已撤回，题目回来了$/.exec(s))) return "Undone — the card is back";
    if ((m = /^已撤回，内容回来了$/.exec(s))) return "Undone — your content is back";
    if ((m = /^明天还在队里$/.exec(s))) return "Still in the queue tomorrow";
    if ((m = /^清掉了\s*(\d+)\s*道空错题（没写东西的不进回收站）$/.exec(s)))
      return "Cleared " + plural(+m[1], "empty card", "empty cards") + " (empty cards don't go to Trash)";
    if ((m = /^加了\s*(\d+)\s*套，(\d+)\s*套本来就有$/.exec(s)))
      return "Added " + plural(+m[1], "paper", "papers") + " · " + m[2] + " already existed";
    if ((m = /^已经\s*(\d+)\s*张了，加不动了$/.exec(s))) return "Already at " + m[1] + " pages — can't add more";
    if ((m = /^最多\s*(\d+)\s*张，这次加\s*(\d+)\s*张$/.exec(s))) return "Up to " + m[1] + " pages — adding " + m[2] + " this time";
    if ((m = /^最多\s*(\d+)\s*张，先删几张$/.exec(s))) return "Up to " + m[1] + " pages — remove some first";
    if ((m = /^最多\s*(\d+)\s*张，多的没加$/.exec(s))) return "Up to " + m[1] + " pages — extras were skipped";
    if ((m = /^清理完成，释放约\s*(.+?)（(\d+)\s*项残留）$/.exec(s)))
      return "Cleanup done — freed about " + m[1] + " (" + plural(+m[2], "leftover", "leftovers") + ")";
    if ((m = /^清理完成，释放约\s*(.+)$/.exec(s))) return "Cleanup done — freed about " + m[1];
    if ((m = /^默认笔改成\s*(.+)$/.exec(s))) {
      var pn = norm(m[1]);
      return "Default pen set to " + (translate(pn) || trAttr(pn) || pn);
    }
    if ((m = /^默认颜色换成\s*(.+)$/.exec(s))) {
      var cl = norm(m[1]);
      if (HAN.test(cl)) cl = ({ "黑": "Black", "蓝": "Blue", "红": "Red" })[cl] || translate(cl) || trAttr(cl + "笔") || cl;
      cl = cl.replace(/\s*pen$/i, "");
      return "Default color set to " + cl;
    }
    if ((m = /^PDF 已保存：(.+)$/.exec(s))) return "PDF saved: " + enFileName(m[1]);
    if ((m = /^长图已保存：(.+)$/.exec(s))) return "Long image saved: " + enFileName(m[1]);
    if ((m = /^加了\s*(.+)$/.exec(s))) return "Added " + m[1];
    if ((m = /^正在放第\s*(\d+)\s*张…$/.exec(s))) return "Placing page " + m[1] + "…";
    if ((m = /^正在读第\s*(\d+)\s*页…$/.exec(s))) return "Reading page " + m[1] + "…";
    if ((m = /^正在读第\s*(\d+)\s*\/\s*(\d+)\s*页（共\s*(\d+)\s*页）$/.exec(s)))
      return "Reading page " + m[1] + " of " + m[2] + " (file has " + m[3] + " pages)";
    if ((m = /^文字和\s*(\d+)\s*张图都复制好了$/.exec(s)))
      return "Text and " + plural(+m[1], "image", "images") + " copied";
    return translate(s);
  }

  function setNodeVal(n, v) {
    var old = n.nodeValue || "";
    var lead = (old.match(/^\s*/) || [""])[0];
    var trail = (old.match(/\s*$/) || [""])[0];
    n.nodeValue = lead + v + trail;
  }

  function dashMeta(raw) {
    var s = norm(raw), m;
    if (!s || !HAN.test(s)) return null;
    var parts = s.split(/\s*·\s*/), ch = false;
    parts = parts.map(function (p) {
      var t = norm(p), q = null;
      if ((m = /^(\d+)\s*月\s*(\d+)\s*日$/.exec(t))) { var mi = +m[1] - 1; if (mi >= 0 && mi < 12) q = MON[mi] + " " + +m[2]; }
      if (q == null) q = altDefault(t);
      if (q == null) q = dynamic(t);
      if (q != null) { ch = true; return q; }
      return p;
    });
    return ch ? parts.join(" · ") : null;
  }

  function docSummary(raw) {
    var s = norm(raw), m;
    if (!s || !HAN.test(s)) return null;
    if (s === "真题模考") return "Real test";
    if (s === "高频题") return "High-freq";
    if (s === "语法") return "Grammar";
    if ((m = /^训练\s*·\s*(.+)$/.exec(s))) {
      return "Drills · " + m[1].split(/\s*·\s*/).map(function (x) {
        var t = norm(x);
        return SRC_MAP[t] || (translate(t) != null ? translate(t) : t);
      }).join(" · ");
    }
    if ((m = /^专训题\s*·\s*Topic\s*(.*)$/.exec(s))) return "Drill · Topic " + m[1];
    if ((m = /^TD\s*·\s*单元\s*(.*)$/.exec(s))) return "TD · Unit " + m[1];
    m = /^(?:(\d{4})\s*年)?\s*(?:(\d{1,2})\s*月)?\s*(.*)$/.exec(s);
    if (m) {
      var parts = [], paper = norm(m[3] || ""), known = false;
      if (m[1]) { parts.push(m[1]); known = true; }
      if (m[2]) { var mi = +m[2] - 1; parts.push(mi >= 0 && mi < 12 ? MON[mi] : m[2]); known = true; }
      if (paper) {
        if (SRC_MAP.hasOwnProperty(paper)) { parts.push(SRC_MAP[paper]); known = true; }
        else parts.push(paper);
      }
      if (known && parts.length) return parts.join(" ");
    }
    return null;
  }
  function docMiss(raw) {
    var s = norm(raw), m = /^还差\s*(.+)$/.exec(s);
    if (!m) return null;
    var map = { "年份": "Year", "月份": "Month", "卷型": "Form", "单元": "Unit", "题型": "Type", "难度": "Difficulty" };
    return "Missing " + m[1].split(/[、,，\s]+/).filter(Boolean).map(function (x) {
      var t = norm(x);
      return map[t] || t;
    }).join(", ");
  }

  function processTextNode(n) {
    if (!n || n.nodeType !== 3) return false;
    var p = n.parentElement;
    if (!p) return false;
    var raw0 = n.nodeValue || "";
    if (!HAN.test(raw0)) return false;
    var s0 = norm(raw0);
    if (p.closest("#trPrevTitle,.lib-nm,.dr-t")) {
      if (s0 === "未命名") { setNodeVal(n, "Untitled"); return true; }
      if (s0.indexOf("未命名 · ") === 0) { setNodeVal(n, "Untitled · " + s0.slice(6)); return true; }
      return false;
    }
    /* 第256轮远端 guard 把 #sideLastName / #m2Title 一并标了 data-noi18n 防误翻用户题名，
       但这两个位置也会显示应用自己的标签（还没有/今天/该重做/全部笔记），这些必须照常翻；
       自定义题名/文件夹名不在白名单里，仍保持原样。 */
    var gUI = p.closest && p.closest("#sideLastName,#m2Title");
    if (gUI) {
      var gMap = { "还没有": "None yet", "今天": "Today", "该重做": "Redo", "搜索": "Search", "全部笔记": "All notes" };
      if (Object.prototype.hasOwnProperty.call(gMap, s0)) { setNodeVal(n, gMap[s0]); return true; }
    }
    if (p.closest && p.closest(SKIP)) return false;
    var raw = raw0;
    var s = s0, out = null, m;
    if (p.closest(".pv-chip,.fname,.dbk b")) {
      out = altDefault(s);
    } else if (p.closest(".doc-sel option,.dd-opt,.pps-o,.pps-t")) {
      if (SRC_MAP.hasOwnProperty(s)) out = SRC_MAP[s];
    } else if (p.closest(".rk-main i")) {
      out = causeMeta(raw);
    } else if (p.closest("#causePanel")) {
      if (s === "次") out = "times";
      else if (s === "题") out = "cards";
      else if ((m = /^7 天里\s*(\d+)\s*次$/.exec(s))) out = m[1] + (m[1] === "1" ? " time" : " times") + " in 7 days";
      else out = translate(raw);
    } else if (p.closest(".doc-fold b")) {
      out = docSummary(raw);
    } else if (p.closest(".doc-miss")) {
      out = docMiss(raw);
    } else if (p.closest(".dh-m,.dr-m")) {
      out = dashMeta(raw);
    } else if (p.closest(".hist-when i")) {
      out = histMeta(raw);
    } else if (p.closest("#trPrevMeta")) {
      out = trashPrevMeta(raw);
    } else if (p.closest(".trash-row .lib-sub")) {
      out = trashSub(raw);
    } else if (p.closest("#storeCapL,#storeCapR,#storeTip")) {
      out = storeText(s);
    } else if (p.closest("#askTxt")) {
      out = askText(s);
    } else if (p.closest(".dw-from")) {
      out = dictFrom(s);
    } else if (p.closest(".dw-lead")) {
      out = dictLead(s);
    } else if (p.closest(".lib-sub")) {
      out = libMeta(raw);
    } else if (p.closest("#toast,.toast")) {
      out = toastText(s);
    } else if (p.closest("#fbPanel .fb-his-h em")) {
      if (s === "已复制") out = "Copied";
    } else {
      if (p.closest(META_SEL)) out = metaText(raw);
      if (out == null) out = translate(raw);
    }
    if (out != null && out !== s) {
      if (p.closest("#importPanel")) {
        if (s === "只导第") out = "From page";
        else if (s === "页 到第") out = "to page";
        else if (s === "页") out = "";
      }
      setNodeVal(n, out);
      return true;
    }
    return false;
  }

  function walk(root) {
    if (!root) return;
    var tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    var n, list = [];
    while ((n = tw.nextNode())) list.push(n);
    for (var i = 0; i < list.length; i++) processTextNode(list[i]);
  }

  function trAttr(v) {
    var s = norm(v), m;
    if (!s || !HAN.test(s)) return null;
    if (DP.hasOwnProperty(s)) return DP[s];
    if (PH.hasOwnProperty(s)) return PH[s];
    if (ATTR.hasOwnProperty(s)) return ATTR[s];
    if (TXT.hasOwnProperty(s)) return TXT[s];
    if ((m = /^「(.+)」版式：Alt\+↑\/↓ 上移下移，Alt\+Shift\+↑\/↓ 调高调矮$/.exec(s)))
      return "“" + m[1] + "” layout: Alt+↑/↓ to move, Alt+Shift+↑/↓ to resize";
    if ((m = /^打开 (.+)$/.exec(s))) return "Open " + m[1];
    if ((m = /^选择「(.+)」$/.exec(s))) return "Select “" + m[1] + "”";
    if ((m = /^第\s*(\d+)\s*题：为什么错（看到什么、漏了什么）$/.exec(s)))
      return "Q" + m[1] + ": why did it go wrong? (what did you miss?)";
    if ((m = /^选择(题目|年数|月份|单元|卷型|题型|难度|题源)$/.exec(s))) {
      var sl = { "题目": "question", "年数": "year", "月份": "month", "单元": "unit", "卷型": "form", "题型": "skill", "难度": "difficulty", "题源": "source" };
      return "Select " + sl[m[1]];
    }
    if ((m = /^撤回：(.+)$/.exec(s))) return "Undo: " + actionText(m[1]);
    if ((m = /^重做：(.+)$/.exec(s))) return "Redo: " + actionText(m[1]);
    if ((m = /^重置缩放，当前\s*(\d+)%$/.exec(s))) return "Reset zoom, currently " + m[1] + "%";
    if ((m = /^恢复到这个时间点：(.+)$/.exec(s))) {
      var rest = m[1];
      rest = rest.replace(/(\d{1,2})\s*月\s*(\d{1,2})\s*日\s+(\d{1,2}:\d{2})/g, function (_, mo, da, tm) {
          var mi = +mo - 1; return (mi >= 0 && mi < 12 ? MON[mi] : mo) + " " + +da + ", " + tm;
        })
        .replace(/(\d{1,2})\s*月\s*(\d{1,2})\s*日/g, function (_, mo, da) {
          var mi = +mo - 1; return (mi >= 0 && mi < 12 ? MON[mi] : mo) + " " + +da;
        })
        .replace(/刚刚/g, "Just now").replace(/手动保存/g, "Manual save").replace(/自动保存/g, "Auto-save")
        .replace(/撤回加卡/g, "Before undo add").replace(/清空前/g, "Before clear").replace(/恢复前/g, "Before restore")
        .replace(/最近一份/g, "latest")
        .replace(/(\d+)\s*张空白/g, function (_, n) { return +n === 1 ? "1 blank page" : n + " blank pages"; })
        .replace(/(\d+)\s*张/g, function (_, n) { return +n === 1 ? "1 page" : n + " pages"; })
        .replace(/保存/g, "Saved").replace(/空白/g, "blank");
      return "Restore to this point: " + rest;
    }
    var d = dynamic(s);
    return d != null ? d : null;
  }

  function fixColorAttr(e) {
    if (!e || !e.classList || !e.classList.contains("fm-c")) return false;
    var changed = false;
    for (var k = 0; k < 2; k++) {
      var name = k ? "title" : "aria-label";
      var v = norm(e.getAttribute(name));
      if (COLOR_HEX.hasOwnProperty(v)) {
        e.setAttribute(name, COLOR_HEX[v]);
        changed = true;
      }
    }
    return changed;
  }

  function attrsOne(e) {
    if (!e || e.nodeType !== 1) return false;
    var changed = false;
    if (fixColorAttr(e)) changed = true;
    for (var k = 0; k < ATTR_NAMES.length; k++) {
      var name = ATTR_NAMES[k];
      if (!e.hasAttribute(name)) continue;
      var v = e.getAttribute(name);
      if (!v || !HAN.test(v)) continue;
      var s = norm(v), out = null;
      if (name === "placeholder" && /也可以粘导入码/.test(v)) {
        e.setAttribute(name, v.replace(/也可以粘导入码\s*\{[^}]*\}/, "Or paste an import code {…}"));
        changed = true;
        continue;
      }
      if ((name === "data-ph" || name === "aria-placeholder") && DP.hasOwnProperty(s)) out = DP[s];
      if (out == null && name === "placeholder" && PH.hasOwnProperty(s)) out = PH[s];
      if (out == null) out = trAttr(v);
      if (out != null && out !== s) {
        e.setAttribute(name, out);
        changed = true;
      }
    }
    return changed;
  }

  function attrs(root) {
    if (!root) return;
    var list = [];
    if (root.nodeType === 1) list.push(root);
    if (root.querySelectorAll) {
      var els = root.querySelectorAll("[placeholder],[title],[aria-label],[aria-placeholder],[data-ph],[data-name],img[alt],.fm-c");
      for (var i = 0; i < els.length; i++) list.push(els[i]);
    }
    for (var j = 0; j < list.length; j++) attrsOne(list[j]);
  }

  function fixEnglish() {
    var dk = document.querySelectorAll(".doc-head .doc-f .doc-k");
    for (var i = 0; i < dk.length; i++) {
      if (norm(dk[i].textContent) === "Question") dk[i].textContent = "Type";
    }
    var pickLabels = { srcType: "Type", year: "Year", month: "Month", paper: "Form", skill: "Skill", level: "Difficulty", unitNo: "Unit", topic: "Topic" };
    var dl = document.querySelectorAll(".doc-head label.doc-f");
    for (i = 0; i < dl.length; i++) {
      var sel = dl[i].querySelector("select[data-pick]"), lk = dl[i].querySelector(".doc-k");
      if (sel && lk) {
        var want = pickLabels[sel.getAttribute("data-pick")];
        if (want && norm(lk.textContent) !== want) lk.textContent = want;
      }
    }
    var fx = document.querySelectorAll(".doc-head .doc-fold-x");
    for (i = 0; i < fx.length; i++) {
      if (norm(fx[i].textContent) === "Collapse") fx[i].textContent = "Fold";
    }
    var notes = document.querySelectorAll(".c-sol > .c-h > i.t-note");
    for (i = 0; i < notes.length; i++) {
      var t = norm(notes[i].textContent);
      if (/^Either works/.test(t)) {
        notes[i].textContent = "Left first, right for another try";
        if (notes[i].title) notes[i].title = "Either works — left first, right for another try";
      }
    }
    var npl = document.querySelector("#newPanel .pp-row:first-child > span");
    if (npl && norm(npl.textContent) === "Question") npl.textContent = "Type";
    var lookBtn = document.querySelector('#rail .rail-fn[data-railfn="look"] .rf-t');
    /* 手机上四颗按钮只剩第一颗，它是整个功能面板入口，英文应该叫 Tools；桌面才叫 Look */
    var railFnsVisible = 0;
    var railFnsAll = document.querySelectorAll("#rail .rail-fn:not(.rail-fn-std)");
    for (var rfi = 0; rfi < railFnsAll.length; rfi++) if (railFnsAll[rfi].getBoundingClientRect().width > 0) railFnsVisible++;
    if (lookBtn && norm(lookBtn.textContent) === "Tools" && railFnsVisible > 1) lookBtn.textContent = "Look";
    var sbtn = document.getElementById("stdBtn");
    if (sbtn && norm(sbtn.textContent) === "Standards") sbtn.textContent = "Rules";
    var cexp = document.getElementById("causeExpand");
    if (cexp && norm(cexp.textContent) === "Expand") cexp.textContent = "Open";
    var crank = document.getElementById("causeRank");
    if (crank && norm(crank.textContent) === "Ranking") crank.textContent = "Rank";
    var cu = document.querySelectorAll(".countunit");
    for (i = 0; i < cu.length; i++) if (norm(cu[i].textContent) === "张") cu[i].textContent = "pg";
    var ir = document.querySelectorAll("#importPanel .ir-t");
    for (i = 0; i < ir.length; i++) {
      if (norm(ir[i].textContent) === "页") ir[i].textContent = "";
    }
    var cm = document.querySelectorAll(".fm-c");
    for (i = 0; i < cm.length; i++) {
      var c = cm[i], al = norm(c.getAttribute("aria-label")), tt = norm(c.getAttribute("title")), nm = null;
      if (COLOR_HEX.hasOwnProperty(al)) nm = COLOR_HEX[al];
      else if (COLOR_HEX.hasOwnProperty(tt)) nm = COLOR_HEX[tt];
      else if (al && !HAN.test(al) && al.charAt(0) !== "#") nm = al;
      if (nm) {
        if (al !== nm) c.setAttribute("aria-label", nm);
        if (tt !== nm) c.setAttribute("title", nm);
      }
    }
  }

  function fixEmptyCopy() {
    var titleEl = document.getElementById("m2Title");
    var em = document.querySelector(".m2-empty");
    if (!titleEl || !em) return;
    var t = norm(titleEl.textContent);
    var b = em.querySelector("b"), sp = em.querySelector("span");
    if (!b || !sp) return;
    var isNotes = (t === "全部笔记" || t === "All notes");
    var en = isEN();
    if (isNotes) {
      if (en) {
        if (norm(b.textContent) === "No mistakes yet") b.textContent = "No notes yet";
        if (/laying out|template/i.test(sp.textContent) || /Tap/.test(sp.textContent) ||
            /新建一道|格子摆好/.test(sp.textContent))
          sp.textContent = "Tap ＋ to add your first mistake — it will show up here.";
      } else {
        if (norm(b.textContent) === "还没有错题") b.textContent = "还没有笔记";
        if (/新建一道/.test(sp.textContent)) sp.textContent = "点右下角的 ＋ 新建一道，会自动收进全部笔记";
      }
    }
  }

  function patchSearchExit() {
    try {
      if (document.getElementById("zzQueryExit")) return;
      var head = document.querySelector(".m2-head"), inp = document.getElementById("homeSearch");
      if (!head || !inp) return;
      var en = isEN();
      var b = document.createElement("button");
      b.type = "button";
      b.id = "zzQueryExit";
      b.className = "zz-qexit";
      b.setAttribute("aria-label", en ? "Clear search" : "清空搜索");
      b.title = en ? "Clear search" : "清空搜索";
      b.textContent = en ? "Clear" : "清除";
      b.addEventListener("click", function () {
        inp.value = "";
        try { inp.dispatchEvent(new Event("input", { bubbles: true })); } catch (e) {}
        try { inp.blur(); } catch (e) {}
      });
      head.appendChild(b);
    } catch (e) {}
  }

  function run() {
    if (!document.body) return;
    patchDownloadNames();
    if (isEN()) {
      walk(document.body);
      attrs(document.body);
      fixEnglish();
    }
    fixEmptyCopy();
    patchSearchExit();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () {
    run(); setTimeout(run, 300); setTimeout(run, 1000);
  });
  else { run(); setTimeout(run, 300); setTimeout(run, 1000); }

  /* 旧补丁每 400ms 会把一批中文 aria-label/title 写回去；以前 140ms 防抖会和它打架，英文界面每拍闪回中文。
     现在 DOM 一有变化就同步补翻（微任务里完成，不等到下一帧），且只盯真正带文字的属性。 */
  if (window.MutationObserver && document.documentElement) {
    try {
      new MutationObserver(function (muts) {
        if (!isEN()) return;
        var touched = false;
        for (var i = 0; i < muts.length; i++) {
          var m = muts[i];
          if (m.type === "attributes") {
            if (attrsOne(m.target)) touched = true;
          } else if (m.type === "characterData") {
            if (processTextNode(m.target)) touched = true;
          } else if (m.type === "childList") {
            for (var j = 0; j < m.addedNodes.length; j++) {
              var an = m.addedNodes[j];
              if (an.nodeType === 1) {
                if (an.closest && an.closest(SKIP)) continue;
                walk(an); attrs(an); touched = true;
              } else if (an.nodeType === 3) {
                if (processTextNode(an)) touched = true;
              }
            }
          }
        }
        if (touched) { try { fixEnglish(); fixEmptyCopy(); } catch (e) {} }
        else { try { fixEnglish(); } catch (e) {} }
      }).observe(document.documentElement, {
        childList: true, subtree: true, characterData: true, attributes: true,
        attributeFilter: ["placeholder", "title", "aria-label", "aria-placeholder", "data-ph", "data-name", "alt"]
      });
    } catch (e) {}
  }
})();
