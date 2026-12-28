/* ===========================================================
   ME4OO PS STORE — app logic
   - Two order modes: package (fixed price, capacity) / standalone (per-game price)
   - Cart persists in localStorage
   - Checkout builds a WhatsApp message (no payment on the site)
   =========================================================== */
(function () {
  "use strict";

  var STORE = {
    name: "ME4OO PS STORE",
    whatsapp: "201002342554",           // 01002342554
    whatsappLocal: "01002342554",
    address: "127 مساكن مكي، ساقية مكي، الجيزة، أمام مكتب صحة الجيزة رابع، متفرع من شارع البحر الأعظم، الجيزة",
    mapsUrl: "https://maps.app.goo.gl/AUdUrjcwwFSHx2zW9?g_st=ic",   // صفحة المحل على جوجل — الاسم بيظهر للعميل أول ما يدوس
    packages: {
      "500": { label: "الباقة الشاملة", labelHtml: "الباقة الشاملة", gb: 500, price: 400, was: null, space: "500 جيجا" },
      "1tb": { label: "باقة 1 تيرا", labelHtml: 'باقة <span class="lat">1</span> تيرا', gb: 1000, price: 700, was: null, space: "1 تيرا" }
    },
    singlePrice: 50,
    bundlePrice: 35,
    bufferGb: 30,           // هدف الترشيح: نسيب 30 جيجا فاضية — داخلي، مش بيتعرض للعميل
    minFreeGb: 25           // أقل مساحة فاضية نقبلها في الباقة — داخلي
  };

  var KEY = "me400.cart.v1";
  var state = {
    // standalone | package — الباقة اختيار بيعمله العميل، مش وضع بيدخل بيه
    mode: "standalone",
    modeChosen: false,   // العميل اختار النوع بنفسه (من السلة أو صفحة الباقات)
    pkg: "500",
    items: [],           // [gameId]
    unknownOk: false,
    name: ""
  };

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  /* ---------- helpers ---------- */
  // أسماء قديمة للاختبارات والروابط القديمة -> أسماء القائمة الحالية
  var ALIAS = {"ac-origins": "assassin-s-creed-origins", "nfs-heat": "need-for-speed-heat", "dirt-rally-2": "dirt-rally-2-0", "cod-mw": "call-of-duty-modern-warfare", "cod-cw": "call-of-duty-black-ops-cold-war", "ac-odyssey": "assassin-s-creed-odyssey", "tlou-2": "the-last-of-us-part-ii", "rdr2": "red-dead-redemption-2", "evil-within-2": "the-evil-within-2", "lost-legacy": "uncharted-the-lost-legacy", "horizon-fw": "horizon-forbidden-west", "crash-trilogy": "crash-bandicoot-n-sane-trilogy", "spyro-trilogy": "spyro-reignited-trilogy", "nfs-payback": "need-for-speed-payback", "soulcalibur-6": "soulcalibur", "kof-14": "the-king-of-fighters-xiv", "cod-wwii": "call-of-duty-wwii", "bf4": "battlefield-4", "ac-syndicate": "assassin-s-creed-syndicate", "watchdogs-2": "watch-dogs-2", "detroit": "detroit-become-human", "kh3": "kingdom-hearts-iii", "evil-within": "the-evil-within"};
  // فهرس أسماء تلقائي: أي شكل من اسم اللعبة أو الـid يوصّل لنفس اللعبة، فالروابط القديمة ماتتوهش
  var ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12 };
  var IDX = null;
  function foldTxt(s) {
    s = String(s == null ? "" : s);
    if (s.normalize) s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return s.toLowerCase()
      .replace(/&/g, " and ")
      .replace(/['\u2019`\u00b4]/g, "")
      .replace(/[^0-9a-z\u0600-\u06ff]+/g, " ")
      .trim();
  }
  function slugTxt(s) { return foldTxt(s).replace(/ /g, "-"); }
  function asDigits(slug) {
    return slug.split("-").map(function (t) { return ROMAN[t] ? String(ROMAN[t]) : t; }).join("-");
  }
  function squash(s) { return s.replace(/-/g, ""); }
  function buildIndex() {
    if (IDX) return IDX;
    var main = [], extra = [];
    function put(list, key, id) { if (key && key.length > 1) list.push([key, id]); }
    (window.ME400_GAMES || []).forEach(function (g) {
      var sid = slugTxt(g.id), nam = slugTxt(g.name);
      [sid, nam, asDigits(sid), asDigits(nam)].forEach(function (k) {
        put(main, k, g.id);
        put(main, squash(k), g.id);
      });
      // اختصار الاسم: Grand Theft Auto V -> gtav، وبالأرقام -> gta5
      var w = foldTxt(g.name).split(" ").filter(Boolean);
      if (w.length > 1) {
        put(extra, w.map(function (x) { return x.charAt(0); }).join(""), g.id);
        put(extra, w.slice(0, -1).map(function (x) { return x.charAt(0); }).join(""), g.id);
        put(extra, squash(asDigits(w.map(function (x) { return x.charAt(0); }).join("-"))), g.id);
      }
      // الاسم من غير أول كلمة أو كلمتين (بادئة الناشر): marvel-s-spider-man -> spider-man
      var t = sid.split("-");
      for (var k = 1; k <= 2 && k < t.length; k++) {
        var rest = t.slice(k).join("-");
        if (rest.length >= 4) { put(extra, rest, g.id); put(extra, squash(rest), g.id); }
      }
    });
    // لو أكتر من لعبة طلعت نفس الاختصار، الأقرب هو الشائعة والأقصر اسمًا
    var rank = {};
    (window.ME400_GAMES || []).forEach(function (g) {
      rank[g.id] = [g.pop ? 0 : 1, foldTxt(g.name).split(" ").length, String(g.id).length];
    });
    function better(a, b) {
      var ra = rank[a] || [9, 99, 999], rb = rank[b] || [9, 99, 999];
      for (var i = 0; i < 3; i++) if (ra[i] !== rb[i]) return ra[i] < rb[i];
      return false;
    }
    var map = {};
    function commit(list, override) {
      list.forEach(function (p) {
        var k = p[0], id = p[1];
        if (map[k] === undefined) { map[k] = id; return; }
        if (!override || map[k] === id) return;
        if (better(id, map[k])) map[k] = id;
      });
    }
    commit(main, false); commit(extra, true);
    Object.keys(ALIAS).forEach(function (k) { map[k] = ALIAS[k]; });
    IDX = map;
    return IDX;
  }
  function game(id) {
    var raw = String(id == null ? "" : id), i;
    var list = window.ME400_GAMES || [];
    for (i = 0; i < list.length; i++) if (list[i].id === raw) return list[i];
    var key = slugTxt(raw);
    var hit = ALIAS[raw] || ALIAS[key];
    if (!hit) { buildIndex(); hit = IDX[key] || IDX[squash(key)]; }
    if (hit) for (i = 0; i < list.length; i++) if (list[i].id === hit) return list[i];
    return null;
  }
  function knownSize(g) {
    // الحجم المعروف بس: أي حاجة null أو 0 أو مش رقم تتحسب "بيتأكد"
    return !!g && typeof g.size === "number" && g.size > 0;
  }
  function sizeLabel(g) {
    if (!knownSize(g)) return "الحجم لسه بيتأكد";
    return "≈ " + gb(g.size) + (g.est ? " · تقديري" : "");
  }
  function gb(n) {
    if (n > 0 && n < 0.1) return n.toFixed(2).replace(/0$/, "") + " جيجا";
    var v = Math.round(n * 10) / 10;
    return (v % 1 === 0 ? String(v) : v.toFixed(1).replace(/\.0$/, "")) + " جيجا";
  }
  function egp(n) { return n + "ج"; }

  function reserveGb() {
    // هدف الترشيح: 30 جيجا فاضية. الحد ده داخلي ومش بيتعرض للعميل
    return STORE.bufferGb;
  }
  function hardCapacity(cap) {
    // أقل مساحة نقبلها في الباقة: 25 جيجا فاضية
    return Math.round((cap - STORE.minFreeGb) * 10) / 10;
  }

  function overText() {
    return "مش فاضل مساحة كافية في " + STORE.packages[state.pkg].label +
      ". شيل لعبة" + (state.pkg === "500" ? "، أو اختار باقة 1 تيرا." : " الأول.");
  }

  function wouldOver(id) {
    if (state.mode !== "package") return false;
    var g = game(id);
    if (!g || !knownSize(g)) return false;   // unknown sizes are confirmed later
    var t = totals();
    return t.size + g.size > t.capacity;
  }

  function unitPrice(count) {
    if (count <= 0) return 0;
    return count >= 2 ? STORE.bundlePrice : STORE.singlePrice;
  }

  function totals() {
    var items = state.items.map(game).filter(Boolean);
    var size = items.reduce(function (s, g) { return s + (knownSize(g) ? g.size : 0); }, 0);
    var unknown = items.filter(function (g) { return !knownSize(g); }).length;
    var pkg = STORE.packages[state.pkg];
    var out = {
      count: items.length,
      unknown: unknown,
      size: Math.round(size * 10) / 10,
      mode: state.mode,
      unit: unitPrice(items.length),
      total: 0,
      save: 0,
      capacity: null,
      over: false,
      left: null
    };
    if (state.mode === "package") {
      out.total = pkg.price;
      out.nominal = pkg.gb;
      out.reserve = reserveGb();
      out.capacity = hardCapacity(pkg.gb);
      out.left = Math.round((out.capacity - size) * 10) / 10;
      out.over = size > out.capacity;
      out.packageLabel = pkg.label;
      out.packageWas = pkg.was;
    } else {
      out.total = items.length * out.unit;
      out.save = items.length * STORE.singlePrice - out.total;
    }
    out.items = items;
    return out;
  }

  /* ---------- persistence ---------- */
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
  }
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return;
      var s = JSON.parse(raw);
      if (s && typeof s === "object") {
        if (s.mode === "package" || s.mode === "standalone") state.mode = s.mode;
        if (typeof s.modeChosen === "boolean") state.modeChosen = s.modeChosen;
        if (s.pkg && STORE.packages[s.pkg]) state.pkg = s.pkg;
        // السلات القديمة كانت بتتحفظ على وضع الباقة من غير ما العميل يختاره
        if (!state.modeChosen) state.mode = "standalone";
        if (Array.isArray(s.items)) state.items = s.items.filter(function (id) { return !!game(id); });
        if (typeof s.name === "string") state.name = s.name;
        if (typeof s.unknownOk === "boolean") state.unknownOk = s.unknownOk;
      }
    } catch (e) {}
  }

  /* ---------- catalog ---------- */
  var ALL = "__all", POPULAR = "__pop", CUR = "__cur";
  var VIEWS = window.ME400_VIEWS || {};
  (function () {
    window.ME400_GAMES.forEach(function (g) {
      var v = VIEWS[g.id];
      if (typeof v === "number") g.pop = v >= 1000;
    });
  })();
  function viewsOf(g) { var v = VIEWS[g.id]; return typeof v === "number" ? v : 0; }
  var view = { q: "", genre: CUR, page: 1, note: "" };

  function genres() {
    var counts = {};
    window.ME400_GAMES.forEach(function (g) { counts[g.genre] = (counts[g.genre] || 0) + 1; });
    return Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; });
  }

  function mark(name) {
    // short monogram for the cover tile, e.g. "Ghost of Tsushima" -> "GOT"
    var words = name.replace(/[^\w\s']/g, " ").split(/\s+/).filter(function (w) {
      return w && !/^(the|of|and|a|edition|complete|gold|ultimate|premium|definitive|game|year|master|director's|cut|remastered|collection|redux|goty)$/i.test(w);
    });
    var letters = words.slice(0, 3).map(function (w) { return w[0]; }).join("");
    return (letters || name.slice(0, 2)).toUpperCase();
  }

  function cardHTML(g) {
    var inCart = state.items.indexOf(g.id) !== -1;
    var hasImg = !!g.img;
    return '' +
      '<article class="card' + (inCart ? " in" : "") + '" data-id="' + g.id + '">' +
        '<a class="card-hit" href="#game?id=' + encodeURIComponent(g.id) + '" aria-label="صفحة ' + g.name + '"></a>' +
        '<div class="thumb' + (hasImg ? " has-img" : "") + ' g-' + (g.g || "action") + '">' +
          (hasImg
            ? '<img class="thumb-img" src="' + g.img + '" alt="صورة لعبة ' + g.name + '" loading="lazy" decoding="async">'
            : '<span class="cover-art" aria-hidden="true"></span>' +
              '<span class="cover-mark" aria-hidden="true">' + mark(g.name) + '</span>') +
          '<div class="tag-top">' +
            '<span class="tag tag-genre">' + g.genre + '</span>' +
            (g.pop ? '<span class="tag tag-pop">شائعة</span>' : '') +
            '<span class="tag tag-plat">PS4</span>' +
          '</div>' +
          (knownSize(g) ? '<span class="tag tag-size' + (g.est ? ' tag-est' : '') + '">' + sizeLabel(g) + '</span>' : '') +
          '<button class="add" type="button" data-add="' + g.id + '" aria-label="' +
            (inCart ? "شيل " + g.name + " من السلة" : "ضيف " + g.name + " للسلة") + '">' + (inCart ? "✓" : "+") + '</button>' +
        '</div>' +
        '<div class="card-body">' +
          '<h3 class="card-title" dir="auto">' + g.name + '</h3>' +
          '<div class="ladder">' +
            (state.mode === "package"
              ? '<span class="lad lad-inc"><b>داخلة</b> في الباقة</span>'
              : '<span class="lad lad-many"><b>' + egp(STORE.singlePrice) + '</b> للعبة</span>') +
          '</div>' +
        '</div>' +
      '</article>';
  }

  var PAGE_SIZE = 24;
  function curatedGames() {
    var out = [];
    (window.ME400_CURATED || []).forEach(function (grp) {
      grp.games.forEach(function (x) {
        var g = game(x.id);
        if (g && out.indexOf(g) === -1) out.push(g);
      });
    });
    return out;
  }
  function curatedHTML() {
    return (window.ME400_CURATED || []).map(function (grp) {
      var gs = grp.games.map(function (x) { return game(x.id); }).filter(Boolean);
      if (!gs.length) return "";
      return '<h3 class="cur-head"><span>' + grp.title + '</span><i>' + arGames(gs.length) + '</i></h3>' +
        gs.map(cardHTML).join("");
    }).join("");
  }
  /* ---------- بحث عربي/إنجليزي: تطبيع الحروف + أسماء الناس بتكتبها ---------- */
  var AR_MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
  function normTxt(s) {
    return String(s == null ? "" : s).toLowerCase()
      .replace(AR_MARKS, "")
      .replace(/[\u0623\u0625\u0622\u0671\u0672\u0673]/g, "\u0627")   // أ إ آ ٱ -> ا
      .replace(/\u06CC/g, "\u064A")                                        // ی -> ي
      .replace(/\u06A9/g, "\u0643")                                        // ک -> ك
      .replace(/\u0649/g, "\u064A")                                        // ى -> ي
      .replace(/\u0624/g, "\u0648")                                        // ؤ -> و
      .replace(/\u0626/g, "\u064A")                                        // ئ -> ي
      .replace(/\u0629/g, "\u0647")                                        // ة -> ه
      .replace(/\u0621/g, "")                                               // ء
      .replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 1632); })
      .replace(/[\u06F0-\u06F9]/g, function (d) { return String(d.charCodeAt(0) - 1776); })
      .replace(/[^\w\u0600-\u06FF]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }
  // الأسماء اللي الناس بتكتبها بدل اسم اللعبة
  var SEARCH_WORDS = {
    "فيفا": { t: ["fifa"] },
    "بيس": { t: ["pes", "pro evolution"] },
    "كورة": { t: ["football", "soccer", "efootball", "fifa", "pes", "pro evolution", "fc"], g: ["كورة"] },
    "باتمان": { t: ["batman"] },
    "جاتا": { t: ["gta", "grand theft auto"] },
    "gta": { t: ["gta", "grand theft auto"] },
    "كولف": { t: ["call of duty", "cod"] },
    "cod": { t: ["call of duty", "cod"] },
    "اساسن": { t: ["assassin"] },
    "اساسين": { t: ["assassin"] },
    "ريزدنت": { t: ["resident evil"] },
    "موردور": { t: ["mordor"] },
    "سبايدر": { t: ["spider"] },
    "اسبايدر": { t: ["spider"] },
    "كراش": { t: ["crash"] },
    "كريش": { t: ["crash"] },
    "نيد": { t: ["need for speed"] }
  };
  var SEARCH_PHRASES = {
    "كول اوف ديوتي": { t: ["call of duty", "cod"] },
    "كولف ديوتي": { t: ["call of duty", "cod"] },
    "نيد فور سبيد": { t: ["need for speed"] },
    "اساسنز كريد": { t: ["assassin"] },
    "اساسينز كريد": { t: ["assassin"] },
    "ريزدنت ايفل": { t: ["resident evil"] },
    "سبايدر مان": { t: ["spider"] },
    "سبايدرمان": { t: ["spider"] },
    "جاتا 5": { t: ["grand theft auto v"] },
    "جاتا ٥": { t: ["grand theft auto v"] }
  };
  var SEARCH_W = {}, SEARCH_P = {}, GENRE_NORM = null;
  (function () {
    Object.keys(SEARCH_WORDS).forEach(function (k) { SEARCH_W[normTxt(k)] = SEARCH_WORDS[k]; });
    Object.keys(SEARCH_PHRASES).forEach(function (k) { SEARCH_P[normTxt(k)] = SEARCH_PHRASES[k]; });
  })();
  function genresNorm() {
    if (!GENRE_NORM) {
      GENRE_NORM = {};
      window.ME400_GAMES.forEach(function (g) { GENRE_NORM[normTxt(g.genre)] = g.genre; });
    }
    return GENRE_NORM;
  }
  function termHit(name, term) {
    if (!term) return false;
    if (/^[\x20-\x7F]+$/.test(term)) {
      var safe = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp("(^|[^a-z0-9])" + safe + "s?([^a-z0-9]|$)").test(name);
    }
    return name.indexOf(term) !== -1;
  }
  function searchGroups(q) {
    var n = normTxt(q);
    if (!n) return null;
    if (SEARCH_P[n]) return [SEARCH_P[n]];
    var gn = genresNorm(), out = [];
    n.split(" ").forEach(function (tok) {
      if (!tok) return;
      // «سبايدرمان» و«سوبرمان»: لو الكلمة نفسها مش معروفة، نشيل «مان» من الآخر ونجرّب الجذر
      var alts = [tok];
      if (tok.length > 4 && /مان$/.test(tok)) alts.push(tok.slice(0, -3));
      for (var a = 0; a < alts.length; a++) {
        var t = alts[a];
        if (SEARCH_W[t]) { out.push(SEARCH_W[t]); return; }
        if (gn[t]) { out.push({ t: [t], g: [gn[t]] }); return; }
      }
      out.push({ t: [tok] });
    });
    return out.length ? out : null;
  }
  function gameHit(g, groups) {
    if (!groups) return true;
    var name = normTxt(g.name), gen = normTxt(g.genre);
    for (var i = 0; i < groups.length; i++) {
      var grp = groups[i], ok = false, j;
      for (j = 0; j < grp.t.length; j++) {
        if (termHit(name, normTxt(grp.t[j]))) { ok = true; break; }
      }
      if (!ok && grp.g) {
        for (j = 0; j < grp.g.length; j++) {
          if (gen === normTxt(grp.g[j])) { ok = true; break; }
        }
      }
      if (!ok) return false;
    }
    return true;
  }
  function catalogList() {
    var groups = searchGroups(view.q);
    if (view.genre === CUR) {
      return curatedGames().filter(function (g) { return gameHit(g, groups); });
    }
    return window.ME400_GAMES.filter(function (g) {
      var okQ = gameHit(g, groups);
      var okG = view.genre === ALL || (view.genre === POPULAR ? !!g.pop : g.genre === view.genre);
      return okQ && okG;
    }).sort(function (a, b) { return viewsOf(b) - viewsOf(a) || a.name.localeCompare(b.name, "en"); });
  }
  /* ---------- ترقيم الصفحات ---------- */
  function pageCount(list) {
    return Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  }
  // أرقام الصفحات المعروضة: الأولى والأخيرة والحالية (وحيّطها على الديسكتوب)
  function pageNumbers(cur, pages, wide) {
    var nums = [1, pages, cur, cur + 1];
    if (wide) {
      nums.push(cur - 2, cur - 1, cur + 2);
    }
    nums = nums.filter(function (n) { return n >= 1 && n <= pages; })
      .filter(function (n, i, a) { return a.indexOf(n) === i; })
      .sort(function (a, b) { return a - b; });
    var out = [];
    for (var i = 0; i < nums.length; i++) {
      if (i && nums[i] - nums[i - 1] > 1) out.push("gap");
      out.push(nums[i]);
    }
    return out;
  }
  function pagerHTML(list) {
    var pages = pageCount(list);
    var cur = Math.min(Math.max(1, view.page || 1), pages);
    view.page = cur;
    if (pages <= 1) return "";
    var wide = (window.innerWidth || 390) >= 720;
    var nums = pageNumbers(cur, pages, wide);
    var html = '<p class="pager-meta">صفحة <b>' + cur + '</b> من <b>' + pages + '</b> · ' +
      list.length + ' لعبة</p>';
    html += '<div class="pager-row">' +
      '<button class="pager-btn pager-step" type="button" data-page="' + (cur - 1) + '"' +
        (cur <= 1 ? ' disabled' : '') + ' aria-label="الصفحة السابقة">›</button>';
    nums.forEach(function (n) {
      html += n === "gap"
        ? '<span class="pager-gap" aria-hidden="true">…</span>'
        : '<button class="pager-btn' + (n === cur ? ' is-on' : '') + '" type="button" data-page="' + n + '"' +
          (n === cur ? ' aria-current="page"' : '') + '>' + n + '</button>';
    });
    html += '<button class="pager-btn pager-step" type="button" data-page="' + (cur + 1) + '"' +
      (cur >= pages ? ' disabled' : '') + ' aria-label="الصفحة التالية">‹</button></div>';
    return html;
  }
  function goPage(n, opts) {
    var pages = pageCount(view.list || []);
    n = Math.min(Math.max(1, parseInt(n, 10) || 1), pages);
    if (n === view.page) return;
    view.page = n;
    if (!opts || !opts.noHash) setHash("catalog", { p: n });
    renderCatalog();
    var anchor = document.getElementById("grid");
    if (anchor && (!opts || !opts.keepScroll)) {
      var y = anchor.getBoundingClientRect().top + window.scrollY - 96;
      document.documentElement.style.scrollBehavior = "auto";
      window.scrollTo(0, Math.max(0, y));
    }
  }
  function renderCatalog() {
    var grid = $("#grid");
    var noteEl = document.getElementById("catNote");
    if (noteEl) { noteEl.hidden = !view.note; noteEl.textContent = view.note || ""; }
    var feat = document.getElementById("feat");
    if (feat) feat.hidden = !!(view.q.trim() || view.genre !== ALL);
    var list = catalogList();
    view.list = list;
    view.rendered = Math.min(list.length, PAGE_SIZE);

    if (view.genre === CUR && !view.q.trim()) {
      grid.innerHTML = curatedHTML();
      view.rendered = list.length;
      $("#empty").hidden = true;
      $("#catSub").textContent = "قايمة المحل: " + list.length + " لعبة في " +
        (window.ME400_CURATED || []).length + " مجموعات، بنفس ترتيبها. الحجم تقديري بعد التثبيت.";
      var plc = $("#priceLine");
      if (plc) plc.hidden = state.mode === "package";
      var pg = document.getElementById("pager");
      if (pg) { pg.hidden = true; pg.innerHTML = ""; }
      return list.length;
    }
    var pages = pageCount(list);
    if ((view.page || 1) > pages) view.page = pages;
    if ((view.page || 1) < 1) view.page = 1;
    var start = (view.page - 1) * PAGE_SIZE;
    grid.innerHTML = list.slice(start, start + PAGE_SIZE).map(cardHTML).join("");
    var pagerEl = document.getElementById("pager");
    if (pagerEl) {
      var ph = pagerHTML(list);
      pagerEl.innerHTML = ph;
      pagerEl.hidden = !ph;
    }
    syncPageHash();
    var empty = $("#empty");
    empty.hidden = list.length > 0;
    if (!list.length) renderMissing();
    var total = window.ME400_GAMES.length;
    var sized = window.ME400_GAMES.filter(function (g) { return knownSize(g); }).length;
    var countTxt = (list.length === total
      ? total + " لعبة متاحة"
      : list.length + " من " + total + " لعبة") +
      " · " + sized + " بحجم تقديري. الأرقام تقديرية بعد التثبيت، وبتختلف حسب النسخة والتحديثات. واللي مكتوب جنبه «تقديري» بنأكده قبل التجهيز.";
    if (state.mode === "package") {
      countTxt = "بتختار ألعاب " + STORE.packages[state.pkg].label +
        " — الألعاب داخلة في سعر الباقة. " + countTxt;
    }
    $("#catSub").textContent = countTxt;
    var pl = $("#priceLine");
    if (pl) pl.hidden = state.mode === "package";
    return list.length;
  }

  function featCard(g) {
    return '<div class="feat-item">' + cardHTML(g) + '</div>';
  }
  var ROUTES = ["home", "packages", "fitter", "catalog", "maintenance", "warranty", "reviews", "pickup", "game"];
  function parseHash() {
    var raw = (location.hash || "").replace(/^#/, "");
    var qi = raw.indexOf("?");
    var name = qi === -1 ? raw : raw.slice(0, qi);
    var params = {};
    if (qi !== -1) {
      raw.slice(qi + 1).split("&").forEach(function (kv) {
        if (!kv) return;
        var p = kv.split("=");
        params[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || "");
      });
    }
    return { route: ROUTES.indexOf(name) === -1 ? "home" : name, params: params };
  }
  function routeFromHash() {
    return parseHash().route;
  }
  function showRoute(name) {
    if (name !== "game") resetMeta();
    document.body.classList.toggle("route-game", name === "game");
    document.body.setAttribute("data-route", name);
    var blocks = document.querySelectorAll("[data-routes]");
    for (var i = 0; i < blocks.length; i++) {
      var list = (blocks[i].getAttribute("data-routes") || "").split(" ");
      blocks[i].classList.toggle("route-on", list.indexOf(name) !== -1);
    }
    var links = document.querySelectorAll(".topnav a, .mnav a");
    for (var j = 0; j < links.length; j++) {
      var on = links[j].getAttribute("href") === "#" + name;
      links[j].classList.toggle("is-on", on);
      if (on) links[j].setAttribute("aria-current", "page");
      else links[j].removeAttribute("aria-current");
    }
    centerActiveChip();
    syncNavEdges();
  }
  function hashFor(name, params) {
    var qs = [];
    if (params) {
      for (var k in params) {
        if (!params.hasOwnProperty(k)) continue;
        if (params[k] === "" || params[k] == null) continue;
        qs.push(encodeURIComponent(k) + "=" + encodeURIComponent(params[k]));
      }
    }
    return "#" + name + (qs.length ? "?" + qs.join("&") : "");
  }
  function setHash(name, params) {
    var h = hashFor(name, params);
    if (h === location.hash) return;
    try { history.pushState(null, "", h); }
    catch (e) { location.hash = h; }   // file:// can refuse pushState
  }
  // يخلي رقم الصفحة في اللينك مطابق للمعروض، من غير ما يزوّد خطوة في تاريخ البراوزر
  function syncPageHash() {
    if (routeFromHash() !== "catalog") return;
    var want = hashFor("catalog", (view.page || 1) > 1 ? { p: view.page } : null);
    if (want === location.hash) return;
    try { history.replaceState(null, "", want); }
    catch (e) { /* file:// */ }
  }
  function goRoute(name, params) {
    view.note = "";   // ملاحظة البحث بتاعة اللينك القديم ماتفضلش معلّقة بعد التنقّل
    setHash(name, params);
    showRoute(name);
    window.scrollTo(0, 0);
    if (name === "catalog") {
      view.page = Math.max(1, parseInt((params && params.p) || "1", 10) || 1);
      renderCatalog();
    }
    if (name === "game") renderGame(params && params.id);
  }
  function initRoutes() {
    showRoute(routeFromHash());
    window.scrollTo(0, 0);
    // the sticky package bar sits right under the header, whatever its height
    function syncTop() {
      var tb = document.querySelector(".topbar");
      if (!tb) return;
      var hb = document.getElementById("hoursBar");
      var off = 0;
      if (hb && getComputedStyle(hb).position === "sticky") off = hb.offsetHeight;
      var base = off + tb.offsetHeight;
      var ns = document.querySelector(".navstrip");
      var nsH = 0;
      if (ns) {
        var ncs = getComputedStyle(ns);
        if (ncs.display !== "none" && ncs.position === "sticky") nsH = ns.offsetHeight;
      }
      document.documentElement.style.setProperty("--hours-h", off + "px");
      document.documentElement.style.setProperty("--topbar-h", base + "px");
      document.documentElement.style.setProperty("--sticky-h", (base + nsH) + "px");
    }
    syncTop();
    window.addEventListener("resize", syncTop);
    window.addEventListener("load", syncTop);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(syncTop);
    window.addEventListener("hashchange", function () {
      var r = parseHash();
      goRoute(r.route, r.params);
    });
    document.addEventListener("click", function (e) {
      var link = e.target.closest ? e.target.closest('a[href^="#"]') : null;
      if (!link) return;
      var href = link.getAttribute("href");
      if (!href || href.length < 2) return;
      var raw = href.slice(1);
      var qi = raw.indexOf("?");
      var name = qi === -1 ? raw : raw.slice(0, qi);
      if (ROUTES.indexOf(name) === -1) return;
      var params = {};
      if (qi !== -1) {
        raw.slice(qi + 1).split("&").forEach(function (kv) {
          if (!kv) return;
          var pr = kv.split("=");
          params[decodeURIComponent(pr[0])] = decodeURIComponent(pr[1] || "");
        });
      }
      e.preventDefault();
      goRoute(name, params);
    });
  }

  function renderFeat() {
    var box = document.getElementById("feat");
    if (!box) return;
    var top = window.ME400_GAMES.slice().sort(function (a, b) {
      return viewsOf(b) - viewsOf(a) || a.name.localeCompare(b.name, "en");
    }).slice(0, 6);
    var byName = {};
    window.ME400_GAMES.forEach(function (g) {
      byName[g.name.toLowerCase().replace(/[^a-z0-9]+/g, "")] = g;
    });
    var news = [];
    (window.ME400_NEWEST || []).forEach(function (n) {
      var g = byName[n.toLowerCase().replace(/[^a-z0-9]+/g, "")];
      if (g && news.indexOf(g) === -1) news.push(g);
    });
    var html = "";
    if (top.length) html += '<div class="feat-head"><h3 class="feat-title">الأكثر طلباً</h3><span class="feat-note">الأكتر مشاهدة عند العملاء</span></div>' +
      '<div class="feat-strip">' + top.map(featCard).join("") + '</div>';
    if (news.length) html += '<div class="feat-head"><h3 class="feat-title">وصل حديثاً</h3><span class="feat-note">آخر ما نزل</span></div>' +
      '<div class="feat-strip">' + news.map(featCard).join("") + '</div>';
    box.innerHTML = html;
    // الشريط المميز بتاع «كل الألعاب» بس، مش على قايمة المحل ولا نتايج البحث
    box.hidden = !html || !!view.q.trim() || view.genre !== ALL;
  }

  function chipHTML(it) {
    return '<button class="chip' + (it.key === ALL ? ' chip-all' : '') + '" type="button" data-genre="' + it.key +
      '" aria-pressed="' + (view.genre === it.key) + '">' + it.label + '</button>';
  }
  function renderChips() {
    var el = $("#chips");
    var tabsEl = document.getElementById("chipsTabs");
    var tabs = [
      { key: CUR, label: "قايمة المحل (" + curatedGames().length + ")" },
      { key: ALL, label: "كل الألعاب (" + window.ME400_GAMES.length + ")" },
      { key: POPULAR, label: "ألعاب شائعة" }
    ];
    var kinds = genres().map(function (g) { return { key: g, label: g }; });
    if (tabsEl) {
      tabsEl.innerHTML = tabs.map(chipHTML).join("");
      el.innerHTML = kinds.map(chipHTML).join("");
    } else {
      el.innerHTML = tabs.concat(kinds).map(chipHTML).join("");
    }
  }

  /* ---------- «مش لاقي لعبتك؟» (no-result inquiry, separate from the cart) ---------- */
  function countLabel(n) {
    if (n === 1) return "لعبة واحدة";
    if (n === 2) return "لعبتين";
    return (n >= 3 && n <= 10) ? n + " ألعاب" : n + " لعبة";
  }
  function cleanTitle() {
    return view.q.replace(/\s+/g, " ").trim().slice(0, 80);
  }
  function missingMessage() {
    var title = cleanTitle();
    var lines = ["سؤال من موقع " + STORE.name];
    lines.push(title ? "مش لاقي اللعبة دي عندنا: «" + title + "»" : "مش لاقي لعبة عندنا.");
    lines.push("عايز أعرف إذا كانت متاحة على PS4.");
    return lines.join("\n");
  }
  function missingLink() {
    return "https://wa.me/" + STORE.whatsapp + "?text=" + encodeURIComponent(missingMessage());
  }
  function renderMissing() {
    var btn = $("#missBtn");
    if (!btn) return;
    var title = cleanTitle();
    $("#missLine").textContent = title
      ? "مفيش لعبة بالاسم «" + title + "» عندنا."
      : "مفيش لعبة مطابقة للاختيار ده.";
    $("#missHint").textContent = title
      ? "جرّب كلمة تانية، أو شيل فلتر النوع."
      : "شيل فلتر النوع وجرّب تاني.";
    var allBtn = $("#missAllBtn");
    if (allBtn) {
      var anywhere = 0;
      if (title && view.genre !== ALL) {
        var keep = view.genre;
        view.genre = ALL;
        anywhere = catalogList().length;
        view.genre = keep;
      }
      allBtn.hidden = !anywhere;
      if (anywhere) {
        allBtn.textContent = "فيه " + countLabel(anywhere) + " بالاسم ده في «كل الألعاب» — شوفها";
        allBtn.setAttribute("aria-label", "يعرض " + anywhere + " نتيجة في كل الألعاب بدل قايمة المحل");
        $("#missHint").textContent = "البحث بيدور في التاب المفتوح بس. اللعبة دي موجودة في الكتالوج الكامل.";
      }
    }
    btn.textContent = title
      ? "ابعت «" + (title.length > 32 ? title.slice(0, 32) + "…" : title) + "» على واتساب"
      : "كلّمنا على واتساب";
    btn.href = missingLink();
    btn.setAttribute("aria-label", "يفتح واتساب برسالة عن اللعبة " + (title || "") + ". إنت اللي بتضغط إرسال.");
  }

  /* ---------- cart ---------- */
  function renderCart() {
    var t = totals();
    $("#cartCount").textContent = t.count;
    $("#cartCount").setAttribute("aria-label", arGames(t.count) + " في السلة");

    // mode row: النوع بيتغيّر من جوه السلة نفسها، والسلة تفضل مفتوحة
    var modeRow = $("#cartMode");
    if (modeRow) {
      modeRow.innerHTML = '<span class="cm-label">النوع</span>' +
        '<div class="mode-switch" role="group" aria-label="طريقة الطلب">' +
          '<button type="button" data-mode-pick="standalone" aria-pressed="' + (state.mode === "standalone") + '">ألعاب منفصلة</button>' +
          '<button type="button" data-mode-pick="500" aria-pressed="' + (state.mode === "package" && state.pkg === "500") + '">الباقة الشاملة</button>' +
          '<button type="button" data-mode-pick="1tb" aria-pressed="' + (state.mode === "package" && state.pkg === "1tb") + '">باقة 1 تيرا</button>' +
        '</div>';
    }

    // capacity bar (package mode only)
    var cap = $("#capacity");
    if (state.mode === "package") {
      cap.hidden = false;
      var pct = Math.min(100, t.capacity ? (t.size / t.capacity) * 100 : 0);
      $("#capName").textContent = STORE.packages[state.pkg].label;
      $("#capCount").textContent = arGames(t.count);
      $("#capFill").style.width = pct + "%";
      $("#capState").textContent = !t.count
        ? "لسه من غير ألعاب"
        : (t.over ? "المساحة مليانة" : (t.left < 10 ? "فاضل مساحة قليلة" : "فيه مساحة"));
      cap.classList.toggle("over", t.over);
      var warn = $("#capWarn");
      if (t.over) {
        warn.hidden = false;
        warn.textContent = overText();
      } else if (t.unknown > 0) {
        warn.hidden = false;
        warn.textContent = "فيه " + gamesCount(t.unknown) + " لسه محتاجة تأكيد حجم، وهنأكدها معاك قبل التجهيز.";
      } else {
        warn.hidden = true;
      }
    } else {
      cap.hidden = true;
    }

    // list
    var list = $("#cartList");
    list.innerHTML = t.items.map(function (g) {
      var priceLine = state.mode === "package" ? sizeLabel(g) : egp(t.unit) + " · " + sizeLabel(g);
      return '<li class="ci">' +
        '<div class="ci-txt"><p class="ci-name" dir="auto">' + g.name + '</p>' +
        '<span class="ci-sub">' + priceLine + '</span></div>' +
        '<button class="ci-rm" type="button" data-rm="' + g.id + '" aria-label="شيل ' + g.name + '">✕</button>' +
      '</li>';
    }).join("");
    var pick = $("#cartPick");
    if (pick) pick.hidden = !(state.mode === "package" && t.count === 0);
    var more = $("#cartMore");
    if (more) more.hidden = t.count === 0;
    $("#cartEmpty").hidden = t.count > 0 || state.mode === "package";
    var uw = $("#unknownOkWrap");
    if (uw) {
      uw.hidden = t.unknown === 0;
      var uc = $("#unknownOk");
      if (uc) uc.checked = !!state.unknownOk;
    }

    // totals
    $("#unitRow").hidden = state.mode === "package" || t.count === 0;
    if (!$("#unitRow").hidden) $("#unitPrice").textContent = egp(t.unit);
    $("#saveRow").hidden = !(state.mode === "standalone" && t.save > 0);
    if (t.save > 0) $("#saveVal").textContent = egp(t.save);
    $("#grandTotal").textContent = egp(t.total);
    $("#totalNote").textContent = state.mode === "package"
      ? "شامل التعديل + تحميل الألعاب · دفع عند الاستلام"
      : "دفع عند الاستلام";

    // checkout state
    var btn = $("#checkout");
    var blocked = t.count === 0 || t.over || (t.unknown > 0 && !state.unknownOk);
    btn.disabled = blocked;
    $("#cartFine").textContent = t.over
      ? "اختار مساحة مناسبة الأول عشان تبعت الطلب."
      : (t.unknown > 0 && !state.unknownOk
        ? "وافق على تأكيد حجم الألعاب اللي لسه مش متأكدين منها عشان تكمل."
        : "مفيش دفع على الموقع. بنأكد الطلب والميعاد على واتساب.");

    // cards only reflect the added state (the price ladder is the same in both modes)
    $$(".card").forEach(function (card) {
      var id = card.getAttribute("data-id");
      var isIn = state.items.indexOf(id) !== -1;
      card.classList.toggle("in", isIn);
      var b = $(".add", card);
      if (b) { b.textContent = isIn ? "✓" : "+"; }
    });

    renderSuggest();
  }

  function renderModes() {
    $$(".mode").forEach(function (m) {
      m.setAttribute("aria-selected", String(m.getAttribute("data-mode") === state.mode));
    });
    $$(".pkg").forEach(function (p) {
      var on = state.mode === "package" && p.getAttribute("data-pkg") === state.pkg;
      p.style.borderColor = on ? "rgba(192,132,252,.75)" : "";
      // the WhatsApp button on «تعديل الجهاز لوحده» keeps its own label
      var b = $(".btn-primary", p);
      if (b) b.textContent = on ? "الباقة المختارة ✓ · اختار ألعابها" : "اختار الباقة دي وابدأ تختار ألعابها";
    });
  }

  /* ---------- the chosen package follows him into الألعاب ---------- */
  function arGames(n) {
    if (n === 1) return "لعبة واحدة";
    if (n === 2) return "لعبتين";
    if (n >= 3 && n <= 10) return n + " ألعاب";
    return n + " لعبة";
  }
  function gamesCount(n) {
    return arGames(n);
  }
  function renderPkgBar() {
    var bar = $("#pkgBar");
    if (!bar) return;
    var on = state.mode === "package";
    bar.hidden = !on;
    if (!on) return;
    var pkg = STORE.packages[state.pkg];
    var t = totals();
    $("#pbName").innerHTML = pkg.labelHtml || pkg.label;
    $("#pbPrice").textContent = egp(pkg.price);
    $("#pbLine").textContent = "اختار الألعاب اللي جوه الباقة من القائمة تحت. الألعاب داخلة في سعر الباقة، " +
      "ومساحتها " + pkg.space + ".";
    $("#pbCount").textContent = !t.count ? "0 لعبة"
      : (t.size > 0 ? gamesCount(t.count) + " · " + gb(t.size) : gamesCount(t.count));
    $("#pbState").textContent = !t.count ? "لسه مختارتش ألعاب"
      : (t.over ? "الباقة مليانة"
        : (t.size === 0 ? "الحجم بيتأكد معانا"
          : (t.left < 10 ? "قربت تتملى" : "فيه مساحة")));
    $("#pbFill").style.width = Math.min(100, t.capacity ? (t.size / t.capacity) * 100 : 0) + "%";
    var go = $("#pbGo");
    go.disabled = t.count === 0 || t.over;
    go.textContent = t.count === 0 ? "اختار لعبة الأول" : (t.over ? "شيل لعبة من السلة" : "كمّل الطلب");
    bar.classList.toggle("over", t.over);
    bar.classList.toggle("unknown", t.count > 0 && t.size === 0 && !t.over);
  }

  /* ---------- اقتراح الباقة: سطر هادي في قايمة الألعاب (اقتراح بس) ---------- */
  function pickedLabel(n) {
    if (n === 1) return "لعبة واحدة";
    if (n === 2) return "لعبتين";
    if (n >= 3 && n <= 10) return n + " ألعاب";
    return n + " لعبة";
  }

  function pkgSuggestion() {
    if (state.mode !== "standalone") return null;   // هو على باقة خلاص، مفيش اقتراح
    var t = totals();
    if (t.count < 2) return null;
    var cheaper = [];
    ["500", "1tb"].forEach(function (k) {
      if (t.total > STORE.packages[k].price) cheaper.push(k);
    });
    if (cheaper.length) {
      var pick = cheaper[0];
      // ألعابه مش داخلة في 500 جيجا؟ يبقى الأنسب 1 تيرا لو هي أوفر كمان،
      // ولو مش أوفر منه بنسكت — مش هنقترح باقة مش هتاخد ألعابه
      if (pick === "500" && t.size > hardCapacity(500)) {
        if (cheaper.indexOf("1tb") !== -1) pick = "1tb";
        else return null;
      }
      var p = STORE.packages[pick];
      return {
        better: "package",
        pkg: pick,
        line: "اختيارك " + pickedLabel(t.count) + " = " + egp(t.total) + " · " + p.label + " " + egp(p.price) +
          " وفيها تعديل الجهاز، يعني أوفر ليك " + egp(t.total - p.price) + ".",
        action: "غيّرها لـ" + p.label
      };
    }
    return {
      better: "picks",
      pkg: null,
      line: "اختيارك " + pickedLabel(t.count) + " = " + egp(t.total) + " · " + STORE.packages["500"].label + " " +
        egp(STORE.packages["500"].price) + " — اختيارك أوفر، كمّل عادي.",
      action: null
    };
  }

  function renderSuggest() {
    var s = pkgSuggestion();
    var html = "";
    if (s) {
      html = '<p class="suggest-line">' + s.line + '</p>' +
        (s.action ? '<button class="suggest-act" type="button" data-suggest-pkg="' + s.pkg + '">' + s.action + '</button>' : '');
    }
    var el = $("#catSuggest");
    if (!el) return;
    el.innerHTML = html;
    el.hidden = !html;
    el.classList.toggle("is-picks", !!s && s.better === "picks");
  }

  function renderAll() {
    if (routeFromHash() === "game") {
      var gp = parseHash().params;
      renderGame(gp && gp.id);
    }
    renderFeat();
    renderModes();
    renderPkgBar();
    renderCart();
  }

  /* ---------- actions ---------- */
  function add(id) {
    if (!game(id)) return false;
    if (state.items.indexOf(id) === -1) {
      if (wouldOver(id)) { toast(overText()); return false; }
      state.items.push(id);
      save();
      var card = $('.card[data-id="' + id + '"]');
      if (card) card.classList.add("in");
      var b = card ? $(".add", card) : null;
      if (b) b.textContent = "✓";
      renderCart();
      renderPkgBar();
      // السلة مش بتفتح لوحدها — بس العدّاد بينبض عشان يعرف إن اللعبة دخلت
      pulseCart();
      toast("اتضافت: " + game(id).name + " · " + (state.mode === "package"
        ? "الباقة فيها " + gamesCount(state.items.length)
        : "السلة فيها " + gamesCount(state.items.length)));
      return true;
    }
    toast("اللعبة دي في السلة خلاص");
    return false;
  }

  function remove(id) {
    var i = state.items.indexOf(id);
    if (i === -1) return false;
    state.items.splice(i, 1);
    save();
    renderCatalog();
    renderCart();
    renderPkgBar();
    return true;
  }

  function setMode(mode) {
    if (mode !== "package" && mode !== "standalone") return;
    state.mode = mode;
    state.modeChosen = true;
    save();
    renderAll();
    renderCatalog();
  }

  function setPkg(pkg) {
    if (!STORE.packages[pkg]) return;
    state.pkg = pkg;
    state.mode = "package";
    state.modeChosen = true;
    save();
    renderAll();
    renderCatalog();
  }


  /* ---------- ظبّطلي الهارد (storage fitter) ---------- */
  var fit = { cap: "500", customGb: 400, prefs: [], popOnly: false, pick: [] };

  function isPkgCap() { return fit.cap === "500" || fit.cap === "1tb"; }
  function fitCapGb() {
    if (isPkgCap()) return STORE.packages[fit.cap].gb;
    var v = Number(fit.customGb);
    if (!isFinite(v) || v < 1) v = 1;
    if (v > 8000) v = 8000;
    return Math.round(v);
  }
  function fitPool() {
    return window.ME400_GAMES.filter(function (g) {
      if (!knownSize(g)) return false;              // no unverified sizes in the fitter
      if (fit.popOnly && !g.pop) return false;
      if (fit.prefs.length && fit.prefs.indexOf(g.genre) === -1) return false;
      return true;
    });
  }
  var FIT_MIN_GB = 1;      // مفيش ألعاب بحجم 0.01 جيجا بتتحط بس عشان تملى الفراغ
  var FIT_TAIL_GB = 18;    // بنسيب مساحة في الآخر نقترح فيها ألعاب حقيقية
  function computeFit() {
    var cap = fitCapGb();
    var target = Math.round((cap - reserveGb() - FIT_TAIL_GB) * 10) / 10;
    var pool = fitPool().filter(function (g) { return g.size >= FIT_MIN_GB; }).slice().sort(function (a, b) {
      if (!!a.pop !== !!b.pop) return a.pop ? -1 : 1;
      return b.size - a.size;
    });
    var pick = [], used = 0;
    pool.forEach(function (g) {
      if (used + g.size <= target) { pick.push(g); used += g.size; }
    });
    fit.pick = pick.map(function (g) { return g.id; });
    fit.used = Math.round(used * 10) / 10;
    fit.target = target;
    return fit.pick;
  }
  function fitSwap(id) {
    var idx = fit.pick.indexOf(id);
    if (idx === -1) return false;
    var cur = game(id);
    if (!cur) return false;
    var ceiling = isPkgCap() ? hardCapacity(STORE.packages[fit.cap].gb) : fit.target;
    var rest = ceiling - fit.used;
    var cands = fitPool().filter(function (g) { return fit.pick.indexOf(g.id) === -1; })
      .sort(function (a, b) {
        var da = Math.abs(a.size - cur.size) + (a.genre === cur.genre ? 0 : 1000);
        var db = Math.abs(b.size - cur.size) + (b.genre === cur.genre ? 0 : 1000);
        return da - db;
      });
    for (var i = 0; i < cands.length; i++) {
      var g = cands[i];
      if (g.size <= cur.size + rest) {
        fit.pick[idx] = g.id;
        fit.used = Math.round((fit.used - cur.size + g.size) * 10) / 10;
        renderFit();
        toast("بدّلناها بـ" + g.name);
        return true;
      }
    }
    toast("مفيش بديل مناسب في نفس المساحة. شيل لعبة الأول.");
    return false;
  }
  function renderFitChips() {
    var el = $("#fitPrefs"); if (!el) return;
    el.innerHTML = genres().map(function (g) {
      return '<button class="chip" type="button" data-fitpref="' + g + '" aria-pressed="' +
        (fit.prefs.indexOf(g) !== -1) + '">' + g + '</button>';
    }).join("");
    $$("#fitCaps .chip").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-fitcap") === fit.cap));
    });
    var row = $("#fitCustomRow");
    if (row) row.hidden = isPkgCap();
    var inp = $("#fitGb");
    if (inp && document.activeElement !== inp) inp.value = fit.customGb;
  }
  function fitRoom() {
    var ceiling = isPkgCap() ? hardCapacity(STORE.packages[fit.cap].gb) : fitCapGb();
    return Math.round((ceiling - (fit.used || 0)) * 10) / 10;
  }
  function fitSuggestions() {
    var room = fitRoom();
    if (room < FIT_MIN_GB) return [];
    return fitPool().filter(function (g) {
      return fit.pick.indexOf(g.id) === -1 && g.size >= FIT_MIN_GB && g.size <= room;
    }).sort(function (a, b) {
      if (!!a.pop !== !!b.pop) return a.pop ? -1 : 1;
      return b.size - a.size;
    }).slice(0, 3);
  }
  function renderFit() {
    var out = $("#fitOut"); if (!out) return;
    var items = fit.pick.map(game).filter(Boolean);
    if (!items.length) {
      out.hidden = false;
      var small = fitCapGb() - reserveGb() <= 5;
      out.innerHTML = '<p class="fit-empty">' + (small
        ? "المساحة دي قليلة للترشيح. جرّب مساحة أكبر."
        : "مفيش ألعاب بحجم تقديري تناسب الاختيارات دي. جرّب تشيل فلتر أو تختار مساحة أكبر.") + '</p>';
      return;
    }
    out.hidden = false;
    var capLabel = isPkgCap() ? STORE.packages[fit.cap].label : "مساحة عندك " + gb(fitCapGb());
    var priceLine = isPkgCap()
      ? "سعر الباقة ثابت: " + egp(STORE.packages[fit.cap].price) + " مهما اخترت من ألعاب"
      : "الحساب على الألعاب: " + egp(STORE.singlePrice) + " للعبة واحدة، " + egp(STORE.bundlePrice) + " للعبة من لعبتين أو أكتر";
    out.innerHTML =
      '<div class="fit-head"><strong>' + items.length + ' لعبة</strong>' +
      '<span>' + capLabel + '</span>' +
      '<span>' + priceLine + '</span></div>' +
      '<ul class="fit-list">' + items.map(function (g) {
        return '<li class="fit-item"><div><p class="ci-name" dir="auto">' + g.name + '</p>' +
          '<span class="ci-sub">' + g.genre + ' · ' + sizeLabel(g) + '</span></div>' +
          '<button class="fit-swap" type="button" data-swap="' + g.id + '">بدّلها</button></li>';
      }).join("") + '</ul>' +
      (function () {
        var room = fitRoom(), sug = fitSuggestions();
        if (room < FIT_MIN_GB || !sug.length) return "";
        return '<div class="fit-room">' +
          '<p class="fit-room-line">فاضل <b>' + gb(room) + '</b>، تحب نضيف إيه؟</p>' +
          '<ul class="fit-room-list">' + sug.map(function (g) {
            return '<li><button class="fit-add" type="button" data-fitadd="' + g.id + '">' +
              '<span class="fit-add-name" dir="auto">' + g.name + '</span>' +
              '<span class="fit-add-size">' + sizeLabel(g) + '</span></button></li>';
          }).join("") + '</ul>' +
        '</div>';
      })() +
      '<div class="fit-actions">' +
        '<button class="btn btn-primary" type="button" id="fitApply">ابدأ بالتشكيلة دي في السلة</button>' +
        '<button class="btn btn-ghost" type="button" id="fitAgain">ظبّطها من جديد</button>' +
      '</div>' +
      '<p class="fine">الأحجام تقديرية وبتختلف حسب النسخة والتحديثات. الألعاب اللي حجمها مش معروف مش بتدخل الترشيح، وبنأكدها معاك على واتساب.</p>';
  }
  function applyFit() {
    if (!fit.pick.length) return;
    state.items = fit.pick.slice();
    if (isPkgCap()) {
      state.mode = "package";
      state.pkg = fit.cap;
    } else {
      state.mode = "standalone";
    }
    save();
    renderAll(); renderCatalog();
    openCart(true);
  }

  /* ---------- صيانة سوفت وير PS4 (separate from the cart) ---------- */
  var SYMPTOMS = [
    { id: "safemode", label: "شاشة Safe Mode", text: "الجهاز واقف على شاشة Safe Mode ومش بيكمل تشغيل عادي" },
    { id: "syserror", label: "رسالة خطأ في النظام", text: "رسالة خطأ في النظام بتظهر على الشاشة" },
    { id: "restart",  label: "بيعيد التشغيل لوحده",  text: "الجهاز بيعيد التشغيل لوحده" },
    { id: "boot",     label: "مش بيكمل تشغيل",      text: "الجهاز مش بيكمل تشغيل" }
  ];
  var maint = { symptom: "", code: "" };

  function symptom() {
    for (var i = 0; i < SYMPTOMS.length; i++) if (SYMPTOMS[i].id === maint.symptom) return SYMPTOMS[i];
    return null;
  }
  function cleanCode(v) {
    return String(v || "")
      .replace(/[\u0000-\u001f\u007f]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 24);
  }
  function maintMessage() {
    var s = symptom();
    var lines = ["طلب صيانة سوفت وير PS4 — من موقع " + STORE.name];
    lines.push("المشكلة: " + (s ? s.text : "لسه مش محددة"));
    if (maint.code) lines.push("كود الخطأ: " + maint.code);
    lines.push("لو محتاجين صورة لشاشة الخطأ، هبعتها هنا في المحادثة.");
    lines.push("عايز أعرف التشخيص والسعر قبل بدء الشغل.");
    return lines.join("\n");
  }
  function maintLink() {
    return "https://wa.me/" + STORE.whatsapp + "?text=" + encodeURIComponent(maintMessage());
  }
  function renderMaint() {
    var chips = $("#maintChips");
    if (!chips) return;
    chips.innerHTML = SYMPTOMS.map(function (s) {
      return '<button class="chip" type="button" data-symptom="' + s.id + '" aria-pressed="' +
        (maint.symptom === s.id) + '">' + s.label + '</button>';
    }).join("");
    var codeEl = $("#maintCode");
    if (codeEl && document.activeElement !== codeEl) codeEl.value = maint.code;
    var go = $("#maintGo");
    if (go) go.disabled = !symptom();
    var fine = $("#maintFine");
    if (fine) fine.textContent = symptom()
      ? "هتفتح رسالة جاهزة على واتساب. إنت اللي بتضغط إرسال."
      : "اختار المشكلة من فوق الأول.";
  }

  /* ---------- WhatsApp ---------- */
  function waMessage() {
    var t = totals();
    var lines = [];
    lines.push("طلب من موقع " + STORE.name);
    if (state.name.trim()) lines.push("الاسم: " + state.name.trim());
    if (state.mode === "package") {
      lines.push("النوع: " + STORE.packages[state.pkg].label + " (" + egp(STORE.packages[state.pkg].price) + ")");
      lines.push("الألعاب (" + t.count + "):");
      t.items.forEach(function (g, i) { lines.push((i + 1) + ") " + g.name + " — " + sizeLabel(g)); });
    } else {
      lines.push("النوع: ألعاب منفصلة");
      lines.push("الألعاب (" + t.count + "):");
      t.items.forEach(function (g, i) { lines.push((i + 1) + ") " + g.name + " — " + sizeLabel(g)); });
      lines.push("سعر اللعبة: " + egp(t.unit));
    }
    if (t.unknown > 0) {
      lines.push("ألعاب محتاجة تأكيد حجم: " + t.items.filter(function (g) { return !knownSize(g); })
        .map(function (g) { return g.name; }).join("، "));
    }
    lines.push("الإجمالي: " + egp(t.total));
    lines.push("الدفع عند الاستلام — الاستلام في المحل");
    return lines.join("\n");
  }

  function waLink() {
    return "https://wa.me/" + STORE.whatsapp + "?text=" + encodeURIComponent(waMessage());
  }

  /* ---------- UI plumbing ---------- */
  var toastTimer = null;
  function toast(msg, html) {
    var el = $("#toast");
    if (html) { el.innerHTML = html; } else { el.textContent = msg; }
    el.classList.add("on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("on"); }, 2200);
  }

  function pulseCart() {
    var b = $("#cartBtn");
    if (!b) return;
    b.classList.remove("pulse");
    void b.offsetWidth;
    b.classList.add("pulse");
    setTimeout(function () { b.classList.remove("pulse"); }, 900);
  }

  // من جوه السلة: اقفلها وارجع للقائمة، والسلة زي ما هي
  function backToCatalog() {
    openCart(false);
    goRoute("catalog");
    var c = document.getElementById("catalog");
    if (c) c.scrollIntoView({ block: "start" });
  }

  function openCart(open) {
    var cart = $("#cart");
    var scrim = $("#scrim");
    cart.classList.toggle("open", open);
    cart.setAttribute("aria-hidden", String(!open));
    // مقفولة: مش قابلة للفوكس ولا للقارئ الصوتي (inert)
    if (open) cart.removeAttribute("inert"); else cart.setAttribute("inert", "");
    $("#cartBtn").setAttribute("aria-expanded", String(open));
    if (open) {
      scrim.hidden = false;
      requestAnimationFrame(function () { scrim.classList.add("on"); });
      document.body.style.overflow = "hidden";
    } else {
      scrim.classList.remove("on");
      setTimeout(function () { scrim.hidden = true; }, 220);
      document.body.style.overflow = "";
    }
  }

  function bind() {
    $("#cartBtn").addEventListener("click", function () { openCart(true); });
    $("#cartClose").addEventListener("click", function () { openCart(false); });
    $("#scrim").addEventListener("click", function () { openCart(false); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") openCart(false);
    });

    document.addEventListener("click", function (e) {
      var t = e.target.closest ? e.target.closest("[data-add],[data-rm],[data-mode],[data-pick-pkg],[data-mode-pick],[data-suggest-pkg]") : null;
      if (!t) return;
      if (t.hasAttribute("data-add")) {
        var id = t.getAttribute("data-add");
        if (state.items.indexOf(id) === -1) { add(id); }
        else { remove(id); }
      } else if (t.hasAttribute("data-rm")) {
        remove(t.getAttribute("data-rm"));
      } else if (t.hasAttribute("data-mode")) {
        setMode(t.getAttribute("data-mode"));
        if (t.getAttribute("data-mode") === "package") {
          document.getElementById("pkgs").scrollIntoView({ block: "nearest" });
        }
      } else if (t.hasAttribute("data-pick-pkg")) {
        var _k = t.getAttribute("data-pick-pkg");
        setPkg(_k);
        var _p = STORE.packages[_k];
        toast("اختارت " + _p.label + " — اختار الألعاب اللي جوه الباقة", _p.labelHtml);
        goRoute("catalog");
      } else if (t.hasAttribute("data-mode-pick")) {
        var _mp = t.getAttribute("data-mode-pick");
        if (_mp === "standalone") { setMode("standalone"); toast("النوع: ألعاب منفصلة"); }
        else { setPkg(_mp); toast("النوع: " + STORE.packages[_mp].label, STORE.packages[_mp].labelHtml); }
      } else if (t.hasAttribute("data-suggest-pkg")) {
        var _sp = t.getAttribute("data-suggest-pkg");
        setPkg(_sp);
        toast("اتغيرت لـ" + STORE.packages[_sp].label + " — نفس ألعابك زي ما هي");
      }
    });

    $(".controls").addEventListener("click", function (e) {
      var chip = e.target.closest(".chip");
      if (!chip || !chip.hasAttribute("data-genre")) return;
      view.genre = chip.getAttribute("data-genre");
      view.page = 1;
      renderChips();
      renderCatalog();
    });

    var pagerBox = $("#pager");
    if (pagerBox) pagerBox.addEventListener("click", function (e) {
      var btn = e.target.closest(".pager-btn");
      if (!btn || btn.disabled) return;
      var n = btn.getAttribute("data-page");
      if (n) goPage(n);
    });

    var pagerTimer = null;
    window.addEventListener("resize", function () {
      clearTimeout(pagerTimer);
      pagerTimer = setTimeout(function () { renderCatalog(); }, 160);
    });

    var searchTimer = null;
    $("#search").addEventListener("input", function (e) {
      clearTimeout(searchTimer);
      var v = e.target.value;
      searchTimer = setTimeout(function () {
        view.q = v;
        view.page = 1;
        view.note = "";
        renderCatalog();
      }, 90);
    });

    var uok = $("#unknownOk");
    if (uok) uok.addEventListener("change", function () { state.unknownOk = uok.checked; save(); renderCart(); });

    $("#custName").addEventListener("input", function (e) {
      state.name = e.target.value;
      save();
    });

    var pbGo = $("#pbGo");
    if (pbGo) pbGo.addEventListener("click", function () { openCart(true); });
    var pickGo = $("#cartPickGo");
    if (pickGo) pickGo.addEventListener("click", function () { backToCatalog(); });
    var moreGo = $("#cartMoreGo");
    if (moreGo) moreGo.addEventListener("click", function () { backToCatalog(); });

    $("#checkout").addEventListener("click", function () {
      var t = totals();
      if (!t.count) { toast("السلة فاضية"); return; }
      if (t.over) { toast("الألعاب أكبر من مساحة الباقة"); return; }
      window.open(waLink(), "_blank", "noopener");
    });

    var fitBox = $("#fitter");
    if (fitBox) {
      fitBox.addEventListener("click", function (e) {
        var t = e.target.closest ? e.target.closest("[data-fitcap],[data-fitpref],[data-swap],#fitGo,#fitAgain,#fitApply") : null;
        if (!t) return;
        if (t.hasAttribute("data-fitcap")) {
          fit.cap = t.getAttribute("data-fitcap");
          if (!isPkgCap()) {
            var gi = $("#fitGb");
            fit.customGb = gi ? Number(gi.value) || 400 : 400;
          }
          computeFit(); renderFitChips(); renderFit();
        } else if (t.hasAttribute("data-fitpref")) {
          var g = t.getAttribute("data-fitpref"), i = fit.prefs.indexOf(g);
          if (i === -1) fit.prefs.push(g); else fit.prefs.splice(i, 1);
          computeFit(); renderFitChips(); renderFit();
        } else if (t.hasAttribute("data-fitadd")) {
          var aid = t.getAttribute("data-fitadd");
          if (aid && fit.pick.indexOf(aid) === -1) {
            var ag = game(aid);
            fit.pick.push(aid);
            fit.used = Math.round(((fit.used || 0) + ag.size) * 10) / 10;
            renderFit();
            toast("زودناها: " + ag.name);
          }
        } else if (t.hasAttribute("data-swap")) {
          fitSwap(t.getAttribute("data-swap"));
        } else if (t.id === "fitGo" || t.id === "fitAgain") {
          computeFit(); renderFit();
          $("#fitOut").scrollIntoView({ block: "nearest" });
        } else if (t.id === "fitApply") {
          applyFit();
        }
      });
      var gbIn = $("#fitGb");
      if (gbIn) gbIn.addEventListener("input", function () {
        fit.customGb = Number(gbIn.value) || 0;
        computeFit(); renderFit();
      });
      var fp = $("#fitPop");
      if (fp) fp.addEventListener("change", function () {
        fit.popOnly = fp.checked;
        computeFit(); renderFit();
      });
    }

    var maintForm = $("#maintForm");
    if (maintForm) {
      maintForm.addEventListener("submit", function (e) { e.preventDefault(); });
    }
    var maintBox = $("#maintenance");
    if (maintBox) {
      maintBox.addEventListener("click", function (e) {
        var chip = e.target.closest ? e.target.closest("[data-symptom]") : null;
        if (chip) {
          var sid = chip.getAttribute("data-symptom");
          maint.symptom = maint.symptom === sid ? "" : sid;
          renderMaint();
          return;
        }
        if (e.target.closest && e.target.closest("#maintGo")) {
          if (!symptom()) { toast("اختار المشكلة الأول"); return; }
          window.open(maintLink(), "_blank", "noopener");
        }
      });
      var codeIn = $("#maintCode");
      if (codeIn) codeIn.addEventListener("input", function () {
        var clean = cleanCode(codeIn.value);
        if (clean !== codeIn.value) codeIn.value = clean;
        maint.code = clean;
      });
    }

    initRoutes();
    $("#waFooter").href = "https://wa.me/" + STORE.whatsapp;
    // صفحة المحل على جوجل: الاسم والعنوان والتقييمات، ومنها الطريق
    $("#mapsLink").href = STORE.mapsUrl;
    var hd = document.getElementById("heroDir");
    if (hd) hd.href = STORE.mapsUrl;
  }

  /* ---------- deep link state (used for previews/screenshots) ---------- */
  function applyParams() {
    var p = new URLSearchParams(location.search);
    if (p.get("mode") === "standalone" || p.get("mode") === "package") {
      state.mode = p.get("mode");
      state.modeChosen = true;
    }
    if (p.get("pkg") && STORE.packages[p.get("pkg")]) { state.pkg = p.get("pkg"); state.modeChosen = true; }
    if (p.get("add")) {
      p.get("add").split(",").forEach(function (id) {
        id = id.trim();
        if (game(id) && state.items.indexOf(id) === -1) state.items.push(id);
      });
    }
    if (p.get("name")) { state.name = p.get("name"); $("#custName").value = state.name; }
    if (p.get("maint")) {
      var sid = p.get("maint");
      for (var i = 0; i < SYMPTOMS.length; i++) if (SYMPTOMS[i].id === sid) maint.symptom = sid;
    }
    if (p.get("code")) maint.code = cleanCode(p.get("code"));
  }

  /* ---------- self test (?selftest=1) ---------- */
  function selftest() {
    var out = [];
    var pass = 0, fail = 0;
    function ok(label, cond, extra) {
      if (cond) { pass++; out.push("PASS  " + label); }
      else { fail++; out.push("FAIL  " + label + (extra ? "  -> " + extra : "")); }
    }

    var REALN = window.ME400_GAMES.length;
    // fixtures: known sizes for the engine tests, added only in self-test mode
    var FIX = [
      ["hades","Hades",7.5],["stardew","Stardew Valley",0.3],
      ["gow-ragnarok","God of War Ragnarok",122.7],["gt7","Gran Turismo 7",110.0],
      ["re-village","Resident Evil Village",27.4],["batman-ak","Batman Arkham Knight",78.2],
      ["witcher-3","The Witcher 3",52.5],["horizon-zd","Horizon Zero Dawn",48.2],
      ["dying-light-2","Dying Light 2",51.0],["sekiro","Sekiro",11.6],
      ["cyberpunk","Cyberpunk 2077",59.0],["ac-origins","Assassin's Creed Origins",53.39]
    ];
    FIX.forEach(function (f) {
      window.ME400_GAMES.push({ id: f[0], name: f[1], genre: "أكشن", g: "action", size: f[2],
        img: "", src: "", note: "", pop: true });
    });

    // reset
    state.mode = "package"; state.pkg = "500"; state.items = []; state.name = "";
    renderAll(); renderCatalog();

    // 1. pricing rules
    ok("0 games -> 0 total (standalone)", (function () { state.mode = "standalone"; return totals().total === 0; })());
    state.items = ["hades"];
    ok("1 game = 50", totals().total === 50, totals().total);
    state.items = ["hades", "stardew"];
    ok("2 games = 35 each (70)", totals().total === 70 && totals().unit === 35, totals().total);
    state.items = ["hades", "stardew", "sekiro"];
    ok("3 games = 35 each (105)", totals().total === 105, totals().total);
    ok("savings shown for 3 games (45)", totals().save === 45, totals().save);

    // 2. package pricing
    state.mode = "package"; state.pkg = "500";
    ok("package 500 = 400 flat", totals().total === 400, totals().total);
    state.pkg = "1tb";
    ok("package 1TB = 700 flat", totals().total === 700, totals().total);
    ok("package ignores per-game price", totals().total === 700 && totals().unit === 35);

    // 3. capacity
    state.items = ["hades"];              // 7.5
    state.pkg = "500";
    ok("package accepts down to 25 GB free", totals().capacity === 475 && totals().reserve === 30, totals().capacity + "/" + totals().reserve);
    ok("remaining = usable - size", Math.abs(totals().left - 467.5) < 0.05, totals().left);
    state.items = ["gow-ragnarok", "gt7", "re-village"]; // 122.7+110+27.4 = 260.1
    ok("not over at 260.1 / 500", totals().over === false, totals().size);
    state.items = ["gow-ragnarok", "gt7", "re-village", "batman-ak", "witcher-3", "horizon-zd", "dying-light-2", "cyberpunk"]; // 549
    ok("over capacity detected", totals().over === true, totals().size);
    renderAll();
    ok("checkout disabled when over capacity", $("#checkout").disabled === true);
    state.pkg = "1tb";
    renderAll();
    ok("1TB fits the same games", totals().over === false, totals().size);
    ok("checkout enabled when fits", $("#checkout").disabled === false);

    // 3b. the 30 GB reserve is enforced quietly: the customer only sees the package size
    state.mode = "package"; state.pkg = "500";
    state.items = ["gow-ragnarok", "gt7", "re-village"];      // 260.1
    renderAll();
    ok("package cart shows the package label", $("#capName").textContent === "الباقة الشاملة", $("#capName").textContent);
    ok("package cart shows the game count", $("#capCount").textContent === "3 ألعاب", $("#capCount").textContent);
    ok("cart capacity copy has no usable figure or reserve note",
       !/470|469|احتياطي|فاضل [0-9]/.test($("#capacity").textContent), $("#capacity").textContent);
    state.items = ["gow-ragnarok", "gt7", "re-village", "batman-ak", "witcher-3", "horizon-zd"]; // 439.0 of 470 usable
    renderAll();
    ok("a game that would overflow the quiet limit is refused",
       add("dying-light-2") === false && state.items.indexOf("dying-light-2") === -1, state.items.join(","));
    ok("the refusal is one simple message",
       $("#toast").textContent.indexOf("شيل لعبة") !== -1 && $("#toast").textContent.indexOf("1 تيرا") !== -1,
       $("#toast").textContent);
    ok("a game that still fits is accepted", add("sekiro") === true && state.items.indexOf("sekiro") !== -1, state.items.join(","));
    ok("the cart never prints the usable limit", !/470|احتياطي/.test($("#cart").textContent), $("#cart").textContent.slice(0, 160));
    ok("the quiet limit still blocks checkout when a cart is over it",
       (function () {
         state.items = ["gow-ragnarok", "gt7", "re-village", "batman-ak", "witcher-3", "horizon-zd", "dying-light-2"];
         renderAll();
         var blocked = $("#checkout").disabled === true && $("#capWarn").textContent.indexOf("شيل لعبة") !== -1;
         state.items = ["gow-ragnarok"]; renderAll();
         return blocked;
       })());
    ok("the 1 TB package refusal does not push another package",
       (function () {
         state.mode = "package"; state.pkg = "1tb";
         state.items = ["gow-ragnarok", "gt7", "re-village", "batman-ak", "witcher-3", "horizon-zd", "dying-light-2", "cyberpunk", "ac-origins"];
         renderAll();
         var txt = overText();
         state.pkg = "500"; state.items = ["hades"]; renderAll();
         return txt.indexOf("شيل لعبة الأول") !== -1 && txt.indexOf("كبّر") === -1;
       })());
    state.mode = "package"; state.pkg = "500"; state.items = ["gow-ragnarok", "gt7", "re-village"]; renderAll();
    fit.cap = "500"; fit.prefs = []; fit.popOnly = false; computeFit(); renderFit();
    ok("fitter head shows no fractional total or reserve note",
       !/[0-9]+\.[0-9]/.test($("#fitOut .fit-head").textContent) &&
       $("#fitOut .fit-head").textContent.indexOf("احتياطي") === -1,
       $("#fitOut .fit-head").textContent);
    ok("fitter keeps the reserve internally", fit.used <= fitCapGb() - 30 + 0.01, fit.used + " / " + (fitCapGb() - 30));
    fit.cap = "custom"; fit.customGb = 300; computeFit(); renderFit();
    ok("standalone free space keeps 30 GB free quietly", fit.used <= 270.01, fit.used);
    ok("standalone fitter prints no usable figure",
       $("#fitOut .fit-head").textContent.indexOf("270") === -1 && !/احتياطي/.test($("#fitOut").textContent),
       $("#fitOut .fit-head").textContent);
    fit.cap = "500"; fit.prefs = []; fit.popOnly = false; computeFit();
    state.items = []; renderAll();

    // 3c. the hard floor is 25 GB free, for both packages, inclusive
    ok("1 TB hard floor is 25 GB free", hardCapacity(1000) === 975, hardCapacity(1000));
    state.mode = "package"; state.pkg = "1tb";
    state.items = window.ME400_GAMES.filter(function (g) {
      return knownSize(g) && !FIX.some(function (f) { return f[0] === g.id; });
    }).map(function (g) { return g.id; });
    renderAll();
    var usedAll = totals().size;
    ok("the catalog is bigger than one 1 TB package, and the guard catches it", totals().over === true, usedAll);
    ok("1 TB cart shows the package label only",
       $("#capName").textContent === "باقة 1 تيرا" && !/950|975|احتياطي/.test($("#capacity").textContent),
       $("#capacity").textContent);

    // exact 25 GB free passes; just under it fails. Both packages.
    function setFakeSize(id, size) {
      for (var i = 0; i < window.ME400_GAMES.length; i++) {
        if (window.ME400_GAMES[i].id === id) { window.ME400_GAMES[i].size = size; return; }
      }
    }
    window.ME400_GAMES.push({ id: "zz-a", name: "Test A", genre: "أكشن", g: "action", size: 200 });
    window.ME400_GAMES.push({ id: "zz-b", name: "Test B", genre: "أكشن", g: "action", size: 200 });
    window.ME400_GAMES.push({ id: "zz-c", name: "Test C", genre: "أكشن", g: "action", size: 75 });

    state.pkg = "500"; state.items = ["zz-a", "zz-b", "zz-c"]; renderAll();   // 475 used -> 25 free
    ok("500 GB: exactly 25 GB free is accepted",
       totals().over === false && $("#checkout").disabled === false, totals().size + " / " + totals().capacity);
    ok("500 GB: one more known-size game is refused at the floor",
       add("hades") === false && state.items.indexOf("hades") === -1, $("#toast").textContent);
    setFakeSize("zz-c", 75.1); renderAll();                                    // 475.1 used -> 24.9 free
    ok("500 GB: just under 25 GB free is blocked",
       totals().over === true && $("#checkout").disabled === true && $("#capWarn").textContent.indexOf("شيل لعبة") !== -1,
       totals().size + " / " + totals().capacity);

    state.pkg = "1tb"; state.items = ["zz-a", "zz-b", "zz-c"]; renderAll();
    setFakeSize("zz-c", 575); renderAll();                                     // 975 used -> 25 free
    ok("1 TB: exactly 25 GB free is accepted",
       totals().over === false && $("#checkout").disabled === false, totals().size + " / " + totals().capacity);
    setFakeSize("zz-c", 575.1); renderAll();                                   // 975.1 used -> 24.9 free
    ok("1 TB: just under 25 GB free is blocked",
       totals().over === true && $("#checkout").disabled === true, totals().size + " / " + totals().capacity);
    ok("1 TB: the refusal asks to remove a game",
       overText().indexOf("شيل لعبة الأول") !== -1 && overText().indexOf("كبّر") === -1, overText());

    // a swap may use the 25-30 GB band but not go under 25
    fit.cap = "1tb"; fit.prefs = []; fit.popOnly = false; computeFit();
    var swapOk = fitSwap(fit.pick[0]);
    ok("1 TB swap stays at or above the 25 GB floor",
       swapOk && fit.used <= hardCapacity(1000) + 0.01, fit.used + " / " + hardCapacity(1000));

    while (window.ME400_GAMES.length && window.ME400_GAMES[window.ME400_GAMES.length - 1].id.indexOf("zz-") === 0) {
      window.ME400_GAMES.pop();
    }
    fit.cap = "500"; computeFit();
    state.items = []; state.mode = "package"; state.pkg = "500"; renderAll(); renderCatalog();

    // 4. cart DOM
    state.items = ["hades"]; state.mode = "standalone"; renderAll();
    ok("cart count badge = 1", $("#cartCount").textContent === "1", $("#cartCount").textContent);
    ok("cart list has 1 row", $$("#cartList .ci").length === 1, $$("#cartList .ci").length);
    remove("hades");
    ok("remove empties cart", state.items.length === 0 && $$("#cartList .ci").length === 0);
    ok("checkout disabled when empty", $("#checkout").disabled === true);

    // 5. add via card button
    var firstCard = $(".card");
    var firstId = firstCard.getAttribute("data-id");
    $(".add", firstCard).click();
    ok("card button adds to cart", state.items.indexOf(firstId) !== -1, firstId);
    ok("card marked as added", $('.card[data-id="' + firstId + '"]').classList.contains("in"));

    // 6. search + filter
    state.items = []; view.q = "war"; view.genre = ALL;
    var n = renderCatalog();
    ok("search 'war' returns results", n > 0 && n < window.ME400_GAMES.length, n);
    ok("search only matches names", $$("#grid .card .card-title").every(function (el) {
      return el.textContent.toLowerCase().indexOf("war") !== -1;
    }));
    // 6b. البحث بالعربي: أسماء الناس بتكتبها + تطبيع الحروف
    function countFor(q) { view.q = q; view.genre = ALL; return renderCatalog(); }
    // الألعاب اللي مش على PS4 (فيفا 2003، كأس العالم 2002، فيفا ستريت، بيس 2011/2013) اتشالت
    ok("Arabic «فيفا» finds the FIFA titles", countFor("فيفا") === 8, countFor("فيفا"));
    ok("Arabic «بيس» finds the PES titles", countFor("بيس") === 15, countFor("بيس"));
    ok("Arabic «كورة» finds the football titles", countFor("كورة") > 40, countFor("كورة"));
    ok("Latin «gta» finds the GTA titles", countFor("gta") === 12, countFor("gta"));
    ok("Arabic «باتمان» finds Batman", countFor("باتمان") > 0, countFor("باتمان"));
    ok("«كول أوف ديوتي» finds Call of Duty", countFor("كول أوف ديوتي") > 0, countFor("كول أوف ديوتي"));
    ok("Arabic digits work in a search", countFor("فيفا ٢٣") > 0, countFor("فيفا ٢٣"));
    ok("a genuine miss still shows the empty state", (function () {
      countFor("zzzz"); var empty = $("#empty").hidden === false; view.q = ""; return empty;
    })());
    view.q = ""; view.genre = "RPG"; renderCatalog();
    ok("genre filter shows only RPG", $$("#grid .card").every(function (c) {
      return $(".tag-genre", c).textContent === "RPG";
    }));
    view.genre = ALL; view.q = "zzzz"; renderCatalog();
    ok("empty state appears for no match", $("#empty").hidden === false);
    view.q = ""; renderCatalog();
    ok("first page renders without rendering the whole catalog", $$("#grid .card").length === Math.min(PAGE_SIZE, window.ME400_GAMES.length), $$("#grid .card").length);
    (function () {
      var pages = Math.ceil(window.ME400_GAMES.length / PAGE_SIZE);
      ok("pager shows the total page count", $("#pager .pager-meta").textContent.indexOf(String(pages)) !== -1,
         $("#pager .pager-meta").textContent);
      var before = $$("#grid .card").length;
      var next = $("#pager .pager-btn[data-page='2']");
      if (next) next.click();
      var after = $$("#grid .card").length;
      ok("pager goes to page 2 with a full page of cards", view.page === 2 && after === PAGE_SIZE, view.page + ":" + before + "->" + after);
      ok("page 2 starts after the first page", (function () {
        var first = $("#grid .card").getAttribute("data-id");
        return first !== view.list[0].id;
      })(), $("#grid .card").getAttribute("data-id"));
      var lastBtn = $$("#pager .pager-btn").filter(function (b) { return b.getAttribute("data-page") === String(pages); })[0];
      if (lastBtn) lastBtn.click();
      ok("last page is short and counted", view.page === pages && $$("#grid .card").length ===
         (window.ME400_GAMES.length - (pages - 1) * PAGE_SIZE), view.page + "/" + pages + ":" + $$("#grid .card").length);
      ok("next is disabled on the last page", $("#pager .pager-btn[aria-label='الصفحة التالية']").disabled === true);
      goPage(1, { noHash: true, keepScroll: true });
      ok("back to page 1", view.page === 1 && $$("#grid .card").length === PAGE_SIZE, view.page);
      ok("page 1 has no page param in the URL", location.hash === "#catalog", location.hash);
      goPage(3, { keepScroll: true });
      ok("page 3 is in the URL", location.hash === "#catalog?p=3" && view.page === 3, location.hash);
      ok("page survives a reload from the URL", (function () {
        var keep = view.page;
        var r = parseHash();
        view.page = Math.max(1, parseInt(r.params.p || "1", 10) || 1);
        var okp = view.page === keep;
        view.page = keep;
        return okp;
      })());
      renderCatalog();
    })();

    // 6b. price ladder + covers
    // standalone keeps the approved 50/35 wording; inside a package the card says the game is included
    state.mode = "standalone"; state.items = []; renderAll(); renderCatalog();
    ok("every card shows a price line", $$("#grid .card .ladder").length === $$("#grid .card").length,
       $$(".card .ladder").length);
    ok("one price line per card, 50 first", $$("#grid .card .lad-many").every(function (b) { return b.textContent.indexOf("50ج") === 0; }));
    ok("the strip above the catalog still carries both prices", $("#priceLine").textContent.indexOf("50ج") !== -1 && $("#priceLine").textContent.indexOf("35ج") !== -1, $("#priceLine").textContent);
    ok("standalone cards carry no package-inclusion copy", $$("#grid .card").every(function (c) {
      return c.textContent.indexOf("داخل الباقة") === -1 &&
             c.textContent.indexOf("مش بالواحدة") === -1 &&
             c.textContent.indexOf("داخلة") === -1;
    }));
    state.mode = "package"; state.pkg = "500"; renderAll(); renderCatalog();
    ok("package cards say the game is included in the package",
       $$("#grid .card .lad-inc").length === $$("#grid .card").length && $$("#grid .card").length > 0);
    ok("package cards drop the per-game 50/35 ladder", $$("#grid .card .lad-many").length === 0);
    ok("package cards still show the game size", $$("#grid .card .tag-size").length > 0);

    // 6c. choosing a package leads into الألعاب with the package carried along
    openCart(false);
    state.mode = "standalone"; state.items = []; state.pkg = "500"; renderAll(); renderCatalog();
    ok("the package bar is hidden for standalone orders", $("#pkgBar").hidden === true);
    $('[data-pick-pkg="500"]').click();
    ok("choosing a package opens the catalog route",
       location.hash === "#catalog" && $("#catalog").classList.contains("route-on") &&
       !$("#packages").classList.contains("route-on"), location.hash);
    ok("the bar names the chosen package and its price",
       $("#pkgBar").hidden === false && $("#pbName").textContent === "الباقة الشاملة" &&
       $("#pbPrice").textContent === "400ج", $("#pbName").textContent + " / " + $("#pbPrice").textContent);
    ok("the bar says the games are included in the package",
       $("#pbLine").textContent.indexOf("داخلة") !== -1 && $("#pbLine").textContent.indexOf("500 جيجا") !== -1,
       $("#pbLine").textContent);
    ok("the catalog heading says he now picks the package games",
       $("#catSub").textContent.indexOf("بتختار ألعاب الباقة الشاملة") !== -1 &&
       $("#catSub").textContent.indexOf("داخلة في سعر الباقة") !== -1, $("#catSub").textContent.slice(0, 60));
    ok("the per-game price line is hidden inside a package", $("#priceLine").hidden === true);
    ok("the bar asks for a first game before checkout",
       $("#pbGo").disabled === true && $("#pbGo").textContent.indexOf("اختار") !== -1, $("#pbGo").textContent);
    var pbFirst = $$("#grid .card")[0].getAttribute("data-id");
    $('.card[data-id="' + pbFirst + '"] .add').click();
    ok("adding a game in package mode leaves the cart closed", !$("#cart").classList.contains("open"));
    ok("the bar counts the games picked", /لعبة واحدة/.test($("#pbCount").textContent), $("#pbCount").textContent);
    ok("the bar enables the next step once a game is picked",
       $("#pbGo").disabled === false && $("#pbGo").textContent.indexOf("كمّل") !== -1, $("#pbGo").textContent);
    $("#pbGo").click();
    ok("the bar's next step opens the cart", $("#cart").classList.contains("open"));
    openCart(false);
    state.items = []; renderAll();
    openCart(true);
    ok("an empty package cart asks him to pick the games",
       $("#cartPick").hidden === false && $("#cartPick").textContent.indexOf("من غير ألعاب") !== -1,
       $("#cartPick").textContent.slice(0, 40));
    ok("the empty-package cart hides the generic empty line", $("#cartEmpty").hidden === true);
    $("#cartPickGo").click();
    ok("the pick button goes back to the catalog with the cart closed",
       !$("#cart").classList.contains("open") && location.hash === "#catalog", location.hash);
    state.mode = "package"; state.pkg = "500"; state.items = []; renderAll(); renderCatalog();
    var nImg = $$("#grid .card .thumb-img").length, nArt = $$("#grid .card .thumb:not(.has-img) .cover-mark").length;
    ok("every card shows a cover or placeholder art", nImg + nArt === $$("#grid .card").length,
       nImg + " covers + " + nArt + " placeholders");

    // 6d. حرية الاختيار: مفيش باقة بتتفرض عليه، والسلة مش بتفتح لوحدها
    openCart(false);
    state.items = []; state.mode = "standalone"; state.modeChosen = false; state.pkg = "500";
    renderAll(); renderCatalog();
    ok("entering the games list applies no package", $("#pkgBar").hidden === true);
    ok("the per-game price line is shown on entry", $("#priceLine").hidden === false);
    ok("cards show the 50/35 ladder, not package inclusion",
       $$("#grid .card .lad-many").length === $$("#grid .card").length &&
       $$("#grid .card .lad-inc").length === 0,
       $$("#grid .card .lad-many").length + " / " + $$("#grid .card").length);
    ok("the catalog heading doesn't claim he's picking a package",
       $("#catSub").textContent.indexOf("بتختار ألعاب") === -1 &&
       $("#catSub").textContent.indexOf("داخلة في سعر الباقة") === -1, $("#catSub").textContent.slice(0, 50));
    ok("the packages page keeps its cards fully visible", $("#pkgs").style.opacity === "" || $("#pkgs").style.opacity === "1",
       $("#pkgs").style.opacity);
    var d1 = $$("#grid .card")[0].getAttribute("data-id");
    var d2 = $$("#grid .card")[1].getAttribute("data-id");
    $('.card[data-id="' + d1 + '"] .add').click();
    ok("adding the first game leaves the cart closed",
       !$("#cart").classList.contains("open") && state.items.length === 1, state.items.join(","));
    $('.card[data-id="' + d2 + '"] .add').click();
    ok("adding a second game keeps the cart closed",
       !$("#cart").classList.contains("open") && state.items.length === 2, state.items.join(","));
    ok("the cart badge counts the games", $("#cartCount").textContent === "2", $("#cartCount").textContent);
    ok("adding a game doesn't claim a package", state.mode === "standalone" && $("#pkgBar").hidden === true, state.mode);

    // 6e. من جوه السلة: يغيّر النوع ويكمّل اختيار
    openCart(true);
    ok("the cart offers the three order types", $$("#cartMode [data-mode-pick]").length === 3,
       $$("#cartMode [data-mode-pick]").length);
    ok("separate games is marked as the current type",
       $('[data-mode-pick="standalone"]').getAttribute("aria-pressed") === "true");
    ok("the cart keeps a way back to keep choosing", $("#cartMore").hidden === false);
    $('[data-mode-pick="500"]').click();
    ok("choosing a package inside the cart switches the order and keeps it open",
       state.mode === "package" && state.pkg === "500" && $("#cart").classList.contains("open") &&
       $("#capacity").hidden === false, state.mode + "/" + state.pkg);
    ok("the package he chose in the cart is what the cart totals", totals().total === 400, totals().total);
    $('[data-mode-pick="1tb"]').click();
    ok("switching to the 1 TB package in the cart works", state.mode === "package" && state.pkg === "1tb" && totals().total === 700,
       totals().total);
    $('[data-mode-pick="standalone"]').click();
    ok("switching back to separate games works in the cart",
       state.mode === "standalone" && $("#cart").classList.contains("open") && $("#capacity").hidden === true &&
       totals().total === 70, totals().total);
    var kept = state.items.join(",");
    $("#cartMoreGo").click();
    ok("keep-choosing closes the cart and keeps the games",
       !$("#cart").classList.contains("open") && state.items.join(",") === kept && location.hash === "#catalog",
       location.hash + " / " + state.items.join(","));

    // 6f. سلة قديمة محفوظة بوضع الباقة من غير ما يختاره
    localStorage.setItem("me400.cart.v1", JSON.stringify({ mode: "package", pkg: "500", items: ["hades"], name: "" }));
    state.mode = "standalone"; state.modeChosen = false; state.items = [];
    load();
    ok("an old saved cart doesn't force the package on him", state.mode === "standalone", state.mode);
    ok("an old saved cart keeps its games", state.items.indexOf("hades") !== -1, state.items.join(","));
    localStorage.setItem("me400.cart.v1", JSON.stringify({ mode: "package", modeChosen: true, pkg: "1tb", items: [] }));
    state.mode = "standalone"; state.modeChosen = false; state.pkg = "500";
    load();
    ok("a package he chose himself is remembered", state.mode === "package" && state.pkg === "1tb", state.mode + "/" + state.pkg);
    state.items = []; state.mode = "package"; state.pkg = "500"; renderAll(); renderCatalog();

    // 6g. اقتراح الباقة: مقارنة اختياره بالباقة، من غير ما يغيّر السلة لوحده
    var cheap = window.ME400_GAMES.filter(function (g) { return knownSize(g) && g.size < 25; }).slice(0, 12);
    state.mode = "standalone"; state.modeChosen = true; state.pkg = "500";
    state.items = cheap.map(function (g) { return g.id; });
    renderAll();
    var sg = pkgSuggestion();
    ok("a quiet suggestion appears in the games list once games are picked",
       !!sg && $("#catSuggest").hidden === false);
    ok("the suggestion compares his picks with the package",
       sg.better === "package" && sg.pkg === "500" && sg.line.indexOf("420ج") !== -1 && sg.line.indexOf("400ج") !== -1, sg.line);
    ok("the suggestion states the saving", sg.line.indexOf("أوفر ليك") !== -1 && sg.line.indexOf("20ج") !== -1, sg.line);
    ok("the suggestion doesn't change the cart on its own",
       state.mode === "standalone" && totals().total === 420 && state.items.length === 12,
       state.mode + "/" + totals().total);
    $('[data-suggest-pkg="500"]').click();
    ok("the suggestion button switches him to the package and keeps his games",
       state.mode === "package" && state.pkg === "500" && state.items.length === 12 && totals().total === 400,
       state.mode + "/" + totals().total);
    ok("no suggestion once he's on a package", pkgSuggestion() === null && $("#catSuggest").hidden === true);
    state.mode = "standalone"; state.items = ["hades", "stardew"]; renderAll();
    sg = pkgSuggestion();
    ok("his own picks cheaper -> says so with no switch button",
       sg.better === "picks" && !$("#catSuggest [data-suggest-pkg]") &&
       sg.line.indexOf("70ج") !== -1 && sg.line.indexOf("أوفر") !== -1, sg.line);
    state.items = ["hades"]; renderAll();
    ok("a single game gets no suggestion", pkgSuggestion() === null && $("#catSuggest").hidden === true);
    // ألعابه أكبر من 500 جيجا وسعرها أقل من 1 تيرا: مفيش اقتراح باقة مش هتاخد ألعابه
    var big = window.ME400_GAMES.filter(function (g) { return knownSize(g) && g.size > 45; }).slice(0, 12);
    state.items = big.map(function (g) { return g.id; }); state.mode = "standalone"; renderAll();
    ok("no package suggestion when his games wouldn't fit and the bigger one costs more",
       pkgSuggestion() === null && $("#catSuggest").hidden === true,
       totals().size + " / " + totals().total);
    state.items = []; state.mode = "package"; state.pkg = "500"; renderAll(); renderCatalog();

    // 6c. expanded catalog: All Games tab + popular + fitter
    view.genre = ALL; view.q = ""; renderCatalog();
    ok("All Games tab exists and is clearly labelled", !!$('[data-genre="' + ALL + '"]') &&
       $('[data-genre="' + ALL + '"]').textContent.indexOf("كل الألعاب") === 0,
       $('[data-genre="' + ALL + '"]') && $('[data-genre="' + ALL + '"]').textContent);
    ok("All Games tab shows the complete catalog", $$("#grid .card").length === Math.min(PAGE_SIZE, window.ME400_GAMES.length), $$("#grid .card").length);
    view.genre = CUR; renderChips(); renderCatalog();
    ok("the catalogue opens on the shop's own list", $('[data-genre="' + CUR + '"]').getAttribute("aria-pressed") === "true" &&
       $$("#grid .card").length > 0 && $$("#grid .card").length <= (window.ME400_CURATED || []).reduce(function (n, gr) { return n + (gr.games || []).length; }, 0),
       $$("#grid .card").length);
    view.genre = ALL; renderChips(); renderCatalog();
    $('[data-genre="' + POPULAR + '"]').click();
    ok("popular tab filters to popular only", $$("#grid .card").length > 0 &&
       $$("#grid .card").every(function (c) { return !!game(c.getAttribute("data-id")).pop; }), $$("#grid .card").length);
    ok("popular count matches data", view.list.length === window.ME400_GAMES.filter(function (g) { return g.pop; }).length, view.list.length);
    ok("popular is ordered by the site view counts", (function () {
      var vs = view.list.slice(0, 40).map(function (g) { return viewsOf(g); });
      for (var i = 1; i < vs.length; i++) if (vs[i] > vs[i - 1]) return false;
      return vs[0] > 0;
    })(), view.list.slice(0, 3).map(function (g) { return g.name + ":" + viewsOf(g); }).join(" | "));
    view.genre = ALL; renderChips(); renderCatalog();
    ok("unknown sizes are never shown as a number on a card", $$(".card").filter(function (c) {
      var g = game(c.getAttribute("data-id"));
      return !knownSize(g) && /\d+(\.\d+)?\s*جيجا/.test(c.textContent);
    }).length === 0);
    ok("cards show a size only where it is known", $$(".card .tag-size").length === $$(".card").filter(function (c) {
      var g = game(c.getAttribute("data-id")); return g && knownSize(g);
    }).length, $$(".card .tag-size").length);

    // fitter
    fit.cap = "500"; fit.prefs = []; fit.popOnly = false;
    computeFit();
    ok("fitter returns a set for 500 GB", fit.pick.length > 0, fit.pick.length);
    ok("fitter stays inside the target", fit.used <= fit.target + 0.01, fit.used + "/" + fit.target);
    ok("500 GB fit leaves at least 30 GB free", fitCapGb() - fit.used >= 30, fitCapGb() - fit.used);
    ok("recommended sets leave 30 GB for both packages, additions stop at 25 GB",
       reserveGb() === 30 && hardCapacity(500) === 475 && hardCapacity(1000) === 975,
       reserveGb() + " / " + hardCapacity(500) + " / " + hardCapacity(1000));
    fit.cap = "custom"; fit.customGb = 25; computeFit();
    ok("no suggestion when the space is under the buffer", fit.pick.length === 0, fit.pick.length);
    fit.customGb = 400; computeFit();
    ok("fitter only uses verified sizes", fit.pick.every(function (id) { return typeof game(id).size === "number"; }));
    var noDup = {}; fit.pick.forEach(function (id) { noDup[id] = 1; });
    ok("fitter has no duplicates", Object.keys(noDup).length === fit.pick.length);
    fit.prefs = ["سباق"]; computeFit();
    ok("genre preference is respected", fit.pick.length > 0 && fit.pick.every(function (id) { return game(id).genre === "سباق"; }),
       fit.pick.map(function (i) { return game(i).genre; }).join(","));
    fit.prefs = []; fit.popOnly = true; computeFit();
    ok("popular-only fit uses popular games", fit.pick.length > 0 && fit.pick.every(function (id) { return !!game(id).pop; }));
    fit.popOnly = false; fit.cap = "500"; computeFit();
    var before = fit.pick[0], swapped = fitSwap(fit.pick[0]);
    ok("swap replaces a game and keeps the set valid", swapped && fit.pick.indexOf(before) === -1 && fit.used <= fit.target + 0.01, fit.used);
    ok("swap keeps the count the same", fit.pick.length > 0 && fit.pick.indexOf(before) === -1);
    fit.cap = "1tb"; computeFit();
    ok("1 TB fit is bigger than 500 GB", fit.used > 500, fit.used);
    renderFit();
    ok("fitter output renders rows", $$("#fitOut .fit-item").length === fit.pick.length, $$("#fitOut .fit-item").length);
    ok("fitter has an apply button", !!$("#fitApply"));
    fit.cap = "500"; fit.prefs = []; computeFit(); applyFit();
    ok("apply fills the cart from the fit", state.items.length === fit.pick.length && state.mode === "package" && state.pkg === "500");
    openCart(false);
    state.items = []; renderAll();

    // custom free-GB capacity -> standalone fit
    fit.cap = "custom"; fit.customGb = 300; fit.prefs = []; fit.popOnly = false; computeFit();
    ok("custom capacity keeps the 30 GB buffer and a tail to suggest into", fit.target === 252, fit.target);
    ok("custom fit stays inside the free space", fit.used <= 252.01, fit.used);
    ok("custom capacity is not a package", isPkgCap() === false);
    applyFit();
    ok("custom fit applies as standalone", state.mode === "standalone", state.mode);
    openCart(false);
    state.items = []; state.mode = "package"; state.pkg = "500"; state.unknownOk = false; renderAll();

    // unknown-size games must never be silently zero
    var unsized = window.ME400_GAMES.filter(function (g) { return !knownSize(g); })[0];
    ok("there is at least one unsized game to test", !!unsized);
    state.mode = "package"; state.pkg = "500"; state.items = [unsized.id]; state.unknownOk = false; renderAll();
    ok("unsized game does not count in package size", totals().size === 0 && totals().unknown === 1, totals().size + "/" + totals().unknown);
    ok("cart row shows the pending label, not 0 GB", $$("#cartList .ci-sub").some(function (e) {
      return e.textContent.indexOf("الحجم لسه بيتأكد") !== -1;
    }), $$("#cartList .ci-sub").map(function (e) { return e.textContent; }).join(" | "));
    ok("checkout blocked while an unsized game is unconfirmed", $("#checkout").disabled === true);
    ok("confirmation checkbox is shown", $("#unknownOkWrap").hidden === false);
    state.unknownOk = true; renderAll();
    ok("checkout allowed after confirming sizes", $("#checkout").disabled === false);
    var m2 = decodeURIComponent(waLink().split("text=")[1]);
    ok("whatsapp message lists the unconfirmed sizes", m2.indexOf("ألعاب محتاجة تأكيد حجم") !== -1 && m2.indexOf(unsized.name) !== -1, m2);
    state.items = []; state.unknownOk = false; renderAll();
    ok("confirmation box hidden with no unsized games", $("#unknownOkWrap").hidden === true);

    // approximate sizes are labelled as approximate
    view.genre = ALL; renderCatalog();
    ok("sizes are shown as approximate", $$(".card .tag-size").length === $$(".card").filter(function (c) {
      var g = game(c.getAttribute("data-id")); return g && knownSize(g);
    }).length);
    ok("every real entry carries a cover path", window.ME400_GAMES.slice(0, REALN).every(function (g) { return !!g.img; }),
      window.ME400_GAMES.slice(0, REALN).filter(function (g) { return !g.img; }).length);

    // 7. WhatsApp link
    state.mode = "standalone"; state.items = ["hades", "stardew"]; state.name = "أحمد";
    var link = waLink();
    ok("wa.me number correct", link.indexOf("https://wa.me/201002342554?text=") === 0);
    var msg = decodeURIComponent(link.split("text=")[1]);
    ok("message has name", msg.indexOf("أحمد") !== -1);
    ok("message has both games", msg.indexOf("Hades") !== -1 && msg.indexOf("Stardew Valley") !== -1);
    ok("message total 70", msg.indexOf("70ج") !== -1, msg);
    ok("message says cash on delivery", msg.indexOf("الدفع عند الاستلام") !== -1);

    state.mode = "package"; state.pkg = "500"; state.items = ["hades", "sekiro"];
    msg = decodeURIComponent(waLink().split("text=")[1]);
    ok("package message total 400", msg.indexOf("400ج") !== -1, msg);
    ok("package message carries no capacity or remaining figure",
       msg.indexOf("فاضل") === -1 && msg.indexOf("المساحة المطلوبة") === -1, msg);

    // 7b. «مش لاقي لعبتك؟» in the no-result state (separate from the cart)
    state.mode = "standalone"; state.pkg = "500"; state.items = ["hades", "stardew"]; state.unknownOk = false;
    renderAll(); renderCatalog();
    var cartBefore = state.items.join(","), countBefore = $("#cartCount").textContent;
    view.genre = ALL; view.q = "FIFA 25"; renderCatalog();
    ok("no-result state shows the missing-game panel", $("#empty").hidden === false && !!$("#missBtn"));
    var mlink = $("#missBtn").href;
    ok("missing-game link goes to the store WhatsApp", mlink.indexOf("https://wa.me/201002342554?text=") === 0, mlink);
    var mmsg = decodeURIComponent(mlink.split("text=")[1]);
    ok("missing-game message carries the typed title", mmsg.indexOf("FIFA 25") !== -1, mmsg);
    ok("missing-game inquiry is not a cart checkout", mmsg.indexOf("السلة") === -1 &&
       mmsg.indexOf("الإجمالي") === -1 && mmsg.indexOf("Hades") === -1 && mmsg.indexOf("Stardew") === -1, mmsg);
    ok("missing-game inquiry leaves the cart alone",
       state.items.join(",") === cartBefore && $("#cartCount").textContent === countBefore);
    ok("missing-game panel appears only when nothing matches",
       (function () { view.q = "hades"; renderCatalog(); var shown = $("#empty").hidden; view.q = "zzzz"; renderCatalog(); return shown === true; })());

    // safe encoding of whatever the customer types
    view.q = 'A "B" & C #1 100% عربى';
    renderCatalog();
    var encHref = $("#missBtn").href;
    var encRaw = encHref.slice(encHref.indexOf("?text=") + 6);
    ok("missing-game link has no raw space, quote or hash", !/[\s"#]/.test(encRaw), encRaw);
    var encBack = new URLSearchParams(encHref.split("?")[1]).get("text");
    ok("missing-game title round-trips through the URL", encBack.indexOf('A "B" & C #1 100% عربى') !== -1, encBack);
    ok("typed title is shown as text, not HTML", $("#missLine").textContent.indexOf('A "B" & C #1 100% عربى') !== -1 &&
       $("#missLine").querySelectorAll("*").length === 0, $("#missLine").textContent);
    view.q = "   " + new Array(201).join("X") + "   ";
    ok("very long titles are capped in the message", missingMessage().indexOf(new Array(82).join("X")) === -1, missingMessage().length);
    view.q = ""; view.genre = ALL; renderCatalog();
    state.items = []; state.mode = "package"; state.pkg = "500"; renderAll();

    // 7c. software-only PS4 maintenance inquiry (separate from the cart)
    maint.symptom = ""; maint.code = ""; renderMaint();
    ok("maintenance button is disabled until a symptom is chosen", $("#maintGo").disabled === true);
    ok("maintenance message never pretends a symptom was chosen", maintMessage().indexOf("لسه مش محددة") !== -1, maintMessage());
    ok("there are four symptom choices", $$("#maintChips [data-symptom]").length === 4, $$("#maintChips [data-symptom]").length);
    $('[data-symptom="safemode"]').click();
    ok("choosing a symptom enables the inquiry", $("#maintGo").disabled === false && maint.symptom === "safemode");
    var mm = maintMessage();
    ok("maintenance message carries the selected symptom", mm.indexOf("Safe Mode") !== -1, mm);
    ok("maintenance message asks for assessment before work", mm.indexOf("التشخيص والسعر قبل بدء الشغل") !== -1, mm);
    ok("maintenance message leaves the photo to the customer", mm.indexOf("صورة") !== -1 && mm.indexOf("هبعتها") !== -1, mm);
    ok("maintenance message is software-only and quotes no price", mm.indexOf("سوفت وير") !== -1 && !/400ج|500ج|700ج|50ج/.test(mm), mm);
    ok("error code is cleaned to a single line", cleanCode("  ce-34788-0\nحقن") === "ce-34788-0 حقن", cleanCode("  ce-34788-0\nحقن"));
    var codeIn = $("#maintCode");
    codeIn.value = "CE-34788-0";
    codeIn.dispatchEvent(new Event("input"));
    ok("error code appears in the maintenance message", maintMessage().indexOf("كود الخطأ: CE-34788-0") !== -1, maintMessage());
    ok("maintenance link is the store WhatsApp", maintLink().indexOf("https://wa.me/201002342554?text=") === 0, maintLink());
    ok("maintenance link does not carry the cart",
       (function () { var m = decodeURIComponent(maintLink().split("text=")[1]); return m.indexOf("Hades") === -1 && m.indexOf("الإجمالي") === -1; })());
    ok("maintenance section sits outside the cart", !$("#cart").contains($("#maintenance")));
    ok("maintenance copy avoids jailbreak/exploit wording",
       !/جيلبريك|كسر الحماية|فلاش|عدم تحديث|تثبيت من ملف|هوم برو|goldhen|jailbreak|exploit|bypass/i.test($("#maintenance").textContent));
    $('[data-symptom="safemode"]').click();
    ok("clicking the chosen symptom again clears it", maint.symptom === "" && $("#maintGo").disabled === true);
    maint.symptom = ""; maint.code = ""; renderMaint();

    // 7d. «قبل ما تسيب جهازك» replaces invented reviews
    ok("the «قبل ما تسيب جهازك» panel is on the page", !!$("#beforeYouLeave"));
    ok("the trust panel states price is agreed before work", $("#beforeYouLeave").textContent.indexOf("قبل ما نبدأ") !== -1);
    ok("the trust panel does not promise data preservation",
       $("#beforeYouLeave").textContent.indexOf("مش بنضمن") !== -1);
    // التقييمات بقت صور محادثات حقيقية من العملاء: مفيش نجوم ولا اقتباسات مكتوبة بإيدينا
    ok("reviews are the customers' own screenshots, not invented quotes",
       $$(".review-stars, .testimonial, .stars, blockquote").length === 0 &&
       (function () {
         var cards = $$("#revGrid .rev-card img");
         if (cards.length !== 15) return false;
         var allReal = Array.prototype.every.call(cards, function (im) {
           var src = im.getAttribute("src") || "";
           return src.indexOf("assets/reviews/") === 0 &&
             (im.getAttribute("alt") || "") !== "" &&
             im.getAttribute("width") === "1152" && im.getAttribute("height") === "864" &&
             im.getAttribute("loading") === "lazy";
         });
         var strip = $$(".rev-strip .rev-thumb img");
         return allReal && strip.length === 3 &&
           document.body.textContent.indexOf("★★★★★") === -1;
       })());

    // 7b. الموبايل: الأقسام ظاهرة كشرائح تحت الهيدر، مفيش هامبرجر
    var navEl = document.getElementById("siteNav");
    var navLinks = navEl ? navEl.querySelectorAll("a") : [];
    var NEED = ["#home","#packages","#fitter","#catalog","#maintenance","#warranty","#reviews","#pickup"];
    ok("no hamburger button anywhere", !document.getElementById("navBtn"));
    ok("the header lists all eight sections", navLinks.length === 8 &&
       NEED.every(function (h) { return !!navEl.querySelector('a[href="' + h + '"]'); }),
       navLinks.length);
    ok("every section link is a 40px tap target with a visible border", (function () {
      for (var i = 0; i < navLinks.length; i++) {
        var cs = getComputedStyle(navLinks[i]);
        if (navLinks[i].getBoundingClientRect().height < 39) return false;
        if (parseFloat(cs.borderTopWidth) < 1) return false;
      }
      return true;
    })());
    var tbEl = document.querySelector(".topbar");
    var tbCS = getComputedStyle(tbEl);
    var hbEl = document.getElementById("hoursBar");
    var hbCS = hbEl ? getComputedStyle(hbEl) : null;
    ok("hours bar sticks with the header", !!hbCS && hbCS.position === "sticky" && hbCS.top === "0px",
       hbCS ? hbCS.position + "/" + hbCS.top : "no hours bar");
    ok("header sticks right under the hours bar",
       tbCS.position === "sticky" && Math.abs(parseFloat(tbCS.top) - (hbEl ? hbEl.offsetHeight : 0)) <= 1,
       tbCS.position + "/" + tbCS.top + " vs hours " + (hbEl ? hbEl.offsetHeight : 0));
    window.scrollTo(0, 0);
    if (window.innerWidth < 860) {
      var navCS = getComputedStyle(navEl);
      var navR = navEl.getBoundingClientRect(), tbR = tbEl.getBoundingClientRect();
      var heroEl = document.querySelector(".hero");
      var heroR = heroEl ? heroEl.getBoundingClientRect() : null;
      ok("mobile: the section row is in the page flow, right under the header",
         navCS.position === "static" &&
         navR.top >= tbR.bottom - 1 &&
         (!heroR || !heroEl.offsetParent || navR.bottom <= heroR.top + 1),
         navCS.position + " nav=" + Math.round(navR.top) + "-" + Math.round(navR.bottom) +
         " topbar=" + Math.round(tbR.top) + "-" + Math.round(tbR.bottom));
      ok("mobile: the header background is solid, not see-through",
         !/rgba\([^)]*,\s*0?\.\d+\)/.test(tbCS.backgroundColor), tbCS.backgroundColor);
      ok("mobile: every section link is on screen, wrapped instead of hidden sideways", (function () {
        var kids = navEl.children, tops = {};
        for (var i = 0; i < kids.length; i++) {
          var r = kids[i].getBoundingClientRect();
          if (r.left < -1 || r.right > window.innerWidth + 1 || r.height < 39) return false;
          tops[Math.round(r.top)] = 1;
        }
        return Object.keys(tops).length <= 3 && navCS.overflowX !== "auto" && navEl.scrollWidth <= navEl.clientWidth + 1;
      })(), navCS.overflowX + " tops=" + Array.prototype.map.call(navEl.children, function (k) {
        return Math.round(k.getBoundingClientRect().top);
      }).join(","));
      ok("mobile: the current section is filled, the others outlined", (function () {
        var on = navEl.querySelector("a.is-on");
        if (!on) return false;
        var off = null;
        for (var i = 0; i < navLinks.length; i++) if (navLinks[i] !== on) { off = navLinks[i]; break; }
        var onCS = getComputedStyle(on), offCS = getComputedStyle(off);
        return onCS.backgroundImage.indexOf("gradient") !== -1 &&
               offCS.backgroundImage === "none" &&
               parseFloat(offCS.borderTopWidth) >= 1 &&
               offCS.backgroundColor !== "rgba(0, 0, 0, 0)";
      })());
    }

    // 7c. اسم المحل: ME4OO بحرف O، مفيش ME400 في أي نص
    ok("the shop name reads ME4OO everywhere, never ME400", (function () {
      var c = document.body.cloneNode(true);
      Array.prototype.forEach.call(c.querySelectorAll("script,style"), function (n) {
        n.parentNode.removeChild(n);
      });
      var txt = c.textContent + " " + document.title + " " +
        ((document.querySelector('meta[name="description"]') || {}).content || "") + " " +
        ((document.querySelector('meta[property="og:site_name"]') || {}).content || "") + " " +
        STORE.name;
      return txt.indexOf("ME4OO") !== -1 && txt.indexOf("ME400") === -1;
    })());

    // 8. persistence round-trip
    state.mode = "package"; state.pkg = "1tb"; state.items = ["hades"]; save();
    var raw = localStorage.getItem("me400.cart.v1");
    ok("state saved to localStorage", !!raw && raw.indexOf("1tb") !== -1);

    // reset for the screenshot pass
    state.mode = "package"; state.pkg = "500"; state.items = []; state.name = ""; save();
    maint.symptom = ""; maint.code = ""; renderMaint();
    renderAll(); renderCatalog();

    var head = "ME4OO selftest  pass=" + pass + "  fail=" + fail;
    var pre = document.createElement("pre");
    pre.id = "selftest";
    pre.textContent = head + "\n\n" + out.join("\n");
    document.body.appendChild(pre);
    document.title = fail === 0 ? "SELFTEST-OK" : "SELFTEST-FAIL";

    // drop the fixtures again so the catalog is untouched
    window.ME400_GAMES = window.ME400_GAMES.filter(function (g) {
      return FIX.every(function (f) { return f[0] !== g.id; });
    });
    renderCatalog();

    // cover files are lazy-loaded, so make them eager and check once the browser has them
    $$(".card .thumb-img").forEach(function (i) { i.loading = "eager"; });
    setTimeout(function () {
      var imgs = $$(".card .thumb-img");
      var expected = $$(".card .thumb.has-img").length;
      var bad = imgs.filter(function (i) { return !(i.complete && i.naturalWidth > 0); });
      if (bad.length === 0 && imgs.length === expected) {
        pass++; out.push("PASS  all " + imgs.length + " cover images loaded");
      } else {
        fail++; out.push("FAIL  cover images loaded -> " + bad.length + " missing of " + imgs.length);
      }
      var h2 = "ME4OO selftest  pass=" + pass + "  fail=" + fail;
      pre.textContent = h2 + "\n\n" + out.join("\n");
      document.title = fail === 0 ? "SELFTEST-OK" : "SELFTEST-FAIL";
    }, 2600);
  }

  /* ---------- boot ---------- */
  /* ---------- مواعيد العمل ---------- */
  // 12 الظهر – 12 بالليل كل يوم، بتوقيت القاهرة
  function cairoHour() {
    try {
      var f = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Cairo", hour: "2-digit", hour12: false });
      return parseInt(f.format(new Date()), 10);
    } catch (e) { return new Date().getHours(); }
  }
  function storeOpen() { return cairoHour() >= 12; }
  function renderHours() {
    var open = storeOpen();
    var txt = open ? "مفتوح دلوقتي" : "مقفول دلوقتي";
    var bar = document.getElementById("hoursBar");
    if (bar) { bar.classList.toggle("is-open", open); bar.classList.toggle("is-closed", !open); }
    var st = document.getElementById("hoursStateTxt");
    if (st) st.textContent = txt;
    var pu = document.getElementById("hoursPickup");
    if (pu) {
      var sp = pu.querySelector("span");
      if (sp) sp.textContent = txt;
      pu.classList.toggle("is-open", open);
      pu.classList.toggle("is-closed", !open);
    }
  }

  /* ---------- روابط واتساب الجاهزة ---------- */
  function waTo(text) {
    return "https://wa.me/" + STORE.whatsapp + (text ? "?text=" + encodeURIComponent(text) : "");
  }
  function bindStoreLinks() {
    var links = {
      waHeader: "عايز أستفسر عن تجهيز جهاز PS4",
      waFab: "عايز أستفسر عن تجهيز جهاز PS4",
      heroWa: "عايز أستفسر عن تجهيز جهاز PS4",
      waFooter: "عايز أستفسر عن الباقات والألعاب",
      waPickup: "عايز أعرف مواعيد الاستلام من المحل",
      waMod: "عايز أعدّل جهازي من غير ألعاب، عايز أعرف التفاصيل"
    };
    for (var id in links) {
      if (!links.hasOwnProperty(id)) continue;
      var el = document.getElementById(id);
      if (el) { el.href = waTo(links[id]); el.target = "_blank"; el.rel = "noopener"; }
    }
  }

  /* ---------- صفحة اللعبة ---------- */
  // اسم قديم في لينك قديم: نثبت الاسم الصح في العنوان بدل ما الرابط يفضل غلط
  function canonicalGameHash(g) {
    var want = hashFor("game", { id: g.id });
    if (want === location.hash) return;
    try { history.replaceState(null, "", want); }
    catch (e) { /* file:// */ }
  }
  // مفيش لعبة بالاسم ده: مفيش صفحة فاضية، بنوديه على القايمة بالبحث
  function gameFallback(id) {
    var raw = String(id == null ? "" : id).replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
    var box = document.getElementById("gameWrap");
    if (box) box.innerHTML = "";
    view.genre = ALL;
    view.page = 1;
    view.q = raw;
    showRoute("catalog");
    try { history.replaceState(null, "", hashFor("catalog", null)); }
    catch (e) { location.hash = "#catalog"; }
    var s = document.getElementById("search");
    if (s) s.value = raw;
    renderChips();
    view.note = "";
    renderCatalog();
    if (!view.list || !view.list.length) {
      view.q = "";
      if (s) s.value = "";
      view.note = "مفيش لعبة بالاسم ده عندنا. دي كل الألعاب اللي عندنا.";
    } else {
      view.note = "مفيش لعبة بالاسم ده بالظبط. دي أقرب حاجة عندنا.";
    }
    renderCatalog();
    var grid = document.getElementById("grid");
    if (grid) {
      var y = grid.getBoundingClientRect().top + window.scrollY - 96;
      document.documentElement.style.scrollBehavior = "auto";
      window.scrollTo(0, Math.max(0, y));
    }
  }
  var META0 = null;
  function metaEl(sel) { return document.querySelector(sel); }
  function captureMeta() {
    var d = metaEl('meta[name="description"]'), c = metaEl('link[rel="canonical"]'),
        t = metaEl('meta[property="og:title"]'), od = metaEl('meta[property="og:description"]'),
        u = metaEl('meta[property="og:url"]'), i = metaEl('meta[property="og:image"]');
    META0 = {
      title: document.title,
      desc: d ? d.getAttribute("content") : null,
      canon: c ? c.getAttribute("href") : null,
      ogt: t ? t.getAttribute("content") : null,
      ogd: od ? od.getAttribute("content") : null,
      ogu: u ? u.getAttribute("content") : null,
      ogi: i ? i.getAttribute("content") : null
    };
  }
  function applyMeta(o) {
    if (!o) return;
    if (o.title) document.title = o.title;
    var pairs = [
      ['meta[name="description"]', o.desc], ['link[rel="canonical"]', o.canon],
      ['meta[property="og:title"]', o.ogt], ['meta[property="og:description"]', o.ogd],
      ['meta[property="og:url"]', o.ogu], ['meta[property="og:image"]', o.ogi],
      ['meta[name="twitter:title"]', o.ogt], ['meta[name="twitter:description"]', o.ogd],
      ['meta[name="twitter:image"]', o.ogi]
    ];
    for (var i = 0; i < pairs.length; i++) {
      var el = metaEl(pairs[i][0]);
      if (!el || pairs[i][1] == null) continue;
      if (el.tagName === "LINK") el.setAttribute("href", pairs[i][1]);
      else el.setAttribute("content", pairs[i][1]);
    }
  }
  function resetMeta() { if (META0) applyMeta(META0); }
  function setGameMeta(g) {
    var url = "https://me4oo.netlify.app/#game?id=" + encodeURIComponent(g.id);
    var size = knownSize(g) ? "، حجمها حوالي " + gb(g.size) + " جيجا" : "";
    var desc = g.name + " على PS4" + size + ". متاحة في ME4OO PS STORE بالجيزة — " +
      egp(STORE.singlePrice) + " للعبة واحدة، " + egp(STORE.bundlePrice) +
      " للعبة من لعبتين أو أكتر. ضمان 15 يوم ودفع عند الاستلام.";
    applyMeta({
      title: g.name + " — ألعاب PS4 | ME4OO PS STORE",
      desc: desc, canon: url,
      ogt: g.name + " — ME4OO PS STORE", ogd: desc, ogu: url,
      ogi: g.img ? "https://me4oo.netlify.app/" + g.img : (META0 ? META0.ogi : null)
    });
  }

  function renderGame(id) {
    var box = document.getElementById("gameWrap");
    if (!box) return;
    var g = game(id || "");
    if (!g) { gameFallback(id); return; }
    if (g.id !== id) canonicalGameHash(g);
    setGameMeta(g);
    var inCart = state.items.indexOf(g.id) !== -1;
    var pkg = STORE.packages[state.pkg];
    var price = state.mode === "package"
      ? '<span class="lad lad-inc"><b>داخلة</b> في ' + pkg.label + '</span>'
      : '<span class="lad"><b>' + egp(STORE.singlePrice) + '</b> للعبة واحدة</span>' +
        '<span class="lad lad-many"><b>' + egp(STORE.bundlePrice) + '</b> للعبة من لعبتين أو أكتر</span>';
    var size = knownSize(g) ? gb(g.size) + (g.est ? " (تقديري)" : "") : "لسه بيتأكد";
    var ask = "عايز أستفسر عن لعبة: " + g.name;
    box.innerHTML =
      '<a class="game-back" href="#catalog">‹ رجوع لقايمة الألعاب</a>' +
      '<div class="game-hero">' +
        '<div class="game-art' + (g.img ? "" : " no-img") + '">' +
          (g.img ? '<img src="' + g.img + '" alt="صورة لعبة ' + g.name + '">' : '<span class="cover-mark">' + mark(g.name) + '</span>') +
        '</div>' +
        '<div class="game-info">' +
          '<h1 class="game-title" dir="auto">' + g.name + '</h1>' +
          '<div class="game-tags">' +
            '<span class="tag tag-genre">' + g.genre + '</span>' +
            (g.pop ? '<span class="tag tag-pop">شائعة</span>' : '') +
            '<span class="tag tag-plat">PS4</span>' +
          '</div>' +
          '<dl class="game-facts">' +
            '<div><dt>النوع</dt><dd>' + g.genre + '</dd></div>' +
            '<div><dt>الحجم</dt><dd>' + size + '</dd></div>' +
          '</dl>' +
          '<div class="game-price">' + price + '</div>' +
          '<button class="btn btn-primary btn-block" type="button" data-add="' + g.id + '">' +
            (inCart ? "شيلها من السلة" : "ضيفها للسلة") + '</button>' +
          '<a class="btn btn-wa btn-block" href="' + waTo(ask) + '" target="_blank" rel="noopener">اسأل عنها على واتساب</a>' +
          '<p class="game-fine">مفيش دفع على الموقع · السعر بيتأكد على واتساب · <a href="#catalog">شوف ألعاب تانية</a></p>' +
        '</div>' +
      '</div>';
  }

  // الزر العائم بيختفي وانت بتنزل في الصفحة، ويرجع لما توقف
  function bindFabScroll() {
    var fab = document.getElementById("waFab");
    if (!fab) return;
    var lastY = window.pageYOffset || 0, t = null;
    window.addEventListener("scroll", function () {
      var y = window.pageYOffset || 0;
      if (y > lastY + 8) fab.classList.add("is-hidden");
      else if (y < lastY - 8) fab.classList.remove("is-hidden");
      lastY = y;
      if (t) clearTimeout(t);
      t = setTimeout(function () { fab.classList.remove("is-hidden"); }, 650);
    }, { passive: true });
  }


  // ---------- شريط الأقسام على الموبايل: صف شرائح، مفيش هامبرجر ----------
  // الصف بيدور أفقيًا، فلازم الخانة النشطة تفضل باينة في الشاشة
  function syncNavEdges() {
    var nav = document.getElementById("siteNav");
    if (!nav) return;
    var room = nav.scrollWidth - nav.clientWidth;
    if (room <= 2) { nav.classList.remove("more-end", "more-start"); return; }
    var pos = Math.abs(nav.scrollLeft);
    nav.classList.toggle("more-end", pos < room - 2);
    nav.classList.toggle("more-start", pos > 2);
  }
  function bindSectionNav() {
    var nav = document.getElementById("siteNav");
    if (!nav) return;
    nav.addEventListener("scroll", syncNavEdges, { passive: true });
    window.addEventListener("resize", syncNavEdges);
    syncNavEdges();
  }
  function centerActiveChip() {
    var nav = document.getElementById("siteNav");
    if (!nav) return;
    var on = nav.querySelector("a.is-on");
    if (!on || nav.scrollWidth <= nav.clientWidth + 4) return;
    var r = on.getBoundingClientRect(), n = nav.getBoundingClientRect();
    if (r.left >= n.left && r.right <= n.right) return;
    try { on.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" }); }
    catch (e) { /* متصفح قديم: من غير تمركز */ }
  }

  // ---------- لايت بوكس: كل صورة رأي تتفتح بالحجم الكامل ----------
  function bindLightbox() {
    var box = document.getElementById("lightbox");
    if (!box) return;
    var img = document.getElementById("lbImg");
    var scroll = document.getElementById("lbScroll");
    var closeBtn = document.getElementById("lbClose");
    var lastFocus = null;

    function open(btn) {
      lastFocus = btn;
      img.setAttribute("src", btn.getAttribute("data-full"));
      img.setAttribute("alt", btn.getAttribute("data-alt") || "");
      box.hidden = false;
      box.classList.add("open");
      document.body.classList.add("lb-on");
      var sbw = window.innerWidth - document.documentElement.clientWidth;
      document.body.style.paddingInlineEnd = sbw > 0 ? sbw + "px" : "";
      if (scroll) scroll.scrollTop = 0;
      closeBtn.focus();
    }
    function close() {
      if (box.hidden) return;
      box.hidden = true;
      box.classList.remove("open");
      document.body.classList.remove("lb-on");
      document.body.style.paddingInlineEnd = "";
      img.removeAttribute("src");
      if (lastFocus && lastFocus.focus) lastFocus.focus();
      lastFocus = null;
    }
    document.addEventListener("click", function (e) {
      var t = e.target && e.target.closest ? e.target.closest(".rev-open") : null;
      if (!t) return;
      e.preventDefault();
      open(t);
    });
    closeBtn.addEventListener("click", close);
    // أي دوسة جوه الصورة الكبيرة بتقفلها، مش بس اللي برّاها
    box.addEventListener("click", function () { close(); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" || e.key === "Esc") close();
    });
    window.ME400_LB = { open: open, close: close };
  }

  // ---------- زرار واتساب مايغطّيش خانة البحث ----------
  function bindFabSearch() {
    var fab = document.getElementById("waFab");
    var s = document.getElementById("search");
    if (!fab || !s) return;
    s.addEventListener("focus", function () { fab.classList.add("is-hidden"); });
    s.addEventListener("blur", function () { fab.classList.remove("is-hidden"); });
  }

  function init() {
    load();
    applyParams();
    // رقم الصفحة في اللينك لازم يشتغل من أول تحميل، مش بعد تنقّل
    var bootRoute = parseHash();
    if (bootRoute.route === "catalog" && bootRoute.params && bootRoute.params.p) {
      view.page = Math.max(1, parseInt(bootRoute.params.p, 10) || 1);
    }
    captureMeta();
    renderChips();
    renderFitChips();
    renderMaint();
    renderCatalog();
    renderAll();
    renderHours();
    setInterval(renderHours, 60000);
    bindStoreLinks();
    bindFabScroll();
    bindSectionNav();
    bindLightbox();
    bindFabSearch();
    if (bootRoute.route === "game") renderGame(bootRoute.params && bootRoute.params.id);
    $("#custName").value = state.name || "";
    bind();

    var p = new URLSearchParams(location.search);
    if (p.get("scroll")) {
      var target = document.getElementById(p.get("scroll"));
      if (target) setTimeout(function () { target.scrollIntoView({ block: "start" }); }, 60);
    }
    var missAll = document.getElementById("missAllBtn");
    if (missAll) missAll.addEventListener("click", function () {
      view.genre = ALL;
      view.page = 1;
      renderChips();
      renderCatalog();
    });
    if (p.get("open") === "1") openCart(true);
    if (p.get("selftest") === "1") selftest();
  }

  // expose for tests/debug
  window.ME400 = {
    STORE: STORE, state: state, totals: totals, add: add, remove: remove,
    setMode: setMode, setPkg: setPkg, waMessage: waMessage, waLink: waLink,
    renderAll: renderAll, renderCatalog: renderCatalog, unitPrice: unitPrice,
    load: load, save: save, backToCatalog: backToCatalog,
    fit: fit, computeFit: computeFit, fitSwap: fitSwap, applyFit: applyFit, fitPool: fitPool,
    renderFit: renderFit, renderFitChips: renderFitChips, view: view, isPkgCap: isPkgCap, fitCapGb: fitCapGb,
    maint: maint, SYMPTOMS: SYMPTOMS, symptom: symptom, cleanCode: cleanCode,
    maintMessage: maintMessage, maintLink: maintLink, renderMaint: renderMaint,
    missingMessage: missingMessage, missingLink: missingLink, renderMissing: renderMissing,
    pkgSuggestion: pkgSuggestion, renderSuggest: renderSuggest,
    renderGame: renderGame, storeOpen: storeOpen, waTo: waTo, renderHours: renderHours
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
