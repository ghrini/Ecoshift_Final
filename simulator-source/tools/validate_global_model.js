// Step 2 of the worldwide check: run the app's own crop library for every test cell and crop, on the cached weather and soil.
// Used by tools/validate_global.py.  Usage: node tools/validate_global_model.js > out.json
//
// Nothing is re-implemented where the app's code can be used:
//   weather  fieldgeo.js nasaPowerWeather (FAO-56 Penman-Monteith ET0, one 365-day season from 16 November), given the cached NASA POWER body
//   soil     farmfit.js soilGrids (water capacity 0-150 cm, drainage guessed from texture, slope 2%), given the cached SoilGrids body
//   calendar cropdata.js (GGCMI rainfed planting and maturity of the cell)
//   model    engine.js setFarm({ library: true }) and seasons(): percent of the field's normal (median) season, capped at 125
// A field grows the tested crop after the same crop, rainfed, as a farm outside the U.S. would be set up.
// The same season is also run directly through croplib.js to get the harvest year and the water figures, and the two are compared.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const zlib = require('zlib');

global.window = global;
const ROOT = path.join(__dirname, '..');
const APP = path.join(ROOT, '..');
for (const f of ['data', 'climate', 'store', 'calendar', 'units', 'croplib', 'engine']) require(path.join(ROOT, 'src', f + '.js'));
const cropdata = require(path.join(APP, 'cropdata.js'));
const FS = global.FS, L = FS.lib;
const clone = (o) => JSON.parse(JSON.stringify(o));
const CLIMATE = clone(FS.data.climate);
const RAW = path.join(ROOT, 'raw', 'global_validation');
const readGz = (p) => zlib.gunzipSync(fs.readFileSync(p)).toString('utf8');
let body = null;                                            // what the stubbed fetch answers
global.fetch = async () => ({ ok: true, status: 200, json: async () => JSON.parse(body) });

// ---- the app's weather code, cut out of fieldgeo.js
const geo = fs.readFileSync(path.join(APP, 'fieldgeo.js'), 'utf8');
const cut = (a, b) => { const i = geo.indexOf(a), j = geo.indexOf(b); if (i < 0 || j <= i) throw new Error('fieldgeo.js changed: ' + a); return geo.slice(i, j); };
const line = (re) => { const m = geo.match(re); if (!m) throw new Error('fieldgeo.js changed: ' + re); return m[0]; };
const nasaPowerWeather = vm.runInThisContext('(function(fetch){' + [line(/^const round = .*$/m), line(/^const clamp = .*$/m), line(/^const R = .*$/m), line(/^const FIRST = .*$/m),
  'const UA = {}, mem = new Map(), readDisk = () => null, writeDisk = () => {};',
  cut('/* ---------- NASA POWER daily weather', '/* ---------- Copernicus GLO-30 DEM')].join('\n') + '\nreturn nasaPowerWeather; })')(global.fetch);
const soilGrids = require(path.join(APP, 'farmfit.js')).helpers.soilGrids;

// DESIGN (only when SoilGrids could not be read): a medium loam, recorded per cell
const LOAM = { name: 'medium loam (SoilGrids did not answer)', awcMmPerM: 150, drainage: 'Well drained', slopePct: 2, source: 'assumed' };
async function soilFor(key, lat, lon) {
  const p = path.join(RAW, 'soil', key + '.json.gz');
  if (!fs.existsSync(p)) return { soil: LOAM, kind: 'loam-failed' };
  const j = JSON.parse(readGz(p));
  if (!j.response) return { soil: LOAM, kind: 'loam-nodata' };
  body = JSON.stringify(j.response);
  const s = await soilGrids(j.at[0], j.at[1]);
  return s ? { soil: s, kind: Math.abs(j.at[0] - lat) + Math.abs(j.at[1] - lon) > 0.001 ? 'soilgrids-nearby' : 'soilgrids' } : { soil: LOAM, kind: 'loam-nodata' };
}

function series(C) {                                        // the same long series engine.js libSeries builds with no weather changes
  const years = C.meta.years, n = years.length * 365, sc = C.meta.scale, k = FS.calendar.shiftDays();
  const W = { tx: new Float64Array(n), tn: new Float64Array(n), P: new Float64Array(n), et0: new Float64Array(n), irr: null, k, years, year0: years[0] };
  const byMonth = Array.from({ length: 12 }, () => [0, 0]);
  years.forEach((y, i) => {
    const s = C.seasons[y];
    for (let d = 0; d < 365; d++) {
      const o = i * 365 + d;
      W.tx[o] = s.tmax[d] / sc.tmax; W.tn[o] = s.tmin[d] / sc.tmin; W.P[o] = s.rain[d] / sc.rain; W.et0[o] = s.et0[d] / sc.et0;
      const m = byMonth[new Date(Date.UTC(2026, 10, 16) + d * 864e5).getUTCMonth()]; m[0] += (W.tx[o] + W.tn[o]) / 2; m[1]++;
    }
  });
  W.frozen = byMonth.some((m) => m[1] && m[0] / m[1] < 0);
  return W;
}

