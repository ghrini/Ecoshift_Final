/* Print Or Save Plan: one clean page for an adviser or a landlord. Black on white, readable when photocopied.
   html() only builds the text; open() shows it over the app, and the browser's print window prints or saves it. */
(function () {
  'use strict';
  var FS = window.FS = window.FS || {};
  var P = FS.printPlan = {};

  function D() { return FS.data; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function season(y) { return FS.calendar ? FS.calendar.seasonName(y) : String(y); }
  function metric() { return !!(FS.units && FS.units.metric()); }
  function area(acres) { return FS.units ? FS.units.area(acres) : acres + ' ac'; }
  function moneyOk() { return !FS.moneyOk || FS.moneyOk(); }
  function totalsOk() { return !FS.absMoneyOk || FS.absMoneyOk(); }
  function setup() { return (FS.farmSetup && FS.farmSetup.setup) || null; }

  function farmName() {
    var s = setup(), name = s && !s.example && s.name;
    return name ? name + '\'s farm' : s && !s.example ? 'Your farm' : 'Example farm';
  }
  function placeWords() {
    var s = setup(), p = s && !s.example && s.point, site = FS.farmSetup && FS.farmSetup.site;
    var lat = p ? p.lat : D().farm.lat, lon = p ? p.lon : D().farm.lon;
    var label = p ? p.label : (site && site.name) || D().farm.place;
    return String(label || 'Location not given') + (lat == null || lon == null ? '' : ' (' + Math.abs(lat).toFixed(2) + '° ' + (lat < 0 ? 'S' : 'N') + ', ' + Math.abs(lon).toFixed(2) + '° ' + (lon < 0 ? 'W' : 'E') + ')');
  }

  function fieldHtml(f, run) {
    var title = '<h2>' + esc(f.name) + ' · ' + esc(area(f.acres)) + '</h2>';
    if (f.otherCrop) return '<section>' + title + '<p>' + esc(cap(f.otherCrop)) + ' is not modelled yet.</p></section>';
    var c = FS.advice.compare(f.id, run);
    if (!c) return '<section>' + title + '<p>No result for this field.</p></section>';
    var cur = c.currentStats, alt = c.altStats, A = FS.advice;
    var cols = [{ head: 'Current plan', plan: c.current, s: cur }];
    if (alt) cols.push({ head: c.kind === 'current' ? 'Next best option' : c.kind === 'water' ? 'Short less often' : 'Best alternative', plan: c.alt, s: alt });
    function row(label, get) {
      var cells = cols.map(function (x) { var v = x.s.low ? null : get(x.s); return v == null ? null : v; });
      if (cells.every(function (v) { return v == null; })) return '';
      return '<tr><th scope="row">' + label + '</th>' + cells.map(function (v) { return '<td>' + (v == null ? 'not shown' : esc(v)) + '</td>'; }).join('') + '</tr>';
    }
    var per = ' per ' + A.areaWord();
    return '<section>' + title + '<p class="fs-print-say">' + esc(c.sentence) + '</p>' +
      '<table><thead><tr><th></th>' + cols.map(function (x) { return '<th scope="col">' + x.head + '<br><b>' + esc(cap(A.planWords(x.plan))) + '</b></th>'; }).join('') + '</tr></thead><tbody>' +
      row('Typical year', function (s) { return Math.round(s.typical) + '% of normal'; }) +
      row('Worst year', function (s) { return Math.round(s.worst) + '% (' + season(s.worstYear) + ')'; }) +
      row('Years below 80%', function (s) { return s.below + ' of ' + s.n; }) +
      row('Years with a loss', function (s) { return s.losses == null ? null : s.losses + ' of ' + s.n; }) +
      row('Profit, typical year' + per, function (s) { return s.money == null ? null : A.money(s.money, s.currency); }) +
      row('Profit, worst year' + per, function (s) { return s.worstMoney == null ? null : A.money(s.worstMoney, s.currency) + ' (' + season(s.worstMoneyYear) + ')'; }) +
      row('Sales before costs' + per, function (s) { return s.money != null || s.sales == null ? null : A.money(s.sales, s.currency); }) +
      '</tbody></table></section>';
  }

  function moneyAssumptions(run) {
    var li = [], E = D().economics, o = run.inputs.other || {}, fin = o.fin || {}, L = FS.lib;
    var fields = D().farm.fields.filter(function (f) { return !f.otherCrop; });
    var iowa = fields.filter(function (f) { return !f.lib; }), lib = fields.filter(function (f) { return f.lib; });
    var pc = Number(o.priceChange) || 0, shift = pc ? ' Crop prices moved ' + (pc > 0 ? 'up ' : 'down ') + Math.abs(pc) + '% as you set them.' : '';
    if (iowa.length && !moneyOk()) li.push('Money: no U.S. prices or costs are used for this farm.');
    else if (iowa.length) {
      var per = function (v) { return '$' + Math.round(metric() ? v * FS.units.AC_PER_HA : v).toLocaleString('en-US'); };
      li.push('Prices: corn $' + E.price.corn.toFixed(2) + ' and soybeans $' + E.price.soybean.toFixed(2) + ' a bushel (USDA WASDE, November 2026).' + shift);
      li.push('Costs: Iowa State 2026 crop budgets with land rent and labor, per ' + FS.advice.areaWord() + ': corn ' + per(E.costPerAcre.corn) + ', soybeans ' + per(E.costPerAcre.soybean) + ', cereal rye ' + per(fin.coverCost != null ? fin.coverCost : E.costPerAcre.rye) + ' (rye is a rough guess' + (fin.coverCost != null ? ' unless it is your figure' : '') + ').' +
        (fin.landRent != null ? ' Your land rent: $' + fin.landRent + ' an acre.' : '') + (fin.wage != null ? ' Your wage: $' + fin.wage + ' an hour.' : '') + (o.costShare ? ' Iowa cover-crop cost-share is counted.' : '') +
        (totalsOk() ? '' : ' These are Iowa costs, so only differences between plans are given in money.'));
    }
    if (lib.length) {
      var crops = {};
      lib.forEach(function (f) {
        var c = FS.advice.compare(f.id, run);
        [c && c.current, c && c.alt].forEach(function (p) { if (p) L.cropsOf(p).forEach(function (x) { crops[x] = 1; }); });
      });
      var prices = [], costs = [];
      Object.keys(crops).forEach(function (id) {
        var p = L.price(id), cost = L.inputs.cost[id];
        if (p) prices.push(L.name(id) + ' ' + L.priceMoney(FS.units.priceOut(p.v, id), p.currency) + ' a ' + FS.units.priceUnit(id).word + ' (' + (p.year ? 'national farm-gate average ' + p.year + ', FAOSTAT' : 'your price') + ')');
        else prices.push(L.name(id) + ': no price');
        if (cost != null) costs.push(L.name(id) + ' ' + L.money(FS.units.costOut(cost), p && p.currency) + ' per ' + FS.units.moneyAreaWord());
      });
      li.push('Prices: ' + prices.join('; ') + '.' + shift);
      li.push(costs.length ? 'Costs, as you entered them: ' + costs.join('; ') + '.' : 'Costs: none entered, so no profit is given.');
    }
    return li;
  }
  function assumptions(run) {
    var c = run.inputs, li = [], ys = (D().climate && D().climate.meta && D().climate.meta.years) || [];
    li.push('Weather: each past season' + (ys.length ? ' from ' + season(ys[0]) + ' to ' + season(ys[ys.length - 1]) : '') + ' replayed on next season.');
    li = li.concat(moneyAssumptions(run));
    var irr = FS.irrigationPhrase ? FS.irrigationPhrase(c.crops && c.crops.irrigation) : '';
    li.push('Irrigation: ' + (irr || 'none (rain only)') + '.');
    var dates = [], seen = {};
    D().farm.fields.forEach(function (f) {
      if (f.otherCrop) return;
      var x = FS.advice.compare(f.id, run);
      [x && x.current, x && x.alt].forEach(function (p) {
        if (!p) return;
        FS.engine.plantingWords(f.id, p, c).forEach(function (w) { if (!seen[w]) { seen[w] = 1; dates.push(w); } });
      });
    });
    var lib = D().farm.fields.some(function (f) { return f.lib; });
    if (dates.length) li.push('Planting dates: ' + dates.join('; ') + (lib ? '' : ' (dates set in the model for this kind of plan)') + '.');
    var w = [];
    var ww = c.weather || {};
    if (ww.tempShift) w.push(Math.abs(ww.tempShift) + ' °C ' + (ww.tempShift > 0 ? 'warmer' : 'cooler'));
    if (ww.rainChange) w.push(Math.abs(ww.rainChange) + '% ' + (ww.rainChange > 0 ? 'more' : 'less') + ' rain');
    if (ww.rainSwing || ww.hotDays || (ww.events || []).length) w.push('extra weather events or swings');
    if (c.crops && c.crops.plantShiftDays) w.push('planting ' + FS.plantWords(c.crops.plantShiftDays));
    if (w.length) li.push('What-if settings in use: ' + w.join(', ') + '.');
    var said = D().farm.fields.map(function (f) { return f.assumed; }).filter(Boolean)[0];
    if (said) li.push(said);
    if (FS.own && FS.own.anyUsed()) li.push('Where you chose it, a field\'s normal harvest is the average of the harvests you entered.');
    return li;
  }
  function limits(run) {
    var lib = D().farm.fields.some(function (f) { return f.lib; });
    return [
      'It is not a forecast: it replays past weather.',
      lib ? 'For some crops it models water only: not heat, frost, pests, disease or soil nutrients.' : 'It does not model pests, disease, weeds, hail or heat damage.',
      'It has not been checked against your own harvests or your soil tests.',
      'Prices do not change with the weather, and it cannot tell whether you can buy seed or sell a crop nearby.'
    ].concat(FS.checked && FS.engine.site ? FS.checked.limits(FS.engine.site(), D().farm.fields) : []);
  }

  P.html = function (run) {
    run = run || FS.store.get().current;
    if (!run) return '';
    var today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    var h = '<header><h1>Crop Plan: ' + esc(farmName()) + '</h1><p>' + esc(placeWords()) + ' · ' + esc(today) + '</p></header>' +
      '<div class="fs-print-fields">' + D().farm.fields.map(function (f) { return fieldHtml(f, run); }).join('') + '</div>' +
      '<div class="fs-print-notes"><div><h2>Assumptions</h2><ul>' + assumptions(run).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul></div>' +
      '<div><h2>What EcoShift Can\'t Do Yet</h2><ul>' + limits(run).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' +
      '<h2>Data Sources</h2><p>' + esc(FS.sourcesLine ? FS.sourcesLine() : '') + '.</p></div></div>' +
      '<p class="fs-print-foot">Prepared with EcoShift. Talk it over with your adviser before you plant.</p>';
    return FS.units ? FS.units.prose(h) : h;
  };

  var back = null;
  P.close = function () {
    var el = document.getElementById('fs-print');
    if (el) el.remove();
    document.body.classList.remove('fs-printing');
    if (back && back.focus) back.focus();
    back = null;
  };
  P.open = function () {
    var html = P.html();
    if (!html) return;
    P.close();
    back = document.activeElement;
    var el = document.createElement('div');
    el.id = 'fs-print'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Plan to print or save');
    if (FS.own && FS.own.anyUsed()) el.setAttribute('translate', 'no');   // money on this page is partly made from the farmer's own harvests
    el.innerHTML = '<div class="fs-print-bar"><button type="button" data-print="go">Print Or Save As PDF</button><button type="button" data-print="close">Close</button></div><article class="fs-print-page">' + html + '</article>';
    el.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-print]'); if (!b) return;
      if (b.getAttribute('data-print') === 'go') window.print(); else P.close();
    });
    el.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.stopPropagation(); P.close(); } });
    document.body.appendChild(el);
    document.body.classList.add('fs-printing');
    el.querySelector('[data-print="go"]').focus();
  };
  // every "Print Or Save Plan" button on the page
  if (typeof document !== 'undefined') document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-print-plan]'); if (!b) return;
    var menu = document.getElementById('fs-more-menu'); if (menu) menu.open = false;
    P.open();
  });
})();
