/* 三把刷 · XMind 错因库导入（纯前端，不依赖第三方库）
   - 支持 XMind 2020+（content.json）与 XMind 8 / 旧版（content.xml）
   - 旧版错题本（math/reading）的错因库面板会自动多出「导入 XMind」入口，支持拖入 .xmind
   - Studio 通过 window.CUOTI_XMIND.open({ onDone }) 调用，导入后写回 cuoti:ctree:v2
   说明：只修改错因分类树，不删除错题本里的错题与历史错因统计。 */
(function () {
  'use strict';
  if (window.CUOTI_XMIND && window.CUOTI_XMIND.__version === 1) return;

  var CTREE_KEY = 'cuoti:ctree:v2';
  var SOURCE_KEY = 'cuoti:ctree:source:v1';
  var EXPAND_KEY = 'cuoti:cmexp:v1';
  var BACKUP_KEY = 'cuoti:ctree:backup:v1';
  var DEFAULT_TREE = [{"k":"粗心问题","subs":[{"g":"读题","items":["题目信息遗漏/看错","求的东西错"]},{"g":"转图文","items":["信息抄错","写得不清楚","压根没转"]},{"g":"计算","items":["运算出错","跳步没列式","没简化"]},{"g":"计算器","items":["输入错"]},{"g":"其他","items":["点错选项"]}]},{"k":"读题问题","subs":[{"g":"没读懂","items":["心急被绕进去，看不懂题","题目理解错，概念用错"]}]},{"k":"知识点问题","subs":[{"g":"代数","items":["基础运算/公式记错"]},{"g":"数据与统计","items":["比例关系理解错"]},{"g":"高等数学","items":["指数函数","多项式","radical & rational"]},{"g":"几何","items":["三角形","圆","体积"]}]},{"k":"思路问题","subs":[{"g":"被题目吓到","items":["语言怪，一眼没思路"]},{"g":"没识别出考点","items":["马甲换了就不认识"]},{"g":"没用上题目信息","items":["条件摆着没使"]},{"g":"对题目有预设","items":["先入为主，算偏了"]}]},{"k":"流程问题","subs":[{"g":"细致读题","items":["转图文","关键坑点","所求"]},{"g":"落笔核查","items":["落笔不心算","核查：题目→草稿纸","核查：草稿纸→计算器","核查：计算器→答案框"]},{"g":"简单核查","items":["答案回代/量级"]},{"g":"跳题和时间管理","items":["卡住没跳，后面没时间"]}]},{"k":"时间不够","subs":[{"g":"速度","items":["整体来不及"]}]}];

  var LIMITS = { cats: 80, groupsPerCat: 80, itemsPerGroup: 200, totalItems: 2000, catLen: 48, groupLen: 48, itemLen: 80 };
  var MAX_FILE_BYTES = 48 * 1024 * 1024;
  var EXPAND_ITEM_THRESHOLD = 70;
  var ICON_UPLOAD = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4"/><path d="m7.5 8.5 4.5-4.5 4.5 4.5"/><path d="M5 15v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3"/></svg>';

  // ---------------------------------------------------------------- 基础工具
  function clean(value) {
    return String(value == null ? '' : value)
      .replace(/[\u200b\u200c\u200d\ufeff]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function trimTo(value, max) {
    var s = clean(value);
    return s.length > max ? s.slice(0, max) : s;
  }

  function cloneTree(tree) {
    return (Array.isArray(tree) ? tree : []).map(function (cat) {
      return {
        k: cat && cat.k,
        subs: (Array.isArray(cat && cat.subs) ? cat.subs : []).map(function (sub) {
          return { g: sub && sub.g, items: (Array.isArray(sub && sub.items) ? sub.items : []).slice() };
        })
      };
    });
  }

  function normalizeTree(raw) {
    var list = Array.isArray(raw) ? raw : [];
    var out = [];
    var seenCat = {};
    var total = 0;
    var truncated = false;
    var i, j, q;
    for (i = 0; i < list.length; i++) {
      var c = list[i];
      if (!c) continue;
      var k = trimTo(c.k, LIMITS.catLen);
      if (!k) continue;
      var cat = seenCat[k];
      if (!cat) {
        if (out.length >= LIMITS.cats) { truncated = true; break; }
        cat = { k: k, subs: [] };
        seenCat[k] = cat;
        out.push(cat);
      }
      var subs = Array.isArray(c.subs) ? c.subs : [];
      var seenG = {};
      for (j = 0; j < cat.subs.length; j++) seenG[cat.subs[j].g] = cat.subs[j];
      for (j = 0; j < subs.length; j++) {
        var sr = subs[j];
        if (!sr) continue;
        var g = trimTo(sr.g, LIMITS.groupLen);
        if (!g) continue;
        var sub = seenG[g];
        if (!sub) {
          if (cat.subs.length >= LIMITS.groupsPerCat) { truncated = true; break; }
          sub = { g: g, items: [] };
          seenG[g] = sub;
          cat.subs.push(sub);
        }
        var items = Array.isArray(sr.items) ? sr.items : [];
        var seenI = {};
        for (q = 0; q < sub.items.length; q++) seenI[sub.items[q]] = 1;
        for (q = 0; q < items.length; q++) {
          var it = trimTo(items[q], LIMITS.itemLen);
          if (!it || seenI[it]) continue;
          if (total >= LIMITS.totalItems || sub.items.length >= LIMITS.itemsPerGroup) { truncated = true; break; }
          sub.items.push(it);
          seenI[it] = 1;
          total++;
        }
        if (truncated) break;
      }
      if (truncated) break;
    }
    var tree = [];
    for (i = 0; i < out.length; i++) {
      var ss = out[i].subs.filter(function (s) { return s.items && s.items.length > 0; });
      if (ss.length) tree.push({ k: out[i].k, subs: ss });
    }
    return { tree: tree, truncated: truncated };
  }

  function countTree(tree) {
    var categories = 0, groups = 0, items = 0;
    (Array.isArray(tree) ? tree : []).forEach(function (cat) {
      if (!cat || !Array.isArray(cat.subs)) return;
      var catHas = false;
      cat.subs.forEach(function (sub) {
        if (!sub || !Array.isArray(sub.items) || !sub.items.length) return;
        groups++;
        items += sub.items.length;
        catHas = true;
      });
      if (catHas) categories++;
    });
    return { categories: categories, groups: groups, items: items };
  }

  function mergeTrees(base, incoming) {
    var out = cloneTree(base);
    (Array.isArray(incoming) ? incoming : []).forEach(function (cat) {
      if (!cat || !cat.k) return;
      var target = null;
      for (var i = 0; i < out.length; i++) if (out[i].k === cat.k) { target = out[i]; break; }
      if (!target) { target = { k: cat.k, subs: [] }; out.push(target); }
      (Array.isArray(cat.subs) ? cat.subs : []).forEach(function (sub) {
        if (!sub || !sub.g) return;
        var st = null;
        for (var j = 0; j < target.subs.length; j++) if (target.subs[j].g === sub.g) { st = target.subs[j]; break; }
        if (!st) { st = { g: sub.g, items: [] }; target.subs.push(st); }
        (Array.isArray(sub.items) ? sub.items : []).forEach(function (it) {
          if (it && st.items.indexOf(it) < 0) st.items.push(it);
        });
      });
    });
    return out;
  }

  function addToTree(tree, cat, group, items) {
    var k = trimTo(cat, LIMITS.catLen);
    var g = trimTo(group, LIMITS.groupLen);
    var list = (Array.isArray(items) ? items : []).map(function (x) { return trimTo(x, LIMITS.itemLen); }).filter(Boolean);
    if (!k || !g || !list.length) return;
    var target = null;
    for (var i = 0; i < tree.length; i++) if (tree[i].k === k) { target = tree[i]; break; }
    if (!target) { target = { k: k, subs: [] }; tree.push(target); }
    var st = null;
    for (var j = 0; j < target.subs.length; j++) if (target.subs[j].g === g) { st = target.subs[j]; break; }
    if (!st) { st = { g: g, items: [] }; target.subs.push(st); }
    list.forEach(function (it) { if (st.items.indexOf(it) < 0) st.items.push(it); });
  }

  function lsGet(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }

  function formatBytes(n) {
    if (n >= 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + 'MB';
    if (n >= 1024) return Math.round(n / 1024) + 'KB';
    return Math.max(0, Math.round(n || 0)) + 'B';
  }

  // ---------------------------------------------------------------- 读取当前错因库
  function readEffectiveTree() {
    var raw = lsGet(CTREE_KEY);
    var source = null;
    var srcRaw = lsGet(SOURCE_KEY);
    if (srcRaw) {
      try {
        var parsedSrc = JSON.parse(srcRaw);
        if (parsedSrc && typeof parsedSrc === 'object') source = parsedSrc;
      } catch (e) { /* ignore */ }
    }
    if (raw) {
      try {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length) {
          var norm = normalizeTree(parsed);
          if (norm.tree.length) return { tree: norm.tree, raw: raw, source: source };
        }
      } catch (e) { /* ignore */ }
    }
    return { tree: cloneTree(DEFAULT_TREE), raw: null, source: null };
  }

  function readBackup() {
    var raw = lsGet(BACKUP_KEY);
    if (!raw) return null;
    try {
      var b = JSON.parse(raw);
      if (!b || !Array.isArray(b.tree) || !b.tree.length) return null;
      var norm = normalizeTree(b.tree);
      if (!norm.tree.length) return null;
      return { tree: norm.tree, source: b.source || null, at: b.at || 0 };
    } catch (e) { return null; }
  }

  // ---------------------------------------------------------------- ZIP / DEFLATE
  function readZipEntries(buffer) {
    var u8 = new Uint8Array(buffer);
    var dv = new DataView(buffer);
    if (u8.length < 22) throw new Error('不是有效的 XMind 文件：文件太小或不是 ZIP 格式');
    var eocd = -1;
    var stop = Math.max(0, u8.length - 22 - 65535);
    for (var i = u8.length - 22; i >= stop; i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('不是有效的 XMind 文件：没有找到 ZIP 目录。请确认选的是从 XMind 导出的 .xmind 文件');
    var total = dv.getUint16(eocd + 10, true);
    var cdOff = dv.getUint32(eocd + 16, true);
    if (total === 0xffff || cdOff === 0xffffffff) throw new Error('暂不支持 ZIP64 格式的超大 XMind 文件');
    var entries = Object.create(null);
    var off = cdOff;
    for (var n = 0; n < total; n++) {
      if (off + 46 > u8.length || dv.getUint32(off, true) !== 0x02014b50) break;
      var method = dv.getUint16(off + 10, true);
      var compSize = dv.getUint32(off + 20, true);
      var nameLen = dv.getUint16(off + 28, true);
      var extraLen = dv.getUint16(off + 30, true);
      var commentLen = dv.getUint16(off + 32, true);
      var localOff = dv.getUint32(off + 42, true);
      if (off + 46 + nameLen > u8.length) break;
      var name = decodeUtf8(u8.subarray(off + 46, off + 46 + nameLen)).replace(/\\/g, '/');
      if (localOff + 30 <= u8.length && dv.getUint32(localOff, true) === 0x04034b50) {
        var lNameLen = dv.getUint16(localOff + 26, true);
        var lExtraLen = dv.getUint16(localOff + 28, true);
        var start = localOff + 30 + lNameLen + lExtraLen;
        var end = start + compSize;
        if (end <= u8.length) entries[name] = { method: method, bytes: u8.subarray(start, end) };
      }
      off += 46 + nameLen + extraLen + commentLen;
    }
    return entries;
  }

  function findZipEntry(entries, names) {
    var keys = Object.keys(entries);
    var i, j;
    for (i = 0; i < names.length; i++) {
      for (j = 0; j < keys.length; j++) {
        if (keys[j].toLowerCase() === names[i]) return entries[keys[j]];
      }
    }
    for (i = 0; i < names.length; i++) {
      var suffix = '/' + names[i];
      for (j = 0; j < keys.length; j++) {
        if (keys[j].toLowerCase().slice(-suffix.length) === suffix) return entries[keys[j]];
      }
    }
    return null;
  }

  function decodeUtf8(bytes) {
    return new TextDecoder('utf-8').decode(bytes);
  }

  function inflateRawJS(data) {
    var pos = 0, bitBuf = 0, bitCnt = 0;
    var out = [];
    function need(n) {
      while (bitCnt < n) {
        if (pos >= data.length) throw new Error('deflate-eof');
        bitBuf |= (data[pos++] & 255) << bitCnt;
        bitCnt += 8;
      }
    }
    function bits(n) {
      if (!n) return 0;
      need(n);
      var v = bitBuf & ((1 << n) - 1);
      bitBuf >>>= n;
      bitCnt -= n;
      return v;
    }
    function buildHuffman(lens) {
      var maxBits = 0, i;
      for (i = 0; i < lens.length; i++) if (lens[i] > maxBits) maxBits = lens[i];
      var blCount = new Array(maxBits + 1).fill(0);
      for (i = 0; i < lens.length; i++) if (lens[i]) blCount[lens[i]]++;
      var nextCode = new Array(maxBits + 1).fill(0);
      var code = 0;
      for (var b = 1; b <= maxBits; b++) {
        code = (code + (blCount[b - 1] || 0)) << 1;
        nextCode[b] = code;
      }
      var map = Object.create(null);
      for (i = 0; i < lens.length; i++) {
        var l = lens[i];
        if (l) map[(l << 16) | (nextCode[l]++)] = i;
      }
      return { maxBits: maxBits, map: map };
    }
    function decodeSym(h) {
      var code = 0;
      for (var len = 1; len <= h.maxBits; len++) {
        code = (code << 1) | bits(1);
        var sym = h.map[(len << 16) | code];
        if (sym !== undefined) return sym;
      }
      throw new Error('deflate-bad-code');
    }
    var lenBase = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
    var lenExtra = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
    var distBase = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
    var distExtra = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
    var clOrder = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
    var fixedLit = null, fixedDist = null;
    var finalBlock = 0;
    while (!finalBlock) {
      finalBlock = bits(1);
      var type = bits(2);
      if (type === 0) {
        bitBuf = 0;
        bitCnt = 0;
        if (pos + 4 > data.length) throw new Error('deflate-eof');
        var stLen = data[pos] | (data[pos + 1] << 8);
        pos += 4;
        if (pos + stLen > data.length) throw new Error('deflate-eof');
        for (var si = 0; si < stLen; si++) out.push(data[pos++]);
        continue;
      }
      var litH, distH;
      if (type === 1) {
        if (!fixedLit) {
          var fl = new Array(288);
          var fi;
          for (fi = 0; fi < 144; fi++) fl[fi] = 8;
          for (fi = 144; fi < 256; fi++) fl[fi] = 9;
          for (fi = 256; fi < 280; fi++) fl[fi] = 7;
          for (fi = 280; fi < 288; fi++) fl[fi] = 8;
          fixedLit = buildHuffman(fl);
          fixedDist = buildHuffman(new Array(32).fill(5));
        }
        litH = fixedLit;
        distH = fixedDist;
      } else if (type === 2) {
        var hlit = bits(5) + 257;
        var hdist = bits(5) + 1;
        var hclen = bits(4) + 4;
        var cl = new Array(19).fill(0);
        for (var ci = 0; ci < hclen; ci++) cl[clOrder[ci]] = bits(3);
        var clH = buildHuffman(cl);
        var lens = [];
        var guard = 0;
        while (lens.length < hlit + hdist) {
          if (++guard > 10000) throw new Error('deflate-bad-lens');
          var sym = decodeSym(clH);
          if (sym < 16) lens.push(sym);
          else if (sym === 16) {
            if (!lens.length) throw new Error('deflate-bad-repeat');
            var prev = lens[lens.length - 1];
            var rep = bits(2) + 3;
            for (var ri = 0; ri < rep; ri++) lens.push(prev);
          } else if (sym === 17) {
            var rep17 = bits(3) + 3;
            for (var rj = 0; rj < rep17; rj++) lens.push(0);
          } else {
            var rep18 = bits(7) + 11;
            for (var rk = 0; rk < rep18; rk++) lens.push(0);
          }
        }
        litH = buildHuffman(lens.slice(0, hlit));
        distH = buildHuffman(lens.slice(hlit, hlit + hdist));
      } else {
        throw new Error('deflate-bad-block');
      }
      var safety = 0;
      while (true) {
        if (++safety > 8000000) throw new Error('deflate-too-large');
        var lsym = decodeSym(litH);
        if (lsym < 256) { out.push(lsym); continue; }
        if (lsym === 256) break;
        var li = lsym - 257;
        if (li < 0 || li >= lenBase.length) throw new Error('deflate-bad-len');
        var length = lenBase[li] + bits(lenExtra[li]);
        var dsym = decodeSym(distH);
        if (dsym >= distBase.length) throw new Error('deflate-bad-dist');
        var dist = distBase[dsym] + bits(distExtra[dsym]);
        if (dist > out.length) throw new Error('deflate-bad-backref');
        for (var di = 0; di < length; di++) out.push(out[out.length - dist]);
      }
    }
    return new Uint8Array(out);
  }

  function inflateEntry(entry) {
    if (entry.method === 0) return Promise.resolve(new Uint8Array(entry.bytes));
    if (entry.method !== 8) return Promise.reject(new Error('XMind 文件使用了不支持的压缩方式（' + entry.method + '）'));
    if (typeof DecompressionStream === 'function') {
      try {
        var ds = new DecompressionStream('deflate-raw');
        var stream = new Blob([entry.bytes]).stream().pipeThrough(ds);
        return new Response(stream).arrayBuffer().then(function (buf) {
          return new Uint8Array(buf);
        }).catch(function () {
          try { return new Uint8Array(inflateRawJS(entry.bytes)); }
          catch (e2) { throw new Error('XMind 压缩内容解压失败（文件可能已损坏）'); }
        });
      } catch (e) { /* 降级到纯 JS 解压 */ }
    }
    try {
      return Promise.resolve(inflateRawJS(entry.bytes));
    } catch (e) {
      return Promise.reject(new Error('XMind 压缩内容解压失败（文件可能已损坏）'));
    }
  }

  // ---------------------------------------------------------------- XMind 树解析
  function isGenericRoot(title) {
    return !title || /^(中心主题|central topic|root( topic)?|主题|画布\s*\d+|sheet\s*\d+|sheet)$/i.test(title);
  }

  function topicTitle(topic) {
    if (typeof topic === 'string') return clean(topic);
    if (!topic || typeof topic !== 'object') return '';
    if (typeof topic.title === 'string') return clean(topic.title);
    if (topic.title && typeof topic.title === 'object' && typeof topic.title.text === 'string') return clean(topic.title.text);
    if (typeof topic.text === 'string') return clean(topic.text);
    return '';
  }

  function collectChildren(topic) {
    if (!topic || typeof topic !== 'object') return [];
    var ch = topic.children;
    var out = [];
    if (Array.isArray(ch)) {
      ch.forEach(function (x) { if (x && typeof x === 'object') out.push(x); });
      return out;
    }
    if (ch && typeof ch === 'object') {
      ['attached', 'detached'].forEach(function (key) {
        if (Array.isArray(ch[key])) {
          ch[key].forEach(function (x) { if (x && typeof x === 'object') out.push(x); });
        }
      });
    }
    return out;
  }

  function collectLeafPaths(nodes, prefix) {
    var out = [];
    (nodes || []).forEach(function (node) {
      var title = topicTitle(node);
      var kids = collectChildren(node);
      var pre = prefix || [];
      if (kids.length) {
        var next = pre.concat(title ? [title] : []);
        collectLeafPaths(kids, next).forEach(function (x) { out.push(x); });
      } else if (title) {
        out.push(pre.length ? pre.join('·') + '·' + title : title);
      }
    });
    return out;
  }

  function mapRoot(root, sheetTitle) {
    var out = [];
    var rootTitle = topicTitle(root);
    var genericRoot = isGenericRoot(rootTitle);
    var sheet = clean(sheetTitle);
    var sheetName = isGenericRoot(sheet) ? '' : sheet;
    var l1 = collectChildren(root);
    if (!l1.length) return out;
    var l1HasChildren = l1.some(function (c) { return collectChildren(c).length > 0; });
    var l1HasGrand = l1.some(function (c) {
      return collectChildren(c).some(function (g) { return collectChildren(g).length > 0; });
    });

    if (!l1HasChildren) {
      var flatCat = genericRoot ? (sheetName || '导入错因') : (rootTitle || sheetName || '导入错因');
      addToTree(out, flatCat, '常见错因', l1.map(topicTitle));
      return out;
    }

    if (!l1HasGrand) {
      var loose = [];
      l1.forEach(function (c) {
        var title = topicTitle(c);
        var kids = collectChildren(c).map(topicTitle).filter(Boolean);
        if (kids.length) addToTree(out, title || '未命名分类', '常见错因', kids);
        else if (title) loose.push(title);
      });
      if (loose.length) {
        var looseCat = genericRoot ? (sheetName || '未分组') : (rootTitle || sheetName || '未分组');
        addToTree(out, looseCat, '常见错因', loose);
      }
      return out;
    }

    // 根 → 大类 → 分组 → 条目（更深层自动用「·」拼成路径）
    var topLoose = [];
    l1.forEach(function (catNode, ci) {
      var catTitle = topicTitle(catNode) || ('分类 ' + (ci + 1));
      var l2 = collectChildren(catNode);
      if (!l2.length) {
        var looseLeaf = topicTitle(catNode);
        if (looseLeaf) topLoose.push(looseLeaf);
        return;
      }
      var l2HasKids = l2.some(function (g) { return collectChildren(g).length > 0; });
      if (!l2HasKids) {
        addToTree(out, catTitle, '常见错因', l2.map(topicTitle));
        return;
      }
      var catLoose = [];
      l2.forEach(function (gNode, gi) {
        var gTitle = topicTitle(gNode) || ('分组 ' + (gi + 1));
        var kids = collectChildren(gNode);
        if (!kids.length) {
          var leaf = topicTitle(gNode);
          if (leaf) catLoose.push(leaf);
          return;
        }
        var items = collectLeafPaths(kids, []);
        if (items.length) addToTree(out, catTitle, gTitle, items);
      });
      if (catLoose.length) addToTree(out, catTitle, '其他', catLoose);
    });
    if (topLoose.length) {
      var topCat = genericRoot ? (sheetName || '未分组') : (rootTitle || sheetName || '未分组');
      addToTree(out, topCat, '常见错因', topLoose);
    }
    return out;
  }

  function parseContentXml(text) {
    var doc;
    try {
      doc = new DOMParser().parseFromString(text, 'text/xml');
    } catch (e) {
      throw new Error('XMind 旧版 content.xml 解析失败');
    }
    if (!doc || doc.getElementsByTagName('parsererror').length) throw new Error('XMind 旧版 content.xml 格式损坏');
    var all = Array.prototype.slice.call(doc.getElementsByTagName('*'));
    function local(el) { return String((el && (el.localName || el.nodeName)) || '').toLowerCase(); }
    function xmlTopic(el) {
      var title = '';
      var attached = [];
      Array.prototype.slice.call(el.children || []).forEach(function (ch) {
        var name = local(ch);
        if (name === 'title' && !title) title = clean(ch.textContent);
      });
      Array.prototype.slice.call(el.children || []).forEach(function (ch) {
        if (local(ch) !== 'children') return;
        Array.prototype.slice.call(ch.children || []).forEach(function (topics) {
          if (local(topics) !== 'topics') return;
          var type = String(topics.getAttribute('type') || 'attached').toLowerCase();
          if (type !== 'attached' && type !== 'detached') return;
          Array.prototype.slice.call(topics.children || []).forEach(function (t) {
            if (local(t) === 'topic') attached.push(xmlTopic(t));
          });
        });
      });
      return attached.length ? { title: title, children: { attached: attached } } : { title: title };
    }
    var out = [];
    var sheetIndex = 0;
    all.forEach(function (el) {
      if (local(el) !== 'sheet') return;
      sheetIndex++;
      var sheetTitle = '';
      var rootEl = null;
      Array.prototype.slice.call(el.children || []).forEach(function (ch) {
        var name = local(ch);
        if (name === 'title' && !sheetTitle) sheetTitle = clean(ch.textContent);
        if (name === 'topic' && !rootEl) rootEl = ch;
      });
      if (rootEl) out.push({ sheetTitle: sheetTitle || ('画布 ' + sheetIndex), root: xmlTopic(rootEl) });
    });
    return out;
  }

  function parseXmindBuffer(buffer, fileName) {
    return Promise.resolve().then(function () {
      if (!(buffer instanceof ArrayBuffer)) {
        if (buffer && buffer.buffer instanceof ArrayBuffer) buffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
        else throw new Error('读取到的文件内容无效');
      }
      var entries = readZipEntries(buffer);
      var jsonEntry = findZipEntry(entries, ['content.json']);
      var xmlEntry = findZipEntry(entries, ['content.xml']);
      if (!jsonEntry && !xmlEntry) {
        throw new Error('这个文件里没有找到 XMind 导图内容（content.json / content.xml）。请确认它是从 XMind 导出的 .xmind 文件');
      }
      var format = jsonEntry ? 'json' : 'xml';
      return inflateEntry(jsonEntry || xmlEntry).then(function (bytes) {
        var text = decodeUtf8(bytes).replace(/^\uFEFF/, '');
        var roots = [];
        if (format === 'json') {
          var doc;
          try { doc = JSON.parse(text); } catch (e) { throw new Error('XMind 文件里的 content.json 不是合法 JSON（文件可能已损坏）'); }
          var sheets = Array.isArray(doc) ? doc : (doc && Array.isArray(doc.sheets) ? doc.sheets : []);
          sheets.forEach(function (sheet, idx) {
            var root = sheet && (sheet.rootTopic || sheet.root || sheet.topic);
            if (root) roots.push({ sheetTitle: clean(sheet.title) || ('画布 ' + (idx + 1)), root: root });
          });
        } else {
          roots = parseContentXml(text);
        }
        if (!roots.length) throw new Error('XMind 文件里没有找到画布或中心主题');
        var combined = [];
        roots.forEach(function (item) {
          var part = mapRoot(item.root, item.sheetTitle);
          if (part.length) combined = mergeTrees(combined, part);
        });
        var norm = normalizeTree(combined);
        if (!norm.tree.length) throw new Error('没有解析到可用的错因条目。请检查 XMind 里是否已经写好分支内容（大类 → 分组 → 条目）');
        return {
          tree: norm.tree,
          truncated: norm.truncated,
          counts: countTree(norm.tree),
          fileName: clean(fileName) || '错因库.xmind',
          sheets: roots.length,
          format: format
        };
      });
    });
  }

  // ---------------------------------------------------------------- 写入错因库
  function reloadOldPanel() {
    try {
      if (typeof window.CUOTI_CAUSE_RELOAD === 'function') window.CUOTI_CAUSE_RELOAD();
    } catch (e) { /* ignore */ }
  }

  function expandCausePanel() {
    var panel = document.getElementById('causePanel');
    if (!panel || panel.hidden) return;
    var guard = 0;
    while (guard++ < 160) {
      var cat = panel.querySelector('.cm-node.cm-cat:not(.open)');
      if (!cat) break;
      cat.click();
    }
    guard = 0;
    while (guard++ < 320) {
      var g = panel.querySelector('.cm-node.cm-g:not(.open)');
      if (!g) break;
      g.click();
    }
  }

  function buildMessage(meta) {
    if (meta.mode === 'replace') {
      return '已替换错因库：' + meta.categories + ' 大类 · ' + meta.items + ' 条错因';
    }
    if (meta.addedItems > 0) {
      return '已合并 XMind：新增 ' + meta.addedItems + ' 条错因（共 ' + meta.categories + ' 类 ' + meta.items + ' 项）';
    }
    return '已合并 XMind：没有新增条目（内容已存在）';
  }

  function applyTree(parsed, mode, current) {
    var prevTree = current.tree;
    var prevRaw = current.raw;
    var prevSourceRaw = lsGet(SOURCE_KEY);
    var prevExpRaw = lsGet(EXPAND_KEY);
    var beforeCounts = countTree(prevTree);
    var nextRaw = mode === 'replace' ? cloneTree(parsed.tree) : mergeTrees(prevTree, parsed.tree);
    var normalized = normalizeTree(nextRaw);
    if (!normalized.tree.length) throw new Error('导入后错因库为空，已取消导入');
    var afterCounts = countTree(normalized.tree);
    var meta = {
      type: 'xmind',
      mode: mode === 'replace' ? 'replace' : 'merge',
      name: parsed.fileName,
      at: Date.now(),
      categories: afterCounts.categories,
      groups: afterCounts.groups,
      items: afterCounts.items,
      addedCategories: mode === 'replace' ? afterCounts.categories : Math.max(0, afterCounts.categories - beforeCounts.categories),
      addedGroups: mode === 'replace' ? afterCounts.groups : Math.max(0, afterCounts.groups - beforeCounts.groups),
      addedItems: mode === 'replace' ? afterCounts.items : Math.max(0, afterCounts.items - beforeCounts.items)
    };
    meta.message = buildMessage(meta);

    if (meta.mode === 'replace') {
      try {
        localStorage.setItem(BACKUP_KEY, JSON.stringify({ at: Date.now(), tree: prevTree, source: current.source || null }));
      } catch (e) {
        throw new Error('本机存储空间不足，无法备份当前错因库，已取消替换。可以改用「合并导入」');
      }
    }

    try {
      localStorage.setItem(CTREE_KEY, JSON.stringify(normalized.tree));
      localStorage.setItem(SOURCE_KEY, JSON.stringify(meta));
      if (afterCounts.items <= EXPAND_ITEM_THRESHOLD) {
        var exp = { cat: {}, g: {} };
        normalized.tree.forEach(function (cat) {
          exp.cat[cat.k] = true;
          cat.subs.forEach(function (sub) { exp.g[cat.k + '|' + sub.g] = true; });
        });
        try { localStorage.setItem(EXPAND_KEY, JSON.stringify(exp)); } catch (e) { /* 展开状态非关键 */ }
      }
    } catch (e) {
      try { if (prevRaw == null) localStorage.removeItem(CTREE_KEY); else localStorage.setItem(CTREE_KEY, prevRaw); } catch (e2) { /* ignore */ }
      try { if (prevSourceRaw == null) localStorage.removeItem(SOURCE_KEY); else localStorage.setItem(SOURCE_KEY, prevSourceRaw); } catch (e2) { /* ignore */ }
      try { if (prevExpRaw == null) localStorage.removeItem(EXPAND_KEY); else localStorage.setItem(EXPAND_KEY, prevExpRaw); } catch (e2) { /* ignore */ }
      if (e && /quota|exceed/i.test(String(e.name || '') + ' ' + String(e.message || ''))) {
        throw new Error('本机存储空间不足，导入没有保存。请清理浏览器空间后重试');
      }
      throw new Error('导入没有保存：' + (e && e.message ? e.message : '本机存储不可用'));
    }

    reloadOldPanel();
    if (document.getElementById('causePanel') && afterCounts.items <= EXPAND_ITEM_THRESHOLD) {
      try { expandCausePanel(); } catch (e) { /* 展开失败不影响导入结果 */ }
    }
    return meta;
  }

  function restoreBackup() {
    var backup = readBackup();
    if (!backup) throw new Error('没有可恢复的替换前备份');
    var prevRaw = lsGet(CTREE_KEY);
    var prevSrcRaw = lsGet(SOURCE_KEY);
    try {
      localStorage.setItem(CTREE_KEY, JSON.stringify(backup.tree));
      if (backup.source) localStorage.setItem(SOURCE_KEY, JSON.stringify(backup.source));
      else localStorage.removeItem(SOURCE_KEY);
    } catch (e) {
      try { if (prevRaw == null) localStorage.removeItem(CTREE_KEY); else localStorage.setItem(CTREE_KEY, prevRaw); } catch (e2) { /* ignore */ }
      try { if (prevSrcRaw == null) localStorage.removeItem(SOURCE_KEY); else localStorage.setItem(SOURCE_KEY, prevSrcRaw); } catch (e2) { /* ignore */ }
      throw new Error('恢复失败：本机存储空间不足或不可用');
    }
    reloadOldPanel();
    var counts = countTree(backup.tree);
    if (document.getElementById('causePanel') && counts.items <= EXPAND_ITEM_THRESHOLD) {
      try { expandCausePanel(); } catch (e) { /* ignore */ }
    }
    try {
      window.dispatchEvent(new CustomEvent('cuoti:ctree-changed', { detail: { restored: true } }));
    } catch (e) { /* ignore */ }
    return counts;
  }

  // ---------------------------------------------------------------- 样式
  function injectStyles() {
    if (document.getElementById('xmImportStyles')) return;
    var css = [
      '.xm-overlay{position:fixed;inset:0;z-index:10050;display:flex;align-items:center;justify-content:center;padding:16px;overflow-y:auto;background:rgba(20,16,12,.46);-webkit-backdrop-filter:blur(2px);backdrop-filter:blur(2px);--xm-surface:#fffdf9;--xm-surface-2:#f9f6f0;--xm-surface-3:#f1ece4;--xm-line:#e3d8c6;--xm-ink:#2b2722;--xm-ink-2:#4a443d;--xm-muted:#80776b;--xm-accent:#8a5a1d;--xm-accent-ink:#ffffff;--xm-accent-bg:#fbf2e4;--xm-danger:#b3261e;--xm-danger-bg:#fdecea;--xm-shadow:0 24px 64px rgba(25,18,10,.28),0 2px 8px rgba(25,18,10,.12);}',
      'html[data-theme="dark"] .xm-overlay{--xm-surface:#211f1c;--xm-surface-2:#282521;--xm-surface-3:#312d28;--xm-line:#3b352d;--xm-ink:#ede6dc;--xm-ink-2:#cfc6ba;--xm-muted:#a69c8d;--xm-accent:#e0a85f;--xm-accent-ink:#241a0c;--xm-accent-bg:#2a2218;--xm-danger:#ff8a80;--xm-danger-bg:#35201e;--xm-shadow:0 24px 64px rgba(0,0,0,.55),0 2px 8px rgba(0,0,0,.35);}',
      '.xm-overlay *{box-sizing:border-box;}',
      '.xm-overlay .xm-card{width:min(560px,100%);max-height:calc(100vh - 32px);max-height:calc(100dvh - 32px);display:flex;flex-direction:column;background:var(--xm-surface);color:var(--xm-ink);border:1px solid var(--xm-line);border-radius:16px;box-shadow:var(--xm-shadow);overflow:hidden;outline:none;animation:xmPop .16s ease-out;}',
      '@keyframes xmPop{from{opacity:0;transform:translateY(8px) scale(.985);}to{opacity:1;transform:none;}}',
      '.xm-overlay .xm-head{display:flex;align-items:flex-start;gap:12px;padding:16px 18px 12px;border-bottom:1px solid var(--xm-line);}',
      '.xm-overlay .xm-head-icon{flex:0 0 auto;width:38px;height:38px;border-radius:11px;display:flex;align-items:center;justify-content:center;background:var(--xm-accent-bg);color:var(--xm-accent);}',
      '.xm-overlay .xm-head-icon svg{width:20px;height:20px;display:block;}',
      '.xm-overlay .xm-title-wrap{flex:1 1 auto;min-width:0;}',
      '.xm-overlay .xm-title-wrap h3{margin:0;font-size:16px;font-weight:700;line-height:1.35;letter-spacing:-.01em;color:var(--xm-ink);}',
      '.xm-overlay .xm-sub{margin:3px 0 0;font-size:12px;line-height:1.5;color:var(--xm-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.xm-overlay .xm-x{flex:0 0 auto;width:36px;height:36px;margin:-4px -6px 0 0;border:0;border-radius:9px;background:transparent;color:var(--xm-muted);font-size:22px;line-height:1;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0;}',
      '.xm-overlay .xm-x:hover{background:var(--xm-surface-3);color:var(--xm-ink);}',
      '.xm-overlay .xm-body{min-height:0;padding:14px 18px;overflow-y:auto;-webkit-overflow-scrolling:touch;scrollbar-width:thin;scrollbar-color:var(--xm-line) transparent;display:flex;flex-direction:column;gap:12px;font-size:13px;line-height:1.6;color:var(--xm-ink-2);}',
      '.xm-overlay .xm-body::-webkit-scrollbar{width:8px;}',
      '.xm-overlay .xm-body::-webkit-scrollbar-thumb{background:var(--xm-line);border-radius:8px;}',
      '.xm-overlay .xm-body::-webkit-scrollbar-track{background:transparent;}',
      '.xm-overlay .xm-summary{display:flex;flex-wrap:wrap;gap:8px;}',
      '.xm-overlay .xm-stat{display:flex;align-items:baseline;gap:5px;padding:6px 10px;border:1px solid var(--xm-line);border-radius:10px;background:var(--xm-surface-2);}',
      '.xm-overlay .xm-stat b{font-size:16px;font-weight:750;color:var(--xm-ink);line-height:1.2;}',
      '.xm-overlay .xm-stat span{font-size:11.5px;color:var(--xm-muted);}',
      '.xm-overlay .xm-preview{border:1px solid var(--xm-line);border-radius:12px;background:var(--xm-surface-2);overflow:hidden;}',
      '.xm-overlay .xm-preview-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px;border-bottom:1px solid var(--xm-line);font-size:11.5px;font-weight:650;color:var(--xm-muted);}',
      '.xm-overlay .xm-preview-list{padding:6px 10px 8px;display:flex;flex-direction:column;gap:8px;}',
      '.xm-overlay .xm-prev-cat{padding:7px 8px;border-radius:9px;background:var(--xm-surface);border:1px solid var(--xm-line);}',
      '.xm-overlay .xm-prev-cat-head{display:flex;justify-content:space-between;gap:8px;align-items:baseline;}',
      '.xm-overlay .xm-prev-cat-head b{font-size:12.5px;color:var(--xm-ink);font-weight:700;overflow-wrap:anywhere;}',
      '.xm-overlay .xm-prev-cat-head span{font-size:10.5px;color:var(--xm-muted);flex:0 0 auto;}',
      '.xm-overlay .xm-prev-group{display:flex;gap:6px;margin-top:4px;font-size:11.5px;line-height:1.55;}',
      '.xm-overlay .xm-prev-group b{flex:0 0 auto;color:var(--xm-accent);font-weight:650;}',
      '.xm-overlay .xm-prev-group span{min-width:0;color:var(--xm-ink-2);overflow-wrap:anywhere;}',
      '.xm-overlay .xm-prev-more{margin-top:2px;font-size:11.5px;line-height:1.55;color:var(--xm-muted);}',
      '.xm-overlay .xm-options{display:flex;flex-direction:column;gap:8px;}',
      '.xm-overlay .xm-opt{display:flex;align-items:flex-start;gap:9px;padding:10px 11px;border:1px solid var(--xm-line);border-radius:11px;background:var(--xm-surface);cursor:pointer;transition:border-color .15s,background .15s;}',
      '.xm-overlay .xm-opt.is-on{border-color:var(--xm-accent);background:var(--xm-accent-bg);}',
      '.xm-overlay .xm-opt input{flex:0 0 auto;width:16px;height:16px;margin:3px 0 0;accent-color:var(--xm-accent);cursor:pointer;}',
      '.xm-overlay .xm-opt-text{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:1px;}',
      '.xm-overlay .xm-opt-text b{font-size:13px;font-weight:680;color:var(--xm-ink);}',
      '.xm-overlay .xm-opt-text small{font-size:11.5px;line-height:1.55;color:var(--xm-muted);}',
      '.xm-overlay .xm-note{margin:0;padding:8px 10px;border-radius:9px;background:var(--xm-surface-2);border:1px solid var(--xm-line);font-size:11.5px;line-height:1.6;color:var(--xm-muted);}',
      '.xm-overlay .xm-inline-error{margin:0;padding:8px 10px;border-radius:9px;background:var(--xm-danger-bg);color:var(--xm-danger);font-size:12px;line-height:1.55;font-weight:600;overflow-wrap:anywhere;}',
      '.xm-overlay .xm-inline-error[hidden]{display:none;}',
      '.xm-overlay .xm-foot{display:flex;justify-content:flex-end;flex-wrap:wrap;gap:8px;padding:12px 18px calc(12px + env(safe-area-inset-bottom));border-top:1px solid var(--xm-line);background:var(--xm-surface);}',
      '.xm-overlay .xm-btn{appearance:none;-webkit-appearance:none;min-height:40px;padding:0 15px;border-radius:10px;border:1px solid var(--xm-line);background:var(--xm-surface);color:var(--xm-ink-2);font:inherit;font-size:13px;font-weight:650;line-height:1.2;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;}',
      '.xm-overlay .xm-btn:hover{background:var(--xm-surface-2);}',
      '.xm-overlay .xm-btn:focus-visible,.xm-overlay .xm-x:focus-visible,.xm-overlay .xm-opt input:focus-visible{outline:2px solid var(--xm-accent);outline-offset:2px;}',
      '.xm-overlay .xm-btn.xm-primary{background:var(--xm-accent);border-color:var(--xm-accent);color:var(--xm-accent-ink);}',
      '.xm-overlay .xm-btn.xm-primary:hover{filter:brightness(.96);background:var(--xm-accent);}',
      '.xm-overlay .xm-btn[disabled]{opacity:.55;cursor:default;}',
      '.xm-overlay .xm-error-body{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--xm-ink-2);font-size:13px;line-height:1.65;}',
      'html.xm-modal-open, html.xm-modal-open body{overflow:hidden !important;}',
      '#causePanel .xm-head-btn{white-space:nowrap;}',
      '@media (max-width:640px){#causePanel .xm-head-btn .xm-btn-extra{display:none;}}',
      '@media (max-width:460px){#causePanel .fp-head{gap:6px !important;padding-left:10px !important;padding-right:10px !important;}#causePanel .fp-head .fp-back{padding:0 8px !important;margin-left:0 !important;}#causePanel .fp-head .p-btn{padding:0 8px !important;font-size:12px !important;min-width:0 !important;}#causePanel .fp-head .fp-x{width:36px !important;height:36px !important;flex:0 0 auto;}}',
      '#causePanel .xm-drop-overlay{position:fixed;inset:0;z-index:960;display:none;align-items:center;justify-content:center;padding:24px;background:rgba(253,248,238,.9);-webkit-backdrop-filter:blur(2px);backdrop-filter:blur(2px);pointer-events:none;}',
      'html[data-theme="dark"] #causePanel .xm-drop-overlay{background:rgba(24,21,17,.9);}',
      '#causePanel.xm-dragging .xm-drop-overlay{display:flex;}',
      '#causePanel .xm-drop-card{display:flex;flex-direction:column;align-items:center;gap:6px;padding:24px 28px;border:2px dashed #c08b4a;border-radius:16px;background:#fffdf9;color:#5b3c22;text-align:center;box-shadow:0 14px 40px rgba(40,25,10,.14);}',
      'html[data-theme="dark"] #causePanel .xm-drop-card{background:#211d18;color:#e9dfd0;border-color:#8a6a42;}',
      '#causePanel .xm-drop-card b{font-size:15px;}',
      '#causePanel .xm-drop-card span{font-size:12px;opacity:.75;}',
      '@media (max-width:640px){.xm-overlay{padding:10px;}.xm-overlay .xm-card{max-height:calc(100vh - 20px);max-height:calc(100dvh - 20px);}.xm-overlay .xm-head{padding:14px 14px 10px;}.xm-overlay .xm-body{padding:12px 14px;}.xm-overlay .xm-foot{padding:10px 14px calc(10px + env(safe-area-inset-bottom));}.xm-overlay .xm-foot .xm-btn{flex:1 1 0;min-height:44px;padding:0 10px;}.xm-overlay .xm-x{width:40px;height:40px;}}',
      '@media (max-width:340px){.xm-overlay .xm-foot{flex-direction:column-reverse;}.xm-overlay .xm-foot .xm-btn{width:100%;flex:none;}}',
      '@media (prefers-reduced-motion: reduce){.xm-overlay .xm-card{animation:none;}}'
    ].join('\n');
    var style = document.createElement('style');
    style.id = 'xmImportStyles';
    style.textContent = css;
    document.head.appendChild(style);
  }

  // ---------------------------------------------------------------- 弹窗基础
  var modalState = null;

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function makeButton(cls, text) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.textContent = text;
    return b;
  }

  function closeActiveModal() {
    if (!modalState) return;
    var m = modalState;
    modalState = null;
    try { document.removeEventListener('keydown', m.onKey, true); } catch (e) { /* ignore */ }
    if (m.overlay && m.overlay.parentNode) m.overlay.parentNode.removeChild(m.overlay);
    if (!document.querySelector('.xm-overlay')) document.documentElement.classList.remove('xm-modal-open');
    if (m.previousFocus && document.contains(m.previousFocus)) {
      try { m.previousFocus.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }
  }

  function openModal(card, opts) {
    opts = opts || {};
    if (modalState) closeActiveModal();
    injectStyles();
    var overlay = el('div', 'xm-overlay');
    overlay.appendChild(card);
    document.body.appendChild(overlay);
    document.documentElement.classList.add('xm-modal-open');
    var previousFocus = document.activeElement;
    function focusables() {
      return Array.prototype.slice.call(card.querySelectorAll('button:not([disabled]),input:not([disabled]),[href],[tabindex]:not([tabindex="-1"])')).filter(function (n) {
        return n.offsetParent !== null;
      });
    }
    function onKey(ev) {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        if (typeof ev.stopImmediatePropagation === 'function') ev.stopImmediatePropagation();
        if (opts.onEscape) opts.onEscape();
        return;
      }
      if (ev.key !== 'Tab') return;
      var list = focusables();
      if (!list.length) return;
      var first = list[0], last = list[list.length - 1];
      if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
      else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
    }
    overlay.addEventListener('click', function (ev) {
      if (ev.target === overlay) {
        if (opts.onBackdrop) opts.onBackdrop();
      }
    });
    modalState = { overlay: overlay, onKey: onKey, previousFocus: previousFocus };
    document.addEventListener('keydown', onKey, true);
    card.setAttribute('tabindex', '-1');
    setTimeout(function () {
      if (modalState && modalState.overlay === overlay) {
        try { card.focus({ preventScroll: true }); } catch (e) { try { card.focus(); } catch (e2) { /* ignore */ } }
      }
    }, 30);
  }

  function buildHead(title, subText, subTitle, onClose) {
    var head = el('div', 'xm-head');
    var icon = el('span', 'xm-head-icon');
    icon.innerHTML = ICON_UPLOAD;
    head.appendChild(icon);
    var wrap = el('div', 'xm-title-wrap');
    var h = el('h3', '', title);
    h.id = 'xmTitle';
    wrap.appendChild(h);
    var sub = el('p', 'xm-sub', subText || '');
    if (subTitle) sub.title = subTitle;
    wrap.appendChild(sub);
    head.appendChild(wrap);
    var x = makeButton('xm-x', '×');
    x.setAttribute('aria-label', '关闭');
    x.addEventListener('click', onClose);
    head.appendChild(x);
    return head;
  }

  // ---------------------------------------------------------------- 预览与确认
  function buildPreviewList(tree) {
    var list = el('div', 'xm-preview-list');
    var maxCats = 4, maxGroups = 3, maxItems = 6;
    tree.slice(0, maxCats).forEach(function (cat) {
      var catItems = 0;
      cat.subs.forEach(function (s) { catItems += s.items.length; });
      var catEl = el('div', 'xm-prev-cat');
      var chead = el('div', 'xm-prev-cat-head');
      chead.appendChild(el('b', '', cat.k));
      chead.appendChild(el('span', '', cat.subs.length + ' 组 · ' + catItems + ' 条'));
      catEl.appendChild(chead);
      cat.subs.slice(0, maxGroups).forEach(function (sub) {
        var row = el('div', 'xm-prev-group');
        row.appendChild(el('b', '', sub.g));
        var text = sub.items.slice(0, maxItems).join('、');
        if (sub.items.length > maxItems) text += ' 等 ' + sub.items.length + ' 条';
        row.appendChild(el('span', '', text));
        catEl.appendChild(row);
      });
      if (cat.subs.length > maxGroups) {
        catEl.appendChild(el('div', 'xm-prev-more', '该大类还有 ' + (cat.subs.length - maxGroups) + ' 个分组，导入后会完整保存'));
      }
      list.appendChild(catEl);
    });
    if (tree.length > maxCats) {
      list.appendChild(el('div', 'xm-prev-more', '还有 ' + (tree.length - maxCats) + ' 个大类，导入后会完整保存'));
    }
    return list;
  }

  function showPreview(parsed, opts) {
    return new Promise(function (resolve) {
      var settled = false;
      var applying = false;
      var snapshot = readEffectiveTree();
      var mergedNorm = normalizeTree(mergeTrees(snapshot.tree, parsed.tree));
      var mergedCounts = countTree(mergedNorm.tree);

      var card = el('div', 'xm-card');
      card.setAttribute('role', 'dialog');
      card.setAttribute('aria-modal', 'true');
      card.setAttribute('aria-labelledby', 'xmTitle');

      function finish(result) {
        if (settled) return;
        settled = true;
        closeActiveModal();
        if (result && result.applied) {
          var meta = result.meta;
          try {
            window.dispatchEvent(new CustomEvent('cuoti:ctree-changed', { detail: meta }));
          } catch (e) { /* ignore */ }
          if (typeof window.CUOTI_TOAST === 'function') {
            try { window.CUOTI_TOAST(meta.message); } catch (e) { /* ignore */ }
          }
          if (opts && typeof opts.onDone === 'function') {
            try { opts.onDone(meta); } catch (e) { /* ignore */ }
          }
          resolve(meta);
        } else {
          resolve(null);
        }
      }

      var cancel = function () { if (!applying) finish(null); };
      var subParts = [parsed.fileName];
      if (parsed.sheets > 1) subParts.push(parsed.sheets + ' 个画布');
      subParts.push('XMind');
      card.appendChild(buildHead('导入 XMind 错因库', subParts.join(' · '), parsed.fileName, cancel));

      var body = el('div', 'xm-body');
      var summary = el('div', 'xm-summary');
      [['categories', '大类'], ['groups', '分组'], ['items', '条目']].forEach(function (pair) {
        var chip = el('div', 'xm-stat');
        chip.appendChild(el('b', '', String(parsed.counts[pair[0]])));
        chip.appendChild(el('span', '', pair[1]));
        summary.appendChild(chip);
      });
      body.appendChild(summary);

      var preview = el('div', 'xm-preview');
      var phead = el('div', 'xm-preview-head');
      phead.appendChild(el('span', '', '解析内容预览'));
      phead.appendChild(el('span', '', '共 ' + parsed.counts.categories + ' 类 · ' + parsed.counts.items + ' 条'));
      preview.appendChild(phead);
      preview.appendChild(buildPreviewList(parsed.tree));
      body.appendChild(preview);

      var options = el('div', 'xm-options');
      options.setAttribute('role', 'radiogroup');
      options.setAttribute('aria-label', '导入方式');
      var optMerge = el('label', 'xm-opt is-on');
      var radioMerge = document.createElement('input');
      radioMerge.type = 'radio'; radioMerge.name = 'xmMode'; radioMerge.value = 'merge'; radioMerge.checked = true;
      var mergeText = el('span', 'xm-opt-text');
      mergeText.appendChild(el('b', '', '合并导入'));
      mergeText.appendChild(el('small', '', '保留现有错因库，追加新分组 / 新条目 · 合并后 ' + mergedCounts.categories + ' 类 · ' + mergedCounts.items + ' 项'));
      optMerge.appendChild(radioMerge);
      optMerge.appendChild(mergeText);
      options.appendChild(optMerge);

      var optReplace = el('label', 'xm-opt');
      var radioReplace = document.createElement('input');
      radioReplace.type = 'radio'; radioReplace.name = 'xmMode'; radioReplace.value = 'replace';
      var replaceText = el('span', 'xm-opt-text');
      replaceText.appendChild(el('b', '', '替换现有'));
      replaceText.appendChild(el('small', '', '只保留这份 XMind 内容（替换前自动备份，' + parsed.counts.categories + ' 类 · ' + parsed.counts.items + ' 项）'));
      optReplace.appendChild(radioReplace);
      optReplace.appendChild(replaceText);
      options.appendChild(optReplace);
      body.appendChild(options);

      var noteText = '导入只修改错因分类树；错题本里的错题和已记录的错因次数不会被删除。';
      if (parsed.truncated) noteText += ' XMind 节点数量超过上限，已按上限截断导入。';
      body.appendChild(el('p', 'xm-note', noteText));

      var inlineError = el('p', 'xm-inline-error');
      inlineError.hidden = true;
      inlineError.setAttribute('role', 'alert');
      body.appendChild(inlineError);
      card.appendChild(body);

      var foot = el('div', 'xm-foot');
      var cancelBtn = makeButton('xm-btn', '取消');
      cancelBtn.addEventListener('click', cancel);
      var primary = makeButton('xm-btn xm-primary', '合并导入');
      foot.appendChild(cancelBtn);
      foot.appendChild(primary);
      card.appendChild(foot);

      function setMode(mode) {
        var isReplace = mode === 'replace';
        optMerge.classList.toggle('is-on', !isReplace);
        optReplace.classList.toggle('is-on', isReplace);
        primary.textContent = isReplace ? '替换并导入' : '合并导入';
        inlineError.hidden = true;
      }
      radioMerge.addEventListener('change', function () { if (radioMerge.checked) setMode('merge'); });
      radioReplace.addEventListener('change', function () { if (radioReplace.checked) setMode('replace'); });

      primary.addEventListener('click', function () {
        if (applying) return;
        applying = true;
        primary.disabled = true;
        cancelBtn.disabled = true;
        inlineError.hidden = true;
        var mode = radioReplace.checked ? 'replace' : 'merge';
        try {
          var current = readEffectiveTree();
          var meta = applyTree(parsed, mode, current);
          applying = false;
          finish({ applied: true, meta: meta });
        } catch (err) {
          applying = false;
          primary.disabled = false;
          cancelBtn.disabled = false;
          var msg = err && err.message ? err.message : '导入失败，请重试';
          inlineError.textContent = msg;
          inlineError.hidden = false;
          try { inlineError.scrollIntoView({ block: 'nearest' }); } catch (e) { /* ignore */ }
        }
      });

      openModal(card, {
        onEscape: cancel,
        onBackdrop: cancel
      });
    });
  }

  // ---------------------------------------------------------------- 错误提示
  function showError(message, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      var settled = false;
      var card = el('div', 'xm-card');
      card.setAttribute('role', 'dialog');
      card.setAttribute('aria-modal', 'true');
      card.setAttribute('aria-labelledby', 'xmTitle');
      function finish() {
        if (settled) return;
        settled = true;
        closeActiveModal();
        resolve(null);
      }
      var sub = opts.fileName ? opts.fileName : 'XMind 导入';
      card.appendChild(buildHead('导入失败', sub, sub, finish));
      var body = el('div', 'xm-body');
      var p = el('p', 'xm-error-body', message || '导入失败，请重试');
      body.appendChild(p);
      card.appendChild(body);
      var foot = el('div', 'xm-foot');
      var ok = makeButton('xm-btn xm-primary', '知道了');
      ok.addEventListener('click', finish);
      foot.appendChild(ok);
      card.appendChild(foot);
      openModal(card, { onEscape: finish, onBackdrop: finish });
      setTimeout(function () { try { ok.focus(); } catch (e) { /* ignore */ } }, 40);
    });
  }

  // ---------------------------------------------------------------- 文件选择与入口
  var pendingOpen = null;
  var fileInput = null;
  var parseBusy = false;

  function readFileBuffer(file) {
    if (file && typeof file.arrayBuffer === 'function') return file.arrayBuffer();
    return new Promise(function (resolve, reject) {
      try {
        var fr = new FileReader();
        fr.onload = function () { resolve(fr.result); };
        fr.onerror = function () { reject(new Error('读取文件失败')); };
        fr.readAsArrayBuffer(file);
      } catch (e) { reject(new Error('读取文件失败')); }
    });
  }

  function handleFile(file, opts) {
    opts = opts || {};
    if (!file) return Promise.resolve(null);
    if (parseBusy) return Promise.resolve(null);
    if (file.size > MAX_FILE_BYTES) {
      return showError('这个文件有 ' + formatBytes(file.size) + '，超过了 48MB 上限。请确认选择的是从 XMind 导出的 .xmind 文件。', { fileName: file.name });
    }
    parseBusy = true;
    return readFileBuffer(file).then(function (buf) {
      return parseXmindBuffer(buf, file.name);
    }).then(function (parsed) {
      parseBusy = false;
      return showPreview(parsed, opts);
    }).catch(function (err) {
      parseBusy = false;
      var msg = err && err.message ? err.message : '读取 XMind 文件失败';
      return showError(msg, { fileName: file.name });
    });
  }

  function ensureInput() {
    if (fileInput && document.body.contains(fileInput)) return fileInput;
    fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.id = 'xmFileInput';
    fileInput.accept = '.xmind,application/x-xmind,application/zip,application/octet-stream';
    fileInput.setAttribute('aria-hidden', 'true');
    fileInput.tabIndex = -1;
    fileInput.style.position = 'fixed';
    fileInput.style.left = '-9999px';
    fileInput.style.top = '0';
    fileInput.style.width = '1px';
    fileInput.style.height = '1px';
    fileInput.style.opacity = '0';
    document.body.appendChild(fileInput);
    fileInput.addEventListener('change', function () {
      var p = pendingOpen;
      pendingOpen = null;
      var f = fileInput.files && fileInput.files[0];
      fileInput.value = '';
      if (!p) return;
      if (!f) { p.resolve(null); return; }
      handleFile(f, p.opts).then(function (res) { p.resolve(res); });
    });
    fileInput.addEventListener('cancel', function () {
      var p = pendingOpen;
      pendingOpen = null;
      if (p) p.resolve(null);
    });
    return fileInput;
  }

  function open(opts) {
    opts = opts || {};
    injectStyles();
    return new Promise(function (resolve) {
      if (pendingOpen) {
        try { pendingOpen.resolve(null); } catch (e) { /* ignore */ }
        pendingOpen = null;
      }
      pendingOpen = { opts: opts, resolve: resolve };
      var input = ensureInput();
      input.value = '';
      try {
        input.click();
      } catch (e) {
        pendingOpen = null;
        resolve(null);
        if (typeof opts.onError === 'function') opts.onError(new Error('无法打开文件选择器'));
      }
    });
  }

  function initPanel() {
    var panel = document.getElementById('causePanel');
    if (!panel || panel.getAttribute('data-xm-ready') === '1') return;
    var head = panel.querySelector('.fp-head');
    if (!head) return;
    injectStyles();
    panel.setAttribute('data-xm-ready', '1');

    var exportBtn = head.querySelector('#causeExport');
    var headBtn = makeButton('p-btn xm-head-btn', '');
    headBtn.id = 'causeImportXmind';
    headBtn.innerHTML = '导入<span class="xm-btn-extra"> XMind</span>';
    headBtn.title = '从 XMind 文件导入错因库';
    headBtn.setAttribute('aria-label', '导入 XMind 错因库');
    headBtn.addEventListener('click', function () { open({ source: 'panel' }); });
    if (exportBtn && exportBtn.parentNode === head) head.insertBefore(headBtn, exportBtn.nextSibling);
    else {
      var expandBtn = head.querySelector('#causeExpand');
      if (expandBtn && expandBtn.parentNode === head) head.insertBefore(headBtn, expandBtn);
      else head.appendChild(headBtn);
    }

    var overlay = el('div', 'xm-drop-overlay');
    var dropCard = el('div', 'xm-drop-card');
    dropCard.appendChild(el('b', '', '松开导入 XMind 文件'));
    dropCard.appendChild(el('span', '', '支持 XMind 8 / XMind 2020 及以上版本'));
    overlay.appendChild(dropCard);
    panel.appendChild(overlay);

    function hasFiles(e) {
      var dt = e && e.dataTransfer;
      if (!dt) return false;
      var types = dt.types;
      if (!types) return false;
      for (var i = 0; i < types.length; i++) if (types[i] === 'Files') return true;
      return false;
    }
    var dragDepth = 0;
    panel.addEventListener('dragenter', function (e) {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepth++;
      panel.classList.add('xm-dragging');
    });
    panel.addEventListener('dragover', function (e) {
      if (!hasFiles(e)) return;
      e.preventDefault();
      try { e.dataTransfer.dropEffect = 'copy'; } catch (err) { /* ignore */ }
    });
    panel.addEventListener('dragleave', function () {
      if (!panel.classList.contains('xm-dragging')) return;
      dragDepth = Math.max(0, dragDepth - 1);
      if (!dragDepth) panel.classList.remove('xm-dragging');
    });
    panel.addEventListener('drop', function (e) {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepth = 0;
      panel.classList.remove('xm-dragging');
      var files = e.dataTransfer.files;
      if (!files || !files.length) return;
      if (files.length > 1) {
        showError('一次只能导入一个 .xmind 文件，请分开导入。');
        return;
      }
      handleFile(files[0], { source: 'panel' });
    });
    window.addEventListener('dragend', function () {
      dragDepth = 0;
      panel.classList.remove('xm-dragging');
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initPanel);
  else initPanel();

  window.CUOTI_XMIND = {
    __version: 1,
    open: open,
    handleFile: handleFile,
    parseArrayBuffer: parseXmindBuffer,
    restoreBackup: restoreBackup,
    hasBackup: function () { return !!readBackup(); }
  };
})();