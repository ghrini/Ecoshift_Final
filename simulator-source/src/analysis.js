/* Results box: shows what happened in a run (summary only).  */
(function () {
  'use strict';
  var FS = window.FS, D = FS.data, S = FS.store, A = FS.actions;
  var el;

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function money(n, signed) {
    var r = Math.round(n), s = Math.abs(r).toLocaleString('en-US');
    return (r < 0 ? '−' : signed && r > 0 ? '+' : '') + '$' + s;
  }
  function cls(n) { return n > 0 ? 'fs-good' : n < 0 ? 'fs-bad' : ''; }
  function dateLabel(iso) { return new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }); }
  function srcName(key) { var s = D.sources[key]; return s ? s.label : ''; }

  var listEl, runningEl = null, made = {};
  // whose data the numbers come from, when it is not the farm's own (app.js): shown above the results
  function notice() {
    if (!el) return;
    var box = el.querySelector('#fs-data-note'), n = FS.dataNotice ? FS.dataNotice() : null;
    if (!box) return;
    box.hidden = !n; box.textContent = n ? n.text : ''; box.classList.toggle('is-busy', !!(n && n.busy));
  }
  function season(y) { return FS.calendar ? FS.calendar.seasonName(y) : String(y); }
  function chrome() {
    el.innerHTML = '<p id="fs-data-note" class="fs-data-note" role="status" hidden></p><div class="fs-panel-body" id="fs-analysis-body" aria-live="polite"></div>';
    listEl = el.querySelector('#fs-analysis-body');
    listEl.addEventListener('click', function (e) {
      var q = e.target.closest && e.target.closest('.fs-sq');
      if (q) { var y = Number(q.getAttribute('data-year')); focusYear = y; A.setControl('weather.scenario', scenFor(y), 'ui'); A.runSimulation('strip', scen(scenFor(y)).label); return; }
    });
  }
  function addRun(r) {
    if (made[r.runId]) return;
    made[r.runId] = true;
    var empty = listEl.querySelector('.fs-empty'); if (empty) empty.remove();
    var savedDetails = Array.from(listEl.querySelectorAll('details[open][id]'), function (fold) { return fold.id; });
    var scroll = listEl.scrollTop;
    var d = document.createElement('div'); d.className = 'fs-msg assistant fs-run-msg'; d.innerHTML = FS.units ? FS.units.prose(runHtml(r)) : runHtml(r);
    // Results show the latest run. Keep the farmer's place in any details they already opened.
    listEl.replaceChildren(d);
    savedDetails.forEach(function (id) { var fold = document.getElementById(id); if (fold) fold.open = true; });
    drawCmp(); drawStrip(); drawFin();
    if (savedDetails.length) listEl.scrollTop = scroll;
  }

  function scen(id) {
    try { if (FS.engine && FS.engine.scenario) { var x = FS.engine.scenario(id); if (x) return x; } } catch (e) { /* fall back */ }
    var f = (D.weatherScenarios || []).filter(function (q) { return q.id === id; })[0];
    if (f) return { id: f.id, label: f.label, phrase: f.phrase || ('the ' + f.label) };
    var m = /^y(\d{4})$/.exec(String(id)); if (m) return { id: id, label: m[1] + ' season', phrase: 'the ' + m[1] + ' season' };
    return { id: id, label: String(id), phrase: 'this scenario' };
  }
  // "a typical year (2011 weather), 2 °C warmer and with 50% more rain": the slider shifts are part of the weather, so say them
  function shiftWords(w) {
    var b = [], t = Number(w && w.tempShift) || 0, rn = Number(w && w.rainChange) || 0;
    if (t) b.push(Math.abs(t) + ' °C ' + (t > 0 ? 'warmer' : 'cooler'));
    if (rn) b.push('with ' + Math.abs(rn) + '% ' + (rn > 0 ? 'more' : 'less') + ' rain');
    if (FS.scenarios) b = b.concat(FS.scenarios.extraWords(w));
    var ev = (w && Array.isArray(w.events)) ? w.events : [];
    var evs = ev.map(function (e) { var t = FS.eventPhrase ? FS.eventPhrase(e) : ''; return t ? 'a ' + t.charAt(0).toLowerCase() + t.slice(1) : ''; }).filter(Boolean);
    if (evs.length) b.push('with ' + (evs.length < 2 ? evs[0] : evs.slice(0, -1).join(', ') + ' and ' + evs[evs.length - 1]));
    return b.length ? ', ' + b.join(' and ') : '';
  }
  FS.weatherPhrase = function (w) { return scen(w.scenario).phrase + shiftWords(w); };
  // the first line says it in plain words: "a typical year (2011 weather)"
  function scenarioPhrase(r) { return FS.weatherPhrase(r.inputs.weather).replace(/^a typical season's weather \(([\d-]+)\)/, 'a normal year (like $1)'); }
  function round10(n) { return Math.round(Math.abs(n) / 10) * 10; }
  function planName(x) { var t = x.planLabel.replace(/\s*\(current plan\)/, ''); return t.charAt(0).toLowerCase() + t.slice(1); }

  var PLAN_PHRASE = {
    'rye-soy': 'planting cereal rye before soybeans', 'rye-corn': 'planting cereal rye before corn',
    'corn-corn': 'planting corn after corn', 'oats-cover': 'planting oats with a summer cover crop',
    'soy-soy': 'planting soybeans after soybeans', 'corn': 'planting corn after soybeans', 'soy': 'planting soybeans after corn'
  };
  function planPhrase(id, x) { return PLAN_PHRASE[id] || ('going with ' + planName(x)); }
  function sentence(s) { s = String(s).trim(); return /[.!?]$/.test(s) ? s : s + '.'; }
  function perAcre(d) { return d === 0 ? 'about the same as your current plan' : metric() ? 'about $' + Math.round(Math.abs(d) * FS.units.AC_PER_HA) + ' ' + (d < 0 ? 'less' : 'more') + ' per hectare than your current plan' : 'about $' + Math.abs(d) + ' ' + (d < 0 ? 'less' : 'more') + ' per acre than your current plan'; }
  function metric() { return !!(FS.units && FS.units.metric()); }
  function joinAnd(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
  // Outside Iowa the costs are still Iowa State budgets (Iowa land rent, Iowa yields), so a farm-wide dollar total would
  // mislead; differences between plans hold up much better and are still shown.
  FS.absMoneyOk = function () { try { var st = FS.engine && FS.engine.site && FS.engine.site(); return !st || (st.us !== false && (!st.state || st.state === 'IA')); } catch (e) { return true; } };
  // Outside the U.S. there is no price or cost data at all, so no dollars and no bushels are shown, not even differences.
  FS.moneyOk = function () { try { var st = FS.engine && FS.engine.site && FS.engine.site(); return !st || st.us !== false; } catch (e) { return true; } };
  function earns(tot) { var v = round10(tot); return v < 50 ? 'about breaks even' : tot > 0 ? 'makes about ' + money(v) + ' after costs' : 'loses about ' + money(v) + ' after costs'; }

  // One line per field in farmer words, from the same past-season table the strip uses: "North 80: keep soybeans · worst season 87% of normal"
  var CROP_OF = { 'soy': 'soybeans', 'soy-soy': 'soybeans', 'rye-soy': 'soybeans', 'corn': 'corn', 'corn-corn': 'corn', 'rye-corn': 'corn', 'oats-cover': 'oats' };
  function verdictsHtml(r, fields, cur0) {
    var rows = '';
    fields.forEach(function (f) {
      var plan = r.inputs.crops && r.inputs.crops.plans[f.id], data = null;
      try { if (FS.engine && FS.engine.seasons) data = FS.engine.seasons(f.id, r.inputs); } catch (e) { data = null; }
      if (!data || !data.years || !data.plan || !data.plan.pct) return;
      var worst = null, wy = null;
      data.plan.pct.forEach(function (v, i) { if (v != null && isFinite(v) && (worst == null || v < worst)) { worst = v; wy = data.years[i]; } });
      if (worst == null) return;
      var keep = !plan || plan === cur0[f.id];
      var what = keep ? (CROP_OF[cur0[f.id]] || 'your plan') : 'trying ' + (PLAN_SHORT[plan] || 'a new plan');
      var counts = FS.advice ? FS.advice.counts(f.id, plan || cur0[f.id], r.inputs) : '';
      rows += '<li><b>' + esc(f.name) + '</b> (' + esc(what) + '): ' + esc(counts || 'worst year ' + season(wy) + ', ' + Math.round(worst) + '% of normal') + '.</li>';
    });
    return rows ? '<ul class="fs-verdicts" aria-label="One line per field">' + rows + '</ul>' : '';
  }

  function fieldBars(fields, all) {
    if (!all.length) return '';
    var normal = 100, max = all.reduce(function (n, f) { return Math.max(n, fields[f.id].yieldPctOfNormal); }, normal);
    return '<h3 class="fs-field-bars-title">Harvest By Field</h3><ul class="fs-field-bars" style="--fs-normal-mark:' + (normal / max * 100) + '%">' +
      all.map(function (f) {
        var yieldPct = fields[f.id].yieldPctOfNormal;
        return '<li><span>' + esc(f.name) + '</span><b>' + Math.round(yieldPct) + '%</b>' +
          '<span class="fs-field-track" aria-hidden="true"><span style="width:' + Math.max(0, yieldPct / max * 100) + '%"></span></span></li>';
      }).join('') + '</ul>';
  }

  // scenario analysis (scenarios.js): where the numbers come from, and the plan under observed history next to the chosen what-if
  function scenarioBanner(r) { try { return FS.scenarios ? FS.scenarios.runBanner(r) : ''; } catch (e) { return ''; } }
  function scenarioCompare(r) { try { return FS.scenarios ? FS.scenarios.compareHtml(r) : ''; } catch (e) { console.error(e); return ''; } }

  // what was checked near this farm (checked.js), and, outside the Corn Belt, how far to trust the swings
  function checkedHtml(fields, all) {
    var K = FS.checked, site = FS.engine && FS.engine.site ? FS.engine.site() : null;
    if (!K || !site) return '';
    var crops = [];
    all.forEach(function (f) {
      var x = fields[f.id];
      if (x.lib) x.lib.crops.forEach(function (c) { crops.push({ id: c.id, lib: true }); });
      else crops.push({ id: x.crop, lib: false });
    });
    var limits = K.limits(site, all.map(function (f) { return { lib: !!fields[f.id].lib }; }));
    return K.lines(site, crops).map(function (t) { return '<p class="fs-src-line fs-checked">' + esc(t) + '</p>'; }).join('') +
      (limits.length ? '<details class="fs-fold fs-from" open><summary>Where These Numbers Come From</summary><ul class="fs-detail-list">' +
        limits.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul></details>' : '');
  }

  // fields modelled by the crop library: harvest and money per crop, with where each figure comes from folded away
  function libHtml(fields, libs) {
    return libs.map(function (f) {
      var x = fields[f.id], L = x.lib;
      var rows = L.crops.map(function (c, i) {
        return '<li><b>' + esc(cap(c.name)) + '</b><ul class="fs-detail-list">' + L.details[i].map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul></li>';
      }).join('');
      // figures made from the farmer's own average stay out of the translator
      var own = FS.own && L.crops.some(function (c) { return FS.own.used(f.id, c.id); });
      return '<div class="fs-lib-field"' + (own ? ' translate="no"' : '') + '><p><b>' + esc(f.name) + '</b> (' + esc(x.planLabel.toLowerCase()) + ', ' + season(L.year) + '). ' + L.lines.map(function (t) { return esc(cap(t)); }).join(' ') + '</p>' +
        '<p>' + esc(cap(L.waterWords)) + '. ' + esc(L.money) + '</p>' +
        (L.notes && L.notes.length ? '<p class="fs-result-limit">' + L.notes.map(esc).join(' ') + '</p>' : '') +
        '<details class="fs-fold" id="fs-lib-' + f.id + '"><summary>Where These Figures Come From</summary><ul class="fs-detail-list">' + rows + '</ul></details></div>';
    }).join('');
  }
  function cap(t) { return String(t).charAt(0).toUpperCase() + String(t).slice(1); }
  // crops the temperature check leaves out of the suggestions, per field, with the reason (the same reasons are listed once for all fields)
  FS.leftOutHtml = function (ids) {
    var seen = {}, rows = '';
    ids.forEach(function (id) {
      var all = FS.engine && FS.engine.suitability ? FS.engine.suitability(id) : null;
      (all || []).forEach(function (s) {
        if (s.ok || seen[s.id]) return;
        seen[s.id] = 1;
        rows += '<li><b>' + esc(cap(FS.lib.name(s.id))) + ': ' + esc(s.label) + '.</b> ' + esc(s.reason) + (s.notes.length ? ' ' + esc(s.notes.join(' ')) : '') + '</li>';
      });
    });
    var no = Object.keys(seen).length;
    return rows ? '<details class="fs-fold fs-left-out"><summary>Crops Left Out Here (' + no + ')</summary><ul class="fs-detail-list">' + rows +
      '</ul><p>These are not suggested. The check looks at temperature on your farm\'s past weather and leaves out nothing the yield records (GDHY) show grown nearby; a variety bred for your area may do better.</p></details>' : '';
  };

  function runHtml(r) {
    var s = r.summary, delta = s.farm.returnVsBaselineTotal, cur0 = D.initialControls.crops.plans;
    var every = D.farm.fields.filter(function (f) { return s.fields[f.id]; });
    var skipped = every.filter(function (f) { return s.fields[f.id].notModelled; }), all = every.filter(function (f) { return !s.fields[f.id].notModelled; });
    var skippedLine = skipped.length ? '<p class="fs-result-limit">' + skipped.map(function (f) { return esc(f.name) + ': ' + esc(s.fields[f.id].notModelled) + ', not modelled yet.'; }).join(' ') + ' It is not one of the crops this tool models.</p>' : '';
    var libs = all.filter(function (f) { return s.fields[f.id].lib; }), allLib = !!libs.length && libs.length === all.length;
    // a field counts as "changed" only if its plan differs AND some acres are actually tried
    var changed = all.filter(function (f) { return !s.fields[f.id].lib && r.inputs.crops && r.inputs.crops.plans[f.id] !== cur0[f.id] && s.fields[f.id].trialAcres !== 0; });
    var sc = scenarioPhrase(r), open, h, tot = 0, ac = 0;
    var ps = Number(r.inputs.crops && r.inputs.crops.plantShiftDays) || 0;
    if (ps) sc += ', planting ' + Math.abs(ps) + ' days ' + (ps < 0 ? 'earlier' : 'later');
    var irr = FS.irrigationWords ? FS.irrigationWords(r.inputs.crops && r.inputs.crops.irrigation) : '';
    if (irr) sc += ', ' + irr;
    // fields whose crops will not ripen here in most years have no harvest figure: they are left out of the farm's percent and the bars
    var figured = all.filter(function (f) { return !s.fields[f.id].noFigure; });
    var none = all.filter(function (f) { return s.fields[f.id].noFigure; }).map(function (f) { return esc(f.name) + ': ' + esc(s.fields[f.id].noFigure) + '.'; }).join(' ');
    figured.forEach(function (f) { tot += s.fields[f.id].yieldPctOfNormal * s.fields[f.id].acres; ac += s.fields[f.id].acres; });
    var pctNormal = Math.round(tot / (ac || 1));
    var us = FS.moneyOk(), oats = all.some(function (f) { return s.fields[f.id].moneyNote && !s.fields[f.id].lib; }), farmMoney = FS.absMoneyOk() && !libs.length;
    var moneyLimit = allLib ? ' Money is shown only from your country’s published farm-gate prices or prices you enter.' : !us ? ' Money and bushels are not shown outside the U.S.: the prices and costs here are U.S. figures. Harvests are a percent of a normal crop on your own farm.' :
      oats ? ' Dollar totals are unavailable for oats because its prices and costs are rough estimates.' :
      !farmMoney ? ' Dollar totals use Iowa costs, so this farm shows differences between plans instead.' : '';
    open = !all.length ? 'None of these fields has a crop this tool models, so there is no harvest estimate yet.' : !figured.length ? none : 'In ' + esc(sc) + ', your farm grows about ' + pctNormal + '% of a normal crop' +
      (!oats && farmMoney ? ' and ' + earns(s.farm.returnTotal) : '') + '.';
    var assumed = every.map(function (f) { return f.assumed; }).filter(Boolean)[0];
    h = '<div class="fs-cmp"></div><p class="fs-sum-line">' + open + (figured.length && none ? ' ' + none : '') + '</p>' +
      (assumed ? '<p class="fs-result-limit fs-assumed">' + esc(assumed) + '</p>' : '') +
      '<p class="fs-result-limit">Use past seasons to compare plans. This is a planning tool, not a forecast.' + moneyLimit + '</p>' + skippedLine +
      (FS.sourcesLine ? '<p class="fs-src-line">' + esc(FS.sourcesLine()) + '</p>' : '') +
      checkedHtml(s.fields, all) +
      libHtml(s.fields, libs) +
      (libs.length ? FS.leftOutHtml(libs.map(function (f) { return f.id; })) : '') +
      fieldBars(s.fields, figured) +
      '<details id="fs-result-details" class="fs-fold fs-result-details"><summary>See Details</summary><div class="fs-details-body">' +
      scenarioBanner(r);
    if (oats && us) h += '<p>Money is unavailable for oats because its prices and costs are rough estimates.</p>';
    if (!oats && changed.length) {
      var names = changed.map(function (f) { return planPhrase(r.inputs.crops.plans[f.id], s.fields[f.id]) + ' on ' + esc(f.name); });
      h += '<p>With ' + joinAnd(names) + ', you ' +
        (Math.round(delta) === 0 ? 'earn about the same as your current plan' :
          'earn about ' + money(round10(delta)) + (delta < 0 ? ' less' : ' more') + ' than your current plan') + '.</p>';
    }
    h += verdictsHtml(r, all, cur0) + '<details id="fs-result-years" class="fs-fin-d fs-strip-fold"><summary>See All ' + ((D.climate && D.climate.meta && D.climate.meta.years.length) || 44) + ' Years</summary><div class="fs-strip-wrap"></div></details>';

    // Details: plain sentences, a farmer can read them top to bottom.
    var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    function plainEvent(e) {
      var fl = FS.data.farm.fields.filter(function (x) { return x.id === e.fieldId; })[0];
      var where = fl ? fl.name : 'the farm', m = e.date ? MONTHS[Number(e.date.slice(5, 7)) - 1] : 'the season';
      var T = {
        'erosion': 'Heavy rain fell on ' + where + ' in ' + m + ' while little was growing, which raises the risk of soil washing away.',
        'heavy-rain': 'Heavy rain fell on ' + where + ' in ' + m + '.',
        'waterlogged': 'The soil on ' + where + ' stayed waterlogged after heavy rain in ' + m + '.',
        'heat': where + ' had a run of hot days in ' + m + '.',
        'drought': where + ' ran short of soil water in ' + m + '.',
        'frost': 'A frost reached ' + where + ' in ' + m + '.',
        'planting-delay': 'Wet weather delayed planting on ' + where + ' in ' + m + '.'
      };
      // The engine writes each event in plain words from what the model actually computed (e.g. a frost only
      // counts as damage if it cost yield), so its text wins; the generic lines are a fallback only.
      return e.text ? sentence(e.text) : (T[e.type] || '');
    }
    var ev = (s.events || []).filter(function (e) { return e.type !== 'harvest'; });
    var why = s.why || [], chips = [];
    why.forEach(function (w) { if (w.source && chips.indexOf(w.source) < 0) chips.push(w.source); });
    h += '<ul class="fs-detail-list">';
    all.forEach(function (f) {
      var x = s.fields[f.id], d = Math.round(x.returnVsBaselinePerAcre);
      h += '<li>' + esc(f.name) + ': ' + Math.round(x.yieldPctOfNormal) + '% of a normal crop, ' + (x.lib ? esc(x.note.toLowerCase()) + '.' : x.moneyNote ? esc(sentence(x.moneyNote)) : perAcre(d) + '.') + '</li>';
    });
    var seen = {};
    ev.forEach(function (e) { var t = plainEvent(e); if (t && !seen[t] && Object.keys(seen).length < 6) { seen[t] = 1; h += '<li>' + esc(t) + '</li>'; } });
    why.forEach(function (w) { h += '<li>' + esc(sentence(w.text)) + '</li>'; });
    if (us && !FS.absMoneyOk()) h += '<li>Dollar totals for the whole farm are not shown here, because the costs are Iowa State budgets; differences between plans are shown instead.</li>';
    if (s.validation && s.validation.text) h += '<li>' + esc(sentence(s.validation.text)) + '</li>';
    if (chips.length) h += '<li>Sources: ' + esc(chips.map(srcName).filter(Boolean).join(', ')) + '.</li>';
    h += '</ul><div class="fs-fin-wrap"></div>' + scenarioCompare(r) + '</div></details>';
    return h;
  }

  // ---- season strip: one square per past season for the selected field (API_V3 section 3)
  var PLAN_SHORT = { 'rye-soy': 'rye then soybeans', 'rye-corn': 'rye then corn', 'corn-corn': 'corn after corn', 'soy-soy': 'soybeans after soybeans', 'oats-cover': 'oats then a cover crop', 'corn': 'corn', 'soy': 'soybeans' };
  var focusYear = null;
  function yearOf(id) {
    var sc = scen(id); if (sc && sc.year) return Number(sc.year);
    var m = /^y(\d{4})$/.exec(String(id)); return m ? Number(m[1]) : null;
  }
  function scenFor(y) { var n = (D.weatherScenarios || []).filter(function (q) { return q.year === y; })[0]; return n ? n.id : 'y' + y; }
  function drawStrip() {
    var wrap = listEl && listEl.querySelector('.fs-strip-wrap'), r = S.get().current; if (!wrap || !r) return;
    var data = null, fid = S.get().selectedField;
    try { if (FS.engine && FS.engine.seasons) data = FS.engine.seasons(fid, r.inputs); } catch (e) { console.error(e); }
    if (!data || !data.years || !data.years.length || !data.current) { wrap.innerHTML = ''; return; }
    if (data.plan && data.plan.noFigure) { wrap.innerHTML = '<p class="fs-strip-cap">' + esc(data.plan.noFigure) + '.</p>'; return; }
    var f = D.farm.fields.filter(function (x) { return x.id === fid; })[0], name = f ? f.name : 'this field';
    var diff = FS.moneyOk() && data.plan && data.plan.plan !== data.current.plan && data.diffPerAcre && data.diffPerAcre.some(function (v) { return v != null; });
    var sel = yearOf(r.inputs.weather.scenario), n = data.years.length;
    var planName = PLAN_SHORT[data.plan && data.plan.plan] || 'your plan';
    var h = '<div class="fs-strip" role="group" aria-label="Past seasons on ' + esc(name) + '">';
    data.years.forEach(function (y, i) {
      var cl, label, pct = data.plan && data.plan.pct ? data.plan.pct[i] : (data.current.pct || [])[i];
      if (diff) {
        var d = data.diffPerAcre[i];
        if (d == null) { cl = 'none'; label = season(y) + ': money is not shown for this plan'; }
        else {
          var amt = Math.round(Math.abs(d));
          cl = d >= 10 ? 'up' : d <= -10 ? 'down' : 'same';
          label = season(y) + ': ' + planName + (cl === 'same' ? ' earned about the same as your current plan' : ' earned $' + (metric() ? Math.round(amt * FS.units.AC_PER_HA) + ' per hectare ' : amt + ' per acre ') + (d > 0 ? 'more' : 'less') + ' than your current plan');
        }
      } else {
        var pc = pct == null ? null : Math.round(pct);
        cl = pc == null ? 'none' : pc >= 105 ? 'up' : pc <= 90 ? 'down' : 'same';
        label = season(y) + ': about ' + pc + '% of a normal crop' + (cl === 'up' ? ', a good year' : cl === 'down' ? ', a bad year' : '');
        if (pc == null) label = season(y) + ': no result';
      }
      h += '<button type="button" class="fs-sq is-' + cl + (y === sel ? ' is-sel' : '') + '" data-year="' + y + '" aria-pressed="' + (y === sel ? 'true' : 'false') + '" aria-label="' + esc(label) + '" title="' + esc(label) + '">' + season(y) + '</button>';
    });
    h += '</div><p class="fs-strip-cap">' + (diff ? data.years[0] + '–' + data.years[n - 1] + (metric() ? '. Olive = $25+ a hectare more than your plan · Brown = $25+ less' : '. Olive = $10+ an acre more than your plan · Brown = $10+ less') + ' · Grey = about the same.' : data.years[0] + '–' + data.years[n - 1] + '. Olive = good year · Brown = bad year · Grey = about normal.') + '</p>';
    wrap.innerHTML = h;
    if (focusYear != null) { var b = wrap.querySelector('[data-year="' + focusYear + '"]'); if (b) b.focus(); focusYear = null; }
  }

  // the first thing to read: the current plan against the best other plan on the selected field (compare.js)
  function drawCmp() {
    var wrap = listEl && listEl.querySelector('.fs-cmp'), r = S.get().current; if (!wrap || !r || !FS.advice) return;
    var c = null;
    try { c = FS.advice.compare(S.get().selectedField, r); } catch (e) { console.error(e); }
    wrap.innerHTML = c ? '<p class="fs-cmp-line">' + esc(c.sentence) + '</p><button type="button" class="fs-linkbtn fs-print-link" data-print-plan>Print Or Save Plan</button>' : '';
  }

  // money and risk for the selected field: one range line, with the detail folded away (finui.js)
  function drawFin() {
    var wrap = listEl && listEl.querySelector('.fs-fin-wrap'), r = S.get().current; if (!wrap || !r || !FS.finUI) return;
    var fid = S.get().selectedField, h = '';
    try { h = FS.finUI.panelHtml(fid, r.inputs, r.inputs.crops && r.inputs.crops.plans && r.inputs.crops.plans[fid]); } catch (e) { console.error(e); }
    wrap.innerHTML = h;
  }

  FS.analysis = {
    notice: notice,
    mount: function (mountEl) {
      el = mountEl; chrome(); if (FS.finUI) FS.finUI.bind(listEl);
      notice();
      var runs = S.get().runs;
      if (!runs.length) listEl.innerHTML = '<p class="fs-empty">Press Run Simulation to see your results.</p>';
      runs.forEach(addRun);
      S.on('sim:start', function () {
        if (runningEl) return;
        runningEl = document.createElement('p'); runningEl.className = 'fs-running'; runningEl.textContent = 'Running simulation…';
        var empty = listEl.querySelector('.fs-empty'); if (empty) empty.remove();
        listEl.appendChild(runningEl);
      });
      S.on('field:select', function () { drawCmp(); drawStrip(); drawFin(); });
      S.on('sim:done', function (r) { if (runningEl) { runningEl.remove(); runningEl = null; } addRun(r); });
    }
  };
})();
