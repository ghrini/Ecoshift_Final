// /api/liveconditions: what is happening on the fields now, and warnings tied to places on them.
// - Weather now, the past 7 days and the next 3: ECMWF IFS (the European weather model; ECMWF also runs Copernicus) via Open-Meteo.
// - Soil moisture: Copernicus ERA5-Land, the latest day it has (about 5 days behind), next to the ECMWF value for now.
// - Air: Copernicus Atmosphere Monitoring Service (CAMS) via Open-Meteo: fine dust (PM2.5), desert dust, UV index.
// - Soil fertility: ISRIC SoilGrids 250 m (organic carbon, total nitrogen, pH, cation exchange capacity) in the top 30 cm at a point
//   well inside each field. Copernicus has no world soil-fertility map; SoilGrids is the standard open one. These are model estimates.
// - Land cover, ponds and wet ground: ESA WorldCover 2021 (10 m, from Copernicus Sentinel-1 and Sentinel-2) inside each field and
//   150 m around it. Low spots: the Copernicus GLO-30 elevation model.
// - Burned ground, bare soil now and weak growth zones from last summer: Copernicus Sentinel-2 (fieldsat.js).
// - NASA: active-fire detections over each field (VIIRS and MODIS through NASA GIBS, fieldfire.js) confirm or soften the Sentinel-2 burn
//   warning and give a "no fire in the last two weeks" line; NASA POWER (MERRA-2) root-zone and top-soil wetness against its 2001-2025 normal.
// Every reading, warning and piece of advice carries an evidence level (fieldevidence.js): measured, satellite_indicator, model_estimate,
// possible_explanation or verify_in_field. Weather, soil moisture and air from ECMWF, ERA5-Land, MERRA-2 and CAMS are model estimates (reanalysis
// and forecast models, not a gauge or probe on the field); NASA fire detections, Sentinel-2 findings, WorldCover and the elevation model are satellite
// indicators; SoilGrids values are model estimates; a recommendation that rests on an inference says what to check first.
// Warnings are plain rules on these numbers (thresholds noted next to each); they point to the place on the field when there is one.
"use strict";

const { helpers: G } = require("./fieldgeo");
const { satellite } = require("./fieldsat");
const { fireCheck } = require("./fieldfire");
const EV = require("./fieldevidence");

const UA = { "User-Agent": "fieldshift-simulator" };
const round = (x, k = 1) => (x == null || !isFinite(x) ? null : Math.round(x * 10 ** k) / 10 ** k);
const R = Math.PI / 180;
async function getJSON(url, ms = 15000) {
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(ms) });
  if (!res.ok) throw new Error(`${new URL(url).host} returned ${res.status}`);
  return res.json();
}
// small time-limited caches: weather 15 minutes, soil a month. A failure is remembered for failMs (2 minutes), so a service
// that is down or slow is not waited on again by every request in a row.
function cache(ms, failMs = 2 * 60e3) {
  const m = new Map();
  return (key, make) => {
    const hit = m.get(key); if (hit && Date.now() - hit.t < (hit.failed ? failMs : ms)) return hit.p;
    const p = make(), e = { t: Date.now(), p }; m.set(key, e);
    p.catch(() => { e.failed = true; e.t = Date.now(); });
    if (m.size > 300) m.delete(m.keys().next().value);
    return p;
  };
}
const shortC = cache(15 * 60e3), longC = cache(30 * 24 * 3600e3);
// ISRIC SoilGrids is often down or very slow. One failed or late answer marks it as down for 10 minutes: until then every
// request skips it at once (no 12 s wait) and the page says soil fertility is unavailable right now.
const SG_TIMEOUT = 12000, SG_DOWN_MS = 10 * 60e3;
let sgDownUntil = 0, sgWhy = "";

