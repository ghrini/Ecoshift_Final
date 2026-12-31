'use strict';
// Run with: node --test tests/truth.test.js   (SWEEP=1 prints the table of harvests per crop and place)
// Nothing shown may be unbelievable: every harvest at six farms, no figure for a crop that will not ripen, the assumed crop when the farmer
// did not say, price and cost units, the "not in the records" note and the farmer's own average.
// Weather: NASA POWER daily series at each farm (tests/fixtures/sweep_*.json.gz, 44 seasons, fetched 31 December 2026).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
global.window = global;
const stored = {};
global.localStorage = { getItem: (k) => (k in stored ? stored[k] : null), setItem: (k, v) => { stored[k] = String(v); }, removeItem: (k) => { delete stored[k]; } };
const SRC = path.join(__dirname, '..', 'src');
for (const f of ['data', 'climate', 'store', 'calendar', 'units', 'croplib', 'engine', 'ownyields', 'compare', 'printplan', 'questionnaire']) require(path.join(SRC, f + '.js'));
const cropdata = require(path.join(__dirname, '..', '..', 'cropdata.js'));
const L = FS.lib;
const clone = (o) => JSON.parse(JSON.stringify(o));
const BASE = clone(FS.data.climate);
FS.moneyOk = () => FS.engine.site().us !== false;
FS.absMoneyOk = () => FS.moneyOk();

const FARMS = { nakuru: [-0.30, 36.08, 'KE'], ludhiana: [30.90, 75.86, 'IN'], chartres: [48.44, 1.49, 'FR'], sorriso: [-12.54, -55.71, 'BR'], temora: [-34.44, 147.53, 'AU'], story: [42.03, -93.47, 'US'] };
const DATA = {};
test.before(async () => { for (const n in FARMS) DATA[n] = await cropdata.cropData(FARMS[n][0], FARMS[n][1], Object.keys(cropdata.CROPS), FARMS[n][2]); });

// the highest national yield FAOSTAT records for each crop, any country, any year in the file
const HIGHEST = {};
for (const r of cropdata.parseCsv(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, '..', 'data', 'global', 'fao_country_yield.csv.gz'))).toString('utf8'))) HIGHEST[r.crop] = Math.max(HIGHEST[r.crop] || 0, Number(r.yield_t_ha));

const weather = (name) => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, 'fixtures', 'sweep_' + name + '.json.gz'))));
function farm(name, field, opts = {}) {
  FS.data.climate = clone(BASE);
  L.setData(DATA[name]);
  const us = FARMS[name][2] === 'US';
  const r = FS.engine.setFarm(Object.assign({ site: 'story-ia', library: true, count: 1, lat: FARMS[name][0], lon: FARMS[name][1], us, state: us ? 'IA' : 'XX', climate: weather(name), fields: [Object.assign({ id: 'north' }, field)] }, opts));
  assert.equal(r.ok, true);
  FS.store.get().farm = FS.data.farm; FS.store.get().controls = clone(FS.data.initialControls);
  return FS.actions.runSimulation('test');
}
// every library crop grown on its own at every farm: { crop: { farm: result } }
function one(name, id) {
  const usPlain = FARMS[name][2] === 'US' && (id === 'maize' || id === 'soybean');
  const run = farm(name, usPlain ? { lastCrop: id === 'maize' ? 'soybean' : 'corn', crops: [id] } : { lastCrop: id, crops: [id] });
  const x = run.summary.fields.north;
  if (!x.lib) return { iowa: true, of: x.crop, t: x.yieldBuPerAcre * FS.units.BUSHEL_KG[x.crop] / 1000 * FS.units.AC_PER_HA };
  const c = x.lib.crops[0], h = FS.engine.history('north', L.planId([id]));
  const most = c.t == null ? null : c.normal.t * Math.max(...h.pct) / 100;
  return { t: c.t, most, c, x, run };
}

