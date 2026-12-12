  /* ---------------- 错因库：统计 / 导出 ---------------- */

  var czBtn = document.getElementById("czBtn");
  var czPanel = document.getElementById("czPanel");
  var czMask = document.getElementById("czMask");
  var czBody = document.getElementById("czBody");
  var czSum = document.getElementById("czSum");
  var czCount = document.getElementById("czCount");
  var czEditBtn = document.getElementById("czEdit");
  var czEditing = false;

  /* 老版本存的六个死因，能对上号的就并进新库 */
  var OLD_CAUSE = {
    "没思路": "算题·没思路",
    "知识点不清": "算题·知识点记错/不熟",
    "时间不够": "其他·时间不够",
    "读题/漏信息": "读题·读题时漏信息"
  };

  /* 卡片上这几个快捷项，能对上库里的就存库里的值，对不上的原样存 */
  var QUICK_MAP = {
    "读题/漏信息": "读题·读题时漏信息",
    "没思路": "算题·没思路",
    "知识点不清": "算题·知识点记错/不熟",
    "时间不够": "其他·时间不够"
  };

