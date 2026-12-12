  /* ---------------- 数据命名空间 ---------------- */

  /* 账户功能已经去掉：不登录、不切换、不建表，全站只有一份数据。
     注意 "本机" 这两个字是 IndexedDB 的 key 前缀（lib:本机 / idx:本机），
     改它等于让所有已经存下的错题都读不到，所以这个值不能动。 */
  var ACC_KEY = "cuoti:acc:v1";
  var CUR_ACC = "本机";

  /* 启动链上还有人 await 它（52-storage），给一个立刻 resolve 的壳 */
  function loadAccounts() { return Promise.resolve(); }

  /* 原来负责刷新头像和账户名；账户界面删干净后没有东西要刷了 */
  function updateAccUI() {}