test('every harvest shown at six farms is inside what FAOSTAT records, and a crop that will not ripen has none', () => {
  const table = [];
  for (const id of L.ORDER) {
    const fao = cropdata.CROPS[id].fao, top = 1.5 * HIGHEST[fao], row = [id];
    for (const name in FARMS) {
      const r = one(name, id), no = !r.iowa && FS.engine.noHarvest(id);
      if (no) {
        assert.equal(r.t, null, `${id} ${name}: harvest shown for a crop that will not ripen`);
        assert.equal(r.c.revenue, null); assert.equal(r.c.profit, null); assert.equal(r.x.yieldPctOfNormal, null);
        assert.match(r.x.lib.lines[0], /not expected to ripen here in most years \(\d+ of \d+ seasons\), so no harvest figure/);
        assert.doesNotMatch(r.x.lib.lines[0] + r.x.lib.money + r.x.lib.details[0].join(' '), /t\/ha|bu\/acre|lb\/acre|Revenue about|% of a normal/);
        assert.equal(r.x.lib.details[0].filter((d) => /Its temperature needs were met/.test(d)).length, 1, 'the reason is kept');
        assert.ok(!r.run.summary.events.some((e) => e.type === 'harvest'), `${id} ${name}: a harvest on the timeline`);
        assert.equal(FS.engine.yearPct('north', id, 2011), null);
        row.push('not expected to ripen');
        continue;
      }
      const cap = r.iowa ? 1.5 * HIGHEST[r.of === 'corn' ? 'maize' : 'soybean'] : top;
      for (const v of [r.t, r.most]) if (v != null) assert.ok(v >= 0 && v <= cap, `${id} at ${name}: ${v.toFixed(1)} t/ha, the limit is ${top.toFixed(1)}`);
      if (!r.iowa && r.c.normal) assert.ok(r.c.normal.t <= DATA[name].crops[id].limit, `${id} ${name}: normal harvest ${r.c.normal.t}`);
      row.push(r.t != null ? r.t.toFixed(2) + (r.iowa ? ' (Iowa model, ' + r.of + ')' : '') : r.c.low ? 'rain too little' : 'percent only');
    }
    table.push(row);
  }
  if (process.env.SWEEP) console.log(['crop', ...Object.keys(FARMS)].join(' | ') + '\n' + table.map((r) => r.join(' | ')).join('\n'));
});

test('Nakuru rice: the satellite-based square is far above anything Kenya records, and rice gets no harvest or revenue there', () => {
  L.setData(DATA.nakuru);
  const gdhy = L.trend(DATA.nakuru.crops.rice.gdhy);
  assert.ok(gdhy.t > 1.5 * Math.max(...DATA.nakuru.crops.rice.fao.yield.map((y) => y.t_ha)), 'the raw record reads ' + gdhy.t);
  assert.equal(L.gdhyRejected('rice'), true);
  const n = L.normalYield('rice');
  assert.equal(n.kind, 'fao'); assert.ok(n.t < 7); assert.match(n.source, /far above anything Kenya records/);
  const r = one('nakuru', 'rice');
  assert.equal(r.t, null); assert.equal(r.c.revenue, null);
  const c = FS.advice.compare('north', r.run);
  assert.match(c.sentence, /not expected to ripen here in most years/);
  assert.doesNotMatch(FS.printPlan.html(r.run), /13\.\d+ t\/ha|Typical year<\/th>/);
});

test('a national figure that is many times any other country\'s is not used', () => {
  L.setData({ crops: { millet: { limit: 4.6, fao: { yield: [{ year: 2024, t_ha: 38 }], price: [] } } }, country: { cc: 'AZ', name: 'Azerbaijan' } });
  assert.equal(L.normalYield('millet'), null);
  assert.match(L.noNormalWhy('millet'), /far above what is believable/);
});

test('crop questions skipped: the assumed crop passes the temperature check, is the country\'s largest by area, and the page says so', () => {
  const want = { nakuru: 'maize', ludhiana: 'rice', chartres: 'wheat_winter' };
  for (const name in FARMS) {
    if (name === 'story') continue;
    farm(name, { lastCrop: 'corn' });
    const a = FS.engine.assumedCrop();
    assert.ok(a, name);
    assert.equal(FS.engine.noHarvest(a.id), null, name + ' ' + a.id);
    if (want[name]) assert.equal(a.id, want[name]);
    assert.equal(a.by, 'area');
    assert.match(a.words, /You did not say what you grow, so .* is assumed where you left it out: of the crops that pass our temperature check here, it has the largest harvested area in .* \(FAOSTAT\)\. You can change it under Crops\./);
    farm(name, { lastCrop: 'unknown', crops: [a.id], assumed: a.words });
    const f = FS.data.farm.fields[0];
    assert.equal(f.assumed, a.words);
    assert.deepEqual(L.cropsOf(FS.data.initialControls.crops.plans.north), [a.id]);
    assert.ok(FS.printPlan.html(FS.store.get().current).includes('You did not say what you grow'));
  }
  // never a crop that is too cold or too hot, even when it is the country's largest
  farm('nakuru', { lastCrop: 'corn' });
  const d = clone(DATA.nakuru); d.crops.rice.fao.area = 1e9; L.setData(d);
  assert.notEqual(FS.engine.assumedCrop().id, 'rice');
});

