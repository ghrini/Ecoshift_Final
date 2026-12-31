/* The three settings panels (Weather, Crops, Prices & Costs), opened one at a time from one slim bar of three buttons.
   Every change goes through FS.actions.setControl; the panels re-render from 'controls:change' so changes made by the chat show up here too. */
(function () {
  'use strict';
  var FS = window.FS, D = FS.data, A = FS.actions, S = FS.store;
  var root = {}, shownField = null;

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function pathGet(obj, path) { return path.split('.').reduce(function (o, k) { return o == null ? o : o[k]; }, obj); }
  function baseline(path) { return pathGet(D.initialControls, path); }
  function field(id) { return D.farm.fields.filter(function (f) { return f.id === id; })[0]; }
  function years() { var c = D.climate && D.climate.meta; return (c && c.years) || []; }
  var PRIOS = [['balanced', 'Balanced'], ['profit', 'Profit'], ['risk', 'Lowest risk'], ['cover', 'Most ground cover']];
  function sign(n, unit) { return (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n) + unit; }

  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  // Plain words for a weather event, without an article: "Dry July", "Severe drought in July", "Heat wave in July".
  FS.eventPhrase = function (e) {
    var m = MONTHS[(e && e.month) - 1] || '', sev = e && e.severity === 'severe';
    if (!m) return '';
    if (e.type === 'dryspell') return sev ? 'Severe drought in ' + m : 'Dry ' + m;
    if (e.type === 'wetspell') return (sev ? 'Very wet ' : 'Wet ') + m;
    if (e.type === 'heatwave') return (sev ? 'Severe heat wave in ' : 'Heat wave in ') + m;
    return '';
  };
  FS.plantWords = function (v) { v = Number(v) || 0; return v === 0 ? 'On time' : Math.abs(v) + ' days ' + (v < 0 ? 'earlier' : 'later'); };
  function events(c) { var e = c && c.weather && c.weather.events; return Array.isArray(e) ? e : []; }
  function dflt(path) { return path === 'crops.plantShiftDays' || path === 'weather.rainSwing' || path === 'weather.hotDays' ? 0 : path === 'other.priority' ? 'balanced' : path === 'crops.irrigation' ? 'none' : undefined; }
  // Irrigation (API_V4 section 3): one inch a week, spread over the season months chosen.
  // the months are the farm's own (the model's June to August is mid-season wherever the farm is)
  function mon(m) { return FS.calendar.name(m); }
  // 'full' (water whenever the crop needs it) exists only on farms where every field is modelled by the crop library
  function allLib() { try { return !!(FS.engine && FS.engine.site && FS.engine.site().allLib); } catch (e) { return false; } }
  function irrigOptions() { return (allLib() ? [['none', 'None'], ['full', 'Whenever the crop needs it']] : [['none', 'None']]).concat([['july', '1 inch a week in ' + mon(7)], ['july-aug', '1 inch a week, ' + mon(7) + ' and ' + mon(8)], ['jun-aug', '1 inch a week, ' + mon(6) + ' to ' + mon(8)]]); }
  function irrigHtml() { return irrigOptions().map(function (p) { return '<option value="' + p[0] + '">' + p[1] + '</option>'; }).join(''); }
  FS.irrigationPhrase = function (v) { return v === 'full' ? 'whenever the crop needs it' : v === 'july' ? 'an inch a week in ' + mon(7) : v === 'july-aug' ? 'an inch a week in ' + mon(7) + ' and ' + mon(8) : v === 'jun-aug' ? 'an inch a week from ' + mon(6) + ' to ' + mon(8) : ''; };   // '' for none
  FS.irrigationWords = function (v) { var p = FS.irrigationPhrase(v); return p ? 'irrigating ' + p : ''; };
  FS.farmSetup = FS.farmSetup || {};

  var FMT = {
    plant: function (v) { return FS.plantWords(v); },
    temp: function (v) { return sign(v, ' °C'); },
    hot: function (v) { return v === 0 ? 'None' : '+' + v + ' °C'; },
    pct: function (v) { return sign(v, ' %'); },
    plain: function (v) { return v + ' %'; },
    acres: function (v) { return v === 0 ? '0 ' + (FS.units && FS.units.metric() ? 'ha' : 'ac') + ' (current plan)' : FS.units ? FS.units.area(v) : v + ' ac'; },
    prio: function (v) { return v; }
  };

  function head(title, resetId) {
    // The title is a disclosure button: the box starts collapsed and opens to show its sliders.
    var bodyId = resetId.replace('fs-reset-', 'fs-body-');
    return '<div class="fs-panel-head"><h2 class="fs-panel-title"><button type="button" class="fs-ctl-toggle" aria-expanded="false" aria-controls="' + bodyId + '">' +
      '<span class="fs-ctl-t">' + title + '</span><span class="fs-ctl-n" hidden></span><svg class="fs-chev" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>' +
      '</button></h2></div>';
  }
  function slider(id, label, path, min, max, step, fmt) {
    return '<div class="fs-row" data-path="' + path + '" data-fmt="' + fmt + '">' +
      '<div class="fs-row-head"><label for="' + id + '">' + label + '</label>' +
      '<output class="fs-val" for="' + id + '"></output></div>' +
      '<input type="range" id="' + id + '" min="' + min + '" max="' + max + '" step="' + step + '"></div>';
  }

  function setOpen(box, open) {
    var btn = box.querySelector('.fs-ctl-toggle'), body = box.querySelector('.fs-panel-body');
    box.classList.toggle('is-collapsed', !open);
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    body.hidden = !open;
  }
  // one panel open at a time: opening one closes the others
  function closeOthers(k) { ['weather', 'crops', 'other'].forEach(function (o) { if (o !== k && root[o]) setOpen(root[o], false); }); }
  function wireToggles() {
    ['weather', 'crops', 'other'].forEach(function (k) {
      var box = root[k], body = box.querySelector('.fs-panel-body');
      body.id = 'fs-body-' + k;
      setOpen(box, false);
      box.querySelector('.fs-ctl-toggle').addEventListener('click', function () {
        var willOpen = box.classList.contains('is-collapsed');
        if (willOpen) closeOthers(k);
        setOpen(box, willOpen);
        window.dispatchEvent(new Event('resize')); // the map redraws at its new size
      });
    });
  }
  // Escape closes the open box you are working in and puts focus back on its title.
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    ['weather', 'crops', 'other'].forEach(function (k) {
      var box = root[k]; if (!box || box.classList.contains('is-collapsed') || !box.contains(document.activeElement)) return;
      e.preventDefault(); setOpen(box, false); box.querySelector('.fs-ctl-toggle').focus(); window.dispatchEvent(new Event('resize'));
    });
  });
  FS.controlsOpen = function (k, open) { if (root[k]) { if (open !== false) closeOthers(k); setOpen(root[k], open !== false); window.dispatchEvent(new Event('resize')); } };

  function scenarioOptions() {
    return D.weatherScenarios.map(function (s) { return '<option value="' + s.id + '">' + esc(s.label) + '</option>'; }).join('') +
      (years().length ? '<optgroup label="Any past season">' + years().filter(function (y) { return !namedFor(y); }).map(function (y) { return '<option value="y' + y + '">' + FS.calendar.seasonName(y) + ' season</option>'; }).join('') + '</optgroup>' : '');
  }
  function fieldOptions() { return D.farm.fields.map(function (f) { return '<option value="' + f.id + '">' + esc(f.name) + ' · ' + (FS.units ? FS.units.area(f.acres) : f.acres + ' ac') + '</option>'; }).join(''); }

  // ---------------------------------------------------------------- crops on the selected field, and the farmer's own money figures
  function cropIds() { return FS.lib ? ['corn', 'soybean'].concat(FS.lib.ORDER.filter(function (c) { return c !== 'maize' && c !== 'soybean'; })) : []; }
  function cropChoices(sel, blank) {
    return (blank ? '<option value="">' + blank + '</option>' : '') + cropIds().map(function (c) {
      var w = c === 'corn' ? 'corn' : c === 'soybean' ? 'soybeans' : FS.lib.name(c);
      return '<option value="' + c + '"' + (sel === c ? ' selected' : '') + '>' + esc(w.charAt(0).toUpperCase() + w.slice(1)) + '</option>';
    }).join('');
  }
  function cropSelect(id, label, sel, blank) {
    return '<div class="fs-row"><div class="fs-row-head"><label for="' + id + '">' + label + '</label></div><select id="' + id + '" class="fs-select fs-own-crop">' + cropChoices(sel, blank) + '</select></div>';
  }
  function setupField(id) { var s = FS.farmSetup.setup; return (s && s.fields && s.fields.filter(function (x) { return x.id === id; })[0]) || {}; }
  function asValue(c) { return c === 'maize' ? 'corn' : c || ''; }
  function assumedLabel(f) { var c = f.lib ? FS.lib.cropsOf(D.initialControls.crops.plans[f.id])[0] : null; return c ? 'Assumed: ' + FS.lib.cap(FS.lib.name(c)) : 'Assumed'; }
  function ownCrops(f) {
    var a = setupField(f.id), last = f.lib ? f.lastCrop : a.lastCrop || f.lastCrop;
    if (f.otherCrop || !FS.lib) return '';
    var now = f.assumed && !a.crop1 ? assumedLabel(f) : 'Usual rotation';
    return cropSelect('fs-own-last', 'This field grew last year', f.assumed ? '' : asValue(last), last === 'fallow' || f.assumed ? 'Not said' : '') + cropSelect('fs-own-crop1', 'It grows now', asValue(a.crop1), now) + cropSelect('fs-own-crop2', 'Then a second crop', asValue(a.crop2), 'No second crop');
  }
  // cost, price and usual harvest for each library crop the farm grows or is trying, per hectare (or acre) in local money
  function drawMoney() {
    var box = root.other && root.other.querySelector('#fs-lib-money'); if (!box) return;
    var L = FS.lib, U = FS.units, c = S.get().controls, ids = {};
    (L ? D.farm.fields : []).forEach(function (f) {
      if (!f.lib) return;
      [D.initialControls.crops.plans[f.id], c.crops.plans[f.id]].forEach(function (p) { L.cropsOf(p).forEach(function (x) { ids[x] = 1; }); });
    });
    var list = Object.keys(ids);
    box.hidden = !list.length;
    if (!list.length) { box.innerHTML = ''; return; }
    var open = !!box.querySelector('details[open]');
    var area = U.moneyAreaWord();
    function input(kind, id, label, value) {
      return '<div class="fs-lib-input"><label for="fs-lib-' + kind + '-' + id + '">' + label + '</label><input type="number" min="0" step="any" inputmode="decimal" id="fs-lib-' + kind + '-' + id + '" data-kind="' + kind + '" data-crop="' + id + '" value="' + (value == null ? '' : value) + '"></div>';
    }
    function round(v) { return Math.round(v * 100) / 100; }
    var code = (L.data && L.data.country && L.data.country.currency) || '';
    box.innerHTML = '<details class="fs-fold"' + (open ? ' open' : '') + '><summary>Your Costs, Prices And Harvests</summary><p class="fs-result-limit">In your own money. Profit is shown only when you give a cost. A price or harvest you type replaces the published one.</p>' +
      list.map(function (id) {
        var i = L.inputs, cost = i.cost[id], price = i.price[id], normal = i.normal[id], p = L.price(id), n = L.normalYield(id);
        var cur = (p && p.currency) || code, money = cur === 'USD' ? '$' : cur, unit = U.priceUnit(id).word, no = FS.engine.noHarvest && FS.engine.noHarvest(id);
        var published = p && p.year ? 'Published price: ' + esc(L.priceMoney(U.priceOut(p.v, id), p.currency)) + ' per ' + unit + ' (' + p.year + ').' : price != null ? '' : 'No published price here.';
        var harvest = no ? no.words + '.' : n && n.kind !== 'farmer' ? 'Published harvest: ' + esc(U.yield(n.t, id)) + '.' : n ? '' : 'No published harvest here: please enter yours.';
        return '<div class="fs-lib-field"><p><b>' + esc(L.cap(L.name(id))) + '</b></p>' +
          input('cost', id, 'All costs per ' + area + (money ? ' (' + money + ')' : ''), cost == null ? null : round(U.costOut(cost))) +
          input('price', id, 'Price per ' + unit + (money ? ' (' + money + ')' : ''), price == null ? null : Math.round(U.priceOut(price, id) * 1000) / 1000) +
          input('normal', id, 'Your usual harvest (' + U.yieldUnit(id) + ')', normal == null ? null : round(U.yieldOut(normal, id))) +
          '<p class="fs-result-limit">' + published + ' ' + harvest + '</p></div>';
      }).join('') + '</details>';
  }

  // Advanced controls sit in one collapsed "More Options" fold per box; the summary says how many of them are changed.
  function more(id, inner) {
    return '<details class="fs-more" id="' + id + '"><summary><span class="fs-more-t">More Options</span><span class="fs-more-n" aria-live="polite"></span></summary><div class="fs-more-body">' + inner + '</div></details>';
  }
  function build() {
    root.weather.innerHTML = head('Weather', 'fs-reset-weather') + '<div class="fs-panel-body">' +
      '<div class="fs-scn" id="fs-scn"></div>' +
      '<div class="fs-row" data-path="weather.scenario"><div class="fs-row-head"><label for="fs-weather-scenario">Pick a past season</label></div>' +
      '<select id="fs-weather-scenario" class="fs-select">' + scenarioOptions() + '</select></div>' +
      '<div class="fs-chips" id="fs-weather-chips" hidden></div>' +
      more('fs-more-weather',
        slider('fs-weather-temp', 'Warmer / cooler', 'weather.tempShift', -2, 4, 0.5, 'temp') +
        slider('fs-weather-rain', 'Wetter / drier', 'weather.rainChange', -50, 50, 5, 'pct') +
        slider('fs-weather-swing', 'Wet-dry swings (assumed)', 'weather.rainSwing', 0, 100, 10, 'pct') +
        slider('fs-weather-hot', 'Extra heat on hot days (assumed)', 'weather.hotDays', 0, 6, 1, 'hot')) + '</div>';

    root.crops.innerHTML = head('Crops', 'fs-reset-crops') + '<div class="fs-panel-body">' +
      '<div class="fs-row"><div class="fs-row-head"><label for="fs-crops-field">Field</label></div>' +
      '<select id="fs-crops-field" class="fs-select">' + fieldOptions() + '</select></div>' +
      '<div class="fs-row" id="fs-plan-row"><div class="fs-row-head"><label for="fs-crops-plan">Plan for next season</label></div>' +
      '<select id="fs-crops-plan" name="fs-plan" class="fs-select"></select></div>' +
      '<div id="fs-yields-slot"></div>' +
      more('fs-more-crops',
        '<div id="fs-acres-slot"></div>' +
        '<div id="fs-own-slot"></div>' +
        slider('fs-crops-plant', 'Planting date, all fields', 'crops.plantShiftDays', -21, 21, 7, 'plant') +
        '<div class="fs-row" id="fs-irrig-row" data-path="crops.irrigation" hidden><div class="fs-row-head"><label for="fs-crops-irrigation">Irrigation</label></div>' +
        '<select id="fs-crops-irrigation" class="fs-select">' + irrigHtml() + '</select></div>') + '</div>';

    root.other.innerHTML = head('Prices &amp; Costs', 'fs-reset-other') + '<div class="fs-panel-body">' +
      slider('fs-other-price', 'Crop price', 'other.priceChange', -40, 40, 5, 'pct') +
      '<div class="fs-row" data-path="other.priority" data-fmt="prio"><div class="fs-row-head"><label for="fs-other-priority">Rank options by</label></div>' +
      '<select id="fs-other-priority" class="fs-select">' + PRIOS.map(function (p) { return '<option value="' + p[0] + '">' + p[1] + '</option>'; }).join('') + '</select></div>' +
      more('fs-more-other',
        slider('fs-other-nitrogen', 'Fertilizer (nitrogen) price', 'other.nitrogenChange', -30, 80, 5, 'pct') +
        slider('fs-other-contracted', 'Already contracted', 'other.contracted', 0, 100, 5, 'plain') +
        '<div class="fs-row" data-path="other.costShare"' + (FS.moneyOk && !FS.moneyOk() ? ' hidden' : '') + '><label class="fs-check" for="fs-other-costshare">' +
        '<input type="checkbox" id="fs-other-costshare"><span>Iowa cover-crop cost-share ($30/acre, Iowa farms only)</span></label></div>' +
        '<div class="fs-row"><div class="fs-row-head"><label for="fs-other-units">Units</label></div><select id="fs-other-units" class="fs-select">' +
        '<option value="">Match the farm\'s country</option><option value="metric">Metric (hectares, tonnes per hectare)</option><option value="us">U.S. (acres, bushels)</option></select></div>') +
      '<div id="fs-lib-money" hidden></div>' + '</div>';
  }

  // Rebuild only the parts of the Crops box that depend on the selected field.
  function buildFieldParts(id) {
    var f = field(id), list = root.crops.querySelector('#fs-crops-plan');
    var current = D.initialControls.crops.plans[id];
    var ex = (D.initialControls.other && D.initialControls.other.exclude) || [], chosen = S.get().controls.crops.plans[id];   // plans the farmer will not grow are not offered (the current plan stays)
    list.innerHTML = D.planOptions[f.optionsKey || f.lastCrop].filter(function (pid) { return pid === current || pid === chosen || ex.indexOf(pid) < 0; }).map(function (pid) {
      var name = D.plans[pid].label.replace(/\s*\(current plan\)/, '');
      var no = (f.lib && FS.engine.suitability ? FS.engine.suitability(id) || [] : []).filter(function (s) { return !s.ok && FS.lib.cropsOf(pid)[0] === s.id; })[0];
      if (no) name += ' (' + no.label + ')';
      return '<option value="' + pid + '">' + esc(name) + (pid === current ? ' (current)' : '') + '</option>';
    }).join('');
    root.crops.querySelector('#fs-acres-slot').innerHTML =
      (f.lib ? '' : slider('fs-crops-acres', 'Acres to try', 'crops.trialAcres.' + id, 0, f.acres, f.acres < 10 ? 0.01 : f.acres < 40 ? 1 : 5, 'acres'));
    root.crops.querySelector('#fs-own-slot').innerHTML = ownCrops(f);
    if (FS.own) FS.own.render(root.crops.querySelector('#fs-yields-slot'), id, function () { A.runSimulation('own', 'Your own yields'); });
    shownField = id;
  }

  // a year that already has a named scenario is listed once, under its name
  function namedFor(y) { return (D.weatherScenarios || []).filter(function (q) { return q.year === Number(y); })[0] || null; }
  function sync() {
    var sel = S.get().selectedField;
    if (sel !== shownField) buildFieldParts(sel);
    var c = S.get().controls;
    root.crops.querySelector('#fs-crops-field').value = sel;
    var planPath = 'crops.plans.' + sel;
    root.crops.querySelector('#fs-crops-plan').value = c.crops.plans[sel];
    root.crops.querySelector('#fs-plan-row').classList.toggle('is-changed', pathGet(c, planPath) !== baseline(planPath));

    Object.keys(root).forEach(function (k) {
      root[k].querySelectorAll('.fs-row[data-path]').forEach(function (row) {
        var path = row.getAttribute('data-path'), v = pathGet(c, path);
        if (v == null && dflt(path) !== undefined) v = dflt(path);
        if (path === 'weather.scenario' && /^y\d{4}$/.test(String(v)) && namedFor(String(v).slice(1))) v = namedFor(String(v).slice(1)).id;
        var input = row.querySelector('input, select');
        if (input.type === 'checkbox') input.checked = !!v;
        else if (input.value !== String(v)) input.value = v;
        var out = row.querySelector('output');
        if (out) out.textContent = FMT[row.getAttribute('data-fmt')](Number(v));
        row.classList.toggle('is-changed', v !== (baseline(path) == null ? dflt(path) : baseline(path)));
      });
    });
    drawChips(c);
    countChanged();
    drawMoney();
    var un = root.other.querySelector('#fs-other-units'); if (un && FS.units) un.value = FS.units.choice || '';
    var ir = root.crops.querySelector('#fs-irrig-row'), irv = pathGet(c, 'crops.irrigation');
    if (ir) ir.hidden = !(FS.farmSetup.canIrrigate || (irv && irv !== 'none') || allLib());
  }
  // "2 changed" on a closed More Options fold, so a hidden setting never goes unnoticed
  function countChanged() {
    ['weather', 'crops', 'other'].forEach(function (k) {
      var d = root[k] && root[k].querySelector('.fs-more'); if (!d) return;
      var n = d.querySelectorAll('.fs-row.is-changed').length, out = d.querySelector('.fs-more-n');
      out.textContent = n ? ' · ' + n + ' changed' : '';
      d.classList.toggle('has-changes', n > 0);
    });
    // the bar's button says how many settings in its panel are changed, so a closed panel never hides a change
    ['weather', 'crops', 'other'].forEach(function (k) {
      var b = root[k] && root[k].querySelector('.fs-ctl-n'); if (!b) return;
      var n = root[k].querySelectorAll('.fs-row.is-changed').length;
      b.hidden = !n; b.innerHTML = n ? '· ' + n + '<span class="fs-sr"> changed</span>' : '';
    });
  }
  function drawChips(c) {
    var box = root.weather.querySelector('#fs-weather-chips'), list = events(c);
    box.hidden = !list.length;
    box.innerHTML = list.map(function (e, i) {
      var t = FS.eventPhrase(e);
      return '<button type="button" class="fs-chip" data-i="' + i + '" aria-label="Remove ' + esc(t) + '"><span>' + esc(t) + '</span><span aria-hidden="true">×</span></button>';
    }).join('');
  }

  function resetPaths(paths) {
    paths.forEach(function (p) {
      if (p === 'crops.irrigation' && pathGet(S.get().controls, p) == null) return;
      if (p === 'weather.events') { if (events(S.get().controls).length) A.setControl(p, [], 'ui'); return; }
      var b = baseline(p); if (b == null) b = dflt(p); A.setControl(p, b, 'ui');
    });
  }

  function wire() {
    function onRange(e) {
      var t = e.target, row = t.closest && t.closest('.fs-row[data-path]');
      if (t.type === 'range' && row) A.setControl(row.getAttribute('data-path'), Number(t.value), 'ui');
    }
    root.weather.addEventListener('input', onRange);
    root.other.addEventListener('input', onRange);
    root.crops.addEventListener('input', onRange);
    root.weather.querySelector('#fs-weather-chips').addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('.fs-chip'); if (!b) return;
      var i = Number(b.getAttribute('data-i')), list = events(S.get().controls).slice();
      list.splice(i, 1); A.setControl('weather.events', list, 'ui');
    });
    root.weather.querySelector('#fs-weather-scenario').addEventListener('change', function (e) { A.setControl('weather.scenario', e.target.value, 'ui'); });
    root.other.querySelector('#fs-other-priority').addEventListener('change', function (e) {
      A.setControl('other.priority', e.target.value, 'ui'); A.runSimulation('priority', 'Ranked by ' + e.target.options[e.target.selectedIndex].text.toLowerCase());
    });
    root.other.querySelector('#fs-other-costshare').addEventListener('change', function (e) { A.setControl('other.costShare', e.target.checked, 'ui'); });
    root.crops.querySelector('#fs-crops-field').addEventListener('change', function (e) { A.selectField(e.target.value, 'ui'); });
    root.crops.addEventListener('change', function (e) {
      if (e.target.name === 'fs-plan') A.setControl('crops.plans.' + S.get().selectedField, e.target.value, 'ui');
      if (e.target.id === 'fs-crops-irrigation') A.setControl('crops.irrigation', e.target.value, 'ui');
      var own = { 'fs-own-last': 'lastCrop', 'fs-own-crop1': 'crop1', 'fs-own-crop2': 'crop2' }[e.target.id];
      if (own && FS.farmSetup.setFieldCrops) { var ch = {}; ch[own] = e.target.value; FS.farmSetup.setFieldCrops(S.get().selectedField, ch); }
    });
    root.other.addEventListener('change', function (e) {
      if (e.target.id === 'fs-other-units' && FS.units) { FS.units.set(e.target.value); if (FS.farmSetup.refresh) FS.farmSetup.refresh(); return; }
      var kind = e.target.getAttribute && e.target.getAttribute('data-kind'); if (!kind) return;
      var id = e.target.getAttribute('data-crop'), v = e.target.value === '' ? null : Number(e.target.value);
      if (v != null && kind === 'cost') v = FS.units.costIn(v);
      if (v != null && kind === 'price') v = FS.units.priceIn(v, id);
      if (v != null && kind === 'normal') v = FS.units.yieldIn(v, id);
      FS.lib.setInput(kind, id, v);
      A.runSimulation('ui');
    });
    root.weather.querySelector('#fs-reset-weather').addEventListener('click', function () {
      resetPaths(['weather.scenario', 'weather.tempShift', 'weather.rainChange', 'weather.rainSwing', 'weather.hotDays', 'weather.events']);
    });
    root.other.querySelector('#fs-reset-other').addEventListener('click', function () {
      resetPaths(['other.priceChange', 'other.nitrogenChange', 'other.contracted', 'other.costShare', 'other.priority']);
    });
    root.crops.querySelector('#fs-reset-crops').addEventListener('click', function () {
      resetPaths(D.farm.fields.reduce(function (a, f) { return a.concat(['crops.plans.' + f.id, 'crops.trialAcres.' + f.id]); }, ['crops.plantShiftDays', 'crops.irrigation']));
    });
    S.on('controls:change', sync);
    S.on('field:select', sync);
  }

  FS.controls = {
    // After a new farm is set up: new field names and acres, the plan list for each field, the season list.
    rebuild: function () {
      if (!root.crops) return;
      root.weather.querySelector('#fs-weather-scenario').innerHTML = scenarioOptions();
      root.crops.querySelector('#fs-crops-field').innerHTML = fieldOptions();
      root.crops.querySelector('#fs-crops-irrigation').innerHTML = irrigHtml();
      var cs = root.other.querySelector('#fs-other-costshare'); if (cs) cs.closest('.fs-row').hidden = !!(FS.moneyOk && !FS.moneyOk());
      shownField = null; sync();
    },
    mount: function (els) {
      root = els;
      build();
      // Reset lives inside each open box (top right), so the title bar only holds the title and the open/close arrow.
      [['weather', 'Weather'], ['crops', 'Crops'], ['other', 'Prices and Costs']].forEach(function (p) {
        root[p[0]].querySelector('.fs-panel-body').insertAdjacentHTML('afterbegin',
          '<div class="fs-body-tools"><button type="button" class="fs-linkbtn fs-reset" id="fs-reset-' + p[0] + '" aria-label="Reset ' + p[1] + '">Reset</button></div>');
      });
      try { if (FS.scenarios) FS.scenarios.mount(root.weather.querySelector('#fs-scn')); } catch (e) { console.error('[Field Shift] scenarios failed:', e); }
      wire(); wireToggles(); sync();
    }
  };
})();
