'use strict';
// Run with: node --test tests/suitability.test.js
// The temperature check: which crops can grow at a place. The weather is NASA POWER daily maximum and minimum temperature at three farms
// (tests/fixtures/, 44 seasons each, fetched 30 December 2026); rain and evaporation are borrowed from Story County, because the check does
// not use them. Crop calendars and FAOSTAT rows are the repository's own files.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
global.window = global;
const SRC = path.join(__dirname, '..', 'src');
for (const f of ['data', 'climate', 'store', 'calendar', 'units', 'croplib', 'checkdata', 'checked', 'engine', 'compare']) require(path.join(SRC, f + '.js'));
const cropdata = require(path.join(__dirname, '..', '..', 'cropdata.js'));
const L = FS.lib;
const clone = (o) => JSON.parse(JSON.stringify(o));
const BASE = clone(FS.data.climate);
FS.moneyOk = () => FS.engine.site().us !== false;
FS.absMoneyOk = () => FS.moneyOk();

const FARMS = { nakuru: [-0.303, 36.08, 'KE'], ludhiana: [30.901, 75.857, 'IN'], chartres: [48.444, 1.489, 'FR'], harbin: [45.75, 126.65, 'CN'], heilongjiang: [47.25, 128.25, 'CN'] };
const DATA = {};
test.before(async () => { for (const n in FARMS) DATA[n] = await cropdata.cropData(FARMS[n][0], FARMS[n][1], Object.keys(cropdata.CROPS), FARMS[n][2]); });

function weather(name) {
  const w = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, 'fixtures', 'power_' + name + '.json.gz'))));
  const out = { meta: Object.assign({}, BASE.meta, w.meta), seasons: {} };
  for (const y of out.meta.years) out.seasons[y] = Object.assign({ rain: BASE.seasons[y].rain, et0: BASE.seasons[y].et0 }, w.seasons[y]);
  return out;
}
function farm(name, crops) {
  FS.data.climate = clone(BASE);
  L.setData(DATA[name]);
  const r = FS.engine.setFarm({ site: 'story-ia', library: true, count: 1, lat: FARMS[name][0], lon: FARMS[name][1], us: false, state: 'XX', climate: weather(name), fields: [{ id: 'north', lastCrop: crops[0], crops }] });
  assert.equal(r.ok, true);
  FS.store.get().farm = FS.data.farm; FS.store.get().controls = clone(FS.data.initialControls);
  const run = FS.actions.runSimulation('test');
  const by = {};
  for (const s of FS.engine.suitability('north')) by[s.id] = s;
  const offered = [].concat(...FS.engine.compare('north').filter((c) => !c.isCurrent).map((c) => L.cropsOf(c.plan).slice(0, 1)));
  return { by, offered, run };
}

test('the thresholds in the code are the ones in data/global/crop_temperatures.csv', () => {
  const rows = cropdata.parseCsv(fs.readFileSync(path.join(__dirname, '..', 'data', 'global', 'crop_temperatures.csv'), 'utf8'));
  assert.deepEqual(rows.map((r) => r.crop).sort(), Object.keys(L.CROPS).sort(), 'every crop has a row');
  const num = (v) => (v === '' ? undefined : Number(v));
  for (const r of rows) {
    const t = L.TEMPS[r.crop];
    if (r.verified !== 'yes') { assert.equal(t, undefined, r.crop + ' is not verified, so it must not be checked'); continue; }
    assert.ok(t, r.crop);
    if (t.gdd) { assert.equal(t.gdd, num(r.degree_days), r.crop); assert.equal(t.base, num(r.base_c), r.crop); assert.equal(t.upper, num(r.upper_c), r.crop); }
    assert.equal(t.min, num(r.mean_min_c), r.crop + ' min');
    assert.equal(t.max, num(r.mean_max_c), r.crop + ' max');
    assert.equal(t.longest, num(r.longest_days), r.crop + ' longest');
    assert.equal(t.shortest, num(r.shortest_days), r.crop + ' shortest');
    assert.deepEqual(t.frost, r.frost_early_c === '' ? undefined : [num(r.frost_early_c), num(r.frost_later_c)], r.crop + ' frost');
    if (t.heat) assert.equal(t.heat, num(r.heat_flowering_c), r.crop + ' heat');
    const w = {};
    if (r.calibrated_mean_min_c !== '') w.min = num(r.calibrated_mean_min_c);
    if (r.calibrated_mean_max_c !== '') w.max = num(r.calibrated_mean_max_c);
    if (r.calibrated_degree_days !== '') w.gdd = num(r.calibrated_degree_days);
    if (r.calibrated_frost_early_c !== '') w.frost = [num(r.calibrated_frost_early_c), num(r.calibrated_frost_later_c)];
    assert.deepEqual(t.wide || {}, w, r.crop + ' calibrated');
  }
});

