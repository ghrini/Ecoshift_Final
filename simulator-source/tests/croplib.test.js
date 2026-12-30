'use strict';
// Run with: node --test tests/croplib.test.js
// The crop library: every crop runs a season, its coefficients are the ones in data/global/fao56_crops.csv, drought lowers the harvest by
// the FAO-33 Ky rule, the planting date is the GGCMI one, and preceding-crop effects come only from verified rows.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
global.window = global;
const SRC = path.join(__dirname, '..', 'src');
for (const f of ['data', 'climate', 'store', 'calendar', 'units', 'croplib', 'engine']) require(path.join(SRC, f + '.js'));
const cropdata = require(path.join(__dirname, '..', '..', 'cropdata.js'));
const L = FS.lib;
const clone = (o) => JSON.parse(JSON.stringify(o));
const CLIMATE = clone(FS.data.climate);        // real Story County weather stands in for the farm's own: the rules are under test, not the place
const AT = { lat: 48.444, lon: 1.489, cc: 'FR' };
let DATA;

const CSV = cropdata.parseCsv(fs.readFileSync(path.join(__dirname, '..', 'data', 'global', 'fao56_crops.csv'), 'utf8'));
const CSV_NAME = { wheat_spring: 'spring_wheat', wheat_winter: 'winter_wheat' };
const rowsOf = (id, table) => CSV.filter((r) => r.crop === (CSV_NAME[id] || id) && r.table.startsWith(table));
const nums = (s) => String(s).split(/[-/]/).map(Number);
const middle = (s) => { const a = nums(s); return (a[0] + a[a.length - 1]) / 2; };

function setFarm(crops, extra, opt = {}) {
  FS.data.climate = clone(CLIMATE);
  L.setData(DATA);
  FS.data.initialControls.crops.irrigation = opt.irrigation || 'none';
  const r = FS.engine.setFarm(Object.assign({ site: 'story-ia', library: true, count: 1, lat: AT.lat, lon: AT.lon, us: false, state: 'XX', climate: clone(CLIMATE), fields: [{ id: 'north', lastCrop: crops[0], crops }] }, extra));
  assert.equal(r.ok, true);
  return FS.data.farm.fields[0];
}
const controls = (w) => { const c = clone(FS.data.initialControls); Object.assign(c.weather, w || {}); return c; };
const run = (c) => FS.engine.run({ farm: FS.data.farm, controls: c || controls(), baseline: null });

test.before(async () => { DATA = await cropdata.cropData(AT.lat, AT.lon, Object.keys(cropdata.CROPS), AT.cc); });

test('the library holds every crop asked for', () => {
  for (const id of ['wheat_spring', 'wheat_winter', 'maize', 'rice', 'sorghum', 'millet', 'barley', 'soybean', 'groundnut', 'beans', 'peas', 'lentil', 'chickpea', 'potato', 'cassava', 'cotton', 'sunflower', 'rapeseed', 'rye', 'oats']) assert.ok(L.has(id), id);
});

