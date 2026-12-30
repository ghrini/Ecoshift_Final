/* The farm's own calendar.
   The crop model runs on one fixed northern calendar: maize goes in on 28 April, soybeans on 15 May, and each season starts 16 November.
   A farm that plants at another time of year gets its own weather turned round by the same number of days (the "shift"), so the model's
   28 April falls on the farm's planting date. Dates, months and season names shown to the farmer are turned back with the same shift.
   Northern farms outside the tropics have no shift, so their results are exactly as before. */
(function () {
  'use strict';
  var FS = window.FS = window.FS || {};
  var DAY = 864e5, START = Date.UTC(2026, 10, 16), MODEL_PLANT = Date.UTC(2027, 3, 28), N = 365, TROPIC = 23.5;
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var C = FS.calendar = {};

  // Mean rain and reference evapotranspiration (mm) by calendar month, from a farm's own daily record (before any shift).
  C.monthly = function (climate) {
    if (!climate || !climate.seasons || !climate.meta) return null;
    var rain = [], et0 = [], m, d, sc = climate.meta.scale, years = climate.meta.years, month = [];
    for (m = 0; m < 12; m++) { rain.push(0); et0.push(0); }
    for (d = 0; d < N; d++) month.push(new Date(START + d * DAY).getUTCMonth());
    years.forEach(function (y) {
      var s = climate.seasons[y];
      for (var d = 0; d < N; d++) { rain[month[d]] += s.rain[d] / sc.rain / years.length; et0[month[d]] += s.et0[d] / sc.et0 / years.length; }
    });
    return { rain: rain, et0: et0 };
  };

  // Where rain decides the season: the first month of the rainy season that holds the wettest month. A month is "rainy" when its rain is at
  // least half of the reference evapotranspiration (the FAO rule for when a growing period starts; FAO Agro-Ecological Zones).
  function rainOnset(mo) {
    var wet = 0, i, ok = function (m) { return mo.rain[(m + 12) % 12] >= 0.5 * mo.et0[(m + 12) % 12]; };
    for (i = 1; i < 12; i++) if (mo.rain[i] > mo.rain[wet]) wet = i;
    if (!ok(wet)) return wet;
    for (i = 1; i < 12; i++) if (!ok(wet - i)) return (wet - i + 1 + 12) % 12;
    return null;   // rainy all year
  }
  // the wettest four months in a row, and their share of the year's rain
  function wettest4(mo) {
    var best = 0, sum = -1, all = 0, i;
    for (i = 0; i < 12; i++) { var s = mo.rain[i] + mo.rain[(i + 1) % 12] + mo.rain[(i + 2) % 12] + mo.rain[(i + 3) % 12]; all += mo.rain[i]; if (s > sum) { sum = s; best = i; } }
    return { start: best, share: all > 0 ? sum / all : 0 };
  }

  // THE ONE PLACE the default planting date comes from: the GGCMI Phase 3 crop calendar of the farm's 0.5 degree square when the server
  // has answered for it (croplib.js holds the answer), else the rule of thumb below. basis says which: 'ggcmi' | 'latitude' | 'rains'.
  C.plantingFor = function (crop, lat, lon, monthly, irrigated) {
    var d = FS.lib && FS.lib.data, id = crop === 'corn' ? 'maize' : crop;
    var same = d && d.point && Math.abs(d.point.lat - lat) < 0.26 && Math.abs(d.point.lon - lon) < 0.26;
    var cal = same && d.crops[id] && d.crops[id].calendar, hit = cal && ((irrigated ? cal.ir : cal.rf) || cal.rf || cal.ir);
    if (hit) { var t = FS.lib.dayOfDoy(Math.min(365, hit.plant)); return { month: t.month, day: t.day, basis: 'ggcmi' }; }
    return C.ruleFor(crop, lat, lon, monthly);
  };
  // the rule of thumb: { month: 1-12, day, basis: 'latitude' | 'rains' }. monthly (optional) is C.monthly() of the farm's own weather.
  C.ruleFor = function (crop, lat, lon, monthly) {
    var south = lat < 0, tropic = Math.abs(lat) < TROPIC, later = crop === 'soybean' ? 17 : 0;
    function at(month, day, basis) { var t = new Date(Date.UTC(2027, month - 1, day) + later * DAY); return { month: t.getUTCMonth() + 1, day: t.getUTCDate(), basis: basis }; }
    if (monthly && Math.abs(lat) < 35) {
      var w = wettest4(monthly), summer = south ? [10, 11, 0] : [4, 5, 6];
      // one short rainy season in the warm half of the year (a monsoon) also decides the season outside the tropics
      if (tropic || (w.share >= 0.6 && summer.indexOf(w.start) >= 0)) {
        var o = rainOnset(monthly);
        return at((o == null ? w.start : o) + 1, 15, 'rains');
      }
    }
    if (tropic) return at(south ? 11 : 6, 15, 'latitude');
    return south ? at(10, 28, 'latitude') : at(4, 28, 'latitude');
  };

  // days from the model's maize planting date to the farm's, kept so that planting falls in the calendar year that names the season
  C.offsetFor = function (plant) {
    if (!plant) return 0;
    var k = Math.round((Date.UTC(2027, plant.month - 1, plant.day) - MODEL_PLANT) / DAY);
    if (k > 247) k -= N; if (k < -117) k += N;
    return k;
  };
  // A climate object turned round by k days. A season that needs days outside the record is left out.
  C.shift = function (climate, k) {
    if (!k || !climate) return climate;
    var out = { meta: Object.assign({}, climate.meta, { shiftDays: k }), seasons: {} }, years = [], S = climate.seasons;
    climate.meta.years.forEach(function (y) {
      var a = S[y], b = S[k > 0 ? y + 1 : y - 1];
      if (!a || !b) return;
      var o = {};
      ['tmax', 'tmin', 'rain', 'et0'].forEach(function (v) {
        o[v] = k > 0 ? a[v].slice(k).concat(b[v].slice(0, k)) : b[v].slice(N + k).concat(a[v].slice(0, N + k));
      });
      out.seasons[y] = o; years.push(y);
    });
    out.meta.years = years;
    if (years.indexOf(out.meta.typicalYear) < 0) out.meta.typicalYear = years[Math.floor(years.length / 2)];
    return out;
  };

  C.shiftDays = function () { var c = FS.data && FS.data.climate; return (c && c.meta && c.meta.shiftDays) || 0; };
  C.realTime = function (modelMs) { return modelMs + C.shiftDays() * DAY; };
  function moved(month, k) { return new Date(Date.UTC(2027, month - 1, 15) + k * DAY).getUTCMonth() + 1; }
  C.realMonth = function (m) { return moved(m, C.shiftDays()); };       // model month -> the farm's month
  C.modelMonth = function (m) { return moved(m, -C.shiftDays()); };     // the farm's month -> model month
  C.monthName = function (m) { return MONTHS[m - 1]; };
  C.name = function (modelMonth) { return MONTHS[C.realMonth(modelMonth) - 1]; };
  // "2011" or, when the season runs over New Year, "2011-12" (the year is the planting year)
  C.seasonName = function (y) { return C.shiftDays() > 77 ? y + '-' + String((Number(y) + 1) % 100 + 100).slice(1) : String(y); };

  // rough boxes for the United States (lower 48, Alaska, Hawaii), used only when neither the server nor the address search gave a country
  C.isUS = function (lat, lon) {
    if (lat >= 24.5 && lat <= 49.0 && lon >= -124.8 && lon <= -66.9) return !(lat < 32.0 && lon < -106.5);
    if (lat >= 51 && lat <= 71.5 && (lon <= -129.9 || lon >= 172)) return true;
    return lat >= 18.9 && lat <= 22.3 && lon >= -160.3 && lon <= -154.8;
  };
  C.TROPIC = TROPIC;
})();
