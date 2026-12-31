// Shared by tools/calibrate_temperature.js: the app's own temperature check (croplib.js L.temperature) at one GDHY cell, on a cached
// NASA POWER body, with the planting dates engine.js tries (the cell's GGCMI dates; then the local maize and spring wheat dates).
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
global.window = global;
const ROOT = path.join(__dirname, '..');
for (const f of ['data', 'climate', 'store', 'calendar', 'units', 'croplib']) require(path.join(ROOT, 'src', f + '.js'));
const L = global.FS.lib;
const CAL_FILE = { maize: 'maize', wheat_winter: 'winter_wheat', wheat_spring: 'spring_wheat', soybean: 'soybean', rice: 'rice' };
const gz = (p) => JSON.parse(zlib.gunzipSync(fs.readFileSync(p)).toString('utf8'));
const calendars = {};
function calendarOf(crop, cell) {
  const c = calendars[crop] || (calendars[crop] = gz(path.join(ROOT, 'data', 'global', 'calendar_' + CAL_FILE[crop] + '.json.gz')));
  const v = c.cells[cell];
  if (!v) return null;
  const at = (n) => { const i = c.fields.indexOf(n); return i < 0 ? null : v[i]; };
  const two = c.fields.includes('rf_planting_doy_season1'), s = two ? '_season1' : '';
  for (const w of ['rf', 'ir']) {
    const p = at(w + '_planting_doy' + s), m = at(w + '_maturity_doy' + s);
    if (p != null && m != null) return { plant: Math.min(365, p), length: ((m - p) % 365 + 365) % 365 || 365 };
  }
  return null;
}
// the same dates engine.js cropSuits builds (rainfed)
function datesFor(crop, cell) {
  const own = calendarOf(crop, cell);
  if (!own) return null;
  const dates = [own, own];
  if (!L.WINTER[crop] && crop !== 'cassava') for (const other of ['maize', 'wheat_spring']) { const c = calendarOf(other, cell); if (c) dates.push(c); }
  const least = (L.TEMPS[crop] && L.TEMPS[crop].shortest) || 0;
  return dates.map((c, i) => ({ plant: c.plant, length: i < 2 ? c.length : Math.max(least, Math.min(dates[0].length, c.length)) }));
}
// NASA POWER body -> { tx, tn, years, year0, k } as one long series of 365-day seasons from 16 November 1981 (29 February dropped)
function series(file) {
  const P = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString('utf8')).properties.parameter;
  const years = [], tx = [], tn = [];
  let hi = null, lo = null;
  for (let y = 1982; y <= 2025; y++) {
    const a = [], b = [];
    for (let t = Date.UTC(y - 1, 10, 16); a.length < 365; t += 864e5) {
      const d = new Date(t).toISOString().slice(0, 10).replace(/-/g, '');
      if (d.endsWith('0229')) continue;
      const u = P.T2M_MAX[d], v = P.T2M_MIN[d];
      if (u != null && u > -998) hi = u;
      if (v != null && v > -998) lo = v;
      a.push(Math.round(hi * 10) / 10); b.push(Math.round(Math.min(hi, lo) * 10) / 10);
    }
    years.push(y); tx.push(...a); tn.push(...b);
  }
  return { tx: Float64Array.from(tx), tn: Float64Array.from(tn), years, year0: years[0], k: 0 };
}
module.exports = { L, ROOT, gz, series, datesFor };
