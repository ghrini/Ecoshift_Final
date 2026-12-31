/* The crop library: any of 20 crops at any place, on the farm's own daily weather and soil.
   FAO-56 daily soil-water balance with the crop's FAO-56 coefficients, stage lengths stretched to the cell's GGCMI season, and the FAO-33
   yield response Ya/Ym = 1 - Ky (1 - ETa/ETc) over the season. Water is the only stress in the harvest figure: heat, frost, waterlogging, pests and nutrients
   are NOT modelled for these crops (temperature is used only to decide which crops can grow at a place, L.temperature below) and nothing here has been fitted to harvests. Every number is cited in DATA_NOTES.md ("Global Crops",
   "Global Method") or marked DESIGN (a choice made by the team).
   Iowa corn and soybeans keep their own fitted model in engine.js; this file is used for every other crop and for farms outside the U.S. */
(function () {
  'use strict';
  var FS = window.FS = window.FS || {};
  var L = FS.lib = {};
  var N = 365, YEAR0 = 319;   // model day 0 is 16 November = day 320 of a 365-day year
  var WHEAT_ROWS = [[15, 25, 50, 30], [20, 25, 60, 30], [15, 30, 65, 40], [40, 30, 40, 20], [40, 60, 60, 40], [20, 50, 60, 30]];   // FAO-56 Table 11, Barley/Oats/Wheat
  var WINTER_ROWS = [[20, 60, 70, 30], [30, 140, 40, 30], [160, 75, 75, 25]];                                                   // FAO-56 Table 11, Winter Wheat
  var LENTIL_ROWS = [[20, 30, 60, 40], [25, 35, 70, 40]], SUN_ROWS = [[25, 35, 45, 25]];
  // kc: [initial, mid-season, end] FAO-56 Table 12; zr: rooting depth m [min, max] and p: Table 22; ky: Table 24 (FAO I&D 33), null = not in that
  // table (then 1 is used, DESIGN). Where Table 12 gives a range (for example 0.25-0.4) the middle of it is used (DESIGN).
  // `borrow` says which values come from another crop because FAO-56 has none for this one (DESIGN).
  var C = L.CROPS = {
    maize:        { name: 'maize', many: 'maize', kc: [0.3, 1.2, 0.475], zr: [1.0, 1.7], p: 0.55, ky: 1.25, stages: [[30, 50, 60, 40], [25, 40, 45, 30], [20, 35, 40, 30], [30, 40, 50, 30], [30, 40, 50, 50]], group: 'cereal', gdhy: true, id: 'corn' },
    wheat_spring: { name: 'wheat (spring type)', many: 'wheat', kc: [0.3, 1.15, 0.325], zr: [1.0, 1.5], p: 0.55, ky: 1.15, stages: WHEAT_ROWS, group: 'cereal', gdhy: true },
    wheat_winter: { name: 'wheat (winter type)', many: 'winter wheat', kc: [0.7, 1.15, 0.325], kcIniFrozen: 0.4, zr: [1.5, 1.8], p: 0.55, ky: 1.05, stages: WINTER_ROWS, group: 'cereal', gdhy: true },
    rice:         { name: 'rice', many: 'rice', kc: [1.05, 1.2, 0.75], zr: [0.5, 1.0], p: 0.20, ky: null, stages: [[30, 30, 60, 30], [30, 30, 80, 40]], group: 'cereal', gdhy: true, paddy: true },
    sorghum:      { name: 'sorghum', many: 'sorghum', kc: [0.3, 1.05, 0.55], zr: [1.0, 2.0], p: 0.55, ky: 0.9, stages: [[20, 35, 40, 30], [20, 35, 45, 30]], group: 'cereal' },
    millet:       { name: 'millet', many: 'millet', kc: [0.3, 1.0, 0.3], zr: [1.0, 2.0], p: 0.55, ky: null, stages: [[15, 25, 40, 25], [20, 30, 55, 35]], group: 'cereal' },
    barley:       { name: 'barley', many: 'barley', kc: [0.3, 1.15, 0.25], zr: [1.0, 1.5], p: 0.55, ky: null, stages: WHEAT_ROWS, group: 'cereal' },
    oats:         { name: 'oats', many: 'oats', kc: [0.3, 1.15, 0.25], zr: [1.0, 1.5], p: 0.55, ky: null, stages: WHEAT_ROWS, group: 'cereal' },
    rye:          { name: 'cereal rye', many: 'cereal rye', kc: [0.7, 1.15, 0.325], kcIniFrozen: 0.4, zr: [1.5, 1.8], p: 0.55, ky: null, stages: WINTER_ROWS, group: 'cereal', borrow: 'FAO-56 has no cereal rye crop coefficients, so winter wheat values are used' },
    soybean:      { name: 'soybeans', many: 'soybeans', kc: [0.4, 1.15, 0.5], zr: [0.6, 1.3], p: 0.50, ky: 0.85, stages: [[15, 15, 40, 15], [20, 32.5, 60, 25], [20, 25, 75, 30]], group: 'legume', gdhy: true },
    groundnut:    { name: 'groundnuts', many: 'groundnuts', kc: [0.4, 1.15, 0.6], zr: [0.5, 1.0], p: 0.50, ky: 0.70, stages: [[25, 35, 45, 25], [35, 35, 35, 35], [35, 45, 35, 25]], group: 'legume' },
    beans:        { name: 'dry beans', many: 'dry beans', kc: [0.4, 1.15, 0.35], zr: [0.6, 0.9], p: 0.45, ky: 1.15, stages: [[20, 30, 40, 20], [15, 25, 35, 20], [25, 25, 30, 20]], group: 'legume' },
    peas:         { name: 'dry peas', many: 'dry peas', kc: [0.4, 1.15, 0.3], zr: [0.6, 1.0], p: 0.40, ky: 1.15, stages: [[15, 25, 35, 15], [20, 30, 35, 15], [35, 25, 30, 20]], group: 'legume' },
    lentil:       { name: 'lentils', many: 'lentils', kc: [0.4, 1.10, 0.3], zr: [0.6, 0.8], p: 0.50, ky: null, stages: LENTIL_ROWS, group: 'legume' },
    chickpea:     { name: 'chickpeas', many: 'chickpeas', kc: [0.4, 1.0, 0.35], zr: [0.6, 1.0], p: 0.50, ky: null, stages: LENTIL_ROWS, group: 'legume', borrow: 'FAO-56 has no stage lengths for chickpeas, so the lentil shares are used' },
    potato:       { name: 'potatoes', many: 'potatoes', kc: [0.5, 1.15, 0.75], zr: [0.4, 0.6], p: 0.35, ky: 1.1, stages: [[25, 30, 37.5, 30], [25, 30, 45, 30], [30, 35, 50, 30], [45, 30, 70, 20], [30, 35, 50, 25]], group: 'root' },
    cassava:      { name: 'cassava', many: 'cassava', kc: [0.3, 0.8, 0.3], zr: [0.5, 0.8], p: 0.35, ky: null, stages: [[20, 40, 90, 60]], group: 'root' },
    cotton:       { name: 'cotton', many: 'cotton', kc: [0.35, 1.175, 0.6], zr: [1.0, 1.7], p: 0.65, ky: 0.85, stages: [[30, 50, 60, 55], [45, 90, 45, 45], [30, 50, 55, 45]], group: 'fibre' },
    sunflower:    { name: 'sunflowers', many: 'sunflowers', kc: [0.35, 1.075, 0.35], zr: [0.8, 1.5], p: 0.45, ky: 0.95, stages: SUN_ROWS, group: 'oilseed' },
    rapeseed:     { name: 'canola (rapeseed)', many: 'canola', kc: [0.35, 1.075, 0.35], zr: [1.0, 1.5], p: 0.60, ky: null, stages: SUN_ROWS, group: 'oilseed', borrow: 'FAO-56 has no stage lengths for rapeseed, so the sunflower shares are used' }
  };
  var ORDER = L.ORDER = Object.keys(C);
  L.GDHY_WORDS = 'maize, rice, wheat and soybeans';
  var KY_NEUTRAL = 1;                        // DESIGN: no Table 24 value
  var KC_BARE = 0.30, ZR_BARE = 1.0, ZR_START = 0.2, P_BARE = 0.55, P_ADJ = 0.04, PROFILE_MIN = 1.5;   // as in engine.js
  var START_DEPLETION = 0.25, SPIN_DAYS = 365;                                                          // DESIGN
  var RUNOFF_P0 = 5, RUNOFF_FLAT = 0.10, RUNOFF_STEEP = 0.25, STEEP = 6, SURPLUS_CAP = 0.30;           // as in engine.js
  var LOW_WATER = 0.2;                       // DESIGN: if a middle season yields under 20% of the no-stress yield, no harvest figure is given
  var PCT_CAP = 125;                         // DESIGN, as in engine.js
  var DRY_WEEK_KS = 0.85;                    // DESIGN, as in engine.js
  var TREND_MIN_YEARS = 10, TREND_RECENT = 2012, CHECK_MIN_YEARS = 15;                                  // DESIGN
  var GROUPS = {                             // DESIGN: which library crops each group word in rotation_effects.csv stands for
    'cereals': ['maize', 'wheat_spring', 'wheat_winter', 'rice', 'sorghum', 'millet', 'barley', 'oats', 'rye'],
    'main crops': ['maize', 'wheat_spring', 'wheat_winter', 'rice', 'sorghum', 'millet', 'barley', 'oats', 'rye'],
    'grain legumes': ['soybean', 'groundnut', 'beans', 'peas', 'lentil', 'chickpea'],
    'legumes': ['soybean', 'groundnut', 'beans', 'peas', 'lentil', 'chickpea'],
    'temperate grain legumes': ['peas', 'lentil', 'chickpea'],
    'temperate oilseeds': ['rapeseed'],
    'non-legume': ['maize', 'wheat_spring', 'wheat_winter', 'rice', 'sorghum', 'millet', 'barley', 'oats', 'rye', 'potato', 'cassava', 'cotton', 'sunflower', 'rapeseed']
  };
  var WORDS = [['maize', /\b(?:maize|corn|mielies)\b/], ['wheat_winter', /\bwinter wheat\b/], ['wheat_spring', /\b(?:spring )?wheat\b/], ['rice', /\b(?:rice|paddy)\b/], ['sorghum', /\b(?:sorghum|milo|jowar)\b/],
    ['millet', /\b(?:millet|bajra)\b/], ['barley', /\bbarley\b/], ['oats', /\boats?\b/], ['rye', /\brye\b/], ['soybean', /\bsoy(?:a)?(?:[ -]?beans?)?\b/], ['groundnut', /\b(?:groundnuts?|peanuts?)\b/],
    ['chickpea', /\b(?:chick[ -]?peas?|garbanzos?)\b/], ['peas', /\b(?:dry )?peas?\b/], ['beans', /\b(?:dry |kidney |common )?beans?\b/], ['lentil', /\blentils?\b/], ['potato', /\bpotato(?:es)?\b/], ['cassava', /\b(?:cassava|manioc|yuca)\b/],
    ['cotton', /\bcotton\b/], ['sunflower', /\bsunflowers?\b/], ['rapeseed', /\b(?:canola|rapeseed|oilseed rape)\b/]];
  // the library id for a word a farmer or a map file used, or null. 'wheat' becomes the spring type unless "winter" is said.
  L.fromWord = function (s) {
    var t = String(s || '').toLowerCase().replace(/_/g, ' ').trim();
    if (C[t.replace(/ /g, '_')]) return t.replace(/ /g, '_');
    for (var i = 0; i < WORDS.length; i++) if (WORDS[i][1].test(t)) return WORDS[i][0];
    return null;
  };
  // every library crop named in a sentence, in the order they appear
  L.wordsIn = function (s) {
    var t = String(s || '').toLowerCase(), out = [];
    WORDS.forEach(function (w) {
      var m = w[1].exec(t);
      if (!m) return;
      out.push({ id: w[0], at: m.index });
      t = t.slice(0, m.index) + new Array(m[0].length + 1).join(' ') + t.slice(m.index + m[0].length);
    });
    return out.sort(function (a, b) { return a.at - b.at; }).map(function (x) { return x.id; });
  };
  L.has = function (id) { return Object.prototype.hasOwnProperty.call(C, id); };
  L.name = function (id) { return L.has(id) ? C[id].name : String(id || 'no crop'); };
  L.cap = function (s) { return s.charAt(0).toUpperCase() + s.slice(1); };
  L.planLabel = function (crops) { return L.cap(crops.map(L.name).join(', then ')); };
  L.planId = function (crops) { return 'g:' + crops.join('+'); };
  L.cropsOf = function (planId) { return /^g:/.test(String(planId)) ? String(planId).slice(2).split('+').filter(L.has) : []; };

  // ---------------------------------------------------------------- what the server knows about the farm's cell (/api/cropdata)
  L.data = null;
  L.setData = function (d) { L.data = d && d.crops ? d : null; cache = {}; };
  function info(id) { return (L.data && L.data.crops && L.data.crops[id]) || null; }
  // numbers the farmer typed: costs and prices per hectare / per tonne in local money, usual harvest in t/ha, per crop
  L.inputs = { cost: {}, price: {}, normal: {} };
  L.KEY = 'fieldshift.lib.v1';
  L.load = function () {
    try { var j = JSON.parse(localStorage.getItem(L.KEY) || 'null'); if (j) ['cost', 'price', 'normal'].forEach(function (k) { L.inputs[k] = j[k] || {}; }); } catch (e) { /* none saved */ }
  };
  L.save = function () { try { localStorage.setItem(L.KEY, JSON.stringify(L.inputs)); } catch (e) { /* storage blocked */ } };
  L.setInput = function (kind, crop, value) {
    var v = value === '' || value == null ? null : Number(value);
    if (v != null && isFinite(v) && v >= 0) L.inputs[kind][crop] = v; else delete L.inputs[kind][crop];
    L.save();
  };
  L.load();

  // ---------------------------------------------------------------- normal yield, price, preceding crop
  // GDHY: straight line (least squares) through the yearly values 1981-2016 at this cell, read off at the last year with a value.
  L.trend = function (g) {
    if (!g || !g.yields) return null;
    var xs = [], ys = [], i;
    for (i = 0; i < g.yields.length; i++) if (g.yields[i] != null) { xs.push(g.first + i); ys.push(g.yields[i]); }
    if (xs.length < TREND_MIN_YEARS || xs[xs.length - 1] < TREND_RECENT) return null;
    var n = xs.length, mx = mean(xs), my = mean(ys), num = 0, den = 0;
    for (i = 0; i < n; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) * (xs[i] - mx); }
    var slope = den ? num / den : 0, at = xs[n - 1], v = my + slope * (at - mx);
    return v > 0 ? { t: v, year: at, first: xs[0], n: n, slope: slope } : null;
  };
  // ---- plausible harvests (DATA_NOTES.md, "Plausible Harvests")
  // the most a national average can be (from all countries, sent by the server), or null
  function worldLimit(id) { var d = info(id); return d && d.limit > 0 ? d.limit : null; }
  // the most a GDHY square can be: that, and 1.5 times the best year FAOSTAT records for the country (our own rule)
  function squareLimit(id) {
    var d = info(id), y = (d && d.fao && d.fao.yield) || [], best = 0, i, w = worldLimit(id);
    for (i = 0; i < y.length; i++) best = Math.max(best, y[i].t_ha);
    var c = best > 0 ? 1.5 * best : null;
    return c == null ? w : w == null ? c : Math.min(c, w);
  }
  // { trend, tooHigh } for this crop's GDHY square; trend is null without a record
  function square(id) {
    var d = info(id), tr = d && L.trend(d.gdhy), lim = tr && squareLimit(id);
    return { trend: tr || null, tooHigh: !!(tr && lim != null && tr.t > lim) };
  }
  L.gdhyRejected = function (id) { return square(id).tooHigh; };
  L.normalYield = function (id) {
    var own = L.inputs.normal[id];
    if (own > 0) return { t: own, kind: 'farmer', source: 'your usual harvest, as you entered it' };
    var d = info(id), g = square(id), tr = g.trend;
    if (tr && !g.tooHigh) return { t: tr.t, kind: 'gdhy', source: 'GDHY satellite-based record for your 0.5 degree square: straight-line trend of ' + tr.first + '-' + tr.year + ' read at ' + tr.year };
    var y = d && d.fao && d.fao.yield;
    if (y && y.length) {
      var last = y.slice(-5), v = mean(last.map(function (r) { return r.t_ha; })), lim = worldLimit(id);
      if (lim != null && v > lim) return null;
      return { t: v, kind: 'fao', source: 'FAOSTAT national average yield for ' + countryName() + ', ' + last[0].year + '-' + last[last.length - 1].year +
        (g.tooHigh ? '. The GDHY record for your square is far above anything ' + countryName() + ' records, so it is not used' : '') };
    }
    return null;
  };
  // why there is no normal harvest, when a published figure exists but is not believable
  L.noNormalWhy = function (id) {
    if (L.normalYield(id)) return '';
    var d = info(id), has = square(id).tooHigh || !!(d && d.fao && d.fao.yield && d.fao.yield.length);
    return has ? 'the published figures for ' + countryName() + ' are far above what is believable' : '';
  };
  function countryName() { var c = L.data && L.data.country; if (!c) return 'your country'; if (c.name) return c.name; try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(c.cc); } catch (e) { return c.cc; } }
  L.countryName = countryName;
  L.price = function (id) {
    var own = L.inputs.price[id], d = info(id), p = d && d.fao && d.fao.price && d.fao.price.length ? d.fao.price[d.fao.price.length - 1] : null;
    var cur = (p && p.currency) || (L.data && L.data.country && L.data.country.currency) || '';
    if (own > 0) return { v: own, currency: cur, source: 'your own price' };
    return p ? { v: p.value, currency: cur, year: p.year, source: 'FAOSTAT national farm-gate average for ' + countryName() + ' in ' + p.year } : null;
  };
  // a price per unit is small, so it keeps its decimals
  L.priceMoney = function (v, currency) { return (currency ? currency + ' ' : '') + Number(v).toLocaleString('en-US', { maximumFractionDigits: v < 10 ? 2 : v < 100 ? 1 : 0 }) + (currency ? '' : ' (local currency)'); };
  L.money = function (v, currency) { var r = Math.round(v); return (r < 0 ? '−' : '') + (currency ? currency + ' ' : '') + Math.abs(r).toLocaleString('en-US') + (currency ? '' : ' (local currency)'); };

  // ---------------------------------------------------------------- the crop before
  // Effects come only from rows of rotation_effects.csv marked verified=yes (the server reads the file; no number is kept here).
  // Each study is used with its own comparison only:
  //   "legume pre-crop vs non-legume pre-crop" (Zhao et al. 2022): after a legume, against after a non-legume.
  //   "rotation vs monoculture" (Mudare et al. 2025): after a different crop, against after the same crop.
  // Regional and sub-group rows are not applied (their spread is quoted); a row whose interval reaches zero counts as no effect.
  var LEGUMES = GROUPS.legumes, CEREALS = GROUPS.cereals;
  var OTHERS = ['potato', 'cassava', 'cotton', 'sunflower', 'rapeseed'];   // "non-legume, non-cereal groups (tubers, oil, grass fodder, fibre)"
  L.isLegume = function (id) { return LEGUMES.indexOf(id) >= 0; };
  function sameCrop(a, b) { return a === b || (/^wheat/.test(a || '') && /^wheat/.test(b || '')); }
  function followScore(word, crop) {
    var w = String(word).toLowerCase().trim();
    if (w === 'all main crops' || w === 'subsequent crop') return 1;
    if (w === 'cereals') return CEREALS.indexOf(crop) >= 0 ? 2 : 0;
    var d = L.fromWord(w);
    return d && sameCrop(d, crop) ? 3 : 0;
  }
  function precedeScore(word, prev) {
    var w = String(word).toLowerCase().trim(), leg = LEGUMES.indexOf(prev) >= 0;
    if (w === 'any different crop') return 1;
    if (w === 'legumes') return leg ? 3 : 0;
    if (w === 'non-legumes') return leg ? 0 : 2;
    if (/^non-legume, non-cereal/.test(w)) return OTHERS.indexOf(prev) >= 0 ? 3 : 0;
    if (w === 'common bean') return prev === 'beans' ? 4 : 0;
    if (w === 'pea') return prev === 'peas' ? 4 : 0;
    return 0;                                    // fodder legumes, pigeon pea, mucuna, mixtures: not crops of this library
  }
  function familyOf(r) { var c = String(r.comparison || '').toLowerCase(); return /vs non-legume/.test(c) ? 'legume' : /monoculture/.test(c) ? 'rotation' : null; }
  function allRows(rows) { return rows || (L.data && L.data.rotation && L.data.rotation.rows) || []; }
  function verified(r) { return String(r.verified || '').toLowerCase() === 'yes'; }
  function general(r) { return !/subset|sites|monoculture, no n/i.test(String(r.conditions || '')); }
  // the best verified row of one family for crop `crop` after `prev`
  L.effect = function (family, prev, crop, rows) {
    if (!prev || !L.has(prev) || !L.has(crop) || sameCrop(prev, crop)) return null;
    if (family === 'legume' && (!L.isLegume(prev) || L.isLegume(crop))) return null;
    var best = null, score = 0;
    allRows(rows).forEach(function (r) {
      if (!verified(r) || familyOf(r) !== family || !general(r) || String(r.unit).toLowerCase() !== 'percent') return;
      var f = followScore(r.following_crop, crop), p = precedeScore(r.preceding_crop_group, prev), v = parseFloat(r.effect);
      if (!f || !p || !isFinite(v)) return;
      if (f * 10 + p > score) {
        score = f * 10 + p;
        var lo = parseFloat(r.ci_low), hi = parseFloat(r.ci_high);
        best = { pct: v, lo: lo, hi: hi, clear: !(lo <= 0 && hi >= 0), family: family, row: r };
      }
    });
    return best;
  };
  function factorOf(hit) { return hit && hit.clear ? 1 + hit.pct / 100 : 1; }
  // Harvest of `crop` after `prev`, relative to how the field is normally run: the current plan's first crop `refCrop` after `refPrev`.
  L.relative = function (prev, crop, refPrev, refCrop, rows) {
    var none = { factor: 1, hit: null };
    if (!prev || !L.has(prev) || !L.has(refPrev)) return none;
    var same = sameCrop(prev, crop), refSame = sameCrop(refPrev, refCrop), h;
    if (same && !refSame) {                       // the same crop twice, where the field is normally rotated
      h = L.effect('rotation', sameCrop(refPrev, crop) ? refCrop : refPrev, crop, rows);
      return h ? { factor: 1 / factorOf(h), hit: h } : none;
    }
    if (!same && refSame) { h = L.effect('rotation', prev, crop, rows); return h ? { factor: factorOf(h), hit: h } : none; }
    if (same) return none;
    var leg = L.isLegume(prev), refLeg = L.isLegume(refPrev);
    if (leg && !refLeg) { h = L.effect('legume', prev, crop, rows); return h ? { factor: factorOf(h), hit: h } : none; }
    if (!leg && refLeg) { h = L.effect('legume', refPrev, crop, rows); return h ? { factor: 1 / factorOf(h), hit: h } : none; }
    return none;
  };
  // the published finding for this pair, in words
  L.rotationText = function (prev, crop, rows) {
    if (!prev || !L.has(prev)) return 'No crop before ' + L.name(crop) + ' is known, so no preceding-crop effect is used.';
    var same = sameCrop(prev, crop), family = !same && L.isLegume(prev) && !L.isLegume(crop) ? 'legume' : 'rotation';
    var other = same ? (crop === 'maize' ? 'soybean' : 'maize') : prev;
    var h = L.effect(family, other, crop, rows);
    if (!h && family === 'legume') { family = 'rotation'; h = L.effect(family, other, crop, rows); }
    var head = L.cap(L.name(crop)) + ' after ' + L.name(prev) + ': ';
    if (!h) return head + 'no published effect used for this pair.';
    var r = h.row, ci = isFinite(h.lo) && isFinite(h.hi) ? ' (likely range ' + h.lo + '% to ' + h.hi + '%)' : '';
    if (!h.clear) return head + 'trials found no clear effect' + ci + ', so none is used. Source: ' + r.paper + '.';
    var subs = allRows(rows).filter(function (x) { return verified(x) && familyOf(x) === family && /subset/i.test(x.conditions) && x.paper === r.paper && x.preceding_crop_group === r.preceding_crop_group; }).map(function (x) { return parseFloat(x.effect); }).filter(isFinite);
    var words = same ? 'the same crop again. In trials, putting a different crop first gave about ' + h.pct + '% more' + ci
      : family === 'legume' ? 'trials found about ' + h.pct + '% more than after a crop that is not a legume' + ci : 'trials found about ' + h.pct + '% more than after ' + L.name(crop) + ' again' + ci;
    var text = head + words + '. A world average from field trials, not a result for your field' + (subs.length ? '; for all crops together, regional averages in the same study run from ' + Math.min.apply(null, subs) + '% to ' + Math.max.apply(null, subs) + '%' : '') + '. Source: ' + r.paper + '.';
    if (family === 'legume') {
      var slope = allRows(rows).filter(function (x) { return verified(x) && /50 kg n/i.test(x.comparison); })[0], zero = allRows(rows).filter(function (x) { return verified(x) && /n rate above which/i.test(x.comparison) && x.paper === r.paper; })[0];
      if (slope) text += ' The gain shrinks by about ' + Math.abs(parseFloat(slope.effect)) + ' points for each extra 50 kg of nitrogen per hectare on the ' + L.name(crop) + (zero ? ', and is gone above about ' + parseFloat(zero.effect) + ' kg' : '') + '.';
    }
    return text;
  };

  // ---------------------------------------------------------------- planting date and season length
  function lengthOf(cal) { return ((cal.maturity - cal.plant) % N + N) % N || N; }
  function doyOf(month, day) { return Math.round((Date.UTC(2027, month - 1, day) - Date.UTC(2027, 0, 1)) / 864e5) + 1; }
  function dayOfDoy(doy) { var t = new Date(Date.UTC(2027, 0, 1) + (doy - 1) * 864e5); return { month: t.getUTCMonth() + 1, day: t.getUTCDate() }; }
  L.dayOfDoy = dayOfDoy;
  // { plant (day of year), length (days), basis: 'ggcmi' | 'farmer' | 'rule' }
  // fallback(lat, lon) is the old rule of thumb (calendar.js); `month` is a planting month the farmer chose.
  L.calendarFor = function (id, irrigated, month, fallback) {
    var d = info(id), c = d && d.calendar, hit = c && ((irrigated ? c.ir : c.rf) || c.rf || c.ir);
    var rows = C[id].stages, mid = rows[Math.floor(rows.length / 2)], tableLen = Math.round(mid[0] + mid[1] + mid[2] + mid[3]);
    var out = hit ? { plant: Math.min(N, hit.plant), length: lengthOf(hit), basis: 'ggcmi' } : null;
    if (!out) {
      var f = fallback || { month: 4, day: 28 };
      if (id === 'wheat_winter' || id === 'rye') f = f.south ? { month: 5, day: 15 } : { month: 10, day: 15 };   // DESIGN: autumn-sown
      out = { plant: doyOf(f.month, f.day), length: tableLen, basis: 'rule' };
    }
    if (month >= 1 && month <= 12) { out.plant = doyOf(month, 15); out.basis = 'farmer'; }
    return out;
  };
  // the FAO-56 stage row whose total is closest to this season, stretched to it: [initial, development, mid, late] days
  L.stagesFor = function (id, length) {
    var rows = C[id].stages, best = rows[0], d = Infinity, i;
    for (i = 0; i < rows.length; i++) { var t = rows[i][0] + rows[i][1] + rows[i][2] + rows[i][3]; if (Math.abs(t - length) < d) { d = Math.abs(t - length); best = rows[i]; } }
    var tot = best[0] + best[1] + best[2] + best[3];
    return best.map(function (x) { return x * length / tot; });
  };
  L.kcAt = function (kc, st, j) {          // FAO-56 crop coefficient curve: flat, rising, flat, falling
    var a = st[0], b = a + st[1], c = b + st[2], e = c + st[3];
    if (j < a) return kc[0];
    if (j < b) return kc[0] + (kc[1] - kc[0]) * (j - a) / st[1];
    if (j < c) return kc[1];
    return kc[1] + (kc[2] - kc[1]) * Math.min(1, (j - c) / Math.max(1, e - c));
  };
  L.kyOf = function (id) { return C[id].ky == null ? KY_NEUTRAL : C[id].ky; };
  L.yieldFactor = function (ky, etc, eta) { return etc > 0 ? Math.max(0, Math.min(1, 1 - ky * (1 - eta / etc))) : 1; };

  // ---------------------------------------------------------------- the daily soil-water balance over one cycle of crops
  // W: { tx, tn, P, et0, irr (mm/day or null), k (calendar shift in days) } as one long series. crops: [{ id, plant, length }].
  // prev: { id, plant, length } of last year's crop or null. soil: { awc, slope, kdr }. anchor: first day of the season searched from.
  function doyAt(W, t) { return (((YEAR0 + t + W.k) % N) + N) % N + 1; }
  function nextDay(W, from, doy) { return from + (((doy - doyAt(W, from)) % N) + N) % N; }
  L.run = function (W, crops, prev, soil, irrigated, anchor, detail) {
    var seg = [], t = anchor, i, n = W.P.length;
    for (i = 0; i < crops.length; i++) {
      var at = nextDay(W, t, crops[i].plant);
      seg.push({ c: crops[i], from: at, to: at + crops[i].length, own: true });
      t = at + crops[i].length;
    }
    var first = seg[0].from, last = seg[seg.length - 1].to;
    if (last > n) return null;                                   // the record ends before this cycle does
    var start = Math.max(0, first - SPIN_DAYS);
    if (prev) {
      var p0 = nextDay(W, Math.max(0, first - prev.length - SPIN_DAYS + 1), prev.plant), pick = null;
      while (p0 + prev.length <= first) { pick = p0; p0 = nextDay(W, p0 + 1, prev.plant); }
      if (pick != null && pick >= start) seg.unshift({ c: prev, from: pick, to: pick + prev.length, own: false });
    }
    var zmaxAll = PROFILE_MIN;
    seg.forEach(function (s) {
      var c = C[s.c.id];
      s.st = L.stagesFor(s.c.id, s.c.length); s.zmax = c.zr[irrigated ? 0 : 1];   // FAO-56 Table 22 note: smaller value for irrigation, larger for rainfed
      zmaxAll = Math.max(zmaxAll, s.zmax);
      s.kc = [c.kc[0], c.kc[1], c.kc[2]];
      if (c.kcIniFrozen && W.frozen) s.kc[0] = c.kcIniFrozen;
      s.etc = 0; s.eta = 0; s.irr = 0; s.dry = 0;
    });
    var awc = soil.awc, rf = soil.slope >= STEEP ? RUNOFF_STEEP : RUNOFF_FLAT, kdr = soil.kdr == null ? 1 : soil.kdr;
    var zr = ZR_BARE, Dr = START_DEPLETION * awc * zr, Ds = START_DEPLETION * awc * (zmaxAll - zr), k = 0;
    var D = detail ? { from: start, G: [], ks: [], sw: [], seg: [], stage: [] } : null;
    var end = detail ? Math.min(n, last + 120) : last;
    for (var d = start; d < end; d++) {
      while (k < seg.length && d >= seg[k].to) k++;
      var s = k < seg.length && d >= seg[k].from ? seg[k] : null;
      var j = s ? d - s.from : 0, c = s ? C[s.c.id] : null;
      var Kc = s ? L.kcAt(s.kc, s.st, j) : KC_BARE, zn = s ? ZR_START + (s.zmax - ZR_START) * Math.min(1, j / Math.max(1, s.st[0] + s.st[1])) : ZR_BARE;   // DESIGN: roots reach full depth at mid-season
      if (zn > zr + 1e-9) { var zs = zmaxAll - zr, mv = zs > 1e-6 ? Ds / zs * (zn - zr) : 0; Dr += mv; Ds -= mv; }
      else if (zn < zr - 1e-9) { var mv2 = (Dr > 0 ? Dr : 0) / zr * (zr - zn); Dr -= mv2; Ds += mv2; }
      zr = zn;
      var ETc = Kc * W.et0[d], TAW = awc * zr;
      var p = Math.max(0.1, Math.min(0.8, (s ? c.p : P_BARE) + P_ADJ * (5 - ETc))), RAW = p * TAW;
      var paddy = !!(s && c.paddy && (irrigated || W.irr));       // irrigated paddy is held under water: taken as never short of water
      if (s && irrigated && !paddy && Dr > RAW) { s.irr += Dr; Dr = 0; }   // FAO-56 ch. 8: water when the easily available water is used up
      var Ks = paddy ? 1 : Dr <= RAW ? 1 : Math.max(0, Math.min(1, (TAW - Dr) / ((1 - p) * TAW)));
      var ETa = Ks * ETc, P = W.P[d], RO = P > RUNOFF_P0 ? rf * (P - RUNOFF_P0) : 0;
      Dr = Dr - (P - RO) + ETa - (W.irr ? W.irr[d] : 0);
      if (paddy) Dr = 0;
      if (Dr > TAW) Dr = TAW;
      if (Dr < 0) {
        var sur = -Dr, drained = sur * kdr; sur -= drained;
        Ds -= drained; if (Ds < 0) Ds = 0;
        Dr = -Math.min(sur, SURPLUS_CAP * TAW);
      }
      if (s) { s.etc += ETc; s.eta += ETa; if (Ks < DRY_WEEK_KS) s.dry++; }
      if (D) {
        D.G.push(s ? Math.max(0, Math.min(1, (Kc - 0.2) / 1.0)) : 0.08);   // display only (DESIGN)
        D.ks.push(Ks); D.sw.push(Math.max(0, Math.min(1, 1 - Dr / TAW))); D.seg.push(s ? k : -1);
        var st = s ? s.st : null;
        D.stage.push(!s ? 'residue' : j < st[0] / 2 ? 'planted' : j < st[0] ? 'emerged' : j < st[0] + st[1] ? 'vegetative' : j < st[0] + st[1] + st[2] / 2 ? 'flowering' : j < st[0] + st[1] + st[2] ? 'grainfill' : 'mature');
      }
    }
    var out = seg.filter(function (s) { return s.own; }).map(function (s) {
      return { id: s.c.id, from: s.from, to: s.to, etc: s.etc, eta: s.eta, irr: s.irr, dry: s.dry, ya: L.yieldFactor(L.kyOf(s.c.id), s.etc, s.eta) };
    });
    return { crops: out, D: D, seg: seg };
  };

  // ---------------------------------------------------------------- can this crop grow here at all? (temperature only)
  // The numbers are data/global/crop_temperatures.csv (tests/suitability.test.js compares the two); sources and pages are there and in
  // DATA_NOTES.md ("Crop Suitability"). A crop with nothing here is not checked. base/upper/gdd: FAO AquaCrop, degree-days only where it
  // publishes a cultivar range (its low end is used); min/max: mean temperature while growing, FAO Kenya agro-ecological zones study;
  // frost [early, later]: FAO Frost Protection Table 4.5 (the colder end of each range); heat: AquaCrop, note only; longest: longest cycle in that study.
  var T = L.TEMPS = {
    maize: { shortest: 70, min: 15, frost: [-3, -3], heat: 40, wide: { min: 9.5, frost: [-5, -5] } },
    wheat_spring: { shortest: 100, base: 0, upper: 26, gdd: 1500, min: 10, max: 22.5, longest: 190, frost: [-10, -4], heat: 35, wide: { min: 9, max: 29 } },
    wheat_winter: { base: 0, upper: 26, gdd: 1500, max: 22.5, longest: 190, heat: 35, wide: { max: 28, gdd: 950 } },
    rice: { shortest: 80, base: 8, upper: 30, gdd: 1500, min: 20, longest: 140, frost: [-1, -1], heat: 35, wide: { min: 12.5, gdd: 700, frost: [-3, -3] } },
    sorghum: { shortest: 70, min: 15, longest: 300, frost: [-3, -3], heat: 40 },
    millet: { shortest: 60, min: 20, longest: 100, frost: [-3, -3] },
    barley: { shortest: 90, min: 10, max: 22.5, longest: 180, frost: [-8, -4], heat: 35 },
    oats: { shortest: 90, min: 10, max: 22.5, longest: 180, frost: [-9, -4] },
    soybean: { shortest: 80, base: 5, upper: 30, gdd: 2000, min: 17.5, longest: 140, frost: [-4, -3], heat: 40, wide: { min: 8, gdd: 400, frost: [-5, -4] } },
    groundnut: { shortest: 80, min: 20, longest: 140, frost: [-1, -1] },
    beans: { shortest: 90, min: 10, max: 25, longest: 180, frost: [-6, -4] },
    peas: { frost: [-8, -4] },
    lentil: { frost: [-8, -4] },
    potato: { shortest: 90, base: 2, upper: 26, gdd: 800, min: 10, max: 22.5, longest: 170, frost: [-3, -2] },
    cassava: { shortest: 150, min: 17.5, longest: 330 },
    cotton: { shortest: 160, base: 12, upper: 35, gdd: 1200, min: 20, longest: 180, frost: [-2, -3], heat: 40 },
    sunflower: { frost: [-6, -3], heat: 40 }
  };
  // `wide`: the gates loosened by us until at least 97.5% of a sample of places where GDHY records the crop pass
  // (tools/calibrate_temperature.js, data/temperature_calibration.json). They apply only inside the crop's recorded growing region.
  var HEAT_NOTE_SHARE = 0.25;                 // DESIGN: heat at flowering is mentioned when it comes in more than a quarter of seasons
  L.WINTER = { wheat_winter: 1, rye: 1 };
  var SOWN_IN_AUTUMN = { barley: 1, oats: 1, peas: 1, lentil: 1 }, OVERWINTER_DAYS = 200;   // DESIGN: a season this long for these crops is an autumn sowing
  function dayWordsOf(doy) { var d = dayOfDoy(doy); return d.day + ' ' + ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][d.month - 1]; }
  // one planting date, every past season it fits in. A season suits the crop when its mean temperature is in range, it gets its
  // degree-days (where published) and no killing frost comes before it is ripe.
  function limitsOf(id, wide) {
    var t = T[id], k;
    if (!wide || !t || !t.wide) return t;
    var o = { ours: true }; for (k in t) o[k] = t[k]; for (k in t.wide) o[k] = t.wide[k];
    return o;
  }
  function seasonsAt(W, id, c, t) {
    var winter = SOWN_IN_AUTUMN[id] && c.length > OVERWINTER_DAYS, n = W.tx.length, rows = C[id].stages, longest = c.length, i, d;
    for (i = 0; i < rows.length; i++) longest = Math.max(longest, Math.round(rows[i][0] + rows[i][1] + rows[i][2] + rows[i][3]));
    longest = Math.max(longest, t.longest || 0);
    var st = L.stagesFor(id, c.length), early = Math.round(st[0]);
    var out = { n: 0, fit: 0, cold: 0, hot: 0, short: 0, frost: 0, hotFlower: 0, means: [], plant: c.plant };
    for (i = 0; i < W.years.length; i++) {
      var from = nextDay(W, i * N, c.plant), end = from + c.length;
      if (from + (t.gdd ? longest : c.length) > n) continue;
      var sum = 0;
      for (d = from; d < end; d++) sum += (W.tx[d] + W.tn[d]) / 2;
      var m = sum / c.length, ripe = null;
      if (t.gdd) {                             // AquaCrop's degree-day method 3; the crop may run past the calendar date, up to the longest published cycle
        var g = 0;
        for (d = from; d < from + longest; d++) {
          g += Math.max(0, (Math.max(t.base, Math.min(t.upper, W.tx[d])) + Math.min(t.upper, W.tn[d])) / 2 - t.base);
          if (g >= t.gdd) { ripe = d; break; }
        }
      }
      var killed = false, stop = t.gdd ? (ripe == null ? from + longest : ripe) : end;
      if (t.frost && !winter) for (d = from; d < stop; d++) if (W.tn[d] <= t.frost[d < from + early ? 0 : 1]) { killed = true; break; }
      out.n++; out.means.push(m);
      if (t.heat) for (d = from + Math.round(st[0] + st[1]); d < from + Math.round(st[0] + st[1] + st[2] / 2) && d < n; d++) if (W.tx[d] > t.heat) { out.hotFlower++; break; }
      if (t.min != null && !winter && m < t.min) out.cold++;
      else if (t.max != null && m > t.max) out.hot++;
      else if (killed) out.frost++;
      else if (t.gdd && ripe == null) out.short++;
      else out.fit++;
    }
    return out;
  }
  // dates: the planting dates to try ({ plant, length } as calendarFor gives them); the best of them counts, so that one poor calendar
  // entry does not rule a crop out. Returns { id, checked, ok, n, fit, label, reason, plant, otherDate, notes }.
  L.temperature = function (W, id, dates, wide) {
    var t = limitsOf(id, wide), out = { id: id, checked: !!t, ok: true, n: 0, fit: 0, reason: '', label: '', notes: [], plant: null, otherDate: false };
    if (!t) { out.notes.push('Temperature needs not checked: we have no source for this crop.'); return out; }
    var best = null, own = null;
    dates.forEach(function (c, i) {
      var r = seasonsAt(W, id, c, t);
      if (!r.n) return;
      if (i === 0) own = r;
      if (!best || r.fit / r.n > best.fit / best.n) best = r;
    });
    if (!best) return out;
    out.n = best.n; out.fit = best.fit; out.plant = best.plant; out.otherDate = !!own && own.fit * 2 < own.n && best.plant !== own.plant;
    out.ok = best.fit * 2 >= best.n;           // fails in more than half the seasons: left out
    if (!t.gdd && t.min == null && t.max == null) out.notes.push('Only frost is checked for this crop.');
    if (t.heat && best.hotFlower > HEAT_NOTE_SHARE * best.n) out.notes.push('Heat above ' + t.heat + ' °C at flowering in ' + best.hotFlower + ' of ' + best.n + ' past seasons.');
    out.best = best; out.wide = !!wide;
    if (out.ok) {
      if (out.otherDate) out.notes.push('Suits this place when planted about ' + dayWordsOf(best.plant) + ', not on its usual calendar date.');
      return out;
    }
    var worst = ['cold', 'hot', 'frost', 'short'].sort(function (a, b) { return best[b] - best[a]; })[0];
    out.label = worst === 'cold' || worst === 'short' ? 'too cold here' : worst === 'hot' ? 'too hot here' : 'frost comes too soon here';
    out.reason = L.tempWords(id, out);
    return out;
  };
  // the sentence that says what the check saw
  L.tempWords = function (id, out) {
    var t = limitsOf(id, out.wide), best = out.best;
    if (!t || !best) return '';
    var mean2 = median(best.means).toFixed(1), needs = [], seen = [];
    if (t.min != null && t.max != null) needs.push('an average of ' + t.min + ' to ' + t.max + ' °C while growing');
    else if (t.min != null) needs.push('an average of at least ' + t.min + ' °C while growing');
    else if (t.max != null) needs.push('an average of no more than ' + t.max + ' °C while growing');
    if (t.gdd) needs.push('about ' + t.gdd.toLocaleString('en-US') + ' degree-days above ' + t.base + ' °C');
    if (best.cold || best.hot) seen.push('the middle season averaged ' + mean2 + ' °C');
    if (best.frost) seen.push('a killing frost came first in ' + best.frost + ' of them');
    if (best.short) seen.push('it ran out of warmth in ' + best.short + ' of them');
    var said = (needs.length ? 'It needs ' + needs.join(' and ') + '; ' : '') + seen.join('; ');
    return 'Its temperature needs were met in ' + best.fit + ' of ' + best.n + ' past seasons, planted about ' + dayWordsOf(best.plant) + '. ' + said.charAt(0).toUpperCase() + said.slice(1) + '. Source: ' +
      [t.ours ? 'limits set by us from places where the yield records (GDHY) show this crop grown' : t.min != null || t.max != null ? 'FAO agro-ecological zones study of Kenya' : '',
        !t.ours && t.gdd ? 'FAO AquaCrop manual' : '', best.frost ? 'FAO Frost Protection, Table 4.5' : ''].filter(Boolean).join('; ') + '.';
  };
  // ---- what the check is allowed to say (DATA_NOTES.md, "Crop Suitability")
  // Recorded here: GDHY has at least 10 years of this crop in the farm's square or one of the eight around it (and the farm's own square
  // is not rejected as unbelievable). Then the crop is known to ripen here: the temperature check is a note, never a block.
  L.grownHere = function (id) { var d = info(id); return !!(d && d.gdhyGrown && !L.gdhyRejected(id)); };
  L.inRegion = function (id) { var d = info(id); return !!(d && d.gdhyRegion && !L.gdhyRejected(id)); };
  var STRONG_FAIL = 0.8;                      // DESIGN: for crops with no GDHY record anywhere, leave out only above this share of failed seasons
  // temp: L.temperature under the published limits; wide: the same under the calibrated ones (maize, wheat, rice, soybeans)
  L.verdict = function (id, temp, wide) {
    var out = {}, k; for (k in temp) out[k] = temp[k];
    out.grown = L.grownHere(id); out.caution = '';
    if (temp.ok) return out;
    var extra = '';
    if (C[id].gdhy) {
      if (!out.grown) {
        if (!wide || !L.inRegion(id)) return out;
        if (!wide.ok) { out.label = wide.label; out.reason = wide.reason; out.n = wide.n; out.fit = wide.fit; return out; }
        extra = ' The yield records show it within about 200 km, and this place is inside the wider limits we set from such places.';
      }
    } else if ((temp.n - temp.fit) > STRONG_FAIL * temp.n && L.countryNote(id)) return out;
    out.ok = true; out.label = ''; out.reason = '';
    out.caution = 'Temperature caution only. ' + temp.reason + extra;
    out.notes = out.notes.concat([out.caution]);
    return out;
  };
  // FAOSTAT records no harvest of this crop in the country in the last five years of its file. A note, never a block.
  L.countryNote = function (id) {
    var d = info(id), crops = L.data && L.data.crops, last = 0;
    if (!d || !d.fao) return '';
    Object.keys(crops).forEach(function (k) { var y = crops[k].fao && crops[k].fao.yield; if (y && y.length) last = Math.max(last, y[y.length - 1].year); });
    var mine = d.fao.yield || [];
    if (!last || (mine.length && mine[mine.length - 1].year > last - 5)) return '';
    return 'Not commonly grown in ' + countryName() + ' (FAO records no harvest there in ' + (last - 4) + '-' + last + ').';
  };

  // notes (never a block) on whether the crop shows up in the records here: GDHY for the square, FAOSTAT for the country
  L.areaNotes = function (id) {
    var d = info(id), out = [], c = L.countryNote(id);
    if (L.grownHere(id)) out.push('Grown here in the yield records (GDHY).');
    else if (d && d.gdhyNone) out.push('Not grown in this area in the yield records (GDHY).');
    if (c) out.push(c);
    return out;
  };
  // The crop to assume when the farmer did not say what they grow: of the crops FAOSTAT records in this country and that pass the
  // temperature check (suits(id) -> { ok, checked }), the one with the largest harvested area; where FAOSTAT has no area, the one
  // with the largest recorded yield. -> { id, by: 'area' | 'yield' | 'weather' } or null
  L.assumedCrop = function (suits) {
    var all = ORDER.map(function (id) {
      var d = info(id), y = (d && d.fao && d.fao.yield) || [], r = suits(id);
      return { id: id, ok: r.ok && r.checked && (!r.caution || !!r.grown), grown: !!y.length && !L.countryNote(id), area: (d && d.fao && d.fao.area) || 0,
               t: y.length ? mean(y.slice(-5).map(function (x) { return x.t_ha; })) : 0, record: !!(d && d.gdhy), none: !!(d && d.gdhyNone) };
    }).filter(function (x) { return x.ok; });
    var grown = all.filter(function (x) { return x.grown; });
    // FAOSTAT has one "wheat": take the type with a record in this square, else the spring type
    function better(a, b) { return (b.area - a.area) || (b.t - a.t) || (b.record - a.record) || (a.none - b.none); }
    if (grown.length) {
      grown.sort(better);
      return { id: grown[0].id, by: grown[0].area > 0 ? 'area' : 'yield' };
    }
    return all.length ? { id: all[0].id, by: 'weather' } : null;
  };

  // ---------------------------------------------------------------- every past season of one field
  var cache = {};
  L.reset = function () { cache = {}; };
  function mean(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return a.length ? s / a.length : 0; }
  function median(a) { if (!a.length) return 0; var s = a.slice().sort(function (x, y) { return x - y; }), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; }
  L.median = median;
  // the real calendar year in which the crop planted at series day t goes in
  L.yearAt = function (W, t) { return W.year0 - 1 + Math.floor((YEAR0 + t + W.k) / N); };

  // GDHY against the model at this cell, for a crop planted and harvested in the same calendar year: do good and bad years match?
  L.checkAgainstRecord = function (W, id, cal, soil) {
    var d = info(id), g = d && d.gdhy;
    if (!g || L.gdhyRejected(id) || cal.basis !== 'ggcmi' || cal.plant + cal.length > N) return null;
    var xs = [], ys = [], yrs = [];
    for (var i = 1; i < W.years.length; i++) {
      var r = L.run(W, [{ id: id, plant: cal.plant, length: cal.length }], null, soil, false, i * N, false);
      if (!r) continue;
      var y = L.yearAt(W, r.crops[0].from), v = g.yields[y - g.first];
      if (v != null) { xs.push(r.crops[0].ya); ys.push(v); yrs.push(y); }
    }
    if (xs.length < CHECK_MIN_YEARS) return null;
    function detrend(v) { var mx = mean(yrs), my = mean(v), a = 0, b = 0, i; for (i = 0; i < v.length; i++) { a += (yrs[i] - mx) * (v[i] - my); b += (yrs[i] - mx) * (yrs[i] - mx); } return v.map(function (q, i) { return q - my - (b ? a / b : 0) * (yrs[i] - mx); }); }
    var rx = detrend(xs), ry = detrend(ys), sxy = 0, sx = 0, sy = 0;
    for (var j = 0; j < rx.length; j++) { sxy += rx[j] * ry[j]; sx += rx[j] * rx[j]; sy += ry[j] * ry[j]; }
    return sx > 1e-9 && sy > 1e-9 ? { r: sxy / Math.sqrt(sx * sy), n: xs.length } : null;
  };
  L.cached = function (key, make) { if (!(key in cache)) cache[key] = make(); return cache[key]; };
  L.PCT_CAP = PCT_CAP; L.LOW_WATER = LOW_WATER;
})();
