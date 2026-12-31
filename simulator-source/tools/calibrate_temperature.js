// Step 2 of the temperature calibration: loosen each published gate of L.TEMPS until the places where GDHY records the crop pass.
//   python3 tools/calibrate_temperature_data.py --select && python3 tools/calibrate_temperature_data.py --weather
//   node tools/calibrate_temperature.js            # writes data/temperature_calibration.json
// Method, per crop (maize, both wheats, soybeans, rice), on the sample in data/temperature_calibration_cells.json:
//   A cell passes when L.temperature (the app's own check, same planting dates) says the crop suits it.
//   For a share q, each gate alone (lowest mean, highest mean, degree-days, frost) is set to its published value, or, if fewer than q of
//   the cells pass it, to the nearest looser step at which q do. A gate is never made stricter than published.
//   q starts at 97.5% and rises in steps of 0.1 point until all gates together pass at least 97.5% of the cells.
'use strict';
const fs = require('fs');
const path = require('path');
const { L, ROOT, series, datesFor } = require('./calibrate_temperature_lib.js');

// the published values (data/global/crop_temperatures.csv before calibration; AquaCrop, FAO Kenya study, FAO frost table)
const PUBLISHED = {
  maize: { shortest: 70, min: 15, frost: [-3, -3], heat: 40 },
  wheat_spring: { shortest: 100, base: 0, upper: 26, gdd: 1500, min: 10, max: 22.5, longest: 190, frost: [-10, -4], heat: 35 },
  wheat_winter: { base: 0, upper: 26, gdd: 1500, max: 22.5, longest: 190, heat: 35 },
  soybean: { shortest: 80, base: 5, upper: 30, gdd: 2000, min: 17.5, longest: 140, frost: [-4, -3], heat: 40 },
  rice: { shortest: 80, base: 8, upper: 30, gdd: 1500, min: 20, longest: 140, frost: [-1, -1], heat: 35 }
};
const TARGET = 0.975;
const GATES = {                              // gate -> how to loosen it by i steps; steps go on until the gate cannot matter
  min: { step: 0.5, steps: 60, set: (t, p, i) => { t.min = p.min - 0.5 * i; } },
  max: { step: 0.5, steps: 40, set: (t, p, i) => { t.max = p.max + 0.5 * i; } },
  gdd: { step: 50, steps: 40, set: (t, p, i) => { t.gdd = p.gdd - 50 * i; } },
  frost: { step: 1, steps: 40, set: (t, p, i) => { t.frost = [p.frost[0] - i, p.frost[1] - i]; } }
};
const has = (p, g) => p[g] != null;

const sel = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'temperature_calibration_cells.json'), 'utf8'));
const weather = new Map();
const out = { method: 'see tools/calibrate_temperature.js', seed: sel.seed, perBlock: sel.perBlock, blockDegrees: sel.blockDegrees, target: TARGET, crops: {} };
for (const crop in PUBLISHED) {
  const p = PUBLISHED[crop];
  L.TEMPS[crop] = p;
  const cells = [];
  for (const cell of sel.crops[crop].cells) {
    const file = path.join(ROOT, 'raw', 'calibration_temperature', 'power', cell + '.json.gz');
    if (!fs.existsSync(file)) throw new Error('no weather for ' + cell + ': run tools/calibrate_temperature_data.py --weather');
    if (!weather.has(cell)) weather.set(cell, series(file));
    cells.push({ w: weather.get(cell), d: datesFor(crop, cell) });
  }
  const share = (t) => { L.TEMPS[crop] = t; return cells.filter((c) => L.temperature(c.w, crop, c.d).ok).length / cells.length; };
  // a gate alone: everything else that could leave a cell out is taken away
  const alone = (g) => { const t = Object.assign({}, p); for (const k in GATES) if (k !== g) delete t[k]; return t; };
  const curves = {};
  for (const g in GATES) {
    if (!has(p, g)) continue;
    curves[g] = [];
    const t = alone(g);
    for (let i = 0; i <= GATES[g].steps; i++) {
      GATES[g].set(t, p, i);
      curves[g].push(share(t));
      if (curves[g][i] === 1) break;
    }
  }
  let q = TARGET, t, pass;
  const chosen = {};
  for (;;) {
    t = Object.assign({}, p);
    for (const g in curves) {
      let i = curves[g].findIndex((s) => s >= q - 1e-9);
      if (i < 0) i = curves[g].length - 1;
      chosen[g] = i;
      GATES[g].set(t, p, i);
    }
    pass = share(t);
    if (pass >= TARGET) break;
    if (q >= 1) throw new Error(crop + ': ' + (100 * pass).toFixed(1) + '% pass even with every gate at its loosest step');
    q = Math.min(1, q + 0.001);
  }
  const pick = (x) => ({ min: x.min, max: x.max, degreeDays: x.gdd, frost: x.frost });
  const r = out.crops[crop] = {
    cells: cells.length, blocks: sel.crops[crop].blocks, grownCells: sel.crops[crop].grownCells,
    published: pick(p), calibrated: pick(t), passPublished: Math.round(1000 * share(p)) / 1000, passCalibrated: Math.round(1000 * pass) / 1000,
    shareAskedOfEachGate: Math.round(1000 * q) / 1000,
    gateAlonePublished: Object.fromEntries(Object.keys(curves).map((g) => [g, Math.round(1000 * curves[g][0]) / 1000]))
  };
  console.log(crop, JSON.stringify(r));
}
fs.writeFileSync(path.join(ROOT, 'data', 'temperature_calibration.json'), JSON.stringify(out, null, 1) + '\n');
