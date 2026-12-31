/* 30-day outlook: the live forecast (days 1-16) and a rough long-range estimate (days 17-30) for the farm's own point,
   fixed-rule warnings, and what those days do to next year's harvest in the engine (FS.engine.outlook).
   Needs the EcoShift server (/api/outlook, /api/outlooknote); opened as a file it says so and stays quiet. */
(function () {
  'use strict';
  var FS = window.FS = window.FS || {};
  var DAY = 864e5, N_DAYS = 365;
  var opened = false;   // the forecast is only fetched once the panel is opened
  var el = null, data = null, dataKey = '', err = null, loading = false, seq = 0, model = null, note = null, noteErr = null, warnList = [];

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  // provenance badge (scenarios.js); the days keep their plain text label when the badge helper is missing
  function prov(kind, plain) { return FS.provenance ? FS.provenance.badge(kind) : esc(plain || ''); }
  function r0(x) { return Math.round(x); }
  function r1(x) { return Math.round(x * 10) / 10; }
  function apiBase() { return /^https?:$/.test(location.protocol) ? location.origin : null; }
  function t(d) { return Date.parse(d + 'T00:00:00Z'); }
  function fmt(d, o) { try { return new Date(t(d)).toLocaleDateString('en-US', Object.assign({ timeZone: 'UTC' }, o || { month: 'short', day: 'numeric' })); } catch (e) { return d; } }
  function month(d) { return new Date(t(d)).getUTCMonth() + 1; }
  function quant(xs, p) { var a = xs.filter(isFinite).slice().sort(function (x, y) { return x - y; }); if (!a.length) return null; var i = (a.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return a[lo] + (a[hi] - a[lo]) * (i - lo); }

  // where the outlook is for: the farm's own point, or the data county's point
  function where() {
    var s = FS.farmSetup && FS.farmSetup.setup, p = s && !s.example && s.point;
    if (p && isFinite(p.lat) && isFinite(p.lon)) return { lat: +p.lat, lon: +p.lon, label: p.label || 'your farm', own: true };
    var site = (FS.farmSetup && FS.farmSetup.site) || {}, farm = FS.data.farm || {};
    var lat = site.lat != null ? site.lat : farm.lat, lon = site.lon != null ? site.lon : farm.lon;
    return { lat: +lat, lon: +lon, label: site.name || farm.place || 'the county', own: false };
  }

  // season day index of a date (the model's calendar starts at seasonStart and has no 29 Feb); null for 29 Feb itself
  function dayIndex(date, start) {
    var a = t(start), b = t(date), n = Math.round((b - a) / DAY);
    var d = new Date(b); if (d.getUTCMonth() === 1 && d.getUTCDate() === 29) return null;
    for (var y = new Date(a).getUTCFullYear(); y <= d.getUTCFullYear(); y++) {
      var f = Date.UTC(y, 1, 29);
      if (new Date(f).getUTCMonth() === 1 && f > a && f < b) n -= 1;
    }
    return n;
  }

  // the fitted county's normal for one season day (mean over every past season)
  var normCache = { c: null, v: null };
  function normals() {
    var C = FS.data.climate; if (!C || !C.seasons) return null;
    if (normCache.c === C) return normCache.v;
    var ys = Object.keys(C.seasons), sc = C.meta.scale, v = { tmax: [], tmin: [], rain: [] };
    for (var d = 0; d < N_DAYS; d++) {
      var a = 0, b = 0, r = 0;
      ys.forEach(function (y) { var S = C.seasons[y]; a += S.tmax[d]; b += S.tmin[d]; r += S.rain[d]; });
      v.tmax.push(a / ys.length / sc.tmax); v.tmin.push(b / ys.length / sc.tmin); v.rain.push(r / ys.length / sc.rain);
    }
    normCache = { c: C, v: v };
    return v;
  }
  function normOf(i) { var N = normals(); if (!N || i == null) return null; var k = ((i % N_DAYS) + N_DAYS) % N_DAYS; return { tmax: N.tmax[k], tmin: N.tmin[k], rain: N.rain[k] }; }

  // ---------------------------------------------------------------- the 30 days
  function strip() {
    if (!data) return [];
    var out = [];
    (data.forecast || []).forEach(function (d) { out.push(Object.assign({ kind: 'fc' }, d)); });
    (data.extended || []).forEach(function (d) { out.push(Object.assign({ kind: 'ext' }, d)); });
    out = out.slice(0, 30);
    out.forEach(function (d, i) { d.n = i + 1; d.est = d.kind === 'ext'; d.idx = dayIndex(d.date, data.seasonStart); d.norm = normOf(d.idx); });
    return out;
  }

  // ---------------------------------------------------------------- where the farm is: rules, wording and money depend on it
  // lat and U.S. or not, and the month the farm's main crop goes in (April for a northern county example)
  function ground() {
    var w = where(), e = FS.engine && FS.engine.site ? FS.engine.site() : {}, us = !FS.moneyOk || FS.moneyOk();
    var plant = e.own && e.plant ? e.plant.month : FS.calendar.plantingFor('corn', w.lat, w.lon).month;
    return { lat: w.lat, us: us, plant: plant, tropic: Math.abs(w.lat) < 23.5 };
  }
  function modelStart() { var d = new Date(FS.calendar.realTime(Date.UTC(2026, 10, 16))); return d.toISOString().slice(5, 10); }
  // false when the past seasons behind the harvest table are not from the farm's own area
  function ownHistory() { return !(FS.dataNotice && FS.dataNotice()); }

  // ---------------------------------------------------------------- warnings (fixed rules)
  function warnings(days, at) {
    var g = at || ground();
    var W = [];
    function add(kind, title, text, hit) {
      var first = hit[0];
      W.push({ kind: kind, title: title, text: text, date: first.date, est: hit.every(function (d) { return d.est; }), days: hit.map(function (d) { return d.n; }) });
    }
    function when(hit) { var a = hit[0], b = hit[hit.length - 1]; return a === b ? fmt(a.date) : fmt(a.date) + '–' + fmt(b.date); }
    function ok(v) { return v != null && isFinite(v); }
    function runs(test, minLen) {   // consecutive stretches of days meeting the test
      var res = [], cur = [];
      days.forEach(function (d) { if (test(d)) cur.push(d); else { if (cur.length >= minLen) res.push(cur); cur = []; } });
      if (cur.length >= minLen) res.push(cur);
      return res;
    }
    // the growing months run from the planting month for six months (April to October for a northern farm); in the tropics any frost counts
    var since = function (d) { return (month(d.date) - g.plant + 12) % 12; };
    var grow = function (d) { return since(d) <= 6; };
    var frost = days.filter(function (d) { return (g.tropic || grow(d)) && ok(d.tmin) && d.tmin <= 0; });
    if (frost.length) add('frost', 'Frost in the growing season', 'Lows at or below 0 °C on ' + frost.length + ' day' + (frost.length > 1 ? 's' : '') + ' from ' + fmt(frost[0].date) + ' (coldest ' + r1(Math.min.apply(null, frost.map(function (d) { return d.tmin; }))) + ' °C). Protect emerged or unfinished crops.', frost);
    var heat = days.filter(function (d) { return ok(d.tmax) && d.tmax >= 35; });
    if (heat.length) add('heat', 'Heat', 'Highs of 35 °C or more on ' + heat.length + ' day' + (heat.length > 1 ? 's' : '') + ' from ' + fmt(heat[0].date) + '. Hot days at flowering cost the most yield.', heat);
    runs(function (d) { return since(d) >= 1 && since(d) <= 5 && ok(d.rain) && d.rain < 2; }, 10).forEach(function (r) {
      add('dry', 'Dry spell', r.length + ' days in a row with under 2 mm of rain (' + when(r) + ').', r);
    });
    var heavy = days.filter(function (d) { return ok(d.rain) && d.rain >= 25; });
    for (var i = 0; i + 2 < days.length; i++) {
      var three = days.slice(i, i + 3), sum = three.reduce(function (a, d) { return a + (ok(d.rain) ? d.rain : 0); }, 0);
      if (sum >= 50 && !three.some(function (d) { return heavy.indexOf(d) >= 0; })) { heavy.push(three[0]); }
    }
    if (heavy.length) {
      heavy.sort(function (a, b) { return a.n - b.n; });
      var most = Math.max.apply(null, days.map(function (d) { return ok(d.rain) ? d.rain : 0; }));
      add('rain', 'Heavy rain', 'Heavy rain (25 mm or more in a day, or 50 mm over 3 days) from ' + fmt(heavy[0].date) + '; wettest day ' + r0(most) + ' mm. Expect ponding on poorly drained fields and runoff on bare slopes.', heavy);
    }
    var gust = days.filter(function (d) { return ok(d.gust) && d.gust >= 60; });
    if (gust.length) add('wind', 'Strong gusts', 'Gusts up to ' + r0(Math.max.apply(null, gust.map(function (d) { return d.gust; }))) + ' km/h from ' + fmt(gust[0].date) + '. Check bins, lids and standing crop.', gust);
    var snow = days.filter(function (d) { return ok(d.snow) && d.snow >= 5; });
    if (snow.length) add('snow', 'Snow', 'Snowfall of 5 cm or more on ' + snow.length + ' day' + (snow.length > 1 ? 's' : '') + ' from ' + fmt(snow[0].date) + ' (most ' + r0(Math.max.apply(null, snow.map(function (d) { return d.snow; }))) + ' cm in a day).', snow);
    runs(function (d) { return ok(d.tmax) && d.tmax < 0; }, 3).forEach(function (r) {
      add('freeze', 'Ground freezing', r.length + ' days in a row with highs below 0 °C (' + when(r) + '): the top soil will freeze.' + (g.us && g.lat >= 35 ? ' Finish fall tillage and fall nitrogen before then.' : ' Finish field work before then.'), r);
    });
    var cold = days.filter(function (d) { return ok(d.tmin) && d.tmin <= -18; });
    if (cold.length) add('cold', 'Extreme cold', 'Lows of −18 °C or colder from ' + fmt(cold[0].date) + ' (coldest ' + r1(Math.min.apply(null, cold.map(function (d) { return d.tmin; }))) + ' °C). Livestock need shelter, bedding and open water.', cold);
    // fall nitrogen: the first 5-day stretch (Sep-Dec) whose average temperature is under 10 °C. A U.S. Midwest practice, so only there and north of it.
    for (var k = 0; g.us && g.lat >= 35 && k + 4 < days.length; k++) {
      var five = days.slice(k, k + 5); if (!five.every(function (d) { var m = month(d.date); return (m >= 9 || m === 12) && ok(d.tmax) && ok(d.tmin); })) continue;
      var avg = five.reduce(function (a, d) { return a + (d.tmax + d.tmin) / 2; }, 0) / 5;
      if (avg < 10) { add('nitrogen', 'Cool enough for fall nitrogen', 'From ' + fmt(five[0].date) + ' the 5-day average air temperature is ' + r1(avg) + ' °C, under 10 °C. Check that soil at 4 inches stays below 10 °C (50 °F) before fall anhydrous, and use a stabilizer.', five); break; }
    }
    W.sort(function (a, b) { return a.days[0] - b.days[0]; });
    return W;
  }

  // ---------------------------------------------------------------- the model: what these days do to next year's harvest
  function modelDays() {
    var days = {}, start = data.seasonStart;
    function put(d) {
      var i = dayIndex(d.date, start); if (i == null || i < 0 || i >= N_DAYS) return;
      days[i] = { tmax: d.tmax, tmin: d.tmin, rain: d.rain, et0: d.et0 != null ? d.et0 : null };
    }
    (data.observed || []).forEach(put); (data.forecast || []).forEach(put); (data.extended || []).forEach(put);
    return days;
  }
  function runModel() {
    model = null;
    if (!data || !FS.engine || !FS.engine.outlook) return;
    try {
      var o = FS.engine.outlook(modelDays()), year = new Date(t(data.seasonStart) - FS.calendar.shiftDays() * DAY).getUTCFullYear() + 1;
      model = { year: year, days: o.days || 0, fields: o.normal.map(function (n, i) {
        var f = o.outlook[i], grain = n.lib || n.crop === 'corn' || n.crop === 'soybean' || n.crop === 'oats';
        var nm = quant(n.bu, 0.5), om = quant(f.bu, 0.5);
        var bu = (!FS.moneyOk || FS.moneyOk()) && !n.lib;   // outside the U.S. and for library crops: percent of a normal crop, never bushels
        if (!bu) { nm = quant(n.pct, 0.5); om = quant(f.pct, 0.5); }
        var row = { name: n.name, pc: n.lib ? '%' : '', acres: n.acres, plan: n.planLabel, crop: n.crop, grain: grain, other: n.notModelled, noFigure: n.noFigure || '', own: false, normal: nm, med: om, p10: quant(bu ? f.bu : f.pct, 0.1), p90: quant(bu ? f.bu : f.pct, 0.9),
                 pct: nm > 0 ? (om - nm) / nm * 100 : null };
        row.unit = bu ? '' : '%';
        // the farmer's own average, where they chose to use it: the table is then a harvest in their units, not a percent or a budget's bushels
        if (n.own && grain) {
          var crop = n.crop, per = bu ? (FS.units.BUSHEL_KG[crop] ? FS.units.BUSHEL_KG[crop] * FS.units.AC_PER_HA / 1000 : 0) : n.own / 100;   // t/ha per model unit
          if (per) {
            ['normal', 'med', 'p10', 'p90'].forEach(function (k) { if (row[k] != null) row[k] = FS.units.yieldOut(row[k] * per, crop); });
            row.own = true; row.unit = ' ' + FS.units.yieldUnit(crop);
          }
        }
        return row;
      }) };
    } catch (e) { console.error('[Field Shift] outlook model failed:', e); model = { error: 'The simulator could not replay the seasons with these days.' }; }
  }

  // ---------------------------------------------------------------- the Gemini note (once a day per spot)
  function getNote(w) {
    var base = apiBase(); if (!base || !data || !model || model.error) return;
    var key = 'fieldshift.outlooknote.' + data.today + '.' + w.lat.toFixed(2) + ',' + w.lon.toFixed(2) + '.' + (model.fields || []).map(function (f) { return f.plan; }).join('|');
    try { var c = sessionStorage.getItem(key); if (c) { note = JSON.parse(c); render(); return; } } catch (e) { /* no storage: ask again */ }
    var my = seq, body = {
      place: w.label, today: data.today, season: model.year, us: !FS.moneyOk || FS.moneyOk(),
      warnings: warnList.map(function (x) { return { title: x.title, text: x.text, estimate: x.est }; }),
      harvest: !ownHistory() ? [] : (model.fields || []).filter(function (f) { return f.grain && !f.own && !f.noFigure; }).map(function (f) {   // the farmer's own harvests are never sent
        var o = { field: f.name, plan: f.plan, crop: f.crop, changePct: f.pct != null ? r1(f.pct) : null }, bu = !FS.moneyOk || FS.moneyOk();
        o[bu ? 'normalBu' : 'normalPctOfNormalCrop'] = f.normal && r0(f.normal); o[bu ? 'withForecastBu' : 'withForecastPct'] = f.med && r0(f.med); return o;
      }),
      next30: strip().map(function (d) { return { date: d.date, tmax: d.tmax, tmin: d.tmin, rain: d.rain, estimate: d.est }; })
    };
    fetch(base + '/api/outlooknote', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        if (my !== seq) return;
        if (x.ok && x.j && x.j.off) return;   // the server has no AI key: leave the note out quietly
        if (!x.ok) { noteErr = x.j && x.j.error || 'The AI helper could not write a note just now.'; render(); return; }
        note = x.j; try { sessionStorage.setItem(key, JSON.stringify(note)); } catch (e) { /* ignore */ }
        render();
      })
      .catch(function () { if (my === seq) { noteErr = 'The AI helper could not be reached.'; render(); } });
  }

  // ---------------------------------------------------------------- drawing
  function stripHTML(days) {
    var all = []; days.forEach(function (d) {
      [d.tmax, d.tmin].concat(d.range ? d.range.tmax.concat(d.range.tmin) : []).concat(d.norm ? [d.norm.tmax, d.norm.tmin] : []).forEach(function (v) { if (v != null && isFinite(v)) all.push(v); });
    });
    var lo = Math.floor(Math.min.apply(null, all) - 2), hi = Math.ceil(Math.max.apply(null, all) + 2), span = Math.max(1, hi - lo);
    var rmax = Math.max(15, Math.max.apply(null, days.map(function (d) { return Math.max(d.rain || 0, d.range ? d.range.rain[1] || 0 : 0); })));
    function y(v) { return (hi - v) / span * 100; }
    var nFc = days.filter(function (d) { return !d.est; }).length, nEx = days.length - nFc;
    var cols = days.map(function (d) {
      var tip = fmt(d.date, { weekday: 'short', month: 'short', day: 'numeric' }) + (d.est ? ' (estimate)' : '') + ': high ' + r1(d.tmax) + ' °C, low ' + r1(d.tmin) + ' °C, rain ' + r1(d.rain || 0) + ' mm' +
        (d.rainChance != null ? ' (' + d.rainChance + '% chance)' : '') + (d.norm ? '. Normal ' + r1(d.norm.tmax) + ' / ' + r1(d.norm.tmin) + ' °C, ' + r1(d.norm.rain) + ' mm' : '');
      var h = '<div class="fs-ol-day' + (d.est ? ' is-est' : '') + '" title="' + esc(tip) + '"><div class="fs-ol-t">';
      if (d.range) h += '<i class="fs-ol-band" style="top:' + y(d.range.tmax[1]) + '%;bottom:' + (100 - y(d.range.tmin[0])) + '%"></i>';
      if (d.norm) h += '<i class="fs-ol-norm" style="top:' + y(d.norm.tmax) + '%"></i><i class="fs-ol-norm" style="top:' + y(d.norm.tmin) + '%"></i>';
      if (isFinite(d.tmax) && isFinite(d.tmin)) h += '<i class="fs-ol-bar" style="top:' + y(d.tmax) + '%;bottom:' + (100 - y(d.tmin)) + '%"></i>';
      h += '</div><div class="fs-ol-r">';
      if (d.range) h += '<i class="fs-ol-rband" style="height:' + Math.min(100, (d.range.rain[1] || 0) / rmax * 100) + '%"></i>';
      h += '<i class="fs-ol-rain" style="height:' + Math.min(100, (d.rain || 0) / rmax * 100) + '%"></i></div>';
      h += '<span class="fs-ol-lab">' + (d.n === 1 || (d.n % 5 === 0 && d.n < days.length) ? esc(fmt(d.date)) : '') + '</span></div>';
      return h;
    }).join('');
    var head = '<div class="fs-ol-phase" style="grid-column:span ' + nFc + '">' + prov('forecast', 'Forecast · days 1–' + nFc) + '</div>' + (nEx ? '<div class="fs-ol-phase is-est" style="grid-column:span ' + nEx + '">' + prov('seasonal', 'Estimate · days ' + (nFc + 1) + '–' + days.length) + '</div>' : '');
    var sum = days.length + ' days from ' + fmt(days[0].date) + ': highs ' + r0(Math.min.apply(null, days.map(function (d) { return d.tmax; }))) + ' to ' + r0(Math.max.apply(null, days.map(function (d) { return d.tmax; }))) + ' °C, ' +
      r0(days.reduce(function (a, d) { return a + (d.rain || 0); }, 0)) + ' mm of rain in all (normal ' + r0(days.reduce(function (a, d) { return a + (d.norm ? d.norm.rain : 0); }, 0)) + ' mm). Day-by-day numbers are in the table below.';
    return '<details class="fs-fold fs-ol-details fs-ol-chartfold"><summary>Daily Chart</summary><p class="fs-ol-axis">Temperature scale ' + String(lo).replace('-', '−') + ' to ' + hi + ' °C · rain bars up to ' + r0(rmax) + ' mm a day</p>' +
      '<div class="fs-ol-wrap"><div class="fs-ol-grid" style="grid-template-columns:repeat(' + days.length + ',minmax(0,1fr))">' + head + '</div>' +
      '<div class="fs-ol-strip" role="img" aria-label="' + esc(sum) + '" style="grid-template-columns:repeat(' + days.length + ',minmax(0,1fr))">' + cols + '</div></div>' +
      '<p class="fs-ol-key"><span><i class="k-bar"></i>Daily high to low</span><span><i class="k-norm"></i>Normal high and low</span><span><i class="k-rain"></i>Rain</span>' + (nEx ? '<span><i class="k-band"></i>Estimate range (10th–90th percentile)</span>' : '') + '</p></details>';
  }
  function tableHTML(days) {
    return '<details class="fs-fold fs-ol-details"><summary>Day By Day</summary><div class="fs-ol-tablewrap"><table class="fs-ol-table"><thead><tr><th scope="col">Day</th><th scope="col">High / low °C</th><th scope="col">Normal °C</th><th scope="col">Rain mm</th><th scope="col">Normal mm</th><th scope="col">Other</th></tr></thead><tbody>' +
      days.map(function (d) {
        var other = [];
        if (d.rainChance != null) other.push(d.rainChance + '% rain chance');
        if (d.gust != null) other.push('gusts ' + r0(d.gust) + ' km/h');
        if (d.snow) other.push('snow ' + r1(d.snow) + ' cm');
        if (d.range) other.push('range ' + r0(d.range.tmin[0]) + ' to ' + r0(d.range.tmax[1]) + ' °C, rain up to ' + r1(d.range.rain[1]) + ' mm');
        return '<tr' + (d.est ? ' class="is-est"' : '') + '><th scope="row">' + esc(fmt(d.date, { weekday: 'short', month: 'short', day: 'numeric' })) + (d.est ? ' <span class="fs-ol-tag">estimate</span>' : '') + '</th><td>' + r1(d.tmax) + ' / ' + r1(d.tmin) + '</td><td>' +
          (d.norm ? r1(d.norm.tmax) + ' / ' + r1(d.norm.tmin) : '–') + '</td><td>' + r1(d.rain || 0) + '</td><td>' + (d.norm ? r1(d.norm.rain) : '–') + '</td><td>' + esc(other.join(', ')) + '</td></tr>';
      }).join('') + '</tbody></table></div></details>';
  }
  function warnHTML() {
    if (!warnList.length) return '<p class="fs-ol-none">No warnings.</p>';
    return '<ul class="fs-ol-warns">' + warnList.map(function (w) {
      return '<li class="fs-ol-warn k-' + w.kind + (w.est ? ' is-est' : '') + '"><b>' + esc(w.title) + '</b>' + (w.est ? ' <span class="fs-ol-tag">(estimate, days 17–30)</span>' : '') + ': ' + esc(w.text) + '</li>';
    }).join('') + '</ul>';
  }
  function harvestHTML() {
    if (!model) return '';
    if (!ownHistory()) return '<p class="fs-ol-faint">The next-harvest table is left out: the past seasons behind it are not from your farm\'s area.</p>';
    if (model.error) return '<p class="fs-ol-err">' + esc(model.error) + '</p>';
    var m0 = FS.calendar.modelMonth(month(data.today)), early = m0 >= 10 || m0 <= 2;
    var unit = !FS.moneyOk || FS.moneyOk() ? 'Bushels per acre.' : 'Percent of a normal crop on your farm.';
    var mine = model.fields.filter(function (f) { return f.own; });
    if (mine.length) unit += ' ' + mine.map(function (f) { return esc(f.name); }).join(' and ') + (mine.length > 1 ? ' use' : ' uses') + ' your own average harvest, in ' + mine[0].unit.trim() + '.';
    function val(f, v) { return f.own ? (Math.round(v * (v < 20 ? 10 : 1)) / (v < 20 ? 10 : 1)) + f.unit : r0(v) + f.pc; }
    function span(f) { return f.own ? val(f, f.p10).replace(f.unit, '') + '–' + val(f, f.p90) : r0(f.p10) + '–' + r0(f.p90) + f.pc; }
    var yn = FS.calendar.seasonName(model.year);
    function none(f) { return f.other ? esc(f.other) + ' is not modelled yet' : f.noFigure ? esc(f.noFigure) : 'No grain harvest on this plan'; }
    var nY = (FS.data.climate.meta.years || []).length;
    if (early) {   // before planting the model does not let these days change the harvest, so no "change" column is shown
      var rowsE = model.fields.map(function (f) {
        if (!f.grain || !(f.normal > 0)) return '<tr><th scope="row">' + esc(f.name) + '</th><td>' + esc(f.plan) + '</td><td colspan="2">' + none(f) + '</td></tr>';
        return '<tr' + (f.own ? ' translate="no"' : '') + '><th scope="row">' + esc(f.name) + '</th><td>' + esc(f.plan) + '</td><td>' + val(f, f.normal) + '</td><td>' + span(f) + '</td></tr>';
      }).join('');
      return '<details class="fs-fold fs-ol-details fs-ol-harvestfold"><summary>Next Harvest (' + yn + ')</summary><p class="fs-ol-prov">' + prov('observed') + ' ' + unit + '</p>' +
        '<div class="fs-ol-tablewrap"><table class="fs-ol-table fs-ol-harvest"><thead><tr><th scope="col">Field</th><th scope="col">Plan</th><th scope="col">Normal (median)</th><th scope="col">Range (10th–90th)</th></tr></thead><tbody>' + rowsE + '</tbody></table></div>' +
        '<p class="fs-ol-plain">Plainly: these 30 days come before planting. In this model, weather before planting does not change the ' + yn + ' harvest (each season starts from the same soil water), so this table is the spread of all ' + nY + ' past seasons on your current plan, not a forecast. Check back after planting.</p></details>';
    }
    var rows = model.fields.map(function (f) {
      if (!f.grain || !(f.normal > 0)) return '<tr><th scope="row">' + esc(f.name) + '</th><td>' + esc(f.plan) + '</td><td colspan="4">' + none(f) + '</td></tr>';
      var pr = f.pct == null ? null : r1(f.pct), pc = pr == null ? '–' : (pr > 0 ? '+' : pr < 0 ? '−' : '') + Math.abs(pr) + '%';
      return '<tr' + (f.own ? ' translate="no"' : '') + '><th scope="row">' + esc(f.name) + '</th><td>' + esc(f.plan) + '</td><td>' + val(f, f.normal) + '</td><td>' + val(f, f.med) + '</td><td>' + span(f) + '</td><td class="' + (f.pct <= -1 ? 'is-down' : f.pct >= 1 ? 'is-up' : '') + '">' + pc + '</td></tr>';
    }).join('');
    return '<details class="fs-fold fs-ol-details fs-ol-harvestfold"><summary>Next Harvest (' + yn + ')</summary><p class="fs-ol-prov">' + prov('observed') + ' ' + unit + '</p>' +
      '<div class="fs-ol-tablewrap"><table class="fs-ol-table fs-ol-harvest"><thead><tr><th scope="col">Field</th><th scope="col">Plan</th><th scope="col">Normal (median)</th><th scope="col">With these 30 days (median)</th><th scope="col">Range (10th–90th)</th><th scope="col">Change</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="fs-ol-plain">Only these 30 days are known; the rest of the season comes from replaying every past season (' + nY + ' of them), which is where most of the range comes from.' +
      ' Each field keeps its current plan. Days 17–30 are a rough average of many forecasts, so a single frost, heat wave or downpour on those days will not show.</p></details>';
  }
  function noteHTML() {
    if (note && note.summary) return '<p class="fs-ol-note"><span class="fs-ol-tag" style="display:block">Written by Gemini from the numbers above.</span>' + esc(note.summary) + (note.actions && note.actions.length ? ' ' + esc(note.actions.join(' ')) : '') + '</p>';
    if (noteErr) return '<p class="fs-ol-faint">' + esc(noteErr) + '</p>';
    return model && !model.error && apiBase() ? '<p class="fs-ol-faint">Asking the AI helper for a short note…</p>' : '';
  }
  // a few plain bullets, worked out from the same days the chart draws
  function summaryHTML(days) {
    var fc = days.filter(function (d) { return !d.est; }), ex = days.filter(function (d) { return d.est; }), li = [];
    function nums(a, k) { return a.map(function (d) { return d[k]; }).filter(function (v) { return v != null && isFinite(v); }); }
    function mn(a) { return Math.min.apply(null, a); } function mx(a) { return Math.max.apply(null, a); }
    function sum(a) { return a.reduce(function (x, y) { return x + y; }, 0); }
    function deg(v) { return String(r0(v)).replace('-', '−'); }
    if (fc.length) {
      var hi = nums(fc, 'tmax'), lo = nums(fc, 'tmin');
      if (hi.length && lo.length) li.push('Next ' + fc.length + ' days: highs ' + deg(mn(hi)) + ' to ' + deg(mx(hi)) + ' °C, lows down to ' + deg(mn(lo)) + ' °C.');
      var rain = nums(fc, 'rain');
      if (rain.length) {
        var tot = sum(rain), wet = fc.filter(function (d) { return d.rain >= 1; }).length;
        li.push(tot < 1 ? 'Almost no rain in those days.' : 'About ' + r0(tot) + ' mm of rain in total, on ' + wet + ' day' + (wet === 1 ? '' : 's') + '.');
        var best = fc.reduce(function (a, d) { return (d.rain || 0) > (a.rain || 0) ? d : a; }, fc[0]);
        if (best.rain >= 5) li.push('Wettest day: ' + fmt(best.date) + ', about ' + r0(best.rain) + ' mm.');
      }
    }
    if (ex.length) {
      var nt = ex.filter(function (d) { return d.norm && isFinite(d.tmax) && isFinite(d.tmin); });
      var txt = 'Days ' + ex[0].n + ' to ' + ex[ex.length - 1].n + ': a rough estimate';
      if (nt.length) {
        var diff = sum(nt.map(function (d) { return (d.tmax + d.tmin) / 2 - (d.norm.tmax + d.norm.tmin) / 2; })) / nt.length;
        txt += Math.abs(diff) < 1 ? ', near normal' : ', about ' + r0(Math.abs(diff)) + '\u00a0°C ' + (diff > 0 ? 'warmer' : 'colder') + ' than normal';
      }
      li.push(txt + '.');
    }
    return li.length ? '<ul class="fs-ol-sum">' + li.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '';
  }
  function sourcesHTML(w) {
    var C = FS.data.climate, ys = (C && C.meta && C.meta.years) || [];
    var li = (data.sources || []).filter(Boolean).map(function (s) { return '<li>' + esc(s) + '</li>'; });
    if (data.obsGap) li.push('<li>' + esc(data.obsGap) + '</li>');
    var g = ground();
    li.push('<li>Normals: the mean of the daily weather, ' + (ys.length ? ys[0] + '–' + ys[ys.length - 1] : '') + ', behind these results. ' + esc(FS.sourcesLine ? FS.sourcesLine() : '') + '.</li>');
    li.push('<li>Harvest: the Field Shift crop model' + (!FS.moneyOk || FS.moneyOk() ? '; yields measured against a normal crop of ' + r0(FS.data.economics.normalYield.corn) + ' bu corn and ' + r0(FS.data.economics.normalYield.soybean) + ' bu soybeans' : '; yields as a percent of a normal crop on your farm') + '. ' + esc(FS.engine.checkText()) + '</li>');
    li.push('<li>Warnings: fixed rules applied to the numbers above (frost, heat, dry spell, heavy rain, strong gusts, snow, frozen ground, extreme cold' + (g.us && g.lat >= 35 ? ', cool enough for fall nitrogen' : '') + '), not official alerts. Check ' + (g.us ? 'the National Weather Service' : 'your national weather service') + ' for watches and warnings.</li>');
    return '<details class="fs-fold fs-ol-details"><summary>Where These Numbers Come From</summary><ul class="fs-ol-src">' + li.join('') + '</ul></details>';
  }

  function render() {
    if (!el) return;
    var body = el.querySelector('.fs-panel-body'), w = where();
    var place = '<p class="fs-ol-where">' + (w.own ? (/^your\b/i.test(w.label || '') ? 'For ' + esc(w.label.charAt(0).toLowerCase() + w.label.slice(1)) : 'For your farm near ' + esc(w.label)) : 'For ' + esc(w.label) + ' (the county’s point; add your address under “Your farm · Change” for your own spot)') +
      (data ? ' · ' + esc(fmt(data.today, { weekday: 'long', month: 'long', day: 'numeric' })) : '') + '</p>';
    if (!apiBase()) { body.innerHTML = place + '<p class="fs-ol-faint">Open this page through the EcoShift server for the live forecast (run <code>npm start</code>, then open http://localhost:8787).</p>'; return; }
    if (err) { body.innerHTML = place + '<p class="fs-ol-err">' + esc(err) + '</p><button type="button" class="fs-ol-retry">Try again</button>'; body.querySelector('.fs-ol-retry').onclick = function () { dataKey = ''; refresh(); }; return; }
    if (!data) { body.innerHTML = place + '<p class="fs-ol-faint">' + (loading ? 'Getting the forecast…' : '') + '</p>'; return; }
    var days = strip();
    if (!days.length) { body.innerHTML = place + '<p class="fs-ol-err">The forecast came back empty.</p>'; return; }
    body.innerHTML = place + summaryHTML(days) + '<h3 class="fs-ol-h">Warnings</h3>' + warnHTML() + noteHTML() + stripHTML(days) + tableHTML(days) + harvestHTML() + sourcesHTML(w);
  }

  // ---------------------------------------------------------------- public
  function refresh() {
    if (!el || !opened) return;
    var w = where(), key = w.lat.toFixed(3) + ',' + w.lon.toFixed(3) + ',' + modelStart(), base = apiBase();
    seq++; note = null; noteErr = null;
    if (!base || !isFinite(w.lat) || !isFinite(w.lon)) { data = null; render(); return; }
    if (data && key === dataKey) {   // same spot: only the model (the farm or its fit changed)
      runModel(); render(); getNote(w); return;
    }
    var my = seq; data = null; err = null; loading = true; dataKey = key; render();
    fetch(base + '/api/outlook?lat=' + w.lat.toFixed(4) + '&lon=' + w.lon.toFixed(4) + (FS.calendar.shiftDays() ? '&start=' + modelStart() : ''))
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        if (my !== seq) return;
        loading = false;
        if (!x.ok) { err = (x.j && x.j.error) || 'Couldn\'t get the forecast right now.'; dataKey = ''; render(); return; }
        data = x.j; warnList = warnings(strip());
        render();   // the forecast first, then the slower model replay
        setTimeout(function () { if (my !== seq) return; runModel(); render(); getNote(w); }, 30);
      })
      .catch(function () { if (my !== seq) return; loading = false; dataKey = ''; err = 'Couldn\'t reach the EcoShift server for the forecast.'; render(); });
  }
  function mount(node) {
    el = node; if (!el) return;
    el.innerHTML = '<div class="fs-panel-head"><h2 class="fs-panel-title"><button type="button" class="fs-ctl-toggle fs-ol-toggle" id="fs-ol-toggle" aria-expanded="false" aria-controls="fs-ol-body">' +
      '<span class="fs-ol-ttl">Next 30 Days</span><svg class="fs-chev" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>' +
      '<span class="fs-ol-hint">(weather forecast for your farm)</span></button></h2></div><div class="fs-panel-body" id="fs-ol-body" aria-live="polite" hidden></div>';
    el.classList.add('is-collapsed');
    var btn = el.querySelector('#fs-ol-toggle'), body = el.querySelector('#fs-ol-body');
    btn.addEventListener('click', function () {
      opened = body.hidden;   // hidden now means this press opens it
      body.hidden = !opened; el.classList.toggle('is-collapsed', !opened); btn.setAttribute('aria-expanded', opened ? 'true' : 'false');
      if (opened) refresh();
    });
  }
  // open or close it from code (the guide opens it to show what is inside)
  function setOpen(on) { var b = el && el.querySelector('#fs-ol-toggle'); if (b && (b.getAttribute('aria-expanded') === 'true') !== !!on) b.click(); }

  // a run means the farm, a plan or the farmer's own average may have changed: the harvest table is worked out again
  if (FS.store) FS.store.on('sim:done', function () { if (el && opened && data) { runModel(); render(); } });

  FS.outlook = { mount: mount, refresh: refresh, open: setOpen, _warnings: warnings, _dayIndex: dayIndex };
})();
