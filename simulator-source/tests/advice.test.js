'use strict';
// Run with: node --test tests/advice.test.js
// The comparison sentence, the counts, the printable plan and the farmer's own yields.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
global.window = global;
const stored = {};
global.localStorage = { getItem: (k) => (k in stored ? stored[k] : null), setItem: (k, v) => { stored[k] = String(v); }, removeItem: (k) => { delete stored[k]; } };
const SRC = path.join(__dirname, '..', 'src');
for (const f of ['data', 'climate', 'store', 'calendar', 'units', 'croplib', 'engine', 'ownyields', 'compare', 'printplan']) require(path.join(SRC, f + '.js'));
const cropdata = require(path.join(__dirname, '..', '..', 'cropdata.js'));
const clone = (o) => JSON.parse(JSON.stringify(o));
// the money gates, as analysis.js sets them on the page
FS.moneyOk = () => FS.engine.site().us !== false;
FS.absMoneyOk = () => { const s = FS.engine.site(); return s.us !== false && (!s.state || s.state === 'IA'); };

const CLIMATE = clone(FS.data.climate);       // real Story County weather stands in for the farm's own: the wording and the sums are under test
const DEFAULT_FIELDS = FS.data.farm.fields.map((f) => ({ id: f.id, name: f.name, acres: f.acres, lastCrop: f.lastCrop }));
const run = () => { FS.store.get().farm = FS.data.farm; FS.store.get().controls = clone(FS.data.initialControls); return FS.actions.runSimulation('test'); };
const example = () => { FS.data.climate = clone(CLIMATE); FS.lib.setData(null); assert.equal(FS.engine.setFarm({ site: 'story-ia', fields: DEFAULT_FIELDS }).ok, true); return run(); };
let DATA;
// Nakuru's own temperatures (tests/fixtures, NASA POWER), with the Story County rain and evaporation: a crop that cannot ripen on the weather
// given gets no figures at all, so the temperatures have to be the farm's
function nakuruWeather() {
  const w = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, 'fixtures', 'power_nakuru.json.gz'))));
  const out = { meta: Object.assign({}, CLIMATE.meta, w.meta), seasons: {} };
  for (const y of out.meta.years) out.seasons[y] = Object.assign({ rain: CLIMATE.seasons[y].rain, et0: CLIMATE.seasons[y].et0 }, w.seasons[y]);
  return out;
}
function nakuru(noPrices) {
  const d = clone(DATA);
  if (noPrices) Object.values(d.crops).forEach((c) => { if (c.fao) c.fao.price = []; });
  FS.data.climate = clone(CLIMATE); FS.lib.setData(d);
  assert.equal(FS.engine.setFarm({ site: 'story-ia', library: true, count: 1, lat: -0.303, lon: 36.08, us: false, state: 'XX', climate: nakuruWeather(), fields: [{ id: 'north', lastCrop: 'maize', crops: ['maize', 'beans'] }] }).ok, true);
  return run();
}
test.before(async () => { DATA = await cropdata.cropData(-0.303, 36.08, Object.keys(cropdata.CROPS), 'KE'); });

test('U.S. example farm: the sentence compares dollars in a typical year', () => {
  const r = example(), c = FS.advice.compare('creek', r);
  assert.equal(c.kind, 'current');
  assert.match(c.sentence, /^Your current plan did best of the options tried on Creek 40: the next best, cereal rye then soybeans, would earn about \$\d+ less per acre in a typical year\.$/);
  const items = FS.engine.finance('creek', r.inputs).items, mid = (p) => items.find((x) => x.plan === p).net.median;
  assert.equal(Number(c.sentence.match(/\$(\d+)/)[1]), Math.round(mid('soy') - mid('rye-soy')), 'the figure is the difference of the typical seasons');
});

test('counts come from the 44 replayed seasons', () => {
  const r = example(), s = FS.advice.stats('west', 'corn', r.inputs);
  const pct = FS.engine.seasons('west', r.inputs).current.pct, net = FS.engine.finance('west', r.inputs).items.find((x) => x.plan === 'corn').net;
  assert.equal(s.n, 44);
  assert.equal(s.below, pct.filter((p) => Math.round(p) < 80).length);
  assert.equal(s.losses, net.lossSeasons);
  assert.equal(Math.round(s.worst), Math.round(Math.min(...pct)));
  assert.equal(FS.advice.countsText(s), `below 80% of normal in ${s.below} of 44 years; a loss in ${s.losses}; worst year ${s.worstYear}, ${Math.round(s.worst)}% of normal`);
});

test('outside the U.S. without a price: the sentence is in percent of a normal harvest', () => {
  const r = nakuru(true), c = FS.advice.compare('north', r);
  assert.match(c.sentence, /normal|judged on water alone/);
  assert.doesNotMatch(c.sentence, /\$|KES|\bprofit about|earn about/);
  const s = FS.advice.stats('north', c.current, r.inputs);
  assert.equal(s.losses, null); assert.equal(s.money, null);
  if (c.altStats) assert.equal(s.n, c.altStats.n, 'both plans are counted over the same seasons');
});