(async () => {
  const sel = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'validation_global_cells.json'), 'utf8'));
  const out = [], missing = [];
  let wxKey = null, wx = null, worst = 0;
  for (const t of sel.cells.slice().sort((a, b) => (a.cell < b.cell ? -1 : a.cell > b.cell ? 1 : 0))) {
    const p = path.join(RAW, 'power', t.cell + '.json.gz');
    if (!fs.existsSync(p)) { missing.push(t); continue; }
    if (wxKey !== t.cell) { body = readGz(p); wx = await nasaPowerWeather(t.lat + 0, t.lon + 0).catch((e) => ({ error: e.message })); wxKey = t.cell; }
    if (wx.error) { missing.push(Object.assign({ why: wx.error }, t)); continue; }
    const { soil, kind } = await soilFor(t.cell, t.lat, t.lon);
    const data = await cropdata.cropData(t.lat, t.lon, [t.crop], 'ZZ');
    FS.data.climate = clone(CLIMATE);
    L.setData(data);
    FS.data.initialControls.crops.irrigation = 'none';
    const r = FS.engine.setFarm({ site: 'story-ia', library: true, count: 1, lat: t.lat, lon: t.lon, us: false, state: 'XX', climate: clone(wx),
      fields: [{ id: 'north', lastCrop: t.crop, crops: [t.crop] }], local: { label: t.cell, lat: t.lat, lon: t.lon, km: 0, soils: { north: soil, creek: soil, west: soil, south: soil } } });
    if (!r.ok) throw new Error(t.cell + ' ' + t.crop + ': ' + r.error);
    const f = FS.data.farm.fields[0];
    const S = FS.engine.seasons('north');
    // ---- the same seasons directly, for the harvest year and water
    const C = FS.data.climate, W = series(C), cal = L.calendarFor(t.crop, false, null, { month: 4, day: 28, south: t.lat < 0 });
    if (cal.basis !== 'ggcmi') throw new Error(t.cell + ' ' + t.crop + ': no GGCMI date');
    C.meta.years.forEach((y, i) => { if (i && y !== C.meta.years[i - 1] + 1) throw new Error('years with a gap at ' + t.cell); });
    const own = { awc: f.soil.awcMmPerM, slope: f.soil.slopePct == null ? 2 : f.soil.slopePct,
      kdr: /very poorly/i.test(f.soil.drainage) ? 0.4 : /somewhat poorly/i.test(f.soil.drainage) ? 0.7 : /poorly/i.test(f.soil.drainage) ? 0.6 : /moderately well/i.test(f.soil.drainage) ? 0.85 : 1 };
    const cyc = [{ id: t.crop, plant: cal.plant, length: cal.length }], rows = [];
    for (let i = 1; i < C.meta.years.length; i++) {
      const res = L.run(W, cyc, cyc[0], own, false, i * 365, false);
      if (!res) continue;
      const c = res.crops[0];
      rows.push({ label: C.meta.years[i], planted: L.yearAt(W, c.from), harvested: L.yearAt(W, c.to), ya: c.ya, water: c.etc > 0 ? c.eta / c.etc : 1 });
    }
    const med = L.median(rows.map((x) => x.ya));
    if (rows.length !== S.years.length) throw new Error(t.cell + ' ' + t.crop + ': season count differs from the engine');
    rows.forEach((x, i) => {
      const mine = Math.min(L.PCT_CAP, 100 * x.ya / Math.max(med, L.LOW_WATER));
      // when the app says the crop will not ripen here, it shows no figure: nothing to compare
      if (S.current.noFigure) { x.pct = null; return; }
      worst = Math.max(worst, Math.abs(mine - S.current.pct[i]));
      x.pct = S.current.pct[i];
    });
    const unripe = S.current.noFigure || '';
    out.push({ crop: t.crop, region: t.region, cell: t.cell, lat: t.lat, lon: t.lon, soil: kind, awc: own.awc, plant: cal.plant, length: cal.length,
      medianYa: med, unripe, noFigure: !!unripe || med < L.LOW_WATER, frozen: W.frozen, years: rows.map((x) => x.harvested), planted: rows.map((x) => x.planted),
      pct: rows.map((x) => x.pct), water: rows.reduce((s, x) => s + x.water, 0) / rows.length });
    if (out.length % 50 === 0) process.stderr.write(out.length + ' done\n');
  }
  if (worst > 0.0501) throw new Error('the direct run differs from the engine by ' + worst.toFixed(3) + ' points');
  process.stderr.write(`model: ${out.length} cell-crops, ${missing.length} without weather; largest difference from the engine ${worst.toFixed(3)} points (rounding)\n`);
  process.stdout.write(JSON.stringify({ cells: out, missing }));
})();
