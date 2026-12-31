/* Units: hectares and tonnes per hectare by default outside the U.S., acres and bushels for U.S. farms; the farmer can switch.
   The model keeps acres and t/ha (library crops) or bu/acre (Iowa corn and soybean model) inside; only what is shown changes.
   Bushel weights are the U.S. standard bushel weights (DATA_NOTES.md, "Global Method"). */
(function () {
  'use strict';
  var FS = window.FS = window.FS || {};
  var AC_PER_HA = 2.47105, KEY = 'fieldshift.units';
  var BUSHEL_KG = { corn: 25.4012, maize: 25.4012, soybean: 27.2155, wheat_spring: 27.2155, wheat_winter: 27.2155, sorghum: 25.4012, rye: 25.4012, barley: 21.7724, oats: 14.515 };
  var U = FS.units = { AC_PER_HA: AC_PER_HA, BUSHEL_KG: BUSHEL_KG, choice: null };
  try { var c = window.localStorage && localStorage.getItem(KEY); if (c === 'metric' || c === 'us') U.choice = c; } catch (e) { /* storage blocked */ }
  U.set = function (v) {
    U.choice = v === 'metric' || v === 'us' ? v : null;
    try { if (U.choice) localStorage.setItem(KEY, U.choice); else localStorage.removeItem(KEY); } catch (e) { /* storage blocked */ }
  };
  U.get = function () {
    if (U.choice) return U.choice;
    var s = null; try { s = FS.engine && FS.engine.site && FS.engine.site(); } catch (e) { s = null; }
    return s && s.us === false ? 'metric' : 'us';
  };
  U.metric = function () { return U.get() === 'metric'; };
  function num(v, d) { return Number(v).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: 0 }); }
  U.haOf = function (acres) { return acres / AC_PER_HA; };
  U.areaValue = function (acres) { return U.metric() ? acres / AC_PER_HA : acres; };
  // "3.2 ha" or "8 ac"
  U.area = function (acres) { var v = U.areaValue(acres); return num(v, v < 10 ? 2 : v < 100 ? 1 : 0) + (U.metric() ? ' ha' : ' ac'); };
  U.areaWord = function () { return U.metric() ? 'hectare' : 'acre'; };
  // a harvest in t/ha, shown in the farmer's units
  U.yield = function (tHa, crop) {
    if (U.metric()) return num(tHa, tHa < 10 ? 2 : 1) + ' t/ha';
    var bu = BUSHEL_KG[crop];
    if (bu) return num(tHa * 1000 / bu / AC_PER_HA, 0) + ' bu/acre';
    return num(tHa * 1000 / 0.45359237 / AC_PER_HA, 0) + ' lb/acre';
  };
  // the other way round, for numbers the farmer types
  U.yieldIn = function (v, crop) { if (U.metric()) return v; var bu = BUSHEL_KG[crop]; return v * (bu || 0.45359237) * AC_PER_HA / 1000; };
  U.yieldOut = function (t, crop) { if (U.metric()) return t; var bu = BUSHEL_KG[crop]; return t * 1000 / (bu || 0.45359237) / AC_PER_HA; };
  U.yieldUnit = function (crop) { return U.metric() ? 't/ha' : BUSHEL_KG[crop] ? 'bu/acre' : 'lb/acre'; };
  // an amount of money per hectare, in the farmer's area unit
  U.perArea = function (perHa) { return U.metric() ? perHa : perHa / AC_PER_HA; };
  U.perAreaIn = function (v) { return U.metric() ? v : v * AC_PER_HA; };
  // Money and price boxes: U.S. farms keep $ per acre and per bushel; other farms follow their units. A price is kept per tonne inside.
  function usFarm() { try { return FS.engine.site().us !== false; } catch (e) { return true; } }
  U.moneyAreaWord = function () { return usFarm() ? 'acre' : U.areaWord(); };
  U.costOut = function (perHa) { return U.moneyAreaWord() === 'acre' ? perHa / AC_PER_HA : perHa; };
  U.costIn = function (v) { return U.moneyAreaWord() === 'acre' ? v * AC_PER_HA : v; };
  // { word: 'tonne' | 'bushel' | 'pound', perTonne: how many of them make a tonne }
  U.priceUnit = function (crop) {
    if (!usFarm() && U.metric()) return { word: 'tonne', perTonne: 1 };
    var bu = BUSHEL_KG[crop];
    return bu ? { word: 'bushel', perTonne: 1000 / bu } : { word: 'pound', perTonne: 1000 / 0.45359237 };
  };
  U.priceOut = function (perT, crop) { return perT / U.priceUnit(crop).perTonne; };
  U.priceIn = function (v, crop) { return v * U.priceUnit(crop).perTonne; };
  // Sentences written in U.S. units by the Iowa corn and soybean model, turned into metric ones. Does nothing in U.S. units.
  U.prose = function (s) {
    if (!U.metric() || typeof s !== 'string') return s;
    return s
      .replace(/\$(\d[\d,]*(?:\.\d+)?) (?:per|an) acre(?!-inch)/g, function (m, n) { return '$' + num(Math.round(Number(n.replace(/,/g, '')) * AC_PER_HA), 0) + ' per hectare'; })
      .replace(/(\d[\d,]*(?:\.\d+)?) lb N (?:per|an) acre/g, function (m, n) { return num(Number(n.replace(/,/g, '')) * 1.12085, 0) + ' kg N per hectare'; })
      .replace(/(\d[\d,]*(?:\.\d+)?)[ -]acres\b/g, function (m, n) { var v = Number(n.replace(/,/g, '')) / AC_PER_HA; return num(v, v < 10 ? 1 : 0) + ' hectares'; })
      .replace(/\b1 acre\b/g, '0.4 hectares')
      .replace(/(\d[\d,]*(?:\.\d+)?) ac\b/g, function (m, n) { return U.area(Number(n.replace(/,/g, ''))); })
      .replace(/\bper acre(?!-inch)/g, 'per hectare').replace(/\ban acre\b/g, 'a hectare');
  };
})();
