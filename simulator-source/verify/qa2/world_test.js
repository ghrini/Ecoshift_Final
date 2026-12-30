// Usage: node verify/qa2/world_test.js <dist/deep-dive.html> [shots-dir]
// Farms outside the built-in U.S. counties: France, India, Kenya and Brazil. For each one the address is typed and picked, and the test checks
// that weather and soil are asked for at the farm's own point, that no dollars or bushels appear anywhere, and that the Results line names
// the real sources. Also: the fallback note when the server does not answer, a rice field in an imported file, and a field under an acre.
// The server is faked here (every /api call is intercepted). The weather sent back is a test fixture: the page's own Story County series with
// the rain moved into each place's rainy months, so the planting month can be checked. It is not data about these places.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const file = process.argv[2], shots = process.argv[3];
global.window = global;
require(path.join(__dirname, '..', '..', 'src', 'climate.js'));
const BASE = global.FS.data.climate;
let bad = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) bad++; };

function fixture(lat, lon, wetMonths) {
  const month = []; for (let d = 0; d < 365; d++) month.push(new Date(Date.UTC(2026, 10, 16) + d * 864e5).getUTCMonth() + 1);
  const seasons = {};
  for (const y of BASE.meta.years) {
    const s = BASE.seasons[y], o = { tmax: s.tmax.slice(), tmin: s.tmin.slice(), rain: s.rain.slice(), et0: s.et0.slice() };
    if (wetMonths) o.rain = o.rain.map((r, d) => (wetMonths.includes(month[d]) ? 80 + (r % 40) : 2));   // tenths of a mm
    seasons[y] = o;
  }
  return { meta: { ...BASE.meta, lat, lon, short: 'NASA POWER', source: 'NASA POWER daily weather' }, seasons };
}
const FARMS = [
  { name: 'Chartres', country: 'France', cc: 'FR', lat: 48.4439, lon: 1.489, wet: null, src: /48\.44° N, 1\.49° E/, planting: /^$/, season: /^\d{4}$/ },
  { name: 'Ludhiana', country: 'India', cc: 'IN', lat: 30.901, lon: 75.857, wet: [7, 8, 9], src: /30\.90° N, 75\.86° E/, planting: /15 July \(from your farm's rain record\)/, season: /^\d{4}(-\d\d)?$/ },
  { name: 'Nakuru', country: 'Kenya', cc: 'KE', lat: -0.303, lon: 36.08, wet: [3, 4, 5, 6], src: /0\.30° S, 36\.08° E/, planting: /15 March \(from your farm's rain record\)/, season: /^\d{4}$/ },
  { name: 'Sorriso', country: 'Brazil', cc: 'BR', lat: -12.543, lon: -55.711, wet: [10, 11, 12, 1, 2, 3, 4], src: /12\.54° S, 55\.71° W/, planting: /15 October \(from your farm's rain record\)/, season: /^\d{4}-\d\d$/ },
];
const soil = { name: 'SoilGrids estimate: 45% clay, 30% sand', awcMmPerM: 140, drainage: 'Somewhat poorly drained', drainageEstimated: true, hydgrp: '', slopePct: 2, source: 'soilgrids' };

async function world(browser, farm, opt = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage(), calls = [], errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.route('**/*', async (route) => {
    const req = route.request(), u = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (u.host === 'photon.komoot.io') return json({ features: [{ geometry: { coordinates: [farm.lon, farm.lat] }, properties: { name: farm.name, country: farm.country, countrycode: farm.cc } }] });
    if (u.host !== 'ecoshift.test') return route.abort();
    if (u.pathname === '/') return route.fulfill({ contentType: 'text/html', body: fs.readFileSync(path.resolve(file)) });
    if (u.pathname.startsWith('/api/')) {
      const body = req.postData() ? JSON.parse(req.postData()) : null;
      calls.push({ path: u.pathname, query: Object.fromEntries(u.searchParams), body });
      if (u.pathname === '/api/fieldconditions' && body.point) {
        if (opt.down) return json({ error: 'Could not get the weather for your farm: NASA POWER returned 503.' }, 502);
        return json({ point: [farm.lon, farm.lat], us: false, county: '', state: '', climate: fixture(farm.lat, farm.lon, farm.wet), soils: { north: soil, creek: soil, west: soil, south: soil }, normalYield: null, ai: null, sources: ['Weather: test fixture.'], gaps: [] });
      }
      if (u.pathname === '/api/fieldconditions') {
        const fields = {}; body.fields.forEach((f) => { fields[f.id] = { name: f.name, acres: 1, soil, terrain: null }; });
        return json({ us: false, state: '', county: '', center: [farm.lon, farm.lat], climate: fixture(farm.lat, farm.lon, farm.wet), fields, normalYield: null, sources: [], gaps: [] });
      }
      if (u.pathname === '/api/outlook') {
        const today = '2026-07-10', day = (i) => ({ date: new Date(Date.parse(today) + i * 864e5).toISOString().slice(0, 10), tmax: 24, tmin: 12, rain: 0, et0: 4 });
        return json({ today, seasonStart: u.searchParams.get('start') ? '2026-' + u.searchParams.get('start') : '2025-11-16', observed: [], forecast: Array.from({ length: 16 }, (_, i) => day(i)), extended: [], sources: ['test forecast'] });
      }
      return json({ error: 'off in this test' }, 503);
    }
    return route.fulfill({ status: 404, body: '' });
  });
  await page.goto('http://ecoshift.test/'); await page.waitForTimeout(800);
  return { ctx, page, calls, errs };
}
async function setUp(page, farm) {
  await page.click('#fs-q-next'); await page.click('#fs-q-next');   // welcome, name
  await page.fill('#fs-q-addr', farm.name);
  await page.waitForSelector('#fs-q-hit-0'); await page.click('#fs-q-hit-0');
  const status = await page.textContent('#fs-q-geo');
  const note = (await page.isVisible('#fs-q-plantrow')) ? await page.textContent('#fs-q-plantnote') : '';
  await page.click('#fs-q-next');
  for (let i = 0; i < 20 && (await page.textContent('#fs-q-title')) !== 'Your Farm, In Short'; i++) await page.click('#fs-q-skip');
  await page.click('#fs-q-next'); await page.waitForTimeout(1500);
  return { status, note };
}
// everything a farmer can read in the panels, with every fold open
const readAll = (page) => page.evaluate(() => {
  document.querySelectorAll('#fs-app details, #fs-outlook details').forEach((d) => { d.open = true; });
  const out = [];
  const tabs = Array.from(document.querySelectorAll('.fs-side-tabs [role="tab"]'));
  tabs.forEach((t) => { t.click(); out.push(document.getElementById('fs-app').innerText); });
  tabs[0].click();
  out.push(document.getElementById('fs-outlook').innerText, document.getElementById('fs-foot').innerText);
  return out.join('\n');
});
const money = (t) => (t.match(/.{0,50}(\$\s?\d|\bbu\b|bu\/acre|[Bb]ushels?(?! are not)).{0,30}/g) || []).filter((m) => !/not shown/.test(m));

(async () => {
  const browser = await chromium.launch();
  for (const farm of FARMS) {
    console.log('--- ' + farm.name);
    const { ctx, page, calls, errs } = await world(browser, farm);
    const s = await setUp(page, farm);
    ok(/weather and soil for your own spot/.test(s.status) && /never U\.S\. prices/.test(s.status) && !/County/.test(s.status), 'location step: ' + s.status);
    ok(Math.abs(farm.lat) >= 23.5 || /tropics.*rains/.test(s.note), 'tropics note: ' + s.note);
    const c = calls.filter((x) => x.path === '/api/fieldconditions');
    ok(c.length === 1 && Math.abs(c[0].body.point.lat - farm.lat) < 0.001 && Math.abs(c[0].body.point.lon - farm.lon) < 0.001, 'weather and soil asked for at the farm: ' + JSON.stringify(c[0] && c[0].body.point));
    ok(!calls.some((x) => x.path === '/api/localfit'), 'no county fit');
    const line = await page.textContent('#fs-analysis .fs-src-line');
    ok(farm.src.test(line) && /^Weather: NASA POWER at your farm/.test(line) && /Soil: ISRIC SoilGrids/.test(line), 'sources line: ' + line);
    if (farm.wet) ok(farm.planting.test(line), 'planting date comes from the rains: ' + line);
    const st = await page.evaluate(() => ({ years: FS.data.climate.meta.years, shift: FS.data.climate.meta.shiftDays || 0, season: FS.calendar.seasonName(2011), week0: FS.store.get().current.weeks[0].date,
      harvest: FS.store.get().current.summary.events.filter((e) => e.type === 'harvest')[0], pct: FS.store.get().current.summary.fields.north.yieldPctOfNormal, note: !!FS.dataNotice() }));
    ok(farm.season.test(st.season), 'season name ' + st.season + ', shift ' + st.shift + ' days, first week ' + st.week0 + ', ' + st.years.length + ' seasons');
    ok(!st.note && st.pct > 0, 'no fallback note; north field ' + st.pct + '% of a normal crop; ' + (st.harvest && st.harvest.text));
    await page.click('.fs-side-tabs [role="tab"]:nth-child(2)');
    for (const q of ['where does the data come from', 'compare', 'what is the safest option', 'how much money will i make', 'what if 2012 happens again']) { await page.fill('#fs-chat textarea, #fs-chat input[type="text"]', q); await page.keyboard.press('Enter'); await page.waitForTimeout(500); }
    const chat = await page.textContent('#fs-chat-list');
    ok(chat.includes(line), 'the chat names the same sources');
    await page.click('#fs-ol-toggle'); await page.waitForTimeout(1500);
    const text = await readAll(page);
    ok(money(text).length === 0, 'no dollars or bushels: ' + money(text).slice(0, 4).join(' | '));
    ok(!/National Weather Service/.test(text) && /your national weather service/.test(text), 'no U.S. weather service');
    ok(!/fall nitrogen|fall anhydrous/.test(await page.textContent('#fs-outlook')), 'no U.S. fall-nitrogen rule');
    ok(/Percent of a normal crop/.test(await page.textContent('#fs-outlook')), 'next harvest in percent of a normal crop');
    const o = calls.filter((x) => x.path === '/api/outlook')[0];
    ok(o && Math.abs(+o.query.lat - farm.lat) < 0.001 && Math.abs(+o.query.lon - farm.lon) < 0.001, 'forecast at the farm');
    await page.getByRole('button', { name: /Field Conditions/ }).first().click().catch(() => {}); await page.waitForTimeout(600);
    const live = calls.filter((x) => x.path === '/api/liveconditions')[0];
    ok(live && live.body.fields.every((f) => Math.abs(f.ring[0][1] - farm.lat) < 0.03 && Math.abs(f.ring[0][0] - farm.lon) < 0.03), 'Field Conditions squares are at the farm');
    const health = calls.filter((x) => x.path === '/api/fieldhealth')[0];
    ok(health && Object.keys(health.body.normalYield).length === 0, 'no U.S. yield guide sent');
    ok(errs.length === 0, 'no page errors: ' + errs.join(' | '));
    if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.click('#fs-ol-toggle'); await page.evaluate(() => { scrollTo(0, 0); document.querySelectorAll('#fs-app details').forEach((d) => { d.open = false; }); }); await page.screenshot({ path: path.join(shots, farm.name + '.png') }); }
    await ctx.close();
  }

  console.log('--- server does not answer');
  {
    const { ctx, page, errs } = await world(browser, FARMS[0], { down: true });
    await setUp(page, FARMS[0]);
    const note = await page.textContent('#fs-data-note');
    ok(await page.isVisible('#fs-data-note') && /County.*weather and soils.*not your farm's.*503/.test(note), 'plain fallback note: ' + note);
    await page.click('#fs-ol-toggle'); await page.waitForTimeout(1200);
    ok(/next-harvest table is left out/.test(await page.textContent('#fs-outlook')) && !(await page.$('.fs-ol-harvest')), 'harvest table hidden');
    const text = await readAll(page);
    ok(money(text).length === 0, 'still no dollars: ' + money(text).slice(0, 3).join(' | '));
    ok(errs.length === 0, 'no page errors: ' + errs.join(' | '));
    await ctx.close();
  }

  console.log('--- smallholder file with rice and wheat');
  {
    const farm = FARMS[1], { ctx, page, calls, errs } = await world(browser, farm);
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    const square = (i, side) => { const x = farm.lon + i * 0.002, y = farm.lat, d = side / 111320; return [[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]; };
    const feat = (name, crop, i, side) => ({ type: 'Feature', properties: { name, crop }, geometry: { type: 'Polygon', coordinates: [square(i, side)] } });
    const gj = JSON.stringify({ type: 'FeatureCollection', features: [feat('Home plot', 'maize', 0, 35), feat('Paddy', 'rice', 1, 64), feat('Upper', 'wheat', 2, 50), feat('Scented', 'lavender', 3, 40)] });
    await page.evaluate((t) => FS.fieldImport.importText(t, 'plots.geojson'), gj); await page.waitForTimeout(1500);
    const f = await page.evaluate(() => FS.data.farm.fields.map((x) => ({ name: x.name, acres: x.acres, crop: x.lastCrop, other: x.otherCrop || '', lib: !!x.lib })));
    ok(f.length === 4 && f.some((x) => x.acres < 0.5 && x.crop === 'maize' && x.lib) && f.filter((x) => x.lib).map((x) => x.crop).sort().join() === 'maize,rice,wheat_spring' && f.filter((x) => x.other).map((x) => x.other).join() === 'lavender', 'imported: ' + JSON.stringify(f));
    const res = await page.textContent('#fs-analysis');
    ok(/Scented: lavender, not modelled yet/.test(res) && !/Paddy: rice, not modelled/.test(res) && /Paddy.*then|Paddy.*\(rice/.test(res), 'Results model rice and wheat and say lavender is not modelled');
    ok(/Lavender · not modelled yet/.test(await page.textContent('#fs-view-panel')), 'the unmodelled field stays on the map');
    ok(/rule of thumb/.test(res), 'without the crop files the planting dates are said to be a rule of thumb');
    ok(await page.evaluate(() => FS.engine.compare(FS.data.farm.fields.filter((x) => x.otherCrop)[0].id).length === 0), 'no plans compared for it');
    ok(await page.evaluate(() => FS.engine.compare(FS.data.farm.fields.filter((x) => x.name === 'Paddy')[0].id).length > 5), 'rice field has crops to compare');
    const text = await readAll(page);
    ok(money(text).length === 0, 'no dollars or bushels: ' + money(text).slice(0, 4).join(' | '));
    await page.getByRole('button', { name: /Field Conditions/ }).first().click().catch(() => {}); await page.waitForTimeout(600);
    const health = calls.filter((x) => x.path === '/api/fieldhealth')[0];
    ok(health && health.body.fields.map((x) => x.crop).sort().join() === 'corn,lavender,rice,wheat', 'field health is told the real crops: ' + (health && health.body.fields.map((x) => x.crop).join()));
    ok(errs.length === 0, 'no page errors: ' + errs.join(' | '));
    if (shots) await page.screenshot({ path: path.join(shots, 'smallholder.png') });
    await ctx.close();
  }
  await browser.close();
  console.log(bad ? bad + ' FAILED' : 'all passed');
  process.exit(bad ? 1 : 0);
})();