test('Nakuru highlands: rice is left out as too cold, with a count; maize is allowed', () => {
  const f = farm('nakuru', ['maize', 'beans']);
  assert.equal(f.by.rice.ok, false);
  assert.equal(f.by.rice.label, 'too cold here');
  assert.match(f.by.rice.reason, /^Its temperature needs were met in \d+ of \d+ past seasons/);
  assert.match(f.by.rice.reason, /at least 20 °C.*1,500 degree-days above 8 °C.*Source: /);
  assert.ok(f.by.rice.fit * 2 < f.by.rice.n && f.by.rice.n >= 40);
  assert.equal(f.by.maize.ok, true);
  assert.equal(f.by.beans.ok, true);
  assert.ok(!f.offered.includes('rice'), 'rice is not offered');
  assert.ok(f.offered.includes('potato') && f.offered.includes('sorghum'));
  const c = FS.advice.compare('north', f.run);
  assert.doesNotMatch(c.sentence, /[Rr]ice/);
});

test('Ludhiana: winter wheat and rice are allowed', () => {
  const f = farm('ludhiana', ['rice', 'wheat_winter']);
  for (const id of ['wheat_winter', 'rice', 'maize', 'potato']) assert.equal(f.by[id].ok, true, id);
});

test('near Chartres: cassava, rice and cotton are left out; wheat, barley and maize stay', () => {
  const f = farm('chartres', ['wheat_winter', 'rapeseed']);
  for (const id of ['cassava', 'rice', 'cotton']) { assert.equal(f.by[id].ok, false, id); assert.ok(!f.offered.includes(id), id + ' offered'); }
  for (const id of ['wheat_winter', 'wheat_spring', 'barley', 'maize', 'sunflower']) assert.equal(f.by[id].ok, true, id);
});

test('a crop with no verified source is not checked, and says so', () => {
  const f = farm('chartres', ['wheat_winter', 'rapeseed']);
  for (const id of ['rye', 'chickpea', 'rapeseed']) {
    assert.equal(f.by[id].checked, false, id);
    assert.equal(f.by[id].ok, true, id);
    assert.match(f.by[id].notes.join(' '), /not checked: we have no source/);
  }
});

test('not grown in the country is a note, not a block', () => {
  const f = farm('nakuru', ['maize', 'beans']);
  assert.equal(f.by.peas.ok, true);
  assert.equal(L.countryNote('maize'), '');
  L.setData({ crops: { maize: { fao: { yield: [{ year: 2024, t_ha: 1 }] } }, rice: { fao: { yield: [{ year: 2019, t_ha: 1 }] } } }, country: { cc: 'KE', name: 'Kenya' } });
  assert.equal(L.countryNote('rice'), 'Not commonly grown in Kenya (FAO records no harvest there in 2020-2024).');
});

test('the U.S. example farm keeps the Iowa model, and corn and soybeans pass the check in the Corn Belt', () => {
  FS.data.climate = clone(BASE); L.setData(null);
  assert.equal(FS.engine.setFarm({ site: 'story-ia' }).ok, true);
  assert.equal(FS.engine.suitability(FS.data.farm.fields[0].id), null, 'no temperature check on the Iowa model');
  const W = { tx: [], tn: [], years: BASE.meta.years, k: 0 };
  for (const y of BASE.meta.years) { W.tx.push(...BASE.seasons[y].tmax.map((v) => v / 10)); W.tn.push(...BASE.seasons[y].tmin.map((v) => v / 10)); }
  for (const [id, plant, length] of [['maize', 133, 137], ['soybean', 121, 126]]) {
    const r = L.temperature(W, id, [{ plant, length }]);
    assert.ok(r.ok && r.fit >= r.n - 2, id + ' ' + r.fit + '/' + r.n);
  }
});

test('the calibrated limits are the ones the calibration run wrote, and pass at least 97.5% of its sample', () => {
  const cal = require('../data/temperature_calibration.json');
  const names = { min: 'min', max: 'max', degreeDays: 'gdd', frost: 'frost' };
  for (const [crop, r] of Object.entries(cal.crops)) {
    const t = Object.assign({}, L.TEMPS[crop], L.TEMPS[crop].wide);
    for (const [k, v] of Object.entries(r.calibrated)) assert.deepEqual(t[names[k]], v, crop + ' ' + k);
    assert.ok(r.passCalibrated >= 0.975, crop + ' ' + r.passCalibrated);
  }
});

