/* Boot: header behaviour, mount every module (each guarded), first run, opening recommendations. */
(function () {
  'use strict';
  var FS = window.FS; FS.farmSetup = FS.farmSetup || {};
  function $(id) { return document.getElementById(id); }
  function guard(name, fn) { try { fn(); } catch (e) { console.error('[Field Shift] ' + name + ' failed:', e); } }

  function wireHeader() {
    var dirty = $('fs-dirty');
    $('fs-run').addEventListener('click', function () { FS.actions.runSimulation('ui'); });
    function refresh() { var d = !FS.store.get().dirty; dirty.hidden = d; $('fs-dirty-sr').hidden = d; $('fs-run').title = d ? '' : 'Changes not run yet'; }
    FS.store.on('controls:change', refresh); FS.store.on('sim:done', refresh); refresh();
  }

  function wireTools() {
    var toggle = $('fs-settings-toggle'), settings = $('fs-settings'), menu = $('fs-more-menu');
    var tabs = Array.from(document.querySelectorAll('.fs-side-tabs [role="tab"]'));
    function showTab(selected) {
      tabs.forEach(function (tab) {
        var active = tab === selected;
        tab.setAttribute('aria-selected', String(active));
        tab.tabIndex = active ? 0 : -1;
        $(tab.getAttribute('aria-controls')).hidden = !active;
      });
    }
    tabs.forEach(function (tab, i) {
      tab.addEventListener('click', function () { showTab(tab); });
      tab.addEventListener('keydown', function (e) {
        var moves = { ArrowLeft: (i + tabs.length - 1) % tabs.length, ArrowRight: (i + 1) % tabs.length, Home: 0, End: tabs.length - 1 };
        if (!Object.hasOwn(moves, e.key)) return;
        e.preventDefault();
        var next = tabs[moves[e.key]];
        showTab(next);
        next.focus();
      });
    });
    function showSettings(open) {
      settings.hidden = !open;
      toggle.setAttribute('aria-expanded', String(open));
      if (open) menu.open = false;
    }
    toggle.addEventListener('click', function () {
      showSettings(settings.hidden);
      if (!settings.hidden) {
        var section = settings.querySelector('.fs-ctl-toggle[aria-expanded="true"]') || settings.querySelector('.fs-ctl-toggle');
        section.focus({ preventScroll: true });
      }
    });
    document.addEventListener('click', function (e) {
      if (menu.open && !menu.contains(e.target)) menu.open = false;
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (menu.open && menu.contains(document.activeElement)) {
        menu.open = false;
        menu.querySelector('summary').focus();
      } else if (!settings.hidden && (settings.contains(document.activeElement) || document.activeElement === toggle)) {
        showSettings(false);
        toggle.focus();
      }
    });
  }

  // Only one panel can fill the viewport at a time.
  var panelOf = { 'Simulation': 'fs-view-panel', 'Results and Chat': 'fs-right' };
  function setExpanded(title) {
    Object.keys(panelOf).forEach(function (t) {
      var p = $(panelOf[t]); if (!p) return;
      var on = t === title; p.classList.toggle('fs-expanded', on);
      var b = p.querySelector('.fs-expand');
      if (b) {
        b.textContent = on ? 'Collapse' : 'Expand';
        b.setAttribute('aria-label', b.textContent + ' ' + t);
      }
    });
    window.dispatchEvent(new Event('resize'));
  }
  function wireExpand() {
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-expand]'); if (!b) return;
      var t = b.getAttribute('data-expand'), p = $(panelOf[t]);
      var expanding = !p.classList.contains('fs-expanded');
      $('fs-more-menu').open = false;
      setExpanded(expanding ? t : null);
      var next = expanding ? p.querySelector('.fs-expand') : $('fs-more-menu').querySelector('summary');
      next.focus();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      var open = Object.keys(panelOf).filter(function (t) { return $(panelOf[t]).classList.contains('fs-expanded'); })[0];
      if (open) {
        setExpanded(null);
        $('fs-more-menu').querySelector('summary').focus();
      }
    });
  }

  // ---------------------------------------------------------------- farm setup state (API_V4 section 5)
  var SETUP_KEY = 'fieldshift.farm.v1', mounted = false, fromEco = false, backDemo = false, hashP = {};
  var fromCounty = null;   // set when opened from one of the 14 example farms (?county=<id>)
  var POS = [['north', 'North'], ['creek', 'Creek'], ['west', 'West'], ['south', 'South']];
  var IRRIGS = ['none', 'july', 'july-aug', 'jun-aug'];
  var DEFAULT_FIELDS = null;   // the example farm's fields, taken before anything changes them
  var BASE_CONTRACTED = 30;    // the simulator's own "already contracted", before any answer changes it
  function Q() { return FS.questionnaire; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function STORY() { return { id: 'story-ia', name: (FS.data.farm && FS.data.farm.place) || 'Story County, Iowa', short: 'Story Co., IA', validated: true }; }
  function sites() { return Array.isArray(FS.data.sites) && FS.data.sites.length ? FS.data.sites : [STORY()]; }
  function siteById(id) { var l = sites().filter(function (x) { return x.id === id; })[0]; return l || (id === 'story-ia' ? STORY() : null); }
  function siteShort(x) { return x.short || x.name; }
  function exampleSetup() { return Q().example(); }
  function loadSetup() {
    try {
      var raw = localStorage.getItem(SETUP_KEY); if (!raw) return null;
      return Q().normalize(JSON.parse(raw));
    } catch (e) { return null; }
  }
  function saveSetup(setup) { try { localStorage.setItem(SETUP_KEY, JSON.stringify(setup.example ? { example: true, fieldCount: setup.fieldCount } : setup)); } catch (e) { /* storage may be blocked: the questionnaire just shows again next time */ } }

  function localOf() { var l = FS.engine && FS.engine.site ? FS.engine.site().local : null; return l && !FS.farmSetup.example ? l : null; }
  function shortLabel(s) { s = String(s || 'your location'); return s.split(',').slice(0, 2).join(',').slice(0, 48); }

  // ---------------------------------------------------------------- fitting the county's data to the farm's own point (/api/localfit)
  // The fit belongs to the point, the data county and the land answers; any change to those asks again.
  function fitKey(s) {
    var p = s && s.point; if (!p) return '';
    return JSON.stringify([Math.round(p.lat * 1e4) / 1e4, Math.round(p.lon * 1e4) / 1e4, s.site, s.drainage, s.tile, s.slope, s.soilTest, s.limits, s.limitsNote, s.practices]);
  }
  function fitOf(s) { return s && !s.example && s.point && s.fit && s.fit.local && s.fit.key === fitKey(s) ? s.fit.local : null; }
  // imported field outlines (fieldimport.js): the conditions measured at those fields replace the county fit
  function geoOf(s) { var g = s && !s.example && s.geo; return g && Array.isArray(g.fields) && g.fields.length && g.cond && g.cond.climate ? g : null; }
  function geoLocal(g) {
    var c = g.cond, soils = {};
    Object.keys(c.fields || {}).forEach(function (id) { var x = c.fields[id]; if (x && x.soil && x.soil.awcMmPerM) soils[id] = x.soil; });
    return { label: (c.county ? 'your fields in ' + c.county : 'your fields'), lat: c.center ? c.center[1] : null, lon: c.center ? c.center[0] : null, km: 0,
      soils: soils, normalYield: c.normalYield || null };
  }
  function apiBase() { return /^https?:$/.test(location.protocol) ? location.origin : null; }

  // ---------------------------------------------------------------- where the farm is, and whose data it gets
  function norm(s) { return String(s || '').toLowerCase().replace(/\s+county$/, '').replace(/[^a-z]/g, ''); }
  function kmBetween(a, b, c, d) { var R = Math.PI / 180; return 6371 * 2 * Math.asin(Math.sqrt(Math.pow(Math.sin((c - a) * R / 2), 2) + Math.cos(a * R) * Math.cos(c * R) * Math.pow(Math.sin((d - b) * R / 2), 2))); }
  function isUSPoint(p) { return p.cc ? p.cc === 'US' : FS.calendar.isUS(p.lat, p.lon); }
  // the built-in county the farm's point is in (its data ships with the page), or null
  function builtinFor(point) {
    if (!point || !isUSPoint(point)) return null;
    var list = sites(), i, s, parts;
    for (i = 0; i < list.length; i++) {
      s = list[i]; if (s.lat == null) continue;
      parts = String(s.name).split(',');
      var km = kmBetween(point.lat, point.lon, s.lat, s.lon);
      if (point.county) { if (norm(point.county) === norm(parts[0]) && km < 80) return s; }
      else if (km < 15) return s;
    }
    return null;
  }
  FS.farmSetup.builtinFor = builtinFor;
  // the data fetched for this point (/api/fieldconditions with a point), if it still belongs to it
  function placeKey(s) { var p = s && s.point; return p ? p.lat.toFixed(4) + ',' + p.lon.toFixed(4) : ''; }
  function placeOf(s) { var P = s && !s.example && s.place; return P && P.climate && P.key === placeKey(s) ? P : null; }
  function usFarm(s) {
    if (!s || s.example) return true;
    var g = geoOf(s), P = placeOf(s), c = s.point;
    if (g) return g.cond.county ? true : g.cond.us === false ? false : g.cond.center ? FS.calendar.isUS(g.cond.center[1], g.cond.center[0]) : true;
    if (P && (P.us === true || P.us === false)) return P.us;
    return c ? isUSPoint(c) : true;
  }
  function stateOf(s, us) {
    var g = geoOf(s), P = placeOf(s), st = (g && g.cond.state) || (P && P.state) || (s.point && s.point.state) || '';
    return !us ? 'XX' : /^(IA|Iowa)$/i.test(st) ? 'IA' : st ? 'US' : null;
  }
  // ---------------------------------------------------------------- the crop library: which farms need it, and its files for their spot
  var CROPS_KEY = {}, cropsAsked = {}, cropsBusy = '';
  FS.cropCache = CROPS_KEY;
  function cropPoint(s) {
    var g = geoOf(s);
    if (g && g.cond.center) return { lat: g.cond.center[1], lon: g.cond.center[0] };
    if (s && !s.example && s.point) return { lat: s.point.lat, lon: s.point.lon, cc: s.point.cc };
    var at = siteLat((s && siteById(s.site)) || STORY());
    return { lat: at.lat, lon: at.lon, cc: 'US' };
  }
  function cropKey(p) { return p.lat.toFixed(2) + ',' + p.lon.toFixed(2); }
  function plainCrop(c) { return !c || c === 'corn' || c === 'maize' || c === 'soybean'; }
  // a crop other than corn or soybeans anywhere on the farm, or a corn and soybean farm growing two crops in a year
  function otherCrops(s) {
    var g = geoOf(s);
    if (g && g.fields.some(function (f) { var c = f.otherCrop || f.lastCrop; return c && FS.lib.fromWord(c) && !plainCrop(FS.lib.fromWord(c)); })) return true;
    return !!(s && !s.example && s.fields.some(function (f) { return !plainCrop(f.lastCrop) || !plainCrop(f.crop1) || !plainCrop(f.crop2) || !!f.crop2; }));
  }
  function needLib(s, us) { return !!FS.lib && (!us || otherCrops(s)); }
  function cropsFor(s) {
    var key = cropKey(cropPoint(s));
    if (CROPS_KEY[key]) return CROPS_KEY[key];
    return s && s.cropdata && s.cropdata.key === key ? s.cropdata.data : null;
  }
  // read once per visit for each spot; the farm is set up again if the answer is new
  function fetchCrops(setup) {
    if (!setup || !needLib(setup, usFarm(setup))) return;
    var p = cropPoint(setup), key = cropKey(p);
    if (cropsBusy === key || cropsAsked[key]) return;
    if (!apiBase()) { if (otherCrops(setup)) say('The crop calendar and yield files are read through the EcoShift server, so without it planting dates are a rule of thumb and there are no local yields or prices.'); cropsAsked[key] = true; return; }
    cropsBusy = key;
    fetch(apiBase() + '/api/cropdata?lat=' + p.lat.toFixed(4) + '&lon=' + p.lon.toFixed(4) + (p.cc ? '&cc=' + encodeURIComponent(p.cc) : ''))
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        cropsBusy = ''; cropsAsked[key] = true;
        var cur = FS.farmSetup.setup;
        if (!x.ok || !x.j || !x.j.crops) throw new Error((x.j && x.j.error) || 'the server did not answer');
        var had = cur ? cropsFor(cur) : null;
        CROPS_KEY[key] = x.j;
        if (!cur || cropKey(cropPoint(cur)) !== key) return;
        if (!cur.example) { cur.cropdata = { key: key, data: x.j }; saveSetup(cur); }
        if (had && JSON.stringify(had) === JSON.stringify(x.j)) return;
        var r = applySetup(cur);
        if (!r.ok) throw new Error(r.error || 'the crop data could not be set up');
        if ((x.j.warnings || []).length) say(x.j.warnings.join(' '));
      })
      .catch(function (e) {
        cropsBusy = ''; cropsAsked[key] = true;
        say('The crop calendar and yield files could not be read (' + String(e && e.message || e).replace(/\.$/, '') + '). Planting dates are a rule of thumb for now.');
      });
  }
  // the planting month the farmer chose (null: worked out from the farm's place and rain)
  function plantOf(s) { return s && s.plantMonth ? { month: s.plantMonth, day: 15, basis: 'farmer' } : null; }
  var waiting = '', failed = null;   // the point being fetched, and the last failure: { key, why }
  // What the farmer must be told about whose data the numbers come from. null when they come from the farm itself or from its own county.
  FS.dataNotice = function () {
    var s = FS.farmSetup.setup;
    if (!s || s.example || !s.point || geoOf(s) || placeOf(s) || builtinFor(s.point)) return null;
    var site = FS.farmSetup.site || STORY(), km = Math.round(kmBetween(s.point.lat, s.point.lon, siteLat(site).lat, siteLat(site).lon));
    var far = km > 100 ? ', about ' + km.toLocaleString('en-US') + ' km away' : '';
    if (waiting === placeKey(s)) return { busy: true, text: 'Getting weather and soil for your farm. Until they arrive, these results use ' + site.name + '\'s weather and soils' + far + '.' };
    var why = failed && failed.key === placeKey(s) ? failed.why : apiBase() ? 'they have not been fetched yet' : 'this page was opened without the EcoShift server';
    return { text: 'These results use ' + site.name + '\'s weather and soils' + far + ', not your farm\'s, because we could not get your farm\'s own data (' + String(why).replace(/\.$/, '') + '). Treat them as an example only.' };
  };
  function siteLat(site) { var x = sites().filter(function (q) { return q.id === site.id; })[0] || site; return { lat: x.lat != null ? x.lat : 42.03, lon: x.lon != null ? x.lon : -93.47 }; }
  function notice() { guard('data note', function () { if (FS.analysis && FS.analysis.notice) FS.analysis.notice(); }); }

  // ---------------------------------------------------------------- the farm's own data: its point, or (in a built-in county) the county fitted to it
  var fitting = '';
  function answersOf(s) { return { drainage: s.drainage, tile: s.tile, slope: s.slope, soilTest: s.soilTest, limits: s.limits, limitsNote: s.limitsNote, practices: s.practices }; }
  function say(text) { guard('data message', function () { FS.actions.addChat({ role: 'assistant', text: text }); }); }
  function post(path, body) {
    return fetch(apiBase() + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }, function () { return { ok: false, j: {} }; }); });
  }
  function fetchPlace(setup) {
    var key = placeKey(setup), p = setup.point;
    var asked = JSON.stringify(answersOf(setup)), have = placeOf(setup);
    if (waiting === key || (have && have.asked === asked)) return;   // fetched already, for these land answers
    if (!apiBase()) { notice(); say(FS.dataNotice().text + ' To use your own, open EcoShift through its server (run npm start and open http://localhost:8787).'); return; }
    waiting = key; failed = null; notice();
    post('/api/fieldconditions', { point: { lat: p.lat, lon: p.lon }, label: p.label || '', answers: answersOf(setup) })
      .then(function (x) {
        var cur = FS.farmSetup.setup;
        if (waiting === key) waiting = '';
        if (!cur || cur.example || placeKey(cur) !== key) return;   // the farm changed while we waited
        var j = x.j || {};
        if (!x.ok || !j.climate) throw new Error(j.error || 'the server did not answer');
        cur.place = { key: key, asked: asked, climate: j.climate, soils: j.soils || null, normalYield: j.normalYield || null, ai: j.ai || null, us: j.us, state: j.state || '', county: j.county || '',
          sources: j.sources || [], gaps: j.gaps || [], at: new Date().toISOString().slice(0, 10) };
        saveSetup(cur);
        var r = applySetup(cur);
        if (!r.ok) throw new Error(r.error || 'the data could not be set up');
        notice();
        say('Your farm near ' + shortLabel(p.label) + ' now runs on its own data. ' + (j.sources || []).join(' ') + (j.ai && j.ai.notes && j.ai.notes.length ? ' From your answers (Gemini): ' + j.ai.notes.join(' ') : '') + (j.gaps && j.gaps.length ? ' Gaps: ' + j.gaps.join(' ') : '') + ' This farm has not been checked against its own harvests.');
      })
      .catch(function (e) {
        if (waiting === key) waiting = '';
        var cur = FS.farmSetup.setup; if (!cur || placeKey(cur) !== key) return;
        var why = e && e.message;
        failed = { key: key, why: /fetch|network/i.test(why || '') ? 'the EcoShift server could not be reached' : why || 'the server did not answer' };
        notice(); if (FS.dataNotice()) say(FS.dataNotice().text + ' It will try again the next time you open the page.');
      });
  }
  function maybeFit(setup) {
    if (!setup || setup.example || !setup.point || geoOf(setup)) { notice(); return; }
    var county = builtinFor(setup.point);
    if (!county) { fetchPlace(setup); return; }
    if (fitOf(setup)) return;
    var key = fitKey(setup), site = siteById(setup.site) || county, p = setup.point;
    if (!apiBase()) { say('Your farm\'s spot is saved, but fitting ' + site.name + '\'s data to it needs the EcoShift server (run npm start and open http://localhost:8787). For now the county\'s data is used as it is.'); return; }
    if (fitting === key) return;
    var at = siteLat(site);
    fitting = key;
    post('/api/localfit', { lat: p.lat, lon: p.lon, label: p.label || '', county: p.county || '', state: p.state || '', site: { id: site.id, name: site.name, lat: at.lat, lon: at.lon }, answers: answersOf(setup) })
      .then(function (x) {
        if (fitting === key) fitting = '';
        var cur = FS.farmSetup.setup;
        if (!cur || fitKey(cur) !== key) return;   // the farm changed while we waited
        if (!x.ok || !x.j || !x.j.local) throw new Error((x.j && x.j.error) || 'the server could not fit the data just now');
        cur.fit = { key: key, local: x.j.local, sources: x.j.sources || [], gaps: x.j.gaps || [], at: new Date().toISOString().slice(0, 10) };
        saveSetup(cur);
        var r = applySetup(cur);
        if (!r.ok) throw new Error(r.error || 'the fitted farm could not be set up');
        say(fitMessage(cur.fit, site));
      })
      .catch(function (e) {
        if (fitting === key) fitting = '';
        say('I couldn\'t fit the data to your farm (' + String(e && e.message || e) + '). The simulator uses ' + site.name + '\'s data as it is; it will try again next time you open it.');
      });
  }

  // ---------------------------------------------------------------- one line naming the real sources (Results, the footer and the chat use it)
  function coords(lat, lon) { return lat == null || lon == null ? '' : ' (' + Math.abs(lat).toFixed(2) + '° ' + (lat < 0 ? 'S' : 'N') + ', ' + Math.abs(lon).toFixed(2) + '° ' + (lon < 0 ? 'W' : 'E') + ')'; }
  FS.sourcesLine = function () {
    var s = FS.farmSetup.setup, site = FS.farmSetup.site || STORY(), e = FS.engine && FS.engine.site ? FS.engine.site() : {}, m = (FS.data.climate && FS.data.climate.meta) || {};
    var soilName = e.soilKind === 'soilgrids' ? 'ISRIC SoilGrids' : 'USDA NRCS soil survey';
    var g = geoOf(s), P = placeOf(s), fit = fitOf(s), out;
    var wx = e.own ? m.short || 'NASA POWER' : 'NASA POWER';
    var surveyed = g && Object.keys(g.cond.fields || {}).some(function (id) { return g.cond.fields[id] && g.cond.fields[id].soil; });
    if (g) out = 'Weather: ' + wx + ' at your fields' + coords(g.cond.center && g.cond.center[1], g.cond.center && g.cond.center[0]) + ' · Soil: ' + (surveyed ? soilName : 'USDA soils, ' + site.name + ' (no soil answer inside your fields)');
    else if (P) out = 'Weather: ' + wx + ' at your farm' + coords(s.point.lat, s.point.lon) + ' · Soil: ' + (P.soils ? soilName : site.name + '\'s USDA soils (no soil map answer at your farm)');
    else if (fit) out = 'Weather: NASA POWER for ' + site.name + ', shifted to your farm\'s climate' + coords(s.point.lat, s.point.lon) + ' · Soil: ' + (fit.soils ? soilName + ' at your farm' : 'USDA soils, ' + site.name);
    else { var at = siteLat(site); out = 'Weather: NASA POWER for ' + site.name + coords(at.lat, at.lon) + ' · Soil: USDA NRCS soil survey, ' + site.name; }
    if (e.own && e.plant && !e.allLib) out += ' · Maize planting: ' + (e.plant.basis === 'farmer' ? '' : 'about ') + e.plant.day + ' ' + FS.calendar.monthName(e.plant.month) + (e.plant.basis === 'farmer' ? ' (your month)' : e.plant.basis === 'rains' ? ' (from your farm\'s rain record)' : e.plant.basis === 'ggcmi' ? ' (GGCMI crop calendar)' : '');
    if (e.lib) out += libSources(e);
    return out;
  };
  // where the crop library's planting dates, normal harvests and prices come from, for the crops this farm grows now
  function libSources(e) {
    var L = FS.lib, d = L.data, crops = {}, cal = {}, yl = {}, price = false;
    FS.data.farm.fields.forEach(function (f) { if (f.lib) L.cropsOf(FS.data.initialControls.crops.plans[f.id]).forEach(function (c) { crops[c] = 1; }); });
    Object.keys(crops).forEach(function (c, i) {
      var x = d && d.crops[c], ny = L.normalYield(c), p = L.price(c);
      cal[e.plant && e.plant.basis === 'farmer' && i === 0 ? 'your month' : x && x.calendar ? 'GGCMI crop calendar' : 'rule of thumb, no crop calendar for ' + L.name(c)] = 1;
      yl[ny ? (ny.kind === 'gdhy' ? 'GDHY gridded record' : ny.kind === 'fao' ? 'FAOSTAT national average' : 'your own figure') : 'none for ' + L.name(c)] = 1;
      if (p && p.year) price = true;
    });
    return ' · Planting dates: ' + Object.keys(cal).join('; ') + ' · Normal harvests: ' + Object.keys(yl).join('; ') + (price ? ' · Prices: FAOSTAT national farm-gate averages' : '') +
      ' · Which crops can grow here: temperature needs from FAO (AquaCrop, Kenya agro-ecological zones study, Frost Protection)';
  }
  function fitMessage(fit, site) {
    var L = fit.local, ai = L.ai, t = [];
    function sg(x) { return (x > 0 ? '+' : '') + (x || 0); }
    t.push('I fitted ' + site.name + '\'s data to your farm near ' + shortLabel(L.label) + ' (' + L.km + ' km away).');
    if (fit.sources.length) t.push('Used: ' + fit.sources.join(' '));
    if (ai) {
      var bits = [];
      if (ai.tileDrained) bits.push('tile drained, so poorly drained soils are treated as moderately well drained');
      if (ai.drainageClass && ai.drainageClass !== 'keep') bits.push('drainage set to ' + String(ai.drainageClass).toLowerCase() + ' from your answer');
      if (ai.awcPct) bits.push('soil water-holding ' + sg(ai.awcPct) + '%');
      if (ai.yieldPct && (ai.yieldPct.corn || ai.yieldPct.soybean)) bits.push('normal yields corn ' + sg(ai.yieldPct.corn) + '%, soybeans ' + sg(ai.yieldPct.soybean) + '%');
      t.push('From your answers (Gemini, ' + ai.confidence + ' confidence): ' + (bits.length ? bits.join('; ') : 'no changes') + '.' + (ai.notes && ai.notes.length ? ' ' + ai.notes.join(' ') : ''));
    }
    if (fit.gaps.length) t.push('Gaps: ' + fit.gaps.join(' '));
    t.push('This fitted farm has not been checked against its own harvests.');
    return t.join(' ');
  }

  // One quiet line under the boxes: what the data is, how far it was checked, and who decides.
  function wireFooter() {
    var el = $('fs-foot'); if (!el) return;
    var site = FS.farmSetup.site || STORY(), m = FS.data.climate && FS.data.climate.meta, ys = (m && m.years) || [], span = ys.length ? ys[0] + '–' + ys[ys.length - 1] : '1982–2025';
    var demo = fromEco || FS.farmSetup.example, s = FS.farmSetup.setup, own = !demo && s && s.point, name = own ? shortLabel(s.point.label) : site.name;
    el.textContent = FS.sourcesLine() + ' · seasons ' + span + (own ? ' · not checked against your own harvests' : '') + ' · supports, not replaces, your judgment.';
    try { document.title = 'EcoShift · ' + name; } catch (e) { /* ignore */ }
  }
  function wireFarmLine() {
    var b = $('fs-farm-btn'); if (!b) return;
    var site = FS.farmSetup.site || STORY(), loc = localOf(), p = FS.farmSetup.setup && !FS.farmSetup.example && FS.farmSetup.setup.point;
    var dataName = String(site.name).split(',')[0];
    var g = geoOf(FS.farmSetup.setup), gs = g && FS.engine && FS.engine.site ? FS.engine.site().geo : null;
    var mine = placeOf(FS.farmSetup.setup);
    var txt = mine ? 'Your farm near ' + shortLabel(p && p.label) + ' · its own weather and soil' : gs ? 'Your ' + gs.fields + ' field' + (gs.fields === 1 ? '' : 's') + (g.cond.county ? ' in ' + g.cond.county : '') + ' · ' + ((g.cond.climate && g.cond.climate.meta && g.cond.climate.meta.short) || 'NASA POWER') + ' weather · Copernicus terrain' : loc ? 'Your farm near ' + shortLabel(loc.label) + ' · data from ' + dataName + ' (' + loc.km + ' km)'
      : p ? 'Your farm near ' + shortLabel(p.label) + ' · data from ' + dataName : 'Your farm: ' + siteShort(site);
    b.querySelector('.fs-farm-name').textContent = txt;
    b.setAttribute('aria-label', txt + '. Change');
  }

  // Put a setup (the questionnaire's answers) into effect. Before the page is mounted it only sets the data; after, it rebuilds every label and runs again.
  function applySetup(setup, o) {
    o = o || {};
    var site = siteById(setup.site) || STORY(), d = Q().derive(setup);
    var skipEngine = setup.example && !mounted && FS.farmSetup.site == null && !(setup.fieldCount < 4);   // the example is what is already loaded
    if (!skipEngine) {
      if (FS.engine && FS.engine.setFarm) {
        var res;
        var g = geoOf(setup), P = g ? null : placeOf(setup), us = usFarm(setup), o2 = { site: site.id, fields: d.fields, count: setup.fieldCount, us: us, state: stateOf(setup, us), local: g ? geoLocal(g) : fitOf(setup), geo: g ? { fields: g.fields, climate: g.cond.climate } : null };
        // the crop library: used when its files have arrived, or when a crop can be modelled no other way
        var lib = needLib(setup, us), data = lib ? cropsFor(setup) : null;
        if (FS.lib) FS.lib.setData(data);
        o2.library = lib && (!!data || otherCrops(setup));
        if (o2.library) { var at_ = cropPoint(setup); o2.lat = at_.lat; o2.lon = at_.lon; o2.fullWater = d.irrigation !== 'none'; o2.plant = plantOf(setup); }
        if (g) { o2.plant = plantOf(setup); if (g.cond.center) { o2.lat = g.cond.center[1]; o2.lon = g.cond.center[0]; } }
        if (P) {
          o2.climate = P.climate; o2.lat = setup.point.lat; o2.lon = setup.point.lon; o2.plant = plantOf(setup);
          o2.local = { label: setup.point.label || 'Your farm', lat: setup.point.lat, lon: setup.point.lon, km: 0, soils: P.soils, normalYield: P.normalYield, ai: P.ai };
        }
        // a typed point far from its county, with no data of its own: the county's numbers, with the county's state for programmes
        if (!g && !P && !us) o2.state = 'XX';
        try {
          res = FS.engine.setFarm(o2);
          if (res && res.ok !== false && setup.cropsSkipped && !setup.example && !g) res = assumeCrops(setup, o2, us);
        }
        catch (e) { console.error(e); res = { ok: false, error: String(e && e.message || e) }; }
        if (res && res.ok === false) return { ok: false, error: res.error || 'That farm could not be set up.' };
        // a farm with only library crops is watered whenever the crop needs it, not an inch a week in set months
        var es = FS.engine.site ? FS.engine.site() : {};
        if (es.allLib && d.irrigation !== 'none') d.irrigation = 'full';
      } else if (site.id !== 'story-ia') return { ok: false, error: 'This location is not available yet.' };
    }
    var st = FS.store.get(), ic = FS.data.initialControls;
    ic.other = ic.other || {}; ic.crops = ic.crops || {};
    ic.other.priority = d.priority; ic.other.costShare = !!d.costShare;
    ic.other.contracted = d.contracted != null ? d.contracted : BASE_CONTRACTED;
    if (d.exclude.length) ic.other.exclude = d.exclude.slice(); else delete ic.other.exclude;
    if (d.irrigation !== 'none') ic.crops.irrigation = d.irrigation; else delete ic.crops.irrigation;   // irrigated: the farm's normal practice, baseline and options alike
    var ff = FS.data.farm.fields;
    st.farm = FS.data.farm; st.controls = clone(ic); st.selectedField = ff[Math.min(1, ff.length - 1)].id; st.dirty = true;
    if (d.trial === 'patch') {   // a small test patch: 10% of the selected field, at least 5 acres
      var sf = FS.data.farm.fields.filter(function (f) { return f.id === st.selectedField; })[0];
      if (sf) st.controls.crops.trialAcres[sf.id] = Math.min(sf.acres, Math.max(sf.acres < 10 ? 1 : 5, Math.round(sf.acres * 0.1)));
    }
    FS.farmSetup.site = site; FS.farmSetup.canIrrigate = !!d.canIrrigate; FS.farmSetup.example = !!setup.example; FS.farmSetup.setup = setup;
    guard('advice', function () { if (FS.chat && FS.chat.setAdvice) FS.chat.setAdvice(setup.example ? null : { greeting: d.greeting, lines: d.lines, card: d.card }); });
    if (!mounted) return { ok: true };
    guard('baseline', function () { if (FS.engine && FS.engine.warm) FS.engine.warm(); FS.computeBaseline(); });
    guard('controls', function () { FS.controls.rebuild(); });
    guard('map', function () { FS.fieldView.refresh(); });
    guard('footer', function () { wireFooter(); wireFarmLine(); });
    notice();
    guard('chat reset', function () { FS.chat.reset(); });
    guard('select', function () { FS.store.emit('field:select', { id: st.selectedField, source: 'setup' }); });
    guard('run', function () { FS.actions.runSimulation('setup', 'Typical season · current plans'); });
    guard('recs', function () { FS.chat.postRecs(); });
    guard('outlook', function () { if (FS.outlook) FS.outlook.refresh(); });
    guard('import panel', function () { if (FS.fieldImport && FS.fieldImport.show) FS.fieldImport.show(); });
    guard('farm map', function () { if (FS.farmMap) FS.farmMap.refresh(); });
    guard('conditions', function () { if (FS.conditions) FS.conditions.refresh(); });
    guard('crop data', function () { fetchCrops(setup); });
    return { ok: true };
  }
  // The farmer skipped the crop questions. Outside the U.S. the crop assumed is one FAOSTAT records in the country that passes the
  // temperature check at this farm (engine.assumedCrop); the page says which and why.
  function assumeCrops(setup, o2, us) {
    var pick = !us && o2.library && FS.engine.assumedCrop ? FS.engine.assumedCrop() : null, res = { ok: true };
    var own = {}; setup.fields.forEach(function (f) { if (f.own && !f.lastUnknown) own[f.id] = 1; });
    if (pick) {
      o2.fields = o2.fields.map(function (f) {
        if (own[f.id]) return f;
        var sf = setup.fields.filter(function (x) { return x.id === f.id; })[0] || {};
        var now = sf.crop1 ? [sf.crop1, sf.crop2].filter(Boolean) : [pick.id, sf.crop2].filter(Boolean);
        return { id: f.id, acres: f.acres, lastCrop: 'unknown', crops: now, assumed: sf.crop1 ? '' : pick.words };
      });
      return FS.engine.setFarm(o2);
    }
    var words = us ? 'You did not say what you grow, so corn and soybeans, the usual Corn Belt rotation, are assumed. You can change it under Crops.'
      : 'You did not say what you grow. Corn and soybeans are shown until the crop records for your spot can be read; they have not been checked for your climate. You can change it under Crops.';
    FS.data.farm.fields.forEach(function (f) { if (!own[f.id]) f.assumed = words; });
    return res;
  }
  // the Crops panel: what one field grew last year and grows this year (part of the farm, so kept with it)
  FS.farmSetup.setFieldCrops = function (id, change) {
    var s = clone(FS.farmSetup.setup || exampleSetup());
    s.fields.forEach(function (f) {
      if (f.id !== id) return;
      if (change.lastCrop) delete f.lastUnknown; else if (s.cropsSkipped && !f.own) f.lastUnknown = true;
      ['lastCrop', 'crop1', 'crop2'].forEach(function (k) { if (change[k] === undefined) return; if (change[k]) f[k] = change[k]; else if (k !== 'lastCrop') delete f[k]; });
      f.own = true;
    });
    if (s.example) { s.example = false; s.name = s.name || ''; }
    var r = applySetup(s); if (r.ok) saveSetup(s); return r;
  };
  // rebuild after a change of units
  FS.farmSetup.refresh = function () { return applySetup(FS.farmSetup.setup || exampleSetup()); };

  // ---------------------------------------------------------------- the farm questionnaire (src/questionnaire.js draws it)
  var panel = null, ctrl = null, lastFocus = null, firstOpen = false;
  var INERT = ['fs-backrow', 'fs-header', 'fs-settings', 'fs-app', 'fs-outlook', 'fs-foot'];
  function setInert(on) { INERT.forEach(function (id) { var e = $(id); if (!e) return; if (on) { e.setAttribute('inert', ''); e.setAttribute('aria-hidden', 'true'); } else { e.removeAttribute('inert'); e.removeAttribute('aria-hidden'); } }); }
  function buildPanel() {
    var host = $('fs-setup'); if (!host || ctrl) return;
    ctrl = Q().create(host, { onStart: onStart, onExample: onExample, onEscape: function () { if (firstOpen && FS.farmSetup.example) onExample(); else closePanel(); } });
    panel = host;
  }
  // step: 'welcome' on the first run, 'review' from "Change" in the header
  function openPanel(first, step) {
    buildPanel(); if (!panel) return;
    firstOpen = !!first; lastFocus = document.activeElement;
    panel.hidden = false; setInert(true);
    ctrl.show(FS.farmSetup.setup || exampleSetup(), { first: !!first, step: step || (first ? 'welcome' : 'review') });
    panel.scrollTop = 0;
  }
  function closePanel() {
    if (!panel || panel.hidden) return;
    panel.hidden = true; setInert(false); firstOpen = false;
    var back = $('fs-farm-btn'); try { (lastFocus && document.contains(lastFocus) && lastFocus !== document.body ? lastFocus : back).focus(); } catch (e) { /* ignore */ }
  }
  function onStart(setup) {
    var r = applySetup(setup);
    if (!r.ok) return r;
    saveSetup(setup); closePanel(); maybeFit(setup); fetchCrops(setup); return { ok: true };
  }
  // fieldimport.js hands over a whole setup (the farm's own outlines and the conditions at them)
  // an imported farm replaces the example, so a welcome screen that is still open closes (Escape then keeps that farm too)
  FS.farmSetup.use = function (setup) { var r = applySetup(setup); if (r.ok) { saveSetup(setup); closePanel(); fetchCrops(setup); } return r; };
  FS.farmSetup.blank = function () { return Q().blank(); };
  FS.farmSetup.startQuestionnaire = function () { openPanel(false, 'welcome'); };
  // the field list's + and − buttons: one field more or less (1 to 4), kept with the farm
  FS.farmSetup.setFieldCount = function (n) {
    var s = clone(FS.farmSetup.setup || exampleSetup()); s.fieldCount = Math.max(1, Math.min(4, Math.round(n)));
    var r = applySetup(s); if (r.ok) saveSetup(s); return r;
  };
  function onExample() {
    var wasFirst = firstOpen;
    // untouched example farm on first open: just close. From "Change" it restores the example and runs it again.
    var untouched = wasFirst && FS.farmSetup.example;
    if (!untouched) { var r = applySetup(exampleSetup()); if (!r.ok) { if (ctrl) ctrl.error(r.error || 'The example farm could not be loaded.'); return; } }
    saveSetup(exampleSetup()); closePanel();
  }

  // Link from EcoShift (API_V3 section 4): #from=ecoshifters&plan=rye-soy&temp=1&rain=-20&priority=profit&season=2012&costshare=1&plant=-7
  // Unknown keys and bad values are ignored silently. Runs after the boxes are mounted and before the first simulation.
  function readHash() {
    var raw = String(location.hash || '').replace(/^#\??/, ''), P = {}; if (!raw) return P;
    raw.split('&').forEach(function (kv) {
      var i = kv.indexOf('='); if (i < 1) return;
      try { P[decodeURIComponent(kv.slice(0, i)).toLowerCase()] = decodeURIComponent(kv.slice(i + 1)).trim(); } catch (e) { /* ignore a bad piece */ }
    });
    return P;
  }
  // site=<id> and acres=<n> change the farm itself, so they are applied before anything is mounted.
  function hashSetup(P, base) {
    var site = P.site && Object.prototype.hasOwnProperty.call(P, 'site') && (FS.data.sites || []).filter(function (x) { return x.id === P.site; })[0] ? P.site : null;
    var n = P.acres != null && P.acres !== '' ? Number(P.acres) : null; n = n != null && isFinite(n) ? Math.max(1, Math.min(640, Math.round(n))) : null;
    if (!site && n == null) return null;
    var setup = base ? clone(base) : exampleSetup();
    if (site) { setup.site = site; setup.example = false; }
    if (n != null) {
      var D = FS.data, pl = P.plan, target = 'creek';
      if (pl && Object.prototype.hasOwnProperty.call(D.plans, pl)) {
        var fit = setup.fields.filter(function (f) { return (D.planOptions[f.lastCrop] || []).indexOf(pl) >= 0; })[0]; if (fit) target = fit.id;
      }
      setup.fields.forEach(function (f) { if (f.id === target) f.acres = Math.round(n); });
      setup.example = false;
    }
    return setup;
  }
  // ?county=<site id> (from the 14 example farms on the EcoShift home page): that county's example farm, opened
  // straight away with no questionnaire and nothing saved, so a farmer's own saved farm is untouched.
  function countyParam() {
    var id = null;
    try { id = new URLSearchParams(location.search).get('county'); } catch (e) { id = null; }
    if (!id && hashP) id = hashP.county;
    return id && (FS.data.sites || []).some(function (x) { return x.id === id; }) ? id : null;
  }
  function parseHash() {
    var P = hashP; if (!Object.keys(P).length) return;
    var A = FS.actions, D = FS.data;
    function num(k) { if (P[k] == null || P[k] === '') return null; var v = Number(P[k]); return isFinite(v) ? v : null; }
    function set(path, v) { A.setControl(path, v, 'link'); }
    if (P.from === 'ecoshifters') fromEco = true;
    if (P.demo === '1') backDemo = true;   // came from EcoShift' demo mode: going back keeps ?demo=1
    var t = num('temp'); if (t != null) set('weather.tempShift', Math.max(-2, Math.min(4, Math.round(t * 2) / 2)));
    var r = num('rain'); if (r != null) set('weather.rainChange', Math.max(-50, Math.min(50, Math.round(r / 5) * 5)));
    if (['balanced', 'profit', 'risk', 'cover'].indexOf(P.priority) >= 0) set('other.priority', P.priority);
    if (P.costshare === '1') set('other.costShare', true);
    if (IRRIGS.indexOf(P.irrigation) >= 0) { if (P.irrigation !== 'none') FS.farmSetup.canIrrigate = true; set('crops.irrigation', P.irrigation); }
    var pl = num('plant'); if (pl != null) set('crops.plantShiftDays', Math.max(-21, Math.min(21, Math.round(pl / 7) * 7)) || 0);
    var y = /^\d{4}$/.test(P.season || '') ? Number(P.season) : null, yrs = (D.climate && D.climate.meta && D.climate.meta.years) || [];
    if (y != null && yrs.indexOf(y) >= 0) {
      var named = (D.weatherScenarios || []).filter(function (q) { return q.year === y; })[0];
      set('weather.scenario', named ? named.id : 'y' + y);
    }
    var plan = P.plan;
    if (plan && Object.prototype.hasOwnProperty.call(D.plans, plan)) {
      var fit = D.farm.fields.filter(function (f) { return (D.planOptions[f.lastCrop] || []).indexOf(plan) >= 0; });
      fit.forEach(function (f) {
        set('crops.plans.' + f.id, plan);
        var tr = FS.store.get().controls.crops.trialAcres; if (tr && tr[f.id] === 0) set('crops.trialAcres.' + f.id, f.acres);
      });
      if (fit.length) A.selectField(fit[0].id, 'link');
    }
  }
  function wireBack() {
    var row = $('fs-backrow'), a = $('fs-back'); if (!row || !a) return;
    row.hidden = false;
    if (backDemo) a.setAttribute('href', '../index.html?demo=1');
    a.addEventListener('click', function (e) {
      var same = false;
      try { same = !!document.referrer && new URL(document.referrer).origin === location.origin; } catch (x) { same = false; }
      if (same && history.length > 1) { e.preventDefault(); history.back(); }
    });
  }

  function boot() {
    guard('expand', wireExpand);
    guard('tools', wireTools);
    guard('header', wireHeader);
    guard('priority default', function () { var c = FS.store.get().controls; if (c.other && c.other.priority == null) c.other.priority = 'balanced'; if (FS.data.initialControls.other && FS.data.initialControls.other.priority == null) FS.data.initialControls.other.priority = 'balanced'; });
    // the example farm's fields, before anything can change them; the saved or linked farm is put in place before the first run
    var needPanel = true;
    guard('farm setup', function () {
      DEFAULT_FIELDS = FS.data.farm.fields.map(function (f) { return { id: f.id, acres: f.acres, lastCrop: f.lastCrop }; });
      BASE_CONTRACTED = FS.data.initialControls.other && FS.data.initialControls.other.contracted != null ? FS.data.initialControls.other.contracted : 30;
      Q().setDefaultFields(DEFAULT_FIELDS);
      hashP = readHash(); fromEco = hashP.from === 'ecoshifters'; backDemo = hashP.demo === '1';
      var setup = fromEco ? null : loadSetup();
      if (setup) needPanel = false;
      if (fromEco) needPanel = false;
      var hs = hashSetup(hashP, setup); if (hs) setup = hs;
      fromCounty = fromEco ? null : countyParam();
      if (fromCounty) { setup = exampleSetup(); setup.site = fromCounty; setup.example = fromCounty === 'story-ia'; needPanel = false; }
      if (setup) { var r = applySetup(setup); if (!r.ok) { console.error('[Field Shift] saved farm not applied:', r.error); setup = null; } }
      if (!setup) { FS.farmSetup.site = siteById('story-ia'); FS.farmSetup.example = true; FS.farmSetup.setup = exampleSetup(); FS.farmSetup.canIrrigate = false; }
    });
    guard('warm', function () { if (FS.engine && FS.engine.warm) FS.engine.warm(); });
    guard('baseline', function () { FS.computeBaseline(); });
    guard('controls', function () { FS.controls.mount({ weather: $('fs-ctl-weather'), crops: $('fs-ctl-crops'), other: $('fs-ctl-other') }); });
    guard('analysis', function () { FS.analysis.mount($('fs-analysis')); });
    guard('chat', function () { FS.chat.mount($('fs-chat')); });
    guard('fieldView', function () { FS.fieldView.mount($('fs-view')); FS.fieldView.refresh(); });
    mounted = true;
    guard('footer', function () { wireFooter(); wireFarmLine(); });
    notice();
    guard('farm button', function () { var b = $('fs-farm-btn'); if (b) b.addEventListener('click', function () { openPanel(false, 'review'); }); });
    guard('link', function () { parseHash(); if (fromEco) wireBack(); });
    guard('first run', function () { FS.actions.runSimulation('boot', 'Typical season · current plans'); });
    guard('opening message', function () { FS.chat.postRecs(); });
    // last, so it is the line the farmer sees first in the chat (the chat scrolls to the newest message)
    guard('link line', function () {
      if (fromCounty) {
        var cs = FS.farmSetup.site || STORY();
        FS.actions.addChat({ role: 'assistant', text: 'This is the example farm near ' + cs.name + ': four example fields on that county\'s own NASA weather (44 seasons), USDA soils and county harvests. It is not a real farmer\'s farm. To set up your own, press "Your farm · Change".' + ' ' + FS.engine.checkText() });
      }
      if (fromEco) {
        var site = FS.farmSetup.site || STORY(), story = site.id === 'story-ia';
        FS.actions.addChat({ role: 'assistant', text: (backDemo ? 'Opened from the EcoShift demo.' : 'Opened from your EcoShift brief.') + ' This is a demonstration farm in ' + site.name + ', not your field: it shows how the options behave on real ' + (story ? 'Iowa' : 'county') + ' weather and soils. Scroll up for how the options compare.' });
      }
    });
    guard('outlook', function () { if (FS.outlook) FS.outlook.mount($('fs-outlook')); });
    guard('farm map', function () { if (FS.farmMap) FS.farmMap.mount($('fs-view-panel')); });
    guard('setup panel', function () { if (needPanel) openPanel(true); });
    guard('fit', function () { if (!needPanel && !fromEco) maybeFit(FS.farmSetup.setup); });
    guard('crop data', function () { if (!needPanel && !fromEco) fetchCrops(FS.farmSetup.setup); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
