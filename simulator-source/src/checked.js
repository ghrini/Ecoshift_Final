/* "Checked Near You": what the model was checked against close to this farm, in one line per crop. Library crops: the nearest scored
   cell of the worldwide check (cropdata.js sends it). U.S. corn and soybeans: the nearest of the 14 county checks (checkdata.js). */
(function () {
  'use strict';
  var FS = window.FS = window.FS || {};
  var K = FS.checked = {};
  K.MAX_KM = 250;                             // DESIGN: farther than this is not "near" (the same figure as in cropdata.js)
  var NAMES = { maize: 'maize', wheat_winter: 'winter wheat', wheat_spring: 'spring wheat', corn: 'corn', soybean: 'soybeans', oats: 'oats', rye: 'cereal rye' };
  K.name = function (id) { return NAMES[id] || (FS.lib && FS.lib.CROPS[id] && FS.lib.CROPS[id].many) || String(id); };
  function km(a, b, c, d) {
    var r = Math.PI / 180, x = Math.sin((c - a) * r / 2), y = Math.sin((d - b) * r / 2);
    return 12742 * Math.asin(Math.min(1, Math.sqrt(x * x + Math.cos(a * r) * Math.cos(c * r) * y * y)));
  }
  // the nearest county check of the Iowa model for 'corn' or 'soybean' -> { km, skill, hits } or null
  K.county = function (crop, lat, lon) {
    var best = null;
    (FS.countyChecks || []).forEach(function (s) {
      var d = km(lat, lon, s.lat, s.lon);
      if (s[crop] && d <= K.MAX_KM && (!best || d < best.km)) best = { km: d, skill: s[crop].skill, hits: s[crop].hits, lo: s[crop].lo };
    });
    return best;
  };
  K.line = function (crop, hit) {
    if (!hit || hit.skill == null) return 'Not checked near you for ' + K.name(crop) + '.';
    var v = hit.skill, skill = (v >= 0.005 ? '+' : v <= -0.005 ? '−' : '') + Math.abs(v).toFixed(2);
    var head = 'Checked within ' + Math.max(10, Math.ceil(hit.km / 10) * 10) + ' km for ' + K.name(crop) + ': ';
    var caught = ' and caught ' + Math.round(hit.hits * 10) / 10 + ' of the 5 worst years';
    // "better" only when the whole 95% range of the skill is above zero; otherwise the gain is within the margin of error
    if (v >= 0.005 && hit.lo != null && hit.lo > 0) return head + 'better than the usual yield trend (skill ' + skill + ')' + caught + '.';
    if (v >= 0.005) return head + 'slightly better than the usual yield trend, but within the margin of error (skill ' + skill + ')' + caught + '. Use it to compare plans, not to predict a harvest.';
    return head + 'no better than the usual yield trend here (skill ' + skill + '), so use it to compare plans, not to predict a harvest.';
  };
  K.cornBelt = function (site) { return !!site && site.us !== false && site.lat >= 36.5 && site.lat <= 49 && site.lon >= -104 && site.lon <= -80.5; };   // DESIGN: the box holding the 14 checked counties
  K.OUTSIDE = 'Outside the U.S. Corn Belt, this model’s year-to-year harvest swings were no better than the usual yield trend in most places we checked. Use it to compare plans under past weather, not to predict a harvest.';
  K.OUTSIDE_IOWA = 'Outside the U.S. Corn Belt, the corn and soybean model has not been checked against harvests.';
  // the sentences a farm outside the Corn Belt must see. fields: [{ lib }]
  K.limits = function (site, fields) {
    if (K.cornBelt(site)) return [];
    var out = [];
    if (fields.some(function (f) { return f.lib; })) out.push(K.OUTSIDE);
    if (fields.some(function (f) { return !f.lib && !f.otherCrop; })) out.push(K.OUTSIDE_IOWA);
    return out;
  };
  // one line per crop on the farm. crops: [{ id, lib }]
  K.lines = function (site, crops) {
    var seen = {}, out = [];
    crops.forEach(function (c) {
      if (!c.id || c.id === 'none' || seen[c.id]) return;
      seen[c.id] = 1;
      var d = c.lib && FS.lib.data && FS.lib.data.crops && FS.lib.data.crops[c.id];
      out.push(K.line(c.id, c.lib ? (d && d.tested) || null : K.county(c.id, site.lat, site.lon)));
    });
    return out;
  };
})();
