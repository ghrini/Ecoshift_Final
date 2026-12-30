'use strict';
// Run with: node --test tests/cropdata.test.js
// GET /api/cropdata through the real request handler, at five points on four continents, from the files in data/global/.
// The country is passed as cc=.. (or through a swapped lookup), so no network is used.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const http = require('node:http');

const ROOT = path.join(__dirname, '..', '..');
const server = require(path.join(ROOT, 'server.js'));
const cropdata = require(path.join(ROOT, 'cropdata.js'));

let base, srv;
test.before(async () => { srv = http.createServer(server.handle); await new Promise((r) => srv.listen(0, '127.0.0.1', r)); base = 'http://127.0.0.1:' + srv.address().port; });
test.after(() => srv.close());
const get = async (q) => { const r = await fetch(base + '/api/cropdata?' + q); return { status: r.status, j: await r.json() }; };

const doy = (v) => Number.isInteger(v) && v >= 1 && v <= 366;
const POINTS = [
  { name: 'Ludhiana wheat and rice', lat: 30.901, lon: 75.857, cc: 'IN', crops: ['wheat_spring', 'rice'], cur: 'INR' },
  { name: 'Nakuru maize and beans', lat: -0.303, lon: 36.08, cc: 'KE', crops: ['maize', 'beans'], cur: 'KES' },
  { name: 'Sorriso soybean', lat: -12.543, lon: -55.711, cc: 'BR', crops: ['soybean'], cur: 'BRL', gdhy: ['soybean'] },
  { name: 'Chartres winter wheat', lat: 48.444, lon: 1.489, cc: 'FR', crops: ['wheat_winter'], cur: 'EUR', gdhy: ['wheat_winter'] },
  { name: 'New South Wales wheat', lat: -34.5, lon: 147.5, cc: 'AU', crops: ['wheat_spring'], cur: 'AUD', gdhy: ['wheat_spring'] },
];
for (const p of POINTS) {
  test(p.name, async () => {
    const { status, j } = await get(`lat=${p.lat}&lon=${p.lon}&cc=${p.cc}&crops=${p.crops.join(',')}`);
    assert.equal(status, 200);
    assert.equal(j.country.cc, p.cc);
    assert.deepEqual(Object.keys(j.crops), p.crops);
    for (const c of p.crops) {
      const x = j.crops[c];
      assert.ok(x.calendar && x.calendar.rf && x.calendar.ir, c + ' calendar');
      for (const w of ['rf', 'ir']) assert.ok(doy(x.calendar[w].plant) && doy(x.calendar[w].maturity), c + ' ' + w);
      assert.ok(x.fao.yield.length >= 5 && x.fao.yield.every((r) => r.t_ha > 0), c + ' FAOSTAT yield');
      assert.ok(x.fao.price.every((r) => r.currency === p.cur && r.value > 0), c + ' price currency');
      if ((p.gdhy || []).includes(c)) assert.ok(x.gdhy && x.gdhy.yields.length === 36, c + ' GDHY');
      else if (!x.gdhy) assert.ok(x.notes.some((n) => /GDHY/.test(n)), c + ' says there is no GDHY record');
    }
    assert.ok(j.sources.some((s) => /GGCMI/.test(s)) && j.sources.some((s) => /FAOSTAT/.test(s)));
    assert.ok(j.rotation.rows.some((r) => r.verified === 'yes'));
  });
}

test('wheat means both wheats; unknown crops and missing places are refused', async () => {
  const a = await get('lat=48.444&lon=1.489&cc=FR&crops=maize,wheat');
  assert.deepEqual(Object.keys(a.j.crops), ['maize', 'wheat_spring', 'wheat_winter']);
  assert.equal((await get('lat=48.4&lon=1.4&crops=lavender')).status, 400);
  assert.equal((await get('lon=1.4')).status, 400);
});

test('a point with no data says so and borrows nothing', async () => {
  const { j } = await get('lat=0&lon=-140&cc=US&crops=maize');
  assert.equal(j.crops.maize.calendar, null); assert.equal(j.crops.maize.gdhy, null);
  assert.ok(j.warnings.some((w) => /no data for this spot/.test(w)));
});

test('crops with no published calendar have none', async () => {
  const { j } = await get('lat=48.444&lon=1.489&cc=FR&crops=lentil,chickpea,oats,rye');
  for (const c of ['lentil', 'chickpea', 'oats']) assert.equal(j.crops[c].calendar, null, c);
  assert.ok(j.crops.rye.calendar);
});

test('the country lookup is one swappable function, and its failure is reported', async () => {
  const real = cropdata.lookupCountry;
  try {
    cropdata.lookupCountry = async () => ({ cc: 'KE', name: 'Kenya' });
    const a = await get('lat=-0.303&lon=36.08&crops=maize');
    assert.equal(a.j.country.iso3, 'KEN'); assert.ok(a.j.crops.maize.fao.yield.length);
    cropdata.lookupCountry = async () => { throw new Error('down'); };
    const b = await get('lat=-0.303&lon=36.08&crops=maize');
    assert.equal(b.j.country, null); assert.equal(b.j.crops.maize.fao, null);
    assert.ok(b.j.warnings.some((w) => /could not be looked up/.test(w)));
  } finally { cropdata.lookupCountry = real; }
});
