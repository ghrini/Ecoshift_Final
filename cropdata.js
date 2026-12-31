// GET /api/cropdata?lat=..&lon=..&crops=maize,wheat[&cc=IN]
// What is known about each crop at one point, from the files in simulator-source/data/global/ (see DATA_NOTES.md, "Global Crops"):
// GGCMI Phase 3 crop calendar and GDHY yearly yields for the 0.5 degree cell, FAOSTAT country yields and producer prices when those
// files exist, and the preceding-crop effects table. Nothing is filled in from another place: a missing value is reported as missing.
"use strict";
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const DIR = path.join(__dirname, "simulator-source", "data", "global");

// crop id (the simulator's) -> calendar file, GDHY file and FAOSTAT crop key. GGCMI has no calendar for chickpea, lentil or oats
// (cal: null): the simulator then uses its rule of thumb or the farmer's planting month, and says so.
const CROPS = {
  maize: { cal: "maize", gdhy: "maize", fao: "maize" },
  wheat_spring: { cal: "spring_wheat", gdhy: "spring_wheat", fao: "wheat" },
  wheat_winter: { cal: "winter_wheat", gdhy: "winter_wheat", fao: "wheat" },
  rice: { cal: "rice", gdhy: "rice", fao: "rice" },
  sorghum: { cal: "sorghum", fao: "sorghum" },
  millet: { cal: "millet", fao: "millet" },
  barley: { cal: "barley", fao: "barley" },
  soybean: { cal: "soybean", gdhy: "soybean", fao: "soybean" },
  groundnut: { cal: "groundnut", fao: "groundnut" },
  beans: { cal: "beans", fao: "beans" },
  peas: { cal: "peas", fao: "peas" },
  lentil: { cal: null, fao: "lentil" },
  chickpea: { cal: null, fao: "chickpea" },
  potato: { cal: "potato", fao: "potato" },
  cassava: { cal: "cassava", fao: "cassava" },
  cotton: { cal: "cotton", fao: "cotton" },
  sunflower: { cal: "sunflower", fao: "sunflower" },
  rapeseed: { cal: "rapeseed", fao: "rapeseed" },
  oats: { cal: null, fao: "oats" },
  rye: { cal: "rye", fao: "rye" },
};

/* ---------- files, read once and kept ---------- */
const cache = new Map();
function cached(name, parse) {
  const file = path.join(DIR, name);
  let st;
  try { st = fs.statSync(file); } catch { return null; }
  const have = cache.get(name);
  if (have && have.mtime === st.mtimeMs) return have.value;
  let buf = fs.readFileSync(file);
  if (name.endsWith(".gz")) buf = zlib.gunzipSync(buf);
  const value = parse(buf.toString("utf8"));
  cache.set(name, { mtime: st.mtimeMs, value });
  return value;
}
const json = (name) => cached(name, JSON.parse);

function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  const head = (rows.shift() || []).map((h) => h.replace(/^\uFEFF/, "").trim().toLowerCase());
  return rows.filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] || "").trim()])));
}

const cellKey = (lat, lon) => {
  const c = (v, max) => (Math.min(max - 0.5, Math.floor(v * 2) / 2) + 0.25).toFixed(2);
  return `${c(lat, 90)},${c(lon, 180)}`;
};

/* ---------- which country is this point in? Swap this function to use another service. ---------- */
const countryCache = new Map();
async function photonCountry(lat, lon) {
  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  if (countryCache.has(key)) return countryCache.get(key);
  const ask = async (extra) => {
    const res = await fetch(`https://photon.komoot.io/reverse?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}${extra}`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`Photon returned ${res.status}`);
    const p = ((await res.json()).features || [])[0];
    return p && p.properties && p.properties.countrycode ? { cc: String(p.properties.countrycode).toUpperCase(), name: p.properties.country || "" } : null;
  };
  const out = (await ask("")) || (await ask("&radius=500"));   // a remote point has nothing near it
  if (countryCache.size > 2000) countryCache.clear();
  countryCache.set(key, out);
  return out;
}
// two-letter code -> { iso3, name } (iso_country_codes.csv)
function isoOf(cc) {
  const rows = cached("iso_country_codes.csv", parseCsv) || [];
  const r = rows.find((x) => x.iso2 === cc);
  return r ? { iso3: r.iso3, name: r.name } : null;
}

