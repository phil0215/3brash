  /* ---------------- 账户（本机，多个人分开用同一台设备） ---------------- */

  var ACC_KEY = "cuoti:acc:v1";
  var ACCOUNTS_DB = "accounts";
  var accounts = [];
  var CUR_ACC = null;

  function b64(buf) {
    var b = new Uint8Array(buf), s = "";
    for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
    return btoa(s);
  }
  function unb64(str) {
    var s = atob(str), b = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return b;
  }

  function loadAccounts() {
    return kvGet(ACCOUNTS_DB).then(function (a) {
      accounts = Array.isArray(a) ? a : [];
      if (!accounts.length) {
        accounts = [{ name: "本机", salt: "", hash: "", created: Date.now() }];
        return kvSet(ACCOUNTS_DB, accounts);
      }
    }).catch(function () {
      accounts = [{ name: "本机", salt: "", hash: "", created: Date.now() }];
    }).then(function () {
      CUR_ACC = "本机";
    });
  }

