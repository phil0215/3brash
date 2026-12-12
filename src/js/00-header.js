/* ============================================================
   错题卡 —— 8 个模块，填写 + 导出 A4 PDF
   改文案 / 死因 / 考点库请动 config.js
   ============================================================ */

(function () {
  "use strict";

  /* config.js 偶尔被 CDN 抽走（503），页面会停在首页什么都点不动：
     自动重载一次；重载两次还不行就明说，别让人对着死页面发呆 */
  if (typeof FORM === "undefined") {
    var bootTries = 0;
    try { bootTries = +(sessionStorage.getItem("cuoti:boot") || 0); } catch (e) {}
    if (bootTries < 2) {
      try { sessionStorage.setItem("cuoti:boot", String(bootTries + 1)); } catch (e) {}
      setTimeout(function () { location.reload(); }, 1200);
    } else {
      setTimeout(function () {
        alert("有个配置文件没加载下来（网络抖动），刷新一下就好。");
      }, 300);
    }
    return;
  }
  try { sessionStorage.removeItem("cuoti:boot"); } catch (e) {}

  var MODE = "math";                       /* math | read */
  var MODE_STORE = "cuoti:mode:v1";
  var STORE = "cuoti:card:v5";
  var STORE_READ = "cuoti:card:read:v1";
  var MAX_SIDE = 1180;   /* A4 打印只用 794px，留 1.5 倍就够 */
  var JPEG_Q = 0.76;

  var TEXT_KEYS_BY = {
    math: ["point", "solution", "solution2", "improve", "answer", "wrong", "reasonOther"],
    read: ["solution", "cod", "improve", "trans", "right", "wrongopt", "vocab"]
  };
  var IMG_KEYS_BY = {
    math: ["draft", "blank", "solution", "solution2"],
    read: ["board", "blank", "solution"]
  };

  function textKeys() { return TEXT_KEYS_BY[MODE] || TEXT_KEYS_BY.math; }
  function imgKeys() { return IMG_KEYS_BY[MODE] || IMG_KEYS_BY.math; }
  function storeKey() { return MODE === "read" ? STORE_READ : STORE; }

  var state = null;
  var pendingSlot = null;
  var activeSlot = null;
  var saveTimer = null;
  var warnedQuota = false;

  var pages = document.getElementById("pages");
  var fileInput = document.getElementById("fileInput");
  var mbar = document.getElementById("mbar");

