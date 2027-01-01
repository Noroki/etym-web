/* 英語詞根庫 · 前端
 * 一份源碼兩種開法：
 *   file://  → 離線／GitHub Pages 版（唯讀，改動存 localStorage，可導出 JSON）
 *   http://  → 伺服器版（改動即寫 jsonl，寫前自動 .bak-時間戳）
 * 偵測：GET api/state 通 = 伺服器版。
 */
(function () {
  'use strict';

  var DATA_BASE = (window.ETYM_DATA_BASE || 'data/').replace(/\/+$/, '') + '/';
  var CHUNK_PROMISES = {};
  function dataUrl(file) {
    var ver = (window.ETYM_MANIFEST && window.ETYM_MANIFEST[file]) || '';
    return DATA_BASE + file + (ver ? '?v=' + encodeURIComponent(ver) : '');
  }
  function loadChunk(file, varName) {
    if (varName && window[varName] !== undefined) return Promise.resolve(window[varName]);
    if (CHUNK_PROMISES[file]) return CHUNK_PROMISES[file];
    CHUNK_PROMISES[file] = new Promise(function (resolve, reject) {
      var sc = document.createElement('script');
      sc.src = dataUrl(file);
      sc.onload = function () { resolve(varName ? window[varName] : true); };
      sc.onerror = function () { sc.remove(); delete CHUNK_PROMISES[file]; reject(new Error('無法載入 ' + file)); };
      document.head.appendChild(sc);
    });
    return CHUNK_PROMISES[file];
  }

  var ROOTS = window.ETYM_ROOTS || [];
  var ROOT_PIE = window.ETYM_ROOT_PIE || {};
  var AFFIX = window.ETYM_AFFIX || { brief: [], detail: [] };
  var WORDS = window.ETYM_WORDS || {};
  var SPLITS = window.ETYM_SPLITS || {};
  var RELATIONS = window.ETYM_RELATIONS || {};
  var CHAINS = window.ETYM_CHAINS || {};
  var CHAIN_PARENTS = {};
  var CHAIN_BRANCHES = {};
  var CHAIN_CHILDREN = {};
  function rebuildChains() {
    CHAINS = window.ETYM_CHAINS || {};
    CHAIN_PARENTS = CHAINS.parents || {};
    CHAIN_BRANCHES = CHAINS.branches || {};
    CHAIN_CHILDREN = {};
    Object.keys(CHAIN_PARENTS).forEach(function (w) {
      var p = CHAIN_PARENTS[w];
      if (!p) return;
      if (!CHAIN_CHILDREN[p]) CHAIN_CHILDREN[p] = [];
      CHAIN_CHILDREN[p].push(w);
    });
    Object.keys(CHAIN_CHILDREN).forEach(function (p) {
      CHAIN_CHILDREN[p].sort();
    });
  }
  rebuildChains();
  var SENSES = window.ETYM_SENSES || {};
  var SKEYS = Object.keys(SENSES).sort();

  function ensureCore() {
    return Promise.all([
      loadChunk('meta.js', 'ETYM_EXPORT_META').catch(function () { return {}; }),
      loadChunk('roots.js', 'ETYM_ROOTS'),
      loadChunk('root-pie.js', 'ETYM_ROOT_PIE').catch(function () { return {}; })
    ]).then(function () {
      ROOTS = window.ETYM_ROOTS || [];
      ROOT_PIE = window.ETYM_ROOT_PIE || {};
    });
  }
  function ensureAffix() {
    return loadChunk('affix.js', 'ETYM_AFFIX').then(function () {
      AFFIX = window.ETYM_AFFIX || { brief: [], detail: [] };
      loadEdits();
      paintMode();
    });
  }
  function ensureWiki() {
    return loadChunk('wiki.js', 'ETYM_WIKI').then(function () {
      WIKI = window.ETYM_WIKI || { meta: {}, w: {}, byPie: {} };
      WKEYS = Object.keys(WIKI.w || {}).sort();
    });
  }
  function ensureSenses() {
    return loadChunk('senses.js', 'ETYM_SENSES').then(function () {
      SENSES = window.ETYM_SENSES || {};
      SKEYS = Object.keys(SENSES).sort();
    });
  }
  function ensureSplitData() {
    return Promise.all([
      loadChunk('splits.js', 'ETYM_SPLITS').catch(function () { return {}; }),
      loadChunk('relations.js', 'ETYM_RELATIONS').catch(function () { return {}; }),
      loadChunk('chains.js', 'ETYM_CHAINS').catch(function () { return {}; }),
      loadChunk('words.js', 'ETYM_WORDS').catch(function () { return {}; })
    ]).then(function () {
      SPLITS = window.ETYM_SPLITS || {};
      RELATIONS = window.ETYM_RELATIONS || {};
      WORDS = window.ETYM_WORDS || {};
      rebuildChains();
      paintMode();
    });
  }
  function ensureTranscribe() {
    return loadChunk('transcribe.js', 'ETYM_TRANSCRIBE');
  }
  function ensureStatData() {
    return Promise.all([ensureAffix(), ensureWiki(), ensureSenses(), ensureSplitData()]);
  }
  var LS_KEY = 'etym_edits_v1';
  var LS_THEME = 'etym_theme_v1';

  var S = {
    tab: 'root', server: false,
    q: '', fPart: '', fEty: '', fSrc: '',
    qa: '', faKind: '', faSet: '', faGloss: '',
    sel: -1, asel: -1,
    qw: '', fw: '', wselW: '',
    qy: '', fySrc: '', yselW: '',
    page: 0, apage: 0, wpage: 0, ypage: 0,
    edits: { root: {}, word: {}, affix: {} }   // 離線待同步改動
  };
  var PAGE = 120;

  function $(id) { return document.getElementById(id); }
  function h(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function toast(msg, bad) {
    var t = document.createElement('div');
    t.className = 'toast';
    if (bad) { t.style.background = 'var(--badbg)'; t.style.borderColor = 'var(--badbd)'; }
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 2200);
  }
  function rkey(r) { return r.part + '|' + r.no; }
  function akey(a, which) { return which + '|' + (a.no != null ? a.no : '') + '|' + a.affix; }

  /* ---------- 離線改動 overlay ---------- */
  function loadEdits() {
    if (window.ETYM_PUBLIC) return;
    try { S.edits = JSON.parse(localStorage.getItem(LS_KEY) || '{}') || {}; } catch (e) { S.edits = {}; }
    ['root', 'word', 'affix'].forEach(function (k) { if (!S.edits[k]) S.edits[k] = {}; });
    applyEdits();
  }
  function saveEdits() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(S.edits)); } catch (e) {}
    refreshExport();
  }

  /* 離線待同步計數＋導出按鈕（一直可見，0 條時 disabled） */
  function editCount() {
    var n = 0;
    ['root', 'word', 'affix'].forEach(function (k) { n += Object.keys(S.edits[k] || {}).length; });
    return n;
  }
  function refreshExport() {
    var btn = $('btnExport');
    if (!btn) return;
    var n = editCount();
    btn.textContent = '⇩ 導出本機改動（' + n + '）';
    btn.disabled = !n;
  }
  function makeExport() {
    if (S.server || window.ETYM_PUBLIC) {
      var old = $('btnExport');
      if (old) old.remove();
      var oldClr = $('btnClearLocal');
      if (oldClr) oldClr.remove();
      return;
    }
    if ($('btnExport')) { refreshExport(); return; }
    var btn = document.createElement('button');
    btn.id = 'btnExport';
    btn.className = 'sm';
    btn.title = '離線／靜態版的改動只在本機；導出 JSON 後用 scripts/sync_etym_edits.py 寫回 jsonl';
    btn.onclick = function () {
      var blob = new Blob([JSON.stringify(S.edits, null, 1)], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'etym_edits_' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '') + '.json';
      a.click();
    };
    $('barRoot').appendChild(btn);
    // 破壞性：清除本機全部改動，默認隱藏（要喺 console 解 hidden）
    var clr = document.createElement('button');
    clr.id = 'btnClearLocal';
    clr.className = 'sm danger';
    clr.hidden = true;
    clr.textContent = '清除本機改動';
    clr.onclick = function () {
      if (!confirm('清晒本機未同步改動？')) return;
      S.edits = { root: {}, word: {}, affix: {} }; saveEdits(); location.reload();
    };
    $('barRoot').appendChild(clr);
    refreshExport();
  }
  function applyEdits() {
    var n = 0;
    ROOTS.forEach(function (r) {
      var e = S.edits.root[rkey(r)];
      if (e) { Object.keys(e).forEach(function (k) { r[k] = e[k]; }); r._unsynced = false; n++; }
      (r.words || []).forEach(function (w, i) {
        var we = S.edits.word[rkey(r) + '|' + i];
        if (we) { Object.keys(we).forEach(function (k) { w[k] = we[k]; }); w._unsynced = true; }
      });
    });
    ['brief', 'detail'].forEach(function (which) {
      AFFIX[which].forEach(function (a) {
        var e = S.edits.affix[which + '|' + (a.no != null ? a.no : '') + '|' + a.affix];
        if (e) { Object.keys(e).forEach(function (k) { a[k] = e[k]; }); a._unsynced = true; }
      });
    });
    return n;
  }

  /* ---------- 模式偵測 ---------- */
  function detect() {
    if (window.ETYM_PUBLIC || location.protocol === 'file:') { S.server = false; paintMode(); return Promise.resolve(); }
    var ctl = window.AbortController ? new AbortController() : null;
    var t = setTimeout(function () { if (ctl) ctl.abort(); }, 1200);
    return fetch('api/state', ctl ? { signal: ctl.signal } : {})
      .then(function (r) { clearTimeout(t); if (!r.ok) throw 0; return r.json(); })
      .then(function (j) { S.server = !!(j && j.server); })
      .catch(function () { S.server = false; })
      .then(paintMode);
  }
  function paintMode() {
    var m = $('mode');
    if (S.server) { m.textContent = '伺服器'; m.className = 'pill srv'; }
    else if (window.ETYM_PUBLIC) { m.textContent = '公開站'; m.className = 'pill srv'; }
    else { m.textContent = '離線／靜態'; m.className = 'pill off'; }
    var ls = (window.ETYM_EXPORT_META && window.ETYM_EXPORT_META.liveStats) || {};
    var nAffix = (AFFIX.brief.length + AFFIX.detail.length) || ls.affixes || 0;
    var nWords = Object.keys(WORDS).length || ls.dictionary || 0;
    $('hSub').textContent = ROOTS.length + ' 詞根 · ' + nAffix + ' 詞綴 · ' + nWords + ' 詞';
  }

  /* ---------- 寫入 ---------- */
  function post(path, body) {
    return fetch(path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || r.status); return j; }); });
  }

  function commit(kind, key, fields, apply) {
    if (window.ETYM_PUBLIC) return Promise.resolve(false);
    if (S.server) {
      var path = kind === 'root' ? 'api/root' : kind === 'word' ? 'api/rootword' : 'api/affix';
      return post(path, fields).then(function (j) {
        if ((!j.changed || !j.changed.length) && !j.site_changed) {
          toast('冇改動');
          return true;
        }
        apply();
        toast('已寫入 ' + (j.file || '') + (j.bak ? '（已備份）' : ''));
        return true;
      }).catch(function (e) { toast('寫入失敗：' + e.message, true); return false; });
    }
    // 離線：只存 localStorage
    var bag = S.edits[kind];
    bag[key] = Object.assign(bag[key] || {}, fields.fields || fields);
    saveEdits(); apply();
    toast('已存本機（未同步，可用「導出」）');
    return Promise.resolve(true);
  }

  /* ---------- 詞根列表 ---------- */
  function rootBadges(r, short) {
    var L = short
      ? { ety: '缺祖形', chk: '待核', wiki: '未對書', ocr: 'OCR', nosrc: '無來源', book: '對書', zh: '缺義' }
      : { ety: '缺祖形', chk: '祖形待核', wiki: '詞根形未對書(Wiktionary)', ocr: '書本 OCR 還原', nosrc: '詞根形無來源', book: '已對書', zh: '缺義' };
    var out = [];
    if (!(r.etymon || '').trim()) out.push('<span class="chip warn">' + L.ety + '</span>');
    if (/^待核/.test(r.esrc || '')) out.push('<span class="chip bad">' + L.chk + '</span>');
    var rs = r.rsrc || '';
    if (/wiktionary/i.test(rs)) out.push('<span class="chip">Wiktionary</span>');
    else if (/《英語詞根》/.test(rs)) out.push('<span class="chip ok">《英語詞根》</span>');
    else if (/《英語詞綴》/.test(rs)) out.push('<span class="chip ok">《英語詞綴》</span>');
    else if (/OCR/.test(rs)) out.push('<span class="chip warn">' + L.ocr + '</span>');
    else if (!rs.trim()) out.push('<span class="chip">' + L.nosrc + '</span>');
    else out.push('<span class="chip ok">' + h(rs.split(/[（(·]/)[0]) + '</span>');
    if (!(r.zh || '').trim()) out.push('<span class="chip bad">' + L.zh + '</span>');
    if (short && out.length > 2) out = out.slice(0, 2);
    return out.join('');
  }

  function isPieAssigned(r) {
    return !!r.pie && [
      'explicit_confirmed_same', 'explicit_corrected',
      'assigned', 'assigned_variant', 'assigned_compound_form'
    ].indexOf(r.pie_status) >= 0;
  }

  function rootPass(r) {
    if (S.fPart && r.part !== S.fPart) return false;
    var et = (r.etymon || '').trim();
    if (S.fEty === 'has' && !et) return false;
    if (S.fEty === 'none' && et) return false;
    if (S.fEty === 'chk' && !/^待核|OCR/.test((r.esrc || '') + (r.src || ''))) return false;
    if (S.fEty === 'noesrc' && (r.esrc || '').trim()) return false;
    var rs = r.rsrc || '';
    if (S.fSrc === 'wiktionary' && !/wiktionary/i.test(rs)) return false;
    if (S.fSrc === 'book' && !(/《英語詞根》/.test(rs) || (/djvu:/.test(rs) && !/OCR/.test(rs)))) return false;
    if (S.fSrc === 'ocr' && !/OCR/.test(rs)) return false;
    if (S.fSrc === 'empty' && rs.trim()) return false;
    if (S.q) {
      var rp0 = ROOT_PIE[r.part + ':' + r.no];
      var hay = (r.forms || []).join(' ') + ' ' + (r.fd || []).join(' ') + ' ' + (rp0 ? (rp0.p || []).map(function(x){return x.f;}).join(' ') + ' ' + (rp0.e || '') : '') + ' ' + (r.zh || '') + ' ' + (r.en || '') + ' '
        + (r.etymon || '') + ' ' + (r.aliases || []).join(' ') + ' '
        + (r.words || []).map(function (w) { return w.w + ' ' + (w.zh || ''); }).join(' ');
      hay = hay.toLowerCase();
      var toks = S.q.toLowerCase().split(/\s+/).filter(Boolean);
      for (var i = 0; i < toks.length; i++) if (hay.indexOf(toks[i]) < 0) return false;
    }
    return true;
  }

  // 詞根形顯示：書本條頭寫法（aud(it)／stingu(stinct)）優先，冇就用機器形
  function rForms(r) { return (r.fd && r.fd.length) ? r.fd : (r.forms || []); }

  function rootPieChips(r) {
    var rp = ROOT_PIE[r.part + ':' + r.no];
    if (!rp || !rp.p || !rp.p.length) return '';
    return '<div class="pie-chips">' + rp.p.map(function (it) {
      return '<span class="pie-chip ' + (it.c ? 'pie-ok' : 'pie-unc') + '">'
        + h(it.f) + (it.c ? '' : ' ?') + '</span>';
    }).join('') + '</div>';
  }

  function renderRoots() {
    var rows = ROOTS.filter(rootPass);
    var total = rows.length, pages = Math.max(1, Math.ceil(total / PAGE));
    if (S.page >= pages) S.page = pages - 1;
    var slice = rows.slice(S.page * PAGE, S.page * PAGE + PAGE);
    var html = slice.map(function (r) {
      var idx = ROOTS.indexOf(r);
      var rp = ROOT_PIE[r.part + ':' + r.no];
      var en = (rp && rp.e) || r.en || '';
      var glossHtml = (en ? '<div class="gloss-en">' + h(en) + '</div>' : '')
        + '<div class="gloss-zh">' + h(r.zh || '—') + '</div>';
      return '<tr data-i="' + idx + '" class="' + (idx === S.sel ? 'sel' : '') + '">'
        + '<td><div class="head-word">' + h(rForms(r).join(', ')) + '</div>' + rootPieChips(r) + '</td>'
        + '<td>' + glossHtml + '</td>'
        + '<td class="mono" style="font-size:12px;color:var(--dim2)">' + h(r.etymon || '—') + '</td>'
        + '<td>' + rootBadges(r, true) + '</td></tr>';
    }).join('');
    $('rows').innerHTML = html || '<tr><td colspan="4" class="hint" style="padding:14px">冇符合嘅詞根</td></tr>';
    $('pager').innerHTML = '<span>' + total + ' 條</span>'
      + (pages > 1 ? ' · 第 ' + (S.page + 1) + '/' + pages + ' 頁 '
        + '<button class="sm" id="pPrev"' + (S.page ? '' : ' disabled') + '>←</button> '
        + '<button class="sm" id="pNext"' + (S.page < pages - 1 ? '' : ' disabled') + '>→</button>' : '');
    var pv = $('pPrev'), nx = $('pNext');
    if (pv) pv.onclick = function () { S.page--; renderRoots(); };
    if (nx) nx.onclick = function () { S.page++; renderRoots(); };
    Array.prototype.forEach.call($('rows').querySelectorAll('tr[data-i]'), function (tr) {
      tr.onclick = function () { S.sel = +tr.dataset.i; renderRoots(); renderRootDetail(); };
    });
  }

  function renderRootDetail() {
    var r = S.sel >= 0 ? ROOTS[S.sel] : null;
    var d = $('detail');
    if (!r) { d.innerHTML = '<p class="hint">← 左邊揀一條詞根</p>'; return; }
    var partName = { '100': '第二部分 · 常用 120', '300': '第三部分 · 341', 'ex': '附錄 · 練習段例註' }[r.part] || r.part;
    var pieRefs = (r.pie_evidence || []).map(function (e) {
      var title = e.title || 'Wiktionary';
      var url = e.revid != null
        ? 'https://en.wiktionary.org/w/index.php?oldid=' + encodeURIComponent(e.revid)
        : 'https://en.wiktionary.org/wiki/' + encodeURIComponent(title);
      return '<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + h(title)
        + (e.revid != null ? ' (revid ' + h(e.revid) + ')' : '') + '</a>';
    }).join('、');
    var ro = !!window.ETYM_PUBLIC;
    var words = (r.words || []).map(function (w, i) {
      return '<tr data-w="' + i + '">'
        + '<td><a href="#" class="wl" data-w="' + h(w.w) + '">' + h(w.w) + '</a>'
        + (hasSense(w.w) ? ' <a href="#" class="yl" data-w="' + h(w.w) + '" title="睇義項">義</a>' : '')
        + (!ro && w._unsynced ? ' <span class="chip man">本機</span>' : '') + '</td>'
        + (ro
          ? '<td class="mono">' + h(w.ipa || '—') + '</td><td>' + h(w.zh || '—') + '</td></tr>'
          : '<td><input data-f="ipa" value="' + h(w.ipa) + '" placeholder="—"></td>'
            + '<td><input data-f="zh" value="' + h(w.zh) + '" placeholder="—"></td></tr>');
    }).join('');

    d.innerHTML =
      '<h2>' + h(rForms(r).join(' · ')) + '</h2>'
      + '<div class="rd">[' + h(r.no) + '] ' + h(partName)
      + (r.lang ? ' ｜ 源語言：' + h(r.lang) : '')
      + ' ｜ 例詞 ' + (r.words || []).length + ' 個'
      + ((r.aliases || []).length ? ' ｜ 同根形：' + h(r.aliases.join('、')) : '') + '</div>'
      + '<div class="chips" id="rchips">' + rootBadges(r) + '</div>'
      + ((r.pie || (r.pie_alts && r.pie_alts.length) || r.pie_status)
        ? '<div class="box"><h3>PIE 明寫證據（en.wiktionary）</h3>'
          + '<div class="meta">'
          + (r.pie
            ? (isPieAssigned(r) ? '已歸：' : '候選：') + '<span class="mono">' + h(r.pie) + '</span>'
            : (r.pie_status === 'assigned_variant' && r.pie_alts && r.pie_alts.length
              ? '同根異寫（未指定單一形式）：' + r.pie_alts.map(function (a) { return '<span class="mono">' + h(a) + '</span>'; }).join(' / ')
              : '未定／未單一指定'))
          + (r.pie_status ? ' ｜ 狀態：<span class="mono">' + h(r.pie_status) + '</span>' : '')
          + '</div>'
          + ((r.pie_alts && r.pie_alts.length && !(r.pie_status === 'assigned_variant' && !r.pie))
            ? '<div class="meta" style="margin-top:4px">候選：' + r.pie_alts.map(function (a) { return '<span class="mono">' + h(a) + '</span>'; }).join('、') + '</div>'
            : '')
          + ((r.pie_removed && r.pie_removed.length)
            ? '<div class="meta" style="margin-top:4px">驗收修正剔除：' + r.pie_removed.map(function (a) { return '<span class="mono">' + h(a) + '</span>'; }).join('、') + '</div>'
            : '')
          + (pieRefs ? '<div class="meta" style="margin-top:4px">Wiktionary 證據：' + pieRefs + '</div>' : '')
          + (r.pie_note ? '<div class="hint" style="margin-top:4px">' + h(r.pie_note) + '</div>' : '')
          + (r.pie ? '<div class="rowbtns"><button class="sm" id="btnRootPie">查 PIE 詞條</button></div>' : '')
          + '</div>'
        : '')

      + (ro
        ? '<div class="box"><h3>義項與來源</h3><dl class="kv">'
          + '<dt>中文義</dt><dd>' + h(r.zh || '—') + '</dd>'
          + '<dt>英文義</dt><dd>' + h(r.en || '—') + '</dd>'
          + '<dt>祖形</dt><dd>' + h(((r.elang ? r.elang + ' ' : '') + (r.etymon || '')).trim() || '—') + '</dd>'
          + (r.rsrc ? '<dt>詞根形來源</dt><dd>' + h(r.rsrc) + '</dd>' : '')
          + (r.esrc ? '<dt>祖形來源</dt><dd>' + h(r.esrc) + '</dd>' : '')
          + (r.note ? '<dt>附註</dt><dd style="white-space:pre-wrap">' + h(r.note) + '</dd>' : '')
          + '</dl></div>'
        : '<div class="box"><h3>義項與來源（可改）</h3>'
          + '<div class="fld"><label>中文義</label><textarea id="fZh">' + h(r.zh) + '</textarea></div>'
          + '<div class="fld"><label>英文義</label><input id="fEn" value="' + h(r.en) + '"></div>'
          + '<div class="fld"><label>祖形</label><div class="row">'
          + '<input id="fElang" value="' + h(r.elang) + '" placeholder="L / GK">'
          + '<input id="fEtymon" value="' + h(r.etymon) + '" placeholder="祖形形式"></div></div>'
          + '<div class="fld"><label>詞根形來源</label><input id="fRsrc" value="' + h(r.rsrc) + '"></div>'
          + '<div class="fld"><label>祖形來源</label><input id="fEsrc" value="' + h(r.esrc) + '"></div>'
          + '<div class="fld"><label>附註</label><textarea id="fNote">' + h(r.note) + '</textarea></div>'
          + '<div class="rowbtns"><button class="primary" id="btnSave">儲存</button>'
          + '<button id="btnRevert">還原</button>'
          + '<span class="hint" id="saveHint">' + (S.server ? '寫入 jsonl，舊值留 *_old' : '離線：只存本機') + '</span></div>'
          + '</div>')

      + '<div class="box"><h3>例詞（' + (r.words || []).length + '）— 點詞查拆解</h3>'
      + '<table class="wt"><tbody id="wtb">' + words + '</tbody></table>'
      + (ro ? '' : '<div class="rowbtns"><button class="sm" id="btnSaveW">儲存例詞改動</button>'
        + '<span class="hint">IPA／中文義留空＝未知</span></div>') + '</div>';

    Array.prototype.forEach.call(d.querySelectorAll('.wl'), function (a) {
      a.onclick = function (ev) { ev.preventDefault(); gotoWord(a.dataset.w); };
    });
    Array.prototype.forEach.call(d.querySelectorAll('.yl'), function (a) {
      a.onclick = function (ev) { ev.preventDefault(); gotoY(a.dataset.w); };
    });
    if (r.pie) $('btnRootPie').onclick = function () { gotoLibrary('pie', r.pie); };
    if (ro) return;
    $('btnSave').onclick = function () {
      var fields = {
        zh: $('fZh').value, en: $('fEn').value, elang: $('fElang').value.trim(),
        etymon: $('fEtymon').value.trim(), rsrc: $('fRsrc').value, esrc: $('fEsrc').value,
        note: $('fNote').value
      };
      if (S.server) {
        fields.part = r.part; fields.no = r.no; fields.fields = {
          gloss_zh: fields.zh, gloss_en: fields.en, etymon_lang: fields.elang,
          etymon_form: fields.etymon, root_src: fields.rsrc, etymon_src: fields.esrc, note: fields.note
        };
        commit('root', rkey(r), fields, function () {
          r.zh = fields.zh; r.en = fields.en; r.elang = fields.elang; r.etymon = fields.etymon;
          r.rsrc = fields.rsrc; r.esrc = fields.esrc; r.note = fields.note;
          renderRoots(); renderRootDetail();
        });
      } else {
        commit('root', rkey(r), {
          zh: fields.zh, en: fields.en, elang: fields.elang, etymon: fields.etymon,
          rsrc: fields.rsrc, esrc: fields.esrc, note: fields.note
        }, function () { renderRoots(); renderRootDetail(); });
      }
    };
    $('btnRevert').onclick = function () { location.reload(); };
    $('btnSaveW').onclick = function () {
      var changed = [];
      Array.prototype.forEach.call($('wtb').querySelectorAll('tr'), function (tr) {
        var i = +tr.dataset.w, w = r.words[i];
        var ipa = tr.querySelector('[data-f="ipa"]').value;
        var zh = tr.querySelector('[data-f="zh"]').value;
        if (ipa !== (w.ipa || '') || zh !== (w.zh || '')) changed.push({ i: i, ipa: ipa, zh: zh });
      });
      if (!changed.length) { toast('冇改動'); return; }
      if (S.server) {
        var ok = 0;
        changed.reduce(function (p, c) {
          return p.then(function () {
            return post('api/rootword', {
              part: r.part, no: r.no, index: c.i,
              fields: { ipa: c.ipa, zh: c.zh }
            }).then(function () { r.words[c.i].ipa = c.ipa; r.words[c.i].zh = c.zh; ok++; })
              .catch(function (e) { toast('第 ' + (c.i + 1) + ' 個例詞失敗：' + e.message, true); });
          });
        }, Promise.resolve()).then(function () {
          toast('已寫入 ' + ok + '/' + changed.length + ' 個例詞');
          renderRootDetail();
        });
      } else {
        changed.forEach(function (c) {
          var k = rkey(r) + '|' + c.i;
          S.edits.word[k] = Object.assign(S.edits.word[k] || {}, { ipa: c.ipa, zh: c.zh });
          r.words[c.i].ipa = c.ipa; r.words[c.i].zh = c.zh; r.words[c.i]._unsynced = true;
        });
        saveEdits(); toast('已存本機（' + changed.length + ' 個）');
        renderRootDetail();
      }
    };
  }

  /* ---------- 詞綴 ---------- */
  function affixRows() {
    var out = [];
    AFFIX.detail.forEach(function (a) { out.push({ a: a, which: 'detail' }); });
    AFFIX.brief.forEach(function (a) { out.push({ a: a, which: 'brief' }); });
    return out;
  }
  function affixPass(it) {
    var a = it.a;
    if (S.faKind && a.kind !== S.faKind) return false;
    if (S.faSet && it.which !== S.faSet) return false;
    if (S.faGloss === 'nogh' && (a.zh || '').trim()) return false;
    if (S.faGloss === 'gh' && !(a.zh || '').trim()) return false;
    if (S.qa) {
      var hay = (a.affix + ' ' + (a.head || '') + ' ' + (a.zh || '') + ' ' + (a.en || '') + ' '
        + (a.examples || []).map(function (e) { return e.w + ' ' + (e.zh || ''); }).join(' ')).toLowerCase();
      var toks = S.qa.toLowerCase().split(/\s+/).filter(Boolean);
      for (var i = 0; i < toks.length; i++) if (hay.indexOf(toks[i]) < 0) return false;
    }
    return true;
  }
  function renderAffix() {
    var all = affixRows().filter(affixPass);
    var pages = Math.max(1, Math.ceil(all.length / PAGE));
    if (S.apage >= pages) S.apage = pages - 1;
    var slice = all.slice(S.apage * PAGE, S.apage * PAGE + PAGE);
    $('arows').innerHTML = slice.map(function (it) {
      var a = it.a, idx = AFFIX[it.which].indexOf(a);
      return '<tr data-which="' + it.which + '" data-i="' + idx + '" class="'
        + (S.asel === it.which + '|' + idx ? 'sel' : '') + '">'
        + '<td>' + (a.kind === 'prefix' ? '前綴' : '後綴') + '</td>'
        + '<td>' + h(a.head || a.affix) + '</td>'
        + '<td>' + h((a.zh || a.en || '—')).slice(0, 90) + '</td>'
        + '<td>' + (a.examples || []).length + '</td></tr>';
    }).join('') || '<tr><td colspan="4" class="hint" style="padding:14px">冇符合嘅詞綴</td></tr>';
    $('apager').innerHTML = '<span>' + all.length + ' 條</span>'
      + (pages > 1 ? ' · 第 ' + (S.apage + 1) + '/' + pages + ' 頁 '
        + '<button class="sm" id="aPrev"' + (S.apage ? '' : ' disabled') + '>←</button> '
        + '<button class="sm" id="aNext"' + (S.apage < pages - 1 ? '' : ' disabled') + '>→</button>' : '');
    var pv = $('aPrev'), nx = $('aNext');
    if (pv) pv.onclick = function () { S.apage--; renderAffix(); };
    if (nx) nx.onclick = function () { S.apage++; renderAffix(); };
    Array.prototype.forEach.call($('arows').querySelectorAll('tr[data-which]'), function (tr) {
      tr.onclick = function () {
        S.asel = tr.dataset.which + '|' + tr.dataset.i;
        renderAffix(); renderAffixDetail();
      };
    });
  }
  function renderAffixDetail() {
    var d = $('adetail');
    if (!S.asel) { d.innerHTML = '<p class="hint">← 左邊揀一條詞綴</p>'; return; }
    var p = S.asel.split('|'), which = p[0], a = AFFIX[which][+p[1]];
    if (!a) { d.innerHTML = '<p class="hint">← 左邊揀一條詞綴</p>'; return; }
    var ex = (a.examples || []).map(function (e) {
      var form = e.comps && e.comps.length
        ? e.comps.map(function (c) {
          return '<span class="mono">' + h(c.form) + '</span>'
            + (c.g ? ' <span class="hint">' + h(c.g) + '</span>' : '');
        }).join(' + ')
        : (e.root ? '<span class="mono">' + h(e.root) + '</span> ' + h(e.rm || '') : '');
      return '<tr><td><a href="#" class="wl" data-w="' + h(e.w) + '">' + h(e.w) + '</a></td>'
        + '<td>' + h(e.zh || '') + '</td></tr>'
        + (form ? '<tr><td colspan="2" style="padding:0 4px 6px 14px">' + form + '</td></tr>' : '');
    }).join('');

    d.innerHTML =
      '<h2>' + h(a.head || a.affix) + '</h2>'
      + '<div class="rd">' + (a.kind === 'prefix' ? '前綴' : '後綴')
      + ' ｜ ' + (which === 'detail' ? '詳解' : '簡介')
      + (a.page ? ' ｜ 書頁 ' + h(a.page) : '')
      + (a.src ? ' ｜ 源 ' + h(a.src) : '')
      + ' ｜ 例詞 ' + (a.examples || []).length + '</div>'
      + '<div class="chips">'
      + (a.hand ? '<span class="chip ok">人手核</span>' : '')
      + ((a.zh || '').trim() ? '<span class="chip ok">有中文義</span>' : '<span class="chip warn">缺中文義</span>')
      + (a._unsynced ? '<span class="chip man">本機未同步</span>' : '')
      + '</div>'
      + (a.hand && (a.senses || []).length
        ? '<div class="box"><h3>義項（人手核）</h3><ul>'
          + a.senses.map(function (x) {
            return '<li>' + (x.en ? '<span class="mono">' + h(x.en) + '</span>' + (x.zh ? ' — ' : '') : '') + h(x.zh || '') + '</li>';
          }).join('') + '</ul>'
          + ((a.bk || a.djvu) ? '<div class="meta">來源 ' + h(a.bk ? (a.bk + (a.djvu ? '（' + a.djvu + '）' : '')) : a.djvu) + '</div>' : '') + '</div>'
        : '')
      + (window.ETYM_PUBLIC
        ? '<div class="box"><h3>義項</h3><dl class="kv">'
          + '<dt>中文義</dt><dd style="white-space:pre-wrap">' + h(a.zh || '—') + '</dd>'
          + '<dt>英文義</dt><dd style="white-space:pre-wrap">' + h(a.en || '—') + '</dd>'
          + (which === 'detail' && a.etym ? '<dt>語源段</dt><dd style="white-space:pre-wrap">' + h(a.etym) + '</dd>' : '')
          + '</dl></div>'
        : '<div class="box"><h3>義項（可改）</h3>'
          + '<div class="fld"><label>中文義</label><textarea id="afZh">' + h(a.zh) + '</textarea></div>'
          + '<div class="fld"><label>英文義</label><textarea id="afEn">' + h(a.en) + '</textarea></div>'
          + (which === 'detail'
            ? '<div class="fld"><label>語源段</label><textarea id="afEtym" style="min-height:110px">' + h(a.etym) + '</textarea></div>'
            : '')
          + '<div class="rowbtns"><button class="primary" id="aSave">儲存</button>'
          + '<span class="hint">' + (S.server ? '寫入 jsonl，舊值留 *_old' : '離線：只存本機') + '</span></div></div>')
      + '<div class="box"><h3>例詞（' + (a.examples || []).length + '）</h3>'
      + '<table class="wt"><tbody>' + ex + '</tbody></table></div>'
      + ((a.ety_senses && a.ety_senses.length)
        ? '<div class="box"><h3>詞綴祖形（en.wiktionary' + (a.ety_status ? ' · ' + h(a.ety_status) : '') + '）</h3><ul>'
          + a.ety_senses.map(function (s) {
            return '<li><span class="mono">' + h(s.t || '') + '</span>'
              + (s.r ? ' <span class="hint">(revid ' + h(s.r) + ')</span>' : '')
              + (s.e ? '<div class="hint">' + h(s.e) + '</div>' : '') + '</li>';
          }).join('') + '</ul></div>'
        : '');

    Array.prototype.forEach.call(d.querySelectorAll('.wl'), function (el) {
      el.onclick = function (ev) { ev.preventDefault(); gotoWord(el.dataset.w); };
    });
    if (window.ETYM_PUBLIC) return;
    $('aSave').onclick = function () {
      var fields = { zh: $('afZh').value, en: $('afEn').value };
      if (which === 'detail') fields.etym = $('afEtym').value;
      var body = {
        which: which, affix: a.affix, kind: a.kind, no: a.no,
        fields: { gloss_zh: fields.zh, gloss_en: fields.en }
      };
      if (which === 'detail') body.fields.etym_zh = fields.etym;
      commit('affix', akey(a, which), body, function () {
        a.zh = fields.zh; a.en = fields.en;
        if (which === 'detail') a.etym = fields.etym;
        renderAffix(); renderAffixDetail();
      });
    };
  }

  /* ---------- 拆詞 ---------- */
  function splitText(w) {
    var lines = SPLITS[w];
    if (lines) return lines.join('\n');
    return null;
  }
  function rootExamples(w) {
    var groups = ROOTS.filter(function (root) {
      return (root.words || []).some(function (item) {
        return (item.w || '').trim().toLowerCase() === w;
      });
    });
    if (!groups.length) return '';
    return '<h3>詞根頁同條例詞</h3>'
      + '<div class="meta">按獨立詞根條目分組，並非直接派生；非書本例詞的同根及來源待核。</div>'
      + groups.map(function (root) {
        var book = [], other = [], sources = {};
        (root.words || []).forEach(function (item) {
          var word = (item.w || '').trim();
          if (!word) return;
          if (item.conf === 'book' && item.src) {
            book.push(word);
            sources[item.src] = true;
          } else {
            other.push({ word: word, source: item.src || item.conf || '來源未標' });
          }
        });
        function button(word, source) {
          return '<button class="sm relation-word" data-word="' + h(word)
            + '" title="' + h(source) + '">' + h(word) + '</button>';
        }
        var queryIsBook = (root.words || []).some(function (item) {
          return (item.w || '').trim().toLowerCase() === w && item.conf === 'book' && item.src;
        });
        return '<h4>' + h(rForms(root).join('、')) + '（' + h(root.zh || root.en || '義未標')
          + '；' + h(root.part) + '/' + h(root.no) + '）</h4>'
          + '<div class="meta">詞根來源：' + h(root.rsrc || '未標')
          + (queryIsBook ? '' : '；所查詞為非書本例詞，同根待核') + '</div>'
          + (book.length ? '<div class="meta">書本例詞：' + h(Object.keys(sources).join('；')) + '</div>'
            + '<div class="rowbtns">' + book.map(function (word) {
              return button(word, '書本例詞；詳見來源');
            }).join('') + '</div>' : '')
          + (other.length ? '<div class="meta">其他例詞（同根及來源待核）</div><div class="rowbtns">'
            + other.map(function (item) { return button(item.word, item.source); }).join('') + '</div>' : '');
      }).join('');
  }
  function renderChainBox(w) {
    var box = $('chainOut');
    if (!box) return;
    var path = [];
    var seen = {};
    var cur = w;
    while (cur && !seen[cur] && path.length < 16) {
      seen[cur] = true;
      path.unshift(cur);
      cur = CHAIN_PARENTS[cur] || '';
    }
    var derived = CHAIN_CHILDREN[w] || [];
    var branches = CHAIN_BRANCHES[w] || [];
    if (path.length <= 1 && !derived.length && !branches.length) {
      box.hidden = true;
      box.innerHTML = '';
      return;
    }
    box.hidden = false;
    var isOfficial = CHAINS.source === 'derivation-chains.json';
    var html = '<h3>派生鏈 <span class="chip ' + (isOfficial ? 'ok' : 'warn') + '" style="margin-left:6px;vertical-align:1px">'
      + (isOfficial ? '正式派生鏈' : 'UI 快照參考') + '</span></h3>';
    if (path.length > 1) {
      html += '<div class="chain">' + path.map(function (word, idx) {
        return idx === path.length - 1
          ? '<span class="cur">' + h(word) + '</span>'
          : '<button class="chain-link" data-word="' + h(word) + '">' + h(word) + '</button>';
      }).join(' <span class="chain-sep">&gt;</span> ') + '</div>';
    }
    if (branches.length) {
      html += '<div class="meta" style="margin-top:6px">複合平行分支</div>'
        + '<div class="rowbtns">' + branches.map(function (word) {
          return '<button class="sm relation-word" data-word="' + h(word) + '">' + h(word) + '</button>';
        }).join(' <span class="chain-sep">+</span> ') + '</div>';
    }
    if (derived.length) {
      var shown = derived.slice(0, 40);
      html += '<div class="meta" style="margin-top:8px">由此派生（' + derived.length + '）</div>'
        + '<div class="rowbtns">' + shown.map(function (word) {
          return '<button class="sm relation-word" data-word="' + h(word) + '">' + h(word) + '</button>';
        }).join('') + (derived.length > shown.length ? '<span class="hint">…其餘 ' + (derived.length - shown.length) + ' 個未列出</span>' : '') + '</div>';
    }
    html += '<div class="meta" style="margin-top:8px">'
      + (isOfficial ? '來源：derivation-chains.json（2027-01-01；單一派生 base ＋ 複合詞平行分支 branches）。'
        : '來源：etym-site-ui-export（2026-12-31）；部分屬啟發式對照。') + '</div>';
    box.innerHTML = html;
    Array.prototype.forEach.call(box.querySelectorAll('[data-word]'), function (button) {
      button.onclick = function () { gotoWord(button.dataset.word); };
    });
  }
  function showSplit(w) {
    w = (w || '').trim().toLowerCase();
    if (!w) return;
    if (!window.ETYM_SPLITS && !S.server) {
      $('splitOut').textContent = '載入拆詞庫中…';
      ensureSplitData().then(function () { showSplit(w); });
      return;
    }
    if (!window.ETYM_CHAINS || !window.ETYM_RELATIONS) {
      ensureSplitData().then(function () { renderChainBox(w); });
    }
    renderChainBox(w);
    var rel = RELATIONS[w] || [];
    var box = $('relationOut');
    box.hidden = false;
    box.innerHTML = (rel.length
      ? '<h3>轉查相連詞形</h3><div class="rowbtns">' + rel.map(function (word) {
          return '<button class="sm relation-word" data-word="' + h(word) + '">' + h(word) + '</button>';
        }).join('') + '</div><div class="meta">構詞或表面分析，不一定是歷史直承；來源見上方。</div>'
      : '<span class="hint">本機未收錄詞形關聯，不代表沒有。</span>') + rootExamples(w);
    Array.prototype.forEach.call(box.querySelectorAll('.relation-word'), function (button) {
      button.onclick = function () { gotoWord(button.dataset.word); };
    });
    var txt = splitText(w);
    if (txt != null) { $('splitOut').textContent = txt; return; }
    if (S.server) {
      $('splitOut').textContent = '查詢中…';
      fetch('api/query?w=' + encodeURIComponent(w))
        .then(function (r) { return r.text(); })
        .then(function (t) { $('splitOut').textContent = t; })
        .catch(function (e) { $('splitOut').textContent = '查詢失敗：' + e.message; });
      return;
    }
    $('splitOut').textContent = '「' + w + '」唔在預算拆詞庫（' + Object.keys(SPLITS).length
      + ' 詞）。離線／靜態版只覆蓋預算詞庫；要即時拆任意詞用伺服器版（serve_etym.py）。';
  }
  function gotoWord(w) {
    $('qs').value = w;
    switchTab('split');
    showSplit(w);
  }

  /* ---------- 統計 ---------- */
  function renderStat() {
    var roots = ROOTS.length;
    var noEty = 0, chk = 0, wiki = 0, book = 0, ocrS = 0, nosrc = 0, noZh = 0, hasIpa = 0, totalW = 0;
    ROOTS.forEach(function (r) {
      if (!(r.etymon || '').trim()) noEty++;
      if (/^待核/.test(r.esrc || '')) chk++;
      var rs = r.rsrc || '';
      if (/wiktionary/i.test(rs)) wiki++;
      else if (/OCR/.test(rs)) ocrS++;
      else if (!rs.trim()) nosrc++;
      else book++;
      if (!(r.zh || '').trim()) noZh++;
      (r.words || []).forEach(function (w) { totalW++; if ((w.ipa || '').trim()) hasIpa++; });
    });
    var dNoZh = AFFIX.detail.filter(function (a) { return !(a.zh || '').trim(); }).length;
    var bNoZh = AFFIX.brief.filter(function (a) { return !(a.zh || '').trim(); }).length;

    function card(cls, n, label, act) {
      return '<div class="card ' + cls + '" data-act="' + act + '"><b>' + n + '</b><span>' + label + '</span></div>';
    }
    var em = window.ETYM_EXPORT_META || {};
    var ls = em.liveStats || {};
    var pieAssigned = ROOTS.filter(isPieAssigned).length;
    $('viewStat').innerHTML =
      '<h2 style="margin:4px 0 2px;font-size:18px">現狀</h2>'
      + '<p class="hint" style="margin:2px 0 10px">點卡片＝套用該篩選並跳去對應分頁。數字即場由 data/*.js 數，唔靠進度卡自述。'
      + (em.exported ? '（已同步 export：' + h(em.space || '') + ' · ' + h(em.exported) + '）' : '') + '</p>'
      + '<div class="cards">'
      + card('', roots, '詞根條數', 'all')
      + card('good', roots - noEty, '有祖形形式', 'ety:has')
      + card('hot', noEty, '缺祖形形式', 'ety:none')
      + card('hot', chk, '祖形來源待核', 'ety:chk')
      + '<div class="card good"><b>' + pieAssigned + '</b><span>本站有指定形式的 PIE（保守口徑）</span></div>'
      + (ls.pieAssigned != null ? '<div class="card"><b>' + ls.pieAssigned + '/' + ls.pieUnassigned + '</b><span>export live PIE 已歸/未定</span></div>' : '')
      + card('bad', wiki, '詞根形未對書（Wiktionary）', 'src:wiktionary')
      + card('hot', ocrS, '詞根形只靠書本 OCR 還原', 'src:ocr')
      + card('hot', nosrc, '詞根形無來源', 'src:empty')
      + card('good', book, '詞根形有書本出處', 'src:book')
      + card('hot', noZh, '詞根缺中文義', 'all')
      + '<div class="card"><b>' + totalW + '</b><span>例詞（詞根庫）</span></div>'
      + '<div class="card ' + (hasIpa / Math.max(1, totalW) > 0.7 ? 'good' : 'hot') + '"><b>'
      + (100 * hasIpa / Math.max(1, totalW)).toFixed(1) + '%</b><span>例詞有 IPA（' + hasIpa + '/' + totalW + '）</span></div>'
      + '</div>'
      + '<div class="cards">'
      + '<div class="card"><b>' + (AFFIX.brief.length + AFFIX.detail.length) + '</b><span>詞綴（簡介 '
      + AFFIX.brief.length + ' ＋詳解 ' + AFFIX.detail.length + '）</span></div>'
      + card('hot', dNoZh, '詳解詞綴缺中文義', 'affix:nogh')
      + '<div class="card"><b>' + bNoZh + '</b><span>簡介詞綴缺中文義</span></div>'
      + '<div class="card"><b>' + Object.keys(SPLITS).length + '</b><span>預算拆詞庫詞數</span></div>'
      + '<div class="card"><b>' + Object.keys(WORDS).length + '</b><span>例詞索引</span></div>'
      + '<div class="card good"><b>' + (AFFIX.brief.concat(AFFIX.detail).filter(function (x) { return x.hand; }).length)
      + '</b><span>詞綴義項（人手核，共 ' + (AFFIX.brief.length + AFFIX.detail.length) + '）</span></div>'
      + '<div class="card good"><b>' + SKEYS.length + '</b><span>詞義條目（人手核，含派生）</span></div>'
      + '<div class="card"><b>' + SKEYS.filter(function (k) { return SENSES[k].p; }).length
      + '</b><span>其中派生詞（掛母條目）</span></div>'
      + '</div>';

    Array.prototype.forEach.call($('viewStat').querySelectorAll('.card[data-act]'), function (el) {
      el.onclick = function () {
        var act = el.dataset.act;
        if (act.indexOf('affix:') === 0) {
          S.faGloss = act.split(':')[1]; $('faGloss').value = S.faGloss;
          switchTab('affix'); renderAffix(); return;
        }
        if (act.indexOf('ety:') === 0) { S.fEty = act.split(':')[1]; $('fEty').value = S.fEty; }
        if (act.indexOf('src:') === 0) { S.fSrc = act.split(':')[1]; $('fSrc').value = S.fSrc; }
        switchTab('root'); S.page = 0; renderRoots();
      };
    });
  }

  /* ---------- 詞典層（Wiktionary） ---------- */
  var WIKI = window.ETYM_WIKI || { meta: {}, w: {}, byPie: {} };
  var WKEYS = Object.keys(WIKI.w).sort();
  var LANGNAME = {
    la: '拉丁', 'la-lat': '晚期拉丁', 'la-med': '中世紀拉丁', 'la-vul': '通俗拉丁',
    grc: '古希臘', 'grc-koi': '通用希臘', enm: '中古英語', ang: '古英語',
    fro: '古法語', frm: '中古法語', xno: '盎格魯諾曼', fr: '法語', es: '西語',
    pt: '葡語', it: '意語', de: '德語', nl: '荷蘭語', ca: '加泰語', ro: '羅馬尼亞語',
    oc: '奧克語', ru: '俄語', sa: '梵語', lt: '立陶宛語', lv: '拉脫維亞語',
    'gem-pro': '原始日耳曼', 'itc-pro': '原始意大利', 'ine-pro': 'PIE',
    gmw: '西日耳曼', 'non': '古諾斯', pl: '波蘭語', cs: '捷克語',
    en: '英語', sco: '蘇格蘭語', sq: '阿爾巴尼亞語', hy: '亞美尼亞語', fa: '波斯語',
    sh: '塞爾維亞克羅地亞語', bg: '保加利亞語', uk: '烏克蘭語', el: '希臘語',
    da: '丹麥語', sv: '瑞典語', is: '冰島語', ga: '愛爾蘭語', cy: '威爾斯語'
  };
  var RELNAME = {
    inh: '繼承', bor: '借入', der: '派生', lbor: '學術借詞', cal: '仿譯',
    af: '構詞', compound: '複合', prefix: '前綴', suffix: '後綴',
    surf: '表面分析', root: '詞根'
  };
  function langName(c) { return LANGNAME[c] || c; }
  function esc(x) { return h(x); }

  function wMatch(w) {
    var r = WIKI.w[w];
    var term = String(S.qw || '').toLowerCase();
    if (S.fw === 'pie' && !r.p) return false;
    if (S.fw === 'ety' && !r.e) return false;
    if (S.fw === 'cog' && !r.g) return false;
    if (S.fw === 'diff' && r.x !== 0) return false;
    if (!term) return true;
    var hay = [w, r.p || '', (r.e || []).join(' '), (r.m || []).join(' '),
      (r.c || []).map(function (x) { return x.join(' '); }).join(' ')].join(' ').toLowerCase();
    return term.split(/[ ]+/).every(function (t) { return hay.indexOf(t) >= 0; });
  }

  function renderWiki() {
    var arr = WKEYS.filter(wMatch);
    var total = arr.length, pages = Math.max(1, Math.ceil(total / PAGE));
    if (S.wpage >= pages) S.wpage = 0;
    var slice = arr.slice(S.wpage * PAGE, S.wpage * PAGE + PAGE);
    var tb = $('wrows');
    tb.innerHTML = slice.map(function (w) {
      var r = WIKI.w[w];
      var e = r.e ? langName(r.e[0]) + ' ' + r.e[1] : '';
      var m = r.m ? r.m.join('·') : '';
      var n = r.g ? r.g.reduce(function (a, x) { return a + x.i.length; }, 0) : 0;
      var pie = r.p ? esc(r.p) : '';
      return '<tr data-w="' + esc(w) + '" class="' + (w === S.wselW ? 'sel' : '') + '">'
        + '<td><b>' + esc(w) + '</b></td><td class="mono">' + pie + '</td>'
        + '<td class="mono small">' + esc(e) + '</td>'
        + '<td class="mono small">' + esc(m) + '</td>'
        + '<td class="small">' + (n ? n + ' 形' : '') + '</td></tr>';
    }).join('') || '<tr><td colspan="5" class="hint">冇符合嘅詞</td></tr>';
    Array.prototype.forEach.call(tb.querySelectorAll('tr[data-w]'), function (tr) {
      tr.onclick = function () { S.wselW = tr.dataset.w; renderWiki(); renderWikiDetail(); };
    });
    $('wpager').innerHTML = '共 ' + total + ' 詞 ｜ 第 ' + (S.wpage + 1) + ' / ' + pages + ' 頁 '
      + '<button class="sm" id="wprev">←</button> <button class="sm" id="wnext">→</button>';
    $('wprev').onclick = function () { if (S.wpage > 0) { S.wpage--; renderWiki(); } };
    $('wnext').onclick = function () { if (S.wpage < pages - 1) { S.wpage++; renderWiki(); } };
    $('wHint').textContent = 'PIE ' + WIKI.meta.pie + ' ／ 祖形 ' + WIKI.meta.ety
      + ' ／ 同源 ' + WIKI.meta.cogw + ' ／ 共 ' + WIKI.meta.words + ' 詞';
  }

  function renderWikiDetail() {
    var d = $('wdetail'), w = S.wselW;
    if (!w || !WIKI.w[w]) { d.innerHTML = '<p class="hint">← 左邊揀一個詞</p>'; return; }
    var r = WIKI.w[w], h = [];
    h.push('<h2>' + esc(w) + '</h2>');
    if (r.p) {
      h.push('<div class="card"><div class="k">PIE 詞根</div><div class="v mono big">' + esc(r.p) + '</div>'
        + '<div class="meta">來源：' + (r.s === 'self' ? '條目自報 {{root}}' : '祖形條目 ' + esc((r.v || []).join(' ')))
        + '</div></div>');
    }
    if (r.e) {
      h.push('<div class="card"><div class="k">祖形（最近一層）</div><div class="v mono big">'
        + esc(langName(r.e[0])) + ' ' + esc(r.e[1]) + '</div></div>');
    }
    if (r.c && r.c.length) {
      h.push('<div class="card"><div class="k">詞源鏈</div><div class="v">'
        + r.c.map(function (x) {
          return '<span class="chip">' + esc(RELNAME[x[0]] || x[0]) + ' ' + esc(langName(x[1]))
            + ' <span class="mono">' + esc(x[2]) + '</span></span>';
        }).join(' → ') + '</div></div>');
    }
    if (r.m || r.h || r.y) {
      var parts = ['<div class="card"><div class="k">拆法比對（來源）</div><div class="v">'];
      if (r.o) {
        parts.push('<div class="row"><span class="lbl">① 李平武</span><span class="mono">' + esc(r.o.join(' + ')) + '</span></div>');
      }
      if (r.m) {
        parts.push('<div class="row"><span class="lbl">② Wiktionary</span><span class="mono">' + esc(r.m.join(' + ')) + '</span></div>');
        if (r.q) {
          parts.push('<div class="row"><span class="lbl">↳ 對位</span><span class="mono">' + esc(r.q.join(' + ')) + '</span></div>');
        }
      } else {
        parts.push('<div class="row"><span class="lbl">② Wiktionary</span><span class="meta">未拆（條目無構詞模板）</span></div>');
      }
      if (r.h) {
        parts.push('<div class="row"><span class="lbl">③ 3500 詞表</span><span class="mono">' + esc(r.h[0]) + '</span>'
          + '<span class="meta">' + esc([r.h[1], r.h[2]].filter(Boolean).join('／')) + '</span></div>');
      } else if (r.y) {
        parts.push('<div class="row"><span class="lbl">③ 3500 詞表</span><span class="meta">' + esc(r.y) + '</span></div>');
      }
      if (r.m && r.o) {
        parts.push('<div class="row"><span class="lbl">對書本</span>'
          + (r.x === 1 ? '<span class="ok">✓ 一致</span>'
             : (r.x === 0 ? '<span class="bad">✗ 唔一致</span>' : '<span class="meta">未比對</span>')) + '</div>');
      }
      parts.push('</div></div>');
      h.push(parts.join(''));
    }
    if (r.g) {
      r.g.forEach(function (grp) {
        var byLang = {};
        grp.i.forEach(function (it) { (byLang[it[0]] = byLang[it[0]] || []).push(it); });
        var langs = Object.keys(byLang).sort(function (a, b) {
          var order = ['fr', 'es', 'pt', 'it', 'de', 'nl', 'ca', 'ro', 'oc', 'la', 'grc', 'en'];
          var ia = order.indexOf(a), ib = order.indexOf(b);
          return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
        });
        h.push('<div class="card"><div class="k">同源詞（' + esc(langName(grp.lk)) + ' ' + esc(grp.lf) + '）</div>'
          + (grp.lg ? '<div class="meta">' + esc(grp.lg) + '</div>' : '')
          + '<div class="v">' + langs.map(function (lg) {
            return '<div class="row"><span class="lbl">' + esc(langName(lg)) + '</span>'
              + byLang[lg].map(function (it) {
                return '<span class="mono">' + esc(it[1]) + '</span>'
                  + (it[2] ? '<span class="meta">' + esc(it[2]) + '</span>' : '');
              }).join('、') + '</div>';
          }).join('') + '</div></div>');
      });
    }
    if (r.r) {
      h.push('<p class="meta">來源：en.wiktionary revid ' + esc(r.r)
        + ' ｜ <a href="https://en.wiktionary.org/w/index.php?oldid=' + esc(r.r) + '" target="_blank">開原頁</a></p>');
    }
    d.innerHTML = h.join('');
  }

  /* ---------- 匯出資料 ---------- */
  var LIBRARY = {
    pie: 'PIE 條目、後裔及重定向；來源：en.wiktionary，CC BY-SA，詳情附 revid。',
    forms: '詞根形態及例詞：這是匯出快照，內含的 PIE 欄位未必已套用驗收修正。',
    cognates: '同源詞群：按原始記錄列出祖形、語言及來源；不等於直接派生。',
    old: '古英語詞形、反查、詞群與詞綴；請留意 kind 與來源附註。',
    verbs: 'Wiktionary 變位表；同一詞形可以屬於不同詞或時態。',
    grammar: '匯出包的九語文法規則參考。',
    audit: '詞典逐詞審核記錄；未拆或缺欄不代表詞不存在。'
  };
  var libraryCache = {}, libraryPage = 0, librarySelection = -1, libraryRequest = 0;

  function loadLibrary(kind) {
    if (libraryCache[kind]) return Promise.resolve(libraryCache[kind]);
    var variable = 'ETYM_LIBRARY_' + kind.toUpperCase();
    return new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.src = dataUrl('library-' + kind + '.js');
      script.onload = function () {
        var data = window[variable];
        if (!data || !Array.isArray(data.rows)) {
          reject(new Error('資料格式錯誤'));
          return;
        }
        libraryCache[kind] = data;
        resolve(data);
      };
      script.onerror = function () { script.remove(); reject(new Error('無法載入匯出資料')); };
      document.head.appendChild(script);
    });
  }

  function libraryValue(value, key) {
    if (value == null || value === '') return '<span class="hint">—</span>';
    if (Array.isArray(value)) {
      if (!value.length) return '<span class="hint">—</span>';
      if (value.every(function (v) { return v == null || typeof v !== 'object'; })) {
        return value.map(function (v) { return h(v); }).join('、');
      }
      return value.map(function (v, i) {
        return '<details><summary>' + h((v && (v.form || v.w || v.lang || v.n)) || (i + 1))
          + '</summary>' + libraryValue(v) + '</details>';
      }).join('');
    }
    if (typeof value === 'object') {
      return '<dl>' + Object.keys(value).map(function (k) {
        return '<dt>' + h(k) + '</dt><dd>' + libraryValue(value[k], k) + '</dd>';
      }).join('') + '</dl>';
    }
    if ((key === 'revid' || key === 'desc_revid') && /^\d+$/.test(String(value))) {
      return '<a target="_blank" rel="noopener noreferrer" href="https://en.wiktionary.org/w/index.php?oldid='
        + encodeURIComponent(value) + '">Wiktionary revid ' + h(value) + '</a>';
    }
    return h(value);
  }

  function renderLibrary() {
    var kind = $('libraryKind').value;
    var request = ++libraryRequest;
    var query = $('libraryQuery').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    $('libraryNotice').textContent = LIBRARY[kind];
    $('libraryHint').textContent = '載入中…';
    $('libraryRows').innerHTML = '';
    $('libraryPager').innerHTML = '';
    loadLibrary(kind).then(function (data) {
      if (request !== libraryRequest || $('libraryKind').value !== kind) return;
      if (!data.available) {
        $('libraryHint').textContent = '未提供此匯出資料';
        return;
      }
      var matches = data.rows.map(function (r, index) {
        if (query.length && !r._search) r._search = JSON.stringify(r.data).toLowerCase() + ' ' + r.label.toLowerCase();
        return { row: r, index: index };
      }).filter(function (x) {
        return query.every(function (q) { return x.row._search.indexOf(q) !== -1; });
      });
      var pages = Math.max(1, Math.ceil(matches.length / PAGE));
      libraryPage = Math.min(libraryPage, pages - 1);
      $('libraryHint').textContent = '符合 ' + matches.length + ' / ' + data.rows.length + ' 條';
      $('libraryRows').innerHTML = matches.slice(libraryPage * PAGE, (libraryPage + 1) * PAGE).map(function (x) {
        return '<tr data-library-index="' + x.index + '"' + (librarySelection === x.index ? ' class="sel"' : '')
          + '><td class="mono">' + h(x.row.label) + '</td><td>' + h(x.row.note) + '</td></tr>';
      }).join('') || '<tr><td colspan="2" class="hint">冇符合嘅詞條</td></tr>';
      Array.prototype.forEach.call($('libraryRows').querySelectorAll('tr[data-library-index]'), function (tr) {
        tr.onclick = function () {
          librarySelection = Number(tr.dataset.libraryIndex);
          var row = data.rows[librarySelection];
          $('libraryDetail').innerHTML = '<h2>' + h(row.label) + '</h2><p class="hint">'
            + h(LIBRARY[kind]) + '</p>' + libraryValue(row.data);
          renderLibrary();
        };
      });
      $('libraryPager').innerHTML = '第 ' + (libraryPage + 1) + ' / ' + pages + ' 頁 '
        + '<button class="sm" id="libraryPrev"' + (libraryPage ? '' : ' disabled') + '>←</button> '
        + '<button class="sm" id="libraryNext"' + (libraryPage + 1 < pages ? '' : ' disabled') + '>→</button>';
      $('libraryPrev').onclick = function () { if (libraryPage) { libraryPage--; renderLibrary(); } };
      $('libraryNext').onclick = function () { if (libraryPage + 1 < pages) { libraryPage++; renderLibrary(); } };
    }).catch(function (e) {
      if (request === libraryRequest && $('libraryKind').value === kind) $('libraryHint').textContent = e.message + '；請重新選擇資料類型再試。';
    });
  }

  function gotoLibrary(kind, query) {
    $('libraryKind').value = kind;
    $('libraryQuery').value = query;
    libraryPage = 0;
    librarySelection = -1;
    $('libraryDetail').innerHTML = '<p class="hint">← 揀一個詞條睇詳細資料</p>';
    switchTab('library');
  }

  /* ---------- 同源轉寫 ---------- */
  var TR_LANGS = [['es', '西班牙語'], ['pt', '葡萄牙語'], ['fr', '法語'], ['de', '德語'], ['it', '意大利語'],
    ['en', '英語'], ['la', '拉丁語'], ['grc', '古希臘語'], ['ine-pro', 'PIE'], ['ang', '古英語']];
  var TR_DRIFT = {
    actual: '語義漂移：es actual＝現時，唔係英文 actual',
    eventual: '語義漂移：de eventuell＝可能',
    assist: '語義漂移：es asistir＝出席',
    exit: '語義漂移：es éxito＝成功',
    library: '語義漂移：fr livre＝書'
  };
  var trReady = false, trCidx = null, TR = null;
  function trEnsure() {
    if (trCidx) return;
    TR = window.ETYM_TRANSCRIBE || { clusters: [], accent: {}, function: {}, function_reverse: {}, conj: {}, ang_forward: {}, ang_reverse: {}, ang_function: {}, ang_accent: {} };
    trCidx = new Map();
    (TR.clusters || []).forEach(function (c, i) {
      var forms = c[3] || {};
      Object.keys(forms).forEach(function (l) {
        (forms[l] || []).forEach(function (f) {
          var k = l + '\0' + String(f).toLowerCase();
          if (!trCidx.has(k)) trCidx.set(k, []);
          trCidx.get(k).push(i);
        });
      });
    });
  }
  function trLookup(tok, src, tgt) {
    trEnsure();
    var low = tok.toLowerCase();
    if (src === tgt) return { form: tok, kind: '同語', note: '' };
    var acc = (TR.accent[src] || {})[low] || (src === 'ang' ? TR.ang_accent[low] : null);
    if (acc) {
      if (acc.targets && acc.targets[tgt]) return { form: acc.targets[tgt], kind: '意譯', note: acc.note || '' };
      if (tgt === 'en' && acc.en) return { form: acc.en, kind: acc.kind === 'cognate' ? '同源' : '意譯', note: acc.note || '' };
    }
    var fn = (TR.function[src] || {})[low];
    if (fn && fn[tgt]) return { form: fn[tgt], kind: '意譯', note: '功能詞' };
    if (src === 'en' && TR.function_reverse[low] && TR.function_reverse[low][tgt]) {
      var xr = TR.function_reverse[low][tgt];
      return { form: xr.form, kind: xr.kind === 'cognate' ? '同源' : '意譯', note: xr.note || '' };
    }
    if (src === 'ang' && TR.ang_function[low] && TR.ang_function[low][tgt]) {
      return { form: TR.ang_function[low][tgt], kind: '同源', note: '功能詞' };
    }
    var lemma = low;
    var cj = (TR.conj[src] || {})[low];
    if (cj && cj.length) lemma = String(cj[0]).toLowerCase();
    if (src === 'ang' && tgt === 'en' && TR.ang_forward[low]) return { form: TR.ang_forward[low], kind: '同源', note: '古英語' };
    if (src === 'en' && tgt === 'ang' && TR.ang_reverse[low]) return { form: TR.ang_reverse[low], kind: '同源', note: '古英語祖形' };
    var ids = trCidx.get(src + '\0' + lemma) || trCidx.get(src + '\0' + low) || [];
    for (var j = 0; j < ids.length; j++) {
      var c = TR.clusters[ids[j]];
      if (c[3][tgt] && c[3][tgt].length) {
        return { form: c[3][tgt][0], kind: '同源', note: c[1] ? '共同祖先 [' + c[0] + ', ' + c[1] + '] ' + (c[2] || '') : '同源簇' };
      }
    }
    if (tgt === 'ang' && ids.length) {
      for (var k = 0; k < ids.length; k++) {
        var c2 = TR.clusters[ids[k]];
        var en = (c2[3].en || [])[0];
        if (en && TR.ang_reverse[en.toLowerCase()]) {
          return { form: TR.ang_reverse[en.toLowerCase()], kind: '同源', note: '經英語同源詞對古英語祖形' };
        }
      }
    }
    if (src === 'ang' && TR.ang_forward[low]) {
      var r = trLookup(TR.ang_forward[low], 'en', tgt);
      if (r.kind !== '未收') return r;
    }
    return { form: tok, kind: '未收', note: TR_DRIFT[low] || '' };
  }
  function trRun() {
    var src = $('trSrc').value, tgt = $('trTgt').value, sent = $('trSent').value;
    var outEl = $('trOut');
    if (!sent.trim()) { outEl.innerHTML = ''; return; }
    var toks = sent.match(/[\p{L}\p{M}'’-]+|[^\s\p{L}\p{M}]/gu) || [];
    var rows = [], out = '';
    toks.forEach(function (tok) {
      if (/^[\p{L}]/u.test(tok)) {
        var r = trLookup(tok, src, tgt);
        rows.push([tok, r]);
        out += (out && !/[(\[«]$/.test(out) ? ' ' : '') + r.form;
      } else out += tok;
    });
    var kindChip = function (k) {
      var cls = k === '同源' ? 'ok' : (k === '意譯' ? 'warn' : '');
      return '<span class="chip ' + cls + '">' + h(k) + '</span>';
    };
    outEl.innerHTML = '<div class="tr-result">' + h(out) + '</div>'
      + '<div class="tr-table-wrap"><table class="tr-table"><thead><tr><th>原詞</th><th>轉寫</th><th>類</th><th>依據</th></tr></thead><tbody>'
      + rows.map(function (it) {
        return '<tr><td><b>' + h(it[0]) + '</b></td><td>' + h(it[1].form) + '</td><td>' + kindChip(it[1].kind) + '</td><td class="hint">' + h(it[1].note) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  function initTranscribe() {
    if (trReady) return;
    trReady = true;
    var opts = function (def) {
      return TR_LANGS.map(function (x) {
        return '<option value="' + x[0] + '"' + (x[0] === def ? ' selected' : '') + '>' + x[1] + ' ' + x[0] + '</option>';
      }).join('');
    };
    $('trSrc').innerHTML = opts('fr');
    $('trTgt').innerHTML = opts('en');
    ['trSrc', 'trTgt', 'trSent'].forEach(function (id) { $(id).addEventListener('input', trRun); });
    $('trSwap').onclick = function () {
      var a = $('trSrc').value;
      $('trSrc').value = $('trTgt').value;
      $('trTgt').value = a;
      trRun();
    };
    Array.prototype.forEach.call(document.querySelectorAll('.tr-ex'), function (b) {
      b.onclick = function () {
        $('trSrc').value = b.dataset.src;
        $('trTgt').value = b.dataset.tgt;
        $('trSent').value = b.dataset.s;
        trRun();
      };
    });
    if (!$('trSent').value) $('trSent').value = 'Je connais beaucoup de mots';
    trRun();
  }

  /* ---------- 分頁切換 ---------- */
  function switchTab(t) {
    if (t === 'pie' || t === 'grammar') {
      S.tab = t;
      ['root', 'pie', 'affix', 'wiki', 'y', 'split', 'transcribe', 'grammar', 'library', 'stat'].forEach(function (k) {
        var tb = $('tab' + k.charAt(0).toUpperCase() + k.slice(1));
        if (tb) tb.classList.toggle('on', k === t);
        var vw = $('view' + k.charAt(0).toUpperCase() + k.slice(1));
        if (vw) vw.hidden = (k !== 'library');
        var br = $('bar' + k.charAt(0).toUpperCase() + k.slice(1));
        if (br) br.hidden = (k !== 'library');
      });
      if ($('libraryKind')) $('libraryKind').value = t;
      libraryPage = 0;
      librarySelection = -1;
      $('libraryDetail').innerHTML = '<p class="hint">← 揀一個詞條睇詳細資料</p>';
      renderLibrary();
      return;
    }
    S.tab = t;
    ['root', 'pie', 'affix', 'wiki', 'y', 'split', 'transcribe', 'grammar', 'library', 'stat'].forEach(function (k) {
      var tb = $('tab' + k.charAt(0).toUpperCase() + k.slice(1));
      if (tb) tb.classList.toggle('on', k === t);
      var vw = $('view' + k.charAt(0).toUpperCase() + k.slice(1));
      if (vw) vw.hidden = (k !== t);
      var bar = $('bar' + k.charAt(0).toUpperCase() + k.slice(1));
      if (bar) bar.hidden = (k !== t);
    });
    if (t === 'affix') {
      if (!window.ETYM_AFFIX) {
        $('arows').innerHTML = '<tr><td colspan="4" class="hint" style="padding:14px">載入詞綴資料中…</td></tr>';
        ensureAffix().then(function () { renderAffix(); });
      } else { renderAffix(); }
    }
    if (t === 'wiki') {
      if (!window.ETYM_WIKI) {
        $('wrows').innerHTML = '<tr><td colspan="5" class="hint" style="padding:14px">載入詞典層中…</td></tr>';
        ensureWiki().then(function () { renderWiki(); renderWikiDetail(); });
      } else { renderWiki(); renderWikiDetail(); }
    }
    if (t === 'y') {
      if (!window.ETYM_SENSES) {
        $('yrows').innerHTML = '<tr><td colspan="4" class="hint" style="padding:14px">載入詞義資料中…</td></tr>';
        ensureSenses().then(function () { renderY(); renderYDetail(); });
      } else { renderY(); renderYDetail(); }
    }
    if (t === 'transcribe') {
      if (!window.ETYM_TRANSCRIBE) {
        $('trOut').innerHTML = '<p class="hint">載入同源轉寫資料中（2.3 MB）…</p>';
        ensureTranscribe().then(function () { initTranscribe(); });
      } else { initTranscribe(); }
    }
    if (t === 'stat') {
      if (!window.ETYM_AFFIX || !window.ETYM_SENSES || !window.ETYM_SPLITS) {
        $('viewStat').innerHTML = '<p class="hint" style="padding:16px">載入統計資料中…</p>';
        ensureStatData().then(function () { renderStat(); });
      } else { renderStat(); }
    }
    if (t === 'library') renderLibrary();
    if (t === 'split') {
      ensureSplitData().then(function () {
        $('splitHint').textContent = S.server ? '伺服器版：可即時拆任意詞'
          : '靜態版：只拆預算詞庫（' + Object.keys(SPLITS).length + ' 詞）';
      });
      $('splitOut').scrollIntoView({ block: 'nearest' });
    }
  }

  /* ---------- 詞義 ---------- */
  function senseHay(k) {
    var r = SENSES[k], t = [r.w, r.r, r.c, r.m, r.p || ''].join(' ');
    (r.s || []).forEach(function (g) {
      t += ' ' + (g[1] || '');
      (g[2] || []).forEach(function (it) { t += ' ' + (it.en || '') + ' ' + (it.zh || ''); });
    });
    (r.d || []).forEach(function (d) { t += ' ' + (d.w || ''); });
    return t.toLowerCase();
  }
  function yMatch(k) {
    var r = SENSES[k];
    if (S.fySrc === 'book' && !/^djvu:/.test(r.x || '')) return false;
    if (S.fySrc === 'deriv' && !r.p) return false;
    if (S.fySrc === 'note' && !(r.m || '').trim()) return false;
    if (S.qy) {
      var hay = senseHay(k), toks = S.qy.toLowerCase().split(/\s+/).filter(Boolean);
      for (var i = 0; i < toks.length; i++) if (hay.indexOf(toks[i]) < 0) return false;
    }
    return true;
  }
  function sFirstZh(r) {
    var out = [];
    (r.s || []).forEach(function (g) {
      (g[2] || []).forEach(function (it) { if (it.zh && out.indexOf(it.zh) < 0) out.push(it.zh); });
    });
    return out.slice(0, 3).join('；');
  }
  function senseCount(r) {
    var n = 0;
    (r.s || []).forEach(function (g) { n += (g[2] || []).length; });
    return n;
  }
  function renderY() {
    var arr = SKEYS.filter(yMatch);
    var total = arr.length, pages = Math.max(1, Math.ceil(total / PAGE));
    if (S.ypage >= pages) S.ypage = 0;
    var slice = arr.slice(S.ypage * PAGE, S.ypage * PAGE + PAGE);
    var tb = $('yrows');
    tb.innerHTML = slice.map(function (k) {
      var r = SENSES[k];
      var mark = r.p ? '<span class="chip">派生</span>' : '';
      return '<tr data-k="' + h(k) + '" class="' + (k === S.yselW ? 'sel' : '') + '">'
        + '<td><b>' + h(r.w) + '</b>' + mark + '</td>'
        + '<td class="mono small">' + h((r.r || '').replace(/\//g, '·')) + '</td>'
        + '<td class="small">' + h(sFirstZh(r) || '—') + '</td>'
        + '<td class="mono small">' + h(r.x || '') + (r.o === 'low' ? ' <span class="chip">OCR</span>' : '') + '</td></tr>';
    }).join('') || '<tr><td colspan="4" class="hint">冇符合嘅詞</td></tr>';
    Array.prototype.forEach.call(tb.querySelectorAll('tr[data-k]'), function (tr) {
      tr.onclick = function () { S.yselW = tr.dataset.k; renderY(); renderYDetail(); };
    });
    $('ypager').innerHTML = '共 ' + total + ' 詞 ｜ 第 ' + (S.ypage + 1) + ' / ' + pages + ' 頁 '
      + '<button class="sm" id="yprev">←</button> <button class="sm" id="ynext">→</button>';
    var pv = $('yprev'), nx = $('ynext');
    if (pv) pv.onclick = function () { if (S.ypage > 0) { S.ypage--; renderY(); } };
    if (nx) nx.onclick = function () { if (S.ypage < pages - 1) { S.ypage++; renderY(); } };
    $('yHint').textContent = '人手核 ' + SKEYS.length + ' 詞（詞根庫 ' + ROOTS.length + ' 根）';
  }
  function senseRows(list) {
    var out = [];
    (list || []).forEach(function (g) {
      var mark = g[0] ? h(g[0]) + ' ' : '';
      var pos = g[1] ? '<span class="chip">' + h(g[1]) + '</span> ' : '';
      var items = (g[2] || []).map(function (it) {
        var en = (it.en || '').trim();
        var zh = (it.zh || '').trim();
        return '<li>' + (en ? '<span class="mono">' + h(en) + '</span>' + (zh ? ' — ' : '') : '') + h(zh) + '</li>';
      }).join('');
      out.push('<div class="row"><span class="lbl">' + mark + pos + '</span><ul>' + items + '</ul></div>');
    });
    return out.join('');
  }
  function renderYDetail() {
    var d = $('ydetail'), k = S.yselW;
    if (!k || !SENSES[k]) { d.innerHTML = '<p class="hint">← 左邊揀一個詞</p>'; return; }
    var r = SENSES[k];
    var partName = { 'part3': '第三部分 · 299 根', 'roots100': '第二部分 · 常用 100' }[r.set] || r.set || '';
    var hh = [];
    hh.push('<h2>' + h(r.w) + '</h2>');
    hh.push('<div class="rd">' + (r.r ? '詞根 ' + h(r.r.replace(/\//g, ' · ')) : '')
      + (r.no ? ' ｜ 第 ' + h(r.no) + ' 組' : '') + (partName ? ' ｜ ' + h(partName) : '')
      + ' ｜ 義項 ' + senseCount(r) + ' 條'
      + (r.p ? ' ｜ 派生自 ' + h(r.p) : '') + '</div>');
    hh.push('<div class="chips">'
      + (r.x ? '<span class="chip">' + h(r.x) + '</span>' : '<span class="chip bad">無出處</span>')
      + (r.c ? '<span class="chip mono">' + h(r.c) + '</span>' : '')
      + (r.o === 'low' ? '<span class="chip">OCR 還原</span>' : '')
      + '</div>');
    if (r.l && (r.l.parts || []).length) {
      var lp = r.l.parts.map(function (p) {
        var pos = p.pos ? '<span class="chip">' + h(p.pos) + '</span> ' : '';
        var gl = '';
        if (p.en) gl += '<span class="mono small">' + h(p.en) + '</span>';
        if (p.zh) gl += '（' + h(p.zh) + '）';
        else if (!p.en) gl = '<span class="hint">義未收</span>';
        return '<div class="litrow"><span class="mono lf">' + h(p.f) + '</span> ' + pos
          + '<span class="leq">=</span> ' + gl + '</div>';
      }).join('');
      var out = '';
      if (r.l.en || r.l.zh) {
        out = '<div class="litout">→ ' + (r.l.en ? '<span class="mono">' + h(r.l.en) + '</span>' : '')
          + (r.l.zh ? (r.l.en ? '（' + h(r.l.zh) + '）' : h(r.l.zh)) : '') + '</div>';
      }
      hh.push('<div class="box"><h3>拆詞釋義</h3><div class="lit">' + lp + out + '</div>'
        + '<div class="meta">部件義：書本例詞拆解／人手核詞綴表／詞根庫；字面義＝逐部件合義，唔等於下面嘅詞典釋義。</div></div>');
    }
    hh.push('<div class="box"><h3>義項</h3>' + (senseRows(r.s) || '<p class="hint">—</p>') + '</div>');
    if ((r.d || []).length) {
      hh.push('<div class="box"><h3>派生（' + r.d.length + '）</h3>'
        + r.d.map(function (x) {
          return '<div class="card"><div class="k mono">' + h(x.w) + '</div><div class="v">'
            + (senseRows(x.senses) || '<span class="hint">—</span>') + '</div>'
            + (x.src ? '<div class="meta">' + h(x.src) + '</div>' : '') + '</div>';
        }).join('') + '</div>');
    }
    if ((r.m || '').trim()) hh.push('<div class="box"><h3>附註</h3><div class="v">' + h(r.m) + '</div></div>');
    hh.push('<div class="rowbtns"><button class="sm" id="btnYSplit">查拆解</button></div>');
    d.innerHTML = hh.join('');
    $('btnYSplit').onclick = function () { gotoWord(r.w); };
  }
  function gotoY(w) {
    w = (w || '').trim().toLowerCase();
    if (!w || !SENSES[w]) { toast('詞義庫冇「' + w + '」', true); return; }
    S.qy = w; S.ypage = 0; S.yselW = w;
    if ($('qy')) $('qy').value = w;
    switchTab('y');
  }
  function hasSense(w) { return !!SENSES[(w || '').toLowerCase()]; }

  /* ---------- 初始化 ---------- */
  function init() {
    // 主題
    var qt = new URLSearchParams(location.search).get('theme');
    if (qt === 'light' || qt === 'dark') localStorage.setItem(LS_THEME, qt);
    var th = localStorage.getItem(LS_THEME);
    if (th !== 'dark') document.documentElement.classList.add('light');
    $('btnTheme').onclick = function () {
      var on = document.documentElement.classList.toggle('light');
      localStorage.setItem(LS_THEME, on ? 'light' : 'dark');
      try { parent.postMessage({ type: 'portal:theme', theme: on ? 'light' : 'dark' }, '*'); } catch (e) {}
    };

    $('rows').innerHTML = '<tr><td colspan="4" class="hint" style="padding:14px">載入詞根資料中…</td></tr>';
    ensureCore().then(function () {
      loadEdits();
      paintMode();
      renderRoots();
      return detect();
    }).then(function () {
      makeExport();
      var ls = (window.ETYM_EXPORT_META && window.ETYM_EXPORT_META.liveStats) || {};
      $('splitHint').textContent = S.server ? '伺服器版：可即時拆任意詞'
        : '靜態版：只拆預算詞庫（' + (Object.keys(SPLITS).length || ls.splitsEvidence || '') + ' 詞）';
    }).catch(function (err) {
      $('rows').innerHTML = '<tr><td colspan="4" class="hint" style="padding:14px">載入失敗：' + h(err.message || err) + '</td></tr>';
    });

    Array.prototype.forEach.call(document.querySelectorAll('.tabs button[data-tab]'), function (b) {
      b.onclick = function () { switchTab(b.dataset.tab); };
    });

    $('q').oninput = function () { S.q = this.value.trim(); S.page = 0; renderRoots(); };
    $('fPart').onchange = function () { S.fPart = this.value; S.page = 0; renderRoots(); };
    $('fEty').onchange = function () { S.fEty = this.value; S.page = 0; renderRoots(); };
    $('fSrc').onchange = function () { S.fSrc = this.value; S.page = 0; renderRoots(); };
    $('btnReset').onclick = function () {
      S.q = ''; S.fPart = ''; S.fEty = ''; S.fSrc = ''; S.page = 0;
      $('q').value = ''; $('fPart').value = ''; $('fEty').value = ''; $('fSrc').value = '';
      renderRoots();
    };
    $('qa').oninput = function () { S.qa = this.value.trim(); S.apage = 0; renderAffix(); };
    $('faKind').onchange = function () { S.faKind = this.value; S.apage = 0; renderAffix(); };
    $('faSet').onchange = function () { S.faSet = this.value; S.apage = 0; renderAffix(); };
    $('faGloss').onchange = function () { S.faGloss = this.value; S.apage = 0; renderAffix(); };
    $('btnResetA').onclick = function () {
      S.qa = ''; S.faKind = ''; S.faSet = ''; S.faGloss = ''; S.apage = 0;
      ['qa', 'faKind', 'faSet', 'faGloss'].forEach(function (id) { $(id).value = ''; });
      renderAffix();
    };
    $('qw').oninput = function () { S.qw = this.value.trim(); S.wpage = 0; renderWiki(); };
    $('fw').onchange = function () { S.fw = this.value; S.wpage = 0; renderWiki(); };
    $('btnResetW').onclick = function () {
      S.qw = ''; S.fw = ''; S.wpage = 0; $('qw').value = ''; $('fw').value = ''; renderWiki();
    };
    $('qy').oninput = function () { S.qy = this.value.trim(); S.ypage = 0; renderY(); };
    $('fySrc').onchange = function () { S.fySrc = this.value; S.ypage = 0; renderY(); };
    $('btnResetY').onclick = function () {
      S.qy = ''; S.fySrc = ''; S.ypage = 0;
      $('qy').value = ''; $('fySrc').value = ''; renderY();
    };
    $('btnSplit').onclick = function () { showSplit($('qs').value); };
    $('qs').onkeydown = function (e) { if (e.key === 'Enter') showSplit(this.value); };
    $('libraryKind').onchange = function () {
      libraryPage = 0; librarySelection = -1;
      $('libraryDetail').innerHTML = '<p class="hint">← 揀一個詞條睇詳細資料</p>';
      renderLibrary();
    };
    $('libraryQuery').oninput = function () { libraryPage = 0; renderLibrary(); };

    // 離線：導出待同步改動（伺服器版唔需要）
    makeExport();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.__etym = { S: S, renderRoots: renderRoots, renderAffix: renderAffix, renderY: renderY,
    showSplit: showSplit, switchTab: switchTab, gotoY: gotoY };
})();

/* ---- v60 mobile list->detail navigation ---- */
(function () {
  var mq = window.matchMedia('(max-width:900px)');
  var bar = document.createElement('div');
  bar.id = 'mobBack';
  bar.innerHTML = '<button type="button" aria-label="返回">‹ 返回列表</button>';
  document.body.appendChild(bar);
  function clear() {
    document.body.classList.remove('m-detail');
    Array.prototype.forEach.call(document.querySelectorAll('main.m-detail'), function (m) { m.classList.remove('m-detail'); });
  }
  bar.firstChild.addEventListener('click', function () { clear(); });
  document.addEventListener('click', function (e) {
    if (!mq.matches) return;
    var tr = e.target.closest && e.target.closest('main tbody tr');
    if (!tr) return;
    var m = tr.closest('main');
    if (!m) return;
    m.classList.add('m-detail');
    document.body.classList.add('m-detail');
    window.scrollTo(0, 0);
    var d = m.lastElementChild; if (d) d.scrollTop = 0;
  });
  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('.tabs button[data-tab]')) clear();
  }, true);
  mq.addEventListener && mq.addEventListener('change', clear);
})();