test('outside the U.S.: lower sales are said, and profit only with the farmer\'s own costs', () => {
  let c = FS.advice.compare('north', nakuru(false));
  assert.equal(c.kind, 'water');
  assert.match(c.sentence, /would fall below 80% of a normal harvest in \d+ of \d+ years instead of \d+, and sell for about KES [\d,]+ (more|less) per hectare before costs\. We only model water here, so we do not call it better\.( Our temperature check doubts [^.]*\.)?$/);
  FS.lib.inputs.cost = Object.fromEntries(Object.keys(FS.lib.CROPS).map((id) => [id, 50000]));
  c = FS.advice.compare('north', run());
  assert.match(c.sentence, /KES [\d,]+ (more|less) per hectare in a typical year/);
  assert.notEqual(c.currentStats.losses, null);
  FS.lib.inputs.cost = {};
});

test('print view: farm, fields, both plans, counts, assumptions, limits and the adviser line', () => {
  let r = example();
  let h = FS.printPlan.html(r);
  for (const w of ['Example farm', 'North 80', 'Creek 40', 'West 40', 'South 120', 'Current plan', 'Next best option', 'Typical year', 'Worst year', 'Years below 80%', 'Years with a loss', 'Profit, typical year per acre',
    'Assumptions', 'Prices: corn $4.60', 'Irrigation: none', 'Planting dates:', 'Data Sources', 'What EcoShift Can\'t Do Yet', 'Prepared with EcoShift. Talk it over with your adviser before you plant.']) assert.ok(h.includes(w), w);
  assert.ok(h.includes(FS.advice.compare('creek', r).sentence));
  assert.equal((h.split('What EcoShift Can\'t Do Yet')[1].split('</ul>')[0].match(/<li>/g) || []).length, 4);
  r = nakuru(true);
  h = FS.printPlan.html(r);
  assert.doesNotMatch(h, /\$|Profit,|Years with a loss|Sales before costs/);
  assert.match(h, /maize: no price/);
});

test('own yields: stored per field, set beside the model, and used only when chosen', () => {
  example();
  const O = FS.own;
  const said = (y) => FS.data.economics.normalYield.corn * FS.engine.yearPct('creek', 'corn', y) / 100 * FS.units.BUSHEL_KG.corn / 1000 * FS.units.AC_PER_HA;
  assert.equal(O.add('creek', { year: 2011, crop: 'corn', t: said(2011) }).ok, true);
  assert.equal(O.add('creek', { year: 2012, crop: 'corn', t: said(2012) * 2 }).ok, true);
  let c = O.check('creek');
  assert.equal(c.summary, 'In your 2 years, the model was within 15% in 1.');
  assert.ok(Math.abs(c.rows[0].said - said(2011)) < 1e-9);
  assert.equal(O.add('creek', { year: 2011, crop: 'corn', t: 0 }).ok, false);
  O.setUse('creek', 'corn', true);
  assert.equal(O.used('creek', 'corn'), false, 'two years are not enough');
  O.add('creek', { year: 2011, crop: 'corn', t: 9 });          // replaces the first 2011 entry
  assert.equal(O.list('creek').length, 2);
  O.add('creek', { year: 2013, crop: 'corn', t: 9 });
  const before = FS.engine.finance('creek', FS.data.initialControls).items.find((x) => x.plan === 'corn-corn').net.median;
  assert.equal(O.used('creek', 'corn'), false, 'never used without being chosen');
  const northCorn = () => FS.engine.finance('north', FS.data.initialControls).items.find((x) => x.plan === 'corn-corn').net.median, north = northCorn();
  O.setUse('creek', 'corn', true);
  assert.equal(northCorn(), north, 'another field keeps its own normal harvest');
  const after = FS.engine.finance('creek', FS.data.initialControls).items.find((x) => x.plan === 'corn-corn').net.median;
  assert.notEqual(after, before);
  c = O.check('creek');
  assert.ok(Math.abs(c.rows.find((x) => x.year === 2011).said - said(2011)) < 1e-9, 'the check keeps the model\'s own normal harvest');
  for (let y = 1990; y < 2000; y++) O.add('creek', { year: y, crop: 'soybean', t: 3 });
  assert.equal(O.list('creek').length, O.MAX);
  // kept in this browser under a versioned key, and a damaged store is ignored
  assert.equal(JSON.parse(stored['fieldshift.yields.v1']).v, 1);
  O.load(); assert.equal(O.list('creek').length, O.MAX); assert.equal(O.used('creek', 'corn'), true);
  stored['fieldshift.yields.v1'] = '{not json'; O.load(); assert.deepEqual(O.list('creek'), []);
  delete stored['fieldshift.yields.v1']; O.load(); FS.engine.forget();
});
