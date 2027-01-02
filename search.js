/* 英語詞根庫 — 純唯讀公開查詢站（2 分頁：拆詞、轉寫） */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var h = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  /* ---------- CDN + manifest.js 按需載入 ---------- */
  var DATA_BASE = (window.ETYM_DATA_BASE || 'data/').replace(/\/?$/, '/');
  var MANIFEST = window.ETYM_MANIFEST || window.ETYM_DATA_MANIFEST || {};
  var chunkPromises = {};
  function dataUrl(file) {
    var v = MANIFEST[file];
    return DATA_BASE + file + (v ? '?v=' + encodeURIComponent(v) : '');
  }
  function loadChunk(file, globalKey) {
    if (globalKey && window[globalKey]) return Promise.resolve(window[globalKey]);
    if (chunkPromises[file]) return chunkPromises[file];
    chunkPromises[file] = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = dataUrl(file);
      s.async = true;
      s.onload = function () { resolve(globalKey ? window[globalKey] : true); };
      s.onerror = function () { delete chunkPromises[file]; reject(new Error('載入失敗：' + file)); };
      document.head.appendChild(s);
    });
    return chunkPromises[file];
  }

  /* ---------- 資料容器 ---------- */
  var DICT = {};
  var DICT_KEYS = [];
  var DICT_SPLIT_COUNT = 0;
  var RELATIONS = {};
  var CHAINS = {};
  var CHAIN_PARENTS = {};
  var CHAIN_BRANCHES = {};
  var CHAIN_CHILDREN = {};
  var ROOTS = [];
  var ROOT_FORM_SET = {};
  var ROOT_PIE = {};
  var AFFIXES = [];
  var AFFIX_FORM_SET = {};
  var AFFIX_ETY = {};
  var AFFIX_PIE = {};
  var HIST_CHAINS = {};
  var histChainsReady = false;
  var histChainsPromise = null;
  var splitReady = false;
  var splitPromise = null;

  function ensureHistChains() {
    if (histChainsReady) return Promise.resolve(HIST_CHAINS);
    if (histChainsPromise) return histChainsPromise;
    histChainsPromise = loadChunk('etym-chains.js', 'ETYM_HIST_CHAINS')
      .then(function () {
        HIST_CHAINS = window.ETYM_HIST_CHAINS || {};
        histChainsReady = true;
        return HIST_CHAINS;
      })
      .catch(function () {
        HIST_CHAINS = {};
        histChainsReady = true;
        return HIST_CHAINS;
      });
    return histChainsPromise;
  }

  var PIE_LIB = [];
  var PIE_EXACT = {};
  var PIE_NORM = {};
  var pieLibReady = false;
  var pieLibPromise = null;
  var pieLibIsLite = false;
  var PIE_DESCS = null;
  var pieDescsReady = false;
  var pieDescsPromise = null;

  function indexPieRows(rows) {
    PIE_LIB = rows || [];
    PIE_EXACT = {};
    PIE_NORM = {};
    for (var i = 0; i < PIE_LIB.length; i++) {
      var row = PIE_LIB[i];
      if (row && row._idx == null) row._idx = i;
      var lbl = String(row && row.label || '').trim();
      if (!lbl) continue;
      var ll = lbl.toLowerCase();
      if (!PIE_EXACT[ll]) PIE_EXACT[ll] = row;
      var ln = normPie(ll);
      if (ln && !PIE_NORM[ln]) PIE_NORM[ln] = row;
    }
    pieLibReady = true;
    return PIE_LIB;
  }

  function ensurePieLib() {
    if (pieLibReady) return Promise.resolve(PIE_LIB);
    if (pieLibPromise) return pieLibPromise;
    var hasLite = !!MANIFEST['library-pie-lite.js'];
    var loadPromise = hasLite
      ? loadChunk('library-pie-lite.js', 'ETYM_LIBRARY_PIE_LITE').then(function () {
          pieLibIsLite = true;
          return (window.ETYM_LIBRARY_PIE_LITE || {}).rows || [];
        }).catch(function () {
          return loadChunk('library-pie.js', 'ETYM_LIBRARY_PIE').then(function () {
            pieLibIsLite = false;
            return (window.ETYM_LIBRARY_PIE || {}).rows || [];
          });
        })
      : loadChunk('library-pie.js', 'ETYM_LIBRARY_PIE').then(function () {
          pieLibIsLite = false;
          return (window.ETYM_LIBRARY_PIE || {}).rows || [];
        });
    pieLibPromise = loadPromise
      .then(indexPieRows)
      .catch(function () {
        PIE_LIB = [];
        pieLibIsLite = false;
        pieLibReady = true;
        return PIE_LIB;
      });
    return pieLibPromise;
  }

  function ensurePieDescs() {
    if (!pieLibIsLite) return Promise.resolve(null);
    if (pieDescsReady) return Promise.resolve(PIE_DESCS);
    if (pieDescsPromise) return pieDescsPromise;
    pieDescsPromise = loadChunk('library-pie-descs.js', 'ETYM_LIBRARY_PIE_DESCS')
      .then(function () {
        PIE_DESCS = window.ETYM_LIBRARY_PIE_DESCS || {};
        pieDescsReady = true;
        return PIE_DESCS;
      })
      .catch(function () {
        PIE_DESCS = {};
        pieDescsReady = true;
        return PIE_DESCS;
      });
    return pieDescsPromise;
  }

  function schedulePiePreload() {
    if (pieLibReady || pieLibPromise) return;
    if (navigator.connection && navigator.connection.saveData) return;
    var run = function () { ensurePieLib().catch(function () {}); };
    if (window.requestIdleCallback) window.requestIdleCallback(run, { timeout: 2500 });
    else setTimeout(run, 1200);
  }

  function findPieRow(q) {
    var ql = String(q || '').trim().toLowerCase();
    if (!ql) return null;
    if (PIE_EXACT[ql]) return PIE_EXACT[ql];
    if (PIE_EXACT[ql + '-']) return PIE_EXACT[ql + '-'];
    var bare = ql.replace(/-+$/, '');
    if (bare && PIE_EXACT[bare]) return PIE_EXACT[bare];
    var qn = normPie(ql);
    if (qn && PIE_NORM[qn]) return PIE_NORM[qn];
    return null;
  }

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
    Object.keys(CHAIN_CHILDREN).forEach(function (p) { CHAIN_CHILDREN[p].sort(); });
  }

  function ensureSplitData() {
    if (splitReady) return Promise.resolve();
    if (splitPromise) return splitPromise;
    splitPromise = Promise.all([
      loadChunk('dict.js', 'ETYM_DICT'),
      loadChunk('chains.js', 'ETYM_CHAINS').catch(function () { return {}; }),
      loadChunk('relations.js', 'ETYM_RELATIONS').catch(function () { return {}; }),
      loadChunk('roots.js', 'ETYM_ROOTS').catch(function () { return []; }),
      loadChunk('root-pie.js', 'ETYM_ROOT_PIE').catch(function () { return {}; }),
      loadChunk('affix.js', 'ETYM_AFFIX').catch(function () { return {}; })
    ]).then(function () {
      DICT = window.ETYM_DICT || {};
      DICT_KEYS = Object.keys(DICT).sort();
      DICT_SPLIT_COUNT = 0;
      for (var i = 0; i < DICT_KEYS.length; i++) {
        var e = DICT[DICT_KEYS[i]];
        if (e && e.p && e.p.length) DICT_SPLIT_COUNT++;
      }
      RELATIONS = window.ETYM_RELATIONS || {};
      ROOTS = window.ETYM_ROOTS || [];
      ROOT_FORM_SET = {};
      ROOTS.forEach(function (r) {
        rForms(r).concat(r.forms || [], r.aliases || []).forEach(function (f) {
          var fl = String(f || '').trim().toLowerCase();
          if (!fl) return;
          ROOT_FORM_SET[fl] = true;
          var fn = normForm(fl);
          if (fn) ROOT_FORM_SET[fn] = true;
        });
      });
      ROOT_PIE = window.ETYM_ROOT_PIE || {};
      AFFIX_PIE = window.ETYM_AFFIX_PIE || {};
      var affRaw = window.ETYM_AFFIX || {};
      AFFIXES = [];
      (affRaw.detail || []).forEach(function (a) { a._tier = 'detail'; AFFIXES.push(a); });
      (affRaw.brief || []).forEach(function (a) { a._tier = 'brief'; AFFIXES.push(a); });
      AFFIX_FORM_SET = {};
      AFFIXES.forEach(function (a) {
        affixForms(a).forEach(function (f) {
          var fl = String(f || '').trim().toLowerCase();
          if (!fl) return;
          AFFIX_FORM_SET[fl] = true;
          var fn = normForm(fl);
          if (fn) AFFIX_FORM_SET[fn] = true;
        });
      });
      AFFIX_ETY = window.ETYM_AFFIX_ETY || {};
      rebuildChains();
      splitReady = true;
      schedulePiePreload();
    });
    return splitPromise;
  }

  /* ---------- 主題切換 ---------- */
  var LS_THEME = 'etym_web_theme';
  function applyTheme(theme) {
    var root = document.documentElement;
    if (theme === 'dark') {
      root.setAttribute('data-theme', 'dark');
      $('btnTheme').textContent = '☀';
    } else {
      root.removeAttribute('data-theme');
      $('btnTheme').textContent = '☾';
    }
  }
  function initTheme() {
    var saved = '';
    try { saved = localStorage.getItem(LS_THEME) || ''; } catch (e) {}
    applyTheme(saved === 'dark' ? 'dark' : 'light');
    $('btnTheme').onclick = function () {
      var dark = document.documentElement.getAttribute('data-theme') === 'dark';
      var next = dark ? 'light' : 'dark';
      applyTheme(next);
      try { localStorage.setItem(LS_THEME, next); } catch (e) {}
    };
  }

  /* ---------- 推介詞 ---------- */
  var SUGGEST_POOL = [
    'anthropology', 'international', 'photograph', 'biology', 'telephone',
    'democracy', 'psychology', 'astronomy', 'autobiography', 'chronology',
    'microscope', 'transport', 'education', 'predict', 'contradict',
    'incredible', 'spectacular', 'beneficial', 'manufacture', 'symphony',
    'anonymous', 'philosophy', 'television', 'geography', 'architecture'
  ];
  function renderSuggestions() {
    var pool = SUGGEST_POOL.slice();
    for (var i = pool.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
    }
    var picks = pool.slice(0, 6);
    $('suggestChips').innerHTML = picks.map(function (w) {
      return '<button type="button" class="chip" data-word="' + h(w) + '">' + h(w) + '</button>';
    }).join('');
    Array.prototype.forEach.call($('suggestChips').querySelectorAll('[data-word]'), function (b) {
      b.onclick = function () {
        if (currentKind === 'root' || currentKind === 'affix') currentKind = 'etym';
        runSplit(b.dataset.word, true, false, true);
      };
    });
  }

  /* ---------- 拆詞查詢 ---------- */
  var historyStack = [];
  var currentWord = '';
  var currentKind = 'etym';

  function rForms(r) {
    return (r.fd && r.fd.length) ? r.fd : (r.forms && r.forms.length ? r.forms : [r.root || '']).filter(Boolean);
  }
  function normPie(s) {
    var sub = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9', 'ʰ': 'h', 'ʷ': 'w', 'ʸ': 'y' };
    return String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[₀₁₂₃₄₅₆₇₈₉ʰʷʸ]/g, function (c) { return sub[c] || c; })
      .replace(/[*()\-\s]/g, '');
  }
  function normForm(s) {
    return String(s || '').toLowerCase().replace(/[()\-\s]/g, '');
  }
  function searchRoots(q) {
    var ql = (q || '').trim().toLowerCase();
    var qn = normPie(ql);
    var qf = normForm(ql);
    if (!ql) return [];
    var out = [];
    for (var i = 0; i < ROOTS.length; i++) {
      var r = ROOTS[i];
      var score = 0;
      var forms = rForms(r).concat(r.forms || [], r.aliases || []);
      for (var f = 0; f < forms.length; f++) {
        var fl = String(forms[f] || '').trim().toLowerCase();
        var fn = normForm(fl);
        if (!fl) continue;
        if (fl === ql || (qf && fn === qf)) { score = Math.max(score, 100); break; }
        if (fl.indexOf(ql) === 0 || (qf && fn.indexOf(qf) === 0)) score = Math.max(score, 80);
        else if (fl.indexOf(ql) > 0 || (qf && fn.indexOf(qf) > 0)) score = Math.max(score, 60);
      }

      var rp = ROOT_PIE[r.part + ':' + r.no] || {};
      var pies = rp.p || [];
      for (var p = 0; p < pies.length; p++) {
        var pf = String(pies[p].f || '');
        var pn = normPie(pf);
        if (pf.toLowerCase() === ql || (qn && pn === qn)) score = Math.max(score, 75);
        else if (pf.toLowerCase().indexOf(ql) === 0 || (qn && pn.indexOf(qn) === 0)) score = Math.max(score, 70);
        else if (pf.toLowerCase().indexOf(ql) >= 0 || (qn && pn.indexOf(qn) >= 0)) score = Math.max(score, 55);
      }

      if (r.etymon) {
        var et = String(r.etymon).toLowerCase();
        var etn = normPie(et);
        if (et === ql || (qn && etn === qn)) score = Math.max(score, 65);
        else if (et.indexOf(ql) >= 0 || (qn && etn.indexOf(qn) >= 0)) score = Math.max(score, 50);
      }

      var en = String((rp && rp.e) || r.en || '').toLowerCase();
      var zh = String(r.zh || '').toLowerCase();
      if (en && en.indexOf(ql) >= 0) score = Math.max(score, 42);
      if (zh && zh.indexOf(ql) >= 0) score = Math.max(score, 45);

      var ws = r.words || [];
      for (var j = 0; j < ws.length; j++) {
        var wl = String(ws[j].w || '').trim().toLowerCase();
        if (!wl) continue;
        if (wl === ql) { score = Math.max(score, 32); break; }
        if (wl.indexOf(ql) === 0) score = Math.max(score, 24);
        else if (wl.indexOf(ql) > 0) score = Math.max(score, 18);
      }

      if (score > 0) out.push({ root: r, score: score });
    }
    out.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      var pa = String(a.root.part || ''), pb = String(b.root.part || '');
      if (pa !== pb) return pa.localeCompare(pb);
      return (a.root.no || 0) - (b.root.no || 0);
    });
    return out;
  }

  function affixForms(a) {
    var out = [];
    var seen = {};
    function pushForm(s) {
      var t = String(s || '').trim().replace(/\d+$/, '').trim();
      if (!t || /^etc\.?$/i.test(t) || seen[t]) return;
      seen[t] = true;
      out.push(t);
    }
    function add(s) {
      var t = String(s || '').trim();
      if (!t || /^etc\.?$/i.test(t)) return;
      var m = t.match(/^([^()]+)\(([^()]+)\)(.*)$/);
      if (m) {
        var pre = m[1].trim(), inner = m[2].trim(), post = m[3].trim();
        if (/[,，、;；-]/.test(inner)) {
          pushForm(pre + post);
          inner.split(/[,，、;；]+/).forEach(pushForm);
        } else {
          pushForm(pre + inner + post);
          pushForm(pre + post);
        }
        return;
      }
      pushForm(t);
    }
    var raw = String(a.affix || a.head || '');
    var parts = [];
    var cur = '', depth = 0;
    for (var i = 0; i < raw.length; i++) {
      var ch = raw[i];
      if (ch === '(') { depth++; cur += ch; }
      else if (ch === ')') { if (depth > 0) depth--; cur += ch; }
      else if (depth === 0 && /[,，、;；]/.test(ch)) { parts.push(cur); cur = ''; }
      else cur += ch;
    }
    if (cur) parts.push(cur);
    parts.forEach(add);
    (a.aliases || []).forEach(add);
    return out;
  }

  function searchAffixes(q) {
    var ql = (q || '').trim().toLowerCase();
    var qn = normPie(ql);
    var qf = normForm(ql);
    if (!ql) return [];
    var out = [];
    for (var i = 0; i < AFFIXES.length; i++) {
      var a = AFFIXES[i];
      var score = 0;
      var forms = affixForms(a);
      for (var f = 0; f < forms.length; f++) {
        var fl = forms[f].toLowerCase();
        var fn = normForm(fl);
        if (fl === ql) { score = Math.max(score, 100); break; }
        if (qf && fn === qf) { score = Math.max(score, 90); continue; }
        if (fl.indexOf(ql) === 0 || (qf && fn.indexOf(qf) === 0)) score = Math.max(score, 75);
        else if (fl.indexOf(ql) > 0 || (qf && fn.indexOf(qf) > 0)) score = Math.max(score, 55);
      }

      var headKey = String(a.affix || a.head || '').trim().toLowerCase();
      var pies = AFFIX_PIE[headKey] || [];
      for (var p = 0; p < pies.length; p++) {
        var pf = String(pies[p] || '');
        var pn = normPie(pf);
        if (pf.toLowerCase() === ql || (qn && pn === qn)) score = Math.max(score, 75);
        else if (pf.toLowerCase().indexOf(ql) === 0 || (qn && pn.indexOf(qn) === 0)) score = Math.max(score, 70);
        else if (pf.toLowerCase().indexOf(ql) >= 0 || (qn && pn.indexOf(qn) >= 0)) score = Math.max(score, 55);
      }

      var etys = a.ety_senses || [];
      for (var e = 0; e < etys.length; e++) {
        var es = String(etys[e].e || '').toLowerCase();
        if (es && es.indexOf(ql) >= 0) score = Math.max(score, 50);
      }

      var zh = String(a.zh || '').toLowerCase();
      var en = String(a.en || '').toLowerCase();
      if (zh && zh.indexOf(ql) >= 0) score = Math.max(score, 45);
      if (en && en.indexOf(ql) >= 0) score = Math.max(score, 42);

      var exs = a.examples || [];
      for (var j = 0; j < exs.length; j++) {
        var wl = String(exs[j].w || '').trim().toLowerCase();
        if (!wl) continue;
        if (wl === ql) { score = Math.max(score, 32); break; }
        if (wl.indexOf(ql) === 0) score = Math.max(score, 24);
        else if (wl.indexOf(ql) > 0) score = Math.max(score, 18);
      }

      if (score > 0) out.push({ affix: a, score: score });
    }
    out.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      if (a.affix._tier !== b.affix._tier) return a.affix._tier === 'detail' ? -1 : 1;
      return String(a.affix.affix || '').localeCompare(String(b.affix.affix || ''));
    });
    return out;
  }

  /* ---------- 語源語言標籤 + 古希臘語轉寫 ---------- */
  var LANG_LABELS = {
    grc: ['Gk', 'Ancient Greek'], GK: ['Gk', 'Ancient Greek'], Gk: ['Gk', 'Ancient Greek'], gk: ['Gk', 'Ancient Greek'],
    'grc-koi': ['KGk', 'Koine Greek'], 'grc-att': ['AttGk', 'Attic Greek'], gkm: ['MGk', 'Medieval Greek'], 'grk-pro': ['PGk', 'Proto-Greek'],
    la: ['L', 'Latin'], L: ['L', 'Latin'],
    LL: ['LL', 'Late Latin'], 'la-lat': ['LL', 'Late Latin'],
    ML: ['ML', 'Medieval Latin'], 'la-med': ['ML', 'Medieval Latin'],
    NL: ['NL', 'New Latin'], 'la-new': ['NL', 'New Latin'],
    'la-vul': ['VL', 'Vulgar Latin'], 'la-cla': ['CL', 'Classical Latin'], 'la-ecc': ['EL', 'Ecclesiastical Latin'],
    'la-eme': ['EML', 'Early Medieval Latin'], 'la-ren': ['RL', 'Renaissance Latin'],
    'itc-ola': ['OL', 'Old Latin'], 'itc-pro': ['PIt', 'Proto-Italic'],
    ang: ['OE', 'Old English'], OE: ['OE', 'Old English'],
    enm: ['ME', 'Middle English'], ME: ['ME', 'Middle English'], 'en-ear': ['EModE', 'Early Modern English'],
    en: ['E', 'English'], sco: ['Sc', 'Scots'],
    'gem-pro': ['PG', 'Proto-Germanic'], 'gmw-pro': ['PWG', 'Proto-West Germanic'],
    non: ['ON', 'Old Norse'], frk: ['Frk', 'Frankish'], got: ['Got', 'Gothic'],
    de: ['De', 'German'], nl: ['Nl', 'Dutch'], dum: ['MDu', 'Middle Dutch'], odt: ['ODu', 'Old Dutch'], gml: ['MLG', 'Middle Low German'], sv: ['Sv', 'Swedish'], af: ['Af', 'Afrikaans'],
    fr: ['F', 'French'], F: ['F', 'French'],
    fro: ['OF', 'Old French'], OF: ['OF', 'Old French'], frm: ['MF', 'Middle French'], 'fro-nor': ['NF', 'Norman Old French'],
    xno: ['AN', 'Anglo-Norman'], 'xno-law': ['LawF', 'Law French'],
    it: ['I', 'Italian'], 'roa-oit': ['OIt', 'Old Italian'],
    es: ['Esp', 'Spanish'], osp: ['OSp', 'Old Spanish'],
    pt: ['Por', 'Portuguese'], oc: ['Oc', 'Occitan'], pro: ['OOc', 'Old Occitan'], ca: ['Ca', 'Catalan'], 'roa-oca': ['OCa', 'Old Catalan'],
    'ine-pro': ['PIE', 'Proto-Indo-European'],
    'cel-pro': ['PCel', 'Proto-Celtic'], 'cel-gau': ['Gau', 'Gaulish'], cel: ['Cel', 'Celtic'],
    ar: ['Ar', 'Arabic'], arc: ['Arc', 'Aramaic'], sa: ['Skt', 'Sanskrit'], 'sem-pro': ['PSem', 'Proto-Semitic'],
    ett: ['Etr', 'Etruscan'], peo: ['OPers', 'Old Persian'],
    ru: ['Ru', 'Russian'], pl: ['Pl', 'Polish'], uk: ['Uk', 'Ukrainian'],
    ja: ['Ja', 'Japanese'], ko: ['Ko', 'Korean'], zh: ['Zh', 'Chinese'], ms: ['Ms', 'Malay']
  };
  function langInfo(code) {
    if (!code) return null;
    var hit = LANG_LABELS[code] || LANG_LABELS[String(code).toLowerCase()];
    if (hit) return { short: hit[0], full: hit[1] };
    return { short: String(code), full: String(code) };
  }
  function langLabel(code) {
    var info = langInfo(code);
    return info ? info.short : '';
  }
  function langFamily(code) {
    var raw = String(code || '').trim();
    var c = raw.toLowerCase();
    if (!c) return '';
    if (raw === 'NL') return 'ety-lat';
    if (/^(grc|gk|grc-koi|grc-att|gkm|grk-pro|el)$/.test(c)) return 'ety-grc';
    if (/^(la|l|ll|ml|la-lat|la-med|la-new|la-vul|la-cla|la-ecc|la-eme|la-ren|itc-ola|itc-pro)$/.test(c)) return 'ety-lat';
    if (/^(ang|oe|enm|enm-nor|me|en|en-ear|gem|gem-pro|gmw-pro|gmq|non|frk|de|nl|dum|odt|gml|goh|gmh|osx|got|sv|da|no|sco|af)$/.test(c)) return 'ety-ger';
    if (/^(fr|f|fro|fro-nor|of|frm|xno|xno-law|es|osp|it|roa-oit|pt|oc|pro|ca|roa-oca|ro|roa-pro)$/.test(c)) return 'ety-fra';
    if (/^(ine-pro|pie)$/.test(c)) return 'ety-pie';
    return '';
  }

  function grcTranslit(s) {
    if (!s) return '';
    var nfd = String(s).normalize('NFD');
    var tokens = [];
    for (var i = 0; i < nfd.length; i++) {
      var ch = nfd[i];
      var code = ch.charCodeAt(0);
      if (code >= 0x0300 && code <= 0x036f) {
        if (tokens.length) tokens[tokens.length - 1].m += ch;
      } else {
        tokens.push({ b: ch, m: '' });
      }
    }
    var VOWEL = { 'α': 'a', 'ε': 'e', 'η': 'ē', 'ι': 'i', 'ο': 'o', 'υ': 'u', 'ω': 'ō' };
    var CONS = {
      'β': 'b', 'γ': 'g', 'δ': 'd', 'ζ': 'z', 'θ': 'th', 'κ': 'k',
      'λ': 'l', 'μ': 'm', 'ν': 'n', 'ξ': 'x', 'π': 'p', 'ρ': 'r',
      'σ': 's', 'ς': 's', 'τ': 't', 'φ': 'ph', 'χ': 'kh', 'ψ': 'ps'
    };
    var DIPH = { 'αυ': 'au', 'ευ': 'eu', 'ηυ': 'ēu', 'ου': 'ou', 'αι': 'ai', 'ει': 'ei', 'οι': 'oi', 'υι': 'ui' };
    var isUpper = function (c) { return c !== c.toLowerCase(); };
    var cap = function (str, upper) { return upper && str ? str[0].toUpperCase() + str.slice(1) : str; };
    var accentMark = function (m) {
      if (m.indexOf('\u0301') >= 0) return '\u0301';
      if (m.indexOf('\u0300') >= 0) return '\u0300';
      if (m.indexOf('\u0342') >= 0) return '\u0302';
      return '';
    };
    var applyAccent = function (base, m) {
      var ac = accentMark(m);
      return ac ? (base + ac).normalize('NFC') : base;
    };

    var out = '';
    for (var j = 0; j < tokens.length; j++) {
      var t = tokens[j];
      var bl = t.b.toLowerCase();
      var up = isUpper(t.b);
      var rough = t.m.indexOf('\u0314') >= 0;

      if (VOWEL[bl] && j + 1 < tokens.length) {
        var nxt = tokens[j + 1];
        var nl = nxt.b.toLowerCase();
        var pair = bl + nl;
        if (DIPH[pair] && nxt.m.indexOf('\u0308') < 0) {
          var dRough = rough || nxt.m.indexOf('\u0314') >= 0;
          var v1 = applyAccent(VOWEL[bl], t.m);
          var v2 = applyAccent(VOWEL[nl], nxt.m);
          var seg = (dRough ? 'h' : '') + v1 + v2;
          if (nxt.m.indexOf('\u0345') >= 0) seg += 'i';
          out += cap(seg, up);
          j++;
          continue;
        }
      }

      if (VOWEL[bl]) {
        var v = applyAccent(VOWEL[bl], t.m);
        var vs = (rough ? 'h' : '') + v + (t.m.indexOf('\u0345') >= 0 ? 'i' : '');
        out += cap(vs, up);
        continue;
      }

      if (bl === 'γ' && j + 1 < tokens.length) {
        var gnext = tokens[j + 1].b.toLowerCase();
        if (gnext === 'γ' || gnext === 'κ' || gnext === 'ξ' || gnext === 'χ') {
          out += cap('n', up);
          continue;
        }
      }

      if (bl === 'ρ') {
        out += cap(rough ? 'rh' : 'r', up);
        continue;
      }

      if (CONS[bl]) {
        out += cap(CONS[bl], up);
        continue;
      }

      out += t.b;
    }
    return out;
  }

  function formatEtymonHtml(lang, form, tr) {
    var f = (form || '').trim();
    var info = langInfo(lang);
    var ll = info ? info.short : '';
    var tipAttr = info && info.full !== info.short
      ? ' data-tip="' + h(info.full) + '" aria-label="' + h(info.full) + '"'
      : '';
    if (ll && f) {
      f = f.replace(/^(?:GK|Gk|KGk|grc|L|Lat|F|Fr|OE|OF|OFr|ME|NL|ML|LL|PG|PGmc|E|En|I|It|Esp|Es|Por|Pt|De|Nl|AN|PIE)\s+/, '');
    }
    var fam = langFamily(lang);
    var famCls = fam ? (' ' + fam) : '';
    if (!f) {
      return ll ? '<span class="ety-pill ety-lang-only' + famCls + '"><span class="ety-lang"' + tipAttr + '>' + h(ll) + '</span></span>' : '';
    }
    var isGrc = /^(grc|gk|grc-koi|grc-att)$/i.test(String(lang || '').trim());
    var translit = (tr || '').trim();
    if (!translit && isGrc && /[\u0370-\u03ff\u1f00-\u1fff]/.test(f)) {
      translit = grcTranslit(f);
    }
    if (fam === 'ety-pie' && /^\*/.test(f)) {
      return '<button type="button" class="ety-pill ety-pie ety-pie-link" data-jump-pie="' + h(f) + '" title="查看此 PIE 旗下詞根與詞綴">'
        + (ll ? '<span class="ety-lang"' + tipAttr + '>' + h(ll) + '</span>' : '')
        + '<span class="ety-form">' + h(f) + '</span>'
        + (translit && translit !== f ? '<span class="ety-tr">(' + h(translit) + ')</span>' : '')
        + '</button>';
    }
    return '<span class="ety-pill' + famCls + '">'
      + (ll ? '<span class="ety-lang"' + tipAttr + '>' + h(ll) + '</span>' : '')
      + '<span class="ety-form">' + h(f) + '</span>'
      + (translit && translit !== f ? '<span class="ety-tr">(' + h(translit) + ')</span>' : '')
      + '</span>';
  }

  function lookupMorphemeEtymon(form, role, queryWord) {
    var fl = String(form || '').trim().toLowerCase();
    var fn = normForm(fl);
    if (!fl) return null;

    if (role === '詞根' || role === '詞基') {
      var best = null, bestScore = 0;
      for (var i = 0; i < ROOTS.length; i++) {
        var r = ROOTS[i];
        var forms = rForms(r).concat(r.forms || [], r.aliases || []);
        var formHit = false;
        for (var f = 0; f < forms.length; f++) {
          var rf = String(forms[f] || '').trim().toLowerCase();
          if (rf === fl || (fn && normForm(rf) === fn)) { formHit = true; break; }
        }
        if (!formHit) continue;
        var hasWord = queryWord && (r.words || []).some(function (it) {
          return (it.w || '').trim().toLowerCase() === queryWord;
        });
        var sc = hasWord ? 2 : 1;
        if (sc > bestScore) { best = r; bestScore = sc; if (sc === 2) break; }
      }
      if (!best) return null;
      var rp = ROOT_PIE[best.part + ':' + best.no] || {};
      var el = rp.el || best.elang || best.lang || '';
      var et = rp.et || best.etymon || '';
      if (!et) return null;
      return { lang: el, form: et, tr: '' };
    }

    if (role === '前綴' || role === '後綴' || role === '中綴' || /^-|-$/.test(fl)) {
      var tries = [fl];
      var stripped = fl.replace(/[()]/g, '');
      if (stripped !== fl) tries.push(stripped);
      var bare = fl.replace(/^-+|-+$/g, '');
      var isPref = role === '前綴' || (/-$/.test(fl) && !/^-/.test(fl));
      var isSuf = role === '後綴' || (/^-/.test(fl) && !/-$/.test(fl));
      var isInf = role === '中綴' || (/^-.*-$/.test(fl));
      if (bare) {
        if (isPref && !isSuf) {
          tries.push(bare + '-', bare);
        } else if (isSuf && !isPref) {
          tries.push('-' + bare, bare);
        } else if (isInf) {
          tries.push('-' + bare + '-', bare);
        } else {
          tries.push(bare, '-' + bare, bare + '-');
        }
      }
      for (var k = 0; k < tries.length; k++) {
        var hit = AFFIX_ETY[tries[k]];
        if (hit && hit[1]) return { lang: hit[0] || '', form: hit[1], tr: hit[2] || '' };
      }
    }
    return null;
  }

  function renderPieCard(q, pieRow, rootMatches, affixMatches) {
    var d = (pieRow && pieRow.data) || {};
    var head = (pieRow && pieRow.label) || d.form || q;
    var etys = d.etymologies || [];
    var revid = (pieRow && pieRow.revid) || d.revid || 0;
    var glosses = [];
    var seenGloss = {};
    if (pieRow && pieRow.note) {
      String(pieRow.note).split(/[;；]+/).forEach(function (g) {
        g = g.trim();
        if (g && !seenGloss[g]) { seenGloss[g] = true; glosses.push(g); }
      });
    }
    if (!glosses.length && pieRow && pieRow.glosses && pieRow.glosses.length) {
      pieRow.glosses.forEach(function (g) {
        g = String(g || '').trim();
        if (g && !seenGloss[g]) { seenGloss[g] = true; glosses.push(g); }
      });
    }
    if (!glosses.length) {
      etys.forEach(function (et) {
        (et.glosses || []).forEach(function (g) {
          g = String(g || '').trim();
          if (g && !seenGloss[g]) { seenGloss[g] = true; glosses.push(g); }
        });
      });
    }
    if (!glosses.length) {
      var fallbackGloss = [];
      (rootMatches || []).slice(0, 3).forEach(function (m) {
        var rz = String(m.root.zh || m.root.en || '').trim();
        if (rz && !seenGloss[rz]) { seenGloss[rz] = true; fallbackGloss.push(rz); }
      });
      if (fallbackGloss.length) glosses = fallbackGloss;
    }

    var kv = [];
    if (glosses.length) kv.push({ label: '釋義', val: glosses.join('；') });

    var variants = [];
    var totalVariants = 0;
    if (pieRow && pieRow.variants && pieRow.variants.length) {
      variants = pieRow.variants;
      totalVariants = pieRow.vCount || variants.length;
    } else {
      var seenVar = {};
      etys.forEach(function (et) {
        (et.variants || []).forEach(function (v) {
          v = String(v || '').trim();
          if (v && !seenVar[v]) { seenVar[v] = true; variants.push(v); }
        });
      });
      totalVariants = variants.length;
    }
    if (variants.length) {
      var vShown = variants.slice(0, 12);
      var vHtml = '<div class="word-chips">' + vShown.map(function (v) {
        var isPie = /^\*/.test(v);
        return isPie
          ? '<button type="button" class="chip pie pie-link" data-jump-pie="' + h(v) + '">' + h(v) + '</button>'
          : '<span class="chip pie-var">' + h(v) + '</span>';
      }).join('')
        + (totalVariants > vShown.length ? '<span class="meta-note">…共 ' + totalVariants + ' 形</span>' : '')
        + '</div>';
      kv.push({ label: '構擬形', html: vHtml });
    }

    if (revid) {
      kv.push({ label: '來源', val: 'Wiktionary (rev. ' + revid + ')' });
    } else if (!pieLibReady) {
      kv.push({ label: '來源', val: '載入 PIE 資料庫中…' });
    }

    var out = '<article class="result pie-card">'
      + '<div class="root-card-head"><h2>' + h(head) + '</h2>'
      + '<span class="role-pill role-pie">PIE</span>'
      + '<span class="pie-meta">原始印歐語</span>'
      + '</div>';

    if (kv.length) {
      out += '<dl class="kv-list">' + kv.map(function (row) {
        return '<div class="kv-row"><dt>' + h(row.label) + '</dt><dd>' + (row.html ? row.html : h(row.val)) + '</dd></div>';
      }).join('') + '</dl>';
    }

    if (rootMatches && rootMatches.length) {
      out += '<div class="root-card-words"><div class="sub-label">旗下詞根（' + rootMatches.length + '）</div>'
        + '<div class="word-chips">' + rootMatches.map(function (m) {
          var r = m.root;
          var rf = rForms(r).join(', ');
          var gz = String(r.zh || '').trim();
          var target = rForms(r)[0] || rf;
          return '<button type="button" class="chip pie-child pie-child-root" data-jump-root="' + h(target) + '" title="查看詞根「' + h(rf) + '」">'
            + '<b>' + h(rf) + '</b>'
            + (gz ? ' <span class="pie-child-gloss">' + h(gz) + '</span>' : '')
            + '</button>';
        }).join('') + '</div></div>';
    }

    if (affixMatches && affixMatches.length) {
      out += '<div class="root-card-words"><div class="sub-label">旗下詞綴（' + affixMatches.length + '）</div>'
        + '<div class="word-chips">' + affixMatches.map(function (m) {
          var a = m.affix;
          var ah = String(a.affix || a.head || '').trim();
          var gz = String(a.zh || a.en || '').trim();
          if (gz.length > 18) gz = gz.slice(0, 18) + '…';
          return '<button type="button" class="chip pie-child pie-child-affix" data-jump-affix="' + h(ah) + '" title="查看詞綴「' + h(ah) + '」">'
            + '<b>' + h(ah) + '</b>'
            + (gz ? ' <span class="pie-child-gloss">' + h(gz) + '</span>' : '')
            + '</button>';
        }).join('') + '</div></div>';
    }

    var descs = [];
    var totalDescs = 0;
    var descsLoading = false;
    if (pieLibIsLite && pieRow) {
      totalDescs = pieRow.dCount || 0;
      if (totalDescs > 0) {
        if (pieDescsReady) {
          var rawDescs = (PIE_DESCS && PIE_DESCS[String(pieRow._idx)]) || [];
          descs = rawDescs.map(function (it) {
            return { lang: it[0] || '', form: it[1] || '', tr: it[2] || '', gloss: it[3] || '' };
          });
        } else {
          descsLoading = true;
        }
      }
    } else {
      var seenDesc = {};
      etys.forEach(function (et) {
        (et.descendants || []).forEach(function (ds) {
          var lang = String(ds.lang || '').trim();
          var forms = (ds.forms || []).filter(Boolean);
          if (!lang || !forms.length) return;
          var form = String(forms[0]).trim();
          var dk = lang + ':' + form;
          if (seenDesc[dk]) return;
          seenDesc[dk] = true;
          descs.push({ lang: lang, form: form, tr: ds.tr || '', gloss: ds.gloss || '' });
        });
      });
      totalDescs = descs.length;
    }
    if (descsLoading) {
      out += '<div class="root-card-words"><div class="sub-label">後裔詞（Wiktionary，共 ' + totalDescs + ' 條）</div>'
        + '<p class="meta-note">載入後裔詞中…</p></div>';
    } else if (descs.length) {
      var dShown = descs.slice(0, 16);
      out += '<div class="root-card-words"><div class="sub-label">後裔詞（Wiktionary，共 ' + totalDescs + ' 條）</div>'
        + '<div class="pie-desc-list">' + dShown.map(function (ds) {
          return '<span class="pie-desc-item">'
            + formatEtymonHtml(ds.lang, ds.form, ds.tr)
            + (ds.gloss ? ' <span class="pie-child-gloss">' + h(ds.gloss) + '</span>' : '')
            + '</span>';
        }).join('')
        + (totalDescs > dShown.length ? '<span class="meta-note">…共 ' + totalDescs + ' 條</span>' : '')
        + '</div></div>';
    }

    out += '</article>';
    return out;
  }

  function rootSourceBadge(root) {
    var part = String(root.part || '');
    var rsrc = String(root.rsrc || '');
    if (part === 'wikt' || rsrc.indexOf('Wiktionary') === 0) {
      return '<span class="src-pill src-wikt" title="來源：Wiktionary 詞源">Wiktionary</span>';
    }
    if (rsrc.indexOf('站擴充') === 0) {
      return '<span class="src-pill src-ext" title="來源：網站擴充">站擴充</span>';
    }
    return '<span class="src-pill src-book" title="來源：《英語說文》">《英語說文》</span>';
  }

  function findRootByKey(key) {
    if (!key) return null;
    for (var i = 0; i < ROOTS.length; i++) {
      if ((ROOTS[i].part + ':' + ROOTS[i].no) === key) return ROOTS[i];
    }
    return null;
  }

  function findWordsForVariant(variant, root) {
    var v = String(variant || '').trim().toLowerCase().replace(/[()\-]/g, '');
    var found = [];
    var seen = {};
    if (v && DICT) {
      Object.keys(DICT).forEach(function (w) {
        var entry = DICT[w];
        var parts = entry && entry.p;
        if (!Array.isArray(parts)) return;
        for (var i = 0; i < parts.length; i++) {
          var tok = parts[i];
          if (!Array.isArray(tok)) continue;
          var tk = String(tok[0] || '').trim().toLowerCase().replace(/[()\-]/g, '');
          var kind = tok[1];
          if ((kind === 'r' || kind === 'w') && tk === v) {
            if (!seen[w]) { seen[w] = true; found.push(w); }
            break;
          }
        }
      });
    }
    // Also include explicit example words from the root card if single-variant
    var rforms = rForms(root);
    if (rforms.length <= 1 || !found.length) {
      (root.words || []).forEach(function (it) {
        var w = String(it.w || '').trim();
        if (w && !seen[w]) { seen[w] = true; found.push(w); }
      });
    }
    return found.sort();
  }

  function getVariantMeta(root, variant) {
    if (!root || !root.vmeta) return null;
    var vk = String(variant || '').trim().toLowerCase().replace(/[()\-]/g, '');
    return root.vmeta[variant] || root.vmeta[vk] || null;
  }

  function renderRootVariantCard(variant, root) {
    var rk = root.part + ':' + root.no;
    var forms = rForms(root);
    var siblings = forms.filter(function (f) { return f.toLowerCase() !== String(variant).toLowerCase(); });
    var vm = getVariantMeta(root, variant);
    var rp = ROOT_PIE[rk] || {};
    var pieHtml = (rp.p || []).map(function (it) {
      return '<button type="button" class="chip ' + (it.c ? 'pie' : 'pie-u') + ' pie-link" data-jump-pie="' + h(it.f) + '" title="查看此 PIE 旗下詞根與詞綴">'
        + h(it.f) + (it.c ? '' : ' ?') + '</button>';
    }).join('');
    var vEn = (vm && vm.en) || (rp && rp.e) || root.en || '';
    var vZh = (vm && vm.zh) || root.zh || '';
    var glossText = [vEn, vZh].filter(Boolean).join(' · ');
    var el = (vm && vm.lang) || rp.el || root.elang || root.lang || '';
    var et = (vm && vm.etymon) || rp.et || root.etymon || '';
    var etymHtml = formatEtymonHtml(el, et, '');
    var vSrc = (vm && vm.rsrc) || root.rsrc || '';
    var badgeObj = vm && vm.rsrc ? { part: vm.rsrc.indexOf('Wiktionary') === 0 ? 'wikt' : root.part, rsrc: vm.rsrc } : root;
    var kv = [];
    kv.push({
      label: '所屬詞根',
      html: '<button type="button" class="chip" data-root-card="' + h(rk) + '">' + h(forms.join(', ')) + '</button>'
    });
    if (glossText) kv.push({ label: '釋義', val: glossText });
    if (etymHtml) kv.push({ label: '語源', html: etymHtml });
    if (vSrc) kv.push({ label: '來源', val: vSrc });
    if (siblings.length) {
      kv.push({
        label: '同組變體',
        html: siblings.map(function (s) {
          return '<button type="button" class="chip" data-root-variant="' + h(s) + '" data-root-key="' + h(rk) + '">' + h(s) + '</button>';
        }).join(' ')
      });
    }
    if (root.note) kv.push({ label: '備註', val: root.note });

    var matched = findWordsForVariant(variant, root);
    var out = '<article class="result">'
      + '<div class="root-card-head"><h2>' + h(variant) + '</h2>'
      + '<span class="role-pill role-root">詞根變體</span>'
      + rootSourceBadge(badgeObj)
      + pieHtml
      + '</div>';
    if (kv.length) {
      out += '<dl class="kv-list">' + kv.map(function (row) {
        return '<div class="kv-row"><dt>' + h(row.label) + '</dt><dd>' + (row.html ? row.html : h(row.val)) + '</dd></div>';
      }).join('') + '</dl>';
    }
    if (matched.length) {
      out += '<div class="root-card-words"><div class="sub-label">含「' + h(variant) + '」例詞（' + matched.length + '）</div>'
        + '<div class="word-chips">' + matched.slice(0, 48).map(function (word) {
          return '<button type="button" class="chip" data-word="' + h(word) + '" data-jump-etym="1">' + h(word) + '</button>';
        }).join('')
        + (matched.length > 48 ? '<span class="meta-note">…共 ' + matched.length + ' 詞</span>' : '')
        + '</div></div>';
    }
    out += '</article>';
    return out;
  }

  function renderRootCard(root) {
    var rk = root.part + ':' + root.no;
    var rp = ROOT_PIE[rk] || {};
    var pieHtml = (rp.p || []).map(function (it) {
      return '<button type="button" class="chip ' + (it.c ? 'pie' : 'pie-u') + ' pie-link" data-jump-pie="' + h(it.f) + '" title="查看此 PIE 旗下詞根與詞綴">'
        + h(it.f) + (it.c ? '' : ' ?') + '</button>';
    }).join('');
    var rootEn = (rp && rp.e) || root.en || '';
    var glossText = [rootEn, root.zh].filter(Boolean).join(' · ');
    var el = rp.el || root.elang || root.lang || '';
    var et = rp.et || root.etymon || '';
    var etymHtml = formatEtymonHtml(el, et, '');
    var kv = [];
    if (glossText) kv.push({ label: '釋義', val: glossText });
    if (etymHtml) kv.push({ label: '語源', html: etymHtml });
    if (root.rsrc) kv.push({ label: '來源', val: root.rsrc });
    if (root.note) kv.push({ label: '備註', val: root.note });

    var words = (root.words || []).map(function (it) { return (it.w || '').trim(); }).filter(Boolean);
    var uniq = [];
    words.forEach(function (x) { if (uniq.indexOf(x) < 0) uniq.push(x); });

    var forms = rForms(root);
    var headInner = forms.length > 1
      ? forms.map(function (f) {
          var vm = getVariantMeta(root, f);
          var tip = '點擊查看變體「' + f + '」詳細卡' + (vm && vm.rsrc ? '（' + vm.rsrc + '）' : '');
          return '<button type="button" class="variant-link" data-root-variant="' + h(f) + '" data-root-key="' + h(rk) + '" title="' + h(tip) + '">' + h(f) + '</button>';
        }).join('<span class="variant-sep">, </span>')
      : h(forms.join(', '));

    var out = '<article class="result">'
      + '<div class="root-card-head"><h2>' + headInner + '</h2>'
      + '<span class="role-pill role-root">詞根</span>'
      + rootSourceBadge(root)
      + pieHtml
      + '</div>';
    if (kv.length) {
      out += '<dl class="kv-list">' + kv.map(function (row) {
        return '<div class="kv-row"><dt>' + h(row.label) + '</dt><dd>' + (row.html ? row.html : h(row.val)) + '</dd></div>';
      }).join('') + '</dl>';
    }
    if (uniq.length) {
      out += '<div class="root-card-words"><div class="sub-label">同根例詞（' + uniq.length + '）</div>'
        + '<div class="word-chips">' + uniq.slice(0, 36).map(function (word) {
          return '<button type="button" class="chip" data-word="' + h(word) + '" data-jump-etym="1">' + h(word) + '</button>';
        }).join('')
        + (uniq.length > 36 ? '<span class="meta-note">…共 ' + uniq.length + ' 詞</span>' : '')
        + '</div></div>';
    }
    out += '</article>';
    return out;
  }
  function hasMatchingRoot(form) {
    var fl = String(form || '').trim().toLowerCase();
    if (!fl) return false;
    return !!(ROOT_FORM_SET[fl] || ROOT_FORM_SET[normForm(fl)]);
  }

  function hasMatchingAffix(form) {
    var fl = String(form || '').trim().toLowerCase();
    if (!fl) return false;
    return !!(AFFIX_FORM_SET[fl] || AFFIX_FORM_SET[normForm(fl)]);
  }

  function formatAffixHeadHtml(raw) {
    var s = String(raw || '').trim();
    s = s.replace(/([\d-])\(/g, '$1 (').replace(/,(\S)/g, ', $1');
    return h(s).replace(/([A-Za-z-])(\d+)(?=$|\s|\()/g, '$1<sup class="homograph-sup">$2</sup>');
  }

  function renderAffixCard(aff) {
    var isPrefix = aff.kind === 'prefix';
    var isSuffix = aff.kind === 'suffix';
    var roleLabel = isPrefix ? '前綴' : (isSuffix ? '後綴' : '詞綴');
    var roleCls = isPrefix ? 'prefix' : (isSuffix ? 'suffix' : 'infix');
    var headHtml = formatAffixHeadHtml(aff.affix || aff.head || '');
    var glossText = [aff.en, aff.zh].filter(Boolean).join(' · ');

    var etyPills = [];
    var seenEty = {};
    (aff.ety_senses || []).forEach(function (es) {
      var raw = String(es.e || '').trim();
      if (!raw || seenEty[raw]) return;
      seenEty[raw] = true;
      var m = raw.match(/^([a-zA-Z-]+)\s*:\s*(.+)$/);
      var html = m ? formatEtymonHtml(m[1], m[2], '') : formatEtymonHtml(aff.src || '', raw, '');
      if (html) etyPills.push(html);
    });
    if (!etyPills.length && aff.src) {
      var srcCode = String(aff.src).split(/[,，]/)[0].trim();
      var fallbackHtml = formatEtymonHtml(srcCode, '', '');
      if (fallbackHtml) etyPills.push(fallbackHtml);
    }

    var kv = [];
    if (aff.en || aff.zh) {
      var affGloss = renderMorphGlossHtml(aff.en, aff.zh);
      if (affGloss.block) kv.push({ label: '釋義', html: affGloss.html });
      else if (glossText) kv.push({ label: '釋義', val: glossText });
    }
    if (etyPills.length) kv.push({ label: '語源', html: etyPills.join(' ') });
    if (aff.bk) kv.push({ label: '來源', val: aff.bk });
    if (aff.note) kv.push({ label: '備註', val: aff.note });

    var words = (aff.examples || []).map(function (it) { return (it.w || '').trim(); }).filter(Boolean);
    var uniq = [];
    words.forEach(function (x) { if (uniq.indexOf(x) < 0) uniq.push(x); });

    var affHeadKey = String(aff.affix || aff.head || '').trim().toLowerCase();
    var affPieHtml = (AFFIX_PIE[affHeadKey] || []).map(function (pf) {
      return '<button type="button" class="chip pie pie-link" data-jump-pie="' + h(pf) + '" title="查看此 PIE 旗下詞根與詞綴">'
        + h(pf) + '</button>';
    }).join('');

    var out = '<article class="result">'
      + '<div class="root-card-head"><h2>' + headHtml + '</h2>'
      + '<span class="role-pill role-' + roleCls + '">' + h(roleLabel) + '</span>'
      + affPieHtml
      + '</div>';
    if (kv.length) {
      out += '<dl class="kv-list">' + kv.map(function (row) {
        return '<div class="kv-row"><dt>' + h(row.label) + '</dt><dd>' + (row.html ? row.html : h(row.val)) + '</dd></div>';
      }).join('') + '</dl>';
    }
    if (uniq.length) {
      out += '<div class="root-card-words"><div class="sub-label">例詞（' + uniq.length + '）</div>'
        + '<div class="word-chips">' + uniq.slice(0, 36).map(function (word) {
          return '<button type="button" class="chip" data-word="' + h(word) + '" data-jump-etym="1">' + h(word) + '</button>';
        }).join('')
        + (uniq.length > 36 ? '<span class="meta-note">…共 ' + uniq.length + ' 詞</span>' : '')
        + '</div></div>';
    }
    out += '</article>';
    return out;
  }

  function extractWordPos(word) {
    var e = DICT[word] || DICT[String(word || '').toLowerCase()];
    if (!e || !e.z) return '';
    var z = String(e.z);
    var re = /(?:^|[；;]\s*)((?:adj|adv|prep|conj|pron|interj|abbr|num|art|aux|part|det|vt|vi|pl|n|v|a|ad|int|phr)\.)\s*/gi;
    var matches = [];
    var m;
    while ((m = re.exec(z)) !== null) {
      matches.push({ raw: m[1].toLowerCase(), start: m.index, end: re.lastIndex });
    }
    if (!matches.length) return '';
    var list = [];
    for (var i = 0; i < matches.length; i++) {
      var seg = z.slice(matches[i].end, (i + 1 < matches.length) ? matches[i + 1].start : z.length).trim();
      if (/^\([^)]+\)\s*人名/.test(seg) || (/人名/.test(seg) && !/[；;]/.test(seg) && seg.indexOf('人名') < 20)) continue;
      var p = matches[i].raw;
      if (p === 'a.') p = 'adj.';
      else if (p === 'ad.') p = 'adv.';
      else if (p === 'vt.' || p === 'vi.') p = 'v.';
      else if (p === 'int.') p = 'interj.';
      if (list.indexOf(p) < 0) list.push(p);
    }
    if (list.length > 1) {
      list = list.filter(function (p) { return p !== 'abbr.'; });
    }
    return list.slice(0, 2).join('/');
  }

  function renderChainCard(w) {
    var path = [], seen = {}, cur = w;
    while (cur && !seen[cur] && path.length < 16) {
      seen[cur] = true;
      path.unshift(cur);
      cur = CHAIN_PARENTS[cur] || '';
    }
    var derived = CHAIN_CHILDREN[w] || [];
    var branches = CHAIN_BRANCHES[w] || [];
    if (path.length <= 1 && !derived.length && !branches.length) return '';

    var MAX_DEPTH = 3;
    var MAX_VISIBLE_PER_NODE = 12;
    var budget = { left: 42 };
    var visited = {};
    path.forEach(function (x) { visited[x] = true; });

    function posBadge(word) {
      var p = extractWordPos(word);
      return p ? '<span class="dtree-pos">' + h(p) + '</span>' : '';
    }

    function renderSubtree(node, depth) {
      var kids = (CHAIN_CHILDREN[node] || []).filter(function (c) { return !visited[c]; });
      if (!kids.length || depth >= MAX_DEPTH) return '';
      var nonLeaves = [], leaves = [];
      kids.forEach(function (c) {
        if ((CHAIN_CHILDREN[c] || []).length) nonLeaves.push(c);
        else leaves.push(c);
      });
      var ordered = nonLeaves.concat(leaves);
      var cap = Math.min(MAX_VISIBLE_PER_NODE, Math.max(4, budget.left));
      var visible = ordered.slice(0, cap);
      var hiddenKids = ordered.slice(cap);

      function shortTreeGloss(word) {
        var e = DICT[word];
        if (!e || !e.z) return '';
        var s = String(e.z).replace(/^(?:n\.|v\.|vt\.|vi\.|adj\.|adv\.|a\.|prep\.|conj\.|pron\.|interj\.|abbr\.)\s*/i, '');
        s = s.split(/[；;。\n]/)[0].trim();
        if (s.length > 20) s = s.slice(0, 19) + '…';
        return s;
      }

      function renderItem(c) {
        visited[c] = true;
        budget.left--;
        var subHtml = renderSubtree(c, depth + 1);
        var moreCount = (depth + 1 >= MAX_DEPTH) ? (CHAIN_CHILDREN[c] || []).length : 0;
        var g = shortTreeGloss(c);
        return '<li class="dtree-item">'
          + '<span class="dtree-node">'
          + '<button type="button" class="dtree-btn" data-word="' + h(c) + '" data-jump-etym="1">' + h(c) + '</button>'
          + posBadge(c)
          + (moreCount ? '<span class="dtree-subcnt">+' + moreCount + '</span>' : '')
          + (g ? '<span class="dtree-gloss">' + h(g) + '</span>' : '')
          + '</span>'
          + subHtml
          + '</li>';
      }

      var itemsHtml = visible.map(renderItem).join('');
      if (hiddenKids.length) {
        var extraItems = hiddenKids.map(function (c) {
          visited[c] = true;
          var moreCount = (CHAIN_CHILDREN[c] || []).length;
          var g = shortTreeGloss(c);
          return '<li class="dtree-item dtree-extra-item" hidden>'
            + '<span class="dtree-node">'
            + '<button type="button" class="dtree-btn" data-word="' + h(c) + '" data-jump-etym="1">' + h(c) + '</button>'
            + posBadge(c)
            + (moreCount ? '<span class="dtree-subcnt">+' + moreCount + '</span>' : '')
            + (g ? '<span class="dtree-gloss">' + h(g) + '</span>' : '')
            + '</span>'
            + '</li>';
        }).join('');
        itemsHtml += extraItems
          + '<li class="dtree-item dtree-more-row">'
          + '<button type="button" class="dtree-toggle" data-more-count="' + hiddenKids.length + '">展開其餘 ' + hiddenKids.length + ' 個</button>'
          + '</li>';
      }
      return '<ul class="dtree-list">' + itemsHtml + '</ul>';
    }

    var wSubHtml = renderSubtree(w, 0);
    var treeInner = '<li class="dtree-item dtree-item-cur">'
      + '<span class="dtree-node">'
      + '<span class="dtree-cur">' + h(w) + '</span>'
      + posBadge(w)
      + '</span>'
      + wSubHtml
      + '</li>';
    for (var i = path.length - 2; i >= 0; i--) {
      treeInner = '<li class="dtree-item dtree-item-anc">'
        + '<span class="dtree-node">'
        + '<button type="button" class="dtree-btn dtree-anc" data-word="' + h(path[i]) + '" data-jump-etym="1">' + h(path[i]) + '</button>'
        + posBadge(path[i])
        + '</span>'
        + '<ul class="dtree-list">' + treeInner + '</ul>'
        + '</li>';
    }

    var isOfficial = CHAINS.source === 'derivation-chains.json';
    var out = '<article class="result"><h3 class="card-title">派生鏈'
      + '<span class="chip ' + (isOfficial ? 'ok' : 'warn') + '">'
      + (isOfficial ? '正式派生鏈' : '參考派生鏈') + '</span></h3>'
      + '<div class="dtree"><ul class="dtree-root">' + treeInner + '</ul></div>';
    if (branches.length) {
      out += '<div class="sub-label">複合平行分支</div><div class="word-chips">'
        + branches.map(function (word) {
          var p = extractWordPos(word);
          return '<button type="button" class="chip" data-word="' + h(word) + '" data-jump-etym="1">' + h(word)
            + (p ? '<span class="chip-pos">' + h(p) + '</span>' : '')
            + '</button>';
        }).join('') + '</div>';
    }
    out += '</article>';
    return out;
  }

  function renderRelatedCard(w) {
    var rel = RELATIONS[w] || [];
    var groups = ROOTS.filter(function (root) {
      return (root.words || []).some(function (item) {
        return (item.w || '').trim().toLowerCase() === w;
      });
    });
    if (!rel.length && !groups.length) return '';

    var out = '<article class="result">';
    if (rel.length) {
      out += '<h3 class="card-title">相連詞形</h3><div class="word-chips">'
        + rel.map(function (word) {
          return '<button type="button" class="chip" data-word="' + h(word) + '">' + h(word) + '</button>';
        }).join('') + '</div>';
    }
    if (groups.length) {
      out += '<h3 class="card-title" style="' + (rel.length ? 'margin-top:16px' : '') + '">所屬詞根與同根例詞</h3>';
      out += groups.map(function (root) {
        var rkey = root.part + ':' + root.no;
        var rp = ROOT_PIE[rkey] || {};
        var pieHtml = (rp.p || []).map(function (it) {
          return '<button type="button" class="chip ' + (it.c ? 'pie' : 'pie-u') + ' pie-link" data-jump-pie="' + h(it.f) + '" title="查看此 PIE 旗下詞根與詞綴">'
            + h(it.f) + (it.c ? '' : ' ?') + '</button>';
        }).join('');
        var rootEn = (rp && rp.e) || root.en || '';
        var words = (root.words || []).map(function (it) { return (it.w || '').trim(); }).filter(Boolean);
        var uniq = [];
        words.forEach(function (x) { if (uniq.indexOf(x) < 0) uniq.push(x); });
        return '<div class="root-group"><div class="root-head"><b>' + h(rForms(root).join(', ')) + '</b>'
          + pieHtml
          + '<span class="root-gloss">' + h([rootEn, root.zh].filter(Boolean).join(' · ')) + '</span></div>'
          + '<div class="word-chips">' + uniq.slice(0, 36).map(function (word) {
            return '<button type="button" class="chip" data-word="' + h(word) + '">' + h(word) + '</button>';
          }).join('')
          + (uniq.length > 36 ? '<span class="meta-note">…共 ' + uniq.length + ' 詞</span>' : '')
          + '</div></div>';
      }).join('');
    }
    out += '</article>';
    return out;
  }

  function findCandidates(q) {
    var prefSplit = [], prefOther = [], subSplit = [], subOther = [];
    for (var i = 0; i < DICT_KEYS.length; i++) {
      var k = DICT_KEYS[i];
      var pos = k.indexOf(q);
      if (pos < 0) continue;
      var hasSplit = !!(DICT[k] && DICT[k].p && DICT[k].p.length);
      if (pos === 0) {
        if (hasSplit) { if (prefSplit.length < 24) prefSplit.push(k); }
        else { if (prefOther.length < 24) prefOther.push(k); }
      } else {
        if (hasSplit) { if (subSplit.length < 18) subSplit.push(k); }
        else { if (subOther.length < 18) subOther.push(k); }
      }
    }
    return prefSplit.concat(prefOther, subSplit, subOther).slice(0, 24);
  }

  function bindWordButtons(container) {
    Array.prototype.forEach.call(container.querySelectorAll('[data-word]'), function (btn) {
      btn.onclick = function () {
        runSplit(btn.dataset.word, true, false, true, btn.dataset.jumpEtym ? 'etym' : null);
      };
    });
    Array.prototype.forEach.call(container.querySelectorAll('[data-jump-root]'), function (btn) {
      btn.onclick = function () {
        runSplit(btn.dataset.jumpRoot, true, false, true, 'root');
      };
    });
    Array.prototype.forEach.call(container.querySelectorAll('[data-jump-affix]'), function (btn) {
      btn.onclick = function () {
        runSplit(btn.dataset.jumpAffix, true, false, true, 'affix');
      };
    });
    Array.prototype.forEach.call(container.querySelectorAll('[data-jump-pie]'), function (btn) {
      btn.onclick = function () {
        runSplit(btn.dataset.jumpPie, true, false, true, 'all');
      };
    });
    Array.prototype.forEach.call(container.querySelectorAll('[data-root-variant]'), function (btn) {
      btn.onclick = function () {
        var r = findRootByKey(btn.dataset.rootKey);
        if (!r) return;
        var v = btn.dataset.rootVariant;
        $('status').textContent = '詞根變體「' + v + '」（' + rForms(r).join(', ') + '）';
        $('results').innerHTML = renderRootVariantCard(v, r);
        bindWordButtons($('results'));
      };
    });
    Array.prototype.forEach.call(container.querySelectorAll('[data-root-card]'), function (btn) {
      btn.onclick = function () {
        var r = findRootByKey(btn.dataset.rootCard);
        if (!r) return;
        $('status').textContent = '詞根「' + rForms(r).join(', ') + '」';
        $('results').innerHTML = renderRootCard(r);
        bindWordButtons($('results'));
      };
    });
    Array.prototype.forEach.call(container.querySelectorAll('.dtree-toggle'), function (btn) {
      btn.onclick = function () {
        var ul = btn.closest('ul');
        if (!ul) return;
        var expanded = btn.dataset.expanded === '1';
        Array.prototype.forEach.call(ul.querySelectorAll(':scope > .dtree-extra-item'), function (li) {
          li.hidden = expanded;
        });
        btn.dataset.expanded = expanded ? '0' : '1';
        btn.textContent = expanded ? ('展開其餘 ' + btn.dataset.moreCount + ' 個') : '收起';
      };
    });
  }

  function syncUrl(tab, w, kind, push) {
    try {
      var url = new URL(location.href);
      if (tab === 'trans' || tab === 'guide') {
        url.searchParams.set('tab', tab);
        url.searchParams.delete('w');
        url.searchParams.delete('kind');
      } else {
        url.searchParams.delete('tab');
        if (w) url.searchParams.set('w', w);
        else url.searchParams.delete('w');
        if (w && kind && kind !== 'etym') url.searchParams.set('kind', kind);
        else url.searchParams.delete('kind');
      }
      var next = url.toString();
      var state = { tab: tab, w: w || '', kind: kind || 'etym' };
      if (push && next !== location.href) history.pushState(state, '', next);
      else history.replaceState(state, '', next);
    } catch (e) {}
  }

  function updateKindTabs(etymCount, rootCount, affixCount) {
    var labels = {
      etym: '詞源' + (etymCount ? ' <span class="kind-cnt">' + etymCount + '</span>' : ''),
      root: '詞根' + (rootCount ? ' <span class="kind-cnt">' + rootCount + '</span>' : ''),
      affix: '詞綴' + (affixCount ? ' <span class="kind-cnt">' + affixCount + '</span>' : ''),
      all: '全部'
    };
    Array.prototype.forEach.call(document.querySelectorAll('.kind-tab'), function (btn) {
      var k = btn.dataset.kind;
      btn.classList.toggle('on', k === currentKind);
      btn.setAttribute('aria-pressed', String(k === currentKind));
      if (labels[k]) btn.innerHTML = labels[k];
    });
  }

  var KIND_META = {
    r: { label: '詞根', cls: 'root' },
    p: { label: '前綴', cls: 'prefix' },
    s: { label: '後綴', cls: 'suffix' },
    i: { label: '中綴', cls: 'infix' },
    w: { label: '詞基', cls: 'root' }
  };

  function morphJumpAttr(form, kc) {
    if (kc === 'r' && hasMatchingRoot(form)) {
      return ' data-jump-root="' + h(form) + '" title="查看詞根「' + h(form) + '」"';
    }
    if ((kc === 'p' || kc === 's') && hasMatchingAffix(form)) {
      return ' data-jump-affix="' + h(form) + '" title="查看詞綴「' + h(form) + '」"';
    }
    if (kc === 'w' && DICT[String(form || '').trim().toLowerCase()]) {
      return ' data-word="' + h(String(form).trim().toLowerCase()) + '" data-jump-etym="1" title="查看詞源「' + h(form) + '」"';
    }
    return '';
  }

  function renderGlossHtml(z) {
    if (!z) return '';
    var re = /(?:^|[；;]\s*)((?:adj|adv|prep|conj|pron|interj|abbr|num|art|aux|part|det|vt|vi|pl|n|v|a)\.)\s*/gi;
    var matches = [];
    var m;
    while ((m = re.exec(z)) !== null) {
      matches.push({ pos: m[1].toLowerCase(), start: m.index, end: re.lastIndex });
    }
    if (!matches.length) return h(z);
    var rows = [];
    if (matches[0].start > 0) {
      var lead = z.slice(0, matches[0].start).replace(/[；;\s]+$/, '').trim();
      if (lead) rows.push({ pos: '', text: lead });
    }
    for (var i = 0; i < matches.length; i++) {
      var s = matches[i].end;
      var e = (i + 1 < matches.length) ? matches[i + 1].start : z.length;
      var txt = z.slice(s, e).replace(/^[；;\s]+|[；;\s]+$/g, '');
      if (txt) rows.push({ pos: matches[i].pos, text: txt });
    }
    if (!rows.length) return h(z);
    return '<div class="sense-lines">' + rows.map(function (r) {
      return '<div class="sense-line">'
        + (r.pos ? '<span class="pos-tag">' + h(r.pos) + '</span>' : '')
        + '<span class="sense-text">' + h(r.text) + '</span>'
        + '</div>';
    }).join('') + '</div>';
  }

  function cleanTildeSpacing(s) {
    return String(s || '')
      .replace(/([～~])\s+([a-zA-Z])/g, '$1$2')
      .replace(/([a-zA-Z])([～~])/g, '$1 $2')
      .replace(/[;；]\s*$/, '')
      .trim();
  }

  function splitRomanLines(s) {
    var txt = cleanTildeSpacing(s);
    if (!txt) return [];
    if (!/[ⅠⅡⅢⅣ]/.test(txt)) return [{ num: '', text: txt }];
    var re = /([ⅠⅡⅢⅣ])\s*/g;
    var matches = [], m;
    while ((m = re.exec(txt)) !== null) {
      matches.push({ num: m[1], start: m.index, end: re.lastIndex });
    }
    var out = [];
    if (matches[0].start > 0) {
      var lead = txt.slice(0, matches[0].start).replace(/[;；\s]+$/, '').trim();
      if (lead) out.push({ num: '', text: lead });
    }
    for (var i = 0; i < matches.length; i++) {
      var sIdx = matches[i].end;
      var eIdx = (i + 1 < matches.length) ? matches[i + 1].start : txt.length;
      var seg = txt.slice(sIdx, eIdx).replace(/^[;；\s]+|[;；\s]+$/g, '').trim();
      if (seg) out.push({ num: matches[i].num, text: seg });
    }
    return out;
  }

  function renderMorphGlossHtml(en, zh) {
    var e = cleanTildeSpacing(en);
    var z = cleanTildeSpacing(zh);
    if (!e && !z) return { html: '', block: false };
    var hasRoman = /[ⅠⅡⅢⅣ]/.test(e) || /[ⅠⅡⅢⅣ]/.test(z);
    var isLong = !!(e && z && (e.length + z.length > 65));
    if (!hasRoman && !isLong) {
      var inline = (e && z) ? (e + ' (' + z + ')') : (e || z);
      return { html: '<span class="morph-gloss">' + h(inline) + '</span>', block: false };
    }
    var enLines = e ? splitRomanLines(e) : [];
    var zhLines = z ? splitRomanLines(z) : [];
    var zhByNum = {};
    var zhHasNums = false;
    zhLines.forEach(function (it) {
      if (it.num) {
        zhByNum[it.num] = it.text;
        zhHasNums = true;
      }
    });
    var enHasNums = enLines.some(function (it) { return !!it.num; });

    var lines = [];
    if (enHasNums && zhHasNums) {
      var usedNums = {};
      enLines.forEach(function (it) {
        var pairedZh = (it.num && zhByNum[it.num]) ? zhByNum[it.num] : '';
        if (it.num && pairedZh) usedNums[it.num] = true;
        lines.push('<div class="morph-gloss-line">'
          + (it.num ? '<span class="roman-tag">' + h(it.num) + '</span>' : '')
          + '<span>' + h(it.text)
          + (pairedZh ? ' <span class="morph-gloss-zh">(' + h(pairedZh) + ')</span>' : '')
          + '</span></div>');
      });
      zhLines.forEach(function (it) {
        if (it.num && usedNums[it.num]) return;
        lines.push('<div class="morph-gloss-line morph-gloss-zh">'
          + (it.num ? '<span class="roman-tag">' + h(it.num) + '</span>' : '')
          + '<span>' + h(it.text) + '</span></div>');
      });
    } else {
      enLines.forEach(function (it) {
        lines.push('<div class="morph-gloss-line">'
          + (it.num ? '<span class="roman-tag">' + h(it.num) + '</span>' : '')
          + '<span>' + h(it.text) + '</span></div>');
      });
      zhLines.forEach(function (it) {
        lines.push('<div class="morph-gloss-line morph-gloss-zh">'
          + (it.num ? '<span class="roman-tag">' + h(it.num) + '</span>' : '')
          + '<span>' + h(it.text) + '</span></div>');
      });
    }
    return { html: '<div class="morph-gloss-block">' + lines.join('') + '</div>', block: true };
  }

  function renderHistChainHtml(w, rec) {
    if (!rec || !rec.s || !rec.s.length) return '';
    var stepsHtml = rec.s.map(function (st) {
      var lang = st[0] || '';
      var form = st[1] || '';
      var tr = st[2] || '';
      var gloss = st[3] || '';
      var op = st[4] || '←';
      var pill = formatEtymonHtml(lang, form, tr);
      if (!pill) return '';
      var opCls = op === '+' ? 'echain-op echain-plus' : (op === '/' ? 'echain-op echain-alt' : 'echain-arrow');
      return '<span class="echain-step">'
        + '<span class="echain-atom">'
        + '<span class="' + opCls + '" aria-hidden="true">' + h(op) + '</span>'
        + pill
        + '</span>'
        + (gloss ? '<span class="echain-gloss">(' + h(gloss) + ')</span>' : '')
        + '</span>';
    }).filter(Boolean).join('');
    if (!stepsHtml) return '';
    var revTip = rec.r ? ' title="Wiktionary rev. ' + h(rec.r) + '"' : '';
    return '<div class="echain">'
      + '<span class="echain-head">' + h(w) + '</span>'
      + stepsHtml
      + '<span class="echain-src"' + revTip + '>Wiktionary</span>'
      + '</div>';
  }

  function renderSplitBody(w, entry) {
    var parts = entry.p || [];
    var out = '';

    if (parts.length) {
      out += '<div class="morph-bar"><div class="morph-formula">'
        + parts.map(function (tup) {
          var form = tup[0] || '';
          var kc = tup[1] || 'w';
          var km = KIND_META[kc] || KIND_META.w;
          var jump = morphJumpAttr(form, kc);
          return jump
            ? '<button type="button" class="morph-pill morph-' + km.cls + ' morph-link"' + jump + '>' + h(form) + '</button>'
            : '<span class="morph-pill morph-' + km.cls + '">' + h(form) + '</span>';
        }).join('<span class="morph-plus">+</span>')
        + '</div>'
        + (entry.s ? '<span class="morph-src">' + h(entry.s) + '</span>' : '')
        + '</div>';

      out += '<div class="morph-list">' + parts.map(function (tup) {
        var form = tup[0] || '';
        var kc = tup[1] || 'w';
        var km = KIND_META[kc] || KIND_META.w;
        var en = tup[2] || '';
        var zh = (tup[3] || '').replace(/連接字母[（(]中綴[）)]/g, '（連接字母）').replace(/[（(]中綴[）)]/g, '').trim();
        var lang = tup[4] || '';
        var partEty = tup[5] || '';
        var etyHtml = '';
        if (partEty) {
          etyHtml = formatEtymonHtml(lang, partEty, '');
        } else if (lang) {
          etyHtml = formatEtymonHtml(lang, '', '');
        }
        var gloss = renderMorphGlossHtml(en, zh);
        var jump = morphJumpAttr(form, kc);
        var codeEl = jump
          ? '<button type="button" class="morph-code morph-link"' + jump + '>' + h(form) + '</button>'
          : '<span class="morph-code">' + h(form) + '</span>';
        return '<div class="morph-row">'
          + codeEl
          + '<span class="role-pill role-' + km.cls + '">' + h(km.label) + '</span>'
          + '<div class="morph-detail">'
          + etyHtml
          + (gloss.html ? (gloss.block ? gloss.html : ('<span class="morph-eq">=</span>' + gloss.html)) : '')
          + '</div>'
          + '</div>';
      }).join('') + '</div>';
    }

    var kvRows = [];
    if (entry.l) kvRows.push({ label: '字面義', val: entry.l });
    if (entry.z) kvRows.push({ label: '詞義', html: renderGlossHtml(entry.z) });
    var histHtml = renderHistChainHtml(w, HIST_CHAINS[w]);
    if (histHtml) kvRows.push({ label: '詞源鏈', html: histHtml });
    if (entry.n) kvRows.push({ label: '附註', val: entry.n });
    if (kvRows.length) {
      out += '<dl class="kv-list">' + kvRows.map(function (r) {
        return '<div class="kv-row"><dt>' + h(r.label) + '</dt><dd>' + (r.html ? r.html : h(r.val)) + '</dd></div>';
      }).join('') + '</dl>';
    }

    if (!out) {
      out = '<div class="split-note">詞典已收錄，暫無詞素拆解。</div>';
    }
    return out;
  }

  function buildEtymCards(w) {
    var entry = DICT[w];
    var cards = [];
    if (entry) {
      cards.push(
        '<article class="result">'
        + '<div class="heading"><h2>' + h(w) + '</h2>'
        + (entry.i ? '<span class="ipa">' + h(entry.i) + '</span>' : '')
        + '</div>'
        + renderSplitBody(w, entry)
        + '</article>'
      );
      var chainHtml = renderChainCard(w);
      if (chainHtml) cards.push(chainHtml);
      var relHtml = renderRelatedCard(w);
      if (relHtml) cards.push(relHtml);
      return { exact: true, cands: [], cards: cards };
    }
    var cands = findCandidates(w);
    if (cands.length) {
      cards.push(
        '<article class="result"><h3 class="card-title">相近詞形</h3><div class="word-chips">'
        + cands.map(function (c) {
          return '<button type="button" class="chip" data-word="' + h(c) + '" data-jump-etym="1">' + h(c) + '</button>';
        }).join('') + '</div></article>'
      );
    }
    var chainFallback = renderChainCard(w);
    if (chainFallback) cards.push(chainFallback);
    var relFallback = renderRelatedCard(w);
    if (relFallback) cards.push(relFallback);
    return { exact: false, cands: cands, cards: cards };
  }

  function idleSummaryText() {
    return '已收錄 ' + DICT_KEYS.length.toLocaleString() + ' 個英文詞（含 '
      + DICT_SPLIT_COUNT.toLocaleString() + ' 詞拆解）、'
      + ROOTS.length.toLocaleString() + ' 條詞根、'
      + AFFIXES.length.toLocaleString() + ' 條詞綴；輸入詞語、詞根、詞綴或 PIE 開始查詢。';
  }

  function runSplit(raw, pushHistory, autoKind, pushUrl, nextKind) {
    var w = (raw || '').trim().toLowerCase();
    $('query').value = w;
    if (!w) {
      currentWord = '';
      $('resultBar').hidden = true;
      $('results').innerHTML = '';
      $('idleStatus').hidden = false;
      $('idleStatus').textContent = splitReady ? idleSummaryText() : '載入詞典資料中…';
      syncUrl('split', '', currentKind, !!pushUrl);
      return;
    }
    if (pushHistory && currentWord && (currentWord !== w || (nextKind && nextKind !== currentKind))) {
      historyStack.push({ word: currentWord, kind: currentKind });
    }
    if (nextKind) currentKind = nextKind;
    currentWord = w;

    $('idleStatus').hidden = true;
    $('resultBar').hidden = false;
    $('btnBack').hidden = historyStack.length === 0;

    if (!splitReady) {
      $('status').textContent = '載入拆詞庫中…';
      $('results').innerHTML = '';
      syncUrl('split', w, currentKind, false);
      ensureSplitData().then(function () { runSplit(w, false, autoKind, !!pushUrl); }).catch(function (err) {
        $('status').textContent = err.message || '載入失敗';
      });
      return;
    }

    if (!histChainsReady && DICT[w] && (currentKind === 'etym' || currentKind === 'all')) {
      ensureHistChains().then(function () {
        if (currentWord === w) runSplit(w, false, autoKind, !!pushUrl);
      });
      return;
    }

    var isPieQuery = /^\*/.test(w);
    if (isPieQuery && !pieLibReady) {
      ensurePieLib().then(function () {
        if (currentWord === w) runSplit(w, false, autoKind, false);
      });
    }

    var etymRes = buildEtymCards(w);
    var rootMatches = searchRoots(w);
    var affixMatches = searchAffixes(w);
    var pieRow = isPieQuery ? findPieRow(w) : null;
    if (isPieQuery && pieLibReady && pieLibIsLite && pieRow && pieRow.dCount && !pieDescsReady) {
      ensurePieDescs().then(function () {
        if (currentWord === w) runSplit(w, false, autoKind, false);
      });
    }

    if (autoKind && currentKind === 'etym' && !etymRes.exact) {
      var looksAffixLike = (/^-|-$/.test(w)) && affixMatches.length > 0;
      var looksRootLike = (/[\u4e00-\u9fff]/.test(w) || (rootMatches.length > 0 && rootMatches[0].score >= 70));
      if (isPieQuery) currentKind = 'all';
      else if (looksAffixLike) currentKind = 'affix';
      else if (looksRootLike && rootMatches.length > 0) currentKind = 'root';
      else if (affixMatches.length > 0 && affixMatches[0].score >= 90) currentKind = 'affix';
    }

    var etymCount = etymRes.exact ? 1 : etymRes.cands.length;
    updateKindTabs(etymCount, rootMatches.length, affixMatches.length);
    syncUrl('split', w, currentKind, !!pushUrl);

    var cards = [];
    if (currentKind === 'etym') {
      if (etymRes.exact) {
        $('status').textContent = '「' + w + '」詞源拆解';
        cards = etymRes.cards;
      } else if (isPieQuery) {
        $('status').textContent = 'PIE 祖形「' + w + '」';
        cards = [renderPieCard(w, pieRow, rootMatches, affixMatches)];
      } else if (etymRes.cands.length) {
        $('status').textContent = '詞源未直接收錄「' + w + '」，搵到 ' + etymRes.cands.length + ' 個相近詞形：';
        cards = etymRes.cards;
      } else {
        var hints = [];
        if (rootMatches.length) hints.push('「詞根」' + rootMatches.length + ' 條');
        if (affixMatches.length) hints.push('「詞綴」' + affixMatches.length + ' 條');
        $('status').textContent = '詞源未收錄「' + w + '」'
          + (hints.length ? '（可切換 ' + hints.join(' / ') + ' 查看）。' : '。');
        cards = etymRes.cards;
      }
    } else if (currentKind === 'root') {
      if (rootMatches.length) {
        var shown = rootMatches.slice(0, 30);
        $('status').textContent = '「' + w + '」搵到 ' + rootMatches.length + ' 條詞根'
          + (rootMatches.length > shown.length ? '（顯示前 ' + shown.length + ' 條）' : '');
        cards = shown.map(function (m) { return renderRootCard(m.root); });
        if (rootMatches.length > shown.length) {
          cards.push('<p class="meta-note">已顯示前 ' + shown.length + ' 條詞根（共 ' + rootMatches.length + ' 條符合）。</p>');
        }
      } else {
        $('status').textContent = '詞根庫未搵到同「' + w + '」相符嘅詞根。';
      }
    } else if (currentKind === 'affix') {
      if (affixMatches.length) {
        var shownAff = affixMatches.slice(0, 30);
        $('status').textContent = '「' + w + '」搵到 ' + affixMatches.length + ' 條詞綴'
          + (affixMatches.length > shownAff.length ? '（顯示前 ' + shownAff.length + ' 條）' : '');
        cards = shownAff.map(function (m) { return renderAffixCard(m.affix); });
        if (affixMatches.length > shownAff.length) {
          cards.push('<p class="meta-note">已顯示前 ' + shownAff.length + ' 條詞綴（共 ' + affixMatches.length + ' 條符合）。</p>');
        }
      } else {
        $('status').textContent = '詞綴庫未搵到同「' + w + '」相符嘅詞綴。';
      }
    } else {
      var parts = [];
      if (isPieQuery) parts.push('PIE 1 條');
      if (etymRes.exact) parts.push('詞源 1 條');
      else if (etymRes.cands.length) parts.push('相近詞形 ' + etymRes.cands.length + ' 個');
      if (rootMatches.length) parts.push('詞根 ' + rootMatches.length + ' 條');
      if (affixMatches.length) parts.push('詞綴 ' + affixMatches.length + ' 條');
      $('status').textContent = parts.length
        ? '「' + w + '」共搵到：' + parts.join(' · ')
        : '詞庫未搵到「' + w + '」。';
      cards = [];
      if (isPieQuery) {
        cards.push(renderPieCard(w, pieRow, rootMatches, affixMatches));
      }
      cards = cards.concat(etymRes.cards);
      var showDividers = cards.length > 0 || (rootMatches.length > 0 && affixMatches.length > 0);
      if (rootMatches.length) {
        if (showDividers) cards.push('<div class="section-divider">詞根結果（' + rootMatches.length + '）</div>');
        var shownAll = rootMatches.slice(0, 30);
        cards = cards.concat(shownAll.map(function (m) { return renderRootCard(m.root); }));
        if (rootMatches.length > shownAll.length) {
          cards.push('<p class="meta-note">已顯示前 ' + shownAll.length + ' 條詞根（共 ' + rootMatches.length + ' 條符合）。</p>');
        }
      }
      if (affixMatches.length) {
        if (showDividers) cards.push('<div class="section-divider">詞綴結果（' + affixMatches.length + '）</div>');
        var shownAffAll = affixMatches.slice(0, 30);
        cards = cards.concat(shownAffAll.map(function (m) { return renderAffixCard(m.affix); }));
        if (affixMatches.length > shownAffAll.length) {
          cards.push('<p class="meta-note">已顯示前 ' + shownAffAll.length + ' 條詞綴（共 ' + affixMatches.length + ' 條符合）。</p>');
        }
      }
    }

    $('results').innerHTML = cards.join('');
    bindWordButtons($('results'));
  }

  /* ---------- 同源轉寫（按需載入 transcribe.js） ---------- */
  var TR_LANGS = [
    ['es', '西班牙語'], ['pt', '葡萄牙語'], ['fr', '法語'], ['de', '德語'], ['it', '意大利語'],
    ['en', '英語'], ['la', '拉丁語'], ['grc', '古希臘語'], ['ine-pro', 'PIE'], ['ang', '古英語']
  ];
  var TR_DRIFT = {
    actual: '語義漂移：es actual＝現時，唔係英文 actual',
    eventual: '語義漂移：de eventuell＝可能',
    assist: '語義漂移：es asistir＝出席',
    exit: '語義漂移：es éxito＝成功',
    library: '語義漂移：fr livre＝書'
  };
  var trReady = false, trCidx = null, TR = null;

  function trEnsureIndex() {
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
    trEnsureIndex();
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
    if (!window.ETYM_TRANSCRIBE) return;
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
        return '<tr><td><b>' + h(it[0]) + '</b></td><td>' + h(it[1].form) + '</td><td>' + kindChip(it[1].kind) + '</td><td class="tr-note">' + h(it[1].note) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  function initTranscribeControls() {
    if (trReady) return;
    trReady = true;
    var opts = function (def) {
      return TR_LANGS.map(function (x) {
        return '<option value="' + x[0] + '"' + (x[0] === def ? ' selected' : '') + '>' + x[1] + ' (' + x[0] + ')</option>';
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
    $('btnTrClear').onclick = function () {
      $('trSent').value = '';
      $('trOut').innerHTML = '';
      $('trSent').focus();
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
  }

  /* ---------- 分頁切換 ---------- */
  function switchTab(tab, pushUrl) {
    var active = (tab === 'trans' || tab === 'guide') ? tab : 'split';
    var tabs = [
      { key: 'split', btn: 'tabSplit', view: 'viewSplit' },
      { key: 'trans', btn: 'tabTrans', view: 'viewTrans' },
      { key: 'guide', btn: 'tabGuide', view: 'viewGuide' }
    ];
    tabs.forEach(function (t) {
      var on = t.key === active;
      var btnEl = $(t.btn);
      var viewEl = $(t.view);
      if (btnEl) {
        btnEl.classList.toggle('on', on);
        btnEl.setAttribute('aria-selected', String(on));
      }
      if (viewEl) viewEl.hidden = !on;
    });
    syncUrl(active, active === 'split' ? currentWord : '', currentKind, !!pushUrl);
    if (active === 'trans') {
      initTranscribeControls();
      if (!window.ETYM_TRANSCRIBE) {
        $('trStatus').textContent = '載入同源轉寫資料中（2.3 MB）…';
        loadChunk('transcribe.js', 'ETYM_TRANSCRIBE').then(function () {
          $('trStatus').textContent = '真同源同「意譯」分開標；重音 exact 先行（esta≠está）。';
          trRun();
        }).catch(function (err) {
          $('trStatus').textContent = err.message || '載入轉寫資料失敗';
        });
      } else {
        trRun();
      }
    }
  }

  function applyUrlState() {
    var params = new URLSearchParams(location.search);
    var tab = params.get('tab');
    var word = (params.get('w') || '').trim();
    var kind = params.get('kind');
    var hasExplicitKind = kind === 'etym' || kind === 'root' || kind === 'affix' || kind === 'all';
    currentKind = hasExplicitKind ? kind : 'etym';

    if (tab === 'trans' || tab === 'guide') {
      switchTab(tab, false);
      ensureSplitData().catch(function () {});
    } else {
      switchTab('split', false);
      ensureSplitData().then(function () {
        if (word) runSplit(word, false, !hasExplicitKind, false);
        else runSplit('', false, false, false);
      }).catch(function (err) {
        $('idleStatus').textContent = err.message || '載入詞典資料失敗';
      });
    }
  }

  /* ---------- 啟動 ---------- */
  function init() {
    initTheme();
    renderSuggestions();

    $('tabSplit').onclick = function () { switchTab('split', true); };
    $('tabTrans').onclick = function () { switchTab('trans', true); };
    if ($('tabGuide')) $('tabGuide').onclick = function () { switchTab('guide', true); };
    Array.prototype.forEach.call(document.querySelectorAll('.guide-q'), function (btn) {
      btn.onclick = function () {
        var q = (btn.dataset.guideQ || '').trim();
        var kind = (btn.dataset.guideKind || '').trim();
        if (!q) return;
        switchTab('split', false);
        ensureSplitData().then(function () {
          runSplit(q, true, !kind, true, kind || undefined);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        });
      };
    });
    $('brandLink').onclick = function (e) {
      e.preventDefault();
      historyStack = [];
      currentKind = 'etym';
      switchTab('split', false);
      runSplit('', false, false, true);
    };
    $('btnShuffle').onclick = renderSuggestions;
    $('btnBack').onclick = function () {
      if (!historyStack.length) return;
      var prev = historyStack.pop();
      currentKind = prev.kind || 'etym';
      runSplit(prev.word, false, false, true);
    };
    $('searchForm').onsubmit = function (e) {
      e.preventDefault();
      runSplit($('query').value, true, true, true);
    };
    Array.prototype.forEach.call(document.querySelectorAll('.kind-tab'), function (btn) {
      btn.onclick = function () {
        var k = btn.dataset.kind;
        if (!k || k === currentKind) return;
        currentKind = k;
        if (currentWord) runSplit(currentWord, false, false, true);
      };
    });
    window.addEventListener('popstate', applyUrlState);

    applyUrlState();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
