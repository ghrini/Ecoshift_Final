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
for (const f of ['data', 'climate', 'store', 'calendar', 'units', 'croplib', 'engine', 'compare']) require(path.join(SRC, f + '.js'));
const cropdata = require(path.join(__dirname, '..', '..', 'cropdata.js'));
const L = FS.lib;
const clone = (o) => JSON.parse(JSON.stringify(o));
const BASE = clone(FS.data.climate);
FS.moneyOk = () => FS.engine.site().us !== false;
FS.absMoneyOk = () => FS.moneyOk();

const FARMS = { nakuru: [-0.303, 36.08, 'KE'], ludhiana: [30.901, 75.857, 'IN'], chartres: [48.444, 1.489, 'FR'] };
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