test('near Harbin: soybeans are not left out, because the yield records show them grown here', () => {
  const f = farm('harbin', ['soybean', 'maize']);
  assert.equal(f.by.soybean.ok, true);
  assert.equal(f.by.soybean.grown, true);
  assert.match(f.by.soybean.notes.join(' '), /Grown here in the yield records \(GDHY\)\./);
  assert.equal(FS.engine.noHarvest('soybean'), null);
  // a cell further north that the published limits alone would leave out
  const h = farm('heilongjiang', ['soybean', 'maize']);
  assert.equal(h.by.soybean.ok, true);
  assert.equal(h.by.soybean.grown, true);
  assert.match(h.by.soybean.caution, /^Temperature caution only\. .*2,000 degree-days/);
  assert.equal(FS.engine.noHarvest('soybean'), null);
});

test('Western Europe: winter wheat is not left out; Nakuru rice still is, its unbelievable record not counting', () => {
  const w = farm('chartres', ['wheat_winter', 'rapeseed']);
  assert.equal(w.by.wheat_winter.ok, true);
  assert.equal(w.by.wheat_winter.grown, true);
  const n = farm('nakuru', ['maize', 'beans']);
  assert.equal(L.gdhyRejected('rice'), true);
  assert.equal(L.grownHere('rice'), false);
  assert.equal(n.by.rice.ok, false);
});

test('a crop with no GDHY record anywhere is left out only when it fails in most seasons and the country does not grow it', () => {
  farm('chartres', ['wheat_winter', 'rapeseed']);
  const fail = (fit) => ({ id: 'millet', checked: true, ok: false, n: 40, fit, reason: 'R.', label: 'too cold here', notes: [] });
  L.setData({ crops: { millet: { fao: { yield: [] } }, maize: { fao: { yield: [{ year: 2024, t_ha: 1 }] } } }, country: { cc: 'KE', name: 'Kenya' } });
  assert.equal(L.verdict('millet', fail(5)).ok, false, 'fails 88% and not grown');
  assert.equal(L.verdict('millet', fail(10)).ok, true, 'fails 75%: caution only');
  assert.match(L.verdict('millet', fail(10)).caution, /Temperature caution only/);
  L.setData({ crops: { millet: { fao: { yield: [{ year: 2024, t_ha: 1 }] } } }, country: { cc: 'KE', name: 'Kenya' } });
  assert.equal(L.verdict('millet', fail(0)).ok, true, 'grown in the country: caution only');
});

test('Checked Near You: better than the trend, no better, and not checked', () => {
  const K = FS.checked;
  assert.equal(K.line('maize', { km: 42, skill: 0.151, hits: 3, lo: 0.04 }), 'Checked within 50 km for maize: better than the usual yield trend (skill +0.15) and caught 3 of the 5 worst years.');
  // a positive skill whose 95% range includes zero is not called better
  assert.equal(K.line('maize', { km: 42, skill: 0.151, hits: 3, lo: -0.05 }), 'Checked within 50 km for maize: slightly better than the usual yield trend, but within the margin of error (skill +0.15) and caught 3 of the 5 worst years. Use it to compare plans, not to predict a harvest.');
  assert.equal(K.line('wheat_winter', { km: 120, skill: -0.31, hits: 1 }), 'Checked within 120 km for winter wheat: no better than the usual yield trend here (skill −0.31), so use it to compare plans, not to predict a harvest.');
  assert.equal(K.line('potato', null), 'Not checked near you for potatoes.');
  // U.S. corn uses the county checks of the Iowa model
  const story = { us: true, lat: 42.03, lon: -93.47 };
  assert.deepEqual(K.lines(story, [{ id: 'corn' }]), ['Checked within 10 km for corn: slightly better than the usual yield trend, but within the margin of error (skill +0.08) and caught 2 of the 5 worst years. Use it to compare plans, not to predict a harvest.']);
  assert.deepEqual(K.limits(story, [{ lib: false }, { lib: true }]), []);
  assert.deepEqual(K.limits({ us: false, lat: 48, lon: 1.5 }, [{ lib: true }]), [K.OUTSIDE]);
});

test('cropdata sends the nearest scored cell of the worldwide check, within 250 km', () => {
  const t = DATA.chartres.crops.wheat_winter.tested;
  assert.ok(t && t.km <= 250 && typeof t.skill === 'number');
  assert.equal(DATA.chartres.crops.potato.tested, null);
});