for (const id of Object.keys(global.FS.lib.CROPS)) {
  test(id + ': a season runs on FAO-56 coefficients and stages, and drought lowers the harvest by the Ky rule', () => {
    const C = L.CROPS[id];
    // ---- coefficients against the CSV (cereal rye has no FAO-56 row and oats are not in the CSV)
    if (id !== 'rye' && id !== 'oats') {
      const kc = rowsOf(id, '12').filter((r) => (id === 'peas' ? /Dry/.test(r.fao_row) : id === 'chickpea' ? r.fao_row === 'Chick pea' : id === 'sorghum' ? /grain/.test(r.fao_row) : id === 'cassava' ? /year 1/.test(r.fao_row) : id === 'wheat_winter' ? /non-frozen/.test(r.fao_row) : true))[0];
      [kc.kc_ini, kc.kc_mid, kc.kc_end].forEach((v, i) => assert.ok(Math.abs(C.kc[i] - middle(v)) < 1e-9, `${id} kc[${i}] ${C.kc[i]} vs ${v}`));
      const zr = rowsOf(id, '22').filter((r) => (id === 'peas' ? /Dry/.test(r.fao_row) : id === 'chickpea' ? r.fao_row === 'Chick pea' : id === 'sorghum' ? /grain/.test(r.fao_row) : id === 'cassava' ? /year 1/.test(r.fao_row) : true))[0];
      assert.deepEqual(C.zr, nums(zr.root_depth_m)); assert.equal(C.p, Number(zr.depletion_p), id + ' p');
      const ky = rowsOf(id, '24')[0];
      assert.equal(C.ky, ky ? Number(ky.ky) : null, id + ' ky');
    }
    const table11 = { chickpea: 'lentil', rapeseed: 'sunflower', rye: 'winter_wheat', oats: 'barley' }[id] || id;
    const published = rowsOf(table11, '11').filter((r) => !/year 2/.test(r.fao_row)).map((r) => [r.init_days, r.dev_days, r.mid_days, r.late_days].map(middle));
    C.stages.forEach((row) => assert.ok(published.some((p) => p.every((v, i) => v === row[i])), `${id} stage row ${row} is in Table 11`));

    // ---- a season runs
    setFarm([id]);
    const cal = L.calendarFor(id, false, null, { month: 4, day: 28 });
    const stages = L.stagesFor(id, cal.length);
    assert.ok(Math.abs(stages.reduce((a, b) => a + b, 0) - cal.length) < 1e-6, 'stages fill the season');
    assert.equal(L.kcAt(C.kc, stages, 0), C.kc[0]);
    assert.equal(L.kcAt(C.kc, stages, stages[0] + stages[1] + 1), C.kc[1]);
    assert.ok(Math.abs(L.kcAt(C.kc, stages, cal.length) - C.kc[2]) < 1e-9);
    const r = run(), x = r.summary.fields.north;
    assert.equal(x.notModelled, null); assert.equal(x.lib.crops[0].id, id);
    assert.ok(x.yieldPctOfNormal >= 0 && x.yieldPctOfNormal <= 125);
    assert.ok(r.weeks.some((w) => w.fields.north.name === L.name(id)), 'the crop is on the timeline');
    assert.ok(!/NaN|undefined/.test(JSON.stringify([r.summary, FS.engine.compare('north', controls())])));

    // ---- the Ky rule, with and without drought
    const W = (rain) => {
      const n = 365 * 6, W_ = { tx: new Float64Array(n).fill(25), tn: new Float64Array(n).fill(12), P: new Float64Array(n), et0: new Float64Array(n).fill(4), irr: null, k: 0, years: [1, 2, 3, 4, 5, 6], year0: 2000 };
      for (let d = 0; d < n; d++) W_.P[d] = rain;
      return W_;
    };
    const soil = { awc: 150, slope: 2, kdr: 1 }, cyc = [{ id, plant: cal.plant, length: cal.length }];
    const wet = L.run(W(6), cyc, null, soil, false, 365, false).crops[0], dry = L.run(W(0.3), cyc, null, soil, false, 365, false).crops[0];
    const ky = C.ky == null ? 1 : C.ky;
    for (const c of [wet, dry]) assert.ok(Math.abs(c.ya - Math.max(0, 1 - ky * (1 - c.eta / c.etc))) < 1e-12);
    assert.ok(dry.ya < wet.ya, `${id}: dry ${dry.ya} < wet ${wet.ya}`);
    const irr = L.run(W(0), cyc, null, soil, true, 365, false).crops[0];
    assert.ok(irr.ya > 0.999, 'watered whenever needed: no shortage');
  });
}

test('planting uses the GGCMI calendar of the cell, rainfed or irrigated, and the old rule without it', () => {
  L.setData(DATA);
  for (const id of ['maize', 'wheat_winter', 'beans']) {
    const c = DATA.crops[id].calendar.rf, got = L.calendarFor(id, false, null, { month: 1, day: 1 });
    assert.equal(got.basis, 'ggcmi'); assert.equal(got.plant, c.plant); assert.equal(got.length, ((c.maturity - c.plant) % 365 + 365) % 365);
    assert.equal(L.calendarFor(id, true, null).plant, DATA.crops[id].calendar.ir.plant);
  }
  const p = FS.calendar.plantingFor('corn', AT.lat, AT.lon), d = L.dayOfDoy(DATA.crops.maize.calendar.rf.plant);
  assert.deepEqual(p, { month: d.month, day: d.day, basis: 'ggcmi' });
  assert.equal(L.calendarFor('lentil', false, null, { month: 4, day: 28 }).basis, 'rule');
  assert.equal(L.calendarFor('maize', false, 6).basis, 'farmer');
  L.setData(null);
  assert.equal(FS.calendar.plantingFor('corn', AT.lat, AT.lon).basis, 'latitude');
});