function weatherNow(lat, lon) {
  const ll = `latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}`;
  return shortC("wx" + ll, async () => {
    const j = await getJSON(`https://historical-forecast-api.open-meteo.com/v1/forecast?${ll}&models=ecmwf_ifs025&timezone=auto&past_days=7&forecast_days=3` +
      "&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,wind_gusts_10m,soil_moisture_0_to_7cm,soil_temperature_0_to_7cm" +
      "&daily=precipitation_sum,temperature_2m_min,temperature_2m_max,wind_speed_10m_max");
    const c = j.current || {}, d = j.daily || {}, t = d.time || [], today = String(c.time || "").slice(0, 10);
    const sum = (a) => a.reduce((s, x) => s + (+x || 0), 0);
    const past = [], next = [];
    t.forEach((day, i) => { (day < today ? past : day > today ? next : []).push(i); });
    return {
      time: c.time, timezone: j.timezone, tempC: round(c.temperature_2m), rhPct: round(c.relative_humidity_2m, 0), rainNowMm: round(c.precipitation),
      windKmh: round(c.wind_speed_10m, 0), gustKmh: round(c.wind_gusts_10m, 0), soilMoist: round(c.soil_moisture_0_to_7cm, 3), soilTempC: round(c.soil_temperature_0_to_7cm),
      rainPast7Mm: round(sum(past.map((i) => d.precipitation_sum[i]))), rainNext3Mm: round(sum(next.map((i) => d.precipitation_sum[i]))),
      minNext3C: next.length ? round(Math.min(...next.map((i) => d.temperature_2m_min[i]))) : null,
      maxWindNext3Kmh: next.length ? round(Math.max(...next.map((i) => d.wind_speed_10m_max[i])), 0) : null,
      rainPast3Mm: round(sum(past.slice(-3).map((i) => d.precipitation_sum[i]))),
      // day by day, for the 7-day past + 3-day forecast chart ("when": past, today or next)
      daily: t.map((day, i) => ({ date: day, when: day < today ? "past" : day > today ? "next" : "today", rainMm: round(d.precipitation_sum[i]), minC: round(d.temperature_2m_min[i]), maxC: round(d.temperature_2m_max[i]) })),
    };
  });
}
function era5Soil(lat, lon) {
  const ll = `latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}`;
  return shortC("e5" + ll, async () => {
    const end = new Date(), start = new Date(end.getTime() - 14 * 864e5), iso = (d) => d.toISOString().slice(0, 10);
    const j = await getJSON(`https://archive-api.open-meteo.com/v1/archive?${ll}&start_date=${iso(start)}&end_date=${iso(end)}&hourly=soil_moisture_0_to_7cm,soil_moisture_7_to_28cm&models=era5_land`);
    const h = j.hourly || {}, a = h.soil_moisture_0_to_7cm || [];
    let i = a.length - 1; while (i >= 0 && a[i] == null) i--;
    return i < 0 ? null : { time: h.time[i], top7: round(a[i], 3), to28: round(h.soil_moisture_7_to_28cm[i], 3) };
  });
}
// NASA POWER (MERRA-2 model) soil wetness: GWETROOT (root zone, to about 1 m) and GWETTOP (top 5 cm), 0 = dry, 1 = saturated.
// Latest day with a value (the newest ~3 days are -999 = not yet available) against the average of the same 14-day window in 2001-2025.
// The 25-year series is one request, cached 30 days. This is a model, not SMAP or a probe in the ground.
function powerSoil(lat, lon) {
  const q = `longitude=${lon.toFixed(2)}&latitude=${lat.toFixed(2)}&community=AG&format=JSON&parameters=GWETROOT,GWETTOP`;
  const ymd = (d) => d.toISOString().slice(0, 10).replace(/-/g, "");
  const ok = (v) => v != null && v > -900;
  const lastYear = new Date().getUTCFullYear() - 1;
  return shortC("pw" + q, async () => {
    const end = new Date(), start = new Date(end.getTime() - 14 * 864e5);
    const [recent, longJ] = await Promise.all([
      getJSON(`https://power.larc.nasa.gov/api/temporal/daily/point?${q}&start=${ymd(start)}&end=${ymd(end)}`, 12000),
      longC("pwlong" + q + lastYear, () => getJSON(`https://power.larc.nasa.gov/api/temporal/daily/point?${q}&start=20010101&end=${lastYear}1231`, 12000)),
    ]);
    const r = recent.properties.parameter, days = Object.keys(r.GWETROOT || {}).filter((d) => ok(r.GWETROOT[d])).sort();
    if (!days.length) return null;
    const day = days[days.length - 1], t1 = Date.UTC(+day.slice(0, 4), +day.slice(4, 6) - 1, +day.slice(6, 8));
    const L = longJ.properties.parameter, avg = { GWETROOT: [], GWETTOP: [] };
    for (let y = 2001; y <= lastYear; y++) for (let k = 0; k < 14; k++) {
      const t = new Date(Date.UTC(y, new Date(t1).getUTCMonth(), new Date(t1).getUTCDate() - k)), key = ymd(t);
      for (const p of Object.keys(avg)) if (ok(L[p] && L[p][key])) avg[p].push(L[p][key]);
    }
    const m = (a) => (a.length > 50 ? round(a.reduce((s, x) => s + x, 0) / a.length, 2) : null);
    const w0 = new Date(t1 - 13 * 864e5);
    return { date: `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6, 8)}`, root: round(r.GWETROOT[day], 2), top: ok(r.GWETTOP && r.GWETTOP[day]) ? round(r.GWETTOP[day], 2) : null,
      avgRoot: m(avg.GWETROOT), avgTop: m(avg.GWETTOP), years: `2001-${lastYear}`, window: `${w0.toISOString().slice(5, 10)} to ${new Date(t1).toISOString().slice(5, 10)}` };
  });
}
function airNow(lat, lon) {
  const ll = `latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}`;
  return shortC("aq" + ll, async () => {
    const c = (await getJSON(`https://air-quality-api.open-meteo.com/v1/air-quality?${ll}&current=pm2_5,dust,uv_index&timezone=auto`)).current || {};
    return { time: c.time, pm25: round(c.pm2_5), dust: round(c.dust), uv: round(c.uv_index) };
  });
}
// top 30 cm, weighted by layer thickness; SoilGrids stores whole numbers (d_factor) that are divided back here
function fertility(lat, lon) {
  if (Date.now() < sgDownUntil) return Promise.reject(Object.assign(new Error(sgWhy), { sgDown: true }));
  return longC(`sg${lat.toFixed(3)},${lon.toFixed(3)}`, async () => {
    let j;
    try {
      j = await getJSON(`https://rest.isric.org/soilgrids/v2.0/properties/query?lon=${lon.toFixed(4)}&lat=${lat.toFixed(4)}` +
        "&property=soc&property=nitrogen&property=phh2o&property=cec&depth=0-5cm&depth=5-15cm&depth=15-30cm&value=mean", SG_TIMEOUT);
    } catch (e) {
      sgDownUntil = Date.now() + SG_DOWN_MS;
      sgWhy = /timeout|abort/i.test(e.message) ? `no answer within ${SG_TIMEOUT / 1000} s` : e.message;
      throw Object.assign(new Error(sgWhy), { sgDown: true });
    }
    const W = { "0-5cm": 5, "5-15cm": 10, "15-30cm": 15 }, out = {};
    for (const l of j.properties.layers) {
      let s = 0, w = 0;
      for (const d of l.depths) if (d.values.mean != null && W[d.label]) { s += d.values.mean * W[d.label]; w += W[d.label]; }
      out[l.name] = w ? s / w / (l.unit_measure.d_factor || 1) : null;
    }
    if (out.soc == null && out.phh2o == null) return null;   // water or town: no soil
    return { organicCarbonGkg: round(out.soc), nitrogenGkg: round(out.nitrogen, 2), ph: round(out.phh2o), cecCmolKg: round(out.cec) };
  });
}

