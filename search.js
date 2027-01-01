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
  var SPLITS = {};
  var SPLIT_KEYS = [];
  var RELATIONS = {};
  var CHAINS = {};
  var CHAIN_PARENTS = {};
  var CHAIN_BRANCHES = {};
  var CHAIN_CHILDREN = {};
  var ROOTS = [];
  var ROOT_PIE = {};
  var AFFIX_ETY = {};
  var WORDS = {};
  var splitReady = false;
  var splitPromise = null;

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
      loadChunk('splits.js', 'ETYM_SPLITS'),
      loadChunk('chains.js', 'ETYM_CHAINS').catch(function () { return {}; }),
      loadChunk('relations.js', 'ETYM_RELATIONS').catch(function () { return {}; }),
      loadChunk('roots.js', 'ETYM_ROOTS').catch(function () { return []; }),
      loadChunk('root-pie.js', 'ETYM_ROOT_PIE').catch(function () { return {}; }),
      loadChunk('words.js', 'ETYM_WORDS').catch(function () { return {}; })
    ]).then(function () {
      SPLITS = window.ETYM_SPLITS || {};
      SPLIT_KEYS = Object.keys(SPLITS).sort();
      RELATIONS = window.ETYM_RELATIONS || {};
      ROOTS = window.ETYM_ROOTS || [];
      ROOT_PIE = window.ETYM_ROOT_PIE || {};
      AFFIX_ETY = window.ETYM_AFFIX_ETY || {};
      WORDS = window.ETYM_WORDS || {};
      rebuildChains();
      splitReady = true;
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
        if (currentKind === 'root') currentKind = 'etym';
        runSplit(b.dataset.word, true, false);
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

  /* ---------- 語源語言標籤 + 古希臘語轉寫 ---------- */
  var LANG_LABELS = {
    grc: 'Ancient Gk', GK: 'Ancient Gk', Gk: 'Ancient Gk', gk: 'Ancient Gk',
    la: 'Latin', L: 'Latin',
    ang: 'Old Eng', OE: 'Old Eng',
    fr: 'French', F: 'French',
    fro: 'Old Fr', OF: 'Old Fr',
    enm: 'Mid Eng', ME: 'Mid Eng',
    'gem-pro': 'Proto-Gmc',
    'ine-pro': 'PIE',
    de: 'German', it: 'Italian', es: 'Spanish', nl: 'Dutch',
    'grc-koi': 'Koine Gk',
    LL: 'Late Latin', ML: 'Med Latin', NL: 'New Latin',
    en: 'English', xno: 'Anglo-Norman'
  };
  function langLabel(code) {
    if (!code) return '';
    return LANG_LABELS[code] || LANG_LABELS[String(code).toLowerCase()] || String(code);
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
    var ll = langLabel(lang);
    if (!f) {
      return ll ? '<span class="ety-pill ety-lang-only"><span class="ety-lang">' + h(ll) + '</span></span>' : '';
    }
    var isGrc = /^(grc|gk|grc-koi)$/i.test(String(lang || '').trim());
    var translit = (tr || '').trim();
    if (!translit && isGrc && /[\u0370-\u03ff\u1f00-\u1fff]/.test(f)) {
      translit = grcTranslit(f);
    }
    return '<span class="ety-pill">'
      + (ll ? '<span class="ety-lang">' + h(ll) + '</span>' : '')
      + '<span class="ety-form">' + h(f) + '</span>'
      + (translit && translit !== f ? '<span class="ety-tr">' + h(translit) + '</span>' : '')
      + '</span>';
  }

  function formatGloss(gloss) {
    var g = (gloss || '').trim();
    if (!g) return '';
    var m = g.match(/^([A-Za-z0-9][^一-\u9fff]*?)\s+([\u4e00-\u9fff].*)$/);
    if (m) return m[1].trim() + ' (' + m[2].trim() + ')';
    return g;
  }

  function lookupMorphemeEtymon(form, role, queryWord) {
    var fl = String(form || '').trim().toLowerCase();
    var fn = normForm(fl);
    if (!fl) return null;

    if (role === '詞根') {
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
      if (role === '前綴' && !/-$/.test(fl)) tries.push(fl + '-');
      if (role === '後綴' && !/^-/.test(fl)) tries.push('-' + fl);
      var bare = fl.replace(/^-+|-+$/g, '');
      if (bare) tries.push(bare, '-' + bare, bare + '-');
      for (var k = 0; k < tries.length; k++) {
        var hit = AFFIX_ETY[tries[k]];
        if (hit && hit[1]) return { lang: hit[0] || '', form: hit[1], tr: hit[2] || '' };
      }
    }
    return null;
  }

  function renderRootCard(root) {
    var rp = ROOT_PIE[root.part + ':' + root.no] || {};
    var pieHtml = (rp.p || []).map(function (it) {
      return '<span class="chip ' + (it.c ? 'pie' : 'pie-u') + '">'
        + h(it.f) + (it.c ? '' : ' ?') + '</span>';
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

    var out = '<article class="result">'
      + '<div class="root-card-head"><h2>' + h(rForms(root).join(', ')) + '</h2>'
      + '<span class="role-pill role-root">詞根</span>'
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
  function findWordMeta(w) {
    var meta = { ipa: '', zh: '' };
    if (WORDS[w]) {
      if (WORDS[w].ipa) meta.ipa = WORDS[w].ipa;
      if (WORDS[w].zh) meta.zh = WORDS[w].zh;
    }
    if (!meta.ipa || !meta.zh) {
      for (var i = 0; i < ROOTS.length; i++) {
        var ws = ROOTS[i].words || [];
        for (var j = 0; j < ws.length; j++) {
          if ((ws[j].w || '').trim().toLowerCase() === w) {
            if (!meta.ipa && ws[j].ipa) meta.ipa = ws[j].ipa;
            if (!meta.zh && ws[j].zh) meta.zh = ws[j].zh;
            break;
          }
        }
        if (meta.ipa && meta.zh) break;
      }
    }
    return meta;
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

    var isOfficial = CHAINS.source === 'derivation-chains.json';
    var out = '<article class="result"><h3 class="card-title">派生鏈'
      + '<span class="chip ' + (isOfficial ? 'ok' : 'warn') + '">'
      + (isOfficial ? '正式派生鏈' : '參考派生鏈') + '</span></h3>';
    if (path.length > 1) {
      out += '<div class="chain">' + path.map(function (word, idx) {
        return idx === path.length - 1
          ? '<span class="chain-cur">' + h(word) + '</span>'
          : '<button type="button" class="chain-link" data-word="' + h(word) + '">' + h(word) + '</button>';
      }).join('<span class="chain-sep">›</span>') + '</div>';
    }
    if (branches.length) {
      out += '<div class="sub-label">複合平行分支</div><div class="word-chips">'
        + branches.map(function (word) {
          return '<button type="button" class="chip" data-word="' + h(word) + '">' + h(word) + '</button>';
        }).join('') + '</div>';
    }
    if (derived.length) {
      var shown = derived.slice(0, 40);
      out += '<div class="sub-label">由此派生（' + derived.length + '）</div><div class="word-chips">'
        + shown.map(function (word) {
          return '<button type="button" class="chip" data-word="' + h(word) + '">' + h(word) + '</button>';
        }).join('')
        + (derived.length > shown.length ? '<span class="meta-note">…其餘 ' + (derived.length - shown.length) + ' 個</span>' : '')
        + '</div>';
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
          return '<span class="chip ' + (it.c ? 'pie' : 'pie-u') + '">'
            + h(it.f) + (it.c ? '' : ' ?') + '</span>';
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
    var pref = [], sub = [];
    for (var i = 0; i < SPLIT_KEYS.length; i++) {
      var k = SPLIT_KEYS[i];
      if (k.indexOf(q) === 0) {
        pref.push(k);
        if (pref.length >= 24) break;
      } else if (sub.length < 18 && k.indexOf(q) > 0) {
        sub.push(k);
      }
    }
    return pref.concat(sub).slice(0, 24);
  }

  function bindWordButtons(container) {
    Array.prototype.forEach.call(container.querySelectorAll('[data-word]'), function (btn) {
      btn.onclick = function () {
        if (btn.dataset.jumpEtym) currentKind = 'etym';
        runSplit(btn.dataset.word, true, false);
      };
    });
  }

  function syncUrl(tab, w, kind) {
    try {
      var url = new URL(location.href);
      if (tab === 'trans') {
        url.searchParams.set('tab', 'trans');
        url.searchParams.delete('w');
        url.searchParams.delete('kind');
      } else {
        url.searchParams.delete('tab');
        if (w) url.searchParams.set('w', w);
        else url.searchParams.delete('w');
        if (w && kind && kind !== 'etym') url.searchParams.set('kind', kind);
        else url.searchParams.delete('kind');
      }
      history.replaceState(null, '', url.toString());
    } catch (e) {}
  }

  function updateKindTabs(etymCount, rootCount) {
    var labels = {
      etym: '詞源' + (etymCount ? ' <span class="kind-cnt">' + etymCount + '</span>' : ''),
      root: '詞根' + (rootCount ? ' <span class="kind-cnt">' + rootCount + '</span>' : ''),
      all: '全部'
    };
    Array.prototype.forEach.call(document.querySelectorAll('.kind-tab'), function (btn) {
      var k = btn.dataset.kind;
      btn.classList.toggle('on', k === currentKind);
      btn.setAttribute('aria-pressed', String(k === currentKind));
      if (labels[k]) btn.innerHTML = labels[k];
    });
  }

  function roleClass(role, morph, gloss) {
    if (role === '詞根') return 'root';
    if (role === '前綴') return 'prefix';
    if (role === '後綴') return 'suffix';
    if (role === '中綴' || /中綴|連接字母/.test(gloss || '')) return 'infix';
    if (!role && morph) {
      if (/^-.*-$/.test(morph)) return 'infix';
      if (/-$/.test(morph)) return 'prefix';
      if (/^-/.test(morph)) return 'suffix';
    }
    return '';
  }

  function extractPos(s) {
    var m = String(s || '').trim().match(/^((?:(?:n|v|vt|vi|a|adj|adv|prep|conj|pron|interj)\.\s*)+)/i);
    return m ? m[1] : '';
  }
  function stripPos(s) {
    return String(s || '').trim().replace(/^(?:(?:n|v|vt|vi|a|adj|adv|prep|conj|pron|interj)\.\s*)+/i, '').trim();
  }
  function cleanGlossForMatch(s) {
    return stripPos(s).replace(/[\u2460-\u2473()（）\s]/g, '');
  }
  function glossTokens(s) {
    return stripPos(s)
      .replace(/[\u2460-\u2473]/g, '；')
      .split(/[；;、,，\s]+/)
      .map(function (t) { return t.trim(); })
      .filter(Boolean);
  }
  function mergeGloss(splitZh, metaZh) {
    var a = String(splitZh || '').trim();
    var b = String(metaZh || '').trim();
    if (!a) return b;
    if (!b) return a;
    var posA = extractPos(a), posB = extractPos(b);
    var cleanA = cleanGlossForMatch(a), cleanB = cleanGlossForMatch(b);
    var toksA = glossTokens(a), toksB = glossTokens(b);

    if (toksB.length && toksB.every(function (t) {
      var ct = t.replace(/[()（）\s]/g, '');
      return !ct || cleanA.indexOf(ct) >= 0;
    })) {
      return (!posA && posB) ? (posB + a) : a;
    }
    if (toksA.length && toksA.every(function (t) {
      var ct = t.replace(/[()（）\s]/g, '');
      return !ct || cleanB.indexOf(ct) >= 0;
    })) {
      if (/[\u2460-\u2473]/.test(a)) return (!posA && posB) ? (posB + a) : a;
      return (posA && !posB) ? (posA + b) : b;
    }

    var extra = [];
    var seen = {};
    toksB.forEach(function (t) {
      var ct = t.replace(/[()（）\s]/g, '');
      if (ct && cleanA.indexOf(ct) < 0 && !seen[ct]) {
        seen[ct] = true;
        extra.push(t);
      }
    });
    var base = (!posA && posB) ? (posB + a) : a;
    return extra.length ? (base + '；' + extra.join('；')) : base;
  }

  function renderSplitBody(w, lines, meta) {
    var formula = null;
    var morphemes = [];
    var kvRows = [];
    var splitZh = '';
    var relItems = [];
    var extraLines = [];
    var inRel = false;
    var inCompare = false;

    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i];
      var line = raw.trim();
      if (!line) continue;
      if (i === 0 && /^etym\s+/i.test(line)) continue;

      if (inCompare) {
        extraLines.push(raw);
        continue;
      }
      if (/^拆法比對/.test(line)) {
        inCompare = true;
        inRel = false;
        extraLines.push(raw);
        continue;
      }

      if (/^詞形關聯/.test(line)) {
        if (/本機未收錄/.test(line)) {
          inRel = false;
        } else {
          inRel = true;
        }
        continue;
      }

      if (inRel) {
        var rm = line.match(/^([^\s→]+)\s*→\s*([^\s\[]+?)(?:\s+\[(.+)\])?$/);
        if (rm) {
          relItems.push({ from: rm[1], to: rm[2], note: rm[3] || '' });
          continue;
        }
        inRel = false;
      }

      if (!formula) {
        var fm = line.match(/^(.+?)\s+〔(.+?)〕$/);
        if (fm) {
          var parts = fm[1].split(/\s*•\s*/).map(function (s) { return s.trim(); }).filter(Boolean);
          if (parts.length) {
            formula = { parts: parts, source: fm[2].trim() };
            continue;
          }
        }
      }

      var mm = line.match(/^(\S+)\s+\{([^}]*)\}(?:\s+(\S+))?$/);
      if (mm) {
        morphemes.push({
          morph: mm[1],
          gloss: mm[2].trim(),
          role: (mm[3] || '').trim()
        });
        continue;
      }

      var kv = line.match(/^(字面義|音標|詞義)[：:]\s*(.+)$/);
      if (kv) {
        if (kv[1] === '音標' && meta.ipa) continue;
        if (kv[1] === '詞義') {
          splitZh = splitZh ? mergeGloss(splitZh, kv[2].trim()) : kv[2].trim();
          continue;
        }
        kvRows.push({ label: kv[1], val: kv[2].trim() });
        continue;
      }

      extraLines.push(raw);
    }

    var mergedZh = mergeGloss(splitZh, meta.zh);
    if (mergedZh) kvRows.push({ label: '詞義', val: mergedZh });

    var roleByMorph = {};
    morphemes.forEach(function (m) {
      roleByMorph[m.morph] = roleClass(m.role, m.morph, m.gloss);
    });

    var out = '';
    if (formula) {
      out += '<div class="morph-bar"><div class="morph-formula">'
        + formula.parts.map(function (p) {
          var rc = roleByMorph[p] || roleClass('', p, '');
          return '<span class="morph-pill' + (rc ? ' morph-' + rc : '') + '">' + h(p) + '</span>';
        }).join('<span class="morph-plus">+</span>')
        + '</div><span class="morph-src">' + h(formula.source) + '</span></div>';
    }

    if (morphemes.length) {
      out += '<div class="morph-list">' + morphemes.map(function (m) {
        var rc = roleClass(m.role, m.morph, m.gloss);
        var roleLabel = m.role || (rc === 'infix' ? '中綴' : '');
        var ety = lookupMorphemeEtymon(m.morph, roleLabel, w);
        var etyHtml = ety ? formatEtymonHtml(ety.lang, ety.form, ety.tr) : '';
        var glossText = formatGloss(m.gloss);
        return '<div class="morph-row">'
          + '<span class="morph-code">' + h(m.morph) + '</span>'
          + (roleLabel
            ? '<span class="role-pill' + (rc ? ' role-' + rc : '') + '">' + h(roleLabel) + '</span>'
            : '<span class="role-pill role-empty" aria-hidden="true"></span>')
          + '<div class="morph-detail">'
          + etyHtml
          + '<span class="morph-eq">=</span>'
          + '<span class="morph-gloss">' + h(glossText) + '</span>'
          + '</div>'
          + '</div>';
      }).join('') + '</div>';
    }

    if (kvRows.length) {
      out += '<dl class="kv-list">' + kvRows.map(function (r) {
        return '<div class="kv-row"><dt>' + h(r.label) + '</dt><dd>' + h(r.val) + '</dd></div>';
      }).join('') + '</dl>';
    }

    if (relItems.length) {
      var relSet = {};
      (RELATIONS[w] || []).forEach(function (x) { relSet[String(x).toLowerCase()] = true; });
      var allCovered = relItems.every(function (it) {
        var f = it.from.toLowerCase(), t = it.to.toLowerCase();
        return (f === w || relSet[f]) && (t === w || relSet[t]);
      });
      if (!allCovered) {
        out += '<div class="split-rel"><div class="sub-label">詞形關聯</div>'
          + relItems.map(function (it) {
            var renderW = function (word) {
              return word.toLowerCase() === w
                ? '<span class="split-rel-cur">' + h(word) + '</span>'
                : '<button type="button" class="chain-link" data-word="' + h(word) + '">' + h(word) + '</button>';
            };
            return '<div class="split-rel-row">' + renderW(it.from)
              + '<span class="chain-sep">→</span>' + renderW(it.to)
              + (it.note ? '<span class="split-rel-note">' + h(it.note) + '</span>' : '')
              + '</div>';
          }).join('') + '</div>';
      }
    }

    if (extraLines.length) {
      var cleaned = extraLines.map(function (s) { return s.replace(/^\s{2}/, ''); }).join('\n');
      if (!out) {
        out += '<div class="split-note">' + h(cleaned) + '</div>';
      } else {
        out += '<pre class="split-pre split-extra">' + h(cleaned) + '</pre>';
      }
    }

    return out || '<pre class="split-pre">' + h(lines.join('\n')) + '</pre>';
  }

  function buildEtymCards(w) {
    var lines = SPLITS[w];
    var cards = [];
    if (lines) {
      var meta = findWordMeta(w);
      cards.push(
        '<article class="result">'
        + '<div class="heading"><h2>' + h(w) + '</h2>'
        + (meta.ipa ? '<span class="ipa">' + h(meta.ipa) + '</span>' : '')
        + '</div>'
        + renderSplitBody(w, lines, meta)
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

  function runSplit(raw, pushHistory, autoKind) {
    var w = (raw || '').trim().toLowerCase();
    $('query').value = w;
    if (!w) {
      currentWord = '';
      $('resultBar').hidden = true;
      $('results').innerHTML = '';
      $('idleStatus').hidden = false;
      $('idleStatus').textContent = splitReady
        ? '已收錄 ' + SPLIT_KEYS.length.toLocaleString() + ' 個英文詞拆解、' + ROOTS.length.toLocaleString() + ' 條詞根；輸入詞語、詞根或 PIE 開始查詢。'
        : '載入拆詞庫中…';
      syncUrl('split', '', currentKind);
      return;
    }
    if (pushHistory && currentWord && currentWord !== w) {
      historyStack.push({ word: currentWord, kind: currentKind });
    }
    currentWord = w;

    $('idleStatus').hidden = true;
    $('resultBar').hidden = false;
    $('btnBack').hidden = historyStack.length === 0;

    if (!splitReady) {
      $('status').textContent = '載入拆詞庫中…';
      $('results').innerHTML = '';
      syncUrl('split', w, currentKind);
      ensureSplitData().then(function () { runSplit(w, false, autoKind); }).catch(function (err) {
        $('status').textContent = err.message || '載入失敗';
      });
      return;
    }

    var etymRes = buildEtymCards(w);
    var rootMatches = searchRoots(w);

    if (autoKind && currentKind === 'etym' && !etymRes.exact && rootMatches.length > 0) {
      var looksRootLike = /^\*/.test(w) || /[\u4e00-\u9fff]/.test(w) || rootMatches[0].score >= 70;
      if (looksRootLike) currentKind = 'root';
    }

    var etymCount = etymRes.exact ? 1 : etymRes.cands.length;
    updateKindTabs(etymCount, rootMatches.length);
    syncUrl('split', w, currentKind);

    var cards = [];
    if (currentKind === 'etym') {
      if (etymRes.exact) {
        $('status').textContent = '「' + w + '」詞源拆解';
      } else if (etymRes.cands.length) {
        $('status').textContent = '詞源未直接收錄「' + w + '」，搵到 ' + etymRes.cands.length + ' 個相近詞形：';
      } else {
        $('status').textContent = '詞源未收錄「' + w + '」'
          + (rootMatches.length ? '（可切換「詞根」查看 ' + rootMatches.length + ' 條相關詞根）。' : '。');
      }
      cards = etymRes.cards;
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
    } else {
      var parts = [];
      if (etymRes.exact) parts.push('詞源 1 條');
      else if (etymRes.cands.length) parts.push('相近詞形 ' + etymRes.cands.length + ' 個');
      if (rootMatches.length) parts.push('詞根 ' + rootMatches.length + ' 條');
      $('status').textContent = parts.length
        ? '「' + w + '」共搵到：' + parts.join(' · ')
        : '詞庫未搵到「' + w + '」。';
      cards = etymRes.cards.slice();
      if (rootMatches.length) {
        if (cards.length) cards.push('<div class="section-divider">詞根結果（' + rootMatches.length + '）</div>');
        var shownAll = rootMatches.slice(0, 30);
        cards = cards.concat(shownAll.map(function (m) { return renderRootCard(m.root); }));
        if (rootMatches.length > shownAll.length) {
          cards.push('<p class="meta-note">已顯示前 ' + shownAll.length + ' 條詞根（共 ' + rootMatches.length + ' 條符合）。</p>');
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
  function switchTab(tab) {
    var isTrans = tab === 'trans';
    $('tabSplit').classList.toggle('on', !isTrans);
    $('tabSplit').setAttribute('aria-selected', String(!isTrans));
    $('tabTrans').classList.toggle('on', isTrans);
    $('tabTrans').setAttribute('aria-selected', String(isTrans));
    $('viewSplit').hidden = isTrans;
    $('viewTrans').hidden = !isTrans;
    syncUrl(isTrans ? 'trans' : 'split', isTrans ? '' : currentWord, currentKind);
    if (isTrans) {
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

  /* ---------- 啟動 ---------- */
  function init() {
    initTheme();
    renderSuggestions();

    $('tabSplit').onclick = function () { switchTab('split'); };
    $('tabTrans').onclick = function () { switchTab('trans'); };
    $('brandLink').onclick = function (e) {
      e.preventDefault();
      historyStack = [];
      currentKind = 'etym';
      switchTab('split');
      runSplit('', false, false);
    };
    $('btnShuffle').onclick = renderSuggestions;
    $('btnBack').onclick = function () {
      if (!historyStack.length) return;
      var prev = historyStack.pop();
      currentKind = prev.kind || 'etym';
      runSplit(prev.word, false, false);
    };
    $('searchForm').onsubmit = function (e) {
      e.preventDefault();
      runSplit($('query').value, true, true);
    };
    Array.prototype.forEach.call(document.querySelectorAll('.kind-tab'), function (btn) {
      btn.onclick = function () {
        var k = btn.dataset.kind;
        if (!k || k === currentKind) return;
        currentKind = k;
        if (currentWord) runSplit(currentWord, false, false);
      };
    });

    var params = new URLSearchParams(location.search);
    var initTab = params.get('tab');
    var initWord = (params.get('w') || '').trim();
    var initKind = params.get('kind');
    var hasExplicitKind = initKind === 'etym' || initKind === 'root' || initKind === 'all';
    if (hasExplicitKind) currentKind = initKind;

    if (initTab === 'trans') {
      switchTab('trans');
      ensureSplitData().catch(function () {});
    } else {
      ensureSplitData().then(function () {
        if (initWord) runSplit(initWord, false, !hasExplicitKind);
        else $('idleStatus').textContent = '已收錄 ' + SPLIT_KEYS.length.toLocaleString() + ' 個英文詞拆解、' + ROOTS.length.toLocaleString() + ' 條詞根；輸入詞語、詞根或 PIE 開始查詢。';
      }).catch(function (err) {
        $('idleStatus').textContent = err.message || '載入拆詞庫失敗';
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
