/* The comparison sentence and the counts: the farmer's current plan against the best other plan the model tried on one field, over every
   past season it replays. Money appears only where the existing gates allow it (U.S. farms: the Iowa State budgets; elsewhere: only with a
   price and the farmer's own costs); otherwise harvests are compared as a percent of a normal harvest. */
(function () {
  'use strict';
  var FS = window.FS = window.FS || {};
  var A = FS.advice = {};
  var LOW = 80;                 // "below 80% of a normal harvest"
  var FEWER = 2;                // DESIGN: a plan must have at least this many fewer bad years to count as better on that alone
  var SAME_PCT = 2;             // DESIGN: typical harvests closer than this (points of normal) are called the same
  var SAME_SHARE = 0.02;        // DESIGN: typical money closer than 2% (and at least $2 an acre) is called the same
  var WORDS = { 'soy': 'soybeans', 'rye-soy': 'cereal rye then soybeans', 'corn-corn': 'corn after corn', 'oats-cover': 'oats then a cover crop',
    'corn': 'corn', 'rye-corn': 'cereal rye then corn', 'soy-soy': 'soybeans after soybeans' };

  function D() { return FS.data; }
  function field(id) { return D().farm.fields.filter(function (f) { return f.id === id; })[0]; }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  A.planWords = function (planId) {
    var lib = FS.lib ? FS.lib.cropsOf(planId) : [];
    if (lib.length) return lib.map(FS.lib.name).join(' then ');
    return WORDS[planId] || String((D().plans[planId] || {}).label || planId).toLowerCase();
  };
  function metric() { return !!(FS.units && FS.units.metric()); }
  function season(y) { return FS.calendar ? FS.calendar.seasonName(y) : String(y); }
  function median(a) { var s = a.slice().sort(function (x, y) { return x - y; }), n = s.length; return !n ? null : n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; }
  function low(p) { return Math.round(p) < LOW; }
  // whole-field money totals need the field's own costs: outside Iowa only differences between plans are shown for the Iowa model
  function totalsOk(h) { return h.lib || !FS.absMoneyOk || FS.absMoneyOk(); }
  // the model keeps the Iowa dollars per acre and library money per hectare; shown in the farmer's unit
  function toShown(h, v) {
    var U = FS.units;
    if (h.per === 'acre') return metric() ? v * U.AC_PER_HA : v;
    return metric() ? v : v / U.AC_PER_HA;
  }
  A.money = function (v, currency, round) {
    var a = Math.abs(v), r = Math.round(a);
    if (round && a >= 1000) { var step = Math.pow(10, Math.floor(Math.log(a) / Math.LN10) - 1); r = Math.round(a / step) * step; }
    return (v < 0 && r ? '−' : '') + (currency === 'USD' ? '$' : currency ? currency + ' ' : '') + r.toLocaleString('en-US') + (currency ? '' : ' (local currency)');
  };
  A.areaWord = function () { return metric() ? 'hectare' : 'acre'; };

  // one history per field, plan and settings; emptied before every run, because a new farm or new crop files change what it holds
  var cache = {};
  A.clear = function () { cache = {}; };
  if (FS.store) FS.store.on('sim:start', A.clear);
  function cached(key, make) { if (cache[key] === undefined) cache[key] = make(); return cache[key]; }
  function raw(fieldId, planId, controls, key) {
    return cached(fieldId + '|' + planId + '|' + key, function () {
      try { return FS.engine.history ? FS.engine.history(fieldId, planId, controls) : null; } catch (e) { console.error(e); return null; }
    });
  }
  // A crop library plan that runs longer fits one season fewer at the end of the record. So that every count on a field is out of the same
  // years, they are all taken over the seasons that every plan offered for that field can be run.
  function commonYears(f, controls, key) {
    return cached(f.id + '|years|' + key, function () {
      var plans = [D().initialControls.crops.plans[f.id]].concat(D().planOptions[f.optionsKey] || []), years = null;
      plans.forEach(function (p) {
        var h = raw(f.id, p, controls, key);
        if (!h || h.years.length < 10) return;
        years = years ? years.filter(function (y) { return h.years.indexOf(y) >= 0; }) : h.years.slice();
      });
      return years;
    });
  }
  function history(fieldId, planId, controls) {
    var key = JSON.stringify(controls) + '|' + (FS.own ? FS.own.version : 0) + '|' + (FS.lib ? JSON.stringify(FS.lib.inputs) : ''), f = field(fieldId);
    var h = raw(fieldId, planId, controls, key);
    if (!h || !f || !f.lib) return h;
    return cached(fieldId + '|' + planId + '|common|' + key, function () {
      var years = commonYears(f, controls, key), idx = [];
      if (!years) return h;
      h.years.forEach(function (y, i) { if (years.indexOf(y) >= 0) idx.push(i); });
      var o = {}, k; for (k in h) o[k] = h[k];
      ['years', 'pct', 'money', 'sales'].forEach(function (n) { o[n] = h[n] && idx.map(function (i) { return h[n][i]; }); });
      return o;
    });
  }

  // Counts for one plan on one field. Money fields are null unless money may be shown.
  A.stats = function (fieldId, planId, controls) {
    var h = history(fieldId, planId, controls);
    if (!h || !h.years.length) return null;
    var wi = 0, i;
    for (i = 1; i < h.pct.length; i++) if (h.pct[i] < h.pct[wi]) wi = i;
    var s = { n: h.years.length, low: h.low, typical: median(h.pct), worst: h.pct[wi], worstYear: h.years[wi], below: h.pct.filter(low).length,
      losses: null, money: null, worstMoney: null, worstMoneyYear: null, sales: null, currency: h.currency, years: h.years };
    if (h.money && totalsOk(h)) {
      var mi = 0;
      for (i = 1; i < h.money.length; i++) if (h.money[i] < h.money[mi]) mi = i;
      s.losses = h.money.filter(function (v) { return v < -0.5; }).length;
      s.money = toShown(h, median(h.money)); s.worstMoney = toShown(h, h.money[mi]); s.worstMoneyYear = h.years[mi];
    }
    if (h.sales) s.sales = toShown(h, median(h.sales));
    return s;
  };
  // "below 80% of normal in 4 of 44 years; a loss in 3; worst year 1988, 80%"
  A.countsText = function (s) {
    if (!s) return '';
    if (s.low) return 'rain alone gives too little water for a harvest figure';
    return 'below 80% of normal in ' + s.below + ' of ' + s.n + ' years' + (s.losses != null ? '; a loss in ' + s.losses : '') +
      '; worst year ' + season(s.worstYear) + ', ' + Math.round(s.worst) + '% of normal';
  };
  A.counts = function (fieldId, planId, controls) { return A.countsText(A.stats(fieldId, planId, controls)); };

  // the current plan and one other, over the seasons both were run
  function pair(fieldId, curPlan, altPlan, controls) {
    var c = history(fieldId, curPlan, controls), a = history(fieldId, altPlan, controls);
    if (!c || !a || a.low || c.low) return null;
    var ci = [], ai = [];
    c.years.forEach(function (y, i) { var j = a.years.indexOf(y); if (j >= 0) { ci.push(i); ai.push(j); } });
    if (!ci.length) return null;
    function at(v, idx) { return idx.map(function (i) { return v[i]; }); }
    var p = { n: ci.length, belowCur: at(c.pct, ci).filter(low).length, belowAlt: at(a.pct, ai).filter(low).length,
      pctCur: median(at(c.pct, ci)), pctAlt: median(at(a.pct, ai)), money: null, sales: null, lossCur: null, lossAlt: null, currency: a.currency };
    // a price but no costs: what each plan would sell for is known, profit is not. Lower sales is a catch the farmer must be told.
    if (c.sales && a.sales && !(c.money && a.money)) {
      var sc = toShown(c, median(at(c.sales, ci))), gap = toShown(a, median(at(a.sales, ai))) - sc;
      if (Math.abs(gap) > SAME_SHARE * Math.abs(sc)) p.sales = gap;
    }
    if (c.money && a.money) {
      var mc = at(c.money, ci), ma = at(a.money, ai), mid = toShown(c, median(mc));
      p.money = toShown(a, median(ma)) - mid;
      p.margin = Math.max(SAME_SHARE * Math.abs(mid), c.per === 'acre' ? (metric() ? 5 : 2) : 1);
      if (totalsOk(c)) {
        p.lossCur = mc.filter(function (v) { return v < -0.5; }).length;
        p.lossAlt = ma.filter(function (v) { return v < -0.5; }).length;
      }
    }
    var diff = p.money != null ? p.money : p.pctAlt - p.pctCur, margin = p.money != null ? p.margin : SAME_PCT;
    p.higher = diff > margin; p.lower = diff < -margin;
    var lossFewer = p.lossCur != null ? p.lossCur - p.lossAlt : 0;
    p.fewer = Math.max(p.belowCur - p.belowAlt, lossFewer);
    p.more = p.belowAlt > p.belowCur || lossFewer < 0 || p.sales < 0;
    // better with no catch. In percent-of-normal, different crops' percents are not comparable harvests, so only fewer bad years counts.
    p.beats = !p.more && !p.lower && ((p.money != null && p.higher) || p.fewer >= FEWER);
    return p;
  }

  // other plans worth putting forward: never oats on the Corn Belt model (rough guesses), and for the crop library only crops with a
  // record of being grown here
  function alternatives(f, controls) {
    var items = [];
    try { items = FS.engine.compare(f.id, controls) || []; } catch (e) { console.error(e); }
    return items.filter(function (it) {
      if (it.isCurrent) return false;
      if (!f.lib) return it.plan !== 'oats-cover';
      var d = FS.lib.data && FS.lib.data.crops;
      return !d || FS.lib.cropsOf(it.plan).every(function (c) { var x = d[c]; return !!(x && (x.gdhy || (x.fao && x.fao.yield && x.fao.yield.length))); });
    });
  }

  function yearsWords(k, n) { return k + ' of ' + n + ' years'; }
  // the two facts about one other plan: the typical year and the bad years
  function facts(p, lib) {
    var good1 = p.higher ? 1 : p.lower ? -1 : 0, first, second, good2;
    if (p.money != null) {
      first = good1 ? 'would earn about ' + A.money(Math.abs(p.money), p.currency, true) + (good1 > 0 ? ' more' : ' less') + ' per ' + A.areaWord() + ' in a typical year'
        : 'would earn about the same money in a typical year';
    } else first = null;
    var useLoss = p.belowAlt === p.belowCur && p.lossCur != null && p.lossAlt !== p.lossCur;
    var a = useLoss ? p.lossAlt : p.belowAlt, c = useLoss ? p.lossCur : p.belowCur, verb = useLoss ? 'lose money' : 'fall below 80% of a normal harvest';
    good2 = a < c ? 1 : a > c ? -1 : 0;
    second = verb + ' in ' + yearsWords(a, p.n) + (a === c ? ', the same as now' : ' instead of ' + c);
    if (p.sales != null) return 'would ' + second + (good2 * p.sales < 0 ? ', but ' : ', and ') + 'sell for about ' + A.money(Math.abs(p.sales), p.currency, true) + (p.sales > 0 ? ' more' : ' less') + ' per ' + A.areaWord() + ' before costs';
    if (first) return first + (good1 * good2 < 0 ? ', but ' : ', and ') + (a === c ? 'would ' : '') + second;
    return 'would ' + second + (p.higher || p.lower ? (good1 * good2 < 0 ? ', but ' : ', and ') + 'reach about ' + Math.round(p.pctAlt) + '% of normal in a typical year instead of ' + Math.round(p.pctCur) + '%' : '');
  }
  function changedSettings(controls) {
    var init = D().initialControls, w = controls.weather || {}, o = controls.other || {}, c = controls.crops || {};
    var iw = init.weather || {}, io = init.other || {}, ic = init.crops || {};
    function n(v) { return Number(v) || 0; }
    return n(w.tempShift) !== n(iw.tempShift) || n(w.rainChange) !== n(iw.rainChange) || n(w.rainSwing) !== n(iw.rainSwing) || n(w.hotDays) !== n(iw.hotDays) ||
      (w.events || []).length > 0 || n(o.priceChange) !== n(io.priceChange) || n(o.nitrogenChange) !== n(io.nitrogenChange) ||
      n(c.plantShiftDays) !== n(ic.plantShiftDays) || n(c.soilWaterPct) !== n(ic.soilWaterPct);
  }

  // { fieldId, sentence, kind: 'better'|'tradeoff'|'current'|'none', current: planId, alt: planId|null, altStats, currentStats } or null
  A.compare = function (fieldId, run) {
    var f = field(fieldId);
    if (!f || f.otherCrop || !run || !run.inputs) return null;
    var controls = run.inputs, cur = D().initialControls.crops.plans[f.id], mine = A.stats(f.id, cur, controls);
    if (!mine) return null;
    var out = { fieldId: f.id, current: cur, alt: null, kind: 'none', currentStats: mine, altStats: null, sentence: '' };
    var pre = changedSettings(controls) ? 'With your changed settings: ' : '';
    function done(kind, altPlan, text) {
      out.kind = kind; out.alt = altPlan; out.altStats = altPlan ? A.stats(f.id, altPlan, controls) : null;
      out.sentence = pre + (pre ? text.charAt(0).toLowerCase() + text.slice(1) : text);
      // the farmer's own crop is never left out, but if the temperature check doubts it, that is said rather than calling it the best
      var suits = f.lib && FS.engine.suitability(f.id), doubt = suits ? FS.lib.cropsOf(cur).filter(function (c) { return suits.some(function (s) { return s.id === c && !s.ok; }); }) : [];
      if (doubt.length) {
        out.sentence = out.sentence.replace(/^((?:With your changed settings: )?)[Yy]our current plan did best of the options tried/, '$1No option tried beat your current plan');
        out.sentence += ' Our temperature check doubts that ' + doubt.map(FS.lib.name).join(' or ') + ' can ripen here; your own field knows better than this check.';
      }
      return out;
    }
    if (mine.low) return done('none', null, 'No comparison on ' + f.name + ': for your current plan, rain alone gives too little water for a harvest figure.');
    var list = alternatives(f, controls).map(function (it) { return { it: it, p: pair(f.id, cur, it.plan, controls) }; }).filter(function (x) { return x.p; });
    // with the farmer's costs for the current plan, only plans that can be costed the same way are compared, never money against percent
    if (mine.money != null || mine.losses != null) { var costed = list.filter(function (x) { return x.p.money != null; }); if (costed.length) list = costed; }
    if (!list.length) return done('none', null, 'There is no other plan to compare on ' + f.name + '.');
    function money(x) { return x.p.money != null ? x.p.money : -Infinity; }
    function best(a) {
      return a.slice().sort(function (x, y) {
        if (x.p.money != null && y.p.money != null) return y.p.money - x.p.money;
        if (x.p.money != null || y.p.money != null) return money(y) - money(x);
        return x.p.belowAlt - y.p.belowAlt || (y.p.sales || 0) - (x.p.sales || 0) || y.p.pctAlt - x.p.pctAlt;
      })[0];
    }
    function words(x) { return A.planWords(x.it.plan); }
    function alone(p) { return p.money != null ? '' : 'Judged on harvest alone, '; }
    function sentenceFor(x) {
      var lead = alone(x.p), name = words(x) + ' on ' + f.name;
      return (lead ? lead + name : cap(name)) + ' ' + facts(x.p, f.lib) + (x.it.tooClose && x.p.money != null ? ' (too close to call)' : '') + '.';
    }
    // a plan the ranking the farmer chose already puts forward for this field comes first, so the two never disagree
    var recs = (run.summary && run.summary.recommendations) || [];
    // The crop library sees only water. Without the farmer's costs it cannot say which crop is better, so (as everywhere else in the app)
    // it names the plan that fell short least often and says why it does not call it better.
    var water = f.lib && !list.some(function (x) { return x.p.money != null; });
    if (water && !list.some(function (x) { return recs.some(function (r) { return r.fieldId === f.id && r.plan === x.it.plan; }); })) {
      var steadier = list.filter(function (x) { return x.p.belowCur - x.p.belowAlt >= FEWER && !(x.p.pctAlt - x.p.pctCur < -SAME_PCT); })
        .sort(function (x, y) { return x.p.belowAlt - y.p.belowAlt || y.p.pctAlt - x.p.pctAlt; })[0];
      if (!steadier) return done('current', null, 'Your current plan did best of the options tried on ' + f.name + ', judged on water alone.');
      var q = steadier.p;
      return done('water', steadier.it.plan, cap(words(steadier)) + ' on ' + f.name + ' would fall below 80% of a normal harvest in ' + yearsWords(q.belowAlt, q.n) + ' instead of ' + q.belowCur +
        (q.sales != null ? ', and sell for about ' + A.money(Math.abs(q.sales), q.currency, true) + (q.sales > 0 ? ' more' : ' less') + ' per ' + A.areaWord() + ' before costs' : '') +
        '. We only model water here, so we do not call it better.');
    }
    var rec = list.filter(function (x) { return recs.some(function (r) { return r.fieldId === f.id && r.plan === x.it.plan; }); })[0];
    if (rec) return done(rec.p.beats ? 'better' : 'tradeoff', rec.it.plan, sentenceFor(rec));
    var winners = list.filter(function (x) { return x.p.beats; });
    if (winners.length) { var w = best(winners); return done('better', w.it.plan, sentenceFor(w)); }
    var mixed = list.filter(function (x) { return x.p.higher && x.p.money != null; });
    if (!mixed.length) mixed = list.filter(function (x) { return x.p.fewer >= FEWER; });
    if (mixed.length) { var m = best(mixed); return done('tradeoff', m.it.plan, 'No option tried beat your current plan outright. ' + sentenceFor(m)); }
    var priced = list.filter(function (x) { return x.p.money != null; });
    if (!priced.length) return done('current', null, 'Your current plan did best of the options tried on ' + f.name + (f.lib ? ', judged on water alone.' : ', judged on harvest alone.'));
    var next = best(priced);
    return done('current', next.it.plan, 'Your current plan did best of the options tried on ' + f.name + ': the next best, ' + words(next) + ', ' +
      (next.p.lower ? 'would earn about ' + A.money(Math.abs(next.p.money), next.p.currency, true) + ' less per ' + A.areaWord() + ' in a typical year.' : 'would earn about the same money in a typical year.'));
  };
})();