// which part of the field a point is in ("north-east part"), or which side it is off
function where(f, lon, lat) {
  const b = G.bboxOf(f.ring), fx = (lon - b.x0) / (b.x1 - b.x0 || 1), fy = (lat - b.y0) / (b.y1 - b.y0 || 1);
  const ns = fy > 0.66 ? "north" : fy < 0.33 ? "south" : "", ew = fx > 0.66 ? "east" : fx < 0.33 ? "west" : "";
  const dir = ns && ew ? ns + "-" + ew : ns || ew;
  return dir ? dir : "middle";
}
const acres = (m2) => round(m2 / G.ACRE_M2, m2 < 4000 ? 2 : 1);
// distance and compass direction from the field's middle (the point well inside it), e.g. "about 180 m north-east of the field's middle"
function fromMiddle(f, lon, lat) {
  const [cx, cy] = f.center, dx = (lon - cx) * 111320 * Math.cos(cy * R), dy = (lat - cy) * 110574, d = Math.hypot(dx, dy);
  if (d < 25) return "at the field's middle";
  const dirs = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
  const dir = dirs[Math.round(((Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360) / 45) % 8];
  return `about ${d < 1000 ? Math.round(d / 10) * 10 + " m" : round(d / 1000, 1) + " km"} ${dir} of the field's middle`;
}
// rough boxes for the United States (lower 48, Alaska, Hawaii), for advice that only applies there (NRCS wetland rules)
function inUS(lon, lat) {
  if (lat >= 24.5 && lat <= 49.0 && lon >= -124.8 && lon <= -66.9) return !(lat < 31.8 && lon < -106.5 && lon > -117.2 && lat < 32.7);
  if (lat >= 51 && lat <= 71.5 && (lon <= -129.9 || lon >= 172)) return true;
  return lat >= 18.9 && lat <= 22.3 && lon >= -160.3 && lon <= -154.8;
}

// Is water likely standing in the low and wet spots now? A rule on recent rain and soil wetness (no satellite sees today's puddles here).
// Heavy rain = 25 mm or more in 7 days, or 15 mm in 3. Wet topsoil: ECMWF 0.38 or more by volume now, ERA5-Land 0.40 or more on its latest day.
// "likely" needs the evidence to agree: both models say wet topsoil, or ERA5-Land says wet and there was heavy rain (ECMWF plus heavy
// rain only when ERA5-Land has no value). One model alone, or the models disagreeing, or heavy rain alone = "possible"; else "unlikely".
// NASA MERRA-2 soil wetter than its 2001-2025 normal by 0.08 or more is listed as support (score + 1) but does not decide on its own.
function wetNow(now, e5, pw) {
  if (!now && !e5) return null;
  const why = [], pct = (v) => Math.round(v * 100);
  const heavy = !!(now && (now.rainPast7Mm >= 25 || now.rainPast3Mm >= 15));
  const ec = now && now.soilMoist != null ? now.soilMoist >= 0.38 : null, er = e5 && e5.top7 != null ? e5.top7 >= 0.4 : null;
  const pwWet = !!(pw && pw.avgRoot != null && pw.root - pw.avgRoot >= 0.08);
  const ecTxt = now && now.soilMoist != null ? `ECMWF says ${pct(now.soilMoist)}% water by volume now` : "";
  const erTxt = e5 && e5.top7 != null ? `ERA5-Land said ${pct(e5.top7)}% on ${String(e5.time || "").slice(0, 10)}` : "";
  if (now) why.push(heavy ? `heavy rain: ${now.rainPast7Mm} mm in the past 7 days` : `little rain: ${now.rainPast7Mm} mm in the past 7 days`);
  let level;
  if (ec && er) { level = "likely"; why.push(`both soil-moisture models agree the topsoil is wet (${ecTxt}; ${erTxt})`); }
  else if (er && heavy) { level = "likely"; why.push(`wet topsoil on ERA5-Land (${erTxt}) and heavy rain since`); }
  else if (ec && er == null && heavy) { level = "likely"; why.push(`wet topsoil (${ecTxt}; ERA5-Land had no value) after heavy rain`); }
  else if (ec || er) {
    level = "possible";
    why.push(ec && er === false ? `the two soil-moisture models disagree: ${ecTxt} (wet), but ${erTxt} (not wet), so standing water is only possible`
      : ec ? `only the ECMWF model says the topsoil is wet (${ecTxt}), with no heavy rain to back it up, so standing water is only possible`
      : `the two soil-moisture models disagree: ${erTxt} (wet), but ${ecTxt || "ECMWF has no value now"}, and there was no heavy rain since, so standing water is only possible`);
  } else if (heavy) { level = "possible"; why.push(`the topsoil is not saturated (${[ecTxt, erTxt].filter(Boolean).join("; ")}), but the heavy rain may still pool in low spots`); }
  else { level = "unlikely"; why.push(`topsoil not saturated (${[ecTxt, erTxt].filter(Boolean).join("; ") || "no value"})`); }
  if (pwWet) why.push(`soil wetter than normal for the time of year (NASA MERRA-2 root zone ${pw.root} against ${pw.avgRoot})`);
  const score = (heavy ? 2 : 0) + (ec || er ? 2 : 0) + (pwWet ? 1 : 0);
  return { level, score, agree: ec != null && er != null ? ec === er : null, why };
}

const dayList = (a, z) => { const o = []; for (let t = Date.parse(a); t <= Date.parse(z); t += 864e5) o.push(new Date(t).toISOString().slice(0, 10)); return o; };
function warningsFor(f, x, now, e5, month, fire, wn) {
  const W = [], name = f.name || "this field";
  // topic: water, soil, crop, fire, weather (the page groups the warnings by it); kind: what the map marks there
  // evidence: the level of the finding itself (default by kind); verify: what to check first before acting on it (added to the text unless it already says "Check")
  const DEF = { water: ["satellite_indicator", "the spot on the ground: the land-cover map is from 2021 and ponds and wet patches change"], wetland: ["satellite_indicator", "the spot on the ground: the land-cover map is from 2021 and wet patches change"],
    low: ["satellite_indicator", "the spot itself after rain, before you drive on it"], burn: ["possible_explanation", "the patch on the ground (harvest, fresh tillage or dark wet soil look alike from above)"], weak: ["satellite_indicator", "the zone on the ground, and soil-test it on its own"] };
  const add = (level, text, at, topic, kind, evidence, verify) => {
    const d = DEF[kind] || [], ev = evidence || d[0] || "satellite_indicator", vf = verify === undefined ? d[1] : verify;
    const w = Object.assign({ level, field: f.id, text: vf && !/Check /.test(text) ? `${text} Check first: ${vf}.` : text, topic: topic || "soil", evidence: ev }, vf ? { verify: vf, actionEvidence: "verify_in_field" } : {}, kind ? { kind } : {}, at ? { lon: at.lon, lat: at.lat } : {}); W.push(w); return w; };
  // month rules below are written for the north; south of the tropics the same season falls six months later
  const north = f.center[1] <= -23.5 ? ((month + 5) % 12) + 1 : month;
  const wet = wn ? wn.level === "likely" : (now && (now.soilMoist >= 0.38 || now.rainPast7Mm >= 25)) || (e5 && e5.top7 >= 0.4);
  const WCMAP = "the ESA WorldCover 2021 land-cover map (from Sentinel satellites)", us = inUS(f.center[0], f.center[1]);
  // a pond or wetland outside the field but inside its outline sits in a hole cut out of it
  const off = (p) => (f.holes.some((h) => G.inField({ ring: h, holes: [] }, p.lon, p.lat)) ? `in the area cut out of the ${where(f, p.lon, p.lat)} part of ${name}` : null);
  for (const p of (x.cover && x.cover.water) || []) {
    const sz = `about ${acres(p.areaM2)} acres (${p.areaM2.toLocaleString("en-US")} m²)`, hole = p.inside ? null : off(p);
    if (p.kind === "water" && p.inside) add("warn", `Open water, ${sz}, in the ${where(f, p.lon, p.lat)} part of ${name} on ${WCMAP}. Crops can't grow under water, so that patch is better left out of the plan; keeping sprayers, manure and fertiliser back from the water's edge protects it (${us ? "check the setback distance your state and the product label require" : "check the setback distance the rules here and the product label require"}).`, p, "water", "water");
    else if (p.kind === "water") add("info", `A pond or stream, ${sz}, ${hole || `just off the ${where(f, p.lon, p.lat)} side of ${name}`}, on ${WCMAP}. Runoff and spray drift from this edge reach it: a grass buffer strip along it keeps the water clean${us ? " and often qualifies for conservation cost-share" : ""}.`, p, "water", "water");
    else if (p.inside) add("warn", `Wet ground (wetland on ${WCMAP}), ${sz}, in the ${where(f, p.lon, p.lat)} part of ${name}. Expect planting delays there in wet springs; planting it last, or leaving it in grass, saves time and seed.` + (us ? " In US farm programs, draining or cropping a wetland can break the wetland conservation rules: check with your NRCS office first." : " Draining or cropping a wetland is often restricted: check the local rules first."), p, "water", "wetland");
    else add("info", `Wetland, ${sz}, ${hole || `beside the ${where(f, p.lon, p.lat)} side of ${name}`}, on ${WCMAP}. It holds water in wet spells; keep chemicals back from it.`, p, "water", "wetland");
  }
  const lows = ((x.terrain && x.terrain.lowSpots) || []).filter((s) => s.areaM2 >= 1500);
  lows.forEach((s, i) => {
    const num = lows.length > 1 ? ` (low spot ${i + 1} of ${lows.length})` : "";
    add(wet ? "warn" : "info", `Low, flat spot${num} of about ${acres(s.areaM2)} acres in the ${where(f, s.lon, s.lat)} part of ${name}, ${fromMiddle(f, s.lon, s.lat)} (Copernicus elevation model).` +
      (wet ? ` The weather models say ${now ? now.rainPast7Mm : "?"} mm of rain fell in the past week and the topsoil is wet, so water may well be standing there now (a model estimate, not seen): keeping heavy machinery off for a few dry days protects the soil you have built up.` : wn && wn.level === "possible" ? " Water gathers there after heavy rain, and the models say the soil may be wet now: puddles are possible." : " Water gathers there after heavy rain."), s, "water", "low", wet || (wn && wn.level === "possible") ? "model_estimate" : "satellite_indicator");
  });
  const sat = x.satellite || {};
  const fd = fire && fire.days || [], sat1 = sat.burn, effects = "Burning crop residue sends most of its nitrogen and sulfur into the air and burns off organic matter, so the soil there is less fertile and bare to wind and water erosion. If it was burned, plan extra nitrogen, test the soil, and next time leave or work in the residue.";
  for (const p of (sat1 && sat1.patches) || []) {
    const sz = `about ${acres(p.areaM2)} acres, in the ${where(f, p.lon, p.lat)} part of ${name}`, win = `between ${sat1.from} and ${sat1.to}`;
    if (fd.length) {
      const names = [...new Set(fd.flatMap((d) => d.sensors))].join(" and ");
      add("warn", `Burned ground, ${sz}, supported by satellite fire detections: NASA ${names} saw active fire over this field on ${fd.map((d) => d.date).join(", ")} (NASA GIBS), and ${win} Sentinel-2 saw the burn ratio drop sharply and the ground turn dark like charred residue. ${effects}`, p, "fire", "burn", "satellite_indicator", "the patch on the ground, and whether the residue was burned on purpose");
    } else if (fire && fire.complete && fire.answeredTo && fire.answeredTo >= sat1.to) {
      add("info", `Possible burned ground or bare soil after harvest, ${sz}: ${win} Sentinel-2 saw the burn ratio drop and the ground turn dark. NASA's fire satellites (VIIRS and MODIS maps from NASA GIBS) saw no fire here from ${fire.from} to ${fire.answeredTo}, so this may be harvest, tillage or dark wet soil (a short fire or one under cloud can be missed). Check it on the ground before acting on it.`, p, "fire", "burn", "possible_explanation");
    } else {
      add("warn", `Possible burned ground, ${sz}: ${win} Sentinel-2 saw the burn ratio drop sharply and the ground turn dark like charred residue. NASA's fire satellite check could not be completed for those days, so this is not confirmed. ${effects} Check it on the ground first (harvest, fresh tillage or dark wet soil can look alike).`, p, "fire", "burn");
    }
  }
  const zones = (sat.summer && sat.summer.weakZones) || [];
  zones.slice(0, 2).forEach((z) => { const w = add(z.areaM2 >= 10000 ? "warn" : "info", `Weak growth zone from last summer's image (${sat.summer.date}, not today's crop), about ${acres(z.areaM2)} acres, in the ${where(f, z.lon, z.lat)} part of ${name}, ${fromMiddle(f, z.lon, z.lat)}: plants there were much less green (NDVI ${z.ndvi}) than the rest of the field (${sat.summer.ndviMedian}). Possible causes (none confirmed): low fertility, an eroded knoll, compaction or a wet spot. Soil-test this zone on its own.`, z, "crop", "weak"); w.imageDate = sat.summer.date; });
  if (sat.ground && sat.ground.bareSoilPct >= 60 && Math.abs(f.center[1]) >= 23.5 && (north >= 10 || north <= 4)) add("info", `${name} was ${sat.ground.bareSoilPct}% bare soil on ${sat.ground.date}. Bare soil over winter loses topsoil to wind and water; a cover crop or leaving residue protects it, and the simulator can show what a rye cover crop does for this field.`, null, "soil", null, "satellite_indicator", "walk the field: crop residue can read as bare soil from above");
  const s = x.fertility;
  if (s) {
    if (s.ph != null && s.ph < 5.8) add("warn", `${name}: the SoilGrids map estimates topsoil pH about ${s.ph} (acidic). Corn and soybeans do best near 6.0 to 7.0; a soil test will say whether and how much lime to spread.`, null, "soil", null, "model_estimate", "a soil test for pH; the map is 250 m wide and only an estimate").soilKey = "ph";
    if (s.ph != null && s.ph > 7.6) add("info", `${name}: the SoilGrids map estimates topsoil pH about ${s.ph} (alkaline, possibly limy). Soybeans on high-pH soils can get iron deficiency chlorosis (yellow leaves): a tolerant variety is a cheap safeguard.`, null, "soil", null, "model_estimate", "a soil test for pH; the map is only an estimate").soilKey = "ph";
    if (s.organicCarbonGkg != null && s.organicCarbonGkg < 10) add("info", `${name}: the SoilGrids map estimates low organic matter (about ${s.organicCarbonGkg} g of carbon per kg of topsoil). Cover crops and leaving residue can build it up slowly and help the soil hold water.`, null, "soil", null, "model_estimate", "an organic matter soil test; the map is only an estimate").soilKey = "om";
    if (s.cecCmolKg != null && s.cecCmolKg < 10) add("info", `${name}: the SoilGrids map estimates low nutrient-holding capacity (CEC about ${s.cecCmolKg}), typical of sandy soil. If the soil is sandy, splitting nitrogen into smaller doses leaves less to wash out.`, null, "soil", null, "model_estimate", "the soil texture (feel test) or a CEC soil test").soilKey = "cec";
  }
  return W;
}
function farmWarnings(now, e5, air, month, tropic) {
  // all from the ECMWF weather model, ERA5-Land and CAMS: model estimates, not a gauge on the field
  const W = [], add = (level, text, topic, verify) => W.push(Object.assign({ level, text: verify ? `${text} Check first: ${verify}.` : text, topic: topic || "weather", evidence: "model_estimate" }, verify ? { verify, actionEvidence: "verify_in_field" } : {}));
  if (now) {
    if (now.windKmh >= 16) add("warn", `Wind ${now.windKmh} km/h now (gusts ${now.gustKmh}, weather model): probably too windy for most spraying. Many labels allow about 5 to 16 km/h (3 to 10 mph).`, "weather", "the wind at the sprayer with a handheld meter or a flag");
    else if (now.windKmh != null && now.windKmh < 3) add("info", `Almost no wind (${now.windKmh} km/h): spray can hang in the air and drift on calm, still evenings.`, "weather", "the wind at the sprayer before you spray");
    if (now.minNext3C != null && now.minNext3C <= 0 && (tropic || [4, 5, 6, 9, 10].includes(month))) add("warn", `Frost likely: down to ${now.minNext3C} °C in the next 3 days. Young or late crops can be damaged.`, "weather", "your local forecast and a thermometer in the field");
    if (now.rhPct >= 90 && now.tempC >= 15 && now.tempC <= 30 && month >= 6 && month <= 9) add("warn", `Humid and warm (${now.rhPct}% humidity, ${now.tempC} °C): good weather for leaf diseases such as gray leaf spot in corn. Scout the lower leaves.`, "weather", "the lower leaves for spots: the weather only says conditions favour disease, not that it is there");
    if (now.soilMoist != null && now.soilMoist >= 0.4) add("warn", `Topsoil is very wet (${Math.round(now.soilMoist * 100)}% water by volume): waiting for it to dry before driving on it keeps the soil from compacting.`, "soil", "the squeeze test on the soil itself: a ball that holds together is too wet to drive on");
    else if (now.soilMoist != null && now.soilMoist < 0.15 && now.rainPast7Mm < 3) add("info", `Topsoil is dry (${Math.round(now.soilMoist * 100)}% water) with ${now.rainPast7Mm} mm of rain in the past week: a good window for field work, and rain will be welcome.`, "soil", "the soil at 2 to 4 inches by hand");
    if (now.rainNext3Mm >= 25) add("warn", `${now.rainNext3Mm} mm of rain expected in the next 3 days: hold off on fertiliser and manure that could wash off (a forecast can change: look again before you spread).`);
  }
  if (air && air.pm25 >= 35) add("warn", `Poor air (fine dust PM2.5 ${air.pm25} µg/m³, Copernicus CAMS): plan long hard work outdoors for a cleaner-air day if you can.`, "air");
  return W;
}

module.exports = function fieldlive({ readBody, send }) {
  async function handleLive(req, res) {
    let b;
    try { b = JSON.parse(await readBody(req, 400000)); } catch (e) { return send(res, 400, { error: "Bad request." }); }
    const fields = (Array.isArray(b && b.fields) ? b.fields : []).slice(0, 4).map((x) => {
      const ring = G.cleanRing(x && x.ring); if (!ring) return null;
      // holes (ponds, yards, tree lines cut out of the field): up to 12, each thinned to 300 points at most
      const holes = (Array.isArray(x.holes) ? x.holes : []).slice(0, 12).map((h) => {
        if (!Array.isArray(h)) return null;
        const step = Math.ceil(h.length / 300);
        return G.cleanRing(step > 1 ? h.filter((_, i) => i % step === 0) : h);
      }).filter(Boolean);
      const sv = x.survey && typeof x.survey === "object" ? x.survey : null;
      const survey = sv && +sv.awcMmPerM > 0 ? { name: String(sv.name || "").slice(0, 100), awcMmPerM: Math.min(400, +sv.awcMmPerM), drainage: String(sv.drainage || "").slice(0, 40), hydgrp: /^[ABCD](\/[ABCD])?$/.test(sv.hydgrp || "") ? sv.hydgrp : "", source: sv.source === "soilgrids" ? "soilgrids" : "nrcs" } : null;
      const f = { id: String(x.id || "").replace(/\W/g, "").slice(0, 20), name: String(x.name || "").slice(0, 40), ring, holes, survey };
      f.center = G.interiorPoint(f);
      return f;
    }).filter(Boolean);
    if (!fields.length) return send(res, 400, { error: "No fields to check." });
    const cx = fields.reduce((s, f) => s + f.center[0], 0) / fields.length, cy = fields.reduce((s, f) => s + f.center[1], 0) / fields.length;
    if (fields.some((f) => Math.hypot((f.center[0] - cx) * Math.cos(cy * R), f.center[1] - cy) * 111 > 30)) return send(res, 400, { error: "The fields are more than 30 km apart." });

    const sources = [], gaps = [];
    // Every source gets the same deadline, so the answer always comes back inside a hosting time limit
    // (Vercel stops a request at 60 s): a source that is still busy is listed as not answering in time.
    const LIMIT = 40000, late = new Error(`no answer within ${LIMIT / 1000} s`);
    const within = (p) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(late), LIMIT).unref?.())]);
    const [now, e5, air, pw, fnow, ...rest] = await Promise.allSettled([
      weatherNow(cy, cx), era5Soil(cy, cx), airNow(cy, cx), powerSoil(cy, cx), fireCheck(fields, Date.now() - 27 * 864e5, Date.now()),
      ...fields.map((f) => fertility(f.center[1], f.center[0])),
      ...fields.map((f) => G.landCover(f)),
      ...fields.map((f) => G.terrain(f)),
      satellite(fields),
    ].map(within));
    let sgGap = false;
    const val = (p, what) => {
      if (p.status === "fulfilled") return p.value;
      if (p.reason && p.reason.sgDown) {   // SoilGrids down: one line for all the fields
        if (!sgGap) gaps.push(`Soil fertility is unavailable right now: ISRIC SoilGrids is not answering (${p.reason.message}). It will be tried again after ${new Date(sgDownUntil).toISOString().slice(11, 16)} UTC.`);
        sgGap = true; return null;
      }
      gaps.push(`${what} did not answer (${p.reason && p.reason.message || "no answer"}).`); return null;
    };
    const SAT = val(rest.pop(), "Copernicus Sentinel-2 imagery");
    if (SAT) { sources.push(...SAT.sources); gaps.push(...SAT.gaps); }
    const N = fields.length, W = val(now, "The ECMWF weather"), E = val(e5, "Copernicus ERA5-Land soil moisture"), A = val(air, "Copernicus CAMS air quality");
    const m0 = W && W.time ? +W.time.slice(5, 7) : new Date().getMonth() + 1, month = cy < 0 ? (m0 + 5) % 12 + 1 : m0;   // seasons in the southern hemisphere are 6 months apart
    const PW = val(pw, "NASA POWER soil wetness"), FN = val(fnow, "NASA GIBS fire detections");
    // fire over each field while the burn check's two images were taken (only when burned-looking patches were found)
    let FB = null;
    const burns = fields.map((f) => SAT && SAT.fields[f.id] && SAT.fields[f.id].burn).filter((x) => x && x.patches.length);
    if (burns.length) {
      const from = Math.max(Math.min(...burns.map((x) => Date.parse(x.from))), Date.now() - 150 * 864e5), to = Math.max(...burns.map((x) => Date.parse(x.to)));
      try { FB = await fireCheck(fields, Math.max(from, Date.now() - 45 * 864e5), to, 6000); } catch (e) { gaps.push(`NASA fire detections for the burn check did not answer (${e.message}).`); }
      if (FB && FB.skipped) gaps.push("NASA fire check did not answer in time for some of the burn-check days.");
    }
    const WN = wetNow(W, E, PW);
    const out = {}, warnings = farmWarnings(W, E, A, month, Math.abs(cy) < 23.5);
    fields.forEach((f, i) => {
      const x = { name: f.name, center: [round(f.center[0], 5), round(f.center[1], 5)],
        fertility: val(rest[i], `SoilGrids for ${f.name}`), cover: val(rest[N + i], `ESA WorldCover for ${f.name}`), terrain: val(rest[2 * N + i], `the Copernicus elevation model for ${f.name}`), satellite: SAT ? SAT.fields[f.id] : null };
      const bw = x.satellite && x.satellite.burn, ff = FB && bw ? { from: FB.from, to: FB.to, answeredTo: FB.answeredTo, complete: bw.from >= FB.from && dayList(bw.from, bw.to).every((d) => FB.answered.includes(d)), days: FB.fields[f.id].days.filter((d) => d.date >= bw.from && d.date <= bw.to) } : null;
      if (ff) x.satellite.burn.fire = ff;
      x.soilHealth = { rows: EV.soilRows(x, f.survey), note: "Mapped and satellite values are not soil tests. Rows marked Needs A Soil Test or Field Observation Needed have no honest map or satellite value." };
      out[f.id] = x;
      warnings.push(...warningsFor(f, x, W, E, month, ff, WN));
    });
    // NASA lines: fire detections in the last two weeks, and MERRA-2 soil wetness against its 25-year normal
    const nasa = {};
    if (FN && FN.answeredTo) {
      // the last 14 days NASA has published (its newest days can lag by several days)
      const from = new Date(Date.parse(FN.answeredTo) - 13 * 864e5).toISOString().slice(0, 10), span = 14;
      const recent = (f) => FN.fields[f.id].days.filter((d) => d.date >= from), hits = fields.filter((f) => recent(f).length);
      const lag = FN.sensors.filter((s) => (FN.sensorTo[s] || "") < new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10));
      const miss = dayList(from, FN.answeredTo).filter((d) => !FN.answered.includes(d));
      const late = (miss.length ? ` NASA did not answer in time for ${miss.length} of those days.` : "") + (lag.length ? ` NASA had not yet published the newest maps for ${lag.map((s) => `${s} (latest ${FN.sensorTo[s] || "none"})`).join(", ")}.` : "");
      nasa.fire = { from, to: FN.answeredTo, days: span, sensors: FN.sensors, detections: hits.map((f) => ({ field: f.id, name: f.name, days: recent(f) })) };
      nasa.fire.line = hits.length
        ? `NASA fire satellites (VIIRS/MODIS, via NASA GIBS): fire detected over or within 400 m of ${hits.map((f) => `${f.name || f.id} on ${recent(f).map((d) => d.date).join(", ")}`).join("; ")} (${from} to ${FN.answeredTo}).${late}`
        : `NASA fire satellites (VIIRS/MODIS, via NASA GIBS): no fire detected over these fields in the last ${span} days (${from} to ${FN.answeredTo}).${late}`;
      if (hits.length) warnings.push({ level: "warn", text: nasa.fire.line + " Check first: the place on the ground (a detection can also be a planned burn or a hot roof or machine).", topic: "fire", evidence: "satellite_indicator", verify: "the place on the ground (a detection can also be a planned burn or a hot roof or machine)", actionEvidence: "verify_in_field" });
    } else if (FN) gaps.push(FN.skipped || FN.failed ? "NASA fire check did not answer in time." : "NASA GIBS had no fire-detection maps for the last two weeks yet.");
    if (PW) {
      const d = PW.avgRoot == null ? null : PW.root - PW.avgRoot, word = d == null ? "" : d > 0.08 ? "wetter than normal" : d < -0.08 ? "drier than normal" : "close to normal";
      nasa.soil = Object.assign({}, PW, { line: `NASA MERRA-2 model soil wetness (NASA POWER; 0 = dry, 1 = saturated; a model, not SMAP): root zone ${PW.root}` + (PW.top != null ? `, top 5 cm ${PW.top}` : "") + ` on ${PW.date}` +
        (PW.avgRoot != null ? `, against an average of ${PW.avgRoot}` + (PW.avgTop != null ? ` (top ${PW.avgTop})` : "") + ` for ${PW.window} in ${PW.years}: ${word}.` : ".") });
    }
    if (W) sources.push(`Model Estimate: weather now, the past 7 days and the next 3, from the ECMWF IFS weather model (via Open-Meteo), ${W.time} ${W.timezone || ""}. It is a model grid value, not a gauge on your field.`);
    if (E) sources.push(`Model Estimate: soil moisture from Copernicus ERA5-Land (a model reanalysis, not a probe), latest day available (${E.time.slice(0, 10)}).`);
    if (A) sources.push("Model Estimate: air from the Copernicus Atmosphere Monitoring Service (CAMS) model.");
    if (nasa.soil) sources.push(`Model Estimate: soil wetness from NASA POWER (MERRA-2 model reanalysis), latest day ${nasa.soil.date}, against ${nasa.soil.years}.`);
    if (nasa.fire || FB) sources.push("Satellite Indicator: fire detections from NASA GIBS (VIIRS Suomi NPP and NOAA-20 375 m, MODIS Terra and Aqua 1 km; the same detections as NASA FIRMS), over each field plus 400 m.");
    if (fields.some((f) => out[f.id].fertility)) sources.push("Model Estimate: soil fertility from ISRIC SoilGrids 250 m, top 30 cm (a soil test on the field is more exact).");
    if (fields.some((f) => f.survey)) sources.push("Model Estimate: water-holding capacity and runoff group from the USDA NRCS soil survey (a mapped soil unit; SoilGrids where the survey has no value).");
    if (fields.some((f) => out[f.id].cover)) sources.push("Satellite Indicator: ponds, wet ground and land cover from ESA WorldCover 2021, 10 m, classified from Copernicus Sentinel-1 and Sentinel-2.");
    if (fields.some((f) => out[f.id].terrain)) sources.push("Satellite Indicator: low spots and slope from the Copernicus GLO-30 elevation model.");
    const order = { warn: 0, info: 1 };
    warnings.sort((a, z) => order[a.level] - order[z.level]);
    // what kind of evidence each block of readings is (see fieldevidence.js)
    const evidence = { legend: EV.legend(), by: { now: "model_estimate", era5Soil: "model_estimate", air: "model_estimate", "nasa.soil": "model_estimate", "nasa.fire": "satellite_indicator", wetNow: "model_estimate",
      "fields.fertility": "model_estimate", "fields.cover": "satellite_indicator", "fields.terrain": "satellite_indicator", "fields.satellite": "satellite_indicator", "fields.soilHealth": "per row" } };
    if (nasa.soil) nasa.soil.evidence = "model_estimate"; if (nasa.fire) nasa.fire.evidence = "satellite_indicator";
    if (WN) WN.evidence = "model_estimate";
    send(res, 200, { checkedAt: new Date().toISOString(), center: [round(cx, 5), round(cy, 5)], now: W && Object.assign({ evidence: "model_estimate" }, W), era5Soil: E && Object.assign({ evidence: "model_estimate" }, E), nasa, air: A && Object.assign({ evidence: "model_estimate" }, A), wetNow: WN, fields: out, warnings, sources, gaps, evidence, approximate: !!b.approximate });
  }
  return { handleLive };
};