/* ---------- FAOSTAT national yields and farm-gate prices (fao.py builds the files) ---------- */
function byCountry(name) {
  return cached(name, (text) => {
    const m = new Map();
    for (const r of parseCsv(text)) { const k = `${r.iso3}|${r.crop}`; if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
    return m;
  });
}
function faoFor(iso3, crop) {
  const ys = byCountry("fao_country_yield.csv.gz"), ps = byCountry("fao_country_price.csv.gz");
  if (!ys && !ps) return null;
  const yields = ((ys && ys.get(`${iso3}|${crop}`)) || []).map((r) => ({ year: Number(r.year), t_ha: Number(r.yield_t_ha) })).filter((r) => r.t_ha > 0);
  // a price is used only when its currency was confirmed against FAO's exchange rates
  const price = ((ps && ps.get(`${iso3}|${crop}`)) || []).filter((r) => r.currency_confirmed === "yes" && r.currency && Number(r.lcu_per_t) > 0)
    .map((r) => ({ year: Number(r.year), value: Number(r.lcu_per_t), currency: r.currency }));
  const sort = (a, b) => a.year - b.year;
  return { yield: yields.sort(sort), price: price.sort(sort) };
}

// The most a national figure can plausibly be (our own rule, DATA_NOTES.md "Plausible Harvests"): 1.5 times what only one country in twenty
// averages more than, over each country's last five years in the file. A few national figures are many times any other (FAO artefacts).
function yieldLimit(crop) {
  const ys = byCountry("fao_country_yield.csv.gz");
  if (!ys) return null;
  if (!ys.limits) ys.limits = new Map();
  if (!ys.limits.has(crop)) {
    const means = [];
    for (const [k, rows] of ys) {
      if (!k.endsWith(`|${crop}`)) continue;
      const v = rows.slice().sort((a, b) => a.year - b.year).slice(-5).map((r) => Number(r.yield_t_ha)).filter((x) => x > 0);
      if (v.length) means.push(v.reduce((a, b) => a + b, 0) / v.length);
    }
    means.sort((a, b) => a - b);
    ys.limits.set(crop, means.length ? 1.5 * means[Math.floor(0.95 * (means.length - 1))] : null);
  }
  return ys.limits.get(crop);
}
// harvested area, the mean of the years in the file (fao_area.py: the last five), in hectares; null when FAOSTAT has none
function areaFor(iso3, crop) {
  const m = byCountry("fao_country_area.csv.gz"), rows = m && m.get(`${iso3}|${crop}`);
  return rows ? rows.reduce((a, r) => a + Number(r.area_ha), 0) / rows.length : null;
}
// the currency of the country's published crop prices: the newest confirmed one of any crop
function currencyOf(iso3) {
  const m = byCountry("fao_country_price.csv.gz");
  let best = null;
  for (const crop of new Set(Object.values(CROPS).map((c) => c.fao))) {
    for (const r of (m && m.get(`${iso3}|${crop}`)) || []) if (r.currency_confirmed === "yes" && r.currency && (!best || Number(r.year) > Number(best.year))) best = r;
  }
  return best ? best.currency : "";
}
// GDHY covers this crop, but neither this square nor any of the eight around it has a yield in any year. GDHY has holes (single empty
// squares inside big farming areas), so one empty square is not enough to say the crop is not in the records here.
const GDHY_FILES = { maize: ["maize"], rice: ["rice"], soybean: ["soybean"], wheat: ["winter_wheat", "spring_wheat"] };
function gdhyNone(lat, lon, faoCrop) {
  const files = (GDHY_FILES[faoCrop] || []).map((f) => json(`gdhy_${f}.json.gz`));
  if (!files.length || files.some((g) => !g)) return false;
  for (const i of [-0.5, 0, 0.5]) for (const j of [-0.5, 0, 0.5]) {
    const key = cellKey(Math.max(-89.9, Math.min(89.9, lat + i)), ((lon + j + 540) % 360) - 180);
    if (files.some((g) => g.cells[key])) return false;
  }
  return true;
}

// GDHY records this crop (at least 10 years of values) in a square up to `reach` squares from this one: 1 = the square and the eight
// around it ("grown here"), 4 = about 200 km each way (the crop's recorded growing region, where the calibrated temperature limits
// apply). A square whose usual value is above what is believable (see yieldLimit; also 1.5 times the best year FAOSTAT records for the
// country) does not count.
const GROWN_MIN_YEARS = 10;
function gdhyWithin(lat, lon, file, limit, faoYields, reach) {
  const g = file && json(`gdhy_${file}.json.gz`);
  if (!g) return false;
  const best = (faoYields || []).reduce((a, r) => Math.max(a, r.t_ha), 0);
  const lim = Math.min(limit > 0 ? limit : Infinity, best > 0 ? 1.5 * best : Infinity);
  for (let i = -reach; i <= reach; i++) for (let j = -reach; j <= reach; j++) {
    const y = g.cells[cellKey(Math.max(-89.9, Math.min(89.9, lat + i / 2)), ((lon + j / 2 + 540) % 360) - 180)];
    const v = y ? y.filter((x) => x != null) : [];
    if (v.length < GROWN_MIN_YEARS) continue;
    const last = v.slice(-10).sort((a, b) => a - b);
    if (last[Math.floor(last.length / 2)] <= lim) return true;
  }
  return false;
}

// The nearest cell of the worldwide check (tools/validate_global.py) that was scored for this crop, within MAX_KM, or null.
const TESTED_MAX_KM = 250;
function testedNear(lat, lon, id) {
  const d = json("tested_cells.json.gz"), r = Math.PI / 180;
  let best = null;
  for (const c of (d && d.cells) || []) {
    if (c.crop !== id || c.skill == null) continue;
    const x = Math.sin((c.lat - lat) * r / 2), y = Math.sin((c.lon - lon) * r / 2);
    const km = 12742 * Math.asin(Math.min(1, Math.sqrt(x * x + Math.cos(lat * r) * Math.cos(c.lat * r) * y * y)));
    if (km <= TESTED_MAX_KM && (!best || km < best.km)) best = { km: Math.round(km), skill: c.skill, hits: c.worst5Hits, lo: c.skillCI95 ? c.skillCI95[0] : null };
  }
  return best;
}

/* ---------- preceding-crop effects ---------- */
function rotationRows() {
  return cached("rotation_effects.csv", parseCsv) || [];
}

/* ---------- the answer for one point ---------- */
async function cropData(lat, lon, ids, cc, lookup = photonCountry) {
  const key = cellKey(lat, lon), warnings = [], sources = new Set();
  let country = cc && /^[A-Za-z]{2}$/.test(cc) ? { cc: cc.toUpperCase(), name: "" } : null;
  if (!country) {
    try { country = await lookup(lat, lon); } catch (e) { warnings.push("The country of this point could not be looked up, so no country figures are included."); }
    if (!country && !warnings.length) warnings.push("No country was found for this point, so no country figures are included.");
  }
  if (country) {
    const iso = isoOf(country.cc);
    if (iso) { country.iso3 = iso.iso3; country.name = country.name || iso.name; country.currency = currencyOf(iso.iso3); }
  }
  const crops = {};
  let faoMissing = false;
  for (const id of ids) {
    const C = CROPS[id], out = { calendar: null, gdhy: null, fao: null, notes: [], limit: yieldLimit(C.fao), gdhyNone: gdhyNone(lat, lon, C.fao) };
    crops[id] = out;
    const cal = C.cal ? json(`calendar_${C.cal}.json.gz`) : null, v = cal && cal.cells[key];
    if (v) {
      const at = (name) => { const i = cal.fields.indexOf(name); return i < 0 ? null : v[i]; };
      const pair = (w, s) => { const p = at(`${w}_planting_doy${s}`), m = at(`${w}_maturity_doy${s}`); return p == null || m == null ? null : { plant: p, maturity: m }; };
      const two = cal.fields.includes("rf_planting_doy_season1"), s1 = two ? "_season1" : "";
      out.calendar = { rf: pair("rf", s1), ir: pair("ir", s1) };
      if (two) { out.calendar.rf2 = pair("rf", "_season2"); out.calendar.ir2 = pair("ir", "_season2"); }
      if (!out.calendar.rf && !out.calendar.ir) out.calendar = null;
      else {
        out.calendar.source = "GGCMI Phase 3";
        sources.add(cal.source);
      }
    }
    if (!out.calendar) out.notes.push(C.cal ? "No crop calendar for this spot." : "There is no published crop calendar for this crop in our files.");
    if (C.gdhy) {
      const g = json(`gdhy_${C.gdhy}.json.gz`), y = g && g.cells[key];
      if (y) { out.gdhy = { first: g.years[0], last: g.years[1], yields: y, unit: "t/ha" }; sources.add(g.source); }
      else out.notes.push("No yearly yield record (GDHY) for this spot.");
    } else out.notes.push("GDHY has no yield record for this crop anywhere.");
    if (country && country.iso3) {
      const f = faoFor(country.iso3, C.fao);
      if (!f) faoMissing = true;
      else {
        out.fao = f;
        f.area = areaFor(country.iso3, C.fao);
        if (!f.yield.length) out.notes.push("FAOSTAT has no national yield for this crop here.");
        if (!f.price.length) out.notes.push("FAOSTAT has no confirmed national price for this crop here.");
        if (f.yield.length || f.price.length) sources.add("FAOSTAT (FAO), national yields and producer prices, CC BY 4.0, https://www.fao.org/faostat/");
      }
    }
    out.gdhyGrown = gdhyWithin(lat, lon, C.gdhy, out.limit, out.fao && out.fao.yield, 1);
    out.gdhyRegion = out.gdhyGrown || gdhyWithin(lat, lon, C.gdhy, out.limit, out.fao && out.fao.yield, 4);
    out.tested = testedNear(lat, lon, id);
  }
  if (faoMissing) warnings.push("The FAOSTAT country files are not installed, so there are no country yields or prices.");
  if (ids.every((id) => !crops[id].calendar && !crops[id].gdhy)) warnings.push("The crop calendar and yield files have no data for this spot. Nothing from another place is used in its place.");
  return {
    point: { lat, lon }, cell: key, country, crops,
    rotation: { rows: rotationRows(), note: "Only rows marked verified=yes are used by the simulator." },
    sources: [...sources], warnings,
  };
}

function handler({ send }) {
  return async function handleCropData(req, res) {
    const q = new URL(req.url, "http://x").searchParams;
    const lat = Number(q.get("lat")), lon = Number(q.get("lon"));
    if (q.get("lat") === null || q.get("lon") === null || !(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return send(res, 400, { error: "Missing field location." });
    let asked = String(q.get("crops") || "").split(",").map((x) => x.trim()).filter(Boolean);
    asked = asked.flatMap((x) => (x === "wheat" ? ["wheat_spring", "wheat_winter"] : x === "corn" ? ["maize"] : [x]));
    const unknown = asked.filter((x) => !Object.prototype.hasOwnProperty.call(CROPS, x));
    if (unknown.length) return send(res, 400, { error: `Unknown crop: ${unknown.join(", ").slice(0, 80)}` });
    const ids = asked.length ? [...new Set(asked)] : Object.keys(CROPS);
    send(res, 200, await cropData(lat, lon, ids, q.get("cc"), module.exports.lookupCountry));
  };
}

module.exports = handler;
Object.assign(module.exports, { cropData, cellKey, parseCsv, faoFor, isoOf, CROPS, lookupCountry: photonCountry });