test('preceding-crop effects apply only for verified rows, each with its own comparison', () => {
  const row = (preceding_crop_group, following_crop, comparison, effect, verified, extra) => Object.assign({ preceding_crop_group, following_crop, comparison, effect: String(effect), unit: 'percent', ci_low: String(effect - 1), ci_high: String(effect + 1), conditions: 'global', paper: 'test', verified }, extra);
  const legume = 'legume pre-crop vs non-legume pre-crop', mono = 'rotation vs monoculture (same crop as the one before)';
  const rows = [row('legumes', 'maize', legume, 30, 'no'), row('any different crop', 'subsequent crop', mono, 20, 'no')];
  assert.equal(L.relative('beans', 'maize', 'wheat_spring', 'maize', rows).factor, 1, 'unverified rows are never used');
  rows[0].verified = 'yes';
  assert.equal(L.relative('beans', 'maize', 'wheat_spring', 'maize', rows).factor, 1.3);
  assert.equal(L.relative('wheat_spring', 'maize', 'beans', 'maize', rows).factor, 1 / 1.3);
  assert.equal(L.relative('wheat_spring', 'maize', 'wheat_spring', 'maize', rows).factor, 1, 'the usual rotation is the normal');
  assert.equal(L.relative('maize', 'maize', 'wheat_spring', 'maize', rows).factor, 1, 'no verified row for the same crop again');
  rows[1].verified = 'yes';
  assert.ok(Math.abs(L.relative('maize', 'maize', 'wheat_spring', 'maize', rows).factor - 1 / 1.2) < 1e-12);
  assert.match(L.rotationText('beans', 'maize', rows), /30% more/);
  assert.match(L.rotationText('beans', 'maize', []), /no published effect used for this pair/);
  const unclear = [row('legumes', 'cotton', legume, -1.3, 'yes', { ci_low: '-12', ci_high: '9.5' })];
  assert.equal(L.relative('peas', 'cotton', 'maize', 'cotton', unclear).factor, 1);
  assert.match(L.rotationText('peas', 'cotton', unclear), /no clear effect/);
  // the file in the repository: only its verified rows can be picked
  L.setData(DATA);
  for (const a of Object.keys(L.CROPS)) for (const b of Object.keys(L.CROPS)) for (const fam of ['legume', 'rotation']) {
    const h = L.effect(fam, a, b);
    if (h) { assert.equal(h.row.verified, 'yes'); assert.ok(!/Seifert|Angus|Cernay/.test(h.row.paper)); }
  }
});

test('money: the national price gives revenue; profit only with the farmer\'s own costs', () => {
  setFarm(['wheat_winter']);
  L.inputs.cost = {};
  let x = run().summary.fields.north.lib;
  assert.match(x.money, /Revenue about EUR [\d,]+ per hectare\. Costs are not known here/);
  assert.equal(x.crops[0].profit, null);
  L.inputs.cost = { wheat_winter: 500 };
  x = run().summary.fields.north.lib;
  assert.ok(Math.abs(x.crops[0].profit - (x.crops[0].revenue - 500)) < 1e-9);
  assert.match(x.money, /profit after your costs about EUR/);
  L.inputs.cost = {};
});

test('paddy rice: irrigated is taken as never short of water, rainfed rice follows its water', () => {
  const cyc = [{ id: 'rice', plant: 120, length: 150 }], soil = { awc: 150, slope: 2, kdr: 1 };
  const n = 365 * 4, W = { tx: new Float64Array(n).fill(30), tn: new Float64Array(n).fill(20), P: new Float64Array(n), et0: new Float64Array(n).fill(5), irr: null, k: 0, years: [1, 2, 3, 4], year0: 2000 };
  assert.equal(L.run(W, cyc, null, soil, true, 365, false).crops[0].ya, 1);
  assert.ok(L.run(W, cyc, null, soil, false, 365, false).crops[0].ya < 0.5);
});

test('units: metric outside the U.S., U.S. units on U.S. farms, switchable', () => {
  setFarm(['maize']);
  assert.equal(FS.units.get(), 'metric'); assert.equal(FS.units.area(2.47105), '1 ha');
  FS.units.set('us'); assert.equal(FS.units.area(80), '80 ac'); assert.equal(FS.units.yield(10, 'maize'), '159 bu/acre');
  FS.units.set('metric'); assert.equal(FS.units.prose('$100 per acre on 80 acres'), '$247 per hectare on 32 hectares');
  FS.units.set(null);
});

test('the Corn Belt farm is untouched by the library', () => {
  FS.data.climate = clone(CLIMATE); L.setData(null);
  const r = FS.engine.setFarm({ site: 'story-ia', library: true, fields: [{ id: 'north', lastCrop: 'corn' }, { id: 'creek', lastCrop: 'soybean' }] });
  assert.equal(r.ok, true);
  assert.ok(FS.data.farm.fields.every((f) => !f.lib));
});