test('the questionnaire records whether the crop questions were answered', () => {
  const Q = FS.questionnaire;
  assert.equal(Q.blank().cropsSkipped, true);
  const a = Q.blank();
  assert.match(Q.review(a).filter((r) => r.label === 'Fields')[0].value, /crop not given/);
  a.cropsSkipped = false;
  assert.equal(Q.normalize(a).cropsSkipped, false);
  assert.doesNotMatch(Q.review(a).filter((r) => r.label === 'Fields')[0].value, /crop not given/);
  const old = Q.blank(); delete old.cropsSkipped;
  assert.equal(Q.normalize(old).cropsSkipped, false, 'farms saved earlier keep their crops');
});

test('money boxes: per tonne and per hectare in local money outside the U.S., per bushel and per acre on U.S. farms', () => {
  farm('nakuru', { lastCrop: 'maize', crops: ['maize'] });
  assert.equal(DATA.nakuru.country.currency, 'KES');
  assert.equal(L.price('maize').currency, 'KES');
  assert.deepEqual([FS.units.priceUnit('maize').word, FS.units.moneyAreaWord()], ['tonne', 'hectare']);
  assert.equal(FS.units.costIn(100), 100); assert.equal(FS.units.priceIn(100, 'maize'), 100);
  assert.match(FS.store.get().current.summary.fields.north.lib.details[0].join(' '), /Price: KES [\d,]+ per tonne/);
  farm('story', { lastCrop: 'wheat_spring', crops: ['wheat_spring'] });
  assert.deepEqual([FS.units.priceUnit('wheat_spring').word, FS.units.moneyAreaWord()], ['bushel', 'acre']);
  assert.ok(Math.abs(FS.units.priceIn(5, 'wheat_spring') - 5 * 1000 / 27.2155) < 1e-9);
  assert.ok(Math.abs(FS.units.costIn(100) - 247.105) < 1e-9);
  assert.equal(FS.units.priceUnit('rice').word, 'pound');
});

test('not in the records: a note for rice in Iowa, never a block', () => {
  farm('story', { lastCrop: 'wheat_spring', crops: ['wheat_spring'] });
  const by = {}; for (const s of FS.engine.suitability('north')) by[s.id] = s;
  assert.ok(by.rice.notes.includes('Not grown in this area in the yield records (GDHY).'));
  assert.equal(by.rice.ok, true);
  for (const id of ['maize', 'soybean']) assert.deepEqual(by[id].notes.filter((n) => /GDHY/.test(n)), ['Grown here in the yield records (GDHY).'], id);
  assert.ok(!by.wheat_spring.notes.some((n) => /GDHY/.test(n)), 'no spring wheat record here, but wheat is recorded, so no note either way');
  // one empty square inside a rice area is not enough (the Ludhiana square itself has no rice or wheat record)
  assert.equal(DATA.ludhiana.crops.rice.gdhy, null);
  assert.equal(DATA.ludhiana.crops.rice.gdhyNone, false);
});

test('the next-harvest numbers use the farmer\'s own average when they chose it', () => {
  farm('nakuru', { lastCrop: 'maize', crops: ['maize'] });
  assert.equal(FS.engine.outlook({}).normal[0].own, null);
  for (const year of [2019, 2020, 2021]) FS.own.add('north', { year, crop: 'maize', t: 3 });
  FS.own.setUse('north', 'maize', true);
  assert.equal(FS.engine.outlook({}).normal[0].own, 3);
  FS.own.setUse('north', 'maize', false);
});
