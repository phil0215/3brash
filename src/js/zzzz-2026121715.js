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
    "上传原题 + 选项的截图（带 Question ID 那一块）· 最多 3 张":
      "Upload the question + choices screenshot (with the Question ID) · up to 3",
    "上传没做过、没标记的干净一份，隔几天重做用 · 最多 3 张":
      "Upload a clean, unmarked copy for a later retry · up to 3",
    "打字": "Type", "贴图": "Image", "白纸": "Blank paper", "草稿纸": "Scratch",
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
    "数学本没有选项格：文字导入只认「答案：…」。识别到 A/B/C/D 会按「答案：…」分到正确选项；没认出就全放错误选项，你自己点。":
      "Math cards have no choices: text import only reads an “Answer: …” line. If A/B/C/D is found, choices are sorted with Answer; otherwise all go to wrong choices and you mark the answer.",
    "认出 Answer 就按它把选项分到「正确选项 / 错误选项」；没认出就四个都放「错误选项」，答案你自己点。":
      "If an Answer line is found, choices go into Correct / Wrong choices; otherwise all four go to Wrong choices and you mark the answer.",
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
    "第 1 题：为什么错（看到什么、漏了什么）": "Q1: why did it go wrong? (what did you miss?)"
  };

  var SKIP = "[contenteditable],textarea,script,style,noscript,.pv-t,.mmain>b,.dh-t,.mf,.pane-text,.doc-title,[data-noi18n],.pane-text .mf";
  var META_SEL = ".dh-m,.mmeta,.dbk span,.m2Count,.hist-meta,.hist-when,.hist-w .hist-when";
  var MON = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

  function norm(s) { return String(s == null ? "" : s).replace(/\s+/g, " ").trim(); }
  function plural(n, one, many) { return n + " " + (Math.abs(n) === 1 ? one : many); }
  function dateEN(y, m, d) {
    var mi = parseInt(m, 10) - 1;
    if (mi < 0 || mi > 11) return y + "." + m + "." + d;
    return MON[mi] + " " + parseInt(d, 10) + ", " + y;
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
    if ((m = /^最多留\s*(\d+)\s*条$/.exec(s))) return "Up to " + m[1] + " items";
    if ((m = /^保存\s*·\s*(\d+)\s*张\s*·\s*(\d+)\s*张空白$/.exec(s)))
      return "Saved · " + plural(+m[1], "page", "pages") + " · " + m[2] + " blank";
    if ((m = /^词表里没有[「“"](.+)[」”"]$/.exec(s))) return "No entry for “" + m[1] + "”";
    if ((m = /^所有套卷加起来，共\s*(\d+)\s*次$/.exec(s))) return "Across all cards, " + m[1] + " total";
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

  function setNodeVal(n, v) {
    var old = n.nodeValue || "";
    var lead = (old.match(/^\s*/) || [""])[0];
    var trail = (old.match(/\s*$/) || [""])[0];
    if (lead + trail === old) { n.nodeValue = lead + v + trail; return; }
    n.nodeValue = lead + v + trail;
  }

  function walk(root) {
    if (!root) return;
    var tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    var n, list = [];
    while ((n = tw.nextNode())) list.push(n);
    for (var i = 0; i < list.length; i++) {
      n = list[i];
      var p = n.parentElement;
      if (!p) continue;
      if (p.closest && p.closest(SKIP)) continue;
      var raw = n.nodeValue || "";
      if (!HAN.test(raw)) continue;
      var s = norm(raw), out = null;
      if (p.closest(META_SEL)) out = metaText(raw);
      if (out == null) out = translate(raw);
      if (out != null && out !== s) {
        /* 特殊：导入页码那行单独收口 */
        if (p.closest && p.closest("#importPanel")) {
          if (s === "只导第") out = "From page";
          else if (s === "页 到第") out = "to page";
          else if (s === "页") out = "";
        }
        setNodeVal(n, out);
      }
    }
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
    if ((m = /^恢复到这个时间点：(.+)$/.exec(s))) {
      var rest = m[1];
      rest = rest.replace(/刚刚/g, "Just now").replace(/手动保存/g, "Manual save")
        .replace(/保存/g, "Saved")
        .replace(/(\d+)\s*张空白/g, "$1 blank")
        .replace(/(\d+)\s*张/g, function (_, n) { return +n === 1 ? "1 page" : n + " pages"; });
      return "Restore to this point: " + rest;
    }
    var d = dynamic(s);
    return d != null ? d : null;
  }

  var ATTR_NAMES = ["placeholder", "title", "aria-label", "aria-placeholder", "data-ph"];
  function attrs(root) {
    if (!root || !root.querySelectorAll) return;
    var els = root.querySelectorAll("[placeholder],[title],[aria-label],[aria-placeholder],[data-ph]");
    for (var i = 0; i < els.length; i++) {
      var e = els[i];
      for (var k = 0; k < ATTR_NAMES.length; k++) {
        var name = ATTR_NAMES[k];
        var v = e.getAttribute(name);
        if (!v || !HAN.test(v)) continue;
        var s = norm(v), out = null;
        if (name === "placeholder" && /也可以粘导入码/.test(v)) {
          e.setAttribute(name, v.replace(/也可以粘导入码\s*\{[^}]*\}/, "Or paste an import code {…}"));
          continue;
        }
        if ((name === "data-ph" || name === "aria-placeholder") && DP.hasOwnProperty(s)) out = DP[s];
        if (out == null && name === "placeholder" && PH.hasOwnProperty(s)) out = PH[s];
        if (out == null) out = trAttr(v);
        if (out != null && out !== s) e.setAttribute(name, out);
      }
    }
  }

  function fixEnglish() {
    /* 顶栏字段：题目类型改叫 Type，避免把 Real test 截成 Real te */
    var dk = document.querySelectorAll(".doc-head .doc-f .doc-k");
    for (var i = 0; i < dk.length; i++) {
      if (norm(dk[i].textContent) === "Question") dk[i].textContent = "Type";
    }
    /* 收起按钮改叫 Fold，之前 Collapse 比胶囊宽 4px */
    var fx = document.querySelectorAll(".doc-head .doc-fold-x");
    for (i = 0; i < fx.length; i++) {
      if (norm(fx[i].textContent) === "Collapse") fx[i].textContent = "Fold";
    }
    /* 解法两栏副标题太长，桌面两栏各只有 158px，缩写后不再被切 */
    var notes = document.querySelectorAll(".c-sol > .c-h > i.t-note");
    for (i = 0; i < notes.length; i++) {
      var t = norm(notes[i].textContent);
      if (/^Either works/.test(t)) {
        notes[i].textContent = "Left first, right for another try";
        if (notes[i].title) notes[i].title = "Either works — left first, right for another try";
      }
    }
    /* 新建面板：第一行「题目」是类型选择，英文叫 Type 更准也省宽度 */
    var npl = document.querySelector("#newPanel .pp-row:first-child > span");
    if (npl && norm(npl.textContent) === "Question") npl.textContent = "Type";
    /* 左栏英文太长：首项叫 Look（它打开的是 Look/Layout/Tools 面板），
       Standards 在 53px 栏里会溢出，改叫 Rules */
    var lookBtn = document.querySelector('#rail .rail-fn[data-railfn="look"] .rf-t');
    if (lookBtn && norm(lookBtn.textContent) === "Tools") lookBtn.textContent = "Look";
    var sbtn = document.getElementById("stdBtn");
    if (sbtn && norm(sbtn.textContent) === "Standards") sbtn.textContent = "Rules";
    /* 320 宽下错因库顶栏 5 个按钮放不下，关闭 X 会被挤出屏幕：Expand→Open、Ranking→Rank */
    var cexp = document.getElementById("causeExpand");
    if (cexp && norm(cexp.textContent) === "Expand") cexp.textContent = "Open";
    var crank = document.getElementById("causeRank");
    if (crank && norm(crank.textContent) === "Ranking") crank.textContent = "Rank";
    /* 页面张数单位：「张」缩成 pg */
    var cu = document.querySelectorAll(".countunit");
    for (i = 0; i < cu.length; i++) if (norm(cu[i].textContent) === "张") cu[i].textContent = "pg";
    /* .ir 里单独一个「页」字去掉，避免 From page [] to page [] page */
    var ir = document.querySelectorAll("#importPanel .ir-t");
    for (i = 0; i < ir.length; i++) {
      if (norm(ir[i].textContent) === "页") ir[i].textContent = "";
    }
  }

  /* 「全部笔记」空态原来套用了首页的“还没有错题”，文案对不上；按页改准 */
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

  function run() {
    if (!document.body) return;
    var en = isEN();
    if (en) {
      walk(document.body);
      attrs(document.body);
      fixEnglish();
    }
    fixEmptyCopy();
  }

  var timer = 0;
  function schedule() {
    if (timer) return;
    timer = setTimeout(function () {
      timer = 0;
      try { run(); } catch (e) {}
    }, 140);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () {
    run(); setTimeout(run, 300); setTimeout(run, 1000);
  });
  else { run(); setTimeout(run, 300); setTimeout(run, 1000); }
  if (window.MutationObserver) {
    try {
      new MutationObserver(function (muts) {
        for (var i = 0; i < muts.length; i++) {
          var m = muts[i];
          if (m.type === "attributes") { schedule(); return; }
          if (m.type !== "characterData" && m.type !== "childList") continue;
          /* 用户在手写格/输入框里打字时不用整页重扫 */
          var tg = m.target && m.target.nodeType === 1 ? m.target : m.target && m.target.parentElement;
          if (tg && tg.closest && tg.closest(SKIP + ",input,textarea")) continue;
          if (m.type === "childList" && m.addedNodes && m.addedNodes.length) {
            var onlySkip = true;
            for (var j = 0; j < m.addedNodes.length; j++) {
              var an = m.addedNodes[j];
              if (an.nodeType === 1) { if (!an.matches(SKIP) && !an.closest(SKIP)) { onlySkip = false; break; } }
              else if (an.nodeType === 3) { var pe = an.parentElement; if (!pe || !pe.closest(SKIP)) { onlySkip = false; break; } }
            }
            if (onlySkip) continue;
          }
          schedule(); return;
        }
      }).observe(document.documentElement || document.body, {
        childList: true, subtree: true, characterData: true, attributes: true,
        attributeFilter: ["placeholder", "title", "aria-label", "aria-placeholder", "data-ph", "class", "hidden"]
      });
    } catch (e) {}
  }
})();
