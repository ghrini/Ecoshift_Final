/* Your Own Yields: the farmer's past harvests for a field (up to 10), kept only in this browser, set beside the model's figure for the same
   season ("We Said, You Got"). Harvests are stored in t/ha so a change of units never changes them. Nothing here is ever sent to a server.
   The farmer can choose to use the average of 3 or more years of one crop as that field's normal yield (never automatic). */
(function () {
  'use strict';
  var FS = window.FS = window.FS || {};
  var KEY = 'fieldshift.yields.v1', MAX = 10, NEED = 3, WITHIN = 0.15;
  var O = FS.own = { KEY: KEY, MAX: MAX, NEED: NEED, version: 0 };

  function blank() { return { v: 1, farms: {} }; }
  var data = blank();
  O.load = function () {
    try {
      var j = JSON.parse(localStorage.getItem(KEY) || 'null');
      data = j && j.v === 1 && j.farms && typeof j.farms === 'object' ? j : blank();
    } catch (e) { data = blank(); }
    O.version++;
  };
  function save() { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* storage blocked: kept until the page is closed */ } }
  function changed() {
    O.version++; save();
    if (FS.engine && FS.engine.forget) FS.engine.forget();
  }

  // harvests belong to one farm: its spot, or the example farm. Another farm's fields never pick them up.
  function farmKey() {
    var s = FS.farmSetup && FS.farmSetup.setup, g = s && s.geo;
    if (!s || s.example) return 'example';
    if (g && g.cond && g.cond.center) return g.cond.center[1].toFixed(3) + ',' + g.cond.center[0].toFixed(3);
    if (s.point) return s.point.lat.toFixed(3) + ',' + s.point.lon.toFixed(3);
    return String(s.site || 'farm');
  }
  function record(fieldId, make) {
    var k = farmKey(), farm = data.farms[k];
    if (!farm) { if (!make) return null; farm = data.farms[k] = {}; }
    var r = farm[fieldId];
    if (!r && make) r = farm[fieldId] = { entries: [], use: {} };
    return r || null;
  }
  O.list = function (fieldId) {
    var r = record(fieldId);
    return r && Array.isArray(r.entries) ? r.entries.filter(function (e) { return e && isFinite(e.year) && e.t > 0 && typeof e.crop === 'string'; }).slice().sort(function (a, b) { return a.year - b.year; }) : [];
  };
  // one harvest per crop and year; a second entry for the same season replaces the first
  O.add = function (fieldId, entry) {
    var year = Math.round(Number(entry.year)), t = Number(entry.t), crop = String(entry.crop || '');
    if (!crop || !(t > 0) || !(year >= 1900 && year <= 2100)) return { ok: false, error: 'Enter a year and a harvest above zero.' };
    var rest = O.list(fieldId).filter(function (e) { return !(e.year === year && e.crop === crop); });
    if (rest.length >= MAX) return { ok: false, error: 'Up to ' + MAX + ' harvests per field. Remove one first.' };
    record(fieldId, true).entries = rest.concat([{ year: year, crop: crop, t: t }]);
    changed();
    return { ok: true };
  };
  O.remove = function (fieldId, year, crop) {
    var r = record(fieldId); if (!r) return;
    r.entries = O.list(fieldId).filter(function (e) { return !(e.year === year && e.crop === crop); });
    if (r.use && O.average(fieldId, crop).n < NEED) delete r.use[crop];
    changed();
  };
  O.average = function (fieldId, crop) {
    var a = O.list(fieldId).filter(function (e) { return e.crop === crop; });
    return { n: a.length, t: a.length ? a.reduce(function (s, e) { return s + e.t; }, 0) / a.length : null };
  };
  O.used = function (fieldId, crop) { var r = record(fieldId); return !!(r && r.use && r.use[crop] && O.average(fieldId, crop).n >= NEED); };
  O.setUse = function (fieldId, crop, on) {
    if (on && O.average(fieldId, crop).n < NEED) return;
    var r = record(fieldId, true); r.use = r.use || {};
    if (on) r.use[crop] = true; else delete r.use[crop];
    changed();
  };
  O.anyUsed = function () {
    var farm = data.farms[farmKey()] || {};
    return Object.keys(farm).some(function (id) { return Object.keys(farm[id].use || {}).some(function (c) { return O.used(id, c); }); });
  };
  // the field's normal harvest where the farmer chose their average: t/ha, and bu/acre for the Iowa corn and soybean model
  O.normalOf = function (fieldId, crop) { return O.used(fieldId, crop) ? O.average(fieldId, crop).t : null; };
  O.normalBu = function (fieldId, crop) {
    var t = O.normalOf(fieldId, crop), U = FS.units;
    return t && U && U.BUSHEL_KG[crop] ? t * 1000 / U.BUSHEL_KG[crop] / U.AC_PER_HA : null;
  };

  // the published or budget normal harvest in t/ha, never the farmer's own average (so the check below stays independent)
  function modelNormal(field, crop) {
    if (field.lib) { var n = FS.lib.normalYield(crop); return n ? n.t : null; }
    var bu = FS.data.economics.normalYield[crop], U = FS.units;
    return bu && U.BUSHEL_KG[crop] ? bu * U.BUSHEL_KG[crop] / 1000 * U.AC_PER_HA : null;
  }
  function fieldById(id) { return FS.data.farm.fields.filter(function (f) { return f.id === id; })[0]; }
  // "We Said, You Got": every harvest entered, the model's figure for that season, and one line summing it up
  O.check = function (fieldId) {
    var f = fieldById(fieldId), rows = [], n = 0, ok = 0;
    if (!f) return { rows: rows, n: 0, within: 0, summary: '' };
    O.list(fieldId).forEach(function (e) {
      var pct = null, normal = null;
      try { pct = FS.engine.yearPct(fieldId, e.crop, e.year); normal = modelNormal(f, e.crop); } catch (err) { console.error(err); }
      var said = pct != null && normal ? normal * pct / 100 : null, within = said == null ? null : Math.abs(said - e.t) <= WITHIN * e.t + 1e-9;
      if (said != null) { n++; if (within) ok++; }
      rows.push({ year: e.year, crop: e.crop, yours: e.t, said: said, pct: pct, within: within });
    });
    var summary = !rows.length ? '' : !n ? 'We have no figure to set beside these years.'
      : n === 1 ? 'For the 1 year we could compare, the model was ' + (ok ? '' : 'not ') + 'within 15%.'
        : 'In your ' + n + ' years, the model was within 15% in ' + ok + '.';
    return { rows: rows, n: n, within: ok, summary: summary };
  };

  // ---------------------------------------------------------------- the fold in the Crops panel
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function cropName(f, id) { var n = f.lib ? FS.lib.name(id) : id === 'soybean' ? 'soybeans' : id; return n.charAt(0).toUpperCase() + n.slice(1); }
  // crops the model can set a figure beside on this field, the ones it grows first
  function cropIds(f) {
    if (!f.lib) return f.lastCrop === 'soybean' ? ['corn', 'soybean'] : ['soybean', 'corn'];
    var mine = FS.lib.cropsOf(FS.data.initialControls.crops.plans[f.id]);
    return mine.concat(FS.lib.ORDER.filter(function (c) { return mine.indexOf(c) < 0; }));
  }
  function seasonYears() { return (FS.data.climate && FS.data.climate.meta && FS.data.climate.meta.years) || []; }
  function season(y) { return FS.calendar ? FS.calendar.seasonName(y) : String(y); }
  // numbers the farmer typed (and figures made from them) are marked so the translator never sends them away
  function priv(t) { return '<span translate="no">' + esc(t) + '</span>'; }
  function panel(f) {
    var U = FS.units, crops = cropIds(f), c = O.check(f.id), years = seasonYears().slice().reverse();
    var h = '<p class="fs-result-limit">Type past harvests from ' + esc(f.name) + ', up to ' + MAX + '. They stay in this browser and are not sent anywhere.</p>' +
      '<form class="fs-own-form" novalidate>' +
      '<label>Year<select class="fs-select" name="year" translate="no">' + years.map(function (y) { return '<option value="' + y + '">' + season(y) + '</option>'; }).join('') + '</select></label>' +
      '<label>Crop<select class="fs-select" name="crop">' + crops.map(function (id) { return '<option value="' + id + '">' + esc(cropName(f, id)) + '</option>'; }).join('') + '</select></label>' +
      '<label><span>Harvest (<span class="fs-own-unit">' + U.yieldUnit(crops[0]) + '</span>)</span><input type="number" name="amount" min="0" step="any" inputmode="decimal"></label>' +
      '<button type="submit" class="fs-quiet-button">Add Harvest</button></form><p class="fs-own-msg" role="status"></p>';
    if (!c.rows.length) return h;
    h += '<h4 class="fs-own-title">We Said, You Got</h4><table class="fs-own-table"><thead><tr><th scope="col">Year And Crop</th><th scope="col">We Said</th><th scope="col">You Got</th><th scope="col"><span class="fs-sr">Remove</span></th></tr></thead><tbody>' +
      c.rows.map(function (r) {
        var said = r.said != null ? priv(U.yield(r.said, r.crop)) : r.pct != null ? priv(Math.round(r.pct) + '%') + ' of normal' : 'no figure';
        return '<tr><th scope="row">' + priv(season(r.year)) + ' ' + esc(cropName(f, r.crop)) + '</th><td>' + said + '</td><td>' + priv(U.yield(r.yours, r.crop)) + '</td>' +
          '<td><button type="button" class="fs-linkbtn" data-own-remove="' + r.year + '|' + r.crop + '" aria-label="Remove ' + season(r.year) + ' ' + esc(cropName(f, r.crop)) + '">Remove</button></td></tr>';
      }).join('') + '</tbody></table><p class="fs-own-summary">' + esc(c.summary) + '</p>' +
      '<p class="fs-result-limit">We use today\'s normal harvest for every year, so older years may read high.</p>';
    var offers = crops.map(function (id) {
      var a = O.average(f.id, id);
      if (a.n < NEED) return '';
      var words = cropName(f, id).toLowerCase() + ', ' + a.n + ' years, ';
      return O.used(f.id, id)
        ? '<p>Using your average as this field\'s normal yield (' + esc(words) + priv(U.yield(a.t, id)) + '). <button type="button" class="fs-linkbtn" data-own-use="' + id + '|0">Stop Using It</button></p>'
        : '<p><button type="button" class="fs-quiet-button" data-own-use="' + id + '|1">Use my average as this field\'s normal yield</button> <small>(' + esc(words) + priv(U.yield(a.t, id)) + ')</small></p>';
    }).join('');
    return h + (offers || '<p class="fs-result-limit">With ' + NEED + ' years of one crop you can use your average as this field\'s normal yield.</p>');
  }

  // draws the fold for one field into `slot`; `after` runs when a change means the results must be worked out again
  O.render = function (slot, fieldId, after) {
    var f = fieldById(fieldId);
    if (!slot) return;
    if (!f || f.otherCrop) { slot.innerHTML = ''; return; }
    var old = slot.querySelector('details'), open = !!(old && old.open);
    slot.innerHTML = '<details class="fs-fold fs-own"' + (open ? ' open' : '') + '><summary>Your Own Yields</summary><div class="fs-own-body"></div></details>';
    var fold = slot.querySelector('details'), body = slot.querySelector('.fs-own-body');
    function draw(message) {
      body.innerHTML = panel(f);
      var form = body.querySelector('form');
      form.elements.crop.addEventListener('change', function () { body.querySelector('.fs-own-unit').textContent = FS.units.yieldUnit(form.elements.crop.value); });
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var crop = form.elements.crop.value, v = Number(form.elements.amount.value), used = O.used(f.id, crop);
        var r = O.add(f.id, { year: Number(form.elements.year.value), crop: crop, t: v > 0 ? FS.units.yieldIn(v, crop) : 0 });
        draw(r.ok ? '' : r.error);
        if (r.ok && used && after) after();
      });
      body.querySelector('.fs-own-msg').textContent = message || '';
    }
    body.addEventListener('click', function (e) {
      var rm = e.target.closest && e.target.closest('[data-own-remove]'), use = e.target.closest && e.target.closest('[data-own-use]');
      if (rm) { var p = rm.getAttribute('data-own-remove').split('|'), was = O.used(f.id, p[1]); O.remove(f.id, Number(p[0]), p[1]); draw(); if (was && after) after(); }
      if (use) { var q = use.getAttribute('data-own-use').split('|'); O.setUse(f.id, q[0], q[1] === '1'); draw(); if (after) after(); }
    });
    // the model's figures are worked out only when the fold is opened
    if (open) draw(); else fold.addEventListener('toggle', function () { if (fold.open && !body.firstChild) draw(); });
  };
  O.load();
})();
